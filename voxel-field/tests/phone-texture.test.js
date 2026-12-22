'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {WALK}=require('../tools/harness');

test('На телефоне картинки в видеокарте не больше 1024 точек, а чёткость экрана считается до этого',()=>{
    const ctx=vm.createContext({});
    vm.runInContext(fs.readFileSync(path.join(WALK,'render-quality.js'),'utf8')+';globalThis.limit=phoneTextureLimit;',ctx);
    assert.equal(ctx.limit,1024);
    const src=fs.readFileSync(path.join(WALK,'walk.js'),'utf8');
    const attach=src.indexOf('attachRenderQuality(renderer,host,mobile)'),cap=src.indexOf('maxTextureSize=Math.min(renderer.capabilities.maxTextureSize,phoneTextureLimit)');
    assert.ok(attach>0&&cap>attach,'ограничение ставится после расчёта чёткости экрана');
    assert.ok(/Math\.min\(screen\.width,screen\.height\)<600\)renderer\.capabilities\.maxTextureSize/.test(src),'только телефоны, не планшеты');
});
