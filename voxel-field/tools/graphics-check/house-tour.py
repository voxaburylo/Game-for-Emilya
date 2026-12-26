"""Offline eye-level city survey. Run from voxel-field against each checkout.

python3 tools/graphics-check/house-tour.py /tmp/houses pc --all
python3 tools/graphics-check/house-tour.py /tmp/houses phone
"""
import argparse
import base64
import json
import shutil
from functools import partial
from http.server import ThreadingHTTPServer
from pathlib import Path
from threading import Thread
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright
from capture import QuietServer, SETUP, TRACK_LOADS, instrument, primed_view

HOOK = """
window.houses=cityPlan.live.houses.map(({item:o})=>{
    const {w,d}=cityPlan.dims(o);
    return {id:o.id,model:o.t==='model',w,d,r:o.r,x:o.x,z:o.z};
});
window.modelReady=i=>city.root.children.some(item=>
    item.userData.cityItem===window.houses[i].id && item.children.length);
window.eye=([i,distance,offset,aim])=>{
    const {x,z,d,r,id}=window.houses[i],si=Math.sin(r),co=Math.cos(r),dd=d/2+distance;
    // Approach the open ends of the narrow alley without hiding adjacent buildings.
    const target=id==='south-31'?2.72:id==='south-32'?-.56:0;
    const u=x+dd*si+offset*co,v=z+dd*co-offset*si;
    return [u+.65*si,v+.65*co,0,.3,.8,
        [u,ground(u,v)+1.5,v,x+d/2*si+target*co,ground(x,z)+aim,z+d/2*co-target*si]];
};
let town=0,tri=0;
const direct=renderer.renderBufferDirect.bind(renderer);
renderer.renderBufferDirect=function(c,s,g,m,o,group){
    const before=renderer.info.render.triangles,n=renderer.info.render.calls;
    direct(c,s,g,m,o,group);
    if(c!==camera)return;
    for(let p=o;p&&p!==scene;p=p.parent)if(/^city($|-)/.test(p.name)){
        town+=renderer.info.render.calls-n;
        tri+=renderer.info.render.triangles-before;
        break;
    }
};
window.houseShot=view=>{
    town=tri=0;
    const state=window.captureView(view);
    return {...state,city:town,cityTri:tri,view,
        jpg:renderer.domElement.toDataURL('image/jpeg',.91).split(',')[1]};
};
frame(1000);
"""


def view_for(o, phone):
    name = o['id']
    if name.startswith('sin-home'):
        if phone:
            return 5.9, 1.1, 2.35
        i = int(name[-1])
        if i < 2:
            return [(3.98, -.51, 1.96), (4.1, .47, 2.02)][i]
        return 4.55, (.86 if i % 2 == 0 else -.86), 1.96
    if name.startswith('sin-flat'):
        if phone:
            return 7.7, -.92, 3.25
        return 6.25, (.5 if int(name[-1]) % 2 == 0 else -.5), 2.28
    if name == 'south-31':
        return 4.2, 4.5, 2.45
    if name == 'south-32':
        return 4.1, -2.45, 2.35
    distance = max(4.3, min(9.6, o['w'] * .85))
    return distance, distance * .22, 3.1


def survey(page, dest, phone, names, extras):
    page.wait_for_function('!!window.houses')
    page.wait_for_load_state('networkidle')
    houses = page.evaluate('window.houses')
    lookup = {o['id']: i for i, o in enumerate(houses)}
    (dest / 'city.json').write_text(json.dumps(houses, indent=2))

    def record(name, view, suffix=''):
        i = lookup[name]
        view = page.evaluate('window.eye', [i, *view])
        primed_view(page, view)
        if houses[i]['model']:
            # The texture upload to the GPU finishes after the glTF loader.
            page.wait_for_function('i => window.modelReady(i)', arg=i, timeout=30000)
            page.wait_for_function('() => !captureLoads.busy')
        result = page.evaluate('window.houseShot', view)
        prefix = dest / (str(i).zfill(2) + suffix)
        prefix.with_suffix('.jpg').write_bytes(base64.b64decode(result.pop('jpg')))
        prefix.with_suffix('.json').write_text(json.dumps(result, indent=2))
        print(name, suffix, result['buffer'], result['city'], result['cityTri'], flush=True)
        assert result['city'] and not result['glError'] and not result['lost'] and result['terrain']['linked']

    for name in names or lookup:
        record(name, view_for(houses[lookup[name]], phone))
    if extras:
        for name in names[:2] + names[6:8]:
            record(name, (2.45, -.84, 1.7), '-close')
        record(names[0], (26, 1, 2.5), '-far')
        if phone:
            page.set_viewport_size(dict(width=844, height=390))
            page.locator('#graphics-mode').select_option('high', force=True)
            record(names[1], (4.25, .65, 1.95), '-high')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('output', type=Path)
    parser.add_argument('device', choices=['pc', 'phone'])
    route = parser.add_mutually_exclusive_group()
    route.add_argument('--only', nargs='+', help='Visit specific city item IDs')
    route.add_argument('--all', action='store_true', help='Survey all buildings instead of ten comparisons')
    args = parser.parse_args()
    phone = args.device == 'phone'
    dest = args.output / (args.device + ('-survey' if args.all else ''))
    dest.mkdir(parents=True, exist_ok=True)
    root = Path.cwd()
    src = TRACK_LOADS + instrument(root).replace('frame(1000);', '{' + HOOK + '}')
    assert 'window.houseShot=' in src
    names = [f'sin-home{i}' for i in range(6)] + [f'sin-flat{i}' for i in range(4)]
    with ThreadingHTTPServer(('127.0.0.1', 0), partial(QuietServer, directory=str(root))) as server:
        Thread(target=server.serve_forever, daemon=True).start()
        origin = f'http://127.0.0.1:{server.server_port}'

        def serve(route):
            url = route.request.url
            path = urlsplit(url).path
            if not url.startswith(origin + '/') or route.request.method != 'GET' or path.startswith('/api'):
                return route.abort()
            if path == '/walk/walk.js':
                return route.fulfill(content_type='application/javascript', body=src)
            return route.continue_()

        with sync_playwright() as pw:
            browser = pw.chromium.launch(executable_path=shutil.which('chromium'),
                                         args=['--enable-unsafe-swiftshader', '--disable-background-networking'])
            size = dict(width=390, height=844) if phone else dict(width=1040, height=720)
            context = browser.new_context(viewport=size, screen=size, device_scale_factor=2 if phone else 1,
                                          is_mobile=phone, has_touch=phone, service_workers='block')
            context.route('**/*', serve)
            context.route_web_socket('**/*', lambda s: s.close())
            page = context.new_page()
            page.set_default_timeout(450000)
            page.on('pageerror', lambda e: print('ERROR', e))
            page.on('console', lambda m: print(m.text[:500]) if m.type == 'error' else None)
            page.add_init_script(SETUP + "localStorage.setItem('riverside.graphics.v1','eco');")
            page.clock.set_fixed_time('2026-06-15T12:00:00Z')
            page.goto(origin + '/walk/?online=0&season=summer&hour=14&weather=clear', wait_until='domcontentloaded')
            survey(page, dest, phone, None if args.all else args.only or names, not (args.all or args.only))
            browser.close()
        server.shutdown()


if __name__ == '__main__':
    main()
