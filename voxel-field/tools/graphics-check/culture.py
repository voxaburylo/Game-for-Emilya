"""Дом культуры: вход с улицы, зал, люди и все четыре занятия настоящими нажатиями."""
import argparse
from functools import partial
from http.server import ThreadingHTTPServer
import json
from pathlib import Path
import shutil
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
const house=()=>city.doors.find(d=>d.b.s==='culture');
window.trip={ticks,
    // Поставить героя в метрах здания (u вдоль фасада, v к двери), камера смотрит внутрь.
    at(u,v,turn=0,tilt=.5,zoom=.77){
        const d=house(),plan=d.room.plan,p=plan.point(u,v);garden.resumeWalk();reset();body.reset();objectActs.cancel();
        resident.position.set(p.x,floor(p.x,p.z),p.z);yaw=(d.room.item.r||0)+Math.PI+turn;resident.rotation.y=d.room.item.r||0;pitch=tilt;zoomScale=zoom;
        for(let i=0;i<40;i++)wilderness.update(p.x,p.z);ticks(3,false);return [p.x,resident.position.y,p.z];
    },
    ready(n){const c=CultureHouse.live.crew;return !!c&&c.people.length>=n&&c.people.every(w=>w.actor)&&!!CultureHouse.live.room?.props;},
    report(){const gl=renderer.getContext(),d=house(),[u,v]=d.room.plan.local(resident.position.x,resident.position.z);
        return {u:+u.toFixed(2),v:+v.toFixed(2),up:+(resident.position.y-d.room.base).toFixed(2),venue:city.venue?.s,act:objectActs.acting,dialog:!!document.querySelector('#culture[open]'),
            pins:[...document.querySelectorAll('.culture-pin')].filter(e=>!e.hidden&&!e.classList.contains('pin-crowd')).map(e=>e.dataset.act),
            people:CultureHouse.live.crew?.people.length,calls:renderer.info.render.calls,triangles:renderer.info.render.triangles,error:gl.getError(),lost:gl.isContextLost()};},
    cost(){  // сколько рисует само здание с людьми
        const root=house().room&&scene.getObjectByName('culture-seats').parent.parent;let calls=0,tris=0;const people=CultureHouse.live.crew.people.map(w=>w.body);people.forEach(b=>b.visible=false);
        root.traverseVisible(m=>{if(!m.isMesh)return;const g=m.geometry,n=(g.index?g.index.count:g.attributes.position.count)/3;calls+=Array.isArray(m.material)?m.material.length:1;tris+=n*(m.isInstancedMesh?m.count:1);});
        people.forEach(b=>b.visible=true);return {calls,tris:Math.round(tris)};}
};
"""


def run(page, out, mobile, part):
    read, log = page.evaluate, {}

    def step(name, frames=10):
        read('n=>trip.ticks(n)', frames)
        state = log[name] = read('trip.report()')
        print(name, state, flush=True)
        assert not state['error'] and not state['lost']
        page.screenshot(path=out/(name+'.jpg'), quality=88)
        return state

    def go(act):
        """Плитка занятия на афише: герой доходит сам, окно открывается на месте."""
        read('id=>CultureHouse.live.crew.go(id)', act)
        for _ in range(40):
            read('trip.ticks(20)')
            page.wait_for_timeout(60)
            if page.locator('#culture[open]').count():
                break
        page.wait_for_selector('#culture[open]', timeout=20000)

    read('trip.at(0,13,0,.16,1.25)')
    page.wait_for_timeout(4000)
    step('1-street', 30)
    read('trip.at(0,4.9)')
    page.wait_for_function('n=>{trip.ticks(1,false);return trip.ready(n)}', arg=4 if mobile else 9, timeout=240000, polling=500)
    page.wait_for_function('!captureLoads.busy', timeout=90000)
    hall = step('2-hall', 60)
    assert hall['venue'] == 'culture' and len(hall['pins']) >= 2, hall
    print('cost', read('trip.cost()'))
    read('trip.at(0,-.2,0,.42,.7)'); step('3-stage', 60)
    read('trip.at(-5,1.6,-.25,.6,.6)'); step('4-club', 30)
    read('trip.at(5.2,1.2,.3,.6,.62)'); step('5-play', 30)
    read('trip.at(-4.6,6.2,0,.35,.55)'); step('6-wall', 40)
    if part == 'look':
        return log
    read('trip.at(0,4.9)')
    read('CultureHouse.open()'); step('6-board', 5)
    page.locator('#culture .ui-tile').nth(3).click()
    for _ in range(40):
        read('trip.ticks(20)'); page.wait_for_timeout(60)
        if page.locator('#culture .cu-cards').count(): break
    page.wait_for_selector('#culture .cu-cards', timeout=20000)
    step('7-pairs', 2)
    for name in read("[...new Set([...document.querySelectorAll('[data-card]')].map(b=>b.dataset.card))]"):
        for i in (0, 1): page.locator(f'[data-card="{name}"]').nth(i).click()
    page.wait_for_selector('#culture .cu-win'); step('8-win', 2)
    page.locator('#culture .cu-go').click()
    read('''()=>{window.lit=[];const on=new Set();new MutationObserver(l=>{for(const {target:b} of l){if(!b.dataset.move)continue;
        const now=b.classList.contains('on');if(now&&!on.has(b)&&!window.mine)lit.push(b.dataset.move);now?on.add(b):on.delete(b);}})
        .observe(document.body,{subtree:true,attributes:true,attributeFilter:['class']});}''')
    go('stage'); state = step('9-show', 5)
    assert state['up'] > .4, state
    # Повторить за артистом всю цепочку: смотрим, какие кнопки загораются, и нажимаем их же.
    for n in range(1, 6):
        page.wait_for_function('n=>window.lit.length>=n', arg=n, timeout=20000)
        page.wait_for_timeout(1100); read('trip.ticks(8)')
        chain = read('lit.slice()'); assert len(chain) == n, chain
        read('window.mine=true')
        for move in chain:
            page.locator(f'[data-move="{move}"]').click(); page.wait_for_timeout(250); read('trip.ticks(6)')
        if n == 5: step('9-chain', 3)
        page.wait_for_timeout(500); read('window.lit=[];window.mine=false')
    page.wait_for_selector('#culture .cu-win', timeout=8000); page.locator('#culture .cu-go').click()
    go('club')
    box = page.locator('#culture canvas').bounding_box()
    for i, (x, y) in enumerate([(.5, .5), (.05, .05), (.5, .85), (.3, .4), (.7, .4)]):
        page.locator('#culture .cu-paints button').nth(i*2 % 10).click()
        page.mouse.click(box['x']+box['width']*x, box['y']+box['height']*y)
    step('10-paint', 2)
    page.locator('#culture .cu-go').click(); page.locator('#culture .cu-win .cu-go').click()
    go('cinema'); page.wait_for_timeout(2500); step('11-cinema', 2)
    # Досмотреть серию до конца: отметка и монеты.
    read("()=>{const v=document.querySelector('#culture video');v.playbackRate=12;v.play();}")
    page.wait_for_selector('#culture .cu-win', timeout=30000); step('11-seen', 2)
    page.locator('#culture .cu-go').click(); read('trip.ticks(60)')
    read('trip.at(-5,1.9,0,.5,.4)'); step('13-table', 30)
    read('trip.at(-4.6,6.2,0,.35,.55)'); step('12-wall', 40)
    read('trip.at(0,4)'); read('n=>trip.ticks(n)', 5)
    print(read("localStorage.getItem('riverside.walk.culture.v1')"))
    return log


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('out', type=Path)
    parser.add_argument('--device', choices=DEVICES, default='phone2')
    parser.add_argument('--part', choices=['look', 'all'], default='all')
    parser.add_argument('--night', action='store_true', help='одиннадцать вечера по часам города')
    parser.add_argument('--date', default='2026-12-22T10:00:00Z')
    parser.add_argument('--root', type=Path, default=Path('voxel-field'))
    args = parser.parse_args()
    args.out.mkdir(exist_ok=True, parents=True)
    w, h, d = DEVICES[args.device]
    size = dict(width=w, height=h)
    script = TRACK_LOADS+instrument(args.root).replace('window.captureView =', HOOK+'\nwindow.captureView =')
    errors = []
    with ThreadingHTTPServer(('127.0.0.1', 0), partial(QuietServer, directory=str(args.root))) as server, sync_playwright() as pw:
        Thread(target=server.serve_forever, daemon=True).start()
        origin = 'http://127.0.0.1:'+str(server.server_port)

        def respond(route):
            req, path = route.request, urlsplit(route.request.url).path
            if not req.url.startswith(origin+'/') or req.method != 'GET' or path.startswith('/api'):
                return route.abort()
            return route.fulfill(content_type='application/javascript', body=script) if path == '/walk/walk.js' else route.continue_()
        browser = pw.chromium.launch(executable_path=shutil.which('chromium') or '/opt/pw-browsers/chromium-1243/chrome-linux64/chrome',
                                     args=['--enable-unsafe-swiftshader', '--disable-background-networking'])
        mobile = args.device != 'pc'
        context = browser.new_context(viewport=size, screen=size, device_scale_factor=d, is_mobile=mobile, has_touch=mobile, service_workers='block')
        context.route('**/*', respond)
        context.route_web_socket('**/*', lambda ws: ws.close())
        page = context.new_page()
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.on('console', lambda m: errors.append(m.text[:500]) if m.type == 'error' else None)
        page.clock.set_fixed_time(args.date)
        page.add_init_script(SETUP)
        if args.night:
            page.add_init_script("localStorage.setItem('riverside.town.started.v1',String(Date.now()-23*60*1500))")
        try:
            page.goto(origin+'/walk/?online=0', wait_until='domcontentloaded')
            page.wait_for_function('!!window.trip || document.querySelector("#status button")', timeout=180000)
            assert page.evaluate('!!window.trip'), (page.locator('#status').inner_text(), errors)
            result = run(page, args.out, mobile, args.part)
            bad = [e for e in errors if 'WebSocket' not in e and 'status of 404' not in e]
            assert not bad, bad
            (args.out/'run.json').write_text(json.dumps(result, indent=1, ensure_ascii=False))
        except Exception:
            page.screenshot(path=args.out/'fail.jpg')
            raise
        finally:
            print('errors', errors)
            browser.close()
            server.shutdown()


if __name__ == '__main__':
    main()
