'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const {load,WALK}=require('../tools/harness');
const THREE=require('../walk/three.min.js');
const {ctx,world}=load();
for(const f of ['turned-soil.js','earth.js','ground-paint.js'])
    vm.runInContext(fs.readFileSync(path.join(WALK,f),'utf8'),ctx,{filename:f});

function garden(){
    let now=1760000000000;
    const beds=['lettuce','watermelon'].map((crop,i)=>({x:-7+i,z:31,crop,planted:now-2000}));
    const store=new Map([['riverside.walk.earth.v1',JSON.stringify({beds})]]);
    ctx.Date={now:()=>now};
    ctx.localStorage={getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v)};
    return {advance:ms=>now+=ms,load:()=>ctx.forestEarth(world)};
}

async function surface(earth){
    const patch={x:-13,z:25,width:12,depth:12};
    const paint=ctx.createGroundPaint(THREE,patch,earth,async()=>new THREE.Texture(),true);
    await paint.ready;
    paint.update(); // The first paint precedes terrain shader compilation.
    const pixels=new Uint8Array(patch.width*patch.depth*4);
    const bedMap=new THREE.DataTexture(pixels,patch.width,patch.depth);
    const k=x=>4*((31-patch.z)*patch.width+x-patch.x);
    for(const x of [-7,-6])pixels.set([255,0,140,0],k(x));
    const uniforms={bedMap:{value:bedMap}};
    paint.apply({uniforms,fragmentShader:''});
    return {paint,uniforms,cell:x=>Array.from(pixels.slice(k(x),k(x)+4)),
        versions:()=>[bedMap.version,uniforms.groundPaint.value.version],
        seconds:x=>Math.max(0,pixels[k(x)+3]/255*uniforms.wetClock.value.x-uniforms.wetClock.value.y)};
}

test('Вода меняет только свою грядку, лишний полив не обновляет карты, высыхание идёт без перерисовки масок',async()=>{
    const game=garden(),earth=game.load();
    const {paint,cell,seconds,uniforms,versions}=await surface(earth);
    assert.deepEqual(cell(-7),[255,0,140,0]);
    const write=ctx.localStorage.setItem;
    ctx.localStorage.setItem=()=>{throw new Error('Storage full');};
    assert.equal(earth.water(-7,31),false);
    paint.update();
    assert.equal(cell(-7)[3],0);
    ctx.localStorage.setItem=write;
    assert.ok(earth.water(-7,31));
    paint.update();
    assert.deepEqual(cell(-7),[255,0,140,255]);
    assert.deepEqual(cell(-6),[255,0,140,0]);
    assert.equal(seconds(-7),20);
    const start=versions();
    game.advance(300);
    assert.equal(earth.water(-7,31),false);
    paint.update();
    assert.deepEqual(uniforms.wetPour.value.toArray(),[-7,31,.3]);
    for(const ms of [9700,9000,1000]){
        game.advance(ms);
        paint.update();
        assert.equal(seconds(-7),earth.waterWait(earth.bedAt(-7,31))/1000);
    }
    assert.equal(seconds(-7),0);
    assert.deepEqual(versions(),start);
});

test('После загрузки у разных культур сохраняется свой срок высыхания, а засыпанная грядка теряет влагу',async()=>{
    const game=garden(),before=game.load();
    assert.ok(before.water(-6,31));
    game.advance(5000);
    assert.ok(before.water(-7,31));
    game.advance(3000);
    const earth=game.load(),{paint,cell,seconds}=await surface(earth);
    for(const x of [-7,-6]){
        assert.ok(cell(x)[3]>0);
        assert.ok(Math.abs(seconds(x)-earth.waterWait(earth.bedAt(x,31))/1000)<.1);
    }
    assert.equal(earth.fillBeds([{x:-6,z:31}]),1);
    paint.update();
    assert.equal(cell(-6)[3],0);
    assert.equal(seconds(-7),17);
});
