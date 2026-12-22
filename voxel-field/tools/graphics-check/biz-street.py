"""Shops street: walk in, run every job tile by tile, buy, and measure draw calls.

  python3 biz-street.py <out> --device pc|phone2 [--only candy,toys] [--icons walk/icons/biz]
"""
import argparse
import base64
import io
import json
import shutil
from functools import partial
from http.server import ThreadingHTTPServer
from pathlib import Path
from threading import Thread
from urllib.parse import urlsplit

from playwright.sync_api import sync_playwright
from capture import DEVICES, SETUP, TRACK_LOADS, QuietServer, instrument
from importlib import import_module

BASE = import_module('shop-school').HOOK
HOOK = BASE + """
Object.assign(window.trip,{
    street(x,z,look,zoom=1,tilt=.3){
        garden.resumeWalk();reset();body.reset();
        resident.position.set(x,floor(x,z),z);yaw=look;resident.rotation.y=yaw+Math.PI;pitch=tilt;zoomScale=zoom;
        for(let i=0;i<60;i++)wilderness.update(x,z);
        ticks(5,false);
    },
    inside(kind,u,v,look,zoom=.8,tilt=.4){
        const d=city.doors.find(d=>d.b.s===kind),room=d.room,p=room.plan.point(u,v);
        resident.position.set(p.x,room.base,p.z);yaw=room.item.r+look;resident.rotation.y=yaw;pitch=tilt;zoomScale=zoom;
        ticks(3,false);
    },
    load(){renderer.info.autoReset=false;renderer.info.reset();frame(clock+=33);const r={calls:renderer.info.render.calls,triangles:renderer.info.render.triangles};renderer.info.autoReset=true;return r;},
    // Сколько добавила улица: сетки и треугольники украшений и открытых комнат.
    mine(){
        const r={};const count=(key,root)=>{const s=r[key]={meshes:0,triangles:0};root.traverseVisible(o=>{if(!o.isMesh)return;s.meshes++;const g=o.geometry;s.triangles+=(g.index?g.index.count:g.attributes.position.count)/3*(o.count??1);});};
        const part=scene.getObjectByName('city-part-biz');if(part)count('decor',part);
        for(const d of city.doors)if(BizStreet.has(d.b.s))count(d.b.s,scene.children.includes(d.room.obj)?d.room.obj:d.room.obj||new THREE.Group());
        return r;
    },
    coins(n){if(n!=null){walkEarth.family.coins=n;walkEarth.pay(0);}return walkEarth.family.coins;},
    async icons(){
        const R=new THREE.WebGLRenderer({alpha:true,antialias:true,preserveDrawingBuffer:true});R.setSize(320,320);R.outputColorSpace=THREE.SRGBColorSpace;
        const S=new THREE.Scene();S.add(new THREE.HemisphereLight(0xffffff,0xb9a78c,2.1));
        const sun=new THREE.DirectionalLight(0xfff4e2,2.4);sun.position.set(-2,3,3);S.add(sun);
        const cam=new THREE.PerspectiveCamera(24,1,.01,50),out={};
        const D=createCityDetails(THREE,{shared:new Set(),mobile:false}),wait=ms=>new Promise(r=>setTimeout(r,ms));
        await BizRooms.goods.load();S.add(BizRooms.thing(THREE,'fishGold',.001));await wait(1500);R.render(S,cam);S.clear();S.add(new THREE.HemisphereLight(0xffffff,0xb9a78c,2.1),sun);   // первый снимок ждал картинку и выходил пустым
        const shot=async(name,g,{dir=[.55,.55,1],pad=1.12,box=null,delay=120}={})=>{
            S.add(g);await wait(delay);g.updateMatrixWorld(true);
            const b=box||new THREE.Box3().setFromObject(g),c=b.getCenter(new THREE.Vector3()),r=b.getSize(new THREE.Vector3()).length()/2*pad;
            cam.position.copy(c).add(new THREE.Vector3(...dir).normalize().multiplyScalar(r/Math.sin(12*Math.PI/180)));cam.lookAt(c);
            R.render(S,cam);out[name]=R.domElement.toDataURL('image/png');S.remove(g);
        };
        const group=f=>{const g=new THREE.Group();f(g);return g;};
        const cake=(...a)=>group(g=>BizRooms.cake(THREE,D,g,a));
        for(const k of ['choco','vanilla','berry'])await shot('cake-'+k,cake(k));
        for(const k of ['white','pink','cocoa'])await shot('cream-'+k,cake('vanilla',k));
        for(const k of ['strawberry','lemon','cherry','candles'])await shot('cake-'+k,cake('vanilla','white',k));
        for(const k of ['red','blue','green'])await shot('box-'+k,group(g=>BizRooms.box(THREE,D,g,k)));
        for(const k of ['gold','white','pink'])await shot('bow-'+k,group(g=>BizRooms.box(THREE,D,g,k==='gold'?'blue':'red',k)));
        // Букеты — та же вещь, что потом стоит дома (tools/bouquets.mjs).
        for(const [k,id] of Object.entries(BizStreet.bouquets)){
            const {scene:m}=await new Promise((r,j)=>{const L=new THREE.GLTFLoader();L.setMeshoptDecoder?.(globalThis.MeshoptDecoder);L.load('furniture/'+id+'/'+id+'.glb',r,undefined,j);});
            await shot('bouquet-'+k,m,{dir:[.3,.35,1],delay:900});
        }
        await shot('feed-fish',BizRooms.thing(THREE,'fishGold',.1),{dir:[1,.3,.15]});
        await shot('feed-bone',group(g=>{const b=D.batch(),s=new THREE.SphereGeometry(1,20,14);b.can(0xf3e6c8,0,0,0,.03,.2,.03,0,0,Math.PI/2);
            for(const x of [-1,1])for(const y of [-1,1])b.add(s,0xf3e6c8,x*.11,y*.026,0,.038,.036,.034);b.finish(g);g.rotation.z=.5;}),{dir:[.1,.3,1]});
        const bowl=(colors,n,shape,size)=>group(g=>{const b=D.batch(),rnd=i=>((Math.sin(i*127.1)*43758.5)%1+1)%1;
            const disc=new THREE.CylinderGeometry(1,1,1,40);b.add(disc,0xe9e4da,0,.03,0,.12,.06,.12);b.add(disc,0xcfc6b6,0,.062,0,.105,.004,.105);
            for(let i=0;i<n;i++){const a=i*2.4,r=.095*Math.sqrt(rnd(i)),h=.066+.035*(1-r/.095)*rnd(i+9);b.add(shape,colors[i%colors.length],Math.cos(a)*r,h,Math.sin(a)*r,...size,rnd(i+3)*6,rnd(i+5)*1.2,rnd(i+7));}b.finish(g);});
        await shot('feed-seeds',bowl([0xd8b45a,0xc99a3a,0xe8cf86,0x8a6a34,0xf0e2b0],420,new THREE.SphereGeometry(1,8,6),[.009,.006,.006]));
        await shot('feed-flakes',bowl([0xe0703a,0xd9b03a,0x7fa84a,0xb84a3a],260,new THREE.CylinderGeometry(1,1,1,7),[.013,.0016,.011]));
        for(const [id,file,dir,tint] of [['puppy','puppy',[.45,.35,1]],['kitten','kitten',[.5,.35,1]],['canary','canary',[1,.3,.6],0xffd84a]]){
            const {scene:m,animations}=await new Promise((r,j)=>{const L=new THREE.GLTFLoader();L.setMeshoptDecoder?.(globalThis.MeshoptDecoder);(L.load)('models/shop-pets/'+file+'.glb',r,undefined,j);});
            if(tint)m.traverse(o=>o.isMesh&&o.material.color.set(tint));
            const mix=new THREE.AnimationMixer(m);mix.clipAction(animations[0]).play();mix.update(.4);m.updateMatrixWorld(true);m.traverse(o=>o.skeleton?.update());
            await shot('pet-'+id,m,{dir,pad:.8,box:new THREE.Box3().setFromObject(m,true),delay:500});
        }
        for(const [id,file] of [['cat','pet-cat'],['dog','pet-dog']]){
            const {scene:m,animations}=await new Promise((r,j)=>{const L=new THREE.GLTFLoader();L.setMeshoptDecoder?.(globalThis.MeshoptDecoder);L.load('models/'+file+'.glb',r,undefined,j);});
            const mix=new THREE.AnimationMixer(m);mix.clipAction(animations.find(a=>/idle|stand/i.test(a.name))||animations[0]).play();mix.update(.4);m.updateMatrixWorld(true);m.traverse(o=>o.skeleton?.update());
            await shot('friend-'+id,m,{dir:[.6,.3,1],pad:.8,box:new THREE.Box3().setFromObject(m,true),delay:900});
        }
        await shot('pet-fish',BizRooms.thing(THREE,'fishBlue',.1),{dir:[1,.3,.15]});
        // Причёски: одна голова, восемь стрижек, шесть красок.
        const face=PersonLook.presets.find(p=>p.base==='resident');
        const portrait=async(name,look)=>{
            const l=PersonLook.clean({...face,hat:-1,glasses:-1,earrings:-1,...look});
            const actor=await loadForestActor('resident',1.66,l.base,l,{savedFace:false});actor.play('idle',24,.03);actor.body.rotation.y=Math.PI;actor.body.updateMatrixWorld(true);
            S.add(actor.body);const h=actor.joints.head.getWorldPosition(new THREE.Vector3());S.remove(actor.body);
            await shot(name,actor.body,{dir:[.75,.12,1],pad:1,delay:900,box:new THREE.Box3(new THREE.Vector3(h.x-.13,h.y-.09,h.z-.1),new THREE.Vector3(h.x+.13,h.y+.23,h.z+.1))});
        };
        for(const c of BizStreet.cuts)await portrait('hair-'+c,{hairStyle:c,hairColor:'#6a4326'});
        for(const [i,c] of BizStreet.dyes.entries())await portrait('dye-'+i,{hairStyle:6,hairColor:c});
        return out;
    }
});
"""

def run(page, out, args):
    read = page.evaluate
    log = {}
    def shot(name):
        page.screenshot(path=out / (name + '.jpg'), quality=88)
    def settle(ms=60000):
        page.wait_for_function('!captureLoads.busy', timeout=ms)
        page.wait_for_timeout(300)
    read('trip.start("candy")')
    settle()
    if args.icons:
        read('trip.ticks(20,false)')
        page.wait_for_function('!!BizRooms.goods', timeout=60000)
        for name, data in read('trip.icons()').items():
            from PIL import Image
            im = Image.open(io.BytesIO(base64.b64decode(data.split(',')[1]))).convert('RGBA')
            if not name.startswith(('hair', 'dye')):   # вещь — во всю картинку
                x0, y0, x1, y1 = im.getbbox()
                n = round(max(x1 - x0, y1 - y0) * 1.06)
                whole = Image.new('RGBA', (n, n))
                whole.paste(im.crop((x0, y0, x1, y1)), ((n - x1 + x0) // 2, (n - y1 + y0) // 2))
                im = whole
            im = im.resize((160, 160), Image.LANCZOS)
            im.save(Path(args.icons) / (name + '.webp'), quality=86, method=6)
        return log
    read('trip.street(206,70,-Math.PI/2,1.25,.32)'); settle(); read('trip.ticks(30)')
    log['street'] = read('trip.load()'); log['decor'] = read('trip.mine()'); print(log['decor']); print('street', log['street'], flush=True); shot('street')
    if args.street:
        read('p=>PropertyBook.create(walkEarth).act(p,"buy")', 'toys')
        read('trip.coins(5000)')
        for k in ['candy', 'toys', 'pets', 'florist', 'barber']: print(k, read('k=>PropertyBook.create(walkEarth).act(k,"buy").ok', k))
        read('trip.ticks(90)'); shot('street-own')
        read('trip.street(233,70,Math.PI/2,1.25,.3)'); settle(); read('trip.ticks(30)'); shot('street-back')
        read('trip.street(216,71.5,0,1,.25)'); read('trip.ticks(10)'); shot('street-north')
        read('trip.street(216,68.5,Math.PI,1,.25)'); read('trip.ticks(10)'); shot('street-south')
        return log
    for kind in args.only.split(','):
        read('k=>trip.start(k)', kind); settle(); read('trip.ticks(8)'); shot(kind + '-door')
        read('k=>trip.inside(k,.3,2.6,0,.95,.42)', kind)
        read('trip.ticks(20,false)')
        page.wait_for_function('k=>BizCrew.live[k]?.state.keeper', arg=kind, timeout=60000)
        settle()
        for _ in range(16):
            read('trip.ticks(40,false)')
            page.wait_for_timeout(250)
            if read('k=>BizCrew.live[k].state.visitor', kind): break
        settle(); read('trip.ticks(4)'); shot(kind + '-room')
        log[kind] = dict(load=read('trip.load()'), state=read('k=>BizCrew.live[k].state', kind))
        print(kind, log[kind], flush=True)
        assert log[kind]['state']['visitor'], kind
        before = read('trip.coins(3000)')
        read('k=>BizCrew.live[k].open()', kind); page.wait_for_timeout(500); shot(kind + '-card')
        read('k=>BizCrew.live[k].help()', kind)
        for _ in range(12):
            read('trip.ticks(20,false)')
            if read('!!objectActs.acting'): break
        step = 0
        while read('k=>!!BizCrew.live[k].job', kind):
            read('''k=>{const j=BizCrew.live[k].job,i=j.done.length,at=j.order.choices[i].indexOf(j.order.want[i]);
                document.querySelectorAll('#kitchen-card .ui-tile')[at].click();}''', kind)
            page.wait_for_timeout(700)
            read('trip.ticks(16)'); step += 1
            if step == 2: shot(kind + '-work')
            assert step < 9
        assert read('trip.coins()') >= before + 8 and read('k=>BizStreet.read().done[k]', kind), kind
        before = read('trip.coins()')
        read('trip.ticks(20)'); shot(kind + '-done')
        read('trip.ticks(200,false)')
        read('k=>BizCrew.live[k].buy()', kind); page.wait_for_timeout(500); shot(kind + '-buy')
        if kind == 'barber': look = read('PersonLook.mine()')
        read("i=>document.querySelectorAll('#kitchen-card .ui-tile')[i]?.click()", 3 if kind == 'barber' else 0); page.wait_for_timeout(700); read('trip.ticks(150)')
        log[kind]['spent'] = before - read('trip.coins()'); shot(kind + '-bought')
        if kind == 'barber':
            read('trip.ticks(260)'); page.wait_for_timeout(1500); read('trip.ticks(20)'); shot('barber-new')
            assert read('PersonLook.mine().hairStyle') != look['hairStyle']
        read('VenueKitchen.closeCard()')
        if kind == 'pets':
            for n, u, v, look in [('fish', -2.6, .2, 3.14), ('dog', 1.4, 2.6, 2.5)]:
                read('([u,v,l])=>trip.inside("pets",u,v,l,.35,.35)', [u, v, look]); read('trip.ticks(6)'); shot('pets-' + n)
        print(kind, 'spent', log[kind]['spent'], flush=True)
    return log


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('out', type=Path)
    parser.add_argument('--device', choices=DEVICES, default='pc')
    parser.add_argument('--root', type=Path, default=Path('voxel-field'))
    parser.add_argument('--only', default='candy,toys,pets,florist,barber')
    parser.add_argument('--time', default='2026-12-22T10:00:00Z')
    parser.add_argument('--icons')
    parser.add_argument('--query', default='', help='например &season=winter')
    parser.add_argument('--minute', type=int, help='минута игровых суток, 1290 — вечер')
    parser.add_argument('--street', action='store_true')
    args = parser.parse_args()
    args.out.mkdir(exist_ok=True, parents=True)
    w, h, d = DEVICES[args.device]
    size = dict(width=w, height=h)
    script = TRACK_LOADS + instrument(args.root).replace('window.captureView =', HOOK + '\nwindow.captureView =')
    errors = []
    with ThreadingHTTPServer(('127.0.0.1', 0), partial(QuietServer, directory=str(args.root))) as server, sync_playwright() as pw:
        Thread(target=server.serve_forever, daemon=True).start()
        origin = 'http://127.0.0.1:' + str(server.server_port)
        def respond(route):
            req = route.request
            path = urlsplit(req.url).path
            if not req.url.startswith(origin + '/') or req.method != 'GET' or path.startswith('/api'):
                return route.abort()
            if path == '/walk/walk.js':
                return route.fulfill(content_type='application/javascript', body=script)
            route.continue_()
        browser = pw.chromium.launch(executable_path=shutil.which('chromium') or '/opt/pw-browsers/chromium-1243/chrome-linux64/chrome',
                                     args=['--enable-unsafe-swiftshader', '--disable-background-networking'])
        mobile = args.device != 'pc'
        context = browser.new_context(viewport=size, screen=size, device_scale_factor=d, is_mobile=mobile, has_touch=mobile, service_workers='block')
        context.route('**/*', respond)
        context.route_web_socket('**/*', lambda ws: ws.close())
        page = context.new_page()
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.on('console', lambda m: errors.append(m.text[:400]) if m.type in ('error', 'warning') else None)
        page.on('response', lambda r: errors.append('404 ' + r.url) if r.status == 404 else None)
        page.clock.set_fixed_time(args.time)
        page.add_init_script(SETUP)
        if args.minute:
            page.add_init_script("localStorage['%s']=String(Date.now()-Math.round((%d-435)*(%s)))" % ('riverside.town.started.v1', args.minute, '1500'))
        # Герой с образом из редактора: ему доступна причёска; часы и своё заведение — по ключам.
        page.add_init_script("if(!localStorage['riverside.look'])localStorage['riverside.look']='" + json.dumps({'base': 'resident', 'height': 1.66, 'shape': {}, 'hairStyle': 0, 'hairColor': '#6a4326'}) + "'")
        try:
            page.goto(origin + '/walk/?online=0' + args.query, wait_until='domcontentloaded')
            page.wait_for_function('!!window.trip || document.querySelector("#status button")', timeout=120000)
            assert page.evaluate('!!window.trip'), errors
            (args.out / 'run.json').write_text(json.dumps(run(page, args.out, args), indent=2, ensure_ascii=False))
        finally:
            print('errors', sorted(set(e for e in errors if 'fishing/fish-' not in e)))
            browser.close()
            server.shutdown()


if __name__ == '__main__':
    main()
