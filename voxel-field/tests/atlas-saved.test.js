'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const {load,WALK}=require('../tools/harness');

function setup(){
    const {ctx,world,field}=load();
    world.frontier=field;
    const storage=new Map();
    let writes=0;
    ctx.localStorage={getItem:key=>storage.get(key)??null,setItem:()=>writes++};
    for(const name of ['earth','farm','plant-life','land','fishing-piers','world-map','atlas-saved'])
        vm.runInContext(fs.readFileSync(path.join(WALK,name+'.js'),'utf8'),ctx,{filename:name});
    const sources=ctx.savedAtlasSources(world);
    const map=ctx.createWorldAtlas(sources);
    return {ctx,world,sources,map,storage,writes:()=>writes};
}
test('Резервная карта читает постройки из действующего сохранения без запуска 3D и записи',()=>{
    const {map,storage,sources,writes}=setup();
    const first=map.read();
    assert.equal(first.places.filter(o=>o.kind==='landmark').length,3);
    assert.equal(first.parts.filter(o=>o.kind==='pier').length,sources.piers.length);
    storage.set('riverside.walk.farm.v1',JSON.stringify({
        coops:[{x:-12,z:26,yaw:2}],fences:[{x:-11,z:28,axis:'z',gate:true}]}));
    storage.set('riverside.walk.orchard.v1',JSON.stringify([{kind:'pear',x:-3.25,z:34.5}]));
    storage.set('riverside.walk.land.v1',JSON.stringify({owned:['biz-city-1'],shops:{
        'biz-city-1':{kind:'food'},'biz-city-2':{kind:'veg'}}}));
    const now=map.read();
    assert.equal(map.read(),now);
    assert.ok(now.places.some(o=>o.kind==='coop'&&o.x===-11.5&&o.z===26.5));
    assert.ok(now.parts.some(o=>o.kind==='fence'));
    assert.ok(now.parts.some(o=>o.kind==='tree'&&o.x===-3.25&&o.z===34.5));
    assert.equal(now.places.filter(o=>o.kind==='shop').length,1);
    assert.ok(now.places.some(o=>o.name==='Ресторан'&&o.x===59&&o.z===16.6));
    storage.clear();
    assert.deepEqual(map.read().places,first.places);
    assert.deepEqual(map.read().parts,first.parts);
    assert.equal(writes(),0);
});
test('Повреждённые записи и недоступное хранилище не мешают открыть 2D-карту',()=>{
    const {ctx,map,storage,writes}=setup();
    const first=map.read();
    storage.set('riverside.walk.orchard.v1','[');
    storage.set('riverside.walk.land.v1',JSON.stringify({owned:['biz-city-1'],shops:{'biz-city-1':{kind:'__proto__'}}}));
    storage.set('riverside.walk.farm.v1',JSON.stringify({coops:{},fences:[null,{x:1,z:3,axis:'bad'}]}));
    assert.deepEqual(map.read().parts,first.parts);
    storage.set('riverside.walk.orchard.v1',JSON.stringify([null,{x:1,z:3,kind:'constructor'},{x:3,z:2,kind:'apple'}]));
    assert.equal(map.read().parts.length,first.parts.length+1);
    ctx.localStorage.getItem=()=>{throw Error('denied');};
    assert.deepEqual(map.read().parts,first.parts);
    assert.equal(writes(),0);
});
