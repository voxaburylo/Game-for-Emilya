'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const fs=require('node:fs'),path=require('node:path');
const {Vector3,Vector2,Box3}=require('../walk/three.min.js');

const mesh=fs.readFileSync(path.join(__dirname,'../walk/wild_rock.mesh'));
const count=mesh.readUInt32LE(0),size=mesh.readUInt32LE(4);
assert.equal(mesh.length,8+32*count+size*2);
assert.equal(size%3,0);
const positions=new Map(),vertices=[],faces=[];
for(let i=0;i<count;i++){
    const offset=8+i*32, key=mesh.subarray(offset,offset+12).toString('hex');
    if(!positions.has(key))positions.set(key,positions.size);
    const f=Array.from({length:8},(_,j)=>mesh.readFloatLE(offset+j*4));
    vertices.push({id:positions.get(key),p:new Vector3(...f),n:new Vector3(...f.slice(3)),uv:new Vector2(...f.slice(6))});
}
const corner=i=>vertices[mesh.readUInt16LE(8+32*count+i*2)];
for(let i=0;i<size;i+=3)faces.push([corner(i),corner(i+1),corner(i+2)]);

test('У валуна сохранены исходные точки и замкнутая поверхность, включая шов снизу',()=>{
    // Hash only the original distinct xyz bytes. Duplicating a point to
    // separate the two UV charts must not change its world-space position.
    const xyz=Buffer.from([...positions.keys()].sort().join(''),'hex');
    assert.equal(createHash('sha256').update(xyz).digest('hex'),'fa2cdd9215a4b9c716bdaf0dec859d6b3f48be37c882e2634918311c2673d8f2');
    const edges=new Map(),used=new Set();
    for(const face of faces)for(let i=0;i<3;i++){
        const a=face[i].id,b=face[(i+1)%3].id;
        used.add(a);
        const key=Math.min(a,b)+'/'+Math.max(a,b);
        if(!edges.has(key))edges.set(key,[]);
        edges.get(key).push(Math.sign(a-b));
    }
    for(const [edge,sides] of edges)assert.deepEqual(sides.sort(),[-1,1],edge);
    assert.equal(used.size,positions.size);
    assert.equal(used.size-edges.size+faces.length,2);
    assert.ok(faces.length<=541);
});

test('Грани валуна и освещение обращены наружу',()=>{
    const center=new Box3().setFromPoints(vertices.map(v=>v.p)).getCenter(new Vector3());
    for(const v of vertices)assert.ok(Math.abs(v.n.length()-1)<1e-5);
    for(const [a,b,c] of faces){
        const normal=b.p.clone().sub(a.p).cross(c.p.clone().sub(a.p));
        assert.ok(normal.dot(a.p.clone().sub(center))>0,'Грань вырождена или обращена внутрь');
        assert.ok(normal.dot(a.n.clone().add(b.n).add(c.n))>0,'Нормали не соответствуют грани');
    }
});

test('Текстура валуна без зеркальных треугольников и скачков через всю карту',()=>{
    for(const {uv} of vertices)assert.ok(uv.x>=0&&uv.y>=0&&uv.x<=1&&uv.y<=1);
    for(const face of faces){
        const [a,b,c]=face.map(v=>v.uv);
        assert.ok(b.clone().sub(a).cross(c.clone().sub(a))>0);
        assert.ok(Math.max(a.distanceTo(b),b.distanceTo(c),c.distanceTo(a))<.3);
    }
});
