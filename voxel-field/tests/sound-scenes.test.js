'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const T=require('../walk/three.min.js');
const read=f=>fs.readFileSync(path.join(__dirname,'../walk',f),'utf8');
function game({music=true,room=null,minute=570,ground=()=>5}={}){
    const listeners={},sources=[],loads=[],settings=new Map([['riverside.music',String(music)]]);
    const on=(k,f)=>(listeners[k]??=[]).push(f);
    const param=()=>({value:1,setTargetAtTime(v,t,fade){this.value=v;this.fade=fade;},
        setValueAtTime(v){this.value=v;},linearRampToValueAtTime(){},exponentialRampToValueAtTime(){}});
    const node=()=>({frequency:param(),gain:param(),pan:param(),playbackRate:param(),Q:param(),
        connect(out){this.out=out;return out;},disconnect(){},start(){sources.push(this);},stop(){this.stopped=true;}});
    class Audio{
        currentTime=0;state='running';destination={};sampleRate=24000;
        createGain=node;createStereoPanner=node;createBufferSource=node;createBiquadFilter=node;createOscillator=node;
        createBuffer(n,size,rate){return {getChannelData:()=>new Float32Array(size),duration:size/rate};}
        decodeAudioData(name,cb){cb({name,duration:4});}
    }
    const ctx=vm.createContext({gardenSoundEnabled:true,document:{addEventListener:on},window:{AudioContext:Audio,addEventListener:on},
        localStorage:{getItem:k=>settings.get(k),setItem:(k,v)=>settings.set(k,v)},WorldWeather:{winter:false},
        async fetch(url){const name=url.split('/').pop().split('.')[0];loads.push(name);return {ok:true,arrayBuffer:()=>name};}});
    for(const f of ['game-audio.js','ambience.js'])vm.runInContext(read(f),ctx);
    const state={room,minute,wind:0,trees:0};
    const a=ctx.createAmbience(T,null,{plants:[]},ground,0,null,()=>state);
    const emit=(key,detail)=>listeners[key]?.forEach(f=>f({detail}));
    const tick=async(patch={},dt=.3,pace=0)=>{
        Object.assign(state,patch);
        if(ctx.GameAudio.context)ctx.GameAudio.context.currentTime+=dt;
        a.update(dt,0,{x:0,z:0},pace,false);
        await new Promise(setImmediate);
    };
    return {ctx,state,loads,emit,tick,a,fx:ctx.GameAudio,sources,settings,started:name=>sources.find(s=>s.buffer?.name===name)};
}
test('Кроки завантажуються лише під час руху і лише для потрібної поверхні',async()=>{
    const s=game({music:false});await s.tick();assert.deepEqual(s.loads,[]);
    s.emit('pointerdown');await s.tick();assert.deepEqual(s.loads,[]);
    await s.tick({},.5,3);await s.tick({},.5,3);
    assert.deepEqual(s.loads,['steps-grass']);assert.ok(s.started('steps-grass'));
});
test('Вода у раковині, книга, клавіатура й двері відповідають дії',async()=>{
    const s=game({music:false});s.emit('pointerdown');await s.tick();
    await s.tick({room:'home',activity:'wash'});
    assert.ok(s.started('door-in'));const tap=s.started('basin');assert.ok(tap?.loop);
    await s.tick({activity:'read'});assert.ok(s.started('page'));
    await s.tick({activity:'computer'},3);assert.ok(tap.stopped);assert.ok(s.started('click'));
    await s.tick({room:null,activity:null});assert.ok(s.started('door-out'));
});
test('Ранок, вечір, зима, сон і окремий вимикач музики',async()=>{
    const s=game();s.emit('pointerdown');await s.tick();
    const first=s.started('music-morning');assert.ok(first?.loop);
    assert.equal(first.out.out.out,s.fx.game);
    assert.equal(s.fx.game.out,s.fx.output); // під час дзвінка тихіше, загальний вимикач спільний
    assert.equal(s.loads.filter(n=>n.startsWith('music')).length,1);
    await s.tick({minute:1090});assert.ok(s.started('music-evening'));
    assert.equal(first.out.gain.value,0);assert.ok(first.out.gain.fade>.2);
    s.ctx.WorldWeather.winter=true;await s.tick({},4);
    assert.ok(first.stopped);assert.ok(!s.a.loaded.includes('music-morning'));
    assert.ok(s.started('music-winter'));
    await s.tick({activity:'sleep'},.3);await s.tick({},4);
    assert.ok(s.started('music-winter').stopped);
    s.fx.setMusic(false);assert.equal(s.settings.get('riverside.music'),'false');
    await s.tick({activity:'wash'},4);assert.ok(s.started('basin'));
    assert.equal(s.loads.filter(n=>n.startsWith('music')).length,3);
});

test('Дощ за вікном і плавна зміна оточення',async()=>{
    const s=game({music:false});s.emit('keydown');
    await s.tick({trees:1});
    const breeze=s.started('wind-loop');
    assert.ok(breeze.loop);assert.equal(s.a.zone,'forest');
    const full=breeze.out.out.gain.value;
    await s.tick({room:'home',rain:.8,minute:20});
    assert.ok(breeze.out.out.gain.value<full);assert.ok(breeze.out.out.gain.fade>=.2);
    assert.ok(s.started('window'));assert.ok(s.started('drop'));
    assert.ok(!s.loads.includes('shower'));
    assert.ok(!s.loads.some(n=>n.startsWith('music')));
    await s.tick({room:'shop'});assert.ok(s.started('bell'));assert.ok(s.started('motor'));
    await s.tick({room:null,rain:0});assert.equal(s.started('motor').out.out.gain.value,0);
    await s.tick({},3);
    assert.ok(s.started('motor').stopped);
});
test('Реакції на дію короткі, різні й не накладаються при повторному дотику',async()=>{
    const s=game({music:false});s.emit('pointerdown');await s.tick();
    s.emit('riverside:joy');s.fx.cue('success');
    assert.equal(s.sources.length,2);
    await s.tick({},.5);s.fx.cue('error');
    assert.equal(s.sources.length,4);
    await s.tick({},.5);s.fx.cue('item');
    assert.equal(s.sources.length,7);
    s.fx.cue('spend');s.fx.cue('spend');await s.tick();
    assert.equal(s.sources.filter(o=>o.buffer?.name==='coins').length,1);
    s.emit('walk:act',{act:'toilet',phase:'end',completed:false});await s.tick();
    assert.ok(!s.started('flush'));
    s.emit('walk:act',{act:'toilet',phase:'end',completed:true});await s.tick();
    assert.ok(s.started('flush'));
    s.ctx.gardenSoundEnabled=false;s.fx.sync();const count=s.sources.length;
    s.fx.cue('dog');s.fx.cue('item');await s.tick();assert.equal(s.sources.length,count);
});
test('Чути лише найближчу тварину, без кудкудакання за стіною',async()=>{
    const s=game({music:false});s.emit('pointerdown');
    await s.tick({hens:[{x:12,z:0}]});assert.deepEqual(s.loads,[]);
    await s.tick({room:'home',hens:[{x:1,z:0}]},16);assert.ok(!s.started('hen'));
    await s.tick({room:null},16);assert.ok(s.started('hen'));
    await s.tick({hens:[],pets:[{kind:'cat',doing:'sit',x:2,z:1}]},16);assert.ok(s.started('purr'));
});
test('Помилка мережі не викликає чергу повторних запитів',async()=>{
    const s=game();s.emit('pointerdown');let attempts=0;
    const get=s.ctx.fetch;s.ctx.fetch=url=>{attempts++;return attempts===1?Promise.reject(Error('offline')):get(url);};
    await s.tick();for(let i=0;i<12;i++)await s.tick();
    assert.equal(attempts,1);await s.tick({},16);assert.ok(s.started('music-morning'));
});
test('Усі звуки наявні локально, без великих файлів чи попереднього завантаження музики',()=>{
    const html=read('index.html');
    assert.equal(html.match(/id="life-music"/g).length,1);
    assert.ok(html.indexOf('id="life-music"')>html.indexOf('id="life-menu"'));
    assert.ok(!/preload[^>]+music-/.test(html));
    for(const name of 'page book linen door-in door-out coins click pot drain basin drop flush dog purr hen music-morning music-evening music-winter'.split(' ')){
        const stat=fs.statSync(path.join(__dirname,'../walk/sounds',name+'.mp3'));
        assert.ok(stat.size>300&&stat.size<(name.startsWith('music-')?200000:18000),name);
    }
});
test('Мікрохвильовка, плита і ванна мають окремі звуки без нескінченного гудіння',async()=>{
    const s=game({music:false});s.emit('pointerdown');
    await s.tick({activity:'microwave'});assert.ok(s.started('motor')?.loop);
    await s.tick({activity:'cook'});assert.ok(s.started('pot'));
    await s.tick({activity:'bath'},3);assert.ok(s.started('motor').stopped);assert.ok(s.started('spray'));
    await s.tick({activity:null});assert.ok(s.started('drain'));
    await s.tick({},3);assert.ok(s.started('spray').stopped);
});
test('Після зміни місця запізніла музика не стартує і не лишається у пам’яті',async()=>{
    const s=game();let finish;
    s.ctx.fetch=()=>new Promise(ok=>{finish=()=>ok({ok:true,arrayBuffer:()=> 'music-morning'});});
    s.emit('pointerdown');await s.tick();s.fx.setMusic(false);await s.tick({},3);
    finish();await new Promise(setImmediate);
    assert.ok(!s.started('music-morning'));assert.deepEqual([...s.a.loaded],[]);
});
test('Замерзла річка мовчить, після відлиги знову чути воду',async()=>{
    const s=game({music:false,ground:x=>x>1?-1:3});s.ctx.WorldWeather.winter=true;
    s.emit('pointerdown');await s.tick();assert.ok(!s.started('river-loop'));
    s.ctx.WorldWeather.winter=false;await s.tick();assert.ok(s.started('river-loop'));
});

test('Різні записи для сусідніх дій, звуки інструментів з’являються тільки при будівництві',async()=>{
    const s=game({music:false});s.emit('pointerdown');await s.tick();
    assert.deepEqual(s.loads,[]);
    await s.tick({room:'apartment'});
    assert.ok(!s.loads.includes('door-in2'));
    await s.tick({room:null});await s.tick({room:'apartment'});
    await s.tick({room:null});
    for(const name of ['door-in','door-out','door-in2','door-out2'])assert.ok(s.started(name),name);
    assert.ok(!s.loads.includes('build'));
    s.fx.placement();await s.tick();s.fx.placement();await s.tick();
    for(const name of ['build','tool','build2','tool2'])assert.ok(s.started(name),name);
    await s.tick({activity:'cook'});assert.ok(s.started('boil')?.loop);
    await s.tick({activity:null});assert.equal(s.started('boil').out.out.gain.value,0);
    await s.tick({},2);assert.ok(s.started('boil').stopped);
});
test('Вулиця змінюється вночі, за стіною тихіше і глухіше, далеку дорогу не чути',async()=>{
    const s=game({music:false});s.emit('pointerdown');
    let gap=0;
    s.ctx.cityPlan={liveAt:()=>({road:{kind:'lane'},roadGap:gap}),layout:{items:[]}};
    await s.tick({minute:640});
    const day=s.started('avenue'),level=day.out.out.gain.value,cut=day.out.frequency.value;
    assert.ok(!s.loads.includes('night-road'));
    gap=8;await s.tick();assert.ok(day.out.out.gain.value<level);
    gap=0;await s.tick({room:'apartment'});
    assert.ok(day.out.out.gain.value<level*.12&&day.out.frequency.value<cut);
    await s.tick({room:null,minute:10});
    assert.equal(day.out.out.gain.value,0);
    const night=s.started('night-road');assert.ok(night.out.out.gain.value<level);
    gap=20;await s.tick();assert.equal(night.out.out.gain.value,0);
});
test('Дзвінок приглушує гру, вимикач глушить і рингтон, і голос, вихід повертає гучність',async()=>{
    const s=game();s.emit('pointerdown');await s.tick();
    const voice={muted:false},main=s.fx.output.gain.value;
    s.fx.setCall(voice);
    assert.equal(s.fx.output.gain.value,main);assert.ok(s.fx.game.gain.value<.4);
    s.ctx.gardenSoundEnabled=false;s.fx.sync();
    assert.ok(voice.muted);assert.equal(s.fx.output.gain.value,0);
    s.ctx.gardenSoundEnabled=true;s.fx.sync();
    assert.ok(!voice.muted);s.fx.setCall(null);
    assert.equal(s.fx.game.gain.value,1);
});
test('Птахи прив’язані до слухача, масштаб камери не змінює відстань',async()=>{
    const s=game({music:false});s.emit('pointerdown');await s.tick();
    const camera=new T.PerspectiveCamera();camera.position.set(95,1,0);
    s.a.birdCall('sparrow',{x:95,y:2,z:0},camera,true);
    assert.equal(s.loads.length,0);
    s.a.birdCall('sparrow',{x:3,y:2,z:0},camera,true);await new Promise(setImmediate);await s.tick({},1);
    s.a.birdCall('sparrow',{x:18,y:2,z:0},camera,true);await s.tick();
    assert.ok(s.started('bird').out.out.gain.value>s.started('bird2').out.out.gain.value);
});
test('Вимкнення зупиняє заплановані звуки і скасовує запізнілі записи',async()=>{
    const s=game({music:false});s.emit('pointerdown');await s.tick();
    s.fx.placement();await s.tick();
    let release;
    s.ctx.fetch=()=>new Promise(done=>release=()=>done({ok:true,arrayBuffer:()=> 'dog'}));
    s.fx.cue('dog');
    s.ctx.gardenSoundEnabled=false;s.fx.sync();await s.tick();
    assert.ok(s.started('tool').stopped);
    s.ctx.gardenSoundEnabled=true;s.fx.sync();await s.tick();
    release();await s.tick();
    assert.ok(!s.started('dog'));
});
