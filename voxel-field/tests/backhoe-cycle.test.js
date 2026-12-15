'use strict';
// Полный цикл через контроллер JCB и физику долины. Контрольный шарнир
// всегда точно дотягивается до цели. Настоящая кинематика проверяется в backhoe-rig.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {load,WALK}=require('../tools/harness');
const three=require('../walk/three.min.js');
const THREE={...three,TextureLoader:class{load(){return new three.Texture();}}};
const {ctx,world}=load();
for(const file of ['turned-soil','earth','tipper','haul','backhoe']){
    vm.runInContext(fs.readFileSync(path.join(WALK,file+'.js'),'utf8'),ctx,{filename:file});
}
function setup({withTruck=true,soil=0,stored}={}){
    const store=stored??new Map();
    ctx.localStorage={getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v)};
    const earth=ctx.forestEarth(world),ground=(x,z)=>ctx.surveyHeight(world,x,z);
    const state=JSON.parse(store.get('st')||'null')||{
        jcb:{x:-43.25,z:75.6,yaw:0,owned:true},drive:'jcb',
        tipper:{x:-45.72,z:73.68,yaw:0,owned:withTruck,soil}};
    const save=()=>store.set('st',JSON.stringify(state));
    const scene=new THREE.Scene(),body=new THREE.Group(),truck=new THREE.Group();
    for(const [obj,o] of [[body,state.jcb],[truck,state.tipper]]){
        scene.add(obj);obj.position.set(o.x,ground(o.x,o.z),o.z);
    }
    truck.userData.setLoad=()=>{};
    const haul=ctx.createHaul(THREE,{body:truck,earth,state,ground,save,message(){}});
    const pivot=new THREE.Vector3(0,.46,-1.703);
    const rig={pivot,set({yaw,height,reach}){
        return body.localToWorld(new THREE.Vector3(reach*Math.sin(yaw),height,pivot.z-reach*Math.cos(yaw)));
    },stow(){}};
    const receiver={body:truck,cargo:haul,name:'Самосвал',z:-.92,rim:1.65,available:()=>true};
    const rear=ctx.createBackhoe(THREE,{earth,scene,body,ground,state,save,makeRig:()=>rig,
        receivers:()=>state.tipper.owned?[receiver]:[]});
    function tick(hz,controls){
        earth.soilStep(1/hz);
        haul.update(1/hz);
        rear.update(1/hz,controls);
    }
    function settle(hz=30){
        let frames=0;
        while(rear.phase&&frames<8*hz){tick(hz);frames++;}
        assert.equal(rear.phase,'');
        assert.ok(frames/hz<4.8,'Сработал таймаут '+frames/hz);
    }
    function balance(expected=0){
        let net=rear.carry+haul.volume;
        for(const k of earth.graded)net+=.25*(earth.loose[k]+1.25*(earth.grades[k]-earth.loose[k]));
        assert.ok(Math.abs(net-expected)<.00003,'Баланс '+net);
    }
    rear.open();settle();
    return {state,earth,truck,haul,rear,store,tick,settle,balance};
}
for(const hz of [15,30,60])test('Путь грунта через JCB, кузов и отвал · '+hz+' Гц',()=>{
    const {rear,haul,tick,settle,state,balance}=setup();
    const start=rear.tip.clone();
    for(let i=0;i<3;i++){
        rear.action('dig');settle(hz);
        assert.ok(rear.carry>.05&&rear.carry<=.25);
        balance();
        rear.action('dig');settle(hz);
        assert.equal(rear.carry,0);
        assert.ok(start.distanceTo(rear.tip)<.01);
        balance();
    }
    assert.ok(haul.volume>.5);
    rear.close();state.drive='tipper';
    assert.equal(haul.unload(0),true);
    for(let i=0;i<5*hz;i++)tick(hz);
    assert.equal(haul.busy,false);assert.equal(haul.volume,0);
    balance();
});
test('При перезагрузке после прерывания среза земля сохраняется ровно один раз',()=>{
    const a=setup({withTruck:false});
    a.rear.action('dig');
    for(let i=0;i<240&&!a.rear.carry;i++)a.tick(60);
    assert.ok(a.rear.carry>0);
    a.rear.action('dig');
    assert.equal(a.rear.phase,'');a.balance();
    const b=setup({stored:a.store});
    assert.equal(b.rear.carry,a.rear.carry);b.balance();
    b.rear.action('dig');assert.equal(b.rear.phase,'');
    b.rear.action('dump');b.settle();b.balance();
    assert.equal(b.rear.carry,0);
});
test('Нет удалённой погрузки при перемещении кузова во время поворота',()=>{
    const {rear,haul,truck,tick,settle,balance}=setup();
    rear.action('dig');settle();
    const load=rear.carry;
    rear.action('dig');
    for(let i=0;i<80&&rear.phase!=='swing';i++)tick(30);
    assert.equal(rear.phase,'swing');
    truck.position.x-=6;settle();
    assert.equal(haul.volume,0);assert.equal(rear.carry,load);
    assert.equal(rear.locate(),null);balance();
});
test('Неполная выгрузка сохраняет остаток, поднятый ковш и поворот сами не копают',()=>{
    const {rear,haul,tick,settle,balance,earth}=setup({soil:3.99});
    for(let i=0;i<20;i++)tick(30,{lift:1,extend:-1,swing:1});
    assert.equal(earth.graded.size,0);
    for(let i=0;i<20;i++)tick(30,{lift:-1,extend:1,swing:-1});
    rear.action('dig');settle();
    const loaded=rear.carry;
    rear.action('dig');settle();
    assert.equal(haul.volume,4);
    assert.ok(Math.abs(rear.carry-(loaded-.01))<1e-6);
    assert.equal(rear.locate(),null);
    balance(3.99);
});
test('Ручной режим набирает грунт, удерживает его при подъёме и сбрасывает в новом месте',()=>{
    const {rear,tick,balance}=setup({withTruck:false});
    for(let i=0;i<56;i++)tick(30,{lift:-1});
    assert.ok(rear.carry>0);
    const volume=rear.carry;
    for(let i=0;i<60;i++)tick(30,{lift:1,curl:1});
    assert.ok(rear.carry>=volume);
    for(let i=0;i<30;i++)tick(30,{swing:-1});
    assert.ok(rear.carry>0);
    for(let i=0;i<30;i++)tick(30,{curl:-1});
    assert.equal(rear.carry,0);balance();
});

test('Стрела захватывает высокий откос и передаёт плотность из ковша в кузов',()=>{
    const {rear,earth,haul,settle,state,tick}=setup();
    const {x,z}=rear.tip;
    assert.ok(earth.dumpBlade(x,z,2.4,1.6,2050)>2);
    earth.bladeCommit(true);
    for(let i=0;i<60;i++)tick(60);
    assert.ok(ctx.surveyHeight(world,x,z)>rear.tip.y-.30);
    rear.action('dig');settle();
    assert.ok(rear.carry>.05);
    const volume=rear.carry,density=state.jcb.bucketDensity;
    assert.ok(density>1500);
    rear.action('dig');settle();
    assert.equal(haul.volume,volume);
    assert.ok(Math.abs(haul.density-density)<.001);
});
