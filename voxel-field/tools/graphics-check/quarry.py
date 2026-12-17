"""Offline UI regression. Run from the repo root with Playwright and Chromium.

python3 -B voxel-field/tools/graphics-check/quarry.py /tmp/quarry
The district uses its real clock. Only the isolated machinery and legacy tests
advance the yard callback in batches. Their timing is not a frame rate reading.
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
from capture import QuietServer, SETUP


KEY = 'riverside.quarry.sand.v1'
PARKED = dict(drive='jcb', jcb=dict(owned=True, x=0, z=-3, yaw=0))

# Yield only the named yard loop to the test. Loader callbacks and DOM events
# still run normally. Skip GPU submissions between snapshots, never the physics.
STEP = """
{
    let clock=performance.now();
    const raf=window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame=fn=>{
        if(fn.name==='frame'){window.quarryFrame=fn;return -1;}
        return raf(fn);
    };
    window.tick=(n=1,hz=30)=>{
        for(let i=0;i<n;i++){
            window.skipDraw=i<n-1;
            window.quarryFrame(clock+=1000/hz);
        }
    };
}
"""
DRAW = """
;{
    const Real=THREE.WebGLRenderer;
    THREE.WebGLRenderer=class extends Real{
        constructor(...args){
            super(...args);
            const render=this.render;
            this.render=(...args)=>{if(!window.skipDraw)render.apply(this,args);};
        }
    };
}
"""


def shot(p, name):
    p.screenshot(path=args.out/(name+'.jpg'), quality=88)
    print(name, p.locator('body').inner_text()[:140].replace('\n', ' '), flush=True)


def hit(p, name):
    p.locator('#'+name).click()


def state(p):
    return p.evaluate('key=>JSON.parse(localStorage.getItem(key)).shift', KEY)


def district(p, url):
    # Use the real neighbourhood, travel and family wallet.
    p.add_init_script(SETUP+"localStorage.setItem('riverside.graphics.v1','eco');")

    def wallet():
        p.wait_for_function("document.querySelector('#status')?.hidden && !!window.walkEarth")
        return p.evaluate('walkEarth.family.coins')

    def properties(tab):
        for name in ['wallet','property-open']:
            p.locator('#'+name).tap()
        p.locator('#property-dialog [data-action="'+tab+'"]').tap()
        pit = p.locator('#property-dialog [data-action="pit-sand"]')
        pit.scroll_into_view_if_needed()
        shot(p, tab)
        return pit

    p.goto(url+'/walk/?online=0')
    wallet()
    properties('business').tap()
    p.locator('#q-offer').wait_for(timeout=20000)
    # Travel may itself earn a quest reward. Check the balance shown at the gate.
    p.wait_for_function("document.querySelector('#q-offer b').textContent.includes('₵ '+walkEarth.family.coins+' ')")
    shot(p, 'sale')
    start = wallet()
    p.locator('#q-offer [data-buy]').tap()
    p.wait_for_url('**/quarry.html?site=sand&online=0')
    p.locator('#dig').wait_for()
    assert p.evaluate("JSON.parse(localStorage.getItem('riverside.walk.earth.v1')).family.coins") == start-60
    shot(p, 'start')
    button = p.locator('#dig').bounding_box()
    p.mouse.move(button['x']+36, button['y']+20)
    p.mouse.down()
    try:
        p.wait_for_function("!document.querySelector('#sell').disabled")
    finally:
        p.mouse.up()
    p.locator('#sell').tap()
    take = state(p)['business']['cash']
    assert take > 0
    for name in ['leave', 'stay', 'leave', 'take']:
        p.locator('#'+name).tap()
    p.wait_for_url('**/walk/?online=0')
    returned = wallet()
    print("Wallet", start, -60, take, returned, flush=True)
    assert returned == start-60+take
    p.locator('#q-enter').tap()
    assert not p.locator('#q-offer [data-buy]').is_visible()
    shot(p, 'returned')
    p.locator('#q-offer footer button:last-child').tap()
    properties('mine').tap()
    p.locator('#q-offer').wait_for(timeout=20000)
    assert not p.locator('#q-offer [data-buy]').is_visible()


def ready(p):
    p.wait_for_function("typeof window.quarryFrame==='function'")
    p.evaluate('tick()')


def load_yard(p, url, data):
    p.add_init_script(STEP)
    initial = json.dumps(dict(shift=data))
    p.add_init_script(f'''
        if(!localStorage.getItem("{KEY}"))
            localStorage.setItem("{KEY}",JSON.stringify({initial}));
    ''')
    src = Path('voxel-field/walk/three.min.js').read_text()
    p.route(url+'/walk/three.min.js', lambda r: r.fulfill(body=src+DRAW, content_type='application/javascript'))
    p.goto(url+'/walk/quarry.html?site=sand')
    ready(p)


def advance(p, seconds, hz=30, key=None):
    if key:
        p.keyboard.down(key)
    try:
        p.evaluate('([n,hz])=>tick(n,hz)', [round(seconds*hz), hz])
    finally:
        if key:
            p.keyboard.up(key)


def legacy(p, url):
    load_yard(p, url, dict(delivered=6500000, line=[6,6,6], blade=dict(carry=.42),
                           trip=dict(id='mill', weighed=False, m=11, lane=0, cargo=4), fleet=PARKED))
    p.wait_for_function("()=>{tick();return !document.querySelector('#cue').textContent.includes('Завантажуємо')}")
    for hz in (15, 30, 60):
        hit(p, 'order')
        hit(p, 'gate-view')
        advance(p, .25)
        advance(p, 7, hz, 'w')
        assert p.locator('#checkout').is_visible()
        p.evaluate('window.dispatchEvent(new Event("pagehide"))')
        s = state(p)
        print(hz, s['fleet']['jcb']['z'], flush=True)
        assert s['blade']['carry'] == .42 and s['trip']['m'] == 11
        assert s['business']['stage'] == 4 and s['fleet']['jcb']['z'] <= -19.3
        hit(p, 'stay')
    p.reload()
    ready(p)
    advance(p, .4)
    assert not p.locator('#checkout').is_visible()
    hit(p, 'order')
    shot(p, 'restored')
    hit(p, 'switch')
    advance(p, .25)
    assert p.locator('#dig').is_visible()
    hit(p, 'order')
    hit(p, 'switch')
    p.set_viewport_size(dict(width=844, height=390))
    advance(p, .25)
    hit(p, 'order')
    p.locator('#gate-view').scroll_into_view_if_needed()
    shot(p, 'landscape')
    hit(p, 'gate-view')
    assert not p.locator('#info').is_visible()


def plant(p, url):
    load_yard(p, url, dict(delivered=6200000, line=[0,0,0], fleet=PARKED,
                           business=dict(version=1, owned=True, cash=1000, stage=1)))
    for i, name in enumerate(['wash', 'pack', 'load']):
        hit(p, 'order')
        hit(p, 'buy')
        advance(p, .2)
        hit(p, 'operate')
        advance(p, 1)
        shot(p, name)
        advance(p, 3)
        assert state(p)['line'][i] == 6
        hit(p, 'close-work')
    for name in ['order','buy','trips','to-port']:
        hit(p, name)
    advance(p, 8, key='w')
    hit(p, 'haul-action')
    advance(p, 2)
    hit(p, 'to-yard')
    p.reload()
    ready(p)
    assert state(p)['trip']['weighed']
    for name in ['order','trips','to-port']:
        hit(p, name)
    advance(p, 10, key='w')
    shot(p, 'road')
    advance(p, 30, key='w')
    hit(p, 'haul-action')
    advance(p, 6)
    shot(p, 'arrival')
    assert state(p)['business']['cash'] == 1000-108-168-240-320+594
    hit(p, 'haul-action')
    advance(p, .25)
    assert not p.locator('#haul-view').is_visible()


def run():
    errors = []
    handler = partial(QuietServer, directory='voxel-field')
    with ThreadingHTTPServer(('127.0.0.1',0), handler) as srv, sync_playwright() as pw:
        Thread(target=srv.serve_forever, daemon=True).start()
        url = 'http://127.0.0.1:'+str(srv.server_port)
        browser = pw.chromium.launch(executable_path=shutil.which('chromium'),
                                     args=['--enable-unsafe-swiftshader','--disable-background-networking'])

        def route(r):
            if r.request.url.startswith(url+'/') and r.request.method == 'GET' and '/api/' not in urlsplit(r.request.url).path:
                return r.continue_()
            return r.abort()

        try:
            for case in (district, legacy, plant):
                if args.case and case.__name__ != args.case:
                    continue
                pc = case == plant
                size = dict(width=1920, height=1080) if pc else dict(width=390, height=844)
                ctx = browser.new_context(viewport=size, device_scale_factor=1 if pc else 2,
                                          is_mobile=not pc, has_touch=not pc, service_workers='block')
                ctx.route('**/*', route)
                ctx.route_web_socket('**/*', lambda ws: ws.close())
                p = ctx.new_page()
                p.set_default_timeout(95000)
                p.on('pageerror', lambda e: errors.append(str(e)))
                p.on('console', lambda m: errors.append(m.text[:300]) if m.type == 'error' else None)
                case(p, url)
                assert not errors, errors
                ctx.close()
        finally:
            browser.close()
            srv.shutdown()


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('out', type=Path)
    parser.add_argument('--case', choices=['district','legacy','plant'])
    args = parser.parse_args()
    args.out.mkdir(exist_ok=True, parents=True)
    run()
