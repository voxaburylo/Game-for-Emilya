"""Shop and school crowd using normal movement, entry, service and exit controls."""
import argparse
from functools import partial
from http.server import ThreadingHTTPServer
import json
from pathlib import Path
import shutil
from threading import Thread
from urllib.parse import urlsplit

from playwright.sync_api import sync_playwright
from capture import DEVICES, SETUP, TRACK_LOADS, QuietServer, instrument

HOOK = """
let clock=1000;
const ticks=(steps,draw=true)=>{
    const render=renderer.render;
    try{
        renderer.render=()=>{};
        for(let i=0;i<steps;i++){
            if(draw&&i===steps-1)renderer.render=render;
            frame(clock+=1000/30);
        }
    }finally{renderer.render=render;}
};
window.trip={
    ticks,
    turn(){yaw+=Math.PI;},
    start(kind){
        const door=city.doors.find(d=>d.b.s===kind);
        garden.resumeWalk();reset();body.reset();
        const {x,z}=door;
        const back=kind==='school'?1.4:1.6;
        resident.position.set(x+door.ox*back,floor(x+door.ox*back,z+door.oz*back),z+door.oz*back);
        yaw=Math.atan2(door.ox,door.oz);resident.rotation.y=yaw+Math.PI;pitch=.43;zoomScale=.77;
        for(let i=0;i<60;i++)wilderness.update(x,z);
        ticks(5,false);
        return [door.b.s,door.b.name,x,z];
    },
    report(){
        const gl=renderer.getContext();
        const crew=scene.getObjectsByProperty('name','shop-seller').length;
        const buyers=[];scene.traverse(o=>{if(o.name.startsWith('shop-customer-'))buyers.push(o.visible);});
        return {player:resident.position.toArray().map(v=>+v.toFixed(2)),venue:city.venue?.s,seller:crew,buyers,
            dialog:document.querySelector('dialog[open]')?.innerText?.slice(0,200),
            bar:document.querySelector('#venue-bar:not([hidden])')?.innerText,
            error:gl.getError(),lost:gl.isContextLost()};
    },
    at(name,y=1.35){
        const body=scene.getObjectByName(name);
        const point=body.localToWorld(new THREE.Vector3(0,y,0)).project(camera);
        return [(1+point.x)*innerWidth/2,(1-point.y)*innerHeight/2];
    },
    ready(){return !!scene.getObjectByName('shop-seller');},
    classReady(){return (School.view?.crew?.kids.length||0)>=(matchMedia('(pointer:coarse)').matches?4:6)&&!!School.view.actor;},
    kid(i){
        const v=School.view,k=v.crew.kids[i].actor,c=v.canvas.getBoundingClientRect();
        const p=k.joints.head.getWorldPosition(new THREE.Vector3()).project(v.camera);
        return [c.left+(1+p.x)*c.width/2,c.top+(1-p.y)*c.height/2];
    },
    kids(){return School.view?.crew?.kids.map(k=>k.anim);}
};
"""

def run(page, out, before):
    read = page.evaluate
    log = {}
    def step(name, frames):
        read('n=>trip.ticks(n)', frames)
        state = read('trip.report()')
        print(name, state, flush=True)
        log[name] = state
        assert not state['error'] and not state['lost']
        page.screenshot(path=out/(name+'.jpg'), quality=90)
        return state
    def press(selector):
        page.locator(selector).first.click(timeout=5500)
    print(read('trip.start("shop")'))
    if not before:
        page.wait_for_function('trip.ready() && !captureLoads.busy', timeout=90000)
    step('shop-street', 8)
    press('#city-act')
    hall = step('shop-hall', 90)
    if not before:
        assert hall['venue']=='shop' and hall['seller']==1
        # Покупатели заходят и ходят по залу.
        busy = step('shop-busy', 600)
        assert any(busy['buyers'])
        # Повернуть камеру к прилавку, чтобы увидеть продавца.
        read('trip.turn()')
        step('shop-counter', 20)
        pos = read('trip.at("shop-seller")')
        tap = page.touchscreen.tap if read('navigator.maxTouchPoints > 0') else page.mouse.click
        tap(*pos)
        st = step('shop-seller-tap', 90)
        print('after seller tap', st)
        assert st['dialog'] and 'склад' in st['dialog'].lower() or st['player'][2] < -0.6, st
    else:
        step('shop-busy', 600)
    step('shop-late', 300)
    page.keyboard.press('Escape')
    read('trip.ticks(10,false)')
    # Школа: дверь здания открывает класс.
    print(read('trip.start("school")'))
    step('school-street', 8)
    # Дверь школы открывает класс (как в игре: School.enter).
    read('School.enter(()=>{})')
    page.wait_for_selector('#school[open]', timeout=20000)
    if not before:
        page.wait_for_function('trip.classReady()', timeout=90000)
    page.wait_for_timeout(1500)
    page.screenshot(path=out/'school-class.jpg', quality=90)
    read("document.querySelector('#school .sc-subj:not([disabled])').click()")
    page.wait_for_timeout(5000)
    page.screenshot(path=out/'school-question.jpg', quality=90)
    if not before:
        print('kids during question', read('trip.kids()'))
        if read("!!document.querySelector('#school [data-opt]')"):
            read("(()=>{const q=document.querySelectorAll('#school [data-opt]');q[0].click();})()")
            page.wait_for_timeout(500)
            print('kids after answer', read('trip.kids()'))
            page.screenshot(path=out/'school-answer.jpg', quality=90)
        page.mouse.click(*read('trip.kid(0)'))
        page.wait_for_timeout(700)
        page.screenshot(path=out/'school-kid-tap.jpg', quality=90)
        print('kids after tap', read('trip.kids()'))
    return log


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('out', type=Path)
    parser.add_argument('--device', choices=DEVICES, default='phone2')
    parser.add_argument('--root', type=Path, default=Path('voxel-field'))
    parser.add_argument('--before',action='store_true')
    parser.add_argument('--child',action='store_true')
    args=parser.parse_args()
    args.out.mkdir(exist_ok=True,parents=True)
    w,h,d=DEVICES[args.device]
    size=dict(width=w,height=h)
    script=TRACK_LOADS+instrument(args.root).replace('window.captureView =',HOOK+'\nwindow.captureView =')
    errors=[]
    with ThreadingHTTPServer(('127.0.0.1',0),partial(QuietServer,directory=str(args.root))) as server, sync_playwright() as pw:
        Thread(target=server.serve_forever,daemon=True).start()
        origin='http://127.0.0.1:'+str(server.server_port)
        def respond(route):
            req=route.request
            path=urlsplit(req.url).path
            if not req.url.startswith(origin+'/') or req.method!='GET' or path.startswith('/api'):
                return route.abort()
            if path=='/walk/walk.js':
                return route.fulfill(content_type='application/javascript',body=script)
            route.continue_()
        browser=pw.chromium.launch(executable_path=shutil.which('chromium') or '/opt/pw-browsers/chromium-1243/chrome-linux64/chrome',
            args=['--enable-unsafe-swiftshader','--disable-background-networking'])
        mobile=args.device!='pc'
        context=browser.new_context(viewport=size,screen=size,device_scale_factor=d,is_mobile=mobile,
                                    has_touch=mobile,service_workers='block')
        context.route('**/*',respond)
        context.route_web_socket('**/*',lambda ws: ws.close())
        page=context.new_page()
        page.on('pageerror',lambda e: errors.append(str(e)))
        page.on('console',lambda m: errors.append(m.text[:500]) if m.type=='error' else None)
        page.on('response',lambda r: errors.append('404 '+r.url) if r.status==404 else None)
        page.clock.set_fixed_time('2026-06-15T12:00:00Z')
        setup=SETUP.replace("'riverside.resident', 'resident'", "'riverside.resident', 'elina'") if args.child else SETUP
        page.add_init_script(setup)
        try:
            page.goto(origin+'/walk/?online=0', wait_until='domcontentloaded')
            page.wait_for_function('!!window.trip || document.querySelector("#status button")',timeout=120000)
            assert page.evaluate('!!window.trip'),errors
            result=run(page,args.out,args.before)
            # Рыбы fish-*.glb нет в репозитории и до этой правки (fishing/), это не ошибка магазина и школы.
            bad=[e for e in errors if 'WebSocket' not in e and 'fishing/fish-' not in e and 'status of 404' not in e]
            assert not bad,bad
            (args.out/'run.json').write_text(json.dumps(result,indent=2,ensure_ascii=False))
        finally:
            print('errors',errors)
            browser.close()
            server.shutdown()

if __name__=='__main__':
    main()
