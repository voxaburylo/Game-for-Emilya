'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {load,WALK}=require('../tools/harness');
function kitchen(){
    const {ctx,world}=load();
    const data=new Map([['riverside.walk.earth.v1',JSON.stringify({family:{harvest:{egg:2,carrot:1,tomato:1},cooked:{salmonCooked:1}}})],
        ['riverside.walk.inventory.first',JSON.stringify({item:'perch',quantity:1})],
        ['riverside.walk.inventory.second',JSON.stringify({item:'pike',quantity:1})]]);
    let xp=0;
    ctx.Skills={addXp:(name,n)=>xp+=n,lucky:()=>false,bonus:()=>29,cheer(){}};
    ctx.localStorage={length:data.size,key:i=>Array.from(data.keys())[i],getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v)};
    for(const file of ['turned-soil','earth'])vm.runInContext(fs.readFileSync(path.join(WALK,file+'.js'),'utf8'),ctx);
    return {earth:ctx.forestEarth(world),reload:()=>ctx.forestEarth(world),ctx,xp:()=>xp};
}
test('Поставки фермы и огорода → скидка в кафе → расход запасов',()=>{
    const {earth:e,reload}=kitchen();
    for(const id of ['egg','egg','tomato']){
        const q=e.quote(id),balance=e.family.coins;
        assert.ok(q.premium>0);
        assert.ok(e.deliver(id,'mark',q.price));
        assert.equal(e.family.coins,balance+q.price);
    }
    const a=reload(),coins=a.family.coins;
    assert.equal(a.mealOffer('cafe',0).price,9);
    assert.ok(a.orderMeal('cafe',0,'mark',9));
    const b=reload();
    assert.equal(b.family.coins,coins-9);
    assert.equal(b.supply('egg'),0);
    assert.equal(b.supply('tomato'),0);
    assert.equal(b.mealOffer('cafe',0).price,12);
    assert.equal(b.orderMeal('cafe',0,'mark',9),false);
});
test('Улов, приготовленная еда, телефон и покупка леса',()=>{
    const {earth:e,reload}=kitchen();
    assert.ok(e.cook('fishSoupCooked','mark'));
    assert.ok(e.useFood('fishSoupCooked','sell','mark'));
    assert.equal(e.mealOffer('cafe',3).price,17);
    assert.ok(e.deliver('pike','mark',e.quote('pike').price));
    assert.equal(e.quantity('pike'),0);
    e.family.logs=1;
    assert.ok(e.useFood('log','sell','mark'));
    const a=reload();
    assert.equal(a.supply('log'),1);
    assert.equal(a.buyTimber(0),false);
    assert.ok(a.buyTimber(a.timberPrice()));
    assert.equal(a.family.logs,1);
    assert.equal(a.buyTimber(a.timberPrice()),false);
    assert.equal(reload().supply('log'),0);
});
test('Подмена цены, сбой сохранения и расход запасов со временем',()=>{
    const {earth:e,ctx}=kitchen();
    const q=e.quote('egg');
    assert.equal(e.deliver('egg','mark',q.price+1),false);
    assert.ok(e.deliver('egg','mark',q.price));
    const time=e.family.depot.egg.time;
    assert.equal(e.supply('egg',time+600000),0);
    e.family.logs=1;
    assert.ok(e.useFood('log','sell','mark'));
    const old=JSON.stringify(e.family);
    ctx.localStorage.setItem=()=>{throw Error('quota');};
    assert.equal(e.deliver('egg','mark',e.quote('egg').price),false);
    assert.equal(e.buyTimber(e.timberPrice()),false);
    assert.equal(JSON.stringify(e.family),old);
});
test('Столик и прилавок используют одну цену, один запас и одну оплату',()=>{
    const {earth:e,ctx}=kitchen();
    vm.runInContext(fs.readFileSync(path.join(WALK,'city-venues.js'),'utf8'),ctx);
    for(const id of ['egg','egg','tomato'])assert.ok(e.useFood(id,'sell','mark'));
    const order=ctx.tableOrder(e,()=> 'mark',0,()=>true);
    const balance=e.family.coins;
    assert.equal(order.meal.price,e.mealOffer('cafe',0).price);
    assert.equal(order.bite(),true);
    assert.equal(order.bite(),false);
    assert.equal(e.family.coins,balance-9);
    assert.equal(e.mealOffer('cafe',0).price,12);
});
test('Пекарня использует только нужные запасы. При ошибке они возвращаются',()=>{
    const {earth:e,ctx}=kitchen();
    e.family.harvest.wheat=1;
    e.family.harvest.raspberry=1;
    for(const id of ['wheat','raspberry'])assert.ok(e.useFood(id,'sell','mark'));
    assert.equal(e.mealOffer('bakery',1).price,7);
    assert.equal(e.mealOffer('bakery',2).price,8);
    const before=JSON.stringify(e.family);
    ctx.localStorage.setItem=()=>{throw Error('quota');};
    assert.equal(e.orderMeal('bakery',2,'mark',8),false);
    assert.equal(JSON.stringify(e.family),before);
});
