"""Run in a Git checkout. Inject this script's sibling game revision over the checkout for comparison."""
import argparse
import functools
import hashlib
import json
import shutil
import subprocess
import sys
import threading
from http.server import ThreadingHTTPServer
from pathlib import Path

from playwright.sync_api import sync_playwright

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / 'route'))
from route import Handler

INIT = """
let seed=19;
Math.random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
localStorage.setItem('riverside.nick','Bench');
localStorage.setItem('riverside.resident','resident');
localStorage.setItem('riverside.hero.chosen','1');
localStorage.setItem('riverside.walk.homeplot.v1','{"mine":["home-2-0"],"home":"home-2-0"}');
localStorage.setItem('riverside.graphics.v1','eco');
window.testCycles={sessions:[], entries:[], activeAudio:0,openedAudio:0, lost:0, draws:0};
window.addEventListener('fishing-entry',e=>testCycles.entries.push(e.detail));
window.FishingAudioContext=class extends AudioContext{
    constructor(...args){super(...args);testCycles.activeAudio++;testCycles.openedAudio++;}
    async close(){await super.close();testCycles.activeAudio--;}
};
"""
WORLD = """
    const t=window.testCycles;
    t.draws++;
    t.world={...renderer.info.memory,x:resident.position.x,z:resident.position.z,yaw};
    t.rod=()=>earth.family.tools.rod||earth.buyTool('rod');
    t.setup=()=>{t.staged=FishingGame.approachActor?.({hero:'resident'});};
    t.open=place=>FishingGame.open({earth,weather:'sunny',place,hero:'resident',approachActor:t.staged,debug:true});
    t.clear=()=>{delete t.staged;};
"""
FISH = """
    const t=window.testCycles;
    if(!canvas.observed){
        canvas.observed=true;
        canvas.addEventListener('webglcontextlost',()=>t.lost++);
    }
    t.land=()=>landed(fishes[0]);
    t.fish={...renderer.info.memory,width:canvas.width,height:canvas.height,state:G.state};
"""


def exercise(page, count, warmup):
    page.wait_for_function("()=>testCycles.draws>=5 && document.querySelector('#status').hidden")
    assert page.evaluate("testCycles.rod()")
    if warmup:
        # Let deferred world jobs finish. Count world draws, not wall time,
        # because streaming has a per-frame budget on low-power profiles.
        page.wait_for_function('n=>testCycles.draws>=n',arg=warmup,timeout=180000)
    page.evaluate("()=>{testCycles.baseline=testCycles.world;testCycles.warmFrames=testCycles.draws}")
    for n in range(count):
        if n==0:
            # Simulate a short approach. No animation, inventory or renderer is shared.
            page.evaluate("testCycles.setup()")
            page.wait_for_timeout(800)
        page.evaluate("place=>{testCycles.fish=null;testCycles.before=testCycles.world;testCycles.open(place);testCycles.clear()}",
                      'pier' if n%2 else 'bank')
        page.wait_for_function("()=>testCycles.fish?.state==='ready' && FishingGame.active")
        page.evaluate("""()=>{
            const canvas=document.querySelector('#fishing-game canvas');
            canvas.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,clientX:195,clientY:535}));
        }""")
        page.wait_for_function("()=>testCycles.fish.state==='casting'")
        if n==0:
            # Force a landed fish in the local harness, then exercise the actual
            # card, inventory storage and retry path. No live profile is touched.
            page.wait_for_function("()=>__fg.fishes.length>0 && testCycles.fish.state==='waiting'")
            page.evaluate("testCycles.land()")
            page.wait_for_selector('.fg-keep')
            result=page.evaluate("""()=>{
                const counts=()=>[Object.keys(localStorage).filter(k=>k.startsWith('riverside.walk.inventory.')).length,
                    FishingTackle.state.today.list.length];
                const b=document.querySelector('.fg-keep'),start=counts();
                const save=Storage.prototype.setItem;
                Storage.prototype.setItem=function(k,v){
                    if(k.startsWith('riverside.walk.inventory.'))throw new DOMException('Quota','QuotaExceededError');
                    return save.call(this,k,v);
                };
                try{b.click()}finally{Storage.prototype.setItem=save}
                const failed=counts(),canRetry=!document.querySelector('.fg-save-error').hidden;
                b.click();b.click();
                return testCycles.catchResult={start,failed,canRetry,after:counts()};
            }""")
            assert result['canRetry'] and result['failed']==result['start']
            assert result['after']==[n+1 for n in result['start']]
        page.evaluate("""()=>{
            delete testCycles.land;
            testCycles.previous=testCycles.draws;
            document.querySelector('.fg-close').click();
        }""")
        page.wait_for_function("""n=>testCycles.draws>testCycles.previous && testCycles.activeAudio===0 &&
            testCycles.openedAudio===n+1 && testCycles.lost===n+1 && !FishingGame.open_ && !FishingGame.active &&
            !document.querySelector('#fishing-game') && !window.__fg""", arg=n)
        row = page.evaluate("""()=>{
            const {before,world,fish,lost,activeAudio}=testCycles;
            const row={before,world,fish,lost,activeAudio};
            testCycles.sessions.push(row);
            return row;
        }""")
        print(n+1, row, flush=True)
        for key in ('x', 'z', 'yaw'):
            if abs(row['world'][key] - row['before'][key]) > .01:
                raise RuntimeError('Camera or character moved')


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--out', type=Path, default=Path('/tmp/fishing-cycles.json'))
    parser.add_argument('--count', type=int, default=10)
    parser.add_argument('--warmup-frames', type=int, default=0)
    args = parser.parse_args()
    source = Path('voxel-field').resolve()
    game = (HERE.parents[2] / 'walk/fishing-game.js').read_text()
    world = (source / 'walk/walk.js').read_text()
    assert world.count('drawWorld();') == game.count('renderer.render(scene,camera);') == 1
    files = {'/walk/walk.js': world.replace('drawWorld();','drawWorld();'+WORLD),
             '/walk/fishing-game.js':game.replace('window.AudioContext||window.webkitAudioContext','window.FishingAudioContext').replace('renderer.render(scene,camera);','renderer.render(scene,camera);'+FISH)}
    errors = []
    handler = functools.partial(Handler, directory=str(source))
    with ThreadingHTTPServer(('127.0.0.1', 0), handler) as server, sync_playwright() as pw:
        threading.Thread(target=server.serve_forever, daemon=True).start()
        origin = f'http://127.0.0.1:{server.server_port}'
        browser = pw.chromium.launch(executable_path=shutil.which('chromium'), args=['--enable-unsafe-swiftshader'])
        page = browser.new_page(viewport={'width':390,'height':844}, device_scale_factor=2, has_touch=True,
                                service_workers='block', locale='ru-RU')
        def route(req):
            url = req.request.url.split('?')[0]
            if not url.startswith(origin+'/'):
                return req.abort()
            if url[len(origin):] in files:
                return req.fulfill(content_type='application/javascript',body=files[url[len(origin):]])
            req.continue_()
        page.route('**/*',route)
        page.route_web_socket('**/*',lambda ws:ws.close())
        page.on('pageerror',lambda e:errors.append(str(e)))
        page.on('console',lambda m:errors.append(m.text[:500]) if m.type=='error' else None)
        page.add_init_script(INIT)
        page.goto(origin+'/walk/?online=0&diag=1', wait_until='commit')
        try:
            exercise(page,args.count,args.warmup_frames)
        finally:
            data = page.evaluate('testCycles')
            data.update(browser=browser.version, profile='phone', mode='eco', errors=errors,
                        base=subprocess.check_output(['git','rev-parse','HEAD'],text=True).strip(),
                        fishingSha256=hashlib.sha256(game.encode()).hexdigest())
            args.out.write_text(json.dumps(data,indent=2))
            browser.close()
            server.shutdown()
        if errors:
            raise SystemExit(errors)
        if len(data['sessions'])!=args.count:
            raise SystemExit('Missing sessions')


if __name__ == '__main__':
    main()
