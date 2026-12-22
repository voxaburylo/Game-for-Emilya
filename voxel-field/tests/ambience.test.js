'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const {WALK,load}=require('../tools/harness');
const source=fs.readFileSync(path.join(WALK,'ambience.js'),'utf8');
const {ctx,plan}=load();vm.runInContext(source,ctx);
const meadow=()=>5;
const listener={x:0,z:0};
const camera=x=>({matrixWorld:{elements:[x,0,0]}});
test('Source direction follows the camera and fades with distance',()=>{
    const river=x=>x>3?0:5;
    const hear=(x,side)=>ctx.acousticScene({x,z:0},river,1,{camera:camera(side)});
    assert.ok(hear(0,1).waterPan>0&&hear(0,-1).waterPan<0);
    assert.ok(hear(0,1).water>hear(-15,1).water);
    assert.equal(hear(-35,1).water,0);
    for(const o of plan.layout.items.filter(o=>o.t==='fountain')){
        const near=ctx.acousticScene({x:o.x-3,z:o.z},meadow,1,{camera:camera(1)},plan);
        assert.ok(near.fountain>.7&&near.fountainPan>0);
    }
});
test('Indoor, cabin, night and calm conditions change the outdoor mix',()=>{
    const hear=opts=>ctx.acousticScene(listener,meadow,1,opts);
    assert.ok(hear({room:'shop'}).outdoors<hear({car:{cab:true}}).outdoors);
    assert.ok(hear({car:{cab:true}}).outdoors<hear({}).outdoors);
    assert.equal(hear({trees:1}).leaves,0);
    assert.ok(hear({trees:1,wind:.7}).leaves>hear({trees:0,wind:.7}).leaves);
    assert.ok(hear({minute:50}).night&&!hear({minute:700}).night);
});
test('Mute blocks initial loading and driving suppresses footsteps',async()=>{
    const events={},starts=[],loads=[];
    const audioParam=()=>({setTargetAtTime(){},setValueAtTime(){},linearRampToValueAtTime(){},exponentialRampToValueAtTime(){}});
    const node=()=>({frequency:audioParam(),gain:audioParam(),Q:{},playbackRate:audioParam(),connect(n){return n;},disconnect(){},start(){starts.push(this.buffer?.name);},stop(){}});
    const testCtx={gardenSoundEnabled:false,document:{addEventListener(){}},window:{
        addEventListener(k,f){events[k]=f;},
        AudioContext:class{
            currentTime=1;createGain=node;createBiquadFilter=node;createBufferSource=node;
            decodeAudioData(name,ok){ok({duration:2,name});}
        }},
        async fetch(name){loads.push(name);return {ok:true,arrayBuffer:()=>name};}};
    vm.runInNewContext(source,testCtx);
    let car={model:'suv',v:4};
    const a=testCtx.createAmbience(require('../walk/three.min.js'),null,{plants:[]},meadow,1,null,()=>({car}),()=>car);
    events.pointerdown();assert.equal(loads.length,0);
    testCtx.gardenSoundEnabled=true;
    const tick=()=>a.update(.3,1,listener,4,false);
    tick();await new Promise(setImmediate);tick();
    assert.ok(starts.includes('sounds/motor.mp3'));
    assert.ok(!starts.some(n=>n.includes('steps')));
    assert.ok(!loads.some(n=>n.includes('steps')));
    car=null;tick();await new Promise(setImmediate);assert.ok(starts.includes('sounds/steps-grass.mp3'));
    for(const name of loads)assert.ok(fs.existsSync(path.join(WALK,name)));
});
