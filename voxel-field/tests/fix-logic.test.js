'use strict';
// Логика заданий (22.12): тупики из game-goals/logic.md.
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const W=path.join(__dirname,'../walk'),read=f=>fs.readFileSync(path.join(W,f),'utf8');
function game({saved={},winter=false,xp=0,sold=0,gifts=true}={}){
    const store=new Map([['riverside.walk.quests.v1',JSON.stringify(saved)]]),on={};
    let clock=1e12;
    // Экран не нужен: любой элемент — заглушка, которая принимает всё.
    const node=()=>{const own=new Map();return new Proxy(function(){},{set:(_,k,v)=>(own.set(k,v),true),apply:()=>node(),
        get:(_,k)=>own.has(k)?own.get(k):k===Symbol.toPrimitive?()=>'':k==='textContent'?'':k==='open'?false:node()});};
    const family={coins:100,xp,dug:0,sown:0,picked:0,logs:0,workStart:null,tools:{},cooked:{},fishUsed:{},mealTime:{resident:0},harvest:{carrot:0}};
    const earth={family,beds:new Map(),landscape:new Map(),walls:new Map(),felled:new Set(),quantity:()=>0,touch(){},level:()=>1+Math.floor(family.xp/50)};
    const given=[];
    const ctx={console,localStorage:{getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v)},fishStock:{},location:{hash:''},
        document:{getElementById:()=>node(),createElement:()=>node(),head:node(),body:node(),addEventListener(){}},
        addEventListener:(k,f)=>(on[k]??=[]).push(f),fetch:()=>new Promise(()=>{}),setInterval(){},setTimeout(){},walkNotice(){},
        WorldWeather:{winter},BizLadder:{sold,can:()=>ctx.BizLadder.sold>=20,need:()=>20},
        Date:class extends Date{constructor(...a){super(...(a.length?a:[clock]));}static now(){return clock;}}};
    ctx.globalThis=ctx;if(gifts)ctx.WalkGifts={add:id=>given.push(id),list:()=>[...given],picture:id=>id};
    vm.createContext(ctx);vm.runInContext(read('quests.js')+';globalThis.make=createQuests;',ctx);
    const q=ctx.make(earth);
    return {q,ctx,family,earth,given,store,fire:(k,detail)=>on[k].forEach(f=>f({detail})),run(n=1){for(let i=0;i<n;i++){clock+=3000;q.tick();}}};
}
const at=(step,extra={})=>({story:{step,base:0,...extra}});

test('магазин и кафе засчитываются по входу в комнату',()=>{
    const g=game({saved:{...at(16),chains:{city:{step:1,base:null}}}});
    g.fire('city-enter',{kind:'house'});g.run();assert.equal(g.q.state.chains.city.step,1);
    g.fire('city-enter',{kind:'shop'});g.run();assert.equal(g.q.state.chains.city.step,2);
    g.fire('city-enter',{kind:'cafe'});g.run();assert.equal(g.q.state.chains.city.step,3);
    assert.equal(g.q.state.counts.insideVisits,2);
});
test('построенная раньше комната засчитана, дважды строить не нужно',()=>{
    const g=game({saved:at(9)});
    for(let i=0;i<4;i++){g.earth.landscape.set(i,{type:'foundation'});g.earth.walls.set(i,{});}
    g.run(2);assert.equal(g.q.state.story.step,11);
});
test('шаг «Собери 5 урожаев» всё ещё считает только новые',()=>{
    const g=game({saved:at(12)});g.family.picked=50;g.q.state.counts.slept=1;g.run(3);
    assert.equal(g.q.state.story.step,13);
    g.family.picked=54;g.run();assert.equal(g.q.state.story.step,13);
    g.family.picked=55;g.run();assert.equal(g.q.state.story.step,14);
});
test('старое сохранение посреди «Собери 5 урожаев» не теряет счёт',()=>{
    const g=game({saved:{story:{step:13,base:10}}});g.family.picked=15;g.run();assert.equal(g.q.state.story.step,14);
});
test('зимой новичок строит дом, весной возвращается к грядке и не повторяет шаги',()=>{
    const g=game({winter:true});
    g.family.tools.spade=true;g.run();assert.equal(g.q.state.story.step,1);assert.equal(g.q.current(),'foundation');
    for(let i=0;i<4;i++){g.earth.landscape.set(i,{type:'foundation'});g.earth.walls.set(i,{});}
    const coins=g.family.coins;g.run(2);assert.equal(g.q.current(),'bedsPlaced');assert.equal(g.family.coins,coins+45);
    g.ctx.WorldWeather.winter=false;assert.equal(g.q.current(),'dug');
    Object.assign(g.family,{dug:1,picked:1});g.family.harvest.carrot=1;g.run(3);
    assert.equal(g.q.state.story.step,4);
    g.q.state.story.step=8;g.q.state.counts.jobs=1;g.run();assert.equal(g.q.current(),'bedsPlaced','фундамент и стены пропущены');
});
test('любая еда засчитывает «Поешь»',()=>{
    const g=game({saved:at(6)});g.run();assert.equal(g.q.state.story.step,6);
    g.family.mealTime.resident=5;g.run();assert.equal(g.q.state.story.step,7);
});
test('участок под бизнес: сначала 20 продаж из корзинки, без потери шага',()=>{
    const g=game({saved:{...at(16),chains:{business:{step:1,base:null}}},sold:5});g.run();
    assert.equal(g.q.state.chains.business.step,1);
    g.ctx.BizLadder.sold=25;g.run(2);assert.equal(g.q.state.chains.business.step,1,'сами продажи участок не заменяют');
});
test('подарки за уровни приходят по одному и только со складом подарков',()=>{
    const a=game({saved:at(16),xp:500,gifts:false});a.run(3);assert.equal(a.q.state.levelGifts|0,0);
    const b=game({saved:at(16),xp:500});b.run(5);assert.deepEqual(b.given,['hall_doormat','vintage_oil_lamp']);
});
test('подарки есть в каталоге мебели, у каждой золотой медали свой',()=>{
    const ids=new Set(JSON.parse(read('furniture/catalog.json')).map(i=>i.id)),c={};
    vm.createContext(c);vm.runInContext(read('quests.js')+';globalThis.r=[questLevelGifts.map(g=>g[1]),questGoldGifts,questGoals.map(g=>g.id)];',c);
    const [levels,gold,goals]=c.r;
    for(const id of [...levels,...Object.values(gold)])assert.ok(ids.has(id),id);
    for(const id of goals)assert.ok(gold[id],id);
});
test('копилка растёт и с маленькой суммой, на сервере правило то же',()=>{
    const src=read('economy.js'),c={};vm.createContext(c);
    vm.runInContext(src.slice(src.indexOf('function piggyGrowth'),src.indexOf('// Мечты: большие цели.'))+';globalThis.f=piggyGrowth;',Object.assign(c,{economyRules:{piggyCap:2000,piggyRate:.03}}));
    assert.deepEqual([0,1,10,100,9000].map(c.f),[0,1,1,3,60]);
    assert.match(fs.readFileSync(path.join(__dirname,'../../supabase/wallet.sql'),'utf8'),/greatest\(1, floor\(least\(v_piggy, 2000\) \* 0\.03\)\)/);
});
test('опыт начисляется только существующим навыкам',()=>{
    const known=new Set([...read('skills.js').matchAll(/^    (\w+):\{icon:/gm)].map(m=>m[1]));
    for(const f of fs.readdirSync(W).filter(f=>f.endsWith('.js')))
        for(const m of read(f).matchAll(/addXp\?*\.?\(([^\n]*?),/g))for(const id of m[1].matchAll(/(?<!===)'(\w+)'/g))assert.ok(known.has(id[1]),f+': '+id[1]);
});
