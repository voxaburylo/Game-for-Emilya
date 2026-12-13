const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const {WALK}=require('../tools/harness');

function moduleForTest(ctx={}){
    const src=fs.readFileSync(path.join(WALK,'fishing-game.js'),'utf8');
    vm.runInNewContext(src.replace('return {open,offer,','return {sounds,disposeTackle,open,offer,'),ctx);
    return ctx.FishingGame;
}

test('closing a silent session never creates a sound context',()=>{
    let started=0;
    const {sounds}=moduleForTest({window:{AudioContext:class{constructor(){started++;}}}});
    const s=sounds();
    s.dispose();
    s.wake();
    assert.equal(started,0);
});

test('a late reel sound cannot reopen audio after leaving fishing',()=>{
    let contexts=0,closed=0,timer;
    class AudioContext{
        constructor(){contexts++;}
        createOscillator(){return {frequency:{},connect(){return {connect(){}};},start(){},stop(){}};}
        createGain(){return {gain:{setValueAtTime(){},exponentialRampToValueAtTime(){}}};}
        async close(){closed++;}
    }
    const {sounds}=moduleForTest({window:{AudioContext},setTimeout(fn){timer=fn;}});
    const s=sounds();
    s.drag();
    s.dispose();
    s.dispose();
    timer();
    assert.equal(contexts,1);
    assert.equal(closed,1);
});

test('tackle meshes release shared material, geometry and texture only once',()=>{
    const disposed=[];
    const resource=id=>({dispose(){disposed.push(id);}});
    const map={...resource('map'),isTexture:true},mat={...resource('mat'),map};
    const obj={geometry:resource('geometry'),material:[mat,mat],skeleton:resource('skeleton')};
    moduleForTest().disposeTackle({traverse(visit){visit(obj);visit({...obj,material:mat});}});
    assert.deepEqual(disposed.sort(),['geometry','map','mat','skeleton']);
});

test('При подходе к воде готовится только один житель с актуальной внешностью',async()=>{
    let loads=0;
    const ctx={performance,graphicsMode:()=>'eco',navigator:{connection:{saveData:false}},
        loadForestActor:async()=>({id:++loads}),console:{warn(){}}};
    const src=fs.readFileSync(path.join(WALK,'fishing-game.js'),'utf8');
    vm.runInNewContext(src.replace('return {open,offer,','return {anglerRequest,open,offer,'),ctx);
    const g=ctx.FishingGame,opts={hero:'mark',look:{jacket:'red'}};
    const trip=g.approachActor(opts);
    assert.equal(g.anglerRequest(opts,true,trip),trip);
    assert.equal((await trip.model).id,1);
    assert.equal((await g.anglerRequest(opts,true,trip).model).id,2);
    const pending=g.approachActor(opts);
    opts.look.jacket='blue';
    assert.notEqual(g.anglerRequest(opts,true,pending),pending);
    ctx.navigator.connection.saveData=true;
    assert.equal(g.approachActor(opts),null);
    ctx.navigator.connection.saveData=false;ctx.loadForestActor=async()=>{throw Error('unavailable');};
    const failed=g.approachActor(opts);assert.equal(await failed.model,null);
    assert.notEqual(g.anglerRequest(opts,true,failed),failed);
});

test('Отказ записи улова, повторное нажатие и кнопка от предыдущей рыбы не дублируют улов',()=>{
    const source=fs.readFileSync(path.join(WALK,'fishing-game.js'),'utf8');
    const start=source.indexOf('function finishCatch('),end=source.indexOf('// ---------- магазин',start);
    const error={hidden:true},card={hidden:false,querySelector:()=>error};
    let calls=0,today=0;
    const session={},fish={id:'trout',kg:2,model:{}},offer={fish};
    const env={session,current:session,showcase:offer,ui:{card},earth:{recordCatch:()=>++calls>1},
        FishingTackle:{addToday(){today++;}},bucket3d:null,renderToday(){},scene:{remove(){}},fishes:[fish],
        gear:{},weatherId:'sunny',FishSpecies:{roll(){},weight(){}},spawnFish(){},reelIn(){}};
    vm.runInNewContext(source.slice(start,end),env);
    env.finishCatch(offer,true);
    assert.equal(error.hidden,false);assert.equal(card.hidden,false);assert.equal(today,0);
    assert.equal(env.showcase,offer);
    env.finishCatch(offer,true);env.finishCatch(offer,true);
    assert.equal(card.hidden,true);assert.equal(today,1);
    env.showcase={fish};env.finishCatch(offer,true);
    assert.equal(today,1);assert.equal(calls,2);
});

test('Рыбалка на плотном экране сохраняет адаптивную чёткость Auto даже после облегчённой карты',()=>{
    const env=vm.createContext({});
    for(const file of ['render-quality.js','fishing-game.js']){
        vm.runInContext(fs.readFileSync(path.join(WALK,file),'utf8'),env);
    }
    function quality(mode,economy=true,cores=6,memory=undefined,webgl2=true){
        const display=env.fishingDisplay(mode,true,economy,{isWebGL2:webgl2,maxTextureSize:4096},
            {hardwareConcurrency:cores,deviceMemory:memory},3);
        const q=env.renderQuality(3,true,economy,4096,display.dense);
        q.configure(display.mode,393,740);
        return q;
    }
    const dense=quality('auto');
    assert.equal(dense.ratio,1.375);
    for(let i=0;i<240;i++)dense.sample(.05);
    assert.equal(dense.ratio,1.125);
    assert.equal(quality('auto',false).ratio,1.625);
    for(const low of [quality('eco'),quality('auto',true,2),quality('auto',true,6,2),
        quality('auto',true,6,4,false)]){
        assert.equal(low.ratio,1);
        assert.equal(low.reason,'manual');
    }
});

test('Дальний берег воспроизводится без участия генератора случайных событий рыбалки',()=>{
    const math=Object.create(Math);
    math.random=()=>assert.fail('не использовать Math.random при отрисовке');
    const env=vm.createContext({Math:math});
    vm.runInContext(fs.readFileSync(path.join(WALK,'fishing-water.js'),'utf8'),env);
    function trace(){
        let count=0,sum=0;
        const point=(x,y)=>{count++;sum+=x+y;};
        env.fishingTreeLine({save(){},restore(){},translate(){},scale(){},beginPath(){},
            moveTo:point,lineTo:point,closePath(){},fill(){}},2048,576,vm.runInContext('FishingWeather.evening',env));
        assert.ok(count>2048&&Number.isFinite(sum));
        return [count,sum];
    }
    assert.deepEqual(trace(),trace());
});
