'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const {context,THREE,noop}=require('../tools/actor-harness');
context.Assets={need:async file=>file};
context.document.createElement=()=>({getContext:()=>({
    drawImage:noop,getImageData:()=>({data:[160,140,120,255]})
})});
THREE.TextureLoader.prototype.load=function(url,ready){
    const texture=new THREE.Texture({width:2048,height:2048});
    queueMicrotask(()=>ready?.(texture));
    return texture;
};
vm.runInContext(fs.readFileSync(path.join(__dirname,'../walk/person.js'),'utf8'),context);
const Person=vm.runInContext('Person',context);

test('Katya’s dress keeps the resident skin atlas visible across wardrobe seams',async()=>{
    const p=await Person.create('resident');
    const original=p.skin.geometry.attributes.color;
    assert.ok(p.material.vertexColors);
    await p.dress({mh:['toigo_halter_dress_knee_length']});
    for(const name of ['worn-skinTop','worn-skinLegs']){
        const part=p.scene.getObjectByName(name);
        assert.equal(part.material,p.material);
        const {color,position}=part.geometry.attributes;
        assert.ok(color,name+' needs vertex colors for the shared skin material');
        assert.equal(color.count,position.count);
        for(const i of [0,position.count-1]){
            assert.deepEqual([color.getX(i),color.getY(i),color.getZ(i)],[1,1,1]);
        }
    }
    await p.dress({});
    assert.equal(p.scene.getObjectByName('worn-skinTop'),undefined);
    assert.equal(p.skin.geometry.attributes.color,original);
});
