'use strict';
// Гараж (walk/garage.js): мебель регистрируется, у подъёмника твёрдые только стойки.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm'),fs=require('node:fs');
const ctx=vm.createContext({furnitureKinds:{wallBack:[],tabletop:[],ceiling:[]},furnitureSpecial:{}});
ctx.globalThis=ctx;
vm.runInContext(fs.readFileSync(__dirname+'/../walk/garage.js','utf8'),ctx);
const catalog=JSON.parse(fs.readFileSync(__dirname+'/../walk/furniture/catalog.json','utf8'));

test('Каждая вещь гаража есть в каталоге, с ценой, картинкой и моделью',()=>{
    const garage=catalog.filter(c=>c.cat==='Гараж');
    assert.ok(garage.length>=15);
    for(const it of garage){
        assert.ok(ctx.furnitureSpecial[it.id]>0,it.id);
        assert.ok(fs.existsSync(__dirname+'/../walk/furniture/thumbs/'+it.id+'.jpg'),it.id);
        assert.ok(it.id==='car_lift'||fs.existsSync(__dirname+`/../walk/furniture/${it.id}/${it.id}.gltf`),it.id);
    }
    assert.ok(ctx.furnitureKinds.wallBack.includes('worn_metal_rack'));
    assert.ok(ctx.furnitureKinds.tabletop.includes('metal_tool_chest'));
});

test('Подъёмник: машина проезжает между стойками',()=>{
    const out=[];
    assert.equal(ctx.carLiftSolids({id:'tool_cart',x:0,z:0},out),false);
    assert.ok(ctx.carLiftSolids({id:'car_lift',x:10,z:5,rot:0},out));
    assert.equal(out.length,2);
    const gap=Math.abs(out[0].x-out[1].x)-out[0].hw-out[1].hw;
    assert.ok(gap>2.6,'между стойками '+gap+' м');   // самая широкая машина (внедорожник) 2,24 м
    for(const o of out)assert.equal(o.z,5);
});
