'use strict';
// 21.12 (ветка claude/fix-money): один «Бизнес» и одна цена продажи.
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {WALK}=require('../tools/harness');
const {createLadder}=require('../walk/biz-ladder.js');

test('Лестница показывает ту же цену, что окно дела (не примерную из prices.js)',()=>{
    const l=createLadder({steps:[{id:'city',price:640,need:0},{id:'company',price:2560,need:0,stars:3}]});
    assert.equal(l.view().find(s=>s.id==='city').price,640);
    l.register('city',{done:()=>false,price:()=>280});
    l.register('company',{done:()=>false,price:()=>0});
    assert.equal(l.view().find(s=>s.id==='city').price,280,'самое дешёвое дело в городе');
    assert.equal(l.view().find(s=>s.id==='company').price,2560,'нет своей цены — остаётся примерная');
});

function earthWithStock(){
    const values=new Map([['riverside.walk.earth.v1',JSON.stringify({family:{coins:100,harvest:{carrot:5,tomato:2}}})]]);
    const el=()=>({children:[],style:{},append(){},setAttribute(){},addEventListener(){}});
    const ctx=vm.createContext({console,Math,Date,CustomEvent:class{},addEventListener(){},dispatchEvent(){},walkNotice(){},
        document:{body:el(),head:el(),createElement:el,getElementById:()=>null},setInterval(){},setTimeout(){},
        localStorage:{getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,v)}});
    for(const file of ['prices','river','turned-soil','earth'])
        vm.runInContext(fs.readFileSync(path.join(WALK,file+'.js'),'utf8'),ctx,{filename:file});
    const world={x:-24,z:-24,width:50,depth:50,plants:[],heights:Array(2500).fill(29)};
    return ctx.forestEarth(world);
}
test('Телефон платит столько же, сколько заказ города у прилавка',()=>{
    const earth=earthWithStock();
    const q=earth.quote('carrot');
    assert.ok(q.need>0&&q.premium>0,'городу не хватает моркови — есть доплата');
    assert.equal(earth.sellPrice('carrot'),q.price);
    const before=earth.family.coins;
    assert.ok(earth.useFood('carrot','sell','resident'));
    assert.equal(earth.family.coins-before,q.price,'через телефон пришла цена заказа');
    assert.equal(earth.sellPrice('carrot'),earth.quote('carrot').price,'после продажи цены снова совпадают');
});
