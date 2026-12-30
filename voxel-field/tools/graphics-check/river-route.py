"""Local-only river comparison. python river-route.py OUTPUT [--tier 0|1|2]"""
import argparse, base64, json, shutil
from functools import partial
from http.server import ThreadingHTTPServer
from pathlib import Path
from threading import Thread
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright
from capture import SETUP, QuietServer, instrument

ROOT=Path(__file__).resolve().parents[2]
VIEWS={
 'home':[-4,42,-3,6.6,43,4,4.45,37],
 'bridge':[0,13,0,11.25,14.6,2,4.38,23],
 'swim':[3,36,4,5.12,34,2,4.6,43],
 'pier':[-1,45,-4,6.2,46,4,4.4,45],
 'creek':[155,222,151,7,227,155,4.38,222]
}
HOOK="""
window.riverProbe=([x,z,...eye],samples)=>{
 const gl=renderer.getContext(), pixel=new Uint8Array(4);
 const sync=()=>gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel);
 captureView([x,z,.2,.22,.6,eye]);
 frame(1100);sync();
 const info=renderer.info,draw=()=>{renderer.render(scene,camera);sync()};
 const time=n=>Array.from({length:n},()=>{let t=performance.now();draw();return performance.now()-t});
 const full=time(samples?3:1);
 const shot=renderer.domElement.toDataURL('image/jpeg',.94).split(',')[1];
 const stats=()=>({calls:info.render.calls,triangles:info.render.triangles,textures:info.memory.textures});
 const result={shot,full,...stats(),mode:graphics.mode,buffer:[gl.drawingBufferWidth,gl.drawingBufferHeight],
  depth:riverLevel-ground(x,z),tier:typeof riverQuality==='function'?riverQuality(graphics,mobile):null};
 if(samples){
  const masks=new Map(),background=scene.background;
  scene.background=null;
  scene.traverse(o=>{
   if(o.material&&o.material!==water.material&&!o.isScene){
    masks.set(o,o.layers.mask);o.layers.mask=0;
   }
  });
  try{
   draw();draw();
   result.water={ms:time(12),...stats()};
   // Uncompressed RGBA8 equivalents for the normal map and static cube, including mipmaps.
   const bytes=i=>i?i.width*i.height*4*4/3:0;
   result.mapMiB=(bytes(waterNormals.value?.image)+sky.image.reduce((n,i)=>n+bytes(i),0))/1048576;
  }finally{
   scene.background=background;
   for(const [o,m] of masks)o.layers.mask=m;
  }
 }
 result.error=gl.getError();
 return result;
};
"""

def run(args):
    out=args.output
    out.mkdir(exist_ok=True,parents=True)
    source=instrument(ROOT).replace('frame(1000);',HOOK+'frame(1000);')
    with ThreadingHTTPServer(('127.0.0.1',0),partial(QuietServer,directory=str(ROOT))) as server,sync_playwright() as pw:
        Thread(target=server.serve_forever,daemon=True).start()
        origin='http://127.0.0.1:'+str(server.server_port)
        def route(r):
            path=urlsplit(r.request.url).path
            if not r.request.url.startswith(origin+'/') or r.request.method!='GET' or path.startswith('/api'):
                return r.abort()
            if path=='/walk/walk.js':
                return r.fulfill(body=source,content_type='application/javascript')
            if path=='/walk/render-quality.js':
                code=(ROOT/'walk/render-quality.js').read_text()
                if 'function riverQuality(' in code:
                    code+='\nriverQuality=()=>'+str(args.tier)+';'
                return r.fulfill(body=code,content_type='application/javascript')
            r.continue_()
        browser=pw.chromium.launch(executable_path=shutil.which('chromium'),
            args=['--enable-unsafe-swiftshader','--disable-background-networking'])
        c=browser.new_context(viewport=dict(width=390,height=844),device_scale_factor=1,
            is_mobile=True,has_touch=True,service_workers='block')
        c.route('**/*',route)
        c.route_web_socket('**/*',lambda ws:ws.close())
        p=c.new_page()
        p.set_default_timeout(900000)
        errors=[]
        def error(e):
            print(str(e)[:800],flush=True)
            errors.append(str(e)[:800])
        p.on('pageerror',error)
        p.on('console',lambda m:error(m.text) if m.type=='error' else None)
        p.clock.set_fixed_time('2026-06-17T12:00:00Z')
        p.add_init_script(SETUP+"localStorage.setItem('riverside.graphics.v1','auto');")
        p.goto(origin+'/walk/?online=0&'+args.sky,wait_until='domcontentloaded')
        p.wait_for_function("!!window.riverProbe||document.querySelector('#status button')")
        print(browser.version,p.locator('#status').text_content()[:200],flush=True)
        p.wait_for_load_state('networkidle')
        views=json.loads(args.views) if args.views else VIEWS
        for key,view in views.items():
            row=p.evaluate('([v,s])=>riverProbe(v,s)',[view,not args.shot])
            (out/(key+'.jpg')).write_bytes(base64.b64decode(row.pop('shot')))
            print(key,row,flush=True)
            (out/(key+'.json')).write_text(json.dumps(dict(row,errors=errors)))
            assert not row['error'] and not errors
        browser.close()
        server.shutdown()

if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('output',type=Path)
    parser.add_argument('--tier',type=int,choices=[0,1,2],default=0)
    parser.add_argument('--sky',default='hour=12&weather=clear&season=summer')
    parser.add_argument('--views')
    parser.add_argument('--shot',action='store_true')
    run(parser.parse_args())
