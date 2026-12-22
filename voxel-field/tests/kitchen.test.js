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
test('Рецепт использует указанный улов, старые блюда и новая еда сохраняются',()=>{
    const {earth:e,reload}=kitchen();
    assert.ok(e.cook('fishSoupCooked','mark'));
    assert.equal(e.quantity('perch'),0);assert.equal(e.quantity('pike'),1);
    assert.equal(e.quantity('carrot'),0);
    assert.equal(e.cook('fishSoupCooked','mark'),false);
    const next=reload();
    assert.equal(next.quantity('salmonCooked'),1);
    assert.equal(next.quantity('fishSoupCooked'),1);
    assert.equal(next.quantity('perch'),0);
    assert.ok(next.useFood('fishSoupCooked','eat','mark'));
    assert.equal(next.satiety('mark'),74);
    assert.ok(next.useFood('pike','cook','mark'));
    assert.equal(next.quantity('pikeCooked'),1);
});
test('Нет ингредиентов или сохранение недоступно — продукты, блюда и опыт не меняются',()=>{
    const {earth:e,ctx,xp}=kitchen();
    assert.equal(e.cook('jamCooked','mark'),false);
    assert.equal(e.cook('constructor','mark'),false);
    ctx.localStorage.setItem=()=>{throw Error('quota');};
    assert.equal(e.cook('fishSoupCooked','mark'),false);
    assert.equal(e.quantity('carrot'),1);assert.equal(e.quantity('perch'),1);
    assert.equal(e.quantity('fishSoupCooked'),0);assert.equal(xp(),0);
});
test('Двойная порция омлета расходует продукты ровно один раз',()=>{
    const {earth:e,ctx,xp}=kitchen();
    ctx.Skills.lucky=()=>true;
    assert.ok(e.cook('omeletCooked','mark'));
    assert.equal(e.quantity('egg'),0);assert.equal(e.quantity('tomato'),0);
    assert.equal(e.quantity('omeletCooked'),2);
    assert.equal(e.cook('omeletCooked','mark'),false);
    assert.equal(xp(),6);assert.ok(e.useFood('omeletCooked','sell','mark'));
    assert.equal(e.quantity('omeletCooked'),1);
});
test('Обед в городе сохраняет баланс и сытость выбранного героя без выдачи блюда в рюкзак',()=>{
    const {earth:e,reload,xp}=kitchen(),balance=e.family.coins;
    assert.ok(e.orderMeal('cafe',0,'mark'));
    assert.ok(e.orderMeal('bakery',0,'mark'));
    assert.equal(e.quantity('omeletCooked'),0);
    assert.equal(e.quantity('egg'),2);
    assert.equal(xp(),0);
    const next=reload();
    assert.equal(next.family.coins,balance-16);
    assert.equal(next.satiety('mark'),78);
    assert.equal(next.satiety('resident'),45);
    assert.ok(next.orderMeal('cafe',2,'mark'));
    assert.equal(next.satiety('mark'),100);
    assert.equal(next.orderMeal('bakery',0,'mark'),false);
    assert.equal(next.family.coins,balance-36);
});
test('Если оплатить еду нельзя, у героя остаются прежние деньги и сытость',()=>{
    const {earth:e,ctx}=kitchen();
    for(const style of ['shop','constructor','__proto__'])assert.equal(e.orderMeal(style,0,'mark'),false);
    assert.equal(e.orderMeal('cafe',-1,'mark'),false);
    e.family.coins=3;
    assert.equal(e.orderMeal('bakery',0,'mark'),false);
    assert.equal(e.family.coins,3);
    e.family.coins=30;
    ctx.localStorage.setItem=()=>{throw Error('quota');};
    assert.equal(e.orderMeal('cafe',1,'mark'),false);
    assert.equal(e.family.coins,30);
    assert.equal(e.satiety('mark'),45);
    assert.equal(e.family.mealTime.mark,0);
});
test('Оплаченная еда в городе сбрасывает счётчик голода, не затрагивая другие потребности',()=>{
    const {earth:e,reload}=kitchen();
    Object.assign(e.needs('mark'),{elapsed:180,toilet:41,clean:37});
    e.saveNeeds('mark');
    assert.equal(e.satiety('mark'),35);
    e.family.coins=3;
    assert.equal(e.orderMeal('bakery',0,'mark'),false);
    assert.equal(e.needs('mark').elapsed,180);
    e.family.coins=20;
    assert.ok(e.orderMeal('cafe',0,'mark'));
    const next=reload();
    assert.equal(next.satiety('mark'),60);
    assert.equal(next.needs('mark').elapsed,0);
    assert.equal(next.needs('mark').toilet,41);
    assert.equal(next.needs('mark').clean,37);
});

test('Домашняя книга: 12 блюд, уровень проверяется при списании, остатки сохраняются',()=>{
    const {earth:e,reload,ctx,xp}=kitchen();
    const recipes=vm.runInContext('kitchenRecipes',ctx);
    const featured=Object.keys(recipes).filter(id=>!recipes[id].fish&&id!=='jamCooked');
    assert.equal(featured.length,12);
    const coins=e.family.coins;
    for(const id of featured){
        assert.ok(fs.existsSync(path.join(WALK,'icons/dishes',id+'.webp')),id);
        if(!recipes[id].level)continue;
        const keys=Object.keys(recipes[id].ingredients);
        for(const k of keys)e.family.harvest[k]=1;
        ctx.Skills.level=()=>recipes[id].level-1;
        assert.equal(e.cook(id,'mark'),false);
        for(const k of keys)assert.equal(e.quantity(k),1);
        ctx.Skills.level=()=>recipes[id].level;
        assert.equal(e.cook(id,'mark'),true,id);
        for(const k of keys)assert.equal(e.quantity(k),0);
        assert.equal(reload().quantity(id),1);
    }
    assert.equal(xp(),42);
    assert.equal(e.family.coins,coins);
    assert.equal(reload().quantity('salmonCooked'),1);
});
