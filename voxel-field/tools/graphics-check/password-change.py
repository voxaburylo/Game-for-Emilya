"""Exercise the bundled Supabase SDK without sending any data outside localhost."""
from functools import partial
from http.server import ThreadingHTTPServer
from pathlib import Path
from threading import Thread
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright
from capture import QuietServer
import json
import re
import shutil
import sys

out=Path(sys.argv[1])
out.mkdir(exist_ok=True,parents=True)
root=Path('voxel-field')
html=(root/'walk/index.html').read_text()
# Preserve the release script tags. Load just the account and menu with an offline user.
tags=re.findall(r'<script src="(?:supabase|account-access|account)\.js[^"]*"[^>]*></script>',html)
assert len(tags)==3
html=re.sub(r'<script\b[^>]*>.*?</script>','',html,flags=re.S)
html=html.replace('</body>',"""
<script>
document.getElementById('life-hud').hidden=false;
document.getElementById('status').hidden=true;
window.ResidentChoice={choose:async()=>'lina',restore:()=>false,setNick:n=>window.signedNick=n};
</script><script src="../ui/kid-icons.js"></script><script src="../ui/play.js"></script>
"""+''.join(tags).replace('data-recovery="on"','data-recovery="off"')+
    '<script>ResidentChoice.choose()</script></body>')
user=dict(id='00000000-0000-4000-8000-000000000123',user_metadata=dict(nick='Роса',hero='lina',look=None))
state=dict(password='only-test-one',count=0)
events=[]
errors=[]
with ThreadingHTTPServer(('127.0.0.1',0),partial(QuietServer,directory=str(root))) as server,sync_playwright() as pw:
    Thread(target=server.serve_forever,daemon=True).start()
    origin='http://127.0.0.1:'+str(server.server_port)
    js=(root/'walk/account.js').read_text()
    js=re.sub("const ACCOUNT_URL='[^']+';","const ACCOUNT_URL='"+origin+"';",js)
    def route(r):
        req=r.request
        if not req.url.startswith(origin+'/'):return r.abort()
        path=urlsplit(req.url).path
        if path=='/walk/':return r.fulfill(content_type='text/html; charset=utf-8',body=html)
        if path=='/walk/account.js':return r.fulfill(content_type='application/javascript; charset=utf-8',body=js)
        if path=='/auth/v1/token':
            data=req.post_data_json
            if data['password']!=state['password']:
                events.append('refused')
                return r.fulfill(status=400,json=dict(code=400,error_code='invalid_credentials',msg='Invalid login credentials'))
            assert user.setdefault('email',data['email'])==data['email']
            state['count']+=1
            events.append('signed-in')
            return r.fulfill(json=dict(access_token='test-'+str(state['count']),refresh_token='fake-refresh',
                                       expires_in=3600,token_type='bearer',user=user))
        if path=='/rest/v1/profiles':return r.fulfill(json=[dict(nick='Роса')])
        if path=='/rest/v1/rpc/admin_me':return r.fulfill(json=False)
        if path=='/auth/v1/user' and req.method=='PUT':
            data=req.post_data_json
            if 'password' in data:
                assert req.headers.get('authorization')=='Bearer test-2'
                events.append('changed')
                state['password']=data['password']
            return r.fulfill(json=user)
        if path=='/auth/v1/logout':
            events.append('local' if 'scope=local' in req.url else 'global')
            return r.fulfill(status=204)
        if path.startswith('/functions/') or req.method!='GET':
            errors.append(path)
            return r.abort()
        r.continue_()
    browser=pw.chromium.launch(executable_path=shutil.which('chromium'),args=['--disable-background-networking'])
    ctx=browser.new_context(viewport=dict(width=390,height=844),is_mobile=True,has_touch=True,
                            locale='ru-RU',device_scale_factor=2,service_workers='block')
    ctx.route('**/*',route)
    ctx.route_web_socket('**/*',lambda ws:ws.close())
    p=ctx.new_page()
    p.on('pageerror',lambda e:errors.append(str(e)[:130]))
    p.set_default_timeout(15000)
    def click(key):p.locator('#account-access [data-act="'+key+'"]').click()
    def sign(password):
        p.locator('.account-box [name=nick]').fill('Роса')
        p.locator('.account-box [name=password]').fill(password)
        p.locator('.account-box [type=submit]').click()
        p.wait_for_function("window.signedNick==='Роса'")
    def change(current):
        for key,value in [('current',current),('password','only-test-two'),('repeat','only-test-two')]:
            p.locator('#account-access [name="'+key+'"]').fill(value)
        click('save')
    try:
        p.goto(origin+'/walk/',wait_until='domcontentloaded',timeout=60000)
        p.locator('.account-forgot').click()
        p.get_by_text('Допомога зі входом').wait_for()
        assert not p.locator('#account-access [data-act=code],#account-access [data-act=mail]').count()
        p.screenshot(path=str(out/'basic-help.jpg'))
        click('close')
        sign('only-test-one')
        p.locator('#life-menu summary').click()
        p.locator('#play-settings').click()
        p.locator('#account-settings').click()
        p.locator('#account-access [data-act=change]').wait_for()
        assert not p.locator('#account-access [data-act=mail],#account-access [data-act=team]').count()
        p.screenshot(path=str(out/'basic-account.jpg'))
        click('change')
        change('incorrect')
        p.get_by_text('Перевір чинний пароль.').wait_for()
        assert state['password']=='only-test-one'
        change('only-test-one')
        p.get_by_text('Пароль змінено').wait_for()
        assert p.evaluate("!localStorage.getItem('riverside.account.verify')")
        click('again')
        p.locator('.account-box').wait_for()
        sign('only-test-two')
        assert events==['signed-in','refused','signed-in','changed','local','global','signed-in'],events
        assert not errors,errors
        print('PASS – Basic mode, browser SDK, previous password confirmation, local exit, same nick after reload')
    finally:
        (out/'basic.json').write_text(json.dumps(dict(events=events,errors=errors,browser=browser.version)))
        browser.close()
        server.shutdown()
