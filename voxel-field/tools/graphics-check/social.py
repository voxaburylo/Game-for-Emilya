"""Run from the repo root. python3 -B voxel-field/tools/graphics-check/social.py OUT [--baseline|--family] [--phone|--pc]
Only the local test response pauses rendering after one frame. The baseline
fixture uses the real resident loader. The new build uses the
invitation menu and the same camera and position.
"""
from pathlib import Path
import sys,shutil,json,threading,functools
from urllib.parse import urlsplit
from http.server import ThreadingHTTPServer
from playwright.sync_api import sync_playwright
sys.path.insert(0,str(Path('voxel-field/tools/graphics-check').resolve()))
from capture import SETUP,QuietServer
out=Path(sys.argv[1]);out.mkdir(exist_ok=True)
base='--baseline' in sys.argv
root=Path('voxel-field')
server=ThreadingHTTPServer(('127.0.0.1',0),functools.partial(QuietServer,directory=str(root)))
threading.Thread(target=server.serve_forever,daemon=True).start()
origin='http://127.0.0.1:'+str(server.server_port)
js=(root/'walk/walk.js').read_text()
pre,_,post=js.rpartition('requestAnimationFrame(frame);')
js=pre+post.replace('frame(performance.now());','''frame(performance.now());
 window.sim={
   earth,acts,furniture,resident,scene,camera,farm,net,person,
   async mark(){
     const actor=await loadForestActor('resident',heights.resident,'mark');
     const v=resident.position.clone().sub(camera.position);v.y=0;v.normalize();
     const p=resident.position;
     for(const a of [.74,-.74,0,1.4,-1.4,2,-2]){
      const d=v.clone().applyAxisAngle(new THREE.Vector3(0,1,0),a).multiplyScalar(2.05);
      const x=d.x+p.x,z=d.z+p.z,y=floor(x,z);
      if(!collision.free(x,z,.42)||!collision.clearInteraction(p.x,p.z,x,z)||Math.abs(y-p.y)>.5)continue;
      actor.body.position.set(x,y,z);actor.body.rotation.y=Math.atan2(d.x,d.z);
      scene.add(actor.body);actor.play('idle',24,.02);this.fixture=actor;break;
     }
     this.draw();
   },
   draw(){renderer.render(scene,camera);},
   point(b,h=.6){
      const v=b.position.clone();v.y+=h;v.project(camera);
      return [(v.x+1)*innerWidth/2,(1-v.y)*innerHeight/2];
   },
   info(){const gl=renderer.getContext();return [gl.getParameter(gl.VERSION),gl.drawingBufferWidth,gl.drawingBufferHeight,gl.getError(),gl.isContextLost()]},
   read(){return [earth.satiety(ResidentChoice.selected),Mood.needs,Mood.mood.label,document.querySelector('#mood-bubble')?.textContent,earth.quantity('carrot')]}
 };''')
if not base and '--family' in sys.argv:
 # Provide a local, ephemeral family through createFamily's test client.
 js=js.replace('createFamily(THREE,scene,{earth,floor,collision,heights,',"""
 createFamily(THREE,scene,{earth,floor,collision,heights,
    me:'b'.repeat(36),client:{
        channel:()=>({subscribe(){},on(){},send(){}}),rpc:async()=>({}),
        from:table=>({select:()=>({data:table==='family_members'?[{uid:'b'.repeat(36),family_id:1}]:[],
          eq:()=>({maybeSingle:()=>({data:{id:1,kids:{home:{room:'riverside',x:0,z:0},
             kids:{k1234:{name:'Катя',stage:'child',base:'lina',sex:'f',traits:['active']}}}}})})})})
    },""")
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=shutil.which('chromium'),args=['--enable-unsafe-swiftshader','--disable-background-networking'])
 for device in (['pc'] if '--pc' in sys.argv else ['phone'] if '--phone' in sys.argv else ['phone','pc']):
  mobile=device=='phone';size={'width':390,'height':844} if mobile else {'width':1920,'height':1080}
  c=b.new_context(viewport=size,screen=size,device_scale_factor=2 if mobile else 1,has_touch=mobile,is_mobile=mobile,service_workers='block',reduced_motion='reduce')
  def route(r):
   req=r.request
   if not req.url.startswith(origin+'/') or '/api/' in req.url:return r.abort()
   path=urlsplit(req.url).path
   if path=='/walk/walk.js':return r.fulfill(content_type='text/javascript',body=js)

   return r.continue_()
  c.route('**/*',route);c.route_web_socket('**/*',lambda s:s.close())
  p=c.new_page();p.set_default_timeout(16000)
  p.add_init_script(SETUP+"""
   localStorage.setItem('riverside.graphics.v1','high');
  """)
  errors=[];results={}
  p.on('pageerror',lambda e:errors.append(str(e)))
  p.on('console',lambda m:errors.append(m.text[:320]) if m.type=='error' or m.text.startswith('3D preview') else None)
  p.on('response',lambda r:errors.append([urlsplit(r.url).path,r.status]) if r.status>=400 else None)
  ev=p.evaluate
  def shot(key):
   p.wait_for_timeout(280)
   p.screenshot(path=str(out/(device+'-'+key+'.png')))
  def log(name,v):
   results[name]=v;print(name,v,flush=True);return v
  try:
   p.goto(origin+'/walk/?online=0',wait_until='domcontentloaded',timeout=90000)
   p.wait_for_function('!!window.sim',timeout=100000)
   ev('sim.furniture.ready')
   log('browser',b.version)
   log('gl',ev('sim.info()'))
   log("start",ev("sim.read()"))

   def tap(x,y):
    if mobile:p.touchscreen.tap(x,y)
    else:p.mouse.click(x,y)
    p.wait_for_timeout(260)
   def click(sel):p.locator(sel).first.click();p.wait_for_timeout(110)
   def visible(sel):return p.locator(sel).first.is_visible()
   def state():
    return ev('''()=>({conversation:!!document.querySelector('#social[open]'),
     ground:!!document.querySelector('#cell-actions:not([hidden])'),joy:Mood.joy,
     guests:!!document.querySelector('#menu-company')})''')
   if base:
    ev('sim.mark()')
    x,y=log('point',ev('sim.point(sim.fixture.body,1.1)'))
    shot('world');tap(x,y);shot('talk')
    assert not log('result',state())['conversation'] and state()['ground']
   else:
    def invite(model):
     click('#life-menu summary')
     if 'point' not in results:shot('menu')
     click('#menu-company')
     if 'point' not in results:shot('invite')
     assert p.locator('#social [data-invite]').count()==4
     click('[data-invite='+model+']')
     p.wait_for_function("m=>!!sim.scene.getObjectByName('guest-'+m)",arg=model,timeout=12000)
     ev("sim.draw()")
     return ev("m=>sim.point(sim.scene.getObjectByName('guest-'+m),1.1)",model)
    def meter():
     return ev("()=>[document.querySelector('#talk-name').textContent,document.querySelector('#social progress').value,document.querySelector('#social strong').textContent,document.querySelector('#social p:last-child').textContent]")
    def bounds():
     return ev("""()=>{let b=document.querySelector('#social'),r=b.getBoundingClientRect();
     return [b.scrollWidth-b.clientWidth,b.scrollHeight-b.clientHeight,r.top,r.bottom,
       [...b.querySelectorAll('button')].filter(x=>x.offsetWidth>0).every(x=>x.offsetWidth>=44&&x.offsetHeight>=44&&x.scrollWidth<=x.clientWidth+1)]}""")
    x,y=log('point',invite('mark'))
    shot('world');tap(x,y);shot('talk')
    assert log('result',state())['conversation'] and not state()['ground']
    assert log('mark',meter())[:2]==['Марк',55]
    before=ev('Mood.joy')
    click('[data-social=joke]');p.wait_for_timeout(640)
    shot('joke');assert log('joke',meter())[:3]==['Марк',67,'+12']
    assert ev('Mood.joy')>before
    assert log('bounds',bounds())[:2]==[0,0]
    assert bounds()[-1]
    click('[data-social=joke]');p.wait_for_timeout(640)
    assert log('repeat',meter())[1:3]==[67,'']
    click('[data-social=more]');shot('more');click('[data-social=praise]');p.wait_for_timeout(600)
    assert log('praise',meter())[1:3]==[75,'+8']
    p.wait_for_timeout(400);click('[data-social=riddle]')
    shot('riddle');assert meter()[2]==''
    click('[data-social=dog]')
    assert 'Подсказка' in meter()[-1] and meter()[1]==75
    click('[data-social=cat]')
    assert log('puzzle',meter())[1:3]==[82,'+7']
    click('.talk-back')
    if mobile:
     for w,h in [(844,390),(320,568),(390,844)]:
      p.set_viewport_size({'width':w,'height':h})
      ev('sim.draw()');shot(str(w));assert log('bounds'+str(w),bounds())[:2]==[0,0] and bounds()[-1]
    p.wait_for_timeout(900);click('[data-social=talk]')
    p.wait_for_timeout(660)
    assert log('ask',meter())[1:3]==[87,'+5']
    click('.talk-close')
    assert not state()['conversation']
    x,y=invite('lina')
    tap(x,y);assert log('lina',meter())[:2]==['Лина',55]
    click('[data-social=cheer]');p.wait_for_timeout(550)
    assert log('cheer',meter())[1:3]==[65,'+10']
    tap(16,120)
    assert not state()['conversation'] and not state()['ground']
    x,y=invite('mark')
    if '--family' in sys.argv:
     # The first frame can precede the async load of the family record.
     log('family',ev('[Family.id,Family.kids().length]'))
     ev('Family.update(.016)')
     p.wait_for_function('Family.socialTargets().length===1')
     ev('Family.update(.016)')
     pos=ev("""()=>{
       const t=Family.socialTargets()[0],p=sim.resident.position;
       const v=p.clone().sub(sim.camera.position);v.y=0;v.normalize();
       v.applyAxisAngle(new THREE.Vector3(0,1,0),-.74).multiplyScalar(1.65);
       t.body.position.copy(p).add(v);
       t.body.rotation.y=Math.atan2(v.x,v.z);
       sim.draw();return sim.point(t.body,.8);
     }""")
     tap(*pos);shot('child')
     assert log('child',meter())[:2]==['Катя',70]
     click('[data-social=joke]');p.wait_for_timeout(580)
     assert log('kidJoke',meter())[1:3]==[79,'+9']
     click('[data-social=more]');shot('kid-choices')
     assert visible('[data-social=feed]') and visible('[data-social=details]') and not visible('[data-social=ball]')
     click('[data-social=games]');shot('games')
     assert visible('[data-social=ball]') and visible('[data-social=draw]')
     click('.talk-back');assert visible('[data-social=feed]')
     click('.talk-back');assert visible('[data-social=joke]')
     click('.talk-close')
    click('#chat-pin')
    assert log('markAgain',meter())[:2]==['Марк',87]
    p.keyboard.press('Escape');assert not state()['conversation']
    click('#life-menu summary');click('#menu-company');click('[data-social=bye]')
    assert ev("!sim.scene.getObjectByName('guest-mark')")
    tap(x,y)
    assert log('ground',state())['ground'] and not state()['conversation']
    # The needs clock is live even with rendering stopped. A conversation
    # must not replace meals, hygiene or rest.
    after=log('end',ev("sim.read()"))
    assert after[4]==results['start'][4]
    for need,initial in results['start'][1].items():
     assert 0<after[1][need]<=initial
   assert log('glEnd',ev('sim.info()'))[-2:]==[0,False]
   assert not errors,errors
  except Exception:
   shot('error')
   raise
  finally:
   log('errors',errors)
   (out/(device+'.json')).write_text(json.dumps(results,ensure_ascii=False,indent=2))
   c.close()
 b.close();server.shutdown()
