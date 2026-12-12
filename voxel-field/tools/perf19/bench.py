"""Run from repo root. Requires Python 3.10+, Playwright, Chromium."""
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

TOOLS = Path(__file__).resolve().parent


class Handler(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


def summary(rows):
    times = [row['frameMs'] for row in rows]
    total = sum(times)
    return dict(frames=len(times), ms=total, fps=1000*len(times)/total,
                p95=sorted(times)[math.ceil(len(times)*.95)-1],
                over50=sum(t>50 for t in times), over100=sum(t>100 for t in times),
                resolution=sorted({(r['width'], r['height']) for r in rows}),
                medians={k:statistics.median(row[k] for row in rows)
                         for k in ['calls','triangles','textures','renderMs','worldMs']})


def run(browser, origin, profile, args):
    w,h,dpr = (390,844,2) if profile=='phone' else (1920,1080,1)
    context = browser.new_context(viewport=dict(width=w,height=h),device_scale_factor=dpr,
                                  has_touch=dpr==2,service_workers='block',locale='ru-RU')
    page = context.new_page()
    failures, blocked = [], set()
    page.on('pageerror', lambda error: failures.append(str(error)[:500]))
    page.on('console',lambda msg: failures.append(msg.text[:500]) if
            msg.type=='error' and 'Shader Error' in msg.text else None)

    def route(req):
        url = req.request.url
        if not url.startswith(origin+'/'):
            blocked.add(url.split('?')[0])
            return req.abort()
        if url.split('?')[0]==origin+'/walk/render-quality.js':
            original=Path('voxel-field/walk/render-quality.js').read_text()
            return req.fulfill(content_type='application/javascript',
                               body=original+'\n;'+(TOOLS/'probe.js').read_text())
        req.continue_()

    context.route('**/*',route)
    context.route_web_socket('**/*',lambda ws: ws.close())
    page.add_init_script("""
        let seed=19;
        Math.random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
        localStorage.setItem('riverside.nick','Bench');
        localStorage.setItem('riverside.resident','resident');
        localStorage.setItem('riverside.hero.chosen','1');
        localStorage.setItem('riverside.walk.homeplot.v1','{"mine":["home-2-0"],"home":"home-2-0"}');
        localStorage.setItem('riverside.graphics.v1',MODE);
    """.replace('MODE',json.dumps(args.mode)))
    page.goto(origin+'/walk/?online=0',wait_until='commit')
    try:
        page.wait_for_function("""()=>window.perf19?.frames.length>=2 && document.querySelector('#status').hidden""",
                               timeout=90000)
    except Exception:
        print(failures, page.locator('#status').text_content(), page.url,flush=True)
        raise
    ready=page.evaluate('perf19.frames[0]')
    print(profile,'first draw',ready,flush=True)
    if not ready['triangles'] or failures:
        raise RuntimeError(str(failures) or 'Empty scene')
    if args.smoke:
        context.close()
        return
    page.wait_for_function('()=>perf19.frames.at(-1).end-perf19.frames[0].end>=10000',timeout=60000)
    page.screenshot(path=args.out/(profile+'.png'),timeout=60000)
    start=page.evaluate('perf19.frames.length-1')
    for n in range(3):
        page.wait_for_function('(i)=>perf19.frames.at(-1).end-perf19.frames[i].end>=30000',
                               arg=start,timeout=90000,polling=500)
        report=page.evaluate('perf19')
        frames=report['frames']
        for prev,row in zip(frames,frames[1:]):
            row['frameMs']=row['end']-prev['end']
        if n==0:
            runs=[]
        runs.append(dict(first=start+1,last=len(frames)-1,**summary(frames[start+1:])))
        start=len(frames)-1
        report.update(runs=runs,profile=profile,width=w,height=h,dpr=dpr,mode=args.mode,
                      firstDrawMs=ready['end'],browser=browser.version,os=platform.platform(),
                      errors=failures,blocked=sorted(blocked),
                      sha=subprocess.check_output(['git','rev-parse','HEAD'],text=True).strip())
        (args.out/(profile+'.json')).write_text(json.dumps(report,indent=2,ensure_ascii=False))
        print(profile,n+1,runs[-1],flush=True)
    context.close()
    if failures:
        raise RuntimeError(str(failures))


def main():
    parser=argparse.ArgumentParser()
    parser.add_argument('--out',type=Path,default=Path('bench-results'))
    parser.add_argument('--smoke',action='store_true')
    parser.add_argument('--profile',choices=['phone','desktop','both'],default='both')
    parser.add_argument('--mode',choices=['eco','auto','high','ultra'],default='auto')
    args=parser.parse_args()
    if not args.smoke:
        args.out.mkdir(parents=True,exist_ok=True)
    handler=functools.partial(Handler,directory='voxel-field')
    with ThreadingHTTPServer(('127.0.0.1',0),handler) as server, sync_playwright() as p:
        threading.Thread(target=server.serve_forever,daemon=True).start()
        browser=p.chromium.launch(executable_path=shutil.which('chromium'),headless=True,
                                  args=['--enable-unsafe-swiftshader'])
        try:
            for profile in (['phone','desktop'] if args.profile=='both' else [args.profile]):
                run(browser,'http://127.0.0.1:'+str(server.server_port),profile,args)
        finally:
            browser.close()
            server.shutdown()


if __name__=='__main__':
    main()
