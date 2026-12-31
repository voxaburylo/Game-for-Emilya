'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const {THREE:T,context:c}=require('../tools/actor-harness');
c.ResidentWardrobe={ranges:{}};
vm.runInContext(fs.readFileSync(require.resolve('../walk/face-shape.js'),'utf8'),c);
for(const model of ['mark','resident','ilya','lina']){
    test(model+' — мимика не сбрасывает параметры внешности и позу век',async()=>{
        const {scene}=await new T.GLTFLoader().loadAsync('models/'+model+'.glb');
        c.refineResident(scene,model);
        let face;
        scene.traverse(m=>{if(m.geometry?.userData.portrait)face=m;});
        const g=face.geometry;
        const fields=['nose_width+','cheeks+','mouth_corners+','Blink'];
        const data=fields.map(name=>{
            const attr=new T.BufferAttribute(new Float32Array(g.attributes.position.count*3),3);
            attr.name=name;return attr;
        });
        g.morphAttributes.position=data.slice();g.morphTargetsRelative=true;
        face.updateMorphTargets();
        const weights=face.morphTargetInfluences;
        const prior=[.4,.35,.18,.72];weights.splice(0,fields.length,...prior);
        const expression=c.residentExpressions(scene);
        const value=k=>face.morphTargetInfluences[face.morphTargetDictionary[k]];
        const calm=Object.fromEntries(['smile','sad','open'].map(k=>[k,value(k)]));
        for(const key of ['smile','sad','open','smile']){
            expression.react(key);
            for(let i=0;i<10;i++)expression.update(1/30);
            assert.ok(value(key)>.98,key);
            for(let i=0;i<fields.length;i++){
                assert.equal(value(fields[i]),prior[i],fields[i]);
                assert.ok(g.morphAttributes.position[i]===data[i]);
            }
            assert.ok(face.morphTargetInfluences===weights);
        }
        for(let i=0;i<70;i++)expression.update(1/30);
        for(const key of ['smile','sad','open'])assert.equal(value(key),calm[key],'back to the calm face');
        assert.deepEqual(weights.slice(0,fields.length),prior);
    });
}
