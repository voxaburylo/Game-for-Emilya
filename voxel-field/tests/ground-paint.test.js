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

test('Ковш и колея за один кадр обновляют только близкие дорожные секции',()=>{
    const e=fresh(),calls=[];
    function section(x){
        const g=new THREE.PlaneGeometry(.5,.5).rotateX(-Math.PI/2).translate(x,0,31);
        g.setAttribute('roadProfile',new THREE.BufferAttribute(new Float32Array(16),4));
        g.computeBoundingBox();return g;
    }
    const roads=[section(-7),section(-4),section(70)];
    const follow=ctx.roadTerrainUpdater(e,roads,(x,z)=>{calls.push(x);return e.gradeOffset(x,z);});
    assert.ok(e.dumpBlade(-7,31,.25,1)>0);
    e.bladeCommit(false);
    e.rut(-4,31,.01);e.rutCommit();
    follow();
    assert.ok(calls.some(x=>x<-6)&&calls.some(x=>x>-5&&x<0));
    assert.ok(calls.every(x=>x<0),'дальняя дорога не должна опрашивать высоту');
    calls.length=0;
    follow();assert.equal(calls.length,0);
    // Много пропущенных изменений требуют полного восстановления.
    for(let i=0;i<10;i++){e.rut(-7,31,.001);e.rutCommit();}
    follow();assert.ok(calls.some(x=>x>60));
});

test('Локальная окраска колеи, отвала и осыпей совпадает по всем каналам с полной',()=>{
    const e=fresh();
    e.landscape.set('-10,30',{x:-10,z:30,type:'path',material:'gravelPath'});
    e.landscape.set('-5,30',{x:-5,z:30,type:'flowers'});
    const bytes=p=>{
        const shader={uniforms:{},fragmentShader:''};
        p.apply(shader);return shader.uniforms.groundPaint.value.image.data;
    };
    const paint=ground(e);
    const compare=()=>{paint.update();assert.deepEqual(bytes(paint),bytes(ground(e)));};
    for(const x of [-7,-6,-7.5,-8,-7]){
        e.rut(x,31,.018);e.rutCommit();compare();
        e.dumpBlade(x,31,.35,1);e.bladeCommit(false);
        e.rut(-7,31,.015);e.rutCommit();compare();
        for(let i=0;i<8;i++)e.soilStep(1/30);
        e.bladeCommit(false);compare();
    }
    e.landscape.set('-11,26',{x:-11,z:26,type:'flowers'});
    e.touch();e.rut(-7,31,.01);e.rutCommit();compare();
});

test('Переезд границы долины обновляет оба следа, строительство сохраняет полное обновление',()=>{
    const e={terrainRevision:0,wildRevision:0,rutAt:()=>0,machineBoundsSince:()=>({x0:-2,x1:0,z0:-1,z1:1})};
    const calls=[],g=new THREE.BufferGeometry();
    g.setAttribute('position',new THREE.Float32BufferAttribute([-1,0,0,1,0,0,40,0,0],3));
    g.setAttribute('roadProfile',new THREE.BufferAttribute(new Float32Array(12),4));
    g.computeBoundingBox();
    const update=ctx.roadTerrainUpdater(e,[g],x=>{calls.push(x);return 1;});
    e.wildBounds={x0:0,x1:2,z0:-1,z1:1};
    e.wildRevision++;e.terrainRevision++;update();
    assert.deepEqual(calls,[-1,1]);
    e.machineBoundsSince=()=>null;e.terrainRevision++;
    update();assert.equal(calls.at(-1),40);
});

test('Пробуксовка не перечитывает дальние колеи и сохраняет край старой тропинки',()=>{
    const e=fresh();
    for(let k=0;k<8000;k++){
        e.graded.add(k);e.disturb[k]=.035;e.rutDepth.set(k,.02);
    }
    e.landscape.set('-9,31',{x:-9,z:31,type:'path',material:'gravelPath'});
    const paint=ground(e),coord=e.coords;
    let reads=0;
    e.coords=k=>{reads++;return coord(k);};
    for(let step=0;step<5;step++){
        e.rut(-7+step*.5,31,.02,.95);assert.ok(e.rutCommit());
        reads=0;paint.update();
        assert.ok(reads<400,'Обращений к сетке за один контакт — '+reads);
        const bytes=p=>{const shader={uniforms:{},fragmentShader:''};p.apply(shader);return shader.uniforms.groundPaint.value.image.data;};
        assert.deepEqual(bytes(paint),bytes(ground(e)));
    }
});
