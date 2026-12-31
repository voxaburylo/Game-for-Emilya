'use strict';
// «Довести до идеала» 31.12.2026: чужой дом в заданиях, тупик с землёй, зимние желания, картинки вместо слов.
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const W=path.join(__dirname,'../walk'),read=f=>fs.readFileSync(path.join(W,f),'utf8');
function game({saved={},homestead,land,furniture=[],roof=false}={}){
    const store=new Map([['riverside.walk.quests.v1',JSON.stringify(saved)],['riverside.walk.furniture.v1',JSON.stringify(furniture)]]);
    let clock=1e12;
    const node=()=>{const own=new Map();return new Proxy(function(){},{set:(_,k,v)=>(own.set(k,v),true),apply:()=>node(),
        get:(_,k)=>own.has(k)?own.get(k):k===Symbol.toPrimitive?()=>'':k==='textContent'?'':k==='open'?false:node()});};
    const family={coins:100,xp:0,dug:0,sown:0,picked:0,logs:0,workStart:null,tools:{},cooked:{},fishUsed:{},mealTime:{resident:0},harvest:{carrot:0}};
    const earth={family,beds:new Map(),landscape:new Map(),walls:new Map(),felled:new Set(),quantity:()=>0,touch(){},level:()=>1};
    const ctx={console,localStorage:{getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v)},fishStock:{},location:{hash:''},
        document:{getElementById:()=>node(),createElement:()=>node(),head:node(),body:node(),addEventListener(){}},
        addEventListener(){},fetch:()=>new Promise(()=>{}),setInterval(){},setTimeout(){},walkNotice(){},walkRoofs:{any:roof},
        Homestead:homestead,riversideLand:land,
        Date:class extends Date{constructor(...a){super(...(a.length?a:[clock]));}static now(){return clock;}}};
    ctx.globalThis=ctx;vm.createContext(ctx);
    vm.runInContext(read('quests.js')+';globalThis.make=createQuests;globalThis.T={storySteps,questChains,questArt,questDoors};',ctx);
    const q=ctx.make(earth);
    return {q,ctx,earth,run(n=1){for(let i=0;i<n;i++){clock+=3000;q.tick();}}};
}
const neighbour={foreign:x=>x>10,foreignWall:w=>w.x>10};
function house(g,x){for(let i=0;i<14;i++){g.earth.landscape.set(x+':'+i,{type:'foundation',x,z:i});g.earth.walls.set(x+':'+i,{axis:'x',x,z:i});}}

test('дом соседа не проходит за новичка «Залей фундамент» и «Поставь стены»',()=>{
    const g=game({saved:{story:{step:9,base:0}},homestead:neighbour});
    house(g,20);g.run(4);assert.equal(g.q.state.story.step,9);
    house(g,2);g.run(4);assert.ok(g.q.state.story.step>9,'свой дом засчитан');
});
test('крыша и мебель соседа не дают монет за «Свой дом»',()=>{
    const g=game({saved:{story:{step:16,base:0}},homestead:neighbour,roof:true,furniture:Array.from({length:12},()=>({id:'sofa_03',x:20,z:3}))});
    house(g,20);g.run(3);assert.equal(g.q.state.chains.house?.step||0,0);
    house(g,2);g.run(3);assert.equal(g.q.state.chains.house.step,2);
});
test('вся земля вокруг занята: «Своё дело» идёт дальше',()=>{
    const make=buyable=>game({saved:{story:{step:16,base:0}},homestead:{...neighbour,loaded:true,visiting:false,mine:new Set(['a'])},
        land:{lots:()=>({home:[{id:'b',buyable}],business:[]})}});
    const free=make(true);free.run(2);assert.equal(free.q.state.chains.business?.step||0,0);
    const full=make(false);full.run(2);assert.equal(full.q.state.chains.business.step,1);
});
test('у каждого шага заданий есть картинка, и файл на месте',()=>{
    const {T}=game().ctx,steps=[...T.storySteps,...T.questChains.flatMap(c=>c.steps)];
    assert.ok(steps.length>50);
    for(const s of steps)assert.ok(s.pic||T.questArt[s.count],s.title);
    for(const src of [...Object.values(T.questArt),...Object.values(T.questDoors),...steps.map(s=>s.pic).filter(Boolean)])
        assert.ok(fs.existsSync(path.join(W,src)),src);
    for(const s of steps)if(s.open&&T.questDoors[s.open]===undefined)assert.ok(['cook','fest'].includes(s.open),'кнопка без картинки: '+s.open);
});
test('зимой не просят ягод, рыбы и огорода',()=>{
    const src=read('mood.js'),set=src.match(/summerWishes=new Set\(\[([^\]]+)\]/)[1];
    const ids=[...src.matchAll(/\{id:'(\w+)'/g)].map(m=>m[1]);
    for(const id of set.match(/\w+/g))assert.ok(ids.includes(id),id);
    assert.match(src,/filter\(w=>!wishAsleep\(w\)/);
});
test('кнопки профессий: картинка крупно, цена и оплата монеткой, цены не изменились',()=>{
    const ctx={document:{},console};ctx.globalThis=ctx;vm.createContext(ctx);
    vm.runInContext(read('profession-panel.js')+';globalThis.L=tradeLabel;',ctx);
    const buy=ctx.L('🚛 Купить грузовик · ₵ 95');
    assert.match(buy,/tr-pic[^>]*>🚛</);assert.match(buy,/tr-word">Купить грузовик</);assert.match(buy,/tr-coin"[^]*95</);
    assert.match(ctx.L('🧾 Рассчитать гостя · +₵ 21'),/tr-coin plus"[^]*\+21/);
    assert.match(ctx.L('Аренда · 🪵 Дрова для кафе · Перевал · ₵ 7'),/tr-pic[^>]*>🪵</);
    assert.match(ctx.L('⛽ Полный бак · −₵ 3 из оплаты'),/−3/);
    assert.match(ctx.L('Вернуться на поле'),/^<span class="tr-word">/);
});
