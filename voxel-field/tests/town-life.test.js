'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');

const ctx=vm.createContext({Math});
for(const file of ['city-models','city','town-life']){
    vm.runInContext(fs.readFileSync(require.resolve('../walk/'+file+'.js'),'utf8'),ctx,{filename:file+'.js'});
}
const {T,plan}=vm.runInContext('({T:TownLife,plan:cityPlan})',ctx);
const town=T.build(plan);
const at=(r,m)=>T.sample(town,r,m);
const gap=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);

test('Городские часы сохраняют время между запусками, работают и при отключённом хранилище',()=>{
    let now=1000;
    const data=new Map(),clock=()=>T.clock({getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v)},()=>now);
    const read=clock();
    assert.equal(T.time(read()),'07:15');
    now+=36*60*1000;
    assert.equal(read(),435+1440);
    assert.equal(clock()(),read());
    assert.equal(T.clock({},()=>now)(),435);
});

test('У каждого горожанина свой дом. Успевает позавтракать, дойти на смену или в школу и вернуться домой',()=>{
    assert.equal(town.length,8);
    assert.equal(new Set(town.map(r=>r.name)).size,town.length);
    assert.equal(new Set(town.map(r=>JSON.stringify(r.agenda[0].route[0]))).size,town.length);
    for(const r of town){
        assert.ok(r.trait&&r.job&&r.home&&r.line);
        assert.ok(at(r,60).indoors);
        assert.ok(r.agenda.find(a=>a.action==='Завтракает').at<r.agenda.find(a=>a.where===r.work).at);
        assert.ok(at(r,1439).indoors);
        assert.equal(gap(at(r,1439),at(r,1440)),0);
        for(const [i,a] of r.agenda.entries()){
            assert.ok(a.arrive<(r.agenda[i+1]?.at??1440),r.name+' '+a.action);
            assert.ok(gap(at(r,a.at),at(r,Math.max(0,a.at-.001)))<.01);
            assert.ok(gap(at(r,a.arrive),a.route.at(-1))<1e-6);
        }
    }
});

test('Маршруты на исходной карте обходят здания, фонтан, фонари и уличную мебель',()=>{
    const radius={lamp:.46,bin:.56,planter:.92,table:1.34,bench:.89,fountain:3.4,board:1.5,sign:.42};
    const props=plan.layout.items.filter(o=>radius[o.t]);
    const houses=plan.live.houses.map(({item})=>({item,...plan.dims(item)}));
    for(const r of town)for(const a of r.agenda)for(let m=0;m<a.length;m+=.2){
        const p=T.point(a.route,m);
        for(const {item,w,d} of houses){
            if(Math.abs(item.x-p.x)>Math.max(w,d)||Math.abs(item.z-p.z)>Math.max(w,d))continue;
            if(plan.rectGap(item,w,d,p.x,p.z)<.29)assert.fail(r.name+' '+a.where+' '+item.id);
        }
        for(const o of props)if(gap(o,p)<radius[o.t])assert.fail(r.name+' '+a.where+' '+o.id);
    }
});

test('Врач после больницы заходит в кафе и рыбачит на восточных мостках. Расходы и смена учитываются однократно',()=>{
    const r=town[0];
    assert.equal(at(r,515).at.where,'hospital');
    const cafe=r.agenda.find(a=>a.where==='cafe');
    assert.equal(at(r,r.end).cash-at(r,r.end-.01).cash,r.pay);
    assert.ok(at(r,r.end).walk);
    assert.equal(at(r,cafe.arrive).cash-at(r,cafe.arrive-.01).cash,-4);
    assert.equal(at(r,1195).at.anim,'fish');
    assert.ok(!at(r,1195).walk);
    assert.equal(at(r,1195).x,6.6);
    assert.ok(T.raining(515)&&!T.raining(530));
    assert.notEqual(T.raining(490),T.raining(1440+490));
    for(const c of town){
        const reload=T.build(plan);
        assert.equal(at(c,12000).cash,T.sample(reload,reload[c.i],12000).cash);
        assert.equal(at(c,1440*30+530).cash,at(c,530).cash+30*c.daily);
        assert.equal(at(c,1439).cash,at(c,1440).cash);
        assert.ok(c.daily>=0);
    }
});

test('Дружба взаимна и растёт при встрече, когда оба уже на месте',()=>{
    for(const r of town){
        const f=town[r.friend],t=Math.max(r.meet.arrive,f.meet.arrive);
        assert.equal(f.friend,r.i);
        assert.ok(!at(r,t-.01).meeting);
        assert.ok(at(r,t+.01).meeting&&at(f,t+.01).meeting);
        assert.equal(at(r,t+.01).bond,at(f,t+.01).bond);
        assert.equal(at(r,t+.01).bond-at(r,t-.01).bond,3);
        assert.equal(at(r,t+1440*40).bond,100);
        assert.ok(gap(at(r,t+.01),at(f,t+.01))>1);
    }
});

test('Собаки идут за своими хозяевами и не перескакивают при развороте домой',()=>{
    const owners=town.filter(r=>r.agenda.some(a=>a.dog));
    assert.ok(owners.length>1);
    assert.equal(new Set(owners.map(r=>at(r,1202).at.where)).size,owners.length);
    for(const r of owners){
        const leg=r.agenda.find(a=>a.dog&&a.where==='home');
        const pet=m=>T.companion(r,at(r,m));
        assert.ok(gap(pet(leg.at-.001),pet(leg.at))<.01);
        for(let m=leg.at;m<leg.arrive;m+=.2)assert.ok(gap(pet(m),at(r,m))<=1.051);
    }
});

test('Жители не занимают одно место надолго, в том числе по дороге на урок в сквере',()=>{
    let last=new Set();
    for(let m=300;m<1440;m++){
        const states=town.map(r=>at(r,m)),now=new Set();
        for(const [i,a] of states.entries())for(let j=i+1;j<states.length;j++){
            const b=states[j];
            if(a.indoors||b.indoors||gap(a,b)>.56)continue;
            const pair=town[i].name+' и '+town[j].name;
            assert.ok(!last.has(pair),pair+' в '+T.time(m));
            now.add(pair);
        }
        last=now;
    }
});
