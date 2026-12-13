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
    tablet=case=='tablet'
    viewport={'width':854,'height':1280} if tablet else {'width':390,'height':844}
    options={'user_agent':'Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1',
             'is_mobile':True} if tablet else {}
    context = browser.new_context(viewport=viewport, has_touch=True, **options,
                                  service_workers='block', device_scale_factor=2 if case=='phone' else 1, locale='ru-RU')
    page = context.new_page()
    page.set_default_timeout(60000)
    errors = []
    page.on('pageerror', lambda exc: errors.append((exc.stack or str(exc))[:1300]))
    page.on('console', lambda msg: errors.append(msg.text[:300]) if 'Shader Error' in msg.text
            and case not in ('double','reject') else None)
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
            stats = page.evaluate('({draws, rejected, variants, samplers})')
            print(case,run,stats,errors, flush=True)
            assert not errors
            assert bool(stats['rejected']) == (case in ('reject','double'))
            if case != 'double':
                assert set(stats['samplers'])=={'plot','world'}
                assert max(stats['samplers'].values())<=(8 if case in ('legacy','8','reject') else 16)
                assert set(stats['variants'].values()) == ({'full'} if case in ('16','tablet','phone') else {'compact'})
                if out and run == 0:
                    page.screenshot(path=out/(case+'.png'))
                if case == 'legacy':
                    assert page.evaluate("terrainGL instanceof WebGLRenderingContext")
                if case in ('tablet','phone') and run==0:
                    page.set_viewport_size({'width':viewport['height'],'height':viewport['width']})
                    page.evaluate('''() => {
                        const mode=document.querySelector('#graphics-mode');
                        mode.value='auto';
                        mode.dispatchEvent(new Event('change'));
                    }''')
                    page.wait_for_function("()=>terrainGL.drawingBufferWidth>terrainGL.drawingBufferHeight")
                    page.set_viewport_size(viewport)
                    page.wait_for_function("()=>terrainGL.drawingBufferWidth<terrainGL.drawingBufferHeight")
                    page.evaluate('''() => {
                        const mode=document.querySelector('#graphics-mode');
                        mode.value='eco';
                        mode.dispatchEvent(new Event('change'));
                    }''')
                    print('orientation restored',flush=True)
                    page.locator('#design').tap()
                    page.wait_for_selector('[data-hand-tool="spade"]',timeout=15000)
                    assert page.locator('[data-shelf-tab="tools"]').get_attribute("aria-pressed")=="true"
                    print('tool shelf opened',flush=True)
                    spade=page.locator('[data-hand-tool="spade"]')
                    initial=page.evaluate("walkEarth.family.coins")
                    assert initial>=12 and 'Купить' in spade.inner_text()
                    spade.tap()
                    assert 'Вскопать' in spade.inner_text()
                    # First purchase costs 12 and completes a quest worth 10.
                    balance=initial-12+10
                    page.wait_for_function("coins=>walkEarth.family.coins===coins",arg=balance)
                    assert '₵ 12' in page.locator('#tool-shop-note').inner_text()
                    if out:
                        page.screenshot(path=out/(case+'-tools.png'))
                    spade.tap()
                    assert page.locator('#landscape-menu').is_hidden()
                    page.reload(wait_until='commit')
                    page.wait_for_function('()=>draws.plot>0 && draws.world>0 && document.querySelector("#status").hidden',timeout=45000)
                    assert page.evaluate('walkEarth.family.tools.spade')
                    assert page.evaluate('walkEarth.family.coins')==balance
                    print('spade purchase persisted',flush=True)
                    assert not errors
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
    parser.add_argument('--cases',nargs='+',choices=['16','8','legacy','tablet','phone','reject','double'],
                        default=['16','8','reject','double'])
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
