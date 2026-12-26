'use strict';
// Грязь под каждым колесом (26.12.2026): Нива пролетала болотце, не теряя скорости, а машина тормозилась вся целиком.
const {test}=require('node:test'),assert=require('node:assert/strict'),path=require('node:path'),{pathToFileURL}=require('node:url');
const {createCarPhysics}=require('../walk/car-physics.js');
const cannon=import(pathToFileURL(path.join(__dirname,'../walk/vendor/cannon-es.min.js')).href);
const BOG=.3;   // глубина болотца, bogDepth
async function make({model='niva',tune={},deep=()=>BOG,soft=()=>.9,...rest}={}){
    const P=createCarPhysics(await cannon,{ground:()=>0,collision:{gather:()=>[]},soft,sink:deep,...rest});
    const car={model,x:0,z:0,rot:0,hw:.86,hd:1.86,v:0,steer:0,slip:0,tune};
    P.attach(car,[[.72,1.2,true],[-.72,1.2,true],[.72,-1.2,false],[-.72,-1.2,false]]
        .map(([x,z,front])=>({pivot:{position:{x,y:.35,z}},hub:.35,radius:.35,front})));
    const run=(sec,gas,turn=0,each)=>{for(let i=0;i<Math.round(sec*60);i++){P.step(1/60,gas,turn);each?.(car,P.pose().wheels);}};
    return {P,car,run,wheels:()=>P.pose().wheels};
}
test.beforeEach(t=>t.mock.method(performance,'now',()=>0));   // cannon-es сверяется с часами
const zone=(a,b)=>(x,z)=>z>a&&z<b?BOG:0,wet=(a,b)=>(x,z)=>z>a&&z<b?.9:.2;

test('Болотце отнимает ход у Нивы на обычных шинах, на грязевых она проходит легче',async()=>{
    const pass=async tune=>{const m=await make({tune,deep:zone(4,18),soft:wet(4,18)});m.run(.5,0);m.P.body.velocity.z=9;
        let into=0;for(let i=0;i<900&&m.car.z<18;i++)m.run(1/60,1,0,c=>{if(c.z<3)into=c.v;});return {lost:into-m.car.v,z:m.car.z};};
    const road=await pass({}),mud=await pass({tyre:2});
    assert.ok(road.z>=18&&road.lost>1.5,'обычные шины: потеряла '+road.lost.toFixed(1)+' м/с');
    assert.ok(mud.lost<road.lost-1.5,'грязевые потеряли '+mud.lost.toFixed(1)+', обычные '+road.lost.toFixed(1));
});
test('Буксует на месте — колёса закапываются, потом достают до твёрдого, и машина выползает сама, без переноса',async()=>{
    for(const model of ['hatchback','zhiguli','niva','suv']){
        const m=await make({model});m.run(1,0);
        const before=m.wheels()[0].sink;let dig=0,rescued=0;
        m.run(1.5,1,0,(c,w)=>dig=Math.max(dig,...w.map(w=>w.dig)));
        assert.ok(dig>.05&&before>.1,model+': яма '+dig.toFixed(3)+', утонула на '+before.toFixed(2));
        assert.ok(Math.abs(m.car.z)<2.5,model+': уехала сразу, '+m.car.z.toFixed(1)+' м');   // suv повёрнут на 180°
        m.run(12,1);rescued=m.car.rescued||0;
        assert.ok(Math.abs(m.car.z)>5&&!rescued,model+': проползла '+m.car.z.toFixed(1)+' м, переносов '+rescued);
    }
});
test('Раскачка «вперёд — назад» освобождает быстрее, чем просто газ',async()=>{
    const help=async drive=>{const m=await make({model:'hatchback'});m.run(1,0);for(let i=0;i<150;i++)m.P.step(1/60,drive(i/60),0);return m.car.bogged.help;};
    assert.ok(await help(t=>t%1.2<.6?1:-1)>await help(()=>1)+.3);
});
test('Грязь держит, но не толкает: без газа машина стоит на месте',async()=>{
    const m=await make();m.run(4,0);
    assert.ok(Math.hypot(m.car.x,m.car.z)<.1);
    const n=await make();n.run(.5,0);n.P.body.velocity.z=8;n.run(4,0);
    assert.ok(n.car.z>1&&n.car.z<8&&Math.abs(n.car.v)<.1,'остановилась через '+n.car.z.toFixed(1)+' м');
});
test('Грязь только под правыми колёсами тянет машину вправо',async()=>{
    const pull=async side=>{const m=await make({deep:x=>x*side>.2?BOG:0,soft:x=>x*side>.2?.9:.2,ground:()=>0});m.run(.5,0);m.P.body.velocity.z=12;m.run(.8,0);return m.car.rot;};
    // Нос смотрит по +z, поэтому +x — левый борт.
    const left=await pull(1),right=await pull(-1);
    assert.ok(left>.01&&right<-.01,'влево '+left.toFixed(3)+', вправо '+right.toFixed(3));
});
test('Шина набирает грязь и счищает её по дороге примерно за 40 метров',async()=>{
    const m=await make({model:'niva',tune:{tyre:2},deep:zone(-50,12),soft:wet(-50,12)});m.run(.5,0);
    while(m.car.z<12)m.run(1/60,1);
    const dirty=Math.max(...m.wheels().map(w=>w.caked)),z=m.car.z;
    assert.ok(dirty>.2,'на шине '+dirty.toFixed(2));
    while(m.car.z<z+42)m.run(1/60,1);
    assert.ok(Math.max(...m.wheels().map(w=>w.caked))<dirty*.15);
});
test('На сухом лугу и на асфальте ничего не изменилось: грязи нет, колесо не тонет',async()=>{
    const m=await make({deep:()=>0,soft:()=>.18});m.run(4,1);
    for(const w of m.wheels())assert.ok(w.mud===0&&w.sink<.001&&w.caked===0);
    assert.ok(m.car.v>14,'скорость '+m.car.v.toFixed(1));
});
