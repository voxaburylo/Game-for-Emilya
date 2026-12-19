'use strict';
// Тряска яблони: житель находит кору лучом, встаёт к ней лицом и держит
// ствол обеими руками, а не играет движение закидывания удочки.
const test=require('node:test');
const assert=require('node:assert/strict');
const {context:c,THREE}=require('../tools/actor-harness');
test('Shaking a tree turns the resident to the trunk and puts both hands on the bark',async()=>{
    const actor=await c.loadForestActor('resident',1.76,'mark');
    const scene=new THREE.Scene();scene.add(actor.body);
    // Ствол смещён вбок от точки, куда сад поставил жителя.
    const trunk=new THREE.Mesh(new THREE.CylinderGeometry(.2,.25,3,16),new THREE.MeshBasicMaterial());
    trunk.position.set(.7,1.5,.2);scene.add(trunk);scene.updateMatrixWorld(true);
    const spot={x:0,z:0,yaw:Math.PI,pose:'stand'};
    const strokes=[];
    const act={spot,from:{x:0,z:0,y:0,yaw:0},t:0,k:1,onShake:n=>strokes.push(n)};
    const poseTreeShake=require('node:vm').runInContext('poseTreeShake',c);
    const v=new THREE.Vector3(),seen=[];
    for(let i=0;i<66;i++){
        act.t=i/30;
        actor.body.position.set(spot.x,0,spot.z);actor.body.rotation.y=spot.yaw;
        actor.play('idle',24,1/30,undefined,true);
        actor.body.updateMatrixWorld(true);
        poseTreeShake(actor,act,1);
        if(i>20)for(const k of ['handl','handr']){
            actor.joints[k].getWorldPosition(v);
            seen.push(Math.hypot(v.x-.7,v.z-.2)-.2);
        }
    }
    assert.ok(act.bark,'bark found');
    // Лицом к стволу: ствол впереди жителя.
    const face=spot.yaw+Math.PI,to=Math.atan2(.7-spot.x,.2-spot.z);
    assert.ok(Math.abs(Math.atan2(Math.sin(face-to),Math.cos(face-to)))<.35,'faces the trunk');
    assert.ok(Math.hypot(spot.x-.7,spot.z-.2)<.9,'stands close to the trunk');
    // Каждый рывок отдельно сообщает саду: крона качается, плоды падают по ходу.
    assert.ok(strokes.length>=3&&new Set(strokes).size===strokes.length,'strokes '+strokes);
    assert.ok(Math.max(...seen)<.16,'hands on the bark '+Math.max(...seen).toFixed(2));
});
