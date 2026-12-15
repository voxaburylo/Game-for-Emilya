"""From repo root: python3 voxel-field/tools/fleet-check/check.py /tmp/fleet [--desktop] [--before] [--maneuver]"""
from pathlib import Path
from http.server import SimpleHTTPRequestHandler,ThreadingHTTPServer
from playwright.sync_api import sync_playwright
import threading,functools,sys,json,shutil

class Handler(SimpleHTTPRequestHandler):
    def log_message(self,*args):
        pass

out=Path(sys.argv[1])
out.mkdir(parents=True,exist_ok=True)
server=ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Handler,directory='voxel-field'))
threading.Thread(target=server.serve_forever,daemon=True).start()
origin='http://127.0.0.1:'+str(server.server_port)
desktop='--desktop' in sys.argv
before='--before' in sys.argv
size=(1920,1080) if desktop else (390,844)
errors,states=[],{}
def inspect(r):
    # Advance the same scene deterministically, render only for captures.
    text=Path('voxel-field/walk/walk.js').read_text()
    anchor='if(!worldPaused)renderer.render(scene,camera);'
    assert text.count(anchor)==1
    text=text.replace(anchor,'''window.g={scene,camera,renderer,ground,earth,tractor,resident,get yaw(){return yaw;},step:(dt=1/30)=>frame(last+dt*1000),render:()=>renderer.render(scene,camera)};return;''')
    r.fulfill(content_type='text/javascript',body=text)

def frames(n):
    ev('(n)=>{for(let i=0;i<n;i++)g.step(1/30)}',n)

def layout(key,shot=False):
    p.wait_for_timeout(160)
    states[key]=state=ev("""()=>{
        const rects={},issues=[];
        for(const b of document.querySelectorAll('#family-bar,#life-menu>summary,#tractor-drive button,#tractor-keys,#tractor-speed,#dig-pad,#dig-tools button,#quarry-panel button,#blade-lever,.tractor-pin,#drive-meter,#vehicle-center')){
            if(!b.offsetWidth||getComputedStyle(b).visibility!=='visible')continue;
            const r=b.getBoundingClientRect(),id=b.id||b.title||b.className||b.tagName;
            if(r.left<-.1||r.right>innerWidth+.1||r.top<-.1||r.bottom>innerHeight+.1)issues.push(id+' outside');
            if(b.scrollWidth>b.clientWidth+2)issues.push(id+' overflow');
            if(b.tagName==='BUTTON'&&!b.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)))issues.push(id+' blocked');
            for(const [other,[l,t,w,h]] of Object.entries(rects)){
                if(Math.min(w,r.right)-Math.max(l,r.left)>1&&Math.min(h,r.bottom)-Math.max(t,r.top)>1)issues.push(id+' / '+other);
            }
            rects[id]=[r.x,r.y,r.right,r.bottom].map(Math.round);
        }
        return {rects,issues};
    }""")
    print(key,state['issues'],flush=True)
    if shot:
        ev('()=>g.render()')
        p.screenshot(path=str(out/(key+'.png')),scale='css',timeout=70000)
        assert ev('()=>g.renderer.getContext().getError()')==0

def click(selector):
    button=p.locator(selector)
    button.click() if desktop else button.tap()

def controls():
    # Start with the stationary, coupled rig and a fresh local save.
    click('.tractor-pin[aria-label="Отцепить прицеп"]')
    frames(3)
    assert not ev('()=>g.tractor.hitched')
    layout('uncoupled')
    click('.tractor-pin[aria-label="Прицепить прицеп"]')
    frames(3)
    assert ev('()=>g.tractor.hitched'),p.locator('#tractor-speed').inner_text()
    click('#tractor-range')
    frames(2)
    assert p.locator('#tractor-range').get_attribute('aria-pressed')=='true'
    click('#tractor-range')
    assert p.locator('#tractor-range').get_attribute('aria-pressed')=='false'
    # Exercise simultaneous input, including actual DOM pointer handlers.
    def press(key,down=True):
        if desktop:
            (p.keyboard.down if down else p.keyboard.up)(key)
        else:
            pedal,number={'w':('gas',2),'s':('reverse',3)}[key]
            p.locator('#tractor-drive .'+pedal).dispatch_event('pointerdown' if down else 'pointerup',
                {'pointerType':'touch','pointerId':number,'bubbles':True})
    press('w')
    frames(12)
    speed=ev('()=>g.tractor.speed')
    assert speed>0,speed
    assert p.locator('#drive-meter span').text_content()=='Вперёд'
    press('s')
    frames(8)
    assert ev('()=>g.tractor.speed')==0
    assert p.locator('#drive-meter span').text_content()=='Тормоз'
    press('w',False);frames(6)
    assert ev('()=>g.tractor.speed')<0
    assert p.locator('#drive-meter span').text_content()=='Назад'
    layout('reverse')
    click('#life-menu > summary')
    p.wait_for_function("()=>document.querySelector('#life-menu').open&&g.tractor.speed===0")
    press('s',False)
    for selector in ['#tractor-drive','#tractor-keys','#tractor-speed','#drive-meter','#blade-lever','.tractor-pin']:
        assert not p.locator(selector).first.is_visible(),selector
    for mode in ['high','eco']:
        ev("""mode=>{const select=document.querySelector('#graphics-mode');select.value=mode;select.dispatchEvent(new Event('change'))}""",mode)
        frames(2)
        print(mode,ev("""()=>{g.render();const gl=g.renderer.getContext();return [gl.drawingBufferWidth,gl.drawingBufferHeight]}"""),flush=True)
        assert ev('()=>g.renderer.getContext().getError()')==0
    ev("()=>document.getElementById('life-menu').open=false")
    frames(4)
    assert ev('()=>g.tractor.speed')==0
    layout('parked')
    click('.tractor-pin.loader-exit:not(.trailer-link)')
    frames(2)
    assert not ev('()=>g.tractor.driving')
    print('Controls OK',flush=True)

def gestures():
    # Browser touch events preserve the real multi-pointer capture and event target.
    touch=p.context.new_cdp_session(p)
    def point(selector,n):
        r=p.locator(selector).bounding_box()
        return dict(x=round(r['x']+r['width']/2),y=round(r['y']+r['height']/2),id=n)
    def event(action,*points):
        touch.send('Input.dispatchTouchEvent',dict(type='touch'+action,touchPoints=list(points)))
        # Chromium may coalesce pointermove until the next paint.
        ev('()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done(0))))')
    left=point('#tractor-drive .left',2)
    right=point('#tractor-drive .right',2)
    gas=point('#tractor-drive .gas',1)
    assert p.locator('#tractor-drive .pedal').count()==2
    reverse=point('#tractor-drive .reverse',1)
    def steer():
        return ev('()=>g.tractor.objects.tractor.userData.wheels.find(w=>w.front).o.rotation.y')
    event('Start',gas)
    event('Start',gas,left)
    frames(10)
    print('Left with gas',steer(),ev('()=>g.tractor.speed'),flush=True)
    if not before: assert steer()>0 and ev('()=>g.tractor.speed')>0
    layout('turn',True)
    event('Move',gas,right)
    frames(15)
    print('Right after slide',steer(),ev('()=>g.tractor.speed'),flush=True)
    if not before: assert steer()<0 and ev('()=>g.tractor.speed')>0
    event('Move',reverse,right)
    frames(10)
    print('Slide to brake',ev('()=>g.tractor.speed'),flush=True)
    if not before: assert ev('()=>g.tractor.speed')==0
    event('Cancel')
    frames(10)
    print('After cancel',p.locator('#tractor-drive .on').count(),flush=True)
    assert not p.locator('#tractor-drive .on').count()
    event('Start',reverse)
    frames(50)
    print('Long reverse',ev('()=>g.tractor.speed'),flush=True)
    if not before: assert ev('()=>g.tractor.speed')<0
    event('End')
    ev("()=>{window.dispatchEvent(new Event('blur'));Object.assign(g.tractor.state.trailer,{x:-43.5,z:71.5875,yaw:0});g.tractor.put(-43.5,75.5,0)}")
    frames(4)
    touch.detach()

def arm_check():
    if desktop:
        p.keyboard.down('w')
        p.keyboard.down('r')
    else:
        session=p.context.new_cdp_session(p)
        contacts=[]
        for i,selector in enumerate(['#rear-stick','#rear-boom']):
            r=p.locator(selector).bounding_box()
            contacts.append(dict(id=i+1,x=r['x']+r['width']/2,y=r['y']+r['height']*(.26 if not i else .74)))
            session.send('Input.dispatchTouchEvent',dict(type='touchStart',touchPoints=contacts))
    frames(3)
    assert p.locator('.dig-stick.on').count()==2
    assert 'Дальше' in p.locator('#rear-stick .dig-y').text_content()
    assert 'Поднять' in p.locator('#rear-boom .dig-y').text_content()
    layout('both-sticks',not desktop)
    if desktop:
        p.keyboard.up('r')
        p.keyboard.up('w')
    else:
        session.send('Input.dispatchTouchEvent',dict(type='touchCancel',touchPoints=[]))
        session.detach()
    frames(3)
    assert not p.locator('.dig-stick.on').count()

def camera_check(name):
    w,h=size
    # Use scene events. Keep fingers clear of HUD and camera auto-follow.
    x,y=w//2,h//2
    if desktop:
        p.mouse.move(x,y)
        p.mouse.down()
        p.mouse.move(x+85,y,steps=3)
        p.mouse.up()
    else:
        touch=p.context.new_cdp_session(p)
        for action,points in [('Start',[dict(x=x,y=y)]),('Move',[dict(x=x+85,y=y)]),('End',[])]:
            touch.send('Input.dispatchTouchEvent',dict(type='touch'+action,touchPoints=points))
        touch.detach()
    frames(4)
    start=ev('()=>g.yaw')
    frames(75)
    drift=abs(ev('()=>g.yaw')-start)
    print(name,'parked camera drift',round(drift,4),flush=True)
    if not before:
        assert drift<.001
        assert p.locator('#vehicle-center').is_visible()
        layout('camera-'+name)
        p.keyboard.press('c') if desktop else click('#vehicle-center')
        frames(35)
        assert abs(ev('()=>g.yaw')-start)>.03
        assert not p.locator('#vehicle-center').is_visible()

def bucket_check():
    # Both arrows should stay in place as the dump button appears or disappears.
    down=p.locator('#blade-lever .down')
    y=down.bounding_box()['y']
    collect=p.locator('#front-collect')
    quarry=p.locator('#quarry-toggle')
    x=quarry.bounding_box()['x']
    assert collect.is_visible() and collect.inner_text()=='Набрать'
    # A fresh offline test family has no digging permit on this plot.
    # A tap opening the dialog must not also click a response.
    coins=ev('()=>g.earth.family.coins')
    click('#blade-lever .down')
    frames(3)
    assert p.locator('#buy-dig-permit').is_visible()
    assert ev('()=>g.earth.family.coins')==coins
    click('#buy-dig-permit + button')
    assert ev('()=>g.earth.family.coins')==coins
    click('#blade-lever .down')
    click('#buy-dig-permit')
    p.locator('#tractor-dialog').wait_for(state='hidden',timeout=5000)
    frames(2)
    click('#blade-lever .down')
    frames(3)
    assert ev('()=>g.tractor.blade.level')==0
    assert p.locator('#blade-lever .gauge span').inner_text()=='5 см'
    layout('depth',not desktop)
    click('#blade-lever .up')
    frames(3)
    assert ev('()=>g.tractor.blade.level')==-1
    # Hold down once, release midway, continue to the limit, lift with one hold.
    if not desktop:
        touch=p.context.new_cdp_session(p)
    def lever(key,pressed):
        if desktop:
            (p.keyboard.down if pressed else p.keyboard.up)(key)
        else:
            r=(down if key=='f' else p.locator('#blade-lever .up')).bounding_box()
            pt=dict(x=r['x']+r['width']/2,y=r['y']+r['height']/2,id=1)
            touch.send('Input.dispatchTouchEvent',dict(type='touchStart' if pressed else 'touchEnd',
                touchPoints=[pt] if pressed else []))
    lever('f',True)
    frames(22)
    middle=ev('()=>g.tractor.blade.level')
    assert 1<middle<3,middle
    lever('f',False)
    frames(8)
    assert ev('()=>g.tractor.blade.level')==middle
    assert not collect.is_visible()
    assert abs(quarry.bounding_box()['x']-x)<1
    assert p.locator('#blade-lever .gauge b').evaluate('b=>b.style.height')=='20%'
    layout('hydraulics',True)
    lever('f',True)
    frames(52)
    lever('f',False)
    assert ev('()=>g.tractor.blade.level')==4
    lever('r',True)
    frames(52)
    lever('r',False)
    assert ev('()=>g.tractor.blade.level')==-1
    if not desktop: touch.detach()
    p.keyboard.press('Control+g')
    frames(3)
    assert not ev('()=>g.tractor.blade.debug.pour')
    click('#blade-lever .dump')
    frames(60)
    assert ev('()=>g.tractor.blade.carry')<.00001
    assert not p.locator('#blade-lever .dump').is_visible()
    assert abs(down.bounding_box()['y']-y)<1
    assert collect.is_visible() and collect.inner_text()=='Набрать'
    layout('empty')
    click('#front-collect')
    frames(3)
    assert not collect.is_visible() and ev('()=>g.tractor.blade.level>=0')
    click('#blade-lever .up')
    frames(3)
    assert collect.is_visible() and ev('()=>g.tractor.blade.level===-1')

def maneuver():
    ev("""()=>{const t=g.tractor;Object.assign(t.state.trailer,{x:-43.5,z:70,yaw:0});t.enter('tractor')}""")
    frames(55)
    click('#tractor-range')
    frames(4)
    def dashboard():
        return ev("""()=>[g.tractor.speed,g.tractor.box.z,...['#tractor-speed','#drive-meter'].map(s=>document.querySelector(s).innerText)]""")
    def offset():
        return p.locator('#tractor-range').bounding_box()['x']
    left=offset()
    print('approach',dashboard(),left,flush=True)
    layout('approach',True)
    p.keyboard.down('s')
    frames(85)
    print('reverse',dashboard(),offset(),flush=True)
    p.keyboard.up('s')
    frames(10)
    print('park',dashboard(),offset(),flush=True)
    layout('park',True)
    if not before:
        speed,z,status,_=dashboard()
        assert speed==0 and .2<z-70-3.9125<.55 and 'Можно прицепить' in status
        assert left==offset() and not ev('()=>g.tractor.hitched')
        if not desktop:
            p.set_viewport_size({'width':320,'height':568})
            frames(4)
            layout('attach-320')
        if desktop: p.keyboard.press('t')
        else: click('.tractor-pin.trailer-link')
        frames(5)
        assert ev('()=>g.tractor.hitched')
        layout('attached')
        if desktop: p.keyboard.press('t')
        else: click('.tractor-pin.trailer-link')
        frames(5)
        assert not ev('()=>g.tractor.hitched')
        p.set_viewport_size({'width':size[0],'height':size[1]})
        for x,label in [(-42.5,'слева'),(-44.5,'справа')]:
            ev("x=>Object.assign(g.tractor.state.trailer,{x,z:70})",x)
            frames(76)
            assert label in dashboard()[2],dashboard()
            assert offset()==left
    ev("()=>{const t=g.tractor;t.exit();t.enter('tipper')}")
    frames(35)
    p.keyboard.down('w')
    frames(13)
    assert ev('()=>g.tractor.speed')>.3
    click('#tip-dump')
    frames(2)
    p.keyboard.up('w')
    print('blocked dump',dashboard(),ev("()=>document.getElementById('hint').getBoundingClientRect().width"),flush=True)
    layout('dump',not desktop)
    if not before:
        assert 'Сначала остановись' in dashboard()[2]
        assert ev('()=>!g.tractor.haul.busy&&g.tractor.haul.volume===.25')
        # Isolate the tipper cycle from the offline family's permit and terrain.
        ev("""()=>{Object.assign(g.earth,{requestPermit:()=>false,bladeFree:()=>true,dumpBlade:(x,z,v)=>v})}""")
        frames(20)
        click('#tip-dump')
        frames(3)
        assert ev('()=>g.tractor.haul.busy')
        p.keyboard.down('w')
        frames(150)
        assert ev('()=>!g.tractor.haul.busy&&g.tractor.speed===0&&g.tractor.haul.volume===0'),dashboard()
        p.keyboard.up('w')
        p.keyboard.down('w')
        frames(5)
        assert ev('()=>g.tractor.speed>0')
        p.keyboard.up('w')
        print('Maneuver OK',flush=True)


def run():
    p.goto(origin+'/walk/?online=0'+('&maneuver' if '--maneuver' in sys.argv else ''),wait_until='domcontentloaded')
    p.wait_for_function('()=>window.g&&walkTractor.objects.jcb.getObjectByName("loader")&&walkTractor.objects.tractor.userData.wheels?.length',timeout=120000)
    print(ev('()=>{const gl=g.renderer.getContext();return [gl.getParameter(gl.VERSION),gl.drawingBufferWidth,gl.drawingBufferHeight]}'),flush=True)
    if '--maneuver' in sys.argv: return maneuver()
    for k in ['tractor','jcb','tipper']:
        ev("k=>{const t=g.tractor;if(t.driving)t.exit();t.enter(k);if(t.machine!==k||!t.driving)throw Error('Cannot drive '+k)}",k)
        frames(44)
        for w,h in ([size] if desktop else [size,(320,568),(360,640),(568,320),(667,375),(844,390)]):
            p.set_viewport_size({'width':w,'height':h})
            ev("()=>window.dispatchEvent(new Event('resize'))")
            frames(2)
            layout(k+'-'+str(w),(w,h)==size or (w in (320,568) and k!='tipper'))
        p.set_viewport_size({'width':size[0],'height':size[1]})
        frames(2)
        if k=='tractor':
            camera_check(k)
            if not desktop: gestures()
        if k=='tractor' and not before:
            controls()
        if k=='jcb':
            if not before: bucket_check()
            p.keyboard.press('b') if desktop else p.locator('#rear-toggle').tap()
            frames(20)
            assert ev('()=>g.tractor.rear.active')
            camera_check('arm')
            for w,h in ([size] if desktop else [size,(320,568),(568,320),(667,375),(844,390)]):
                p.set_viewport_size({'width':w,'height':h})
                frames(3)
                layout('rear-'+str(w),w in (390,568))
            p.set_viewport_size({'width':size[0],'height':size[1]})
            frames(3)
            if not before: arm_check()
            p.keyboard.press('b') if desktop else p.locator('#rear-toggle').tap()
            frames(10)
            assert not ev('()=>g.tractor.rear.active')
    ev('()=>g.tractor.exit()')
    frames(3)
    assert not p.locator('#tractor-drive').is_visible()

with sync_playwright() as pw:
    b=pw.chromium.launch(executable_path=shutil.which('chromium'),args=['--enable-unsafe-swiftshader'])
    ctx=b.new_context(viewport={'width':size[0],'height':size[1]},device_scale_factor=1 if desktop else 2,
        has_touch=not desktop,service_workers='block',reduced_motion='reduce')
    ctx.route('**/*',lambda r:r.continue_() if r.request.url.startswith(origin+'/') and '/api/' not in r.request.url else r.abort())
    ctx.route('**/walk/walk.js*',inspect)
    ctx.route_web_socket('**/*',lambda ws:ws.close())
    p=ctx.new_page()
    ev=p.evaluate
    p.set_default_timeout(70000)
    p.on('pageerror',lambda e:errors.append(e.stack))
    p.on('console',lambda msg:errors.append(msg.text[:180]) if 'Shader Error' in msg.text else None)
    p.clock.set_fixed_time('2026-06-15T12:00:00Z')
    p.add_init_script("""{
        let seed=19;
        Math.random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
        localStorage.setItem('riverside.nick','Fleet QA');
        localStorage.setItem('riverside.resident','resident');
        localStorage.setItem('riverside.hero.chosen','1');
        localStorage.setItem('riverside.walk.homeplot.v1','{"mine":["home-2-0"],"home":"home-2-0"}');
        localStorage.setItem('riverside.graphics.v1','eco');
        localStorage.setItem('riverside.walk.blade.v1','{"owned":true,"carry":0.2}');
        const at=x=>({x,z:75.5,yaw:0,owned:true});
        localStorage.setItem('riverside.walk.tractor.v1',JSON.stringify({
            tractor:at(-43.5),trailer:{...at(-43.5),z:71.5875,hitched:!location.search.includes('maneuver')},drive:'tractor',
            jcb:at(-52),tipper:{...at(-35),soil:.25}
        }));
    }""")
    try:
        print('Chromium',b.version,flush=True)
        run()
    finally:
        (out/'report.json').write_text(json.dumps(dict(states=states,errors=errors),ensure_ascii=False,indent=2))
        print('States',len(states),'issues',sum(bool(s['issues']) for s in states.values()),'errors',errors,flush=True)
        b.close()
        server.shutdown()
    assert not errors and (before or not any(s['issues'] for s in states.values()))
