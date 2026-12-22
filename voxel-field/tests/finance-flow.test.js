'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {WALK}=require('../tools/harness');
const main='riverside.walk.earth.v1',wallet='riverside.walk.economy.v1';
function element(){
    return {children:[],style:{},append(...kids){this.children.push(...kids);},replaceChildren(...kids){this.children=kids;},
        setAttribute(){},addEventListener(){},contains(){return false},querySelector(){return null},focus(){}};
}
function setup(coins=300,old={}){
    const values=new Map([[main,JSON.stringify({family:{coins,starterBudget:true,buildBudget:true}})],[wallet,JSON.stringify(old)]]);
    const body=element();
    let block='',time=1700000000000,sold=0;
    const ctx=vm.createContext({console,Math,Date,CustomEvent:class{},addEventListener(){},dispatchEvent(){},walkNotice(){},
        document:{body,head:element(),createElement:element,getElementById:()=>null},setInterval(){},setTimeout(){},
        BizLadder:{addSold:n=>sold+=n},localStorage:{getItem:k=>values.get(k)??null,setItem(k,v){if(k===block)throw Error('full');values.set(k,v)}}});
    for(const file of ['prices','river','turned-soil','earth','quarry-jobs','quarry-business','economy','professions','property'])
        vm.runInContext(fs.readFileSync(path.join(WALK,file+'.js'),'utf8'),ctx,{filename:file});
    const [book,careers]=vm.runInContext('[PropertyBook,Professions]',ctx);
    const world={x:-24,z:-24,width:50,depth:50,plants:[],heights:Array(2500).fill(29)};
    const open=()=>{
        const earth=ctx.forestEarth(world),wages=ctx.collectQuarryPay(earth),eco=ctx.createEconomy(earth,{wages}),panel=body.children.at(-1);
        function click(label){
            eco.show();
            function find(e){return (e?.textContent?.startsWith(label)||e?.title?.startsWith?.(label))?e:e?.children?.map(find).find(Boolean);}
            const b=find(panel);assert.ok(b&&!b.disabled,label);b.onclick();
        }
        return {earth,f:earth.family,eco,click,g:book.create(earth,()=>time),career:()=>careers.create(earth,()=>time)};
    };
    return {...open(),open,book,values,block:k=>block=k,advance:n=>time+=n,get sold(){return sold},now:()=>time};
}
test('За одну секунду доход и расход считаются раздельно, даже после перезапуска',()=>{
    const t=setup();
    assert.ok(t.earth.pay(-40));assert.ok(t.earth.pay(15));t.eco.tick();
    for(const x of [t,t.open()]){
        assert.equal(x.f.coins,325);assert.equal(x.eco.state.today.earned,40);assert.equal(x.eco.state.today.spent,15);
    }
});
test('Копилка не теряет и не создаёт монет при отказе записи мира и старого кошелька',()=>{
    const t=setup(100,{piggy:15});
    t.block(main);t.click('Положить');
    assert.equal(t.f.coins,100);assert.equal(t.eco.state.piggy,15);
    t.block(wallet);t.click('Положить');
    const x=t.open();
    assert.equal(x.f.coins,90);assert.equal(x.eco.state.piggy,25);
    t.block(main);x.click('Забрать всё');assert.equal(x.f.coins,90);assert.equal(x.eco.state.piggy,25);
    t.block('');x.click('Забрать всё');
    const y=t.open();assert.equal(y.f.coins,115);assert.equal(y.eco.state.piggy,0);
    assert.equal(y.eco.state.today.earned+y.eco.state.today.spent,0);
});
test('Неудачная оплата не гасит счёт, повтор не списывает дважды',()=>{
    const t=setup(30);
    t.values.set('riverside.walk.land.v1',JSON.stringify({shops:{one:{kind:'veg'}}}));
    t.eco.state.pending=5;
    assert.ok(t.earth.pay(-50));
    t.block(main);t.eco.tick();
    assert.equal(t.eco.state.pending,5);assert.equal(t.f.coins,80);
    t.block('');t.eco.tick();
    assert.equal(t.eco.state.pending,0);assert.equal(t.eco.state.payable,0);
    const x=t.open();assert.equal(x.f.coins,75);assert.equal(x.eco.state.today.bill,5);
    assert.equal(x.eco.state.today.earned,50);assert.equal(x.eco.state.today.spent,0);
});
test('Суммы с дробями и переполнением не ломают загрузку семейного кошелька',()=>{
    const t=setup();
    for(const cost of [.5,-.25,-Number.MAX_SAFE_INTEGER,NaN,Infinity])assert.equal(t.earth.pay(cost),false);
    assert.equal(t.open().f.coins,300);
});
test('Две открытые карточки одной смены не выдают зарплату повторно',()=>{
    const t=setup();
    t.f.professions={version:1,revision:42,doctor:{done:0,job:{stage:'finish',kind:0}}};
    const a=t.career(),b=t.career(),late=b.view('doctor');
    assert.ok(!a.view('doctor').run('finish').error);
    assert.ok(late.run('finish').error);assert.equal(t.f.coins,308);
    assert.equal(b.view('doctor').stage,'orders');assert.equal(t.open().f.professions.doctor.done,1);
});
test('Опыт не обнуляется после ста тысяч заказов',()=>{
    const t=setup();
    t.f.professions={version:1,doctor:{done:100000,job:{stage:'finish',kind:0}}};
    assert.ok(!t.career().view('doctor').run('finish').error);
    assert.equal(t.open().career().view('doctor').l,10);
});
test('Вложения включают компанию, доход не умножается повторно, развитие не теряется',()=>{
    const t=setup(10000);
    t.f.properties={farm:{staff:[],rooms:0,gear:3,stars:1,last:t.now()},cafe:{staff:[],rooms:1,gear:1,stars:1,last:t.now()}};
    assert.equal(t.g.ladder().grow,true);
    t.f.properties.cafe.stars=3;
    const spec=t.book.catalog.cafe,before=t.g.read('cafe'),cap=t.book.dayCap(spec,before);
    assert.ok(t.g.act('cafe','company').ok);
    const p=t.open().g.read('cafe');
    assert.equal(t.book.invested(spec,p),t.book.invested(spec,before)+2040);
    assert.ok(Math.abs(t.book.dayCap(spec,p)-1.5*cap)<=1);
    t.f.properties.farm.rooms=2;t.f.properties.farm.stars=3;
    assert.equal(t.g.ladder().id,'cafe');
});
test('Незавершённый заказ и аренда не считаются продажами бизнеса',()=>{
    const t=setup(2000);
    assert.ok(t.g.act('farm','buy').ok);
    t.block(main);assert.equal(t.g.act('farm','order',0).ok,false);assert.equal(t.sold,0);
    t.block('');assert.ok(t.g.act('farm','order',0).ok);assert.equal(t.sold,1);
    assert.ok(t.g.act('garage','buy').ok);assert.ok(t.g.act('garage','rent',true).ok);
    t.advance(t.book.shift*6);assert.ok(t.g.collectAll().ok);assert.equal(t.sold,1);
});
test('Все предприятия и аренда соблюдают дневной предел с частым и редким сбором',()=>{
    for(const frequent of [true,false]){
        const t=setup(50000);
        for(const [id,s] of Object.entries(t.book.catalog)){
            assert.ok(t.g.act(id,'buy').ok);
            assert.ok((s.team?t.g.act(id,'hire',3):t.g.act(id,'rent',true)).ok);
        }
        const ids=t.book.keys;
        for(let i=0;i<40;i++){
            t.advance(t.book.shift);
            if(frequent)t.g.collectAll();
        }
        for(const id of ids){
            const p=t.g.read(id),cap=t.book.dayCap(t.book.catalog[id],p);
            assert.equal(p.taken+p.sales-p.pay,cap,id);
            assert.equal(p.dayNet,cap,id);
        }
        t.advance(86400000);t.g.collectAll();
        const cash=t.f.coins;
        const again=t.open();
        assert.equal(again.g.collectAll().ok,false);
        assert.equal(again.f.coins,cash);
    }
});
test('Оба карьера: выплата при входе видна в отчёте, переживает отказ и не дублируется',()=>{
    const t=setup(80);
    for(const [name,n] of [['sand',40],['stone',64]]){
        t.values.set('riverside.quarry.'+name+'.v1',JSON.stringify({shift:{business:{version:1,payout:n}}}));
    }
    t.block(main);assert.equal(t.open().f.coins,80);
    t.block('');
    for(const x of [t.open(),t.open()]){
        assert.equal(x.f.coins,184);assert.equal(x.eco.state.today.earned,104);
    }
});
test('Подготовленный водитель покупает грузовик с полным увеличенным баком',()=>{
    const t=setup();t.f.professions={version:1,driver:{done:5}};
    const g=t.career();assert.ok(!g.view('driver').run('truck').error);assert.equal(g.view('driver').r.fuel,17);
});
test('Выручка кафе за заказы не расходует дневной лимит смен и не обнуляет его',()=>{
    const t=setup(5000),s=t.book.catalog.cafe;
    t.g.act('cafe','buy');t.g.act('cafe','hire',3);
    const amount=t.book.orderPay(s,t.g.read('cafe'));
    assert.ok(t.g.act('cafe','order',0).ok);
    t.advance(3600000);
    const cap=t.book.dayCap(s,t.g.read('cafe'));
    assert.equal(t.g.collectAll().amount,amount+cap);
    assert.ok(t.g.act('cafe','order',1).ok);assert.equal(t.g.collectAll().amount,amount);
    t.advance(3600000);assert.equal(t.g.collectAll().ok,false);
});
test('Пауза между двумя тиками не должна отнимать вторую половину зарплаты',()=>{
    const t=setup(30);
    t.values.set('riverside.walk.land.v1',JSON.stringify({shops:{one:{kind:'veg'}}}));
    t.eco.state.pending=5;
    assert.ok(t.earth.pay(-8));t.eco.tick();t.eco.tick();
    assert.equal(t.f.coins,34);assert.equal(t.eco.state.pending,1);
    const x=t.open();assert.equal(x.f.coins,34);x.earth.pay(-2);x.eco.tick();
    assert.equal(x.f.coins,35);assert.equal(x.eco.state.pending,0);
});
test('Проценты нового дня сохраняются сразу и не начисляются дважды при загрузке',()=>{
    const yesterday=new Date();
    yesterday.setDate(yesterday.getDate()-1);
    const lastDay=[yesterday.getFullYear(),yesterday.getMonth()+1,yesterday.getDate()].map(x=>String(x).padStart(2,'0')).join('-');
    const t=setup(30,{piggy:100,lastDay});
    assert.equal(t.eco.state.piggy,103);
    assert.equal(JSON.parse(t.values.get(main)).family.wallet.piggy,103);
    assert.equal(t.open().eco.state.piggy,103);
});

test('Отметка о награде полиции загружается вместе с выплатой',()=>{
    const t=setup(100);t.f.policePaidAt=1700000000000;
    assert.ok(t.earth.pay(-15));
    const x=t.open();assert.equal(x.f.policePaidAt,1700000000000);assert.equal(x.f.coins,115);
});
test('Бесплатная земля и корзинка не дают премию за расширение, соседний участок засчитывается во всех районах',()=>{
    const ctx=vm.createContext({});
    vm.runInContext(fs.readFileSync(path.join(WALK,'quests.js'),'utf8'),ctx);
    assert.equal(ctx.questExtraLots(['home-2-0','biz-city-1']),0);
    assert.equal(ctx.questExtraLots(['d3-0-0','d3-1-0']),1);
    ctx.Homestead={mine:new Set(['d1-0-0'])};
    assert.equal(ctx.questExtraLots(['home-2-1','home-2-2']),0);
    ctx.Homestead.mine.add('d1-1-0');assert.equal(ctx.questExtraLots([]),1);
    for(const key of ['homeLots','bizLots','shops'])assert.ok(vm.runInContext('questPresence.has("'+key+'")',ctx));
});
