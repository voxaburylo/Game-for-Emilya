"""From the repository root: python3 voxel-field/tools/hud-check/check.py /tmp/hud [--webgl | --menus | --art]"""
import functools
import json
import shutil
import sys
import threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from playwright.sync_api import sync_playwright


class Handler(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


out = Path(sys.argv[1])
out.mkdir(parents=True, exist_ok=True)
webgl = '--webgl' in sys.argv
server = ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Handler, directory='voxel-field'))
threading.Thread(target=server.serve_forever, daemon=True).start()
origin = 'http://127.0.0.1:' + str(server.server_port)
errors, states = [], {}
check_layout = """() => {
    const ids='family-bar design life-menu>summary goals-toggle hero-toggle pad hint quest-toast goals-panel hero-panel cell-actions city-act land-act fire-act appl-act school-diary home-pick-chip wall-view roof-view mood-bubble ride-bar act-status skills-panel economy-panel life-menu>div';
    const rects={}, issues=[];
    const buttons=(ids+' object-acts landscape-menu').split(' ').map(id=>[id,document.querySelector('#'+id)]);
    document.querySelectorAll('.tractor-pin').forEach((b,i)=>buttons.push(['tractor-'+i,b]));
    for (const [id,e] of buttons){
        if(!e||!e.getClientRects().length||getComputedStyle(e).visibility!=='visible')continue;
        if(id==='life-menu>div'&&!e.parentElement.open)continue;
        const r=e.getBoundingClientRect();
        if(!r.width||!r.height)continue;
        if(r.left<-.5||r.right>innerWidth+.5||r.top<-.5||r.bottom>innerHeight+.5)issues.push(id+' outside');
        if(e.scrollWidth>e.clientWidth+1&&(id.endsWith('panel')||id==='life-menu>div'))issues.push(id+' overflow '+(e.scrollWidth-e.clientWidth));
        for(const [key,[left,top,right,bottom]] of Object.entries(rects)){
            const dx=Math.min(r.right,right)-Math.max(r.left,left),dy=Math.min(r.bottom,bottom)-Math.max(r.top,top);
            if(dx>1&&dy>1)issues.push(key+' / '+id+' '+Math.round(dx)+'x'+Math.round(dy));
        }
        rects[id]=[r.left,r.top,r.right,r.bottom].map(Math.round);
    }
    return {rects,issues};
}"""


def snap(key, shot=False):
    page.wait_for_timeout(110)
    state = page.evaluate(check_layout)
    states[key] = state
    if state['issues']:
        print(key, state['issues'], flush=True)
    if shot:
        page.screenshot(path=str(out / (key+'.png')), scale='css', timeout=90000)


def check_menus():
    page.set_viewport_size({'width':320,'height':568})
    page.wait_for_timeout(300)
    # One tap at this point used to trigger 'Купить лопату' on the newly opened menu.
    page.touchscreen.tap(45,135)
    page.wait_for_timeout(320)
    snap('cell',True)
    assert page.locator('#cell-actions').is_visible()
    assert not page.locator('#landscape-menu').is_visible()
    page.set_viewport_size({'width':568,'height':320})
    snap('cell-rotated',True)
    page.locator('#action-list button').first.tap()
    page.wait_for_selector('#landscape-menu:not([hidden])')
    assert not page.locator('#cell-actions').is_visible()
    page.locator('#catalog-close').tap()
    page.locator('#design').click()
    page.wait_for_selector('#landscape-menu:not([hidden])')
    snap('items-rotated',True)
    page.locator('#catalog-close').click()
    page.evaluate("""()=>{
        const menu=createObjectActs(THREE,{});
        const actions=['Сесть','Посмотреть телевизор','Лечь спать','Переставить','Отмена'];
        menu.menuAt('Диван',actions.map(label=>({label,icon:'🛋',fn(){}})),{clientX:535,clientY:95});
    }""")
    page.wait_for_timeout(320)
    snap('sofa',True)
    page.locator('#object-acts').evaluate("e=>e.scrollTop=e.scrollHeight")
    snap('sofa-last',True)
    assert page.locator('#object-acts button').last.evaluate('''e=>{
        const r=e.getBoundingClientRect();
        return e.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
    }''')
    page.set_viewport_size({'width':320,'height':568})
    snap('sofa-rotated',True)
    page.locator('#object-acts button').last.tap()
    assert not page.locator('#object-acts').count()

# G1: в живой игре у каждой кнопки меню есть картинка, она грузится, и у разных вещей картинки разные.
# То же, что tests/menu-art.test.js, но смотрит, что браузер на самом деле рисует (::before или <img>),
# и видит плитки, которые скрипты добавляют в меню ☰ уже после загрузки.
read_art = """async () => {
    const pic = e => {
        const img = e.querySelector(':scope > img, :scope > i > img');
        if (img) return {url: img.currentSrc || img.src, at: ''};
        const cs = getComputedStyle(e, '::before'), bg = cs.backgroundImage;
        if (!bg || bg === 'none') return null;
        return {url: (bg.match(/url\\("?([^")]+)"?\\)/) || [, bg])[1], at: cs.backgroundPosition + ' ' + cs.backgroundSize};
    };
    const key = b => {
        for (const k of ['open', 'tool', 'handTool', 'ride', 'area', 'action']) if (b.dataset[k]) return k + ':' + b.dataset[k];
        return b.id ? 'id:' + b.id : 'label:' + b.textContent.trim();
    };
    const name = b => (b.querySelector('span')?.textContent || b.textContent || b.getAttribute('aria-label') || '').trim().replace(/^\\d+\\.\\s*/, '');
    const rows = [];
    // «Предметы» рисует shelf-menu.js плитками #item-sections, страница root тогда спрятана.
    const shelf = document.querySelectorAll('#item-sections > button');
    for (const b of shelf) rows.push({menu: 'Предметы', name: name(b), key: 'shelf:' + (b.dataset.shelfTab || name(b)), section: true, pic: pic(b)});
    for (const page of document.querySelectorAll('#landscape-menu .garden-options[data-page]'))
        if (!(shelf.length && page.dataset.page === 'root')) for (const b of page.querySelectorAll(':scope > button'))
            if (!b.hidden) rows.push({menu: page.dataset.page === 'root' ? 'Предметы' : 'Предметы → ' + (page.dataset.title || page.dataset.page), name: name(b), key: key(b), section: !!b.dataset.open, pic: pic(b)});
    const life = document.querySelector('#life-menu');
    life.open = true;
    await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
    for (const b of document.querySelectorAll('#life-menu > .life-card > button'))
        if (b.getClientRects().length) rows.push({menu: 'Меню ☰', name: name(b), key: key(b), section: false, pic: pic(b)});
    life.open = false;
    const broken = new Set();
    await Promise.all([...new Set(rows.filter(r => r.pic).map(r => r.pic.url))].map(u => new Promise(done => {
        const i = new Image(); i.onload = () => done(); i.onerror = () => { broken.add(u); done(); }; i.src = u;
    })));
    const issues = [], seen = new Map();
    for (const r of rows) {
        if (!r.pic) { issues.push('нет картинки: ' + r.menu + ' → ' + r.name); continue; }
        if (broken.has(r.pic.url)) issues.push('картинка не грузится: ' + r.menu + ' → ' + r.name + ' (' + r.pic.url.replace(location.origin, '') + ')');
        if (r.section) continue;
        const sig = r.pic.url + '|' + r.pic.at;
        if (!seen.has(sig)) seen.set(sig, new Map());
        seen.get(sig).set(r.key, r.name);
    }
    for (const [sig, keys] of seen) if (keys.size > 1)
        issues.push('одна картинка (' + sig.split('|')[0].replace(location.origin, '').split('/').pop() + '): ' + [...keys.values()].join(', '));
    return {count: rows.length, issues};
}"""


def check_art():
    for w, h in ((390, 844), (1440, 900)):
        page.set_viewport_size({'width': w, 'height': h})
        page.wait_for_timeout(300)
        page.locator('#design').click()
        page.wait_for_selector('#item-sections > button')
        page.wait_for_timeout(400)
        page.screenshot(path=str(out / f'art-items-{w}.png'), scale='css', timeout=90000)
        state = page.evaluate(read_art)
        page.keyboard.press('Escape')
        states[f'art-{w}x{h}'] = state
        print(f'Картинки {w}x{h}: кнопок {state["count"]}, бед {len(state["issues"])}', flush=True)
        for issue in state['issues']:
            print('  •', issue, flush=True)
        page.locator('#life-menu>summary').click()
        page.wait_for_timeout(400)
        page.screenshot(path=str(out / f'art-menu-{w}.png'), scale='css', timeout=90000)
        page.locator('#life-menu>summary').click()


def run():
    page.goto(origin+'/walk/?online=0'+('' if webgl else '#map'), wait_until='domcontentloaded')
    page.wait_for_function("document.querySelector('#status').hidden && document.querySelector('#goal-name').textContent", timeout=95000)
    page.wait_for_timeout(650)
    goals = page.locator('#goals-toggle')
    print('Quest', page.locator('#goal-name').inner_text(), flush=True)
    if '--menus' in sys.argv:
        return check_menus()
    if '--art' in sys.argv:
        return check_art()
    page.evaluate("""()=>{
        document.querySelector('#wallet').textContent='₵ 123 456';
        document.querySelector('#level').textContent='Ур. 18';
        document.querySelector('#hero-name').textContent='Александра';
    }""")
    sizes = [(390,844)] if webgl else [(320,568),(360,640),(375,667),(390,844),(430,932),(568,320),(667,375),(844,390),(768,1024),(1920,1080)]
    for w,h in sizes:
        page.set_viewport_size({'width':w,'height':h})
        # Show the hint anew so its own short timeout cannot affect later viewports.
        page.evaluate("""()=>{const h=document.getElementById('hint');
            h.hidden=false;h.textContent='Иди с помощью джойстика. Свайп — осмотреться. Коснись реки, чтобы забросить удочку.';
        }""")
        key = f'{w}x{h}'
        take = w in (320,390,568,844,1920)
        snap(key, take)
        goals.click()
        page.wait_for_selector('#goals-panel .quest-box', state='visible')
        snap(key+'-quests', take)
        if w in (320,568,844) and page.locator('#goals-close').count():
            panel=page.locator('#goals-panel')
            assert goals.get_attribute('aria-expanded')=='true'
            for section in ('.quest-chain summary','details.quest-box>summary'):
                target=panel.locator(section).first
                target.evaluate("e=>e.scrollIntoView({block:'center'})")
                target.click()
                assert target.evaluate("e=>e.parentElement.open")
            panel.evaluate("e=>e.scrollTop=e.scrollHeight")
            snap(key+'-last',True)
            assert page.locator('#garden-job-action').evaluate('''e=>{
                const r=e.getBoundingClientRect();
                return e.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
            }''')
            page.locator('#goals-close').click()
            assert goals.get_attribute('aria-expanded')=='false'
            assert goals.evaluate('e=>e===document.activeElement')
            panel.locator('details[open]').evaluate_all('rows=>rows.forEach(e=>e.open=false)')
        else:
            page.keyboard.press('Escape')
        page.locator('#hero-toggle').click()
        snap(key+'-bag', take)
        if w in (568,844) and page.locator('#goals-close').count():
            page.locator('#open-phone').click()
            page.wait_for_selector('#sale-phone[open]')
            page.locator('#phone-close').click()
        page.locator('#pantry-close').click()
        page.locator('#life-menu>summary').click()
        snap(key+'-menu', take)
        page.locator('#life-menu>summary').click()
    page.set_viewport_size({'width':390,'height':844})
    if webgl:
        print('3D',page.evaluate("""()=>{const gl=document.querySelector('#scene canvas').getContext('webgl2');
            return [gl.getParameter(gl.VERSION),gl.drawingBufferWidth,gl.drawingBufferHeight];}"""),flush=True)
        page.locator('#wallet').click()
        snap('wallet',True)
        page.locator('#economy-panel .eco-close').click()
        page.locator('#skills-open').click()
        snap('skills',True)
        page.locator('#skills-panel .ui-icon-btn').click()
        goals.click()
        page.locator('#goals-panel .quest-box button').first.click()
        page.wait_for_selector('#sale-phone[open]')
        page.locator('#phone-close').click()
        assert not page.locator('#goals-panel').is_visible()
        return
    if page.locator('#goals-close').count():
        page.locator('#life-menu>summary').click()
        page.keyboard.press('Escape')
        assert not page.locator('#life-menu').evaluate('e=>e.open')
        goals.click()
        page.locator('#goals-panel .quest-box button').first.click()
        assert page.locator('#sale-phone').is_visible()
        page.locator('#phone-close').click()
        assert not page.locator('#goals-panel').is_visible()
        page.locator('#skills-open').click()
        snap('skills',True)
        page.locator('#skills-panel .ui-icon-btn').click()
        page.evaluate("""()=>{
            for(const [id,label] of [['appl-act','Включить свет'],['city-act','Войти'],['land-act','Участок']]){
                const button=document.createElement('button');
                button.id=id;button.textContent=label;
                button.style.cssText='position:fixed;top:94px;left:50%;transform:translateX(-50%)';
                document.body.append(button);
            }
        }""")
        snap('context')
    page.evaluate("walkNotice('🎁 Награда за задание','В копилку поступило 25 монет',600)")
    snap('reward',True)
    page.wait_for_timeout(760)
    snap('expired')
    if 'quest-toast' in states['expired']['rects']:
        errors.append('expired toast still visible')
    goals.click()
    page.evaluate("walkNotice('⭐ Заказ выполнен','Получено 10 монет',500)")
    page.wait_for_timeout(700)
    page.keyboard.press('Escape')
    snap('resumed')
    if not page.locator('#quest-toast').is_visible():
        errors.append('reward was lost behind panel')
    if page.locator('#goals-close').count():
        page.wait_for_timeout(700)
        page.evaluate('''()=>{
            document.querySelectorAll('#appl-act,#city-act,#land-act').forEach(n=>n.remove());
            walkNotice('Первая награда','+10',1100);
            walkNotice('Вторая награда','+30',800);
        }''')
        page.wait_for_timeout(230)
        goals.click()
        page.wait_for_timeout(1400)
        assert not page.locator('#quest-toast').is_visible()
        page.locator('#goals-close').click()
        page.wait_for_selector('#quest-toast:not([hidden])')
        assert 'Первая' in page.locator('#quest-toast').inner_text()
        page.wait_for_function("document.querySelector('#quest-toast b').textContent.includes('Вторая')")
        snap('queue',True)
        page.wait_for_selector('#quest-toast',state='hidden')
        page.evaluate("Skills.addXp('fishing',25)")
        page.wait_for_selector('#quest-toast:not([hidden])')
        snap('skill-level',True)
        assert 'уровень' in page.locator('#quest-toast').inner_text()
        page.evaluate("document.dispatchEvent(new Event('riverside:friend-added'))")
        assert page.evaluate("JSON.parse(localStorage.getItem('riverside.walk.quests.v1')).counts.friendsMade") == 1
    # Project the real dealer and cab buttons onto the same area of the screen.
    page.evaluate("""()=>{
        const scene=new THREE.Scene(), fleet=createTractor(THREE,scene,{
            ground:()=>10,limit:300,message(){},coins:()=>0
        });
        const t=fleet.state.tractor;
        t.owned=true;
        const cam=fleet.camera=new THREE.OrthographicCamera(-500,500,500,-500,.1,1500);
        window.pinFrame=(x,y)=>{
            cam.position.set(t.x+(0.5-x/innerWidth)*1000,12+(y/innerHeight-0.5)*1000,t.z+100);
            cam.updateMatrixWorld();
            fleet.update(.3,{position:new THREE.Vector3(t.x,10,t.z)},{forward:0,right:0});
        };
        pinFrame(50,innerHeight-130);
    }""")
    page.wait_for_selector('.tractor-pin:not([hidden])')
    assert page.locator('.tractor-pin:visible').count()==2
    snap('tractor-pad',True)
    page.evaluate("pinFrame(innerWidth/2,90)")
    page.wait_for_timeout(200)
    snap('tractor-reward',True)
    goals.click()
    snap('tractor-quests')
    assert page.locator('.tractor-pin:visible').count()==0


with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=shutil.which('chromium') or shutil.which('google-chrome'), args=['--enable-unsafe-swiftshader'])
    print('Chromium', browser.version, flush=True)
    ctx = browser.new_context(viewport={'width':390,'height':844}, device_scale_factor=2,
                              has_touch=True, service_workers='block', reduced_motion='reduce')
    ctx.route('**/*', lambda r: r.continue_() if r.request.url.startswith(origin+'/') and '/api/' not in r.request.url else r.abort())
    ctx.route_web_socket('**/*', lambda ws: ws.close())
    page = ctx.new_page()
    page.set_default_timeout(12000 if not webgl else 90000)
    page.on('pageerror', lambda e: errors.append(e.stack))
    page.add_init_script("""{
        localStorage.setItem('riverside.nick','HUD Test');
        localStorage.setItem('riverside.resident','resident');
        localStorage.setItem('riverside.hero.chosen','1');
        localStorage.setItem('riverside.walk.homeplot.v1','{"mine":["home-2-0"],"home":"home-2-0"}');
        localStorage.setItem('riverside.graphics.v1','eco');
        localStorage.setItem('riverside.walk.quests.v1','{"story":{"step":7,"base":0}}');
    }""")
    try:
        run()
    finally:
        (out/'report.json').write_text(json.dumps(dict(states=states,errors=errors),ensure_ascii=False,indent=2))
        print('States',len(states),'with issues',sum(bool(row['issues']) for row in states.values()),'errors',errors,flush=True)
        browser.close()
        server.shutdown()
assert not errors and not any(s['issues'] for s in states.values())
