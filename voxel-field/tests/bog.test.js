'use strict';
// Трясина и болотца (bog.js): где засасывает, насколько глубоко, и что тяга в ней падает.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const {WALK}=require('../tools/harness');
const ctx=vm.createContext({Math,Number});
vm.runInContext(fs.readFileSync(path.join(WALK,'bog.js'),'utf8'),ctx,{filename:'bog.js'});
const zones=vm.runInContext('bogZones',ctx);
test('Посреди болотца засасывает на 30 см, вдали — сухо',()=>{
    for(const b of zones){
        assert.equal(ctx.bogZoneAt(b.x,b.z),1);
        assert.ok(Math.abs(ctx.bogDepth(b.x,b.z,10)-.3)<1e-9);
        assert.equal(ctx.bogZoneAt(b.x+b.r*2,b.z),0);
        assert.equal(ctx.bogDepth(b.x+b.r*2,b.z,10),0);
    }
});
test('Край болотца плавный: глубина растёт к середине',()=>{
    const b=zones[0];let last=-1;
    for(let d=b.r*1.5;d>=0;d-=.25){
        const v=ctx.bogDepth(b.x+d,b.z,10);
        assert.ok(v>=last-1e-12,`глубина не должна уменьшаться к центру (d=${d})`);
        last=v;
    }
});
test('Без пониженной в глубокой трясине колёса теряют тягу, на пониженной — нет',()=>{
    const src=fs.readFileSync(path.join(WALK,'tractor.js'),'utf8');
    const fn=src.slice(src.indexOf('function mireTraction'),src.indexOf('\n}\n',src.indexOf('function mireTraction'))+2);
    const c=vm.createContext({Math});vm.runInContext(fn,c);
    assert.ok(c.mireTraction(1,2.4,false)<.2);
    assert.equal(c.mireTraction(1,2.4,true),1);
});
