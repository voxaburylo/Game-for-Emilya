'use strict';

// Земля и свой бизнес.
//
// 1. Расширение участка. Долина у дома поделена на 9 кусков земли. Сначала твой только
//    средний кусок у реки («Дом»). Остальные продаются: у каждого стоит табличка
//    «Продаётся» с ценой. Купить можно только кусок, который граничит с твоей землёй.
//    Копать, сажать, строить и ставить курятник можно только на своей земле
//    (проверка globalThis.landOwns в earth.js и farm.js).
//    Если в старом сохранении уже что-то построено на чужом куске, этот кусок
//    считается купленным бесплатно: у игрока ничего не пропадает.
//
// 2. Участок под бизнес. В городе «Центр» и в каждом районе (у площадки в конце дороги)
//    продаётся участок под бизнес. Купил участок → выбрал, что открыть:
//    овощная лавка, рыбная лавка или ресторан. Лавка собрана из досок и ткани
//    с текстурами Poly Haven, ящики, корзины, лук, батат, яблоки и столики — модели
//    Poly Haven (CC0), сжатые в walk/market/.
//    Товар выкладываешь из рюкзака. Покупатели берут по одной штуке раз в полминуты,
//    даже когда тебя нет рядом (до 8 часов). Выручка копится в кассе, её забираешь у лавки.
//
// Все цены — первая прикидка (догадки), их легко поменять в landRules ниже.
const landRules=Object.freeze({
    // Земля у дома: цена за м² и надбавка за каждый уже купленный кусок.
    homePerSquareMetre:.25,homeGrowth:.2,
    // Участки под бизнес.
    cityLot:400,districtLot:200,
    // Сколько стоит открыть бизнес на своём участке.
    shops:{
        veg:{name:'Овощная лавка',emoji:'🥕',price:120,awning:['#3f6e3a','#efe7d2'],sign:'Овощи',
            note:'Продаёт урожай с огорода, яйца и чернику.',markup:1.2},
        fish:{name:'Рыбная лавка',emoji:'🐟',price:150,awning:['#2d5f8a','#eef2f2'],sign:'Рыба',
            note:'Продаёт свежую рыбу.',markup:1.25},
        food:{name:'Ресторан',emoji:'🍽️',price:350,awning:['#8a2f2a','#f3eadb'],sign:'Ресторан',
            note:'Готовит из твоих овощей и рыбы блюда и продаёт их дороже.',markup:1.6},
    },
    // Раз в сколько секунд покупатель берёт одну вещь; в городе людей больше.
    saleSeconds:{city:30,district:45},
    shelf:40,          // сколько вещей помещается на прилавке
    offlineHours:8,    // сколько часов лавка торгует без тебя
    // Улучшения лавки: цена — во сколько раз дороже самой лавки; полка, скорость покупателей, наценка.
    levels:[
        {name:'Простая',shelf:40,speed:1,price:1},
        {name:'Хорошая',cost:1,shelf:60,speed:.8,price:1.1},
        {name:'Лучшая в районе',cost:2,shelf:80,speed:.65,price:1.2},
    ],
    wearPerSale:1/3,   // износ навеса и прилавка: +1% за каждые 3 проданные вещи
    repairShare:.3,    // полный ремонт стоит 30% цены лавки
    sellerHours:24,    // с продавцом лавка торгует без тебя сутки (продавец — 8 ₵ в день в счёте за дом)
});

// Одинаковые места для 3D-лавок и для резервной карты без Three.js.
function businessLots(world,ground,wanted){
    const field=world.frontier;
    const plan=typeof cityPlan==='undefined'?null:cityPlan;
    const bizLots=[];
    if(plan){
        // В городе, у перекрёстка между офисом и больницей. Второй участок раньше лежал прямо
        // на южной улице (x 61,8–66,2): теперь он за первым, лицом к той же улице (23.12.2026).
        bizLots.push({id:'biz-city-1',place:'Центр',city:true,x:59,z:16.6,yaw:Math.PI});
        bizLots.push({id:'biz-city-2',place:'Центр',city:true,x:57.4,z:22.2,yaw:Math.PI/2});
        // В районах: рядом с круглой площадкой, где кончается дорога, лицом к ней.
        for(const e of plan.ends){
            if(wanted&&!wanted.has('biz-'+e.name))continue;
            const spot=findSpot(e);
            if(spot)bizLots.push({id:'biz-'+e.name,place:e.name,city:false,...spot});
        }
    }
    function propNear(x,z,r){
        if(!field)return false;
        for(let j=-1;j<=1;j++)for(let i=-1;i<=1;i++){
            const p=field.prop(Math.floor(x/8)+i,Math.floor(z/8)+j);
            if(p&&Math.hypot(p.x-x,p.z-z)<r)return true;
        }
        return false;
    }
    function findSpot(e){
        // Сначала ищем место, где и перед лавкой нет деревьев; если такого нет — попроще.
        for(const strict of [true,false])for(let dist=e.r+5;dist<e.r+(strict?26:16);dist+=1.5)for(let k=0;k<16;k++){
            const a=k/16*Math.PI*2+.4,x=e.x+Math.cos(a)*dist,z=e.z+Math.sin(a)*dist,yaw=Math.atan2(e.x-x,e.z-z);
            if(field&&!field.within(x,z))continue;
            if(field?.home(x,z))continue;
            const near=plan.nearest(x,z);if(near.d<near.road?.half+2.2)continue;
            if(strict?propNear(x,z,5.5)||propNear(x+Math.sin(yaw)*4,z+Math.cos(yaw)*4,4):propNear(x,z,4.2))continue;
            const hs=[[-2,-1.5],[2,-1.5],[-2,1.5],[2,1.5],[0,3]].map(([dx,dz])=>ground(x+dx,z+dz));
            if(Math.min(...hs)<riverLevel+.6||Math.max(...hs)-Math.min(...hs)>1.1)continue;
            return {x:+x.toFixed(2),z:+z.toFixed(2),yaw};
        }
        return null;
    }
    return bizLots;
}

function businessSpot(spots,owned,player){
    let best=null,distance=Infinity;
    for(const it of spots){
        if(it.type!=='biz'&&it.type!=='shop'||it.lot.basket)continue;
        const d=Math.hypot(player.x-it.x,player.z-it.z);
        if(!best||owned.has(it.lot.id)&&!owned.has(best.lot.id)||
           owned.has(it.lot.id)===owned.has(best.lot.id)&&d<distance){
            best=it;distance=d;
        }
    }
    return best;
}

// Stakes are two metres apart. Leave the shoulder open at the end of
// each run too, so the rope cannot cut across a bend in a shared lane.
function plotRoadGap(x,z){
    return typeof cityPlan!=='undefined'&&
        (cityPlan.paved(x,z)||cityPlan.near(x,z).some(r=>r.d<r.road.half+1.1));
}

function createLand(THREE,scene,{earth,ground,world,message,guide}){
    const storage='riverside.walk.land.v1',root=new THREE.Group();root.name='land';scene.add(root);
    const field=world.frontier;
    const shopKinds=landRules.shops;
    const wet=(x,z)=>ground(x,z)<riverLevel+.25;

    // ---------- куски земли у дома (клетки — целые метры, края на .5) ----------
    // Участки долины и их хозяева — в homestead.js (у каждого игрока свой участок).
    const H=globalThis.Homestead;
    const homeLots=H?H.lots:allHomeLots(world);
    const homeLotAt=(x,z)=>{
        x=Math.round(x);z=Math.round(z);
        return homeLots.find(l=>x>=l.x0&&x<=l.x1&&z>=l.z0&&z<=l.z1)||null;
    };
    const neighbours=H?H.neighbours:(a,b)=>(a.group||'home')===(b.group||'home')&&Math.abs(a.c-b.c)+Math.abs(a.r-b.r)===1;

    const bizLots=businessLots(world,ground);
    const bizPrice=l=>l.city?landRules.cityLot:landRules.districtLot;

    // ---------- сохранение ----------
    let owned=new Set(),shops={};
    // Лавки других игроков с сервера (shop-net.js): lot → {owner,nick,kind,level,stock,prices}.
    let others={};
    const view=id=>shops[id]||others[id]||null;
    let lastLand=null;
    function save(){
        try{
            if(localStorage.getItem(storage)!==lastLand)return false;
            const next=JSON.stringify({owned:[...owned],shops});
            localStorage.setItem(storage,next);lastLand=next;return true;
        }catch{return false;}
    }
    // Записываем лавку до оплаты, чтобы при отказе записи не списать деньги.
    // Если не записался кошелёк, возвращаем кассу, товары и права на место.
    function settle(cost,undo){
        const stored=save();
        if(stored&&earth.pay(cost))return true;
        undo();
        if(stored&&!save())message?.('Не удалось восстановить лавку. Проверь свободное место.');
        else message?.('Операция отменена. Проверь баланс, свободное место и другие вкладки.');
        return false;
    }
    function openBusiness(id,kind,cost){
        if(shops[id]||earth.family.coins<cost)return false;
        shops[id]={kind,stock:{},till:0,sold:0,last:Date.now(),level:0,wear:0,seller:false};
        if(id==='basket')shops[id].basket=true;
        if(!settle(cost,()=>delete shops[id]))return false;
        refresh();globalThis.BizLadder?.check();return true;
    }
    try{
        lastLand=localStorage.getItem(storage);
        const data=JSON.parse(lastLand||'null');
        if(data){
            for(const id of data.owned||[])if(bizLots.some(l=>l.id===id))owned.add(id);
            for(const [id,s] of Object.entries(data.shops||{})){
                if(!(owned.has(id)||id==='basket')||!s||!Object.hasOwn(shopKinds,s.kind))continue;
                const stock={};for(const [g,n] of Object.entries(s.stock||{}))if(Object.hasOwn(foodStock,g)&&n>0)stock[g]=Math.min(landRules.levels.at(-1).shelf,n|0);
                shops[id]={kind:s.kind,stock,till:Math.max(0,s.till|0),sold:Math.max(0,s.sold|0),last:+s.last||Date.now(),
                    level:Math.min(landRules.levels.length-1,Math.max(0,s.level|0)),wear:Math.min(100,Math.max(0,+s.wear||0)),seller:!!s.seller,hired:!!(s.hired||s.seller)};
                if(id==='basket')Object.assign(shops[id],{kind:'veg',basket:true,level:0,wear:0,seller:false});
            }
        }
    }catch{}
    // Старое сохранение: всё, что уже стоит на земле, остаётся твоим.
    function grantBuilt(){
        const spots=[];
        for(const b of earth.beds.values())if(!b.remote)spots.push([b.x,b.z]);
        for(const v of earth.landscape.values())spots.push([v.x,v.z]);
        for(const v of earth.walls.values())spots.push([v.x,v.z]);
        try{for(const c of JSON.parse(localStorage.getItem('riverside.walk.farm.v1')||'null')?.coops||[])spots.push([c.x,c.z]);}catch{}
        const ids=new Set();
        for(const [x,z] of spots){const l=homeLotAt(x,z);if(l)ids.add(l.id);}
        H?.grantLocal(ids);
    }
    // Свои участки долины берём у Homestead (он знает, кто где живёт).
    function syncHome(){
        for(const l of homeLots)owned.delete(l.id);
        for(const id of H?.mine||[])owned.add(id);
    }
    syncHome();
    H?.ready.then(()=>{if(!H.server)grantBuilt();});
    const owns=(x,z)=>{const l=homeLotAt(x,z);return l?owned.has(l.id):!H?.visiting;};   // в гостях чужая и ничья земля
    globalThis.landOwns=owns;
    // 20.12.2026 «диван и кровать в реке»: мебель можно ставить только на своём участке у дома.
    // Раньше новая вещь появлялась в точке (0,0) — это дно реки, ничей участок, — и если сразу
    // нажать «Поставить», она там и оставалась, а убрать её никто не мог (вещь ничья).
    globalThis.landFurnitureOk=(x,z)=>{const l=homeLotAt(x,z);return !!l&&owned.has(l.id);};
    // Ничья вещь под водой (не на участке и не на фундаменте) — мусор, его выбрасываем при загрузке.
    globalThis.landStray=(x,z)=>Number.isFinite(x)&&Number.isFinite(z)&&!homeLotAt(x,z)&&!earth.foundationAt?.(x,z)&&wet(x,z);
    const homeOwnedCount=()=>homeLots.filter(l=>owned.has(l.id)).length;
    // Первый участок бесплатный, каждый следующий дороже.
    const homePrice=l=>homeOwnedCount()?Math.round(l.w*l.d*landRules.homePerSquareMetre*(1+landRules.homeGrowth*(homeOwnedCount()-1))/10)*10:0;
    const takenBy=l=>H?.ownerOf(l.id)||null;
    const buyable=l=>!H?.visiting&&!owned.has(l.id)&&!takenBy(l)&&(homeOwnedCount()===0||homeOwnedCount()<homePlotRules.maxPlots&&homeLots.some(o=>owned.has(o.id)&&neighbours(o,l)));

    // Одна покупка и единая проверка границ для таблички и кошелька.
    let claiming=false;
    async function buyHome(id,expectedPrice){
        const l=homeLots.find(o=>o.id===id);
        if(claiming||!l||!buyable(l)||H&&!H.loaded||homePrice(l)!==expectedPrice)
            return {ok:false,why:'Список участков изменился. Выбери участок ещё раз.'};
        if(expectedPrice&&!earth.pay(expectedPrice))return {ok:false,why:'Не получилось оплатить участок.'};
        claiming=true;
        try{
            let res;
            try{res=H?await H.claim(id):{ok:true};}
            catch{res=H?.mine.has(id)?{ok:true}:{ok:false,why:'Нет связи. Проверь список участков.'};}
            if(!res.ok){
                if(expectedPrice&&!earth.pay(-expectedPrice)){
                    earth.family.coins+=expectedPrice;
                    return {ok:false,why:'Не удалось сохранить возврат. Проверь свободное место.'};
                }
                return res;
            }
            if(H)syncHome();else owned.add(id);
            save();refresh();
            return {ok:true};
        }finally{claiming=false;}
    }

    // ---------- материалы (те же фото-текстуры Poly Haven, что у дома и фермы) ----------
    const texLoader=new THREE.TextureLoader(),texCache=new Map();
    function tex(url,rx=1,ry=1){
        const key=url+rx+','+ry;if(texCache.has(key))return texCache.get(key);
        const t=texLoader.load(url);t.wrapS=t.wrapT=THREE.RepeatWrapping;t.repeat.set(rx,ry);
        if('colorSpace' in t)t.colorSpace=THREE.SRGBColorSpace;else t.encoding=THREE.sRGBEncoding;
        t.anisotropy=4;texCache.set(key,t);return t;
    }
    const mats={
        planks:new THREE.MeshStandardMaterial({map:tex('decor/brown_planks_05.jpg',1,1),roughness:.86}),
        oak:new THREE.MeshStandardMaterial({map:tex('decor/oak_wood_planks.jpg',1,1),roughness:.8}),
        dark:new THREE.MeshStandardMaterial({map:tex('decor/dark_wooden_planks.jpg',1,1),roughness:.85}),
        post:new THREE.MeshStandardMaterial({color:0x8a6a4a,map:tex('decor/dark_wooden_planks.jpg',.25,1),roughness:.9}),
        rope:new THREE.MeshStandardMaterial({color:0xd8c9a3,roughness:1}),
        ice:new THREE.MeshStandardMaterial({color:0xe8f2f6,roughness:.25,metalness:0}),
        fish:new THREE.MeshStandardMaterial({color:0xb4bec6,roughness:.3,metalness:.3}),
        fishBack:new THREE.MeshStandardMaterial({color:0x66737c,roughness:.4,metalness:.25}),
    };
    const cloth=new Map();
    function canvasMat(color){
        if(cloth.has(color))return cloth.get(color);
        const m=new THREE.MeshStandardMaterial({color,map:tex('market/canvas.jpg',1,1),roughness:.95,side:THREE.DoubleSide});
        cloth.set(color,m);return m;
    }
    function box(w,h,d,mat,x,y,z,parent,uvScale=1){
        const g=new THREE.BoxGeometry(w,h,d);
        // Текстура лежит по метрам, а не растягивается на всю доску.
        const uv=g.attributes.uv,n=g.attributes.normal;
        for(let i=0;i<uv.count;i++){
            const ax=Math.abs(n.getX(i)),ay=Math.abs(n.getY(i));
            const su=ax>.5?d:w,sv=ay>.5?d:h;
            uv.setXY(i,uv.getX(i)*su*uvScale,uv.getY(i)*sv*uvScale);
        }
        const m=new THREE.Mesh(g,mat);m.position.set(x,y,z);m.castShadow=m.receiveShadow=true;parent.add(m);return m;
    }
    // Одинаковые таблички («СВОБОДНО», «ПОД БИЗНЕС · цена») делят одну картинку:
    // каждая своя стоила 0,7 МБ видеопамяти, а их в долине больше пятидесяти.
    const signTextures=new Map();
    function signTexture(lines,bg='#f4ecd8',fg='#2f3a2c',w=512,h=160){
        const key=JSON.stringify([lines,bg,fg,w,h]);
        if(!signTextures.has(key))signTextures.set(key,drawSign(lines,bg,fg,w,h));
        return signTextures.get(key);
    }
    function drawSign(lines,bg,fg,w,h){
        const c=document.createElement('canvas');c.width=w;c.height=h;const g=c.getContext('2d');
        g.fillStyle=bg;g.fillRect(0,0,w,h);
        // Лёгкие волокна, чтобы табличка не выглядела пластиковой.
        g.globalAlpha=.08;for(let i=0;i<60;i++){g.fillStyle=i%2?'#000':'#fff';g.fillRect(0,Math.random()*h,w,1+Math.random()*2);}
        g.globalAlpha=1;
        if(lines.length>1){
            const title=lines[0][0];
            WalkSigns.board(g,/БИЗНЕС/.test(title)?'market':'home',title,lines.slice(1).map(line=>line[0]));
        }else{
            WalkSigns.text(g,lines[0][0],lines[0][1],w/2,h/2,w-44,fg);
            g.strokeStyle=fg;g.globalAlpha=.5;g.lineWidth=6;g.strokeRect(8,8,w-16,h-16);
        }
        const t=new THREE.CanvasTexture(c);if('colorSpace' in t)t.colorSpace=THREE.SRGBColorSpace;else t.encoding=THREE.sRGBEncoding;
        t.anisotropy=4;return t;
    }

    // ---------- модели Poly Haven (грузятся только когда нужны) ----------
    const models=new Map();
    function model(name){
        if(models.has(name))return models.get(name);
        const p=new Promise(resolve=>{
            if(!THREE.GLTFLoader){resolve(null);return;}
            new THREE.GLTFLoader().load('market/'+name+'.glb',g=>{
                const s=g.scene;s.updateMatrixWorld(true);
                s.traverse(o=>{if(o.isMesh){o.castShadow=true;o.receiveShadow=true;}});
                const b=new THREE.Box3().setFromObject(s);resolve({scene:s,size:b.getSize(new THREE.Vector3()),min:b.min.clone(),center:b.getCenter(new THREE.Vector3())});
            },undefined,()=>resolve(null));
        });
        models.set(name,p);return p;
    }
    // Ставит копию модели: ширина width по самой длинной стороне, низ на y.
    async function place(name,parent,x,y,z,width,yaw=0,tilt=0){
        const m=await model(name);if(!m)return null;
        const k=width/Math.max(m.size.x,m.size.z);
        const o=m.scene.clone();o.scale.setScalar(k);
        const holder=new THREE.Group();holder.add(o);
        o.position.set(-m.center.x*k,-m.min.y*k,-m.center.z*k);
        holder.position.set(x,y,z);holder.rotation.set(tilt,yaw,0);parent.add(holder);
        return {holder,height:m.size.y*k};
    }
    // Горка из мелких плодов: одна InstancedMesh на вид плода.
    async function pile(name,parent,cx,y,cz,w,d,size,count,seed){
        const m=await model(name);if(!m)return;
        let mesh=null;m.scene.traverse(o=>{if(!mesh&&o.isMesh)mesh=o;});if(!mesh)return;
        const k=size/Math.max(m.size.x,m.size.y,m.size.z);
        const geo=mesh.geometry.clone();geo.applyMatrix4(mesh.matrixWorld);
        geo.translate(-m.center.x,-m.center.y,-m.center.z);geo.scale(k,k,k);
        const inst=new THREE.InstancedMesh(geo,mesh.material,count);inst.castShadow=true;inst.receiveShadow=true;
        const dummy=new THREE.Object3D();let s=seed*9301+49297;
        const rnd=()=>{s=(s*9301+49297)%233280;return s/233280;};
        // Плоды лежат рядами, следующий слой — чуть уже и выше, получается горка.
        const step=size*.92;let i=0;
        for(let layer=0;i<count&&layer<4;layer++){
            const inset=layer*step*.5,cols=Math.max(1,Math.floor((w-2*inset)/step)),rows=Math.max(1,Math.floor((d-2*inset)/step));
            for(let r=0;r<rows&&i<count;r++)for(let c=0;c<cols&&i<count;c++,i++){
                dummy.position.set(cx-(cols-1)*step/2+c*step+(rnd()-.5)*step*.25,y+size*.5+layer*size*.72,cz-(rows-1)*step/2+r*step+(rnd()-.5)*step*.25);
                dummy.rotation.set(rnd()*6.28,rnd()*6.28,rnd()*6.28);dummy.scale.setScalar(.85+rnd()*.3);
                dummy.updateMatrix();inst.setMatrixAt(i,dummy.matrix);
            }
        }
        inst.count=i;
        parent.add(inst);
    }
    // Открытый ящик из досок (у ящика Poly Haven есть крышка, в него ничего не видно).
    function openCrate(parent,x,y,z,w,d,h){
        const t=.025,g=new THREE.Group();g.position.set(x,y,z);
        box(w,t,d,mats.oak,0,t/2,0,g,2);
        for(const sz of [-1,1])box(w,h,t,mats.oak,0,h/2,sz*(d/2-t/2),g,2);
        for(const sx of [-1,1])box(t,h,d-2*t,mats.oak,sx*(w/2-t/2),h/2,0,g,2);
        parent.add(g);return g;
    }
    function fishMesh(parent,x,y,z,yaw,len){
        const g=new THREE.Group();
        // Рыба лежит на боку: длина по X, ширина (спина–брюхо) по Z, толщина по Y.
        const body=new THREE.Mesh(new THREE.SphereGeometry(.5,16,8),mats.fish);body.scale.set(len,len*.13,len*.28);
        const back=new THREE.Mesh(new THREE.SphereGeometry(.5,12,6),mats.fishBack);back.scale.set(len*.86,len*.135,len*.12);back.position.z=-len*.08;
        const tail=new THREE.Mesh(new THREE.ConeGeometry(len*.14,len*.24,3),mats.fishBack);tail.rotation.z=-Math.PI/2;tail.position.x=-len*.58;tail.scale.set(1,1,.2);
        g.add(body,back,tail);g.position.set(x,y+len*.065,z);g.rotation.y=yaw;
        g.children.forEach(c=>{c.castShadow=true;});parent.add(g);
    }

    // ---------- 3D: лавки ----------
    function groundY(x,z,yaw,pts){
        const c=Math.cos(yaw),s=Math.sin(yaw);
        const hs=pts.map(([px,pz])=>ground(x+px*c+pz*s,z-px*s+pz*c));
        return {min:Math.min(...hs),avg:hs.reduce((a,b)=>a+b,0)/hs.length,max:Math.max(...hs)};
    }
    // Каркас: прилавок, стойки, полосатый тент, вывеска. Лицом к +Z (к покупателю).
    function buildStall(g,kind,place){
        const spec=shopKinds[kind],W=kind==='food'?3.6:3.0;
        const under=-1.2;  // доски уходят в землю на склоне
        // прилавок
        box(W,.95-under,.75,mats.planks,0,(.95+under)/2,.35,g);
        box(W+.12,.06,.9,mats.oak,0,.98,.37,g);
        // задняя полка-горка
        box(W-.1,1.12-under,.36,mats.planks,0,(1.12+under)/2,-.55,g);
        box(W-.1,.05,.42,mats.oak,0,1.15,-.52,g);
        // стойки
        for(const sx of [-1,1]){
            box(.09,2.35-under,.09,mats.post,sx*(W/2-.04),(2.35+under)/2,.78,g);
            box(.09,2.65-under,.09,mats.post,sx*(W/2-.04),(2.65+under)/2,-.72,g);
        }
        // тент: полосы ткани, наклон к покупателю
        const [c1,c2]=spec.awning,strips=kind==='food'?10:8,sw=(W+.3)/strips;
        const len=Math.hypot(1.9,.5),tilt=Math.atan2(.5,1.9);
        for(let i=0;i<strips;i++){
            const m=canvasMat(i%2?c2:c1);
            const p=box(sw,.02,len,m,-W/2-.15+sw*(i+.5),2.52,.12,g);p.rotation.x=tilt;
            // фестон спереди
            const f=box(sw,.24,.015,m,-W/2-.15+sw*(i+.5),2.17,1.04,g);
        }
        // вывеска
        const sign=new THREE.Mesh(new THREE.PlaneGeometry(1.7,.42),new THREE.MeshStandardMaterial({map:signTexture([[spec.sign,92]],'#f4ecd8','#2b2f26',512,128),roughness:.8}));
        sign.position.set(0,3.02,-.69);g.add(sign);
        box(1.82,.52,.05,mats.dark,0,3.02,-.72,g);
        for(const sx of [-.7,.7])box(.05,.3,.05,mats.post,sx,2.68,-.72,g);
        const back=sign.clone();back.rotation.y=Math.PI;back.position.z=-.75;g.add(back);
        return W;
    }
    async function fillGoods(goods,kind,seed){
        if(kind==='veg'){
            const fruit=[['onion',.075,80],['potato',.1,44],['apple',.08,66]];
            for(let i=0;i<3;i++){
                const x=-.95+i*.95;
                openCrate(goods,x,1.01,.4,.82,.58,.2);
                await pile(fruit[i][0],goods,x,1.15-fruit[i][1]*.5,.4,.74,.5,fruit[i][1],fruit[i][2],seed+i);
            }
            const b1=await place('basket',goods,-.8,1.17,-.52,.42);if(b1)await pile('lemon',goods,-.8,1.17+b1.height*.35,-.52,.28,.22,.07,8,seed+5);
            const b2=await place('basket',goods,.8,1.17,-.52,.42,.6);if(b2)await pile('apple',goods,.8,1.17+b2.height*.35,-.52,.28,.22,.075,8,seed+6);
            await place('crate',goods,1.75,0,.9,.6,.4);
        }else if(kind==='fish'){
            box(2.7,.08,.75,mats.ice,0,1.03,.38,goods);
            for(let i=0;i<9;i++)fishMesh(goods,-1.15+i*.29,1.08,.3+(i%2)*.18,Math.PI/2+(i%3-1)*.15,.36+(i%3)*.05);
            const b=await place('basket',goods,0,1.17,-.52,.5);
            for(let i=0;i<3;i++)fishMesh(goods,-.95+i*.15,1.2,-.5,.3*i,.4);
            await place('bucket',goods,1.75,0,.95,.42);
            await place('crate',goods,-1.8,0,.85,.62,-.3);
        }else{
            openCrate(goods,-1.2,1.18,-.52,.6,.34,.16);
            await pile('potato',goods,-1.2,1.28,-.52,.54,.3,.09,16,seed+2);
            const b=await place('basket',goods,1.2,1.17,-.52,.45);if(b)await pile('apple',goods,1.2,1.17+b.height*.4,-.52,.3,.24,.075,7,seed);
        }
    }

    // ---------- 3D: таблички, колышки, верёвка ----------
    // Одна надпись — один материал на всю игру, как и её картинка в signTextures.
    const signFace=new THREE.PlaneGeometry(1.02,.5),signMaterials=new Map();
    function signMaterial(lines,color,fg){
        const map=signTexture(lines,color,fg,512,250);
        if(!signMaterials.has(map))signMaterials.set(map,new THREE.MeshStandardMaterial({map,roughness:.85}));
        return signMaterials.get(map);
    }
    function signPost(parent,x,z,yaw,lines,color='#f4ecd8',fg='#2b2f26'){
        const g=new THREE.Group();g.position.set(x,ground(x,z),z);g.rotation.y=yaw;
        // Два столбика по бокам, доска между ними, надпись с обеих сторон.
        for(const sx of [-1,1])box(.08,1.75,.08,mats.post,sx*.6,.5,0,g);
        box(1.15,.62,.05,mats.planks,0,1.05,0,g);
        const face=new THREE.Mesh(signFace,signMaterial(lines,color,fg));
        face.position.set(0,1.05,.03);g.add(face);
        const back=face.clone();back.rotation.y=Math.PI;back.position.z=-.03;g.add(back);
        g.userData.refreshFeet=WalkSigns.anchor(g,ground,earth,mats.post);
        parent.add(g);return g;
    }
    let stakes=null,signs=new THREE.Group(),shopsRoot=new THREE.Group();root.add(signs,shopsRoot);
    const peg=new THREE.CylinderGeometry(.03,.04,.8,6);peg.translate(0,.25,0);
    const ropeGeo=new THREE.BoxGeometry(1,.018,.018);
    function rebuildBorder(){
        if(stakes){root.remove(stakes);stakes.traverse(o=>o.geometry&&o.geometry!==peg&&o.geometry!==ropeGeo&&o.geometry.dispose());}
        stakes=new THREE.Group();root.add(stakes);
        // Края своей земли, за которыми лежит непроданный кусок: колышки через 2 м и верёвка.
        const posts=[],ropes=[];
        for(const l of homeLots){
            if(!owned.has(l.id))continue;
            for(const o of homeLots){
                if(owned.has(o.id)||!neighbours(l,o))continue;
                let pts=[];
                if(o.c!==l.c){const x=(o.c>l.c?l.x1:l.x0)+(o.c>l.c?.5:-.5);for(let z=l.z0-.5;z<=l.z1+.5;z+=2)pts.push([x,z]);}
                else{const z=(o.r>l.r?l.z1:l.z0)+(o.r>l.r?.5:-.5);for(let x=l.x0-.5;x<=l.x1+.5;x+=2)pts.push([x,z]);}
                let prev=null;
                for(const [x,z] of pts){
                    if(plotRoadGap(x,z)||wet(x,z)||field?.propAt?.(Math.round(x),Math.round(z))){prev=null;continue;}
                    const post=[x,ground(x,z),z];posts.push(post);
                    if(prev)ropes.push([prev,post]);
                    prev=post;
                }
            }
        }
        const pm=new THREE.InstancedMesh(peg,mats.post,Math.max(1,posts.length));pm.count=posts.length;
        const rm=new THREE.InstancedMesh(ropeGeo,mats.rope,Math.max(1,4*ropes.length));rm.count=0;
        pm.castShadow=true;stakes.add(pm,rm);
        border={pm,rm,posts,ropes};drawBorder(performance.now());
    }
    // Колышки с верёвкой техника сбивает: колышек падает туда, куда ехали, верёвка ложится на землю.
    // Сбитые колышки помним (riverside.walk.stakes.v1), пока граница не поменяется.
    let border=null,falling=0;
    const knocked=new Map();try{for(const [k,v] of JSON.parse(localStorage.getItem('riverside.walk.stakes.v1')||'[]'))knocked.set(k,{...v,t0:0});}catch{}
    const postKey=p=>p[0].toFixed(1)+','+p[2].toFixed(1);
    function postPose(p,t,d){
        const k=knocked.get(postKey(p)),f=k?(k.t0?Math.min(1,(t-k.t0)/500):1):0,a=1.35*f*f;
        d.position.set(p[0],p[1]-.05*f,p[2]);d.rotation.set(0,0,0);
        if(k){d.rotation.set(Math.cos(k.dir)*a,0,-Math.sin(k.dir)*a,'XYZ');}
        d.scale.set(1,1,1);d.updateMatrix();return f;
    }
    function drawBorder(t){
        if(!border)return;
        const {pm,rm,posts,ropes}=border,d=new THREE.Object3D();let moving=false;
        posts.forEach((p,i)=>{const f=postPose(p,t,d);if(f<1&&knocked.has(postKey(p)))moving=true;pm.setMatrixAt(i,d.matrix);});
        rm.count=0;
        ropes.forEach(([a,b])=>{
            const down=Math.max(...[a,b].map(p=>{const k=knocked.get(postKey(p));return k?(k.t0?Math.min(1,(t-k.t0)/500):1):0;}));
            // Keep the rope taut except where a ridge crosses it between stakes.
            const lift=.55-.5*down;
            let x=a[0],y=a[1]+lift,z=a[2];
            for(let i=1;i<=4;i++){
                const t=i/4,nx=a[0]+t*(b[0]-a[0]),nz=a[2]+t*(b[2]-a[2]);
                const line=a[1]+t*(b[1]-a[1])+lift;
                const ny=i===4?line:Math.max(line,ground(nx,nz)+.025);
                const dx=nx-x,dy=ny-y,dz=nz-z;
                d.position.set((x+nx)/2,(y+ny)/2,(z+nz)/2);
                d.rotation.set(0,-Math.atan2(dz,dx),Math.atan2(dy,Math.hypot(dx,dz)));
                d.scale.set(Math.hypot(dx,dy,dz),1,1);d.updateMatrix();rm.setMatrixAt(rm.count++,d.matrix);
                x=nx;y=ny;z=nz;
            }
        });
        pm.instanceMatrix.needsUpdate=rm.instanceMatrix.needsUpdate=true;
        pm.computeBoundingSphere();rm.computeBoundingSphere();
        falling=moving;
    }
    function knock(x,z,r,dx,dz,contact){
        if(!border)return 0;
        let n=0;const t=performance.now();
        for(const p of border.posts){
            if(Math.abs(p[0]-x)>r||Math.abs(p[2]-z)>r||Math.hypot(p[0]-x,p[2]-z)>r)continue;
            const k=postKey(p);if(knocked.has(k))continue;
            if(contact&&!contact(p[0],p[2],.06,.06,.35))continue;
            knocked.set(k,{dir:Math.atan2(dx,dz),t0:t});n++;
        }
        if(n){
            drawBorder(t);
            try{localStorage.setItem('riverside.walk.stakes.v1',JSON.stringify([...knocked].map(([k,{dir}])=>[k,{dir:+dir.toFixed(2)}])));}catch{}
        }
        return n;
    }
    // Табличка «Продаётся» — у края, где кусок граничит с твоей землёй.
    function homeSignSpot(l){
        const own=homeLots.find(o=>owned.has(o.id)&&neighbours(o,l));
        const cx=(l.x0+l.x1)/2,cz=(l.z0+l.z1)/2;
        let x,z,dirX=0,dirZ=0;
        if(own&&own.c!==l.c){x=own.c<l.c?l.x0+2:l.x1-2;z=cz;dirX=own.c<l.c?-1:1;}
        else if(own){z=own.r<l.r?l.z0+2:l.z1-2;x=cx;dirZ=own.r<l.r?-1:1;}
        else{x=cx;z=cz;}
        // Сдвигаемся вдоль края, пока не найдём сухое место без дерева.
        // If the whole boundary follows the drive, look one row farther
        // into the lot instead of falling back to the road shoulder.
        for(const inset of [0,2,4])for(let k=0;k<40;k++){
            const t=(k%2?1:-1)*Math.ceil(k/2)*2;
            const px=dirX?x-inset*dirX:x+t,pz=dirX?z+t:z-inset*dirZ;
            if(px<l.x0+1||px>l.x1-1||pz<l.z0+1||pz>l.z1-1)continue;
            if(!plotRoadGap(px,pz)&&!wet(px,pz)&&!wet(px-dirX*2,pz-dirZ*2)&&!world.plants.some(p=>p[2]!=='wild_grass'&&Math.hypot(p[0]-px,p[1]-pz)<1.2))return {x:px,z:pz,yaw:Math.atan2(dirX,dirZ)};
        }
        return {x,z,yaw:Math.atan2(dirX,dirZ)};
    }
    // ---------- корзинка у калитки (лестница бизнеса, ступенька 1) ----------
    // Стоит у твоей площадки под дом, там, где чужим игрокам видна табличка с ником.
    const basketRules=globalThis.GameBalance?.ladder?.basket||{shelf:10,saleSeconds:60,offlineHours:24};
    const basketPrice=(globalThis.GameBalance?.ladder?.steps||[]).find(s=>s.id==='basket')?.price??15;
    let basketCache=null;
    function basketLot(){
        const id=homeLots.find(l=>owned.has(l.id))?.id;if(!id)return null;
        const l=homeLots.find(o=>o.id===id),pad=world.homePads?.[id]||l.pad;if(!pad)return null;
        if(basketCache?.home===id)return basketCache;
        const tries=[[0,7.5,0],[0,-7.5,Math.PI],[7.5,0,Math.PI/2],[-7.5,0,-Math.PI/2]];
        const [dx,dz,yaw]=tries.find(([dx,dz])=>!wet(pad.x+dx,pad.z+dz))||tries[0];
        basketCache={id:'basket',home:id,basket:true,city:false,place:'У дома',x:pad.x+dx+1.6,z:pad.z+dz,yaw};
        return basketCache;
    }
    const hasStall=()=>bizLots.some(l=>shops[l.id]);
    const tradeLots=()=>{const b=basketLot();return b?[...bizLots,b]:bizLots;};
    const interactables=[];
    function rebuildSigns(){
        // Таблички ставим заново при каждой сверке лавок (раз в 20 с): старые доски освобождаем.
        signs.traverse(o=>{if(o.isMesh&&o.geometry!==peg&&o.geometry!==signFace)o.geometry.dispose();});
        signs.clear();interactables.length=0;
        for(const l of homeLots){
            if(owned.has(l.id))continue;
            const s=homeSignSpot(l),who=takenBy(l);
            if(who){
                // Чужой участок: просто табличка с ником хозяина, купить нельзя.
                const pad=world.homePads?.[l.id];
                if(pad&&!wet(pad.x,pad.z+7.5))signPost(signs,pad.x,pad.z+7.5,0,[['УЧАСТОК',56],[Array.from(who.nick).slice(0,16).join(''),46]],'#e8eef2');
                continue;
            }
            const ok=buyable(l),first=homeOwnedCount()===0;
            signPost(signs,s.x,s.z,s.yaw,first?[['СВОБОДНО',64],['поселиться · бесплатно',38]]:
                ok?[['ПРОДАЁТСЯ',64],[l.w+' × '+l.d+' м · '+homePrice(l)+' ₵',44]]:[['ПРОДАЁТСЯ',64],['сначала соседний',38]]);
            interactables.push({type:'home',lot:l,x:s.x,z:s.z,r:2.6});
        }
        for(const l of bizLots){
            const other=others[l.id];
            if(other&&!owned.has(l.id)){
                // Участок другого игрока: его лавка (зайти и купить) или табличка с ником.
                const c=Math.cos(l.yaw),s=Math.sin(l.yaw);
                if(other.kind)interactables.push({type:'visit',lot:l,x:l.x+s*1.5,z:l.z+c*1.5,r:2.8});
                else signPost(signs,l.x+s*1.6,l.z+c*1.6,l.yaw,[['УЧАСТОК',56],[Array.from(other.nick).slice(0,16).join(''),46]],'#e8eef2');
            }else if(!owned.has(l.id)){
                const c=Math.cos(l.yaw),s=Math.sin(l.yaw),sx=l.x+s*1.6,sz=l.z+c*1.6;
                signPost(signs,sx,sz,l.yaw,[['ПОД БИЗНЕС',60],['участок · '+bizPrice(l)+' ₵',44]],'#f6e7c4');
                interactables.push({type:'biz',lot:l,x:sx,z:sz,r:2.6});
                // колышки по углам будущего участка
                for(const [px,pz] of [[-2.2,-1.6],[2.2,-1.6],[-2.2,2],[2.2,2]]){
                    const x=l.x+px*c+pz*s,z=l.z-px*s+pz*c;
                    const m=new THREE.Mesh(peg,mats.post);m.position.set(x,ground(x,z),z);signs.add(m);
                }
            }else if(!shops[l.id]){
                const c=Math.cos(l.yaw),s=Math.sin(l.yaw),sx=l.x+s*1.6,sz=l.z+c*1.6;
                signPost(signs,sx,sz,l.yaw,[['ТВОЙ УЧАСТОК',58],['выбери бизнес',44]],'#e3efd9');
                interactables.push({type:'biz',lot:l,x:sx,z:sz,r:2.6});
            }else{
                const c=Math.cos(l.yaw),s=Math.sin(l.yaw);
                interactables.push({type:'shop',lot:l,x:l.x+s*1.5,z:l.z+c*1.5,r:2.8});
            }
        }
        const b=basketLot();
        if(b)interactables.push({type:shops.basket?'shop':'basket',lot:b,x:b.x,z:b.z,r:2.2});
    }
    const built=new Map();  // id → {group,goods,kind}
    function rebuildShops(){
        for(const [id,b] of built)if(id!=='basket'&&view(id)?.kind!==b.kind){for(const t of b.tables||[])shopsRoot.remove(t);shopsRoot.remove(b.group);built.delete(id);}
        for(const l of bizLots){
            const s=view(l.id);if(!s?.kind||built.has(l.id))continue;
            const g=new THREE.Group(),goods=new THREE.Group();g.add(goods);
            const y=groundY(l.x,l.z,l.yaw,[[-1.6,-.8],[1.6,-.8],[-1.6,.9],[1.6,.9]]);
            g.position.set(l.x,l.city?y.max:y.avg,l.z);g.rotation.y=l.yaw;
            buildStall(g,s.kind,l);fillGoods(goods,s.kind,l.x|0).catch(e=>console.warn('land: goods',e));
            const tables=[];
            if(s.kind==='food'){
                const c=Math.cos(l.yaw),sn=Math.sin(l.yaw);
                for(const [px,pz] of [[-1.3,3.1],[1.4,3.3]]){
                    const x=l.x+px*c+pz*sn,z=l.z-px*sn+pz*c;
                    place('table-set',shopsRoot,x,ground(x,z),z,1.9,l.yaw+(px>0?.4:-.3)).then(t=>{if(t?.holder)tables.push(t.holder);}).catch(()=>{});
                }
            }
            shopsRoot.add(g);built.set(l.id,{group:g,goods,kind:s.kind,tables});
        }
        buildBasket();
        showGoods();
    }
    // Ящик-подставка, на нём плетёная корзина (Poly Haven). Без покупки — пустой ящик.
    function buildBasket(){
        const l=basketLot(),key=l?l.home+(shops.basket?':on':':off'):'';
        const old=built.get('basket');
        if(old&&old.key===key)return;
        if(old){shopsRoot.remove(old.group);built.delete('basket');}
        if(!l)return;
        const g=new THREE.Group(),goods=new THREE.Group();
        g.position.set(l.x,ground(l.x,l.z),l.z);g.rotation.y=l.yaw;
        box(.8,.55,.5,mats.planks,0,.2,0,g);box(.86,.04,.56,mats.oak,0,.5,0,g);
        if(shops.basket){
            place('basket',g,0,.52,0,.55).catch(()=>{});
            g.add(goods);pile('apple',goods,0,.62,0,.36,.26,.08,9,7).catch(()=>{});
        }
        shopsRoot.add(g);built.set('basket',{group:g,goods,kind:'veg',key});
    }
    function showGoods(){for(const [id,b] of built)b.goods.visible=Object.values(view(id)?.stock||{}).some(n=>n>0);}
    function refresh(){rebuildBorder();rebuildSigns();rebuildShops();}
    H?.onChange(()=>{syncHome();refresh();});
    refresh();

    // Нельзя пройти сквозь прилавок.
    function blockMove(ox,oz,x,z){
        for(const l of bizLots){
            const sh=view(l.id);if(!sh?.kind)continue;
            const c=Math.cos(l.yaw),s=Math.sin(l.yaw),dx=x-l.x,dz=z-l.z;
            let u=dx*c-dz*s,v=dx*s+dz*c;
            const hw=(sh.kind==='food'?1.8:1.5)+.3,h0=-.8-.3,h1=.8+.3;
            if(Math.abs(u)<hw&&v>h0&&v<h1){
                const push=[[hw-u,0],[-hw-u,0],[0,h1-v],[0,h0-v]].sort((a,b)=>Math.abs(a[0]+a[1])-Math.abs(b[0]+b[1]))[0];
                u+=push[0];v+=push[1];
                x=l.x+u*c+v*s;z=l.z-u*s+v*c;
            }
        }
        return {x,z};
    }

    // ---------- торговля ----------
    const fishIds=Object.keys(fishStock),cookedIds=Object.keys(earth.family.cooked||{});
    function accepts(kind,id){
        if(kind==='veg')return Object.hasOwn(gardenCrops,id)||Object.hasOwn(farmGoods,id)||Object.hasOwn(wildGoods,id);
        if(kind==='fish')return fishIds.includes(id);
        return Object.hasOwn(gardenCrops,id)||fishIds.includes(id)||cookedIds.includes(id);
    }
    // В районе со своей специализацией (как в плане лавок) товар идёт дороже.
    function placeBonus(l,id){
        if(l.city)return 1.25;
        const veg=Object.hasOwn(gardenCrops,id),fish=fishIds.includes(id)||fishIds.some(f=>id===f+'Cooked');
        if(veg&&/ферма|луга/i.test(l.place))return 1.3;
        if(fish&&/озёр|берег/i.test(l.place))return 1.3;
        return 1;
    }
    const lvl=s=>landRules.levels[s?.level|0]||landRules.levels[0];
    const shelfOf=s=>s?.basket?basketRules.shelf:lvl(s).shelf;
    // Потрёпанная лавка торгует медленнее: с 50% износа на четверть, с 90% вдвое. Совсем не закрывается.
    const wearSlow=s=>(s?.wear||0)>=90?2:(s?.wear||0)>=50?1.25:1;
    const repairCost=s=>Math.ceil((s?.wear||0)/100*shopKinds[s.kind].price*landRules.repairShare);
    const upgradeCost=s=>{const next=landRules.levels[(s.level|0)+1];return next?Math.round(shopKinds[s.kind].price*next.cost):0;};
    const unitPrice=(l,kind,id,s=shops[l.id])=>l.basket?Math.max(1,Math.round(foodStock[id].sale)):Math.max(1,Math.round(foodStock[id].sale*shopKinds[kind].markup*placeBonus(l,id)*lvl(s).price*((earth.supply?.(id)??3)<3?1.1:1)));
    function takeFromBag(id,n){
        const f=earth.family,have=earth.quantity(id);n=Math.min(n,have);if(n<1)return 0;
        if(fishIds.includes(id))f.fishUsed[id]+=n;
        else if(Object.hasOwn(f.cooked||{},id))f.cooked[id]-=n;
        else f.harvest[id]-=n;
        return n;
    }
    const interval=l=>l.basket?basketRules.saleSeconds*1000:landRules.saleSeconds[l.city?'city':'district']*1000*lvl(shops[l.id]).speed*wearSlow(shops[l.id]);
    function tick(now=Date.now()){
        const npc=[],before=new Map();
        let sold=0;
        for(const l of tradeLots()){
            const s=shops[l.id];if(!s)continue;
            const step=interval(l);
            const hours=l.basket?basketRules.offlineHours:s.seller?landRules.sellerHours:landRules.offlineHours;
            if(now-s.last>hours*3600e3)s.last=now-hours*3600e3;
            while(now-s.last>=step){
                const id=Object.keys(s.stock).find(k=>s.stock[k]>0);
                if(!id){s.last=now;break;}
                if(!before.has(s))before.set(s,{...s,stock:{...s.stock}});
                s.stock[id]--;if(!s.stock[id])delete s.stock[id];
                s.till+=unitPrice(l,s.kind,id);s.sold++;s.last+=step;sold++;
                if(!l.basket){npc.push([l.id,id,unitPrice(l,s.kind,id)]);s.wear=Math.min(100,(s.wear||0)+landRules.wearPerSale);}

            }
        }
        if(!sold)return;
        if(!save()){
            for(const [shop,old] of before)Object.assign(shop,old);
            return;
        }
        const local=near?.lot,shop=local&&shops[local.id];
        if(before.has(shop))popCoins(local,shop.till-before.get(shop).till);
        globalThis.BizLadder?.addSold(sold,'shop');
        showGoods();if(dlg.open&&openLot)render();
        if(npc.length&&serverOn())reportSales(npc);
    }

    // ---------- лавки на сервере: их видят и в них покупают другие игроки ----------
    // Своя лавка: товар на прилавке и касса — как на сервере (сервер главный, устройство
    // только показывает и считает покупателей-жителей). Чужие — в others.
    // Лавки у каждого района свои (мест на карте 16 на 44 участка). Своя лавка всегда пишется в свой
    // район; в гостях рядом видны лавки друга (street), и покупаем в них.
    const net=typeof createShopNet==='function'?createShopNet({room:H?.visiting?globalThis.HomeHood.shops:H?.room}):null;
    const street=H?.visiting&&net?createShopNet({room:H.room}):net;
    let synced=false,syncing=null;
    const serverOn=()=>!!(net?.on()&&synced);
    const isBiz=id=>bizLots.some(l=>l.id===id);
    function fromServer(row){
        const s=row&&shops[row.lot];if(!s)return;
        if(row.kind&&row.kind!==s.kind)s.kind=row.kind;
        s.level=row.level;s.stock={...row.stock};s.till=row.till;
    }
    async function reportSales(list){
        const sum=new Map();
        for(const [lot,id,price] of list){const k=lot+'|'+id,o=sum.get(k)||{lot,id,n:0,price};o.n++;sum.set(k,o);}
        for(const o of sum.values())try{fromServer(await net.stock(o.lot,o.id,-o.n,o.price));}catch{}
        save();showGoods();if(dlg.open&&openLot)render();
    }
    // Положить вещи обратно в рюкзак (участок оказался чужим).
    const toBag=(id,n)=>n>0&&earth.receive?.(id,n);
    // Участок под бизнес, купленный на этом устройстве, на сервере уже занят другим игроком:
    // возвращаем монеты за участок, лавку, улучшения, кассу и товар.
    function refundLost(id){
        const l=bizLots.find(o=>o.id===id),s=shops[id];
        let coins=bizPrice(l);
        if(s){
            const spec=shopKinds[s.kind];coins+=spec.price+s.till;
            for(let i=1;i<=(s.level|0);i++)coins+=Math.round(spec.price*landRules.levels[i].cost);
            for(const [g,n] of Object.entries(s.stock))toBag(g,n);
        }
        delete shops[id];owned.delete(id);
        earth.family.coins+=coins;earth.touch();
        message?.('Участок в «'+l.place+'» раньше занял другой игрок. Вернули ₵ '+coins+(s&&Object.keys(s.stock).length?' и товар в рюкзак':'')+'.');
    }
    // Лавка с этого устройства впервые попадает на сервер.
    async function upload(id){
        if(!await net.claim(id))return false;
        const s=shops[id];if(!s)return true;
        if(s.till){
            const n=s.till;s.till=0;
            if(!settle(-n,()=>s.till=n))throw Error('Не удалось перенести кассу');
        }
        const stock={...s.stock}; // Ответ открытия лавки содержит пустые полки.
        fromServer(await net.open(id,s.kind,s.level|0));
        const l=bizLots.find(o=>o.id===id);
        for(const [g,n] of Object.entries(stock))if(n>0)fromServer(await net.stock(id,g,n,unitPrice(l,s.kind,g)));
        return true;
    }
    async function syncNow(){
        if(!net?.on())return false;
        const rows=await net.list();if(!rows)return false;
        const me=net.me,next={},mine=new Set(),lost=[];
        for(const r of rows){
            if(!isBiz(r.lot))continue;
            if(r.owner===me){
                mine.add(r.lot);owned.add(r.lot);
                if(r.kind&&!shops[r.lot])shops[r.lot]={kind:r.kind,stock:{},till:0,sold:0,last:Date.now(),level:0,wear:0,seller:false};
                if(r.kind)fromServer(r);
                else if(shops[r.lot])try{fromServer(await net.open(r.lot,shops[r.lot].kind,shops[r.lot].level|0));}catch{}
            }else{
                next[r.lot]=r;
                if(owned.has(r.lot))lost.push(r.lot);
            }
        }
        if(street!==net)for(const r of await street.list()||[])if(isBiz(r.lot))next[r.lot]=r;
        for(const id of lost)refundLost(id);
        for(const id of [...owned])if(isBiz(id)&&!mine.has(id)&&!next[id]){
            try{if(!await upload(id)){refundLost(id);}}catch(e){console.warn('land: shop upload',e);}
        }
        // Своя лавка на другом устройстве удалена с сервера? Нет: сервер ничего не удаляет сам.
        others=next;synced=true;save();refresh();
        if(dlg.open&&openLot)render();
        return true;
    }
    function sync(){
        if(!syncing)syncing=syncNow().catch(e=>{console.warn('land: shop sync',e);return false;}).finally(()=>{syncing=null;});
        return syncing;
    }
    Promise.resolve(H?.ready).then(sync);
    // Лавки рядом или открыто окно — раз в 20 с, как раньше. Далеко от всех лавок их не видно: раз в минуту.
    let syncedAt=Date.now(),synced1=true;
    const atShops=()=>dlg.open||!player||bizLots.some(l=>Math.hypot(player.x-l.x,player.z-l.z)<90);
    const poll=async()=>{
        if(document.hidden||!net?.on()||synced1&&!atShops()&&Date.now()-syncedAt<50000)return true;
        syncedAt=Date.now();return synced1=await sync();
    };
    if(globalThis.Calm)Calm.every(20000,poll);else setInterval(poll,20000);
    // Значки товаров: в лавке у другого игрока всё понятно без чтения.
    const goodIcons={lettuce:'🥬',wheat:'🌾',tomato:'🍅',carrot:'🥕',cabbage:'🥬',eggplant:'🍆',strawberry:'🍓',raspberry:'🫐',
        pumpkin:'🎃',corn:'🌽',pepper:'🫑',sunflower:'🌻',beet:'🟣',cucumber:'🥒',peas:'🫛',zucchini:'🥒',garlic:'🧄',watermelon:'🍉',
        egg:'🥚',bilberry:'🫐',flowers:'💐',apple:'🍎',pear:'🍐',porcini:'🍄',boletus:'🍄',chanterelle:'🍄',
        omeletCooked:'🍳',stewCooked:'🍲',fishSoupCooked:'🍲',pumpkinCooked:'🥣',mushroomCooked:'🍄',jamCooked:'🍯'};
    const goodIcon=id=>goodIcons[id]||(fishIds.includes(id)||/Cooked$/.test(id)&&fishIds.some(f=>id===f+'Cooked')?'🐟':'🧺');
    let buying=false;
    async function buyFrom(l,id,price){
        if(buying)return;
        const o=others[l.id];if(!o?.stock[id])return;
        if(earth.family.coins<price){globalThis.GameAudio?.cue?.('error');message?.('Не хватает монет.');return;}
        buying=true;render();
        try{
            const r=await street.buy(l.id,id,price);
            if(!r.serverPaid&&!earth.pay(r.price))earth.family.coins=Math.max(0,earth.family.coins-r.price);
            toBag(id,1);
            globalThis.GameAudio?.cue?.('item');
            if(r.shop)others[l.id]={...o,stock:r.shop.stock,prices:r.shop.prices,level:r.shop.level};
            showGoods();
            message?.(goodIcon(id)+' +1 · −₵ '+r.price);
        }catch(e){
            globalThis.GameAudio?.cue?.('error');
            message?.(/закончил/.test(e.message)?'Этот товар уже раскупили.':/цена/.test(e.message)?'Цена изменилась, посмотри ещё раз.':'Не получилось купить: '+e.message);
            sync();
        }finally{buying=false;render();}
    }

    // ---------- окно и кнопка у таблички ----------
    const css=document.createElement('style');css.textContent=`
#land-act{position:fixed;left:50%;transform:translateX(-50%);top:calc(max(10px,env(safe-area-inset-top)) + 132px);z-index:6;
 border:0;border-radius:999px;padding:10px 18px;min-height:44px;background:#fbfaf3;color:#24302a;font:700 15px system-ui;box-shadow:0 3px 12px #0004;white-space:nowrap}
body:has(#landscape-menu:not([hidden])) #land-act,body:has(#build-bar:not([hidden])) #land-act{display:none}
#land-dialog{border:0;border-radius:16px;padding:0;width:min(440px,94vw);max-height:90dvh;background:#fbfaf3;color:#24302a;overflow:auto}
#land-dialog::backdrop{background:#14231bcc}
#land-dialog header{position:static!important;display:flex;align-items:center;gap:8px;padding:12px 12px 6px 16px;background:none!important;box-shadow:none!important}
#land-dialog h2{margin:0;font-size:19px;flex:1}
#land-dialog header button{width:40px;height:40px;padding:0;border-radius:50%;font-size:22px;background:#eef1e8;border:0;color:#24302a}
#land-dialog .ld-body{padding:4px 16px 16px;display:flex;flex-direction:column;gap:8px;font-size:15px;line-height:1.4}
#land-dialog h3{margin:8px 0 0;font-size:16px}#land-dialog p{margin:0}#land-dialog small{color:#6b776d}
#land-dialog .ld-main{border:0;border-radius:999px;padding:11px 20px;min-height:44px;background:#2f6f4f;color:#fff;font:700 15px system-ui}
#land-dialog .ld-main:disabled{background:#b9c2b5}
#land-dialog .ld-till{display:flex;align-items:center;gap:10px;padding:10px 12px;border-radius:12px;background:#fbefc8}
#land-dialog .ld-till b{font-size:20px;flex:1}
#land-dialog .ld-cards{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px}
#land-dialog .ld-cards .ui-tile{width:100%;height:auto;min-height:120px;--tile-pic:62px}
#land-dialog .ld-cards .ui-tile-pic{grid-template-rows:minmax(0,1fr)}
#land-dialog .ld-cards .ui-tile-name{min-height:1.2em}
#land-dialog .ld-cards .ui-tile:disabled{cursor:default}
#land-dialog .ld-cards .ui-tile[data-stock]{background:#f0f8e8}
#land-dialog .ld-steps{display:flex;justify-content:center;align-items:center;gap:8px;color:#327751;font-size:23px}
#land-dialog .ld-steps img{width:56px;height:56px;min-width:0;flex-shrink:1;object-fit:contain}
#land-dialog .ld-steps img[src*=look-]{width:44px;height:52px;object-fit:cover;object-position:50% 12%;border-radius:12px}
#land-dialog .ld-saved{display:flex;align-items:center;gap:9px}#land-dialog .ld-saved img{width:34px;height:34px;object-fit:contain}
#land-dialog .ld-saved progress{flex:1;min-width:0;height:12px;appearance:none;-webkit-appearance:none;border:0;border-radius:6px;overflow:hidden;background:#e6dcc2}
#land-dialog .ld-saved progress::-webkit-progress-bar{background:#e6dcc2}#land-dialog .ld-saved progress::-webkit-progress-value{background:#f2b417}#land-dialog .ld-saved progress::-moz-progress-bar{background:#f2b417}
#land-dialog .ld-till img{width:34px;height:34px;object-fit:contain}
#land-dialog .ld-buy{align-self:center;width:min(190px,100%);height:auto;padding:10px;--tile-pic:84px}
#land-dialog .ld-buy .ui-tile-name{min-height:auto}
#land-dialog .ld-buy .ui-tile-pic{grid-template-rows:minmax(0,1fr)}
#land-dialog .ld-goods{display:flex;flex-wrap:wrap;gap:6px}
#land-dialog .ld-goods span{background:#eef1e8;border-radius:999px;padding:4px 10px;font-size:13px}
#land-dialog .ld-shelf{display:grid;grid-template-columns:repeat(auto-fill,minmax(96px,1fr));gap:8px}
#land-dialog .ld-tile{display:flex;flex-direction:column;align-items:center;gap:2px;padding:10px 6px;border-radius:14px;background:#fff;border:1px solid #dfe3d6;color:#24302a;font:700 15px system-ui}
#land-dialog .ld-tile b{font-size:44px;line-height:1.1}#land-dialog .ld-tile i{font-style:normal;color:#8a6d1f}
#land-dialog .ld-tile:disabled{opacity:.45}#land-dialog .ld-empty{font-size:44px;text-align:center}
.land-coins{position:fixed;z-index:6;pointer-events:none;font:800 18px system-ui;color:#f6d36b;text-shadow:0 2px 4px #000a;transition:transform 1.2s ease-out,opacity 1.2s ease-in;transform:translate(-50%,-50%)}`;
    document.head.append(css);
    const act=document.createElement('button');act.type='button';act.id='land-act';act.hidden=true;document.body.append(act);
    const dlg=document.createElement('dialog');dlg.id='land-dialog';dlg.setAttribute('aria-label','Участок');document.body.append(dlg);
    dlg.addEventListener('click',e=>{if(e.target===dlg)dlg.close();});
    let near=null,openLot=null;
    const coinText=n=>'₵ '+n;
    function frame(title,body){
        dlg.innerHTML=`<header><h2></h2><button type="button" aria-label="Закрыть">×</button></header><div class="ld-body"></div>`;
        dlg.querySelector('h2').textContent=title;dlg.querySelector('header button').onclick=()=>dlg.close();
        const b=dlg.querySelector('.ld-body');body(b);return b;
    }
    const el=(tag,cls,text)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(text!==undefined)e.textContent=text;return e;};
    const toy=name=>'../ui/toys/'+name+'.webp';
    const shopPics={veg:'models/harvest-carrot.png',fish:toy('fish'),food:'icons/acts/cook.webp'};
    function product(id){
        if(id==='fish')return toy('fish');
        if(id==='egg')return toy('egg');
        if(fishIds.includes(id)||['catfishCooked','perchCooked','salmonCooked'].includes(id))return 'models/catch-'+id+'.webp';
        if(Object.hasOwn(gardenCrops,id)||Object.hasOwn(wildGoods,id))return 'models/harvest-'+id+'.png';
        return toy('dish');
    }
    function steps(...images){
        const bar=el('div','ld-steps');
        for(const src of images){
            // Лица покупателей стоят рядом, без стрелок между ними.
            if(bar.childElementCount&&!(src.includes('look-')&&bar.lastChild.src?.includes('look-')))bar.append('→');
            const img=el('img');img.src=src;img.alt='';bar.append(img);
        }
        return bar;
    }
    function card(img,label,price,locked=false){
        const tile=Tile.create({img,label,price,locked});
        tile.disabled=locked;
        return tile;
    }
    // Большая плитка «купить»: картинка, слово и цена.
    function buyCard(img,label,price,locked=false){
        const buy=card(img,label,price,locked||earth.family.coins<price);
        buy.classList.add('ld-buy');return buy;
    }
    // Сколько уже есть и сколько нужно: полоска вместо фразы «не хватает».
    function saved(b,img,have,need){
        const line=el('div','ld-saved'),pic=el('img'),bar=el('progress');pic.src=img;pic.alt='';
        bar.max=need;bar.value=Math.min(have,need);line.append(pic,bar,el('b',null,Math.min(have,need)+' / '+need));b.append(line);
    }
    function render(){
        const it=openLot;if(!it)return;
        const coins=earth.family.coins;
        if(it.type==='home'){
            const l=it.lot,price=homePrice(l),ok=buyable(l),first=homeOwnedCount()===0;
            frame('🏷️ Участок «'+l.name+'»',b=>{
                // Картинками: копать, сажать, строить — и одна большая кнопка с ценой.
                b.append(steps(toy('spade'),toy('garden'),toy('house')));
                if(!first&&!ok)b.append(el('p',null,homeOwnedCount()>=homePlotRules.maxPlots?'У тебя уже '+homePlotRules.maxPlots+' участка, больше нельзя.':'Этот участок не граничит с твоей землёй. Сначала купи соседний.'));
                const buy=buyCard(toy('garden'),first?'Поселиться здесь':'Купить · '+l.w+' × '+l.d+' м',price,!ok);
                b.append(buy);if(coins<price)saved(b,toy('coins'),coins,price);
                buy.onclick=async()=>{
                    if(buy.disabled)return;
                    buy.disabled=true;
                    const res=await buyHome(l.id,price);
                    dlg.close();
                    if(!res.ok){message?.(res.why);return;}
                    message?.('Участок «'+l.name+'» теперь твой'+(price?' · потрачено ₵ '+price:'')+'.');
                };
            });
        }else if(it.type==='basket'&&!shops.basket){
            frame('🧺 Корзинка у калитки',b=>{
                b.append(steps('models/harvest-carrot.png',toy('bag'),toy('coins')));
                const buy=card('icons/garden/harvest.webp','Купити кошик',basketPrice,coins<basketPrice);
                buy.classList.add('ld-buy');
                buy.onclick=()=>{
                    if(!openBusiness('basket','veg',basketPrice))return;
                    openLot={type:'shop',lot:basketLot()};message?.('Корзинка стоит у дома! Положи в неё урожай.');render();
                };
                b.append(buy);
            });
        }else if(it.type==='biz'&&!owned.has(it.lot.id)&&!hasStall()&&globalThis.BizLadder&&!BizLadder.can('stall')){
            const need=BizLadder.need('stall');
            frame('🔒 Участок под бизнес · '+it.lot.place,b=>{
                b.append(steps('icons/garden/harvest.webp',toy('coins'),toy('market')));
                saved(b,'icons/garden/harvest.webp',BizLadder.sold,need);
                const go=el('button','ld-main','🧺 → 🏪');go.type='button';go.setAttribute('aria-label','Открыть лестницу бизнеса');
                go.onclick=()=>{dlg.close();BizLadder.open();};b.append(go);
            });
        }else if(it.type==='visit'){
            // Лавка другого игрока: большие плитки «картинка товара · цена», нажал — купил одну штуку.
            const l=it.lot,o=others[l.id];
            if(!o?.kind){dlg.close();return;}
            const spec=shopKinds[o.kind];
            frame(spec.emoji+' '+o.nick,b=>{
                const goods=Object.entries(o.stock).filter(([id,n])=>n>0&&o.prices[id]>0&&Object.hasOwn(foodStock,id));
                const wallet=el('div','ld-till');wallet.append(el('b',null,'🪙 '+coins));b.append(wallet);
                if(!goods.length){b.append(el('p','ld-empty','🧺 ∅'));return;}
                const grid=el('div','ld-shelf');
                for(const [id,n] of goods){
                    const price=o.prices[id],tile=el('button','ld-tile');tile.type='button';
                    tile.disabled=buying||coins<price;tile.setAttribute('aria-label',foodStock[id].name+', '+price+' монет');
                    tile.append(el('b',null,goodIcon(id)),el('span',null,'× '+n),el('i',null,'🪙 '+price));
                    tile.onclick=()=>buyFrom(l,id,price);
                    grid.append(tile);
                }
                b.append(grid);
            });
        }else if(it.type==='biz'&&!owned.has(it.lot.id)){
            const l=it.lot,price=bizPrice(l);
            frame('🏷️ Участок под бизнес · '+l.place,b=>{
                // В городе покупателей больше — рисуем три лица, в районе одно.
                b.append(steps(toy('backpack'),toy('market'),...(l.city?[0,2,6]:[2]).map(n=>'models/look-'+n+'.jpg'),toy('coins')));
                const buy=buyCard(toy('market'),'Купить участок',price);
                b.append(buy);if(coins<price)saved(b,toy('coins'),coins,price);
                buy.onclick=async()=>{
                    if(owned.has(l.id)||others[l.id]||buy.disabled||earth.family.coins<price)return;
                    if(serverOn()&&!l.basket){
                        if(!earth.pay(price))return;
                        buy.disabled=true;
                        let ok=false;try{ok=await net.claim(l.id);}catch(e){message?.('Нет связи, попробуй ещё раз.');}
                        if(!ok){earth.family.coins+=price;earth.touch();if(ok===false)message?.('Этот участок только что занял другой игрок. Монеты вернули.');sync();render();return;}
                        owned.add(l.id);save();
                    }else{
                        owned.add(l.id);
                        if(!settle(price,()=>owned.delete(l.id)))return;
                    }
                    refresh();message?.('Участок в «'+l.place+'» твой. Теперь выбери бизнес.');render();
                };
            });
        }else if(it.type==='biz'||it.type==='shop'&&!shops[it.lot.id]){
            const l=it.lot;
            frame('🏗️ Что открыть · '+l.place,b=>{
                const grid=el('div','ld-cards');b.append(grid);
                for(const [kind,spec] of Object.entries(shopKinds)){
                    const row=card(shopPics[kind],{veg:'Овочі',fish:'Риба',food:'Ресторан'}[kind],spec.price,coins<spec.price);
                    row.onclick=()=>{
                        if(!owned.has(l.id)||!openBusiness(l.id,kind,spec.price))return;
                        if(serverOn())net.open(l.id,kind,0).then(fromServer).catch(e=>console.warn('land: shop open on server',e));
                        openLot=interactables.find(i=>i.lot===l)||openLot;
                        message?.(spec.name+' открыта! Выложи товар из рюкзака.');render();
                    };
                    grid.append(row);
                }
            });
        }else{
            const l=it.lot,s=shops[l.id],spec=shopKinds[s.kind];
            frame(l.basket?'🧺 Корзинка у калитки':spec.emoji+' '+spec.name+' · '+l.place,b=>{
                const till=el('div','ld-till'),cash=el('img');cash.src=toy('coins');cash.alt='';till.append(cash,el('b',null,coinText(s.till)));
                const take=el('button','ld-main','Забрати');take.type='button';take.disabled=!s.till;
                take.onclick=async()=>{
                    if(!s.till||take.disabled)return;
                    if(serverOn()&&!l.basket){
                        take.disabled=true;
                        try{const r=await net.take(l.id);if(!r.serverPaid)earth.family.coins+=r.n;s.till=0;earth.touch();save();message?.('Забрали выручку · +₵ '+r.n+'.');}
                        catch{message?.('Нет связи, попробуй ещё раз.');}
                        render();return;
                    }
                    const n=s.till;s.till=0;
                    if(!settle(-n,()=>s.till=n))return;
                    message?.('Забрали выручку · +₵ '+n+'.');render();
                };
                till.append(take);b.append(till);
                const onShelf=Object.entries(s.stock).filter(([,n])=>n>0),total=onShelf.reduce((a,[,n])=>a+n,0);
                b.append(el('h3',null,(l.basket?'🧺 ':'🏪 ')+total+' / '+shelfOf(s)));
                if(onShelf.length){
                    const shelf=el('div','ld-cards');b.append(shelf);
                    for(const [id,n] of onShelf){
                        const item=card(product(id),(foodStock[id]?.name||'📦')+' × '+n,unitPrice(l,s.kind,id));
                        item.disabled=true;item.dataset.stock=id;shelf.append(item);
                    }
                }else b.append(steps(toy('bag'),l.basket?'icons/garden/harvest.webp':toy('market'),toy('coins')));
                const bag=Object.keys(foodStock).filter(id=>accepts(s.kind,id)&&earth.quantity(id)>0);
                b.append(el('h3',null,bag.length?'🎒 → '+(l.basket?'🧺':'🏪'):'🎒 У рюкзаку немає товару'));
                const stockGrid=el('div','ld-cards');b.append(stockGrid);
                for(const id of bag){
                    const n=earth.quantity(id);
                    const bonus=!l.basket&&(earth.supply?.(id)??3)<3?' +10%':'';
                    const row=card(product(id),foodStock[id].name+' × '+n+bonus,unitPrice(l,s.kind,id),total>=shelfOf(s));
                    row.dataset.product=id;
                    row.onclick=async()=>{
                        const room=shelfOf(s)-Object.values(s.stock).reduce((a,v)=>a+v,0);
                        if(serverOn()&&!l.basket){
                            // Сначала сервер, потом рюкзак: вещь не потеряется, если связи нет.
                            const want=Math.min(room,earth.quantity(id));if(want<1||row.disabled)return;
                            row.disabled=true;const before=s.stock[id]||0;
                            try{
                                const r=await net.stock(l.id,id,want,unitPrice(l,s.kind,id));
                                const moved=takeFromBag(id,Math.min(want,Math.max(0,(r?.stock[id]||0)-before)));
                                if(!total)s.last=Date.now();
                                fromServer(r);earth.touch();save();rebuildShops();
                                if(moved<want&&r)message?.('На прилавок поместилось '+moved+'.');
                            }catch{message?.('Нет связи, попробуй ещё раз.');}
                            render();return;
                        }
                        const f=earth.family,bag=fishIds.includes(id)?f.fishUsed:Object.hasOwn(f.cooked,id)?f.cooked:f.harvest;
                        const old=bag[id],stock={...s.stock},last=s.last;
                        const moved=takeFromBag(id,Math.min(room,earth.quantity(id)));if(!moved)return;
                        if(!total)s.last=Date.now();
                        s.stock[id]=(s.stock[id]||0)+moved;
                        if(!settle(0,()=>{bag[id]=old;s.stock=stock;s.last=last;}))return;
                        rebuildShops();render();
                    };
                    stockGrid.append(row);
                }
                if(l.basket){
                    const need=globalThis.BizLadder?.need('stall')||20;
                    b.append(el('b',null,'🧺 '+Math.min(need,globalThis.BizLadder?.sold??s.sold)+' / '+need+' → 🏪'));
                    return;
                }
                const sellerOk=!globalThis.BizLadder||BizLadder.can('seller');
                b.append(el('h3',null,'🏪 '+lvl(s).name+' · 🛠️ '+Math.round(100-(s.wear||0))+'%'));
                const actions=el('div','ld-cards');b.append(actions);
                const fix=repairCost(s);
                if(fix>0){
                    const row=card(toy('tools'),'Полагодити',fix,coins<fix||(s.wear||0)<5);
                    row.onclick=()=>{const c=repairCost(s),wear=s.wear;if(row.disabled||c!==fix)return;
                        s.wear=0;if(!settle(c,()=>s.wear=wear))return;message?.('Лавка как новая · потрачено ₵ '+c+'.');render();};
                    actions.append(row);
                }
                const up=upgradeCost(s),next=landRules.levels[(s.level|0)+1];
                if(next){
                    const row=card(toy('market'),'⬆ '+next.shelf+' · +'+Math.round((next.price-1)*100)+'%',up,coins<up||!sellerOk);
                    row.setAttribute('aria-label','Поліпшити крамничку · '+up+' ₵');
                    row.onclick=()=>{const c=upgradeCost(s),level=s.level,wear=s.wear;if(row.disabled||!c||c!==up)return;
                        s.level++;s.wear=0;if(!settle(c,()=>{s.level=level;s.wear=wear;}))return;globalThis.BizLadder?.check();rebuildShops();
                        if(serverOn())net.open(l.id,s.kind,s.level).then(fromServer).catch(e=>console.warn('land: shop upgrade on server',e));message?.('Лавка улучшена: «'+lvl(s).name+'»!');render();};
                    actions.append(row);
                }else b.append(el('p',null,'⭐ Лавка улучшена до самого высокого уровня.'));
                const hire=card('models/mark-portrait.jpg',s.seller?'✓ Відпустити':'Продавець · 8 ₵/день',0,!sellerOk&&!s.seller);
                hire.onclick=()=>{if(hire.disabled)return;const hired=s.hired;s.seller=!s.seller;s.hired=true;if(!save()){s.seller=!s.seller;s.hired=hired;return;}globalThis.BizLadder?.check();message?.(s.seller?'Продавец нанят.':'Продавец ушёл домой.');render();};
                actions.append(hire);
                b.append(el('small',null,'Без тебе крамничка працює 8 годин, із продавцем — 24. Зарплата додається до рахунку за дім.'));
                if(!sellerOk)b.append(el('small',null,'🔒 '+BizLadder.sold+' / '+BizLadder.need('seller')+' → ⭐'));
            });
        }
    }
    act.onclick=()=>{if(!near)return;openLot=near;render();if(!dlg.open)dlg.showModal();if(near.type==='visit')sync();};
    dlg.addEventListener('close',()=>{openLot=null;});

    function label(it){
        if(it.type==='visit'){const o=others[it.lot.id];return (o?.kind?shopKinds[o.kind].emoji:'🛒')+' '+(o?.nick||'');}
        if(it.type==='basket')return '🧺 '+basketPrice+' ₵';
        if(it.lot?.basket){const s=shops.basket;return '🧺'+(s?.till?' · '+s.till+' ₵':'');}
        if(it.type==='home')return homeOwnedCount()?'🏷️ Купить участок · '+homePrice(it.lot)+' ₵':'🏡 Поселиться здесь · бесплатно';
        if(it.type==='biz')return owned.has(it.lot.id)?'🏗️ Открыть бизнес':'🏷️ Участок под бизнес · '+bizPrice(it.lot)+' ₵';
        const s=shops[it.lot.id];return shopKinds[s.kind].emoji+' '+shopKinds[s.kind].name+(s.till?' · касса '+s.till+' ₵':'');
    }
    let camera=null;
    function popCoins(l,n){
        if(!camera)return;
        const v=new THREE.Vector3(l.x,ground(l.x,l.z)+2.4,l.z).project(camera);
        if(v.z>1||Math.abs(v.x)>1||Math.abs(v.y)>1)return;
        const e=el('div','land-coins','+'+n+' ₵');e.style.left=(v.x+1)/2*innerWidth+'px';e.style.top=(1-v.y)/2*innerHeight+'px';
        document.body.append(e);requestAnimationFrame(()=>{e.style.transform='translate(-50%,-160%)';e.style.opacity='0';});
        setTimeout(()=>e.remove(),1300);
    }
    let player=null,clock=0,lastLabel='';
    let lastTerrain,lastWild;
    function update(dt,p,cam){
        player=p;
        const changed=lastTerrain!==earth.terrainRevision||lastWild!==earth.wildRevision;
        if(changed){
            lastTerrain=earth.terrainRevision;lastWild=earth.wildRevision;
            for(const obj of signs.children){
                if(obj.userData.refreshFeet)obj.userData.refreshFeet();
                else obj.position.y=ground(obj.position.x,obj.position.z);
            }
            if(border)for(const p of border.posts)p[1]=ground(p[0],p[2]);
        }
        if(changed||falling)drawBorder(performance.now());
        camera=cam||camera;clock+=dt;
        if(clock>=1){clock=0;tick();}
        let best=null,bd=Infinity;
        for(const it of interactables){const d=Math.hypot(p.x-it.x,p.z-it.z);if(d<it.r&&d<bd){bd=d;best=it;}}
        near=best;
        if(!best){if(!act.hidden)act.hidden=true;return;}
        const text=label(best);if(text!==lastLabel){act.textContent=text;lastLabel=text;}
        act.hidden=false;
    }
    // Список всех участков: пригодится карте районов и проверкам.
    const lots=()=>({home:homeLots.map(l=>({...l,owned:owned.has(l.id),buyable:buyable(l),price:homePrice(l)})),
        business:bizLots.map(l=>({...l,owned:owned.has(l.id),price:bizPrice(l),shop:shops[l.id]||null}))});
    const signSpots=()=>interactables.map(i=>({type:i.type,id:i.lot.id,x:i.x,z:i.z}));
    // Лестница бизнеса (biz-ladder.js): ступеньки 1–3 и кнопки окна.
    function show(it){if(!it?.lot)return false;openLot=it;render();if(!dlg.open)dlg.showModal();return true;}
    const basket={open(){const l=basketLot();if(!l){message?.('Сначала поселись на своём участке.');return false;}
        return show({type:shops.basket?'shop':'basket',lot:l});},get bought(){return !!shops.basket;}};
    const openShop=()=>{const l=bizLots.find(o=>shops[o.id]);return l?show({type:'shop',lot:l}):false;};
    function showBizLot(){
        if(!globalThis.BizLadder?.can('stall'))return basket.open();
        const spot=player&&businessSpot(interactables,owned,player);
        if(!spot){message?.('Вільних ділянок поки немає');return false;}
        if(Math.hypot(player.x-spot.x,player.z-spot.z)<spot.r)return show(spot);
        guide(spot,'../ui/toys/market.webp',spot.r-.4);
        return true;
    }
    const ladderQ=globalThis.BizLadder?(id,a)=>BizLadder.register(id,a):(id,a)=>(globalThis.__bizLadderQueue??=[]).push([id,a]);
    ladderQ('basket',{done:()=>!!shops.basket,open:()=>basket.open()});
    // Цена ступеньки = самое дешёвое, что можно купить на деле: участок (если своего ещё нет) и сама лавка.
    const stallPrice=()=>{
        const lots=bizLots.filter(l=>!owned.has(l.id)||!shops[l.id]).map(l=>owned.has(l.id)?0:bizPrice(l));
        return lots.length?Math.min(...lots)+Math.min(...Object.values(landRules.shops).map(s=>s.price)):0;
    };
    ladderQ('stall',{done:hasStall,price:stallPrice});
    // Продавца нанимают бесплатно (8 ₵ в день в счёте за дом). Уволил — ступенька остаётся пройденной.
    ladderQ('seller',{price:()=>-1,done:()=>bizLots.some(l=>shops[l.id]&&((shops[l.id].level|0)>0||shops[l.id].seller||shops[l.id].hired))});
    const api={knock,basket,openShop,showBizLot,get coins(){return earth.family.coins;},get stakes(){return border?.posts||[];},update,blockMove,owns,lots,buyHome,signSpots,tick,get near(){return near;}};
    globalThis.riversideLand=api;
    return api;
}
