"""Offline walk through the clinic using normal movement, entry, service and exit controls."""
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
const door=city.doors.find(d=>d.b.s==='hospital');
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
    start(){
        garden.resumeWalk();reset();body.reset();
        const {x,z}=door;
        resident.position.set(x,floor(x,z-1.6),z-1.6);
        yaw=0;resident.rotation.y=Math.PI;pitch=.43;zoomScale=.77;
        for(let i=0;i<60;i++)wilderness.update(x,z);
        ticks(5,false);
        Wellbeing.sick('cold',true);
    },
    report(){
        const gl=renderer.getContext();
        const staff=['exam','counter'].map(k=>scene.getObjectByName('clinic-'+k));
        return {model:ResidentChoice.selected,player:resident.position.toArray(),goal:target?.toArray(),health:Wellbeing.state,
            venue:city.venue?.s,door:!!door.room,staff:staff.map(Boolean),
            doctors:scene.getObjectsByProperty('name','clinic-exam').length,
            pet:Pets.list()[0]?.sick,coins:earth.family.coins,progress:clinic.treatment?.progress,
            dialog:document.querySelector('dialog[open]')?.innerText,
            bar:document.querySelector('#venue-bar:not([hidden])')?.innerText,
            buffer:[gl.drawingBufferWidth,gl.drawingBufferHeight],calls:renderer.info.render.calls,
            error:gl.getError(),lost:gl.isContextLost()};
    },
    doctor(){
        const body=scene.getObjectByName('clinic-exam');
        const point=body.localToWorld(new THREE.Vector3(0,1.35,0)).project(camera);
        return [(1+point.x)*innerWidth/2,(1-point.y)*innerHeight/2];
    },
    away(){
        reset();ticks(3,false);
        return !scene.getObjectByName('clinic-exam')&&!scene.getObjectByName('clinic-counter');
    },
    funds(n){earth.family.coins=n;},
    ready(){return !!scene.getObjectByName('clinic-exam')&&!!scene.getObjectByName('clinic-counter');}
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
    register = '#venue-bar button:first-child'
    service = '.svc-dlg[open] button'
    read('trip.start()')
    if not before:
        page.wait_for_function('trip.ready() && !captureLoads.busy', timeout=60000)
    start = step('street', 8)
    assert start['door'] != before
    press('#city-act')
    if before:
        assert 'Больница' in step('dialog', 240)['dialog']
        return log
    lobby = step('hall', 85)
    assert lobby.get('venue') == 'hospital' and all(lobby['staff'])
    # Reset funds after the one-off reward for reaching town.
    read('trip.funds(100)')
    press(register)
    assert 'Мне к врачу' in step('registration', 115)['dialog']
    press(service)
    mid = step('exam', 107)
    assert 0 < mid['progress'] < 1 and mid['coins']==100 and mid['health']=='cold'
    press(register)
    pause = step('cancel', 100)
    assert pause['coins']==100 and pause['health']=='cold' and pause.get('progress') is None
    # Select the 3D doctor directly on the second visit.
    pos = read('trip.doctor()')
    tap = page.touchscreen.tap if read('navigator.maxTouchPoints > 0') else page.mouse.click
    tap(*pos)
    read('trip.ticks(35,false)')
    assert 'Кабинет врача' in (read('trip.report()').get('dialog') or '')
    press(service)
    paid = step('result', 150)
    assert paid['coins']==90 and paid['health']=='well' and paid['venue']=='hospital'
    press(service)
    press(register)
    read('trip.ticks(135,false)')
    press(service+':has-text("Кекс")')
    patient = step('patient', 108)
    assert 0 < patient['progress'] < 1 and patient['pet']
    vet = step('pet', 142)
    assert not vet['pet'] and vet['coins']==90
    press(service)
    read('trip.funds(0);Wellbeing.sick("cold",true)')
    press(register)
    read('trip.ticks(135,false)')
    press(service+':has-text("бесплатно")')
    free = step('free', 245)
    assert free['health']=='well' and free['coins']==0
    press(service+':has-text("Выйти")')
    end = step('exit', 200)
    assert not end.get('venue') and end['player'][2]<13 and not end.get('dialog')
    # Leaving the neighbourhood must release the two rigs. Returning should
    # create exactly one new pair without rebuilding the city or furniture.
    assert read('trip.away()')
    read('trip.start()')
    page.wait_for_function('trip.ready() && !captureLoads.busy', timeout=60000)
    press('#city-act')
    reopened = step('return', 85)
    assert reopened.get('venue')=='hospital' and all(reopened['staff']) and reopened['coins']==0 and reopened['doctors']==1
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
        browser=pw.chromium.launch(executable_path=shutil.which('chromium'),
            args=['--enable-unsafe-swiftshader','--disable-background-networking'])
        mobile=args.device!='pc'
        context=browser.new_context(viewport=size,screen=size,device_scale_factor=d,is_mobile=mobile,
                                    has_touch=mobile,service_workers='block')
        context.route('**/*',respond)
        context.route_web_socket('**/*',lambda ws: ws.close())
        page=context.new_page()
        page.on('pageerror',lambda e: errors.append(str(e)))
        page.on('console',lambda m: errors.append(m.text[:500]) if m.type=='error' else None)
        page.clock.set_fixed_time('2026-06-15T12:00:00Z')
        setup=SETUP.replace("'riverside.resident', 'resident'", "'riverside.resident', 'elina'") if args.child else SETUP
        page.add_init_script(setup+"""
            localStorage.setItem('riverside.walk.pets.v1', JSON.stringify({
                pets:[{name:'Кекс',kind:'cat',id:7,sick:true,x:-4,z:36}]}));
        """)
        try:
            page.goto(origin+'/walk/?online=0', wait_until='domcontentloaded')
            page.wait_for_function('!!window.trip || document.querySelector("#status button")',timeout=120000)
            assert page.evaluate('!!window.trip'),errors
            result=run(page,args.out,args.before)
            assert result['street']['model']==('elina' if args.child else 'resident')
            assert not errors,errors
            (args.out/'run.json').write_text(json.dumps(result,indent=2,ensure_ascii=False))
        finally:
            print('errors',errors)
            browser.close()
            server.shutdown()

if __name__=='__main__':
    main()
