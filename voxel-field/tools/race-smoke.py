"""Run from repo root with Python Playwright and Chromium. No game overrides or external traffic."""
import shutil
import sys
from functools import partial
from http.server import ThreadingHTTPServer
from pathlib import Path
from threading import Thread

from playwright.sync_api import sync_playwright

sys.path.insert(0, str(Path(__file__).parent / 'graphics-check'))
from capture import SETUP, QuietServer


def drive(page):
    wait = page.wait_for_function
    read = page.evaluate
    touch = page.context.new_cdp_session(page)

    def center(selector, finger=1):
        return read("""([selector,id])=>{
            const el=document.querySelector(selector),r=el.getBoundingClientRect();
            const x=r.x+r.width/2,y=r.y+r.height/2;
            if (!r.width || !el.contains(document.elementFromPoint(x,y))) throw Error('Covered: '+selector);
            return {x,y,id};
        }""", [selector, finger])

    def tap(selector):
        page.locator(selector).first.wait_for(state='visible')
        pos = center(selector)
        page.touchscreen.tap(pos['x'],pos['y'])

    def send(event, *points):
        touch.send('Input.dispatchTouchEvent', {'type':event,'touchPoints':list(points)})

    wait("document.querySelector('#status')?.hidden && window.walkAutos && !walkAutos.active")
    print('loaded',read("walkResident.position.toArray()"))
    # Пешком у арки: один значок, он же сажает в прокатную машину.
    wait("walkAutos && document.querySelector('#race-gate-pin') && !document.querySelector('#race-gate-pin').hidden")
    tap('#race-gate-pin')
    tap('[data-cup="ring"]')
    tap('[data-cup="solo"]')
    tap('[data-cup="start"]')
    wait("RaceTrack.active==='ring'")
    gas = center('#car-drive .gas')
    send('touchStart',gas)
    assert read('RaceTrack.hold && Math.abs(walkAutos.car.v)<.4')
    print('grid',read('[RaceTrack.active,walkAutos.car.model,walkAutos.car.v]'))
    wait('!RaceTrack.hold && walkAutos.car.v>1.5')
    print('start',read('walkAutos.car.v'))
    send('touchStart',gas,center('#car-drive .right',2))
    wait('walkAutos.car.steer>.05 && walkAutos.car.throttle>.4')
    print('two fingers',read('[walkAutos.car.v,walkAutos.car.steer]'))
    send('touchEnd')
    send('touchStart',center('#car-drive .reverse'))
    wait('walkAutos.car.brake && Math.abs(walkAutos.car.v)<.2')
    send('touchEnd')
    tap('#race-hud .rh-cancel')
    wait('!RaceTrack.active && !RaceTrack.hold')
    assert read('Math.hypot(walkAutos.car.x-raceGate.back.x,walkAutos.car.z-raceGate.back.z)<2'), 'back at the gate'
    tap('#race-gate-pin')
    tap('#cup .cup-heading button')
    wait('!RaceTrack.hold')
    tap('#autoDash .car-exit')
    wait("!walkAutos.active && document.querySelector('#pad').getBoundingClientRect().width>0")
    print('walk',read('walkResident.position.toArray()'))
    tap('#life-menu summary')
    tap('#play-close')
    wait("!document.querySelector('#life-menu').open")
    assert read("""()=>{const gl=document.querySelector('#scene canvas').getContext('webgl2');
        return !!gl && !gl.isContextLost() && !gl.getError()}""")


def run():
    with ThreadingHTTPServer(('127.0.0.1',0),partial(QuietServer,directory='voxel-field')) as server, sync_playwright() as pw:
        Thread(target=server.serve_forever,daemon=True).start()
        origin='http://127.0.0.1:'+str(server.server_port)
        browser=pw.chromium.launch(executable_path=shutil.which('google-chrome') or shutil.which('chromium'),
                                   args=['--enable-unsafe-swiftshader','--disable-background-networking','--no-sandbox'])
        ctx=browser.new_context(viewport={'width':390,'height':844},device_scale_factor=1,
                                is_mobile=True,has_touch=True,service_workers='block')
        ctx.route('**/*',lambda r:r.continue_() if r.request.url.startswith(origin+'/')
                  and '/api/' not in r.request.url and r.request.method=='GET' else r.abort())
        ctx.route_web_socket('**/*',lambda ws:ws.close())
        p=ctx.new_page()
        p.set_default_timeout(180000)
        # Use the game's own wardrobe return point at the race gate.
        p.add_init_script(SETUP+"""
            localStorage.setItem('riverside.graphics.v1','eco');
            sessionStorage.setItem('riverside.return',JSON.stringify({x:184,y:13.5,z:-121,r:0}));
        """)
        errors=[]
        p.on('pageerror',lambda e:errors.append(str(e)))
        p.on('response',lambda r:errors.append([r.status,r.url]) if r.status>=400 else None)
        p.on('console',lambda m:errors.append(m.text[:200]) if m.type=='error' else None)
        try:
            p.goto(origin+'/walk/?online=0&season=summer&hour=13&weather=clear',wait_until='domcontentloaded')
            drive(p)
            assert not errors,errors
            print('OK',browser.version)
        finally:
            print('errors',errors[:5])
            ctx.close()
            browser.close()


if __name__=='__main__':
    run()
