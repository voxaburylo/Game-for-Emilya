'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');

const a={x:0,z:0},b={x:1,z:1};
function plot(slope=0){
    const saved=new Map([['riverside.walk.earth.v1',JSON.stringify({family:{coins:500,tools:{spade:true}}})]]);
    const ctx=vm.createContext({
        clamp:(v,lo,hi)=>Math.min(hi,Math.max(lo,v)),
        localStorage:{getItem:k=>saved.get(k)??null,setItem:(k,v)=>saved.set(k,v)}
    });
    for(const file of ['river.js','turned-soil.js','earth.js'])
        vm.runInContext(fs.readFileSync(path.join(__dirname,'../walk',file),'utf8'),ctx,{filename:file});
    const load=()=>ctx.forestEarth({x:-8,z:-8,width:17,depth:17,plants:[],
        heights:Array.from({length:17*17},(_,i)=>12+slope*(i%17-8))});
    const e=load();
    return {e,load,ctx};
}
for(const type of ['blueprint','terrace'])test(type+' • поэтапная стройка и история',()=>{
    const {e,load,ctx}=plot(.04);
    const c={x:3,z:2},key='0,0';
    e.family.logs=1;
    assert.equal(e.buildRoom(c,a,undefined,type).cost,0);
    assert.equal(e.landscape.size,0);
    assert.ok(e.planRoom(a,b,undefined,type).reason);
    e.projectAction(key,'deliver');
    assert.equal(e.family.logs,0);
    const game=load(),project=()=>game.projects.get(key);
    const build=()=>game.projectAction(key,'build',ctx.buildQuoteKey(game.estimate(project())));
    assert.equal(project().logs,1);
    assert.ok(!build().reason);
    assert.equal(game.landscape.size,12);
    assert.ok(build().reason);
    game.family.logs=3;
    game.projectAction(key,'deliver');
    assert.equal(game.family.logs,1);
    assert.ok(!build().reason);
    assert.equal(game.projects.size,0);
    assert.equal(game.walls.size,type==='terrace'?0:14);
    assert.ok([...game.landscape.values()].every(c=>c.floor));
    assert.ok(!game.replayBuild().reason);
    assert.equal(project().logs,3);
    assert.ok(!game.replayBuild(true).reason);
    assert.equal(load().projects.size,0);
});
test('Отмена и возврат материалов при сбое записи',()=>{
    const {e,ctx}=plot(),key='0,0';
    e.buildRoom(a,b,undefined,'blueprint');e.family.logs=2;
    e.projectAction(key,'deliver');
    assert.equal(e.family.logs,1);
    e.projectAction(key,'cancel');
    assert.equal(e.family.logs,2);
    e.replayBuild();assert.equal(e.family.logs,1);
    ctx.localStorage.setItem=()=>{throw Error('quota')};
    assert.ok(e.projectAction(key,'cancel').reason);
    assert.equal(e.family.logs,1);assert.equal(e.projects.size,1);
});

for(const type of ['garage','cellar','balcony'])test(type+' • проект, ограничения и сохранение',()=>{
    const {e,ctx,load}=plot();
    const a={x:-2,z:-2},b={x:2,z:2},key='-2,-2';
    if(type==='balcony'){
        assert.ok(e.planRoom(a,b,undefined,type).reason);
        e.landscape.set('-3,0',{x:-3,z:0,deck:8.5,type:'foundation',finish:'stone'});
    }
    e.family.logs=9;
    const draw=e.buildRoom(a,b,undefined,type);
    assert.equal(draw.reason,undefined);
    const build=()=>e.projectAction(key,'build',ctx.buildQuoteKey(e.estimate(e.projects.get(key))));
    if(type==='garage')e.projectAction(key,'height');
    assert.equal(build().reason,undefined);
    e.projectAction(key,'deliver');
    assert.equal(build().reason,undefined);
    const restored=load();
    if(type==='garage'){
        assert.equal([...restored.walls.values()].filter(w=>w.gate).length,3);
        assert.ok([...restored.walls.values()].every(w=>w.ceiling===3.6));
    }
    if(type==='cellar')assert.ok(restored.foundationAt(0,0).deck<6);
    if(type==='balcony')assert.ok(restored.foundationAt(0,0).balcony);
});

test('Чертёж не списывает деньги при потере прав или изменении цены',()=>{
    const {e,ctx}=plot(),key='0,0';
    e.buildRoom(a,b,undefined,'blueprint');
    assert.ok(e.projectAction(key,'build','expired').reason);
    ctx.landOwns=()=>false;
    assert.ok(e.projectAction(key,'build').reason);
    assert.equal(e.family.coins,500);
    assert.equal(e.landscape.size,0);
});
test('Скидки двух карьеров обновляют смету и защищают от старой цены',()=>{
    const {e,ctx}=plot();
    const end={x:4,z:4};
    assert.equal(e.buildRoom(a,end,undefined,'blueprint').reason,undefined);
    const plan=()=>e.estimate(e.projects.get('0,0'));
    const base=plan();
    e.family.quarry_sand=8;
    assert.equal(plan().discount,Math.floor(base.cost*.05));
    e.family.quarry_stone=12;
    assert.equal(plan().cost,base.cost-Math.floor(base.cost*.1));
    assert.ok(e.projectAction('0,0','build',ctx.buildQuoteKey(base)).reason);
    assert.equal(e.projectAction('0,0','build',ctx.buildQuoteKey(plan())).reason,undefined);
});
