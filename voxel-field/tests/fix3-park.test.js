'use strict';
// Починка третьего круга (22.12.2026): рынок, каток, подарок за корабль, плашка на телефоне.
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {load,WALK}=require('../tools/harness');
const read=f=>fs.readFileSync(path.join(WALK,f),'utf8');

function market(coins=100){
    const {ctx,world}=load(),values=new Map();
    ctx.localStorage={getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,v)};
    for(const f of ['prices','turned-soil','earth','property','market'])vm.runInContext(read(f+'.js'),ctx,{filename:f+'.js'});
    const earth=ctx.walkEarth=ctx.forestEarth(world);earth.family.coins=coins;
    return {ctx,earth,M:ctx.CityMarket,D:ctx.MarketDays,hero:Object.keys(earth.family.satiety)[0]};
}

test('Сытый герой может полакомиться на рынке за ту же цену, без монет — нет',()=>{
    const {earth,M,D,hero}=market(100),tea=D.treats.find(t=>t.id==='tea');
    earth.family.satiety[hero]=100;earth.family.mealTime[hero]=Date.now();
    assert.ok(M.eat('tea',hero));assert.equal(earth.family.coins,100-tea.price);
    earth.family.coins=tea.price-1;
    assert.equal(M.eat('tea',hero),false);assert.equal(earth.family.coins,tea.price-1);
    // Голодному без монет еда тоже не достаётся.
    earth.family.satiety[hero]=20;
    assert.equal(M.eat('tea',hero),false);assert.equal(earth.family.satiety[hero],20);
});

test('Чай за 5 и сервиз за 55 — разные картинки, на одном прилавке картинки не повторяются',()=>{
    const {D}=market();
    for(const [kind,k] of Object.entries(D.kinds)){
        const pics=[...(k.treats||[]).map(id=>D.treats.find(t=>t.id===id).img),...(k.crafts||[]).map(id=>'icons/furniture/'+id+'.webp')];
        assert.equal(new Set(pics).size,pics.length,kind);
    }
});

test('Ковёр и свет рынка зимой поднимаются вместе с плиткой, скатерть остаётся на столе',()=>{
    const s=read('market.js');
    assert.match(s,/mats\.carpet=overSnow\(/);assert.match(s,/overSnow\(mats\.edge\)/);assert.match(s,/overSnow\(new THREE\.MeshBasicMaterial\(\{map:halo/);
    assert.match(s,/\.mesh\(mats\.carpet,false\)\.name='market-rug'/);
    assert.doesNotMatch(s,/overSnow\(mats\.rug\)/);
});

test('Столбы катка и ворота рынка становятся полупрозрачными, если закрывают героя',()=>{
    const box=vm.createContext({console,cityLots:{}});
    vm.runInContext(read('city-parts.js')+';this.fade=sightFade;',box);
    const make=()=>({onBeforeCompile(){},customProgramCacheKey(){return '';}}),sight={target:{value:1},room:{value:0}};
    const plain=make(),same=plain.onBeforeCompile;
    assert.equal(box.fade(plain,[0,-1,0],[0,1,0]),plain);assert.equal(plain.onBeforeCompile,same,'без камеры материал обычный');
    const m=box.fade(make(),[0,-2,0],[0,2,0],sight),gate=box.fade(make(),[-3,0,0],[3,0,0],sight);
    const shader={uniforms:{},vertexShader:'#include <project_vertex>',fragmentShader:'#include <alphatest_fragment>'};
    m.onBeforeCompile(shader);
    assert.equal(shader.uniforms.sightTarget,sight.target);
    assert.match(shader.vertexShader,/vec4\(0\.000,-2\.000,0\.000,1\.\)/);assert.match(shader.fragmentShader,/discard/);
    assert.notEqual(m.customProgramCacheKey(),gate.customProgramCacheKey(),'у разных вещей разные программы');
    assert.match(read('walk.js'),/provide\(\{scene,camera,sight:\{target:sightTarget,room:sightRoom\}/);
});

test('Все звёзды на катке: смеётся тот герой, что катается',()=>{
    const s=read('season-park.js');
    assert.doesNotMatch(s,/walkResidentActor/);assert.match(s,/hero\?\.react\?\.\('laugh'\)/);
});

test('Подарок за стройку: у каждой нарисованной стройки есть картинка подарка',()=>{
    const {TOWN_STAGES}=require('../walk/town-build.js'),catalog=JSON.parse(read('furniture/catalog.json'));
    for(const s of TOWN_STAGES)if(s.id){
        assert.ok(fs.existsSync(path.join(WALK,'icons/furniture',s.gift+'.webp')),s.gift);
        assert.ok(catalog.some(c=>c.id===s.gift),s.gift);
    }
});

test('Смех героя доступен городу и стройке: AnimLayers лежит в globalThis',()=>{
    const ctx=vm.createContext({console});for(const f of ['three.min.js','anim-layers.js'])vm.runInContext(read(f),ctx);
    assert.equal(typeof ctx.AnimLayers?.emote,'function');
    const seen=[];ctx.AnimLayers.hero={gesture:k=>{seen.push(k);return true;}};ctx.AnimLayers.emote('laugh');
    assert.deepEqual(seen,['laugh']);
});
