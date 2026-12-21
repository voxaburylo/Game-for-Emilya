"""Exercise a saved garden in the real offline renderer at fixed simulation times."""
import argparse
import json
import shutil
from math import floor
from pathlib import Path
from threading import Thread
from functools import partial
from http.server import ThreadingHTTPServer
from urllib.parse import urlsplit

from playwright.sync_api import sync_playwright
from capture import DEVICES, HERE, SETUP, QuietServer, instrument

PLOT = SETUP.replace("'resident'","'mark'")+"""
{
const beds=[];
function put(x,z,crop,g=1.25){
 const seconds={raspberry:90,tomato:60,carrot:45,lettuce:25,pumpkin:110,wheat:75,strawberry:60,cabbage:50,pepper:70}[crop];
 const planted=Date.now()-g*seconds*1000;
 beds.push({x,z,crop,planted,covered:planted});
}
for(let z=29;z<=32;z++){
 put(-19,z,'raspberry');
 put(-18,z,'raspberry');
}
put(-17,31,'tomato',.22);put(-17,29,'tomato',.83);put(-17,30,'raspberry',.51);
['carrot','lettuce','pumpkin','wheat','strawberry','cabbage','pepper','raspberry'].forEach((name,i)=>put(-16+i%4,29+(i>>2),name,.93));
localStorage.setItem('riverside.walk.earth.v1',JSON.stringify({beds}));
}
"""


# The same three tomatoes for both the cancellation and the fill safeguards.
CARE = SETUP.replace("'resident'", "'mark'") + """
{
    const planted=Date.UTC(2026,5,15,12)-16000;
    const beds=[31,30,29].map(z=>({x:-17,z,crop:'tomato',planted,covered:planted}));
    localStorage.setItem('riverside.walk.earth.v1',JSON.stringify({beds}));
}
"""
CARE_HOOK = """
window.bedMenu = (z=31) => life.open({x:-17,z},{clientX:innerWidth/2,clientY:innerHeight*.81});
window.gardenState = n => {
    if(n)advance(n);
    const beds=Array.from(earth.beds.values());
    return {count:beds.length, wet:beds.filter(b=>b.watered).length, busy:acts.busy,
        walking:!!target, status:!document.querySelector('#act-status').hidden,
        saved:JSON.parse(localStorage.getItem('riverside.walk.earth.v1')).beds.length,
        starts:events.filter(e=>e.act==='water'&&e.phase==='start').length};
};
"""


def check_care(page, args, device, errors):
    log = {}
    panel = page.locator('#cell-actions')

    def observe(tag, steps=0):
        state = page.evaluate('n => gardenState(n)', steps)
        log[tag] = state
        print(tag, state, flush=True)
        (args.output / f'{device}-care.json').write_text(json.dumps(log, indent=2))
        assert not errors, errors
        return state

    def open_plot():
        page.evaluate('bedMenu()')
        assert panel.is_visible()

    def choose(text):
        panel.locator('#action-list button').filter(has_text=text).first.click()

    page.evaluate("probe('start')")
    open_plot()
    log['menu'] = panel.locator('#action-list button').all_text_contents()
    panel.screenshot(path=args.output / f'{device}-menu.png')
    choose('Полить весь огород')
    # The old code started the next walk in a 350 ms wall-clock timeout.
    # Dispatch the baseline click synchronously so a slow GPU cannot miss it.
    if args.baseline:
        first = page.evaluate("""() => {
            const state = gardenState(54);
            document.querySelector('#act-status button').click();
            return state;
        }""")
        log['lowering'] = first
    else:
        first = observe('lowering', 54)
        page.locator('#act-status button').click()
    assert first['wet'] == 1 and first['status']
    # Let any old real-time continuation run before advancing simulation time.
    page.wait_for_timeout(480)
    stop = observe('stop', 45)
    if not args.baseline:
        assert not stop['busy'] and not stop['walking'] and not stop['status'] and stop['starts'] == 1
        open_plot()
        choose('Полить весь огород')
        done = observe('watered', 220)
        assert done['wet'] == done['starts'] == 3 and not done['busy']
    open_plot()
    choose('Засыпать весь огород')
    prompt = observe('first_click')
    if args.baseline:
        return
    assert prompt['saved'] == prompt['count'] == 3
    panel.screenshot(path=args.output / f'{device}-confirm.png')
    choose('Оставить')
    assert panel.is_visible()
    page.locator('#close-actions').click()
    assert not panel.is_visible()
    assert observe('cancel')['count'] == 3
    open_plot()
    choose('Засыпать грядку')
    choose('Да, засыпать')
    assert observe('single', 2)['count'] == 2
    page.evaluate('bedMenu(30)')
    choose('Засыпать весь огород')
    choose('Да, засыпать')
    cleared = observe('empty', 2)
    assert cleared['saved'] == cleared['count'] == 0 and not panel.is_visible()
    assert not errors, errors


def run(browser, args, origin, script, dev):
    width, height, dpr = DEVICES[dev]
    size = dict(width=width, height=height)
    errors = []

    def route(request):
        url = request.request.url
        path = urlsplit(url).path
        if not url.startswith(origin + '/') or path.startswith('/api/'):
            return request.abort()
        if path == '/walk/walk.js':
            return request.fulfill(body=script, content_type='application/javascript')
        request.continue_()

    with browser.new_context(viewport=size, screen=size, is_mobile=dev != 'pc', has_touch=dev != 'pc',
                             device_scale_factor=dpr, service_workers='block') as context:
        context.route('**/*', route)
        context.route_web_socket('**/*', lambda ws: ws.close())
        page = context.new_page()
        page.set_default_timeout(90000)
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.on('console', lambda m: errors.append(m.text[:800]) if m.type == 'error' else None)
        page.clock.set_fixed_time('2026-06-15T12:00:00Z')
        page.add_init_script(CARE if args.care else PLOT)
        if args.webgl1:
            page.add_init_script("""{
                const original = HTMLCanvasElement.prototype.getContext;
                HTMLCanvasElement.prototype.getContext = function(type, ...args) {
                    return type.includes('webgl2') ? null : original.call(this, type, ...args);
                };
            }""")
        page.goto(origin + '/walk/?online=0', wait_until='domcontentloaded')
        page.wait_for_function("document.querySelector('#status').hidden || document.querySelector('#status button')")
        assert page.evaluate('!!window.probe'), (errors, page.locator('#status').text_content())
        page.wait_for_load_state('networkidle')
        toggle, select = page.locator('#life-menu summary'), page.locator('#graphics-mode')
        toggle.click()
        select.select_option('eco')
        select.select_option('auto')
        toggle.click()
        assert not select.is_visible()

        if args.care:
            return check_care(page, args, dev, errors)
        modes = 'start near overhead dry begin pour wet garden picked regrown'.split()
        if dev != 'pc':
            modes += ['landscape', 'portrait']
        for kind in modes:
            viewport = [width, height]
            if kind in ('landscape', 'portrait'):
                if kind == 'landscape':
                    viewport.reverse()
                page.set_viewport_size(dict(zip(('width', 'height'), viewport)))
                page.evaluate('() => new Promise(requestAnimationFrame)')
            if kind == 'wet':
                page.clock.set_fixed_time('2026-06-15T12:00:04Z')
            if kind == 'picked':
                # Плоских кружков над огородом больше нет (T4 №2): сбор — через 3D-корзину garden-care.js.
                page.evaluate('''() => { const b = [...earth.beds.values()].find(b => b.crop === 'raspberry' && earth.growth(b) >= 1);
                    garden.startAt(b, 'harvest'); }''')
            if kind == 'regrown':
                page.clock.set_fixed_time('2026-06-15T12:02:00Z')
            state = page.evaluate('view => probe(view)', kind)
            if kind == 'begin':
                page.wait_for_function('readyCan()', timeout=30000)
            if kind in ('begin', 'start'):
                page.wait_for_load_state('networkidle')
            if kind == 'wet':
                page.clock.set_fixed_time('2026-06-15T12:00:05Z')
                state = page.evaluate("probe('wet')")
            name = args.output / f'{dev}-{kind}'
            if kind != 'begin':
                page.screenshot(path=name.with_suffix('.png'), scale='device',
                                style='body > :not(#scene,#life-hud), #life-hud > :not(#harvest-pins) {visibility:hidden!important}')
            if kind == 'start' and not args.baseline:
                assert not page.locator('.harvest-pin').count(), 'Flat harvest pin duplicates the 3D basket'
            if kind == 'picked':
                page.locator('#hero-toggle').click()
                page.locator('#produce [data-stock-group]').first.click()
                tile = page.locator('#produce [data-art="harvest-raspberry"]')
                state['icon'] = tile.evaluate("el=>getComputedStyle(el).getPropertyValue('--sheet')")
                page.locator('#pantry-close').click()
                assert not page.locator('#produce').is_visible()
            state.update(errors=errors, version=browser.version)
            name.with_suffix('.json').write_text(json.dumps(state, indent=2) + '\n')
            print(dev, kind, state['buffer'], 'ripe', state['ripe'], 'picked', state['picked'],
                  'pins', len(state['pins']), 'can', state['can'], errors, flush=True)
            assert not (errors or state['error'] or state['lost']) and state['linked']
            assert state['mode'] == 'auto' and state['viewport'] == viewport and state['dpr'] == dpr
            assert state['buffer'] == [floor(v * state['ratio']) for v in viewport]
            if args.webgl1:
                assert state['webgl'].startswith('WebGL 1')
            if args.baseline:
                continue
            for i, (x, y, _) in enumerate(state['pins']):
                assert all(abs(x-a) >= 42 or abs(y-b) >= 42 for a, b, _ in state['pins'][:i])
            if kind == 'start':
                assert state['ripe'] == 8 and state['pins']
            if kind == 'pour':
                assert state['busy'] and len(state['can']) == 1 and max(state['can'][0]) > .58
            if kind == 'wet':
                assert state['watered'] and state['wait'] > 0
                # The ripe strawberry behind Mark used to be pinned to his sleeve.
                if dev == 'phone':
                    assert not any('strawberry' in pin[2] for pin in state['pins'])
            if kind == 'picked':
                assert state['picked'] > 0 and state['ripe'] == 7 and 'harvest-raspberry.png?v=' in state['icon']
            if kind == 'regrown':
                assert state['ripe'] == 10 and state['wait'] == 0


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('output', type=Path)
    parser.add_argument('--root', type=Path, default=HERE.parents[1])
    parser.add_argument('--device', choices=DEVICES, nargs='+', default=['phone', 'pc'])
    parser.add_argument('--webgl1', action='store_true')
    parser.add_argument('--baseline', action='store_true', help='Capture a previous build without new garden assertions')
    parser.add_argument('--care', action='store_true', help='Water, cancel, resume and fill a three-bed plot')
    args = parser.parse_args()
    args.output.mkdir(parents=True, exist_ok=True)
    script = instrument(args.root).replace("frame(1000);", (HERE / 'garden.js').read_text() + "\nframe(1000);")
    if args.care:
        script = script.replace('frame(1000);', CARE_HOOK + '\nframe(1000);')
    server = ThreadingHTTPServer(('127.0.0.1', 0), partial(QuietServer, directory=str(args.root)))
    with server, sync_playwright() as pw:
        Thread(target=server.serve_forever, daemon=True).start()
        try:
            browser = pw.chromium.launch(executable_path=shutil.which('chromium'),
                                         args=['--enable-unsafe-swiftshader', '--disable-background-networking'])
            for device in args.device:
                run(browser, args, f'http://127.0.0.1:{server.server_port}', script, device)
            browser.close()
        finally:
            server.shutdown()


if __name__ == '__main__':
    main()
