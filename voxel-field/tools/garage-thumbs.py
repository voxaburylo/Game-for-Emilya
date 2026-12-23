"""Снимки для окна гаража. Из корня репо: python3 voxel-field/tools/garage-thumbs.py voxel-field/walk/garage-thumbs [модели...]
Для нових деталей додайте --style після шляху; --only=spoke,wing знімає лише ці групи.
Снимает каждую модель машины, что есть в городе (новая машина попадёт сама), и технику: farm-tractor, farm-jcb, farm-tipper.
Список снимков каждой модели пишется в garage-thumbs/index.json — по нему тест tests/garage-thumbs.test.js
проверяет, что у каждой машины есть все картинки окна гаража."""
from pathlib import Path
from http.server import SimpleHTTPRequestHandler,ThreadingHTTPServer
from playwright.sync_api import sync_playwright
import threading,functools,sys,shutil,base64,json
class H(SimpleHTTPRequestHandler):
    def log_message(self,*a):pass
out=Path(sys.argv[1]);out.mkdir(parents=True,exist_ok=True)
only=sys.argv[2:]
srv=ThreadingHTTPServer(('127.0.0.1',0),functools.partial(H,directory='voxel-field'))
threading.Thread(target=srv.serve_forever,daemon=True).start()
origin='http://127.0.0.1:'+str(srv.server_port)
errors=[]
def inspect(r):
    t=Path('voxel-field/walk/walk.js').read_text()
    a='        requestAnimationFrame(frame);\n    }\n    // Build the video card'
    assert t.count(a)==1
    t=t.replace(a,'window.g??={scene,camera,renderer,earth,resident,furniture,autos,tractor,get city(){return city},step:(dt=1/30)=>frame(last+dt*1000),render:()=>renderer.render(scene,camera)};\n    }\n    // Build the video card')
    r.fulfill(content_type='text/javascript',body=t)
paints=[0xf2f2ee,0x1d1f22,0x9aa2a8,0xc0221d,0xe0702a,0xf2c230,0x2f8a3c,0x2c5fb5,0x7cc6e6,0x7a3aa0,0xe86aa8,0x5a3a22]
rims=[0xb8b8b8,0x151515,0xd4a636,0xb3261e,0x2b5fb3,0xf0f0f0]
neons=[0x2fa4ff,0xff3fb4,0x3dff6a,0xff8c1a,0xb05cff]
def shots():
    S=[('base',{},'front34',{})]
    S+=[(f'paint-{p:06x}',{'paint':p},'front34',{}) for p in paints]
    S+=[(f'rim-{i}',({'rim':c} if i else {}),'wheel',{}) for i,c in enumerate(rims)]
    S+=[(f'tyre-{n}',({'tyre':n} if n else {}),'wheel',{}) for n in range(3)]
    S+=[(f'race-{n}',{'race':n},'wheel',{}) for n in (1,2)]
    S+=[(f'brake-{n}',({'brake':n} if n else {}),'wheel',{}) for n in range(3)]
    S+=[(f'engine-{n}',{},'rear34',{'engine':n}) for n in range(4)]
    S+=[(f'lift-{n}',({'lift':n} if n else {}),'side',{}) for n in (-1,0,1)]
    S+=[(f'drive-{n}',{},'top',{'drive':n}) for n in range(3)]
    S+=[(f'kit-{k}',{k:True},'rear34' if k in ('rear',) else 'front34',{}) for k in ['bull','winch','rack','snork','flares','sliders','rear']]
    S+=[('neon-0',{},'low',{'back':'dark'})]+[(f'neon-{c:06x}',{'neon':c},'low',{'back':'dark'}) for c in neons]
    S+=[('wing-0',{},'rear34',{}),('wing-1',{'wing':True},'rear34',{})]
    S+=[(f'set-{k}',{'set':k,'num':7},'front34',{'floor':k,'back':k}) for k in ('mud','ring','drift')]
    S+=[(f'num-{n}',({'num':n} if n else {}),'door',{}) for n in range(10)]
    return S
# Трактор, погрузчик и самосвал (вкладки garage.js farmTabs/farmKits): цвет, шины, мигалка, фары, балласт.
farmKits={'tractor':['beacon','lamps','ballast'],'jcb':['beacon','lamps'],'tipper':['beacon','lamps']}
def farm_shots(k):
    S=[('base',{},'front34',{})]
    S+=[(f'paint-{p:06x}',{'paint':p},'front34',{}) for p in paints]
    S+=[(f'tyre-{n}',({'tyre':n} if n else {}),'rear34',{}) for n in range(3)]
    S+=[(f'kit-{x}',{x:True},'front34',{}) for x in farmKits[k]]
    return S
# Студии нужна «машина» техники такая же, как у garage.js (farmProxy): farm, key, mesh, x/z/rot.
FARM="""(k)=>{const tr=g.tractor;let mesh=tr.objects[k];
  if(!mesh&&k==='tipper'){window.__tipper??=createTipper(THREE);g.scene.add(__tipper);mesh=__tipper;}
  if(!mesh)return null;
  return {farm:k,key:'farm-'+k,model:'farm-'+k,mesh,impact:0,x:mesh.position.x,z:mesh.position.z,rot:0,hd:2,hw:1,v:0};}"""

# --style loads the actual car GLBs in isolation, without starting the world.
# It can update only the workshop section of an existing thumbnail index.
def styles(p,ev,groups):
    scripts='three.min gltf-loader vendor/ktx2-loader.min vendor/decal-geometry car-physics vehicle-finish street-cars net-cars garage race-garage'
    scripts+=' car-style'
    html='<meta charset=utf-8><script>var furnitureKinds={wallBack:[],tabletop:[],ceiling:[]},furnitureSpecial={};</script>'+''.join('<script src="'+s+'.js"></script>' for s in scripts.split())
    p.route('**/studio.html',lambda r:r.fulfill(body=html,content_type='text/html'))
    p.goto(origin+'/walk/studio.html')
    ev("""async()=>{
        const scene=new THREE.Scene(),renderer=new THREE.WebGLRenderer({antialias:true,preserveDrawingBuffer:true});
        renderer.setSize(640,448);renderer.setPixelRatio(2);renderer.shadowMap.enabled=true;renderer.shadowMap.autoUpdate=false;
        const earth={walls:new Map(),family:{cars:{},coins:2000},pay(n){this.family.coins-=n;return true},save(){}};
        const cars=[];
        window.g={renderer,scene,earth,city:{cars}};
        window.carGarage=createCarGarage(THREE,{scene,earth,furniture:{items:[]},ground:()=>0});
        for(const model of netCarModels){
            const {scene:mesh}=await new THREE.GLTFLoader().loadAsync('city/cars/'+model+'.glb');
            const [hw,hd]=netCarSize[model],c={mesh,model,hw,hd,key:model,x:0,z:0,rot:0,v:0};
            scene.add(mesh);cars.push(c);earth.family.cars[model]={hp:100};carGarage.dress(c);
        }
        await Promise.all(cars.flatMap(c=>c.look.body.map(u=>u.mask?.image?.decode?.())));
        await new Promise(ok=>requestAnimationFrame(ok));
    }""")
    p.add_script_tag(path='voxel-field/tools/garage-thumbs-studio.js')
    views={'spoke':'rim','airfoil':'tail','nose':'nose','valance':'exhaust','hood':'hood',
           'pipes':'exhaust','lens':'lamp','tint':'glass','mats':'mats','covers':'covers','decal':'flank','wing':'rear34'}
    shots=ev("""()=>[
        ...Object.entries(CarStyle.labels).flatMap(([key,items])=>items.map((_,i)=>[key,i+1,{[key]:i+1}])),
        ...CarStyle.packs.map((r,i)=>['pack',i+1,r]),['wing',1,{wing:true}],['set','ring',{set:'ring',num:7}]
    ]""")
    # These two belong to other tabs, but wear a spoiler from the same file: they are shot only when asked for.
    shots=[s for s in shots if (s[0] in groups if groups else s[0] not in ('wing','set'))]
    index_path=out/'index.json'
    index=json.loads(index_path.read_text()) if index_path.exists() else {}
    if 'base' in groups:shots.append(['base',0,{}])
    for model in dict.fromkeys(ev('g.city.cars.map(c=>c.model)')):
        if only and model not in only:continue
        folder=out/model
        folder.mkdir(exist_ok=True)
        ids=[]
        for key,i,parts in shots:
            sid='base' if key=='base' else f'{key}-{i}'
            if key in ('finish','second','decal'):parts['paint']=0x2c5fb5
            if key=='spoke':parts['rim']=0xd4a636
            data=ev("""async([m,parts,view])=>{
                const c=g.city.cars.find(c=>c.model===m),{set,...rest}=parts,r=g.earth.family.cars[m]={hp:100,...rest};
                if(set)raceGarage.plan(r,c,set,carGarage.prices).apply(r);
                carGarage.dress(c);
                await CarStyle.ready();   // the parts come from one GLB, loaded on first use
                const image=studio.shot(c,view,set?{floor:set,back:set}:{});
                if(g.renderer.getContext().getError())throw Error(m+' '+view);
                return image;
            }""",[model,parts,views.get(key,'front34')])
            (folder/(sid+'.webp')).write_bytes(base64.b64decode(data.split(',')[1]))
            ids.append(sid)
        index[model]=list(dict.fromkeys(index.get(model,[])+ids))
        print(model,len(ids),flush=True)
    if errors:raise RuntimeError(errors[:3])
    index_path.write_text(json.dumps(dict(sorted(index.items())),ensure_ascii=False,indent=1)+'\n')

with sync_playwright() as pw:
    b=pw.chromium.launch(executable_path=shutil.which('google-chrome') or shutil.which('chromium'),args=['--enable-unsafe-swiftshader','--use-angle=swiftshader'])
    ctx=b.new_context(viewport={'width':1280,'height':800},device_scale_factor=1,service_workers='block')
    ctx.route('**/*',lambda r:r.continue_() if r.request.url.startswith(origin+'/') and '/api/' not in r.request.url else r.abort())
    ctx.route('**/walk/walk.js*',inspect)
    ctx.route_web_socket('**/*',lambda ws:ws.close())
    p=ctx.new_page();ev=p.evaluate;p.set_default_timeout(180000)
    p.on('pageerror',lambda e:errors.append(str(e.stack)[:400]))
    p.on('console',lambda msg:errors.append(msg.text[:600]) if msg.type=='error' else None)
    if '--style' in only:
        only.remove('--style')
        groups=[g for a in only if a.startswith('--only=') for g in a[7:].split(',')]
        only=[a for a in only if not a.startswith('--only=')]
        styles(p,ev,groups)
        b.close()
        sys.exit(0)
    p.add_init_script("""{localStorage.setItem('riverside.nick','Thumb QA');localStorage.setItem('riverside.resident','resident');
      localStorage.setItem('riverside.hero.chosen','1');localStorage.setItem('riverside.walk.homeplot.v1','{"mine":["home-2-0"],"home":"home-2-0"}');
      localStorage.setItem('riverside.graphics.v1','high');}""")
    p.goto(origin+'/walk/?online=0',wait_until='commit')
    p.wait_for_function('()=>window.g&&g.city&&globalThis.carGarage',timeout=600000)
    def frames(n):ev('(n)=>{for(let i=0;i<n;i++)g.step(1/30)}',n)
    ev("""()=>{const e=g.earth;e.family.coins=5000;e.family.cars={};g.resident.position.set(108,g.resident.position.y,24);}""")
    for i in range(60):
        frames(5)
        if ev("()=>['urban-west-0','urban-west-2','urban-west-3'].every(k=>g.city.cars.some(c=>c.key===k))"):break
    print('town cars',ev("()=>g.city.cars.map(c=>c.key+':'+c.model).join(' ')"),flush=True)
    ev("()=>g.resident.position.set(-22.6,g.resident.position.y,-3)")
    for i in range(60):
        frames(5)
        if ev("()=>['offroad-0','offroad-1','offroad-2','offroad-3','offroad-4','offroad-5','offroad-6'].every(k=>g.city.cars.some(c=>c.key===k))"):break
    p.wait_for_timeout(3000);frames(5)
    for i in range(60):
        if ev("()=>['tractor','jcb'].every(k=>g.tractor.objects[k]?.userData.ready)"):break
        frames(5);p.wait_for_timeout(500)
    # Каждая модель машины города — по первой машине этой модели (купленные машины игрока — по ключу).
    cars=ev("""()=>{const m={};for(const c of g.city.cars)if(!m[c.model]||/^(urban-west|offroad)/.test(c.key)&&!/^(urban-west|offroad)/.test(m[c.model]))m[c.model]=c.key;return m;}""")
    print('модели',cars,flush=True)
    p.add_script_tag(path='voxel-field/tools/garage-thumbs-studio.js')
    index_path=out/'index.json'
    index=json.loads(index_path.read_text()) if index_path.exists() else {}
    for model,key in cars.items():
        if only and model not in only:continue
        d=out/model;d.mkdir(exist_ok=True)
        for sid,rec,kind,opt in shots():
            data=ev("""([key,rec,kind,opt])=>{
                const c=g.city.cars.find(o=>o.key===key);if(!c)return null;
                let r={x:c.x,z:c.z,rot:c.rot,hp:100};
                if(rec.set){raceGarage.plan(r,c,rec.set,carGarage.prices).apply(r);r.num=rec.num;}else Object.assign(r,rec);
                g.earth.family.cars={[key]:r};
                carGarage.dress(c);
                return studio.shot(c,kind,opt);
            }""",[key,rec,kind,opt])
            if not data:print('no car',model);break
            (d/(sid+'.webp')).write_bytes(base64.b64decode(data.split(',',1)[1]))
        index[model]=list(dict.fromkeys([sid for sid,*_ in shots()]+index.get(model,[])))
        ev("([key])=>{const c=g.city.cars.find(o=>o.key===key);g.earth.family.cars={[key]:{x:c.x,z:c.z,rot:c.rot,hp:100}};carGarage.dress(c);}",[key])
        print(model,'done',flush=True)
    for k in farmKits:
        model='farm-'+k
        if only and model not in only:continue
        d=out/model;d.mkdir(exist_ok=True)
        for sid,rec,kind,opt in farm_shots(k):
            data=ev("""([k,rec,kind,opt,FARM])=>{
                window.__farm??={};const c=__farm[k]??=(0,eval)(FARM)(k);if(!c)return null;
                // свежий вид: старые детали снимаются, ставятся нужные
                g.earth.family.farm={[k]:Object.assign({hp:100},rec)};
                carGarage.dress(c);
                return studio.shot(c,kind,opt);
            }""",[k,rec,kind,opt,FARM])
            if not data:print('нет техники',model);break
            (d/(sid+'.webp')).write_bytes(base64.b64decode(data.split(',',1)[1]))
        else:index[model]=[sid for sid,*_ in farm_shots(k)]
        ev("(k)=>{g.earth.family.farm={};const c=window.__farm?.[k];if(c)carGarage.dress(c);}",k)
        print(model,'done',flush=True)
    index_path.write_text(json.dumps(dict(sorted(index.items())),ensure_ascii=False,indent=1)+'\n')
    print('ERRORS',errors[:5])
    b.close()
