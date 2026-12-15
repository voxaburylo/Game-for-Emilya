'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {context,THREE}=require('../tools/actor-harness');
vm.runInContext(fs.readFileSync(path.join(__dirname,'../walk/object-acts.js'),'utf8'),context);
context.performance=performance;
context.CustomEvent=class {constructor(type,{detail}){this.detail=detail;}};
const v=(...xyz)=>new THREE.Vector3(...xyz);

async function setup(model,rot,free=()=>true){
    const events=[],button={};
    context.window={dispatchEvent:e=>events.push(e.detail)};
    context.document.createElement=()=>({querySelector:s=>s==='button'?button:{style:{}}});
    const person=await context.loadForestActor('resident',1.76,model);
    const resident=person.body,scene=new THREE.Scene();
    const obj=new THREE.Mesh(new THREE.BoxGeometry(1.5,.44,2.04),new THREE.MeshBasicMaterial());
    const item={id:'GothicBed_01',x:4,z:-8,y:2,rot,obj,size:v(1.5,.44,2.04)};
    obj.position.set(item.x,item.y+.22,item.z);
    obj.rotation.y=rot;
    scene.add(obj,resident);
    resident.position.copy(obj.localToWorld(v(3,-.22,0)));
    resident.rotation.set(0,rot+Math.PI/2,0,'YXZ');
    let target;
    const acts=context.createObjectActs(THREE,{scene,person,resident,collision:{free},furniture:{items:[item]},
        walkTo:p=>target=p,currentTarget:()=>target,message:()=>{}});
    const started=acts.sleepOn(item);
    if(started)resident.position.set(target.x,item.y,target.z);
    const start=resident.position.clone();
    const joint=name=>obj.worldToLocal(person.joints[name].getWorldPosition(v())).add(v(0,.22,0));
    function tick(n){
        for(let i=0;i<n;i++){
            acts.update(.025);
            if(!acts.pose(.025))person.play('idle',24,.025);
        }
    }
    return {walk:point=>target=point,tick,started,acts,button,resident,start,joint,events};
}

for(const [model,rot] of [['resident',0],['mark',Math.PI/2],['lina',Math.PI],['ilya',-.6]]){
    test('Сон на кровати — посадка, перенос ног, подъём — '+model,async()=>{
        const {tick,acts,button,resident,start,joint,events}=await setup(model,rot);
        tick(46);
        assert.ok(acts.resting);
        assert.ok(joint('head').y-joint('hips').y>.6);
        assert.ok(Math.abs(joint('hips').y-.5)<.06);
        for(const leg of ['footl','footr']){
            assert.ok(joint(leg).y<.13);
            assert.ok(joint(leg).x>.8);
        }
        tick(64);
        assert.ok(Math.abs(joint('hips').x)<.06);
        const head=joint('head');
        assert.ok(head.z<-.6&&head.y>.49&&head.y<.75);
        for(const leg of ['footl','footr']){
            const foot=joint(leg);
            assert.ok(joint(leg.replace('foot','shin')).y<.64);
            assert.ok(foot.z>.6&&foot.y>.42&&foot.y<.65);
        }
        button.onclick();
        tick(1);
        assert.ok(head.distanceTo(joint('head'))<.04);
        tick(87);
        assert.ok(!acts.busy);
        assert.ok(resident.position.distanceTo(start)<.001);
        assert.ok(joint('head').y>1.45);
        assert.deepEqual(events.map(e=>e.phase),['start','end']);
    });
}

test('Прерывание подъёма ног джойстиком возвращает на свободную сторону без скачка',async()=>{
    const {tick,acts,resident,start,joint,events}=await setup('resident',0,x=>x<4);
    assert.ok(start.x<3);
    tick(64);
    const head=joint('head'),hip=joint('hips');
    acts.wake();
    tick(1);
    assert.ok(head.distanceTo(joint('head'))<.065);
    assert.ok(hip.distanceTo(joint('hips'))<.05);
    for(let i=0;i<55;i++){acts.wake();tick(1);}
    assert.ok(!acts.busy);
    assert.ok(start.distanceTo(resident.position)<.001);
    assert.equal(events.length,2);
});

test('Нет места для подхода к кровати',async()=>{
    const {started,acts}=await setup('resident',0,()=>false);
    assert.equal(started,false);
    assert.ok(!acts.busy);
});

test('Касание земли во время сна сначала поднимает персонажа',async()=>{
    const {tick,walk,acts,joint,events}=await setup('mark',Math.PI/2);
    tick(110);
    walk(v(12,2,3));
    tick(1);
    assert.ok(acts.resting&&joint('head').y<.75);
    tick(90);
    assert.ok(!acts.acting);
    assert.equal(events.length,2);
});

test('Полный сон завершается один раз и возвращает на пол',async()=>{
    const {tick,acts,resident,start,events}=await setup('lina',.4);
    tick(110);
    acts.update(28);
    assert.ok(acts.resting);
    tick(90);
    assert.ok(!acts.busy);
    assert.ok(start.distanceTo(resident.position)<.001);
    assert.equal(events.length,2);
});

test('Элина садится, ложится на матрас и встаёт обратно на пол',async()=>{
    const {tick,acts,button,resident,start,joint,events}=await setup('elina',.46);
    tick(46);
    assert.ok(acts.resting);
    assert.ok(joint('head').y-joint('hips').y>.38);
    assert.ok(Math.abs(joint('hips').y-.48)<.06);
    tick(64);
    const head=joint('head');
    assert.ok(head.z<-.38&&head.y>.48&&head.y<.70);
    for(const leg of ['footl','footr']){
        const foot=joint(leg);
        assert.ok(foot.z>.25&&foot.y>.41&&foot.y<.63);
    }
    button.onclick();
    tick(89);
    assert.ok(!acts.busy);
    assert.ok(resident.position.distanceTo(start)<.001);
    assert.ok(joint('head').y>.92);
    assert.deepEqual(events.map(e=>e.phase),['start','end']);
});
