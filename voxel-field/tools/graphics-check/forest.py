"""Capture the woods with the real /walk/ renderer: trunks close by, the crown, the path and the far edge.

One page load for all shots. Every camera stands on the ground, looks at the
same tree or place before and after a change, and moves no game clock.
"""
import argparse
from functools import partial
from http.server import ThreadingHTTPServer
import json
from pathlib import Path
import shutil
from threading import Thread

from playwright.sync_api import sync_playwright
from capture import HERE, DEVICES, SETUP, TABLET_UA, QuietServer, instrument

# from x/z, eye above the ground; to x/z, height above the ground
PLACES = {
    "path": [[-176, -86], 1.7, [-181, -108], 3],
    "inside": [[-168, -101], 1.7, [-150, -112], 3.5],
    "bush": [[-184, -98], 1.6, [-190, -96], .3],
    "floor": [[-184, -98], 1.6, [-189, -103], .2],
    "canopy": [[-172, -96], 1.6, [-166, -102], 11],
    "edge": [[-128, -96], 2.2, [-160, -94], 4],
    "above": [[-126, -70], 17, [-176, -94], 2],
    "slope": [[-62, -186], 2, [-100, -216], 24],
}
SHOT = r"""
window.forestShot = (name, place, timing) => {
    const [from, eye, to, up] = place;
    window.captureView([from[0], from[1], 0, .3, .5, null]);
    resident.visible = false;
    const cam = [from[0], floor(from[0], from[1]) + eye, from[1], to[0], floor(to[0], to[1]) + up, to[1]];
    const r = window.captureView([from[0], from[1], 0, .3, .5, cam]);
    // Software rendering: only the ratio between two builds on one machine means anything.
    const gl = renderer.getContext(), px = new Uint8Array(4), ms = [];
    for (let i = 0; i < timing; i++) {
        const t = performance.now();
        renderer.render(scene, camera); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
        ms.push(performance.now() - t);
    }
    return {ms: Math.round(ms.sort((a, b) => a - b)[ms.length >> 1]), calls: r.calls, triangles: r.triangles, zone: walkZones.current, glError: r.glError};
};
// A tree of each kind with free space in front, always the same one.
window.scene = scene;
window.forestTree = (kind, dist, eye, up) => {
    let best = null;
    for (let gx = -30; gx < -12; gx++) for (let gz = -22; gz < -4; gz++)
        for (const p of [wilderness_field().prop(gx, gz), ...wilderness_field().extras(gx, gz)]) {
            if (!p || p.type !== kind) continue;
            for (let a = 0; a < 6.2; a += .785) {
                const x = p.x + Math.sin(a) * dist, z = p.z + Math.cos(a) * dist;
                if (!collision.free(x, z)) continue;
                let gap = 9;
                for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
                    const c = Math.floor(x / 8) + i, d = Math.floor(z / 8) + j;
                    for (const q of [wilderness_field().prop(c, d), ...wilderness_field().extras(c, d)])
                        if (q && (q.x !== p.x || q.z !== p.z)) {
                            const t = Math.max(0, Math.min(1, ((q.x - x) * (p.x - x) + (q.z - z) * (p.z - z)) / dist / dist));
                            gap = Math.min(gap, Math.hypot(q.x - x - t * (p.x - x), q.z - z - t * (p.z - z)));
                        }
                }
                const score = gap - Math.abs(floor(x, z) - floor(p.x, p.z));
                if (!best || score > best.score) best = {score, from: [x, z], to: [p.x, p.z]};
            }
        }
    return [best.from, eye, best.to, up];
};
"""


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument('output', type=Path)
    ap.add_argument('--root', type=Path, default=HERE.parents[1])
    ap.add_argument('--device', choices=DEVICES, default='pc')
    ap.add_argument('--mode', default='high')
    ap.add_argument('--query', default='&hour=12&weather=clear')
    ap.add_argument('--date', default='2026-06-15T12:00:00Z', help='The season follows the date (weather.js)')
    ap.add_argument('--timing', type=int, default=0, help='Extra draws per view, prints the median')
    ap.add_argument('--only', nargs='+')
    args = ap.parse_args()
    args.output.mkdir(parents=True, exist_ok=True)
    script = instrument(args.root)
    head, hook, tail = script.rpartition('frame(1000);')
    script = head + SHOT.replace('wilderness_field()', 'world.frontier') + hook + tail
    width, height, dpr = DEVICES[args.device]
    with ThreadingHTTPServer(('127.0.0.1', 0), partial(QuietServer, directory=str(args.root))) as server, sync_playwright() as pw:
        Thread(target=server.serve_forever, daemon=True).start()
        origin = f'http://127.0.0.1:{server.server_port}'

        def local(route):
            url = route.request.url
            if not url.startswith(origin + '/') or '/api/' in url:
                return route.abort()
            if '/walk/walk.js' in url:
                return route.fulfill(content_type='application/javascript', body=script)
            route.continue_()

        browser = pw.chromium.launch(executable_path=shutil.which('chromium') or shutil.which('google-chrome'),
                                     args=['--enable-unsafe-swiftshader', '--disable-background-networking'])
        size = dict(width=width, height=height)
        page = browser.new_context(viewport=size, screen=size, device_scale_factor=dpr, has_touch=args.device != 'pc',
                                   is_mobile=args.device != 'pc', service_workers='block',
                                   user_agent=TABLET_UA if args.device == 'tablet' else None).new_page()
        page.set_default_timeout(120000)
        page.context.route('**/*', local)
        page.context.route_web_socket('**/*', lambda s: s.close())
        page.on('pageerror', lambda e: print('ERROR', e))
        page.on('console', lambda m: print('console', m.text[:600]) if m.type == 'error' and '404' not in m.text else None)
        page.add_init_script(SETUP + f"localStorage.setItem('riverside.graphics.v1','{args.mode}');")
        page.clock.set_fixed_time(args.date)
        page.goto(origin + '/walk/?online=0' + args.query, wait_until='domcontentloaded')
        page.wait_for_function("window.forestShot && document.querySelector('#status').hidden")
        page.wait_for_load_state('networkidle')
        places = dict(PLACES)
        for kind in ('oak', 'birch', 'pine', 'spruce'):
            places['bark-' + kind] = page.evaluate(f"forestTree('forest_{kind}',2.2,1.5,1.2)")
            places['tree-' + kind] = page.evaluate(f"forestTree('forest_{kind}',9,1.6,4.6)")
        places['festive'] = page.evaluate("""() => {
            const t = scene.getObjectByName('city-tree');
            return t ? [[t.position.x + 5, t.position.z + 8], 1.8, [t.position.x, t.position.z], 4] : null;
        }""")
        places['valley'] = [[-17, 31], 2, [-29, 37], 4]
        report = {}
        for name, place in places.items():
            if not place or args.only and name not in args.only:
                continue
            report[name] = page.evaluate('([n, p, t]) => forestShot(n, p, t)', [name, place, args.timing])
            page.screenshot(path=args.output / f'{args.device}-{name}.png', scale='css',
                            style='#scene > :not(canvas), body > :not(#scene) { visibility: hidden !important }')
        (args.output / f'{args.device}.json').write_text(json.dumps(report, indent=1))
        for name, r in report.items():
            print(args.device, name, r)
        browser.close()
        server.shutdown()


if __name__ == '__main__':
    main()
