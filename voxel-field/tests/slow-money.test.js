'use strict';
// Умеренное замедление заработка (22.12.2026): игру нельзя скупить за три дня,
// но у детей ничего не отнимается: ни монеты, ни дела, ни уровни профессий.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {load,WALK}=require('../tools/harness');
const DAY=24*3600*1000,KEY='riverside.walk.earth.v1';

function setup(family={}){
    const {ctx,world}=load();
    const values=new Map([[KEY,JSON.stringify({family:{coins:100000,starterBudget:true,buildBudget:true,harvest:{},...family}})]]);
    let blocked=false,time=1700000000000;
    ctx.localStorage={getItem:k=>values.get(k)??null,setItem(k,v){if(blocked)throw Error('quota');values.set(k,v);}};
    for(const f of ['prices','turned-soil','earth','professions','property'])
        vm.runInContext(fs.readFileSync(path.join(WALK,f+'.js'),'utf8'),ctx,{filename:f+'.js'});
    const book=vm.runInContext('PropertyBook',ctx),jobs=vm.runInContext('Professions',ctx);
    const open=()=>{const earth=ctx.forestEarth(world);return {earth,f:earth.family,g:book.create(earth,()=>time)};};
    return {ctx,values,book,jobs,open,...open(),block:v=>blocked=v,advance:n=>time+=n,now:()=>time};
}
const rich=(t)=>Object.fromEntries(t.book.keys.map(id=>[id,t.book.catalog[id].team
    ?{rooms:2,gear:3,stars:3,taken:0,last:t.now(),staff:[0,1,2].map(i=>({id:i,wage:3,trained:true}))}
    :{rooms:0,gear:0,repairs:2,letOut:true,taken:0,last:t.now(),staff:[]}]));

test('Все дела и жильё вместе приносят без игрока не больше 400 ₵ в день',()=>{
    const t=setup();t.f.properties=rich(t);
    // Начать первую смену и аренду, как это делает кнопка в игре.
    for(const id of t.book.keys){
        if(t.book.catalog[id].team)t.g.act(id,'wage',{id:0,wage:3});
        else{t.f.properties[id].letOut=false;assert.ok(t.g.act(id,'rent',true).ok);}
    }
    for(let day=0;day<3;day++){
        const before=t.f.coins;
        for(let i=0;i<24;i++){t.g.collectAll();t.advance(DAY/24);}
        const got=t.f.coins-before;
        assert.ok(got<=400,'день '+(day+1)+': '+got);
        if(day)assert.ok(got>=300,'касса работает: '+got);
    }
});
test('Одно дело семейный предел не трогает, доля не попадает в сохранение',()=>{
    const t=setup();t.f.properties={farm:rich(t).farm};
    const s=t.book.catalog.farm,p=t.g.read('farm');
    assert.equal(p.share,undefined);assert.equal(t.book.dayCap(s,p),Math.round(280*.125+756*.055));
    t.f.properties=rich(t);assert.ok(t.g.read('farm').share<1);
    t.g.act('farm','wage',{id:0,wage:3});
    assert.ok(!t.values.get(KEY).includes('"share"'));
});
test('Очередь заказов одна на все дела и подработку',()=>{
    const t=setup();t.f.properties=rich(t);
    assert.ok(t.g.act('farm','order',0).ok);
    assert.equal(t.g.act('cafe','order',0).ok,false);
    assert.equal(t.g.act('farm','order',1).ok,false);
    assert.ok(t.g.helper().nextOrder>t.now());
    t.advance(45000);
    assert.ok(t.g.act('cafe','order',0).ok);
});
test('Заказ стоит 8–14 ₵ у любого дела',()=>{
    const t=setup(),all=rich(t);
    for(const id of t.book.keys.filter(k=>t.book.catalog[k].team)){
        const s=t.book.catalog[id];
        assert.equal(t.book.orderPay(s,{gear:0,staff:[]}),8);
        assert.equal(t.book.orderPay(s,all[id]),14);
    }
});
test('Часы, переведённые вперёд и обратно, не закрывают заказы надолго',()=>{
    const t=setup();t.f.properties=rich(t);
    t.f.propertyWork={orders:1,nextOrder:t.now()+30*DAY};
    assert.ok(t.g.read('farm').nextOrder<=t.now()+45000);
});
test('Награды дня: сначала полная, потом меньше; завтра снова полная',()=>{
    const t=setup();
    assert.deepEqual([1,2,3].map(()=>t.earth.earnDaily('monster',300)),[300,60,60]);
    assert.deepEqual([1,2].map(()=>t.earth.earnDaily('record',30)),[30,0]);
    assert.equal(t.f.coins,100000+300+120+30);
    const again=t.open();
    assert.equal(again.earth.dailyPay('monster',300),60);          // перезапуск счёт не сбрасывает
    again.f.paid.day--;assert.equal(again.earth.dailyPay('monster',300),300);
});
test('Если сохранить не удалось, награда не считается полученной',()=>{
    const t=setup(),before=t.f.paid;
    t.block(true);
    assert.equal(t.earth.earnDaily('monster',300),-1);
    assert.equal(t.f.coins,100000);assert.equal(t.f.paid,before);
});
test('«Вскопай 3 клетки»: 48 ₵ три раза в день, дальше 12 ₵',()=>{
    const t=setup({dug:0});const got=[];
    for(let i=0;i<5;i++){assert.ok(t.earth.takeWork());t.f.dug+=3;got.push(t.earth.collectPay());}
    assert.deepEqual(got,[48,48,48,12,12]);assert.equal(t.f.coins,100000+168);
});
test('Профессии: мастером становятся после 152 заказов, каждый следующий уровень дольше',()=>{
    const {jobs}=setup(),at=n=>jobs.level({done:n});
    assert.deepEqual([0,2,3,8,151,152].map(at),[1,1,2,3,9,10]);
    assert.deepEqual({...jobs.climb({done:5})},{have:2,need:5});assert.equal(jobs.climb({done:152}),null);
});
test('Уровень, набранный по старому правилу, остаётся и растёт дальше',()=>{
    const t=setup(),old=n=>t.jobs.read({version:1,cook:{done:n}});
    for(let n=0;n<=12;n++)assert.equal(t.jobs.level(old(n).cook),Math.min(10,n+1),'было заказов '+n);
    const once=old(4),twice=t.jobs.read(JSON.parse(JSON.stringify(once)));
    assert.equal(twice.cook.gift,once.cook.gift);assert.equal(t.jobs.level(twice.cook),5);
    // Новый ребёнок подарка не получает.
    const fresh=t.jobs.read(undefined);fresh.cook.done=4;
    assert.equal(t.jobs.level(t.jobs.read(JSON.parse(JSON.stringify(fresh))).cook),2);
});
test('Повар: с каждым уровнем за блюдо остаётся не меньше, чем раньше',()=>{
    const {jobs,ctx}=setup(),pay=vm.runInContext('GameBalance.professions',ctx),c=pay.cook;
    let last=0;
    for(let l=1;l<=10;l++){
        const food=2*c.food[l>=9?3:l>=5?2:l>=2?1:0];
        const net=c.dish+c.heat+(l>=7?c.tip7:l>=4?c.tip4:0)+(l>=10?c.master:0)+pay.level.cook[l-1]-food;
        assert.ok(net>=last,'уровень '+l+': '+net+' после '+last);last=net;
    }
    assert.ok(jobs);
});
