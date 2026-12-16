'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {load,WALK}=require('../tools/harness');
const {ctx,world}=load();
for(const file of ['turned-soil.js','earth.js','professions.js']){
    vm.runInContext(fs.readFileSync(path.join(WALK,file),'utf8'),ctx,{filename:file});
}
const careers=vm.runInContext('Professions',ctx);
const key='riverside.walk.earth.v1';
function fixture(coins=400){
    const store=new Map([[key,JSON.stringify({family:{coins,starterBudget:true,buildBudget:true,harvest:{carrot:2},xp:775}})]]);
    let time=100000,earth,game,broken=false;
    ctx.localStorage={getItem:k=>store.get(k)??null,setItem(k,v){if(broken)throw Error('quota');store.set(k,v);}};
    function reload(){
        earth=ctx.forestEarth(world);
        game=careers.create(earth,()=>time);
    }
    reload();
    const view=(id,drive)=>game.view(id,drive);
    function step(id,key,drive){
        const v=view(id,drive);
        const result=v.run(key);
        assert.ok(!result.error,[id,v.stage,key,result.error].join(' / '));
        return result;
    }
    return {view,step,reload,fail:b=>broken=b,tick:n=>time+=n,get family(){return earth.family;},get state(){return game.state;}};
}
function route(v){
    // Find a path using the visible map, independently of the move validator.
    const start=v.r.job.pos,q=[[start]],seen=new Set([start]);
    while(q.length){
        const p=q.shift(),i=p.at(-1);
        if(i===34)return p[1];
        for(const j of [i-7,i+7,i-1,i+1]){
            if(!v.grid[j]||seen.has(j)||Math.abs(j%7-i%7)>1||v.grid[j].style==='tree')continue;
            q.push([...p,j]);seen.add(j);
        }
    }
    assert.fail('unreachable '+v.title);
}
function play(f,id){
    for(let n=0;n<140;n++){
        const v=f.view(id),j=v.r.job;
        if(!j)return;
        let key;
        if(v.reward){
            const coins=f.family.coins;
            f.step(id,'finish');
            assert.ok(v.run('finish').error);
            assert.equal(f.family.coins,coins+v.reward);
            return;
        }
        switch(v.stage){
        case 'plough':key='cell'+[0,1,2,5,4,3,6,7,8,11,10,9].find(i=>i<j.grid.length&&!j.grid[i]);break;
        case 'grow':f.tick(9000);key='reap';break;
        case 'road':
            if(!(id==='driver'?v.r:j).fuel)key='fuel';
            else if((id==='driver'?v.r:j).wear===100)key='repair';
            else key='cell'+route(v);break;
        case 'load':case 'unload':key='box'+(id==='driver'?j.kind:j.n);break;
        case 'prep':key='prep'+[[0,1],[2,1],[0,2]][j.kind][j.n];break;
        case 'cook':f.tick(2300);key='heat';break;
        case 'tool':case 'care':key='pick'+j.kind;break;
        case 'serve':key='cell'+j.table;break;
        default:key=v.grid?'cell'+v.grid.findIndex(c=>c.tap):v.buttons[0].key;
        }
        f.step(id,key);
    }
    assert.fail('blocked at '+id+' '+f.view(id).stage);
}
for(const id of Object.keys(careers.roles)){
    test(id+' completes ten shifts with a reload, all variants, rewards and level cap',()=>{
        const f=fixture();
        if(id==='farmer')f.step(id,'field');
        for(let n=0;n<10;n++){
            if(id==='farmer'&&[2,5].includes(n))f.step(id,'field');
            if(id==='driver'&&n===2)f.step(id,'truck');
            if(id==='cook'&&n<3)f.step(id,'upgrade');
            f.step(id,id==='doctor'&&n%2?'call':'order'+n%3);
            f.reload();assert.equal(f.state.uniform,id);
            play(f,id);f.reload();
            assert.equal(f.state[id].done,n+1);
            assert.equal(f.view(id).l,Math.min(10,n+2));
            assert.equal(f.family.xp,775);
        }
        assert.equal(f.view(id).role[5].length,10);
        f.step(id,'wear');assert.equal(f.state.uniform,'');
    });
}
test('failure to persist after using garden produce or finishing rolls back the whole order',()=>{
    const f=fixture(0);
    assert.ok(f.view('driver').run('truck').error);
    f.step('cook','order0');f.fail(true);
    assert.ok(f.view('cook').run('garden').error);
    assert.equal(f.family.harvest.carrot,2);
    f.fail(false);f.step('cook','garden');f.reload();
    assert.equal(f.family.harvest.carrot,1);
    f.step('doctor','order0');f.step('doctor','receive');
    assert.ok(f.view('doctor').run('pick2').error);
    f.step('doctor','pick0');
    for(let i=0;i<4;i++)f.step('doctor','cell'+(2*i%5));
    f.step('doctor','pick0');f.fail(true);
    assert.ok(f.view('doctor').run('finish').error);
    assert.equal(f.family.coins,0);f.fail(false);f.reload();
    f.step('doctor','finish');assert.equal(f.family.coins,12);
    assert.equal(f.state.cook.job.n,1);
    assert.ok(f.view('doctor').run('finish').error);
});
test('contract vehicles cannot teleport, impassable trees, fuel, roadside assistance and tipper delivery',()=>{
    const f=fixture(7);
    f.step('driver','order1');
    assert.ok(f.view('driver').run('box0').error);
    for(let i=0;i<3;i++)f.step('driver','box1');
    assert.ok(f.view('driver').run('cell34').error);
    assert.ok(f.view('driver').run('cell7').error);
    for(let i=0;i<12;i++)f.step('driver',i%2?'cell0':'cell1');
    assert.ok(f.view('driver').run('cell1').error);
    f.step('driver','fuel');assert.equal(f.state.driver.job.fees,3);
    f.step('driver','drive','arrived');
    assert.equal(f.state.driver.job.stage,'unload');
    play(f,'driver');assert.equal(f.family.coins,42);
});
test('a shop reservation protects the last six items from kitchen orders',()=>{
    const f=fixture();
    f.step('farmer','field');f.step('farmer','order0');
    assert.ok(f.view('farmer').run('cell5').error);
    for(const i of [0,1,2,5,4,3])f.step('farmer','cell'+i);
    for(let i=0;i<12;i++)f.step('farmer','cell'+i%6);
    assert.ok(f.view('farmer').run('reap').error);
    f.tick(8500);f.reload();f.step('farmer','reap');
    for(let i=0;i<6;i++)f.step('farmer','cell'+i);
    f.step('farmer','store');f.step('cook','order0');
    assert.ok(f.view('cook').run('barn').error);
    assert.equal(f.state.farmer.stock[0],6);
    f.step('farmer','finish');f.reload();assert.equal(f.state.farmer.stock[0],0);
});
test('a large field can switch from a hand-driven tractor to a 3D pass, with surplus for a recipe',()=>{
    const f=fixture();
    f.step('farmer','field');
    for(let i=0;i<2;i++){f.step('farmer','order0');play(f,'farmer');}
    f.step('farmer','field');f.step('farmer','order0');
    f.step('farmer','cell0');f.step('farmer','cell3');
    for(let i=0;i<7;i++)f.step('farmer','tractor');
    assert.equal(f.state.farmer.job.stage,'seed');
    play(f,'farmer');
    assert.equal(f.state.farmer.stock[0],3);
    f.step('cook','order0');f.step('cook','barn');f.reload();
    assert.equal(f.state.farmer.stock[0],2);
    f.step('cook','shop');f.step('cook','prep0');f.step('cook','prep1');
    const oven=f.view('cook');
    assert.ok(oven.run('heat').error);f.tick(3000);
    assert.equal(oven.run('heat').amount,0);
    assert.equal(f.state.cook.job.bonus,4);
});
test('a failed payment cannot mutate the next attempt or the family budget',()=>{
    const f=fixture(),card=f.view('driver');
    f.fail(true);assert.ok(card.run('truck').error);
    f.fail(false);assert.ok(card.run('order1').error);
    f.reload();assert.equal(f.family.coins,400);assert.equal(f.state.driver.truck,false);
    f.step('driver','truck');f.reload();assert.equal(f.family.coins,305);
    assert.ok(f.view('driver').run('truck').error);
});
test('old game without careers, duplicate claim from stale tab, kitchen supplies',()=>{
    const f=fixture();f.step('doctor','order0');f.step('doctor','receive');f.step('doctor','pick0');
    for(const i of [0,2,4,1])f.step('doctor','cell'+i);
    f.step('doctor','pick0');
    const tab=f.view('doctor');
    f.reload();f.step('doctor','finish');assert.ok(tab.run('finish').error);
    f.reload();assert.equal(f.family.coins,412);assert.equal(f.state.doctor.done,1);
    assert.equal(f.family.harvest.carrot,2);
});
