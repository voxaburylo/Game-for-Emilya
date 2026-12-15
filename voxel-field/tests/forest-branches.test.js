'use strict';
const fs=require('node:fs'),path=require('node:path');
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {Vector3,Triangle,Ray}=require('../walk/three.min.js');
const {readTree,trees}=require('../tools/forest-normals');
const {build}=require('../tools/forest-branches');
const triangleBudget={oak:607,birch:769,pine:762,spruce:786};

for(const tree of trees){
    const data=fs.readFileSync(path.join(__dirname,'../walk/forest_'+tree+'.mesh'));
    const {vertices,indices}=readTree(data);
    test(tree+' — кора замкнута со всех сторон, у веток нет открытых краёв',()=>{
        const edges=new Map(),wood=[];
        for(let i=0;i<indices.length;i+=3){
            if(!vertices[indices[i]].wood)continue;
            const points=indices.slice(i,i+3).map(j=>vertices[j].p);
            const tri=new Triangle(...points);
            assert.ok(tri.getArea()>1e-8);
            wood.push(tri);
            // UV seams have different indices. Count shared positions instead.
            const keys=points.map(p=>p.toArray().join(','));
            for(let j=0;j<3;j++){
                const a=keys[j],b=keys[(j+1)%3],key=a<b?a+'/'+b:b+'/'+a;
                if(!edges.has(key))edges.set(key,[]);
                edges.get(key).push(a<b?1:-1);
            }
        }
        const open=[...edges.values()].filter(pair=>pair.length!==2||pair[0]===pair[1]);
        assert.equal(open.length,0,'Открытые или неверно соединённые рёбра коры');
        // Match barkRadius in walk.js. The axe must hit solid wood from every side.
        const y=Math.min(...vertices.map(v=>v.p.y))+1.08;
        for(let i=0;i<16;i++){
            const angle=i*Math.PI/8,dir=new Vector3(Math.sin(angle),0,Math.cos(angle));
            const ray=new Ray(new Vector3(0,y,0).addScaledVector(dir,-1.8),dir);
            assert.ok(wood.some(t=>{
                const hit=ray.intersectTriangle(t.a,t.b,t.c,true,new Vector3());
                return hit&&hit.dot(dir)<0;
            }),'Нет коры на высоте удара');
        }
    });
    test(tree+' — листва объёмная в профиль, обе стороны совпадают, каждая группа опирается на ветку',()=>{
        const foliage=vertices.filter(v=>!v.wood),wood=vertices.filter(v=>v.wood);
        assert.equal(foliage.length,180);
        for(let i=0;i<foliage.length;i+=12){
            const centre=new Vector3();
            for(const v of foliage.slice(i,i+12))centre.add(v.p);
            centre.divideScalar(12);
            assert.ok(wood.some(v=>v.p.distanceTo(centre)<1e-5),'Нет ветки внутри листвы');
        }
        for(let i=0;i<foliage.length;i+=4){
            const [a,b,c,d]=foliage.slice(i,i+4).map(v=>v.p);
            const normal=new Triangle(a,b,c).getNormal(new Vector3());
            assert.ok(Math.abs(normal.dot(d.clone().sub(a)))>.05,'Плоская листва');
        }
        const faces=new Set();
        for(let i=0;i<indices.length;i+=3){
            if(!vertices[indices[i]].wood)faces.add(indices.slice(i,i+3).join(','));
        }
        assert.equal(faces.size,180);
        for(const face of faces)assert.ok(faces.has(face.split(',').reverse().join(',')));
        assert.ok(indices.length/3<=triangleBudget[tree]);
        assert.ok(data.equals(build(tree,data)),'Повторная сборка должна давать тот же файл');
    });
}
