'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {context,THREE}=require('../tools/actor-harness');

for(const id of ['resident','lina','mark','ilya']){
    test('Крупный план без разрывов на границах UV — '+id,async()=>{
        const {scene}=await new THREE.GLTFLoader().loadAsync('models/'+id+'.glb');
        let skin;
        scene.traverse(m=>{
            const uv=m.geometry?.attributes.uv;
            if(m.isSkinnedMesh&&uv.getX(0)<.5&&uv.getY(0)<.5)skin=m;
        });
        const g=skin.geometry,{position:p,uv}=g.attributes;
        const original=p.count,baseIndexCount=g.index.count;
        let lid=0,min=Infinity;
        for(let i=0;i<original;i++){
            const d=(uv.getX(i)*2048-854)**2+(uv.getY(i)*2048-496)**2;
            if(d<min){min=d;lid=i;}
        }
        const y=p.getY(lid),z=p.getZ(lid),s=Math.abs(p.getX(lid))/.0283;
        context.refineResident(scene,id);
        const camera=new THREE.OrthographicCamera(-1,1,1,-1);
        skin.onBeforeRender({domElement:{height:720}},scene,camera);
        const {start,count}=g.drawRange;
        assert.ok(start>0);
        assert.ok(count>baseIndexCount);
        for(const a of Object.values(g.attributes))assert.equal(a.count,p.count);
        const distant=new THREE.PerspectiveCamera(52,1,.1,150);
        distant.position.z=25;distant.updateMatrixWorld();
        skin.onBeforeRender({domElement:{height:720}},scene,distant);
        assert.deepEqual({...g.drawRange},{start:0,count:baseIndexCount});
        skin.onBeforeRender({domElement:{height:720}},scene,camera);
        assert.equal(g.drawRange.count,count);
        // Match physical vertices at a resolution of ten micrometres.
        // Different UV coordinates can be associated with a single point.
        const point=i=>[p.getX(i),p.getY(i),p.getZ(i)].map(v=>Math.round(v*1e5)).join(',');
        const edges=new Set(),idx=g.index.array;
        for(let i=start;i<start+count;i+=3){
            const a=idx[i],b=idx[i+1],c=idx[i+2];
            if([a,b,c].some(k=>p.getY(k)<y-.15*s))continue;
            for(const [u,v] of [[a,b],[b,c],[c,a]]){
                const key=[point(u),point(v)].sort().join(' ');
                if(!edges.delete(key))edges.add(key);
            }
        }
        const onFace=point=>{
            const [u,v,w]=point.split(',').map(t=>Number(t)*1e-5);
            return Math.abs(u)<.075*s&&v>y-.113*s&&w>z-.071*s;
        };
        const gaps=[...edges].filter(key=>key.split(' ').every(onFace));
        assert.deepEqual(gaps,[]);
        const scalp=i=>p.getY(i)>y+.03*s&&p.getZ(i)<z-.08*s;
        assert.ok(Array.from({length:p.count-original},(_,i)=>i+original).some(scalp));
    });
}
