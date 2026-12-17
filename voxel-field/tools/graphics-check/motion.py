"""Measure actual animation frame intervals on the local camera route."""
import argparse
import json
from functools import partial
from http.server import ThreadingHTTPServer
from math import ceil
from pathlib import Path
import shutil
from threading import Thread
from urllib.parse import urlsplit

from playwright.sync_api import sync_playwright
from capture import DEVICES, TABLET_UA, HERE, SETUP, QuietServer


def summarize(frames):
    ms = sorted(f['ms'] for f in frames)
    if not ms:
        raise RuntimeError('No frames on this lap')
    return dict(count=len(ms), seconds=round(sum(ms)/1000, 2),
                fps=round(len(ms)*1000/sum(ms), 2), p95=round(ms[ceil(.95*len(ms))-1], 2),
                over50=sum(t > 50 for t in ms), over100=sum(t > 100 for t in ms),
                triangles=round(sum(f['triangles'] for f in frames)/len(ms)),
                calls=round(sum(f['calls'] for f in frames)/len(ms), 1),
                updateBytes=round(sum(f['uploads'] for f in frames)/len(ms)),
                endBuffer=frames[-1]['buffer'])


def instrument(root):
    src = (root / 'walk/walk.js').read_text()
    entry = '    function frame(now) {'
    draw = 'if(!worldPaused)renderer.render(scene,camera);'
    if 'finally{landscape.end();}' in src:
        draw = 'finally{landscape.end();}'
    if src.count(entry) != 1 or src.count(draw) != 1:
        raise RuntimeError('Check walk.js frame hooks')
    probe = (HERE / 'motion.js').read_text()
    return src.replace(entry, probe + entry + '\n        if(!track.move(now))return;').replace(
        draw, draw + '\n        track.sampled();')


def run(browser, args, origin, profile):
    w, h, dpr = DEVICES[profile]
    mobile = profile != 'pc'
    size = dict(width=w, height=h)
    errors, blocked = [], set()
    script = instrument(args.root)

    def intercept(route):
        url = route.request.url
        if not url.startswith(origin + '/'):
            blocked.add(urlsplit(url).hostname)
            return route.abort()
        if urlsplit(url).path == '/walk/walk.js':
            return route.fulfill(content_type='application/javascript', body=script)
        route.continue_()

    print('Starting', profile, flush=True)
    with browser.new_context(viewport=size, screen=size, device_scale_factor=dpr, has_touch=mobile,
                             user_agent=TABLET_UA if profile == 'tablet' else None,
                             is_mobile=mobile, service_workers='block') as context:
        context.route('**/*', intercept)
        context.route_web_socket('**/*', lambda ws: ws.close())
        p = context.new_page()
        p.on('pageerror', lambda e: errors.append(str(e)))
        p.on('console', lambda m: errors.append(m.text[:700]) if m.type == 'error' else None)
        p.set_default_timeout(300000)
        p.add_init_script(SETUP + f"localStorage.setItem('riverside.graphics.v1','{args.mode}');")
        p.clock.set_fixed_time('2026-06-15T12:00:00Z')
        p.goto(origin + '/walk/?online=0', wait_until='domcontentloaded')
        p.wait_for_function("window.routeResult?.done || document.querySelector('#status button') || location.hash==='#map'", polling=1000)
        result = p.evaluate('window.routeResult')
        if not result or not result.get('done'):
            raise RuntimeError(f"Route failed {errors} {p.locator('#status').inner_text()}")
        result.update(browser=browser.version, viewport=size, dpr=dpr,
                      errors=errors, blockedOrigins=sorted(blocked))
        result['warmup'] = summarize([f for f in result['frames'] if not f['run']])
        result['laps'] = [summarize([f for f in result['frames'] if f['run'] == i]) for i in (1, 2, 3)]
        result['overall'] = summarize([f for f in result['frames'] if f['run']])
        (args.output / f'{profile}-motion.json').write_text(json.dumps(result, indent=2) + '\n')
        print(profile, result['gpu'], result['overall'], flush=True)
        if errors or result['lost'] or result['glError'] or result['mode'] != args.mode:
            raise RuntimeError(f'Invalid run, inspect JSON. {errors}')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('output', type=Path)
    parser.add_argument('--root', type=Path, default=HERE.parents[1])
    parser.add_argument('--mode', choices=['auto', 'high', 'eco'], default='auto')
    parser.add_argument('--device', choices=DEVICES, nargs='+', default=['phone', 'pc'])
    args = parser.parse_args()
    args.output.mkdir(exist_ok=True, parents=True)
    with ThreadingHTTPServer(('127.0.0.1', 0), partial(QuietServer, directory=str(args.root))) as http, sync_playwright() as pw:
        Thread(target=http.serve_forever, daemon=True).start()
        try:
            browser = pw.chromium.launch(executable_path=shutil.which('chromium'),
                                         args=['--enable-unsafe-swiftshader', '--disable-background-networking'])
            for device in args.device:
                run(browser, args, f'http://127.0.0.1:{http.server_port}', device)
            browser.close()
        finally:
            http.shutdown()
