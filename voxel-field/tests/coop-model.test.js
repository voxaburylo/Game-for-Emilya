'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm'),fs=require('node:fs');
const {context:c,THREE:T,noop}=require('../tools/actor-harness');
const source=name=>fs.readFileSync(require.resolve('../walk/'+name+'.js'),'utf8');
Object.assign(c,{performance,atob,setInterval:noop,setTimeout:noop,wallKey:(x,z,axis)=>axis+':'+x+','+z,Image:class{},window:c});
const pen=new Proxy({},{get:()=>noop,set:()=>true});
c.document.querySelector=()=>null;
c.document.createElement=()=>({style:{},dataset:{},getContext:()=>pen,setAttribute:noop,addEventListener:noop});
for(const file of ['fence-rustic','farm'])vm.runInContext(source(file),c,{filename:file});

function farmWith(coops){
    c.localStorage={getItem:()=>JSON.stringify({coops,fences:[],hens:[]}),setItem:noop};
    const earth={terrainRevision:1,revision:1,walls:new Map(),family:{harvest:{}},touch:()=>true},scene=new T.Scene();
    return {scene,farm:c.createFarm(T,scene,{earth,ground:()=>0,message:noop})};
}
const wood=o=>{const list=[];o.traverse(m=>{if(m.isMesh&&m.geometry.type!=='SphereGeometry')list.push(m);});return list;};

test('the coop stays light: three meshes, few triangles, only wood pictures the game already has',()=>{
    const {farm}=farmWith([]),model=farm.props.coop(),meshes=wood(model);
    assert.ok(meshes.length<=3,'draw calls '+meshes.length);
    const triangles=meshes.reduce((n,m)=>n+m.geometry.attributes.position.count/3,0);
    assert.ok(triangles>2000&&triangles<=5000,'triangles '+triangles);
    for(const m of meshes)for(const name of ['position','normal','uv','color']){
        const a=m.geometry.attributes[name];
        assert.equal(a.count,m.geometry.attributes.position.count,name);
        assert.ok(a.array.every(Number.isFinite),name);
    }
    const urls=[...source('farm').matchAll(/'(decor\/[\w-]+\.jpg)'/g)].map(m=>m[1]);
    assert.deepEqual([...new Set(urls)].sort(),['decor/brown_planks_05.jpg','decor/dark_wooden_planks.jpg','decor/oak_wood_planks.jpg']);
});

test('the new coop fits the place of the old one, so bought coops do not touch their neighbours',()=>{
    const {farm}=farmWith([]),box=new T.Box3().setFromObject(farm.props.coop());
    // collision box in farm.js: X −1.25…0.95, the roof and the ladder hang over it a little
    assert.ok(box.min.x>-1.4&&box.max.x<1.12,'x '+box.min.x+' '+box.max.x);
    assert.ok(box.min.z>-.9&&box.max.z<1.6,'z '+box.min.z+' '+box.max.z);
    assert.ok(box.max.y<2.2&&box.min.y<-.55,'y '+box.min.y+' '+box.max.y);
    assert.ok(box.max.z>1.4,'the ladder still looks to +Z');
});

test('several coops from a save share one geometry',()=>{
    const {farm,scene}=farmWith([{x:0,z:0,yaw:1},{x:6,z:0,yaw:0}]);
    return farm.ready.then(()=>{
        const groups=[];scene.traverse(o=>{if(o.userData.coop>=0)groups.push(o);});
        assert.equal(groups.length,2);
        const [a,b]=groups.map(wood);
        assert.ok(a.length&&a.length===b.length);
        a.forEach((m,i)=>{assert.equal(m.geometry,b[i].geometry);assert.equal(m.material,b[i].material);});
    });
});
