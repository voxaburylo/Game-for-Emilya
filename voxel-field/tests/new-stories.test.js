'use strict';
// Истории про питомца, гонки и школу (quests.js, 22.12): дела засчитываются, награда — вещь, а не монеты.
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const W=path.join(__dirname,'../walk'),read=f=>fs.readFileSync(path.join(W,f),'utf8');
function game({store:start={},gifts=true}={}){
    const store=new Map(Object.entries(start).map(([k,v])=>[k,JSON.stringify(v)])),on={};
    let clock=1e12;
    const node=()=>{const own=new Map();return new Proxy(function(){},{set:(_,k,v)=>(own.set(k,v),true),apply:()=>node(),
        get:(_,k)=>own.has(k)?own.get(k):k===Symbol.toPrimitive?()=>'':k==='textContent'?'':k==='open'?false:node()});};
    const family={coins:100,xp:0,dug:0,sown:0,picked:0,logs:0,workStart:null,tools:{},cooked:{},fishUsed:{},mealTime:{},harvest:{carrot:0}};
    const earth={family,beds:new Map(),landscape:new Map(),walls:new Map(),felled:new Set(),quantity:()=>0,touch(){},level:()=>1};
    const given=[];
    const ctx={console,localStorage:{getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v)},fishStock:{},location:{hash:''},
        document:{getElementById:()=>node(),createElement:()=>node(),head:node(),body:node(),addEventListener(){}},
        addEventListener:(k,f)=>(on[k]??=[]).push(f),fetch:()=>new Promise(()=>{}),setInterval(){},setTimeout(){},walkNotice(){},
        Date:class extends Date{constructor(...a){super(...(a.length?a:[clock]));}static now(){return clock;}}};
    ctx.globalThis=ctx;
    const allow=()=>{ctx.WalkGifts={add:id=>given.push(id),list:()=>given,picture:id=>id};};
    if(gifts)allow();
    vm.createContext(ctx);vm.runInContext(read('quests.js')+';globalThis.make=createQuests;globalThis.chains=questChains;',ctx);
    const q=ctx.make(earth);
    return {q,ctx,family,given,allow,put:(k,v)=>store.set(k,JSON.stringify(v)),fire:(k,detail)=>on[k].forEach(f=>f({detail})),
        step:id=>q.state.chains[id].step,run(n=1){for(let i=0;i<n;i++){clock+=3000;q.tick();}},days(n){clock+=n*864e5;},get now(){return clock;}};
}
const PETS='riverside.walk.pets.v1',FURN='riverside.walk.furniture.v1',SCHOOL='riverside.walk.school.v1';

test('питомец: завёл, миска, лежанка, дружба и три дня вместе',()=>{
    const g=game();g.run();assert.equal(g.step('pets'),0);
    const pet={kind:'cat',love:30,born:g.now};
    g.put(PETS,{pets:[pet]});g.run();assert.equal(g.step('pets'),1);
    g.put(FURN,[{id:'pet_bowl'},{id:'pet_bed'}]);g.run(3);assert.equal(g.step('pets'),3,'дружбы 30 мало');
    pet.love=62;g.put(PETS,{pets:[pet]});g.run();assert.equal(g.step('pets'),4);
    g.days(2);g.run();assert.equal(g.step('pets'),4);
    g.days(1);const coins=g.family.coins;g.run(3);
    assert.equal(g.step('pets'),5);assert.equal(g.family.coins,coins,'монет за историю нет');
    assert.deepEqual(g.given,['sofa_03']);
});
test('гонки: одиночный заезд не победа, соперники и место считаются',()=>{
    const g=game();
    g.fire('race-done',{kind:'asphalt',place:1,rivals:0});g.run(4);assert.equal(g.step('race'),1);
    g.fire('race-done',{kind:'drift',place:1,rivals:0});g.run(4);assert.equal(g.step('race'),2,'без соперников дальше нельзя');
    g.fire('race-done',{kind:'asphalt',place:3,rivals:3});g.run(4);assert.equal(g.step('race'),3);
    g.fire('race-done',{kind:'asphalt',place:2,rivals:3});g.run(4);assert.equal(g.step('race'),4);
    g.fire('race-done',{kind:'asphalt',place:1,rivals:3});g.run(4);assert.equal(g.step('race'),5);
    assert.deepEqual(g.given,['metal_tool_chest']);
});
test('школа: вход, урок, пятёрка и все предметы',()=>{
    const g=game();g.fire('city-enter',{kind:'school'});g.run(2);assert.equal(g.step('school'),1);
    g.put(SCHOOL,{kids:{},player:{grades:[{s:'math',g:4}],next:{math:1}}});g.run(2);assert.equal(g.step('school'),2);
    g.put(SCHOOL,{kids:{},player:{grades:[{s:'math',g:5}],next:{math:1,read:1}}});g.run(3);assert.equal(g.step('school'),3);
    g.put(SCHOOL,{kids:{},player:{grades:[{s:'math',g:5}],next:{a:1,b:1,c:1,d:1,e:1,f:1}}});g.run(5);
    assert.equal(g.step('school'),5);assert.deepEqual(g.given,['wooden_bookshelf_worn']);
});
test('вещь за историю не теряется, если склада подарков ещё нет',()=>{
    const g=game({gifts:false});
    for(const d of [{kind:'drift',place:1,rivals:3}])g.fire('race-done',d);
    g.run(8);assert.equal(g.step('race'),5);assert.deepEqual(g.given,[]);
    g.allow();g.run(3);assert.deepEqual(g.given,['metal_tool_chest']);
});
test('у новых историй есть картинки, вещи и нет монет',()=>{
    const {ctx}=game(),list=ctx.chains.filter(c=>c.thing);assert.equal(list.length,3);
    for(const c of list){
        assert.ok(fs.existsSync(path.join(W,'furniture/thumbs',c.thing+'.jpg')));
        for(const s of c.steps){assert.ok(fs.existsSync(path.join(W,s.pic)),s.pic);assert.ok(!s.coins);}
    }
});
test('финиш гонки сообщает заданиям место и число соперников',()=>{
    assert.match(read('race-track.js'),/raceAward\(race,places,earth\);[\s\S]{0,500}CustomEvent\('race-done'/);
});
