'use strict';
const assert=require('node:assert/strict');
const {test}=require('node:test');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {load,WALK}=require('../tools/harness');
const THREE=require('../walk/three.min.js');
const {ctx,world}=load();
const noop=()=>{};
function element(){
    return {style:{},classList:{add:noop,toggle:noop,remove:noop},setAttribute:noop,
        append:noop,addEventListener:noop,querySelector:element,querySelectorAll:()=>[],
        getContext:()=>({fillRect:noop,strokeRect:noop,fillText:noop,createRadialGradient:()=>({addColorStop:noop})})};
}
Object.assign(ctx,{window:ctx,performance,addEventListener:noop,matchMedia:()=>({matches:false}),
    document:{...element(),head:element(),body:element(),createElement:element}});
for(const f of ['turned-soil.js','earth.js','tyre-tracks.js','tractor.js'])
    vm.runInContext(fs.readFileSync(path.join(WALK,f),'utf8'),ctx,{filename:f});

function route(hz,softness,hitch=false,grade=0,water=0){
    const initial={tractor:{x:0,z:0,yaw:0,owned:true},trailer:{x:0,z:-4,yaw:0,owned:true,hitched:hitch},load:hitch?Array(20).fill('bag'):[]};
    ctx.localStorage={getItem:()=>JSON.stringify(initial),setItem:noop};
    const scene=new THREE.Scene(),earth={wheelSoftness:()=>softness,rutCommit:()=>false,rut:()=>0,puddleAt:()=>water};
    const t=ctx.createTractor(THREE,scene,{ground:(x,z)=>15+z*grade,earth,message:noop,limit:100});
    t.enter();assert.equal(t.driving,true);
    const run=(forward,s)=>{for(let k=0;k<hz*s;k++)t.update(1/hz,null,{forward,right:0});};
    run(1,3);
    const distance=t.state.tractor.z;
    assert.ok(distance>1);
    const spray=scene.getObjectByName('tyre-spray');
    assert.equal(!!spray?.visible,water>0);
    run(-1,2);
    assert.ok(t.speed<0,'После торможения можно выехать назад');
    const z=t.state.tractor.z;
    run(-1,1);
    assert.ok(t.state.tractor.z<z);
    if(hitch)assert.ok(t.hitched&&t.state.trailer.z< t.state.tractor.z);
    run(0,3);
    assert.equal(t.speed,0);
    assert.ok(!spray?.visible);
    return distance;
}
test('Тяга и тормоз на 15/30/60 Гц, мокрая колея, прицеп, уклон и выход задним ходом',()=>{
    let expected;
    for(const hz of [15,30,60]){
        const dry=route(hz,.18),wet=route(hz,1,false,0,1),loaded=route(hz,1,true),climb=route(hz,1,true,.14);
        assert.ok(dry>wet&&wet>loaded&&loaded>climb);
        const distances=[dry,wet,loaded,climb];
        expected??=distances;
        distances.forEach((d,i)=>assert.ok(Math.abs(d-expected[i])<1e-5));
    }
});
test('Пробуксовка растёт с нагрузкой, ручник держит технику на склоне',()=>{
    const wheel={v:0,steep:0};
    const slip=(up,load,gas)=>{
        ctx.tractorDriveStep(wheel,1/60,gas,up,false,.85,load,1);
        return wheel.slip;
    };
    const light=slip(0,0,1),laden=slip(0,1,1),uphill=slip(.3,1,1);
    assert.ok(uphill>laden&&laden>light&&light>0);
    assert.ok(slip(.3,1,.3)<uphill);
    wheel.v=3;
    for(let i=0;i<120;i++)ctx.tractorDriveStep(wheel,1/60,1,-.3,true,1,1,1);
    assert.equal(wheel.v,0);
    assert.equal(wheel.slip,0);
});
test('Увлажнение усиливает просадку грунта, не нарушая защиты настила',()=>{
    function pass(wet){
        ctx.localStorage={getItem:()=>null,setItem:noop};
        const earth=ctx.forestEarth(world);
        earth.moistureAt=()=>wet;
        const t=ctx.wheelTrail(earth,noop);
        for(let k=0;k<=30;k++)t.wheel('l',-7,31+k*.1,0,.31,1,1,1,3);
        earth.landscape.set('-7,35',{type:'path'});
        assert.equal(earth.wheelSoftness(-7,35),0);
        assert.equal(earth.rut(-7,35,.01),0);
        return earth.rutAt(-7,32);
    }
    const dry=pass(0),wet=pass(1);
    assert.ok(dry>0&&wet>dry&&wet<=.07);
});
test('Брызги только при движении через лужу, без выбросов при телепорте и на сухом грунте',()=>{
    let water=1;const hits=[];
    const t=ctx.wheelTrail({wheelSoftness:()=>0,puddleAt:()=>water},noop,(...args)=>hits.push(args));
    const wheel=(x,speed)=>t.wheel('l',x,1,.1,.31,1,1,-1,speed);
    wheel(0,0);wheel(0,0);wheel(.15,.2);water=0;wheel(.58,3);water=1;wheel(100,4);
    assert.equal(hits.length,0);
    wheel(100.16,3);
    assert.deepEqual(hits,[[100.14,1,.1,-1,3,1]]);
});
test('Единый пул на все колёса, выключение после оседания капель',()=>{
    const scene=new THREE.Scene(),spray=ctx.tyreSpray(THREE,scene,new THREE.Texture());
    const points=scene.children[0];
    for(const eco of [true,false,true]){
        ctx.walkEconomy=()=>eco;
        for(let k=0;k<150;k++)spray.emit(2,5,4,0,1,6,1);
        spray.update(1/60);
        assert.equal(scene.children.length,1);
        assert.equal(points.geometry.drawRange.count,eco?16:60);
        assert.deepEqual(Array.from(points.geometry.attributes.position.array.slice(0,3)),[2,5,4]);
        spray.update(1/60);
        assert.ok(points.geometry.attributes.position.getY(0)>5);
    }
    for(let k=0;k<12;k++)spray.update(.1);
    assert.equal(points.visible,false);
    assert.equal(points.geometry.drawRange.count,0);
});
