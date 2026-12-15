"""Run python3 voxel-field/tools/graphics-check/child-menu.py OUT [--phone|--pc] [--baseline] [--fishing].
Run from the project root. Use --baseline on pre-redesign code for comparison.
Keep the game at its first frame for comparable views. Only the HTTP test
response is instrumented. UI, event handlers and WebGL previews run normally.
"""
from pathlib import Path
import sys,shutil,json,threading,functools
from urllib.parse import urlsplit
from http.server import ThreadingHTTPServer
from playwright.sync_api import sync_playwright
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
   earth,acts,furniture,resident,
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
  p=c.new_page();p.set_default_timeout(8000)
  p.add_init_script(SETUP+"""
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
    else:p.locator(sel).first.click(timeout=12000)
    p.wait_for_timeout(130)
   def stats(sel):
    return ev('''sel=>[...document.querySelectorAll(sel)].filter(b=>b.getClientRects().length).map(b=>{let r=b.getBoundingClientRect();return [b.id||b.dataset.shelfTab||b.className,b.textContent.trim().slice(0,16),Math.round(r.width),Math.round(r.height)]})''',sel)
   shot('world')
   log('hud',stats('#design,#family-bar,#goals-toggle,#hero-toggle,#life-menu summary'))
   def visible(sel):
    return p.locator(sel).first.is_visible()
   def turn(sel):
    model=p.locator(sel)
    model.wait_for(state='visible')
    before=model.evaluate('c=>c.toDataURL()')
    if mobile:
     box=model.bounding_box()
     x=box['x']+box['width']/2;y=box['y']+box['height']/2
     p.mouse.move(x,y);p.mouse.down();p.mouse.move(x+26,y);p.mouse.up()
    else:model.press('ArrowRight')
    p.wait_for_function('([s,prev])=>document.querySelector(s).toDataURL()!==prev',arg=[sel,before])
    assert not ev('sim.info()[3] || sim.info()[4]')
   def section(key):
    if not visible('#landscape-menu'):click('#design')
    click('[data-shelf-tab="'+key+'"]')
   def balance():
    return ev('sim.earth.family.coins')
   click('#life-menu summary');shot('menu');log('menu',stats('#life-menu .life-card>*'))
   if not base:
    click('#play-settings');shot('settings')
    assert visible('#settings-back') and not visible('#play-settings')
    p.keyboard.press('Escape')
    assert visible('#play-settings')
   click('#life-menu summary')
   click('#hero-toggle');shot('hero')
   if not base:
    turn('#care-model')
    click('[data-care=food]');shot('snack')
    click('#produce [aria-label^="Морковь"]');shot('food')
    click('#pack-pin')
    click('#food-actions .food-primary')
    current=log('snack',ev('sim.read()'))
    assert current[0]>29 and current[4]==2
    click('#pantry-back');click('#show-pack');shot('bag')
    assert visible('#produce .pantry-grid [aria-label^="Морковь"]')
   click('#pantry-close')
   click('#design');shot('catalog');tabs=log('catalog',stats('.shelf-tabs button'))
   if not base:
    assert len(tabs)==9 and all(w>=48 and h>=48 for k,label,w,h in tabs)
   click('[data-shelf-tab="garden"]');shot('garden')
   click('#catalog-close')
   section('furniture');shot('furn')
   money=balance()
   if not base:
    click('#bm .bm-card')
    turn('#item-view canvas');shot('model')
    click('#item-view footer button')
    assert not visible('#item-view') and balance()==money
    click('#bm .bm-card');click('#item-view .accept')
    assert visible('#furn-bar') and balance()==money
    click('#furn-bar [data-f=close]')
    if visible('#bm'):click('#bm [data-act=close]')
    section('transport');shot('transport')
    click('[data-ride=bike]')
    p.wait_for_selector('#item-view canvas:visible')
    assert not visible('#item-view img')
    shot('buy')
    turn('#item-view canvas')
    p.keyboard.press('Escape')
    assert not visible('#item-view') and balance()==money
    click('#catalog-close')
    for k in ['seeds','farm','tools','angling']:
     section(k);shot(k)
     assert visible('[data-page='+k+']') or visible('#landscape-menu [data-parent='+k+']')
     if k=='angling':
      click('[data-page=angling] [data-hand-tool=rod]');shot('rod')
      assert visible('#item-view img') and not visible('#item-view canvas')
      click('#item-view footer button')
      assert balance()==money
      click('#open-catch')
      assert 'Улов' in p.locator('#pantry-title').inner_text()
      click('#pantry-close')
     else:click('#catalog-close')
    click('#goals-toggle');shot('goals');click('#goals-close')
    section('building');shot('build')
    click('#bm [data-act=close]')
    assert not visible('#bm')
    # Test both paths for the same control, with and without a nearby fixture.
    ev("sim.resident.position.set(300,8,300)")
    click('#hero-toggle');click('[data-care=toilet]');shot('missing')
    click('#food-note button')
    assert visible('#bm [data-cat=bath][aria-selected=true]') and balance()==money
    click('#bm [data-act=close]')
    ev("sim.resident.position.set(-17,8,33)")
    click('#hero-toggle');click('[data-care=toilet]')
    assert not visible('#hero-panel') and ev('sim.acts.busy')
    ev('sim.acts.cancel()')
    ev('sim.furniture.select(sim.furniture.items.find(o=>o.id==="bath_toilet"))')
    click('[data-f=remove]');shot('remove');click('#item-view footer button')
    assert ev('sim.furniture.items.length')==3
    click('[data-f=remove]');click('#item-view .accept')
    assert ev('sim.furniture.items.length')==2 and balance()==money
    click('[data-f=close]')
    section('transport');click('[data-ride=scooter]');click('#item-view .accept')
    click('#ride-exit')
    assert balance()==money-80 and not visible('#ride-bar')
    log('afterRide',balance())
    section('tools');click('[data-hand-tool=spade]');click('#item-view .accept')
    assert ev('sim.earth.family.tools.spade')
    # The first spade pays a separate 10-coin quest reward at the next tick.
    p.wait_for_function('sim.earth.family.coins === '+str(money-80-12+10))
    log('afterQuest',balance())
    if visible('#build-bar'):click('#design')
    if visible('#landscape-menu'):click('#catalog-close')
    if mobile and '--fishing' in sys.argv:
     p.set_default_timeout(60000)
     ev("FishingGame.open({earth:sim.earth,weather:'sunny',place:'pier',hero:'resident'})")
     p.wait_for_function("!document.querySelector('.fg-wait')?.offsetHeight")
     shot('fishing')
     click('.fg-bucket')
     assert visible('.fg-bucket-panel')
     click('.fg-bucket')
     click('.fg-shop');shot('tackle')
     click('.fg-shop-close');click('.fg-close')
     p.wait_for_selector('#fishing-game',state='detached')
     assert not visible('#fishing-game')
    if mobile:
     for w,h in [(320,568),(844,390)]:
      p.set_viewport_size({'width':w,'height':h})
      click('#design');shot('shelf'+str(w))
      click('#catalog-close')
      click('#hero-toggle');shot('care'+str(w));click('#pantry-close')
      click('#life-menu summary');shot('menu'+str(w));click('#play-close')
   log('finish',ev('sim.info()'))
   assert not errors,errors
  except Exception:
   shot('error')
   raise
  finally:
   log('errors',errors)
   (out/(device+'.json')).write_text(json.dumps(results,ensure_ascii=False,indent=2))
   c.close()
 b.close();server.shutdown()
