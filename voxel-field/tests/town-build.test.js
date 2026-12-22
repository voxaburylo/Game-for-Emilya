'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {TOWN_STAGES,TOWN_PARK,townSteps,createTownStore,townBuildClear,townPondAt,townDeckAt,townParkObstacles}=require('../walk/town-build.js');
const {createWallet}=require('../walk/wallet.js');
const {load}=require('../tools/harness');
const memory=()=>{const m=new Map();return {getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,String(v))};};
const purse=n=>({n,get(){return this.n;},spend(v){this.n-=v;}});

test('Шесть строек стоят 32 000, каждые 50 монет дают в парке новую вещь',()=>{
    assert.equal(TOWN_STAGES.reduce((s,x)=>s+x.goal,0),32000);
    assert.deepEqual([0,49,50,1499,1500].map(n=>townSteps(n,1500)),[0,0,1,29,30]);
});

test('Без аккаунта взнос списывает монеты, помнится и не берёт лишнего',async()=>{
    const store=memory(),coins=purse(1700),a=createTownStore({coins,store});
    assert.equal((await a.give(1,200)).took,200);assert.equal(coins.n,1500);
    const b=createTownStore({coins,store});assert.equal(b.builds[0].paid,200);
    await assert.rejects(b.give(2,50),/stage/);await assert.rejects(b.give(1,20),/stage/);
    assert.equal((await b.give(1,5000)).took,1300);assert.equal(coins.n,200);
    await assert.rejects(b.give(1,50),/stage/);
    const poor=createTownStore({coins:purse(49),store:memory()});
    await assert.rejects(poor.give(1,50),/poor/);assert.equal(poor.builds[0].paid,0);
});

test('С аккаунтом счёт приходит с сервера, при ошибке взнос не засчитан',async()=>{
    const list=paid=>[{stage:1,goal:1500,paid,mine:0,people:2}];let fail=false,calls=[];
    const s=createTownStore({coins:purse(500),store:memory(),rpc:async()=>({data:{builds:list(300)}}),
        pay:async(name,args)=>{calls.push([name,args]);if(fail)throw new Error('сеть');return {took:50,state:{builds:list(350)}};}});
    await assert.rejects(s.give(1,50),/busy/);          // пока счёт не пришёл, монеты не берём
    await s.refresh();assert.equal(s.builds[0].paid,300);
    assert.equal((await s.give(1,50)).took,50);assert.equal(s.builds[0].paid,350);
    assert.deepEqual(calls[0],['town_give',{p_stage:1,p_amount:50}]);
    fail=true;await assert.rejects(s.give(1,50),/сеть/);assert.equal(s.builds[0].paid,350);assert.equal(s.busy,false);
});

test('На мостки можно зайти с берега, в воду нельзя с любой стороны',()=>{
    const r=.3,hit=(o,x,z)=>o.r?Math.hypot(x-o.x,z-o.z)<o.r+r:(()=>{const c=Math.cos(o.rot||0),s=Math.sin(o.rot||0),dx=x-o.x,dz=z-o.z;
        return Math.abs(dx*c-dz*s)<o.hw+r&&Math.abs(dx*s+dz*c)<o.hd+r;})();
    for(const step of [5,30]){
        const solid=townParkObstacles(step),free=(x,z)=>!solid.some(o=>hit(o,x,z)),seen=new Set(),queue=[[150,63.6]];
        while(queue.length){const [x,z]=queue.pop(),k=Math.round(x*10)+','+Math.round(z*10);
            if(seen.has(k)||x<136||x>152||z<56||z>71||!free(x,z))continue;seen.add(k);queue.push([x+.1,z],[x-.1,z],[x,z+.1],[x,z-.1]);}
        const spots=[...seen].map(k=>k.split(',').map(n=>n/10));
        const wet=spots.filter(([x,z])=>townPondAt(x,z,-.2)<1&&!(step>=8&&townDeckAt(x,z)));
        assert.deepEqual(wet.slice(0,3),[],'шаг '+step);
        if(step===30)assert.ok(spots.some(([x,z])=>x<145.2&&townDeckAt(x,z)),'до края мостков не дойти');
    }
});

test('Парк не стоит на дорогах, деревьях и старых вещах города',()=>{
    const {plan}=load(),all=townParkObstacles(30),own=o=>o.r||Math.min(o.hw,o.hd);
    for(const o of all){
        for(const [k,x,z] of plan.layout.plants)if(plan.plantKinds[k].solid)
            assert.ok(Math.hypot(x-o.x,z-o.z)>own(o)+plan.plantKinds[k].solid,k+' '+x+','+z+' и '+JSON.stringify(o));
        for(const i of plan.layout.items)if(i.x!=null&&!['area','road'].includes(i.t))
            assert.ok(Math.hypot(i.x-o.x,i.z-o.z)>own(o)+.3,i.id+' '+i.t+' и '+JSON.stringify(o));
        for(const l of plan.live.roads)if(l.kind!=='trail'&&l.kind!=='path')assert.ok(plan.lineGap(l.samples,o.x,o.z)>l.half,l.item.id+' '+JSON.stringify(o));
    }
    assert.ok(townBuildClear(TOWN_PARK.pond.x,TOWN_PARK.pond.z)&&!townBuildClear(150,57));
});

test('Кошелёк: монеты за взнос снимает сервер, при ошибке они на месте',async()=>{
    let coins=1000,fail=false;
    const rpc=async(name,a)=>{
        if(name==='wallet_open')return {data:{coins,new:false,cut:0}};
        if(name==='wallet_sync'){coins+=a.p_coins-a.p_base;return {data:{coins,cut:0}};}
        if(fail)return {error:new Error('мало монет')};
        coins-=a.p_amount;return {data:{coins,took:a.p_amount}};
    };
    const earth={family:{coins:300},touch(){}},w=createWallet({rpc,store:memory(),timers:{setInterval(){},clearInterval(){},setTimeout}});
    await w.attach(earth,{id:'u1'});
    const start=earth.family.coins;earth.family.coins+=30;      // заработано, но ещё не отправлено
    await w.pay('town_give',{p_stage:1,p_amount:200});
    assert.equal(earth.family.coins,start-170);assert.equal(coins,earth.family.coins);
    fail=true;await assert.rejects(w.pay('town_give',{p_stage:1,p_amount:200}));assert.equal(earth.family.coins,start-170);
});
