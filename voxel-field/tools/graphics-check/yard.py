"""Двор у дома: мебель, фонари, терраса на ровном месте и на склоне, днём и ночью.

    python3 voxel-field/tools/graphics-check/yard.py OUT --device tablet
    python3 voxel-field/tools/graphics-check/yard.py OUT --root /path/to/baseline/voxel-field --hour 23

Ставит одинаковый набор дворовых вещей на свой участок без сети и снимает его с близи.
В JSON — зазор между ножками и землёй, число команд рисования и треугольников.
"""
import argparse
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
let yardClock=1000;
window.yardFrames=n=>{for(let i=0;i<n;i++)frame(yardClock+=50);};
// Самое ровное и самое наклонное свободное место участка.
window.yardSpots=()=>{
    const out=[];
    for(let x=-20;x<=2;x++)for(let z=16;z<=46;z++){
        let ok=true,low=1e9,high=-1e9;
        for(let a=-3;a<=3;a++)for(let b=-3;b<=3;b++){
            const h=floor(x+a,z+b);low=Math.min(low,h);high=Math.max(high,h);
            if(rootCover(x+a,z+b)<.6||field.trailDistance?.(x+a,z+b)<1||h<riverLevel+.6)ok=false;
        }
        if(ok)out.push({x,z,drop:high-low});
    }
    out.sort((a,b)=>a.drop-b.drop);
    return {flat:out[0],slope:out.filter(o=>o.drop<2.2).at(-1),n:out.length};
};
window.yardPlace=async({x,z},list,view)=>{
    garden.resumeWalk();reset();await furniture.ready;
    localStorage.setItem(furniture.storage,JSON.stringify(list.map(([id,dx,dz,rot,on])=>
        ({id,x:x+dx,z:z+dz,y:on?floor(x+on[1],z+on[2])+on[0]:floor(x+dx,z+dz),rot:rot||0}))));
    await furniture.reload();
    resident.position.set(x+view.hero[0],floor(x+view.hero[0],z+view.hero[1]),z+view.hero[1]);
    resident.rotation.y=view.turn||0;yaw=0;
    const [cx,cy,cz,tx,ty,tz]=view.camera,y=floor(x,z);
    detailCamera=[x+cx,Math.max(y+cy,floor(x+cx,z+cz)+.5),z+cz,x+tx,y+ty,z+tz];
    for(let i=0;i<60;i++){wilderness.update(x,z);grassBlades.update(x,z);}
    yardFrames(2);weather?.update(6,{player:resident.position});yardFrames(2);   // фонари проверяются раз в 5 с
};
// Зазор под углами вещи: плюс — висит, минус — утонула.
window.yardGaps=()=>furniture.items.map(o=>{
    o.obj.updateMatrixWorld(true);
    const gaps=[];
    for(const a of [-1,1])for(const b of [-1,1]){
        const p=new THREE.Vector3(a*(o.size.x/2-.04),0,b*(o.size.z/2-.04)).applyMatrix4(o.obj.matrixWorld);
        gaps.push(+(p.y-floor(p.x,p.z)).toFixed(3));
    }
    return {id:o.id,gaps};
});
window.yardNear=()=>{const c=yardChair(),x=c.x+Math.sin(c.rot)*.9+.3,z=c.z+Math.cos(c.rot)*.9+.3;resident.position.set(x,floor(x,z),z);};
window.yardChair=()=>furniture.items.find(o=>o.id==='plastic_monobloc_chair_01');
window.yardSeat=()=>({hero:resident.position.toArray(),chair:yardChair().obj.position.toArray(),anim:selfAnim,
    // Высота бедра над сиденьем стула под ним, м.
    lap:(()=>{const h=person.joints.thighr.getWorldPosition(new THREE.Vector3()),c=yardChair();
        for(const d of [0,.03,-.03]){const r=new THREE.Raycaster(new THREE.Vector3(c.x+d,h.y+1,c.z),new THREE.Vector3(0,-1,0)),q=r.intersectObject(c.obj,true)[0];
            if(q)return +(h.y-q.point.y).toFixed(3);}})()});
window.yardStats=()=>({calls:renderer.info.render.calls,triangles:renderer.info.render.triangles,programs:renderer.info.programs.length,
    gl:renderer.getContext().getError()});
"""

SET = [
    ['small_wooden_table_01', -.9, .3, 0], ['plastic_monobloc_chair_01', .2, .5, 4.4], ['plastic_monobloc_chair_01', -2, .4, 1.6],
    ['painted_wooden_bench', 1.7, -1.1, -.4], ['planter_box_03', -1.4, -1.6, 0], ['planter_box_01', .1, -1.7, 0],
    ['potted_plant_01', 2.6, .6, 0], ['garden_gnome', 1.2, .9, .3], ['wooden_lantern_01', .6, 1.3, .2],
    ['wooden_lantern_01', -1.1, .3, .4, [.613, -.9, .3]],   # на столе: [высота, стол x, z]
]
VIEWS = {
    'flat': dict(hero=[3.4, -1.6], turn=-1.2, camera=[1.2, 1.9, 4.7, -.1, .35, -.3]),
    'near': dict(hero=[3.4, -1.6], turn=-1.2, camera=[-1.6, 1.5, 1.6, -1.1, .5, -1.2]),
    'slope': dict(hero=[3.4, -1.6], turn=-1.2, camera=[1.2, 1.9, 4.7, -.1, .35, -.3]),
}


def run(browser, origin, args):
    source = instrument(args.root)
    assert source.count('frame(1000);') == 1
    script = source.replace('frame(1000);', HOOK + 'frame(1000);')
    width, height, dpr = DEVICES[args.device]
    mobile = args.device != 'pc'
    size = dict(width=width, height=height)
    errors, log = [], {}

    def route(r):
        path = urlsplit(r.request.url).path
        if not r.request.url.startswith(origin + '/') or path.startswith('/api/') or r.request.method != 'GET':
            return r.abort()
        if path == '/walk/walk.js':
            return r.fulfill(content_type='application/javascript', body=script)
        r.continue_()

    with browser.new_context(viewport=size, screen=size, device_scale_factor=dpr, is_mobile=mobile, has_touch=mobile,
                             service_workers='block', locale='ru-RU') as context:
        context.route('**/*', route)
        context.route_web_socket('**/*', lambda ws: ws.close())
        page = context.new_page()
        page.set_default_timeout(180000)
        page.on('pageerror', lambda e: errors.append(str(e)[:300]))
        page.clock.set_fixed_time('2026-06-15T12:00:00Z')
        page.add_init_script(SETUP)
        page.goto(f'{origin}/walk/?online=0&weather={args.weather}&hour={args.hour}&season={args.season}', wait_until='domcontentloaded')
        page.wait_for_function("document.querySelector('#status').hidden || document.querySelector('#status button')")
        page.wait_for_load_state('networkidle')
        page.add_style_tag(content='body>*:not(canvas):not(:has(canvas)){visibility:hidden!important}')
        spots = page.evaluate('yardSpots()')
        print(spots, flush=True)
        for name in args.views:
            page.evaluate('([s,l,v])=>yardPlace(s,l,v)', [spots.get(name, spots['flat']), SET, VIEWS[name]])
            page.wait_for_load_state('networkidle')
            page.wait_for_timeout(500)
            page.evaluate('yardFrames(30)' if args.settle else 'yardFrames(6)')
            page.screenshot(path=str(args.output / f'{args.device}-{name}-{args.hour}.png'))
            log[name] = dict(spot=spots.get(name, spots['flat']), gaps=page.evaluate('yardGaps()'), **page.evaluate('yardStats()'))
            if args.sit:
                page.evaluate("yardNear();objectActs.tap(null,null,null,yardChair())")
                page.wait_for_selector('#object-acts', state='attached')
                print(page.evaluate("document.querySelector('#object-acts').innerText"), flush=True)
                page.evaluate("[...document.querySelectorAll('#object-acts button')].find(b=>/сес|сид|сіс|відпоч|отдох/i.test(b.textContent+b.getAttribute('aria-label'))).click()")
                page.evaluate('yardFrames(170)')
                log[name]['seat'] = page.evaluate('yardSeat()')
                page.screenshot(path=str(args.output / f'{args.device}-{name}-sit.png'))
            print(name, json.dumps(log[name], ensure_ascii=False), flush=True)
        (args.output / f'{args.device}-{args.hour}.json').write_text(json.dumps({'log': log, 'errors': errors}, ensure_ascii=False, indent=1))
        print('errors', errors)
        assert not errors


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('output', type=Path)
    parser.add_argument('--root', type=Path, default=HERE.parents[1])
    parser.add_argument('--device', choices=DEVICES, default='tablet')
    parser.add_argument('--hour', default='13')
    parser.add_argument('--season', default='summer')
    parser.add_argument('--weather', default='clear')
    parser.add_argument('--sit', action='store_true', help='посадить жителя на садовый стул')
    parser.add_argument('--settle', action='store_true')
    parser.add_argument('--views', nargs='+', choices=VIEWS, default=list(VIEWS))
    args = parser.parse_args()
    args.output.mkdir(parents=True, exist_ok=True)
    handler = partial(QuietServer, directory=str(args.root))
    with ThreadingHTTPServer(('127.0.0.1', 0), handler) as server, sync_playwright() as pw:
        Thread(target=server.serve_forever, daemon=True).start()
        browser = pw.chromium.launch(executable_path=shutil.which('chromium') or shutil.which('google-chrome'),
                                     args=['--enable-unsafe-swiftshader', '--disable-background-networking'])
        try:
            run(browser, f'http://127.0.0.1:{server.server_port}', args)
        finally:
            browser.close()
            server.shutdown()


if __name__ == '__main__':
    main()
