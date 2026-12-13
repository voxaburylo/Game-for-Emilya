"""Run from the repository root with Playwright and Chromium. Pass output folder and optional --desktop."""
import sys, threading, functools, shutil
from pathlib import Path
from http.server import SimpleHTTPRequestHandler,ThreadingHTTPServer
from playwright.sync_api import sync_playwright
class Handler(SimpleHTTPRequestHandler):
 def log_message(self,*a):pass
s=ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Handler,directory='voxel-field'))
threading.Thread(target=s.serve_forever,daemon=True).start()
url='http://127.0.0.1:'+str(s.server_port)
pw=sync_playwright().start()
b=pw.chromium.launch(executable_path=shutil.which('chromium'),args=['--enable-unsafe-swiftshader'])
out=Path(sys.argv[1])
out.mkdir(parents=True, exist_ok=True)
desktop='--desktop' in sys.argv
errors=[]
def shot(n):p.screenshot(path=str(out/(n+'.png')),scale='css',timeout=60000)
def go():
 p.goto(url+'/walk/?online=0',wait_until='domcontentloaded',timeout=60000)
 p.wait_for_selector('#status',state='hidden',timeout=90000)
size=dict(width=1920,height=1080) if desktop else dict(width=390,height=844)
c=b.new_context(viewport=size,device_scale_factor=1 if desktop else 2,has_touch=not desktop,service_workers='block')
c.route('**/*',lambda r:r.continue_() if r.request.url.startswith(url+'/') else r.abort())
c.route_web_socket('**/*',lambda ws:ws.close())
p=c.new_page();ev=p.evaluate
p.set_default_timeout(10000)
p.add_init_script("""localStorage.setItem('riverside.nick','Bench');localStorage.setItem('riverside.resident','resident');localStorage.setItem('riverside.hero.chosen','1');localStorage.setItem('riverside.walk.homeplot.v1','{"mine":["home-2-0"],"home":"home-2-0"}');""")
p.on('pageerror',lambda e:errors.append(e.stack))
go()
# Keep DOM animations and event handlers running while avoiding software 3D load.
ev("""()=>{const frame=requestAnimationFrame;window.requestAnimationFrame=f=>f.name==='frame'&&!document.querySelector('#fishing-game:not(.fg-in)')?(window.nextGameFrame=f,0):frame(f)}""")
def check(q):
    r=ev("""q=>{const b=document.querySelector(q),r=b.getBoundingClientRect(),hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return [b.contains(hit),r.width,r.height,hit?.outerHTML.slice(0,110)]}""",q)
    assert r[0],(q,r)
def tap(q):
    print(q,flush=True)
    target=p.locator(q).first
    if desktop:target.click()
    else:target.tap()
    p.wait_for_timeout(370)
def root():
    tabs=p.locator('#landscape-menu.shelf-root [data-shelf-tab]:visible')
    assert not p.locator('#catalog-back').is_visible()
    assert tabs.count()==7,ev("document.body.innerText.slice(-420)")
    for q in ['bag','tools','building','furniture','garden','transport','farm']:
        check('[data-shelf-tab='+q+']')
p.locator('#design').focus()
p.keyboard.press('Enter')
p.wait_for_timeout(450)
shot('root')
root()
for k in ['building','furniture','garden','farm','transport','bag','tools']:
    tap('[data-shelf-tab='+k+']')
    shot(k)
    if k in ['building','furniture']:
        assert ev("document.querySelector('#bm [aria-selected=true]').dataset.tab")==('build' if k=='building' else 'furn')
        if k=='furniture':
            tap("#bm [data-act=grid]")
            assert ev("document.querySelector('#bm').classList.contains('bm-all')")
            p.keyboard.press("Escape")
            assert not ev("document.querySelector('#bm').classList.contains('bm-all')")
            p.keyboard.press('Escape')
            p.wait_for_timeout(400)
        else:tap('#bm [data-act=sections]')
    elif k=='bag':
        tap('[data-stock-group=Инструменты]')
        p.keyboard.press('Escape')
        assert p.locator('[data-stock-group]:visible').count()==6
        tap('#bag-up')
    elif k=='tools':
        tap('[data-hand-tool=spade]')
        assert p.locator('[data-hand-tool=spade]').is_visible()
        tap('[data-hand-tool=spade]')
        for _ in range(3):ev('window.nextGameFrame(performance.now())')
        p.wait_for_timeout(400)
        shot('cancel')
        check('#area-cancel')
        if not desktop:
            check('#fold-camera')
            tap('#fold-camera')
            check('[data-cam=top]')
            shot('camera')
            check('#area-cancel')
            tap('#fold-camera')
        else:check('[data-cam=top]')
        tap('#area-cancel')
        assert ev("document.querySelector('#area-cancel').hidden")
        for _ in range(3):ev('window.nextGameFrame(performance.now())')
        tap('#design')
    else:
        if k=='garden':tap('[data-shelf-chip=seeds]')
        tap('#catalog-back')
    root()
for w,h in ([] if desktop else [(320,568),(844,390)]):
    p.set_viewport_size(dict(width=w,height=h))
    p.wait_for_timeout(400)
    shot('root'+str(w))
    root()
    tap('[data-shelf-tab=building]')
    shot('build'+str(w))
    for name in ['fold','close','sections']:check('#bm [data-act='+name+']')
    p.keyboard.press('Escape')
    p.wait_for_timeout(400)
    root()
tap('#catalog-close')
p.set_viewport_size(size)
ev("void FishingGame.open({earth:walkEarth})")
p.wait_for_selector('#fishing-game.fg-in',timeout=60000)
tap('.fg-shop')
for w,h in ([(1920,1080)] if desktop else [(390,844),(320,568),(844,390)]):
    p.set_viewport_size(dict(width=w,height=h))
    p.wait_for_timeout(500)
    shot('shop'+str(w))
    for k in ['rod','reel','bait']:
        q='.fg-shop-panel button[data-tab='+k+']'
        check(q)
        tap(q)
        assert ev("document.querySelector('.fg-tabs [aria-pressed=true]').dataset.tab")==k
    check('.fg-shop-close')
tap('.fg-shop-close')
tap('.fg-close')
b.close()
pw.stop()
s.shutdown()
assert not errors,errors
print('OK')
