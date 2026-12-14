'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const {load,WALK}=require('../tools/harness');
const THREE=require('../walk/three.min.js');
const {ctx,world}=load();
for(const f of ['turned-soil.js','earth.js','ground-paint.js'])
    vm.runInContext(fs.readFileSync(path.join(WALK,f),'utf8'),ctx,{filename:f});
function fresh(){
    const store=new Map();
    ctx.localStorage={getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v)};
    return ctx.forestEarth(world);
}
function ground(earth){
    const patch={x:-13,z:25,width:12,depth:12};
    const paint=ctx.createGroundPaint(THREE,patch,earth,async()=>new THREE.Texture(),true);
    paint.update();
    return paint;
}

test('Касание между четырьмя узлами не стирает траву на целом метре',()=>{
    const earth=fresh(),paint=ground(earth);
    earth.rut(-7.25,31.25,.00001);
    assert.ok(earth.rutCommit());
    paint.update();
    assert.equal(earth.rutDepth.size,4);
    for(const key of earth.rutDepth.keys()){
        const {x,z}=earth.coords(key);
        assert.equal(paint.cover(x,z),0);
        assert.equal(earth.pressedGrass(x,z),false);
    }
});

test('Видимость колеи растёт с глубиной и восстанавливается из сохранения',()=>{
    const earth=fresh(),paint=ground(earth);
    const samples=[];
    for(const d of [.01,.01,.02,.03]){
        earth.rut(-7,31,d);earth.rutCommit();paint.update();
        samples.push(paint.cover(-7,31));
    }
    // До трети маски на лугу ещё видны травинки, после .72 видна голая земля.
    assert.ok(samples[0]>0 && samples[0]<samples[1] && samples[1]<1/3);
    assert.ok(samples[2]>.42 && samples[2]<.72 && samples[3]===1);
    assert.ok(earth.pressedGrass(-7,31));
    assert.equal(paint.cover(-6.5,31),0);
    earth.rut(-8,31,.01);earth.rutCommit();paint.update();
    assert.ok(earth.save());
    const loaded=ctx.forestEarth(world),restored=ground(loaded);
    assert.equal(restored.cover(-7,31),1);
    assert.equal(restored.cover(-8,31),samples[0]);
    assert.equal(loaded.gradeOffset(-7,31),earth.gradeOffset(-7,31));
});

test('Слабый след не затирает почву под ковшом и дорожкой',()=>{
    const earth=fresh();
    earth.rut(-7,31,.002);earth.rutCommit();
    const [key]=earth.rutDepth.keys();
    earth.disturb[key]=.15;
    const paint=ground(earth);
    const dug=paint.cover(-7,31);
    assert.ok(dug>0);
    earth.rutDepth.clear();
    assert.equal(ground(earth).cover(-7,31),dug);
    for(const z of [30,31,32])earth.landscape.set('-7,'+z,{x:-7,z,type:'path',material:'dirtPath'});
    const pathCover=ground(earth).cover(-7,31);
    assert.ok(pathCover>dug);
    earth.rutDepth.set(key,.002);
    paint.update();
    assert.equal(paint.cover(-7,31),pathCover);
});

test('Долина и дальние тропы используют одну и ту же текстуру грунта',async()=>{
    const paint=ground(fresh());
    await paint.ready;
    const home={uniforms:{},fragmentShader:''},woods={uniforms:{},fragmentShader:''};
    paint.apply(home);
    paint.applyLawn(woods);
    assert.ok(home.uniforms.paint_dirt.value.isTexture);
    assert.equal(woods.uniforms.paint_dirt,home.uniforms.paint_dirt);
    assert.equal(woods.uniforms.paint_dirt.value.wrapS,THREE.RepeatWrapping);
    assert.equal(woods.uniforms.paint_dirt.value.wrapT,THREE.RepeatWrapping);
});
