'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const {load,WALK}=require('../tools/harness');
const {ctx,world}=load();
for(const name of ['turned-soil.js','earth.js','cottage-garden.js'])
    vm.runInContext(fs.readFileSync(path.join(WALK,name),'utf8'),ctx,{filename:name});
const x=-43.5,z=71;
function fresh(){
    const store=new Map();
    ctx.localStorage={getItem:key=>store.get(key)??null,setItem:(key,v)=>store.set(key,v)};
    delete ctx.fishingPiers;
    return ctx.forestEarth(world);
}
function pass(earth,params={}){
    return earth.bladePass({x,z,edge:0,width:.49,reach:.4,travel:.10,yaw:0,quarry:true,
        capacity:20,hold:20,carry:0,fill:false,...params});
}
function dig(earth,params={},passes=180){
    let carry=0;
    for(let i=0;i<passes;i++){
        const r=pass(earth,{carry,...params});
        carry=r.carry;
        if(!r.cut)break;
    }
    return carry;
}
// Эквивалентный объём рыхлой земли. Только нетронутый пласт разрыхляется при выемке.
function balance(earth,carry){
    let net=carry;
    for(const i of earth.graded)net+=.25*(1.25*(earth.grades[i]-earth.loose[i])+earth.loose[i]);
    assert.ok(Math.abs(net)<.00003,'Потеря грунта, м³ '+net);
}
function near(a,b,tolerance=.005){
    assert.ok(Math.abs(a-b)<tolerance,a+' и '+b);
}
test('Без включения карьера предел прежний. В карьере 4 слоя и предел 8 м',()=>{
    let earth=fresh();
    dig(earth,{quarry:false});
    near(earth.quarryAt(x,z).depth,2.2);
    earth=fresh();
    assert.equal(pass(earth,{travel:0}).cut,0);
    const rocks=new Map();
    let carry=0;
    for(let i=0;i<180;i++){
        const q=earth.quarryAt(x,z);
        const r=pass(earth,{carry});carry=r.carry;
        if(!rocks.has(q.material))rocks.set(q.material,r);
    }
    assert.deepEqual([...rocks.keys()],['Дёрн','Суглинок','Песчаник','Скала']);
    const cuts=[...rocks.values()];
    for(let i=1;i<cuts.length;i++){
        assert.ok(cuts[i].cut<cuts[i-1].cut);
        assert.ok(cuts[i].resistance>cuts[i-1].resistance);
    }
    near(earth.quarryAt(x,z).depth,8);
    assert.equal(earth.hasQuarry,true);
    balance(earth,carry);
});
test('В низине JCB оставляет дно над водой с запасом на колею',()=>{
    const earth=fresh(),p={x:-7,z:31};
    const q=earth.quarryAt(p.x,p.z);
    assert.ok(q.allowed&&q.limit>0&&q.limit<2.2);
    balance(earth,dig(earth,p));
    near(earth.quarryAt(p.x,p.z).depth,q.limit);
    assert.ok(ctx.surveyHeight(world,p.x,p.z)>.12+4.38+.22);
    earth.rut(p.x,p.z,.24,1);
    earth.rutCommit();
    assert.ok(ctx.surveyHeight(world,p.x,p.z)>.12+4.38);
});
test('Обвал целого края сохраняет массу и одинаков при 15, 30, 60 Гц и после загрузки',()=>{
    function run(hz,reload){
        let earth=fresh();
        const carry=dig(earth,{width:2.4});
        for(let i=0;i<hz;i++){
            earth.soilStep(1/hz);
            if(i===0&&reload){
                earth.bladeCommit(false);earth.bladeCommit(true);
                earth=ctx.forestEarth(world);
                assert.ok(earth.hasQuarry);
            }
        }
        balance(earth,carry);
        assert.ok(earth.gradeOffset(x,z+.5)<-.1);
        assert.ok(earth.quarryAt(x,z).depth<7.9);
        return Array.from(earth.graded,k=>[k,earth.grades[k],earth.loose[k]]);
    }
    const reference=run(60,false);
    for(const hz of [15,30,60])assert.deepEqual(run(hz,true),reference);
    assert.deepEqual(run(15,false),reference);
});
test('Полный ковш отводит избыток в стороны. Выгрузка и повторный срез не создают землю',()=>{
    const earth=fresh();
    let carry=0,spilled=0;
    for(let i=0;i<80;i++){
        const r=pass(earth,{z:z+i*.1,width:2.4,reach:.55,hold:1,capacity:1.2,carry});
        carry=r.carry;spilled+=r.spilled;
        earth.soilStep(1/60);
    }
    near(carry,1);assert.ok(spilled>0);balance(earth,carry);
    const placed=earth.dumpBlade(x,z,carry,2);
    near(placed,carry);balance(earth,carry-placed);
    assert.equal(earth.quarryAt(x,z).material,'Насыпь');
    const reloaded=pass(earth).carry;
    for(let i=0;i<240;i++)earth.soilStep(1/60);
    balance(earth,reloaded);
});
test('Новые грядки, постройки и причал защищены, при нехватке места грунт остаётся на месте',()=>{
    const earth=fresh();
    pass(earth,{travel:0}); // Разрешение на участок уже в кеше.
    const key=Math.round(x)+','+z;
    for(const items of [earth.beds,earth.landscape]){
        items.set(key,{x:Math.round(x),z});earth.touch();
        assert.equal(pass(earth).cut,0);
        items.delete(key);earth.touch();
    }
    ctx.fishingPiers={deckAt:(u,v)=>v>z?5:null};
    assert.equal(pass(earth,{carry:1,hold:1,capacity:1.2}).cut,0);
    assert.equal(earth.gradeOffset(x,z),0);
    assert.equal(earth.dumpBlade(x,z+1,1,1),0);
    assert.equal(pass(earth,{z:z+1}).cut,0);
    delete ctx.fishingPiers;
});
test('Дикие растения не появляются на дне и на насыпи',()=>{
    const earth=fresh(),h=(a,b)=>ctx.surveyHeight(world,a,b);
    const near=ctx.bankPlantPatch(world,earth,h);
    const tuft=near(-65,56,12).find(p=>p.kind==='tuft'&&earth.bladeFree(p.x,p.z));
    assert.ok(tuft);
    pass(earth,{x:tuft.x,z:tuft.z});
    earth.bladeCommit(false);
    assert.ok(!near(-65,56,12).includes(tuft));
    earth.dumpBlade(tuft.x,tuft.z,1,1);
    earth.bladeCommit(false);
    assert.ok(!near(-65,56,12).includes(tuft));
});
test('Осыпь идёт порциями и сообщает направление и породу для анимации',()=>{
    const e=fresh(),v=dig(e,{width:2.4});
    e.soilStep(1/60);
    assert.ok(e.gradeOffset(x,z+.5)>-.16,'обвал всей стены за кадр');
    const chips=[];
    e.drainSlides(c=>chips.push(c));
    assert.ok(chips.some(c=>c.y>c.bottom&&c.density>0));
    e.drainSlides(()=>assert.fail('повтор обвала'));
    for(let i=0;i<180;i++)e.soilStep(1/60);
    assert.ok(e.gradeOffset(x,z+.5)<-.1);
    balance(e,v);
});
test('Плотность переносится с грунтом, меняет откос, след и сохраняется при перезагрузке',()=>{
    function pile(density){
        let e=fresh();
        near(e.dumpBlade(x,z,3,1.8,density),3);
        for(let i=0;i<180;i++)e.soilStep(1/60);
        e.bladeCommit(true);e=ctx.forestEarth(world);
        near(e.quarryAt(x,z).density,density,1);
        const q=e.wheelSoftness(x,z),h=e.gradeOffset(x,z);
        near(pass(e).density,density,1);
        return {q,h};
    }
    const sand=pile(1550),gravel=pile(2050);
    assert.ok(sand.h<gravel.h-.04);
    assert.ok(sand.q>gravel.q+.05);
});
test('Защищённая граница не служит стеной для насыпи',()=>{
    const e=fresh();
    ctx.fishingPiers={deckAt:(a,b)=>a>x?5:null};
    try{
        let placed=0;
        for(let i=0;i<40;i++){
            placed+=e.dumpBlade(x,z,.5,1.7);
            e.soilStep(.1);
        }
        assert.ok(placed>0);
        assert.ok(e.gradeOffset(x,z)<.6);
        near(e.gradeOffset(x+.5,z),0);
        balance(e,-placed);
    }finally{delete ctx.fishingPiers;}
});
