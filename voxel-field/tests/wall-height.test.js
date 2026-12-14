'use strict';

const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const floor=(x,z,deck)=>({x,z,deck,type:'foundation',finish:'brick'});
const wall=(x,z,axis,deck)=>({x,z,axis,deck,material:'white-brick',paid:true});

function setup(landscape,walls){
    const records=new Map([['riverside.walk.earth.v1',JSON.stringify({landscape,walls})]]);
    const ctx=vm.createContext({
        clamp:(x,a,b)=>Math.min(b,Math.max(a,x)),soilHeight:()=>0,wallOpenings:new Map(),
        localStorage:{getItem:k=>records.get(k)??null,setItem:(k,v)=>records.set(k,v)}
    });
    for(const file of ['river.js','earth.js'])
        vm.runInContext(fs.readFileSync(path.join(__dirname,'..','walk',file),'utf8'),ctx,{filename:file});
    const load=()=>ctx.forestEarth({x:-6,z:-6,width:14,depth:14,plants:[],heights:Array(196).fill(8)});
    return {earth:load(),load,openings:ctx.wallOpenings};
}

test('На стыке этажей обе оси стены сохраняют опору при повторной загрузке',()=>{
    const {earth,load}=setup([floor(0,0,8),floor(0,-1,10.6),floor(1,0,10.6)],
        [wall(0,0,'x',10.6),wall(1,0,'z',8),wall(0,1,'x'),wall(0,0,'z',99)]);
    const decks=e=>[...e.walls.values()].map(w=>w.deck);
    // Без высоты в старом сохранении и при неверной высоте нужна фактическая опора.
    assert.deepEqual(decks(earth),[10.6,8,8,8]);
    assert.ok(earth.save());
    assert.deepEqual(decks(load()),decks(earth));
});

test('Замена материала, отмена и повтор не переносят стену между этажами',()=>{
    const {earth,load}=setup([floor(0,0,8),floor(0,-1,10.6)],[]);
    const w=wall(0,0,'x',10.6);
    earth.walls.set('x:0,0',w);
    assert.equal(earth.editWalls(w,0,'brickWall',true).deck,10.6);
    assert.equal(earth.editWalls(w,0,'brickWall').count,1);
    assert.equal(earth.walls.get('x:0,0').deck,10.6);
    earth.replayBuild();
    assert.equal(earth.walls.get('x:0,0').material,'white-brick');
    earth.replayBuild(true);
    const saved=load().walls.get('x:0,0');
    assert.equal(saved.deck,10.6);
    assert.equal(saved.material,'brick');
});

test('Снос комнаты сохраняет только стену, у которой остаётся опора на её высоте',()=>{
    const {earth,openings}=setup([floor(0,0,8),floor(1,0,10.6)],[wall(1,0,'z',10.6)]);
    openings.set('z:1,0',{});
    assert.ok(earth.planRemoveRoom(1,0).reason);
    assert.equal(earth.planRemoveRoom(0,0).count,1);
    openings.clear();
    assert.equal(earth.removeRoom(1,0).count,2);
    assert.equal(earth.walls.size,0);
    assert.ok(earth.foundationAt(0,0));
    earth.replayBuild();
    assert.equal(earth.walls.get('z:1,0').deck,10.6);
});

test('Перенос стены не захватывает соседний этаж и не сдвигает стену на чужую плиту',()=>{
    const {earth}=setup([floor(0,0,8),floor(1,0,10.6),floor(0,-1,10.6)],
        [wall(0,0,'x',8),wall(1,0,'x',10.6)]);
    const run=earth.wallRun('x:0,0');
    assert.equal(run.to,0);
    assert.ok(earth.planMove(run,-1).reason);
    assert.equal(earth.walls.size,2);
});

test('Общая стена соседних комнат на одном этаже остаётся после сноса',()=>{
    const {earth}=setup([floor(0,0,8),floor(1,0,8)],[wall(1,0,'z',8)]);
    assert.equal(earth.removeRoom(0,0).count,1);
    assert.equal(earth.walls.get('z:1,0').deck,8);
});

test('Новая стена на границе идёт по выбранной плите в обоих направлениях',()=>{
    const {earth}=setup([floor(0,0,8),floor(1,0,8),floor(0,-1,10.6),floor(1,-1,10.6)],[]);
    const edge={x:1,z:0,axis:'x',deck:10.6};
    assert.equal(earth.editWalls(edge,0,'whiteWall',true).deck,10.6);
    assert.equal(earth.editWalls({...edge,x:0},1,'whiteWall').count,2);
    assert.equal(earth.walls.get('x:0,0').deck,10.6);
    assert.equal(earth.walls.get('x:1,0').deck,10.6);
});

test('Обычную комнату можно сузить, отменить перенос и снова открыть сохранение',()=>{
    const {earth,load}=setup([0,1,2].flatMap(x=>[floor(x,0,8),floor(x,1,8)]),[]);
    assert.ok(earth.buildRoom({x:0,z:0},{x:2,z:1}).count);
    const run=earth.wallRun('z:3,0');
    assert.equal(run.to,1);
    assert.equal(earth.moveWall(run,-1).reason,undefined);
    assert.equal(earth.walls.get('z:2,0').deck,8);
    assert.equal(earth.foundationAt(2,0),null);
    assert.equal(earth.replayBuild().tool,'moveWall');
    const restored=load();
    assert.equal(restored.walls.size,10);
    assert.equal(restored.walls.get('z:3,0').deck,8);
    assert.equal(restored.foundationAt(2,0).deck,8);
});

test('Протяжка по нижнему этажу не меняет скрытую стену и не списывает монеты',()=>{
    const {earth}=setup([floor(0,0,8),floor(1,0,8),floor(1,-1,10.6)],[wall(1,0,'x',10.6)]);
    const slice={walls:new Set(['x:1,0']),hidden:new Set([earth.foundationAt(1,-1)])};
    const balance=earth.family.coins;
    const anchor={axis:'x',x:0,z:0,deck:8};
    for(const preview of [true,false]){
        assert.match(earth.editWalls(anchor,1,'brickWall',preview,slice).reason,/этаж/);
        assert.match(earth.editWalls({...anchor,x:1},1,'removeWall',preview,slice).reason,/этаж/);
        assert.match(earth.editWalls({...anchor,x:1,z:-1},1,'brickWall',preview,slice).reason,/этаж/);
    }
    assert.equal(earth.family.coins,balance);
    assert.equal(earth.walls.size,1);
    assert.equal(earth.walls.get('x:1,0').material,'white-brick');
});
