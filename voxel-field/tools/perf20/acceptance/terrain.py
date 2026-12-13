"""Local Chromium test for the two actual Three.js terrain programs. No server writes."""
import argparse
import functools
import json
import shutil
import threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[3]


class Handler(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


def check(browser, url, case, out, repeats):
    context = browser.new_context(viewport={'width':390,'height':844}, has_touch=True,
                                  service_workers='block', device_scale_factor=1, locale='ru-RU')
    page = context.new_page()
    errors = []
    page.on('pageerror', lambda exc: errors.append((exc.stack or str(exc))[:1300]))
    page.on('console', lambda msg: errors.append(msg.text[:300]) if 'Shader Error' in msg.text
            and case in ('8','16') else None)
    # Keep browser caching enabled. Block external services at the network layer.
    cdp = context.new_cdp_session(page)
    cdp.send('Network.enable')
    cdp.send('Network.setBlockedURLs', {'urls':['https://*','wss://*','ws://*']})
    page.add_init_script('window.scenario='+json.dumps(case)+';'+Path(__file__).with_suffix('.js').read_text())
    page.goto(url+'/walk/?online=0', wait_until='commit')
    for run in range(repeats):
        try:
            if case == 'double':
                page.wait_for_selector('#status button',timeout=30000)
                assert 'землю' in page.inner_text('#load-stage')
                assert page.locator('#status button').count() == 2
            else:
                page.wait_for_function("""()=>document.querySelector('#status')?.hidden &&
                  draws.plot>0 && draws.world>0""", timeout=45000)
            stats = page.evaluate('({draws, rejected, variants})')
            print(case,run,stats,errors, flush=True)
            assert not errors
            assert bool(stats['rejected']) == (case in ('reject','double'))
            if case != 'double':
                assert set(stats['variants'].values()) == ({'full'} if case=='16' else {'compact'})
                if out and run == 0:
                    page.screenshot(path=out/(case+'.png'))
                if case == '8' and run == 0:
                    page.evaluate("terrainGL.getExtension('WEBGL_lose_context').loseContext()")
                    page.wait_for_selector('#status button',timeout=10000)
                    assert 'Прервана' in page.inner_text('#load-stage')
                    with page.expect_navigation(wait_until='commit'):
                        page.locator('#status button').first.click()
                    page.wait_for_function('()=>draws.plot>0 && draws.world>0',timeout=45000)
                    assert page.evaluate("JSON.parse(localStorage.getItem('riverside.walk.homeplot.v1')).home")=='home-2-0'
                    assert not errors
            if run+1 < repeats:
                page.reload(wait_until='commit')
        except Exception:
            print(errors,page.evaluate("({draws,rejected,variants,status:document.querySelector('#status')?.innerText})"))
            raise
    context.close()


if __name__ == '__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('--cases',nargs='+',default=['16','8','reject','double'])
    parser.add_argument('--out',type=Path)
    parser.add_argument('--repeats',type=int,default=1)
    args=parser.parse_args()
    if args.out:
        args.out.mkdir(parents=True,exist_ok=True)
    with ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Handler,directory=str(ROOT))) as server, sync_playwright() as p:
        threading.Thread(target=server.serve_forever,daemon=True).start()
        browser=p.chromium.launch(executable_path=shutil.which('chromium'),args=['--enable-unsafe-swiftshader'])
        for case in args.cases:
            check(browser,'http://127.0.0.1:'+str(server.server_port),case,args.out,args.repeats)
        browser.close()
        server.shutdown()
