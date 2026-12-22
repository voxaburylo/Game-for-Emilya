'use strict';
// Баланс экономики (19.12.2026): огород больше не перебивает всё остальное,
// грядок не больше лимита, бизнес окупается, стройка оставляет монеты на инструменты.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {load,WALK}=require('../tools/harness');

function setup({prices=true,coins=300}={}){
    const {ctx,world}=load();
    const values=new Map();
    ctx.localStorage={getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,v)};
    if(prices)vm.runInContext(fs.readFileSync(path.join(WALK,'prices.js'),'utf8'),ctx);
    for(const file of ['turned-soil','earth','property'])
        vm.runInContext(fs.readFileSync(path.join(WALK,file+'.js'),'utf8'),ctx,{filename:file+'.js'});
    const earth=ctx.forestEarth(world);earth.family.coins=coins;
    return {ctx,earth};
}

test('Огород: 3–5 ₵ в минуту с грядки, долгие овощи выгоднее быстрых',()=>{
    const {ctx}=setup();
    const crops=vm.runInContext('gardenCrops',ctx);
    const perMin=c=>(c.sale-c.price)/c.seconds*60;
    for(const [id,c] of Object.entries(crops)){
        const r=perMin(c);
        assert.ok(r>=2.5&&r<=5.5,id+': '+r.toFixed(1)+' ₵/мин');
    }
    assert.ok(perMin(crops.watermelon)>perMin(crops.lettuce));
    assert.ok(perMin(crops.pumpkin)>perMin(crops.beet));
    // Полный огород на старте (8 грядок) — в пределах цели 20–40 ₵/мин.
    const best=Math.max(...Object.values(crops).map(perMin));
    assert.ok(best*8<=40);
});

test('Грядок у дома 8 и ещё 6 за каждый докупленный участок',()=>{
    const {ctx,earth}=setup();
    assert.equal(earth.bedLimit(),8);
    assert.equal(earth.bedRoom(),8-earth.beds.size);
    ctx.riversideLand={lots:()=>({home:[{owned:true},{owned:true},{owned:true},{owned:false}]})};
    assert.equal(earth.bedLimit(),20);
    // Без prices.js — те же числа.
    const plain=setup({prices:false});
    assert.equal(plain.earth.bedLimit(),8);
});

test('Выделение «Вскопать» берёт не больше клеток, чем осталось места',()=>{
    const {ctx}=setup();
    const plan=vm.runInContext('gardenAreaPlan',ctx);
    const earth={family:{tools:{spade:true}},bedAt:()=>null,landscapeAt:()=>null,workable:()=>true,bedRoom:()=>2};
    const cells=[{x:0,z:0},{x:1,z:0},{x:2,z:0},{x:3,z:0}];
    assert.equal(plan(earth,'dig',cells).items.length,2);
    assert.equal(plan({...earth,bedRoom:()=>0},'dig',cells).items.length,0);
});

test('Стройка не тратит последние 30 ₵, пока нет лопаты, удочки и топора',()=>{
    const {earth}=setup({coins:40});
    const f=earth.family;f.tools={};
    assert.equal(earth.buildShort(15),5);
    assert.match(earth.buildReason(15),/на инструменты/);
    assert.equal(earth.payBuild(15),false);assert.equal(f.coins,40);
    assert.equal(earth.payBuild(10),true);assert.equal(f.coins,30);
    f.tools={spade:true,rod:true,axe:true};
    assert.equal(earth.buildShort(25),0);
    assert.equal(earth.payBuild(25),true);assert.equal(f.coins,5);
    assert.equal(earth.buildShort(-10),0);
});

test('Бизнес и аренда окупаются меньше чем за 2 часа, касса копит 72 минуты',()=>{
    const {ctx}=setup();
    const book=vm.runInContext('PropertyBook',ctx);
    for(const [id,s] of Object.entries(book.catalog)){
        const perShift=s.team?s.rate-3:s.rent;          // один помощник с самой низкой зарплатой
        const minutes=s.price/(perShift/3);
        assert.ok(minutes<=110,id+': '+Math.round(minutes)+' мин');
    }
});

test('Подработки платят по prices.js',()=>{
    const {ctx}=setup();
    for(const f of ['odd-jobs','litter'])vm.runInContext(fs.readFileSync(path.join(WALK,f+'.js'),'utf8'),ctx,{filename:f+'.js'});
    assert.equal(vm.runInContext('oddJobPay',ctx),40);
    assert.equal(vm.runInContext('litterJobPay',ctx),30);
    assert.equal(vm.runInContext('gardenContract.pay',ctx),48);
});

test('Профессии: на первом уровне ни одна работа не платит в разы больше других',()=>{
    const {ctx}=setup();
    const p=vm.runInContext('GameBalance.professions',ctx);
    assert.ok(p.doctor.room<=12&&p.cook.dish<=20,'врач и повар не обгоняют остальных');
    // Врач с выездом и премией мастера — не больше, чем водитель за дальний рейс с премией.
    assert.ok(p.doctor.room+p.doctor.call+p.doctor.call7+p.doctor.master<=p.driver.trip+2*p.driver.step+p.driver.master);
});
