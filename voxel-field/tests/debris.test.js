'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const {WALK}=require('../tools/harness');
const THREE=require('../walk/three.min.js');
const ctx=vm.createContext({THREE,Math,atob:s=>Buffer.from(s,'base64').toString('binary'),Uint8Array,Float32Array,Uint16Array});
for(const f of ['debris.js','fence-rustic.js'])vm.runInContext(fs.readFileSync(path.join(WALK,f),'utf8'),ctx,{filename:f});
test('Пролёт забора делится на доски и столбы',()=>{
    const box=(w,h,d,x,y,z)=>new THREE.BoxGeometry(w,h,d).translate(x,y,z).toNonIndexed();
    const g=new THREE.BufferGeometry();
    const list=[box(.1,1.06,.1,-.5,.5,0),box(.1,1.06,.1,.5,.5,0),box(1.02,.1,.03,0,.3,.06),box(1.02,.1,.03,0,.62,.06),box(1.02,.1,.03,0,.94,.06)];
    for(const name of ['position','normal','uv']){
        const arr=new Float32Array(list.reduce((n,b)=>n+b.attributes[name].array.length,0));let o=0;
        for(const b of list){arr.set(b.attributes[name].array,o);o+=b.attributes[name].array.length;}
        g.setAttribute(name,new THREE.BufferAttribute(arr,list[0].attributes[name].itemSize));
    }
    const parts=ctx.splitParts(THREE,g);
    assert.equal(parts.length,5);
    const posts=parts.filter(p=>p.half[1]>.5);
    assert.equal(posts.length,2);
    for(const p of parts){p.geometry.computeBoundingBox();const c=p.geometry.boundingBox.getCenter(new THREE.Vector3());assert.ok(c.length()<1e-6);}
});
test('Жердевой забор из модели: 4 столба и 2 жерди, мелкие торцы прилипли',()=>{
    const m=vm.runInContext('rusticFenceMesh',ctx),raw=s=>Uint8Array.from(Buffer.from(s,'base64')).buffer;
    const g=new THREE.BufferGeometry();
    g.setAttribute('position',new THREE.BufferAttribute(new Float32Array(raw(m.position)),3));
    g.setAttribute('normal',new THREE.BufferAttribute(new Float32Array(raw(m.normal)),3));
    g.setAttribute('uv',new THREE.BufferAttribute(new Float32Array(raw(m.uv)),2));
    g.setIndex(new THREE.BufferAttribute(new Uint16Array(raw(m.index)),1));
    assert.equal(ctx.splitParts(THREE,g).length,6);
});
