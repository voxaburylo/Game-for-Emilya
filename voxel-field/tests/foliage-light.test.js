'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {WALK}=require('../tools/harness');
const THREE=require('../walk/three.min.js');
const ctx=vm.createContext({THREE,Math,performance});
for(const file of ['garden-plants.js','cottage-garden.js','grass-blades.js','ground-scatter.js','garden-light.js','contact-shade.js','sky-light.js']){
    vm.runInContext(fs.readFileSync(path.join(WALK,file),'utf8'),ctx,{filename:file});
}
test('Порыв идёт вдоль местного ветра, не зависит от частоты кадров и затихает в штиль',()=>{
    const air=vm.runInContext('fieldWind',ctx),shader={uniforms:{},vertexShader:''};
    air.shaderAir(shader);
    for(const t of [0,44,66]){
        air.update(t);
        const [dx,dz]=shader.uniforms.fieldAir.value,p=air.at(2,-5);
        assert.ok(Math.hypot(p.x,p.z)>0);
        air.update(t+1);
        const q=air.at(2+dx*3.2,-5+dz*3.2);
        assert.ok(Math.hypot(q.x-p.x,q.z-p.z)<1e-5);
    }
    air.update(110);
    const calm=air.at(4,5);
    assert.equal(Math.hypot(calm.x,calm.z),0);
    air.update(114);assert.deepEqual(air.at(4,5),calm);
    air.update(0);for(let frame=1;frame<=53*30;frame++)air.update(frame/30);
    const p=air.at(-20,10);
    air.update(0);air.update(53);
    assert.deepEqual(air.at(-20,10),p);
    air.update(66-1e-5);const before=air.at(-8,4);air.update(66);
    const after=air.at(-8,4);
    assert.ok(Math.hypot(before.x-after.x,before.z-after.z)<.0001);
});

test('Рогоз на дальнем плане сохраняет высоту и заглублённый корень при меньшем числе граней',()=>{
    const near=ctx.bankGeometry(THREE,true),far=ctx.bankGeometry(THREE,true,true);
    for(const g of [near,far]){
        g.computeBoundingBox();
        assert.ok(g.boundingBox.min.y<-.09);
        assert.ok(g.boundingBox.max.y>1.4);
        assert.ok(g.index.array.every(i=>i<g.attributes.position.count));
    }
    assert.equal(near.boundingBox.max.y,far.boundingBox.max.y);
    assert.ok(far.index.count<near.index.count/3);
});

test('При переходе в Eco остаются те же корни, свободны клетки фундамента и колея',()=>{
    for(const mobile of [true,false]){
        function roots(light){
            const opts={mobile,light,scene:new THREE.Scene(),walker:{value:new THREE.Vector3()},
                ground:()=>0,allow:(x,z)=>Math.round(x)===-1&&Math.round(z)===1?0:1,
                pressed:(x,z)=>Math.abs(x-1)<.12,budgetMs:Infinity};
            const blades=ctx.createGrassBlades(THREE,opts);
            blades.update(0,0);
            const result=new Set(),matrix=new THREE.Matrix4();
            for(let i=0;i<blades.mesh.count;i++){
                blades.mesh.getMatrixAt(i,matrix);
                const [x,,z]=matrix.elements.slice(12);
                assert.ok(Math.round(x)!==-1||Math.round(z)!==1);
                assert.ok(Math.abs(x-1)>=.12);
                result.add(x+','+z);
            }
            return result;
        }
        const regular=roots(false),eco=roots(true);
        assert.ok(eco.size>100&&eco.size<regular.size);
        for(const key of eco)assert.ok(regular.has(key));
    }
});

test('Камни под мебелью убираются только в затронутых квадратах, включая перенос и продажу',()=>{
    const index=ctx.scatterFurniture(),tiles=new Map([['0,0',true],['3,0',true],['6,2',true]]);
    const bed={x:1,y:5,z:1,rot:0,size:{x:1,z:2}};
    const sample=(x,z,y=5)=>index.mask(Math.floor(x/2)+','+Math.floor(z/2),()=>'earth')(x,z,y);
    assert.ok(index.sync([bed],tiles));
    assert.equal(sample(1,.12),null);assert.equal(sample(.12,1),'earth');
    assert.equal(sample(1,1,3),'earth');
    assert.deepEqual([...tiles.keys()],['3,0','6,2']);
    tiles.set('0,0',true);assert.equal(index.sync([bed],tiles),false);
    bed.x=7;bed.rot=Math.PI/2;
    assert.ok(index.sync([bed],tiles));
    assert.deepEqual([...tiles.keys()],['6,2']);
    assert.equal(sample(1,.12),'earth');assert.equal(sample(6.12,1),null);
    index.sync([],tiles);assert.equal(sample(6.12,1),'earth');
    bed.x=100;
    index.sync([bed],tiles);assert.equal(sample(100,1),'earth');
    index.sync([bed],tiles,99,0);assert.equal(sample(100,1),null);
});

test('После выгрузки и повторной загрузки леса на месте исчезает и восстанавливается тень',()=>{
    const world={x:0,z:0,plants:[],frontier:{size:32}};
    const light=ctx.createGardenLight(THREE,new THREE.Scene(),world,()=>0,new THREE.DirectionalLight());
    const chunk={x:0,z:0,near:true,heights:new Float32Array(33*33),
        props:[{x:6,z:4,type:'forest_oak',turn:0,scale:1}]};
    const shader={...THREE.ShaderLib.lambert,uniforms:{}};
    light.shadeTerrain(shader);
    const map=shader.uniforms.gardenShade.value;
    light.focus(0,0,[chunk]);
    const data=map.image.data.slice();assert.ok(data.some(Boolean));
    light.focus(0,0,[]);assert.ok(!map.image.data.some(Boolean));
    light.focus(0,0,[chunk]);assert.deepEqual(map.image.data,data);
    assert.match(shader.fragmentShader,/bakedSun\*=smoothstep\(\.70,\.97/);
});

test('Уличный настил не включает свет соседнего дома, после сноса нет остаточной тени',()=>{
    const scene=new THREE.Scene(),earth={revision:1,landscape:new Map(),walls:new Map()};
    for(let x=-4;x<=4;x++)for(let z=-4;z<=4;z++)earth.landscape.set(x+','+z,{type:'foundation',x,z,deck:1});
    earth.landscape.set('7,0',{type:'foundation',x:7,z:0,deck:1});
    earth.foundationAt=(x,z)=>earth.landscape.get(x+','+z);
    earth.walls.set('x:0,-4',{x:0,z:-4,axis:'x',deck:1});
    const light=ctx.createSkyLight(THREE,scene,{}, {earth});
    light.update(2,{x:0,z:0});assert.ok(light.lamp.intensity>0&&light.lamp.intensity<=9);
    light.update(2,{x:7,z:0});assert.equal(light.lamp.intensity,0);
    const mesh=new THREE.Mesh(new THREE.BoxGeometry(),new THREE.MeshLambertMaterial());
    mesh.name='foundation-floor';scene.add(mesh);
    const contact=ctx.createContactShade(THREE,scene,{},{earth});
    contact.update(1);
    const shader={...THREE.ShaderLib.lambert,uniforms:{}};
    mesh.material.onBeforeCompile(shader);
    const texture=shader.uniforms.contactMap.value;
    assert.ok(texture.image.data.some(Boolean));
    earth.landscape.clear();earth.walls.clear();earth.revision++;
    contact.update(.1);assert.ok(!texture.image.data.some(Boolean));
});

test('Обратные стороны луговой травы получают свет без нового семплера',()=>{
    const fake={...THREE,TextureLoader:class{load(){return new THREE.Texture();}}};
    const scene=new THREE.Scene();
    ctx.createGardenPlants(fake,scene,{x:0,z:0,width:3,depth:3},()=>0,{});
    const grass=scene.children.find(m=>m.material.customProgramCacheKey()==='meadow-blades-2');
    const n=grass.geometry.attributes.normal;
    assert.ok(grass.userData.skipSunCast&&grass.receiveShadow);
    for(let i=0;i<n.count;i++)assert.ok(n.getY(i)>.8);
    const shader={...THREE.ShaderLib.lambert,uniforms:{}};
    grass.material.onBeforeCompile(shader);
    assert.match(shader.fragmentShader,/normal\*=faceDirection/);
    assert.ok(!Object.values(shader.uniforms).some(u=>u.value?.isTexture));
});
