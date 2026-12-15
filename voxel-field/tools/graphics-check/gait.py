"""Offline side view of a real resident. Step the normal joystick/physics/animation
loop at 30 Hz, rendering only sampled frames. This is not an FPS benchmark.
"""
import argparse
from base64 import b64decode
from functools import partial
from http.server import ThreadingHTTPServer
import json
from math import floor
from pathlib import Path
import shutil
from threading import Thread
from urllib.parse import urlsplit

from playwright.sync_api import sync_playwright
from capture import SETUP, DEVICES, HERE, QuietServer, instrument


# The tracking camera follows only the collision body, never the animated hips.
# Injected into the test response only, immediately before the first frame.
HOOK = """
let gaitClock=0;
window.faceReaction=kind=>{
    if(kind)person.react(kind);
    let skin;
    person.body.traverse(m=>{if(m.geometry?.userData.portrait)skin=m;});
    const weights=skin.morphTargetInfluences;
    return {marker:crystal.visible,edited:!!person.morph,features:weights.slice(0,48),smile:weights[skin.morphTargetDictionary.smile]||0};
};
window.gaitStart=()=>{
    garden.resumeWalk();reset();
    const x=-17,z=29;
    resident.position.set(x,floor(x,z),z);
    resident.rotation.y=Math.PI;yaw=0;
    for(let i=0;i<100;i++){wilderness.update(x,z);grassBlades.update(x,z);}
};
window.gaitStep=([steps,drive])=>{
    const draw=renderer.render,p=resident.position;
    let lastX,lastZ;
    input.forward=drive;
    try{
        renderer.render=()=>{};
        for(let i=0;i<steps;i++){
            if(i===steps-1)renderer.render=draw;
            lastX=p.x;lastZ=p.z;
            frame(1000+ ++gaitClock*1000/30);
        }
    }finally{renderer.render=draw;}
    const png=renderer.domElement.toDataURL('image/png').split(',')[1];
    const gl=renderer.getContext();
    const vec=name=>person.joints[name].getWorldPosition(new THREE.Vector3());
    const leg=s=>{
        const hip=vec('thigh'+s),knee=vec('shin'+s),ankle=vec('foot'+s);
        const flex=180/Math.PI*hip.clone().sub(knee).angleTo(knee.clone().sub(ankle));
        return {hip:hip.toArray(),knee:knee.toArray(),ankle:ankle.toArray(),
            flex,ankleHeight:ankle.y-body.support(ankle.x,ankle.z)};
    };
    return {png,model:person.model,frame:gaitClock,drive,speed:30*Math.hypot(p.x-lastX,p.z-lastZ),
        player:p.toArray(),yaw:resident.rotation.y,hips:vec('hips').toArray(),legs:[leg('l'),leg('r')],
        camera:camera.position.toArray(),orientation:camera.quaternion.toArray(),fov:camera.fov,
        mode:graphics.mode,viewport:[innerWidth,innerHeight],dpr:devicePixelRatio,
        buffer:[gl.drawingBufferWidth,gl.drawingBufferHeight],ratio:renderer.getPixelRatio(),
        webgl:gl.getParameter(gl.VERSION),lost:gl.isContextLost(),glError:gl.getError()};
};
"""
CAMERA = """
    const track=resident.position,scale=person.height/1.76;
    detailCamera=[track.x-2.62*scale,track.y+1.05*scale,track.z+.24*scale,
        track.x,track.y+.93*scale,track.z];
"""


PORTRAIT = """
    const p0=resident.position,h0=p0.y+person.height*.916;
    detailCamera=[p0.x+.085,h0+.035,p0.z+.73,p0.x,h0,p0.z];
"""


def capture(browser, origin, args):
    source=instrument(args.root)
    assert source.count('if (detailCamera) {')==1 and source.count('frame(1000);')==1
    script=source.replace('if (detailCamera) {', (PORTRAIT if args.portrait else CAMERA)+'if (detailCamera) {').replace('frame(1000);',HOOK+'frame(1000);')
    mobile=args.device!='pc'
    w,h,dpr=DEVICES[args.device]
    size=dict(width=w,height=h)
    errors=[]
    def route(r):
        url=r.request.url
        path=urlsplit(url).path
        if not url.startswith(origin+'/') or path.startswith('/api/') or r.request.method!='GET':
            return r.abort()
        if path=='/walk/walk.js':
            return r.fulfill(content_type='application/javascript',body=script)
        r.continue_()

    log=dict(browser=browser.version,device=args.device,model=args.model,errors=errors,frames={})
    baseline=json.loads((args.compare/'gait.json').read_text())['frames'] if args.compare else None
    with browser.new_context(viewport=size,screen=size,is_mobile=mobile,has_touch=mobile,
                             device_scale_factor=dpr,service_workers='block') as ctx:
        ctx.route('**/*',route)
        ctx.route_web_socket('**/*',lambda ws:ws.close())
        page=ctx.new_page()
        page.set_default_timeout(120000)
        page.on('pageerror',lambda e:errors.append(str(e)))
        page.on('console',lambda m:errors.append(m.text[:400]) if m.type=='error' else None)
        page.add_init_script(SETUP.replace("'resident'",repr(args.model)))
        if args.portrait:
            look={'base':args.model,'shape':{'nose_width':.45,'cheeks':.35,'mouth_corners':.12}}
            page.add_init_script("localStorage.setItem('riverside.look',JSON.stringify("+json.dumps(look)+"))")
        page.clock.set_fixed_time('2026-06-15T12:00:00Z')
        page.goto(origin+'/walk/?online=0',wait_until='domcontentloaded')
        page.wait_for_function("document.querySelector('#status').hidden || document.querySelector('#status button')")
        assert page.evaluate('!!window.gaitStart'),errors
        page.wait_for_load_state('networkidle')
        page.evaluate('gaitStart()')

        def sample(name,steps,drive=0,mode='auto'):
            frame=page.evaluate('gaitStep',[steps,drive])
            (args.output/(name+'.png')).write_bytes(b64decode(frame.pop('png')))
            log['frames'][name]=frame
            (args.output/'gait.json').write_text(json.dumps(log,indent=2,ensure_ascii=False))
            print(name,frame['frame'],frame['buffer'],round(frame['speed'],2),
                  [round(l['flex'],1) for l in frame['legs']],flush=True)
            assert not errors and not frame['glError'] and not frame['lost'],errors
            assert frame['model']==args.model and frame['mode']==mode
            assert frame['viewport']==list(page.viewport_size.values()) and frame['dpr']==dpr
            assert frame['buffer']==[floor(p*frame['ratio']) for p in frame['viewport']]
            if baseline:
                for key in ('camera','player','orientation','fov','buffer','model','frame','mode','speed','drive'):
                    assert baseline[name][key]==frame[key],(name,key,baseline[name][key],frame[key])

        sample('stand',24)
        if args.portrait:
            initial=page.evaluate('faceReaction', 'smile')
            assert initial['edited'] and any(initial['features'])
            sample('smile',12)
            held=page.evaluate('faceReaction',None)
            sample('rest',66)
            rest=page.evaluate('faceReaction',None)
            (args.output/'face.json').write_text(json.dumps([initial,held,rest],indent=2))
            assert initial['features']==held['features']==rest['features']
            assert initial['smile']==rest['smile']==0 and held['smile']>.95,'Missing smile'
            assert not any(r['marker'] for r in (initial,held,rest)),'Marker covers portrait'
            return
        sample('walk',51,.67)
        if args.sequence:
            for i in range(1,15):
                sample(f'step-{i:02}',2,.67)
        else:
            sample('step-14',28,.67)
        sample('run',22,1)
        sample('stop',20)
        for mode in ('eco','high','auto'):
            if mobile:
                page.set_viewport_size(dict(width=h,height=w) if mode!='auto' else size)
            page.locator('#graphics-mode').evaluate("(e,m)=>{e.value=m;e.dispatchEvent(new Event('change'))}",mode)
            page.wait_for_timeout(220)
            sample(mode,3,mode=mode)
        assert log['frames']['walk']['speed']>.55
        assert log['frames']['run']['speed']>2.5
        assert log['frames']['stop']['speed']<.1


def main():
    ap=argparse.ArgumentParser(description=__doc__)
    ap.add_argument('output',type=Path)
    ap.add_argument('--root',type=Path,default=HERE.parents[1])
    ap.add_argument('--device',choices=DEVICES,default='phone')
    ap.add_argument('--model',choices=['resident','mark','ilya','lina','elina'],default='mark')
    ap.add_argument('--sequence',action='store_true',help='Add 13 frames between walk and step-14 at simulated 15 Hz')
    ap.add_argument('--compare',type=Path,help='Verify the same scene, player trajectory and camera')
    ap.add_argument('--portrait',action='store_true',help='Check a custom adult face before, during and after a smile')
    args=ap.parse_args()
    if args.portrait and args.model=='elina':
        ap.error('Elina uses a separate face rig')
    if args.compare and args.output.resolve()==args.compare.resolve():
        ap.error('Choose a separate directory for comparison')
    args.output.mkdir(parents=True,exist_ok=True)
    with ThreadingHTTPServer(('127.0.0.1',0),partial(QuietServer,directory=str(args.root))) as server,sync_playwright() as pw:
        Thread(target=server.serve_forever,daemon=True).start()
        browser=pw.chromium.launch(executable_path=shutil.which('chromium'),
                                   args=['--enable-unsafe-swiftshader','--disable-background-networking'])
        try:
            capture(browser,f'http://127.0.0.1:{server.server_port}',args)
        finally:
            browser.close()
            server.shutdown()


if __name__=='__main__':
    main()
