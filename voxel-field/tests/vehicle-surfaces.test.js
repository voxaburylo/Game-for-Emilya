'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {WALK}=require('../tools/harness');
const {context,THREE,noop,loaded}=require('../tools/actor-harness');
const read=name=>fs.readFileSync(path.join(WALK,name+'.js'),'utf8');

function coastAndBrake(gait,hz){
    const ride={braking:false,gait:()=>gait};
    const env=vm.createContext({walkRide:ride,clamp:context.clamp});
    const src=read('walk');
    vm.runInContext(src.slice(src.indexOf('function residentMotion('),src.indexOf('function bindWalkStick(')),env);
    const motion=env.residentMotion();
    let x=0,z=0;
    for(let i=0;i<5*hz;i++){
        ride.braking=i>=4*hz;
        const step=motion.update(i>=2*hz&&i<3*hz?1:0,i<2*hz?1:0,null,0,1/hz);
        x+=step.vx/hz;z+=step.vz/hz;
    }
    assert.equal(motion.update(0,0,null,0,1/hz).speed,0);
    return {x,z};
}

test('Велосипед и самокат распознают песок и сохраняют приоритет настила над берегом',async()=>{
    vm.runInContext(read('river'),context);
    for(const id of ['bike','scooter']){
        const resident=new THREE.Group();
        context.localStorage={getItem:()=>JSON.stringify({owned:{[id]:true},riding:id}),setItem:noop};
        const surfaces={};
        for(const [kind,base,y] of [['paved','stone',4.9],['sand','grass',4.9],['dirt','dirt',8]]){
            context.walkAmbience={surfaceAt:()=>base};
            const ride=context.createRide(THREE,{resident,field:{height:()=>y},stop:noop,message:noop,person:{}});
            await loaded();
            assert.equal(ride.road,kind==='paved'?'stone':kind);
            surfaces[kind]=ride.gait();
            const ref=coastAndBrake(surfaces[kind],60);
            for(const hz of [10,30]){
                const run=coastAndBrake(surfaces[kind],hz);
                assert.ok(Math.hypot(run.x-ref.x,run.z-ref.z)<1e-6);
            }
        }
        const {paved,dirt,sand}=surfaces;
        for(const key of ['acceleration','run','turnRate','brake']){
            assert.ok(paved[key]>dirt[key]&&dirt[key]>sand[key],key);
        }
        assert.ok(sand.drag>dirt.drag&&dirt.drag>paved.drag);
    }
});

// Exercise the actual vehicle and blade without a WebGL context or sound hardware.
function driveTractor(hz,softness){
    const paint={fillRect:noop,strokeRect:noop,fillText:noop,
        createRadialGradient:()=>({addColorStop:noop})};
    const node=()=>({style:{},classList:{add:noop,toggle:noop,remove:noop},
        getContext:()=>paint,setAttribute:noop,addEventListener:noop,append:noop,
        querySelector:node,querySelectorAll:()=>[]});
    const document={...node(),createElement:node,head:node(),body:node()};
    const ctx=vm.createContext({window:{addEventListener:noop},document,addEventListener:noop,
        performance,matchMedia:()=>({matches:false}),localStorage:{getItem:()=>null,setItem:noop}});
    const three={...THREE,GLTFLoader:null,TextureLoader:class{load(){return new THREE.Texture();}}};
    for(const name of ['tyre-tracks','blade','tractor'])vm.runInContext(read(name),ctx,{filename:name});
    const tread=[],cuts=[];
    const earth={terrainRevision:0,wheelSoftness:()=>softness,
        rut:(x,z,d)=>{tread.push([x,z,d]);return d;},rutCommit:()=>false,
        bladeCommit:noop,bladeFree:()=>true,bladePass:({x,z})=>{cuts.push([x,z]);return {};}};
    const machine=ctx.createTractor(three,new THREE.Scene(),{
        ground:(x,z)=>9+.05*z,earth,limit:300,message:noop});
    machine.state.tractor.owned=true;
    machine.blade.buy();
    machine.put(0,0,0);
    machine.enter();
    machine.blade.lower(machine.state.tractor);
    const rider=new THREE.Group(),wheel=new THREE.Group();
    machine.objects.tractor.userData.wheels=[{o:wheel,r:.5}];
    for(let i=0;i<4*hz;i++){
        machine.update(1/hz,rider,{forward:i<3*hz?1:0,right:i>=hz&&i<3*hz?.65:0});
    }
    const site=machine.exit();
    assert.ok(site&&Number.isFinite(site.z)&&machine.heightAt(site.x,site.z)>4.5);
    assert.ok(cuts.length>2*hz);
    assert.equal(machine.blade.level,-1);
    return {tread,distance:.5*wheel.rotation.x,site:{...site}};
}

test('Трактор с отвалом проходит ту же дугу на 10, 30 и 60 Гц и оставляет одинаковые следы',()=>{
    const ref=driveTractor(60,.8);
    assert.ok(ref.tread.length>100);
    for(const hz of [10,30]){
        const other=driveTractor(hz,.8);
        assert.ok(Math.abs(ref.distance-other.distance)<1e-6);
        assert.deepEqual(other.tread,ref.tread);
        assert.deepEqual(other.site,ref.site);
    }
    const paved=driveTractor(30,0);
    assert.ok(paved.distance>ref.distance);
    assert.equal(paved.tread.length,0);
});
