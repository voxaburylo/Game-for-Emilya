"""Repeatable local weather captures with the real game renderer.

Run from repository root, e.g.
python3 voxel-field/tools/graphics-check/weather.py /tmp/weather --views home city
Pass --root /path/to/another/voxel-field to capture a separate checkout.
"""
import argparse
import json
import math
from pathlib import Path
import shutil
import statistics
from functools import partial
from http.server import ThreadingHTTPServer
from threading import Thread
from urllib.parse import urlsplit

from playwright.sync_api import sync_playwright
from capture import DEVICES, SETUP, TRACK_LOADS, QuietServer, instrument, primed_view


HOOK = """
let detailCamera, weatherTick=1020;
window.advanceWeather=([kind,hour])=>{
    window.wxKind=kind;
    window.wxHour=hour;
    weather.state.wet=kind==='rain'?1:0;
    weather.state.snow=kind==='snow'?.9:0;
    for(let i=0;i<120;i++)weather.update(.125,{time:i/8});
};
window.measureWeather=count=>{
    const gl=renderer.getContext(),times=[];
    for(let i=0;i<count;i++){
        const start=performance.now();
        frame(weatherTick+=33.333);
        gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array(4));
        times.push(performance.now()-start);
    }
    return {times,err:gl.getError(),draws:renderer.info.render.calls,
            lights:scene.children.filter(c=>c.isLight).length};
};
window.houseLevel=()=>ground(109.72,12.04);
"""


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('output', type=Path)
    parser.add_argument('--root', type=Path, default=Path('voxel-field'))
    parser.add_argument('--device', choices=('phone2', 'pc'), default='phone2')
    parser.add_argument('--views', nargs='+', choices=('home', 'city', 'vista', 'glow', 'river', 'sky'), default=['home', 'city'])
    parser.add_argument('--weather', nargs='+', choices=('clear', 'rain', 'snow'), default=['clear', 'rain', 'snow'])
    parser.add_argument('--frames', type=int, default=30)
    parser.add_argument('--cases', nargs='+', help='kind:hour for every view, e.g. rain:12 clear:19.8 fog:7')
    parser.add_argument('--warm', type=int, default=5, help='Warm-up frames')
    parser.add_argument('--mode', choices=('eco', 'auto', 'high', 'ultra'))
    parser.add_argument('--scale', type=float, default=1, help='Smaller window for a slow software renderer, e.g. .5')
    args = parser.parse_args()
    if args.frames < 1:
        parser.error('--frames must be positive')
    args.output.mkdir(parents=True, exist_ok=True)
    w, h, dpr = DEVICES[args.device]
    w, h = round(w*args.scale), round(h*args.scale)
    mobile = args.device != 'pc'
    mode = args.mode or ('eco' if mobile else 'high')
    walk = TRACK_LOADS + instrument(args.root).replace('let detailCamera;', HOOK)
    wx = (args.root / 'walk/weather.js').read_text()
    if 'if(forced===' not in wx or 'const now=()=>clock()+shiftClock;' not in wx:
        raise RuntimeError('Check the weather clock override')
    wx = wx.replace('if(forced===', 'if(window.wxKind===').replace(
        'const now=()=>clock()+shiftClock;', 'const now=()=>144000+(window.wxHour??12)*60;')
    scripts = {'/walk/walk.js': walk, '/walk/weather.js': wx}
    server = partial(QuietServer, directory=str(args.root))
    with ThreadingHTTPServer(('127.0.0.1', 0), server) as srv, sync_playwright() as pw:
        Thread(target=srv.serve_forever, daemon=True).start()
        url = f'http://127.0.0.1:{srv.server_port}'

        def route(request):
            r = request.request
            path = urlsplit(r.url).path
            if not r.url.startswith(url + '/') or r.method != 'GET' or '/api/' in path:
                return request.abort()
            if path in scripts:
                return request.fulfill(body=scripts[path], content_type='application/javascript')
            return request.continue_()

        browser = pw.chromium.launch(executable_path=shutil.which('chromium'),
                                     args=['--enable-unsafe-swiftshader', '--disable-background-networking'])
        ctx = browser.new_context(viewport=dict(width=w, height=h), device_scale_factor=dpr,
                                  is_mobile=mobile, has_touch=mobile, service_workers='block')
        ctx.route('**/*', route)
        ctx.route_web_socket('**/*', lambda ws: ws.close())
        page = ctx.new_page()
        page.set_default_timeout(300000)
        errors = []
        page.on('pageerror', lambda error: errors.append(str(error)))
        page.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
        page.add_init_script(SETUP + f"localStorage.setItem('riverside.graphics.v1','{mode}');")
        page.clock.set_fixed_time('2026-06-15T10:00:00Z')
        page.goto(url + '/walk/?online=0', wait_until='domcontentloaded')
        page.wait_for_function('!!window.captureView')
        page.add_style_tag(content='body *:not(canvas):not(:has(canvas)){visibility:hidden!important}')
        g = page.evaluate('houseLevel()')
        views = {
            'home': [109, 19, -3, .24, .74, [107, g+6.4, 21, 109.72, g+3.2, 12.04]],
            'city': [55, 6, -1.57, .38, .8, [63, 16, 7, 35, 11.4, 5]],
            'vista': [-4, 42, .24, .23, .60, [-4, 16, 46, 20, 17, 30]],
            'glow': [-4, 42, .24, .23, .60, [-4, 44, 46, -42, 50, 72]],
            'river': [-4, 42, .24, .23, .60],
            'sky': [-4, 42, .24, .23, .6, [-4, 26, 46, -24, 34.9, 57]],
        }
        results = []
        for name in args.views:
            state = primed_view(page, views[name])
            cases = [('clear', 6.4), ('clear', 19.8), ('clear', 23)] if name == 'sky' else [
                (kind, 12) for kind in args.weather]
            if args.cases:
                cases = [(c.split(':')[0], float(c.split(':')[1])) for c in args.cases]
            for kind, hour in cases:
                page.evaluate('args=>advanceWeather(args)', [kind, hour])
                page.evaluate('measureWeather(1)')
                # Sky photos load on demand (weather.js): wait until they are on the screen.
                page.wait_for_function('()=>{const w=window.walkWeather;if(!w?.skyBusy)return true;advanceWeather([wxKind,wxHour]);return !w.skyBusy;}', polling=200)
                page.evaluate('args=>advanceWeather(args)', [kind, hour])
                warm = page.evaluate('n=>measureWeather(n)', args.warm)
                data = page.evaluate('n=>measureWeather(n)', args.frames)
                if warm['err'] or data['err'] or errors:
                    raise RuntimeError((warm, data, errors))
                times = data['times']
                data.update(view=name, weather=kind, buffer=state['buffer'], camera=state['camera'],
                            webgl=state['webgl'], mode=state['mode'], browser=browser.version,
                            warmup=warm['times'], mean=statistics.mean(times),
                            p95=sorted(times)[math.ceil(.95*len(times))-1])
                print(name, kind, data['mean'], data['p95'], flush=True)
                results.append(data)
                page.screenshot(path=args.output / f'{name}-{kind}{hour:g}.jpg', quality=94)
                (args.output / 'frames.json').write_text(json.dumps(results, indent=2))
        browser.close()


if __name__ == '__main__':
    main()
