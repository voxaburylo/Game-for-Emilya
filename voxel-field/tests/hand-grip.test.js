'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {context,THREE}=require('../tools/actor-harness');
for(const file of ['tools.js','object-acts.js']){
    vm.runInContext(fs.readFileSync(path.join(__dirname,'../walk',file),'utf8'),context,{filename:file});
}
const v=(...xyz)=>new THREE.Vector3(...xyz);
const placeGardenSpade=vm.runInContext('placeGardenSpade',context);
const models=['resident','lina','mark','ilya'];

for(const model of models){
    test('Лопата — обе ладони остаются на ручках, острие сохраняет траекторию — '+model,async()=>{
        for(const height of [1.5,1.76,1.95]){
            const a=await context.loadForestActor('resident',height,model);
            const tool=new THREE.Group();
            a.body.rotation.set(-.13,.95,.10,'YXZ');
            a.body.position.set(8,9,-20);
            for(let i=0;i<=92;i++){
                const phase=i/100;
                a.play('dig',24,.025,phase);
                if(i<20)continue;
                placeGardenSpade(tool,a.joints);
                const blade=tool.localToWorld(v(0,1.04,0));
                context.poseGardenSpade(a,tool,phase);
                assert.ok(tool.localToWorld(v(0,1.04,0)).distanceTo(blade)<1e-6);
                if(i<27||i>85)continue;
                const l=tool.worldToLocal(a.grip.l.point(v()));
                const r=tool.worldToLocal(a.grip.r.point(v()));
                const head=tool.worldToLocal(a.joints.head.getWorldPosition(v()));
                assert.ok(l.distanceTo(v(0,-.449,0))<.001);
                assert.ok(Math.hypot(r.x,r.z)<.001&&r.y>=-.221&&r.y<.001);
                const edge=v(THREE.MathUtils.clamp(head.x,-.08,.08),-.449,0);
                assert.ok(head.distanceTo(edge)>.12);
            }
        }
    });
}
test('Книга, ручка лейки и катушка следуют за ладонями при смене поз',async()=>{
    const a=await context.loadForestActor('resident',1.76);
    const prop=new THREE.Group(),knob=new THREE.Object3D();
    prop.add(knob);
    const local=side=>prop.worldToLocal(a.grip[side].point(v()));
    for(let i=0;i<30;i++){
        a.body.rotation.y=i*.07;
        a.play('sit',24,.04);
        context.poseResidentProp(a,prop,'book',1);
        for(const side of ['r','l'])assert.ok(local(side).distanceTo(v(side==='r'?.076:-.076,-.04,0))<.001);
    }
    for(let i=0;i<=24;i++){
        a.play('idle',24,.04);
        context.poseResidentProp(a,prop,'can',1,i/24);
        assert.ok(local('r').distanceTo(v(0,.061,-.166))<.001);
    }
    a.body.rotation.y=0;
    for(let i=0;i<50;i++){
        a.play('fish',24,.04);
        placeGardenSpade(prop,a.joints);
        prop.rotation.set(-.85+.13*Math.sin(i*.2),0,0);
        knob.position.set(-.068,.05*Math.cos(i*.2),-.11+.05*Math.sin(i*.2));
        const blend=Math.min(i/15,1);
        context.poseFishingGrip(a,prop,knob,blend);
        assert.ok(local('r').length()<.001);
        if(i>=15)assert.ok(local('l').distanceTo(knob.position)<.001);
    }
});
test('Большой палец напротив остальных, после отпускания не остаётся кулак',async()=>{
    const a=await context.loadForestActor('resident',1.76);
    const tool=new THREE.Group();
    a.play('idle',24,0,undefined,true);
    const before=Object.values(a.joints).map(j=>j.quaternion.clone());
    placeGardenSpade(tool,a.joints);
    a.grip.r.close();
    const p=name=>tool.worldToLocal(a.joints[name].getWorldPosition(v()));
    assert.ok(p('thumb3r').x>.017&&p('middle2r').x<-.013);
    assert.ok(p('middle3r').x>0&&p('middle3r').z<p('middle2r').z);
    a.play('idle',24,0,undefined,true);
    Object.values(a.joints).forEach((j,i)=>assert.ok(j.quaternion.equals(before[i]),j.name));
});

test('На замахе кисть ближе к линии предплечья, хват не смещается при повороте корпуса',async()=>{
    const a=await context.loadForestActor('resident',1.76);
    const axe=context.makeWoodAxe(),j=a.joints;
    const position=bone=>bone.getWorldPosition(v());
    for(const yaw of [0,1.2,-2.7]){
        a.body.rotation.set(.12,yaw,-.08,'YXZ');
        a.body.position.set(-14,2,9);
        for(let i=0;i<15;i++)a.play('chop',24,1/30,.55/3.6);
        context.poseWoodAxe(a,axe,.55);
        const wrist=position(j.handr);
        const forearm=wrist.clone().sub(position(j.lowerarmr));
        const palm=position(j.middle1r).sub(wrist);
        const angle=THREE.MathUtils.radToDeg(forearm.angleTo(palm));
        assert.ok(angle<67,'Угол кисти на замахе '+angle);
        const axis=position(j.rodguider).sub(position(j.rodgripr)).normalize();
        assert.ok(axis.dot(v(0,1,0).applyQuaternion(axe.quaternion))>.9999);
        assert.ok(axe.position.distanceTo(position(j.rodgripr))<1e-5);
    }
});
