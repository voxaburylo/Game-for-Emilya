'use strict';
// Счёт за дом (свет, вода, налог) не держит ребёнка на 30 ₵ (20.12.2026):
// долг не копится больше чем за один день, а счёт берёт не больше половины заработка.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const WALK=path.join(__dirname,'..','walk');

function fakeEl(){
    const e={children:[],style:{},hidden:false,classList:{add(){},remove(){},toggle(){}},
        append(...k){e.children.push(...k);},after(){},setAttribute(){},addEventListener(){},
        replaceChildren(...k){e.children=k;},querySelector:()=>null,querySelectorAll:()=>[],contains:()=>false,focus(){}};
    Object.defineProperty(e,'firstChild',{get:()=>e.children[0]||fakeEl.blank});
    return e;
}
fakeEl.blank={style:{},replaceChildren(){}};

function setup({coins,area,pending=0,lastDay}){
    const values=new Map(),notes=[];
    const ctx={console,Math,JSON,Date,Object,Array,Number,String,setTimeout:()=>0,setInterval:()=>0,
        document:{createElement:fakeEl,head:fakeEl(),body:fakeEl(),getElementById:()=>null,activeElement:null},
        addEventListener(){},dispatchEvent(){},CustomEvent:class{constructor(t,o){this.type=t;this.detail=o?.detail;}},
        localStorage:{getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,v)},
        walkNotice:(t,d)=>notes.push(t+' | '+d)};
    vm.createContext(ctx);
    if(lastDay)values.set('riverside.walk.economy.v1',JSON.stringify({lastDay,pending}));
    vm.runInContext(fs.readFileSync(path.join(WALK,'prices.js'),'utf8'),ctx);
    vm.runInContext(fs.readFileSync(path.join(WALK,'economy.js'),'utf8'),ctx,{filename:'economy.js'});
    const landscape=new Map();for(let i=0;i<area;i++)landscape.set(i,{type:'foundation'});
    const earth={family:{coins,xp:0,properties:{}},landscape,touch(){}};
    const eco=vm.runInContext('createEconomy',ctx)(earth,{});
    return {eco,earth,notes};
}

test('Долг за свет не копится: ждёт оплаты не больше счёта за один день',()=>{
    // Дом 200 м² → 40 ₵ в день. Старое сохранение с долгом 500 ₵.
    const {eco}=setup({coins:30,area:200,pending:500,lastDay:'2026-12-10'});
    assert.equal(eco.state.pending,40);
});

test('Заработал 40 ₵ при 30 в кошельке — монеты растут, а не уходят все на счёт',()=>{
    const {eco,earth}=setup({coins:30,area:200,pending:40,lastDay:'2000-01-01'});
    assert.equal(eco.state.pending,40);
    earth.family.coins+=40;   // разнёс письма
    eco.tick();
    assert.equal(earth.family.coins,50,'половина заработка на счёт, половина осталась');
    assert.equal(eco.state.pending,20);
    earth.family.coins+=40;eco.tick();
    assert.equal(earth.family.coins,70);
    assert.equal(eco.state.pending,0,'счёт оплачен за два заработка');
    earth.family.coins+=40;eco.tick();
    assert.equal(earth.family.coins,110,'после оплаты всё заработанное — своё');
});

test('Если денег много, счёт оплачивается сразу, как раньше',()=>{
    const {eco,earth}=setup({coins:300,area:200,lastDay:'2000-01-01'});
    assert.equal(eco.state.pending,0);
    assert.equal(earth.family.coins,260);
});

test('Счёт при пустом кошельке подсказывает картинками, где заработать',()=>{
    const {notes}=setup({coins:30,area:200,lastDay:'2000-01-01'});
    assert.ok(notes.some(n=>/💡/.test(n)&&/🫐 ✉️ 🎣/.test(n)),notes.join('\n'));
});
