'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const THREE=require('../walk/three.min.js');
const {WALK}=require('../tools/harness');
const ctx=vm.createContext({});
vm.runInContext(fs.readFileSync(path.join(WALK,'cottage-garden.js'),'utf8'),ctx);

for(const reed of [false,true]){
    test((reed?'Рогоз':'Прибрежная трава')+' — цельные кончики листьев и корректные нормали в прежнем бюджете',()=>{
        const g=ctx.bankGeometry(THREE,reed),{position:p,normal:n,color:c}=g.attributes;
        const idx=g.index.array,vec=(a,i)=>new THREE.Vector3().fromBufferAttribute(a,i);
        assert.ok(idx.length/3<=(reed?1218:384));
        assert.ok(p.count<=(reed?807:336));
        assert.equal(c.count,p.count);
        assert.equal(n.count,p.count);
        let empty=0,invalid=0;
        for(let k=0;k<idx.length;k+=3){
            const [i,j,l]=idx.subarray(k,k+3),a=vec(p,i);
            const face=vec(p,j).sub(a).cross(vec(p,l).sub(a));
            if(face.lengthSq()<1e-16)empty++;
            for(const v of [i,j,l])if(!(face.dot(vec(n,v))>0))invalid++;
        }
        assert.equal(empty,0,'На кончике листа есть треугольник нулевой площади');
        assert.equal(invalid,0,'Нормаль не согласована с ориентацией поверхности');
        for(let i=0;i<n.count;i++)assert.ok(Math.abs(vec(n,i).length()-1)<1e-5);
        // Wind displacement is proportional to y². Keep all leaf roots and five
        // stalk bases on the zero plane, including after a terrain rebuild.
        const roots=Array.from({length:p.count},(_,i)=>vec(p,i)).filter(v=>v.y===0);
        assert.equal(roots.length,reed?17*3+5*9:16*3);
        assert.ok(roots.every(v=>v.length()<.25));
        assert.deepEqual(ctx.bankGeometry(THREE,reed).attributes.position.array,p.array);
    });
}

test('Верхушки пяти початков закрыты под любым углом камеры',()=>{
    const g=ctx.bankGeometry(THREE,true),p=g.attributes.position,idx=g.index.array;
    const edges=new Map(),leaves=17*(6*3+1);// листья идут в сетке первыми, дальше — стебли с початками
    for(let k=0;k<idx.length;k+=3)for(let j=0;j<3;j++){
        const i=idx[k+j],l=idx[k+(j+1)%3];
        if(i<leaves)continue;
        if(p.getY(i)<=1||p.getY(l)<=1)continue;
        const key=Math.min(i,l)*p.count+Math.max(i,l);
        edges.set(key,(edges.get(key)||0)+1);
    }
    assert.ok(edges.size>0);
    assert.equal([...edges.values()].filter(n=>n!==2).length,0,'Есть открытые рёбра над листьями');
    const tops=new Set();
    for(let i=leaves;i<p.count;i++)if(p.getY(i)>1.25)tops.add(i);
    for(let k=0;k<idx.length;k+=3){
        const face=idx.subarray(k,k+3),highest=Math.max(...Array.from(face,i=>p.getY(i)));
        for(const i of face)if(p.getY(i)<highest)tops.delete(i);
    }
    assert.equal(tops.size,5);
});
