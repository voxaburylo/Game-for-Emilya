'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const {load,WALK}=require('../tools/harness');
const Three=require('../walk/three.min.js');
const THREE={...Three,TextureLoader:class{load(){return new Three.Texture();}}};
const {ctx,world}=load();
for(const f of ['turned-soil.js','earth.js','collision.js','tipper.js','haul.js'])
    vm.runInContext(fs.readFileSync(path.join(WALK,f),'utf8'),ctx,{filename:f});
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-5,a+' ≠ '+b);

function setup(soil=0,earth={bladeFree:()=>true,bladeCommit(){},dumpBlade:(x,z,v)=>v},ground=()=>7){
    const truck={x:-39.9,z:71,yaw:Math.PI/2,owned:true,soil};
    const state={drive:'tipper',tipper:truck},body=ctx.createTipper(THREE),collision=ctx.createCollision();
    body.position.set(truck.x,ground(truck.x,truck.z),truck.z);
    body.rotation.set(0,truck.yaw,0,'YXZ');
    const point=(x=0,z=-1)=>body.localToWorld(new THREE.Vector3(x,1.65,z));
    let saved=soil;
    const haul=ctx.createHaul(THREE,{earth,ground,collision,state,body,save(){saved=truck.soil;},message(){}});
    function finish(hz=30){
        for(let i=0;i<5*hz&&haul.busy;i++)haul.update(1/hz);
        assert.ok(!haul.busy);
        near(body.getObjectByName('tipperBed').rotation.x,0);
    }
    return {haul,truck,state,body,point,collision,earth,finish,saved:()=>saved};
}

test('На склоне земля падает вертикально, полный или слишком высокий борт защищает землю под машиной',()=>{
    const {haul,body,point,truck,state,saved}=setup();
    state.drive='jcb';
    body.rotation.set(.21,1.34,-.13,'YXZ');
    const p=point(.93,-2.47);
    near(haul.height(p),p.y);
    p.y-=.05;
    assert.ok(haul.target(p));assert.equal(haul.load(p,1),0);
    p.y+=3;
    truck.owned=false;
    assert.ok(haul.target(p));assert.equal(haul.load(p,1),0);
    truck.owned=true;
    for(const outside of [point(.96),point(-.96),point(0,-2.5),point(0,.66)]){
        assert.ok(!haul.target(outside));assert.equal(haul.load(outside,1),0);
    }
    for(const v of [-1,0,NaN,Infinity])assert.equal(haul.load(p,v),0);
    assert.equal(haul.volume,0);
    for(let i=0;i<15;i++)assert.equal(haul.load(p,.25),.25);
    assert.equal(haul.load(p,.18),.18);
    near(haul.load(p,.25),.07);
    assert.ok(haul.target(p));assert.equal(haul.load(p,1),0);
    assert.equal(haul.volume,4);assert.equal(saved(),haul.capacity);
    assert.ok(body.getObjectByName('tipperSoil').visible);
});

test('Разгрузка требует остановки, свободной площадки за кузовом и водителя в самосвале',()=>{
    const {haul,state,collision,earth,truck}=setup(2);
    for(const v of [.3,-.3,-2,NaN])assert.ok(!haul.unload(v));
    truck.owned=false;assert.ok(!haul.unload(0));truck.owned=true;
    state.drive='jcb';assert.ok(!haul.unload(0));state.drive='tipper';
    earth.bladeFree=()=>false;assert.ok(!haul.unload(0));earth.bladeFree=()=>true;
    // Край чужой машины задевает насыпь, но сам центр свободен.
    collision.add((x0,z0,x1,z1,out)=>out.push({x:-45.2,z:71,hw:1,hd:2,rot:0}));
    assert.ok(!haul.unload(0));
    assert.equal(haul.volume,2);assert.ok(!haul.busy);
    assert.ok(!setup().haul.unload(0));
});

test('Кузов плавно поднимается, комья падают из-под борта, насыпь растёт порциями при 15–60 Гц',()=>{
    for(const hz of [15,30,60]){
        const {haul,body,point,earth,finish,saved}=setup(4);
        let pile=0;
        earth.dumpBlade=(x,z,v)=>{near(x,-43.5);near(z,71);pile+=v;return v;};
        assert.ok(haul.unload(-.2));assert.ok(haul.busy);
        assert.ok(!haul.unload(0));assert.equal(haul.load(point(),1),0);
        haul.update(.77);
        const bin=body.getObjectByName('tipperBed');
        assert.ok(bin.rotation.x<-.3&&bin.rotation.x>-.8);
        assert.equal(pile,0);
        for(let i=0;i<8;i++)haul.update(.02);
        const clods=body.getObjectByName('tipper-clods'),m=new THREE.Matrix4();
        assert.ok(clods.isInstancedMesh&&clods.visible&&clods.count>0);
        clods.getMatrixAt(0,m);
        const start=new THREE.Vector3().setFromMatrixPosition(m);
        haul.update(.02);clods.getMatrixAt(0,m);
        assert.ok(m.elements[14]<start.z&&start.z<-2.48&&m.elements[13]<start.y);
        haul.update(.22);
        assert.ok(pile>0&&pile<4);near(haul.volume+pile,4);near(saved(),haul.volume);
        finish(hz);
        near(pile,4);assert.equal(saved(),0);assert.equal(haul.volume,0);
        assert.ok(!clods.visible&&!body.getObjectByName('tipperSoil').visible);
    }
});

test('После отказа, частичного приёма и смены машины остаток остаётся в кузове',()=>{
    const {haul,earth,state,finish,saved}=setup(2);
    let pile=0;
    earth.dumpBlade=()=>0;
    haul.unload(0);finish();near(haul.volume,2);
    earth.dumpBlade=()=>{pile+=.17;return .17;};
    haul.unload(0);finish();near(pile,.17);near(saved()+pile,2);
    earth.dumpBlade=(x,z,v)=>{pile+=v;return v;};
    haul.unload(0);haul.update(1.1);
    state.drive='jcb';finish();
    assert.ok(pile>.17&&pile<2);near(saved()+pile,2);
    state.drive='tipper';haul.unload(0);haul.update(5);assert.ok(!haul.busy);
    near(pile,2);assert.equal(saved(),0);
});

test('При перекрытии площадки и перезагрузке грунт сохраняется и на рельефе, и в самосвале',()=>{
    const store=new Map();
    ctx.localStorage={getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v)};
    const ground=(x,z)=>ctx.surveyHeight(world,x,z);
    const pile=e=>Array.from(e.graded).reduce((sum,k)=>sum+.25*e.loose[k],0);
    const total=3.74,earth=ctx.forestEarth(world),first=setup(total,earth,ground);
    assert.ok(first.haul.unload(0));
    for(let i=0;i<40&&first.haul.volume===total;i++)first.haul.update(.05);
    assert.ok(first.saved()<total&&first.saved()>0);
    const left=first.saved();
    const after=ctx.forestEarth(world);
    near(pile(after)+left,total);
    ctx.fishingPiers={deckAt:()=>6};
    try{first.finish();near(first.haul.volume,left);}finally{delete ctx.fishingPiers;}
    const second=setup(left,after,ground);
    assert.ok(second.haul.unload(0));second.finish();
    assert.equal(second.saved(),0);
    const restored=ctx.forestEarth(world);
    for(let i=0;i<90;i++)restored.soilStep(1/60);
    near(pile(restored),total);
    assert.ok(restored.gradeOffset(-43.5,71)>.2);
});
