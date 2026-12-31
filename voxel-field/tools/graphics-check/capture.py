"""Capture identical offline views using the real /walk/ WebGL renderer."""
import argparse
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import json
from math import floor
from pathlib import Path
import shutil
from threading import Thread
from urllib.parse import urlsplit

from playwright.sync_api import sync_playwright

HERE = Path(__file__).resolve().parent
TABLET_UA = ('Mozilla/5.0 (Linux; Android 14; Tablet) AppleWebKit/537.36 '
             '(KHTML, like Gecko) Chrome/145.0 Safari/537.36')
DEVICES = {"tablet": (1024, 768, 1.5), "phone": (393, 740, 3), "phone2": (390, 844, 2), "pc": (1920, 1080, 1)}
# Resident x/z, yaw, pitch, zoom, in walk.js units.
# Optional camera and target for inspecting details without obstacles in front.
VIEWS = {
    "river": [-4, 42, .24, .23, .60],
    "meadow": [-17, 31, -1.17, .22, .58],
    "lawn": [-15, 33, -1.17, .10, .32],
    "field": [-15, 33, 1.9, .16, .45],
    "oak": [-4, 42, .24, .23, .60, [1, 6.35, 50, -5, 8.35, 53]],
    "reeds": [-4, 42, .24, .23, .60, [-3.35, 5.7, 36.55, -2, 5.45, 39]],
    "stone": [-4, 42, .24, .23, .60, [-3.24, 5.33, 36.25, -3, 4.75, 38]],
    "vista": [-4, 42, .24, .23, .60, [-4, 16, 46, 20, 17, 30]],
    "sunward": [-4, 42, .24, .23, .60, [-4, 16, 46, -24, 26, 60]],
    "grove": [-17, 31, -1.17, .22, .58, [-22, 9.1, 33, -29, 11.25, 36]],
}
SETUP = """
    let seed = 19;
    Math.random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
    localStorage.setItem('riverside.nick', 'Graphics');
    localStorage.setItem('riverside.resident', 'resident');
    localStorage.setItem('riverside.hero.chosen', '1');
    localStorage.setItem('riverside.walk.homeplot.v1', '{"mine":["home-2-0"],"home":"home-2-0"}');
"""

# Installs before play() in the local response only. Three's GLTFLoader
# keeps the manager busy until parsing and image decoding have both finished.
# Playwright's networkidle can already be true when the resident changes rooms.
TRACK_LOADS = r"""
'use strict';
{
    const manager = THREE.DefaultLoadingManager;
    const loads = window.captureLoads = {busy:false, total:0, failed:[], models:[], art:[]};
    manager.onStart = () => { loads.busy=true; };
    manager.onLoad = () => { loads.busy=false; };
    manager.onProgress = (url, done, total) => {
        loads.total=total;
        if (url.startsWith('blob:') || url.startsWith('data:')) return;
        const path=new URL(url,location.href).pathname;
        if (/\.(glb|gltf)$/.test(path) && !loads.models.includes(path)) loads.models.push(path);
        if (path.includes('_picture_frame_') && !loads.art.includes(path)) loads.art.push(path);
    };
    manager.onError = url => loads.failed.push(url.slice(0,180));
}
"""


def primed_view(page, view):
    page.evaluate('view => window.captureView(view)', view)
    for _ in range(6):
        page.wait_for_function('() => !captureLoads.busy')
        # Let pending promise continuations attach the decoded scene clones.
        page.evaluate('() => new Promise(requestAnimationFrame)')
        result = page.evaluate("""view => {
            if (captureLoads.busy) return null;
            const total = captureLoads.total;
            const state = window.captureView(view);
            if (captureLoads.busy || captureLoads.total !== total) return null;
            return {...state, assets:captureLoads};
        }""", view)
        if result:
            if result['assets']['failed']:
                raise RuntimeError(f"Failed loading assets: {result['assets']['failed']}")
            return result
    raise RuntimeError(f'Asset loads did not settle for {view}')


class QuietServer(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


def instrument(root):
    source = (root / 'walk/walk.js').read_text()
    # Stop only the 3D loop. The 2D fallback has a separate frame() function.
    start, loop, end = source.rpartition('requestAnimationFrame(frame);')
    first = 'frame(performance.now());'
    if not loop or end.count(first) != 1:
        raise RuntimeError("walk.js changed. Check the 3D frame hook.")
    marker = 'sightTarget.value.set(fc.x,'
    if start.count(marker) != 1:
        raise RuntimeError("Check the detail camera hook in walk.js")
    start = start.replace(marker, """if (detailCamera) {
            const [x, y, z, tx, ty, tz] = detailCamera;
            camera.position.set(x, y, z);
            camera.lookAt(tx, ty, tz);
            camera.updateMatrixWorld();
        }
        """ + marker)
    return start + end.replace(first, (HERE / 'view.js').read_text())


def validate(state, viewport, device, args, name):
    errors = state['errors']
    if state['lost'] or state['glError'] or not state['terrain']['linked'] or not state['triangles']:
        errors.append('WebGL failed')
    if state['mobile'] != (device != 'pc') or state['dpr'] != DEVICES[device][2]:
        errors.append('Unexpected device')
    if state['mode'] != args.mode or state['stored'] != args.mode:
        errors.append('Mode change failed')
    if state['viewport'] != viewport or state['canvas'] != viewport:
        errors.append('Incorrect CSS size')
    if state['buffer'] != [floor(v * state['ratio']) for v in viewport]:
        errors.append('Incorrect drawing buffer size')
    if state['readout'] is not None and state['readout'].replace(' ', '') != '×'.join(map(str, state['buffer'])):
        errors.append('Incorrect dimensions in the menu')
    if args.webgl1 and not state['webgl'].startswith('WebGL 1'):
        errors.append('Expected WebGL 1')
    if args.compare:
        expected_coverage = state['webgl'].startswith('WebGL 2') and state['samples'] > 1
        if state['treeCoverage'] != expected_coverage:
            errors.append('Leaf coverage does not match WebGL multisampling')
        if state['terrain']['samplerCount'] > 16:
            errors.append('Terrain requires more than 16 fragment texture units')
        if state['readout'] is None:
            errors.append('Missing graphics size in menu')
        before = json.loads((args.compare / name.with_suffix('.json').name).read_text())
        if 'grass' in before:
            grass = state['grass']
            if (grass['hash'], grass['count']) != (before['grass']['hash'], before['grass']['count']):
                errors.append('Changed grass layout')
            if grass['uploads'] and grass['bytes'] > grass['count'] * 23 * 4:
                errors.append('Uploaded inactive grass instances')
            if not 0 < state['waterTriangles'] <= before['waterTriangles']:
                errors.append('Unexpected water coverage')
        if bool(state.get('simulated')) != bool(before.get('simulated')):
            errors.append('Mismatched quality timeline')
        if ('assets' in state) != ('assets' in before):
            errors.append('Mismatched asset priming')
        for key in ('player', 'camera', 'orientation', 'fov', 'viewport', 'dpr', 'mode'):
            if state[key] != before[key]:
                errors.append(f'Baseline mismatch in {key}')
        if 'assets' in state:
            for key in ('buffer', 'fog', 'shadows', 'samples'):
                if state[key] != before[key]:
                    errors.append(f'Baseline mismatch in {key}')


def capture(browser, args, origin, script, device):
    width, height, dpr = DEVICES[device]
    size = dict(width=width, height=height)
    errors, blocked = [], set()

    def serve_local(route):
        url = route.request.url
        parts = urlsplit(url)
        if (not url.startswith(origin + '/') or route.request.method != 'GET'
                or parts.path == '/api' or parts.path.startswith('/api/')):
            blocked.add(parts.hostname or parts.scheme)
            return route.abort()
        if parts.path == '/walk/walk.js':
            return route.fulfill(content_type='application/javascript', body=script)
        route.continue_()

    print(f"Loading {device}…", flush=True)
    with browser.new_context(viewport=size, screen=size, device_scale_factor=dpr,
                             has_touch=device != 'pc', is_mobile=device != 'pc',
                             user_agent=TABLET_UA if device == 'tablet' else None,
                             service_workers='block') as context:
        context.route('**/*', serve_local)
        context.route_web_socket('**/*', lambda socket: socket.close())
        page = context.new_page()
        page.set_default_timeout(120000)
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.on('console', lambda m: errors.append(m.text[:1000]) if m.type == 'error' else None)
        page.add_init_script(SETUP)
        if args.webgl1:
            page.add_init_script('''{
                const original = HTMLCanvasElement.prototype.getContext;
                HTMLCanvasElement.prototype.getContext = function(type, ...args) {
                    return type.includes('webgl2') ? null : original.call(this, type, ...args);
                };
            }''')
        page.clock.set_fixed_time('2026-06-15T12:00:00Z')
        page.goto(origin + '/walk/?online=0' + args.query, wait_until='domcontentloaded')
        page.wait_for_function("document.querySelector('#status').hidden || document.querySelector('#status button')")
        if not page.evaluate('!!window.captureView'):
            raise RuntimeError(f'3D startup failed or fell back to 2D. {errors} {page.url} '
                               + page.locator('#status').text_content())
        page.wait_for_load_state('networkidle')
        toggle = page.locator('#life-menu summary')
        selector = page.locator('#graphics-mode')
        def open_settings():
            toggle.click()
            settings = page.locator('#play-settings')
            if settings.is_visible():  # Keep support for baseline builds.
                settings.click()

        open_settings()
        if selector.input_value() == args.mode:
            selector.select_option('eco' if args.mode != 'eco' else 'high')
        selector.select_option(args.mode, timeout=30000)
        prefix = f'{device}-{args.mode}'
        toggle.click()

        simulated = page.evaluate('simulateRecovery()') if args.recovery else None

        def snapshot(view, suffix='', viewport=None):
            viewport = viewport or [width, height]
            if suffix:
                page.set_viewport_size(dict(zip(('width', 'height'), viewport)))
                page.evaluate('() => new Promise(requestAnimationFrame)')
            if getattr(args, 'prime', False):
                state = primed_view(page, VIEWS[view])
            else:
                if args.eval:
                    page.evaluate(args.eval)
                state = page.evaluate('view => window.captureView(view)', VIEWS[view])
            if args.check_landscape:
                pair = page.evaluate('compareLandscape()')
                state['landscape'] = pair
                if pair['changedPixels'] or pair['glError'] or not 0 < pair['filtered'] <= pair['full']:
                    errors.append(f'Unexpected landscape comparison {pair}')
            name = args.output / f'{prefix}-{view}{suffix}'
            open_settings()
            page.evaluate('() => new Promise(requestAnimationFrame)')
            state['readout'] = page.evaluate("document.getElementById('graphics-size')?.textContent")
            if not suffix and view == args.views[0]:
                page.locator('#life-menu').screenshot(path=args.output / f'{prefix}-menu.png')
            toggle.click()
            if selector.is_visible() or '#map' in page.url:
                errors.append('Cannot return to the 3D world')
            page.screenshot(path=name.with_suffix('.png'), scale='device',
                            style='body > :not(#scene) { visibility: hidden !important }')
            state.update(simulated=simulated, browser=browser.version, errors=errors, blockedOrigins=sorted(blocked))
            validate(state, viewport, device, args, name)
            name.with_suffix('.json').write_text(json.dumps(state, indent=2) + '\n')
            if errors:
                raise RuntimeError(f'{errors}. See {name}.json')
            print(name.name, 'buffer', state['buffer'], 'fog', state['fog'],
                  'samplers', state['terrain']['samplerCount'], flush=True)

        for view in args.views:
            snapshot(view)
        if args.rotate and device != 'pc':
            snapshot(args.views[0], '-landscape', [height, width])
            snapshot(args.views[0], '-portrait')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('output', type=Path)
    parser.add_argument('--root', type=Path, default=HERE.parents[1], help='voxel-field directory')
    parser.add_argument('--device', choices=DEVICES, nargs='+', default=['phone', 'pc'])
    parser.add_argument('--mode', default='auto', choices=['eco', 'auto', 'high', 'ultra'])
    parser.add_argument('--views', choices=VIEWS, nargs='+', default=['river'])
    parser.add_argument('--eval', default='', help='JavaScript to run in the page before each view (e.g. leave footprints)')
    parser.add_argument('--query', default='', help='Extra address part, e.g. "&hour=22&weather=snow" (weather.js)')
    parser.add_argument('--check-landscape', action='store_true', help='Compare full and filtered draws without advancing time')
    parser.add_argument('--webgl1', action='store_true', help='Force the WebGL 1 fallback')
    parser.add_argument('--recovery', action='store_true', help='Simulate a slowdown and 30 Hz with rare stalls')
    parser.add_argument('--prime', action='store_true', help='Load on-approach models before the measured frame')
    parser.add_argument('--rotate', action='store_true', help='Check landscape and return on the phone')
    parser.add_argument('--compare', type=Path, help='Check camera alignment against a capture directory')
    args = parser.parse_args()
    if args.recovery and args.mode != 'auto':
        parser.error('The recovery scenario uses Auto')
    if args.compare and args.compare.resolve() == args.output.resolve():
        parser.error('Choose a distinct output directory for comparison')
    args.output.mkdir(parents=True, exist_ok=True)
    script = instrument(args.root)
    if args.prime:
        script = TRACK_LOADS + script
    handler = partial(QuietServer, directory=str(args.root))
    with ThreadingHTTPServer(('127.0.0.1', 0), handler) as server, sync_playwright() as pw:
        Thread(target=server.serve_forever, daemon=True).start()
        origin = f'http://127.0.0.1:{server.server_port}'
        try:
            browser = pw.chromium.launch(executable_path=shutil.which('chromium') or shutil.which('google-chrome'),
                                         args=['--enable-unsafe-swiftshader', '--disable-background-networking'])
            for device in args.device:
                capture(browser, args, origin, script, device)
            browser.close()
        finally:
            server.shutdown()


if __name__ == '__main__':
    main()
