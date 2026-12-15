'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const {THREE,context}=require('../tools/actor-harness');
vm.runInContext(fs.readFileSync(path.join(__dirname,'../walk/elina-look.js'),'utf8'),context);
const look=vm.runInContext('ElinaLook',context);

for(const costume of ['elina','elina-rumi']){
    test(costume+' side locks cover both ear rims in the bind pose',async t=>{
        const {scene}=await new THREE.GLTFLoader().loadAsync('models/'+costume+'.glb');
        const meshes={};
        scene.traverse(m=>{if(m.isSkinnedMesh)meshes[m.material.name]=m;});
        const hair=meshes['Honey silk'],head=meshes.Complexion.geometry.attributes.position;
        const p=hair.geometry.attributes.position,before=p.array.slice();
        look.attach(scene);
        // Compare both meshes in the same GLB bind coordinates, before skinning.
        const surface=new THREE.Mesh(hair.geometry,hair.material),v=new THREE.Vector3();
        let total=0;
        for(const side of [-1,1]){
            const ray=new THREE.Raycaster(v,new THREE.Vector3(side,0,0));
            let samples=0,exposed=0;
            for(let i=0;i<head.count;i++){
                v.fromBufferAttribute(head,i);
                if(side*v.x<.080||v.y>1.055||v.y<.995||v.z>0||v.z<-.034)continue;
                samples++;
                if(!ray.intersectObject(surface).length)exposed++;
            }
            t.diagnostic(side+': '+exposed+'/'+samples+' exposed ear vertices');
            assert.ok(samples>100);
            total+=exposed;
        }
        assert.equal(total,0);
        for(let i=0;i<p.count;i++){
            const dx=Math.abs(p.getX(i)-before[i*3]);
            assert.ok(dx<.010);
            if(p.getY(i)<.94||p.getY(i)>1.12)assert.equal(dx,0);
        }
        const once=p.array.slice();
        look.attach(scene);
        assert.deepEqual(p.array,once,'reattaching should not inflate the hair');
    });
}

test('Elina keeps a soft fabric finish without recolouring Rumi sneakers',async()=>{
    for(const costume of ['elina','elina-rumi']){
        const {scene}=await new THREE.GLTFLoader().loadAsync('models/'+costume+'.glb');
        const meshes={};
        scene.traverse(m=>{if(m.isSkinnedMesh)meshes[m.material.name]=m;});
        const pearl=meshes['Pearl satin'].material;
        look.attach(scene);
        if(costume==='elina-rumi'){
            assert.equal(meshes['Pearl satin'].material,pearl);
            continue;
        }
        for(const name of ['Pearl satin','Smocked satin','Embroidered satin']){
            const material=meshes[name].material;
            assert.equal(material.metalness,0);
            assert.ok(material.roughness>=.5);
        }
        const gold=meshes['Rose gold'].material;
        assert.ok(gold.roughness>.45&&gold.metalness>.5);
    }
});
