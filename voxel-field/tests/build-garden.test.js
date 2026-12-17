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
    function plant(x,z){
        assert.ok(e.scoop(x,z,{x:x+1,z:z+1}));
        e.deposit();e.settleTurn(1);
        assert.ok(e.openHole(x,z));
        assert.ok(e.sowSeed(x,z,'tomato'));
        e.closeHole();
        assert.ok(e.water(x,z));
    }
    function snapshot(){
        return JSON.stringify([e.revision,e.terrainRevision,e.family.coins,[...e.beds],[...e.landscape],[...e.walls],
            [...e.grades],e.canUndo,e.canRedo,[...saved]]);
    }
    return {e,plant,load,snapshot,ctx};
}

test('Дорожка, клумба и ива не оформляют частичную покупку поперёк грядки',()=>{
    const {e,plant,snapshot}=plot();
    plant(0,0);
    const before=snapshot();
    for(const tool of ['dirtPath','gravelPath','tulip','willow']){
        const strip=[{x:-1,z:0},a,{x:1,z:0}];
        for(const preview of [true,false]){
            const change=e.decorate(strip,tool,preview);
            assert.match(change.reason??'',/грядк/i);
            assert.equal(change.count,0);assert.equal(change.cost,0);
            assert.equal(snapshot(),before);
        }
    }
});

test('Комната и фундамент распознают грядку в любом углу без изменения высоты и оплаты',()=>{
    const {e,plant,snapshot}=plot(.5);
    plant(1,1);
    const before=snapshot();
    for(const part of ['foundation','walls']){
        const preview=e.planRoom(a,b,undefined,part),result=e.buildRoom(a,b,undefined,part);
        assert.match(preview.reason,/грядк/i);
        assert.equal(preview.reason,result.reason);assert.equal(result.cost,0);
    }
    for(const preview of [true,false])assert.match(e.decorate([b,a],'foundation',preview).reason,/грядк/i);
    assert.equal(snapshot(),before);
});

test('Расширять комнату на посадки нельзя, но вдоль грядок можно строить и убирать дорожки',()=>{
    const {e,plant,snapshot,load}=plot();
    assert.ok(e.buildRoom(a,b,undefined,'foundation').count);
    assert.ok(e.buildRoom(a,b).count);
    const run=e.wallRun('z:2,0');
    plant(2,1);
    const before=snapshot(),preview=e.planMove(run,1),result=e.moveWall(run,1);
    assert.match(preview.reason,/грядк/i);
    assert.equal(preview.reason,result.reason);assert.equal(snapshot(),before);
    assert.equal(e.decorate([{x:3,z:1}],'dirtPath').count,1);
    assert.equal(e.decorate([{x:3,z:1},{x:2,z:1}],'clear').count,1);
    assert.equal(load().bedAt(2,1).crop,'tomato');
});

for(const redo of [false,true]){
    test((redo?'Повтор':'Отмена')+' стройки на склоне не сдвигает соседнюю грядку в полосе выравнивания',()=>{
        const {e,plant,load,snapshot}=plot(.5);
        assert.ok(e.buildRoom(a,b,undefined,'foundation').count);
        assert.ok(Math.abs(e.gradeOffset(2,1))>.2);
        if(redo)assert.equal(e.replayBuild().tool,'roomFoundation');
        plant(2,1);
        const before=snapshot(),height=e.gradeOffset(2,1),change=e.replayBuild(redo);
        assert.match(change.reason??'',/грядк/i);
        assert.equal(snapshot(),before);
        const restored=load();
        assert.equal(restored.gradeOffset(2,1),height);
        assert.equal(restored.bedAt(2,1).watered,e.bedAt(2,1).watered);
    });
}

test('Уже существующие грядки защищены от выравнивания, а обратимая стройка рядом остаётся доступна',()=>{
    const {e,plant}=plot(.5);
    plant(2,1);
    const base=e.gradeOffset(2,1);
    assert.equal(e.levelStroke([{x:3,z:1}],1,7),'level');
    assert.equal(e.gradeOffset(2,1),base);
    assert.equal(e.replayBuild().tool,'level-land');
    assert.ok(e.buildRoom(a,b,undefined,'foundation').count);
    for(const redo of [false,true]){
        assert.equal(e.replayBuild(redo).tool,'roomFoundation');
        assert.equal(e.gradeOffset(2,1),base);
        assert.equal(e.bedAt(2,1).crop,'tomato');
    }
});

test('Кисть, задевшая чужую землю краем или между касаниями, отменяет весь мазок до изменения грунта',()=>{
    for(const points of [[{x:-3,z:0},{x:3,z:0}],[{x:-3,z:0},{x:-1,z:0}]]){
        const {e,ctx,snapshot}=plot();
        ctx.landOwns=(x,z)=>Math.round(x)!==0;
        const before=snapshot();
        assert.equal(e.levelStroke(points,.75,7),'foreign');
        assert.equal(snapshot(),before);
    }
});

test('Полоса сглаживания у границы не меняет соседний участок и общую кромку',()=>{
    const {e,ctx}=plot();
    ctx.landOwns=(x,z)=>Math.round(x)<=0;
    assert.equal(e.levelStroke([{x:-.5,z:0}],.5,7),'level');
    assert.ok(e.gradeOffset(-.5,0)>0);
    for(const x of [.5,1])assert.equal(e.gradeOffset(x,0),0);
    assert.equal(e.replayBuild().tool,'level-land');
});

test('Фундамент у границы не выравнивает чужую землю, стена не растягивается через чужую полосу',()=>{
    const {e,ctx,snapshot}=plot(.5);
    ctx.landOwns=(x,z)=>Math.round(x)!==2;
    assert.ok(e.buildRoom(a,b,undefined,'foundation').count);
    for(const x of [1.5,2,2.5])assert.equal(e.gradeOffset(x,1),0);
    assert.ok(e.buildRoom(a,b).count);
    const before=snapshot(),run=e.wallRun('z:2,0');
    assert.match(e.planMove(run,2).reason??'',/чуж/i);
    assert.match(e.moveWall(run,2).reason??'',/чуж/i);
    assert.equal(snapshot(),before);
});

test('Массовая клумба, её очистка и отмена не ограничены на свободной земле',()=>{
    const {e}=plot();
    const cells=[a,{x:1,z:0},{x:0,z:1},b];
    assert.equal(e.decorate(cells,'tulip',true).count,cells.length);
    assert.equal(e.decorate(cells,'tulip').count,cells.length);
    assert.equal(e.decorate(cells,'clear').count,cells.length);
    assert.equal(e.replayBuild().tool,'clear');
    assert.equal(e.landscape.size,cells.length);
});

test('Общая кромка защищена даже со стороны, которую округление относит к соседней клетке',()=>{
    const {e,plant,snapshot}=plot(.5);
    assert.ok(e.buildRoom(a,b,undefined,'foundation').count);
    plant(-2,1);
    assert.equal(e.gradeOffset(-2,1),0);
    assert.ok(Math.abs(e.gradeOffset(-1.5,1))>.01);
    assert.equal(e.bedAt(-1.5,1),undefined);
    const before=snapshot();
    assert.match(e.replayBuild().reason??'',/грядк/i);
    assert.equal(snapshot(),before);
});

test('Повтор укладки дорожки не заменяет грядку, посаженную после отмены',()=>{
    const {e,plant,snapshot}=plot();
    assert.equal(e.decorate([a],'dirtPath').count,1);
    assert.equal(e.replayBuild().tool,'dirtPath');
    plant(0,0);
    const before=snapshot();
    assert.match(e.replayBuild(true).reason??'',/грядк/i);
    assert.equal(snapshot(),before);
});

test('Убрать цветы с участка можно одним действием, не затронув дорожки, фундамент и посадки',()=>{
    const {e,plant,load}=plot();
    const flowers=[{x:-1,z:0},a],pathCell={x:-2,z:0},base={x:3,z:0},vegetable={x:1,z:0};
    assert.equal(e.decorate([base],'foundation').count,1);
    assert.equal(e.decorate([pathCell],'path').count,1);
    assert.equal(e.decorate(flowers,'tulip').count,2);
    assert.equal(e.decorate(flowers,'logEdge').count,2);
    plant(vegetable.x,vegetable.z);
    const list=[...flowers,pathCell,base,vegetable],coins=e.family.coins;
    const before=e.decorate(list,'clearFlowers',true);
    assert.equal(before.count,2);
    assert.equal(before.cost,6);
    assert.equal(e.family.coins,coins);
    assert.equal(e.decorate(list,'clearFlowers').count,2);
    assert.equal(e.family.coins,coins-6);
    for(const game of [e,load()]){
        assert.ok(!game.landscapeAt(0,0));
        assert.equal(game.landscapeAt(-2,0).type,'path');
        assert.equal(game.landscapeAt(3,0).type,'foundation');
        assert.equal(game.bedAt(1,0).crop,'tomato');
    }
    assert.ok(!e.replayBuild(false).reason);
    assert.equal(e.family.coins,coins);
    for(const {x,z} of flowers){
        assert.equal(e.landscapeAt(x,z).flowers,'tulip');
        assert.equal(e.landscapeAt(x,z).border,'logEdge');
    }
    assert.ok(!e.replayBuild(true).reason);
    assert.ok(!e.landscapeAt(-1,0));
});

test('Скидка на фундамент совпадает с ценой в предварительном расчёте',()=>{
    const {e,ctx}=plot(.18);
    ctx.Skills={bonus:()=>.8,addXp:()=>{}};
    const cells=[a,b,{x:1,z:0},{x:0,z:1}];
    const expected=e.decorate(cells,'foundation',true);
    assert.equal(expected.count,4);
    const money=e.family.coins;
    const result=e.decorate(cells,'foundation');
    assert.equal(result.count,4);
    assert.equal(result.cost,expected.cost);
    assert.equal(money-e.family.coins,expected.cost);
});

test('Расширение высокой комнаты тянет за стеной пол с тем же потолком, в том числе после загрузки',()=>{
    const {e:earth,load}=plot();
    earth.family.coins=1000;
    const a={x:0,z:0},b={x:1,z:1};
    assert.ok(earth.buildRoom(a,b,undefined,'foundation').count);
    const style={wall:'brickWall',foundation:'foundation',floor:'laminate-3',ceiling:3.6};
    assert.ok(earth.buildRoom(a,b,style).count);
    const run=earth.wallRun('x:0,2');
    const result=earth.moveWall(run,1);
    assert.equal(result.reason,undefined);
    function verify(e){
        for(const x of [0,1]){
            const old=e.foundationAt(x,1),next=e.foundationAt(x,2);
            assert.equal(next.floor,old.floor);assert.equal(old.ceiling,3.6);
            assert.equal(next.ceiling,3.6);
            assert.equal(e.walls.get('x:'+x+',3').ceiling,3.6);
        }
    }
    verify(earth);verify(load());
    earth.replayBuild();
    assert.equal(earth.foundationAt(0,2),null);
    earth.replayBuild(true);
    verify(earth);
});
