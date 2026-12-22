'use strict';
// Поиск пути по корзинам (collision.js shapeBins) даёт тот же маршрут, что и полный перебор фигур.
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const ctx={console};
vm.runInNewContext(fs.readFileSync(require.resolve('../walk/collision.js'),'utf8'),ctx);
function rng(seed){return ()=>{seed=(seed*1103515245+12345)&0x7fffffff;return seed/0x7fffffff;};}
function city(seed,n){
    const R=rng(seed),shapes=[];
    for(let i=0;i<n;i++){
        const x=R()*60-30,z=R()*60-30;
        if(R()<.4)shapes.push({x,z,r:.15+R()*.6});
        else shapes.push({x,z,hw:.2+R()*4,hd:.08+R()*3,rot:R()*Math.PI});
    }
    return shapes;
}
function make(shapes){const c=ctx.createCollision();c.add((x0,z0,x1,z1,out)=>{for(const s of shapes)out.push(s);});return c;}
test('Маршрут с корзинами совпадает с полным перебором',()=>{
    for(let seed=1;seed<=12;seed++){
        const shapes=city(seed,320),c=make(shapes),R=rng(seed*7);
        for(let k=0;k<6;k++){
            const a=[R()*50-25,R()*50-25],b=[R()*50-25,R()*50-25];
            for(const r of [c.body,.18]){
                c.tuning.binMin=24;const fast=c.route(a[0],a[1],b[0],b[1],r);
                c.tuning.binMin=Infinity;const slow=c.route(a[0],a[1],b[0],b[1],r);
                assert.deepEqual(JSON.parse(JSON.stringify(fast)),JSON.parse(JSON.stringify(slow)),`seed ${seed} k ${k} r ${r}`);
            }
        }
    }
});
test('Фигура без понятного размера всё равно учитывается',()=>{
    const odd={x:0,z:0,r:.5,get hw(){return undefined;}};
    const shapes=[...city(3,40),{x:5,z:5,hw:NaN,hd:1,rot:0},odd],c=make(shapes);
    c.tuning.binMin=24;const fast=c.route(-10,-10,10,10);
    c.tuning.binMin=Infinity;const slow=c.route(-10,-10,10,10);
    assert.deepEqual(JSON.parse(JSON.stringify(fast)),JSON.parse(JSON.stringify(slow)));
});
test('Корзины заметно быстрее в густом квартале',()=>{
    const shapes=city(5,900),c=make(shapes);
    const run=()=>{const t=process.hrtime.bigint();for(let i=0;i<4;i++)c.route(-24,-20+i,24,22-i);return Number(process.hrtime.bigint()-t)/1e6;};
    c.tuning.binMin=Infinity;run();const slow=run();
    c.tuning.binMin=24;run();const fast=run();
    assert.ok(fast<slow*.6,`fast ${fast.toFixed(1)} ms, slow ${slow.toFixed(1)} ms`);
});
