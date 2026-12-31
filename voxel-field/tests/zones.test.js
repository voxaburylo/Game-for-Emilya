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

// ---- Экран загрузки между территориями ----
function coverStand({art,tall=false}={}){
    const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
    const made=[],timers=[];
    const node=tag=>{const kids={};const o={tag,dataset:{},style:{setProperty(k,v){this[k]=v;}},on:{},calls:[],hidden:false,src:'',
        classList:{list:new Set(),add(c){this.list.add(c);},remove(c){this.list.delete(c);}},
        setAttribute(){},removeAttribute(n){o[n]='';},append(...x){(o.kids||=[]).push(...x);},remove(){o.calls.push('remove');},
        addEventListener(n,f){o.on[n]=f;},play(){o.calls.push('play');return Promise.resolve();},pause(){o.calls.push('pause');},load(){},
        querySelector(q){return kids[q]||=node(q);}};made.push(o);return o;};
    const status={hidden:false},document={getElementById:()=>status,createElement:node,body:node('body'),head:node('head')};
    const context={document,matchMedia:()=>({matches:tall}),setTimeout:(f,ms)=>{timers.push([f,ms]);return timers.length;},clearTimeout:n=>{if(n)timers[n-1]=null;},module:{}};
    vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../walk/zones.js'),'utf8'),context);
    const cover=context.module.exports.createZoneCover({art});
    return {cover,status,box:document.body.kids[0],still:made.find(o=>o.tag==='.zone-still'),head:document.head,
        films:()=>made.filter(o=>o.tag==='video'),run(ms){timers.forEach((t,i)=>{if(t?.[1]===ms){timers[i]=null;t[0]();}});}};
}
const pc={live:true,mobile:false,size:''},tablet={live:true,mobile:true,size:''};

test('each place shows its own picture; only a computer plays the film, 4K only on a big screen',()=>{
    for(const [art,tall,still,film] of [[pc,false,'zones/race.webp','zones/race.mp4'],[{...pc,size:'-4k'},false,'zones/race-4k.webp','zones/race-4k.mp4'],
        [tablet,false,'zones/race-touch.webp',null],[tablet,true,'zones/race-tall.webp',null],[{...pc,live:false},false,'zones/race.webp',null]]){
        const s=coverStand({art,tall});s.cover.show('race');
        assert.equal(s.box.hidden,false);
        assert.equal(s.still.src.split('?')[0],still);
        assert.equal(s.films()[0]?.src.split('?')[0]??null,film);
    }
});

test('a hidden loading screen keeps neither film nor picture; a quick second trip is not hidden by the first',()=>{
    const s=coverStand({art:pc});
    s.cover.show('city');s.cover.hide();
    s.cover.show('home');s.run(380);
    assert.equal(s.box.hidden,false,'the first hide must not close the second trip');
    assert.ok(s.films()[0].calls.includes('remove'));
    s.cover.hide();s.run(380);
    assert.equal(s.box.hidden,true);assert.equal(s.still.src,'');assert.equal(s.films()[1].src,'');
});

test('pictures are fetched ahead, and a tablet never fetches films or 4K',()=>{
    const s=coverStand({art:tablet});assert.equal(s.head.kids,undefined);
    s.run(5000);
    assert.equal(s.head.kids,undefined,'the game itself is still loading: leave it the line');
    s.status.hidden=true;s.run(5000);
    assert.equal(s.head.kids.length,5);
    assert.ok(s.head.kids.every(l=>l.rel==='prefetch'&&/-touch\.webp/.test(l.href)));
});

test('every picture and film of the trips is in place and light enough for its device',()=>{
    const fs=require('node:fs'),path=require('node:path'),size=f=>fs.statSync(path.join(__dirname,'../walk/zones',f)).size;
    let app=0;
    for(const id of ['home','world','city','race','quarry']){
        for(const f of ['.webp','-4k.webp','.mp4','-4k.mp4'])assert.ok(size(id+f)>10000,id+f);
        app+=size(id+'-touch.webp')+size(id+'-tall.webp');
    }
    assert.ok(app<3e6,'the Android package has almost no room left: '+app);
});
