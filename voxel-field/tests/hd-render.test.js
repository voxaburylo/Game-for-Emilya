'use strict';
// «Ультра» (hd-render.js): мягкие тени N8AO на компьютере и на планшете.
// На телефоне библиотека не скачивается и тени солнца не меняются.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const {WALK}=require('../tools/harness');

function setup(screen){
    const added=[];
    const document={createElement:()=>({}),head:{append:s=>added.push(s.src)}};
    const ctx=vm.createContext({document,Promise,globalThis:{},screen,performance:{now:()=>setup.now}});
    vm.runInContext(fs.readFileSync(path.join(WALK,'hd-render.js'),'utf8'),ctx);
    const sun={shadow:{mapSize:{x:2048,set(a){this.x=a;}},map:null}};
    const renderer={capabilities:{isWebGL2:true}};
    const THREE={Vector2:class{}};
    return {added,sun,make:mobile=>ctx.createHdRender(THREE,renderer,{},{},{mobile,sun})};
}

test('телефон: «Ультра» ничего не скачивает и не меняет тени',()=>{
    const {added,sun,make}=setup({width:390,height:844});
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
    assert.deepEqual(added,['vendor/hd-bloom.min.js?v=1','vendor/hd-post.min.js?v=1']);
    assert.equal(sun.shadow.mapSize.x,4096);
    hd.set('high');
    assert.equal(hd.active,false);
    assert.equal(sun.shadow.mapSize.x,2048);
});

test('планшет: «Ультра» качает библиотеку, тени солнца как были, при долгих кадрах тени выключаются сами',()=>{
    const {added,sun,make}=setup({width:1180,height:820});
    const hd=make(true);
    hd.set('ultra');
    assert.deepEqual(added,['vendor/hd-post.min.js?v=1']);
    assert.equal(sun.shadow.mapSize.x,2048);
    assert.equal(hd.tooSlow,false);
    // Подменяем отрисовку: сторожу важно только время между кадрами.
    const watchOnly=frames=>{for(let i=0;i<frames;i++){setup.now+=1000/15;try{hd.render();}catch{}}};
    setup.now=0;watchOnly(150);   // 10 с по 15 кадров в секунду
    assert.equal(hd.tooSlow,true);
    assert.equal(hd.active,false);
    hd.set('high');hd.set('ultra');
    assert.equal(hd.active,false,'до конца игры не включаем снова');
});

test('планшет: при 25 кадрах в секунду мягкие тени тоже выключаются (порог 30)',()=>{
    const {make}=setup({width:1180,height:820});
    const hd=make(true);
    hd.set('ultra');
    setup.now=0;for(let i=0;i<250;i++){setup.now+=1000/25;try{hd.render();}catch{}}
    assert.equal(hd.tooSlow,true);
});

test('прогрев за экраном загрузки: на телефоне и не в «Ультра» ничего не качает',async()=>{
    const {added,make}=setup({width:390,height:844});
    await make(true).warm('ultra');
    const pc=setup();
    await pc.make(false).warm('auto');
    assert.deepEqual(added,[]);
    assert.deepEqual(pc.added,[]);
});
