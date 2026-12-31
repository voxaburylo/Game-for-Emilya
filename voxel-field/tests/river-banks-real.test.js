'use strict';
// Берега реки: коряги и камни у воды (nature-props.js), галька и край травы (river.js), сваи (fishing-piers.js).
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {load,WALK}=require('../tools/harness');
const THREE0=require('../walk/three.min.js');

function shore(mobile=false){
    const {ctx,field,world,riverLevel}=load();
    world.frontier=field;
    for(const f of ['cottage-garden.js','fishing-piers.js','nature-props.js'])
        vm.runInContext(fs.readFileSync(path.join(WALK,f),'utf8'),ctx);
    vm.runInContext('this.NATURE_PROPS=NATURE_PROPS;this.fishingPierSpots=fishingPierSpots;',ctx);
    const THREE=Object.assign(Object.create(THREE0),{GLTFLoader:class{load(url,ok){
        const root=new THREE0.Group();
        for(const name of Object.keys(ctx.NATURE_PROPS)){
            const m=new THREE0.Mesh(new THREE0.BoxGeometry(1,.5,.4).translate(0,.25,0),new THREE0.MeshStandardMaterial());
            m.name=name;root.add(m);
        }
        ok({scene:root});
    }}});
    const beds=new Set(),key=(x,z)=>Math.round(x)+','+Math.round(z);
    const earth={revision:0,terrainRevision:0,wildRevision:0,felled:new Set(),scraped:new Set(),
        foundationAt:()=>false,bedAt:(x,z)=>beds.has(key(x,z)),landscapeAt:()=>false};
    const ground=(x,z)=>ctx.surveyHeight(world,x,z);
    // allow=0: обычная трава и лесные вещи выключены, видно только то, что лежит на берегу.
    const props=ctx.createNatureProps(THREE,{scene:new THREE0.Scene(),mobile,ground,allow:()=>0,field,earth,world});
    const items=()=>{
        const m=new THREE0.Matrix4(),p=new THREE0.Vector3(),out=[];
        for(const [name,mesh] of props.pools)for(let i=0;i<mesh.count;i++){
            mesh.getMatrixAt(i,m);p.setFromMatrixPosition(m);out.push({name,x:p.x,y:p.y,z:p.z});
        }
        return out;
    };
    return {ctx,field,earth,beds,key,ground,props,items,riverLevel};
}

test('Коряги и камни лежат на сухом песке у воды и не загораживают мостки, мосты и место появления',()=>{
    const s=shore();let seen=0;
    for(let z=25;z<=125;z+=20)for(const x of [-8,12]){
        s.props.update(x,z);
        for(const p of s.items()){
            if(p.name==='willow'||p.name==='sprays')continue;
            seen++;
            const h=s.ground(p.x,p.z)-s.riverLevel;
            assert.ok(h>=.05&&h<=1.71,p.name+' '+h);
            assert.ok(Math.hypot(p.x+4,p.z-36)>=4,'место появления');
            assert.ok(!s.ctx.fishingPierSpots.some(q=>Math.abs(p.z-q.z)<4&&(p.x-3)*q.side>0),'проход к мосткам');
            assert.equal(s.ctx.bridgeKeep(p.x,p.z),0);
            assert.ok(s.field.trailDistance(p.x,p.z)>=2.6);
        }
    }
    assert.ok(seen>5,'вещей '+seen);
});

test('Вещи на берегу лежат на том же месте после прогулки и уступают грядке',()=>{
    const s=shore(true);let at=null;
    for(let z=30;z<=120&&!at;z+=10)for(const x of [-8,12]){s.props.update(x,z);if(s.items().length){at=[x,z];break;}}
    assert.ok(at);
    const saved=JSON.stringify(s.items()),first=s.items()[0];
    s.props.update(400,-300);s.props.update(...at);
    assert.equal(JSON.stringify(s.items()),saved);
    s.beds.add(s.key(first.x,first.z));s.earth.revision++;
    s.props.update(...at);
    assert.ok(!s.items().some(p=>p.name===first.name&&p.x===first.x&&p.z===first.z));
});

test('Мокрый низ свай красится один раз и не теряет прежнюю настройку материала',()=>{
    const ctx=vm.createContext({riverLevel:4.38});
    vm.runInContext(fs.readFileSync(path.join(WALK,'fishing-piers.js'),'utf8'),ctx);
    let before=0;
    const material=new THREE0.MeshStandardMaterial();
    material.onBeforeCompile=()=>{before++;};
    ctx.wetPosts(material);const own=material.onBeforeCompile;ctx.wetPosts(material);
    assert.equal(material.onBeforeCompile,own);
    const shader={vertexShader:'#include <begin_vertex>',fragmentShader:'#include <color_fragment>',uniforms:{}};
    material.onBeforeCompile(shader);
    assert.equal(before,1);
    assert.match(shader.fragmentShader,/slime/);
    assert.match(shader.vertexShader,/pierWorld=/);
});
