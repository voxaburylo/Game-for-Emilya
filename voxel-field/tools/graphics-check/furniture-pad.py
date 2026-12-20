"""Примерка мебели (C3) и меню действий у предметов (C4) в настоящей игре без сети.

    python3 voxel-field/tools/graphics-check/furniture-pad.py OUT --device phone2
    python3 voxel-field/tools/graphics-check/furniture-pad.py OUT --device pc

Снимает: новую вещь-примерку со значками над ней, отказ (монеты не списались), покупку,
купленную вещь со значками «повернуть / переставить / продать» и меню действий у кровати,
стула, плиты и телевизора. Проверяет монеты и что меню закрывается.
"""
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

DEVICES = {**DEVICES, 'pc': (1440, 900, 1)}

HOOK = """
let padClock=1000;
window.padGhost=()=>!!furniture.ghost?.obj;
window.padSelect=id=>furniture.select(furniture.items.find(i=>i.id===id));
window.padAim=(x,z)=>furniture.tap(new THREE.Raycaster(new THREE.Vector3(x,40,z),new THREE.Vector3(0,-1,0)),new THREE.Vector3(x,floor(x,z),z));
window.padFrames=n=>{for(let i=0;i<n;i++)frame(padClock+=50);};
window.padRoom=async(list)=>{
    const x=-17,z=31,y=floor(x,z);
    garden.resumeWalk();reset();
    await furniture.ready;
    localStorage.setItem(furniture.storage,JSON.stringify(list.map(([id,dx,dz,rot])=>({id,x:x+dx,z:z+dz,y,rot:rot||0}))));
    await furniture.reload();
    resident.position.set(x+1.25,floor(x+1.25,z+1.7),z+1.7);
    resident.rotation.y=0;yaw=0;
    detailCamera=[x+4.1,y+2.45,z+2.3,x+.34,y+.8,z+.5];
    earth.family.coins=500;earth.touch?.();
    for(let i=0;i<4;i++)frame(padClock+=50);
    return furniture.items.length;
};
window.padPoint=id=>{
    const item=furniture.items.find(i=>i.id===id),r=renderer.domElement.getBoundingClientRect();
    for(const h of [.5,.3,.7,.85,.15])for(const off of [0,.2,-.2]){
        const q=new THREE.Vector3(item.x+off*item.size.x,item.y+h*item.size.y,item.z).project(camera);
        ray.setFromCamera(q,camera);
        if(furniture.pick(ray)===item)return [r.left+(1+q.x)*r.width/2,r.top+(1-q.y)*r.height/2];
    }
    throw new Error('не попасть в '+id);
};
window.padState=()=>({coins:earth.family.coins,items:furniture.items.map(i=>i.id),ghost:furniture.ghost?.id||null,
    ghostSeen:!!furniture.ghost?.obj,bar:!document.querySelector('#furn-bar').hidden,menu:!!document.querySelector('#object-acts'),
    gl:renderer.getContext().getError()});
"""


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
        page.set_default_timeout(120000)
        page.on('pageerror', lambda e: errors.append(str(e)[:300]))
        page.clock.set_fixed_time('2026-06-15T12:00:00Z')
        page.add_init_script(SETUP + "localStorage.setItem('riverside.lang','ru');")
        page.goto(origin + '/walk/?online=0', wait_until='domcontentloaded')
        page.wait_for_function("document.querySelector('#status').hidden || document.querySelector('#status button')")
        page.wait_for_load_state('networkidle')
        out = args.output

        def snap(name):
            page.evaluate('padFrames(2)')
            page.wait_for_timeout(250)
            page.screenshot(path=str(out / f'{args.device}-{name}.png'))
            log[name] = page.evaluate('padState()')
            print(name, log[name], flush=True)

        def press(sel):
            b = page.locator(sel).first
            assert b.is_visible(), sel
            b.tap() if mobile else b.click()

        def tap(point):
            page.touchscreen.tap(*point) if mobile else page.mouse.click(*point)

        page.wait_for_load_state('networkidle')
        page.evaluate('padFrames(4)')

        # C4: меню действий у предметов.
        for id, key in [('GothicBed_01', 'krovat'), ('dining_chair_02', 'stul'), ('electric_stove', 'plita'), ('Television_01', 'tv')]:
            page.evaluate('padRoom', [[id, 0, 0, 0]])
            page.wait_for_load_state('networkidle')
            page.evaluate('padFrames(4)')
            point = page.evaluate('padPoint', id)
            tap(point)
            try:
                page.wait_for_selector('#object-acts', state='attached', timeout=8000)
            except Exception:
                page.screenshot(path=str(out / f'{args.device}-fail-{key}.png'))
                print('нет меню', key, point, page.locator('#hint').inner_text())
                raise
            snap('6-menu-' + key)
            page.keyboard.press('Escape')
            page.wait_for_function("!document.querySelector('#object-acts')")
        # C3: примерка новой вещи.
        page.evaluate('padRoom', [['GothicBed_01', -1.2, -1.4, 0]])
        page.evaluate('padFrames(4)')
        start = page.evaluate('padState()')['coins']
        page.evaluate("furnitureShop.pick('ArmChair_01')")
        page.wait_for_function('()=>padGhost()')
        page.evaluate('padAim(-16.6,31.4)')
        snap('1-primerka')
        press('#furn-bar [data-f=rotate]')
        snap('2-povernuli')
        press('#furn-bar [data-f=close]')
        snap('3-otkazalis')
        st = log['3-otkazalis']
        assert st['coins'] == start and not st['ghost'] and 'ArmChair_01' not in st['items'], st
        page.evaluate("furnitureShop.pick('ArmChair_01')")
        page.wait_for_function('()=>padGhost()')
        page.evaluate('padAim(-16.6,31.4)')
        press('#furn-bar [data-f=place]')
        snap('4-kupili')
        st = log['4-kupili']
        assert st['coins'] < start and 'ArmChair_01' in st['items'], st
        page.evaluate("padSelect('ArmChair_01')")
        snap('5-kuplennaya')
        press('#furn-bar [data-f=close]')
        page.evaluate('furnitureShop.close()')
        if page.locator('#design').inner_text().strip() in ('Готово', 'Готово'):
            press('#design')
        page.evaluate('padFrames(4)')

        (out / f'{args.device}.json').write_text(json.dumps({'log': log, 'errors': errors}, ensure_ascii=False, indent=1))
        print('errors', errors)
        assert not errors


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('output', type=Path)
    parser.add_argument('--root', type=Path, default=HERE.parents[1])
    parser.add_argument('--device', choices=DEVICES, default='phone2')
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
