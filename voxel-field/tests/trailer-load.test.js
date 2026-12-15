'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
// actor-harness может установить GLTFLoader в общем экземпляре Three.js
// при запуске нескольких тестов в одном процессе. Грузу модели не нужны.
const THREE={...require('../walk/three.min.js'),GLTFLoader:null};
const bagKey='riverside.walk.litter.v1',tractorKey='riverside.walk.tractor.v1';
const noop=()=>{};

// Сохранения v1. Загружаем игровые модули без WebGL, сети и загрузчика моделей.
function profile(count,bag=[]){
    return new Map([
        [bagKey,JSON.stringify({bag,delivered:7})],
        [tractorKey,JSON.stringify({tractor:{owned:true,x:0,z:0,yaw:0},
            trailer:{owned:true,hitched:true,x:0,z:-4,yaw:0},load:Array(count).fill('can')})]
    ]);
}
function setup(records){
    const buttons=[],messages=[];
    const node=()=>({style:{},classList:{add:noop,toggle:noop,remove:noop},
        getContext:()=>({fillRect:noop,strokeRect:noop,fillText:noop,createRadialGradient:()=>({addColorStop:noop})}),
        setAttribute:noop,addEventListener:noop,append:noop,remove:noop,querySelector:node,querySelectorAll:()=>[]});
    const document={...node(),createElement:node,head:node(),body:{...node(),append:b=>buttons.push(b)}};
    const ctx=vm.createContext({document,window:{addEventListener:noop},addEventListener:noop,
        clearTimeout:noop,setTimeout:noop,performance,matchMedia:()=>({matches:false}),
        localStorage:{getItem:k=>records.get(k),setItem:(k,v)=>records.set(k,v)}});
    for(const name of ['litter','haul','soil-trailer','backhoe-rig','backhoe','backhoe-controls','tractor']){
        vm.runInContext(fs.readFileSync(require.resolve('../walk/'+name+'.js'),'utf8'),ctx,{filename:name+'.js'});
    }
    const scene=new THREE.Scene(),ground=()=>10,message=s=>messages.push(s);
    const litter=ctx.createLitter(THREE,scene,{earth:{},ground,message});
    const machine=ctx.createTractor(THREE,scene,{ground,limit:300,litter,message});
    function pour(){
        machine.update(.3,{position:machine.state.trailer},{forward:0,right:0});
        buttons.find(b=>b.title==='Высыпать мешок в прицеп').onclick();
    }
    return {machine,litter,pour,messages};
}

test('При частичной выгрузке остаток мешка и содержимое прицепа переживают перезапуск',()=>{
    const records=profile(19,['box','bag','tyre']);
    const {machine,litter,pour,messages}=setup(records);
    pour();
    assert.equal(machine.state.load.length,20);
    assert.equal(machine.state.load.at(-1),'box');
    assert.equal(litter.bag,2);
    assert.match(messages.at(-1),/осталось 2/);
    const restored=setup(records);
    restored.pour(); // Прицеп уже полон.
    assert.equal(restored.machine.state.load.length,20);
    assert.equal(restored.machine.state.load.at(-1),'box');
    assert.equal(restored.litter.bag,2);
    assert.deepEqual([...restored.litter.takeBag()],['bag','tyre']);
    assert.equal(JSON.parse(records.get(bagKey)).delivered,7);
});

test('Мешок целиком помещается в свободный прицеп',()=>{
    const records=profile(0,['tyre','can']);
    const {pour}=setup(records);
    pour();
    const {machine,litter}=setup(records);
    assert.deepEqual([...machine.state.load],['tyre','can']);
    assert.equal(litter.bag,0);
});

test('Подбор у трактора и у прицепа за один кадр расходует общий остаток мест',()=>{
    for(const n of [18,19]){
        const records=profile(n);
        const {machine,litter}=setup(records);
        for(const [key,z,kind] of [['front',1,'bag'],['rear',-5,'tyre']]){
            litter.spots.push({key,x:0,z,kind,obj:new THREE.Group()});
        }
        machine.enter();
        machine.update(1/30,null,{forward:0,right:0});
        assert.equal(machine.state.load.length,20);
        assert.equal(machine.state.load[n],'bag');
        assert.equal(litter.spots[0].obj,null);
        assert.equal(Boolean(litter.spots[1].obj),n===19);
        assert.equal(Boolean(JSON.parse(records.get(bagKey)).picked.rear),n===18);
        assert.deepEqual(JSON.parse(records.get(tractorKey)).load,[...machine.state.load]);
    }
});
