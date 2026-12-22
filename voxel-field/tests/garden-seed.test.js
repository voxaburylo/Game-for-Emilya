'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {load,WALK}=require('../tools/harness');
const {ctx,world}=load();
for(const file of ['turned-soil.js','earth.js'])
    vm.runInContext(fs.readFileSync(path.join(WALK,file),'utf8'),ctx,{filename:file});

const storage='riverside.walk.earth.v1',start=1760000000000;
const x=-17,z=30;
function garden(bed={}){
    let now=start,fail=false,writes=0;
    const store=new Map([[storage,JSON.stringify({beds:[{x,z,...bed}]})]]);
    ctx.Date={now:()=>now};
    ctx.localStorage={getItem:k=>store.get(k)??null,setItem(k,v){
        if(fail)throw Error('full');
        if(k===storage)writes++;
        store.set(k,v);
    }};
    const reload=()=>ctx.forestEarth(world);
    return {e:reload(),reload,read:()=>JSON.parse(store.get(storage)),tick:ms=>{now+=ms;},
        set fail(v){fail=v;},get writes(){return writes;}};
}

test('Оплаченный посев записан целиком до конца анимации и переживает прерывание',()=>{
    const g=garden(),e=g.e,coins=e.family.coins;
    assert.ok(e.openHole(x,z));
    e.closeHole();
    assert.equal(e.family.coins,coins);assert.equal(g.writes,0);
    assert.ok(e.openHole(x,z));assert.ok(e.sowSeed(x,z,'tomato'));
    assert.equal(e.sowSeed(x,z,'tomato'),false);
    const saved=g.read();
    assert.equal(saved.family.coins,coins-7);
    assert.equal(saved.family.sown,1);
    assert.equal(saved.beds[0].crop,'tomato');
    assert.ok(saved.beds[0].covered>0);
    const next=g.reload();
    assert.equal(next.family.coins,coins-7);
    assert.equal(next.hole,null);
    assert.ok(next.bedAt(x,z).covered);
    g.fail=true;g.tick(850);e.closeHole();e.closeHole();
    assert.equal(e.hole,null);
    assert.equal(e.bedAt(x,z).covered,saved.beds[0].covered);
    assert.equal(g.writes,1);
    g.fail=false;assert.ok(next.water(x,z));
});

test('При отказе записи посев ничего не меняет, повтор списывает семена один раз',()=>{
    const g=garden(),e=g.e;
    const state=()=>JSON.stringify([e.bedAt(x,z),e.family,e.revision,g.read()]);
    assert.ok(e.openHole(x,z));const before=state();
    g.fail=true;assert.equal(e.sowSeed(x,z,'tomato'),false);
    assert.equal(state(),before);
    e.closeHole();g.fail=false;
    assert.ok(e.openHole(x,z));assert.ok(e.sowSeed(x,z,'tomato'));g.tick(850);e.closeHole();
    assert.equal(g.writes,1);
    assert.equal(g.reload().family.sown,1);
});

test('Политый салат собран, повторный посев в ту же минуту можно полить сразу',()=>{
    const g=garden({crop:'lettuce',planted:start-50400}),e=g.e;
    assert.ok(e.water(x,z));assert.equal(e.growth(e.bedAt(x,z)),1);
    const before=JSON.stringify([e.bedAt(x,z),e.family,g.read()]);
    g.fail=true;assert.equal(e.harvest(x,z),false);
    assert.equal(JSON.stringify([e.bedAt(x,z),e.family,g.read()]),before);
    g.fail=false;assert.ok(e.harvest(x,z));
    assert.equal(g.read().beds[0].watered,undefined);
    const next=g.reload();g.tick(500);
    // После урожая земля слёживается: без рыхления посеять нельзя.
    assert.equal(next.openHole(x,z)&&next.sowSeed(x,z,'carrot'),false);next.closeHole();
    assert.ok(next.tend(x,z,'loosen'));
    assert.ok(next.openHole(x,z));assert.ok(next.sowSeed(x,z,'carrot'));next.closeHole();
    assert.equal(next.waterWait(next.bedAt(x,z)),0);
    assert.ok(next.water(x,z));
    const last=g.reload();
    assert.ok(last.waterWait(last.bedAt(x,z))>0);
    assert.equal(last.family.harvest.lettuce,1);
});

test('Старые записи восстанавливают закрытие и различают свежий и прошлый полив',()=>{
    for(const [bed,wet] of [
        [{crop:'tomato',planted:start-3000,covered:0},false],
        [{crop:'tomato',planted:start-3000,covered:start-2000,watered:start-4000},false],
        [{crop:'tomato',planted:start-18000,covered:start-3000,watered:start-1000},true],
        [{crop:'lettuce',planted:0,covered:0},false]
    ]){
        const g=garden(bed);
        assert.ok(g.e.bedAt(x,z).covered>0);
        assert.equal(g.e.waterWait(g.e.bedAt(x,z))>0,wet);
        assert.ok(g.e.save());
        const next=g.reload();
        assert.equal(next.bedAt(x,z).crop,bed.crop);
        assert.equal(next.waterWait(next.bedAt(x,z))>0,wet);
        if(!bed.planted)assert.ok(next.harvest(x,z));
    }
});

test('После сбора малины остаётся тот же куст с новым сроком роста',()=>{
    const g=garden({crop:'raspberry',planted:start-191000,covered:start-191000}),e=g.e;
    assert.ok(e.water(x,z));assert.ok(e.harvest(x,z));
    const next=g.reload(),bed=next.bedAt(x,z);
    assert.equal(bed.crop,'raspberry');assert.equal(bed.covered,start-191000);
    assert.equal(next.growth(bed),0);
    assert.equal(next.family.harvest.raspberry,1);
    assert.equal(next.waterWait(bed),0);
});

test('Узимку грядка відпочиває, а стиглий урожай можна зібрати та продати один раз',()=>{
    const g=garden(),e=g.e;
    assert.ok(e.openHole(x,z));assert.ok(e.sowSeed(x,z,'carrot'));e.closeHole();
    assert.ok(e.water(x,z));g.tick(1000000);
    ctx.WorldWeather={winter:true};
    try{
        const w=g.reload(),b=w.bedAt(x,z);
        assert.equal(w.growth(b),1);assert.ok(b.watered);
        assert.equal(w.canDig(),false);assert.equal(w.tend(x,z,'feed'),false);
        assert.equal(w.graze(x,z),null);assert.equal(w.water(x,z),false);
        assert.ok(w.harvest(x,z));
        const r=g.reload();assert.equal(r.family.harvest.carrot,1);assert.ok(r.bedAt(x,z).hard);
        assert.equal(r.harvest(x,z),false);const balance=r.family.coins;
        assert.ok(r.useFood('carrot','sell','mark'));
        const after=g.reload();assert.ok(after.family.coins>balance);assert.equal(after.family.harvest.carrot,0);
        assert.equal(after.useFood('carrot','sell','mark'),false);
    }finally{delete ctx.WorldWeather;}
});
