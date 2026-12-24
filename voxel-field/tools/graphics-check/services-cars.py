"""Call 103 and 101 in the real game and photograph the vehicles driving, parked and leaving."""
import argparse
from functools import partial
from http.server import ThreadingHTTPServer
import json
from pathlib import Path
from threading import Thread
from urllib.parse import urlsplit

from playwright.sync_api import sync_playwright
from capture import DEVICES, SETUP, TRACK_LOADS, QuietServer, instrument

HOOK = """
let clock=1000;
const ticks=(steps,draw=true)=>{
    const render=renderer.render;
    try{
        renderer.render=()=>{};
        for(let i=0;i<steps;i++){if(draw&&i===steps-1)renderer.render=render;frame(clock+=1000/30);}
    }finally{renderer.render=render;}
};
const door=city.doors.find(d=>d.b.s==='hospital');
window.svc={
    ticks,
    start(){
        garden.resumeWalk();reset();body.reset();
        const x=door.x+door.ox*6,z=door.z+door.oz*6;
        resident.position.set(x,floor(x,z),z);
        for(let i=0;i<60;i++)wilderness.update(x,z);
        for(let i=0;i<12;i++)city.parts?.update(.7,resident.position);
        ticks(5,false);
    },
    call(kind){
        const p=resident.position;
        return services.call(kind,{x:p.x+18,y:p.y,z:p.z},done=>{svc.done=done;});
    },
    look(side,up,ahead){
        const g=services.trip.v.group,p=g.localToWorld(new THREE.Vector3(side,up,ahead)),q=g.localToWorld(new THREE.Vector3(0,1.2,0));
        detailCamera=[...p.toArray(),...q.toArray()];
    },
    get state(){
        const T=services.trip,gl=renderer.getContext();
        return T&&{phase:T.phase,file:T.v.file,s:T.s,total:T.path.at(-1).s,wheels:T.v.wheels.length,spin:T.v.wheels[0].pivot.rotation.x,
            crew:scene.getObjectByName('service-crew-'+T.kind)?.visible,error:gl.getError(),lost:gl.isContextLost()};
    },
};
"""


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('out', type=Path)
    parser.add_argument('--device', choices=DEVICES, default='pc')
    parser.add_argument('--root', type=Path, default=Path('voxel-field'))
    parser.add_argument('--chrome', default='/usr/bin/google-chrome')
    parser.add_argument('--time', default='2026-06-15T12:00:00Z')
    args = parser.parse_args()
    args.out.mkdir(exist_ok=True, parents=True)
    w, h, d = DEVICES[args.device]
    script = TRACK_LOADS + instrument(args.root).replace('window.captureView =', HOOK + '\nwindow.captureView =')
    errors = []
    with ThreadingHTTPServer(('127.0.0.1', 0), partial(QuietServer, directory=str(args.root))) as server, sync_playwright() as pw:
        Thread(target=server.serve_forever, daemon=True).start()
        origin = 'http://127.0.0.1:' + str(server.server_port)

        def respond(route):
            req = route.request
            path = urlsplit(req.url).path
            if not req.url.startswith(origin + '/') or req.method != 'GET' or path.startswith('/api'):
                return route.abort()
            if path == '/walk/walk.js':
                return route.fulfill(content_type='application/javascript', body=script)
            route.continue_()
        browser = pw.chromium.launch(executable_path=args.chrome, args=['--enable-unsafe-swiftshader', '--disable-background-networking'])
        mobile = args.device != 'pc'
        context = browser.new_context(viewport=dict(width=w, height=h), device_scale_factor=d if not mobile else 1.5,
                                      is_mobile=mobile, has_touch=mobile, service_workers='block')
        context.route('**/*', respond)
        context.route_web_socket('**/*', lambda ws: ws.close())
        page = context.new_page()
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.clock.set_fixed_time(args.time)
        page.add_init_script(SETUP)
        read = page.evaluate
        try:
            page.goto(origin + '/walk/?online=0', wait_until='domcontentloaded')
            page.wait_for_function('!!window.svc || document.querySelector("#status button")', timeout=180000)
            assert read('!!window.svc'), errors
            read('svc.start()')
            for kind in ('ambulance', 'fire'):
                assert read('k=>svc.call(k)', kind)
                page.wait_for_function('!captureLoads.busy', timeout=60000)
                read('svc.ticks(70,false)')
                print(args.device, kind, read('svc.state'), flush=True)

                def shot(name, *at):
                    read('a=>{svc.look(...a);svc.ticks(1)}', at)
                    page.screenshot(path=args.out / f'{args.device}-{kind}-{name}.jpg', quality=90)
                shot('drive', 6, 3, 9)
                for _ in range(60):
                    if read('svc.state.phase') == 'stay':
                        break
                    read('svc.ticks(30,false)')
                page.wait_for_function('!captureLoads.busy', timeout=60000)
                read('svc.ticks(60,false)')
                state = read('svc.state')
                print(args.device, kind, state, flush=True)
                assert state['phase'] == 'stay' and not state['error'] and not state['lost']
                shot('front', 6, 2.4, 8)
                shot('back', -7, 2.8, -8)
                for _ in range(200):
                    read('svc.ticks(30,false);svc.done?.()')
                    if not read('svc.state'):
                        break
                assert not read('svc.state'), read('svc.state')
        finally:
            print('errors', errors)
            browser.close()
            server.shutdown()


if __name__ == '__main__':
    main()
