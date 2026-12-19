'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const {load,WALK}=require('../tools/harness');
const THREE=require('../walk/three.min.js');
const {ctx,world}=load();
for(const file of ['turned-soil.js','earth.js','object-acts.js']){
    vm.runInContext(fs.readFileSync(path.join(WALK,file),'utf8'),ctx,{filename:file});
}

// Drive the game clock and delayed callbacks independently of browser frame rate.
// The caller chooses when the resident reaches the requested spot.
function garden(){
    let now=1760000000000,target=null;
    const button={},events=[],messages=[],timers=new Map();
    const beds=[-7,-6,-5].map(x=>({x,z:31,crop:'lettuce',planted:now-2000}));
    const store=new Map([['riverside.walk.earth.v1',JSON.stringify({beds})]]);
    ctx.Date={now:()=>now};
    ctx.performance={now:()=>now};
    ctx.localStorage={getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v)};
    ctx.document={addEventListener(){},head:{append(){}},body:{append(){}},createElement:()=>({querySelector:s=>s==='button'?button:{style:{}}})};
    ctx.CustomEvent=class {constructor(type,{detail}){this.detail=detail;}};
    ctx.window={dispatchEvent:e=>events.push(e.detail)};
    ctx.setTimeout=(fn,ms)=>{timers.set(fn,now+ms);return fn;};
    ctx.clearTimeout=fn=>timers.delete(fn);
    const earth=ctx.forestEarth(world),scene=new THREE.Scene(),resident=new THREE.Group();
    scene.add(resident);
    resident.position.set(-7,0,31.75);
    const actors={...THREE,GLTFLoader:class{loadAsync(){return new Promise(()=>{});}}};
    const acts=ctx.createObjectActs(actors,{scene,resident,earth,currentTarget:()=>target,
        walkTo:p=>target=p,message:msg=>messages.push(msg),react(){}});
    function tick(ms){
        for(let i=0;i<ms;i+=25){
            now+=25;
            for(const [fn,at] of timers)if(at<=now){timers.delete(fn);fn();}
            acts.update(.025);
        }
    }
    return {acts,earth,button,messages,tick,beds:beds.map(b=>earth.bedAt(b.x,b.z)),
        arrive(){resident.position.set(target.x,0,target.z);},
        moveTo:p=>target=p,get target(){return target;},
        get pours(){return events.filter(e=>e.act==='water'&&e.phase==='start').length;}};
}

test('«Хватит» после первой грядки останавливает весь полив',()=>{
    const g=garden(),[a,b]=g.beds;
    g.acts.water([a,b]);g.tick(2675);
    assert.ok(a.watered&&!b.watered);
    g.button.onclick();g.tick(900);
    assert.equal(g.target,null);
    assert.ok(!g.acts.busy&&!b.watered);
});

test('Новое место назначения между грядками сохраняется',()=>{
    const g=garden(),destination={x:3,z:12};
    g.acts.water(g.beds);g.tick(2675);
    g.moveTo(destination);g.tick(900);
    assert.equal(g.target,destination);
    assert.equal(g.pours,1);
    assert.ok(!g.acts.busy);
});

test('Предыдущий полив не перехватывает новую очередь',()=>{
    const g=garden(),[a,b,c]=g.beds;
    g.acts.water([a,b]);g.tick(2675);
    g.acts.water([b,c]);const approach=g.target;
    g.tick(900);
    assert.equal(g.target,approach);
    g.arrive();g.tick(3400);
    assert.ok(b.watered&&!c.watered);
    g.arrive();g.tick(3400);
    assert.ok(c.watered&&!g.acts.busy);
    assert.equal(g.pours,3);
});

test('Созревшую по пути грядку пропускают, соседнюю поливают один раз',()=>{
    const g=garden(),[,b,c]=g.beds;
    b.planted-=56000;
    g.acts.water([b,c]);g.tick(2200);
    g.arrive();g.tick(25);
    assert.equal(g.pours,0);
    g.arrive();g.tick(3400);
    assert.equal(g.pours,1);
    assert.ok(!b.watered&&c.watered&&!g.acts.busy);
});

test('Полив пропускает спелую, уже политую и засыпанную грядки',()=>{
    const g=garden(),[a,b,c]=g.beds;
    a.planted-=60000;
    assert.ok(g.earth.water(b.x,b.z));
    assert.ok(g.earth.fillBeds([c]));
    g.acts.water(g.beds);g.tick(25);
    assert.equal(g.pours,0);
    assert.ok(!g.acts.busy&&!g.target);
    assert.doesNotMatch(g.messages.join(' '),/Огород полит/);
});

test('Если сохранение не удалось, полив не объявляет успех и не идёт дальше',()=>{
    const g=garden(),[a,b]=g.beds;
    ctx.localStorage.setItem=()=>{throw new Error('Storage full');};
    g.acts.water([a,b]);g.tick(3500);
    assert.ok(!a.watered&&!b.watered);
    assert.match(g.messages.join(' '),/не удалось/i);
    assert.ok(!g.acts.busy&&!g.target);
});

test('Созревание во время полива не даёт ложного сообщения об ускорении роста',()=>{
    const g=garden(),[a]=g.beds;
    a.planted-=57000;
    g.acts.water([a]);g.tick(3500);
    assert.equal(g.earth.growth(a),1);
    assert.doesNotMatch(g.messages.join(' '),/Огород полит|быстрее/);
    assert.ok(!a.watered&&!g.acts.busy);
});

test('Новое касание у самой грядки не запускает отменённый полив',()=>{
    const g=garden(),destination={x:9,z:8};
    g.acts.water(g.beds);
    g.moveTo(destination);g.tick(50);
    assert.equal(g.target,destination);
    assert.equal(g.pours,0);
});

test('После ошибки сохранения одной грядки нет ни ускорения, ни сообщения об успехе',()=>{
    const g=garden(),[a]=g.beds,planted=a.planted;
    ctx.localStorage.setItem=()=>{throw new Error('Storage full');};
    g.acts.water([a]);g.tick(3500);
    assert.equal(a.planted,planted);
    assert.doesNotMatch(g.messages.join(' '),/Огород полит|быстрее/);
    assert.match(g.messages.join(' '),/не удалось/i);
});

test('На трёх грядках расходуется по одному поливу, результат сохраняется после загрузки',()=>{
    const g=garden(),start=g.beds[0].planted;
    g.acts.water(g.beds);
    for(let i=0;i<3;i++){
        g.arrive();g.tick(3400);
        assert.equal(g.pours,i+1);
        assert.equal(g.beds.filter(b=>b.watered).length,i+1);
    }
    assert.ok(!g.acts.busy&&!g.target);
    const reloaded=ctx.forestEarth(world);
    for(const bed of g.beds){
        const saved=reloaded.bedAt(bed.x,bed.z);
        assert.equal(saved.watered,bed.watered);
        assert.equal(saved.planted,start-15000);
    }
});

test('Новая команда полить дерево завершает обход, дерево получает воду ровно один раз',()=>{
    const g=garden(),[a,b]=g.beds;
    g.acts.water(g.beds);g.tick(2675);
    const spot={x:a.x,z:a.z+.75,yaw:0,pose:'stand'};
    let tree=0;
    g.acts.perform('water',{spot,approach:spot,seconds:2.6,prop:'can',done:()=>tree++});
    g.tick(3500);
    assert.equal(tree,1);
    assert.ok(a.watered&&!b.watered&&!g.acts.busy&&!g.target);
});

test('Отмена с джойстика при опускании лейки прекращает полив следующих грядок',()=>{
    const g=garden(),[a,b]=g.beds;
    g.acts.water(g.beds);g.tick(2675);
    g.acts.cancel();g.tick(900);
    assert.ok(a.watered&&!b.watered&&!g.acts.busy&&!g.target);
});
