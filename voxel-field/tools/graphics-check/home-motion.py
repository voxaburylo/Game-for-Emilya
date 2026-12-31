"""Offline household actions in the real walk scene. Uses touch or mouse input."""
import argparse
from base64 import b64decode
from functools import partial
from http.server import ThreadingHTTPServer
import json
from pathlib import Path
import shutil
from threading import Thread
from urllib.parse import urlsplit

from playwright.sync_api import sync_playwright
from capture import SETUP, QuietServer, DEVICES, HERE, instrument

HOOK = """
let homeClock=1000;
window.stairTest=async ()=>{
    const x=-17,z=31,y=floor(x,z),p=resident.position;
    garden.resumeWalk();reset();
    await furniture.ready;
    localStorage.setItem(furniture.storage,JSON.stringify([{id:'stair_wood',x,z,y,rot:0}]));
    await furniture.reload();
    if(furniture.items.length!==1)throw Error('Stair not loaded');
    // Furniture reload resolves before its images finish decoding. Let the
    // browser deliver the textures before advancing hundreds of steps at once.
    const maps=new Set();
    furniture.items[0].obj.traverse(child=>{
        if(child.isMesh)for(const key of ['map','normalMap','roughnessMap']){
            if(child.material[key])maps.add(child.material[key]);
        }
    });
    for(let i=0;[...maps].some(m=>!m.image?.width);i++){
        if(i===400)throw Error('Missing staircase texture');
        await new Promise(resolve=>setTimeout(resolve,25));
    }
    p.set(x,floor(x,z-1.98),z-1.98);
    resident.rotation.y=Math.PI;yaw=0;
    detailCamera=[x-6.45,y+3.12,z+.72,x,y+2.08,z];
    const draw=renderer.render,tracks=[],images={};
    const tick=()=>{
        frame(homeClock+=1000/30);
        const step=body.tread?.(p.x,p.z);
        tracks.push({x:p.x,y:p.y-y,z:p.z-z,tread:step?.index,falling:body.falling});
    };
    try{
        renderer.render=()=>{};
        for(let i=0;i<18;i++)tick();
        for(const dir of [1,-1]){
            target=new THREE.Vector3(x,y,z+(dir>0?1.48:-1.98));
            for(let i=0;i<235;i++){
                const name=dir===1?'up':'down';
                if(i===85)renderer.render=draw;
                tick();
                if(i===85){
                    images[name]=renderer.domElement.toDataURL().split(',')[1];
                    renderer.render=()=>{};
                }
                if(!target&&i>=85)break;
            }
        }
    }finally{renderer.render=draw;}
    const gl=renderer.getContext();
    return {tracks,images,buffer:[gl.drawingBufferWidth,gl.drawingBufferHeight],errors:gl.getError(),lost:gl.isContextLost(),height:wallHeight};
};

window.homeSetup=async id=>{
    const x=-17,z=31,y=floor(x,z);
    garden.resumeWalk(); reset();
    await furniture.ready;
    localStorage.setItem(furniture.storage,JSON.stringify([{id,x,z,y,rot:0}]));
    await furniture.reload();
    const item=furniture.items[0];
    if(!item?.obj.visible)throw new Error('Could not restore '+id);
    resident.position.set(x+1.25,floor(x+1.25,z+1.7),z+1.7);
    resident.rotation.y=0; yaw=0;
    earth.family.harvest.bilberry=1;
    earth.family.satiety[person.model]=50;
    detailCamera=[x+4.1,y+2.45,z+2.3,x+.34,y+.8,z+.5];
    frame(homeClock+=50);
    const r=renderer.domElement.getBoundingClientRect();
    // Use the same ray as the player, including gaps between the chair legs.
    for(const h of [.52,.32,.66,.81,.15,.95]){
        for(const offset of [0,.18,-.18]){
            const q=new THREE.Vector3(x+offset*item.size.x,y+h*item.size.y,z).project(camera);
            ray.setFromCamera(q,camera);
            if(furniture.pick(ray)===item){
                return [r.left+(1+q.x)*r.width/2,r.top+(1-q.y)*r.height/2];
            }
        }
    }
    throw new Error('Item not under ray '+id);
};
window.homeStep=([count,begin,photo])=>{
    const draw=renderer.render;
    try{
        renderer.render=()=>{};
        if(begin){
            for(let i=0;i<100&&!acts.acting&&acts.busy;i++)frame(homeClock+=50);
            if(!acts.acting)throw new Error('Approach failed '+document.querySelector('#hint').textContent);
        }
        for(let i=0;i<count;i++){
            if(photo&&i===count-1)renderer.render=draw;
            frame(homeClock+=50);
        }
    }finally{renderer.render=draw;}
    const gl=renderer.getContext();
    const vec=k=>person.joints[k].getWorldPosition(new THREE.Vector3());
    const props=['sip','bite','bed-quilt'].filter(k=>scene.getObjectByName(k)?.visible);
    const prop=scene.getObjectByName(props[0]);
    const lids=[];
    person.body.traverse(mesh=>{
        for(const key of ['Blink','Blink.L','Blink.R']){
            const i=mesh.morphTargetDictionary?.[key];
            if(i!=null)lids.push(mesh.morphTargetInfluences[i]);
        }
    });
    return {version:gl.getParameter(gl.VERSION),buffer:[gl.drawingBufferWidth,gl.drawingBufferHeight],
        error:gl.getError(),lost:gl.isContextLost(),player:resident.position.toArray(),
        height:vec('head').y-resident.position.y,props,lids,acting:acts.acting,busy:acts.busy,
        level:graphics.mode,held:prop?.position.distanceTo(person.grip.r.point(new THREE.Vector3())),
        berries:earth.quantity('bilberry'),photo:photo?renderer.domElement.toDataURL().split(',')[1]:null};
};
"""


def run(browser, origin, args):
    source = instrument(args.root)
    assert source.count('frame(1000);') == 1
    script = source.replace('frame(1000);',HOOK+'frame(1000);')
    width,height,dpr = DEVICES[args.device]
    mobile = args.device != 'pc'
    size = dict(width=width,height=height)
    errors = []
    results = dict(browser=browser.version,viewport=size,dpr=dpr,errors=errors,steps={})

    def route(r):
        path = urlsplit(r.request.url).path
        if not r.request.url.startswith(origin+'/') or path.startswith('/api/') or r.request.method!='GET':
            return r.abort()
        if path=='/walk/walk.js':
            return r.fulfill(content_type='application/javascript',body=script)
        r.continue_()

    with browser.new_context(viewport=size,screen=size,device_scale_factor=dpr,
                             is_mobile=mobile,has_touch=mobile,service_workers='block') as context:
        context.route('**/*',route)
        context.route_web_socket('**/*',lambda ws:ws.close())
        page=context.new_page()
        page.set_default_timeout(120000)
        page.on('pageerror',lambda e:errors.append(str(e)))
        page.on('console',lambda m:errors.append(m.text[:250]) if m.type=='error' else None)
        page.clock.set_fixed_time('2026-06-15T12:00:00Z')
        page.add_init_script(SETUP.replace("'resident'",repr(args.model)))
        page.goto(origin+'/walk/?online=0',wait_until='domcontentloaded')
        page.wait_for_function("document.querySelector('#status').hidden || document.querySelector('#status button')")
        assert page.evaluate("!!window.homeSetup"),errors
        page.wait_for_load_state('networkidle')

        if args.stairs:
            result=page.evaluate('stairTest()')
            for key,photo in result.pop('images').items():
                (args.output/(key+'.png')).write_bytes(b64decode(photo))
            (args.output/'steps.json').write_text(json.dumps(result,indent=2))
            track=result['tracks']
            print('errors',errors,result['errors'],result['lost'])
            print('top',max(s['y'] for s in track),'goal',result['height'],'end',track[-1])
            steps=[]
            for frame in track:
                index=frame.get('tread')
                if index is not None and (not steps or index!=steps[-1]):
                    steps.append(index)
            print('steps',steps)
            print('falls',sum(s['falling'] for s in track))
            assert not errors and not result['errors'] and not result['lost']
            assert steps==list(range(13))+list(range(11,-1,-1))
            assert not any(frame['falling'] for frame in track)
            assert abs(max(frame['y'] for frame in track)-result['height'])<.01
            assert abs(track[-1]['z']+1.98)<.06 and abs(track[-1]['x']+17)<.06
            return

        def click(button):
            assert button.is_visible(),button
            button.tap() if mobile else button.click()

        def record(key,n,begin=False,photo=False):
            step=page.evaluate('homeStep',[n,begin,begin or photo])
            photo=step.pop('photo')
            if photo:
                (args.output/(key+'.png')).write_bytes(b64decode(photo))
            results['steps'][key]=step
            (args.output/'home.json').write_text(json.dumps(results,indent=2,ensure_ascii=False))
            print(key,step,errors,flush=True)
            assert not errors and not step['lost'] and not step['error']
            return step

        for item,label,key,frames in [
            ('dining_chair_02','Сесть','chair',30),
            ('GothicBed_01','Поспать','bed-quilt',56),
            ('kitchen_sink','Попить воды','sip',30),
            ('fridge_retro','Перекусить','bite',34)
        ]:
            label=page.evaluate('t=>globalThis.ukTr?ukTr(t):t',label)
            point=page.evaluate('homeSetup',item)
            print(item,point,flush=True)
            page.touchscreen.tap(*point) if mobile else page.mouse.click(*point)
            click(page.locator('#object-acts button').filter(has_text=label).first)
            state=record(key,frames,True)
            assert state['acting']
            if key!='chair':
                assert key in state['props']
            if key in ('sip','bite'):
                assert state['held']<.004
                if key=='bite':
                    click(page.locator('#act-status button'))
                    cancelled=record('bite-cancel',20)
                    assert not cancelled['busy'] and not cancelled['props'] and cancelled['berries']==1
                    assert page.locator('#act-status').is_hidden()
                    page.touchscreen.tap(*point) if mobile else page.mouse.click(*point)
                    click(page.locator('#object-acts button').filter(has_text=label).first)
                    assert record('bite-retry',34,True)['acting']
            else:
                assert state['height'] < (.95 if key=='bed-quilt' else 1.42)
                if key=='bed-quilt':
                    assert state['lids'] and min(state['lids'])>.99, state
                    asleep=record('sleep',45)
                    assert min(asleep['lids'])>.99 and 'bed-quilt' in asleep['props']
                click(page.locator('#act-status button'))
            end=record(key+'-leave',140,photo=key=='bed-quilt')
            if key=='bed-quilt':
                # Allow a short involuntary blink to finish after getting up.
                if max(end['lids'])>=.05:
                    end=record('awake',7)
                assert max(end['lids'])<.05, end
            assert not end['busy'] and not end['props']
            assert end['berries']==(0 if key=='bite' else 1)
            assert page.locator('#act-status').is_hidden()
            assert end['height'] > (.88 if args.model=='elina' else 1.46)


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('output',type=Path)
    parser.add_argument('--stairs',action='store_true',help='Walk up and down a restored wooden staircase')
    parser.add_argument('--root',type=Path,default=HERE.parents[1])
    parser.add_argument('--device',choices=DEVICES,default='phone')
    parser.add_argument('--model',choices=['resident','mark','ilya','lina','elina'],default='mark')
    args=parser.parse_args()
    args.output.mkdir(parents=True,exist_ok=True)
    handler=partial(QuietServer,directory=str(args.root))
    with ThreadingHTTPServer(('127.0.0.1',0),handler) as server,sync_playwright() as pw:
        Thread(target=server.serve_forever,daemon=True).start()
        browser=pw.chromium.launch(executable_path=shutil.which('chromium'),
                                   args=['--enable-unsafe-swiftshader','--disable-background-networking'])
        try:
            run(browser,f'http://127.0.0.1:{server.server_port}',args)
        finally:
            browser.close()
            server.shutdown()


if __name__=='__main__':
    main()
