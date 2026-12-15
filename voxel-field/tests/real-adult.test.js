'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {THREE,context}=require('../tools/actor-harness');

async function resident(id){
    const {scene}=await new THREE.GLTFLoader().loadAsync('models/'+id+'.glb');
    let head,hair;
    scene.traverse(m=>{
        if(!m.isSkinnedMesh)return;
        const uv=m.geometry.attributes.uv;
        if(uv.getX(0)<.5){
            if(uv.getY(0)<.5)head=m;
            else hair=m;
        }
    });
    return {scene,head,hair};
}

test('Rest faces preserve eyelid height and skinning while lifting the mouth corners unevenly',async()=>{
    for(const id of ['resident','lina','mark','ilya']){
        const {scene,head}=await resident(id);
        const {position,uv,normal,skinWeight}=head.geometry.attributes;
        const before=position.array.slice(),weights=skinWeight.array.slice();
        const nearest=(u,v)=>{
            let index=-1,best=Infinity;
            for(let i=0;i<uv.count;i++){
                const d=Math.hypot(uv.getX(i)*2048-u,uv.getY(i)*2048-v);
                if(d<best){index=i;best=d;}
            }
            return index;
        };
        const mouth=[nearest(930,505),nearest(930,554)],lid=nearest(854,496);
        context.refineResident(scene,id);
        assert.deepEqual(skinWeight.array.slice(0,weights.length),weights);
        assert.ok(Math.abs(position.getY(lid)-before[3*lid+1])<1e-6);
        for(const i of mouth){
            const lift=position.getY(i)-before[3*i+1];
            assert.ok(lift>.0015&&lift<.0033,id+' corner lift '+lift);
            assert.ok(Math.abs(new THREE.Vector3().fromBufferAttribute(normal,i).length()-1)<1e-4);
        }
        const [left,right]=mouth.map(i=>position.getY(i)-before[3*i+1]);
        assert.ok(Math.abs(left-right)>.0001&&Math.abs(left-right)<.0008);
        const once=position.array.slice();
        context.refineResident(scene,id);
        assert.deepEqual(position.array,once);
    }
});

test('The eye, skin and hair share one atlas with independent lighting and editor overrides',async()=>{
    const irises=new Set();
    for(const id of ['resident','lina','mark','ilya']){
        const {scene,head,hair}=await resident(id);
        const atlas=head.material.map;
        context.refineResident(scene,id);
        context.finishResidentCards(scene);
        context.lightResidentFace(scene);
        assert.equal(head.material.map,atlas);
        assert.equal(hair.material,head.material);
        const shader={uniforms:{},fragmentShader:THREE.ShaderLib.standard.fragmentShader};
        head.material.onBeforeCompile(shader);
        const {irisColor,stockIris,hasFringe,hairRoughness}=shader.uniforms;
        assert.equal(stockIris.value,1);
        assert.equal(hasFringe.value,1);
        assert.ok(hairRoughness.value>=.5&&hairRoughness.value<1);
        irises.add(irisColor.value.getHex());
        hair.visible=false;
        head.material.map=new THREE.CanvasTexture({});
        assert.equal(hasFringe.value,0);
        assert.equal(stockIris.value,0);
    }
    assert.equal(irises.size,4);
});
