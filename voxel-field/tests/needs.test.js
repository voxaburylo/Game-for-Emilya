'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
function load(file,name){
    const source=fs.readFileSync(path.join(__dirname,'../walk',file),'utf8');
    return vm.runInNewContext(source+'\n'+name,{localStorage:{getItem:()=>null,setItem(){}}});
}
const needs=load('needs.js','residentNeeds');

test('Старое сохранение сохраняет бодрость, профили независимы',()=>{
    const a=needs(undefined,43),b=needs();
    a.advance(42,true);
    assert.equal(a.data.energy,41.6);
    assert.equal(a.data.water,83);
    assert.equal(b.data.water,85);
    assert.equal(needs(a.data).data.energy,a.data.energy);
});
test('Сон от усталости только в безопасном месте. Дремота и прерванный сон не заменяют кровать',()=>{
    const n=needs({energy:0});
    assert.equal(n.advance(90,false),undefined);
    assert.equal(n.advance(1,true),'energy');
    assert.equal(n.advance(18,true),undefined);
    assert.equal(n.advance(1,true),'doze');
    n.finish('doze');
    assert.equal(n.data.energy,14);
    n.finish('nap');
    n.finish('sleep',false);
    assert.equal(n.data.energy,30);
    const saved=needs(n.data);
    assert.ok(saved.data.exhausted);
    saved.finish('sleep');
    assert.equal(saved.data.exhausted,false);
    assert.equal(saved.data.energy,100);
});
test('После предупреждения есть время сходить в туалет, при опоздании помогает душ',()=>{
    const n=needs({relief:0});
    assert.equal(n.advance(1,true),'relief');
    n.advance(28,true);
    assert.equal(n.data.wet,false);
    n.advance(90,false);
    assert.equal(n.advance(1,true),'accident');
    n.finish('wash');
    n.finish('shower',false);
    assert.equal(n.data.wet,true);
    n.finish('shower');
    assert.equal(n.data.wet,false);
    assert.equal(n.data.hygiene,100);
    n.finish('toilet');
    assert.equal(n.data.relief,100);
    n.finish('drink');
    assert.equal(n.data.water,100);
    assert.ok(n.data.relief<100);
});
test('Поплавочная удочка автоматически выбирает наживку, пустой запас не мешает забросу',()=>{
    const t=load('fishing-tackle.js','FishingTackle');
    t.state.bait='lure';
    t.state.baits={lure:1,bread:1};
    assert.equal(t.current().baitId,'bread');
    t.useBait();
    assert.equal(t.state.baits.bread,0);
    assert.equal(t.current().free,true);
    assert.equal(t.current().baitId,'worm');
    assert.equal(t.useBait(),true);
    assert.equal(t.state.baits.lure,1);
    assert.equal(t.state.baits.worm,undefined);
});
