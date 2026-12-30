'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {WorldZones,createWorldZones}=require('../walk/zones.js');
const Skyline=require('../walk/skyline.js');
const box=b=>(x,z,m)=>WorldZones.rectGap(b,x,z)<m;
const make=(lots=[{x0:-20,x1:8,z0:20,z1:44}])=>{
    const own={lots};
    const rules=WorldZones.rules({lots:()=>own.lots,city:box({x0:40,x1:140,z0:-60,z1:60}),race:box({x0:180,x1:260,z0:-240,z1:-160})});
    return {own,rules};
};
const world=(rules,extra={})=>{
    const log=[],shown=[];let clock=0;
    const zones=createWorldZones({rules,cover:{show:id=>shown.push(id),step(){},hide(){shown.push('hide');}},
        apply:id=>log.push(id),wait:async ms=>{clock+=ms;},now:()=>clock,...extra});
    return {zones,log,shown,done:async()=>{for(let i=0;i<400&&zones.busy;i++)await null;assert.equal(zones.busy,false);}};
};

test('на границе города экран загрузки не мигает: вход ближе, выход дальше',()=>{
    const {rules}=make();
    assert.equal(rules.at(25,0,'world'),'world');
    assert.equal(rules.at(32,0,'world'),'city');
    assert.equal(rules.at(25,0,'city'),'city');
    assert.equal(rules.at(12,0,'city'),'world');
});
test('свой участок важнее города, даже если стоит в нём',()=>{
    const {rules}=make([{x0:50,x1:70,z0:0,z1:20}]);
    assert.equal(rules.at(60,10,'city'),'home');
    assert.equal(rules.at(74,10,'home'),'home');
    assert.equal(rules.at(80,10,'home'),'city');
});
test('пешком двор кончается у края, вдоль края можно идти',()=>{
    const {zones}=world(make().rules);zones.start({x:0,z:30});
    assert.equal(zones.fence(10,30,11,30),null);
    assert.equal(zones.atEdge,false);
    assert.deepEqual(zones.fence(13.9,30,14.2,30.3),{x:13.9,z:30.3});
});
test('после упора в край показывается значок карты, потом пропадает',()=>{
    let t=5000;const {zones}=world(make().rules,{now:()=>t});zones.start({x:0,z:30});
    zones.fence(13.9,30,14.2,30);assert.equal(zones.atEdge,true);
    t+=4100;assert.equal(zones.atEdge,false);
});
test('переход закрыт экраном загрузки, новое место включается под ним',async()=>{
    const {zones,log,shown,done}=world(make().rules);
    zones.start({x:0,z:30});zones.update({x:0,z:30});
    assert.deepEqual(log,['home']);assert.deepEqual(shown,[]);
    zones.update({x:62,z:0});assert.equal(zones.busy,true);assert.deepEqual(shown,['city']);
    await done();
    assert.deepEqual(log,['home','city']);assert.deepEqual(shown,['city','hide']);
    zones.update({x:62.2,z:0});assert.equal(zones.busy,false);
});
test('дальний перенос внутри той же территории тоже грузится под экраном',async()=>{
    const {zones,shown,done}=world(make().rules);zones.start({x:-200,z:0});zones.update({x:-200,z:0});
    zones.update({x:-201,z:0});assert.equal(zones.busy,false);
    zones.update({x:-400,z:0});await done();assert.deepEqual(shown,['world','hide']);
});
test('старт гонки внутри автодрома — без экрана загрузки',()=>{
    const {zones,shown}=world(make().rules);zones.start({x:185,z:-165});zones.update({x:185,z:-165});
    assert.equal(zones.current,'race');zones.update({x:255,z:-235});
    assert.equal(zones.busy,false);assert.deepEqual(shown,[]);
});
test('вход с аккаунтом: дом рядом включается без второго экрана, далёкий — с ним',async()=>{
    const near=world(make().rules).zones,far=world(make([{x0:-320,x1:-300,z0:20,z1:44}]).rules);
    near.start({x:20,z:36});near.update({x:20,z:36});near.settle({x:0,z:30});
    assert.equal(near.current,'home');assert.equal(near.busy,false);
    far.zones.start({x:0,z:36});far.zones.update({x:0,z:36});far.zones.settle({x:-310,z:30});
    far.zones.update({x:-310,z:30});await far.done();assert.deepEqual(far.shown,['home','hide']);
});
test('сервер назвал участок под героем своим — экран загрузки не нужен',()=>{
    const {own,rules}=make([]),{zones,log,shown}=world(rules);
    zones.start({x:0,z:30});zones.update({x:0,z:30});own.lots=[{x0:-20,x1:8,z0:20,z1:44}];
    zones.update({x:0,z:30});
    assert.deepEqual(log,['world','home']);assert.deepEqual(shown,[]);
});
test('ошибка подготовки не оставляет игру за экраном загрузки',async t=>{
    t.mock.method(console,'error',()=>{});
    const {zones,shown,done}=world(make().rules,{prepare:async()=>{throw Error('gpu');}});
    zones.start({x:0,z:30});zones.update({x:0,z:30});zones.update({x:62,z:0});await done();
    assert.equal(zones.frozen,false);assert.equal(shown.at(-1),'hide');
});
test('если место никак не догрузится, экран всё равно уходит',async()=>{
    const {zones,done}=world(make().rules,{calm:()=>false});
    zones.start({x:0,z:30});zones.update({x:0,z:30});zones.update({x:62,z:0});await done();assert.equal(zones.current,'city');
});
test('карта выпускает за двор на сухое место открытого мира',()=>{
    const {rules}=make(),lots=[{x0:-20,x1:8,z0:20,z1:44}];
    const spot=WorldZones.exit({lots,at:(x,z)=>rules.at(x,z),free:x=>x<0,from:{x:0,z:30}});
    assert.ok(spot.x<0);assert.ok(rules.homeGap(spot.x,spot.z)>WorldZones.EDGE);assert.equal(rules.at(spot.x,spot.z,'home'),'world');
});
test('у дома издали столько рядов окон, сколько этажей',()=>{
    const rows=h=>new Set(Skyline.windows(9,h).map(p=>p[1])).size;
    assert.equal(rows(3.5),1);assert.equal(rows(7),2);assert.equal(rows(12),4);
    for(const [x] of Skyline.windows(9,7))assert.ok(Math.abs(x)<4);
});
