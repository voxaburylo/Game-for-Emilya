"""Offline moving-world benchmark. Run from a full Git checkout, see README.md."""
import argparse
import functools
import json
import math
import platform
import shutil
import statistics
import subprocess
import threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from playwright.sync_api import sync_playwright

HERE = Path(__file__).resolve().parent
PROFILES = {'phone': (390, 844, 2), 'tablet': (854, 1280, 1), 'desktop': (1920, 1080, 1)}
# Applied to the HTTP response only. Fail if source changes invalidate either hook.
HOOKS = {
    'walk.js': ('drawWorld();', """
        window.routeWorld(renderer, graphics.economy, resident.position, field, wilderness.chunks,
            ride, yaw, dt, {
                place(x,z) {
                    reset();
                    resident.position.set(x,ground(x,z),z);
                    wilderness.update(x,z);
                },
                go(x,z) { target=new THREE.Vector3(x,ground(x,z),z); },
                rotate(delta) { followCamera.pause(); yaw+=delta; },
                fish() { return FishingGame.open({earth,place:'bank',weather:'sunny'}); }
            });"""),
    'fishing-game.js': ('renderer.render(scene,camera);', 'window.routeFish(renderer,economy,G.state);'),
}


class Handler(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


def summary(rows):
    times = sorted(r['ms'] for r in rows)
    n = len(times)
    if not n:
        return None
    switches = []
    last = None
    for row in rows:
        config = {k: row[k] for k in ('mode', 'economy', 'width', 'height')}
        if config != last:
            switches.append(dict(end=row['end'], **config))
            last = config
    return dict(frames=n, elapsedMs=sum(times), fps=n*1000/sum(times),
                **{'p'+str(p): times[math.ceil(n*p/100)-1] for p in (50, 95, 99)},
                over50Fraction=sum(t > 50 for t in times)/n, over100Fraction=sum(t > 100 for t in times)/n,
                quality=switches,
                medians={k: statistics.median(r[k] for r in rows)
                         for k in ('calls', 'triangles', 'textures', 'geometries')})


def analyse(data, smoke):
    frames = data['frames']
    if not frames:
        data['errors'].append('No frames')
        return
    data['firstDrawMs'] = frames[0]['end']
    for prev, row in zip(frames, frames[1:]):
        row['ms'] = row['end'] - prev['end']
    route = [r for r in frames if r['phase'] in ('walk', 'bike', 'scooter')]
    data['motion'] = summary(route)
    data['fishing'] = summary([r for r in frames if r['phase'] == 'fishing'][1:])
    if 'start' not in data or 'end' not in data:
        data['errors'].append('Incomplete route')
        return
    data['windows'] = []
    if not smoke:
        for i in range(3):
            start = data['start'] + 30000*i
            data['windows'].append(summary([r for r in route if start < r['end'] <= start + 30000]))
        if not all(data['windows']):
            data['errors'].append('Empty 30s window')
        else:
            data['medianP95'] = statistics.median(r['p95'] for r in data['windows'])
    if 'returnMs' not in data or not any(r.get('state') == 'casting' for r in frames):
        data['errors'].append('Fishing or return failed')
    if not route or max(r['yaw'] for r in route) - min(r['yaw'] for r in route) < 1:
        data['errors'].append('Missing camera turn')


def run(browser, root, origin, args):
    w, h, dpr = PROFILES[args.profile]
    config = dict(mode=args.mode, vehicle=args.vehicle, smoke=args.smoke,
                  warmup=0 if args.smoke else 10000, duration=0 if args.smoke else 90000)
    context = browser.new_context(viewport=dict(width=w, height=h), device_scale_factor=dpr,
                                  has_touch=args.profile != 'desktop', service_workers='block', locale='ru-RU')
    page = context.new_page()
    errors, blocked = [], set()
    page.on('pageerror', lambda e: errors.append(str(e)[:500]))
    page.on('console', lambda m: errors.append(m.text[:500]) if m.type == 'error'
            and 'Failed to load resource' not in m.text else None)
    page.on('response', lambda r: errors.append(f'{r.status} {r.url}') if r.status >= 400 else None)
    sources = {}
    for filename, (marker, hook) in HOOKS.items():
        src = (root / 'walk' / filename).read_text()
        if src.count(marker) != 1:
            raise ValueError(f'Update benchmark hook for {filename}')
        sources[origin+'/walk/'+filename] = src.replace(marker, marker + hook)

    def route(req):
        url = req.request.url.split('?')[0]
        if not url.startswith(origin + '/'):
            blocked.add(url)
            return req.abort()
        if url in sources:
            return req.fulfill(content_type='application/javascript', body=sources[url])
        req.continue_()

    context.route('**/*', route)
    context.route_web_socket('**/*', lambda ws: ws.close())
    page.add_init_script('window.routeConfig=' + json.dumps(config) + ';' + (HERE/'probe.js').read_text())
    page.goto(origin+'/walk/?online=0&diag=1', wait_until='commit')
    try:
        page.wait_for_function('()=>window.routeData?.done', timeout=180000 if args.smoke else 350000, polling=500)
    except Exception as e:
        errors.append(str(e)[:500])
    data = page.evaluate('window.routeData')
    context.close()
    data['errors'].extend(errors)
    data.update(config=config, profile=args.profile, viewport=[w, h], dpr=dpr,
                browser=browser.version, os=platform.platform(), blocked=sorted(blocked))
    analyse(data, args.smoke)
    return data


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--out', type=Path, default=Path('route.json'))
    parser.add_argument('--smoke', action='store_true')
    parser.add_argument('--profile', choices=PROFILES, default='phone')
    parser.add_argument('--vehicle', choices=('bike', 'scooter'), default='bike')
    parser.add_argument('--mode', choices=('eco', 'auto', 'high', 'ultra'), default='auto')
    args = parser.parse_args()
    root = Path('voxel-field').resolve()
    sha = subprocess.check_output(['git', 'rev-parse', 'HEAD'], text=True).strip()
    if subprocess.check_output(['git', 'status', '--porcelain', '--', 'voxel-field/walk', 'voxel-field/ui']):
        parser.error('Choose a clean worktree for measurements')
    handler = functools.partial(Handler, directory=str(root))
    with ThreadingHTTPServer(('127.0.0.1', 0), handler) as server, sync_playwright() as pw:
        threading.Thread(target=server.serve_forever, daemon=True).start()
        browser = pw.chromium.launch(executable_path=shutil.which('chromium'), args=['--enable-unsafe-swiftshader'])
        try:
            data = run(browser, root, 'http://127.0.0.1:' + str(server.server_port), args)
        finally:
            browser.close()
            server.shutdown()
    data['sha'] = sha
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(json.dumps(data, ensure_ascii=False, indent=2))
    print(sha, data.get('motion'), 'visits', len(data['visits']), 'returnMs', data.get('returnMs'))
    if data['errors']:
        raise SystemExit(data['errors'][:10])


if __name__ == '__main__':
    main()
