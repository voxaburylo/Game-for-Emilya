'use strict';
// Яблоня и груша после первых плодов растут дальше, до большого взрослого дерева.
// Раньше рост обрывался на 15-й минуте: дерево навсегда оставалось четырёхметровым.
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const code=fs.readFileSync(path.join(__dirname,'../walk/plant-life.js'),'utf8');
const c=vm.createContext({});
vm.runInContext(code+';Object.assign(globalThis,{orchardKinds,orchardSizes,orchardMature,orchardMaturity});',c);
const height=(kind,age,room)=>{const {young,old}=c.orchardSizes[kind];return young+(old-young)*c.orchardMaturity(kind,age,room);};

test('Дерево растёт и после первых плодов, плавно и до большого размера',()=>{
    for(const kind of ['apple','pear']){
        const {grow}=c.orchardKinds[kind],{young,old}=c.orchardSizes[kind];
        assert.equal(height(kind,grow),young,'плоды появляются в прежний срок');
        let last=young;
        for(let m=5;m<=90;m+=5){const h=height(kind,grow+m*60e3);assert.ok(h>last&&h-last<.35,kind+' '+m);last=h;}
        assert.equal(last,old);
        assert.ok(old>1.7*young);
        assert.equal(height(kind,30*24*3600e3),old,'дальше не растёт');
    }
});
test('У стены дома крона остаётся меньше, вдали от дома вырастает полностью',()=>{
    const day=24*3600e3;
    for(const kind of ['apple','pear']){
        const {young,old,crown}=c.orchardSizes[kind];
        assert.equal(height(kind,day,.5),young);
        const mid=height(kind,day,(crown+crown*young/old)/2);
        assert.ok(mid>young&&mid<old);
        assert.equal(height(kind,day,crown),old);
    }
});
