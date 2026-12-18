'use strict';
// Прыжок жителя (physics.js) и подол платья на пружинных костях (skirt-spring.js).
const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const path=require('node:path');
const read=f=>fs.readFileSync(path.join(__dirname,'../walk',f),'utf8');
const ctx={};
vm.runInNewContext(read('physics.js'),ctx);

function flight(body,p,dt,each){
    let t=0;
    do{body.update(p,dt,0);t+=dt;each?.(p,t);}while(body.falling&&t<5);
    return t;
}

test('прыжок: высота около 0.45 м, около 0.6 с в воздухе, второй прыжок в воздухе не срабатывает',()=>{
    const body=ctx.createBodyPhysics({floor:()=>0,steps:()=>[]});
    const p={x:0,y:0,z:0};
    body.update(p,1/60,0);
    assert.equal(body.jump(p,3),true);
    assert.equal(body.falling,true);
    let top=0,again=false;
    const time=flight(body,p,1/60,(q,t)=>{top=Math.max(top,q.y);if(t>.2&&t<.3)again=again||body.jump(q,3);});
    assert.ok(top>.4&&top<.5,'высота '+top.toFixed(3));
    assert.ok(time>.55&&time<.7,'время '+time.toFixed(2));
    assert.equal(again,false);
    assert.equal(p.y,0);
    assert.equal(body.pace,1,'с такой высоты без заминки');
    assert.equal(body.jump(p,3),true,'после приземления можно прыгать снова');
});

test('прыжок: одинаковая высота при 30 и 120 кадрах в секунду',()=>{
    const tops=[1/30,1/120].map(dt=>{
        const body=ctx.createBodyPhysics({floor:()=>0,steps:()=>[]});
        const p={x:0,y:0,z:0};body.update(p,dt,0);body.jump(p,3);
        let top=0;flight(body,p,dt,q=>top=Math.max(top,q.y));return top;
    });
    assert.ok(Math.abs(tops[0]-tops[1])<.03,tops.join(' '));
});

test('прыжком можно заскочить на крыльцо 0.4 м',()=>{
    const body=ctx.createBodyPhysics({floor:x=>x>.5?.4:0,steps:()=>[]});
    const p={x:0,y:0,z:0};body.update(p,1/60,0);body.jump(p,3);
    flight(body,p,1/60,q=>{q.x=Math.min(1,q.x+1/60*2.5);});
    assert.ok(p.x>.5&&Math.abs(p.y-.4)<1e-9,'x '+p.x.toFixed(2)+' y '+p.y.toFixed(3));
});

test('в воздухе, на лестнице-подъёме и сразу после загрузки прыжка нет',()=>{
    const body=ctx.createBodyPhysics({floor:x=>x>=1?2:0,steps:()=>[]});
    const p={x:0,y:0,z:0};
    assert.equal(body.jump(p,3),false,'до первого кадра');
    body.update(p,1/60,0);
    body.startClimb(p,1.2,0);
    assert.equal(body.jump(p,3),false,'во время залезания');
});

test('подол Элины взлетает при спуске после прыжка и успокаивается после приземления',async()=>{
    const {THREE,context:c}=require('../tools/actor-harness');
    vm.runInContext(read('vendor/three-vrm-springbone.min.js'),c,{filename:'three-vrm-springbone.min.js'});
    vm.runInContext(read('skirt-spring.js'),c,{filename:'skirt-spring.js'});
    async function run(dt){
        const actor=await c.loadForestActor('resident',1.76,'elina');
        const spring=c.createSkirtSpring(actor);
        assert.ok(spring&&spring.joints.length===8,'8 костей подола');
        const body=ctx.createBodyPhysics({floor:()=>0,steps:()=>[]});
        const p={x:0,y:0,z:0},a=new THREE.Vector3(),b=new THREE.Vector3();
        const sample=()=>{let s=0;for(const {tail} of spring.joints){tail.getWorldPosition(a);s+=a.y;}return s/spring.joints.length;};
        let upMax=0,afterLand=[],t=0,landed=null,jumped=false;
        for(;t<3;t+=dt){
            if(t>=.5&&!jumped){jumped=body.jump(p,3);}
            body.update(p,dt,0);
            if(jumped&&!body.falling&&landed===null)landed=t;
            actor.body.position.set(p.x,p.y,p.z);
            actor.play('idle',24,dt,undefined,true);
            actor.body.updateMatrixWorld(true);
            const rest=sample();
            spring.update(dt);
            actor.body.updateMatrixWorld(true);
            const lift=sample()-rest;
            for(const {tail} of spring.joints){tail.getWorldPosition(b);assert.ok(Number.isFinite(b.y));}
            if(jumped&&landed===null)upMax=Math.max(upMax,lift);
            if(landed!==null&&t-landed>1.2)afterLand.push(Math.abs(lift));
        }
        return {upMax,settle:Math.max(...afterLand)};
    }
    const fast=await run(1/60),slow=await run(1/30);
    assert.ok(fast.upMax>.07,'подол поднимается: '+fast.upMax.toFixed(3));
    assert.ok(fast.upMax<.25,'но не выворачивается: '+fast.upMax.toFixed(3));
    assert.ok(fast.settle<.01,'успокоился: '+fast.settle.toFixed(4));
    assert.ok(Math.abs(slow.upMax-fast.upMax)<.5*fast.upMax,'30 и 60 кадров: '+slow.upMax.toFixed(3)+' / '+fast.upMax.toFixed(3));
});

test('на бегу подол не «сдувает» назад: отставание меньше 12 см',async()=>{
    const {THREE,context:c}=require('../tools/actor-harness');
    if(!c.createSkirtSpring){
        vm.runInContext(read('vendor/three-vrm-springbone.min.js'),c,{filename:'three-vrm-springbone.min.js'});
        vm.runInContext(read('skirt-spring.js'),c,{filename:'skirt-spring.js'});
    }
    const actor=await c.loadForestActor('resident',1.76,'elina');
    const spring=c.createSkirtSpring(actor),a=new THREE.Vector3();
    let z=0,max=0;const dt=1/60;
    for(let t=0;t<3;t+=dt){
        z+=3.2*dt;actor.body.position.set(0,0,z);
        actor.play('run',24,dt,undefined,true);actor.body.updateMatrixWorld(true);
        const rest=spring.joints.map(({tail})=>tail.getWorldPosition(new THREE.Vector3()));
        spring.update(dt);actor.body.updateMatrixWorld(true);
        if(t>1)spring.joints.forEach(({tail},i)=>{max=Math.max(max,tail.getWorldPosition(a).distanceTo(rest[i]));});
    }
    assert.ok(max<.12,'отставание '+max.toFixed(3));
    assert.ok(max>.01,'но ткань всё же живая: '+max.toFixed(3));
});
