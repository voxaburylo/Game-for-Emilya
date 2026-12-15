"""Run python3 voxel-field/tools/graphics-check/submenus.py OUT [--phone|--pc] [--baseline] [--fishing] [--school] [--editor].
Run from the project root. Use --baseline on pre-redesign code for comparison.
Keep the game at its first frame for comparable views. Only the HTTP test
response is instrumented. UI, event handlers and WebGL previews run normally.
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
   earth,acts,furniture,resident,scene,camera,farm,
   info(){const gl=renderer.getContext();return [gl.getParameter(gl.VERSION),gl.drawingBufferWidth,gl.drawingBufferHeight,gl.getError(),gl.isContextLost()]},
   read(){return [earth.satiety(ResidentChoice.selected),Mood.needs,Mood.mood.label,document.querySelector('#mood-bubble')?.textContent,earth.quantity('carrot')]}
 };''')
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
  p=c.new_page();p.set_default_timeout(60000)
  p.add_init_script(SETUP+"""
   window.painted=new Map();
   const drawText=CanvasRenderingContext2D.prototype.fillText;
   CanvasRenderingContext2D.prototype.fillText=function(t,...args){
    if(this.canvas.width===512&&/ПРОДАЁТСЯ|Продаётся|Сельхозтехника|СВАЛКА|Свалка|ШКОЛА|под бизнес|ПОД БИЗНЕС|ДОСКА ОБЪЯВЛЕНИЙ|Доска объявлений/i.test(t))painted.set(t,this.canvas);
    return drawText.call(this,t,...args);
   };
   localStorage.setItem('riverside.graphics.v1','high');
   if(!localStorage.getItem('riverside.walk.earth.v1'))localStorage.setItem('riverside.walk.earth.v1',JSON.stringify({family:{satiety:{resident:29},harvest:{carrot:3,apple:1,tomato:2,bilberry:4,egg:1},cooked:{fishCooked:1}}}));
   localStorage.setItem('riverside.walk.furniture.v1',JSON.stringify(['bath_toilet','bath_basin','bath_tub'].map((id,i)=>({id,x:-17+i*3,y:8,z:32,rot:0}))));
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
   log('start',ev('sim.read()'))

   def click(sel):
    if sel.startswith('.fg-'):
     # The live water shader can make Playwright's multi-frame stability
     # check expensive on software GPUs. Check the hit and tap its centre.
     x,y=ev('''s=>{const b=document.querySelector(s),r=b.getBoundingClientRect();
      const x=r.x+r.width/2,y=r.y+r.height/2;
      if(!b.contains(document.elementFromPoint(x,y)))throw Error('Covered '+s);
      return [x,y];}''',sel)
     p.touchscreen.tap(x,y)
    else:p.locator(sel).first.click()
    p.wait_for_timeout(130)
   def page(sel,key):
    click(sel+' .picture-pages [data-page='+key+']')
    assert present(sel+' .picture-pages [data-page='+key+'][aria-pressed=true]')
   def money():return ev('sim.earth.family.coins')
   def present(sel):return p.locator(sel).first.is_visible()
   def screen(key,sel):
    shot(key)
    v=ev("""s=>{const d=document.querySelector(s);if(!d)return null;
      const r=d.getBoundingClientRect(),buttons=[...d.querySelectorAll('button,summary')].filter(x=>x.getClientRects().length);
      return [Math.round(r.width),Math.round(r.height),d.scrollHeight,d.scrollWidth,buttons.length,buttons.filter(k=>k.getBoundingClientRect().height<43).length]}""",sel)
    log(key,v)
    if not base:
     assert v[3]<=v[0]+1,(key,v)
     if key in ('menu','goals','skills','wallet','phone','city') and size['height']>=844:
      assert v[2]<=v[1]+2,(key,v)
     if key in ('menu','skills','wallet','phone','city','map','vehicles','land','help','goals'):
      assert not v[-1],(key,v)
   def esc():
    p.keyboard.press('Escape');p.wait_for_timeout(150)
   def msg(text):
    ev("t=>{const h=document.querySelector('#hint');h.textContent=t;h.hidden=false}",text)
   ev("""()=>{let a=document.createElement('div');a.id='sign-proof';a.style.cssText='position:fixed;inset:0;display:grid;grid-template-columns:1fr 1fr;align-content:center;gap:10px;background:#e2e8df;z-index:999999;padding:12px';
    document.body.append(a);for(const [n,c] of painted){const i=new Image();i.src=c.toDataURL();i.style.width='100%';a.append(i)}}""")
   log('boards',ev('[...painted.keys()]'));shot('boards');ev('document.querySelector("#sign-proof").remove()')
   shot('world')
   click('#life-menu summary');screen('menu','#life-menu .kid-grid')
   if not base:
    click('#menu-help');screen('help','#help-book')
    click('#help-book details:nth-child(2) summary')
    page('#help-book','mail');screen('history','#help-book')
    assert 'Джойстик' in p.locator('.help-history').inner_text()
    click('#help-book header button')
    assert present('#menu-skills')
   click('#menu-skills');screen('skills','#skills-panel')
   if not base:
    for k in ('sport','garden','trade','social','animals','wood','cooking','build','fishing'):
     click('[data-skill='+k+']')
     assert present('[data-skill='+k+'][aria-pressed=true]')
   click('#skills-panel .ui-icon-btn')
   click('#wallet');screen('wallet','#economy-panel')
   if not base:
    before=money();click('.eco-pig button')
    # The quest clock runs every 400 ms independently of the render loop.
    # Wait for the first deposit bonus before checking both account balances.
    assert present('.eco-pig') and ev('Economy.state.piggy')==10
    p.wait_for_function('n=>sim.earth.family.coins===n',arg=before)
    click('.eco-pig button:last-child')
    assert log('firstSavingBonus',money()-before)==10
    before=money();click('.eco-pig button')
    assert money()==before-10 and ev('Economy.state.piggy')==10
    click('.eco-pig button:last-child')
    assert money()==before and ev('Economy.state.piggy')==0
    for k in ('market','mail','heart'):page('#economy-panel',k)
    screen('dream','#economy-panel')
   click('.eco-close')
   click('#goals-toggle');screen('goals','#goals-panel')
   if not base:
    for k in ('garden','map_pin','medal'):page('#goals-panel',k)
    assert present('#goals-panel details[open] ul')
    screen('awards','#goals-panel')
    page('#goals-panel','flag')
   click('#goals-close')
   click('#life-menu summary');click('#menu-phone');screen('phone','#sale-phone')
   if not base:
    before=money()
    page('#sale-phone','ambulance');screen('sos','#sale-phone')
    assert not present('#sale-stock')
    page('#sale-phone','paw');screen('pets','#sale-phone')
    click('[data-shop=food]');esc()
    assert money()==before and present('#pet-shop')
    page('#sale-phone','market')
    click('[data-sale=carrot]');screen('sale','#item-view');click('#item-view footer button')
    assert money()==before and ev("sim.earth.quantity('carrot')")==3
    click('[data-sale=carrot]');click('#item-view .accept')
    assert money()>before and ev("sim.earth.quantity('carrot')")==2
    log('saleDelta',money()-before)
   click('#phone-close')
   click('#life-menu summary');click('#world-atlas')
   screen('map','dialog[open]');esc()
   if present('#life-menu .kid-grid'):click('#play-close')
   ev('walkTractor.openShop()');screen('vehicles','#tractor-dialog')
   if not base:
    before=money()
    click('.td-row:enabled');shot('buy');click('#item-view footer button')
    assert money()==before and present('#tractor-dialog')
   click('#tractor-dialog header button')
   ev("walkEstate.update(.01,walkEstate.signSpots().find(x=>x.type==='home'))")
   ev('document.querySelector("#land-act").click()');screen('land','#land-dialog');click('#land-dialog header button')
   ev("walkEstate.update(.01,{x:999,z:999})")
   ev('document.getElementById("city-board").showModal()');screen('city','#city-board')
   if not base:
    page('#city-board','ambulance');screen('jobs','#city-board')
    page('#city-board','market');screen('soon','#city-board')
   esc()
   msg('Коснись пустой грядки или выдели участок для посева.');shot('plant')
   msg('Не хватает ₵ 30. Собери чернику в лесу и продай её из рюкзака.');shot('short')
   ev("sim.acts.menuAt('Диван',[{icon:'🪑',label:'Сесть'},{icon:'😴',label:'Вздремнуть'},{icon:'📖',label:'Почитать книгу'}],{clientX:innerWidth/2,clientY:innerHeight/2})")
   screen('actions','#object-acts')
   ev('sim.acts.closeMenu()')
   click('#design');click('[data-shelf-tab=garden]');screen('garden','#landscape-menu')
   if not base:
    click('[data-shelf-chip=paths]');assert present('[data-page=paths]')
    click('[data-shelf-chip=beds]');assert present('[data-page=beds]')
   click('#catalog-close')
   click('#design');click('[data-shelf-tab=furniture]');screen('furn','#bm');click('#bm [data-act=close]')
   if '--fishing' in sys.argv and mobile:
    p.set_default_timeout(60000)
    ev("FishingGame.open({earth:sim.earth,weather:'sunny',place:'pier',hero:'resident'})")
    p.wait_for_function("!document.querySelector('.fg-wait')?.offsetHeight")
    click('.fg-bucket');assert present('.fg-bucket-panel')
    click('.fg-bucket');click('.fg-shop');screen('tackle','.fg-shop-panel')
    for tab in ('reel','bait','rod'):click('.fg-tabs [data-tab='+tab+']')
    click('.fg-shop-close');click('.fg-close')
    p.wait_for_selector('#fishing-game',state='detached')
   if '--school' in sys.argv:
    ev('School.openDiary()');click('#school [data-tab=lesson]');screen('school','.sc-sheet')
    click('#school [data-tab=diary]');click('#school [data-exit]')
   log('glEnd',ev('sim.info()'))
   if mobile and not base:
    for w,h in [(320,568),(844,390)]:
     p.set_viewport_size({'width':w,'height':h})
     click('#life-menu summary');click('#menu-help')
     screen('help'+str(w),'#help-book');esc()
     click('#menu-phone');page('#sale-phone','ambulance')
     screen('sos'+str(w),'#sale-phone');click('#phone-close')
     click('#goals-toggle');screen('goals'+str(w),'#goals-panel');click('#goals-close')
     assert present('#hero-toggle')
    p.set_viewport_size(size)
   if '--editor' in sys.argv:
    ev("()=>{localStorage.setItem('riverside.hero.chosen','0');ResidentChoice.choose()}")
    p.wait_for_selector('.resident-choice[open]')
    screen('residents','.resident-choice')
    if not base:click('.choose-traits summary')
    click('.trait-choice label')
    if not base:
     shot('traits');click('.choose-traits summary')
    click('.many label')
    p.locator('.nick-field input').fill('Солнышко')
    click('.resident-choice button[type=submit]')
    assert not present('.resident-choice')
    p.goto(origin+'/walk/people.html?tab=face',wait_until='domcontentloaded')
    p.wait_for_selector('#tabs button',timeout=60000);p.wait_for_timeout(1500)
    shot('people')
    p.set_default_timeout(60000)
    for control in ('#v-body','#t-body','#t-face','#v-face'):
     p.locator(control).click()
    assert present('#t-face[aria-selected=true]')
    assert present('#tabs')

   assert not errors,errors
  except Exception:
   shot('error')
   raise
  finally:
   log('errors',errors)
   (out/(device+'.json')).write_text(json.dumps(results,ensure_ascii=False,indent=2))
   c.close()
 b.close();server.shutdown()
