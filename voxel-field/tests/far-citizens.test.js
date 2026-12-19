'use strict';
// Дальние горожане: лёгкая причёска/одежда (meshoptimizer), лёгкая тень,
// за кадром не рисуются. Вблизи — всё как было.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const {THREE:T,context}=require('../tools/actor-harness');

const read=file=>fs.readFileSync(path.join(__dirname,'../walk',file),'utf8');
vm.runInContext(read('vendor/meshopt-simplifier.js').replace('globalThis.MeshoptSimplifier = MeshoptSimplifier;','this.MeshoptSimplifier = MeshoptSimplifier;'),context);
const lod=vm.runInContext(read('resident-lod.js')+'\nResidentLOD',context);

function person(){
    const scene=new T.Group(),anchor=new T.Object3D();
    anchor.position.y=1;scene.add(anchor);
    // Hair cap like wardrobe.js: a dense sphere (72×32 → ~4 500 triangles).
    const hair=new T.Mesh(new T.SphereGeometry(.12,72,32),new T.MeshStandardMaterial());
    hair.position.y=1.6;scene.add(hair);
    const curls=new T.InstancedMesh(new T.SphereGeometry(1,9,6),new T.MeshStandardMaterial(),200);
    scene.add(curls);
    scene.updateMatrixWorld(true);
    return {scene,anchor,hair,curls};
}
const renderer={domElement:{height:800},info:{render:{frame:0}}};
function look(camera,x,z,tx=0){
    camera.position.set(x,1.6,z);camera.lookAt(tx,1.2,0);camera.updateMatrixWorld(true);
    renderer.info.render.frame++;
}
const drawn=(mesh,shadow,camera)=>{
    const g=mesh.geometry;
    if(shadow)mesh.onBeforeShadow(renderer,mesh,camera);else mesh.onBeforeRender(renderer,null,camera);
    return Math.min(g.drawRange.count,g.index?g.index.count-g.drawRange.start:Infinity);
};

test('Hair is simplified at a distance and full again up close, in the view and in the shadow',async()=>{
    const {scene,anchor,hair,curls}=person();
    const full=hair.geometry.index.count;
    lod.attach(scene,anchor,1.7,null);
    await context.MeshoptSimplifier.ready;
    await new Promise(r=>setImmediate(r));
    const camera=new T.PerspectiveCamera(50,1,.1,200);
    look(camera,0,3);
    assert.equal(drawn(hair,false,camera),full);
    assert.equal(drawn(hair,true,camera),full);
    assert.ok(drawn(curls,false,camera)>0);
    look(camera,0,30);
    const far=drawn(hair,false,camera);
    assert.ok(far>0&&far<full*.35,'far hair '+far+' of '+full);
    assert.equal(drawn(hair,true,camera),far,'shadow uses the light hair too');
    assert.equal(drawn(curls,false,camera),0,'curl beads hidden far away');
    look(camera,0,3);
    assert.equal(drawn(hair,false,camera),full,'full detail returns');
    // Every light triangle points to existing vertices.
    const g=hair.geometry,n=g.attributes.position.count;
    for(let i=full;i<g.index.count;i++)assert.ok(g.index.getX(i)<n);
});

test('A person outside the view is not drawn, but still casts a light shadow',async()=>{
    const {scene,anchor,hair}=person();
    lod.attach(scene,anchor,1.7,null);
    await context.MeshoptSimplifier.ready;
    await new Promise(r=>setImmediate(r));
    const camera=new T.PerspectiveCamera(50,1,.1,200);
    look(camera,0,3,0);
    assert.ok(drawn(hair,false,camera)>0);
    // Turn the camera away.
    camera.position.set(0,1.6,3);camera.lookAt(0,1.6,10);camera.updateMatrixWorld(true);renderer.info.render.frame++;
    assert.equal(drawn(hair,false,camera),0);
    assert.ok(drawn(hair,true,camera)>0);
    assert.equal(anchor.userData.lodView.hidden,true);
    look(camera,0,3,0);
    assert.ok(drawn(hair,false,camera)>0);
    assert.equal(anchor.userData.lodView.hidden,false);
});
