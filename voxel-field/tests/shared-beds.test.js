'use strict';
// Огород видят гости: свои грядки уходят в общую базу, чужие только показываются
// (net.js mergeHouseByOwner + earth.setRemoteBeds).
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {load,WALK}=require('../tools/harness');

const net=vm.createContext({URLSearchParams,location:{search:''}});
vm.runInContext(fs.readFileSync(path.join(WALK,'net.js'),'utf8'),net);
const owner=o=>o.x>=100?false:o.x<0?'mine':'other';

test('Грядки: свои с устройства, чужие из базы, ничьи не попадают в базу',()=>{
    const server={beds:[{x:-5,z:1,crop:'carrot'},{x:5,z:1,crop:'tomato'},{x:120,z:1}]};
    const local={beds:[{x:-6,z:1},{x:130,z:1}]};
    const out=net.mergeHouseByOwner(server,local,owner);
    assert.equal(JSON.stringify(out.beds.map(b=>b.x).sort((a,b)=>a-b)),'[-6,5]');
});

const {ctx,world}=load();
ctx.GameBalance={beds:{start:1,perLot:0}};
for(const f of ['turned-soil.js','earth.js'])
    vm.runInContext(fs.readFileSync(path.join(WALK,f),'utf8'),ctx,{filename:f});
const storage='riverside.walk.earth.v1';
function game(){
    const store=new Map();
    ctx.localStorage={getItem:k=>store.get(k)??null,setItem(k,v){store.set(k,v);}};
    const earth=ctx.forestEarth(world);earth.family.tools.spade=true;
    return {earth,read:()=>JSON.parse(store.get(storage)||'{}'),reload:()=>ctx.forestEarth(world)};
}

test('Чужая грядка видна, растёт по времени, но не сохраняется и не занимает лимит',()=>{
    const g=game(),e=g.earth,planted=Date.now()-1e9;
    assert.ok(e.setRemoteBeds([{x:-18,z:30,crop:'carrot',planted,covered:planted,weeds:2,relief:'мусор'}]));
    const b=e.bedAt(-18,30);
    assert.ok(b&&b.remote&&b.crop==='carrot'&&b.weeds===2);
    assert.equal(e.growth(b),1);
    assert.equal(e.bedRoom(),1,'лимит считает только свои грядки');
    e.save();
    assert.equal((g.read().beds||[]).length,0,'чужая грядка не пишется в сохранение игрока');
    assert.equal(g.reload().bedAt(-18,30),undefined);
    // Хозяин убрал грядку — у гостя она тоже пропадает.
    assert.ok(e.setRemoteBeds([]));
    assert.equal(e.bedAt(-18,30),undefined);
});

test('Чужая грядка не встаёт на место своей',()=>{
    const g=game(),e=g.earth;
    assert.ok(e.scoop(-17,30,{x:-15,z:29})>0);e.deposit();e.settleTurn(1);
    const mine=e.bedAt(-17,30);assert.ok(mine&&!mine.remote);
    e.setRemoteBeds([{x:-17,z:30,crop:'tomato',planted:1}]);
    assert.equal(e.bedAt(-17,30),mine);
    assert.equal(e.beds.size,1);
});
