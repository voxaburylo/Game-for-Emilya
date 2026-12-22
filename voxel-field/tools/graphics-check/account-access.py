"""Check recovery and administration against a local Postgres fixture and fake Auth/mail only."""
import argparse
from functools import partial
from http.server import ThreadingHTTPServer
import json
from pathlib import Path
import re
import shutil
from subprocess import Popen, PIPE
from threading import Thread
from playwright.sync_api import sync_playwright
from capture import QuietServer

parser=argparse.ArgumentParser()
parser.add_argument('out',type=Path)
args=parser.parse_args()
args.out.mkdir(exist_ok=True,parents=True)
root=Path('voxel-field')
result={'errors':[],'checks':[]}
# Use the project's HTML, styles, account and settings scripts. Do not load the 3D world.
html=(root/'walk/index.html').read_text()
html=re.sub(r'<script\b[^>]*>.*?</script>','',html,flags=re.S)
html=html.replace('</body>',"""
<script>
document.getElementById('life-hud').hidden=false;
document.getElementById('status').hidden=true;
const fixture=sessionStorage.getItem('actor')||new URL(location.href).searchParams.get('fixture');
const signed=fixture!=='guest';
const fakeUser={id:fixture,user_metadata:{}};
window.ResidentChoice={choose:async()=>'lina',restore:()=>false,setNick:n=>window.signedNick=n};
const client={
    from:()=>({select:()=>({eq:()=>({maybeSingle:async()=>({data:{nick:fixture==='admin'?'Админ':'Роса'}})})})}),
    rpc:async()=>({data:null}),
    auth:{
        getSession:async()=>({data:{session:signed?{user:fakeUser}:null}}),
        updateUser:async()=>({}),
        signOut:async({scope})=>{
            sessionStorage.setItem('actor','guest');
            sessionStorage.setItem('scope',scope);
            return {error:null};
        },
        signInWithPassword:async body=>{
            const user=await fixtureCall({op:'login',body});
            if(user)sessionStorage.setItem('actor','player');
            return user?{data:{user}}:{error:{message:'invalid'}};
        }
    },
    functions:{invoke:async(name,{body})=>{
        if(name!=='account-access')throw Error('Unexpected function');
        const reply=await fixtureCall({body,actor:sessionStorage.getItem('actor')||fixture});
        return reply.status===200?{data:reply.data}:{error:{context:{json:async()=>reply.data}}};
    }}
};
window.supabase={createClient:()=>client};
</script>
<script src="../ui/kid-icons.js"></script><script src="../ui/play.js"></script><script src="account-access.js"></script><script src="account.js" data-recovery="on"></script>
<script>ResidentChoice.choose()</script></body>""")
with ThreadingHTTPServer(('127.0.0.1',0),partial(QuietServer,directory=str(root))) as server,sync_playwright() as pw:
    Thread(target=server.serve_forever,daemon=True).start()
    origin='http://127.0.0.1:'+str(server.server_port)
    process=Popen(['node','supabase/tests/access-fixture.mjs'],stdin=PIPE,stdout=PIPE,text=True)
    def call(actor,data):
        process.stdin.write(json.dumps({**data,'actor':actor})+'\n')
        process.stdin.flush()
        return json.loads(process.stdout.readline())
    browser=pw.chromium.launch(executable_path=shutil.which('chromium'),args=['--disable-background-networking'])
    result['browser']='Chromium '+browser.version
    def create(actor,pc=False):
        size=dict(width=1920,height=1080) if pc else dict(width=390,height=844)
        c=browser.new_context(locale='ru-RU',viewport=size,device_scale_factor=1 if pc else 2,
                              is_mobile=not pc,has_touch=not pc,service_workers='block')
        def route(r):
            if not r.request.url.startswith(origin+'/') or r.request.method!='GET':return r.abort()
            if '/walk/?fixture=' in r.request.url:return r.fulfill(content_type='text/html; charset=utf-8',body=html)
            return r.continue_()
        c.route('**/*',route)
        c.route_web_socket('**/*',lambda ws:ws.close())
        p=c.new_page()
        p.set_default_timeout(12000)
        p.on('pageerror',lambda e:result['errors'].append(str(e)[:180]))
        p.expose_function('fixtureCall',lambda data:call(data.get('actor',actor),data))
        p.goto(origin+'/walk/?fixture='+actor,wait_until='domcontentloaded',timeout=60000)
        return p
    def click(p,key):
        b=p.locator('#account-access [data-act="'+key+'"]')
        b.click()
    def fill(p,**kwargs):
        for key,value in kwargs.items():p.locator('#account-access input[name="'+key+'"]').fill(value)
    def see(p,label):
        p.locator('#account-access').get_by_text(label,exact=False).first.wait_for()
    def shot(p,name):
        assert p.evaluate("""()=>{const e=document.querySelector('.aa-body');return !e||e.scrollWidth<=e.clientWidth+1}""")
        p.locator('#account-access img').evaluate_all("images=>Promise.all(images.map(img=>img.decode()))")
        p.screenshot(path=str(args.out/(name+'.jpg')),quality=88)
        result['checks'].append(name)
        print(name,flush=True)
    def settings(p):
        p.locator('#life-menu summary').click()
        assert not p.locator('#account-settings').is_visible()
        p.locator('#play-settings').click()
        if p==admin:
            p.locator('#account-settings').scroll_into_view_if_needed()
            shot(p,'settings')
        p.locator('#account-settings').click()
    def recover(p):
        p.locator('.account-forgot').click()
    def give(p,code,new):
        fill(p,nick='Роса',code=code,password=new,repeat=new)
        click(p,'reset')
    try:
        admin=create('admin')
        settings(admin)
        see(admin,'Гравці')
        shot(admin,'admin')
        click(admin,'team')
        fill(admin,nick='Роса')
        click(admin,'search')
        see(admin,'Вхід відкрито')
        shot(admin,'profile')
        click(admin,'support')
        fill(admin,current='fixture-admin')
        admin.locator('.aa-check input').check()
        click(admin,'confirm')
        code=admin.locator('#account-access code').inner_text()
        click(admin,'done')
        assert admin.locator('#account-access code').count()==0
        guest=create('guest')
        recover(guest)
        click(guest,'help')
        shot(guest,'help')
        click(guest,'code')
        give(guest,code,'fixture-new')
        see(guest,'Пароль змінено')
        shot(guest,'restored')
        click(guest,'login')
        recover(guest)
        click(guest,'code')
        give(guest,code,'fixture-twice')
        see(guest,'Код не підходить')
        click(guest,'close')
        guest.locator('.account-box [name=password]').fill('fixture-new')
        guest.locator('.account-box [type=submit]').click()
        guest.wait_for_function("window.signedNick==='Роса'")
        result['checks'].append('same-nick-sign-in')
        settings(guest)
        see(guest,'Змінити пароль')
        guest.close()
        player=create('player')
        settings(player)
        see(player,'Змінити пароль')
        assert not player.locator('[data-act=team]').count()
        shot(player,'account')
        click(player,'mail')
        shot(player,'address')
        fill(player,email='adult@example.invalid',current='fixture-new')
        click(player,'send')
        see(player,'Підтверди пошту')
        fill(player,code=call('player',{'op':'letter'}))
        click(player,'confirm')
        see(player,'Пошту підтверджено')
        click(player,'change')
        fill(player,current='fixture-new',password='changed-self',repeat='changed-self')
        click(player,'save')
        see(player,'Пароль змінено')
        click(player,'again')
        player.locator('.account-box').wait_for()
        assert player.evaluate("sessionStorage.getItem('scope')")== 'global'
        player.close()
        result['checks'].append('password-change-sign-out')
        mail=create('guest',True)
        recover(mail)
        click(mail,'mail')
        fill(mail,nick='Роса')
        click(mail,'request')
        see(mail,'Якщо пошту прив’язано')
        shot(mail,'mail-code')
        give(mail,call('guest',{'op':'letter'}),'mail-reset')
        see(mail,'Пароль змінено')
        for label in ['Вхід заблоковано.','Вхід дозволено.']:
            click(admin,'block')
            fill(admin,current='fixture-admin')
            admin.locator('.aa-check input').check()
            click(admin,'confirm')
            see(admin,label)
            assert bool(call('guest',{'op':'login','body':{
                'email':mail.evaluate("Account.mailFor('Роса')"),'password':'mail-reset'}}))==('дозволено' in label)
            if 'заблоковано' in label:
                stale=create('player')
                stale.locator('.account-box').wait_for()
                assert stale.evaluate("sessionStorage.getItem('scope')")=='local'
                stale.close()
                result['checks'].append('blocked-session-ended')
        result['checks'].append('unblocked-login')
        admin.set_viewport_size(dict(width=844,height=390))
        shot(admin,'landscape')
        admin.locator('#account-access [data-act="block"]').scroll_into_view_if_needed()
        assert admin.locator('#account-access [data-act="block"]').is_visible()
        click(admin,'close')
        assert not admin.locator('#account-access').count()
        assert not result['errors'],result['errors']
        result['ok']=True
    finally:
        (args.out/'report.json').write_text(json.dumps(result,ensure_ascii=False,indent=2))
        browser.close()
        process.stdin.close()
        process.wait(timeout=15)
        server.shutdown()
