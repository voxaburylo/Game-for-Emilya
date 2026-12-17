'use strict';
// «Ультра» (hd-render.js): мягкие тени N8AO только на компьютере.
// На телефоне и планшете библиотека не скачивается и тени солнца не меняются.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const {WALK}=require('../tools/harness');

function setup(){
    const added=[];
    const document={createElement:()=>({}),head:{append:s=>added.push(s.src)}};
    const ctx=vm.createContext({document,Promise,globalThis:{}});
    vm.runInContext(fs.readFileSync(path.join(WALK,'hd-render.js'),'utf8'),ctx);
    const sun={shadow:{mapSize:{x:2048,set(a){this.x=a;}},map:null}};
    const renderer={capabilities:{isWebGL2:true}};
    const THREE={Vector2:class{}};
    return {added,sun,make:mobile=>ctx.createHdRender(THREE,renderer,{},{},{mobile,sun})};
}

test('телефон и планшет: «Ультра» ничего не скачивает и не меняет тени',()=>{
    const {added,sun,make}=setup();
    const hd=make(true);
    hd.set('ultra');
    assert.equal(hd.active,false);
    assert.deepEqual(added,[]);
    assert.equal(sun.shadow.mapSize.x,2048);
});

test('компьютер: «Ультра» качает библиотеку и делает тени солнца подробнее, другие режимы — как было',()=>{
    const {added,sun,make}=setup();
    const hd=make(false);
    hd.set('auto');
    assert.deepEqual(added,[]);
    assert.equal(sun.shadow.mapSize.x,2048);
    hd.set('ultra');
    assert.deepEqual(added,['vendor/hd-post.min.js?v=1']);
    assert.equal(sun.shadow.mapSize.x,4096);
    hd.set('high');
    assert.equal(hd.active,false);
    assert.equal(sun.shadow.mapSize.x,2048);
});
