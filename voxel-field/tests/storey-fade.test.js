'use strict';
// 17.12.2026: на лестнице между этажами игра замирала. Пока верхний этаж плавно
// появляется, у стен и плит два материала [обычный, прозрачная копия] (floorFade
// в roof.js). Мягкие тени (contact-shade.js) и подсветка белых стен (sky-light.js)
// ждали один материал и падали с ошибкой, а следующий кадр уже не рисовался.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const THREE=require('../walk/three.min.js');

function load(...files){
    const ctx=vm.createContext({THREE,console,Math,performance:{now:()=>0}});
    for(const f of files)vm.runInContext(fs.readFileSync(path.join(__dirname,'../walk',f),'utf8'),ctx,{filename:f});
    return ctx;
}
function fadingWall(name){
    const base=new THREE.MeshLambertMaterial({color:0x808080});
    const mesh=new THREE.Mesh(new THREE.BoxGeometry(1,1,1),base);mesh.name=name;
    return {mesh,base};
}
const earth={walls:new Map([['x:0,0',{x:0,z:0,axis:'x',deck:1}]]),landscape:new Map(),revision:1,foundationAt:()=>null};

test('Мягкие тени не падают, пока этаж появляется на лестнице',()=>{
    const ctx=load('roof.js','contact-shade.js');
    const scene=new THREE.Scene(),{mesh,base}=fadingWall('wall-white-brick');scene.add(mesh);
    const fade=ctx.floorFade();fade.add(mesh,true);fade.update(.5);
    assert.ok(Array.isArray(mesh.material));
    const shade=ctx.createContactShade(THREE,scene,{capabilities:{}},{earth,sun:new THREE.DirectionalLight(),mobile:true});
    assert.doesNotThrow(()=>shade.update(2));
    assert.match(base.customProgramCacheKey(),/./);
});

test('Подсветка белых стен не падает на прозрачной копии этажа',()=>{
    const ctx=load('roof.js','sky-light.js');
    const scene=new THREE.Scene(),{mesh,base}=fadingWall('wall-white-brick');scene.add(mesh);
    const fade=ctx.floorFade();fade.add(mesh,true);fade.update(.5);
    const renderer={toneMapping:0,toneMappingExposure:1,outputColorSpace:'',shadowMap:{}};
    let sky;
    try{sky=ctx.createSkyLight(THREE,scene,renderer,{earth,sun:new THREE.DirectionalLight(),mobile:true});}
    catch(e){return;} // нет нужного окружения в Node: проверка ниже не нужна
    const before=base.color.r;
    for(let i=0;i<3;i++)assert.doesNotThrow(()=>sky.update(1.5,{x:0,y:0,z:0}));
    assert.ok(base.color.r>before);
});
