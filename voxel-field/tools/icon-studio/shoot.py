"""Фотостудия значков (задача A1): одна команда пересъёмки всего.

Из корня репозитория:
    python3 voxel-field/tools/icon-studio/shoot.py                 # всё
    python3 voxel-field/tools/icon-studio/shoot.py furniture roofs # только эти группы
    python3 voxel-field/tools/icon-studio/shoot.py album --id fir-tree  # одну вещь группы (или несколько через запятую)
    python3 voxel-field/tools/icon-studio/shoot.py --sheet DIR     # ещё листы «все снимки» и «было/стало» в DIR

Что делает: открывает настоящую игру в Chrome без окна (без сети и без базы), подключает
studio.js и снимает каждую вещь её же моделью и фактурой из игры. Снимки ложатся в
voxel-field/walk/icons/<группа>/<id>.webp (256×256), список — в voxel-field/walk/icons/index.json.
Новая вещь в каталоге получает снимок при следующем запуске этой же команды.
Нужно: pip install playwright, google-chrome.
"""
from pathlib import Path
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from playwright.sync_api import sync_playwright
import threading, functools, sys, shutil, base64, json, os

ROOT = Path('voxel-field')
OUT = ROOT / 'walk' / 'icons'
GROUPS = ['furniture', 'sets', 'foundations', 'walls', 'floors', 'wallpaper', 'roofs', 'roof-shapes', 'cars', 'machines', 'flowers', 'borders', 'garden', 'rooms', 'sitework', 'interiors', 'food', 'farm', 'wild', 'park', 'album']

args = sys.argv[1:]
sheet_dir = None
if '--sheet' in args:
    i = args.index('--sheet'); sheet_dir = Path(args[i + 1]); del args[i:i + 2]
only = [a for a in args if a in GROUPS] or GROUPS


class H(SimpleHTTPRequestHandler):
    def log_message(self, *a): pass


srv = ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(H, directory=str(ROOT)))
threading.Thread(target=srv.serve_forever, daemon=True).start()
origin = 'http://127.0.0.1:' + str(srv.server_port)
errors = []


def inspect(r):
    # Как в garage-thumbs.py: открываем студии доступ к сцене игры, файл в репозитории не меняется.
    t = (ROOT / 'walk' / 'walk.js').read_text()
    a = '        requestAnimationFrame(frame);\n    }\n    // Build the video card'
    assert t.count(a) == 1, 'walk.js изменился: поправь якорь в shoot.py'
    t = t.replace(a, 'window.g??={scene,camera,renderer,earth,resident,furniture,autos,get city(){return city},get farm(){return typeof farm!=="undefined"?farm:null},step:(dt=1/30)=>frame(last+dt*1000)};\n    }\n    // Build the video card')
    r.fulfill(content_type='text/javascript', body=t)


# Список вещей каждой группы и как их собрать. Всё берётся из кода игры, ничего не повторяется руками.
SUBJECTS = r"""
async (group)=>{
  const T=THREE,S=iconStudio,sc=g.scene;
  const named=n=>{const o=sc.getObjectByName(n);if(!o)throw new Error('нет '+n);return Array.isArray(o.material)?o.material[0]:o.material;};
  // «Белые» обои в фото тёмные — игра поднимает их так же (decorLights в decor-data.js).
  const cover=(id,kind)=>{const m=new T.MeshLambertMaterial({map:decorTexture(T,id,kind),...decorSurface(T,id,kind),vertexColors:true});
      if(kind==='wall')m.color.copy(decorLight(T,id));return m;};
  const L=[];
  if(group==='sets')for(const set of furnitureShop.roomSets){
      const items=set.parts.map(([id,x,z,q=0,y=0])=>({id,x,z,r:q*Math.PI/2,y}));
      L.push({id:set.id,name:set.name,make:()=>iconScenes.interior(items,set)});
  }
  if(group==='furniture')for(const it of furnitureShop.catalog)
      L.push({id:it.id,name:it.name,old:it.thumb||'walk/furniture/thumbs/'+it.id+'.jpg',make:async()=>{const o=await furnitureShop.preview(it.id);
          if(it.id.startsWith('stair_')&&o)o.userData.turn=Math.PI*.86;return o;}});   // лестница — ступенями к зрителю, а не изнанкой
  if(group==='foundations')for(const [id,f] of Object.entries(foundationMaterials))
      L.push({id,name:f.title,old:'walk/models/foundation-'+id+'-icon.webp',make:async()=>S.block(named('foundation-'+id),f.scale)});
  if(group==='walls')for(const [tool,id] of Object.entries(wallTools))if(id)
      L.push({id,name:tool,old:'walk/models/foundation-'+id+'.'+foundationMaterials[id].extension,make:async()=>iconScenes.corner(named('wall-'+id),foundationMaterials[id].scale)});
  if(group==='floors')for(const [id,name] of Object.entries(floorMaterials)){
      const d=id.startsWith('floor-')?id.slice(6):null;
      L.push({id,name,old:d?'walk/decor/thumb-'+d+'.jpg':'walk/models/'+id+'.jpg',
          make:async()=>d?S.floor(cover(d,'floor'),1/decorFloors[d].size):S.floor(named('foundation-'+id),1)});
  }
  if(group==='wallpaper')for(const [id,w] of Object.entries(decorWalls))
      L.push({id,name:w.name,old:w.pattern?null:'walk/decor/thumb-'+id+'.jpg',make:async()=>S.wall(cover(id,'wall'),1/w.size)});
  if(group==='roofs')for(const [id,name] of Object.entries(walkRoofs.colors))
      L.push({id,name,old:null,make:async()=>S.roof(walkRoofs.swatch(id))});
  if(group==='roof-shapes'){
      // B7: домик с каждой формой крыши (и без крыши) — для окна крыши
      const names={none:'Без крыши',hip:'Общая',gable:'Двускатная',flat:'Плоская'};
      for(const id of ['none',...walkRoofs.styles])L.push({id,name:names[id]||id,old:null,make:async()=>walkRoofs.model(id)});
  }
  if(group==='cars'){
      const seen=new Set();
      for(const c of g.city.cars){if(seen.has(c.model))continue;seen.add(c.model);
          L.push({id:c.model,name:c.model,old:'walk/garage-thumbs/'+c.model+'/base.webp',car:c,make:async()=>{
              c.rig??=carRig(T,c);for(const w of c.rig.wheels){w.pivot.position.y=w.hub;w.pivot.rotation.set(0,0,0);}
              c.mesh.userData.turn=carSpec(c).flip?Math.PI:0;return c.mesh;}});}
  }
  // Еда пекарни и кафе (venue-kitchen.js): окно «купить / помочь».
  if(group==='food')for(const id of VenueKitchen.icons)
      L.push({id,name:id,old:null,make:async()=>VenueKitchen.food(T,id,true)});
  if(group==='machines'){
      const found={};sc.traverse(o=>{const k=o.userData?.vehicle;if(k&&!found[k])found[k]=o;});
      if(!found.tipper&&typeof createTipper==='function')found.tipper=createTipper(T);
      for(const [id,o] of Object.entries(found))L.push({id,name:id,old:null,make:async()=>o});
      // T5: лопата-отвал для трактора (blade.js) — для окна «Сельхозтехники» и «Транспорта».
      const blade=sc.getObjectByName('tractor-blade');
      if(blade)L.push({id:'blade',name:'blade',old:'ui/toys/blade.webp',make:async()=>{const b=blade.clone(true);b.visible=true;b.position.set(0,0,0);b.rotation.set(0,0,0);return b;}});
  }
  if(group==='flowers'){
      // Клумба в одну клетку (четыре растения) рядом с жителем: игра сама сажает цветы (cottage-garden.js), студия
      // забирает только что появившиеся растения и кладёт их на кусочек земли той же фактуры.
      const soilMap=new T.TextureLoader().load('models/ground-soil.webp');soilMap.colorSpace=T.SRGBColorSpace;
      soilMap.wrapS=soilMap.wrapT=T.RepeatWrapping;
      const soil=new T.MeshLambertMaterial({map:soilMap,color:0xc4b096});
      const names={meadow:'Луговые цветы',rose:'Розы',lavender:'Лаванда',tulip:'Тюльпаны',narcissus:'Нарциссы',anemone:'Анемоны',ranunculus:'Ранункулюсы'};
      const pools=()=>{const L2=[];sc.traverse(o=>{if(o.isInstancedMesh)L2.push(o)});return L2;};
      const seen=()=>{const m=new Map(),e=new T.Matrix4();for(const o of pools()){const s=new Set();for(let i=0;i<o.count;i++){o.getMatrixAt(i,e);s.add(e.elements.map(v=>v.toFixed(3)).join())}m.set(o,s);}return m;};
      for(const [id,name] of Object.entries(names))L.push({id,name,old:null,make:async()=>{
          const r=g.resident.position,x0=Math.round(r.x)+3,z0=Math.round(r.z)+3,cells=[];
          const before=seen();
          for(const [dx,dz] of [[0,0]]){const c={x:x0+dx,z:z0+dz,type:'flowers',flowers:id,edged:false,paid:true};
              g.earth.landscape.set(c.x+','+c.z,c);cells.push(c);}
          g.earth.touch();
          // Тюльпаны и другие «настоящие» цветы грузят свою модель — ждём, пока она появится.
          let out=null;
          for(let k=0;k<80&&!out;k++){
              g.step(1/30);await new Promise(r=>setTimeout(r,50));
              const grp=new T.Group(),e=new T.Matrix4(),p=new T.Vector3();
              for(const o of pools()){const old=before.get(o)||new Set();
                  if(!o.geometry.attributes.position)continue;
                  for(let i=0;i<o.count;i++){o.getMatrixAt(i,e);if(old.has(e.elements.map(v=>v.toFixed(3)).join()))continue;
                      p.setFromMatrixPosition(e);if(Math.abs(p.x-x0)>.7||Math.abs(p.z-z0)>.7)continue;
                      const m=new T.InstancedMesh(o.geometry,o.material,1);m.setMatrixAt(0,e);m.userData.at=e.clone();
                      grp.add(m);}}
              if(grp.children.length>=2)out=grp;
          }
          for(const c of cells)g.earth.landscape.delete(c.x+','+c.z);
          g.earth.touch();g.step(1/30);
          if(!out)return null;
          // Растения стоят на высоте земли мира — опускаем их на кусочек земли студии.
          for(const m of out.children){m.computeBoundingBox();m.computeBoundingSphere();}
          const box=new T.Box3().setFromObject(out),base=new T.Group();
          const lift=new T.Matrix4().makeTranslation(-x0,-box.min.y+.02,-z0);
          for(const m of out.children){const at=m.userData.at.clone();at.elements[13]=box.min.y-.02;m.setMatrixAt(0,lift.clone().multiply(at));m.instanceMatrix.needsUpdate=true;m.computeBoundingBox();m.computeBoundingSphere();}
          const pb=new T.Box3().setFromObject(out),pc=pb.getCenter(new T.Vector3()),ps=pb.getSize(new T.Vector3());
          const bed=new T.Mesh(new T.BoxGeometry(ps.x*.9,.05,ps.z*.9),soil);bed.position.set(pc.x,-.01,pc.z);bed.receiveShadow=true;
          base.add(bed,out);base.userData.view='plant';return base;
      }});
  }
  if(group==='borders'){
      // Бордюры клумб: клетка роз с каждым бордюром. Сетки камня и дерева берём прямо из мира.
      const soilMap=new T.TextureLoader().load('models/ground-soil.webp');soilMap.colorSpace=T.SRGBColorSpace;
      const soil=new T.MeshLambertMaterial({map:soilMap,color:0xc4b096});
      const names={edge:'Камень',cutEdge:'Тёсаный камень',logEdge:'Бревенчатый',boardEdge:'Дощатый',wovenEdge:'Плетёный'};
      for(const [id,name] of Object.entries(names))L.push({id,name,old:'walk/models/yard-'+id+'.webp',make:async()=>{
          const r=g.resident.position,x0=Math.round(r.x)+3,z0=Math.round(r.z)+3,saved=[...g.earth.landscape];
          g.earth.landscape.clear();
          g.earth.landscape.set(x0+','+z0,{x:x0,z:z0,type:'flowers',flowers:'meadow',edged:true,border:id,paid:true});g.earth.touch();
          const out=new T.Group();
          for(let k=0;k<60;k++){g.step(1/30);await new Promise(r=>setTimeout(r,50));if(k>1&&sc.getObjectByName('bed-meadow-leaf').geometry.index)break;}
          for(const n of ['bed-edge-rock','bed-edge-path-planks']){const o=sc.getObjectByName(n);if(!o.visible)continue;
              const m=new T.Mesh(o.geometry.clone(),o.material);m.castShadow=m.receiveShadow=true;out.add(m);}
          const box=new T.Box3().setFromObject(out),y=box.max.y;
          for(const n of ['bed-meadow-leaf','bed-meadow-petal']){const o=sc.getObjectByName(n),m=new T.InstancedMesh(o.geometry,o.material,1),e=new T.Matrix4();
              o.getMatrixAt(0,e);m.setMatrixAt(0,e.multiply(new T.Matrix4().makeScale(.8,.72,.8)));out.add(m);}
          g.earth.landscape.clear();for(const [k,c] of saved)g.earth.landscape.set(k,c);g.earth.touch();
          out.position.set(-x0,-box.min.y,-z0);
          const base=new T.Group(),bed=new T.Mesh(new T.BoxGeometry(.9,.06,.9),soil);bed.position.y=.03;base.add(bed,out);
          base.userData.view='plant';return base;
      }});
  }
  if(group==='garden'){
      // «Собрать»: та же корзинка (Poly Haven wicker_basket_01), что игра ставит над спелой грядкой.
      L.push({id:'harvest',name:'Собрать',old:'walk/models/harvest-carrot.png',make:async()=>(await new T.GLTFLoader().loadAsync('garden/basket.glb')).scene});
      // «Вскопать»: две свежие грядки рядом с жителем, снятые прямо в мире.
      L.push({id:'dug',name:'Вскопать',old:'ui/toys/spade.webp',make:async()=>{
          const r=g.resident.position,x0=Math.round(r.x)+5,z0=Math.round(r.z)+6,keys=[];
          for(const [dx,dz] of [[0,0],[1,0],[0,1],[1,1]]){const bed={x:x0+dx,z:z0+dz,crop:null,planted:0,spade:[]};
              bed.relief=makeSoilField(bed,1,0);const k=bed.x+','+bed.z;g.earth.beds.set(k,bed);keys.push(k);}
          g.earth.touch();for(let k=0;k<30;k++){g.step(1/30);await new Promise(r=>setTimeout(r,30));}
          const o=new T.Object3D();o.userData.sceneAt={x:x0+.5,y:r.y,z:z0+.5,r:1.5};
          o.userData.cleanup=()=>{for(const k of keys)g.earth.beds.delete(k);g.earth.touch();g.step(1/30);};
          return o;}});
  }
  // Ферма (farm.js): курятник, два забора, калитка, курица — те же модели, что ставит игра.
  if(group==='farm'){
      const P=g.farm.props;
      const run=(id,n)=>{const {geometry,material}=P.fence(id),G=new T.Group();geometry.computeBoundingBox();
          const b=geometry.boundingBox,w=Math.max(b.max.x-b.min.x,.5);
          for(let k=0;k<n;k++){const m=new T.Mesh(geometry,material);m.position.x=(k-(n-1)/2)*w;G.add(m);}return G;};
      L.push({id:'coop',name:'Курятник',old:null,make:async()=>P.coop()});
      L.push({id:'fence-wood',name:'Забор',old:null,make:async()=>run('wood',3)});
      L.push({id:'fence-rustic',name:'Жердевой забор',old:null,make:async()=>run('rustic',3)});
      L.push({id:'gate',name:'Калитка',old:null,make:async()=>run('gate',1)});
      L.push({id:'fence-remove',name:'Убрать забор',old:null,cross:1,make:async()=>run('wood',2)});
      L.push({id:'hen',name:'Курица',old:null,make:async()=>{const h=P.hen(0);for(let k=0;k<40&&!h.children.length;k++)await new Promise(r=>setTimeout(r,50));return h;}});
  }
  // Лес (mushrooms.js): грибы той же модели и фактуры; мухомор ещё и перечёркнутый — «не трогать».
  if(group==='park')for(const id of iconPark.ids)L.push({id,name:id,old:null,make:()=>iconPark.make(id)});
  if(group==='wild'){
      const shroom=k=>{const m=new T.Mesh(mushroomGeometry(T,k),mushroomMaterial(T,k));m.scale.setScalar(mushroomKinds[k].size);return m;};
      for(const k of ['porcini','amanita'])L.push({id:k,name:mushroomKinds[k].name,old:'walk/models/harvest-'+(k==='amanita'?'porcini':k)+'.png',make:async()=>shroom(k)});
      L.push({id:'amanita-no',name:'Мухомор не трогать',old:null,cross:1,make:async()=>shroom('amanita')});
  }
  // Альбом находок (album.js): звери и птицы — те же модели, что ходят по лесу и двору.
  if(group==='album'){
      // Нарядная ёлка зимнего праздника (winter-fest.js).
      L.push({id:'fir-tree',name:'Ёлка',old:null,make:async()=>{const t=createFestTree(T,walkSpruce,{more:1.2});for(let s=1;s<=5;s++)t.part(s);
          const box=new T.Group();box.add(t.group);t.group.children[0].position.y=-3*.6;t.group.traverse(o=>{if(o.isPoints)o.visible=false;});box.userData.view='low';box.userData.clear=true;return box;}});
      const names={horse:'Лошадь',deer:'Косуля',stag:'Олень',fox:'Лиса',husky:'Хаски',wolf:'Волк',bear:'Медведь'};
      for(const id of Object.keys(names))L.push({id,name:names[id],old:null,make:async()=>{
          const a=walkWildlife.animals.find(a=>a.type===id),a0=Date.now();
          while(!a.actor&&Date.now()-a0<60000){g.step(1/30);await new Promise(r=>setTimeout(r,200));}
          if(!a.actor)return null;
          a.actor.play('idle',24,.02);const o=a.actor.body;o.traverse(n=>{if(n.name.startsWith('tack_'))n.visible=false;});o.userData.view='beast';o.userData.turn=Math.PI-.55;return o;}});
      const birds={sparrow:'Воробей',pigeon:'Голубь',crow:'Ворона',starling:'Скворец',duck:'Утка',drake:'Селезень'};
      for(const id of Object.keys(birds))L.push({id,name:birds[id],old:null,make:async()=>{
          const geo=makeBirdGeometry(id,false),n=geo.attributes.position.count;
          geo.setAttribute('pose',new T.BufferAttribute(new Float32Array(n*4),4));
          const G=new T.Group();G.add(new T.Mesh(geo,makeBirdMaterial(id,geo)));G.userData.view='bird';G.userData.turn=-.35;return G;}});
  }
  // B1: виды комнат — маленькие домики из настоящих фундамента, стен, пола и досок игры.
  const Z=iconScenes;
  if(group==='rooms')for(const [id,make,cross] of [['roomFoundation',()=>Z.foundation()],['room',()=>Z.room()],['blueprint',()=>Z.blueprint()],
      ['terrace',()=>Z.terrace()],['garage',()=>Z.garage()],['cellar',()=>Z.cellar()],['balcony',()=>Z.balcony()],['upstairs',()=>Z.upstairs()],['projects',()=>Z.projects()],
      ['removeRoom',()=>Z.room(),1]])L.push({id,name:id,old:null,cross,make:async()=>make()});
  // B8: участок и снос — картинка результата.
  if(group==='sitework')for(const [id,make,cross] of [['level-land',()=>Z.levelLand()],['clear',()=>Z.clearCell()],['unedge',()=>Z.edgeBed(),1],
      ['removeWall',()=>Z.corner(named('wall-brick'),foundationMaterials.brick.scale),1],['yard',()=>Z.fencedYard()]])L.push({id,name:id,old:null,cross,make:async()=>make()});
  // C1: разделы мебели — уголок комнаты с её вещами.
  if(group==='interiors')for(const [id,items,opt] of [
      ['living',[{id:'Sofa_01',x:.1,z:-.75},{id:'ArmChair_01',x:-1.05,z:.35,r:Math.PI/2},{id:'CoffeeTable_01',x:.1,z:.35}],{}],
      ['bedroom',[{id:'GothicBed_01',x:.1,z:-.2},{id:'ClassicNightstand_01',x:-1.35,z:-.95}],{wall:'blue_plaster_wall'}],
      ['kitchen',[{id:'electric_stove',x:-.4,z:-1},{id:'fridge_retro',x:-1.3,z:-.95},{id:'kitchen_sink',x:.5,z:-1},{id:'round_wooden_table_01',x:.4,z:.45}],{wall:'white_stucco',floor:'marble-4'}],
      ['bath',[{id:'bath_tub',x:.5,z:-.85},{id:'bath_toilet',x:-1.3,z:-.2,r:Math.PI/2},{id:'bath_basin',x:-.6,z:-1.05}],{wall:'interior_tiles',floor:'marble-4'}],
      ['hall',[{id:'hall_coat_stand',x:-1.3,z:-.95},{id:'hall_shoe_cabinet',x:-.2,z:-1.05},{id:'painted_wooden_bench',x:.9,z:-1},{id:'hall_doormat',x:.1,z:.3}],{wall:'beige_wall_001'}],
      ['garage',[{id:'car_lift',x:.3,z:-.2},{id:'tool_cart',x:-1.3,z:-.9},{id:'steel_frame_shelves_02',x:-1.45,z:.4,r:Math.PI/2}],{wall:'brick_wall_003',floor:'floor_tiles_02'}],
  ])L.push({id,name:id,old:null,make:async()=>Z.interior(items,opt)});
  return L;
}
"""

# Подождать, пока у вещи загрузятся все картинки, иначе снимок выйдет серым.
READY = r"""
async (obj)=>{
  const maps=[];obj.traverse(o=>{if(!o.isMesh)return;for(const m of [].concat(o.material))for(const k of ['map','normalMap','roughnessMap','aoMap'])if(m?.[k])maps.push(m[k]);});
  for(let i=0;i<200;i++){
    if(maps.every(t=>{const im=t.image;return im&&im.width>0&&im.complete!==false}))return true;
    await new Promise(r=>setTimeout(r,50));
  }
  return false;
}
"""

with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path=shutil.which('google-chrome') or os.environ.get('CHROME'), args=['--enable-unsafe-swiftshader', '--use-angle=swiftshader'])
    ctx = b.new_context(viewport={'width': 1280, 'height': 800}, device_scale_factor=1, service_workers='block')
    # Только свои файлы: ни базы, ни сети.
    ctx.route('**/*', lambda r: r.continue_() if r.request.url.startswith(origin + '/') and '/api/' not in r.request.url else r.abort())
    ctx.route('**/walk/walk.js*', inspect)
    ctx.route_web_socket('**/*', lambda ws: ws.close())
    p = ctx.new_page(); ev = p.evaluate; p.set_default_timeout(180000)
    p.on('pageerror', lambda e: errors.append(str(e.stack)[:400]))
    p.add_init_script("""{localStorage.setItem('riverside.nick','Icon QA');localStorage.setItem('riverside.resident','resident');
      localStorage.setItem('riverside.hero.chosen','1');localStorage.setItem('riverside.walk.homeplot.v1','{"mine":["home-2-0"],"home":"home-2-0"}');
      localStorage.setItem('riverside.graphics.v1','high');}""")
    p.goto(origin + '/walk/?online=0', wait_until='commit')
    p.wait_for_function('()=>window.g&&g.city&&globalThis.furnitureShop?.catalog?.length&&globalThis.walkRoofs', timeout=600000)

    def frames(n): ev('(n)=>{for(let i=0;i<n;i++)g.step(1/30)}', n)

    if 'cars' in only:
        # Машины города появляются, когда житель рядом: проходим по двум местам, как студия гаража.
        for spot in ((108, 24), (-22.6, -3)):
            ev('([x,z])=>g.resident.position.set(x,g.resident.position.y,z)', list(spot))
            for i in range(40):
                frames(5)
                if ev('()=>g.city.cars.length>=3'): break
    p.wait_for_timeout(3000); frames(5)
    p.add_script_tag(path=str(ROOT / 'tools' / 'icon-studio' / 'studio.js'))
    p.add_script_tag(path=str(ROOT / 'tools' / 'icon-studio' / 'scenes.js'))
    p.add_script_tag(path=str(ROOT / 'tools' / 'icon-studio' / 'park.js'))
    ev('()=>{window.__icons=[]}')
    index = json.loads((OUT / 'index.json').read_text()) if (OUT / 'index.json').exists() else {}
    for group in only:
        n = ev(f'async()=>{{window.__L=await ({SUBJECTS})({json.dumps(group)});return __L.length}}')
        d = OUT / group; d.mkdir(parents=True, exist_ok=True)
        if group == 'furniture' and '--missing' in args:
            index.setdefault(group, {})
            n = ev('()=>{const have='+json.dumps(list(index.get(group,{})))+'; __L=__L.filter(x=>!have.includes(x.id));return __L.length}')
        elif '--id' in args:   # переснять одну вещь группы, остальные снимки не трогать
            n = ev('(ids)=>{__L=__L.filter(x=>ids.includes(x.id));return __L.length}', args[args.index('--id') + 1].split(','))
        else:
            index[group] = {}
        for i in range(n):
            data = ev("""async(i)=>{
                const s=__L[i];let o;
                try{o=await s.make();}catch(e){return {id:s.id,err:String(e)}}
                if(!o)return {id:s.id,err:'нет модели'};
                await (""" + READY + """)(o);
                const turn=o.userData.turn??0,q=o.quaternion.clone();o.quaternion.setFromAxisAngle(new THREE.Vector3(0,1,0),turn);
                const keep=o.position.clone();
                let url=o.userData.sceneAt?iconStudio.sceneShot(o.userData.sceneAt):iconStudio.shot(o);
                o.userData.cleanup?.();
                if(s.cross)url=await iconScenes.cross(url);
                o.quaternion.copy(q);o.position.copy(keep);
                __icons.push({label:s.name,url,old:s.old});
                // Светлота середины снимка (0…1): меню ставит полы и обои от светлого к тёмному (B6).
                const im=new Image();im.src=url;await im.decode();const c=document.createElement('canvas');c.width=c.height=32;
                const x=c.getContext('2d');x.drawImage(im,64,64,128,128,0,0,32,32);const px=x.getImageData(0,0,32,32).data;let sum=0;
                for(let k=0;k<px.length;k+=4)sum+=.2126*px[k]+.7152*px[k+1]+.0722*px[k+2];
                return {id:s.id,name:s.name,old:s.old,url,lum:Math.round(sum/(px.length/4)/255*1000)/1000};
            }""", i)
            if data.get('err'):
                print('  пропуск', group, data['id'], data['err'], flush=True); continue
            (d / (data['id'] + '.webp')).write_bytes(base64.b64decode(data['url'].split(',', 1)[1]))
            index[group][data['id']] = {'name': data['name'], 'file': f'icons/{group}/{data["id"]}.webp', 'lum': data['lum']}
        print(group, len(index[group]), 'снимков', flush=True)
    (OUT / 'index.json').write_text(json.dumps(index, ensure_ascii=False, indent=1) + '\n')
    if 'wild' in only:
        sys.path.insert(0, str(Path(__file__).resolve().parent))
        import compose; compose.compose()
    if sheet_dir:
        sheet_dir.mkdir(parents=True, exist_ok=True)
        url = ev('async()=>iconStudio.sheet(__icons,14,128)')
        (sheet_dir / 'все-значки.png').write_bytes(base64.b64decode(url.split(',', 1)[1]))
        # «Было / стало»: старая картинка кнопки рядом с новым снимком.
        url = ev("""async()=>{
            const L=__icons.filter(s=>s.old),cell=128,c=document.createElement('canvas');const cols=6;
            c.width=cols*cell*2+cols*8;c.height=Math.ceil(L.length/cols)*(cell+18);
            const x=c.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,c.width,c.height);x.font='10px system-ui';x.fillStyle='#333';x.textAlign='center';
            for(let i=0;i<L.length;i++){
              const cx=(i%cols)*(cell*2+8),cy=Math.floor(i/cols)*(cell+18);
              for(const [k,src] of [[0,'../'+L[i].old],[1,L[i].url]]){
                const im=new Image();im.src=src;try{await im.decode();x.drawImage(im,cx+k*cell+2,cy+2,cell-4,cell-4);}catch{x.fillText('нет',cx+k*cell+cell/2,cy+cell/2);}
              }
              x.fillText(String(L[i].label).slice(0,30),cx+cell,cy+cell+11);
            }
            return c.toDataURL('image/png');}""")
        (sheet_dir / 'было-стало.png').write_bytes(base64.b64decode(url.split(',', 1)[1]))
    print('ERRORS', errors[:5])
    b.close()
