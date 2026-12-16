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

vm.runInContext(fs.readFileSync(path.join(__dirname,'../walk/person-look.js'),'utf8'),context);
test('Sleeveless outfits share their entire arm edge with the body in editor and animated poses',async()=>{
    const person=await Person.create('resident');
    const a=person.skin.geometry;
    const eps=.02/2048;
    for(const index of [0,6]){
        const preset=vm.runInContext('PersonLook.presets['+index+']',context);
        await person.dress(vm.runInContext('PersonLook',context).outfitSpec(preset.outfit));
        for(const [key,value] of Object.entries(preset.shape))person.set(key,value);
        const part=person.scene.getObjectByName('worn-skinTop');
        assert.ok(part,preset.name);
        const b=part.geometry;
        const pairs=[];
        for(let i=0;i<b.attributes.position.count;i++){
            if(Math.abs(b.attributes.position.getX(i))<.15)continue;
            const u=b.attributes.uv.getX(i),v=b.attributes.uv.getY(i);
            for(let j=0;j<a.attributes.position.count;j++){
                if(Math.abs(a.attributes.uv.getX(j)-u)>eps||Math.abs(a.attributes.uv.getY(j)-v)>eps)continue;
                pairs.push([i,j]);break;
            }
        }
        assert.equal(pairs.length,42);
        for(const pose of ['Idle','Running_A','Swim']){
            person.mixer.clipAction(person.clips.get(pose)).play();
            person.mixer.update(.33);person.scene.updateMatrixWorld(true);
            let gap=0;
            for(const [i,j] of pairs){
                const p=person.skin.getVertexPosition(j,new THREE.Vector3()),q=part.getVertexPosition(i,new THREE.Vector3());
                gap=Math.max(gap,p.distanceTo(q));
            }
            assert.ok(gap<.00001,preset.name+' '+pose+' shoulder gap '+gap*1000+' mm');
            person.mixer.stopAllAction();
        }
        await person.dress({});
        assert.ok(!person.scene.getObjectByName('worn-skinTop'));
    }
});
