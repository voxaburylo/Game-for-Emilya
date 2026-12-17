"""Run from repository root: python3 -B voxel-field/tools/graphics-check/district-map.py /tmp/map"""
from pathlib import Path
from urllib.parse import unquote, urlsplit
import base64
import shutil
import sys
from playwright.sync_api import sync_playwright
from capture import SETUP

out = Path(sys.argv[1])
out.mkdir(exist_ok=True, parents=True)
root = Path('voxel-field').resolve()
origin = 'https://map.invalid'


def local(route):
    req = route.request
    if not req.url.startswith(origin+'/') or req.method != 'GET':
        return route.abort()
    path = unquote(urlsplit(req.url).path)
    f = (root/path.lstrip('/')).resolve()
    if f.is_dir():
        f = f/'index.html'
    if not f.is_relative_to(root) or not f.is_file() or path.startswith('/api/'):
        return route.abort()
    if path == '/walk/walk.js':
        # Hold the game after the first full frame. Leave the map clock, input and WebGL intact.
        code = f.read_text()
        before, frame, after = code.rpartition('requestAnimationFrame(frame);')
        assert frame
        code = (before + after).replace('const districtMap=createDistrictMap(', 'const districtMap=window.qaMap=createDistrictMap(')
        return route.fulfill(content_type='text/javascript', body=code)
    return route.fulfill(path=f)


with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=shutil.which('chromium'),
                                 args=['--enable-unsafe-swiftshader', '--disable-background-networking'])
    c = browser.new_context(viewport=dict(width=390, height=844), device_scale_factor=2,
                            has_touch=True, is_mobile=True, service_workers='block')
    c.route('**/*', local)
    c.route_web_socket('**/*', lambda ws: ws.close())
    p = c.new_page()
    p.set_default_timeout(120000)
    errors = []
    p.on('pageerror', lambda e: errors.append(str(e)))
    p.on('console', lambda e: errors.append(e.text[:200]) if 'Shader Error' in e.text else None)
    p.add_init_script(SETUP+";localStorage.setItem('riverside.graphics.v1','eco');")
    if '--webgl1' in sys.argv:
        p.add_init_script("""{const native=HTMLCanvasElement.prototype.getContext;
        HTMLCanvasElement.prototype.getContext=function(type,...args){return type==='webgl2'?null:native.call(this,type,...args);};}""")
    p.goto(origin+'/walk/?online=0', wait_until='domcontentloaded')
    p.wait_for_function("window.qaMap && document.querySelector('#status').hidden")
    loc = p.locator
    cdp = c.new_cdp_session(p)

    def tap(sel):
        loc(sel).tap()

    def shot(name):
        p.screenshot(path=out/(name+'.png'), scale='css')

    def touch(kind, *points):
        cdp.send('Input.dispatchTouchEvent', dict(type=kind, touchPoints=[
            dict(x=x, y=y, id=i+1) for i, (x,y) in enumerate(points)]))

    def check():
        p.wait_for_timeout(300)
        problems = p.evaluate("""()=>{
          const rects=[...document.querySelectorAll('.dm-labels span[aria-hidden=false],.dm-tools,.dm-dismiss,.dm-pick:not([hidden]),.dm-credit')];
          const errors=[];
          for(const [i,e] of rects.entries()){
            const a=e.getBoundingClientRect();
            if(a.left<0||a.right>innerWidth||a.top<0||a.bottom>innerHeight)errors.push('outside '+e.innerText);
            for(const f of rects.slice(i+1)){
              const b=f.getBoundingClientRect();
              if(a.right>b.left&&b.right>a.left&&a.bottom>b.top&&b.bottom>a.top)errors.push([e.innerText,f.innerText]);
            }
          }
          return errors;
        }""")
        assert not problems, problems

    if '--webgl1' in sys.argv:
        p.evaluate("""()=>{const s=document.getElementById('graphics-mode');s.value='auto';s.dispatchEvent(new Event('change',{bubbles:true}))}""")
    tap('#life-menu summary')
    tap('#world-atlas')
    loc('.dm-labels .site').first.wait_for()
    assert loc('.dm-view').bounding_box()['height'] >= 840 and not loc('#district-map aside').count()
    shot('overview')
    check()
    for w,h,dpr in [(390,844,2),(844,390,2),(1024,768,2),(1920,1080,1),(390,844,2)]:
        p.set_viewport_size(dict(width=w,height=h))
        cdp.send('Emulation.setDeviceMetricsOverride', dict(width=w,height=h,deviceScaleFactor=dpr,mobile=True))
        check()
        print('frame',w,h,p.evaluate("""()=>{const e=document.querySelector('.dm-view canvas');
          return [e.width,e.height,e.getContext('webgl2')?'WebGL2':'WebGL1',document.getElementById('graphics-mode').value]}"""))
        (out/f'map-{w}.png').write_bytes(base64.b64decode(cdp.send('Page.captureScreenshot',{'format':'png'})['data']))
    # Moving the same CSS viewport between screens must repaint even with a stationary camera.
    p.evaluate("""()=>{
      const canvas=document.querySelector('.dm-view canvas');
      const gl=canvas.getContext('webgl2')||canvas.getContext('webgl');
      window.qaPaints=0;
      const draw=gl.drawElements;
      gl.drawElements=function(...args){window.qaPaints++;return draw.apply(this,args)};
    }""")
    for dpr, expected in [(1,390),(2,585)]:
        p.evaluate('window.qaPaints=0')
        cdp.send('Emulation.setDeviceMetricsOverride', dict(width=390,height=844,deviceScaleFactor=dpr,mobile=True))
        p.wait_for_function("w=>document.querySelector('.dm-view canvas').width===w && window.qaPaints>0",
                            arg=expected, timeout=25000)
    print('overview, rotation and DPR-only repaint ok')
    touch('touchStart', (102,370),(271,450))
    touch('touchMove', (77,345),(315,491))
    touch('touchEnd')
    p.wait_for_timeout(300)
    assert not loc('.dm-pick').is_visible()
    tap('.dm-all')
    label = loc('.dm-labels .site[aria-hidden=false]').first.bounding_box()
    x,y = label['x']+40,label['y']+15
    touch('touchStart',(x,y))
    touch('touchMove',(x+20,y+20))
    touch('touchEnd')
    assert not loc('.dm-pick').is_visible()
    tap('.dm-all')
    print('no accidental selection')
    tap('.dm-find')
    loc('.dm-search input').fill('Школа')
    print('school results',loc('.dm-results').inner_text()[:130])
    loc('.dm-results button').first.tap()
    loc('.dm-pick').wait_for()
    shot('school')
    print('school',loc('.dm-pick').inner_text())
    assert loc('.dm-travel').is_visible()
    check()
    pin=loc('.dm-pin').bounding_box()
    tap('.dm-clear')
    p.wait_for_timeout(300)
    p.touchscreen.tap(pin['x']+pin['width']/2,pin['y']+pin['height']/2+32)
    loc('.dm-pick').wait_for()
    assert 'Школа' in loc('.dm-pick b').inner_text()
    print('roof tap ok')
    tap('.dm-all')
    tap('.dm-me')
    p.wait_for_timeout(300)
    p.touchscreen.tap(70,610)
    loc('.dm-pick').wait_for()
    shot('point')
    print('point',loc('.dm-pick').inner_text())
    tap('.dm-all')
    tap('[data-place="quarry:sand"]')
    loc('.dm-pick').wait_for()
    shot('selected')
    check()
    print('quarry',loc('.dm-pick').inner_text())
    tap('.dm-travel')
    loc('#q-offer').wait_for()
    assert not loc('#district-map').is_visible()
    tap('#q-offer footer button:last-child')
    p.evaluate('qaMap.locate(()=>({name:"Олена",x:4,z:39}))')
    loc('.dm-labels .selected').wait_for()
    tap('.dm-dismiss')
    loc('.dm-view canvas').wait_for(state='detached')
    assert not errors,errors
    print('quarry visit, resident and close ok',browser.version)
    browser.close()
