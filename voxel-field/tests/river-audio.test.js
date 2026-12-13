'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {WALK}=require('../tools/harness');
const THREE=require('../walk/three.min.js');
const ctx=vm.createContext({});
vm.runInContext(fs.readFileSync(path.join(WALK,'ambience.js'),'utf8'),ctx);
const {riverProximity:near,riverVolume:volume}=ctx;
test('Берег слышен только в 1,5 м, с плавным затуханием и половинной громкостью',()=>{
    const ground=(x,z)=>x;
    const listen=x=>near(ground,0,{x,y:0,z:4});
    assert.equal(volume(listen(-2),false),.35/2);
    assert.equal(volume(listen(-2),true),(.35+.08)/2);
    assert.ok(Math.abs(listen(.75)-.5)<.01);
    assert.ok(listen(1.45)>0);
    for(const x of [1.5,1.51,2,20,32])assert.equal(volume(listen(x),false),0);
    assert.equal(near(ground,0,{x:-1,y:2,z:0}),0);
    assert.equal(near(ground,0,{x:1.2,y:1,z:0}),0);
    assert.ok(near((x,z)=>x-z,0,{x:1.3,y:0,z:0})>0);
});
test('Выход от воды и открытие рыбалки немедленно отключают фон карты',()=>{
    const gain=()=>({value:0,setTargetAtTime(v){this.value=v;},setValueAtTime(v){this.value=v;},cancelScheduledValues(){}});
    const nodes=[],events={};
    ctx.window={addEventListener(k,f){events[k]=f;},AudioContext:class{
        createGain(){const node={connect(){},gain:gain()};nodes.push(node);return node;}
        createBiquadFilter(){return {frequency:gain(),Q:{},connect(){}};}
    }};
    ctx.fetch=()=>Promise.reject();
    const ambience=ctx.createAmbience(THREE,new THREE.Scene(),{plants:[]},x=>x,0,{});
    events.pointerdown();
    const actual=x=>{ambience.update(.016,0,{x,y:0,z:0},0,false);return nodes[1].gain.value;};
    assert.equal(actual(-1),.175);
    assert.equal(actual(3),0);
    assert.equal(actual(-1),.175);
    ambience.silenceRiver();
    assert.equal(nodes[1].gain.value,0);
    assert.equal(actual(-1),.175);
});
