'use strict';
// Плитка-кнопка (ui/tile.js): четыре вида и замок по монетам.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const src=fs.readFileSync(path.join(__dirname,'../ui/tile.js'),'utf8');
const Tile=(()=>{const ctx=vm.createContext({});vm.runInContext(src,ctx);return ctx.Tile;})();

test('вид плитки: обычная, выбрана, не хватает, уже есть',()=>{
    assert.equal(Tile.state({price:50,coins:100}),'normal');
    assert.equal(Tile.state({price:50,coins:100,selected:true}),'selected');
    assert.equal(Tile.state({price:150,coins:100}),'locked');
    assert.equal(Tile.state({price:150,coins:100,selected:true}),'locked');
    assert.equal(Tile.state({price:150,coins:10,owned:true}),'owned');
    assert.equal(Tile.state({price:'₵ 40',coins:39}),'locked');
    assert.equal(Tile.state({price:0,coins:0}),'normal');
    assert.equal(Tile.state({price:80}),'normal','монеты не знаем — не запираем');
});

test('разметка: картинка, монетка, классы и подсказка для слуха',()=>{
    const h=Tile.html({img:'a.jpg',label:'Диван',price:120,coins:30,id:'sofa'});
    assert.match(h,/class="ui-tile is-locked"/);
    assert.match(h,/data-state="locked"/);
    assert.match(h,/aria-disabled="true"/);
    assert.match(h,/src="a\.jpg"/);
    assert.match(h,/toys\/coins\.webp"/);
    assert.match(h,/aria-label="Диван · 120 ₵ · Не хватает монет"/);
    const o=Tile.html({img:'a.jpg',label:'Диван',price:120,owned:true});
    assert.match(o,/is-owned/);assert.match(o,/Уже есть/);assert.doesNotMatch(o,/120 ₵/);
    assert.match(Tile.html({label:'x',selected:true}),/is-selected.*aria-pressed="true"/);
    assert.doesNotMatch(Tile.html({label:'Снести'}),/ui-tile-price/,'без цены — без монетки');
});

test('текст экранируется',()=>{
    const h=Tile.html({label:'<b>"x"</b>',img:'"><script>'});
    assert.doesNotMatch(h,/<script>|<b>"/);
});

test('новые подписи есть в украинском словаре',()=>{
    const ctx=vm.createContext({});
    vm.runInContext(fs.readFileSync(path.join(__dirname,'../ui/uk-dict.js'),'utf8'),ctx);
    for(const s of ['Не хватает монет','Уже есть','Выбрано'])assert.ok(ctx.UK_DICT[s],s);
});
