'use strict';
// Подсказка над рамкой стройки (walk/plot-badge.js, задача B3): только значки и цифры.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const ROOT=path.join(__dirname,'..');
const ctx=vm.createContext({document:{currentScript:{src:'http://x/walk/plot-badge.js'}},URL});
vm.runInContext(fs.readFileSync(path.join(ROOT,'walk/plot-badge.js'),'utf8'),ctx);
const {view}=ctx.plotBadge;
const text=html=>html.replace(/<[^>]+>/g,'');
const cases={
    'размер и цена':{w:3,d:6,cost:54,coins:5000},
    'тяни дальше':{w:1,d:1,more:true,bad:true},
    'не хватает':{w:3,d:6,cost:54,coins:3},
    'нельзя строить':{w:12,d:4,bad:true,cost:90,coins:5000},
    'нужен фундамент':{w:3,d:6,bad:true,foundation:true},
    'тяни стену':{shift:0},
    'сдвиг стены':{shift:-2,cost:-5,coins:0},
    'длина стены':{len:4,cost:12,coins:100},
};
test('в подсказке нет ни одного слова, кроме цифр',()=>{
    for(const [name,s] of Object.entries(cases)){
        const t=text(view(s).html);
        assert.doesNotMatch(t,/\p{L}/u,name+': '+t);
    }
});
test('каждый случай виден своим значком',()=>{
    const v=s=>view(s);
    assert.match(v(cases['размер и цена']).html,/pb-dim[\s\S]*coins\.webp[\s\S]*<b>54<\/b>/);
    assert.match(v(cases['тяни дальше']).html,/pb-finger pb-drag/);
    assert.equal(v(cases['тяни дальше']).bad,false,'маленькая рамка не красная — её просто тянут дальше');
    assert.match(v(cases['не хватает']).html,/is-short[\s\S]*pb-minus/);
    assert.equal(v(cases['не хватает']).short,true);
    assert.match(v(cases['нельзя строить']).html,/pb-no/);
    assert.doesNotMatch(v(cases['нельзя строить']).html,/coins\.webp/,'нельзя строить — цену не показываем');
    assert.equal(v(cases['нельзя строить']).bad,true);
    assert.match(v(cases['нужен фундамент']).html,/pb-foot[\s\S]*foundations\/stone\.webp[\s\S]*pb-no/);
    assert.match(v(cases['тяни стену']).html,/pb-finger pb-side/);
    assert.match(v(cases['сдвиг стены']).html,/−2[\s\S]*pb-plus/);
});
test('для диктора остаются слова, и их можно перевести',()=>{
    const uk=vm.createContext({console,Map,Set,WeakMap,Object,Number,String});
    for(const f of ['ui/uk-dict.js','ui/uk.js'])vm.runInContext(fs.readFileSync(path.join(ROOT,f),'utf8'),uk);
    for(const [name,s] of Object.entries(cases)){
        const label=view(s).label;
        assert.ok(label,name);
        assert.doesNotMatch(uk.ukTr(label),/[ыэъЫЭЪё]/,name+': '+uk.ukTr(label));
    }
});
