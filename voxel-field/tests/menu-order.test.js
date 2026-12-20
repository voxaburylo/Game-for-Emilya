'use strict';
// C2: внутри группы мебели — сначала то, на что хватает монет, потом от дешёвых к дорогим.
const {test}=require('node:test'),assert=require('node:assert/strict');
const {menuOrder}=require('../walk/menu-order.js');
const fs=require('node:fs'),path=require('node:path');
const items=[{id:'bed',p:120},{id:'lamp',p:30},{id:'sofa',p:80},{id:'stool',p:15},{id:'clock',p:110,order:2},{id:'heater',p:110,order:1}];
const price=it=>it.p,ids=l=>l.map(x=>x.id);

test('При 3000 ₵ всё доступно — от дешёвых к дорогим, при равной цене по order',()=>{
    assert.deepEqual(ids(menuOrder(items,price,3000)),['stool','lamp','sofa','heater','clock','bed']);
});
test('При 30 ₵ сначала то, на что хватает, потом остальное по цене',()=>{
    assert.deepEqual(ids(menuOrder(items,price,30)),['stool','lamp','sofa','heater','clock','bed']);
    assert.deepEqual(ids(menuOrder(items,price,20)),['stool','lamp','sofa','heater','clock','bed']);
});
test('Доступное всегда раньше недоступного, даже если монет мало',()=>{
    const l=menuOrder([{id:'a',p:50},{id:'b',p:10},{id:'c',p:40}],price,45);
    assert.deepEqual(ids(l),['b','c','a']);
});
test('Без данных о монетах — просто от дешёвых к дорогим',()=>{
    assert.deepEqual(ids(menuOrder(items,price,undefined)),['stool','lamp','sofa','heater','clock','bed']);
});
test('Меню мебели правда ставит вещи этим порядком',()=>{
    const src=fs.readFileSync(path.join(__dirname,'..','walk','build-menu.js'),'utf8');
    assert.match(src,/menuOrder\(/);
    const html=fs.readFileSync(path.join(__dirname,'..','walk','index.html'),'utf8');
    assert.ok(html.indexOf('menu-order.js')>0&&html.indexOf('menu-order.js')<html.indexOf('build-menu.js'),'menu-order.js подключён до build-menu.js');
});
