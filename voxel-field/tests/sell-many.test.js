'use strict';
// 22.12: продать сразу много (143 яблока одним касанием), а не по одной штуке.
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {WALK}=require('../tools/harness');

function game(family={}){
    const values=new Map([['riverside.walk.earth.v1',JSON.stringify({family:{coins:100,logs:8,harvest:{apple:143,carrot:9},...family}})]]);
    const el=()=>({children:[],style:{},classList:{add(){},toggle(){}},append(){},setAttribute(){},addEventListener(){}});
    let full=false;
    const now=Date.UTC(2026,11,22,12);
    class Clock extends Date{constructor(...a){super(...(a.length?a:[now]));}static now(){return now;}}
    const ctx=vm.createContext({console,Math,Date:Clock,CustomEvent:class{},addEventListener(){},dispatchEvent(){},walkNotice(){},
        document:{body:el(),head:el(),createElement:el,getElementById:()=>null},setInterval(){},setTimeout(){},
        localStorage:{getItem:k=>values.get(k)??null,setItem:(k,v)=>{if(full)throw new Error('quota');values.set(k,v);}}});
    for(const file of ['prices','river','turned-soil','earth','economy'])
        vm.runInContext(fs.readFileSync(path.join(WALK,file+'.js'),'utf8'),ctx,{filename:file});
    const xp=[];ctx.Skills={bonus:()=>1,addXp:(id,n)=>xp.push(n)};
    const earth=ctx.forestEarth({x:-24,z:-24,width:50,depth:50,plants:[],heights:Array(2500).fill(29)});
    ctx.Economy=ctx.createEconomy(earth);
    return {earth,ctx,xp,fail:v=>{full=v;}};
}

for(const [id,n] of [['apple',143],['carrot',9],['log',8]])test('Сразу '+n+' × '+id+' — та же сумма, что по одной',()=>{
    const many=game(),one=game(),start=many.earth.family.coins;
    const total=many.earth.saleTotal(id,n);
    assert.equal(many.earth.family.coins,start,'подсчёт ничего не продаёт');
    assert.equal(many.earth.saleTotal(id,1),many.earth.sellPrice(id));
    assert.ok(many.earth.sellMany(id,n,'resident',total));
    for(let i=0;i<n;i++)assert.ok(one.earth.useFood(id,'sell','resident'));
    assert.equal(many.earth.family.coins-start,total);
    assert.equal(many.earth.family.coins,one.earth.family.coins);
    assert.equal(many.earth.quantity(id),0);
    assert.equal(many.earth.sellPrice(id),one.earth.sellPrice(id),'рынок остыл одинаково');
    assert.equal(many.earth.supply(id),one.earth.supply(id));
    assert.equal(many.xp.reduce((a,b)=>a+b),one.xp.reduce((a,b)=>a+b));
});
test('Больше, чем есть, дробное, ноль или старая сумма — продажи нет',()=>{
    const {earth}=game(),coins=earth.family.coins;
    for(const n of [144,0,-1,1.5,NaN])assert.equal(earth.sellMany('apple',n,'resident'),false);
    assert.equal(earth.sellMany('apple',10,'resident',earth.saleTotal('apple',10)+1),false);
    assert.equal(earth.family.coins,coins);assert.equal(earth.quantity('apple'),143);
});
test('Не записалось сохранение — всё осталось как было',()=>{
    const {earth,fail}=game(),coins=earth.family.coins,price=earth.sellPrice('apple');
    fail(true);
    assert.equal(earth.sellMany('apple',50,'resident'),false);
    fail(false);
    assert.equal(earth.family.coins,coins);assert.equal(earth.quantity('apple'),143);assert.equal(earth.sellPrice('apple'),price);
});
test('Прилавок в городе берёт пачкой, но не больше места на складе',()=>{
    const {earth}=game();
    assert.equal(earth.deliver('apple','resident',earth.saleTotal('apple',100),100),false);
    assert.ok(earth.deliver('apple','resident',earth.saleTotal('apple',99),99));
    assert.equal(earth.quantity('apple'),44);
});
