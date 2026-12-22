'use strict';
// «Моя дорога» (walk/my-road.js) и честные мечты (dreamLock в walk/economy.js).
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {createRoad,roadSteps}=require('../walk/my-road.js');
const {createLadder}=require('../walk/biz-ladder.js');
const WALK=path.join(__dirname,'..','walk');
const empty={cells:0,walls:0,pets:0,petPrice:150,cars:0,carPrice:220,coins:0,shops:0,sold:0,sellNeed:20,shopPrice:320,friends:0,park:null};
function make(facts={},saved=null){
    const f={...empty,...facts},disk={value:saved};
    const store={load:()=>JSON.parse(disk.value),save:d=>{disk.value=JSON.stringify(d);}};
    return {f,disk,store,road:createRoad({facts:()=>f,store})};
}
const step=(road,id)=>road.view().find(s=>s.id===id);

test('новичок видит одну следующую картинку — дом',()=>{
    const {road}=make({coins:300});
    assert.deepEqual(road.view().filter(s=>s.next).map(s=>s.id),['house']);
    assert.ok(road.view().every(s=>!s.done));
});
test('дом загорается от комнаты: 4 клетки и 4 стены',()=>{
    const {f,road}=make({cells:4,walls:3});
    assert.equal(step(road,'house').done,false);
    f.walls=4;
    assert.deepEqual(road.check().map(s=>s.id),['house']);
    assert.deepEqual(road.check(),[]);
    assert.deepEqual(road.view().filter(s=>s.next).map(s=>s.id),['pet']);
});
test('зажжённая картинка не гаснет: ни после сноса, ни после перезахода',()=>{
    const {f,disk,road}=make({cells:4,walls:4});
    road.check();f.walls=0;
    assert.equal(step(road,'house').done,true);
    assert.equal(step(make({},disk.value).road,'house').done,true);
});
test('своё дело: сначала продажи, потом монеты',()=>{
    const {f,road}=make({sold:7,coins:999});
    assert.deepEqual(step(road,'biz').lock,{sold:7,need:20});
    assert.equal(step(road,'biz').part,7/20);
    f.sold=20;f.sellNeed=0;f.coins=160;
    assert.equal(step(road,'biz').lock,null);
    assert.equal(step(road,'biz').part,.5);
});
test('без аккаунта «Друг» не держит дорогу, парк появляется вместе со стройкой города',()=>{
    const {f,road}=make({cells:4,walls:4,pets:1,cars:1,shops:1,friends:null});
    assert.equal(step(road,'park'),undefined);
    assert.equal(road.view().some(s=>s.next),false);
    f.park={done:false,part:.25};
    assert.equal(step(road,'park').next,true);
    f.park={done:true,part:1};
    assert.equal(step(road,'park').done,true);
});
test('испорченное сохранение не ломает дорогу',()=>{
    assert.deepEqual(make({},'{"a":1}').road.lit,[]);
    assert.deepEqual(make({},'["house","нет такого"]').road.lit,['house']);
});
test('картинки дороги есть на диске',()=>{
    for(const s of roadSteps)assert.ok(fs.existsSync(path.join(WALK,s.pic)),s.pic);
});
test('дорога подключена раньше заданий',()=>{
    const html=fs.readFileSync(path.join(WALK,'index.html'),'utf8');
    assert.ok(html.indexOf('my-road.js')>0&&html.indexOf('my-road.js')<html.indexOf('quests.js'));
});

function lockOf(id,sold,own={}){
    const ctx=vm.createContext({console});
    vm.runInContext(fs.readFileSync(path.join(WALK,'economy.js'),'utf8'),ctx);
    const {GameBalance}=(()=>{const c=vm.createContext({console});vm.runInContext(fs.readFileSync(path.join(WALK,'prices.js'),'utf8'),c);return {GameBalance:vm.runInContext('GameBalance',c)};})();
    let data={sold,stage:0};
    const ladder=createLadder({store:{load:()=>data,save:d=>{data=d;}},steps:GameBalance.ladder.steps,emit(){}});
    for(const k in own)ladder.register(k,{done:()=>own[k]});
    ctx.ladder=ladder;ctx.id=id;
    const l=vm.runInContext('dreamLock(id,ladder)',ctx);
    return l&&{...l};
}
test('ферма и лавка честно закрыты, пока продано мало',()=>{
    assert.deepEqual(lockOf('farm',30),{sold:30,need:250});
    assert.equal(lockOf('farm',250),null);
    assert.deepEqual(lockOf('shop',5),{sold:5,need:20});
    assert.equal(lockOf('shop',20),null);
    assert.equal(lockOf('bike',0),null);
});
