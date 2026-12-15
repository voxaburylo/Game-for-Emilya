'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const src=fs.readFileSync(path.join(__dirname,'../walk/earth.js'),'utf8');
function fixture(){
    const ctx=vm.createContext({landOwns:x=>x<6});
    vm.runInContext(src,ctx);
    const cells=Array.from({length:7},(_,x)=>({x,z:0}));
    const beds=new Map([[0,{}],[2,{crop:'tomato',planted:11,covered:1,ripe:true}],[3,{crop:'carrot',covered:1}],[5,{}],[6,{}]]);
    const earth={bedAt:x=>beds.get(x),family:{tools:{spade:true}},workable:()=>true,
        landscapeAt:x=>x===4?{type:'path'}:null,growth:b=>b.ripe?1:0};
    return {beds,earth,plan:(tool,all)=>ctx.gardenAreaPlan(earth,tool,cells,all),same:ctx.sameGardenPlan};
}
const xs=plan=>Array.from(plan.items,v=>v.x);
test('Прямоугольник учитывает собственность, дорожку, пустые и спелые грядки',()=>{
    const {plan,earth}=fixture();
    assert.deepEqual(xs(plan('dig')),[1]);
    assert.deepEqual(xs(plan('harvest')),[2]);
    assert.deepEqual(xs(plan('fillBeds')),[0,5]);
    assert.deepEqual(xs(plan('fillBeds',true)),[0,2,3,5]);
    assert.equal(plan('fillBeds').planted,2);
    earth.family.tools.spade=false;
    assert.deepEqual(xs(plan('dig')),[]);
});
test('Полная цена посева рассчитывается до оплаты, даже если монет мало',()=>{
    const {plan,earth}=fixture();
    earth.family.coins=6;
    const sow=plan('carrot');
    assert.deepEqual(xs(sow),[0,5]);
    assert.equal(sow.cost,12);assert.equal(sow.skipped,5);assert.equal(earth.family.coins,6);
});
test('Замена, созревание и новый посев меняют уже показанное предложение',()=>{
    const {plan,beds,same}=fixture();
    const all=plan('fillBeds',true),ripe=plan('harvest'),empty=plan('fillBeds');
    assert.ok(same(all,plan('fillBeds',true)));
    beds.get(3).ripe=true;
    assert.ok(!same(ripe,plan('harvest')));
    beds.get(2).planted=99;
    assert.ok(!same(all,plan('fillBeds',true)));
    beds.set(0,{});
    assert.ok(!same(empty,plan('fillBeds')));
    const next=plan('fillBeds');
    beds.get(0).crop='wheat';
    assert.ok(!same(next,plan('fillBeds')));
});

test('Подтверждение требует отдельного касания кнопки без выхода за границу и без двойного клика',()=>{
    let hits=0;
    const button={closest:()=>button,click:()=>hits++};
    let hit=button;
    const ctx=vm.createContext({document:{elementFromPoint:()=>hit}});
    vm.runInContext(src,ctx);
    const handlers={};
    ctx.bindPlotButtons({addEventListener:(k,fn)=>handlers[k]=fn});
    function touch(type,x=50){
        handlers['pointer'+type]({isPrimary:true,pointerId:2,pointerType:'touch',clientX:x,clientY:40,target:button});
    }
    function nativeClick(){
        let stopped=false;
        handlers.click({detail:1,target:button,preventDefault(){},stopImmediatePropagation(){stopped=true;}});
        if(!stopped)button.click();
    }
    touch('up');nativeClick();
    touch('down');touch('move',72);touch('up');nativeClick();
    touch('down');hit=null;touch('up',56);nativeClick();
    hit=button;touch('down');touch('cancel');touch('up');nativeClick();
    assert.equal(hits,0);
    touch('down');touch('up');nativeClick();
    assert.equal(hits,1);
});
