"""E3: round pins over things, with the interface visible.
python3 voxel-field/tools/graphics-check/pins.py /tmp/out [--root baseline/voxel-field]"""
import argparse, shutil, sys
from functools import partial
from http.server import ThreadingHTTPServer
from pathlib import Path
from threading import Thread
from playwright.sync_api import sync_playwright
import capture

L = 9.3
VIEWS = {
    # At the shop door: the «Войти» button.
    'door': [46, 3.3, 3.14, .28, .55],
    # In front of the notice board on the square.
    'board': [57.2, 2.2, 3.14, .28, .55],
    # Six things around the resident at once (synthetic): only three nearest stay.
    'crowd': [52, 6, 0, .3, .6],
}
CROWD = """() => {
    if (!window.WorldPins) return 'no WorldPins';
    for (const [i, dx, dz] of [[0,-1.5,-2],[1,1.5,-2],[2,0,-3.2],[3,-3,-4],[4,3,-4],[5,0,-6]]) {
        const b = document.createElement('button'); b.type = 'button'; b.className = 'crowd-test';
        document.body.append(b);
        WorldPins.set(b, {icon: ['wheel','door','shop'][i % 3], label: 'test ' + i, at: {x: 52 + dx, y: 9.3 + 1.5, z: 6 + dz}});
    }
    return 'ok';
}"""


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('output', type=Path)
    ap.add_argument('--root', type=Path, default=capture.HERE.parents[1])
    args = ap.parse_args()
    args.output.mkdir(parents=True, exist_ok=True)
    script = capture.instrument(args.root)
    handler = partial(capture.QuietServer, directory=str(args.root))
    with ThreadingHTTPServer(('127.0.0.1', 0), handler) as server, sync_playwright() as pw:
        Thread(target=server.serve_forever, daemon=True).start()
        origin = f'http://127.0.0.1:{server.server_port}'
        browser = pw.chromium.launch(executable_path=shutil.which('chromium'), args=['--enable-unsafe-swiftshader'])
        for device in ('pc', 'phone2'):
            w, h, dpr = capture.DEVICES[device]
            ctx = browser.new_context(viewport=dict(width=w, height=h), device_scale_factor=dpr,
                                      has_touch=device != 'pc', is_mobile=device != 'pc', service_workers='block')

            def route(r):
                u = r.request.url
                if not u.startswith(origin + '/'):
                    return r.abort()
                if u.split('?')[0].endswith('/walk/walk.js'):
                    return r.fulfill(content_type='application/javascript', body=script)
                r.continue_()
            ctx.route('**/*', route)
            page = ctx.new_page(); page.set_default_timeout(180000)
            page.add_init_script(capture.SETUP)
            page.clock.set_fixed_time('2026-06-15T12:00:00Z')
            page.goto(origin + '/walk/?online=0', wait_until='domcontentloaded')
            page.wait_for_function('!!window.captureView')
            page.wait_for_load_state('networkidle')
            for name, view in VIEWS.items():
                if name == 'crowd':
                    print('crowd', page.evaluate(CROWD))
                for _ in range(3):
                    page.evaluate('view => window.captureView(view)', view)
                page.screenshot(path=args.output / f'{device}-{name}.png')
                shown = page.evaluate("""() => [...document.querySelectorAll('.world-pin,#city-act,#autoOffer,.tractor-pin,.harvest-pin')]
                    .filter(e => !e.hidden && getComputedStyle(e).visibility !== 'hidden' && getComputedStyle(e).display !== 'none' && e.getBoundingClientRect().width)
                    .map(e => [e.id || e.className, Math.round(e.getBoundingClientRect().width), e.getAttribute('aria-label') || e.textContent.slice(0, 30)])""")
                print(device, name, shown, flush=True)
            ctx.close()
        browser.close(); server.shutdown()


if __name__ == '__main__':
    main()
