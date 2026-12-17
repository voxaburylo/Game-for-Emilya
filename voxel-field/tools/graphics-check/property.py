"""Run from repo root: python3 -B voxel-field/tools/graphics-check/property.py /tmp/property"""
import argparse, json, shutil
from pathlib import Path
from functools import partial
from threading import Thread
from urllib.parse import urlsplit
from http.server import ThreadingHTTPServer
from playwright.sync_api import sync_playwright
from capture import SETUP, QuietServer
parser=argparse.ArgumentParser()
parser.add_argument('out',type=Path)
parser.add_argument('--before',action='store_true')
parser.add_argument('--pc',action='store_true')
parser.add_argument('--catalog',action='store_true',help='Check menus and the first job without crediting the wallet')
parser.add_argument('--trips',action='store_true',help='Only check entrances and travel')
parser.add_argument('--growth',action='store_true',help='Hire a specialist, deliver a project, renovate and collect across assets')
args=parser.parse_args()
if args.growth and (args.before or args.trips or args.catalog):
    parser.error('--growth is a separate scenario')
out=args.out
out.mkdir(parents=True,exist_ok=True)
root=Path('voxel-field')
result={'errors':[]}
with ThreadingHTTPServer(('127.0.0.1',0),partial(QuietServer,directory=str(root))) as server,sync_playwright() as pw:
    Thread(target=server.serve_forever,daemon=True).start()
    origin='http://127.0.0.1:'+str(server.server_port)
    b=pw.chromium.launch(executable_path=shutil.which('chromium'),args=['--enable-unsafe-swiftshader','--disable-background-networking'])
    size=dict(width=1920,height=1080) if args.pc else dict(width=390,height=844)
    c=b.new_context(locale='ru-RU',viewport=size,screen=size,device_scale_factor=1 if args.pc else 2,
                    is_mobile=not args.pc,has_touch=not args.pc,service_workers='block')
    def route(r):
        if r.request.url.startswith(origin+'/') and r.request.method=='GET' and '/api/' not in urlsplit(r.request.url).path:
            return r.continue_()
        return r.abort()
    c.route('**/*',route)
    c.route_web_socket('**/*',lambda ws:ws.close())
    p=c.new_page()
    p.set_default_timeout(60000)
    p.on('pageerror',lambda e:result['errors'].append(str(e)[:240]))
    p.on('console',lambda m:result['errors'].append(m.text[:220]) if m.type=='error' else None)
    p.on('response',lambda r:result['errors'].append([r.status,r.url]) if r.status>=400 else None)
    old=(root/'tests/fixtures/breakfast-b804a8f.json').read_text()
    p.add_init_script(SETUP.replace('localStorage.setItem(\'riverside.walk.homeplot.v1\'', 'if(!localStorage.getItem("riverside.walk.homeplot.v1"))localStorage.setItem(\'riverside.walk.homeplot.v1\'')+"""
    const realNow=Date.now;
    Date.now=()=>realNow()+Number(sessionStorage.getItem('extraTime')||0);
    localStorage.setItem('riverside.graphics.v1','eco');
    if(!localStorage.getItem('riverside.walk.earth.v1'))
        localStorage.setItem('riverside.walk.earth.v1',JSON.stringify("""+old+"""));
    """)
    ev=p.evaluate
    def ready():
        p.wait_for_function("document.querySelector('#status')?.hidden && !!window.walkEarth && !!window.Economy && !!window.walkEstate")
    def click(selector):
        q=p.locator(selector)
        q.click() if args.pc else q.tap()
    def shot(name):
        p.screenshot(path=str(out/(name+'.jpg')),quality=90)
    if args.growth:
        # The UI test advances the business clock explicitly. Keep the rendered
        # world still after its first frame so slow software GPUs cannot add shifts.
        p.add_init_script("""{
            const raf=window.requestAnimationFrame.bind(window);
            window.requestAnimationFrame=fn=>fn.name==='frame'&&document.querySelector('#status')?.hidden?0:raf(fn);
        }""")
    def action(key):
        click('#property-dialog [data-action="'+key+'"]')
    def see(key):return p.locator('#property-dialog [data-action="'+key+'"]').is_visible()
    def panel(name):
        data=ev("""()=>{const dlg=document.querySelector('#property-dialog'),body=dlg.querySelector('.prop-body');
            return [dlg.scrollWidth-dlg.clientWidth,body.scrollWidth-body.clientWidth,dlg.getBoundingClientRect().height-innerHeight]}""")
        assert max(data)<=1,(name,data)
        p.locator('#property-dialog').screenshot(path=out/(name+'.png'))
        print(name,flush=True)
    def growth():
        assert ev('walkEarth.family.coins===30&&walkEarth.family.harvest.egg===3')
        assert ev('walkEarth.pay(-920)')
        click('#wallet'); click('#property-open')
        action('business');action('farm');action('buy')
        panel('asset')
        action('contracts');panel('offer');action('accept')
        action('staff');action('hire')
        panel('staff')
        result['select']=see('candidate-2')
        action('candidate-2');action('wage-3');action('back')
        assert see('order') and see('shifts')
        action('order');action('give-0')
        assert see('shifts')
        panel('progress')
        action('back')
        result['contracts']=see('contracts')
        action('back');action('homes');action('garage');action('buy');action('rent')
        result['upgrade']=see('renovate')
        action('renovate');panel('garage');action('repair');action('back')
        assert ev('walkEarth.family.coins')==472
        ev("sessionStorage.setItem('extraTime','181000')")
        action('back');action('mine')
        result['all']=see('collect-all')
        panel('mine')
        action('accounts');panel('report')
        action('farm');action('contracts')
        panel('reward')
        action('deliver');action('back')
        assert see('farm') and not see('mine')
        action('back')
        action('collect-all')
        result['coins']=ev("walkEarth.family.coins")
        assert result['coins']==472+6+15+27+8+4,result
        assert p.locator('[data-action=collect-all]').is_disabled()
        if not args.pc:
            p.set_viewport_size(dict(width=844,height=390))
            panel('wide')
            p.set_viewport_size(dict(width=320,height=568))
            action('farm');panel('narrow')
            assert ev('''()=>{const b=document.querySelector('.prop-go');
                return b.scrollWidth<=b.clientWidth+1 && getComputedStyle(b).whiteSpace==='nowrap'}''')
            action('contracts');panel('project2')
            p.set_viewport_size(size)
        action('close')
        p.locator('#property-open').wait_for(state='visible',timeout=6000)
        ev('Economy.hide()')
        p.reload(wait_until='domcontentloaded')
        ready()
        result['reload']=ev("""()=>{const f=walkEarth.family,a=f.properties.farm,b=f.properties.garage;
        return [f.coins,f.harvest.egg,a.stars,a.staff[0].id,a.staff[0].trained,a.taken,b.repairs,b.taken,b.letOut]}""")
        assert result['reload']==[532,3,1,2,True,56,1,4,True],result
        click('#life-menu summary');click('#property-menu');action('mine');action('farm')
        action('improve');action('gear');action('expand')
        action('back');action('staff');action('hire');action('wage-6');action('back')
        assert ev("walkEarth.family.properties.farm.staff.length===2")
        action('close')
        assert not p.locator('#property-dialog').is_visible()
        assert all(result[k] for k in ['contracts','select','all','upgrade'])
    try:
        p.goto(origin+'/walk/?online=0',wait_until='domcontentloaded')
        ready()
        result.update(browser=b.version,viewport=size,scenario="before" if args.before else "catalog" if args.catalog else "trips" if args.trips else "full")
        result['start']=ev("""()=>{const gl=document.querySelector('#scene canvas').getContext('webgl2');
            return {version:gl.getParameter(gl.VERSION),buffer:[gl.drawingBufferWidth,gl.drawingBufferHeight],dpr:devicePixelRatio,
                coins:walkEarth.family.coins,eggs:walkEarth.family.harvest.egg,owned:walkEstate.lots().home.filter(l=>l.owned).length}}""")
        print(result['start'],flush=True)
        def at(name):
            p.wait_for_function("""name=>!document.querySelector('#property-dialog').open &&
                    document.querySelector('#property-near').innerText===name &&
                    !document.querySelector('#property-near').hidden""",arg=name,timeout=15000)
        if args.growth:
            result['scenario']='growth'
            growth()
        elif not args.trips:
            click('#wallet')
            shot('wallet')
            result['entry']=p.locator('#property-open').is_visible()
            print('entry',result['entry'],flush=True)
            if args.before:
                assert not result['entry']
            else:
                assert result['entry']
                def check(name):
                    data=ev("""()=>{const dlg=document.querySelector('#property-dialog'),body=dlg.querySelector('.prop-body');
                        return [dlg.scrollWidth-dlg.clientWidth,body.scrollWidth-body.clientWidth,dlg.getBoundingClientRect().height-innerHeight]}""")
                    assert max(data)<=1,(name,data)
                    shot(name)
                    print(name,flush=True)
                click('#property-open')
                check('homes')
                action('garage')
                check('short')
                assert p.locator('#property-dialog [data-action=buy]').is_disabled()
                assert ev('walkEarth.family.coins')==30
                action('back')
                action('business')
                check('business')
                action('farm')
                action('go')
                p.wait_for_timeout(800)
                shot('visit')
                at('Ферма')
                click('#property-near')
                check('helper')
                action('order')
                action('give-0')
                p.wait_for_function("walkEarth.family.coins===38",timeout=9000)
                assert ev('!walkEarth.family.properties?.farm && walkEarth.family.propertyWork.orders===1')
                result['help']=8
                action('close')
                if not args.catalog:
                    # Credit only this isolated profile, below the 1,000-coin achievement.
                    assert ev('walkEarth.pay(-902)')
                    click('#property-near')
                    action('buy')
                    p.wait_for_function("!!walkEarth.family.properties?.farm",timeout=8000)
                    assert ev('walkEarth.family.coins')==660
                    action('order')
                    check('order')
                    action('give-1')
                    assert ev('walkEarth.family.properties.farm.orders')==0
                    action('give-0')
                    action('collect')
                    p.wait_for_function("walkEarth.family.properties.farm.sales===0",timeout=8000)
                    assert ev('[walkEarth.family.coins,walkEarth.family.harvest.egg]')==[675,3]
                    assert p.locator('#property-dialog [data-action=collect]').is_disabled()
                    action('staff')
                    action('hire')
                    action('wage-3')
                    action('member-0')
                    check('wage')
                    action('wage-6')
                    action('back')
                    action('improve')
                    action('gear')
                    action('expand')
                    check('upgrades')
                    action('back')
                    action('staff')
                    action('hire')
                    action('wage-10')
                    check('team')
                    action('back')
                    assert ev("walkEarth.family.coins")==431
                    ev("sessionStorage.setItem('extraTime','360000')")
                    p.wait_for_function("!document.querySelector('#property-dialog [data-action=collect]').disabled")
                    check('cash')
                    action('collect')
                    p.wait_for_function("walkEarth.family.properties.farm.sales===0",timeout=8000)
                    result['profit']=ev('walkEarth.family.coins')-431
                    assert result['profit']==28,result['profit']
                    action('back')
                    action('homes')
                    action('land')
                    check('land')
                    lot=ev("document.querySelector('#property-dialog [data-action^=home-]').dataset.action")
                    price=ev("id=>walkEstate.lots().home.find(l=>l.id===id).price",lot)
                    action(lot)
                    action('buy-land')
                    p.wait_for_function("walkEstate.lots().home.filter(l=>l.owned).length===2",timeout=10000)
                    # The regular business quest rewards a first purchase of land.
                    p.wait_for_function("JSON.parse(localStorage.getItem('riverside.walk.quests.v1')).chains.business.step===1")
                    result.update(landPrice=price,landQuest=20)
                    assert ev('walkEarth.family.coins')==459-price+20
                    action('back')
                    action('garage')
                    action('buy')
                    action('rent')
                    action('back')
                    action('mine')
                    check('owned')
                    if not args.pc:
                        p.set_viewport_size(dict(width=844,height=390))
                        p.wait_for_timeout(400)
                        check('landscape')
                        p.set_viewport_size(size)
                    action('close')
                    p.reload(wait_until='domcontentloaded')
                    ready()
                    result['reload']=ev("""()=>{const f=walkEarth.family,a=f.properties.farm;
                        return [f.coins,f.harvest.egg,walkEstate.lots().home.filter(l=>l.owned).length,
                            f.properties.garage.letOut,a.gear,a.rooms,a.staff.map(w=>w.wage),a.sales]}""")
                    print('reload',result['reload'],flush=True)
                    assert result['reload']==[459-price+20-160,3,2,True,1,1,[6,10],0]
                    click('#life-menu summary')
                    shot('menu')
                    click('#property-menu')
                    action('close')
                    click('#wallet')
                    click('#property-open')
                    action('close')
                    p.wait_for_selector('#property-open',state='visible')
                    ev('Economy.hide()')
        if args.trips or not (args.before or args.catalog or args.growth):
            result['trips']=[]
            for key in ['flat','cottage','garage','farm','store','cafe','mill','builder','service']:
                info=ev("""key=>{
                    const s=PropertyBook.catalog[key];
                    document.querySelector('#property-menu').click();
                    const hit=k=>document.querySelector('#property-dialog [data-action="'+k+'"]').click();
                    if(s.team)hit('business');
                    hit(key);hit('go');
                    return [s.name,document.querySelector('#property-dialog').open,document.querySelector('.prop-note').textContent];
                }""",key)
                print(key,info,flush=True)
                assert not info[1],info
                at(info[0])
                result['trips'].append(key)
                if key in ['farm','mill','cottage','service']:
                    shot(key)
        if not args.before:
            ev("""()=>{const m=document.querySelector('#graphics-mode');m.value='auto';m.dispatchEvent(new Event('change'));}""")
            p.wait_for_timeout(700)
            result['quality']=ev("""()=>{const gl=document.querySelector('#scene canvas').getContext('webgl2');
                return [document.querySelector('#graphics-mode').value,gl.drawingBufferWidth,gl.drawingBufferHeight]}""")
            assert result['quality'][0]=='auto'
        assert not result['errors'],result['errors']
        result['ok']=True
    except Exception:
        result['failed']=True
        print(ev("[window.walkEarth?.family.coins,document.querySelector('#property-dialog')?.innerText,window.walkEarth?.family.properties]"),flush=True)
        shot('failed')
        raise
    finally:
        (out/'report.json').write_text(json.dumps(result,indent=2,ensure_ascii=False))
        b.close()
        server.shutdown()
