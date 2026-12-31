'use strict';
// Далёкие места не занимают видеопамять (walk/far-memory.js): снимаются с видеокарты
// за пределом видимости, возвращаются на подходе, вид тот же.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const THREE=require('../walk/three.min.js');
const read=f=>fs.readFileSync(path.join(__dirname,'../walk',f),'utf8');
const wait=()=>new Promise(r=>setTimeout(r,5));

// Видеокарта понарошку: помнит, какие картинки сейчас в ней лежат, и забывает их по dispose.
function card(){
    const props=new Map(),get=o=>{if(!props.has(o))props.set(o,{});return props.get(o);};
    const renderer={properties:{get},uploads:[],initTexture(t){
        if(get(t).__webglTexture)return;
        get(t).__webglTexture={};renderer.uploads.push([t,t.image.width]);
        const gone=()=>{t.removeEventListener('dispose',gone);props.delete(t);};
        t.addEventListener('dispose',gone);t.onUpdate?.(t);
    }};
    return renderer;
}
function setup({ktx=false,veil}={}){
    const timers=[];
    class KTX2Loader{_createTexture(){
        const mips=[256,128,64,32].map(n=>({data:new Uint8Array(n).fill(n%251),width:n,height:n}));
        const t=new THREE.CompressedTexture(mips,256,256);t.needsUpdate=true;return Promise.resolve(t);
    }}
    const T={...THREE,KTX2Loader:ktx?KTX2Loader:undefined,FileLoader:class{}};
    const ctx=vm.createContext({THREE:T,WeakRef,localStorage:{getItem:()=>null},performance,Blob,Promise,
        setTimeout:fn=>{timers.push(fn);return timers.length;},ArrayBuffer,Uint8Array});
    vm.runInContext(read('texture-release.js')+'\n'+read('far-memory.js')+'\nglobalThis.make=createFarMemory;',ctx);
    const renderer=card(),scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera(52,1,.1,175);
    scene.fog=new THREE.Fog(0,44,63);
    let clock=0;
    const far=ctx.make(T,renderer,scene,camera,{now:()=>clock,veil});
    const walk=async(x,rounds=4)=>{
        camera.position.set(x,2,0);
        for(let i=0;i<rounds*3;i++){clock+=16;far.update({x,z:0});await wait();}
    };
    return {T,renderer,scene,camera,far,walk,timers,loader:ktx&&new KTX2Loader()};
}
function thing(scene,x,texture){
    const m=new THREE.Mesh(new THREE.BoxGeometry(),new THREE.MeshStandardMaterial({map:texture}));
    m.position.x=x;scene.add(m);scene.updateMatrixWorld();return m;
}
const picture=()=>{const t=new THREE.Texture({width:512,height:512});t.needsUpdate=true;return t;};

test('обычная картинка и сетка уходят за пределом видимости и возвращаются на подходе',async()=>{
    const {renderer,scene,far,walk}=setup(),t=picture(),m=thing(scene,0,t);
    let freed=0;m.geometry.addEventListener('dispose',()=>freed++);
    renderer.initTexture(t);
    await walk(150);
    assert.ok(renderer.properties.get(t).__webglTexture,'пока видно, не трогаем');
    assert.equal(freed,0);
    await walk(260);
    assert.equal(renderer.properties.get(t).__webglTexture,undefined,'за 260 м картинки в видеокарте нет');
    assert.ok(freed>0,'и сетки тоже');
    await walk(180);
    assert.ok(renderer.properties.get(t).__webglTexture,'вернулась раньше, чем стала видна (175 м)');
    assert.equal(far.stats().returned,1);
});

test('картинка остаётся, если такая же вещь есть рядом с героем',async()=>{
    const {renderer,scene,walk}=setup(),t=picture();
    thing(scene,0,t);thing(scene,300,t);
    renderer.initTexture(t);
    await walk(300,8);
    assert.ok(renderer.properties.get(t).__webglTexture);
});

test('картинка, подключённая к материалу своим шейдером, считается занятой',async()=>{
    const {renderer,scene,walk}=setup(),t=picture();
    thing(scene,0,t);
    const near=thing(scene,300,null);
    renderer.properties.get(near.material).uniforms={own:{value:t}};
    renderer.initTexture(t);
    await walk(300,8);
    assert.ok(renderer.properties.get(t).__webglTexture);
});

test('пустая пачка у дома не держит картинку, когда герой далеко',async()=>{
    const {renderer,scene,walk}=setup(),t=picture();
    const bricks=new THREE.InstancedMesh(new THREE.BoxGeometry(),new THREE.MeshStandardMaterial({map:t}),10);
    bricks.count=0;bricks.frustumCulled=false;scene.add(bricks);
    renderer.initTexture(t);
    await walk(0);
    assert.ok(renderer.properties.get(t).__webglTexture);
    await walk(300);
    assert.equal(renderer.properties.get(t).__webglTexture,undefined);
});

test('сетка без копии в JS остаётся на видеокарте: вернуть её было бы нечем',async()=>{
    const {scene,walk}=setup(),m=thing(scene,0,null);let freed=0;
    m.geometry.computeBoundingSphere();
    m.geometry.attributes.uv.array=new Float32Array(0);
    m.geometry.addEventListener('dispose',()=>freed++);
    await walk(300);
    assert.equal(freed,0);
});

test('KTX2 за дымкой остаётся мелкой и возвращается в полном размере, у копий тоже',async()=>{
    const {renderer,scene,far,walk,timers,loader}=setup({ktx:true});
    const t=await loader._createTexture(new Uint8Array(8).buffer),copy=t.clone();
    thing(scene,0,t);thing(scene,1,copy);
    renderer.initTexture(t);renderer.initTexture(copy);
    timers.splice(0).forEach(f=>f());                       // копия в JS освобождена
    await walk(200);
    assert.equal(far.stats().shrunk,1);
    for(const x of [t,copy]){
        assert.equal(x.image.width,64);assert.deepEqual(x.mipmaps.map(m=>m.width),[64,32]);
        assert.ok(x.mipmaps.every(m=>m.data.some(v=>v)),'мелкая картинка настоящая, а не пустая');
        assert.equal(renderer.properties.get(x).__webglTexture,undefined);
    }
    await walk(90);
    for(const x of [t,copy]){
        assert.equal(x.image.width,256);assert.deepEqual(x.mipmaps.map(m=>m.width),[256,128,64,32]);
        assert.ok(renderer.properties.get(x).__webglTexture);
    }
    assert.ok(renderer.uploads.slice(-2).every(([,w])=>w===256));
    assert.equal(t.mipmaps[0].data[0],256%251,'уровни те же');
    timers.splice(0).forEach(f=>f());
    await walk(200);
    assert.equal(far.stats().shrunk,2,'и так сколько угодно раз');
});

test('новая вещь с мелкой картинкой перед показом получает полный размер',async()=>{
    const {scene,far,walk,timers,renderer,loader}=setup({ktx:true});
    const t=await loader._createTexture(new Uint8Array(8).buffer);thing(scene,0,t);
    renderer.initTexture(t);timers.splice(0).forEach(f=>f());
    await walk(200);
    assert.equal(t.image.width,64);
    await far.restore(new THREE.Mesh(new THREE.BoxGeometry(),new THREE.MeshStandardMaterial({map:t})));
    assert.equal(t.image.width,256);
});

test('после мгновенного переноса первым возвращается то, что у героя, а не за дымкой',async()=>{
    const {renderer,scene,walk}=setup(),near=[],away=[];
    for(let i=0;i<12;i++){const t=picture();away.push(t);thing(scene,150,t);}
    for(let i=0;i<4;i++){const t=picture();near.push(t);thing(scene,2,t);}
    for(const t of [...away,...near])renderer.initTexture(t);
    await walk(600);
    assert.ok([...away,...near].every(t=>!renderer.properties.get(t).__webglTexture));
    renderer.uploads.length=0;
    await walk(0,1);
    assert.ok(near.every(t=>renderer.properties.get(t).__webglTexture),'всё рядом вернулось за три кадра');
    assert.deepEqual(new Set(renderer.uploads.slice(0,4).map(([t])=>t)),new Set(near));
});

test('смена территории до первого обхода (вход с аккаунтом) не ломает запуск',async()=>{
    const {T,renderer,scene,far,walk}=setup(),t=picture(),m=thing(scene,2,t);renderer.initTexture(t);
    far.arrive();far.restore?.(m);
    await assert.doesNotReject(walk(0));
    assert.equal(far.settled,true);
});
test('герой уехал раньше, чем дошла очередь: картинку не возвращаем зря',async()=>{
    const {renderer,scene,walk}=setup(),all=[];
    for(let i=0;i<40;i++){const t=picture();all.push(t);thing(scene,0,t);}
    for(const t of all)renderer.initTexture(t);
    await walk(600);
    renderer.uploads.length=0;
    await walk(150,1);await walk(600,6);
    assert.ok(renderer.uploads.length<40,'вернулось '+renderer.uploads.length);
    assert.ok(all.every(t=>!renderer.properties.get(t).__webglTexture));
});

test('повторная загрузка модели: видеокарта не получает пустую картинку',async()=>{
    const {T,timers,loader,renderer}=setup({ktx:true});
    const t=await loader._createTexture(new Uint8Array(8).buffer),held=x=>!!renderer.properties.get(x).__webglTexture;
    renderer.initTexture(t);timers.splice(0).forEach(f=>f());
    const copy=t.clone();
    assert.equal(T.TextureRelease.blank(copy,held),false,'картинка ещё в видеокарте: распаковывать незачем');
    t.dispose();
    assert.equal(T.TextureRelease.blank(copy,held),true);
    await T.TextureRelease.ready(copy);
    assert.equal(T.TextureRelease.blank(copy,held),false);
    assert.equal(copy.mipmaps[0].data[0],256%251);
});

test('дымка после переноса: держится, пока ближнее мелкое, и сама уходит',async()=>{
    const seen=[],{renderer,scene,far,walk,timers,loader,T}=setup({ktx:true,veil:on=>seen.push(on)});
    const t=await loader._createTexture(new Uint8Array(8).buffer);thing(scene,0,t);
    renderer.initTexture(t);timers.splice(0).forEach(f=>f());
    await walk(200);
    assert.ok(!seen.includes(true),'на новом месте всё готово: дымка не мигает');
    let open;const grow=T.TextureRelease.grow;
    T.TextureRelease.grow=g=>new Promise(r=>{open=r;}).then(()=>grow(g));
    await walk(0,1);
    assert.equal(seen.at(-1),true);assert.equal(t.image.width,64);
    open();await wait();await walk(0,1);
    assert.equal(seen.at(-1),false);assert.equal(t.image.width,256);
});

test('дымка уходит не позже 2,5 с, даже если картинка так и не пришла',async()=>{
    const seen=[],{renderer,scene,walk,timers,loader,T}=setup({ktx:true,veil:on=>seen.push(on)});
    const t=await loader._createTexture(new Uint8Array(8).buffer);thing(scene,0,t);
    renderer.initTexture(t);timers.splice(0).forEach(f=>f());
    await walk(200);
    T.TextureRelease.grow=()=>new Promise(()=>{});
    await walk(0,10);assert.equal(seen.at(-1),true);
    await walk(0,50);assert.equal(seen.at(-1),false);
});

test('закрытое место: вещи убраны из сцены, видеокарта отдаёт их картинки, а нужную рядом оставляет',async()=>{
    const {renderer,scene,far,walk}=setup(),own=picture(),common=picture();
    const town=new THREE.Group();scene.add(town);
    const house=thing(town,0,own);thing(town,0,common);thing(scene,2,common);
    renderer.initTexture(own);renderer.initTexture(common);
    let freed=0;house.geometry.addEventListener('dispose',()=>freed++);
    await walk(0);
    far.leave(town);scene.remove(town);
    await walk(0,8);
    assert.equal(renderer.properties.get(own).__webglTexture,undefined,'картинки дома в видеокарте нет');
    assert.ok(freed>0,'сетки тоже');
    assert.ok(renderer.properties.get(common).__webglTexture,'такая же картинка у соседней вещи цела');
});

test('freeModel отдаёт сетки и картинки, но не программы материалов',()=>{
    const ctx=vm.createContext({});vm.runInContext(read('far-memory.js')+'\nglobalThis.free=freeModel;',ctx);
    const t=picture(),m=thing(new THREE.Scene(),0,t),gone=[];
    for(const [name,o] of Object.entries({geometry:m.geometry,texture:t,material:m.material}))o.addEventListener('dispose',()=>gone.push(name));
    ctx.free(m);ctx.free(null);
    assert.deepEqual(gone.sort(),['geometry','texture']);
});
