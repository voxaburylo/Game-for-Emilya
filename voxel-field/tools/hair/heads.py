#!/usr/bin/env python3
"""Снимает из игры головы четырёх героев для build.py: python3 tools/hair/heads.py КУДА
Нужны playwright и Chromium (путь можно задать в CHROMIUM). Наружу ничего не запрашивает."""
import base64,os,sys
from http.server import ThreadingHTTPServer,SimpleHTTPRequestHandler
from pathlib import Path
from threading import Thread
from playwright.sync_api import sync_playwright

ROOT=Path(__file__).resolve().parents[2];OUT=Path(sys.argv[1]);OUT.mkdir(parents=True,exist_ok=True)
SCRIPTS=['three.min','gltf-loader','vendor/ktx2-loader.min','person-look','emotions','resident-expression','elina-look',
    'clothing','wardrobe','resident-surface','person']
CODE=r"""async()=>{
for(const id of ['resident','lina','mark','ilya']){const a=await Person.create(id);
 const hm=a.meshes.find(m=>{const uv=m.geometry.attributes.uv;return uv.getX(0)<.5&&uv.getY(0)>=.5;});
 const G=m=>({pos:[...m.geometry.attributes.position.array].map(x=>+x.toFixed(5)),nor:[...m.geometry.attributes.normal.array].map(x=>+x.toFixed(3)),uv:[...m.geometry.attributes.uv.array],tris:[...m.geometry.index.array]});
 const img=a.material.map.image,c=document.createElement('canvas');c.width=c.height=1024;c.getContext('2d').drawImage(img,0,img.height/2,img.width/2,img.height/2,0,0,1024,1024);
 await save(id,'x,'+btoa(JSON.stringify({skin:G(a.skin),hair:G(hm),color:hm.geometry.attributes.color?1:0,mat:[hm.material.transparent,hm.material.alphaTest,hm.material.side,hm.material.roughness,hm.material.alphaToCoverage]})));
 await save(id+'-tex',c.toDataURL('image/png'));
 console.log(id,hm.geometry.attributes.position.count,hm.geometry.index.count/3,img.width);
}
}"""

class Files(SimpleHTTPRequestHandler):
    def __init__(self,*a):super().__init__(*a,directory=str(ROOT))
    def log_message(self,*a):pass

server=ThreadingHTTPServer(('127.0.0.1',0),Files);Thread(target=server.serve_forever,daemon=True).start()
home=f'http://127.0.0.1:{server.server_port}'
page_html='<body>'+''.join(f'<script src="{s}.js"></script>' for s in SCRIPTS)
def save(name,data):
    (OUT/(name+('.png' if name.endswith('-tex') else '.json'))).write_bytes(base64.b64decode(data.split(',')[1]))
def route(r):
    url=r.request.url
    if url.endswith('/walk/heads'):r.fulfill(content_type='text/html',body=page_html)
    elif url.startswith((home,'blob:','data:')):r.continue_()
    else:r.abort()
with sync_playwright() as p:
    b=p.chromium.launch(executable_path=os.environ.get('CHROMIUM','/opt/pw-browsers/chromium'),
        args=['--enable-unsafe-swiftshader','--use-angle=swiftshader','--ignore-gpu-blocklist'])
    page=b.new_page();page.set_default_timeout(120000);page.route('**/*',route)
    page.goto(home+'/walk/heads');page.expose_function('save',save);page.evaluate(CODE);b.close()
server.shutdown()
