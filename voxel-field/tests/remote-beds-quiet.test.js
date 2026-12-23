'use strict';
// Сосед прислал дом с теми же грядками: земля не пересчитывается (earth.setRemoteBeds).
// Раньше каждая такая посылка поднимала terrainRevision, и в следующем кадре
// пересобиралась вся земля долины, маска огорода и берег (рывок на iPhone 23.12).
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {load,WALK}=require('../tools/harness');

const {ctx,world}=load();
ctx.GameBalance={beds:{start:1,perLot:0}};
for(const f of ['turned-soil.js','earth.js'])
    vm.runInContext(fs.readFileSync(path.join(WALK,f),'utf8'),ctx,{filename:f});
function game(){
    const store=new Map();
    ctx.localStorage={getItem:k=>store.get(k)??null,setItem(k,v){store.set(k,v);}};
    const earth=ctx.forestEarth(world);earth.family.tools.spade=true;
    return earth;
}

test('Те же чужие грядки ещё раз: ничего не меняется',()=>{
    const e=game(),planted=Date.now()-1e6;
    const list=()=>[{x:-18,z:30,crop:'carrot',planted},{x:-20,z:30,crop:'tomato',planted}];
    assert.ok(e.setRemoteBeds(list()));
    const bed=e.bedAt(-18,30),terrain=e.terrainRevision,revision=e.revision;
    assert.equal(e.setRemoteBeds(list()),false);
    assert.equal(e.terrainRevision,terrain);assert.equal(e.revision,revision);
    assert.equal(e.bedAt(-18,30),bed,'грядка та же');
    // Пусто и снова пусто — тоже без пересчёта.
    assert.ok(e.setRemoteBeds([]));
    const t2=e.terrainRevision;
    assert.equal(e.setRemoteBeds([]),false);assert.equal(e.terrainRevision,t2);
});

test('Сосед полил или пересадил грядку: изменение приходит',()=>{
    const e=game(),planted=Date.now()-1e6;
    e.setRemoteBeds([{x:-18,z:30,crop:'carrot',planted}]);
    const t=e.terrainRevision;
    assert.ok(e.setRemoteBeds([{x:-18,z:30,crop:'carrot',planted,watered:Date.now()}]));
    assert.ok(e.bedAt(-18,30).watered>0);
    assert.ok(e.setRemoteBeds([{x:-18,z:30,crop:'tomato',planted}]));
    assert.equal(e.bedAt(-18,30).crop,'tomato');
    assert.ok(e.terrainRevision>t);
});
