'use strict';
// Уход за огородом прямо в мире (без отдельного экрана).
// Растению нужна вода, без сорняков и жуков; компост даёт +1 к урожаю, цветы рядом
// приводят пчёл (растёт быстрее) и божьих коровок (меньше жуков).
// Над каждым своим огородом висит объёмный значок того, что нужно сейчас:
// лейка, сорняк, жук, корзина, лопата, пакетик семян. Нажал — житель идёт и делает.

// ---------- правила (без three.js, проверяются тестами) ----------
const GardenCare=(()=>{
    const bugHabits=new Set(['bush','rosette','vine']);
    // dt в секундах. env: {wet, bees, ladybirds, online, habit, growth, rnd}
    // Возвращает 'shown', если поменялось то, что видно (сорняк, жук, засохло), 'clock' — только часы роста.
    function step(bed,dt,env){
        if(globalThis.WorldWeather?.winter)return false;
        const rnd=env.rnd||Math.random,mem=env.state||{};
        let shown=false;
        // Сорняки растут на любой вскопанной земле, на пустой — медленнее.
        const weedEvery=bed.crop&&!bed.dead?180:400;
        if((bed.weeds||0)<(env.online?3:2)&&rnd()<dt/weedEvery){bed.weeds=(bed.weeds||0)+1;shown=true;}
        if(!bed.crop||!bed.covered||bed.dead||env.growth>=1){mem.thirst=0;return shown?'shown':'';}
        mem.thirst=env.wet?0:(mem.thirst||0)+dt;
        if(!bed.bugs&&bugHabits.has(env.habit)&&env.growth>.2&&env.growth<.95&&rnd()<dt/(env.ladybirds?900:260)){bed.bugs=true;shown=true;}
        const weeds=bed.weeds||0;
        const rate=(env.wet?1:.4)*(1-.18*weeds)*(bed.bugs?.65:1)*(bed.fed?1.25:1)*(env.bees?1.15:1);
        bed.lag=(bed.lag||0)+dt*1000*(1-rate);
        let h=bed.health??1;
        if(mem.thirst>60)h-=dt/300;
        if(bed.bugs)h-=dt/400;
        if(weeds>=3)h-=dt/600;
        if(env.wet&&!bed.bugs&&weeds<2)h+=dt/150;
        // Пока игрока нет, растение может завянуть, но не засохнуть совсем.
        if(!env.online)h=Math.max(.35,h);
        h=Math.min(1,h);
        const wilted=b=>(b??1)<.6;
        if(wilted(h)!==wilted(bed.health))shown=true;
        if(h>=1)delete bed.health;else bed.health=h;
        if(h<=0){bed.dead=true;delete bed.health;delete bed.bugs;shown=true;}
        return shown?'shown':'clock';
    }
    // Что нужно грядке, по важности. ripe и seed — не беда, а приглашение.
    const order=['harvest','clear','bugs','water','weed','loosen','seed'];
    function needs(bed,growth,wet){
        // Зимой земля спит: остаётся только приглашение собрать спелое.
        if(globalThis.WorldWeather?.winter)return bed.crop&&bed.covered&&!bed.dead&&growth>=1?['harvest']:[];
        const out=[];
        if(bed.dead)out.push('clear');
        else if(bed.crop&&bed.covered&&growth>=1)out.push('harvest');
        if(bed.bugs)out.push('bugs');
        if(bed.crop&&bed.covered&&!bed.dead&&growth<1&&!wet)out.push('water');
        if((bed.weeds||0)>=(bed.crop?1:2))out.push('weed');
        if(!bed.crop&&bed.hard)out.push('loosen');
        if(!bed.crop&&!bed.hard)out.push('seed');
        return out.sort((a,b)=>order.indexOf(a)-order.indexOf(b));
    }
    return {step,needs,order};
})();
if(typeof module!=='undefined')module.exports={GardenCare};
globalThis.GardenCare=GardenCare;

function createGardenCare(THREE,{scene,earth,garden,acts,ground,camera,openCell,message,react,mobile}){
    const owns=b=>!globalThis.landOwns||globalThis.landOwns(b.x,b.z);
    const crops=typeof gardenCrops!=='undefined'?gardenCrops:{};
    const hash=(a,b,c=0)=>{const s=Math.sin(a*127.1+b*311.7+c*74.7)*43758.5453;return s-Math.floor(s);};
    const wet=b=>earth.waterWait(b)>0;
    const key=b=>b.x+','+b.z;

    // ---------- цветы рядом: пчёлы и божьи коровки ----------
    let flowers=[],flowerRev=-1;
    function flowerCells(){
        if(flowerRev===earth.revision)return flowers;
        flowerRev=earth.revision;flowers=[];
        for(const c of earth.landscape.values())if(c.type==='flowers')flowers.push(c);
        return flowers;
    }
    const nearFlowers=b=>flowerCells().some(f=>Math.abs(f.x-b.x)<=5&&Math.abs(f.z-b.z)<=5);

    // ---------- часы ухода ----------
    const clockKey='riverside.walk.care.v1';
    let last=Number(localStorage.getItem(clockKey))||0,lastSave=Date.now(),dirtyClock=false,tickAt=0;
    const memory=new WeakMap();   // жажда: сколько секунд земля сухая (не сохраняется)
    function simulate(dt,online){
        let shown=false,clock=false;
        for(const b of earth.beds.values()){
            if(!owns(b))continue;
            if(!memory.has(b))memory.set(b,{});
            const r=GardenCare.step(b,dt,{state:memory.get(b),wet:online?wet(b):false,bees:nearFlowers(b),ladybirds:nearFlowers(b),online,
                habit:crops[b.crop]?.habit,growth:earth.growth(b)});
            if(r==='shown')shown=true;else if(r==='clock')clock=true;
        }
        return {shown,clock};
    }
    function tick(){
        const now=Date.now();
        // Без игрока (вкладка закрыта): догоняем до 3 часов шагами по 10 с.
        if(last&&now-last>15e3){
            let away=Math.min(3*3600,(globalThis.WorldWeather?.growingTime?.(last,now)??now-last)/1000),shown=false;
            while(away>0){const d=Math.min(10,away);away-=d;shown=simulate(d,false).shown||shown;}
            if(shown)earth.touch();else earth.save();
            last=now;try{localStorage.setItem(clockKey,String(now));}catch{}
            return;
        }
        const dt=last?(now-last)/1000:1;last=now;
        const r=simulate(Math.min(dt,5),true);
        if(r.shown){earth.touch();lastSave=now;dirtyClock=false;}
        else if(r.clock)dirtyClock=true;
        if(dirtyClock&&now-lastSave>10e3){earth.save();lastSave=now;dirtyClock=false;}
        if(now-Number(localStorage.getItem(clockKey)||0)>5e3)try{localStorage.setItem(clockKey,String(now));}catch{}
    }

    // ---------- модели ----------
    const loader=new THREE.GLTFLoader(),models={};
    function model(name){
        return models[name]??=new Promise(res=>loader.load('garden/'+name+'.glb',g=>res(g.scene),undefined,()=>res(null)));
    }
    const tex=(()=>{const cache={};return url=>cache[url]??=(()=>{const t=new THREE.TextureLoader().load(url);t.colorSpace=THREE.SRGBColorSpace;return t;})();})();

    // Сорняки: части модели Poly Haven (garden/weed.glb), разные кустики.
    const weedParts=[];let weedMeshes=[];
    model('weed').then(m=>{
        if(!m)return;
        m.updateMatrixWorld(true);
        m.traverse(o=>{
            if(!o.isMesh)return;
            const g=o.geometry.clone();g.applyMatrix4(o.matrixWorld);g.computeBoundingBox();
            // Раскидистые кустики модели ограничиваем и по ширине: сорняк не больше самого овоща.
            const b=g.boundingBox,h=Math.max(.01,b.max.y-b.min.y,.62*Math.max(b.max.x-b.min.x,b.max.z-b.min.z));
            g.translate(-(b.min.x+b.max.x)/2,-b.min.y,-(b.min.z+b.max.z)/2);g.scale(.3/h,.3/h,.3/h);
            weedParts.push({geometry:g,material:o.material});
        });
        weedMeshes=weedParts.slice(0,4).map(p=>{
            const im=new THREE.InstancedMesh(p.geometry,p.material,mobile?120:240);im.count=0;im.castShadow=!mobile;im.receiveShadow=true;im.frustumCulled=false;scene.add(im);return im;
        });
        visualsAt=-1;
    });
    // Колорадский жук: жёлтая спинка в чёрную полоску, рыжая голова.
    const bugTex=(()=>{const c=document.createElement('canvas');c.width=64;c.height=64;const g=c.getContext('2d');
        // Слева рыжая полоска (голова), справа чёрная (ножки и усики), посередине спинка в полоску.
        g.fillStyle='#e8b43a';g.fillRect(0,0,64,64);g.fillStyle='#231a08';for(const x of [16,26,32,38,48])g.fillRect(x-2,0,4,64);
        g.fillStyle='#b5622a';g.fillRect(0,0,7,64);g.fillStyle='#16110a';g.fillRect(57,0,7,64);
        const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;return t;})();
    function paintUv(geo,u){const uv=geo.attributes.uv;for(let i=0;i<uv.count;i++)uv.setXY(i,u,.5);return geo;}
    function bugGeometry(){
        const body=new THREE.SphereGeometry(1,14,8,0,Math.PI*2,0,Math.PI/2);body.scale(1,.9,1.35);
        // Спинку растягиваем по ширине текстуры между рыжей и чёрной полосками.
        const uv=body.attributes.uv;for(let i=0;i<uv.count;i++)uv.setX(i,.14+.72*uv.getX(i));
        const head=paintUv(new THREE.SphereGeometry(.45,8,6),.05);head.translate(0,.25,1.3);
        const parts=[body,head];
        // Шесть ножек и два усика — так жука узнают даже издалека.
        for(const side of [-1,1])for(const [z,a] of [[.7,.5],[0,0],[-.7,-.5]]){
            const leg=paintUv(new THREE.BoxGeometry(.9,.09,.09),.95);
            leg.translate(.45,0,0);leg.rotateZ(-.45);leg.rotateY(a*side);if(side<0)leg.rotateY(Math.PI);leg.translate(side*.75,.12,z);parts.push(leg);
        }
        for(const side of [-1,1]){const ant=paintUv(new THREE.BoxGeometry(.05,.05,.7),.95);ant.translate(0,0,.35);ant.rotateY(side*.45);ant.rotateX(-.35);ant.translate(side*.15,.35,1.6);parts.push(ant);}
        return mergeGeometries(parts.map(p=>p.index?p:p));
    }
    function mergeGeometries(list){
        const g=new THREE.BufferGeometry(),attrs=['position','normal','uv'];
        let total=0,itotal=0;for(const s of list){total+=s.attributes.position.count;itotal+=s.index?s.index.count:s.attributes.position.count;}
        for(const a of attrs){
            const size=list[0].attributes[a].itemSize,arr=new Float32Array(total*size);let o=0;
            for(const s of list){arr.set(s.attributes[a].array,o);o+=s.attributes[a].array.length;}
            g.setAttribute(a,new THREE.BufferAttribute(arr,size));
        }
        const idx=new Uint32Array(itotal);let io=0,base=0;
        for(const s of list){const n=s.attributes.position.count;if(s.index)for(let i=0;i<s.index.count;i++)idx[io++]=s.index.array[i]+base;else for(let i=0;i<n;i++)idx[io++]=i+base;base+=n;}
        g.setIndex(new THREE.BufferAttribute(idx,1));g.computeBoundingSphere();return g;
    }
    const bugGeo=bugGeometry(),bugMat=new THREE.MeshStandardMaterial({map:bugTex,roughness:.35});
    const bugMesh=new THREE.InstancedMesh(bugGeo,bugMat,mobile?90:180);bugMesh.count=0;bugMesh.frustumCulled=false;scene.add(bugMesh);
    // Пчёлы над цветами возле огорода.
    const beeTex=(()=>{const c=document.createElement('canvas');c.width=64;c.height=16;const g=c.getContext('2d');
        g.fillStyle='#f0b81c';g.fillRect(0,0,64,16);g.fillStyle='#1d1608';for(const x of [8,24,40,56])g.fillRect(x-3,0,6,16);
        const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;return t;})();
    const beeGeo=new THREE.SphereGeometry(1,10,6);beeGeo.scale(.012,.011,.018);
    const beeMesh=new THREE.InstancedMesh(beeGeo,new THREE.MeshStandardMaterial({map:beeTex,roughness:.5}),40);beeMesh.count=0;beeMesh.frustumCulled=false;scene.add(beeMesh);
    const wingGeo=new THREE.PlaneGeometry(.026,.014);wingGeo.translate(.014,0,0);
    const wingMesh=new THREE.InstancedMesh(wingGeo,new THREE.MeshBasicMaterial({color:0xeef6ff,transparent:true,opacity:.55,side:THREE.DoubleSide,depthWrite:false}),80);
    wingMesh.count=0;wingMesh.frustumCulled=false;scene.add(wingMesh);

    // ---------- объёмные значки над огородом ----------
    const iconOf={water:'watering-can',harvest:'basket',weed:'weed',loosen:'spade',clear:'spade',seed:'packet',bugs:'bug'};
    const iconSize={'watering-can':.8,basket:.75,weed:.6,spade:.95,packet:.55,bug:.5,'fruit:apple':.45,'fruit:pear':.5};
    const templates={};
    async function iconTemplate(name){
        if(templates[name])return templates[name];
        let obj=null;
        if(name==='bug'){
            obj=new THREE.Mesh(bugGeo,bugMat);
        }else if(name==='packet'){
            // Пакетик семян: крафт-бумага, на нём нарисована морковка и семечки.
            const c=document.createElement('canvas');c.width=128;c.height=176;const g=c.getContext('2d');
            g.fillStyle='#d9bf8c';g.fillRect(0,0,128,176);g.fillStyle='#c4a36a';g.fillRect(0,0,128,22);
            g.fillStyle='#7a5a2c';for(let i=0;i<14;i++){g.beginPath();g.ellipse(14+(i*37)%100,150+(i*13)%18,4,2.5,i,0,Math.PI*2);g.fill();}
            const img=new Image();img.src='models/harvest-carrot.png';
            const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;
            img.onload=()=>{g.drawImage(img,14,26,100,100);t.needsUpdate=true;};
            // Слегка светится сам, чтобы пакетик было видно ночью без круга-подсветки.
            const m=new THREE.MeshStandardMaterial({map:t,roughness:.85,emissive:0xffffff,emissiveMap:t,emissiveIntensity:.35});
            const side=new THREE.MeshStandardMaterial({color:0xc9ad78,roughness:.9});
            obj=new THREE.Mesh(new THREE.BoxGeometry(.128,.176,.012),[side,side,side,side,m,m]);
        }else if(name.startsWith('fruit:')){
            // Плод с дерева (Poly Haven, market/apple.glb, market/pear.glb): «плоды созрели, потряси».
            const src=await new Promise(res=>loader.load('market/'+name.slice(6)+'.glb',g=>res(g.scene),undefined,()=>res(null)));
            if(!src)return null;obj=src;
        }else{
            const src=await model(name);if(!src)return null;
            obj=src.clone();
        }
        const wrap=new THREE.Group(),inner=new THREE.Group();inner.add(obj);wrap.add(inner);
        const box=new THREE.Box3().setFromObject(obj),size=box.getSize(new THREE.Vector3()),c=box.getCenter(new THREE.Vector3());
        obj.position.sub(c);
        inner.scale.setScalar((iconSize[name]||.4)/Math.max(size.x,size.y,size.z,1e-3));
        if(name==='spade')inner.rotation.z=.5;
        if(name==='watering-can')inner.rotation.y=-.6;
        templates[name]=wrap;return wrap;
    }
    // Светящееся кольцо под значком, чтобы значок было видно издалека.
    const ringGeo=new THREE.RingGeometry(.42,.5,40);ringGeo.rotateX(-Math.PI/2);
    const hitGeo=new THREE.SphereGeometry(.6,8,6),hitMat=new THREE.MeshBasicMaterial({visible:false});
    const tone={water:0x6ec3ff,harvest:0xffd257,shake:0xff9a7a,weed:0x9be36a,bugs:0xff8a4a,loosen:0xd8b07a,clear:0xd8b07a,seed:0xa6e88a};
    const icons=new Map();   // plotId -> icon
    function makeIcon(need,art=iconOf[need]){
        const g=new THREE.Group();
        const ring=new THREE.Mesh(ringGeo,new THREE.MeshBasicMaterial({color:tone[need],transparent:true,opacity:.75,depthWrite:false}));
        g.add(ring);
        const hit=new THREE.Mesh(hitGeo,hitMat);g.add(hit);
        const icon={group:g,ring,hit,need,model:null,pop:0,born:performance.now()/1000};
        iconTemplate(art).then(t=>{if(!t||icon.dead)return;icon.model=t.clone();icon.model.traverse(o=>{if(o.isMesh){o.castShadow=false;o.renderOrder=2;}});g.add(icon.model);});
        icon.setCrop=crop=>{
            // Над корзиной — картинка того, что созрело (морковь, томат…).
            if(icon.crop===crop)return;icon.crop=crop;
            if(icon.cropSprite){g.remove(icon.cropSprite);icon.cropSprite.material.dispose();icon.cropSprite=null;}
            if(!crop)return;
            const sp=new THREE.Sprite(new THREE.SpriteMaterial({map:tex('models/harvest-'+crop+'.png'),transparent:true,depthWrite:false}));
            sp.scale.setScalar(.55);sp.position.y=.32;g.add(sp);icon.cropSprite=sp;
        };
        scene.add(g);return icon;
    }
    function dropIcon(id){
        const ic=icons.get(id);if(!ic)return;
        ic.dead=true;scene.remove(ic.group);icons.delete(id);
        ic.ring.material.dispose();ic.cropSprite?.material.dispose();
    }

    // ---------- огороды: соседние свои грядки = один огород ----------
    let plots=[],plotsAt=-1;
    function buildPlots(){
        plots=[];const seen=new Set();
        for(const b of earth.beds.values()){
            if(seen.has(b)||!owns(b))continue;
            const list=[b];seen.add(b);
            for(let i=0;i<list.length;i++){
                const c=list[i];
                for(const [dx,dz] of [[1,0],[-1,0],[0,1],[0,-1]]){
                    const n=earth.bedAt(c.x+dx,c.z+dz);
                    if(n&&!seen.has(n)&&owns(n)){seen.add(n);list.push(n);}
                }
            }
            let minX=Infinity,minZ=Infinity;for(const c of list){if(c.x<minX||c.x===minX&&c.z<minZ){minX=c.x;minZ=c.z;}}
            plots.push({id:minX+','+minZ,beds:list});
        }
    }
    const busy=new WeakMap();   // bed -> until (ms): дело уже идёт, значок не показываем
    function plotNeed(plot){
        const now=Date.now();let best=null,rank=99;const with_=[];
        for(const b of plot.beds){
            if(!acts.busy&&!acts.queued&&!garden.working)busy.delete(b);
            if((busy.get(b)||0)>now)continue;
            const n=GardenCare.needs(b,earth.growth(b),wet(b));
            for(const k of n){const r=GardenCare.order.indexOf(k);if(r<rank){rank=r;best=k;}}
        }
        if(!best)return null;
        for(const b of plot.beds)if((busy.get(b)||0)<=now&&GardenCare.needs(b,earth.growth(b),wet(b)).includes(best))with_.push(b);
        return {need:best,beds:with_};
    }

    // ---------- сделать дело ----------
    const motion={weed:'pick',bugs:'pick',clear:'pick',loosen:'plant',feed:'plant'};
    const seconds={weed:2.2,bugs:2,clear:2.2,loosen:2.6,feed:2.2};
    const words={weed:'Прополює',bugs:'Збирає жуків',clear:'Прибирає сухе',loosen:'Розпушує землю',feed:'Додає компост'};
    function carePose(actor,act,dt){
        const {spot:s,from}=act,body=actor.body;
        const t=act.leaving?1:Math.min(1,act.t/act.seconds);
        const turn=s.yaw-from.yaw,k=THREE.MathUtils.smoothstep(t,0,.22);
        const tilt=k*(1-THREE.MathUtils.smoothstep(t,.8,1));
        body.rotation.set(s.pitch*tilt,from.yaw+Math.atan2(Math.sin(turn),Math.cos(turn))*k,s.roll*tilt,'YXZ');
        actor.play('harvest',24,dt,t);
        fitGardenContacts(actor,act.reach,t,ground);
        return true;
    }
    // Одна точка для кореня в сцені та руки під час прополювання.
    const weedX=(b,k)=>b.x+(hash(b.x,b.z,k+3)-.5)*.75;
    const weedZ=(b,k)=>b.z+(hash(b.z,b.x,k+5)-.5)*.75;
    const current=b=>owns(b)&&earth.bedAt(b.x,b.z)===b;
    const still=(kind,b)=>!globalThis.WorldWeather?.winter&&current(b)&&(kind==='weed'?b.weeds:kind==='bugs'?b.bugs:kind==='clear'?b.dead:kind==='loosen'?b.hard:!b.fed&&!b.dead);
    function run(kind,beds){
        if(kind==='water'){
            if(globalThis.WorldWeather?.winter)return false;
            const list=beds.filter(b=>current(b)&&b.covered&&b.crop&&!b.dead&&earth.growth(b)<1&&!wet(b));
            if(!list.length||!acts.water||acts.water(list)===false)return false;
            for(const b of list)busy.set(b,Date.now()+20e3);
            return true;
        }
        if(kind==='harvest'){
            const list=beds.filter(b=>current(b)&&b.covered&&b.crop&&!b.dead&&earth.growth(b)>=1);
            if(!list.length||!garden.runCells('harvest',list.map(b=>({x:b.x,z:b.z}))))return false;
            for(const b of list)busy.set(b,Date.now()+30e3);
            return true;
        }
        if(!motion[kind])return false;
        const list=beds.filter(b=>still(kind,b));
        if(!list.length)return false;
        if(kind==='feed'&&earth.family.coins<earth.compostPrice){message('Не хватает монет на компост.');return false;}
        for(const b of list)busy.set(b,Date.now()+(seconds[kind]+6)*1000*list.length);
        let i=0;
        const next=()=>{
            while(i<list.length){
                const b=list[i++];
                if(!still(kind,b)){busy.delete(b);continue;}
                const weed=kind==='weed';
                const x=weed?weedX(b,0):b.x,z=weed?weedZ(b,0):b.z;
                const stance=garden.careSpot(x,z);
                if(!stance){busy.delete(b);continue;}
                const {stand,yaw,pitch,roll}=stance;
                const spot={...stand,yaw,pitch,roll,pose:'stand'};
                const reach={bed:b,x,z,kind:'harvest',contactHeight:weed?.10:.055};
                const accepted=acts.perform(motion[kind],{spot,approach:spot,seconds:seconds[kind],
                    pose:carePose,reach,label:words[kind],careLabel:words[kind],done:()=>{
                    busy.delete(b);
                    if(still(kind,b)&&earth.tend(b.x,b.z,kind)){burst(kind,b);react?.('smile');}
                    next();
                }});
                if(accepted!==false)return true;
                for(const pending of list)busy.delete(pending);
                return false;
            }
            return false;
        };
        return next();
    }

    // ---------- частицы: вырванный сорняк, комья, улетевшие жуки ----------
    const bits=[];
    const bitGeo=new THREE.BoxGeometry(.03,.03,.03);
    const bitColor={weed:0x5b8a2e,bugs:0xe8b43a,clear:0x8a6a3a,loosen:0x5a4330,feed:0x3a2a1a};
    const bitMaterials={};
    function burst(kind,b){
        const mat=bitMaterials[kind]??=new THREE.MeshStandardMaterial({color:bitColor[kind]||0x6a5030,roughness:1});
        const y=ground(b.x,b.z)+.1;
        for(let k=0;k<9;k++){
            const o=new THREE.Mesh(bitGeo,mat);o.position.set(b.x+(Math.random()-.5)*.6,y,b.z+(Math.random()-.5)*.6);
            scene.add(o);bits.push({o,v:new THREE.Vector3((Math.random()-.5)*1.2,1.4+Math.random()*1.2,(Math.random()-.5)*1.2),t:0,fly:kind==='bugs'});
        }
    }
    function updateBits(dt){
        for(let i=bits.length-1;i>=0;i--){
            const p=bits[i];p.t+=dt;
            if(!p.fly)p.v.y-=6*dt;
            p.o.position.addScaledVector(p.v,dt);p.o.rotation.x+=dt*5;
            p.o.scale.setScalar(Math.max(.01,1-p.t/1.1));
            if(p.t>1.1){scene.remove(p.o);bits.splice(i,1);}
        }
    }

    // ---------- рисование сорняков, жуков, пчёл ----------
    const tmp=new THREE.Object3D();
    let visualsAt=-1,beeSpots=[],lastX=0,lastZ=0,snow,terrain;
    function drawWeedsAndBugs(px,pz){
        visualsAt=earth.revision;lastX=px;lastZ=pz;snow=globalThis.WorldWeather?.winter;terrain=earth.terrainRevision;
        for(const m of weedMeshes)m.count=0;
        bugMesh.count=0;beeSpots=[];
        // Зимой под снегом нет ни сорняков, ни жуков, ни пчёл.
        if(globalThis.WorldWeather?.winter){for(const m of weedMeshes)m.instanceMatrix.needsUpdate=true;return;}
        const range=mobile?28:40;
        for(const b of earth.beds.values()){
            if(Math.abs(b.x-px)>range||Math.abs(b.z-pz)>range)continue;
            for(let k=0;k<(b.weeds||0)&&weedMeshes.length;k++){
                const m=weedMeshes[Math.floor(hash(b.x,b.z,k)*weedMeshes.length)];
                if(m.count>=m.instanceMatrix.count)continue;
                const x=weedX(b,k),z=weedZ(b,k);
                tmp.position.set(x,ground(x,z)-.01,z);
                tmp.rotation.set(0,hash(b.x,b.z,k+9)*6.28,0);tmp.scale.setScalar(.8+.5*hash(b.x,b.z,k+11));tmp.updateMatrix();
                m.setMatrixAt(m.count++,tmp.matrix);
            }
            if(b.bugs)for(let k=0;k<4&&bugMesh.count<bugMesh.instanceMatrix.count;k++)bugMesh.count++;
        }
        for(const m of weedMeshes){m.instanceMatrix.needsUpdate=true;}
        // Пчёлы: у клумб, рядом с которыми растёт огород.
        for(const f of flowerCells()){
            if(Math.abs(f.x-px)>range||Math.abs(f.z-pz)>range)continue;
            let near=false;for(const b of earth.beds.values())if(b.crop&&Math.abs(f.x-b.x)<=5&&Math.abs(f.z-b.z)<=5){near=true;break;}
            if(near&&beeSpots.length<20)beeSpots.push({x:f.x,z:f.z,y:ground(f.x,f.z)});
        }
    }
    function animateBugs(t,px,pz){
        let i=0;const range=mobile?28:40;
        for(const b of earth.beds.values()){
            if(!b.bugs||Math.abs(b.x-px)>range||Math.abs(b.z-pz)>range)continue;
            const age=earth.growth(b),top=ground(b.x,b.z)+.08+.25*age;
            for(let k=0;k<4&&i<bugMesh.count;k++,i++){
                const a=t*.35*(k%2?1:-1)+hash(b.x,b.z,k)*6.28,r=.12+.2*hash(b.z,b.x,k);
                tmp.position.set(b.x+Math.cos(a)*r,top+.04*Math.sin(t*.7+k),b.z+Math.sin(a)*r);
                tmp.rotation.set(0,-a+(k%2?0:Math.PI),0);tmp.scale.setScalar(.016);tmp.updateMatrix();bugMesh.setMatrixAt(i,tmp.matrix);
            }
        }
        bugMesh.instanceMatrix.needsUpdate=true;
        // Пчёлы летают восьмёркой над клумбой.
        beeMesh.count=wingMesh.count=0;
        for(const [n,s] of beeSpots.entries()){
            for(let k=0;k<2;k++){
                const ph=t*(1.6+.3*k)+n*2+k*3,x=s.x+Math.sin(ph)*.6,z=s.z+Math.sin(ph*2)*.35,y=s.y+.45+.12*Math.sin(ph*3);
                tmp.position.set(x,y,z);tmp.rotation.set(0,Math.atan2(Math.cos(ph)*.6,Math.cos(ph*2)*.7),0);tmp.scale.setScalar(1);tmp.updateMatrix();
                beeMesh.setMatrixAt(beeMesh.count++,tmp.matrix);
                for(const side of [1,-1]){
                    const w=new THREE.Object3D();w.position.set(x,y+.008,z);w.rotation.set(Math.PI/2+side*.5*Math.sin(t*60),tmp.rotation.y+(side<0?Math.PI:0),0);w.updateMatrix();
                    wingMesh.setMatrixAt(wingMesh.count++,w.matrix);
                }
            }
        }
        beeMesh.instanceMatrix.needsUpdate=true;wingMesh.instanceMatrix.needsUpdate=true;
    }

    // ---------- каждый кадр ----------
    let iconsAt=0,hidden=false;
    function update(dt,player,hide=false){
        const now=Date.now(),t=performance.now()/1000,winter=globalThis.WorldWeather?.winter;
        if(!winter&&now-tickAt>1000){tickAt=now;tick();}
        if(plotsAt!==earth.revision||snow!==winter||now-iconsAt>700){
            if(plotsAt!==earth.revision){buildPlots();plotsAt=earth.revision;}
            iconsAt=now;syncIcons(player);
        }
        if(player&&(visualsAt!==earth.revision||snow!==winter||terrain!==earth.terrainRevision||
            Math.abs(player.x-lastX)>2||Math.abs(player.z-lastZ)>2))drawWeedsAndBugs(player.x,player.z);
        if(player)animateBugs(t,player.x,player.z);
        updateBits(dt);
        hidden=hide;
        for(const ic of icons.values()){
            ic.group.visible=!hide;
            const k=Math.min(1,(t-ic.born)/.35),bob=Math.sin(t*2.2+ic.phase)*.06;
            ic.group.position.set(ic.x,ic.y+bob,ic.z);
            // Издалека значок крупнее, чтобы на экране он был не меньше пальца.
            const far=Math.min(2.6,Math.max(1,camera.position.distanceTo(ic.group.position)/10));
            const size=(.2+.8*k*k*(3-2*k)+(ic.pop>0?ic.pop*.6:0))*far;
            ic.group.scale.setScalar(size);
            // Значок смотрит на камеру и покачивается: плоский пакетик тоже всегда видно.
            if(ic.model)ic.model.rotation.y=Math.atan2(camera.position.x-ic.x,camera.position.z-ic.z)+.7*Math.sin(t*1.3+ic.phase);
            ic.ring.position.y=(-bob-(ic.y-ic.floor)+.03)/size;   // кольцо лежит на земле
            ic.ring.scale.setScalar(1/far);
            const pulse=.5+.5*Math.sin(t*3+ic.phase);
            ic.ring.scale.multiplyScalar(.9+.5*pulse);ic.ring.material.opacity=.35+.4*(1-pulse);
            if(ic.pop>0){ic.pop-=dt*3;if(ic.pop<=0)dropIcon(ic.id);}
        }
    }
    function syncIcons(player){
        const want=new Map();
        for(const plot of plots){
            if(player&&Math.hypot(plot.beds[0].x-player.x,plot.beds[0].z-player.z)>45)continue;
            const n=plotNeed(plot);if(!n)continue;
            // Значок над серединой тех грядок, которым это нужно.
            let x=0,z=0;for(const b of n.beds){x+=b.x;z+=b.z;}x/=n.beds.length;z/=n.beds.length;
            const c=n.beds.reduce((a,b)=>Math.hypot(b.x-x,b.z-z)<Math.hypot(a.x-x,a.z-z)?b:a);
            want.set(plot.id,{need:n.need,beds:n.beds,x:c.x,z:c.z,plot});
        }
        // Деревья сада (plant-life.js): полить саженец, потрясти спелое дерево.
        for(const m of globalThis.orchard?.marks?.()||[]){
            if(player&&Math.hypot(m.x-player.x,m.z-player.z)>45)continue;
            want.set(m.id,{need:m.need,art:m.need==='shake'?'fruit:'+m.fruit:iconOf.water,x:m.x,z:m.z,y:m.y,run:m.run});
        }
        for(const id of [...icons.keys()])if(!want.has(id)||want.get(id).need!==icons.get(id).need){if(!icons.get(id).pop)dropIcon(id);}
        for(const [id,w] of want){
            let ic=icons.get(id);
            if(!ic){ic=makeIcon(w.need,w.art);ic.id=id;ic.phase=hash(w.x,w.z)*6;icons.set(id,ic);}
            ic.setCrop(w.need==='harvest'?w.beds[0]?.crop:null);
            ic.beds=w.beds;ic.plot=w.plot;ic.run=w.run;ic.x=w.x;ic.z=w.z;ic.floor=ground(w.x,w.z);ic.y=w.y??ic.floor+1.7;
        }
    }

    // ---------- касание значка ----------
    const ray=new THREE.Raycaster();
    function tap(raycaster,e){
        if(hidden)return false;
        const hits=[];
        for(const ic of icons.values())if(!ic.pop&&ic.group.visible){const h=raycaster.intersectObject(ic.hit,false)[0];if(h)hits.push([h.distance,ic]);}
        if(!hits.length)return false;
        hits.sort((a,b)=>a[0]-b[0]);
        const ic=hits[0][1];
        if(ic.run){if(ic.run())ic.pop=1;return true;}
        if(ic.need==='seed'){
            const b=ic.beds.find(b=>!b.crop&&!b.hard)||ic.beds[0];
            openCell?.({x:b.x,z:b.z},e);
            return true;
        }
        if(run(ic.need,ic.beds)){ic.pop=1;}
        return true;
    }
    // Для проверки: где значок на экране.
    function screenOf(ic){const v=ic.group.position.clone().project(camera);return {x:(v.x+1)/2*innerWidth,y:(1-v.y)/2*innerHeight};}
    const api={update,tap,run,screenOf,get icons(){return icons;},tick};
    return api;
}
if(typeof module!=='undefined')module.exports.createGardenCare=createGardenCare;
