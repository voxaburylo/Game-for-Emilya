'use strict';
// Мастерская (walk/wood-shop.js): зачем нужны брёвна.
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {WoodShop}=require('../walk/wood-shop.js');
const WALK=path.join(__dirname,'../walk');

test('каждая вещь есть в каталоге, с картинкой и целым числом деревьев',()=>{
    const catalog=JSON.parse(fs.readFileSync(path.join(WALK,'furniture/catalog.json'),'utf8'));
    assert.equal(new Set(WoodShop.recipes.map(r=>r.id)).size,WoodShop.recipes.length);
    for(const r of WoodShop.recipes){
        assert.ok(catalog.some(c=>c.id===r.id),r.id);
        assert.ok(fs.existsSync(path.join(WALK,'icons/furniture/'+r.id+'.webp')),r.id);
        assert.equal(r.logs%3,0,r.id);
    }
    assert.equal(WoodShop.recipes[0].logs,3,'первую вещь можно сделать из одного дерева');
});

test('брёвна списываются только вместе с вещью',()=>{
    const got=[],gifts={add:id=>got.push(id)};
    let ok=true;const family={logs:7},earth={family,spendLogs(n){if(!ok||family.logs<n)return false;family.logs-=n;return true;}};
    assert.equal(WoodShop.make({earth,gifts,id:'small_wooden_table_01'}),true);
    assert.equal(family.logs,1);assert.deepEqual(got,['small_wooden_table_01']);
    assert.equal(WoodShop.make({earth,gifts,id:'wooden_stool_01'}),false,'не хватает брёвен');
    assert.equal(WoodShop.make({earth,gifts,id:'Sofa_01'}),false,'такой вещи в мастерской нет');
    family.logs=9;ok=false;
    assert.equal(WoodShop.make({earth,gifts,id:'wooden_stool_01'}),false,'не сохранилось');
    assert.equal(family.logs,9);assert.equal(got.length,1);
    ok=true;assert.equal(WoodShop.make({earth,gifts:null,id:'wooden_stool_01'}),false);assert.equal(family.logs,9);
});

test('поленница растёт с каждым бревном и не больше пятнадцати',()=>{
    for(const n of [0,1,3,9,15])assert.equal(WoodShop.stack(n).length,n);
    assert.equal(WoodShop.stack(400).length,WoodShop.STACK);
    assert.deepEqual(WoodShop.stack(6).at(-1)[1],1,'шестое бревно ложится вторым рядом');
});
