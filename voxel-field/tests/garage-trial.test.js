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
    assert.match(earth,/const back=globalThis\.carGarage\?\.hideTrial\?\.\(\);\s*let next,spare;try\{next=JSON\.stringify\([^\n]*spare=JSON\.stringify\(newCars\([^\n]*\}finally\{back\?\.\(\);\}/);
    assert.match(src,/function hideTrial\(\)\{[^]*?restoreRecord\(r,t\.r0\);[^]*?return \(\)=>restoreRecord\(r,keep\)/);
});

test('примерка видна: камера смотрит на деталь, а машина стоит над окном',()=>{
    const el=()=>({style:{},textContent:'',append(){},querySelector:()=>null});
    ctx.document={createElement:el,head:{append(){}}};
    const T={TextureLoader:class{},MeshStandardMaterial:class{},MeshBasicMaterial:class{},Color:class{}};
    const G=ctx.createCarGarage(T,{scene:{},earth:{family:{}},furniture:{items:[]}});
    for(const [what,where] of [['look:pipes:2','rear'],['look:valance:1','rear'],['look:airfoil:4','rear'],['wing:1','rear'],
        ['look:spoke:3','wheel'],['look:nose:1','front'],['look:hood:1','front'],['look:lens:2','front'],['look:mats:1',null]])
        assert.equal(G.focusOf(what),where,what);
    // Телефон стоя: окно занимает нижнюю половину. Середина машины должна попасть в середину верхней половины.
    const v=G.underWindow({eye:{x:0,y:3,z:9},aim:{x:0,y:.7,z:0}},.5,50);
    const down=Math.atan2(3-v.aim.y,9),car=Math.atan2(3-.7,9);
    const screen=.5-Math.tan(down-car)/Math.tan(25*Math.PI/180)/2;
    assert.ok(Math.abs(screen-.25)<.04,'машина на '+screen.toFixed(2)+' высоты экрана');
    assert.equal(G.underWindow({eye:{x:0,y:3,z:9},aim:{x:0,y:.7,z:0}},1,50).aim.y,.7,'без окна камера прежняя');
});
