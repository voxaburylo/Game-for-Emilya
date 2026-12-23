'use strict';
// Зимний праздник (22.12.2026). Зима в игре — весь воскресный день (weather.js), и раньше в этот
// день делать было почти нечего: огород, ягоды, грибы и рыбалка спят. Теперь у дома:
//   • снеговик — четыре касания, каждое лепит следующую часть; за день можно слепить троих;
//   • ёлка — пять касаний: шары, шары, шары, звезда, огоньки (мигают, ночью светятся);
//   • лунка на замёрзшей реке — поймать рыбу можно и без удочки, до десяти рыб за день.
// Всё — круглыми значками-картинками над местом (ui/world-pins.js), без чтения.
// Весной праздник тает, следующей зимой начинается заново.
// Ёлка — ель нашего леса (forest_spruce), снег — фото Poly Haven snow_02 (CC0, winter/),
// ведро и ящик — Poly Haven (market/), рыба — снимки моделей рыбалки (models/catch-*.webp).
//
// Часть без THREE (для тестов): WinterFest.state({store,winter,day}) — что уже сделано.
// createCityTree(...) — большая новогодняя ёлка на площади города.
// createWinterFest(THREE,scene,opts) — сами вещи и значки; сообщает событием winter-fest
// {type:'snowman'|'tree'|'catch'} (его считают задания дня в quests.js).
const WinterFest=(()=>{
    const SNOWMEN=3,SNOW_STEPS=4,TREE_STEPS=5,FISH=10;
    // Какая рыба клюёт зимой: чаще мелкая, щука и судак — редкая удача.
    const fishes=[['perch',5],['roach',5],['bream',3],['crucian',2],['pike',1],['zander',1]];
    const int=(v,max)=>Number.isInteger(v)?Math.max(0,Math.min(max,v)):0;
    function state({store,winter,day}){
        let saved=null;try{saved=store.load();}catch{}
        const same=saved?.winter===winter;
        const s={winter,snow:same?int(saved.snow,SNOWMEN*SNOW_STEPS):0,tree:same?int(saved.tree,TREE_STEPS):0,
            day,fish:same&&saved.day===day?int(saved.fish,FISH):0};
        const save=()=>{try{store.save(s);}catch{}};
        return {
            get snow(){return s.snow;},get tree(){return s.tree;},get fish(){return s.fish;},
            get snowDone(){return s.snow>=SNOWMEN*SNOW_STEPS;},get treeDone(){return s.tree>=TREE_STEPS;},get fishDone(){return s.fish>=FISH;},
            // Возвращает 'done', когда готова целая вещь, 'part' — когда её часть, null — всё уже сделано.
            roll(){if(this.snowDone)return null;s.snow++;save();return s.snow%SNOW_STEPS?'part':'done';},
            dress(){if(this.treeDone)return null;s.tree++;save();return s.tree<TREE_STEPS?'part':'done';},
            fishOut(){if(this.fishDone)return false;s.fish++;save();return true;}
        };
    }
    function pickFish(roll){
        const all=fishes.reduce((n,f)=>n+f[1],0);let at=roll*all;
        for(const [id,w] of fishes)if((at-=w)<0)return id;
        return fishes[0][0];
    }
    // Номер зимы: игровой год — неделя с понедельника 5.01.2026 (UTC+2, weather.js).
    const winterId=(now=Date.now())=>Math.floor((now-Date.UTC(2026,0,4,22))/(7*864e5));
    return {state,pickFish,winterId,fishes,SNOWMEN,SNOW_STEPS,TREE_STEPS,FISH};
})();
globalThis.WinterFest=WinterFest;

// Лесная ель редкая и кривая. Для праздника складываем пять её крон, повёрнутых по кругу,
// и подгоняем ширину под ровный конус — получается пушистая ёлка с теми же ветками и хвоей.
function festTreeGeometry(THREE,source){
    const P=source.attributes.position,N=source.attributes.normal,U=source.attributes.uv,I=source.index.array;
    const LOW=3.83,TOP=8.46,FOOT=2.1,bins=12,wide=new Array(bins).fill(0),bin=y=>Math.max(0,Math.min(bins-1,Math.floor((y-LOW)/(TOP-LOW)*bins)));
    const radius=i=>Math.hypot(P.getX(i),P.getZ(i));
    // Кора лежит в углу картинки (так же её узнаёт winterTree в weather.js): её не растягиваем.
    const bark=i=>U.getX(i)<1/7&&U.getY(i)>6/7;
    for(let i=0;i<P.count;i++)if(P.getY(i)>LOW&&!bark(i))wide[bin(P.getY(i))]=Math.max(wide[bin(P.getY(i))],radius(i));
    const cone=y=>.18+2.75*Math.pow(1-Math.min(1,Math.max(0,(y-LOW)/(TOP-LOW))),.85);
    // Хвоя леса начинается высоко: растягиваем её вниз, чтобы ёлка была пушистой почти до снега.
    const down=y=>TOP-(TOP-y)*(TOP-FOOT)/(TOP-LOW);
    const pos=[],nor=[],uv=[],index=[];
    for(let copy=0;copy<5;copy++){
        const a=copy*Math.PI*2/5+(copy%2)*.35,c=Math.cos(a),s=Math.sin(a),drop=copy*.13,base=pos.length/3;
        for(let i=0;i<P.count;i++){
            let x=P.getX(i),y=P.getY(i),z=P.getZ(i);const nx=N.getX(i),nz=N.getZ(i),rad=radius(i);
            if(y>LOW&&!bark(i)){const k=cone(y)/Math.max(.35,wide[bin(y)]);x*=k;z*=k;y=down(y);if(copy)y-=(drop+rad*.1)*(y-FOOT+.6)/3;}
            pos.push(x*c+z*s,y,-x*s+z*c);nor.push(nx*c+nz*s,N.getY(i),-nx*s+nz*c);uv.push(U.getX(i),U.getY(i));
        }
        for(let i=0;i<I.length;i+=3){
            if(copy&&bark(I[i]))continue;   // ствол нужен один раз
            index.push(base+I[i],base+I[i+1],base+I[i+2]);
        }
    }
    const g=new THREE.BufferGeometry();
    g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));g.setAttribute('normal',new THREE.Float32BufferAttribute(nor,3));
    g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));g.setIndex(index);return g;
}
// Ёлка из нашей ели и украшения к ней: одна и та же у дома и на площади города.
// spruce — {geometry,material} ели леса; more — во сколько раз больше шаров и огоньков.
// trunk — сколько метров голого ствола видно над землёй.
// part(step,fresh) вешает 1–3 шары, 4 звезду, 5 гирлянду; fresh(o) получает каждую новую вещь.
function createFestTree(THREE,spruce,{scale=.6,more=1,trunk=0}={}){
    const group=new THREE.Group(),lamps=[],SINK=2.45*scale-trunk;
    // Обёртка: у ели длинный голый ствол, его нижняя часть уходит под землю.
    const root=new THREE.Group();root.position.y=-SINK;root.scale.setScalar(scale);group.add(root);
    const mat=(color,roughness,o={})=>new THREE.MeshStandardMaterial({color,roughness,...o});
    // Свой материал с той же картинкой хвои: зимний лес игра белит целиком, а нарядная ёлка должна быть зелёной.
    const crown=new THREE.Mesh(festTreeGeometry(THREE,spruce.geometry),new THREE.MeshStandardMaterial({map:spruce.material.map,alphaTest:.45,roughness:.9,color:0xd6e6d2}));
    crown.castShadow=crown.receiveShadow=true;root.add(crown);
    const pos=crown.geometry.attributes.position;
    // Кончик ветки на нужной высоте и с нужной стороны — туда вешаем шар.
    function reach(y,a){
        let best=null,far=0;
        for(let i=0;i<pos.count;i++){
            if(Math.abs(pos.getY(i)-y)>.45)continue;
            const x=pos.getX(i),z=pos.getZ(i),r=Math.hypot(x,z);if(r<=far)continue;
            const d=Math.atan2(z,x)-a;
            if(Math.abs(Math.atan2(Math.sin(d),Math.cos(d)))<.3){far=r;best=[x*.68,pos.getY(i)-.04,z*.68];}
        }
        return best;
    }
    const ball=new THREE.SphereGeometry(.115/Math.sqrt(more),18,14);
    const toys=[0xb5182a,0xd9a23a,0x1f5fa8,0xb5182a,0xc9ced6].map(c=>mat(c,.22,{metalness:.35}));
    let glow=null;const hung=[];
    function halo(){
        if(glow)return glow;
        const c=document.createElement('canvas');c.width=c.height=64;const g=c.getContext('2d'),r=g.createRadialGradient(32,32,1,32,32,32);
        r.addColorStop(0,'#fff');r.addColorStop(.25,'#ffffff90');r.addColorStop(1,'#fff0');g.fillStyle=r;g.fillRect(0,0,64,64);
        return glow=new THREE.CanvasTexture(c);
    }
    function part(step,fresh){
        const add=o=>{root.add(o);if(typeof fresh==='function')fresh(o);};
        const hang=(y,n,shift)=>{n=Math.round(n*more);for(let i=0;i<n;i++){
            const p=reach(y,shift+i*Math.PI*2/n);if(!p)continue;
            // Two balls on the tip of one branch would shine through each other.
            if(hung.some(q=>Math.hypot(q[0]-p[0],q[1]-p[1],q[2]-p[2])<.12))continue;
            hung.push(p);
            const m=new THREE.Mesh(ball,toys[(i+step)%toys.length]);m.castShadow=true;m.position.set(...p);add(m);}};
        if(step===1){hang(3.05,9,.35);hang(3.7,8,.1);hang(4.4,7,.5);}
        if(step===2){hang(5.1,7,.2);hang(5.8,6,.7);}
        if(step===3){hang(6.5,5,.1);hang(7.2,4,.6);}
        if(step===4){
            const s=new THREE.Shape();for(let i=0;i<10;i++){const a=i*Math.PI/5+Math.PI/2,r=i%2?.17:.4;s[i?'lineTo':'moveTo'](Math.cos(a)*r,Math.sin(a)*r);}
            const star=new THREE.Mesh(new THREE.ExtrudeGeometry(s,{depth:.05,bevelEnabled:true,bevelSize:.035,bevelThickness:.05,bevelSegments:2}),
                mat(0xe8b52e,.28,{metalness:.55,emissive:0x8a5a00,emissiveIntensity:.35}));
            toys.push(star.material);   // звезда тоже становится прозрачной вместе с ёлкой
            star.castShadow=true;star.position.set(0,8.62,0);add(star);
        }
        if(step===5){
            // Гирлянда по спирали, четыре цвета мигают по очереди.
            const n=Math.round(72*more);
            [0xff4a3a,0xffc23a,0x4ad06a,0x4aa8ff].forEach((color,k)=>{
                const at=[];
                for(let i=k;i<n;i+=4){const u=i/n,p=reach(3.5+u*4.4,u*Math.PI*11);if(p)at.push(p[0]*1.04,p[1]+.1,p[2]*1.04);}
                const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(at,3));
                const light=new THREE.PointsMaterial({color,map:halo(),size:.34*(more>1?1.6:1),transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,fog:false});
                const dot=new THREE.PointsMaterial({color,map:halo(),size:.13*(more>1?1.6:1),transparent:true,depthWrite:false});
                root.add(new THREE.Points(geo,light),new THREE.Points(geo,dot));lamps.push(light);
            });
        }
    }
    // Ёлка между камерой и жителем (или камера внутри неё) становится прозрачной, как деревья в лесу.
    let clear=1;
    function covers(cam,hero){
        const p=group.position,foot=2.1*scale-SINK,top=8.7*scale-SINK;
        for(let i=0;i<=16;i++){
            const u=i/16,y=cam.y+(hero.y+1-cam.y)*u-p.y;if(y<foot||y>top)continue;
            const r=(i?2.2:3.2)*scale*(1-(y-foot)/(top-foot));   // край кроны жителя почти не закрывает
            if(Math.hypot(cam.x+(hero.x-cam.x)*u-p.x,cam.z+(hero.z-cam.z)*u-p.z)<r)return true;
        }
        return false;
    }
    function see(cam,hero,dt){
        const goal=cam&&covers(cam,hero)?.16:1;if(goal===clear)return;
        clear=goal>clear?Math.min(goal,clear+dt*4):Math.max(goal,clear-dt*4);
        const through=clear<1;
        for(const m of [crown.material,...toys]){
            if(m.transparent!==through){m.transparent=through;m.needsUpdate=true;}
            m.opacity=clear;if(m===crown.material)m.alphaTest=.45*clear;
        }
    }
    return {group,part,see,get clear(){return clear;},twinkle(time){lamps.forEach((m,k)=>{m.opacity=(clear<1?.3:1)*(.35+.65*(.5+.5*Math.sin(time*2.2+k*Math.PI/2)));});}};
}

// Новогодняя ёлка на площади города (просьба 22.12.2026). Стоит с 15 декабря по 14 января
// и каждую игровую зиму. Под ней — один подарок для дома на каждый Новый год.
function createCityTree(THREE,scene,{spot,height,spruce,collision,hero,camera,react}){
    const now=new Date(),month=now.getMonth(),date=now.getDate();
    const holiday=month===11&&date>=15||month===0&&date<=14;
    if(!spruce||!spot||!(holiday||globalThis.WorldWeather?.winter))return null;
    const KEY='riverside.walk.newyear.v1',year=month===11?now.getFullYear()+1:now.getFullYear();
    let taken=0;try{taken=+localStorage.getItem(KEY)||0;}catch{}
    const tree=createFestTree(THREE,spruce,{scale:spot.scale||1.3,more:1.7,trunk:1.1});
    for(let s=1;s<=5;s++)tree.part(s);
    tree.group.position.set(spot.x,height(spot.x,spot.z),spot.z);tree.group.name='city-tree';scene.add(tree.group);
    // Коробки с лентами вокруг ствола.
    // Один материал на цвет и одна форма банта (кольцо, растянутое под коробку): одинаковые куски
    // соберутся ниже в одну пачку (together) — 24 вызова коробок стали 12, вид тот же.
    const mats=new Map(),mat=(c,r=.55)=>{const k=c+'|'+r;if(!mats.has(k))mats.set(k,new THREE.MeshStandardMaterial({color:c,roughness:r}));return mats.get(k);};
    const box=new THREE.BoxGeometry(1,1,1),bowRing=new THREE.TorusGeometry(.13,.035,8,18);
    const boxes=new THREE.Group();tree.group.add(boxes);
    [[1.25,.2,.5,.42,0x9e2331,0xe9d9a8],[.5,1.3,.42,.36,0x2d6a4a,0xb5182a],[-.8,1.15,.62,.3,0x234f86,0xdfe3ea],[-1.35,-.1,.4,.5,0xc79a3a,0x9e2331],[-.4,-1.35,.52,.38,0x9e2331,0xdfe3ea],[.9,-1,.36,.32,0x2d6a4a,0xe9d9a8]]
        .forEach(([x,z,w,h,color,band],i)=>{
            const g=new THREE.Group();g.position.set(x,0,z);g.rotation.y=i*1.3;
            const put=(sx,sy,sz,y,m)=>{const o=new THREE.Mesh(box,m);o.scale.set(sx,sy,sz);o.position.y=y;o.castShadow=o.receiveShadow=true;g.add(o);};
            const ribbon=mat(band,.35);put(w,h,w,h/2,mat(color));put(w*1.02,h*1.01,w*.16,h/2,ribbon);put(w*.16,h*1.01,w*1.02,h/2,ribbon);
            for(const s of [-1,1]){const bow=new THREE.Mesh(bowRing,ribbon);bow.scale.setScalar(w);bow.position.set(s*w*.12,h+w*.08,0);bow.rotation.y=s*.5;bow.castShadow=true;g.add(bow);}
            boxes.add(g);
        });
    // Одинаковые шары и коробки одного цвета рисуются одним вызовом (InstancedMesh):
    // ёлка была 119 отдельными кусками, планшет в городе не успевал (чёрный ящик 22.12).
    // Материалы те же, поэтому вид и прозрачность у камеры не меняются.
    (function together(){
        const g=tree.group;g.updateMatrixWorld(true);
        const back=new THREE.Matrix4().copy(g.matrixWorld).invert(),sets=new Map();
        g.traverse(o=>{
            if(!o.isMesh||o.isInstancedMesh||o.isSkinnedMesh||o.children.length||Array.isArray(o.material))return;
            const key=o.geometry.uuid+'|'+o.material.uuid+'|'+o.castShadow+'|'+o.receiveShadow;
            const list=sets.get(key)||[];list.push(o);sets.set(key,list);
        });
        for(const list of sets.values()){
            if(list.length<2)continue;
            const [first]=list,many=new THREE.InstancedMesh(first.geometry,first.material,list.length);
            many.castShadow=first.castShadow;many.receiveShadow=first.receiveShadow;
            const m=new THREE.Matrix4();
            list.forEach((o,i)=>{many.setMatrixAt(i,m.multiplyMatrices(back,o.matrixWorld));o.parent.remove(o);});
            many.instanceMatrix.needsUpdate=true;many.computeBoundingSphere();g.add(many);
        }
    })();
    collision?.add((x0,z0,x1,z1,out)=>{const r=1.45;if(spot.x>x0-r&&spot.x<x1+r&&spot.z>z0-r&&spot.z<z1+r)out.push({x:spot.x,z:spot.z,r});});
    const pin=document.createElement('button');pin.type='button';pin.hidden=true;document.body.append(pin);
    pin.onclick=()=>{
        if(taken>=year)return;taken=year;try{localStorage.setItem(KEY,String(year));}catch{}
        globalThis.WalkGifts?.add('scandinavian_masonry_heater');pin.hidden=true;react?.('smile');
        festCheer('icons/furniture/scandinavian_masonry_heater.webp');
    };
    let time=0;
    return {group:tree.group,spot,update(dt,active=true){
        const p=hero(),d=Math.hypot(p.x-spot.x,p.z-spot.z);
        tree.group.visible=d<190;if(d>=190){pin.hidden=true;return;}
        tree.see(camera?.position,p,dt);
        time+=dt;tree.twinkle(time);
        pin.hidden=!(active&&taken<year&&d<9&&globalThis.WorldPins);
        if(!pin.hidden)WorldPins.set(pin,{img:'icons/pics/gift.webp',label:'Подарок под ёлкой',soft:true,at:{x:spot.x,y:tree.group.position.y+2.2,z:spot.z}});
    }};
}

// Крупная картинка того, что получилось, — без слов.
function festCheer(picture){
    if(!document.getElementById('fest-css')){
        const css=document.createElement('style');css.id='fest-css';css.textContent=`
#fest-pop{position:fixed;left:50%;top:32%;z-index:30;pointer-events:none;width:170px;height:170px;margin:-85px 0 0 -85px;display:grid;place-items:center;border-radius:50%;background:radial-gradient(#fff 45%,#fff8 62%,#fff0 71%);animation:fest-pop 1.9s ease-out both}
#fest-pop img{width:122px;height:122px;object-fit:contain}
@keyframes fest-pop{0%{transform:scale(.3);opacity:0}16%{transform:scale(1.12);opacity:1}28%,78%{transform:none;opacity:1}100%{opacity:0;transform:translateY(-24px)}}
@media(prefers-reduced-motion:reduce){#fest-pop{animation:none}}`;
        document.head.append(css);
    }
    document.getElementById('fest-pop')?.remove();
    const el=document.createElement('div');el.id='fest-pop';el.setAttribute('aria-hidden','true');
    const img=document.createElement('img');img.src=picture;img.alt='';el.append(img);document.body.append(el);
    setTimeout(()=>el.remove(),1900);
}

function createWinterFest(THREE,scene,{ground,riverbed,riverLevel,limit=Infinity,clear=()=>true,own=()=>true,collision,home,spruce,earth,acts,guide,react,hero,camera}){
    const KEY='riverside.walk.winter.v1';
    const today=new Date(),day=today.getFullYear()+'-'+(today.getMonth()+1)+'-'+today.getDate();
    const fest=WinterFest.state({winter:WinterFest.winterId(),day,store:{
        load:()=>JSON.parse(localStorage.getItem(KEY)||'null'),save:s=>localStorage.setItem(KEY,JSON.stringify(s))}});
    const tell=type=>dispatchEvent(new CustomEvent('winter-fest',{detail:{type}}));
    const root=new THREE.Group();root.name='winter-fest';scene.add(root);

    // ---------- материалы ----------
    const load=(file,color)=>{const t=new THREE.TextureLoader().load('winter/'+file);t.wrapS=t.wrapT=THREE.RepeatWrapping;t.repeat.set(2,1);if(color)t.colorSpace=THREE.SRGBColorSpace;return t;};
    const snowMat=new THREE.MeshStandardMaterial({map:load('snow.webp',true),normalMap:load('snow-normal.webp'),normalScale:new THREE.Vector2(1.3,1.3),roughness:.95,color:0xf4f7fc});
    const plain=(color,roughness=.8,more={})=>new THREE.MeshStandardMaterial({color,roughness,...more});
    const coal=plain(0x17181a,.9),carrot=plain(0xe0702a,.6),bark=plain(0x4a3626,.95);
    const cast=m=>{m.castShadow=m.receiveShadow=true;return m;};
    // Снежный ком: шар с неровными боками, а не гладкий мяч.
    function snowball(r,seed){
        const g=new THREE.SphereGeometry(r,32,22),p=g.attributes.position,v=new THREE.Vector3();
        for(let i=0;i<p.count;i++){
            v.fromBufferAttribute(p,i);const n=v.clone().divideScalar(r);
            const bump=Math.sin(n.x*5+seed)*Math.sin(n.y*4.3+seed*2)*Math.sin(n.z*4.7+seed*3)*.055+Math.sin(n.x*13+n.y*11+seed)*Math.sin(n.z*12+seed)*.014;
            v.multiplyScalar(1+bump);p.setXYZ(i,v.x,v.y*.93,v.z);
        }
        g.computeVertexNormals();
        // Шов сферы: нормали крайних столбцов должны совпасть, иначе видна линия.
        const nn=g.attributes.normal;
        for(let j=0;j<=22;j++){const a=j*33,b=a+32;const x=nn.getX(a)+nn.getX(b),y=nn.getY(a)+nn.getY(b),z=nn.getZ(a)+nn.getZ(b),l=Math.hypot(x,y,z)||1;
            nn.setXYZ(a,x/l,y/l,z/l);nn.setXYZ(b,x/l,y/l,z/l);}
        return cast(new THREE.Mesh(g,snowMat));
    }
    const props=new Map();
    function prop(name,size){
        if(!props.has(name))props.set(name,new Promise(ok=>{
            if(!THREE.GLTFLoader){ok(null);return;}
            new THREE.GLTFLoader().load('market/'+name+'.glb',g=>ok(g.scene),undefined,()=>ok(null));
        }));
        return props.get(name).then(source=>{
            if(!source)return null;
            const s=source.clone(true);s.updateMatrixWorld(true);
            let b=new THREE.Box3().setFromObject(s);const d=b.getSize(new THREE.Vector3());
            s.scale.multiplyScalar(size/Math.max(d.x,d.y,d.z));s.updateMatrixWorld(true);b=new THREE.Box3().setFromObject(s);
            const c=b.getCenter(new THREE.Vector3());s.position.x-=c.x;s.position.z-=c.z;s.position.y-=b.min.y;
            s.traverse(o=>{if(o.isMesh)cast(o);});
            const w=new THREE.Group();w.add(s);return w;
        });
    }

    // ---------- где стоит праздник ----------
    const h=home?.();
    function flatSpot(radius,from,avoid=[]){
        if(!h)return null;
        // Сначала ищем место на своём участке, а если он застроен — рядом с ним.
        for(const mine of [true,false])for(const r of [5,6.5,8,10,12,14.5,17])for(let i=0;i<12;i++){
            const a=from+(i%2?1:-1)*Math.ceil(i/2)*Math.PI/6,x=h.x+Math.cos(a)*r,z=h.z+Math.sin(a)*r;
            if(avoid.some(p=>Math.hypot(p.x-x,p.z-z)<p.r+radius))continue;
            const ring=Array.from({length:8},(_,k)=>[x+Math.cos(k*Math.PI/4)*radius,z+Math.sin(k*Math.PI/4)*radius]);
            if(mine&&(!own(x,z)||ring.some(([u,v])=>!own(u,v))))continue;
            if(!clear(x,z)||ring.some(([u,v])=>!clear(u,v))||!collision.free(x,z,radius))continue;
            const y=ground(x,z);if(ring.some(([u,v])=>Math.abs(ground(u,v)-y)>.45||riverbed(u,v)<riverLevel+.15))continue;
            return {x,z,r:radius};
        }
        return null;
    }
    // Лунка — на ближайшей к дому глубокой воде, но у берега: далеко по льду идти не надо.
    function iceSpot(){
        if(!h)return null;let best=null,far=Infinity;
        for(let r=6;r<=120&&!best;r+=3)for(let i=0;i<48;i++){
            const a=i*Math.PI/24,x=h.x+Math.cos(a)*r,z=h.z+Math.sin(a)*r;
            if(Math.abs(x)>limit||Math.abs(z)>limit||riverbed(x,z)>riverLevel-.45)continue;
            if([[1.3,0],[-1.3,0],[0,1.3],[0,-1.3]].some(([dx,dz])=>riverbed(x+dx,z+dz)>riverLevel-.12)||!collision.free(x,z,1.2))continue;
            if(r<far){far=r;best={x,z,r:1.2};}
        }
        return best;
    }
    const snowSpot=flatSpot(2.3,Math.PI*1.13),treeSpot=flatSpot(1.7,Math.PI*1.5,snowSpot?[snowSpot]:[]),hole=iceSpot();

    // ---------- снеговики: большой, поменьше и маленький ----------
    const family=[[0,0,1],[1.25,.25,.78],[-1.05,.35,.58]],men=[];
    const parts=[];   // то, что сейчас «вырастает»: [объект, время]
    const grow=o=>{o.scale.setScalar(.05);parts.push({o,t:0});};
    function toward(spot){return h?Math.atan2(h.x-spot.x,h.z-spot.z):0;}
    function snowPart(i,step,fresh){
        const [dx,dz,k]=family[i],yaw=toward(snowSpot);
        let man=men[i];
        if(!man){
            man=men[i]=new THREE.Group();
            const x=snowSpot.x+Math.cos(yaw)*dx+Math.sin(yaw)*dz,z=snowSpot.z-Math.sin(yaw)*dx+Math.cos(yaw)*dz;
            man.position.set(x,ground(x,z)-.04,z);man.rotation.y=yaw;man.scale.setScalar(k);root.add(man);
        }
        const put=(o,x,y,z)=>{o.position.set(x,y,z);man.add(o);if(fresh)grow(o);return o;};
        if(step===1)put(snowball(.5,i+1),0,.42,0);
        if(step===2)put(snowball(.36,i+4),0,1.08,0);
        if(step===3)put(snowball(.25,i+7),0,1.56,0);
        if(step===4){
            const face=new THREE.Group();put(face,0,1.56,0);
            const bit=(geo,mat,x,y,z)=>{const m=cast(new THREE.Mesh(geo,mat));m.position.set(x,y,z);face.add(m);return m;};
            const nose=bit(new THREE.ConeGeometry(.034,.24,10),carrot,0,.0,.33);nose.rotation.x=Math.PI/2;
            const eye=new THREE.IcosahedronGeometry(.027,0);
            for(const s of [-1,1])bit(eye,coal,s*.085,.07,.222);
            for(let j=0;j<5;j++){const a=(j-2)*.24;bit(new THREE.IcosahedronGeometry(.015,0),coal,Math.sin(a)*.15,-.085-Math.cos(a)*.035,.215);}
            for(const [y,z] of [[-.34,.33],[-.47,.355],[-.6,.33]])bit(eye,coal,0,y,z);
            // Руки-ветки: ствол и два пальца.
            for(const s of [-1,1]){
                const arm=new THREE.Group();arm.position.set(s*.3,-.38,0);arm.rotation.z=-s*(1.02);face.add(arm);
                const twig=(l,r,y,rz)=>{const m=cast(new THREE.Mesh(new THREE.CylinderGeometry(r*.55,r,l,6),bark));m.position.y=y;m.rotation.z=rz;m.translateY(l/2);arm.add(m);};
                twig(.55,.018,0,0);twig(.16,.01,.4,.65);twig(.14,.009,.46,-.6);
            }
            prop('bucket',.34).then(b=>{if(!b)return;b.rotation.z=Math.PI+.13;b.position.set(-.03,.5,0);face.add(b);});
        }
    }

    // ---------- ёлка у дома ----------
    let tree=null;
    if(treeSpot&&spruce){
        tree=createFestTree(THREE,spruce);
        tree.group.position.set(treeSpot.x,ground(treeSpot.x,treeSpot.z),treeSpot.z);tree.group.rotation.y=toward(treeSpot);root.add(tree.group);
    }
    const treePart=(step,fresh)=>tree?.part(step,fresh?grow:undefined);

    // ---------- лунка ----------
    const fish=new THREE.Mesh(new THREE.PlaneGeometry(.62,.62),new THREE.MeshBasicMaterial({transparent:true,alphaTest:.3,side:THREE.DoubleSide}));
    fish.visible=false;root.add(fish);let jump=null;
    if(hole){
        const g=new THREE.Group();g.position.set(hole.x,riverLevel,hole.z);root.add(g);
        const water=new THREE.Mesh(new THREE.CircleGeometry(.46,36),plain(0x0b2530,.12,{metalness:.1}));water.rotation.x=-Math.PI/2;water.position.y=.03;g.add(water);
        const rim=new THREE.Mesh(new THREE.TorusGeometry(.47,.055,8,40),plain(0xbfdcea,.25));rim.rotation.x=Math.PI/2;rim.position.y=.02;rim.scale.z=.8;rim.receiveShadow=true;g.add(rim);
        // Снег, который отгребли от лунки.
        for(let i=0;i<13;i++){const a=i/13*Math.PI*2+.2,r=.68+.12*Math.sin(i*2.7),m=snowball(.13+.05*Math.sin(i*4.1),i);m.position.set(Math.cos(a)*r,.02,Math.sin(a)*r);m.scale.y=.6;g.add(m);}
        prop('crate',.46).then(b=>{if(b){b.position.set(1.25,0,.35);b.rotation.y=.5;g.add(b);}});
        prop('bucket',.34).then(b=>{if(b){b.position.set(-1,0,.75);g.add(b);}});
    }

    // Уже сделанное в эту зиму стоит сразу.
    for(let n=1;n<=fest.snow&&snowSpot;n++)snowPart(Math.floor((n-1)/4),(n-1)%4+1,false);
    for(let n=1;n<=fest.tree;n++)treePart(n,false);
    collision.add((x0,z0,x1,z1,out)=>{
        const solid=(x,z,r)=>{if(x>x0-r&&x<x1+r&&z>z0-r&&z<z1+r)out.push({x,z,r});};
        men.forEach((m,i)=>solid(m.position.x,m.position.z,.5*family[i][2]));
        if(tree)solid(treeSpot.x,treeSpot.z,.55);
        if(hole)solid(hole.x,hole.z,.5);
    });

    // ---------- значки и дела ----------
    const pin=()=>{const b=document.createElement('button');b.type='button';b.hidden=true;document.body.append(b);return b;};
    const pins={snowman:pin(),firTree:pin(),iceFish:pin()};
    let busy=false,busyAt=0;
    // Встаём с той стороны, где уже стоит житель: он не обходит ёлку кругом.
    function beside(at,gap){
        const p=hero(),a=Math.atan2(p.x-at.x,p.z-at.z);
        for(let i=0;i<12;i++){
            const b=a+(i%2?1:-1)*Math.ceil(i/2)*Math.PI/6,x=at.x+Math.sin(b)*gap,z=at.z+Math.cos(b)*gap;
            if(collision.free(x,z,.25))return {x,z,pose:'stand',yaw:Math.atan2(at.x-x,at.z-z)+Math.PI};
        }
        return null;
    }
    // as: своё имя дела для walk:act, чтобы снеговик и лунка не качали огород (skills.js) и не шли за посадку.
    function act(kind,at,gap,seconds,label,done,as){
        const spot=beside(at,gap);if(!spot)return;
        busy=true;busyAt=Date.now();
        acts.perform(kind,{spot,approach:spot,seconds,label,as,done:()=>{busy=false;done();}});
    }
    function manAt(i){
        const [dx,dz]=family[i],yaw=toward(snowSpot);
        return {x:snowSpot.x+Math.cos(yaw)*dx+Math.sin(yaw)*dz,z:snowSpot.z-Math.sin(yaw)*dx+Math.cos(yaw)*dz};
    }
    pins.snowman.onclick=()=>{
        if(busy||fest.snowDone)return;const i=Math.floor(fest.snow/4);
        act('plant',manAt(i),1.05,2.2,'Лепит снеговика',()=>{
            const step=fest.snow%4+1,r=fest.roll();if(!r)return;
            snowPart(i,step,true);react?.('smile');if(r==='done'){tell('snowman');festCheer('icons/pics/snowman.webp');}
        },'snowman');
    };
    pins.firTree.onclick=()=>{
        if(busy||fest.treeDone||!treeSpot)return;
        act('pick',treeSpot,1.75,2,'Наряжает ёлку',()=>{
            const step=fest.tree+1,r=fest.dress();if(!r)return;
            treePart(step,true);react?.('smile');if(r==='done'){tell('tree');festCheer('icons/album/fir-tree.webp');}
        },'fir-tree');
    };
    pins.iceFish.onclick=()=>{
        if(busy||fest.fishDone||!hole)return;
        act('plant',hole,1,3.4,'Рыбачит',()=>{
            const id=WinterFest.pickFish(Math.random());
            if(!(earth.family.tools.rod&&earth.recordCatch(id))&&!earth.receive(id,1))return;
            fest.fishOut();globalThis.Skills?.addXp?.('fishing',6);react?.('smile');tell('catch');leap(id);festCheer('models/catch-'+id+'.webp');
        },'ice-fish');
    };
    function leap(id){
        new THREE.TextureLoader().load('models/catch-'+id+'.webp',t=>{
            t.colorSpace=THREE.SRGBColorSpace;fish.material.map?.dispose();fish.material.map=t;fish.material.needsUpdate=true;
            fish.visible=true;jump={t:0,to:{...hero()}};
        });
    }
    const spots={snowman:snowSpot,firTree:tree&&treeSpot,iceFish:hole};
    const pictures={snowman:'icons/pics/snowman.webp',firTree:'icons/album/fir-tree.webp',iceFish:'icons/pics/fish.webp'};
    const words={snowman:'Слепить снеговика',firTree:'Нарядить ёлку',iceFish:'Рыбачить в лунке'};
    // Стрелки к делу: из заданий дня и при касании замёрзшей реки.
    function lead(kind){
        const left={snowman:!fest.snowDone,firTree:!fest.treeDone,iceFish:!fest.fishDone};
        const id=spots[kind]&&left[kind]?kind:Object.keys(spots).find(k=>spots[k]&&left[k]);
        if(!id)return false;
        guide?.({x:spots[id].x,z:spots[id].z},pictures[id],3);return true;
    }
    function mark(id,p,show,y,badge){
        const el=pins[id],s=spots[id];
        if(!s||!show||busy||Math.hypot(p.x-s.x,p.z-s.z)>(id==='iceFish'?11:16)||!globalThis.WorldPins){el.hidden=true;return;}
        WorldPins.set(el,{img:pictures[id],label:words[id],badge,soft:true,at:{x:s.x,y,z:s.z}});el.hidden=false;
    }
    let time=0;
    function update(dt,active=true){
        time+=dt;const p=hero();
        if(busy&&Date.now()-busyAt>25e3)busy=false;   // дело прервали — значок возвращается
        for(const g of parts.slice()){
            g.t+=dt;const u=Math.min(1,g.t/.55);g.o.scale.setScalar(u<1?1-Math.pow(1-u,3)*(1-.35*Math.sin(u*9)):1);
            if(u===1)parts.splice(parts.indexOf(g),1);
        }
        if(tree){tree.see(camera?.position,p,dt);tree.twinkle(time);}
        if(jump){
            jump.t+=dt;const u=Math.min(1,jump.t/1.1);
            fish.position.set(hole.x+(jump.to.x-hole.x)*u,riverLevel+.1+Math.sin(u*Math.PI)*1.5+u*.7,hole.z+(jump.to.z-hole.z)*u);
            fish.rotation.set(0,toward(hole),Math.sin(time*18)*.35);
            if(u===1){fish.visible=false;jump=null;}
        }
        mark('snowman',p,active&&!fest.snowDone,snowSpot?ground(snowSpot.x,snowSpot.z)+2.3:0,(fest.snow%4)+'/4');
        mark('firTree',p,active&&!fest.treeDone,treeSpot?ground(treeSpot.x,treeSpot.z)+2.4:0,fest.tree+'/5');
        mark('iceFish',p,active&&!fest.fishDone,riverLevel+1.5,'');
    }
    return {update,guide:lead,spots,state:fest};
}
if(typeof module!=='undefined')module.exports={WinterFest};
