'use strict';
// Лестница бизнеса, ступеньки 4–6 (19.12.2026): дело в городе, расширение,
// большая компания. Касса без игрока набирает не больше дневного предела.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {load,WALK}=require('../tools/harness');

const HOUR=3600*1000,DAY=24*HOUR;
function setup(coins=50000){
    const {ctx,world}=load();
    const values=new Map();
    ctx.localStorage={getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,v)};
    vm.runInContext(fs.readFileSync(path.join(WALK,'prices.js'),'utf8'),ctx);
    for(const file of ['turned-soil','earth','property'])
        vm.runInContext(fs.readFileSync(path.join(WALK,file+'.js'),'utf8'),ctx,{filename:file+'.js'});
    const earth=ctx.forestEarth(world);earth.family.coins=coins;
    let time=1700000000000;
    const book=vm.runInContext('PropertyBook',ctx);
    const open=()=>book.create(ctx.forestEarth(world),()=>time);
    return {ctx,earth,book,f:earth.family,g:book.create(earth,()=>time),open,advance:n=>time+=n,now:()=>time};
}
// Большое дело: три помощника с высокой зарплатой, всё оборудование, три звезды.
function bigBuilder(t,extra={}){
    t.f.properties={builder:{rooms:2,gear:2,stars:3,taken:0,last:t.now(),
        staff:[{id:0,wage:3,trained:true},{id:1,wage:3,trained:true},{id:2,wage:10,trained:true}],...extra}};
    assert.ok(t.g.act('builder','wage',{id:0,wage:3}).ok);   // сохранить начало смены
}

test('Ошибка «5000 ₵ в день»: большое дело за сутки приносит не больше дневного предела',()=>{
    const t=setup();bigBuilder(t);
    const s=t.book.catalog.builder,cap=t.book.dayCap(s,t.g.read('builder'));
    assert.ok(cap<=1200,'предел '+cap);
    const start=t.f.coins;
    for(let i=0;i<48;i++){t.advance(HOUR/2);t.g.act('builder','collect');}   // забирать каждые полчаса целые сутки
    const got=t.f.coins-start,shift=t.book.terms(s,t.g.read('builder')).net;
    assert.ok(got<=cap+shift,'за сутки '+got+' ₵ при пределе '+cap);
    assert.ok(got>=cap-shift,'касса работает: '+got);
});

test('Касса копит не больше одного дня, даже если не заходить три дня',()=>{
    const t=setup();bigBuilder(t);
    const s=t.book.catalog.builder;
    t.advance(3*DAY);
    const p=t.g.read('builder'),cap=t.book.dayCap(s,p),net=p.sales-p.pay;
    assert.ok(net<=cap+t.book.terms(s,p).net&&net>=cap-t.book.terms(s,p).net,'в кассе '+net+' при пределе '+cap);
    assert.ok(t.book.full(s,p));
    // Забрали — на следующий день касса снова наполняется.
    const before=t.f.coins;assert.ok(t.g.act('builder','collect').ok);
    assert.ok(t.f.coins-before>=cap-50);
    t.advance(DAY+HOUR*3);
    const q=t.g.read('builder');
    assert.ok(q.sales-q.pay>=cap-t.book.terms(s,q).net,'новый день: '+(q.sales-q.pay));
});

test('Старое сохранение без дневных полей читается и не теряет кассу',()=>{
    const t=setup();
    t.f.properties={farm:{rooms:0,gear:0,stars:0,taken:5,last:t.now(),sales:120,pay:9,shifts:9,
        staff:[{id:0,wage:3,trained:true}],current:{sales:14,pay:3,due:t.now()+60000,crew:1}}};
    const p=t.g.read('farm');
    assert.equal(p.sales,120);assert.equal(p.pay,9);assert.equal(p.idle,111);assert.ok(p.current);
    t.advance(HOUR*5);
    const q=t.g.read('farm'),cap=t.book.dayCap(t.book.catalog.farm,q);
    // Предел дня стал меньше (22.12), но уже накопленное остаётся у ребёнка.
    assert.ok(cap<111);
    assert.ok(q.sales-q.pay>=111&&q.sales-q.pay<=111+11,'касса '+(q.sales-q.pay)+' / '+cap);
});

test('Каждая ступенька окупается без игрока за 8–15 дней (22.12: было 2–3)',()=>{
    const t=setup(),{catalog,dayCap,invested,companyCost,gearMax}=t.book;
    assert.equal(gearMax,3);
    for(const [id,s] of Object.entries(catalog)){
        if(!s.team)continue;
        const base={rooms:0,gear:0,repairs:0,company:false},grown={...base,rooms:2,gear:3};
        const d4=dayCap(s,base),d5=dayCap(s,grown),d6=dayCap(s,{...grown,company:true});
        assert.ok(s.price/d4>=7.8&&s.price/d4<=8.2,id+' ступенька 4: '+(s.price/d4).toFixed(1)+' дня');
        assert.ok(invested(s,grown)/d5<=14.5,id+' ступенька 5: '+(invested(s,grown)/d5).toFixed(1)+' дня');
        assert.ok(d6<=1200&&d6>d5,id+' компания '+d6);
        assert.ok(companyCost(s)/d6<=14,id+' компания окупается: '+(companyCost(s)/d6).toFixed(1));
        assert.equal(s.gear[2][0],'trailer');   // грузовичок
    }
    assert.equal(companyCost(catalog.cafe),2040);
});

test('Большая компания: нужны 3 звезды, одна на семью, переживает перезапуск',()=>{
    const t=setup();
    t.f.properties={cafe:{rooms:1,gear:1,stars:2,taken:0,last:t.now(),staff:[{id:0,wage:3}]}};
    assert.equal(t.g.act('cafe','company').ok,false);
    t.f.properties.cafe.stars=3;
    const before=t.f.coins,cost=t.book.companyCost(t.book.catalog.cafe);
    const capBefore=t.book.dayCap(t.book.catalog.cafe,t.g.read('cafe'));
    assert.ok(t.g.act('cafe','company').ok);
    assert.equal(t.f.coins,before-cost);
    assert.equal(t.g.companyOf(),'cafe');
    const r=t.open();
    assert.ok(r.read('cafe').company);
    assert.ok(t.book.dayCap(t.book.catalog.cafe,r.read('cafe'))>capBefore);
    assert.equal(r.act('cafe','company').ok,false);
    assert.deepEqual({...r.ladder()},{id:'cafe',city:true,grow:true,company:true,stars:3,rooms:1,gear:1});
    // Вторая компания у той же семьи не открывается.
    t.f.properties.mill={rooms:0,gear:0,stars:3,taken:0,last:t.now(),staff:[]};
    assert.equal(t.g.act('mill','company').ok,false);
});

test('Не хватает монет на компанию — ничего не меняется',()=>{
    const t=setup(100);
    t.f.properties={farm:{rooms:0,gear:0,stars:3,taken:0,last:t.now(),staff:[]}};
    assert.equal(t.g.act('farm','company').ok,false);
    assert.equal(t.g.companyOf(),null);assert.equal(t.f.coins,100);
    assert.equal(t.g.read('farm').company,false);
});

test('Продажи дел в городе идут в счётчик лестницы',()=>{
    const t=setup(),got=[];
    t.ctx.BizLadder={addSold:(n,from)=>got.push([n,from])};
    bigBuilder(t);
    t.advance(HOUR);
    assert.ok(t.g.act('builder','collect').ok);
    assert.ok(got.length===1&&got[0][0]>0&&got[0][1]==='property',JSON.stringify(got));
});

test('Замки ступенек: дело в городе после 250 продаж, расширение после первого проекта',()=>{
    const t=setup();
    let sold=10;
    t.ctx.BizLadder={can:()=>sold>=250,need:()=>250,get sold(){return sold;},addSold(){}};
    const r=t.g.act('cafe','buy');
    assert.equal(r.ok,false);assert.match(r.why,/250/);
    assert.equal(t.g.act('flat','buy').ok,true);            // жильё без замка
    sold=250;
    assert.ok(t.g.act('cafe','buy').ok);
    sold=0;assert.ok(t.g.act('farm','buy').ok);             // уже есть дело — второе без замка
    assert.equal(t.g.act('cafe','gear',0).ok,false);
    assert.equal(t.g.act('cafe','expand',0).ok,false);
    t.f.properties.cafe.stars=1;
    assert.ok(t.g.act('cafe','gear',0).ok);
});
