'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path'),fs=require('node:fs'),vm=require('node:vm');
const THREE=require('../walk/three.min.js');
const source=name=>fs.readFileSync(path.join(__dirname,'../walk',name),'utf8');
function plot(){
    const ctx=vm.createContext({navigator:{deviceMemory:4}});
    for(const file of ['earth.js','turned-soil.js','crop-shapes.js','garden-plants.js'])vm.runInContext(source(file),ctx);
    const models=new THREE.Scene();
    const beds=new Map();
    const earth={beds,revision:0,growth:b=>b.age};
    const localThree={...THREE,TextureLoader:class{load(){return new THREE.Texture();}}};
    const plants=ctx.createGardenPlants(localThree,models,{width:0,height:0,x:0,z:0},(x,z)=>x*.23-z*.09,earth);
    function add(x,z,age=1,crop='raspberry'){
        beds.set([x,z].join(','),{x,z,crop,age,covered:Date.now()-10000});
    }
    function draw(x=0){
        earth.revision++;
        plants.update(x,0,1,null);
        return models.children.filter(m=>m.isInstancedMesh&&m.count&&m.visible);
    }
    return {add,draw,beds};
}

test('Малина рядом с игроком объёмная, спелые ягоды исчезают после сбора, побеги остаются',()=>{
    const p=plot();p.add(0,0);
    for(const age of [1,0,.35,.70,1]){
        p.beds.get('0,0').age=age;
        const list=p.draw();assert.equal(list.length,1);
        const g=list[0].geometry;
        const {position:v,normal:n,color:c}=g.attributes;
        assert.ok(c,'На месте куста плоская картинка');
        assert.ok(g.index.count/3<=2600);
        g.computeBoundingBox();
        const span=g.boundingBox.getSize(new THREE.Vector3());
        assert.ok(span.x>.55&&span.z>.55&&span.y>.74);
        assert.ok(g.boundingBox.min.y<=.001);
        let fruit=0;
        for(let i=0;i<c.count;i++){
            assert.ok(Math.abs(Math.hypot(n.getX(i),n.getY(i),n.getZ(i))-1)<1e-4);
            if(c.getX(i)>.44&&c.getY(i)<.09)fruit++;
        }
        assert.equal(fruit>0,age===1);
    }
});

test('Ряды малины делят геометрию, дальние посадки переходят на лёгкую модель без дублей',()=>{
    const p=plot();
    for(let x=-4;x<4;x++)for(let z=-3;z<3;z++)p.add(x,z);
    const nearby=p.draw();
    const total=meshes=>meshes.reduce((n,m)=>n+m.count,0);
    assert.equal(total(nearby),48);
    const faces=m=>m.geometry.index.count/3;
    assert.equal(nearby.length,2);
    const detailed=[nearby.sort((a,b)=>faces(b)-faces(a))[0]];
    assert.ok(total(detailed)>0&&total(detailed)<=16);
    const far=p.draw(22);
    assert.equal(far.length,1);assert.equal(far[0].count,48);
    assert.equal(far[0],nearby[1]);assert.ok(faces(far[0])<faces(nearby[0])*.65);
    assert.equal(total(p.draw(0)),48);
    p.beds.clear();assert.equal(total(p.draw()),0);
});

test('Кнопка сбора, рука, карта и инвентарь запрашивают одну новую картинку малины',()=>{
    const ctx=vm.createContext({});
    vm.runInContext(source('garden-plants.js'),ctx);
    const url=ctx.harvestImage('raspberry');
    assert.match(url,/^models\/harvest-raspberry\.png\?v=.+/);
    assert.equal(ctx.harvestImage('carrot'),'models/harvest-carrot.png');
    assert.ok(source('../ui/interface.css').includes('../walk/'+url));
    for(const f of ['life-hud.js','garden-plants.js','walk.js'])assert.ok(source(f).includes('harvestImage('));
});

test('Ветер гнёт побеги, но проход через центр куста не подбрасывает ягоды',()=>{
    const p=plot();p.add(0,0);
    const [canes]=p.draw();
    const shader={vertexShader:'#include <begin_vertex>',fragmentShader:'',uniforms:{}};
    canes.material.onBeforeCompile(shader);
    assert.match(shader.vertexShader,/wind=airAt/);
    assert.doesNotMatch(shader.vertexShader,/away=.*fieldWalker/);
    assert.notEqual(canes.material.customProgramCacheKey(),'garden-crops');
    assert.equal(p.draw(11.2)[0],canes);
    assert.notEqual(p.draw(13)[0],canes);
    assert.equal(p.draw(10)[0],canes);
});
