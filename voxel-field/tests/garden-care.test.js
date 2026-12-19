'use strict';
// Правила ухода за огородом (walk/garden-care.js): засуха, сорняки, жуки, увядание.
const test=require('node:test'),assert=require('node:assert');
const {GardenCare}=require('../walk/garden-care.js');
const never=()=>.99,always=()=>0;
test('Без воды растёт медленнее, засыхает только пока игрок в игре',()=>{
    const bed={crop:'tomato',covered:1,planted:1},mem={};
    for(let i=0;i<60;i++)GardenCare.step(bed,5,{state:mem,wet:false,online:false,habit:'bush',growth:.5,rnd:never});
    assert.ok(bed.lag>0&&!bed.dead&&bed.health>=.35);
    for(let i=0;i<120;i++)GardenCare.step(bed,5,{state:mem,wet:false,online:true,habit:'bush',growth:.5,rnd:never});
    assert.ok(bed.dead);
    assert.deepEqual(GardenCare.needs(bed,.5,false),['clear']);
});
test('Полив, компост и пчёлы ускоряют, сорняки и жуки замедляют',()=>{
    const run=(bed,env)=>{GardenCare.step(bed,10,{state:{},online:true,habit:'root',growth:.5,rnd:never,...env});return bed.lag;};
    assert.ok(run({crop:'carrot',covered:1,fed:true},{wet:true,bees:true})<0);
    assert.equal(run({crop:'carrot',covered:1},{wet:true}),0);
    assert.ok(run({crop:'carrot',covered:1,weeds:2},{wet:true})>0);
    assert.ok(run({crop:'carrot',covered:1,bugs:true},{wet:true})>0);
});
test('Сорняки и жуки появляются, на пустой земле — не больше двух без игрока',()=>{
    const bed={crop:'tomato',covered:1,planted:1};
    GardenCare.step(bed,5,{state:{},wet:true,online:true,habit:'bush',growth:.5,rnd:always});
    assert.ok(bed.weeds===1&&bed.bugs===true);
    const empty={};for(let i=0;i<10;i++)GardenCare.step(empty,5,{state:{},online:false,rnd:always});
    assert.equal(empty.weeds,2);
});
test('Что нужно грядке: по важности',()=>{
    assert.deepEqual(GardenCare.needs({crop:'carrot',covered:1,weeds:1},1,false),['harvest','weed']);
    assert.deepEqual(GardenCare.needs({crop:'carrot',covered:1,bugs:true},.5,false),['bugs','water']);
    assert.deepEqual(GardenCare.needs({hard:true},0,false),['loosen']);
    assert.deepEqual(GardenCare.needs({},0,false),['seed']);
});
