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
