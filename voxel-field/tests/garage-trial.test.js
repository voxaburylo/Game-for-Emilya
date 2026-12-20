'use strict';
// Примерка детали в гараже (D3, walk/garage.js): деталь сначала ставится бесплатно,
// галочка платит, крестик возвращает машину как была. Примерка не сохраняется в игру.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm'),fs=require('node:fs');
const src=fs.readFileSync(__dirname+'/../walk/garage.js','utf8');
const ctx=vm.createContext({furnitureKinds:{wallBack:[],tabletop:[],ceiling:[]},furnitureSpecial:{}});
ctx.globalThis=ctx;
vm.runInContext(src,ctx);

test('крестик возвращает ту же запись машины точь-в-точь, даже список купленного',()=>{
    const r={x:1,z:2,rot:0,hp:90,tyre:1,own:['tyre:1','kit:snork'],snork:true};
    const before=JSON.parse(JSON.stringify(r)),r0=ctx.snapshotRecord(r);
    r.tyre=2;r.bull=true;r.own.push('tyre:2');delete r.snork;
    const same=ctx.restoreRecord(r,r0);
    assert.equal(same,r,'объект тот же (его держат сохранение и сеть)');
    assert.deepEqual(JSON.parse(JSON.stringify(r)),before);
    r.own.push('x');assert.equal(r0.own.length,2,'запись «до» не портится');
});
test('во время примерки окно гаража не сохраняет игру и не берёт деньги сразу',()=>{
    const pick=src.slice(src.indexOf('    function pick(b,what){'),src.indexOf('// ---------- каждый кадр'));
    assert.ok(pick.length>500);
    assert.doesNotMatch(pick,/earth\.save\(\)/,'в pick только save(), который пропускает примерку');
    assert.match(src,/const save=\(\)=>\{if\(!trial\)earth\.save\(\);\}/);
    const charge=src.slice(src.indexOf('    function charge(b,price){'),src.indexOf('    const save=()'));
    assert.match(charge,/trial=\{what:picking,price/);
    assert.ok(charge.indexOf('trial=')<charge.indexOf('earth.pay'),'сначала примерка, оплата — только ремонт');
    assert.match(src,/function buyTrial[^]*?earth\.pay\(t\.price\)/,'галочка платит');
    assert.match(src,/if\(!on\)cancelTrial\(false\)/,'закрыл окно — примерка снимается');
    assert.match(src,/addEventListener\('pagehide'/,'закрыл игру — примерка снимается');
});
test('гоночный гараж платит тоже через примерку',()=>{
    const race=fs.readFileSync(__dirname+'/../walk/race-garage.js','utf8');
    assert.doesNotMatch(race,/earth\.pay\(/);
    assert.equal((race.match(/g\.charge\(b,/g)||[]).length,2);
});
test('сохранение игры во время примерки пишет машину без примеряемой детали',()=>{
    const earth=fs.readFileSync(__dirname+'/../walk/earth.js','utf8');
    assert.match(earth,/const back=globalThis\.carGarage\?\.hideTrial\?\.\(\);\s*let next;try\{next=JSON\.stringify\([^]*?\}finally\{back\?\.\(\);\}/);
    assert.match(src,/function hideTrial\(\)\{[^]*?restoreRecord\(r,t\.r0\);[^]*?return \(\)=>restoreRecord\(r,keep\)/);
});
