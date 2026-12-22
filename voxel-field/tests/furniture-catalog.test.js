'use strict';
// Один общий список вещей (furniture/catalog.json): вид, комнаты и порядок записаны у самой вещи,
// и оба меню мебели (старая полка furniture.js и новое меню build-menu.js) берут их оттуда.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const walk=__dirname+'/../walk/';
const catalog=JSON.parse(fs.readFileSync(walk+'furniture/catalog.json','utf8'));
const furnSrc=fs.readFileSync(walk+'furniture.js','utf8');
const menuSrc=fs.readFileSync(walk+'build-menu.js','utf8');
const types=vm.runInNewContext(/const furnitureTypes=(\[[\s\S]*?\n\]);/.exec(furnSrc)[1]);
const build=['Двери','Окна','Шторы','Лестницы','Перила','Парковка'];
const furniture=catalog.filter(c=>!build.includes(c.cat));
// разделы нового меню мебели: всё, что зовётся через inRoom('…')
const sections=[...new Set([...menuSrc.matchAll(/inRoom\('([^']+)'\)/g)].map(m=>m[1]))];

test('Каждая вещь лежит хотя бы в одном разделе меню',()=>{
    assert.ok(furniture.length>=90,'вещей '+furniture.length);
    for(const it of furniture){
        assert.ok(Array.isArray(it.rooms)&&it.rooms.length,it.id+' без комнаты');
        for(const r of it.rooms)assert.ok(sections.includes(r),`${it.id}: нет раздела «${r}» в меню`);
    }
});

test('У каждой вещи есть вид из общего списка и свой порядок',()=>{
    const keys=types.map(t=>t.k),orders=new Set();
    for(const it of furniture){
        assert.ok(keys.includes(it.type),`${it.id}: вид «${it.type}»`);
        assert.ok(Number.isFinite(it.order),it.id+' без порядка');
        assert.ok(!orders.has(it.order),it.id+' — порядок повторяется');orders.add(it.order);
        assert.equal(it.group,undefined,it.id+': старое поле group');
    }
});

test('В «Столы» попадают только столы',()=>{
    for(const it of furniture.filter(c=>c.type==='Столы'))assert.match(it.name.toLowerCase(),/стол|стіл/,it.id+' '+it.name);
    const t=id=>catalog.find(c=>c.id===id).type;
    assert.equal(t('ClassicNightstand_01'),'Хранение');   // «прикроватная» раньше считалась кроватью
    assert.equal(t('bath_toilet'),'Сантехника');
    assert.equal(t('hall_coat_stand'),'Вешалки');
    assert.equal(t('old_tyre'),'Запчасти');
});

test('Люстра лежит в одном и том же месте в обоих меню',()=>{
    const lamp=catalog.find(c=>c.id==='Chandelier_01');  // меню мебели одно (A4), список комнат — в каталоге
    assert.deepEqual(lamp.rooms,['Гостиная','Свет']);
    // своих списков комнат и угадывания вида по названию больше нет — оба меню читают каталог
    assert.doesNotMatch(menuSrc,/extraRoom|typeOrder|\.group===/);
    assert.doesNotMatch(furnSrc,/const roomOf=|\/кроват\|кушетк\//);
    assert.match(menuSrc,/furnitureShop\?\.inSection/);
    // A4: старой полки мебели (эмодзи, «По комнатам / По типу») больше нет — одно меню на всё
    assert.doesNotMatch(furnSrc,/По комнатам|По типу|renderShelf|fs-items/);
});
