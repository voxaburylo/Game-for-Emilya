'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const T=require('../walk/three.min.js');
const load=(name,ctx)=>vm.runInContext(fs.readFileSync(path.join(__dirname,'../walk',name+'.js'),'utf8'),ctx);
function simulate(){
    let contexts=0,created=0;
    const events={},sources=[];
    const param=()=>({value:1,setTargetAtTime(v){this.value=v;},setValueAtTime(v){this.value=v;},linearRampToValueAtTime(v){this.value=v;},exponentialRampToValueAtTime(v){this.value=v;}});
    const node=()=>({gain:param(),frequency:param(),Q:param(),pan:param(),playbackRate:param(),connect(n){this.out=n;return n;},disconnect(){},start(){sources.push(this);},stop(){this.stopped=true;}});
    class Audio{
        constructor(){contexts++;this.currentTime=1;this.state='running';this.sampleRate=32000;this.destination={};}
        createGain=node;createBufferSource=node;createBiquadFilter=node;createOscillator=node;createStereoPanner=node;
        createBuffer(ch,n,rate){created++;const data=new Float32Array(n);return {duration:n/rate,getChannelData:()=>data};}
        decodeAudioData(name,ok){ok({name,duration:5});}
        async resume(){this.state='running';}
        async suspend(){this.state='suspended';}
    }
    const on=(name,fn)=>{(events[name]??=[]).push(fn);};
    const ctx=vm.createContext({gardenSoundEnabled:true,document:{hidden:false,addEventListener:on},
        window:{AudioContext:Audio,addEventListener:on},async fetch(name){return {ok:true,arrayBuffer:()=>name};}});
    load('game-audio',ctx);load('engine-sound',ctx);load('ambience',ctx);
    const bus=ctx.GameAudio,emit=name=>events[name].forEach(fn=>fn());
    let car=null;
    const a=ctx.createAmbience(T,null,{plants:[]},()=>4,1,null,()=>({car}),()=>car);
    const tick=(v,dt=.05,job=null,air=false)=>{
        car=v;
        if(bus.context)bus.context.currentTime+=dt;
        a.update(dt,1,{x:0,z:0},1,false,job,air);
    };
    return {ctx,bus,emit,tick,a,sources,get contexts(){return contexts;},get created(){return created;}};
}
test('Обороты зависят от газа, пробуксовки и скорости выше 14 м/с. Передачи меняются одинаково при 15, 30, 60 Гц',()=>{
    for(const hz of [15,30,60]){
        const {ctx}=simulate(),motor=ctx.engineMotion();
        const step=(v,throttle=1,slip=0,brake=false)=>motor.update({model:'hatchback',v,throttle,slip,brake},1/hz);
        const idle=step(0,0);
        for(let i=0;i<hz;i++)step(0,1,.5);
        assert.ok(step(0,1,.5).rpm>idle.rpm+1800);
        let history=[],last;
        for(let i=0;i<hz*6;i++){
            const point=step(i*4/hz);
            assert.ok(point.rpm>=840&&point.rpm<=6700);
            if(point.shift>0)history.push(point.gear);
            last=point;
        }
        assert.deepEqual(history,[2,3,4,5,6]);
        const full=last.load;
        for(let i=0;i<hz;i++)last=step(23,1,0,true);
        assert.ok(last.load<full*.1);
        assert.equal(step(-2,-1).gear,-1);
        motor.reset();const slow=step(14),fast=step(16);
        assert.ok(fast.rpm>slow.rpm);
        motor.reset();
        for(let i=0;i<hz*3;i++)assert.equal(step(5.2+(i%2)*.12).gear,2);
    }
});
test('Один аудиоконтекст, общая тишина и восстановление после сворачивания',()=>{
    const s=simulate(),{ctx,emit,bus}=s;
    ctx.gardenSoundEnabled=false;emit('pointerdown');emit('keydown');assert.equal(s.contexts,0);
    ctx.gardenSoundEnabled=true;bus.sync();emit('pointerdown');assert.equal(s.contexts,1);
    bus.burst(340,220,.08,.1);assert.equal(s.sources.length,1);
    ctx.gardenSoundEnabled=false;bus.sync();assert.equal(bus.output.gain.value,0);
    bus.burst(440,220,.08,.1);assert.equal(s.sources.length,1);
    ctx.gardenSoundEnabled=true;bus.sync();
    ctx.document.hidden=true;emit('visibilitychange');
    assert.equal(bus.context.state,'suspended');assert.equal(bus.output.gain.value,0);
    ctx.document.hidden=false;emit('visibilitychange');
    assert.equal(bus.context.state,'running');assert.ok(bus.output.gain.value>0);
    assert.equal(s.contexts,1);
});
const flush=()=>new Promise(setImmediate);
test('После заезда нет зацикленных моторов и шин. При повторном старте буферы используются снова',async()=>{
    const s=simulate(),{emit,tick,a,ctx}=s;emit('pointerdown');
    ctx.RaceTrack={active:'ring',opponents:[{v:11,pose:()=>({x:2,z:3})}]};
    const car={model:'raptor',v:18,throttle:1,drift:.27,slip:.23,hitId:1};
    tick(car);await flush();
    const count=s.created;
    for(let i=0;i<100;i++)tick(car);
    assert.equal(s.created,count);
    assert.ok(a.engine.rpm>2000&&a.engine.gear>2);
    const loops=s.sources.filter(s=>s.loop);
    assert.ok(loops.length>=6);
    ctx.RaceTrack=null;
    for(let i=0;i<80;i++)tick(null);
    assert.equal(a.engine,null);assert.ok(loops.every(s=>s.stopped));
    tick(car);await flush();assert.equal(s.created,count);
});
test('Разные тембры без постоянной составляющей и переполнения буфера',()=>{
    const {ctx,bus}=simulate();bus.wake();const seen=new Set();
    for(const name of ['suv','Hybrid','niva','hatchback','canyon','raptor','tractor','jcb','tipper']){
        const d=ctx.exhaustBuffer(bus.context,name).getChannelData(0);
        assert.ok(d.every(n=>Number.isFinite(n)&&Math.abs(n)<1));
        assert.ok(Math.abs(d.reduce((a,x)=>a+x,0)/d.length)<1e-5);
        seen.add(d.slice(40,64).join(','));
    }
    assert.equal(seen.size,9);
});
test('Три удара топором за движение. Нет шагов в воздухе, на рыбалке и при выключенном звуке',async()=>{
    const s=simulate(),{tick,bus,emit}=s;emit('pointerdown');
    const axe={kind:'chop',time:0};
    for(let i=0;i<72;i++){axe.time=i*.05;tick(null,.05,axe,true);}
    await flush();
    assert.equal(s.sources.filter(s=>s.type==='triangle').length,3);
    const steps=()=>s.sources.filter(s=>s.buffer?.name?.includes('steps')).length;
    assert.equal(steps(),0);
    bus.fishing={rain:true};
    for(let i=0;i<55;i++)tick(null);
    await flush();assert.equal(s.a.zone,'fishing');assert.equal(steps(),0);
    bus.fishing=null;
    // Перший крок завантажує файл асинхронно, до наступного кадру.
    for(let i=0;i<55;i++){tick(null);await flush();}
    await flush();assert.ok(steps()>0);
    const n=steps();s.ctx.gardenSoundEnabled=false;bus.sync();
    for(let i=0;i<55;i++)tick(null);
    assert.equal(steps(),n);
});
