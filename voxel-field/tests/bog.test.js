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
test('Житель в болотце: стоя засасывает по колено, шагом и прыжком выбирается (19.12)',()=>{
    const b=zones[0],st={sink:0};
    for(let i=0;i<300;i++)ctx.mireFeet(st,b.x,b.z,10,1/30,false,false);
    assert.ok(st.sink>.4&&st.sink<=.45,`стоя глубина ${st.sink}`);
    const slow=ctx.mireFeet(st,b.x,b.z,10,1/30,true,false);
    assert.ok(slow>=.22&&slow<.4,'глубоко — шагать тяжело, но можно');
    for(let i=0;i<120;i++)ctx.mireFeet(st,b.x,b.z,10,1/30,true,false);
    assert.ok(st.sink<.3,'на ходу ноги выдёргивает');
    ctx.mireFeet(st,b.x,b.z,10,1/30,true,true);
    assert.ok(st.sink<.1,'прыжок вытаскивает');
    for(let i=0;i<30;i++)ctx.mireFeet(st,b.x+b.r*3,b.z,10,1/30,true,false);
    assert.equal(st.sink,0);
    assert.equal(ctx.mireFeet(st,b.x+b.r*3,b.z,10,1/30,true,false),1,'на твёрдом идём как обычно');
});
test('Мокрый песок у реки: ноги тонут чуть-чуть, колесо — меньше, чем в болотце',()=>{
    const c=vm.createContext({Math,Number});
    vm.runInContext(fs.readFileSync(path.join(WALK,'bog.js'),'utf8')+';var riverLevel=0;function bankMire(){return 1;}',c);
    const st={sink:0};
    for(let i=0;i<300;i++)c.mireFeet(st,500,500,.5,1/30,false,false);
    assert.ok(st.sink>.07&&st.sink<=.08);
    assert.ok(Math.abs(c.bogDepth(500,500,.5)-.12)<1e-9);
    assert.ok(c.mireFeet(st,500,500,.5,1/30,true,false)>.6,'вязко, но идти можно');
});
