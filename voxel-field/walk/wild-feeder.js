'use strict';
// Кормушка для лесных зверей. Ставится из «Предметов» (вкладка «Лесные звери»)
// где угодно на улице. Коснись её — можно положить еду из рюкзака: морковь, капусту,
// яблоки, чернику… Голодные звери, которые уже немного доверяют людям, приходят
// сами и едят (мозг зверей — wildlife.js, feederFor/eatAt).
// Модель собрана из простых форм с фото-текстурами Poly Haven (CC0):
// столбы — bark_brown_02, доски — brown_planks_09, крыша — roof_planks, сено — thatch_roof_angled.
// Лицом (+Z) — как у остальной мебели. Еда в корыте — модели Poly Haven (market/apple.glb, pear.glb)
// и простые формы для моркови, капусты и прочего.

if(typeof furnitureSpecial!=='undefined')furnitureSpecial.wild_feeder=60;
// Что можно положить в кормушку. Овощи и ягоды — лошади, косулям, оленю и медведю,
// рыба и яйца — лисе, волку, хаски и медведю.
const feederFish=['fish','perch','roach','crucian','bream','carp','trout','pike','zander','salmon','catfish'];
const feederFoods=['carrot','cabbage','lettuce','corn','wheat','apple','pear','bilberry','raspberry','strawberry','beet','potato','egg',...feederFish];
const feederCapacity=12;

(globalThis.furnitureBuilds||(globalThis.furnitureBuilds={})).wild_feeder=function(THREE,{wood}){
    const g=new THREE.Group();
    const bark=wood('bark_brown_02',[1,2]),boards=wood('brown_planks_09',[1,1]),roof=wood('roof_planks',[1,1]),hay=wood('thatch_roof_angled',[1,1]);
    hay.color=new THREE.Color(0xfff2c8);hay.side=THREE.DoubleSide;roof.color=new THREE.Color(0x9c9890);
    const add=(geo,mat,x,y,z,rx=0,ry=0,rz=0)=>{const m=new THREE.Mesh(geo,mat);m.position.set(x,y,z);m.rotation.set(rx,ry,rz);g.add(m);return m;};
    const W=1.5,D=.9,H=1.72;
    // четыре столба из неошкуренных брёвен, чуть разной толщины
    for(const [x,z,r] of [[-W/2,-D/2,.065],[W/2,-D/2,.06],[-W/2,D/2,.06],[W/2,D/2,.068]])add(new THREE.CylinderGeometry(r*.9,r,H,10),bark,x,H/2,z);
    // двускатная крыша из досок, конёк вдоль кормушки
    const slope=.62,tilt=.62;
    for(const s of [-1,1]){
        add(new THREE.BoxGeometry(W+.36,.035,slope),roof,0,H+.17-Math.sin(tilt)*slope/2+.02,s*Math.cos(tilt)*slope/2,s*tilt,0,0);
    }
    add(new THREE.CylinderGeometry(.05,.05,W+.4,8),bark,0,H+.2,0,0,0,Math.PI/2);          // конёк
    for(const z of [-D/2,D/2])add(new THREE.BoxGeometry(W+.16,.09,.07),boards,0,H-.03,z);  // обвязка под крышей
    // ясли для сена: две решётки, сходятся книзу буквой V
    const rackTop=1.45,rackLow=.74,open=.3,lean=Math.atan2(open,rackTop-rackLow),slant=Math.hypot(open,rackTop-rackLow);
    for(const s of [-1,1]){
        add(new THREE.BoxGeometry(W,.06,.05),boards,0,rackTop,s*open);
        for(let i=0;i<9;i++){
            const x=-W/2+.12+i*(W-.24)/8;
            add(new THREE.BoxGeometry(.035,slant,.03),boards,x,(rackTop+rackLow)/2,s*open/2,s*lean,0,0);
        }
    }
    add(new THREE.BoxGeometry(W,.05,.08),boards,0,rackLow,0);
    // сено в яслях: два наклонных пласта и шапка сверху, текстура соломы
    const sideHay=new THREE.PlaneGeometry(W-.1,slant-.04);sideHay.attributes.uv.array.forEach((v,i,a)=>{a[i]=i%2?v:v*3;});
    for(const s of [-1,1])add(sideHay,hay,0,(rackTop+rackLow)/2+.01,s*(open/2-.035),s*lean-Math.PI/2*0,s>0?0:Math.PI,0).rotation.x=s*lean;
    const topGeo=new THREE.PlaneGeometry(W-.1,open*2-.06);topGeo.attributes.uv.array.forEach((v,i,a)=>{a[i]=i%2?v:v*3;});
    add(topGeo,hay,0,rackTop-.015,0,-Math.PI/2,0,0);   // сверху сено видно, если смотреть с высоты
    const straw=new THREE.MeshStandardMaterial({color:0xd8c38a,roughness:1});
    let seed=7;const rnd=()=>(seed=seed*16807%2147483647)/2147483647;
    for(let i=0;i<46;i++){
        // пучки торчат между рейками
        const x=(rnd()-.5)*(W-.15),side=rnd()<.5?-1:1,u=rnd(),y=rackLow+.1+u*(rackTop-rackLow-.12);
        const z=side*(open*(y-rackLow)/(rackTop-rackLow)+.01);
        const l=.07+rnd()*.1;
        add(new THREE.CylinderGeometry(.0025,.004,l,3),straw,x,y-.02,z+side*l*.3,side*(1.1+rnd()*.5),rnd()*3,(rnd()-.5)*.6);
    }
    // корыто для овощей под яслями
    const ty=.42,tw=W-.06,td=.46;
    add(new THREE.BoxGeometry(tw,.04,td),boards,0,ty,0);
    for(const s of [-1,1])add(new THREE.BoxGeometry(tw,.14,.035),boards,0,ty+.07,s*td/2);
    for(const s of [-1,1])add(new THREE.BoxGeometry(.035,.14,td),boards,s*tw/2,ty+.07,0);
    for(const sx of [-1,1])for(const sz of [-1,1])add(new THREE.BoxGeometry(.05,ty,.05),boards,sx*(tw/2-.08),ty/2,sz*(td/2-.05));   // ножки корыта
    // клочки сена на земле
    for(let i=0;i<18;i++){const m=add(new THREE.CylinderGeometry(.003,.004,.12+rnd()*.08,3),straw,(rnd()-.5)*W*1.2,.01,(rnd()-.5)*D*1.3,Math.PI/2,rnd()*6,0);m.rotation.z=rnd()*6;}
    const food=new THREE.Group();food.name='feeder-food';food.position.y=ty+.02;g.add(food);
    return g;
};

function createWildFeeder(THREE,{furniture,wildlife,earth,message,collision}){
    const storage='riverside.walk.feeders.v1';
    let stock={};
    try{stock=JSON.parse(localStorage.getItem(storage))||{};}catch{}
    const save=()=>{try{localStorage.setItem(storage,JSON.stringify(stock));}catch{}};
    const keyOf=item=>Math.round(item.x*2)+','+Math.round(item.z*2);
    const items=()=>(furniture.items||[]).filter(o=>o.id==='wild_feeder'&&o.obj);
    // Кормушку переставили — еда едет вместе с ней (запас записан по месту).
    const places=new WeakMap();
    function follow(){
        for(const item of items()){
            const k=keyOf(item),old=places.get(item);places.set(item,k);
            if(!old||old===k||!stock[old])continue;
            if(items().some(o=>o!==item&&keyOf(o)===old))continue;
            const to=stock[k]||(stock[k]={});
            for(const [id,n] of Object.entries(stock[old]))to[id]=(to[id]||0)+n;
            delete stock[old];save();
        }
    }
    follow();
    const label=id=>{
        const name=(typeof foodStock!=='undefined'&&foodStock[id]?.name)||id;
        return globalThis.ukTr?.(name)??name;
    };
    const count=item=>Object.values(stock[keyOf(item)]||{}).reduce((a,b)=>a+b,0);
    const glb={};
    function model(name){
        if(!glb[name]&&typeof GLTFLoader!=='undefined')glb[name]=new GLTFLoader().loadAsync('market/'+name+'.glb').then(r=>{
            const s=r.scene,b=new THREE.Box3().setFromObject(s),k=.075/Math.max(...b.getSize(new THREE.Vector3()).toArray());
            s.scale.setScalar(k);const w=new THREE.Group();w.add(s);return w;}).catch(()=>null);
        return glb[name]||Promise.resolve(null);
    }
    let fishGeo=null;
    const fishMats={};
    const fishMat=id=>fishMats[id]||(fishMats[id]=(()=>{
        const t=new THREE.TextureLoader().load('models/catch-'+(id==='fish'?'roach':id)+'.webp');t.colorSpace=THREE.SRGBColorSpace;
        return new THREE.MeshStandardMaterial({map:t,alphaTest:.4,side:THREE.DoubleSide,roughness:.5});})());
    const mats={};
    const mat=(c,r=.7)=>mats[c]||(mats[c]=new THREE.MeshStandardMaterial({color:c,roughness:r}));
    // Простые формы для того, у чего нет своей модели.
    function piece(id){
        const g=new THREE.Group();
        if(id==='carrot'){
            const root=new THREE.Mesh(new THREE.ConeGeometry(.018,.15,8),mat(0xe0762a,.6));root.rotation.z=Math.PI/2;g.add(root);
            const top=new THREE.Mesh(new THREE.ConeGeometry(.02,.06,5),mat(0x4f7a2f,.9));top.rotation.z=-Math.PI/2;top.position.x=-.09;g.add(top);
        }else if(id==='cabbage'||id==='lettuce'){
            const m=new THREE.Mesh(new THREE.IcosahedronGeometry(id==='cabbage'?.065:.055,1),mat(id==='cabbage'?0x9cbf6a:0x7fb04a,.8));m.position.y=.045;m.scale.y=.85;g.add(m);
        }else if(id==='corn'){
            const m=new THREE.Mesh(new THREE.CylinderGeometry(.022,.018,.17,10),mat(0xe8c64a,.6));m.rotation.z=Math.PI/2;m.position.y=.022;g.add(m);
        }else if(id==='wheat'){
            for(let i=0;i<5;i++){const m=new THREE.Mesh(new THREE.CylinderGeometry(.004,.004,.24,3),mat(0xd8bd6e,.9));m.rotation.z=Math.PI/2;m.rotation.y=(i-2)*.12;m.position.y=.01+i*.004;g.add(m);}
        }else if(id==='egg'){
            const m=new THREE.Mesh(new THREE.SphereGeometry(.026,12,9),mat(0xf2e3cc,.6));m.scale.set(1,.95,1.3);m.position.y=.024;g.add(m);
        }else if(feederFish.includes(id)){
            // Рыба — снимок настоящей модели (как в рюкзаке), лежит в корыте.
            const m=new THREE.Mesh(fishGeo||(fishGeo=new THREE.PlaneGeometry(.26,.26)),fishMat(id));
            m.rotation.x=-1.1;m.position.y=.09;g.add(m);
        }else{
            // ягоды и прочее — горсточка
            const c={bilberry:0x2d3a6b,raspberry:0xb3263f,strawberry:0xc8282c,beet:0x6b1f35,potato:0xb08a55}[id]||0x8a6b3f;
            for(let i=0;i<7;i++){const m=new THREE.Mesh(new THREE.SphereGeometry(id==='beet'||id==='potato'?.035:.012,8,6),mat(c,.4));m.position.set((i%3-1)*.025,.012+(i>4?.02:0),(Math.floor(i/3)-1)*.025);g.add(m);}
        }
        return g;
    }
    // Копії ділять геометрію й матеріали. Запас змінюється, форма їжі — ні.
    const samples=new Map();
    async function show(item){
        const holder=item.obj?.getObjectByName('feeder-food');if(!holder)return;
        const s=stock[keyOf(item)]||{},list=[];
        for(const id of feederFoods)for(let i=0;i<(s[id]||0);i++)list.push(id);
        const want=list.join(',');if(holder.userData.shown===want)return;holder.userData.shown=want;
        holder.clear();
        for(let i=0;i<list.length;i++){
            const id=list[i];let p=null;
            if(id==='apple'||id==='pear'){const m=await model(id);if(m)p=m.clone(true);}
            if(holder.userData.shown!==want)return;
            if(!p){
                if(!samples.has(id))samples.set(id,piece(id));
                p=samples.get(id).clone(true);
            }
            const col=i%6,row=Math.floor(i/6);
            p.position.set(-.55+col*.22+(row?.1:0),row*.03,(row?.09:-.09)+((i*37)%7-3)*.01);p.rotation.y=(i*1.7)%6.28;
            holder.add(p);
        }
    }
    function put(item,id,n){
        follow();
        const k=keyOf(item),s=stock[k]||(stock[k]={});
        n=Math.min(n,feederCapacity-count(item),earth.quantity(id));
        if(n<1)return message(count(item)>=feederCapacity?'Годівниця повна.':'Цієї їжі немає в рюкзаку.');
        if(feederFish.includes(id))earth.family.fishUsed[id]=(earth.family.fishUsed[id]||0)+n;
        else earth.family.harvest[id]-=n;
        earth.touch();
        s[id]=(s[id]||0)+n;save();show(item);
        message('У годівниці: '+label(id).toLowerCase()+' ×'+n+'. Звірі, які вже трохи довіряють тобі, прийдуть поїсти, коли зголодніють.');
    }
    // Для мозга зверей: список кормушек с едой.
    wildlife.setFeeders(()=>items().filter(item=>count(item)>0).map(item=>({
        x:item.x,z:item.z,r:.85,
        reachable:a=>!collision||collision.clearInteraction(a.x,a.z,item.x,item.z,[item]),
        has:ids=>ids.some(id=>(stock[keyOf(item)]||{})[id]>0),
        take(ids){const s=stock[keyOf(item)]||{};const id=ids.find(x=>s[x]>0);if(!id)return null;
            s[id]--;if(!s[id])delete s[id];save();show(item);return id;},
    })));
    // Меню кормушки: коснись её (object-acts.js показывает эти строки).
    (globalThis.objectActExtras||(globalThis.objectActExtras={})).wild_feeder=item=>{
        follow();
        const out=[],n=count(item),s=stock[keyOf(item)]||{};
        out.push({icon:'🌾',food:n?globalThis.goodArt?.(Object.keys(s)[0]):undefined,label:n?'У годівниці: '+Object.entries(s).map(([id,c])=>label(id).toLowerCase()+' '+c).join(', '):'Годівниця порожня',disabled:true,fn(){}});
        const owned=feederFoods.filter(id=>earth.quantity(id)>0);
        // Овощи и рыба вперемешку, чтобы в коротком меню хватило места и тем и другим.
        const meat=id=>id==='egg'||feederFish.includes(id);
        const mixed=list=>{const a=list.filter(id=>!meat(id)),b=list.filter(meat),r=[];while(a.length||b.length)r.push(...a.splice(0,1),...b.splice(0,1));return r;};
        for(const id of mixed(owned).slice(0,6))out.push({icon:'➕',food:globalThis.goodArt?.(id),label:'Покласти: '+label(id).toLowerCase()+' ×'+Math.min(3,Math.max(0,feederCapacity-n),earth.quantity(id)),disabled:n>=feederCapacity,fn:()=>put(item,id,3)});
        if(!owned.length)out.push({icon:'🎒',label:'Немає їжі для звірів: морква, яблука, ягоди, риба…',disabled:true,fn(){}});
        return out;
    };
    let clock=0;
    return {update(dt){
        if((clock-=dt)>0)return;clock=1;
        follow();
        for(const item of items())show(item);
    },count,items};
}
