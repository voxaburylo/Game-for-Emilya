"""Offline, fixed time. python3 -B voxel-field/tools/graphics-check/breakfast.py OUT [--before] [--pc] [--perf|--route|--edges|--targets|--live OLD_SAVE.json]"""
from pathlib import Path
import json, sys, shutil, threading, functools
from urllib.parse import urlsplit
from http.server import ThreadingHTTPServer
from playwright.sync_api import sync_playwright
from capture import SETUP, QuietServer, DEVICES, instrument

out=Path(sys.argv[1]);out.mkdir(parents=True,exist_ok=True)
before='--before' in sys.argv
device='pc' if '--pc' in sys.argv else 'phone2'
w,h,d=DEVICES[device]
root=Path('voxel-field')
server=ThreadingHTTPServer(('127.0.0.1',0),functools.partial(QuietServer,directory=str(root)))
threading.Thread(target=server.serve_forever,daemon=True).start()
origin='http://127.0.0.1:'+str(server.server_port)
hook="""
let clock=1000;
const events=[],taps=[];
addEventListener('walk:act',e=>events.push(e.detail));
const screenAt=(x,y,z)=>{
 const q=new THREE.Vector3(x,y,z).project(camera);
 return [(1+q.x)*innerWidth/2,(1-q.y)*innerHeight/2];
};
const where=()=>city.doors.find(d=>d.room?.item.s==='cafe').room;
const cafePoint=(x,y,z)=>{const a=where(),q=a.plan.point(x,z);return screenAt(q.x,a.base+y,q.z)};
const ticks=(n,draw=true,rate=30)=>{
 const render=renderer.render;
 try{
  renderer.render=()=>{};
  for(let i=0;i<n;i++){
   if(draw&&i===n-1)renderer.render=render;
   frame(clock+=1000/rate);
  }
 }finally{renderer.render=render}
};
const move=(x,z,cam)=>{
 acts.cancel();garden.resumeWalk();reset();body.reset();
 resident.position.set(x,floor(x,z),z);yaw=resident.rotation.y=0;
 detailCamera=cam;
 for(let i=0;i<45;i++)wilderness.update(x,z);
 ticks(4,false);
};
const $b=s=>document.querySelector(s);
const report=()=>{
 const gl=renderer.getContext(),a=where();
 return {mode:graphics.mode,buffer:[gl.drawingBufferWidth,gl.drawingBufferHeight],gl:gl.getParameter(gl.VERSION),lost:gl.isContextLost(),error:gl.getError(),
  player:resident.position.toArray(),hero:ResidentChoice.selected,camera:detailCamera,goal:target?.toArray(),venue:city.venue?.id,cafe:a.item.id,
  talk:$b('#social[open] #talk-name')?.innerText,ground:$b('#cell-actions:not([hidden])')?.innerText,menu:$b('#object-acts')?.innerText,status:$b('#act-status:not([hidden])')?.innerText,hint:$b('#hint:not([hidden])')?.innerText,
  coins:earth.family.coins,satiety:earth.satiety(ResidentChoice.selected),active:acts.busy,events:events.slice(-2),
  plate:!!scene.getObjectByName('breakfast'),bite:!!scene.getObjectByName('bite'),taps:taps.slice(-2)};
};
window.testRoom={ticks,report,move,screenAt,cafePoint,where,events,taps,earth,furniture,acts,city,collision,renderer,resident,person,
 walk(x,z){
    target=new THREE.Vector3(x,floor(x,z),z);
    const steps=[];
    for(let i=0;i<520&&target;i++){
        ticks(1,false,15);
        if(i%12===0)steps.push(resident.position.toArray());
    }
    return {to:[x,z],steps,end:resident.position.toArray(),arrived:Math.hypot(resident.position.x-x,resident.position.z-z)<.1};
 },
 occupied(on){
    // Simulate a nearby peer in memory. No sockets and no writes outside the test profile.
    const room=where(),p=room.plan.point(-2.95,1.84);
    const body=new THREE.Group();body.position.set(p.x,room.base,p.z);
    net.socialTargets=()=>on?[{id:'net:fixture',name:'Марк',body,height:1.76}]:[];
 },
 delivery(){return oddJobs.active},
 cam(c){detailCamera=c;ticks(1)},
 async overlap(){
    const x=-17,z=31,y=floor(x,z);
    const put=async items=>{
        localStorage.setItem(furniture.storage,JSON.stringify(items));
        await furniture.reload();
    };
    const stool={x,z,y,rot:0,id:'WoodenChair_01'};
    await put([stool]);
    const actor=await loadForestActor('resident',heights.resident,'mark');
    const body=actor.body;
    body.position.set(x+.31,y,z-.88);body.rotation.y=Math.PI;
    scene.add(body);actor.play('idle',24,.02);
    net.socialTargets=()=>[{model:'mark',id:'net:test',pid:'test',name:'Марк',body,actor,
        height:1.76,canTalk:true,joy:()=>55}];
    move(x+1.6,z-1.12,[x,y+1.35,z+4,x,y+.93,z]);
    ticks(2);
    this.lamp=async()=>{
        net.socialTargets=()=>[];scene.remove(body);
        const stand={...stool,id:'ClassicNightstand_01'};
        await put([stand]);
        await put([stand,{...stand,id:'vintage_oil_lamp',y:y+furniture.items[0].size.y}]);
        move(x+1.3,z+1.5,[x,y+1.3,z+3.2,x,y+.65,z]);ticks(2);
    };
    this.wall=()=>{
        for(const i of [x-1,x,x+1])earth.walls.set(wallKey(i,z+1,'x'),{x:i,z:z+1,axis:'x',deck:y,material:'brick'});
        cottage.refreshWalls();ticks(2);
        const [u,v]=this.homeTap(1);
        ray.setFromCamera({x:u*2/innerWidth-1,y:1-v*2/innerHeight},camera);
        return !!cottage.pickWallRecord(ray,furniture.hitTest(ray).distance);
    };
    return screenAt(x+.46,y+1.47,z-.88);
 },
 async home(){
  await furniture.ready;
  const x=-17,z=31,y=floor(x,z);
  const items=[{id:'WoodenChair_01',x:x-.67,z,y,rot:0},{id:'WoodenChair_01',x:x+.67,z,y,rot:0},{id:'Sofa_01',x,z:z-2,y,rot:0}];
  localStorage.setItem(furniture.storage,JSON.stringify(items));
  await furniture.reload();
  move(x+.3,z+2,[x+.3,y+2.6,z+4.7,x,y+.56,z-.3]);
  return items;
 },
 homeTap(i){
  const o=furniture.items[i];
  for(const h of [.48,.42,.54,.64,.76,.35,.2,.86]){
    const q=new THREE.Vector3(o.x,o.y+h*o.size.y,o.z).project(camera);
    ray.setFromCamera(q,camera);
    if(furniture.pick(ray)===o)return [(1+q.x)*innerWidth/2,(1-q.y)*innerHeight/2];
  }
  throw Error('No visible surface for '+o.id)
 },
 cityStart(inside){
  const a=where(),pt=(x,y,z)=>{const v=a.plan.point(x,z);return [v.x,a.base+y,v.z]};
  const q=a.plan.point(0,inside?2.8:7.2);
  move(q.x,q.z,inside?[...pt(-1.3,3.8,4.3),...pt(-2.72,.65,.74)]:[...pt(1,3.3,10),...pt(0,1.4,4)]);
  return a.item;
 },
 setFunds(coins=30,satiety=40){earth.family.coins=coins;earth.family.satiety[ResidentChoice.selected]=satiety;earth.touch();ticks(2,false)},
};
"""
source=instrument(root).replace('frame(1000);',hook+'frame(1000);')
source=source.replace('up:lookUp,cancel:lookCancel','up:e=>{const a=performance.now();lookUp(e);taps.push([e.clientX,e.clientY,performance.now()-a]);},cancel:lookCancel')
def route(r):
    path=urlsplit(r.request.url).path
    if not r.request.url.startswith(origin+'/') or '/api/' in path or r.request.method!='GET':return r.abort()
    if '--live' not in sys.argv and path=='/walk/walk.js':return r.fulfill(content_type='application/javascript',body=source)
    r.continue_()
with sync_playwright() as pw:
    b=pw.chromium.launch(executable_path=shutil.which('chromium'),args=['--enable-unsafe-swiftshader','--disable-background-networking'])
    size=dict(width=w,height=h)
    mobile=device!='pc'
    c=b.new_context(viewport=size,screen=size,device_scale_factor=d,is_mobile=mobile,has_touch=mobile,service_workers='block')
    c.route('**/*',route);c.route_web_socket('**/*',lambda ws:ws.close())
    p=c.new_page();p.set_default_timeout(90000)
    errors=[]
    log=dict(browser=b.version,device=device,dpr=d,errors=errors)
    p.on('pageerror',lambda e:errors.append(str(e)))
    p.on('console',lambda m:errors.append(m.text[:280]) if m.type=='error' else None)
    p.on('response',lambda r:errors.append([urlsplit(r.url).path,r.status]) if r.status>=400 else None)
    p.clock.set_fixed_time('2026-06-15T12:00:00Z')
    p.add_init_script(SETUP+"localStorage.setItem('riverside.graphics.v1','eco');")
    ev=p.evaluate
    def ready():
        p.wait_for_function('!!window.testRoom || document.querySelector("#status button")');assert ev('!!window.testRoom'),errors;p.wait_for_load_state('networkidle')
        ev('window.t=testRoom; t.furniture.ready')
    def ref(name,shot=True):
        r=ev('t.report()');log[name]=r
        print(name,r.get('menu'),r.get('status'),r.get('hint'),r['player'],r['coins'],r['satiety'],r.get('goal'),flush=True)
        assert not r['error'] and not r['lost']
        if shot:
            p.wait_for_timeout(320)
            p.screenshot(path=str(out/(name+'.jpg')),quality=92)
        return r
    def tap(q):
        if isinstance(q,str):q=ev(q)
        assert 0<q[0]<w and 0<q[1]<h,q
        (p.touchscreen.tap if mobile else p.mouse.click)(*q)
    def click(sel):
        p.locator(sel).first.click(timeout=5500)
    def button(text):
        click('#object-acts button:has-text("'+text+'")')
    def tableTap():
        tap('t.cafePoint(-2.95,.78,.85)')
    def choose():
        button('Поесть здесь');button('Омлет')
    def seat():
        ev("""()=>{for(let i=0;i<240&&!t.acts.acting&&t.acts.busy;i++)t.ticks(1,false);
           if(!t.acts.acting)throw Error('Could not sit '+JSON.stringify(t.report()));t.ticks(39)}""")
    def stand():
        click('#act-status button');ev('t.ticks(36,false)')
        r=ev('t.report()')
        assert not (r['active'] or r['bite'] or r['plate']),r
    def balance(r,paid=False):
        assert [r['coins'],r['satiety']]==([18,65] if paid else [30,40]),r
    def settle():
        p.wait_for_load_state('networkidle');ev('t.ticks(2)')
    try:
        if '--live' in sys.argv:
            # Original scripts and uninterrupted game loop, loading an offline fixture via the wardrobe return.
            old=json.loads(Path(sys.argv[sys.argv.index('--live')+1]).read_text())
            p.add_init_script('''if (!localStorage.getItem('riverside.walk.earth.v1')){
                localStorage.setItem('riverside.walk.earth.v1',JSON.stringify('''+json.dumps(old)+'''));
                sessionStorage.setItem('riverside.return',JSON.stringify({x:82,y:9.45,z:-3.9,r:0}));
            }''')
            p.goto(origin+'/walk/?online=0',wait_until='domcontentloaded')
            p.wait_for_selector('#venue-bar:not([hidden])',timeout=120000)
            p.wait_for_function('!!window.walkEarth && !!window.walkTractor && document.getElementById("status").hidden')
            assert not ev('!!window.testRoom')
            p.wait_for_timeout(1800)
            def funds():
                return ev('[walkEarth.family.coins,walkEarth.satiety(ResidentChoice.selected),walkEarth.quantity("egg")]')
            start=funds();log['before']=start
            assert start[2]==old['family']['harvest']['egg']
            click('#venue-bar button:first-child')
            p.wait_for_selector('#venue-service[open]',timeout=7500)
            p.screenshot(path=str(out/'live-counter.jpg'),quality=90)
            click('#venue-service section button:first-child');end=funds()
            assert end==[start[0]-12,min(100,start[1]+25),start[2]],(start,end)
            log['after']=end
            click('#venue-service header button');click('#venue-bar button:last-child')
            p.wait_for_selector('#venue-bar[hidden]',state='attached')
            p.screenshot(path=str(out/'live-exit.jpg'),quality=90)
            p.reload(wait_until='domcontentloaded')
            p.wait_for_function('!!window.walkEarth && !!window.walkTractor && document.getElementById("status").hidden')
            log['restored']=funds()
            assert log['restored']==end
            print('Live',start,end,log['restored'],errors)
            assert not errors,errors
            sys.exit(0)
        p.goto(origin+'/walk/?online=0',wait_until='domcontentloaded')
        ready()
        if '--perf' in sys.argv:
            ev('t.cityStart(false)');settle()
            log['perf']=ev("""async()=>{
                const rows=[],r=t.renderer,p=t.resident.position;
                const gl=r.getContext(),info=gl.getExtension('WEBGL_debug_renderer_info');
                for(const duration of [10000,30000,30000,30000]){
                    const times=[],draws=[],triangles=[],start=performance.now();
                    for(let last=start;last-start<duration;){
                        const s=(last-start)/duration;
                        p.x=82-Math.sin(Math.PI*s)*28;p.z=7;
                        t.cam(null);
                        await new Promise(requestAnimationFrame);
                        const now=performance.now();
                        times.push(now-last);last=now;
                        draws.push(r.info.render.calls);triangles.push(r.info.render.triangles);
                    }
                    const sum=a=>a.reduce((x,y)=>x+y,0),avg=a=>sum(a)/a.length;
                    const n=times.length;
                    rows.push({ms:sum(times),frames:n,fps:1000/avg(times),p95:[...times].sort((x,y)=>x-y)[Math.ceil(n*.95)-1],
                        long50:times.filter(x=>x>50).length,long100:times.filter(x=>x>100).length,
                        calls:avg(draws),triangles:avg(triangles),textures:r.info.memory.textures,geometries:r.info.memory.geometries,
                        gpu:info&&gl.getParameter(info.UNMASKED_RENDERER_WEBGL),...t.report()});
                }
                return rows
            }""")
            print('perf',[(x['frames'],x['p95']) for x in log['perf']]);assert not errors,errors
            sys.exit(0)
        if '--targets' in sys.argv:
            mark=ev('t.overlap()');settle()
            tap('t.homeTap(0)');r=ref('chair')
            assert 'Стул' in r['menu'] and not (r.get('ground') or r.get('talk'))
            button('Ещё');assert 'Переставить' in ev('t.report().menu')
            button('Назад');click('#object-acts h3 button')
            tap(mark);r=ref('mark')
            assert r.get('talk')=='Марк' and not (r.get('menu') or r.get('ground'))
            click('#social .talk-close')
            ev('t.lamp()');settle()
            for i,name,word in [(1,'lamp','Лампа'),(0,'stand','Тумбочка')]:
                tap(f't.homeTap({i})');r=ref(name)
                assert word in r['menu'] and not r.get('ground')
                click('#object-acts h3 button')
            assert ev('t.wall()')
            tap('t.homeTap(1)');r=ref('wall')
            assert not (r.get('menu') or r.get('talk') or r.get('goal') or r.get('ground'))
            assert not errors,errors
            sys.exit(0)
        log['items']=ev('t.home()');settle()
        if '--edges' in sys.argv:
            # Dragging the image of a chair must not open either card or send the hero walking.
            x,y=ev('t.homeTap(0)')
            p.mouse.move(x,y);p.mouse.down();p.mouse.move(x+62,y+12,steps=5);p.mouse.up()
            r=ref('drag',False)
            assert not (r.get('menu') or r.get('goal') or r.get('ground'))
            ev('t.setFunds(30);t.cityStart(true)');settle()
            # The first visit to Centre awards 15 coins independently of orders.
            p.wait_for_function('t.earth.family.coins===45',timeout=8000)
            for val,txt in [('11,40','Не хватает 1'),('30,100','Ты уже сыт')]:
                ev('t.setFunds('+val+')');tableTap();choose()
                assert txt in ref('limit'+val[:2])['menu']
                click('#object-acts h3 button')
            ev('t.setFunds()');tableTap();button('Поесть здесь')
            for width,height in [(320,568),(844,390),(390,844)]:
                p.set_viewport_size(dict(width=width,height=height))
                p.wait_for_timeout(350)
                ev('t.ticks(2)')
                v=ev('''()=>{const r=document.querySelector('#object-acts').getBoundingClientRect();
                    const ok=[...document.querySelectorAll('#object-acts button')].every(b=>b.offsetHeight>=44&&b.offsetWidth>=44);
                    return [r.left,r.top,r.right,r.bottom,ok]}''')
                assert v[0]>=0 and v[1]>=0 and v[2]<=width+1 and v[3]<=height+1 and v[4],v
                ref('bounds'+str(width))
            click('#object-acts h3 button')
            for mode in ('high','eco'):
                ev('''mode=>{const s=document.querySelector('#graphics-mode');s.value=mode;s.dispatchEvent(new Event('change'));t.ticks(3)}''',mode)
                assert ref(mode)['mode']==mode
            tableTap();choose();button('Заказать');seat()
            p.keyboard.down('w');ev('t.ticks(34,false)');p.keyboard.up('w')
            r=ref('manual',False);balance(r);assert not r['active']
            ev('t.cityStart(true)');settle()
            tableTap();choose();button('Заказать');seat()
            pad=p.locator('#pad').bounding_box()
            p.mouse.move(pad['x']+pad['width']/2,pad['y']+pad['height']*.22);p.mouse.down()
            ev('t.ticks(34,false)');p.mouse.up()
            r=ref('pad',False);balance(r);assert not r['active']
            ev('t.cityStart(true)');settle()
            tableTap();choose();button('Заказать');seat()
            ev("ResidentChoice.selected='mark';t.ticks(2,false)")
            assert not ev('t.acts.busy')
            ev("ResidentChoice.selected='resident';t.ticks(2,false)")
            balance(ref('heroChanged',False))
            tableTap();choose();button('Заказать');seat()
            click('#life-menu summary');ev('t.ticks(45,false)')
            balance(ref('openedMenu',False));assert not ev('t.acts.busy')
            click('#play-close')
            tableTap();choose();button('Заказать');seat()
            ev("localStorage.setItem('riverside.walk.oddjobs.v1',JSON.stringify({left:[0,1,2]}))")
            p.reload(wait_until='domcontentloaded');ready();ev('t.ticks(2)')
            r=ref('restart',False);balance(r);assert not r['active'] and not r['plate']
            assert ev('t.delivery()')
            ev('t.cityStart(true)');settle();ev('t.occupied(true)')
            tableTap();button('Сесть');seat()
            assert abs(ref('otherChair')['player'][2]+3.118)<.14
            stand();ev('t.occupied(false)')
            click('#venue-bar button:first-child');ev('t.ticks(140)')
            click('#venue-bar button:first-child')
            click('#venue-service section button:first-child')
            balance(ref('counter'),True)
            click('#venue-service header button');click('#venue-bar button:last-child')
            ev('t.ticks(170,false)');assert not ref('exit',False).get('venue')
            assert not errors,errors
            sys.exit(0)
        for i in (0,1,2):
            tap('t.homeTap('+str(i)+')');r=ref('home'+str(i))
            assert 'Сесть' in r.get('menu','')
            if i<2:
                button('Сесть');ev('t.ticks(105)');r=ref('sit'+str(i))
                assert r['active'] and abs(r['player'][0]-log['items'][i]['x'])<.13
                click('#act-status button');ev('t.ticks(40,false)');assert not ref('stand'+str(i),False)['active']
            else:ev('t.acts.closeMenu()')
        if '--route' in sys.argv and not before:
            tap('t.homeTap(0)');button('Сесть')
            ev('''async()=>{
                const key=t.furniture.storage,list=JSON.parse(localStorage.getItem(key));
                list.shift();localStorage.setItem(key,JSON.stringify(list));
                await t.furniture.reload();t.ticks(5,false)
            }''')
            assert ev('!t.acts.busy && t.furniture.items.length===2 && Math.abs(t.furniture.items[0].x+16.33)<.01')
            ev('t.home()');settle()
        if '--route' in sys.argv:
            log['path']=[]
            for x,z in [(-13.5,14.6),(-8,12.5),(1.5,11.5),(11,10.5),(20,8.6),(36,7),(61,7),(82,7),(82,4.2)]:
                leg=ev(f't.walk({x},{z})')
                log['path'].append(leg)
                print('leg',leg['to'],leg['end'],leg['arrived'],flush=True)
                if x in (1.5,61):
                    ev('t.cam(null)');ref('bridge' if x<5 else 'centre')
            assert all(v['arrived'] for v in log['path'])
        if '--route' in sys.argv:
            log['cafe']=ev('t.where().item')
            ev('t.cam([83,12.75,7,82,10.85,1])')
        else:
            log['cafe']=ev('t.cityStart(false)')
        settle()
        tap('t.cafePoint(0,1.28,4)');door=ref('door')
        if before:
            ev('t.ticks(130,false)');ref('oldEntry',False);p.keyboard.press('Escape')
        else:
            button('Войти');ev('t.ticks(140)');assert ref('inside')['venue']==door['cafe']
            if '--route' in sys.argv:
                ev('t.cam(null)');ref('walkCamera')
        if '--route' in sys.argv and not before:
            ev('t.cam([80.7,13.25,1.3,79.28,10.1,-2.26])')
        else:
            ev('t.cityStart(true)');settle()
        ev('t.setFunds()')
        tap('t.cafePoint(-2.95,.78,.85)');table=ref('table')
        if before:
            ev('t.ticks(140,false)');ref('oldTable',False)
        else:
            assert 'Поесть здесь' in table.get('menu','')
            button('Поесть здесь');ref('meals');button('Омлет')
            assert 'Заказать за 12' in ref('confirm')['menu']
            button('Назад');assert 'Омлет' in ev('t.report().menu')
            button('Назад');assert 'Поесть здесь' in ev('t.report().menu')
            tap([w*.63,h*.72])
            assert ev('!t.report().goal&&!t.report().ground&&!t.report().menu')
            tableTap();choose();button('Заказать');ev('t.ticks(4,false)');stand()
            balance(ref('walkCancel',False))
            tableTap();choose();button('Заказать');seat();balance(ref('served'))
            stand();balance(ref('cancelled',False))
            tableTap();choose();button('Заказать');seat()
            ev("""()=>{const save=Storage.prototype.setItem;try{
                Storage.prototype.setItem=function(k,v){if(k==='riverside.walk.earth.v1')throw Error('full');return save.call(this,k,v)};
                t.ticks(65,false)
            }finally{Storage.prototype.setItem=save}}""")
            failed=ref('failed',False);balance(failed);assert not failed['active']
            # Notification timers run on wall time, independently of the simulated frame steps.
            notice=p.locator('#quest-toast').filter(has_text='Не удалось сохранить заказ')
            notice.wait_for(state='visible',timeout=9000)
            ev('t.ticks(1)');ref('saveError')
            notice.wait_for(state='hidden',timeout=7000)
            tableTap();choose()
            ev("""()=>{const btn=document.querySelector('#object-acts>button');btn.click();btn.click()}""")
            seat();tableTap();tableTap();ev('t.ticks(24)');paid=ref('bite');balance(paid,True)
            assert paid['active'] and paid['plate'] and paid['bite']
            if '--route' in sys.argv:
                ev('t.cam([81.8,10.58,-1.85,79.05,10.34,-1.69])');ref('profile')
                ev('t.cam([79.06,14.9,-1.32,79.05,9.75,-1.58])');ref('top')
                ev('t.cam([79.05,10.77,-4.05,79.05,10.48,-1.18])');ref('front')
                ev('t.cam(null)');ref('eatCamera')
                stand()
            else:
                ev('t.ticks(212,false)')
            r=ref('paidExit',False);balance(r,True)
            assert not (r['active'] or r['plate'] or r['bite'])
            click('#venue-bar button:last-child');ev('t.ticks(175)')
            assert not ref('outside').get('venue')
            p.reload(wait_until='domcontentloaded');ready();ev('t.ticks(1)')
            restored=ref('restored',False);balance(restored,True)
            assert not restored['active'] and not restored['plate'] and not restored['bite']
            assert ev('t.furniture.items.filter(o=>o.id==="WoodenChair_01").length')==2
        assert not errors,errors
    except Exception:
        print(errors,flush=True);p.screenshot(path=str(out/'error.jpg'));raise
    finally:
        (out/'run.json').write_text(json.dumps(log,ensure_ascii=False,indent=2))
        b.close();server.shutdown()
