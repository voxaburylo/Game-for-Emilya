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
function tractorFixture(softness,limit=300){
    const paint={fillRect:noop,strokeRect:noop,fillText:noop,
        createRadialGradient:()=>({addColorStop:noop})};
    const gas={dataset:{k:'gas'},classList:{toggle:noop},setPointerCapture:noop,
        addEventListener(name,fn){this[name]=fn;}};
    const node=()=>({style:{},classList:{add:noop,toggle:noop,remove:noop},
        getContext:()=>paint,setAttribute:noop,addEventListener:noop,append:noop,
        querySelector:node,querySelectorAll:name=>name==='button[data-k]'?[gas]:[]});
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
        ground:(x,z)=>9+.05*z,earth,limit,message:noop});
    machine.state.tractor.owned=true;
    machine.blade.buy();
    machine.put(0,0,0);
    machine.enter();
    return {machine,gas,tread,cuts};
}

function driveTractor(hz,softness){
    const {machine,tread,cuts}=tractorFixture(softness);
    machine.blade.lower(machine.state.tractor);
    const rider=new THREE.Group(),wheel=new THREE.Group();
    machine.objects.tractor.userData.wheels=[{o:wheel,r:.5}];
    let travel=0;
    for(let i=0;i<4*hz;i++){
        const delta=machine.update(1/hz,rider,{forward:i<3*hz?1:0,right:i>=hz&&i<3*hz?.65:0});
        travel+=Math.hypot(delta.dx,delta.dz);
    }
    const site=machine.exit();
    assert.ok(site&&Number.isFinite(site.z)&&machine.heightAt(site.x,site.z)>4.5);
    assert.ok(cuts.length>2*hz);
    assert.equal(machine.blade.level,-1);
    return {tread,travel,distance:.5*wheel.rotation.x,site:{...site}};
}

test('Трактор с отвалом проходит ту же дугу на 10, 30 и 60 Гц и оставляет одинаковые следы',()=>{
    const ref=driveTractor(60,.8);
    assert.ok(ref.tread.length>100);
    assert.ok(ref.distance>ref.travel,'В грязи ведущие колёса буксуют');
    for(const hz of [10,30]){
        const other=driveTractor(hz,.8);
        assert.ok(Math.abs(ref.distance-other.distance)<1e-6);
        assert.deepEqual(other.tread,ref.tread);
        assert.deepEqual(other.site,ref.site);
    }
    // At 60 Hz every observation spans one physics step, with no chord error.
    const paved=driveTractor(60,0);
    assert.ok(paved.distance>ref.distance);
    assert.equal(paved.tread.length,0);
    assert.ok(Math.abs(paved.distance-paved.travel)<1e-6);
});

test('Утраченное касание не оставляет газ нажатым и не отменяет новый захват',()=>{
    const {machine,gas}=tractorFixture(.4);
    const touch=pointerId=>({pointerId,button:0,stopPropagation:noop,preventDefault:noop});
    const step=()=>machine.update(.1,null,{forward:0,right:0});
    gas.setPointerCapture=()=>{throw Object.assign(new Error(),{name:'NotFoundError'});};
    gas.pointerdown(touch(1));step();
    assert.equal(machine.speed,0);
    gas.setPointerCapture=noop;
    gas.pointerdown(touch(2));
    gas.lostpointercapture(touch(1));step();
    assert.ok(machine.speed>0);
    const v=machine.speed;
    gas.pointerdown(touch(3));gas.pointerup(touch(3));step();
    assert.ok(machine.speed>v);
    gas.pointercancel(touch(2));
    for(let k=0;k<8;k++)step();
    assert.equal(machine.speed,0);
});

test('За пределы карты нельзя высадиться ни на одной стороне трактора',()=>{
    const {machine}=tractorFixture(.2,5);
    for(const x of [-4.99,4.99]){
        machine.put(x,0,0);
        const site=machine.exit();
        assert.ok(site&&Math.abs(site.x)<5&&Math.abs(site.z)<5);
        machine.enter();
    }
});

test('Колёса велосипеда и самоката прокатывают реальную длину склона, а после схода наклон пропадает',async()=>{
    for(const id of ['bike','scooter']){
        for(const hz of [10,30,60]){
            const person=await context.loadForestActor('resident',1.76,'resident');
            const resident=person.body;
            resident.rotation.order='YXZ';
            context.localStorage={getItem:()=>JSON.stringify({owned:{[id]:true},riding:id}),setItem:noop};
            const ride=context.createRide(THREE,{resident,stop:noop,person,message:noop});
            await loaded();
            const parts=resident.children.find(c=>c.userData.ride&&c.visible).userData.parts;
            const radius=ride.kinds[id].radius;
            const wheels=[parts.front,parts.rear];
            const start=wheels.map(m=>m.rotation.x);
            const support=(x,z)=>-.35*z;
            for(let i=0;i<hz;i++){
                resident.position.z-=2/hz;
                resident.position.y=support(0,resident.position.z);
                person.play(ride.pose(),24,1/hz,undefined,true);
                ride.update(1/hz,{pace:2,support,pedaling:true});
            }
            for(const [i,m] of wheels.entries()){
                const metres=(m.rotation.x-start[i])*radius;
                assert.ok(Math.abs(metres-Math.hypot(2,.7))<1e-6);
            }
            ride.dismount();
            assert.equal(resident.rotation.x,0);
            assert.equal(resident.rotation.z,0);
            assert.equal(resident.position.y,support(0,resident.position.z));
        }
    }
});

test('Водитель смягчает удар сиденья, компенсирует крен и возвращается в покой',()=>{
    vm.runInContext(read('tractor'),context);
    for(const hz of [10,30,60]){
        const respond=context.driverResponse(),dt=1/hz;
        const seat={roadY:4,accel:0,lateral:0,pitch:0,roll:0};
        const start=respond(seat,dt);
        assert.equal(start.compression,0);
        let low=0,m;
        for(let i=1;i<=hz*.2;i++){
            m=respond({...seat,roadY:4+i*dt,pitch:i*dt,roll:i*dt*.85},dt);
            low=Math.min(low,m.compression);
        }
        assert.ok(low<-.012&&low>=-.038);
        assert.ok(m.roll>.08&&m.pitch>.04);
        for(let i=0;i<hz*2;i++)m=respond({...seat,roadY:4.2},dt);
        assert.ok(Math.max(Math.abs(m.compression),Math.abs(m.roll),Math.abs(m.pitch))<.001);
    }
});

test('Крен и поворот руля не сдвигают водителя с сиденья и не отрывают ладони от обода',async()=>{
    for(const model of ['resident','lina','mark','ilya']){
        const actor=await context.loadForestActor('resident',1.76,model);
        const j=actor.joints,v=()=>new THREE.Vector3();
        const local=p=>actor.body.worldToLocal(p);
        const point=bone=>local(bone.getWorldPosition(v()));
        const respond=context.driverResponse();
        for(let i=0;i<80;i++){
            const t=i*.09,roll=.17*Math.sin(t),pitch=.2*Math.cos(t);
            const seat={x:7,y:8,z:-12,yaw:t,pitch,roll,roadY:8+roll,steer:roll*3,accel:2,lateral:roll*8};
            const motion=respond(seat,.033);
            context.poseTractorDriver(actor,seat,motion,.033);
            if(i<10)continue;
            const mid=point(j.thighl).lerp(point(j.thighr),.5);
            assert.ok(mid.distanceTo(v().set(0,.133+motion.compression,0))<1e-5);
            for(const hand of ['l','r']){
                const palm=local(actor.grip[hand].point(v()));
                const dist=palm.distanceTo(v().set(0,.335,-.41));
                assert.ok(Math.abs(dist-.222)<.02,model+' '+hand+' '+dist);
                assert.ok(Math.abs(point(j['foot'+hand]).y+.315)<.015);
            }
        }
    }
});
