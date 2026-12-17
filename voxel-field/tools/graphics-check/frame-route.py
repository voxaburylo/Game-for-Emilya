"""Time a repeatable shore route in real requestAnimationFrame callbacks.
Run from the repo root with an output JSON path. --root points at voxel-field.
Uses the same blocked, local-only scene and assets as capture.py. High stays fixed.
"""
import argparse
from functools import partial
from http.server import ThreadingHTTPServer
import json
from pathlib import Path
import shutil
from threading import Thread
from urllib.parse import urlsplit

from playwright.sync_api import sync_playwright
from capture import DEVICES, SETUP, TABLET_UA, QuietServer, instrument

ROUTE = """
window.routeRun=async()=>{
    const gl=renderer.getContext(),debug=gl.getExtension('WEBGL_debug_renderer_info');
    const state={device:debug&&gl.getParameter(debug.UNMASKED_RENDERER_WEBGL),webgl:gl.getParameter(gl.VERSION),
        mode:graphics.mode,buffer:[gl.drawingBufferWidth,gl.drawingBufferHeight],runs:[]};
    captureView([-4,42,.24,.23,.6]);
    const old=THREE.Frustum.prototype.intersectsBox;
    let boxes=0;
    THREE.Frustum.prototype.intersectsBox=function(b){boxes++;return old.call(this,b);};
    const tick=()=>new Promise(resolve=>requestAnimationFrame(()=>resolve(performance.now())));
    const start=await tick();
    function show(now,phase){
        // Still at the river, walk along the bank while turning, then look back.
        const u=Math.max(0,Math.min(1,(phase-10)/10));
        const k=.5-.5*Math.cos(Math.PI*u),x=-4-6*k,z=42-4*k;
        resident.position.set(x,floor(x,z),z);
        detailCamera=[x+4.8*Math.sin(k*2),11.6,z+4.8*Math.cos(k*2),x,9,z];
        frame(now-start+1100);
    }
    try{
        let now=start;
        while(now-start<10000){show(now,0);now=await tick();}
        for(let i=0;i<3;i++){
            const t=now,frames=[];
            while(now-t<30000){
                boxes=0;
                show(now,(now-t)/1000);
                const last=now;now=await tick();
                const {calls,triangles}=renderer.info.render;
                frames.push({ms:now-last,boxes,calls,triangles,textures:renderer.info.memory.textures});
            }
            const sorted=frames.map(f=>f.ms).sort((a,b)=>a-b);
            state.runs.push({seconds:(now-t)/1000,fps:frames.length*1000/(now-t),
                p95:sorted[Math.ceil(sorted.length*.95)-1],over50:sorted.filter(t=>t>50).length,
                over100:sorted.filter(t=>t>100).length,frames});
        }
    }finally{THREE.Frustum.prototype.intersectsBox=old;}
    return {...state,lost:gl.isContextLost(),error:gl.getError(),lastBuffer:[gl.drawingBufferWidth,gl.drawingBufferHeight]};
};
"""

def run(args):
    source=instrument(args.root)
    assert source.count('frame(1000);')==1
    source=source.replace('frame(1000);',ROUTE+'frame(1000);')
    w,h,dpr=DEVICES[args.device]
    size=dict(width=w,height=h)
    mobile=args.device!='pc'
    errors=[]
    with ThreadingHTTPServer(('127.0.0.1',0),partial(QuietServer,directory=str(args.root))) as server, sync_playwright() as pw:
        Thread(target=server.serve_forever,daemon=True).start()
        origin='http://127.0.0.1:'+str(server.server_port)
        def route(r):
            path=urlsplit(r.request.url).path
            if not r.request.url.startswith(origin+'/') or r.request.method!='GET' or path.startswith('/api'):
                return r.abort()
            if path=='/walk/walk.js':
                return r.fulfill(body=source,content_type='application/javascript')
            r.continue_()
        browser=pw.chromium.launch(executable_path=shutil.which('chromium'),
            args=['--enable-unsafe-swiftshader','--disable-background-networking'])
        try:
            with browser.new_context(viewport=size,screen=size,device_scale_factor=dpr,has_touch=mobile,
                    is_mobile=mobile,user_agent=TABLET_UA if args.device=='tablet' else None,service_workers='block') as c:
                c.route('**/*',route)
                c.route_web_socket('**/*',lambda ws:ws.close())
                p=c.new_page()
                p.set_default_timeout(120000)
                p.on('pageerror',lambda e:errors.append(str(e)))
                p.on('console',lambda m:errors.append(m.text[:320]) if m.type=='error' else None)
                p.clock.set_fixed_time('2026-06-15T12:00:00Z')
                p.add_init_script(SETUP+"localStorage.setItem('riverside.graphics.v1','high');")
                p.goto(origin+'/walk/?online=0',wait_until='domcontentloaded')
                p.wait_for_function("document.querySelector('#status').hidden || document.querySelector('#status button')")
                p.wait_for_load_state('networkidle')
                print('Running 10 s warm-up + 3 x 30 s',args.device,flush=True)
                result=p.evaluate('routeRun()')
                result.update(errors=errors,browser=browser.version,viewport=[w,h,dpr],warmup=10)
                args.output.write_text(json.dumps(result,indent=2))
                print(result['device'],result['buffer'],errors)
                for sample in result['runs']:
                    print({k:v for k,v in sample.items() if k!='frames'})
                assert not errors and not result['lost'] and not result['error']
                assert result['mode']=='high' and result['buffer']==result['lastBuffer']
        finally:
            browser.close()
            server.shutdown()

if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('output',type=Path)
    parser.add_argument('--root',type=Path,default=Path(__file__).resolve().parents[2])
    parser.add_argument('--device',choices=DEVICES,default='tablet')
    run(parser.parse_args())
