'use strict';
// Детский парк с аттракционами (walk/fun-park.js).
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const THREE=require('../walk/three.min.js'),WALK=path.join(__dirname,'../walk');
const {funPark:F,createFunPark}=require('../walk/fun-park.js');

test('Колесо останавливается ровно кабинкой у земли, конь не выходит за помост',()=>{
    for(let a=0;a<13;a+=.37){
        const {k,left}=F.nextCabin(a),q=F.cabinSeat(k,a+left);
        assert.ok(left>=0&&left<F.TAU/8+1e-6);
        assert.ok(Math.abs(q.x)<1e-6&&Math.abs(q.y-(F.at.wheel.hub-F.at.wheel.R))<1e-6,'кабинка '+k+' не внизу при '+a);
    }
    for(let i=0;i<F.horses.length;i++)for(let t=0;t<9;t+=.3){
        const q=F.horseSeat(i,t,t);
        assert.ok(Math.hypot(q.x,q.z)<F.at.carousel.r-.5);assert.ok(q.y>.3&&q.y<.7);
        // Конь смотрит туда, куда едет.
        const next=F.horseSeat(i,t+.01,t);
        assert.ok((next.x-q.x)*Math.sin(q.yaw)+(next.z-q.z)*Math.cos(q.yaw)>0);
    }
});

test('Горка: герой поднимается, едет только вниз и встаёт на землю без рывков',()=>{
    const T=F.slideTime,all=T.climb+T.sit+T.ride+T.up;let last=F.slideSeat(0),top=0;
    for(let t=.02;t<=all+.1;t+=.02){
        const q=F.slideSeat(t);
        assert.ok(Math.hypot(q.x-last.x,q.y-last.y)<.17,'рывок на '+t.toFixed(2));
        if(q.phase==='ride'&&last.phase==='ride')assert.ok(q.y<=last.y+1e-6);
        top=Math.max(top,q.y);last=q;
    }
    assert.ok(Math.abs(top-F.at.slide.deck)<.01);assert.equal(last.phase,'end');assert.ok(Math.abs(last.y)<1e-6);
});

test('Батут: прыжки растут до предела и не проваливаются под сетку',()=>{
    let low=0,high=0;for(let t=0;t<30;t+=.01){const y=F.jumpAt(t).y;low=Math.min(low,y);high=Math.max(high,y);}
    assert.ok(low>=-.13,'сетка ниже рамы');assert.ok(high>1.4&&high<=1.5);
});

test('Первый раз в день каждый аттракцион бесплатный, новый день начинается заново',()=>{
    const p=F.progress(null,'2026-1-1');assert.deepEqual(p,{day:'2026-1-1',done:[],prize:false});
    for(const r of F.rides)assert.equal(F.cost(r,p),0);
    const later=F.progress({day:'2026-1-1',done:['wheel','нет такого'],prize:true},'2026-1-1');
    assert.deepEqual(later.done,['wheel']);assert.equal(F.cost('wheel',later),F.price.wheel);assert.equal(F.cost('slide',later),0);
    assert.deepEqual(F.progress(later,'2026-1-2'),{day:'2026-1-2',done:[],prize:false});
});

// Парк без браузера: модели не грузятся, остальное строится по-настоящему.
function build(mobile,r=Math.PI,more={}){
    const element=()=>({style:{},dataset:{},addEventListener(){},removeEventListener(){},setAttribute(){},append(){},remove(){},getContext:()=>null});
    const saved={document:globalThis.document,objectActs:globalThis.objectActs,load:THREE.GLTFLoader};
    globalThis.document={createElement:element,createElementNS:element,querySelector:()=>null,getElementById:()=>null};
    THREE.GLTFLoader=class{load(){}};
    const root=new THREE.Group(),calls=[];
    globalThis.objectActs={busy:false,perform:(kind,o)=>calls.push([kind,o]),cancel(){},wake(){}};
    const park=createFunPark({THREE,root,lot:{x:260,z:92,w:50,d:40,r},ground:()=>9.3,mobile,...more});
    return {park,root,calls,end(){park.dispose();globalThis.document=saved.document;globalThis.objectActs=saved.objectActs;THREE.GLTFLoader=saved.load;}};
}
const gap=(o,x,z)=>{
    if(o.r)return Math.hypot(x-o.x,z-o.z)-o.r;
    const c=Math.cos(o.rot||0),s=Math.sin(o.rot||0),dx=x-o.x,dz=z-o.z,a=Math.abs(dx*c-dz*s)-o.hw,b=Math.abs(dx*s+dz*c)-o.hd;
    return Math.hypot(Math.max(a,0),Math.max(b,0))+Math.min(Math.max(a,b),0);
};

test('К каждому аттракциону можно подойти, вход свободен, всё внутри участка',()=>{
    for(const mobile of [false,true]){
        const b=build(mobile);
        try{
            for(const o of b.park.obstacles)assert.ok(Math.abs(o.x-260)<=25&&Math.abs(o.z-92)<=20,'вне участка '+JSON.stringify(o));
            for(const r of F.rides){
                b.calls.length=0;b.park.start(r);assert.equal(b.calls.length,1,r);
                const [kind,{approach,pose}]=b.calls[0];assert.equal(kind,'ride');assert.equal(typeof pose,'function');
                for(const o of b.park.obstacles)assert.ok(gap(o,approach.x,approach.z)>.3,r+' перекрыт '+JSON.stringify(o));
            }
            // Главная дорожка от ворот (260, 72) до колеса.
            for(let z=70;z<100;z+=.5)for(const x of [258.6,260,261.4])for(const o of b.park.obstacles)assert.ok(gap(o,x,z)>.35,'на дорожке '+x+','+z);
        }finally{b.end();}
    }
});

test('Телефону — меньше граней, новых ламп нет, кадр идёт днём и ночью',()=>{
    const tris=[];
    for(const mobile of [false,true]){
        const b=build(mobile);
        try{
            let n=0,meshes=0;
            b.root.traverse(o=>{assert.ok(!o.isLight);if(o.isMesh){meshes++;const g=o.geometry;n+=(g.index?g.index.count:g.attributes.position.count)/3*(o.isInstancedMesh?o.count:1);}});
            tris.push(n);assert.ok(meshes<=48,'сеток '+meshes);
            for(const night of [0,1])for(let i=0;i<40;i++)b.park.update(.05,{x:260,y:9.3,z:80},{minute:night?1300:720,night,winter:false});
            b.root.traverse(o=>{if(o.isMesh&&o.geometry.attributes.position)assert.ok(o.geometry.attributes.position.array.every(Number.isFinite));});
        }finally{b.end();}
    }
    assert.ok(tris[1]<32000&&tris[1]<tris[0]*.7,tris.join());
});

test('Файлы парка на месте и лёгкие для телефона',()=>{
    const dir=path.join(WALK,'city/fun');let size=0;
    for(const f of ['models.glb','flowers.glb','paint.webp','rubber.webp','sand.webp','wood.webp',...['popcorn','cocoa',...F.rides].map(n=>'icons/'+n+'.webp')])size+=fs.statSync(path.join(dir,f)).size;
    assert.ok(size<2e6,'весит '+size);
    assert.ok(fs.existsSync(path.join(WALK,'icons/pics/balloon.webp')));
});

test('Карусель: резная, но не тяжелее для телефона',()=>{
    const b=build(true);
    try{
        const {spin,tent}=b.park.park;let n=0,meshes=0;
        spin.traverse(o=>{if(o.isMesh){meshes++;n+=(o.geometry.index?o.geometry.index.count:o.geometry.attributes.position.count)/3*(o.isInstancedMesh?o.count:1);}});
        assert.ok(meshes<=8&&n<4600,meshes+' сеток, '+n+' треугольников');   // плюс кони — одна пачка
        // Щиты карниза спрячутся вместе с шатром: иначе сверху не видно, кто катается.
        assert.equal(tent.children.length,2);assert.ok(tent.children.every(o=>o.isMesh));
    }finally{b.end();}
    const glb=fs.readFileSync(path.join(WALK,'city/fun/models.glb')),j=JSON.parse(glb.subarray(20,20+glb.readUInt32LE(12)));
    const mesh=name=>j.meshes[j.nodes.find(o=>o.name===name).mesh].primitives[0];
    assert.ok(j.accessors[mesh('horseLite').indices].count/3<=1200);
    // Маска масти и попоны живёт в прозрачности: без MASK сжатие картинок её выбрасывает.
    assert.equal(j.materials[mesh('horseLite').material].alphaMode,'MASK');
});

test('Часть города появляется, когда её картинки загрузились: иначе она чёрная',async()=>{
    const vm=require('node:vm'),order=[];let loaded;
    const context=vm.createContext({console,setTimeout,Promise,Map,Set,Math,Object,cityLots:{fun:{x:0,z:0,w:10,d:10}},prepareForScreen:async()=>{order.push('prepare');}});
    context.globalThis=context;
    vm.runInContext(fs.readFileSync(path.join(WALK,'city-parts.js'),'utf8')+';globalThis.make=createCityParts;globalThis.parts=CityParts;',context);
    context.parts.add('fun',()=>({ready:new Promise(r=>{loaded=r;}),update(){}}));
    const scene=new THREE.Scene(),city=context.make(THREE,{scene,mobile:true,shared:new Set()});
    city.update(.1,{x:0,y:0,z:0},{});
    await new Promise(r=>setTimeout(r,30));assert.equal(scene.children.length,0);assert.deepEqual(order,[]);
    loaded();await new Promise(r=>setTimeout(r,30));
    assert.equal(scene.children.length,1);assert.deepEqual(order,['prepare']);
});
