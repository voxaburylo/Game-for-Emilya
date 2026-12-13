'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {WALK}=require('../tools/harness');
const ctx=vm.createContext({});
vm.runInContext(fs.readFileSync(path.join(WALK,'render-quality.js'),'utf8'),ctx);

test('Редкие загрузки не снижают чёткость при плавных остальных кадрах',()=>{
    const q=ctx.renderQuality(2,true);
    q.configure('auto',390,844);
    const initial=q.ratio;
    for(let i=0;i<400;i++)q.sample(i%42===41?.5:1/30);
    assert.equal(q.ratio,initial);
    assert.equal(q.reason,null);
});

test('Поворот планшета и возврат из фона сохраняют результат адаптации',()=>{
    const q=ctx.renderQuality(2,true);
    q.configure('auto',854,1280);
    const initial=q.ratio;
    for(let i=0;i<180;i++)q.sample(.05);
    const reduced=q.ratio;
    assert.ok(reduced<initial);
    assert.equal(q.reason,'load');
    q.configure('auto',1280,854);
    q.reset();
    assert.equal(q.reason,'load');
    assert.equal(q.ratio,reduced);
    for(let i=0;i<600;i++)q.sample(1/60);
    assert.equal(q.reason,null);
    assert.equal(q.ratio,initial);
    q.configure('eco',854,1280);
    assert.equal(q.reason,'manual');
    q.configure('high',1280,854);
    assert.equal(q.reason,null);
    const weak=ctx.renderQuality(3,true,true);
    assert.equal(weak.configure('ultra',390,844),'high');
    assert.equal(weak.configure('auto',390,844),'auto');
    assert.equal(weak.reason,'device');
});

test('Диагностика хранит последние 30 изменений реального буфера и причину экономии',()=>{
    const panel={querySelector:()=>({})};
    let now=0;
    const gl={drawingBufferWidth:600,drawingBufferHeight:900};
    const renderer={domElement:{addEventListener(){}},getContext:()=>gl,
        capabilities:{isWebGL2:true},info:{render:{},memory:{textures:3,geometries:5}}};
    Object.assign(ctx,{window:{addEventListener(){}},location:{search:'?diag=1'},URLSearchParams,
        document:{getElementById:()=>panel},innerWidth:400,innerHeight:600,devicePixelRatio:2,
        performance:{now:()=>++now}});
    const q=ctx.renderQuality(2,true);
    q.configure('auto',400,600);
    const d=ctx.attachDiagnostics(renderer,{value:'auto'},q);
    for(let i=0;i<40;i++){
        gl.drawingBufferWidth--;
        d.begin();d.frame();
    }
    for(let i=0;i<120;i++)q.sample(.05);
    d.begin();d.frame();
    const report=d.snapshot();
    assert.equal(report.buffer[0],560);
    assert.equal(report.qualityChanges.length,30);
    assert.equal(report.qualityChanges.at(-1).reason,'load');
    assert.equal(report.economyReason,'load');
    d.reset();
    assert.equal(d.snapshot().qualityChanges.length,1);
});
