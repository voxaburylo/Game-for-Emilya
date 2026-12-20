'use strict';
// Двое строят одновременно: сохранение не должно стирать чужую постройку,
// а своё берётся с устройства (net.js mergeHouseByOwner).
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const ctx=vm.createContext({URLSearchParams,location:{search:''}});
vm.runInContext(fs.readFileSync(path.join(__dirname,'../walk/net.js'),'utf8'),ctx);
// Участок «моего» игрока x<0, соседа x>=0; дальше x>=100 — ничья земля.
const owner=o=>o.x>=100?false:o.x<0?'mine':'other';
const f=(x,z)=>({x,z,type:'foundation'});
test('Чужая постройка из базы остаётся, своя берётся с устройства',()=>{
    const server={landscape:[f(-5,1),f(5,1),f(6,1)],walls:[],furniture:[{id:'sofa',x:5,z:1,rot:0}],orchard:[]};
    // На устройстве: свой фундамент снесён (-5), построен новый (-6); про соседский (6) устройство ещё не знает.
    const local={landscape:[f(-6,1),f(5,1)],walls:[{x:-1,z:2,axis:'x'}],furniture:[],orchard:[]};
    const out=ctx.mergeHouseByOwner(server,local,owner);
    const keys=out.landscape.map(b=>b.x).sort((a,b)=>a-b);
    assert.equal(JSON.stringify(keys),"[-6,5,6]");
    assert.equal(out.furniture.length,1,'чужой диван не пропал');
    assert.equal(out.walls.length,1);
});
test('На ничьей земле новое добавляется, ничего не теряется',()=>{
    const out=ctx.mergeHouseByOwner({landscape:[f(120,1)]},{landscape:[f(130,1)]},owner);
    assert.equal(JSON.stringify(out.landscape.map(b=>b.x).sort()),"[120,130]");
});
test('Старая логика «весь дом целиком» стирала соседа (для сравнения)',()=>{
    const server={landscape:[f(5,1),f(6,1)]},local={landscape:[f(-6,1),f(5,1)]};
    const old=local;   // раньше push() отправлял снимок устройства как есть
    assert.ok(!old.landscape.some(b=>b.x===6));
    assert.ok(ctx.mergeHouseByOwner(server,local,owner).landscape.some(b=>b.x===6));
});
test('20.12.2026: одна и та же вещь с крошечной разницей места или поворота — одна, а не две',()=>{
    const server={furniture:[{id:'steps_brick',x:-13,z:26.899999994039536,rot:0},{id:'shower_cabin',x:5,z:1,rot:3*Math.PI}]};
    const local={furniture:[{id:'steps_brick',x:-13,z:26.9,rot:0},{id:'shower_cabin',x:5,z:1,rot:Math.PI}]};
    const out=ctx.mergeHouseByOwner(server,local,o=>o.x>=100?false:'other');
    assert.equal(out.furniture.length,2);
});
