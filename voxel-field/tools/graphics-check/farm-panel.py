"""Перевірити кнопки курника у Chromium. Зовнішні запити заблоковано."""
from pathlib import Path
import re
import shutil
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[2]
HOST = 'https://farm.invalid'


def serve(route):
    url = route.request.url
    if not url.startswith(HOST + '/'):
        return route.abort()
    path = (ROOT / urlsplit(url).path.lstrip('/')).resolve()
    if not path.is_relative_to(ROOT) or not path.is_file():
        return route.fulfill(status=404)
    if path.name == 'index.html':
        # Оригінальні стилі екрана без запуску світу, мережі та діагностики.
        page = re.sub(r'<script\b.*?</script>', '', path.read_text(), flags=re.S)
        return route.fulfill(content_type='text/html', body=page)
    return route.fulfill(path=path)


with sync_playwright() as playwright:
    browser = playwright.chromium.launch(executable_path=shutil.which('chromium'))
    page = browser.new_page(service_workers='block', has_touch=True)
    page.route('**/*', serve)
    page.goto(HOST + '/walk/index.html')
    for script in ['three.min', 'gltf-loader', 'fence-rustic', 'farm']:
        page.add_script_tag(url=HOST + '/walk/' + script + '.js')
    page.evaluate("""async () => {
        for(const el of document.body.children)if(!el.matches("style,link"))el.hidden=true;
        window.wallKey=(x,z,axis)=>axis+':'+x+','+z;
        localStorage.setItem('riverside.walk.farm.v1',JSON.stringify({
            coops:[{x:0,z:0,eggs:12}],hens:[0,1,2].map(x=>({x,z:3,coop:0,state:'loose'}))
        }));
        const earth={walls:new Map(),family:{harvest:{wheat:3}},touch:()=>true};
        const farm=createFarm(THREE,new THREE.Scene(),{ground:()=>0,earth,message:()=>{}});
        await farm.ready;
        farm.tap({ray:new THREE.Ray(new THREE.Vector3(.5,6,.5),new THREE.Vector3(0,-1,0))},{x:0,z:0});
    }""")
    for w, h in [(390, 844), (844, 390), (640, 320), (768, 1024), (1920, 1080)]:
        page.set_viewport_size({'width': w, 'height': h})
        page.wait_for_timeout(150)
        result = page.locator('#farm-panel').evaluate("""panel => {
            const b=panel.getBoundingClientRect();
            return [...panel.querySelectorAll('button')].filter(el=>{
                const r=el.getBoundingClientRect();
                const hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);
                return r.height<44||r.width<44||r.top<b.top||r.bottom>b.bottom||
                    r.left<b.left||r.right>b.right||!el.contains(hit);
            }).map(el=>el.dataset.farmPanel)
        }""")
        assert not result, (w, h, result)
    page.locator('[data-farm-panel="eggs"]').tap()
    assert page.locator('[data-farm-panel="eggs"]').is_disabled()
    browser.close()
