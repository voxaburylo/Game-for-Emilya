"""Собрать растения клумб: python3 make.py <папка с моделями Poly Haven>  (nettle_plant, flower_ursinia,
flower_gazania, dandelion_01, glTF 1k). Пишет walk/models/flowers/beds.webp и rose|lavender|meadow-leaf|petal.mesh.
Потом: KTX_SOFTWARE=... python3 tools/ktx2-textures.py models/flowers/beds.webp"""
import sys,io,base64,threading,functools,subprocess
from pathlib import Path
from http.server import SimpleHTTPRequestHandler,ThreadingHTTPServer
from playwright.sync_api import sync_playwright
from PIL import Image
import numpy as np
HERE=Path(__file__).resolve().parent;ROOT=HERE.parents[1];SRC=Path(sys.argv[1]).resolve()
class H(SimpleHTTPRequestHandler):
    def log_message(self,*a):pass
    def translate_path(self,p):
        p=p.split('?')[0]
        return str(SRC/p[4:]) if p.startswith('/ph/') else str(ROOT/p.lstrip('/'))
srv=ThreadingHTTPServer(('127.0.0.1',0),H);threading.Thread(target=srv.serve_forever,daemon=True).start()
with sync_playwright() as p:
    b=p.chromium.launch(channel='chrome',args=['--enable-unsafe-swiftshader']);g=b.new_page()
    g.on('pageerror',lambda e:print(e));g.goto(f'http://127.0.0.1:{srv.server_port}/tools/flower-beds/atlas.html');g.wait_for_function('window.ready',timeout=8000)
    png=base64.b64decode(g.evaluate("atlas('/ph')").split(',')[1]);b.close()
srv.shutdown()
a=np.asarray(Image.open(io.BytesIO(png)).convert('RGBA')).astype(float)
# Разлить цвет под прозрачные края, иначе издалека вокруг листьев серая кайма.
rgb,al=a[...,:3].copy(),a[...,3:]/255
acc,w=rgb*al,al.copy()
for _ in range(9):
    for ax in (0,1):
        acc=acc+.5*(np.roll(acc,1,ax)+np.roll(acc,-1,ax));w=w+.5*(np.roll(w,1,ax)+np.roll(w,-1,ax))
    acc/=4;w/=4
fill=acc/np.maximum(w,1e-6);rgb=np.where(al>.5,rgb,np.where(w>1e-5,fill,[80,100,50]))
Image.fromarray(np.dstack([rgb,a[...,3]]).clip(0,255).astype('uint8')).save(ROOT/'walk/models/flowers/beds.webp',quality=90,exact=True)
# Тюльпаны в исходном паке неоновые: приглушаем до цвета живых лепестков (исходник — src/tulip-petal.webp).
t=np.asarray(Image.open(HERE/'src/tulip-petal.webp').convert('RGBA')).astype(float);l=t[...,:3]@[.3,.59,.11]
t[...,:3]=(l[...,None]+(t[...,:3]-l[...,None])*.66)*[1.10,.94,.90]
Image.fromarray(t.clip(0,255).astype('uint8')).save(ROOT/'walk/models/flowers/tulip-petal.webp',quality=92,exact=True)
subprocess.run(['node',str(HERE/'plants.js')],check=True)
