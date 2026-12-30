'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),T=require('../walk/three.min.js');
const read=name=>fs.readFileSync(__dirname+'/../walk/'+name+'.js','utf8');
const ctx={};vm.createContext(ctx);vm.runInContext(read('fishing-tackle')+';this.gear=FishingTackle;'+read('fishing-fish')+';this.species=FishSpecies;',ctx);
const source=read('fishing-game');
const section=(from,to)=>{
    const start=source.indexOf(from),end=source.indexOf(to,start);
    assert.ok(start>=0&&end>start,from+' → '+to);
    return source.slice(start,end);
};
const noop=()=>{};
const fightCode=section('function hooked(f)','function reelIn')+section('function fight(dt)','function lost(why)');
// Фіксовані берег, глибина та кінчик вудки. Ривки й натяг обчислює сама мінігра.
function run(id,kg,rod,seed,hz,baitId){
    const gear={baitId,rod:ctx.gear.rods[rod],reel:ctx.gear.reels.r4000};
    const v=()=>new T.Vector3(),tipW=v().set(0,2.8,-1.5);
    const fish={id,kg,len:ctx.species.length(id,kg),pos:v().set(0,-.8,-16),vel:v()};
    const G={cast:{lure:false},hook:v(),floatPos:v(),lineOut:0,slack:0,reelTurns:0,lastClick:0};
    const action={dataset:{}};
    let state='pending';
    const math=Object.create(Math);
    math.random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
    const env={G,gear,THREE:T,FishSpecies:ctx.species,tmp:v(),tmp2:v(),stand:v(),tipW,
        reelApi:{spin:noop},world:{ring:noop,bedHeight:()=>-4,surface:()=>0},
        ui:{action,meter:{},dist:{},ring:{style:{}}},float:{position:v(),rotation:new T.Euler()},
        RING:280,S:{drag:noop,splash:noop,click:noop},Math:math,setAction:noop,showBoss:noop,
        bossBar:noop,lost:why=>state=why,landed:()=>state='ok'};
    vm.runInNewContext(fightCode,env);
    if(baitId){
        Object.assign(env,{fishes:[fish],weatherId:'sunny',time:16});
        fish.interest=0;G.hook.copy(fish.pos);G.waitStart=0;
        vm.runInNewContext(section('const biteScripts=', 'function hooked(f)')+section('function maybeBite','function hookedLure'),env);
        env.maybeBite(1/hz,false);
        assert.equal(G.state,'bite',id);
        assert.ok(G.bite.script.some(step=>step.ready));
        G.bite.ready=true;env.strike();assert.equal(G.state,'fight');
    }else env.hooked(fish);
    for(let i=0;i<120*hz&&state==='pending';i++){
        env.time=i/hz;env.pressing=action.dataset.level!=='red';
        env.fight(1/hz);
    }
    return state;
}
test('Виважування від окуня до осетра звичайною котушкою з паузою на червоному',()=>{
    for(const [id,kg,rod] of [['perch',.24,'bamboo'],['carp',8.8,'carp'],['catfish',24,'carp'],['sturgeon',82,'monster']]){
        for(const hz of [20,30,60])for(let seed=1;seed<=4;seed++)
            assert.equal(run(id,kg,rod,seed,hz),'ok',[id,kg,hz,seed].join(' '));
    }
});
function inputs(){
    const listeners={},on=(name,fn)=>listeners[name]=fn;
    const action={dataset:{kind:'reel'},addEventListener:on};
    const panel=()=>({hidden:true});
    const ui={action,shop:panel(),goals:panel(),bucketPanel:panel()},G={state:'fight'};
    const env={onResize:noop,resolution:{reset:noop},ui,G,document:{addEventListener:on},addEventListener:on,S:{wake:noop},canvas:{addEventListener:noop},close:noop,strike(){G.state='fight';}};
    vm.runInNewContext(section('let pressing=',"$('.fg-close').onclick")+';this.held=()=>pressing;',env);
    return {G,ui,held:env.held,send(type,pointerId,code){listeners[type]({type,pointerId,code,stopPropagation:noop,stopImmediatePropagation:noop,preventDefault:noop});}};
}
test('Другий палець і пробіл не скидають котушку, скасування дотику та згортання скидають',()=>{
    const {send,held}=inputs();
    send('pointerdown',3);send('pointerdown',4);send('pointerup',4);
    assert.ok(held());send('keyup',undefined,'Space');assert.ok(held());
    send('pointercancel',3);assert.ok(!held());
    send('pointerdown',7);send('blur');assert.ok(!held());
});
test('Підсічку можна продовжити утриманням, вкладки блокують підсікання і зупиняють час',()=>{
    for(const name of ['shop','goals','bucketPanel']){
        const {send,held,G,ui}=inputs();
        G.state='bite';ui.action.dataset.kind='hook';ui[name].hidden=false;send('pointerdown',3);
        assert.equal(G.state,'bite');ui[name].hidden=true;send('pointerdown',3);
        assert.equal(G.state,'fight');assert.ok(held());
    }
    assert.match(section('function frame(now)','function stepGame(dt)'),/menuOpen\(\)\?0:/);
});
test('Натяг та сигнал клювання не переходять на наступну дію',()=>{
    const action={dataset:{level:'red'},classList:new Set(['pulse']),setAttribute:noop};
    action.classList.remove=action.classList.delete;
    const ui={action,ic:{},ring:{style:{}}};
    vm.runInNewContext(section('function setAction(kind)','function say(')+"setAction('reel')",{ui,RING:42,icons:{}});
    assert.ok(!action.classList.has('pulse'));assert.equal(action.dataset.level,undefined);
    assert.equal(ui.ring.style.strokeDashoffset,42);
});
test('Відмова рюкзака не створює уявного улову, повторний дотик зараховує один раз',()=>{
    const fish={id:'carp',kg:5,model:{position:new T.Vector3(),scale:{x:1}}};
    const card={hidden:false,querySelector:()=>({})};
    let ok=false,n=0;
    const env={showcase:{fish},fishStock:{carp:{}},fishes:[fish],ui:{card},FishSpecies:ctx.species,earth:{recordCatch:()=>ok},
        FishingTackle:{addToday(){n++;}},flights:[],checkGoals:noop};
    vm.runInNewContext(section('function settleCatch','function finishCatch')+'this.keep=()=>settleCatch(true);',env);
    assert.equal(env.keep(),false);assert.equal(n,0);assert.equal(card.hidden,false);assert.equal(env.flights.length,0);
    ok=true;env.keep();assert.equal(n,1);assert.equal(env.showcase,null);assert.equal(env.flights.length,1);
});
test('Покупка під час закиду не підміняє наживку й поплавець у воді',()=>{
    assert.doesNotMatch(section('function stepGame(dt)','function close(){'),/FishingTackle.current\(\)\.(bait|float)/);
    const c={};vm.runInNewContext(read('fishing-tackle')+';this.t=FishingTackle',c);
    const st=c.t.state;st.bait='worm';st.baits.lure=1;
    c.t.loseBait('lure');assert.equal(st.baits.lure,0);
});
test('Спільні деталі однієї мініатюри звільняються один раз, оточення залишається',()=>{
    const root=new T.Group(),g=new T.BoxGeometry(),m=new T.MeshStandardMaterial({map:new T.Texture(),envMap:new T.Texture()});
    root.add(new T.Mesh(g,m),new T.Mesh(g,[m]));
    let n=0;
    for(const object of [g,m,m.map])object.addEventListener('dispose',()=>n++);
    m.envMap.addEventListener('dispose',()=>assert.fail());
    vm.runInNewContext(section('function disposeGear','async function buildGear')+'disposeGear(root);',{root});
    assert.equal(n,3);
});
test('Улов цілком у кадрі на вузькому екрані й не за плечем героя',()=>{
    const c={};
    vm.runInNewContext(section('function catchFrame','function landed'),c);
    for(const [aspect,fov] of [[390/844,68],[768/1024,68],[1920/1080,52]]){
        for(const len of [.19,.75,2.6]){
            const {x,size,depth}=c.catchFrame(aspect,fov,len);
            const width=2*depth*Math.tan(fov*Math.PI/360)*aspect;
            assert.ok(x+size/2<width/2);
            if(aspect<.8)assert.ok(x-size/2>-.2*width);
        }
    }
});
test('Після зміни наживки у зграйці є кому клювати, чисельність не росте',async()=>{
    const fishes=Array.from({length:7},()=>({id:'perch',state:'roam',model:{},pos:new T.Vector3()}));
    const G={state:'waiting',cast:{}},gear={baitId:'corn'};
    const env={G,gear,fishes,FishSpecies:ctx.species,THREE:T,weatherId:'sunny',stockReady:Promise.resolve(),
        scene:{add:noop,remove:noop},world:{bedHeight:()=>-2},fishDepth:()=>-1,pickTarget:noop,area:{x0:-5,x1:5,z0:-10,z1:-2},
        FishModels:{get:async()=>({scale:new T.Vector3(),traverse:noop})}};
    vm.runInNewContext(section('async function spawnFish','function fishDepth')+section('async function attract(','function maybeBite('),env);
    const at=new T.Vector3(0,-1,-8);
    await env.attract(at);
    assert.equal(fishes.length,7);
    const likes=fishes.filter(f=>ctx.species[f.id].baits.corn);
    assert.equal(likes.length,1);
    assert.ok(likes[0].pos.distanceTo(at)<4);
    await env.attract(at);
    assert.ok(fishes.includes(likes[0]));assert.equal(fishes.length,7);
});
test('Після промаху повернення гачка чекає на ігровий час',()=>{
    const G={t:0,state:'waiting',bareHook:true,pullOut:11.4};
    let returned=0;
    const c={G,time:10,reelIn:()=>returned++,say:noop};
    vm.runInNewContext(section('function stepGame(dt)','const surf=')+'}',c);
    c.stepGame(.01);assert.equal(returned,0);
    c.time=11.41;c.stepGame(.01);assert.equal(returned,1);
    assert.doesNotMatch(source,/G.pullOut=setTimeout/);
});

test('Кожен вид від наживки до продажу або нагороди за трофей',()=>{
    const values=new Map();
    const env=vm.createContext({console,CustomEvent:class{},addEventListener:noop,dispatchEvent:noop,
        setInterval:noop,setTimeout:noop,ResidentChoice:{selected:'resident'},
        localStorage:{getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,v)}});
    for(const file of ['prices','river','turned-soil','earth','economy','fishing-tackle','fishing-fish'])
        vm.runInContext(read(file),env,{filename:file});
    const earth=env.earth=env.forestEarth({x:-24,z:-24,width:50,depth:50,plants:[],heights:Array(2500).fill(29)});
    earth.family.tools.rod=true;
    const tackle=vm.runInContext('FishingTackle',env),bag=tackle.state;
    bag.rods.push('carp','monster');
    Object.assign(env,{flights:[],ui:{card:{}},world:{ring:noop},checkGoals:noop,coinPop:noop,scene:{remove:noop}});
    vm.runInContext(section('function settleCatch','function finishCatch'),env);
    for(const [id,s] of Object.entries(ctx.species)){
        if(!s.baits)continue;
        const baitId=s.monster?'livebait':Object.keys(s.baits).find(b=>b!=='lure'&&b!=='livebait');
        const rod=s.monster?'monster':'carp',kg=(s.kg[0]+s.kg[1])/2;
        bag.baits[baitId]=2;
        assert.ok(tackle.choose('rod',rod));assert.ok(tackle.choose('bait',baitId));
        assert.ok(tackle.useBait());assert.equal(bag.baits[baitId],1);
        assert.equal(run(id,kg,rod,4,30,baitId),'ok',id);
        const fish={id,kg,pos:new T.Vector3(),model:{position:new T.Vector3(),scale:{x:1}}};
        env.fishes=[fish];env.showcase={fish};tackle.record(id,kg);
        const payout=s.monster?earth.dailyPay('monster',s.reward):0;
        const coins=earth.family.coins,items=bag.today.list.length;
        assert.notEqual(env.settleCatch(true),false,id);
        assert.equal(bag.caught[id],1);
        if(s.monster){
            assert.equal(bag.today.list.length,items);
            assert.equal(earth.family.coins-coins,payout);
        }else{
            assert.equal(bag.today.list.at(-1),id);
            assert.equal(earth.quantity(id),1);
            const price=earth.sellPrice(id);
            assert.ok(earth.useFood(id,'sell','resident'),id);
            assert.equal(earth.quantity(id),0);
            assert.equal(earth.family.coins-coins,price);
        }
    }
});

test('Завчасний дотик на легкому тремтінні не лякає рибу',()=>{
    const {send,G,held}=inputs();
    G.state='bite';G.bite={ready:false};
    send('pointerdown',1);assert.equal(G.state,'bite');assert.equal(held(),false);
    G.bite.ready=true;send('pointerdown',2);assert.equal(G.state,'fight');assert.equal(held(),true);
});
test('Сумісність сцени враховує берег, погоду, вбрання, режим екрана',()=>{
    let mode='high';
    const c={savedGraphicsMode:()=>mode,mobileGraphics:()=>true};
    vm.runInNewContext(section('function sceneKey','function prepare('),c);
    const input={place:'bank',bank:[10,-2],hero:'resident',look:{hat:3}};
    const key=c.sceneKey(input,'sunny');
    assert.equal(c.sceneKey(JSON.parse(JSON.stringify(input)),'sunny'),key);
    for(const difference of [{place:'pier'},{look:{hat:4}},{bank:[11,-2]},{hero:'mark'}])
        assert.notEqual(c.sceneKey({...input,...difference},'sunny'),key);
    assert.notEqual(c.sceneKey(input,'night'),key);
    mode='auto';assert.notEqual(c.sceneKey(input,'sunny'),key);
});
