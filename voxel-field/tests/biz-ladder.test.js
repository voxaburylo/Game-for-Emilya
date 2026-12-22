'use strict';
// Лестница своего бизнеса (walk/biz-ladder.js + GameBalance.ladder в prices.js).
const {test}=require('node:test');
const assert=require('node:assert/strict');
require('../walk/prices.js');
const {createLadder}=require('../walk/biz-ladder.js');
const steps=globalThis.GameBalance.ladder.steps;

function memory(init=null){let d=init;return {load:()=>d,save:v=>{d=JSON.parse(JSON.stringify(v));},get data(){return d;}};}

test('лавки окупаются за 3 дня, дела в городе — за 8–10, доход внутри каждой части растёт', ()=>{
    let day=0;
    for(const s of steps.slice(1)){
        // Лавка продаёт то, что ребёнок вырастил сам; дело в городе приносит монеты без него,
        // поэтому с 22.12 платит меньше. Сравниваем части по отдельности.
        const town=['city','grow','company'].includes(s.id);
        if(s.id==='city')day=0;
        assert.ok(s.day>day,s.id+' приносит больше предыдущей');day=s.day;
        const days=s.price/s.day;
        assert.ok(days>=(town?7:.3)&&days<=(town?10:3),s.id+' окупается за '+days.toFixed(1)+' дня');
    }
    // Самая большая компания приносит за день не больше часа обычной игры (20–40 ₵/мин).
    assert.ok(steps.at(-1).day<=40*60);
});

test('ступени открываются продажами, поздняя засчитывает ранние', ()=>{
    const store=memory(),events=[];
    const L=createLadder({store,steps,emit:e=>events.push(e)});
    const owned={basket:false,stall:false,seller:false};
    for(const id of Object.keys(owned))L.register(id,{done:()=>owned[id]});
    assert.equal(L.stage(),0);
    assert.equal(L.can('basket'),true);
    assert.equal(L.can('stall'),false);
    owned.basket=true;L.check();
    assert.equal(L.stage(),1);
    L.addSold(19);assert.equal(L.can('stall'),false);
    L.addSold(1);assert.equal(L.can('stall'),true);
    assert.equal(L.progress('stall'),1);
    assert.equal(L.can('seller'),false);
    // Старое сохранение: лавка с продавцом без корзинки — ступень 3, ничего не отнимаем.
    owned.basket=false;owned.seller=true;L.check();
    assert.equal(L.stage(),3);
    assert.equal(L.can('stall'),true);
    assert.ok(events.some(e=>e.type==='stage'&&e.stage===3));
    assert.equal(store.data.sold,20);
});

test('продажи сохраняются и переживают перезапуск, мусор не ломает', ()=>{
    const store=memory({sold:57,stage:2});
    assert.equal(createLadder({store,steps}).sold,57);
    assert.equal(createLadder({store:memory({sold:-5}),steps}).sold,0);
    assert.equal(createLadder({store:memory('мусор'),steps}).sold,0);
    const L=createLadder({store:memory(),steps});
    L.addSold(-3);L.addSold(NaN);assert.equal(L.sold,0);
    L.seed(40);L.seed(10);assert.equal(L.sold,40);
});

test('ступени города считают свой прогресс звёздами', ()=>{
    const L=createLadder({store:memory(),steps});
    L.register('grow',{done:()=>false,progress:()=>.5});
    assert.equal(L.progress('grow'),.5);
    const v=L.view();
    assert.equal(v.length,6);
    assert.equal(v[0].next,true);
    assert.equal(v[5].locked,true);
});

test('праздник ступеньки один: уволил и снова нанял продавца — второй раз не поздравляем', ()=>{
    const seen=[];let hired=false;
    const store=memory(),L=createLadder({store,steps,emit:d=>{if(d.type==='stage')seen.push(d.stage);}});
    L.register('seller',{done:()=>hired,price:()=>-1});
    hired=true;L.check();hired=false;L.check();hired=true;L.check();
    assert.deepEqual(seen,[3]);
    assert.equal(L.view().find(s=>s.id==='seller').price,0,'продавец бесплатный: цены на ступеньке нет');
});
