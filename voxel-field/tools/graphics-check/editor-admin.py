"""Local editor and account screens, real game CSS, translator and plan, in-memory database only."""
from functools import partial
from http.server import ThreadingHTTPServer
from threading import Thread
from pathlib import Path
import re, shutil, sys
from playwright.sync_api import sync_playwright
from capture import QuietServer

out=Path(sys.argv[1])
out.mkdir(exist_ok=True,parents=True)
root=Path('voxel-field')
html=re.sub(r'<script\b[^>]*>.*?</script>','',(root/'walk/index.html').read_text(),flags=re.S)
html=html.replace('</body>',"""
<script src="../ui/uk-dict.js"></script><script src="../ui/uk.js"></script>
<script src="three.min.js"></script><script src="city-models.js"></script><script src="city.js"></script>
<script src="city-editor.js"></script><script src="account-access.js"></script>
<script>
document.querySelector('#status').hidden=true
const people=[{id:'test',nick:'Лиса123',plots:['riverside:home-1'],last_seen:null}]
let row=null,deliver,notify
const Account={signedIn:true,client:{
    from:()=>({select:()=>({eq:()=>({maybeSingle:async()=>{
        if(location.search.includes('delay')&&!deliver)await new Promise(resolve=>deliver=resolve)
        return {data:row}
    }})})}),
    channel:()=>({on:(_,filter,fn)=>{notify=fn;return {subscribe(){}}}}),
    rpc:async(key,v)=>{
        if(key==='admin_players')return {data:people}
        if(key==='admin_me'||key==='city_dev_me')return {data:true}
        if(key==='admin_set_password'){if(v.p_password!=='Лиса12345')throw Error('unexpected input');return {data:true}}
        if(key==='admin_rename'){people[0].nick=v.p_nick;return {data:v.p_nick}}
        throw Error(key)
    }
}}
const orig=structuredClone(cityPlan.layout)
const draft='riverside.city.draft'
if(location.search.includes('draft')){
    const data=structuredClone(orig);data.items.push({t:'lamp',id:'server',x:55,z:52,r:0})
    row={data,updated_at:'2026-03-02T10:00:00Z'}
    localStorage.setItem(draft,JSON.stringify({base:'2026-03-01T10:00:00Z',layout:orig}))
}
const city={setLayout:l=>cityPlan.setLayout(l),surface:()=>0}
const editor=createCityEditor(THREE,new THREE.Scene(),{city,ground:()=>0})
const access=createAccountAccess(Account.client,()=>{},{managed:false,currentUser:()=>({id:'owner'})})
const onServer=()=>cityPlan.layout.items.some(o=>o.id==='server')
</script></body>""")
with ThreadingHTTPServer(('127.0.0.1',0),partial(QuietServer,directory=str(root))) as server,sync_playwright() as pw:
    Thread(target=server.serve_forever,daemon=True).start()
    origin='http://127.0.0.1:'+str(server.server_port)
    browser=pw.chromium.launch(executable_path=shutil.which('chromium'),args=['--disable-background-networking'])
    ctx=browser.new_context(viewport=dict(width=768,height=1024),has_touch=True,is_mobile=True,service_workers='block')
    def local(r):
        if r.request.method!='GET' or not r.request.url.startswith(origin+'/') or '/api/' in r.request.url:
            return r.abort()
        if '/walk/?' in r.request.url:return r.fulfill(content_type='text/html',body=html)
        return r.continue_()
    ctx.route('**/*',local)
    ctx.route_web_socket('**/*',lambda ws:ws.close())
    p=ctx.new_page()
    errors=[]
    p.on('pageerror',lambda e:errors.append(str(e)))
    p.set_default_timeout(6000)
    def load(query=''):
        p.goto(origin+'/walk/?dev=1'+query)
        p.locator('#cdev-open').evaluate('b=>b.click()')
    def check_layout():
        return p.evaluate("""()=>{
            const rect=s=>document.querySelector(s).getBoundingClientRect()
            const exit=rect('[data-a=exit]'),hint=rect('#cdev-hint'),bar=rect('#cdev-bar'),sel=rect('#cdev-sel')
            const hit=(el,x,y)=>el.contains(document.elementFromPoint(x,y))
            const buttons=[...document.querySelectorAll('#cdev-sel button,#cdev-top button,#cdev-list button:first-child')]
            return {hintGap:hint.height?hint.y-exit.bottom:0,catalogGap:bar.y-sel.bottom,
                cut:buttons.filter(b=>{const r=b.getBoundingClientRect();return r.bottom>innerHeight||!hit(b,r.x+r.width/2,r.bottom-3)}).map(b=>b.textContent)}
        }""")
    try:
        load()
        counts=p.evaluate("""()=>{
            const count=()=>cityPlan.layout.plants.length, counts=[count()]
            editor.place('lamp',55,52);counts.push(count())
            document.querySelector('[data-a=undo]').click();counts.push(count())
            document.querySelector('[data-a=redo]').click();counts.push(count())
            return counts
        }""")
        assert counts==[140]*4,counts
        p.evaluate("""()=>{
            editor.selected=cityPlan.layout.items.find(o=>o.t==='building').id
            const b=document.querySelector('#cdev-list button span'),img=new Image()
            img.src='../ui/toys/house.webp';b.replaceWith(img)
        }""")
        layouts=[]
        for w,h in [(768,1024),(1024,768),(600,800),(390,844)]:
            p.set_viewport_size(dict(width=w,height=h))
            p.wait_for_timeout(100)
            layouts.append(check_layout())
            p.screenshot(path=out/f'editor-{w}.png')
        print('layout',layouts,flush=True)
        assert all(l['hintGap']>=0 and l['catalogGap']>=0 and not l['cut'] for l in layouts)
        assert p.locator('#cdev-sel input').input_value()=='Пожежна частина'
        p.locator('[data-a=exit]').tap()
        p.locator('[data-l=stay]').tap()
        assert p.locator('#cdev').is_visible()
        p.evaluate("editor.close();access.recover('Лиса123')")
        def click(key):p.locator('#account-access [data-act="'+key+'"]').click()
        click('players')
        p.locator('[data-act=p]').wait_for()
        name=p.locator('[data-act=p]').inner_text()
        click('p')
        click('pass')
        p.locator('[name=password]').fill('Лиса12345')
        click('save')
        result=p.locator('.aa-info').inner_text()
        assert 'Лиса123' in name and 'Лиса12345' in result and 'Лиса123' in result
        assert p.evaluate("ukTr('Лиса12345')==='Лисиця12345'")
        click('nick')
        p.locator('#account-access [name=nick]').fill('Лиса456')
        click('save')
        assert 'Лиса456' in p.locator('.aa-info').inner_text()
        click('close')
        load('&draft&delay')
        assert not p.evaluate('editor.active')
        p.evaluate('deliver()')
        p.locator('[data-version=server]').wait_for()
        assert p.evaluate('onServer() && !editor.active')
        p.locator('[data-version=server]').tap()
        assert p.evaluate('onServer() && editor.active')
        p.locator('[data-a=exit]').tap()
        p.locator('#cdev-open').evaluate('b=>b.click()')
        p.locator('[data-version=draft]').tap()
        assert p.evaluate('!onServer() && editor.active')
        p.locator('[data-a=exit]').tap()
        p.locator('[data-l=leave]').tap()
        assert p.evaluate('onServer() && !editor.active')
        assert not errors,errors
        print('PASS',browser.version,counts,'draft selection, exit, nickname and password')
    finally:
        browser.close()
