'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),THREE=require('../walk/three.min.js');
const {load,WALK}=require('../tools/harness');
const {ctx,field,plan}=load({access:true});
test('Лісові угруповання відрізняються, стовбури залишаються на землі й поза проїздом',()=>{
    const counts={};
    for(let i=-33;i<=30;i++)for(let j=-32;j<=32;j++){
        const p=field.prop(i,j);if(!p||p.kind===4)continue;
        const {x,z,y}=p,k=field.habitat(x,z,y);
        counts[k]??=[0,0,0,0];counts[k][p.kind]++;
        assert.ok(!field.reserved(x,z)&&!plan.paved(x,z)&&field.trailDistance(x,z)>=2.4);
        assert.ok(Math.abs(field.height(x,z)-y)<.01);
    }
    assert.ok(counts.birch[1]>counts.birch[0]*3);
    assert.ok(counts.pine[2]>counts.pine[3]);
    assert.ok(counts.mixed.every(n=>n>5));
});
test('Далекі дерева мають легші гілки, всі листочки та спільні буфери вершин',()=>{
    // Ель и сосна устроены иначе: forest-conifers.test.js.
    for(const name of field.types.slice(0,2)){
        const f=fs.readFileSync(WALK+'/'+name+'.mesh'),g=new THREE.BufferGeometry();
        const n=f.readUInt32LE(0),index=new Uint16Array(f.buffer,f.byteOffset+8+n*32,f.readUInt32LE(4));
        g.setAttribute('position',new THREE.BufferAttribute(new Float32Array(n*3),3));
        g.setIndex(new THREE.BufferAttribute(index,1));
        const far=ctx.distantTree(THREE,g);
        assert.equal(far.attributes.position,g.attributes.position);
        assert.ok(far.index.count<index.length*.85,name);
        assert.deepEqual(far.index.array.slice(-540),index.slice(-540));
        assert.ok(far.index.array.every(i=>i<n));
    }
});
