'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const {load,WALK}=require('../tools/harness');
const {ctx,field,world}=load();
for(const file of ['turned-soil.js','earth.js'])vm.runInContext(fs.readFileSync(path.join(WALK,file),'utf8'),ctx);
ctx.localStorage={getItem:()=>null,setItem(){}};
world.frontier=field;
const earth=ctx.forestEarth(world,{district:true});
const {ring,dirt,drift}=vm.runInContext('raceTracks',ctx);
const at=(p,lateral)=>field.height(p.x-p.tz*lateral,p.z+p.tx*lateral);

test('Асфальт кольца, поребрик и площадка дрифта не дают колею, грунт остаётся мягким',()=>{
    for(const p of [ring.start,ring.at(.3),drift,drift.start]){
        assert.equal(earth.wheelSoftness(p.x,p.z),0);
        assert.equal(earth.rut(p.x,p.z,.03),0);
    }
    const p=ring.at(.3);
    assert.equal(earth.rut(p.x-p.tz*5.5,p.z+p.tx*5.5,.03),0);
    assert.ok(earth.wheelSoftness(dirt.start.x,dirt.start.z)>0);
    assert.ok(earth.rut(dirt.start.x,dirt.start.z,.03)>0);
});
test('На грунтовке есть объезжаемые ямы и кочки под разными колёсами',()=>{
    const offsets=dirt.line.filter(p=>p.s>70&&p.s<105).map(p=>at(p,.9)-at(p,-.9));
    assert.ok(Math.min(...offsets)<-.075&&Math.max(...offsets)>.075,JSON.stringify([Math.min(...offsets),Math.max(...offsets)]));
});

test('На старте все четыре пикапа помещаются на полотне, включая задний ряд на повороте',()=>{
    for(const t of [ring,dirt])for(const p of t.grid){
        for(const u of [-1.12,1.12])for(const v of [-2.98,2.98]){
            const x=p.x+Math.cos(p.yaw)*u+Math.sin(p.yaw)*v,z=p.z-Math.sin(p.yaw)*u+Math.cos(p.yaw)*v;
            assert.ok(ctx.raceNear(x,z,t.id).dist<t.half);
        }
    }
});
test('Пружины сохраняются отдельно от клиренса, старые машины остаются штатными',()=>{
    for(const spring of [-1,1]){
        const saved=ctx.carTune({lift:-1,spring,tyre:1,brake:2,own:['race:1']});
        assert.equal(saved.spring,spring);
        assert.equal(ctx.carTune(saved).lift,-1);
        assert.equal(ctx.carTune(saved).own[0],'race:1');
    }
    for(const spring of [undefined,0,7,1.5,'1'])assert.equal(ctx.carTune({spring}).spring,undefined);
});
const physicsSource=fs.readFileSync(path.join(WALK,'car-physics.js'),'utf8');
vm.runInContext(fs.readFileSync(path.join(WALK,'mud-wheels.js'),'utf8'),ctx);
vm.runInContext(physicsSource,ctx);
test('На мокром асфальте слики теряют преимущество, на снегу сцепление ещё ниже',()=>{
    const slick=ctx.tuneOf({tune:{race:1}}),road=ctx.tuneOf({});
    const grip=(t,rain,snow=0)=>t.grip*ctx.raceTraction(t,rain,snow,18);
    assert.ok(grip(slick,0)>grip(road,0));
    assert.ok(grip(slick,1)<grip(road,1));
    assert.ok(grip(road,1,1)<grip(road,1));
});
test('Настройка пружин меняет реальный ход колёс в яме на 15, 30 и 60 Гц',async t=>{
    // cannon-es бросает подшаги, если компьютер занят (сверяется с часами): под нагрузкой числа плыли. Часы стоят — счёт всегда один.
    t.mock.method(performance,'now',()=>0);
    const C=await import('../walk/vendor/cannon-es.min.js');
    function drive(spring,hz){
        const p=ctx.createCarPhysics(C,{ground:(x,z)=>ctx.raceRoughness(z+65,x),collision:{gather:()=>[]}});
        const c={x:0,z:0,rot:0,v:0,steer:0,hw:.92,hd:1.93,tune:{spring}};
        p.attach(c,[1,-1].flatMap(side=>[1,-1].map(sign=>({pivot:{position:{x:.8*side,z:sign*1.2}},front:sign>0,radius:.31,hub:.31}))));
        let roll=0,min=0,max=0;
        for(let i=0;i<hz*5;i++){
            p.step(1/hz,1,0);
            if(c.z<6)continue;
            const q=p.pose();
            roll=Math.max(roll,Math.abs(q.q.z));min=Math.min(min,q.wheels[0].lift);max=Math.max(max,q.wheels[0].lift);
        }
        assert.ok(c.z>26&&!c.rescued);
        assert.ok(min<-.03&&max>.02);
        return roll;
    }
    for(const hz of [15,30,60]){
        const soft=drive(-1,hz),sport=drive(1,hz);
        assert.ok(Math.abs(soft-sport)>.001,`${hz}: ${soft} / ${sport}`);
    }
});

test('Загрузка старой парковки и повторная загрузка после регулировки подвески',()=>{
    const old={x:340,z:22,rot:.81,tyre:2,lift:1,own:['race:1','lift:1']};
    const store=new Map([['riverside.walk.earth.v1',JSON.stringify({family:{cars:{'urban-west-0':old}}})]]);
    const {ctx:copy,world:valley,field:terrain}=load();
    valley.frontier=terrain;
    copy.localStorage={getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v)};
    for(const file of ['turned-soil.js','earth.js'])vm.runInContext(fs.readFileSync(path.join(WALK,file),'utf8'),copy);
    const open=()=>copy.forestEarth(valley,{district:true});
    const first=open(),car=first.family.cars['urban-west-0'];
    assert.deepEqual(JSON.parse(JSON.stringify(car)),old);
    car.spring=-1;
    assert.equal(first.save(),true);
    assert.deepEqual(JSON.parse(JSON.stringify(open().family.cars['urban-west-0'])),{...old,spring:-1});
});
