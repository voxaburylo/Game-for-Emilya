"use strict";
// 31.12.2026: доработанная мебель дома. Размеры прежние (в сохранённых домах вещи стоят у стен
// и на вещах), металл не чёрный, вещь рисуется за несколько команд.
const test=require('node:test'),assert=require('node:assert'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const THREE=require('../walk/three.min.js'),walk=path.join(__dirname,'..','walk');
const ctx=vm.createContext({THREE,console,furnitureKinds:{wallBack:[],wallHang:[]},furnitureSpecial:{}});
for(const f of ['furniture-extra.js','furniture-rooms.js'])vm.runInContext(fs.readFileSync(path.join(walk,f),'utf8'),ctx,{filename:f});
const paint=(c,r=.45)=>new THREE.MeshStandardMaterial({color:c,roughness:r}),metal=c=>new THREE.MeshStandardMaterial({color:c,metalness:1});
const kit={paint,metal,wood:()=>new THREE.MeshStandardMaterial(),tex:()=>new THREE.MeshStandardMaterial()};
// Старые размеры (ширина, высота, глубина) — как стояли в домах до 31.12.
const was={fridge_retro:[.68,1.72,.7],kitchen_sink:[.92,1.19,.62],shower_cabin:[.95,2.05,.95],bath_basin:[.6,1.07,.48],bath_washer:[.6,.85,.62],bath_towel_rail:[.53,.8,.09]};
for(const [id,size] of Object.entries(was))test(id+': прежний размер, немного кусков, нет битых вершин',async()=>{
    const g=await ctx.furnitureBuilds[id](THREE,kit),s=new THREE.Box3().setFromObject(g).getSize(new THREE.Vector3());
    s.toArray().forEach((v,i)=>assert.ok(Math.abs(v-size[i])<.045,`${id} ось ${i}: ${v.toFixed(3)} вместо ${size[i]}`));
    let meshes=0,tris=0;g.traverse(o=>{if(!o.isMesh)return;meshes++;tris+=(o.geometry.index?.count??o.geometry.attributes.position.count)/3;
        for(const k of ['position','normal','uv'])assert.ok(o.geometry.attributes[k].array.every(Number.isFinite),id+' '+k);});
    assert.ok(meshes<=14,`${id}: ${meshes} кусков`);assert.ok(tris<7000,`${id}: ${tris} треугольников`);
});
test('Дверца холодильника по-прежнему открывается, у неё есть ручка',()=>{
    const g=ctx.furnitureBuilds.fridge_retro(THREE,kit),door=g.getObjectByName('cold-door');
    assert.ok(door.getObjectByName('cold-handle'));assert.ok(door.children.length>1);
    const shut=new THREE.Box3().setFromObject(door);door.rotation.y=-1.55;g.updateMatrixWorld(true);
    assert.ok(new THREE.Box3().setFromObject(door).max.z>shut.max.z+.4);
});
test('У мойки настоящая чаша: сверху видно дно глубоко под столешницей',()=>{
    const g=ctx.furnitureBuilds.kitchen_sink(THREE,kit);g.updateMatrixWorld(true);
    const hit=new THREE.Raycaster(new THREE.Vector3(.12,2,.08),new THREE.Vector3(0,-1,0)).intersectObject(g,true)[0];
    assert.ok(hit.point.y<.65,'дно на '+hit.point.y);
});
test('Металл получает отражение комнаты, дерево и стекло не трогаем, пачки мебели его узнают',()=>{
    const shine=ctx.homeShine,m=metal(0xffffff),wood=paint(0x886644),glass=new THREE.MeshStandardMaterial({metalness:.9,transparent:true});
    for(const x of [m,wood,glass])shine(x);
    assert.ok(shine.is(m)&&!shine.is(wood)&&!shine.is(glass));
    const sh={fragmentShader:THREE.ShaderLib.physical.fragmentShader};m.onBeforeCompile(sh);
    assert.match(sh.fragmentShader,/shineRay/);
    assert.match(THREE.ShaderChunk.lights_fragment_begin,/vec3 irradiance/);assert.match(THREE.ShaderChunk.lights_fragment_begin,/vec3 radiance/);
    assert.match(fs.readFileSync(path.join(walk,'furniture-batch.js'),'utf8'),/homeShine\?\.is\(m\)/);
    assert.match(fs.readFileSync(path.join(walk,'furniture.js'),'utf8'),/homeShine\?\.\(m\)/);
});
test('У моделей не из Poly Haven указаны авторы',()=>{
    const credits=fs.readFileSync(path.join(walk,'furniture/CREDITS.md'),'utf8');
    for(const f of ['extra/computer_desk.glb','extra/wall_hooks.glb','extra/bathtub.glb','hall_shoe_cabinet/hall_shoe_cabinet.glb']){
        assert.ok(fs.existsSync(path.join(walk,'furniture',f)));assert.ok(credits.includes(f),f);}
    assert.match(fs.readFileSync(path.join(walk,'..','sources.html'),'utf8'),/Amazon Berkeley Objects/);
});
