'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const {load,WALK}=require('../tools/harness');
const Three=require('../walk/three.min.js');
const THREE={...Three,TextureLoader:class{load(){return new Three.Texture();}}};
const {ctx,world}=load();
for(const f of ['turned-soil.js','earth.js','haul.js','soil-trailer.js'])
    vm.runInContext(fs.readFileSync(path.join(WALK,f),'utf8'),ctx,{filename:f});

function fresh(){
    return {drive:'tractor',trailer:{x:-40.8,z:71,yaw:Math.PI/2,owned:true,hitched:true},load:[]};
}
function setup(state=fresh(),earth={},collision){
    const trailer=new THREE.Group(),bed=state.trailer;
    trailer.position.set(bed.x,7,bed.z);trailer.rotation.set(0,bed.yaw,0,'YXZ');
    const point=(x=0,y=2,z=-.504)=>trailer.localToWorld(new THREE.Vector3(x,y,z));
    let saved;
    const soil=ctx.createSoilTrailer(THREE,{earth,collision,state,trailer,message(){},save(){saved=JSON.stringify(state);}});
    return {soil,state,trailer,point,saved:()=>JSON.parse(saved)};
}
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-6,a+' ≠ '+b);

test('Проекция в кузов на склоне учитывает поворот, крен и высоту борта',()=>{
    const {soil,trailer,point}=setup();
    trailer.rotation.set(-.31,.9,.25,'YXZ');
    const p=point(.6,1.044,.53);
    near(soil.height(p),p.y);
    p.y-=.05;
    assert.ok(soil.target(p));assert.equal(soil.load(p,.2),0);
    p.y+=3;
    assert.ok(soil.target(p));assert.equal(soil.load(p,.2),.2);
    for(const edge of [point(.69,1.044),point(-.69,1.044),point(0,1.044,.62),point(0,1.044,-1.64)]){
        edge.y+=3;
        assert.ok(!soil.target(edge));assert.equal(soil.load(edge,.2),0);
    }
    assert.equal(soil.volume,.2);
});

test('Выставочный прицеп и прицеп с мусором не принимают землю',()=>{
    const {soil,trailer,point,state}=setup();
    state.trailer.owned=false;
    assert.ok(soil.target(point()));assert.equal(soil.load(point(),.5),0);
    state.trailer.owned=true;state.load.push('can');
    assert.equal(soil.load(point(),.5),0);assert.deepEqual(state.load,['can']);
    state.load=[];
    for(const n of [NaN,Infinity,-.1,0])assert.equal(soil.load(point(),n),0);
    assert.equal(soil.volume,0);assert.equal(trailer.children.length,0);
});

test('Куча растёт в одном меше, переполнение остаётся в ковше, загрузка восстанавливается',()=>{
    const {soil,trailer,point,saved}=setup();
    const accepted=soil.load(point(),.1);
    const pile=trailer.getObjectByName('trailer-soil'),box=new THREE.Box3();
    const small=box.setFromObject(pile,true).max.y;
    near(accepted+soil.load(point(),2),soil.capacity);
    assert.equal(soil.load(point(),.1),0);
    assert.equal(trailer.children.length,1);
    assert.ok(box.setFromObject(pile,true).max.y>small+.3);
    const restored=setup(saved());
    assert.equal(restored.soil.volume,soil.capacity);
    assert.ok(restored.trailer.getObjectByName('trailer-soil').visible);
});

test('Разгрузка требует остановки и сцепки. Отказ и частичная выгрузка сохраняют остаток',()=>{
    let commits=0,calls=0,allowed=false,clear=false,portion=0;
    const earth={bladeFree(x,z){near(x,-43.5);near(z,71);return allowed;},
        dumpBlade(){calls++;return portion;},bladeCommit(final){assert.ok(final);commits++;}};
    const {soil,point,state,saved}=setup(fresh(),earth,{free:()=>clear});
    soil.load(point(),.7);
    state.drive='jcb';assert.equal(soil.unload(0),0);
    state.drive='tractor';state.trailer.hitched=false;assert.equal(soil.unload(0),0);
    state.trailer.hitched=true;assert.equal(soil.unload(-.4),0);
    assert.equal(soil.unload(0),0);assert.equal(calls,0);
    allowed=true;
    assert.equal(soil.unload(0),0);assert.equal(calls,0);
    clear=true;
    assert.equal(soil.unload(0),0);assert.equal(commits,0);near(saved().trailer.soil,.7);
    portion=.25;
    near(soil.unload(0),.25);assert.equal(commits,1);near(saved().trailer.soil,.45);
});

test('После выгрузки и перезапуска весь объём лежит за бортом, охраняемая земля не засыпана',()=>{
    const store=new Map();
    ctx.localStorage={getItem:key=>store.get(key)??null,setItem:(key,v)=>store.set(key,v)};
    const earth=ctx.forestEarth(world),{soil,trailer,point,saved}=setup(fresh(),earth);
    const amount=soil.load(point(),soil.capacity);
    ctx.fishingPiers={deckAt:(x,z)=>z>=71?6:null};
    assert.equal(soil.unload(0),0);assert.equal(soil.volume,amount);
    ctx.fishingPiers={deckAt:(x,z)=>z>71?6:null};
    near(soil.unload(0),amount);
    assert.equal(soil.unload(0),0);
    assert.equal(saved().trailer.soil,0);
    assert.ok(!trailer.getObjectByName('trailer-soil').visible);
    const after=ctx.forestEarth(world);
    let volume=0;
    for(const k of after.graded){
        const {x,z}=after.coords(k);
        assert.ok(x<-42.45&&z<=71);
        volume+=.25*after.loose[k];
    }
    near(volume,amount);
    delete ctx.fishingPiers;
});

test('Смесь в прицепе сохраняет среднюю плотность после загрузки и частичной выгрузки',()=>{
    const a=setup();
    a.soil.load(a.point(),.4,1550);
    a.soil.load(a.point(),1,2050);
    const expected=(.4*1550+.8*2050)/1.2;
    near(a.soil.density,expected);
    const b=setup(a.saved(),{bladeFree:()=>true,bladeCommit(){},
        dumpBlade(x,z,volume,width,density){near(density,expected);return .5;}});
    near(b.soil.unload(0),.5);
    near(b.soil.volume,.7);
    near(b.soil.density,expected);
});
