'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const load=f=>fs.readFileSync(path.join(__dirname,'../walk',f+'.js'),'utf8');
const ctx=vm.createContext({});
vm.runInContext(load('districts'),ctx);
vm.runInContext(load('world-map'),ctx);

test('Карта не рисует каталог и миниатюры поверх 3D-сцены',()=>{
    const src=load('districts');
    assert.doesNotMatch(src,/<aside>|toDataURL\(|dm-jobs|dm-list\b/);
    assert.ok(src.includes('openstreetmap.org/copyright'));
});
test('Фасад и крыша ведут к одному входу с учётом поворота. Внутрь здания не переносим',()=>{
    const T=require('../walk/three.min.js');
    const item={id:'west',x:6,z:5,r:Math.PI/2,w:12,d:8,h:7,t:'building'};
    const plan={buildings:[{item,h:7,name:'Кафе'}],dims:o=>o,layout:{items:[item],plants:[]},roads:[],live:{roads:[]}};
    const data=ctx.worldMapData({plan}),spot=data.places[0];
    const scene=ctx.mapStructures(T,data,()=>3);
    const targets=scene.children.flatMap(m=>m.userData.placeIds||[]).filter(k=>k===spot.id);
    assert.ok(targets.length>=3);
    const at=ctx.districtLanding(spot,()=>true);
    assert.ok(at.x>10&&at.x<12&&Math.abs(at.z-5)<1e-5);
    const alt=ctx.districtLanding(spot,(x,z)=>z<4&&x>10);
    assert.ok(alt.z<4&&alt.x>10);
    assert.equal(ctx.districtLanding(spot,()=>false),null);
});
test('Выбор свободной земли точный, по воде нет автоматического обхода',()=>{
    const p={x:3,z:-7};
    assert.equal(ctx.districtLanding(p,()=>true).z,-7);
    assert.equal(ctx.districtLanding(p,()=>false),null);
});
