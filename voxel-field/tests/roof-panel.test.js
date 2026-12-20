'use strict';
// B7: окно крыши — картинки вместо слов. Форма крыши = снимок домика с этой крышей
// (walk/icons/roof-shapes, снимает tools/icon-studio/shoot.py roof-shapes), цвет = кружок
// со снимком настоящей черепицы (walk/icons/roofs). Тест ловит форму или цвет без картинки
// и возврат старых текстовых строк «Видно / Тип / Цвет».
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync,existsSync}=require('node:fs');
const {join}=require('node:path');
const walk=join(__dirname,'..','walk');
const src=readFileSync(join(walk,'roof.js'),'utf8');
const keys=re=>{const m=re.exec(src);assert.ok(m,'не нашёл список в roof.js');return [...m[1].matchAll(/(?:^|[{,\s])(\w+):\[?'/g)].map(x=>x[1]);};

test('every roof shape (and «no roof») has a picture of a house',()=>{
    const styles=keys(/const styles=\{([^}]*)\}/);
    assert.deepEqual(styles,['hip','gable','flat']);
    for(const id of ['none',...styles])assert.ok(existsSync(join(walk,'icons','roof-shapes',id+'.webp')),'нет снимка '+id);
});

test('every roof colour has a round picture of the real tiles',()=>{
    const block=/const colors=\{([\s\S]*?)\};/.exec(src);assert.ok(block);
    const ids=[...block[1].matchAll(/(\w+):\['/g)].map(m=>m[1]);
    assert.ok(ids.length>=14);
    for(const id of ids)assert.ok(existsSync(join(walk,'icons','roofs',id+'.webp')),'нет снимка '+id);
    assert.match(src,/icons\/roofs\/\$\{id\}\.webp/);
});

test('the roof panel has no text-only rows any more',()=>{
    assert.doesNotMatch(src,/row\('(?:Видно|Тип|Цвет)'/);
    assert.match(src,/Tile\.create\(\{img:'icons\/roof-shapes\/'/);
});
