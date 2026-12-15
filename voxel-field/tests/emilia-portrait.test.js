'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {THREE:T}=require('../tools/actor-harness');

async function portrait(id){
    const {scene,animations}=await new T.GLTFLoader().loadAsync('models/'+id+'.glb');
    const parts=new Map();
    scene.traverse(o=>{if(o.isMesh)parts.set(o.material.name,o);});
    const face=parts.get('Complexion'),enamel=parts.get('Enamel and hoops');
    assert.ok(face && enamel,id+' has a mouth with separate teeth');
    assert.equal(face.skeleton.bones.length,67);
    assert.equal(animations.length,16);
    return {face,enamel,iris:parts.get('Blue hazel')};
}

test('Emilia smiles with parted lips and a moving lower row of teeth in both outfits',async()=>{
    const dress=await portrait('elina'),jacket=await portrait('elina-rumi');
    for(const key of ['face','iris','enamel']){
        const a=dress[key],b=jacket[key];
        assert.deepEqual(a.morphTargetDictionary,b.morphTargetDictionary);
        assert.deepEqual(a.geometry.attributes.position.array,b.geometry.attributes.position.array);
        for(const name of ['Smile','Blink.L','Blink.R','BrowLift']){
            const index=a.morphTargetDictionary[name];
            assert.deepEqual(a.geometry.morphAttributes.position[index].array,b.geometry.morphAttributes.position[index].array);
        }
    }
    const {face,enamel}=dress;
    // Midline vertices on the inner edges of the upper and lower lip (hm08 topology).
    const gap=weight=>{
        face.morphTargetInfluences[face.morphTargetDictionary.Smile]=weight;
        const read=i=>T.Mesh.prototype.getVertexPosition.call(face,i,new T.Vector3()).y;
        return read(474)-read(493);
    };
    assert.ok(gap(0)<=0 && gap(.17)<=0,'relaxed lips stay together');
    assert.ok(gap(.5)>0 && gap(.5)<.005,'gradual opening');
    assert.ok(gap(1)>.006 && gap(1)<.012,'teeth are visible during a broad smile');
    const teeth=enamel.geometry.attributes.position;
    const delta=enamel.geometry.morphAttributes.position[enamel.morphTargetDictionary.Smile];
    let moving=0,fixed=0;
    for(let i=0;i<teeth.count;i++){
        const y=delta.getY(i);
        if(Math.abs(teeth.getX(i))>.055)assert.equal(y,0,'earrings stay in place');
        else if(y<-.002 && y>-.005)moving++;
        else if(y===0)fixed++;
    }
    assert.ok(moving>=400 && fixed>=400,'the top row stays put while the lower jaw drops');
});
