"""Place, save, climb and descend an outdoor staircase in offline /walk/.
From the repo root: python3 voxel-field/tools/graphics-check/build-steps.py OUTPUT [phone2 pc]
The 30 Hz simulation skips intermediate draws. This is a functional test, not an FPS benchmark.
"""
from pathlib import Path
import sys,shutil,json
from base64 import b64decode
from threading import Thread
from functools import partial
from http.server import ThreadingHTTPServer
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright
from capture import instrument,QuietServer,DEVICES,SETUP

HOOK="""
window.testSteps=async()=>{
    await furniture.ready;
    garden.resumeWalk();reset();
    const x=-17,z=32,y=ground(x,z-.55),deck=y+2.4,p=resident.position;
    for(let dx=-1;dx<=1;dx++)for(let dz=0;dz<=2;dz++){
        const a=x+dx,b=z+dz;
        earth.landscape.set(a+','+b,{x:a,z:b,type:'foundation',deck,finish:'white-brick',floor:'wood'});
    }
    earth.touch();p.set(x+1.2,floor(x+1.2,z-3),z-3);
    const data={ground:Array.from({length:7},(_,i)=>[ground(x,z-.55-i),globalThis.landOwns?.(x,z-1-i)]),deck};
    const wide=innerWidth>innerHeight;
    detailCamera=[x+(wide?6.6:11),y+(wide?3.9:5.1),z-(wide?5:6.2),x,y+1.18,z-2.1];
    frame(1050);
    furnitureShop.pick('steps_wood');
    for(let i=0;i<200&&!furniture.ghost?.obj;i++)await new Promise(r=>setTimeout(r,20));
    const hit=new THREE.Vector3(x,ground(x,z-1),z-1),ray=new THREE.Raycaster(new THREE.Vector3(x,y+10,z-1),new THREE.Vector3(0,-1,0));
    furniture.tap(ray,hit);
    const g=furniture.ghost;
    Object.assign(data,{valid:g.valid,count:g.treads||4,rise:g.rise||g.sy,run:g.run||g.size.z,entry:g.z-(g.run||g.size.z)/2,top:g.z+(g.run||g.size.z)/2});
    if(!g.valid)throw Error(JSON.stringify(data));
    const place=document.querySelector('#furn-bar [data-f=place]'),rect=place.getBoundingClientRect();
    data.preview=document.querySelector('#furn-name').textContent;
    data.buttonVisible=!place.disabled&&rect.width>0&&rect.left>=0&&rect.right<=innerWidth&&rect.bottom<=innerHeight;
    place.click();
    furniture.exit();
    if(!furniture.items.includes(g))throw Error('Cannot place steps');
    await new Promise(r=>setTimeout(r,600));
    await furniture.reload();body.reset();
    const item=furniture.steps()[0];
    data.saved={top:item.z+(item.run||item.size.z)/2,count:item.treads||4};
    const gl=renderer.getContext(),images={};
    function draw(name,time=1150){
        frame(time);
        images[name]=renderer.domElement.toDataURL('image/jpeg',.91).split(',')[1];
    }
    draw('flight');
    const from=data.entry-.44;
    p.set(x,floor(x,from),from);body.reset();resident.rotation.y=Math.PI;
    const render=renderer.render;
    const route={};
    try{
        renderer.render=()=>{};
        for(let i=0;i<4;i++)frame(1250+i*33);
        let t=1450;
        for(const dir of [1,-1]){
            const goal=dir===1?z+.12:from,log={climbs:0,air:0,indices:[]};
            target=new THREE.Vector3(x,floor(x,goal),goal);
            for(let i=0;i<510;i++){
                frame(t+=1000/30);
                const tr=body.tread(p.x,p.z);
                if(body.falling)log.air++;
                if(body.climbing)log.climbs++;
                if(tr&&log.indices.at(-1)!==tr.index)log.indices.push(tr.index);
                if(dir===1&&!images.walk&&p.z>data.entry+data.run*.48){
                    renderer.render=render;draw('walk',t);renderer.render=()=>{};
                }
                if(!target)break;
            }
            log.end=p.toArray();log.error=Math.hypot(p.x-x,p.z-goal);route[dir===1?'up':'down']=log;
        }
    }finally{renderer.render=render;}
    let tick=50000;
    window.stepsMode=mode=>{
        const select=document.querySelector('#graphics-mode');
        select.value=mode;
        select.dispatchEvent(new Event('change'));
        frame(tick+=33);
        const gl=renderer.getContext();
        return {mode:graphics.mode,viewport:[innerWidth,innerHeight],buffer:[gl.drawingBufferWidth,gl.drawingBufferHeight],
            count:furniture.steps()[0].treads,lost:gl.isContextLost(),error:gl.getError()};
    };
    const ext=gl.getExtension('WEBGL_debug_renderer_info');
    return {images,data,route,renderer:ext&&gl.getParameter(ext.UNMASKED_RENDERER_WEBGL),gl:gl.getParameter(gl.VERSION),mode:graphics.mode,buffer:[gl.drawingBufferWidth,gl.drawingBufferHeight],lost:gl.isContextLost(),error:gl.getError()};
};
"""
root=Path(__file__).resolve().parents[2]
out=Path(sys.argv[1]);out.mkdir(exist_ok=True,parents=True)
source=instrument(root)
assert source.count('frame(1000);')==1
source=source.replace('frame(1000);',HOOK+'frame(1000);')
with ThreadingHTTPServer(('127.0.0.1',0),partial(QuietServer,directory=str(root))) as server,sync_playwright() as pw:
    Thread(target=server.serve_forever,daemon=True).start()
    origin='http://127.0.0.1:'+str(server.server_port)
    b=pw.chromium.launch(executable_path=shutil.which('chromium'),args=['--enable-unsafe-swiftshader','--disable-background-networking'])
    def route(r):
        if not r.request.url.startswith(origin+'/') or r.request.method!='GET' or '/api/' in r.request.url:return r.abort()
        if urlsplit(r.request.url).path=='/walk/walk.js':return r.fulfill(body=source,content_type='application/javascript')
        r.continue_()
    for profile in sys.argv[2:] or ['phone2','pc']:
        w,h,dpr=DEVICES[profile];mobile=profile!='pc'
        c=b.new_context(viewport=dict(width=w,height=h),device_scale_factor=dpr,has_touch=mobile,is_mobile=mobile,service_workers='block')
        c.route('**/*',route);c.route_web_socket('**/*',lambda ws:ws.close())
        p=c.new_page();p.set_default_timeout(95000)
        errors=[]
        p.on('pageerror',lambda err:errors.append(str(err)[:150]))
        p.on('console',lambda m:errors.append(m.text[:200]) if m.type=='error' else None)
        p.clock.set_fixed_time('2026-06-15T12:00:00Z')
        p.add_init_script(SETUP+"localStorage.setItem('riverside.graphics.v1','high');")
        p.goto(origin+'/walk/?online=0',wait_until='domcontentloaded')
        p.wait_for_function("document.querySelector('#status').hidden || document.querySelector('#status button')")
        p.wait_for_load_state('networkidle')
        print(profile,errors,flush=True)
        res=p.evaluate('testSteps()')
        for key,val in res.pop('images').items():(out/(profile+'-'+key+'.jpg')).write_bytes(b64decode(val))
        res.update(errors=errors,browser=b.version,viewport=[w,h,dpr])
        res['changes']=[]
        for x,y,mode in [(h,w,'eco'),(w,h,'high')]:
            p.set_viewport_size(dict(width=x,height=y))
            res['changes'].append(p.evaluate('mode=>stepsMode(mode)',mode))
        print(res,flush=True)
        (out/(profile+'.json')).write_text(json.dumps(res,indent=2))
        c.close()
        data=res['data']
        assert not errors and not res['lost'] and not res['error']
        assert data['valid'] and data['buttonVisible'] and data['count']>4
        assert data['saved']['count']==data['count'] and abs(data['saved']['top']-31.5)<.001
        assert data['rise']/data['count']<=.190001 and data['run']/data['count']>=.2449
        for name,sign in [('up',1),('down',-1)]:
            step=res['route'][name]
            assert not step['climbs'] and not step['air'] and step['error']<.06,step
            assert step['indices']==list(range(data['count']))[::sign],step
        for change,mode,size in zip(res['changes'],['eco','high'],[[h,w],[w,h]]):
            assert change['mode']==mode and change['viewport']==size and min(change['buffer'])>0,change
            assert change['count']==data['count'] and not change['lost'] and not change['error'],change
        assert res['changes'][-1]['buffer']==res['buffer']
    b.close();server.shutdown()
