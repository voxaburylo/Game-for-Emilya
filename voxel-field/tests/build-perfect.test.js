'use strict';
// 31.12.2026: стройка дома — рамка у края участка, снос с дверью, яма после погреба, картинки отказа.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const WALK=path.join(__dirname,'..','walk');
const read=f=>fs.readFileSync(path.join(WALK,f),'utf8');
function land(extra={}){
    const saved=new Map([['riverside.walk.earth.v1',JSON.stringify({family:{coins:5000,tools:{spade:true,rod:true,axe:true}}})]]);
    const ctx=vm.createContext({clamp:(v,a,b)=>Math.min(b,Math.max(a,v)),localStorage:{getItem:k=>saved.get(k)??null,setItem:(k,v)=>saved.set(k,v)},...extra});
    for(const f of ['river','turned-soil','earth'])vm.runInContext(read(f+'.js'),ctx,{filename:f});
    return ctx.forestEarth({x:-16,z:-16,width:33,depth:33,plants:[],heights:Array.from({length:1089},()=>14)});
}
const plain=v=>JSON.parse(JSON.stringify(v));
test('Рамка фундамента останавливается у края участка, а не отказывает целиком',()=>{
    const e=land({landOwns:(x,z)=>x>=-3&&z<=4});
    assert.match(e.planRoom({x:0,z:0},{x:-7,z:6},undefined,'foundation').reason,/чужой/);
    const f=e.fitLand({x:0,z:0},{x:-7,z:6});
    assert.deepEqual(plain(f),{a:{x:0,z:0},b:{x:-3,z:4}});
    assert.equal(e.planRoom(f.a,f.b,undefined,'foundation').reason,undefined);
    assert.deepEqual(plain(e.fitLand({x:0,z:0},{x:4,z:3})).b,{x:4,z:3},'свободное место — рамка как есть');
});
test('Рамка обходит дорожку и берёт самый большой свободный кусок; с занятой клетки — отказ с причиной',()=>{
    const e=land();
    assert.equal(e.decorate([{x:4,z:1}],'path').count,1);
    assert.deepEqual(plain(e.fitLand({x:0,z:0},{x:6,z:5})).b,{x:3,z:5});
    assert.deepEqual(plain(e.fitLand({x:4,z:1},{x:7,z:4})).b,{x:7,z:4});
    assert.ok(e.planRoom({x:4,z:1},{x:7,z:4},undefined,'foundation').reason);
});
test('После сноса погреба яма засыпается, «Отменить» и «Повторить» точны',()=>{
    const e=land(),style={foundation:'foundation',floor:'laminate-3',wall:'whiteWall',kind:'cellar'};
    const before=e.family.coins;
    assert.equal(e.buildRoom({x:0,z:0},{x:3,z:3},style,'foundation').reason,undefined);
    assert.ok(e.foundationAt(1,1).deck<7);
    const after=e.family.coins;
    assert.equal(e.removeRoom(1,1).reason,undefined);
    const plan=e.planRoom({x:0,z:0},{x:3,z:3},undefined,'foundation');
    assert.ok(Math.abs(plan.deck-7.85)<.01,'земля снова ровная: '+plan.deck);
    assert.equal(e.replayBuild().reason,undefined);assert.ok(e.foundationAt(1,1).deck<7);assert.equal(e.family.coins,after);
    assert.equal(e.replayBuild(true).reason,undefined);assert.equal(e.foundationAt(1,1),null);
    e.replayBuild();e.replayBuild();assert.equal(e.family.coins,before);
});
test('Снос обычной комнаты землю не меняет',()=>{
    const e=land();e.buildRoom({x:0,z:0},{x:3,z:3},undefined,'foundation');
    assert.equal(e.planRemoveRoom(1,1).parts.length,2);
});
test('Каждая причина отказа — своя картинка',()=>{
    const ctx=vm.createContext({document:{currentScript:{src:'http://x/walk/plot-badge.js'}},URL});
    vm.runInContext(read('plot-badge.js'),ctx);
    for(const [reason,img] of [['Здесь грядка. Выбери свободное место рядом.','dug'],['Край фундамента попадает в воду.','water'],
        ['Здесь слишком крутой склон. Выбери место ровнее или выровняй землю кистью («Участок» → «Выровнять землю»).','mountain'],
        ['Внутри мешает другая стена.','white-brick'],['Сначала разбери стены у этого блока.','white-brick']]){
        const v=ctx.plotBadge.view({bad:true,reason}),src=/src="http:\/\/x\/walk\/([^"]+)"/.exec(v.html)[1];
        assert.match(src,new RegExp(img));assert.match(v.html,/pb-no/);assert.ok(fs.existsSync(path.join(WALK,src)),src);
    }
});
test('Сдвиг стены: «+» — дом растёт, «−» — уменьшается, с любой стороны дома',()=>{
    const e=land();e.buildRoom({x:0,z:0},{x:4,z:4},undefined,'foundation');e.buildRoom({x:0,z:0},{x:4,z:4});
    for(const [key,out] of [['x:2,0',-1],['x:2,5',1],['z:0,2',-1],['z:5,2',1]]){
        assert.equal(e.planMove(e.wallRun(key),out).grows,1,key);assert.equal(e.planMove(e.wallRun(key),-out).grows,-1,key);
    }
    const ctx=vm.createContext({document:{currentScript:{src:'http://x/walk/plot-badge.js'}},URL});vm.runInContext(read('plot-badge.js'),ctx);
    assert.match(ctx.plotBadge.view({shift:1,by:1,cost:40,coins:99}).html,/\+1/);
    assert.match(ctx.plotBadge.view({shift:0,by:2,cost:0,coins:99}).html,/<b>2</);
    assert.match(ctx.plotBadge.view({shift:0}).html,/pb-finger/);
});
