'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const THREE=require('../walk/three.min.js');
const {create}=require('../walk/static-merge.js');

function world(){
    const scene=new THREE.Scene(),lanes=new THREE.Group();scene.add(lanes);
    const asphalt=new THREE.MeshLambertMaterial(),curb=new THREE.MeshLambertMaterial();
    const add=(m,x,z,ry=0)=>{const g=new THREE.Group();g.position.set(x,0,z);g.rotation.y=ry;lanes.add(g);
        const o=new THREE.Mesh(new THREE.PlaneGeometry(2,1).rotateX(-Math.PI/2),m);o.position.y=.1;o.receiveShadow=true;g.add(o);return o;};
    return {scene,lanes,asphalt,curb,add};
}
test('same material nearby becomes one draw, originals stay pickable but hidden',()=>{
    const w=world();
    const a=w.add(w.asphalt,1,1),b=w.add(w.asphalt,5,3,1),c=w.add(w.curb,2,2),d=w.add(w.asphalt,300,0);
    const merge=create(THREE,w.lanes,{scene:w.scene});
    const n=merge.rebuild();
    assert.equal(n,1);
    assert.equal(a.visible,false);assert.equal(b.visible,false);
    assert.equal(c.visible,true);assert.equal(d.visible,true);
    const m=merge.group.children[0];
    assert.equal(m.material,w.asphalt);assert.equal(m.receiveShadow,true);
    assert.equal(m.geometry.attributes.position.count,8);
    // Вершины в тех же местах мира, что и у исходников.
    const box=new THREE.Box3().setFromObject(m),orig=new THREE.Box3().setFromObject(a).union(new THREE.Box3().setFromObject(b));
    assert.ok(box.min.distanceTo(orig.min)<1e-5&&box.max.distanceTo(orig.max)<1e-5);
    // Касание по-прежнему находит исходный кусок дороги.
    const ray=new THREE.Raycaster(new THREE.Vector3(1,5,1),new THREE.Vector3(0,-1,0));
    assert.equal(ray.intersectObjects(w.lanes.children,true)[0].object,a);
});
test('rebuild after a road is removed drops it and shows nothing twice',()=>{
    const w=world();
    const a=w.add(w.asphalt,1,1),b=w.add(w.asphalt,2,1),e=w.add(w.asphalt,3,1);
    const merge=create(THREE,w.lanes,{scene:w.scene});
    merge.rebuild();
    w.lanes.remove(e.parent);
    merge.rebuild();
    assert.equal(merge.group.children.length,1);
    assert.equal(merge.group.children[0].geometry.attributes.position.count,8);
    assert.equal(merge.hidden,2);
    merge.dispose();
    assert.equal(a.visible,true);assert.equal(b.visible,true);assert.equal(merge.group.parent,null);
});
test('things hidden by the game, shared car models and skinned meshes are left alone',()=>{
    const w=world();
    const a=w.add(w.asphalt,1,1),b=w.add(w.asphalt,2,1),off=w.add(w.asphalt,3,1),car=w.add(w.asphalt,4,1);
    off.visible=false;car.userData.sharedGeo=true;
    const merge=create(THREE,w.lanes,{scene:w.scene});merge.rebuild();
    assert.equal(merge.group.children[0].geometry.attributes.position.count,8);
    assert.equal(car.visible,true);assert.equal(off.visible,false);
    merge.rebuild();assert.equal(off.visible,false);
});
test('city.js merges its lanes after each layout apply',()=>{
    const src=require('fs').readFileSync(require('path').join(__dirname,'../walk/city.js'),'utf8');
    assert.match(src,/StaticMerge\.create\(THREE,lanes/);
    assert.match(src,/lanesMerge\?\.later\(0\)/);
    const html=require('fs').readFileSync(require('path').join(__dirname,'../walk/index.html'),'utf8');
    assert.ok(html.indexOf('static-merge.js')<html.indexOf('"city.js?v='));
});
