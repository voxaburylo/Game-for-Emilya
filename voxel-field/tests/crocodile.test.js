'use strict';
// Крокодил в реке (walk/crocodile.js): кусает только героя в воде, на берегу безопасно.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {crocodileBrain,crocodileTune}=require('../walk/crocodile.js');
// Прямая река вдоль Z: середина x=0, ширина 16 м, у берега мелко, в середине 2 м.
const depth=(x,z)=>2-Math.abs(x)*.25;
function seeded(n=7){return()=>((n=(n*16807)%2147483647)/2147483647);}
function run(hero,heroDepth,seconds=400,seed=7){
    const b=crocodileBrain({depth,rand:seeded(seed)});
    const events=[];let shown=false;
    for(let t=0;t<seconds;t+=1/30){
        const e=b.update(1/30,hero,heroDepth(hero));
        if(b.state.state!=='away')shown=true;
        assert.ok(b.state.state==='away'||depth(b.state.x,b.state.z)>.3,'крокодил не вылезает на сушу');
        if(e)events.push(e);
    }
    return {events,shown,b};
}
test('иногда появляется и плавает в глубокой воде',()=>{
    const r=run({x:9.5,z:0},()=>-.3,300);// герой на берегу
    assert.ok(r.shown,'за 5 минут крокодил хоть раз приплыл');
    assert.deepEqual(r.events,[],'герой на берегу — не кусает');
});
test('кусает, если зайти к нему в воду',()=>{
    let bites=0;
    for(const seed of [3,7,11,19]){
        const hero={x:3,z:0};// по пояс в воде
        const r=run(hero,()=>.9,500,seed);
        bites+=r.events.filter(e=>e==='bite').length;
    }
    assert.ok(bites>=2,'в воде рядом с ним герой попадается: '+bites);
});
test('после укуса уплывает надолго, а не кусает подряд',()=>{
    const r=run({x:3,z:0},()=>.9,600,3);
    const b=r.events.filter(e=>e==='bite').length;
    assert.ok(b<=600/crocodileTune.cooldown[0]+1,'не чаще перерыва: '+b);
});

function encounter({hz=30,dir=0,water=depth,hero=t=>({x:4.3,z:0}),seconds=10}={}){
    const b=crocodileBrain({depth:water,rand:()=>.5}),c=b.state;
    Object.assign(c,{state:'cruise',dir,timer:90});
    let wind=null,gap=null,retreat=null;
    const events=[];
    for(let i=0;i<hz*seconds;i++){
        const t=i/hz,p=hero(t,wind===null?0:t-wind);
        const e=b.update(1/hz,p,water(p.x,p.z));
        assert.ok(water(c.x,c.z)>.3,'тело в воде');
        if(c.state==='lunge'&&wind===null){
            wind=t;const h=b.ahead(.92);gap=Math.hypot(p.x-h.x,p.z-h.z);
        }
        if(e)events.push({e,t});
        if(c.state==='away'){retreat=c.timer;break;}
    }
    return {events,wind,gap,retreat};
}

for(const hz of [15,30,60]){
    test('Бросок заранее, один укус и длительная пауза, '+hz+' Гц',()=>{
        const r=encounter({hz});
        assert.ok(r.gap>2.3,'до морды оставалось '+r.gap);
        assert.deepEqual(r.events.map(o=>o.e),['bite']);
        assert.ok(r.events[0].t-r.wind>=.45,'есть предупреждение перед укусом');
        assert.equal(r.retreat,(crocodileTune.cooldown[0]+crocodileTune.cooldown[1])/2);
    });
    test('Разворот сбоку, заход на мелководье и перехват плывущего поперёк, '+hz+' Гц',()=>{
        for(const scenario of [
            {dir:Math.PI/2,hero:()=>({x:2,z:0})},
            {hero:()=>({x:7,z:0})},
            {hero:t=>({x:5,z:-6+2.55*t})},
            {dir:Math.PI/2,hero:t=>({x:0,z:6+2.55*t})}
        ]){
            const r=encounter({...scenario,hz});
            assert.equal(r.events[0]?.e,'bite',JSON.stringify(scenario.hero(0)));
        }
    });
    test('Можно уйти вбок или выйти на берег до щелчка, '+hz+' Гц',()=>{
        for(const hero of [
            (t,s)=>({x:4.3,z:s*2.55}),
            (t,s)=>({x:7+s*3,z:0})
        ]){
            const r=encounter({hz,hero,seconds:2.5});
            assert.equal(r.events[0]?.e,'miss');
            assert.equal(r.events.some(o=>o.e==='bite'),false);
        }
    });
}
test('Пасть не достаёт через сухую полосу, даже если герой в воде за ней',()=>{
    const r=encounter({water:x=>x>=1.2&&x<=2?-.3:2,hero:()=>({x:3.1,z:0})});
    assert.equal(r.wind,null);
    assert.deepEqual(r.events,[]);
});
