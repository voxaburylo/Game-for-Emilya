'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const {load,WALK}=require('../tools/harness');
const {ctx,world}=load();
for(const f of ['turned-soil.js','earth.js'])
    vm.runInContext(fs.readFileSync(path.join(WALK,f),'utf8'),ctx,{filename:f});
const x=-43.5,z=71,width=.64,capacity=.25;
const height=(u,v)=>ctx.surveyHeight(world,u,v);
function fresh(){
    const store=new Map();
    ctx.localStorage={getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v)};
    return ctx.forestEarth(world);
}
function cut(earth,options={}){
    return earth.backhoeCut({x,z,yaw:0,width,edge:0,travel:.08,capacity,carry:0,...options});
}
function near(a,b,tolerance=1e-6){
    assert.ok(Math.abs(a-b)<tolerance,a+' и '+b);
}
// Эквивалентный объём в рыхлом состоянии, включая груз ковша.
function balance(earth,carry=0){
    let net=carry;
    for(const k of earth.graded)net+=.25*(1.25*(earth.grades[k]-earth.loose[k])+earth.loose[k]);
    near(net,0,.00003);
}

test('Нет хода, контакта или места в ковше — нет среза и вала',()=>{
    const earth=fresh(),h=height(x,z);
    for(const options of [{travel:0},{travel:-.1},{carry:capacity},{edge:h+.1}]){
        const r=cut(earth,options);
        assert.equal(r.cut,0);assert.equal(r.resistance,0);
        assert.equal(r.carry,options.carry||0);
    }
    assert.equal(earth.graded.size,0);
    let carry=0;
    for(let i=0;i<10;i++)carry=cut(earth,{carry}).carry;
    assert.equal(carry,capacity);
    balance(earth,carry);
    // Кромка целиком внутри ямы. Соседние узлы выше неё, но зубья их не касаются.
    const edge=Math.max(height(x-width/2,z),height(x+width/2,z))+.02;
    assert.ok(height(x+.5,z)>edge);
    assert.equal(cut(earth,{edge}).cut,0);
    for(const k of earth.graded)assert.ok(earth.grades[k]<0&&earth.loose[k]===0);
});

test('Повторный набор с насыпи снимает рыхлый слой первым, разрыхляется только целик',()=>{
    const earth=fresh(),poured=earth.dumpBlade(x,z,.1,width);
    const start=earth.gradeOffset(x,z);
    const first=cut(earth,{width:.49,travel:.02});
    near(start-earth.gradeOffset(x,z),first.cut*4);
    assert.ok(earth.gradeOffset(x,z)>0);
    const next=cut(earth,{width:.49,travel:.12,capacity:.05,carry:first.carry});
    near(next.carry,.05);
    near(earth.gradeOffset(x,z),-(next.carry*4-start)/1.25);
    balance(earth,next.carry-poured);
});

test('Грядка, постройка, край причала и граница мира защищены по всей кромке',()=>{
    const earth=fresh(),u=Math.round(x),key=u+','+z;
    for(const items of [earth.beds,earth.landscape]){
        items.set(key,{x:u,z});earth.touch();
        assert.ok(cut(earth,{x:u-.7}).blocked);
        items.delete(key);earth.touch();
    }
    ctx.fishingPiers={deckAt:(u,v)=>v>z+.2?5:null};
    try{assert.ok(cut(earth,{yaw:Math.PI/2}).blocked);}finally{delete ctx.fishingPiers;}
    assert.ok(cut(earth,{x:world.x}).blocked);
    assert.equal(earth.graded.size,0);
});

test('В твёрдых слоях срез меньше, нагрузка выше. Глубину ограничивают 8 м и вода',()=>{
    for(const p of [{x,z},{x:-7,z:31}]){
        const earth=fresh(),limit=earth.quarryAt(p.x,p.z).limit,rocks=new Map();
        let volume=0;
        // Один узел без осыпания, чтобы проверить именно сопротивление породы и предел.
        for(let i=0;i<500;i++){
            const {material}=earth.quarryAt(p.x,p.z);
            const r=cut(earth,{...p,width:.49});
            if(!r.cut){assert.ok(r.blocked);break;}
            if(!rocks.has(material))rocks.set(material,r);
            volume+=r.cut;
        }
        if(p.x===x){
            assert.deepEqual([...rocks.keys()],['Дёрн','Суглинок','Песчаник','Скала']);
            const layers=[...rocks.values()];
            for(let i=1;i<layers.length;i++){
                assert.ok(layers[i].cut<layers[i-1].cut);
                assert.ok(layers[i].resistance>layers[i-1].resistance);
            }
            assert.equal(limit,8);
        }else assert.ok(limit>0&&limit<2);
        near(earth.quarryAt(p.x,p.z).depth,limit,.005);
        balance(earth,volume);
    }
});

// Тянем ковш к машине по дуге между узлами сетки. Зубья входят и выходят из земли.
const cx=x+.23,cz=z+.17;
function pull(earth,hz,yaw,depth){
    const y=height(cx,cz);
    let carry=0,last=y+.05;
    for(let i=1;i<=hz;i++){
        const t=i/hz,d=.9*(.5-t),edge=y+.05-depth*Math.sin(t*Math.PI);
        const travel=Math.hypot(.9/hz,edge-last);
        const r=cut(earth,{x:cx+d*Math.sin(yaw),z:cz+d*Math.cos(yaw),yaw,edge,travel,carry});
        near(r.carry-carry,r.cut);assert.ok(r.carry<=capacity);
        carry=r.carry;last=edge;earth.soilStep(1/hz);
    }
    return carry;
}
test('Кромка не пропускает грунт при повороте, неглубокий проход даёт неполный ковш',()=>{
    for(const yaw of [0,.38,Math.PI/4,Math.PI/2,2.64]){
        const volumes=[60,30,15].map(hz=>{
            const earth=fresh(),volume=pull(earth,hz,yaw,.2);
            balance(earth,volume);
            assert.ok(volume>.14&&volume<.21);
            return volume;
        });
        for(const v of volumes)near(v,volumes[0],.005);
    }
});
test('При 15, 30 и 60 Гц повторные выемки углубляют яму даже с обвалами и перезагрузкой',()=>{
    function run(hz){
        let earth=fresh(),depth=0;
        for(let i=0;i<8;i++){
            const volume=pull(earth,hz,Math.PI/4,.3);
            near(volume,capacity);
            near(earth.dumpBlade(x+4,z+2,volume,width),volume);
            earth.bladeCommit(i===4);
            if(i===4)earth=ctx.forestEarth(world);
            for(let j=0;j<hz*2;j++)earth.soilStep(1/hz);
            balance(earth);
            const next=earth.quarryAt(cx,cz).depth;
            assert.ok(next>depth);depth=next;
        }
        assert.ok(depth>.85&&earth.hasQuarry);
        assert.ok([...earth.graded].some(k=>earth.grades[k]<0&&earth.loose[k]>0));
        return depth;
    }
    const reference=run(60);
    for(const hz of [15,30])near(run(hz),reference,.015);
});

test('Последние литры распределены по всей кромке, боковой перекос отсутствует',()=>{
    const e=fresh();
    const r=cut(e,{carry:capacity-.005,x:x+.25,z:z+.25});
    near(r.carry,capacity);
    near(r.cut,.005);
    const offsets=[...e.graded].map(k=>e.grades[k]);
    assert.equal(offsets.length,4);
    near(Math.max(...offsets),Math.min(...offsets));
    balance(e,r.cut);
});
