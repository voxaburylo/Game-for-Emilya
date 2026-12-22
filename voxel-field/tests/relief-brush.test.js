'use strict';
// Рельеф из режима разработчика (кисти «Гора», «Яма», «Река»): хранится в городе,
// меняет землю за долиной, не трогает участки и переживает сохранение.
// Запуск: node voxel-field/tests/relief-brush.test.js
const test=require('node:test'),assert=require('node:assert');
const {load}=require('../tools/harness');
const {field,plan,riverLevel}=load();

test('Рельеф кистью поднимает землю за долиной и сохраняется в городе',()=>{
    const x=-150.5,z=150.5,before=field.height(x,z),k=plan.reliefKey(x,z);
    plan.setRelief(k,6);field.forget(x-2,z-2,x+2,z+2);plan.storeRelief();
    assert.ok(Math.abs(field.height(x,z)-before-6)<.05,'гора выросла на 6 м');
    const saved=JSON.parse(JSON.stringify(plan.layout));
    assert.deepStrictEqual(saved.relief,[k,600]);
    // Как у другого игрока: город пришёл с сервера.
    plan.setLayout({v:1,items:[],plants:[]});field.forget(x-2,z-2,x+2,z+2);
    assert.ok(Math.abs(field.height(x,z)-before)<.05,'без рельефа земля прежняя');
    let fired=0;plan.onRelief(()=>fired++);
    plan.setLayout(saved);
    assert.strictEqual(fired,1,'игра узнаёт о новом рельефе');
    assert.ok(Math.abs(field.height(x,z)-before-6)<.05,'рельеф с сервера на месте');
    plan.setLayout(plan.layout);assert.strictEqual(fired,1,'тот же рельеф не перестраивает землю');
});

test('Яма ниже уровня реки становится водой, участок дома не меняется',()=>{
    const x=-150.5,z=180.5,k=plan.reliefKey(x,z),cur=field.height(x,z);
    plan.setRelief(k,riverLevel-1-cur);field.forget(x-2,z-2,x+2,z+2);
    assert.ok(field.height(x,z)<riverLevel,'дно ниже воды');
    // Дом: вершины долины берутся из её собственной сетки.
    let home=null;for(let x=-60.5;x<60&&!home;x++)for(let z=-60.5;z<60;z++)if(field.home(x,z)){home=[x,z];break;}
    assert.ok(home,'нашлась точка долины');
    const h0=field.height(...home);plan.setRelief(plan.reliefKey(...home),10);field.forget(home[0]-2,home[1]-2,home[0]+2,home[1]+2);
    assert.strictEqual(field.height(...home),h0);
});

test('Упаковка рельефа: разности ключей, сантиметры, мусор отбрасывается',()=>{
    const L=plan.sanitize({v:1,items:[],plants:[],relief:[100,50,3,-20,'x',5]});
    assert.deepStrictEqual(JSON.parse(JSON.stringify(L.relief)),[100,50,3,-20]);
    assert.strictEqual(plan.sanitize({v:1,items:[]}).relief,undefined);
});
