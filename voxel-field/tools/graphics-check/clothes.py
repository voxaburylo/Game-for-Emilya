"""Render every item on four rigs against local files only.

From repo root run python3 voxel-field/tools/graphics-check/clothes.py OUT [slug-regex].
Each sheet shows resident, mark, lina and ilya in Idle, Walking_A and Sit_Chair_Idle.
"""
import base64, json, shutil, sys, re
from pathlib import Path
from functools import partial
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from threading import Thread
from playwright.sync_api import sync_playwright

root=Path('voxel-field/walk').resolve()
out=Path(sys.argv[1])
out.mkdir(exist_ok=True)
catalog=(root/'people.html').read_text().split('const WARD=')[1].split('const PIECES')[0].strip().rstrip(';')
scripts=['three.min','gltf-loader','vendor/ktx2-loader.min','person-look','resident-surface','person']
html='<body style="margin:0">'+''.join('<script src="'+f+'.js"></script>' for f in scripts)
class Quiet(SimpleHTTPRequestHandler):
    def log_message(self,*args): pass
with ThreadingHTTPServer(('127.0.0.1',0),partial(Quiet,directory=str(root))) as server,sync_playwright() as pw:
    Thread(target=server.serve_forever,daemon=True).start()
    url=f'http://127.0.0.1:{server.server_port}/'
    b=pw.chromium.launch(executable_path=shutil.which('chromium'),args=['--enable-unsafe-swiftshader','--disable-background-networking'])
    c=b.new_context(viewport={'width':1920,'height':1080},service_workers='block')
    c.route('**/*',lambda r:r.fulfill(content_type='text/html',body=html) if r.request.url==url+'studio' else r.continue_() if r.request.url.startswith(url) and r.request.method=='GET' else r.abort())
    c.route_web_socket('**/*',lambda ws:ws.close())
    p=c.new_page()
    errors=[]
    p.on('console',lambda m:errors.append(m.text) if m.type=='error' else None)
    p.on('pageerror',lambda e:errors.append(str(e)))
    p.goto(url+'studio')
    ward=p.evaluate('()=>('+catalog+')')
    items={s:k for k,rows in ward.items() for s,*_ in rows}
    assert {f.stem for f in (root/'mh').glob('*.json')}<=items.keys()
    print(b.version,len(items),flush=True)
    results={}
    p.evaluate("""async()=>{
    const T=THREE,scene=new T.Scene(),camera=new T.OrthographicCamera(-2,2,1,-1,.01,30);
    const r=new T.WebGLRenderer({antialias:true,preserveDrawingBuffer:true});
    r.setSize(960,480);document.body.append(r.domElement);scene.background=new T.Color(0xdde5e8);
    scene.add(new T.HemisphereLight(0xffffff,0xffe6d5,1.72));
    const sun=new T.DirectionalLight(0xfff7eb,2.25);sun.position.set(3,5,4);scene.add(sun);
    const rim=new T.DirectionalLight(0xe6f4ff,1.6);rim.position.set(-3,2,-2);scene.add(rim);
    const actors=[];
    for(const id of ['resident','mark','lina','ilya']){
        const a=await Person.create(id);a.height(1.73);scene.add(a.root);
        a.root.position.x=actors.length-1.5;actors.push(a);
    }
    const sheet=document.createElement('canvas');sheet.width=960;sheet.height=1440;
    const ctx=sheet.getContext('2d');
    window.show=async(slugs)=>{
        for(const a of actors){
            await a.dress({mh:slugs});
            const worn=[];a.scene.traverse(m=>{if(m.name==='worn-mh')worn.push(m)});
            if(worn.length!==slugs.length||!slugs.every(s=>worn.some(m=>m.userData.garment===s)))
                throw Error('outfit mismatch '+slugs);
            for(const m of worn){
                const g=m.geometry;
                if(!g.attributes.position.array.every(Number.isFinite))throw Error('position '+slugs);
                const w=g.attributes.skinWeight.array;
                for(let i=0;i<w.length;i+=4)if(!(Math.abs(w[i]+w[i+1]+w[i+2]+w[i+3]-1)<.001))throw Error('weight '+slugs);
            }
        }
        for(const [row,pose] of ['Idle','Walking_A','Sit_Chair_Idle'].entries()){
            for(const a of actors){
                a.mixer.stopAllAction();a.mixer.clipAction(a.clips.get(pose)).play();a.mixer.update(row===1?.19:.3);
                a.root.rotation.y=[0,-.85,.35][row];
            }
            camera.position.set(0,row===2?2.5:1.4,8);camera.lookAt(0,.90,0);
            r.render(scene,camera);
            if(r.getContext().getError())throw Error('WebGL '+slugs);
            ctx.drawImage(r.domElement,0,row*480);
        }
        return sheet.toDataURL('image/jpeg',.94).split(',')[1];
    };
    }""")
    items['stock']='stock'
    items['winter_set']='set'
    for i,(slug,slot) in enumerate(items.items()):
        if len(sys.argv)>2 and not re.search(sys.argv[2],slug):continue
        outfit={'top':'toigo_basic_tucked_t-shirt','bottom':'elvs_jeans_straight_leg','shoes':'shoes01'}
        if slot in ['suit','dress']:outfit={'shoes':'shoes01'}
        outfit[slot]=slug
        if slot=='set':outfit={k:s for s,k in items.items() if s.startswith('winter_') and k!='set'}
        if slot=='stock':outfit={}
        print(i,slug,flush=True)
        img=p.evaluate('s=>show(s)',list(outfit.values()))
        assert not errors,errors
        (out/(slug+'.jpg')).write_bytes(base64.b64decode(img))
        results[slug]=outfit
    (out/'outfits.json').write_text(json.dumps(results,indent=2))
    print('Passed',len(results)*12,'poses')
    b.close();server.shutdown()
