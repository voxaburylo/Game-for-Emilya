"""Offline input check from the repository root. Use --before for reference data."""
import argparse
from functools import partial
from http.server import ThreadingHTTPServer
import json
from math import dist
from pathlib import Path
import shutil
from threading import Thread
from urllib.parse import urlsplit

from playwright.sync_api import sync_playwright
from capture import SETUP, QuietServer

parser = argparse.ArgumentParser()
parser.add_argument('out', type=Path)
for name in ('before', 'live', 'map', 'webkit'):
    parser.add_argument('--' + name, action='store_true')
args = parser.parse_args()
out = args.out
out.mkdir(exist_ok=True, parents=True)
root = Path('voxel-field')
# The optional stepper advances the ordinary motion, camera and collisions.
# For --live and the 2D fallback, serve the original scripts and animation loop.
stepper = not args.live and not args.map
if stepper:
    source = (root / 'walk/walk.js').read_text()
    pre, loop, post = source.rpartition('requestAnimationFrame(frame);')
    assert loop and post.count('frame(performance.now());') == 1
    source = pre + post.replace('frame(performance.now());', """
    let time = 1000;
    frame(time);
    window.testStick = (n, hz=30) => {
        const render=renderer.render;
        try {
            renderer.render=()=>{};
            for(let i=0;i<n;i++) frame(time+=1000/hz);
        } finally { renderer.render=render; }
        return {axes:[input.right,input.forward], position:[resident.position.x,resident.position.z],
            yaw,goal:!!target,keys:[...keys],error:gl.getError(),lost:gl.isContextLost()};
    };
    """)
report = {'errors': [], 'checks': {}, 'mode': 'map' if args.map else 'live' if args.live else 'steps'}

with ThreadingHTTPServer(('127.0.0.1', 0), partial(QuietServer, directory=str(root))) as server, sync_playwright() as pw:
    Thread(target=server.serve_forever, daemon=True).start()
    origin = 'http://127.0.0.1:' + str(server.server_port)
    browser = pw.webkit.launch(executable_path=pw.webkit.executable_path) if args.webkit else pw.chromium.launch(
        executable_path=shutil.which('chromium'), args=['--enable-unsafe-swiftshader','--disable-background-networking'])
    report['browser'] = browser.version
    size = dict(width=390, height=844)
    context = browser.new_context(locale='ru-RU', viewport=size, screen=size, device_scale_factor=2,
                                  is_mobile=True, has_touch=True, service_workers='block')
    def route(r):
        path = urlsplit(r.request.url).path
        if not r.request.url.startswith(origin+'/') or '/api/' in path or r.request.method != 'GET':
            return r.abort()
        if stepper and path == '/walk/walk.js':
            return r.fulfill(content_type='application/javascript', body=source)
        return r.continue_()
    context.route('**/*', route)
    context.route_web_socket('**/*', lambda socket: socket.close())
    page = context.new_page()
    page.set_default_timeout(180000)
    page.on('pageerror', lambda error: report['errors'].append(str(error)[:250]))
    page.on('response', lambda r: report['errors'].append([urlsplit(r.url).path,r.status]) if r.status >= 400 else None)
    page.on('console', lambda m: report['errors'].append(m.text[:230]) if m.type == 'error' else None)
    page.add_init_script(SETUP + """
    localStorage.setItem('riverside.graphics.v1','eco');
    window.lostUp=false;
    // Model a lost pointer sequence without suppressing the independent Touch Events.
    for (const type of ['pointerup','lostpointercapture','pointercancel']) {
        window.addEventListener(type, e=>{if(window.lostUp)e.stopImmediatePropagation()},true);
    }
    """)
    ev = page.evaluate
    def check(name, ok, data=None):
        report['checks'][name] = {'ok': bool(ok), 'data': data}
        print(name, bool(ok), str(data)[:210], flush=True)
    def step(n=0):
        if stepper:
            return ev('n=>testStick(n)',n)
        page.wait_for_timeout(160 if n else 30)
    def centered():
        return ev("!document.querySelector('#pad i').style.transform")
    def pad_point():
        b=page.locator('#pad').bounding_box()
        return (round(b['x']+b['width']*.87), round(b['y']+b['height']*.5))
    def press():
        page.mouse.move(*pad_point())
        page.mouse.down()
        step(2)
        assert not centered(), 'stick must move'
    def stop():
        page.mouse.up()
        ev("window.dispatchEvent(new Event('blur'))")
    def measure(name):
        a,b=step(1),step(12)
        if stepper:
            dx=dist(a['position'],b['position'])
            check(name,centered() and b['axes']==[0,0] and dx<.001,dict(moved=dx,axes=b['axes']))
        else:
            check(name,centered())
    def shot(name):
        page.screenshot(path=str(out/(name+'.jpg')),quality=90)
    try:
        page.goto(origin+'/walk/?online=0'+('#map' if args.map else ''),wait_until='domcontentloaded')
        page.wait_for_function("document.querySelector('#status').hidden && document.querySelector('#scene canvas')")
        page.wait_for_selector('#pad',state='visible')
        if stepper:
            assert ev('!!window.testStick')
        report['controls']=ev("""()=>['body','#pad','#level','#wallet','#life-menu summary','#scene canvas'].map(s=>{
            const el=document.querySelector(s),css=getComputedStyle(el);return [s,css.userSelect||css.webkitUserSelect,css.touchAction]})""")
        check('unselectableHUD',all(item[1]=='none' for item in report['controls']),report['controls'])
        page.keyboard.press('Control+a')
        selected=ev("String(getSelection()).length")
        check('selection',selected==0,selected)
        shot('selection')
        ev('getSelection().removeAllRanges()')
        press()
        page.mouse.move(270,420,steps=3)
        page.mouse.up()
        measure('releaseOutside')
        press()
        ev("document.querySelector('#life-menu summary').click()")
        measure('menu')
        shot('menu')
        ev("document.querySelector('#play-close').click()")
        page.mouse.move(295,410)
        measure('afterMenu')
        stop()
        press()
        ev("window.dispatchEvent(new Event('pagehide'))")
        measure('pagehide')
        stop()
        press()
        ev("window.dispatchEvent(new Event('orientationchange'))")
        measure('orientation')
        stop()
        if stepper:
            page.keyboard.down('d')
            step(4)
            ev("document.querySelector('#life-menu summary').click()")
            measure('keyMenu')
            ev("document.querySelector('#play-close').click()")
            measure('keyAfterMenu')
            page.keyboard.up('d')
            stop()
        if not args.webkit:
            session=context.new_cdp_session(page)
            def touch(kind,*points):
                session.send('Input.dispatchTouchEvent',{'type':'touch'+kind,'touchPoints':[
                    dict(x=x,y=y,id=i,radiusX=3,radiusY=3) for i,(x,y) in points]})
            stick=(1,pad_point())
            touch('Start',stick)
            a=step(3)
            touch('Start',stick,(2,(260,420)))
            touch('Move',stick,(2,(213,448)))
            b=step(5)
            touch('End',(2,(213,448)))
            step(2)
            check('independentLook',not centered() and (not stepper or abs(b['yaw']-a['yaw'])>.02))
            touch('End')
            measure('stickUp')
            touch('Start',stick)
            step(3)
            touch('Start',stick,(2,(240,433)))
            ev('window.lostUp=true')
            touch('End',(1,stick[1]))
            ev('window.lostUp=false')
            measure('lostWhenLooking')
            touch('End')
            measure('allTouchesUp')
            # A stationary second finger can open the cell menu. Close it before
            # trying to touch the hidden pad again.
            if page.locator('#cell-actions').is_visible():
                ev("document.querySelector('#close-actions').click()")
            check('padReturns',page.locator('#pad').is_visible())
            touch('Start',(1,pad_point()))
            step(6)
            check('nextPress',not centered())
            touch('Cancel')
            measure('cancelled')
        # Use the game's own dialog in this temporary profile. Never submit to a service.
        press()
        ev("""()=>{localStorage.setItem('riverside.hero.chosen','0');void ResidentChoice.choose()}""")
        measure('residentDialog')
        stop()
        field=page.locator('.resident-choice input[name=nick]')
        field.fill('Алёна')
        field.select_text()
        editable=field.evaluate("""f=>{
            const css=getComputedStyle(f);
            return f.selectionEnd-f.selectionStart===5&&(css.userSelect||css.webkitUserSelect)!=='none';
        }""")
        page.keyboard.insert_text('Марк')
        check('editable',editable and field.input_value()=='Марк')
        if stepper:
            r=step(1)
            check('webgl',not r['error'] and not r['lost'])
        assert not report['errors'],report['errors']
        failed=[k for k,v in report['checks'].items() if not v['ok']]
        if not args.before:
            assert not failed, failed
    finally:
        (out/'report.json').write_text(json.dumps(report,ensure_ascii=False,indent=2))
        browser.close()
        server.shutdown()
