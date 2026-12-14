'use strict';
const fs=require('node:fs'),path=require('node:path');
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {trees,bake,readTree}=require('../tools/forest-normals');
for(const tree of trees)test(tree+' — освещение ствола и кроны следует форме модели',()=>{
    const file=path.join(__dirname,'..','walk','forest_'+tree+'.mesh');
    const data=fs.readFileSync(file);
    const {vertices,indices}=readTree(data);
    assert.ok(vertices.every(v=>Math.abs(v.n.length()-1)<1e-5));
    const wood=vertices.filter(v=>v.wood),leaves=vertices.filter(v=>!v.wood);
    const turned=wood.filter(v=>Math.abs(v.n.y)<.9).length/wood.length;
    assert.ok(turned>.6,'Доля боковых нормалей ствола и веток '+turned);
    // Some UV islands contain only one triangle. Verify that seams have
    // continuous light, while the two sides of the same branch stay distinct.
    const seams=new Map();
    let same=0,total=0;
    for(const v of wood){
        const key=v.p.toArray().join(',');
        if(seams.has(key)){
            total++;
            if(v.n.dot(seams.get(key))>.999)same++;
        }else seams.set(key,v.n);
    }
    assert.ok(total>500&&same/total>.65,tree+' '+same+'/'+total);
    for(const axis of ['x','z']){
        assert.ok(leaves.some(v=>v.n[axis]>.35)&&leaves.some(v=>v.n[axis]<-.35));
    }
    assert.ok(leaves.every(v=>v.n.y>.35),'Листва должна получать свет неба');
    for(let i=0;i<indices.length;i+=3){
        const [a,b,c]=indices.slice(i,i+3).map(j=>vertices[j]);
        assert.equal(a.wood,b.wood);assert.equal(b.wood,c.wood);
        if(!a.wood)continue;
        const normal=b.p.clone().sub(a.p).cross(c.p.clone().sub(a.p)).normalize();
        assert.ok(normal.dot(a.n.clone().add(b.n).add(c.n))>0,'Нормаль обращена внутрь ствола');
    }
    assert.ok(bake(data).equals(data),'Запекание света должно быть повторяемым');
});
