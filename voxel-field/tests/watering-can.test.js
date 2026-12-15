'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {context,THREE,noop}=require('../tools/actor-harness');
context.Image=class {set src(_){this.height=1;queueMicrotask(()=>this.onload());}};
context.performance=performance;
context.window={dispatchEvent:noop};
context.CustomEvent=class {};
vm.runInContext(fs.readFileSync(path.join(__dirname,'../walk/object-acts.js'),'utf8'),context);
const v=(...xyz)=>new THREE.Vector3(...xyz);

async function setup(model='resident',yaw=0,height=1.76,delay){
    const person=await context.loadForestActor('resident',height,model);
    const resident=person.body,scene=new THREE.Scene(),button={},watered=[];
    scene.add(resident);
    resident.position.set(3,2,-5);
    const bed={x:3-.75*Math.sin(yaw),z:-5-.75*Math.cos(yaw),crop:'tomato',covered:1};
    context.document.createElement=()=>({querySelector:s=>s==='button'?button:{style:{}}});
    let target,pending;
    class Loader extends THREE.GLTFLoader {
        loadAsync(file){
            return pending=Promise.resolve(delay).then(()=>super.loadAsync(file));
        }
    }
    const acts=context.createObjectActs({...THREE,GLTFLoader:Loader},{scene,person,resident,
        walkTo:p=>target=p,currentTarget:()=>target,message:noop,react:noop,
        earth:{bedAt:()=>bed,growth:()=>.2,waterWait:()=>0,water:(x,z)=>watered.push({x,z})}});
    function tick(n){
        for(let i=0;i<n;i++){
            acts.update(.025);
            if(!acts.pose(.025))person.play('idle',24,.025);
        }
    }
    acts.water([bed]);tick(1);
    const can=()=>scene.children.find(o=>o.isGroup&&o!==resident);
    const drops=()=>scene.children.filter(o=>o.isMesh);
    return {person,bed,acts,can,drops,watered,tick,button,get target(){return target;},ready:async()=>{await pending;await new Promise(resolve=>setImmediate(resolve));}};
}

for(const [model,yaw,height] of [['resident',0,1.76],['mark',Math.PI/2,1.95],['lina',Math.PI,1.5],['ilya',-.65,1.76]]){
    test('Полив грядки — размер лейки, хват и струя из насадки — '+model,async t=>{
        const {person,bed,acts,can,drops,watered,tick,ready}=await setup(model,yaw,height);
        await ready();tick(39);
        const prop=can(),mesh=prop.getObjectByName('watering_can_metal_01');
        assert.ok(prop.visible&&mesh?.isMesh);
        const size=mesh.geometry.boundingBox.getSize(v()).multiply(mesh.getWorldScale(v()));
        // Независимые точки на задней дужке и в центре распылителя исходного GLB.
        const handle=()=>mesh.localToWorld(v(0,.082,-.173));
        const nozzle=()=>mesh.localToWorld(v(0,.177,.2645));
        const gripError=()=>handle().distanceTo(person.grip.r.point(v()));
        const drop=()=>drops().at(-1);
        t.diagnostic('см, длина / ширина / высота / отрыв ручки / отрыв струи — '+
            [size.z,size.x,size.y,gripError(),nozzle().distanceTo(drop().position)].map(n=>(n*100).toFixed(1)).join(' / '));
        assert.ok(size.z>.60&&size.z<.75&&size.x>.25&&size.x<.32);
        for(let i=0;i<10;i++){
            assert.ok(gripError()<.01);
            assert.ok(person.body.worldToLocal(handle()).z<-.20);
            const gripAxis=person.joints.rodguider.getWorldPosition(v()).sub(handle()).normalize();
            assert.ok(gripAxis.dot(v(0,1,0).transformDirection(mesh.matrixWorld))>.99);
            assert.ok(drop().position.distanceTo(nozzle())<.01);
            assert.ok(Math.hypot(drop().position.x-bed.x,drop().position.z-bed.z)<.16);
            const outward=v(0,.63,.78).transformDirection(mesh.matrixWorld);
            assert.ok(outward.y<0&&drop().userData.v.y<0&&drop().userData.v.dot(outward)>0);
            tick(5);
        }
        tick(50);
        assert.deepEqual(watered,[{x:bed.x,z:bed.z}]);
        assert.ok(!acts.busy&&!can()&&!drops().length);
    });
}

test('Быстрый первый полив при задержке загрузки, отмена и повтор у дерева',async()=>{
    let release;
    const delay=new Promise(resolve=>release=resolve);
    const {person,acts,can,drops,watered,tick,button,ready}=await setup('resident',0,1.76,delay);
    tick(40);
    assert.ok(can()?.visible&&can().getObjectByProperty('isMesh',true)&&drops().length);
    assert.ok(!can().getObjectByName('watering_can_metal_01'));
    assert.ok(can().getWorldPosition(v()).distanceTo(person.grip.r.point(v()))<.01);
    button.onclick();
    release();await ready();tick(30);
    assert.ok(!acts.busy&&!watered.length&&!can()&&!drops().length);
    const {x,z}=person.body.position,spot={x,z,yaw:0,pose:'stand'};
    let completed=0;
    acts.perform('water',{spot,approach:spot,seconds:2.6,prop:'can',done:()=>completed++});
    tick(40);
    assert.ok(can().getObjectByName('watering_can_metal_01')&&drops().length);
    tick(100);
    assert.equal(completed,1);
    assert.ok(!acts.busy&&!can()&&!drops().length);
});

test('Загрузка детальной лейки в середине полива сохраняет точки хвата и струи',async()=>{
    let release;
    const delay=new Promise(resolve=>release=resolve);
    const {acts,can,drops,tick,ready}=await setup('mark',1.2,1.76,delay);
    tick(40);
    const first=can().getObjectByProperty('isMesh',true),tip=drops().at(-1).position.clone();
    assert.ok(first&&new THREE.Box3().setFromObject(can(),true).getSize(v()).length()>.6);
    release();await ready();tick(1);
    const mesh=can().getObjectByName('watering_can_metal_01');
    assert.ok(mesh&&first.parent===null);
    assert.ok(tip.distanceTo(mesh.localToWorld(v(0,.177,.2645)))<.01);
    acts.cancel();tick(30);
    assert.ok(!acts.busy&&!can()&&!drops().length);
});

test('Если житель стоит на ростке, он отступает и направляет струю к корню',async t=>{
    const g=await setup('mark');
    await g.ready();g.acts.cancel();
    const {body}=g.person,{x,z}=g.bed;
    body.position.set(x,2,z);body.rotation.y=.47;
    g.acts.water([g.bed]);
    const {x:tx,z:tz}=g.target;
    body.position.set(tx,2,tz);
    g.tick(40);
    const tip=g.drops().at(-1).position;
    const miss=Math.hypot(tip.x-x,tip.z-z),step=Math.hypot(tx-x,tz-z);
    t.diagnostic('см, отход от корня / смещение струи — '+[step,miss].map(v=>(100*v).toFixed(1)).join(' / '));
    assert.ok(miss<.16);
    assert.ok(Math.abs(step-.75)<.001);
});
