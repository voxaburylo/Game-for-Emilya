'use strict';
// Доводка техники и карьера, 31.12.2026: всё, на чём застревал ребёнок.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const T0=require('../walk/three.min.js');
const THREE={...T0,GLTFLoader:null,TextureLoader:class{load(){return new T0.Texture();}}};
const noop=()=>{},read=n=>fs.readFileSync(path.join(__dirname,'../walk',n+'.js'),'utf8');

function farm(ground,state,extra={}){
    const records=new Map([['riverside.walk.tractor.v1',JSON.stringify(state)]]);
    const node=()=>({style:{},classList:{add:noop,toggle:noop,remove:noop},
        getContext:()=>({fillRect:noop,strokeRect:noop,fillText:noop,createRadialGradient:()=>({addColorStop:noop})}),
        setAttribute:noop,addEventListener:noop,append:noop,remove:noop,querySelector:node,querySelectorAll:()=>[]});
    const document={...node(),createElement:node,head:node(),body:node()};
    const ctx=vm.createContext({document,riverLevel:4.38,window:{addEventListener:noop},addEventListener:noop,
        clearTimeout:noop,setTimeout:noop,performance,matchMedia:()=>({matches:false}),
        localStorage:{getItem:k=>records.get(k),setItem:(k,v)=>records.set(k,v)}});
    for(const name of ['tipper','haul','soil-trailer','backhoe-rig','backhoe','backhoe-controls','tractor'])vm.runInContext(read(name),ctx,{filename:name+'.js'});
    return ctx.createTractor(THREE,new THREE.Scene(),{ground,limit:300,message:noop,...extra});
}
// Держим педаль: газ (1) или назад (-1).
function press(m,forward,seconds){for(let t=0;t<seconds;t+=1/30)m.update(1/30,null,{forward,right:0});}

test('Трактор в воде у берега не остаётся там навсегда: обе педали пробовали — ставим на сухое',()=>{
    // Узкая яма с водой, сухо вокруг: раньше любой шаг был «в воде», и техника стояла вечно.
    const ground=(x,z)=>Math.hypot(x,z)<3?3.6:6;
    for(const kind of ['tractor','jcb']){
        const m=farm(ground,{[kind]:{owned:true,x:0,z:0,yaw:0},drive:kind});
        m.enter(kind);
        press(m,1,3);press(m,-1,4);press(m,1,16);
        const s=m.state[kind];
        assert.ok(Math.hypot(s.x,s.z)>3,kind+' всё ещё в воде: '+s.x.toFixed(1)+', '+s.z.toFixed(1));
        const at=[s.x,s.z];press(m,1,2);
        assert.ok(Math.hypot(s.x-at[0],s.z-at[1])>.8,kind+' едет дальше сам');
    }
});
test('На ровной земле спасение не вмешивается, а стоящую технику не двигает',()=>{
    const m=farm(()=>10,{tractor:{owned:true,x:0,z:0,yaw:0}});
    m.enter('tractor');press(m,0,20);
    assert.ok(Math.hypot(m.state.tractor.x,m.state.tractor.z)<.01);
    let last={...m.state.tractor},jump=0;
    for(let t=0;t<12;t+=1/30){m.update(1/30,null,{forward:1,right:.4});const s=m.state.tractor;jump=Math.max(jump,Math.hypot(s.x-last.x,s.z-last.z));last={...s};}
    assert.ok(jump<.7,'без прыжков: '+jump);
});
test('Своя земля в кузове не мешает взять работу в карьере и возвращается после неё',()=>{
    const m=farm(()=>10,{tipper:{owned:true,x:20,z:0,yaw:0,soil:.25},jcb:{owned:true,x:0,z:0,yaw:0,bucket:.1}});
    m.update(.1,null,{forward:0,right:0});
    assert.equal(m.pitEquipment({tipper:{x:50,z:50,yaw:0}},null),true);
    assert.equal(m.haul.volume,0,'рабочий кузов пустой');
    assert.equal(m.state.tipper.x,50);
    assert.equal(m.returnEquipment(),true);
    assert.equal(m.state.tipper.x,20);
    assert.ok(Math.abs(m.haul.volume-.25)<1e-6,'своя земля на месте');
});

const pit=vm.createContext({GameBalance:{}});
vm.runInContext(read('quarry-ground')+'\n'+read('pit-work')+'\n;Object.assign(globalThis,{Q:quarryPlan,pitDriver,pitDigger})',pit);
const Q=pit.Q;
test('Рейс: погрузчик достаёт в 6 м, весы засчитывают медленный проезд, но не быстрый',()=>{
    const at=(p,dz,more)=>({x:p.x,z:p.z+dz,volume:0,driving:true,speed:0,...more});
    const load=pit.pitDriver({capacity:4});
    assert.equal(load.update(at(Q.load,-6),.1).event,'fill');
    assert.notEqual(load.update(at(Q.load,-9),.1).event,'fill');
    const pass=v=>{const d=pit.pitDriver({capacity:4});let ok=false;for(let s=-9;s<9;s+=v/30)if(d.update(at(Q.scale,s,{speed:v,volume:4}),1/30).event==='weighed')ok=true;return ok;};
    assert.equal(pass(2.3),true);assert.equal(pass(7),false);
});
test('Самосвал для игрока стоит носом к дороге вниз, а не в бетонные блоки',()=>{
    const P=Q.parking,down={x:343,z:79},yaw=Math.atan2(down.x-P.x,down.z-P.z);
    assert.ok(Math.cos(yaw-P.yaw)>.95);
});
test('Копка: земля, что уже была в ковше до работы, не считается',()=>{
    const d=pit.pitDigger(.6);
    d.update({carry:null,bed:0});
    assert.equal(d.update({carry:.3,bed:0}).dug,0);
    assert.ok(d.update({carry:.5,bed:0}).dug>.3);
});
test('Камешки: запоздалое «окно закрыто» от доски работ не обрывает игру',()=>{
    const source=read('quarry-world'),from=source.indexOf('    function sorting(){'),to=source.indexOf('\n    }\n',from)+6;
    const events=[];   // close приходит позже, как в браузере
    const button=()=>({classList:{add:noop,remove:noop},dataset:{}});
    const win={open:true,onclose:null,querySelector:()=>({style:{}}),querySelectorAll:()=>win.bins,bins:[],
        close(){if(!this.open)return;this.open=false;events.push(()=>this.onclose?.());}};
    const later=[],paid=[];
    const ctx=vm.createContext({win,pitStones:()=>[0,1,2,0,1,2,0,1,2],boom:noop,setTimeout:f=>later.push(f),
        openWindow(){win.open=true;win.bins=[0,1,2].map(i=>Object.assign(button(),{dataset:{bin:String(i)}}));}});
    vm.runInContext('let job=null;function finish(ok){if(job){paid.push(ok);job=null;}}'.replace('paid.push(ok)','globalThis.result=ok')+source.slice(from,to)+
        ';globalThis.begin=()=>{win.close();job={id:"sort"};sorting();};globalThis.alive=()=>!!job;',ctx);
    ctx.begin();
    while(events.length)events.shift()();
    assert.equal(ctx.alive(),true,'игра оборвалась сразу после начала');
    for(let i=0;i<9;i++){win.bins[i%3].onclick();while(later.length)later.shift()();while(events.length)events.shift()();}
    assert.equal(ctx.result,true);
    // Крестик по-прежнему заканчивает игру без награды.
    ctx.result=undefined;win.open=true;ctx.begin();while(events.length)events.shift()();
    win.close();while(events.length)events.shift()();
    assert.equal(ctx.result,false);
});
test('Побитый трактор едет заметно, а не ползёт; цены в гараже видны на телефоне боком',()=>{
    const source=read('garage');
    const power=vm.runInNewContext('hp=>'+/tr\.power=([^;]+);/.exec(source)[1]);
    assert.equal(power(100),1);assert.ok(power(0)>=.75&&power(20)>=power(0));
    const lying=source.slice(source.indexOf('/* Телефон лёжа: все разделы'));
    const low=/\.gu-body\{[^}]*padding:\d+px 2px (\d+)px/.exec(lying);
    assert.ok(low&&+low[1]>=20,'цена под карточкой не обрезается');
});
test('Машина механика в боксе автодрома стоит в сцене, а не только мешает проехать',()=>{
    // Комментарий в строке выше однажды съел эту команду: машина была твёрдой, но невидимой.
    const code=read('race-life').replace(/\/\/.*$/gm,''),from=code.indexOf("model('city/cars/suv.glb')");
    assert.match(code.slice(from,code.indexOf('pit.car=c',from)),/root\.add\(c\.mesh\)/);
});
