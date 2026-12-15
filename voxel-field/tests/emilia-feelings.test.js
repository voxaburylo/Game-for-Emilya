'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const {context,THREE:T}=require('../tools/actor-harness');

for(const file of ['person-look.js','elina-look.js','person.js']){
    vm.runInContext(fs.readFileSync(path.join(__dirname,'../walk',file),'utf8'),context,{filename:file});
}
const Person=vm.runInContext('Person',context);
const point=(mesh,id)=>T.Mesh.prototype.getVertexPosition.call(mesh,id,new T.Vector3());

for(const costume of ['dress','rumi'])test('Emilia expressions move the brows, lips and jaw independently in '+costume,async()=>{
    const p=await Person.create('elina',{base:'elina',costume});
    const face=p.meshes.find(m=>m.material.name==='Complexion');
    const teeth=p.meshes.find(m=>m.material.name==='Enamel and hoops');
    const weights=face.morphTargetInfluences;
    const weight=name=>weights[face.morphTargetDictionary[name]];
    // Midline of the inner wet edge, inner brow and left mouth corner, in bind space.
    const gap=()=>point(face,474).y-point(face,493).y;
    const brow=()=>point(face,2464).y;
    const corner=()=>point(face,2643).y;
    const upper=()=>point(teeth,0).y;
    const lower=()=>point(teeth,240).y;
    const neutral=[face,teeth].map(m=>m.geometry.attributes.position.array.slice());
    const initial={smile:weight('Smile'),brow:brow(),corner:corner(),upper:upper(),lower:lower()};
    p.elina.react('open');p.elina.update(.31);
    assert.ok(gap()>.009,'surprise opens the mouth');
    assert.equal(upper(),initial.upper);
    assert.ok(lower()<initial.lower-.008);
    const preview=kind=>{p.elina.preview(kind,true);p.elina.update(0);};
    preview('sad');
    assert.ok(brow()>initial.brow+.001&&corner()<initial.corner-.004);
    preview('angry');
    assert.ok(brow()<initial.brow-.004);
    preview('wink');
    assert.equal(weight('Blink.L'),1);
    assert.equal(weight('Blink.R'),0);
    preview('winkR');
    assert.equal(weight('Blink.L'),0);
    assert.equal(weight('Blink.R'),1);
    preview('yawn');
    assert.ok(gap()>.009&&weight('Blink.L')>.8&&weight('Blink.R')>.8);
    preview('laugh');
    const samples=[];
    for(let i=0;i<45;i++){
        p.elina.update(1/60);
        assert.equal(weight('Smile'),1);
        samples.push(lower());
    }
    assert.ok(Math.max(...samples)-Math.min(...samples)>.003,'jaw follows laugh pulses');
    p.elina.set('smile',.41);
    preview('');
    assert.equal(weight('Smile'),.41+initial.smile);
    assert.equal(face.morphTargetInfluences,weights);
    for(const [i,m] of [face,teeth].entries()){
        assert.equal(m.morphTargetInfluences.length,4);
        assert.deepEqual(m.geometry.attributes.position.array,neutral[i],'preview resets every displaced coordinate');
    }
    p.dispose();
});
