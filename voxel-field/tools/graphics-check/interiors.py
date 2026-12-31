"""Помещения города изнутри: обычная камера игры и камера на уровне глаз. Кадры «было/стало» с одних точек."""
import argparse
from functools import partial
from http.server import ThreadingHTTPServer
import json
from pathlib import Path
import shutil
from time import time
from threading import Thread
from urllib.parse import urlsplit

from playwright.sync_api import sync_playwright
from capture import DEVICES, SETUP, TRACK_LOADS, QuietServer, instrument

HOOK = """
let clock=1000;
const ticks=(steps,draw=true)=>{
    const render=renderer.render;
    try{renderer.render=()=>{};
        for(let i=0;i<steps;i++){if(draw&&i===steps-1)renderer.render=render;frame(clock+=1000/30);}
    }finally{renderer.render=render;}
};
const doorOf=id=>city.doors.find(d=>d.id===id);
window.rooms={ticks,get city(){return zones.current==='city'&&!zones.busy&&!zones.frozen;},
    list(){return city.doors.filter(d=>d.room?.plan).map(d=>({id:d.id,s:d.b.s,w:d.room.item.w,d:d.room.item.d,h:d.room.item.h}));},
    enter(id){
        const d=doorOf(id),plan=d.room.plan,Z=d.room.item.d/2,p=plan.point(0,Z-1.5);
        detailCamera=null;garden.resumeWalk();reset();body.reset();objectActs.cancel?.();
        resident.position.set(p.x,floor(p.x,p.z),p.z);yaw=(d.room.item.r||0)+Math.PI;resident.rotation.y=d.room.item.r||0;pitch=.5;zoomScale=.77;
        for(let i=0;i<30;i++)wilderness.update(p.x,p.z);ticks(4,false);return city.venue?.s;
    },
    // Камера в метрах здания: откуда и куда.
    look(id,from,to){
        const d=doorOf(id),plan=d.room.plan,y=d.room.base,a=plan.point(from[0],from[2]),b=plan.point(to[0],to[2]);
        detailCamera=[a.x,y+from[1],a.z,b.x,y+to[1],b.z];
    },
    report(){const gl=renderer.getContext();return {venue:city.venue?.s,calls:renderer.info.render.calls,triangles:renderer.info.render.triangles,textures:renderer.info.memory.textures,error:gl.getError(),lost:gl.isContextLost()};},
    // Сколько рисует сама комната (без людей и улицы).
    cost(id){const o=doorOf(id).room.obj;let calls=0,tris=0;const mats=new Set();
        o.traverseVisible(m=>{if(!m.isMesh||m.isSkinnedMesh)return;const g=m.geometry,n=(g.index?g.index.count:g.attributes.position.count)/3;
            calls++;tris+=n*(m.isInstancedMesh?m.count:1);for(const k of [].concat(m.material))mats.add(k);});
        return {calls,tris:Math.round(tris),materials:mats.size};}
};
"""

# Точки съёмки в долях комнаты: от входа, из дальнего угла, вдоль прилавка.
def cameras(r):
    X, Z = r['w']/2, r['d']/2
    return {'eye': ([X*.55, 1.75, Z-.6], [-X*.3, 1.05, -Z*.6]),
            'corner': ([-X+.6, 2.3, -Z*.05], [X*.7, .8, -Z*.7]),
            'back': ([X*.5, 2.2, -Z*.45], [-X*.5, .8, Z*.8])}


def run(page, out, only, views, night):
    read, log = page.evaluate, {}
    rooms = read('rooms.list()')
    print([(r['id'], r['s'], r['w'], r['d']) for r in rooms], flush=True)
    for r in rooms:
        if only and r['id'] not in only and r['s'] not in only:
            continue
        name = f"{r['s']}-{r['id']}"
        if not log:   # первый перенос идёт через экран загрузки города (zones.js)
            read('id=>rooms.enter(id)', r['id'])
            for _ in range(300):
                if read('rooms.city'): break
                read('rooms.ticks(1,false)'); page.wait_for_timeout(100)
            assert read('rooms.city')
        read('id=>rooms.enter(id)', r['id'])
        # Очередь загрузки улицы может не пустеть: ждём спокойного момента, но не вечно.
        quiet, end = 0, time()+14
        while quiet < 4 and time() < end:
            read('rooms.ticks(4,false)'); page.wait_for_timeout(200)
            quiet = 0 if read('captureLoads.busy') else quiet+1
        shots = {'game': None, **cameras(r)}
        for view, cam in shots.items():
            if views and view not in views:
                continue
            if cam:
                read('([id,a,b])=>rooms.look(id,a,b)', [r['id'], *cam])
            read('rooms.ticks(%d)' % (45 if view == 'game' else 2))
            state = read('rooms.report()')
            if view == 'game':
                state['room'] = read('id=>rooms.cost(id)', r['id'])
            assert not state['lost'], state
            log[name+'-'+view] = state
            print(name, view, state, flush=True)
            page.screenshot(path=out/f'{name}-{view}.jpg', quality=88)
    return log


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('out', type=Path)
    parser.add_argument('--device', choices=DEVICES, default='pc')
    parser.add_argument('--root', type=Path, default=Path('voxel-field'))
    parser.add_argument('--only', nargs='*')
    parser.add_argument('--views', nargs='*')
    parser.add_argument('--size', nargs=2, type=int, help='другой размер окна, для скорости')
    parser.add_argument('--night', action='store_true')
    args = parser.parse_args()
    args.out.mkdir(exist_ok=True, parents=True)
    w, h, d = DEVICES[args.device]
    if args.size:
        w, h = args.size
    size = dict(width=w, height=h)
    script = TRACK_LOADS+instrument(args.root).replace('window.captureView =', HOOK+'\nwindow.captureView =')
    errors = []
    with ThreadingHTTPServer(('127.0.0.1', 0), partial(QuietServer, directory=str(args.root))) as server, sync_playwright() as pw:
        Thread(target=server.serve_forever, daemon=True).start()
        origin = 'http://127.0.0.1:'+str(server.server_port)

        def respond(route):
            req = route.request
            path = urlsplit(req.url).path
            if not req.url.startswith(origin+'/') or req.method != 'GET' or path.startswith('/api'):
                return route.abort()
            if path == '/walk/walk.js':
                return route.fulfill(content_type='application/javascript', body=script)
            route.continue_()
        browser = pw.chromium.launch(executable_path=shutil.which('chromium') or '/opt/pw-browsers/chromium-1243/chrome-linux64/chrome',
                                     args=['--enable-unsafe-swiftshader', '--disable-background-networking'])
        mobile = args.device != 'pc'
        context = browser.new_context(viewport=size, screen=size, device_scale_factor=d, is_mobile=mobile, has_touch=mobile, service_workers='block')
        context.route('**/*', respond)
        context.route_web_socket('**/*', lambda ws: ws.close())
        page = context.new_page()
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.clock.set_fixed_time('2026-06-15T%s:00:00Z' % ('19' if args.night else '12'))
        page.add_init_script(SETUP)
        try:
            page.goto(origin+'/walk/?online=0', wait_until='domcontentloaded')
            page.wait_for_function('!!window.rooms || document.querySelector("#status button")', timeout=120000)
            assert page.evaluate('!!window.rooms'), errors
            # Только мир, без кнопок и затемнений.
            page.add_style_tag(content='body *{visibility:hidden!important}canvas.shot-world{visibility:visible!important;position:fixed!important;inset:0;z-index:99999}')
            page.evaluate("[...document.querySelectorAll('canvas')].sort((a,b)=>b.clientWidth*b.clientHeight-a.clientWidth*a.clientHeight)[0].classList.add('shot-world')")
            log = run(page, args.out, args.only, args.views, args.night)
            (args.out/'run.json').write_text(json.dumps(log, indent=1, ensure_ascii=False))
        finally:
            print('errors', errors[:8])
            browser.close()
            server.shutdown()


if __name__ == '__main__':
    main()
