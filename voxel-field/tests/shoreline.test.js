'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const {load,WALK}=require('../tools/harness');
const THREE=require('../walk/three.min.js');

function shore(){
    const {ctx,field,world,riverLevel}=load();
    world.frontier=field;
    for(const file of ['cottage-garden.js','fishing-piers.js'])
        vm.runInContext(fs.readFileSync(path.join(WALK,file),'utf8'),ctx);
    const beds=new Set(),chunks=new Map(),landscape=new Map();
    const key=(x,z)=>Math.round(x)+','+Math.round(z);
    const earth={revision:0,wildRevision:0,scraped:new Set(),landscape,
        landscapeAt:(x,z)=>landscape.get(key(x,z)),bedAt:(x,z)=>beds.has(key(x,z))};
    const ground=(x,z)=>ctx.surveyHeight(world,x,z);
    const patches=()=>ctx.bankPlantPatch(world,earth,ground,chunks);
    const near=patches();
    return {ctx,field,earth,beds,chunks,ground,near,patches,riverLevel,key};
}
function habitats(plants){
    const counts={};
    for(const p of plants)counts[p.variant]=(counts[p.variant]||0)+1;
    for(const type of ['lily','iris','loosestrife','shingle','cattail','sedge'])
        assert.ok(counts[type]>=2,type+' '+JSON.stringify(counts));
}
test('На знакомом берегу чередуются цветы, кувшинки, галечные плёсы и заросли',()=>{
    const {ctx,near,ground,riverLevel,patches}=shore();
    const bank=near(-4,42,29);
    habitats(bank);
    const piers=vm.runInContext('fishingPierSpots',ctx);
    for(const p of bank){
        const h=ground(p.x,p.z)-riverLevel;
        if(p.kind==='lily')assert.ok(h<-.23&&h>=-1.05);
        if(p.variant==='iris'||p.variant==='loosestrife')assert.ok(h>=-.13&&h<.46);
        if(p.kind==='tuft')continue;
        assert.ok(Math.hypot(p.x+4,p.z-36)>=1.65);
        assert.ok(!piers.some(q=>(p.x-3)*q.side>0&&Math.abs(p.z-q.z)<2.4));
    }
    const snapshot=JSON.stringify(bank);
    near(35,91,29);
    assert.equal(JSON.stringify(near(-4,42,29)),snapshot);
    assert.equal(JSON.stringify(patches()(-4,42,29)),snapshot);
});
test('Садовые посадки имеют приоритет, клумба и раскопки убирают дикий декор',()=>{
    const {near,earth,beds,key}=shore();
    const bank=near(-4,42,29);
    for(const variant of ['lily','iris','loosestrife','shingle']){
        const p=bank.find(p=>p.variant===variant);
        assert.ok(p,variant);
        const k=key(p.x,p.z);
        for(const set of [beds,earth.scraped]){
            set.add(k);earth.revision++;
            assert.ok(!near(-4,42,29).includes(p));
            set.delete(k);earth.revision++;
            assert.ok(near(-4,42,29).includes(p));
        }
        earth.landscape.set(k,{x:p.x,z:p.z,flowers:'cattail'});earth.revision++;
        const here=near(-4,42,29).filter(q=>q.x===p.x&&q.z===p.z);
        assert.equal(here.length,1);
        assert.ok(here[0].planted&&here[0].variant==='cattail');
    }
});
test('За долиной оформление подгружается вместе с берегом и не остаётся после выгрузки',()=>{
    const {near,chunks,field,ground,riverLevel}=shore();
    const seen=[];
    for(let cz=5;cz<10;cz++){
        const c=field.chunk(0,cz);
        c.water=true;chunks.set(cz,c);
        const z=c.z+16,plants=near(4,z,29);
        seen.push(...plants);
        assert.ok(plants.length<=240);
        for(const p of plants){
            assert.ok(!field.home(p.x,p.z));
            if(p.kind==='lily')assert.ok(ground(p.x,p.z)<riverLevel-.23);
        }
        chunks.clear();
        assert.equal(near(4,z,29).length,0);
    }
    habitats(seen);
});
for(const mobile of [true,false])test('Геометрия берега без загрузки моделей, '+(mobile?'телефон':'ПК'),()=>{
    const {ctx,earth,ground,near,riverLevel}=shore();
    Object.assign(ctx,{matchMedia:()=>({matches:mobile}),fieldWind:{material:m=>m},
        fetch:()=>Promise.reject(new Error('Офлайн'))});
    const scene=new THREE.Scene(),clock={value:1};
    const show=ctx.createBankFoliage(THREE,scene,near,new THREE.MeshBasicMaterial(),ground,earth,clock);
    show(-4,42);
    const patches=near(-4,42,29);
    const matrix=new THREE.Matrix4();
    const snapshot=[];
    for(const type of ['lily','waterBloom','iris','loosestrife']){
        const mesh=scene.getObjectByName('bank-'+type);
        const group=patches.filter(p=>type==='waterBloom'?p.kind==='lily'&&p.seed<.58:p.variant===type);
        assert.ok(mesh.visible&&mesh.count===group.length, type);
        assert.ok(mesh.geometry.index.count/3<900);
        for(const attr of Object.values(mesh.geometry.attributes))assert.ok(attr.array.every(Number.isFinite));
        for(const [i,p] of group.entries()){
            mesh.getMatrixAt(i,matrix);
            const pos=new THREE.Vector3().setFromMatrixPosition(matrix);
            assert.ok(Math.abs(pos.y-(p.kind==='lily'?riverLevel+.025:ground(pos.x,pos.z)))<1e-5);
            assert.ok(matrix.determinant()>0);
        }
        snapshot.push([mesh,mesh.instanceMatrix.version]);
    }
    const water=scene.getObjectByName('bank-lily'),shader={vertexShader:'#include <begin_vertex>',uniforms:{}};
    water.material.onBeforeCompile(shader);
    assert.equal(shader.uniforms.bankTime,clock);
    assert.match(shader.vertexShader,/riverSwell\(padXZ,bankTime\)/);
    clock.value+=.5;
    show(-4,42);
    for(const [mesh,version] of snapshot)assert.equal(mesh.instanceMatrix.version,version);
    show(800,800);
    assert.ok(snapshot.every(([mesh])=>!mesh.visible&&mesh.count===0));
    show(-4,42);
    assert.ok(snapshot.every(([mesh])=>mesh.visible&&mesh.count>0));
});
