"""Крыши домов игрока: одинаковые дома и камеры на двух версиях игры.

Из voxel-field:
python3 tools/graphics-check/roofs.py /tmp/roofs/after [--root ДРУГАЯ/voxel-field] [--device pc|phone|tablet] [--shots hip-near ...]
Снимок = форма:цвет:вид. Для каждого кадра печатает вызовы отрисовки, треугольники крыш и ошибки.
"""
import argparse,json,os,shutil
from base64 import b64decode
from functools import partial
from http.server import ThreadingHTTPServer
from pathlib import Path
from threading import Thread
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright
from capture import QuietServer,DEVICES,SETUP,TRACK_LOADS,instrument

HOOK=r"""
// Г-образный дом с пристройкой, домик 4x3 и узкий сарай 2x4.
const plans=[[-22,28,(x,z)=>x<4&&z<9||x<9&&z<4||x>=9&&x<11&&z<3],[-9,33,(x,z)=>x<5&&z<4],[-10,41,(x,z)=>x<3&&z<5]];
let roofDeck=0;window.roofTime=1000;
window.buildHouses=()=>{
    earth.landscape.clear();earth.walls.clear();
    for(const [x0,z0,inside] of plans){
        let deck=-99;
        for(let x=0;x<11;x++)for(let z=0;z<9;z++)if(inside(x,z))deck=Math.max(deck,ground(x0+x,z0+z)+.35);
        roofDeck||=deck;
        const has=(x,z)=>x>=0&&z>=0&&x<11&&z<9&&inside(x,z);
        for(let x=0;x<11;x++)for(let z=0;z<9;z++)if(has(x,z)){
            const a=x0+x,b=z0+z;
            earth.landscape.set(a+','+b,{x:a,z:b,type:'foundation',deck,finish:'stone',floor:'wood'});
            const wall=(i,j,axis)=>earth.walls.set(wallKey(i,j,axis),{x:i,z:j,axis,deck,material:'white-brick'});
            if(!has(x,z-1))wall(a,b,'x');if(!has(x,z+1))wall(a,b+1,'x');
            if(!has(x-1,z))wall(a,b,'z');if(!has(x+1,z))wall(a+1,b,'z');
        }
    }
    earth.touch();
};
const cams=()=>({near:[-9.5,roofDeck+6.2,41.5,-15.5,roofDeck+3.1,33.2],eave:[-14.6,roofDeck+1.9,35.4,-19.2,roofDeck+2.9,34.2],
    high:[-4,roofDeck+15,46,-14.5,roofDeck+1.5,33.5],far:[14,roofDeck+11,68,-14,roofDeck+3,33],back:[-28.5,roofDeck+6.5,22.5,-19,roofDeck+3,30.5],
    gable:[-23,roofDeck+3.6,24.2,-20.4,roofDeck+2.8,27.4],ridge:[-14.2,roofDeck+5.6,33.4,-18.2,roofDeck+3.7,30.2]});
window.roofShot=(shape,color,view)=>{
    walkRoofs.pick({style:shape,color});
    detailCamera=cams()[view];
    // Житель далеко: игра прячет крышу дома, рядом с которым он стоит.
    resident.position.set(8,floor(8,75),75);
    const [x,,z]=detailCamera;
    for(let i=0;i<60;i++){wilderness.update(x,z);grassBlades.update(x,z);}
    frame(roofTime+=40);   // чаще игра пропускает кадр
    const roofs=scene.getObjectByName('roofs');
    let meshes=0,tris=0;
    roofs.traverseVisible(o=>{if(o.isMesh){meshes++;const g=o.geometry;tris+=(g.index?g.index.count:g.attributes.position.count)/3*(o.count||1);}});
    const gl=renderer.getContext();
    return {wait:zones.frozen||zones.busy,shape,color,view,meshes,tris,calls:renderer.info.render.calls,all:renderer.info.render.triangles,programs:renderer.info.programs.length,
        lost:gl.isContextLost(),error:gl.getError(),buffer:[gl.drawingBufferWidth,gl.drawingBufferHeight],
        jpg:renderer.domElement.toDataURL('image/jpeg',.92).split(',')[1]};
};
frame(1000);
"""
ap=argparse.ArgumentParser()
ap.add_argument('out',type=Path);ap.add_argument('--root',type=Path,default=Path(__file__).resolve().parents[2])
ap.add_argument('--device',default='pc');ap.add_argument('--mode',default='high');ap.add_argument('--half',action='store_true',help='вдвое меньше точек: быстрый обзор')
ap.add_argument('--shots',nargs='+',default=['hip:red:near','hip:red:eave','hip:red:high','hip:red:far','gable:graphite:near','gable:graphite:back','flat:red:near'])
ap.add_argument('--switch',action='store_true',help='ещё поворот экрана и смена качества')
ap.add_argument('--query',default='',help='например season=winter или weather=rain')
a=ap.parse_args();a.out.mkdir(parents=True,exist_ok=True);root=a.root.resolve()
source=instrument(root);assert source.count('frame(1000);')==1
source=TRACK_LOADS.replace("'use strict';",'')+source.replace('frame(1000);',HOOK)
w,h,dpr=DEVICES[a.device];mobile=a.device!='pc'
if a.half:dpr/=2
with ThreadingHTTPServer(('127.0.0.1',0),partial(QuietServer,directory=str(root))) as server,sync_playwright() as pw:
    Thread(target=server.serve_forever,daemon=True).start()
    origin='http://127.0.0.1:'+str(server.server_port)
    b=pw.chromium.launch(executable_path=shutil.which('chromium') or shutil.which('google-chrome'),args=['--enable-unsafe-swiftshader','--disable-background-networking']+(['--no-sandbox'] if os.geteuid()==0 else []))
    c=b.new_context(viewport=dict(width=w,height=h),device_scale_factor=dpr,has_touch=mobile,is_mobile=mobile,service_workers='block',locale='ru-RU')
    def route(r):
        if not r.request.url.startswith(origin+'/') or r.request.method!='GET' or '/api/' in r.request.url:return r.abort()
        if urlsplit(r.request.url).path=='/walk/walk.js':return r.fulfill(body=source,content_type='application/javascript')
        r.continue_()
    c.route('**/*',route);c.route_web_socket('**/*',lambda s:s.close())
    p=c.new_page();p.set_default_timeout(120000);errors=[]
    p.on('pageerror',lambda e:errors.append(str(e)[:300]))
    p.on('console',lambda m:errors.append(m.text[:300]) if m.type=='error' and 'ERR_FAILED' not in m.text else None)
    p.clock.set_fixed_time('2026-06-15T12:00:00Z')
    p.add_init_script(SETUP+f"localStorage.setItem('riverside.graphics.v1','{a.mode}');")
    p.goto(origin+'/walk/?online=0&'+a.query,wait_until='domcontentloaded')
    p.wait_for_function('!!window.roofShot')
    p.wait_for_function('()=>!captureLoads.busy')
    p.evaluate('buildHouses()')
    log=[]
    for shot in a.shots:
        # первый кадр зовёт фото черепицы, за экраном загрузки района кадры пропускаются
        p.evaluate('s=>roofShot(...s)',shot.split(':'))
        p.wait_for_timeout(400);p.wait_for_function('()=>!captureLoads.busy')
        p.wait_for_function('()=>walkRoofs.ready!==false',timeout=30000)
        for _ in range(40):
            res=p.evaluate('s=>roofShot(...s)',shot.split(':'))
            if not res['wait']:break
            p.wait_for_timeout(300)
        (a.out/(shot.replace(':','-')+'.jpg')).write_bytes(b64decode(res.pop('jpg')))
        log.append(res);print(res,flush=True)
        assert not res['lost'] and not res['error']
    if a.switch:
        for vw,vh,mode in [(h,w,'eco'),(w,h,'high')]:
            p.set_viewport_size(dict(width=vw,height=vh))
            p.evaluate("m=>{const s=document.querySelector('#graphics-mode');s.value=m;s.dispatchEvent(new Event('change'));}",mode)
            res=p.evaluate("s=>roofShot(...s)",a.shots[-1].split(':'));res.pop('jpg')
            print('switch',mode,(vw,vh),res['buffer'],res['meshes'],res['error'],res['lost'],flush=True)
            assert not res['lost'] and not res['error'] and min(res['buffer'])>0 and (res['buffer'][0]>res['buffer'][1])==(vw>vh)
    print('errors',errors)
    (a.out/'log.json').write_text(json.dumps(dict(shots=log,errors=errors),indent=1))
    b.close()
