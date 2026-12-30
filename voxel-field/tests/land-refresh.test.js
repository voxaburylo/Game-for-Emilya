'use strict';
// Земля после правки (earth.js gardenSoilVisuals.refresh): нормали и границы считаются
// по массивам, но побитно так же, как THREE.computeVertexNormals/computeBoundingSphere.
// Буферы видеокарты пересоздаются, только когда меняется их размер (чёрный ящик iPhone 23.12).
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const THREE=require('../walk/three.min.js');
const WALK=path.join(__dirname,'..','walk');
const ctx=vm.createContext({console,Math,JSON,THREE,Float32Array,Uint16Array,Uint32Array,Int16Array,Uint8Array,Array,Map,Set,Infinity});
vm.runInContext(fs.readFileSync(path.join(WALK,'earth.js'),'utf8'),ctx,{filename:'earth.js'});
const {landVertexNormals,landBounds,landIndex}=ctx;

function grid(n,seed,interleaved){
    let r=seed;const rnd=()=>(r=(r*16807)%2147483647)/2147483647;
    const xyz=[];for(let j=0;j<=n;j++)for(let i=0;i<=n;i++)xyz.push(i*.5+rnd()*.1,rnd()*3-1,j*.5-rnd()*.1);
    const index=[];
    for(let j=0;j<n;j++)for(let i=0;i<n;i++){const a=j*(n+1)+i,b=a+1,c=a+n+1,d=c+1;index.push(a,c,d,a,d,b);}
    index.push(0,0,1,2,2,2,5,3,5);   // вырожденные треугольники, как на стыках грядок
    const g=new THREE.BufferGeometry();
    if(interleaved){
        const data=new Float32Array((n+1)*(n+1)*8);
        for(let k=0;k<xyz.length/3;k++){data[k*8]=xyz[k*3];data[k*8+1]=xyz[k*3+1];data[k*8+2]=xyz[k*3+2];}
        const buf=new THREE.InterleavedBuffer(data,8);
        g.setAttribute('position',new THREE.InterleavedBufferAttribute(buf,3,0));
        g.setAttribute('normal',new THREE.InterleavedBufferAttribute(buf,3,3));
    }else g.setAttribute('position',new THREE.Float32BufferAttribute(xyz,3));
    g.setIndex(index);
    return g;
}
const values=a=>{const out=[];for(let i=0;i<a.count;i++)out.push(a.getX(i),a.getY(i),a.getZ(i));return out;};

for(const interleaved of [false,true])test('Нормали земли совпадают с three побитно'+(interleaved?' (общий буфер)':''),()=>{
    for(const seed of [1,7,99]){
        const a=grid(40,seed,interleaved),b=grid(40,seed,interleaved);
        a.computeVertexNormals();landVertexNormals(b);
        assert.deepEqual(values(b.attributes.normal),values(a.attributes.normal));
        // Второй пересчёт поверх старых нормалей (как после следующей правки).
        b.attributes.position.setY(5,2.5);a.attributes.position.setY(5,2.5);
        a.computeVertexNormals();landVertexNormals(b);
        assert.deepEqual(values(b.attributes.normal),values(a.attributes.normal));
    }
});

test('Границы земли совпадают с three',()=>{
    for(const interleaved of [false,true]){
        const a=grid(30,5,interleaved),b=grid(30,5,interleaved);
        a.computeBoundingSphere();a.computeBoundingBox();landBounds(b);
        assert.deepEqual(b.boundingBox.min.toArray(),a.boundingBox.min.toArray());
        assert.deepEqual(b.boundingBox.max.toArray(),a.boundingBox.max.toArray());
        assert.deepEqual(b.boundingSphere.center.toArray(),a.boundingSphere.center.toArray());
        assert.equal(b.boundingSphere.radius,a.boundingSphere.radius);
    }
});

test('Тот же размер индекса: пишем в старый буфер, без dispose',()=>{
    const g=grid(10,3,false);let disposed=0;g.addEventListener('dispose',()=>disposed++);
    const old=g.index,next=Array.from(old.array).reverse();
    assert.equal(landIndex(g,next),false);
    assert.equal(g.index,old);assert.deepEqual(Array.from(g.index.array),next);assert.equal(disposed,0);
    assert.ok(old.version>0,'индекс помечен для загрузки');
    // Другой размер или нужен 32-битный индекс: буферы пересоздаются.
    assert.equal(landIndex(g,next.slice(3)),true);assert.equal(disposed,1);assert.notEqual(g.index,old);
    const wide=Array.from(g.index.array);wide[0]=70000;
    assert.equal(landIndex(g,wide),true);assert.ok(g.index.array instanceof Uint32Array);
});

test('refresh не пересоздаёт буферы земли, если число вершин не изменилось',()=>{
    const src=fs.readFileSync(path.join(WALK,'earth.js'),'utf8');
    const body=src.slice(src.indexOf('function gardenSoilVisuals('));
    const refresh=body.slice(body.indexOf('function refresh(){'),body.indexOf('function holeSurface('));
    assert.ok(!/geometry\.dispose\(\);\s*if\(total!==old\.count\)/.test(refresh),'dispose не должен быть безусловным');
    assert.match(refresh,/let rebuilt=total!==old\.count;\s*if\(rebuilt\)\{\s*geometry\.dispose\(\);/);
    assert.match(refresh,/landVertexNormals\(geometry\)/);
    assert.match(refresh,/landBounds\(geometry\)/);
});
