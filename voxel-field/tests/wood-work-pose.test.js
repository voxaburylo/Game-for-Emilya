'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {context,THREE}=require('../tools/actor-harness');
vm.runInContext(fs.readFileSync(path.join(__dirname,'../walk/tools.js'),'utf8'),context,{filename:'tools.js'});

for(const [model,height] of [['resident',1.76],['lina',1.5],['mark',1.95],['ilya',1.78]]){
    test('Свободная рука не тянется к инструменту, силуэт лица открыт — '+model,async()=>{
        const actor=await context.loadForestActor('resident',height,model);
        const {body,joints}=actor,axe=context.makeWoodAxe();
        const local=bone=>body.worldToLocal(bone.getWorldPosition(new THREE.Vector3()));
        body.position.set(9,4,-12);
        body.rotation.set(.11,-2.5,-.07);
        let previous;
        for(let i=0;i<=108;i++){
            const t=i/30;
            actor.play('chop',24,1/30,t/3.6);
            context.poseWoodAxe(actor,axe,t);
            const free=local(joints.handl),grip=local(joints.rodgripr);
            assert.ok(free.x<-.10&&free.y<local(joints.upperarml).y-.18);
            assert.ok(free.distanceTo(grip)>.25);
            assert.ok(grip.distanceTo(body.worldToLocal(axe.position.clone()))<1e-5);
            if(previous)assert.ok(free.distanceTo(previous)<.08);
            previous=free;
            if(context.axeStroke(t).lift>.90){
                const top=body.worldToLocal(axe.localToWorld(new THREE.Vector3(0,.4,0)));
                const head=local(joints.head);
                assert.ok(top.z<head.z-.10&&grip.z<head.z-.10);
            }
        }
        actor.locomote(1/30,()=>4);
        assert.ok(Number.isFinite(local(joints.handl).lengthSq()));
    });
}
