'use strict';
// Второй круг проверки, природа и звери (R3): улов по крестику, наживка, погода рыбалки,
// питомец не теряется в поездке, хищники едят речную рыбу, кормушка переезжает с едой.
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const walk=f=>fs.readFileSync(path.join(__dirname,'../walk',f),'utf8');
const store=()=>{const m=new Map();return {getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,String(v)),m};};

function tackle(){
    const ctx=vm.createContext({console,localStorage:store()});
    vm.runInContext(walk('fishing-tackle.js')+';globalThis.T=FishingTackle;',ctx);
    const earth={coins:1000,pay(n){if(this.coins<n)return false;this.coins-=n;return true;}};
    return {T:ctx.T,earth};
}
test('Блесна без спиннинга не продаётся, а со спиннингом сразу ставится на него',()=>{
    const {T,earth}=tackle();
    assert.notEqual(T.buy('bait','lure',earth),true);
    assert.equal(earth.coins,1000,'монеты целы');
    assert.equal(T.current().baitId,'worm');
    assert.equal(T.buy('rod','spin',earth),true);
    T.choose('rod','bamboo');
    assert.equal(T.buy('bait','lure',earth),true);
    assert.equal(T.current().rodId,'spin');assert.equal(T.current().baitId,'lure');
});
test('Обрыв лески на червя не отнимает блесну из ящика',()=>{
    const {T,earth}=tackle();
    T.buy('rod','spin',earth);T.buy('bait','lure',earth);T.choose('rod','bamboo');
    assert.equal(T.current().baitId,'worm');
    T.loseBait();
    assert.equal(T.state.baits.lure,1);
});

test('Погода рыбалки — та же, что в игре',()=>{
    const ctx=vm.createContext({console,THREE:{}});
    vm.runInContext(walk('fishing-water.js')+';globalThis.W=FishingWeather;',ctx);
    const at=(h,raining=false,cloud=0)=>ctx.W.pick(new Date(2026,5,1,12),{minute:h*60,raining,snowing:false,state:{w:{cloud}}});
    assert.equal(at(12),'sunny');assert.equal(at(12,false,.9),'cloudy');assert.equal(at(12,true),'rain');
    assert.equal(at(7),'morning');assert.equal(at(19),'evening');assert.equal(at(23),'night');assert.equal(at(2,true),'wetnight');
    for(const h of [2,7,12,19,23])for(const r of [true,false])assert.ok(ctx.W[at(h,r)].sky);
    assert.ok(ctx.W[ctx.W.pick(new Date(),undefined)],'без погоды игры — как раньше');
});

test('Хищники едят любую рыбу, которую можно поймать',()=>{
    const {context:c}=require('../tools/actor-harness');
    vm.runInContext(walk('wildlife.js')+';globalThis.kindsForTest=animalKinds;',c);
    const block=walk('earth.js').match(/const fishStock=\{[\s\S]*?\n\};/)[0];
    const fish=Object.keys(vm.runInNewContext(block+'fishStock'));
    assert.ok(fish.includes('pike'));
    for(const type of ['fox','wolf','husky','bear'])for(const id of fish)
        assert.ok(c.kindsForTest[type].food[id]>0,type+' не ест '+id);
});

// Питомцы без графики: модель не грузится, проверяем только «мозг».
function petWorld(saved){
    const storage=store(),near={bowl:null};
    storage.setItem('riverside.walk.pets.v1',JSON.stringify(saved));
    class V{constructor(x=0,y=0,z=0){this.set(x,y,z);}set(x,y,z){this.x=x;this.y=y;this.z=z;return this;}setScalar(){return this;}copy(){return this;}}
    class O{constructor(){this.position=new V();this.rotation=new V();this.scale=new V();this.children=[];this.material={};}add(o){this.children.push(o);}getObjectByName(){return {count:0};}traverse(){}}
    class Any extends O{}
    const pen=new Proxy({},{get:()=>()=>{},set:()=>true});
    const el=()=>({getContext:()=>pen,style:{},dataset:{},append(){},prepend(){},after(){},addEventListener(){},querySelector:()=>el(),querySelectorAll:()=>[],setAttribute(){}});
    const messages=[],timers=[];let clock=1e6;
    class FakeDate extends Date{static now(){return clock;}}
    const ctx=vm.createContext({console,localStorage:storage,Date:FakeDate,setTimeout:f=>timers.push(f),MutationObserver:class{observe(){}},
        fetch:()=>new Promise(()=>{}),addEventListener(){},
        document:{createElement:el,head:el(),body:el(),getElementById:()=>null},
        createCompanionInteraction:()=>()=>false,
        supportAnimal(p,floor){p.y=0;p.grounded=true;p.pitch=p.roll=0;},animalPassable:()=>true,animalFootContacts:()=>null,
        THREE:new Proxy({Vector3:V,GLTFLoader:class{}},{get:(t,k)=>t[k]||Any})});
    ctx.window=ctx;
    vm.runInContext(walk('pets.js')+';globalThis.make=createPets;',ctx);
    const items=[],hero={x:0,z:0};
    const collision={noWall:()=>true,free:()=>true,move:(a,b,x,z)=>({x,z}),route:(a,b,x,z)=>[{x,z}]};
    const pets=ctx.make(ctx.THREE,new O(),{earth:{landscape:new Map(),revision:0,foundationAt:()=>null,family:{coins:0}},
        floor:()=>0,collision,furniture:{items},message:t=>messages.push(t),hero:()=>hero});
    const run=(seconds,step)=>{for(let i=0;i<seconds*20;i++){step?.(1/20);clock+=50;pets.update(1/20,hero);}};
    return {pets,hero,items,run,messages,pet:pets.pets[0]};
}
const dog=extra=>({food:0,bowlFood:0,nextId:2,saved:1e6,pets:[{id:1,kind:'dog',name:'Рекс',character:'curious',x:1,z:0,homeX:0,homeZ:0,mode:'home',food:80,fun:80,energy:80,love:50,...extra}]});
test('Собака не теряется, когда герой уехал на машине или перенёсся домой',()=>{
    const w=petWorld(dog());w.pet.mode='follow';w.run(1);
    w.run(12,dt=>{w.hero.x+=14*dt;});                       // 168 м на машине
    assert.equal(w.pet.lost,false);
    w.run(4);
    assert.ok(Math.hypot(w.pet.x-w.hero.x,w.pet.z-w.hero.z)<6,'рядом после остановки');
    w.hero.x=-300;w.hero.z=80;w.run(4);                      // «Додому»
    assert.equal(w.pet.lost,false);
    assert.ok(Math.hypot(w.pet.x-w.hero.x,w.pet.z-w.hero.z)<6);
});
test('Собака не отстаёт от бегущего героя, а своим ходом идёт, не прыгает',()=>{
    const w=petWorld(dog());w.pet.mode='follow';w.run(1);
    let last=w.pet.x,jump=0;
    w.run(60,dt=>{w.hero.x+=3.4*dt;jump=Math.max(jump,Math.abs(w.pet.x-last));last=w.pet.x;});
    assert.equal(w.pet.lost,false);assert.ok(jump<.5,'прыжок '+jump);
});
test('Питомец, который ждёт на месте, сам ест из миски рядом и возвращается',()=>{
    const w=petWorld({...dog({mode:'stay',food:30}),bowlFood:3});
    w.items.push({id:'pet_bowl',x:6,z:0,obj:{getObjectByName:()=>({}),visible:true}});
    w.run(40);
    assert.ok(w.pet.food>60,'сытость '+w.pet.food);
    assert.equal(w.pet.mode,'stay');
    assert.ok(Math.hypot(w.pet.x-1,w.pet.z)<1,'вернулся на место');
    w.pet.energy=15;w.run(5);assert.equal(w.pet.doing,'sleep');
});

test('Еда остаётся в кормушке, если её переставить; рыбу можно положить',()=>{
    const storage=store();storage.setItem('riverside.walk.feeders.v1',JSON.stringify({'20,20':{carrot:3}}));
    const ctx=vm.createContext({console,localStorage:storage});
    vm.runInContext(walk('wild-feeder.js')+';globalThis.make=createWildFeeder;',ctx);
    const item={id:'wild_feeder',x:10,z:10,obj:{getObjectByName:()=>null}},family={harvest:{},fishUsed:{}};
    let feeders;
    const api=ctx.make({},{furniture:{items:[item]},wildlife:{setFeeders:f=>{feeders=f;}},message(){},
        earth:{family,quantity:id=>id==='pike'?2-(family.fishUsed.pike||0):0,touch(){}}});
    api.update(2);assert.equal(api.count(item),3);
    item.x=14.5;api.update(2);
    assert.equal(api.count(item),3);
    ctx.objectActExtras.wild_feeder(item).find(o=>/^Покласти: .* ×2$/.test(o.label)).fn();
    assert.equal(family.fishUsed.pike,2);assert.ok(feeders()[0].has(['pike']));
});

test('Зимой рыбаки не удят на замёрзшей реке',()=>{
    const ctx=vm.createContext({console,WorldWeather:{winter:true}});
    vm.runInContext(walk('city-roads.js').replace(/^const (cityDirtRoads|cityRoads)\b/mg,'var $1'),ctx);
    vm.runInContext(walk('town-brain.js'),ctx);
    vm.runInContext(walk('country-life.js')+';globalThis.C=CountryLife;',ctx);
    const roles=ctx.C.build([{x0:-3.4,z:45,dir:1,end:{x:2.1,z:45},deck:4.73},{x0:12.1,z:75,dir:-1,end:{x:6.6,z:75},deck:4.73},{x0:-6.15,z:105,dir:1,end:{x:-.65,z:105},deck:4.73}]);
    for(const r of roles){
        for(let m=0;m<1440;m+=10)assert.notEqual(ctx.C.sample(r,m).job,'fish',r.id+' '+m);
        r.agenda.forEach((e,i)=>{const n=r.agenda[i+1];if(n)assert.ok(e.arrive<=n.at,r.id+' '+e.at+' приходит в '+e.arrive);});
    }
});
