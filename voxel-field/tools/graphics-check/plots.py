"""Local garden and building gestures. Only test storage and a loopback server."""
from pathlib import Path
import argparse,json,shutil
from functools import partial
from http.server import ThreadingHTTPServer
from threading import Thread
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright
from capture import SETUP,QuietServer,DEVICES,HERE,instrument

SEED=SETUP+"""
{
  const beds=[{x:-18,z:31,crop:'raspberry',covered:1,planted:1},{x:-17,z:31},{x:-17,z:30}];
  const family={tools:{spade:true},xp:150,coins:600,starterBudget:true,buildBudget:true};
  localStorage.setItem('riverside.walk.earth.v1',JSON.stringify({family,beds}));
}
"""
TOOLS="""
let clock=1000;
window.stepPlot=(n=1)=>{
 const draw=renderer.render;
 try{
  renderer.render=()=>{};
  for(let i=1;i<n;i++)frame(clock+=50);
 }finally{renderer.render=draw;}
 frame(clock+=50);
 const gl=renderer.getContext();
 return {beds:Array.from(earth.beds.values(),b=>[b.x,b.z,b.crop||'-',!!b.covered]),
  flowers:[...earth.landscape.values()].filter(v=>v.type==='flowers').length,
  wet:[...earth.beds.values()].filter(v=>earth.waterWait(v)>0).length,
  raspberry:earth.family.harvest.raspberry,quality:graphics.mode,
  coins:earth.family.coins,mode:!!garden.enabled,action:garden.action?.kind,
  level:earth.level(),moving:!!target,player:resident.position.toArray(),
  review:!document.querySelector('#build-review').hidden,quote:document.querySelector('#build-quote').textContent,
  hint:document.querySelector('#hint').textContent,err:gl.getError(),lost:gl.isContextLost(),
  buffer:[gl.drawingBufferWidth,gl.drawingBufferHeight],version:gl.getParameter(gl.VERSION)};
};
window.plotStart=()=>{
 garden.resumeWalk();reset();
 resident.position.set(-16.25,floor(-16.25,31),31);
 detailCamera=[-16.7,ground(-17,31)+7.4,34.2,-16.7,ground(-17,31),31];
 for(let i=0;i<84;i++){wilderness.update(-16,31);grassBlades.update(-16,31);}
 return stepPlot(3);
};
window.plotXY=([x,z])=>{
 const v=new THREE.Vector3(x,ground(x,z),z).project(camera);
 const r=canvas.getBoundingClientRect();
 return {x:r.left+(v.x+1)*r.width/2,y:r.top+(1-v.y)*r.height/2};
};
window.plotGround=(action)=>{
 if(action==='road')return earth.decorate([{x:-17,z:32}],'dirtPath').count;
 if(action==='undo')return earth.replayBuild(false).reason||'undone';
 if(action==='water'){
    const beds=[30,31].map(z=>earth.bedAt(-17,z));
    for(const b of beds){
        earth.openHole(b.x,b.z);earth.sowSeed(b.x,b.z,'carrot');earth.closeHole();
    }
    objectActs.water(beds);
 }
 if(action==='row'){
    garden.resumeWalk();reset();
    resident.position.set(-16.25,floor(-16.25,31),31);
    return stepPlot(3);
 }
 if(action==='block'){
    const block={x:target.x,z:target.z,r:.26};
    garden.resumeWalk();
    collision.add((x0,z0,x1,z1,out)=>out.push(block));
    return [block.x,block.z];
 }
};
window.beginPlot=tool=>garden.selectArea(tool);
window.plotMenu=([x,z])=>life.open({x,z},{clientX:innerWidth/2,clientY:innerHeight*.73});
window.plotBalance=n=>earth.family.coins=n;
window.finishPlot=()=>garden.resumeWalk();
"""

def run(browser,origin,args):
    dev=args.device
    width,height,dpr=DEVICES[dev]
    size=dict(width=width,height=height)
    errors=[]
    script=None if args.rooms else instrument(args.root).replace("frame(1000);",TOOLS+"\nframe(1000);")
    def route(r):
        if not r.request.url.startswith(origin+'/') or urlsplit(r.request.url).path.startswith('/api/'):
            return r.abort()
        if script and urlsplit(r.request.url).path=='/walk/walk.js':
            return r.fulfill(body=script,content_type='application/javascript')
        r.continue_()
    with browser.new_context(viewport=size,screen=size,is_mobile=dev!='pc',has_touch=dev!='pc',
                             device_scale_factor=dpr,service_workers='block') as ctx:
        ctx.route('**/*',route)
        ctx.route_web_socket('**/*',lambda ws:ws.close())
        print(dev,DEVICES[dev],'Chromium',browser.version,flush=True)
        page=ctx.new_page()
        page.set_default_timeout(90000)
        page.on('pageerror',lambda e:errors.append(str(e)))
        page.on('console',lambda m:errors.append(m.text[:400]) if m.type=='error' else None)
        if args.rooms:
            assert dev=='phone2','Use --rooms --device phone2'
            check_rooms(page,origin,args.output,errors)
            return
        page.clock.set_fixed_time('2026-06-15T12:00:00Z')
        page.add_init_script(SEED)
        page.goto(origin+'/walk/?online=0', wait_until='domcontentloaded')
        page.wait_for_function("document.querySelector('#status').hidden || document.querySelector('#status button')")
        assert page.evaluate('!!window.plotStart'),errors
        page.wait_for_load_state('networkidle')
        log={}
        def record(key,n=1,pic=True):
            v=page.evaluate('n=>stepPlot(n)',n)
            v['errors']=errors
            log[key]=v
            (args.output/'data.json').write_text(json.dumps(log,ensure_ascii=False,indent=2))
            print(key,len(v['beds']),v['coins'],v.get('action'),v['moving'],v['review'],v['quote'],v['hint'],errors,flush=True)
            assert not errors and not v['err'] and not v['lost']
            if pic:page.screenshot(path=args.output/(key+'.png'),scale='css')
            return v
        cdp=ctx.new_cdp_session(page)
        def gesture(a,b=None,cancel=False):
            def pos(point):return page.evaluate('plotXY',point)
            a,b=pos(a),pos(b) if b else None
            if dev=='pc':
                page.mouse.move(**a);page.mouse.down()
                if b:page.mouse.move(**b,steps=3)
                page.mouse.up()
            else:
                def touch(kind,pt=None):
                    cdp.send('Input.dispatchTouchEvent',dict(type=kind,touchPoints=[dict(**pt,id=1)] if pt else []))
                touch('touchStart',a)
                if b:touch('touchMove',b)
                touch('touchCancel' if cancel else 'touchEnd')
        def click(selector):
            button=page.locator(selector)
            assert button.is_visible(),selector
            button.tap() if dev!='pc' else button.click()
        page.evaluate('plotStart()')
        start=record('start',pic=False)
        assert len(start['beds'])==3 and start['level']>=3
        if args.switch:
            page.evaluate("plotGround('water')")
            page.evaluate('''()=>{
                for(let i=0;i<70&&!objectActs.acting;i++)stepPlot();
                if(!objectActs.acting)throw new Error('No watering action');
            }''')
            record('mid-water',5,False)
            click('#design');click('[data-shelf-tab="garden"]')
            click('[data-shelf-chip="paths"]');click('[data-tool="dirtPath"]')
            gesture([-17,32],[-16,32])
            assert record('new-plan',1,False)['review']
            result=record('still-open',162)
            assert result['review'] and result['wet']==0 and not result['moving']
            click('#build-discard')
            return
        if args.guard:
            return guard(page,record,click,gesture,dev,args.baseline)
        if args.build_only:
            return check_build(page,record,click,gesture,dev)
        page.evaluate("beginPlot('dig')")
        gesture([-17,30],[-15,32])
        draft=record('selection',2)
        if args.baseline:
            page.evaluate("finishPlot()")
            page.evaluate("plotMenu([-18,31])")
            record('menu')
            return
        assert draft['review'] and not draft['moving'] and len(draft['beds'])==3
        click('#build-discard')
        assert len(record('discard',8,False)['beds'])==3
        more(page,record,click,gesture,dev)

def check_rooms(page,origin,output,errors):
    # No test hooks or modified game loop. The old save is added only on first load.
    page.add_init_script(SETUP+"""
    if(!localStorage.getItem('riverside.walk.earth.v1')){
        const beds=[{x:-18,z:31,crop:'raspberry',planted:1,covered:1},{x:-17,z:31},{x:-17,z:30}];
        const family={tools:{spade:true},xp:150,coins:600,starterBudget:true,buildBudget:true};
        const landscape=[{x:-7,z:35,type:'path',material:'brickPath',flowers:null,edged:false},
            {x:-12,z:33,type:'flowers',flowers:'lavender',edged:true}];
        localStorage.setItem('riverside.walk.earth.v1',JSON.stringify({family,beds,landscape}));
    }
    """)
    def ready():
        page.wait_for_function("document.querySelector('#status').hidden && document.querySelector('#goal-name').textContent")
        assert not errors,errors
    def stats():
        return page.evaluate("""()=>[walkEarth.family.coins,
            [...walkEarth.landscape.values()].filter(v=>v.type==='foundation').length,
            walkEarth.walls.size,walkEarth.beds.size]""")
    def tap(selector):page.locator(selector).tap()
    page.goto(origin+'/walk/?online=0#map',wait_until='domcontentloaded')
    ready()
    tap('#design');tap('[data-shelf-tab="garden"]')
    page.wait_for_selector('[data-area="dig"]')
    for w,h in [(320,568),(568,320),(390,844)]:
        page.set_viewport_size(dict(width=w,height=h))
        page.wait_for_timeout(300)
        metrics=page.locator('[data-page="beds"] button').evaluate_all("""bs=>bs.map(b=>{
            const r=b.getBoundingClientRect();
            return [b.textContent.trim(),r.x,r.y,r.width,r.height,b.scrollWidth-b.clientWidth,
                b.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))];
        })""")
        page.screenshot(path=output/f'beds-{w}.png',scale='css')
        print(w,metrics,flush=True)
        assert len(metrics)==5
        for name,x,y,width,height,over,front in metrics:
            assert x>=0 and y>=0 and min(width,height)>=44 and x+width<=w and y+height<=h and over<3 and front,name
    tap('#catalog-close');tap('#design');tap('[data-shelf-tab="building"]')
    cdp=page.context.new_cdp_session(page)
    # Map centre (-4,36), scale 10.5. On the old build a second touch here
    # landed on the newly opened demolition button without another tap.
    def ground(x,z):return dict(x=195+(x+4)*10.5,y=422+(36-z)*10.5,id=1)
    def plan(tool):
        button=f'.bm-card[data-i="{tool}"]'
        if not page.locator(button).is_visible():tap('#build-catalog')
        tap(button)
        page.wait_for_selector('#build-bar')
        cdp.send('Input.dispatchTouchEvent',dict(type='touchStart',touchPoints=[ground(-16,30)]))
        if tool!=2:cdp.send('Input.dispatchTouchEvent',dict(type='touchMove',touchPoints=[ground(-14,32)]))
        cdp.send('Input.dispatchTouchEvent',dict(type='touchEnd',touchPoints=[]))
        page.wait_for_timeout(470)
        print(page.locator('#build-quote').text_content(),stats(),flush=True)
        page.screenshot(path=output/f'room-{tool}.png',scale='css')
        assert page.locator('#build-review').is_visible()
        box=page.locator('#build-review').bounding_box()
        assert ground(-16,30)['y']<box['y'] and box['y']+box['height']<=page.locator('#build-bar').bounding_box()['y']
    start=stats()
    plan(0);tap('#build-apply')
    floor=stats()
    assert floor[1]==start[1]+9 and floor[0]<start[0]
    plan(1);page.locator('#build-apply').press('Enter')
    room=stats()
    assert room[2]==start[2]+12 and room[0]<floor[0]
    plan(2)
    assert stats()[1:]==room[1:]
    # A quest reward can arrive after the wall action. Compare on either side of the tap.
    room=stats()
    tap('#build-discard')
    assert stats()==room
    plan(2)
    assert stats()==room
    tap('#build-apply')
    cleared=stats()
    assert cleared[1:]==start[1:] and cleared[0]==room[0]+63
    tap('#build-undo');assert stats()==room
    tap('#build-redo');assert stats()==cleared
    tap('#design');page.wait_for_selector('#build-bar',state='hidden')
    page.reload(wait_until='domcontentloaded')
    ready()
    assert stats()==cleared
    assert page.evaluate("""()=>walkEarth.landscapeAt(-7,35)?.material==='brickPath' &&
        walkEarth.landscapeAt(-12,33)?.flowers==='lavender' && walkEarth.landscapeAt(-12,33).edged""")
    print('reloaded',stats(),errors,flush=True)

def guard(page,record,click,gesture,dev,baseline):
    def ground(key):return page.evaluate('plotGround',key)
    def area(name,a,b):
        page.evaluate('beginPlot',name)
        gesture(a,b)
    first,second=[-17,30],[-17,31]
    if not baseline:
        assert page.locator('[data-area="water"]').count()==1
    area('fillBeds',[-18,30],[-16,31])
    record('protected',7)
    click('#build-discard')
    page.evaluate('finishPlot()')
    click('#design');click('[data-shelf-tab="garden"]')
    record('catalog')
    click('[data-shelf-chip="paths"]');click('[data-tool="dirtPath"]')
    assert ground('road')==1
    gesture([-17,32],[-16,32])
    offer=record('offer',5)
    assert offer['review'] and '₵ 4' in offer['quote']
    assert ground('undo')=='undone'
    click('#build-apply')
    revised=record('revised',3)
    if not baseline:
        assert revised['review'] and '₵ 8' in revised['quote'] and revised['coins']==offer['coins']+4
        click('#build-apply')
        assert record('accepted',pic=False)['coins']==revised['coins']-8
    ground('row')
    page.evaluate('plotBalance(12)')
    area('carrot',first,second)
    click('#build-apply')
    active=record('approach',1,False)
    assert active['moving']
    page.evaluate('plotBalance(8)')
    paused=record('budget',180)
    if not baseline:
        assert paused['coins']==8 and not paused['moving'] and not paused['action']
        assert sum(v[2]=='carrot' for v in paused['beds'])==0
    ground('row')
    page.evaluate('plotBalance(100)')
    area('dig',[-16,30],[-15,30])
    click('#build-apply')
    approach=record('probe',1,False)
    assert approach['moving']
    block=ground('block')
    print('obstacle',block,flush=True)
    ground('row')
    area('dig',[-16,30],[-15,30])
    click('#build-apply')
    work=record('reroute',340)
    if baseline:return
    assert len(work['beds'])==5 and not work['moving'] and not work['action']
    area('carrot',first,second)
    click('#build-apply')
    planted=record('planted',265,False)
    assert sum(v[2]=='carrot' for v in planted['beds'])==2
    click('#design');click('[data-shelf-tab="garden"]');click('[data-area="water"]')
    gesture([-18,30],[-16,31])
    watering=record('watering',5)
    assert '2 из 6' in watering['quote']
    click('#build-apply')
    wet=record('wet',310)
    assert wet['wet']==2 and not wet['moving']
    click('#design');click('[data-shelf-tab="garden"]');click('[data-area="water"]')
    gesture([-18,30],[-16,31])
    assert not record('wet-again',2,False)['review']
    click('#area-cancel')
    assert not record('exit-area',2,False)['mode']
    if dev!='pc':page.set_viewport_size({'width':740,'height':393})
    for mode in ['eco','high']:
        page.locator('#graphics-mode').evaluate("(e,m)=>{e.value=m;e.dispatchEvent(new Event('change'))}",mode)
        page.wait_for_timeout(190)
        q=record(mode,3,False)
        assert q['quality']==mode and q['buffer'][0]>q['buffer'][1] and not q['mode']

def more(page,record,click,gesture,dev):
    def select(a,b):
        gesture(a);gesture(b)
    a,b=[-17,30],[-15,32]
    if dev!='pc':
        gesture(a,b,cancel=True)
        assert not record('cancel-touch',pic=False)['review']
    select(a,b)
    assert '7 из 9' in record('corners',pic=False)['quote']
    click('#build-apply')
    work=record('working',91)
    assert 3<len(work['beds'])<10
    click('#garden-stop')
    stopped=record('stopped',140,False)
    assert not stopped['moving'] and len(stopped['beds'])==len(work['beds'])
    click('#design');click('[data-shelf-tab="garden"]')
    record('tools')
    click('[data-area="fillBeds"]')
    gesture([-18,30],b)
    mixed=record('mixed')
    assert mixed['review'] and page.locator('#plot-crops').is_visible()
    click('#plot-crops')
    assert page.locator('#plot-crops').get_attribute('aria-pressed')=='true'
    assert '4 из 12' in page.locator('#build-quote').text_content()
    click('#build-discard')
    gesture([-18,30],b)
    assert page.locator('#plot-crops').get_attribute('aria-pressed')=='false'
    click('#build-apply')
    filled=record('filled',8)
    assert filled['beds']==[[-18,31,'raspberry',True]]
    click('#design');click('[data-shelf-tab="garden"]');click('[data-area="dig"]')
    gesture(a,[-16,31])
    click('#build-apply')
    dug=record('dug',440)
    assert len(dug['beds'])==5 and not dug['moving']
    page.evaluate('plotBalance(15)')
    click('#design');click('[data-shelf-tab="garden"]');click('[data-page="beds"] [data-open="seeds"]')
    click('[data-seed="carrot"]')
    gesture([-18,30],b)
    quote=record('insufficient',10)
    assert quote['coins']==15 and '24' in quote['quote'] and page.locator('#build-apply').is_disabled()
    click('#build-discard')
    page.evaluate('plotBalance(100)')
    gesture([-18,30],b);click('#build-apply')
    sown=record('sown',440)
    assert sown['coins']==76 and sum(v[2]=='carrot' and v[3] for v in sown['beds'])==4
    page.evaluate('plotMenu([-18,31])')
    record('menu')
    click('#action-list button:has-text("Собрать участок")')
    gesture([-18,30],b)
    assert '1 из 12' in record('ripe',pic=False)['quote']
    click('#build-apply')
    harvest=record('harvest',145,False)
    assert 'Готово клеток: 1' in harvest['hint']
    assert harvest['raspberry']>=1 and len(harvest['beds'])==5
    assert sum(v[2]=='carrot' for v in harvest['beds'])==4
    # Опасный выбор остаётся выключенным для нового участка, даже если всё засеяно.
    page.evaluate("beginPlot('fillBeds')")
    gesture([-17,30],[-16,31])
    assert page.locator('#build-apply').is_disabled()
    click('#plot-crops')
    included=record('included')
    assert '4 из 4' in included['quote'] and page.locator('#build-apply').is_enabled()
    click('#build-apply')
    assert record('removed',pic=False)['beds']==[[-18,31,'raspberry',True]]
    check_build(page,record,click,gesture,dev)

def check_build(page,record,click,gesture,dev):
    def tool(name):
        click('#design');click('[data-shelf-tab="garden"]')
        click('[data-shelf-chip="planting"]')
        click('[data-tool="'+name+'"]')
    a,b=[-17,32],[-16,32]
    tool('tulip')
    initial=record('beds-before',3,False)
    gesture([-18,31],a)
    blocked=record('blocked',2)
    assert not blocked['review'] and blocked['coins']==initial['coins'] and 'грядк' in blocked['hint']
    gesture(a,b)
    review=record('flowers',2)
    assert review['review'] and '2 × 1' in review['quote']
    click('#build-apply')
    after=record('tulips',4)
    assert after['flowers']==initial['flowers']+2 and after['coins']<initial['coins']
    assert not page.locator('#build-demolish-room').is_visible()
    click('#build-catalog')
    assert page.locator('[data-page="planting"]').is_visible()
    click('[data-tool="clearFlowers"]')
    gesture([-18,31],b)
    assert record('remove-flowers',2)['review']
    click('#build-apply')
    cleared=record('bare',2,False)
    assert cleared['flowers']==initial['flowers'] and cleared['beds']==initial['beds']
    click('#build-undo')
    undo=record('undo',3)
    assert undo['flowers']==after['flowers'] and undo['coins']==after['coins']
    click('#build-redo')
    assert record('redo',3,False)['flowers']==cleared['flowers']
    click('#design')
    if dev!='pc':
        page.set_viewport_size({'width':740,'height':393})
    for mode in ['eco','high']:
        page.locator('#graphics-mode').evaluate("(e,m)=>{e.value=m;e.dispatchEvent(new Event('change'))}",mode)
        page.wait_for_timeout(180)
        quality=record(mode,3,mode=='high')
        assert quality['quality']==mode and quality['buffer'][0]>quality['buffer'][1]
    assert not quality['mode'] and not quality['review']
    saved=page.evaluate("JSON.parse(localStorage.getItem('riverside.walk.earth.v1'))")
    assert len(saved['beds'])==len(initial['beds'])
    assert saved['family']['coins']==cleared['coins']

if __name__=='__main__':
    ap=argparse.ArgumentParser(description=__doc__)
    ap.add_argument('output',type=Path)
    ap.add_argument('--root',type=Path,default=HERE.parents[1])
    ap.add_argument('--device',choices=DEVICES,default='phone')
    ap.add_argument('--baseline',action='store_true')
    ap.add_argument('--build-only',action='store_true')
    ap.add_argument('--guard',action='store_true')
    ap.add_argument('--switch',action='store_true')
    ap.add_argument('--rooms',action='store_true',help='Real touch and keyboard in the unmodified map game, use --device phone2')
    args=ap.parse_args()
    args.output.mkdir(parents=True,exist_ok=True)
    with ThreadingHTTPServer(('127.0.0.1',0),partial(QuietServer,directory=str(args.root))) as server,sync_playwright() as pw:
        Thread(target=server.serve_forever,daemon=True).start()
        browser=pw.chromium.launch(executable_path=shutil.which('chromium'),args=['--enable-unsafe-swiftshader','--disable-background-networking'])
        try:run(browser,f'http://127.0.0.1:{server.server_port}',args)
        finally:browser.close();server.shutdown()
