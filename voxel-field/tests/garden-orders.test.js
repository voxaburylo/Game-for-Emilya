'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');

function yard(){
    const saved=new Map();
    const ctx=vm.createContext({
        clamp:(x,l,h)=>Math.min(h,Math.max(l,x)),
        localStorage:{getItem:k=>saved.get(k)??null,setItem:(k,v)=>saved.set(k,v)}
    });
    for(const file of ['river.js','turned-soil.js','collision.js','earth.js'])
        vm.runInContext(fs.readFileSync(path.join(__dirname,'../walk',file),'utf8'),ctx,{filename:file});
    const earth=ctx.forestEarth({x:-8,z:-8,width:17,depth:17,plants:[],heights:Array(289).fill(12)});
    earth.family.coins=600;
    return {ctx,earth,saved};
}
const a={x:0,z:0},b={x:1,z:0};

test('Цена дорожки сверяется повторно, расчёт не тратит деньги и не пишет сохранение',()=>{
    const {ctx,earth:e,saved}=yard();
    const review=()=>e.decorate([a,b],'dirtPath','review');
    assert.equal(e.decorate([a],'dirtPath').count,1);
    const old=review();
    assert.equal(old.cost,4);
    assert.equal(e.replayBuild(false).reason,undefined);
    const before=[...saved],coins=e.family.coins;
    const next=review();
    assert.equal(next.cost,8);
    assert.notEqual(ctx.buildQuoteKey(old),ctx.buildQuoteKey(next));
    assert.equal(e.family.coins,coins);
    assert.deepEqual([...saved],before);
});

test('При равной цене замена цветов требует подтверждения, а правка вдали не влияет',()=>{
    const {ctx,earth:e}=yard();
    const review=()=>e.decorate([a,b],'tulip','review');
    const price=review().cost;
    assert.equal(e.decorate([a],'rose').count,1);
    const rose=review();
    assert.equal(rose.cost,price);
    assert.equal(rose.replaced,1);
    assert.equal(e.decorate([{x:3,z:2}],'gravelPath').count,1);
    assert.equal(ctx.buildQuoteKey(review()),ctx.buildQuoteKey(rose));
    assert.equal(e.decorate([a],'lavender').count,1);
    const lavender=review();
    assert.equal(lavender.count,rose.count);
    assert.equal(lavender.cost,rose.cost);
    assert.notEqual(ctx.buildQuoteKey(lavender),ctx.buildQuoteKey(rose));
});

test('Полив пропускает влажные, спелые, незасеянные и чужие клетки и сверяет новый посев',()=>{
    const {ctx}=yard();
    ctx.landOwns=x=>x<5;
    const cells=Array.from({length:6},(_,x)=>({x,z:1}));
    const crop={covered:1,planted:23,crop:'tomato'};
    const beds=[{...crop},{...crop,wet:5},{...crop,growth:1},{},undefined,{...crop}];
    const model={bedAt:x=>beds[x],growth:b=>b.growth||0,waterWait:b=>b.wet||0};
    const review=()=>ctx.gardenAreaPlan(model,'water',cells);
    const first=review();
    assert.deepEqual(Array.from(first.items,item=>item.x),[0]);
    assert.equal(first.skipped,5);
    assert.equal(first.cost,0);
    beds[0].planted=24;
    assert.equal(ctx.sameGardenPlan(first,review()),false);
    beds[0].wet=30;
    assert.equal(review().items.length,0);
});

test('Грядка за стеной недоступна даже со свободного места, с другой стороны доступна',()=>{
    const {ctx}=yard(),collision=ctx.createCollision();
    const shapes=[{x:.46,z:0,hw:.04,hd:.5}];
    collision.add((x,z,x1,z1,out)=>out.push(...shapes));
    assert.ok(collision.free(0,0));
    assert.equal(collision.clearReach(0,0,.8,0),false);
    assert.equal(collision.clearReach(1.6,0,.8,0),true);
    shapes.push({x:1.6,z:.23,r:.12});
    assert.equal(collision.clearReach(1.6,0,.8,0),false);
});

test('Частичная потеря участка не позволяет получить возврат за чужой пол и стены',()=>{
    const {ctx,earth:e,saved}=yard(),corner={x:1,z:1};
    assert.ok(e.buildRoom(a,corner,undefined,'foundation').count);
    assert.ok(e.buildRoom(a,corner).count);
    assert.ok(e.planRemoveRoom(0,0).count);
    ctx.landOwns=x=>x===0;
    const before=[...saved],coins=e.family.coins;
    assert.match(e.planRemoveRoom(0,0).reason||'',/чуж/);
    assert.match(e.removeRoom(0,0).reason||'',/чуж/);
    assert.equal(e.family.coins,coins);
    assert.equal(e.landscape.size,4);
    assert.equal(e.walls.size,8);
    assert.deepEqual([...saved],before);
});

test('В одной клетке свободная цель точна, а недоступная остаётся за краем маршрута',()=>{
    const c=yard().ctx.createCollision();
    c.add((x,z,x1,z1,out)=>out.push({x:.67,z:0,r:.4}));
    assert.ok(c.free(0,0));
    assert.ok(!c.free(.12,0));
    const path=c.route(0,0,.12,0);
    assert.equal(path.length,1);
    // Center stop must leave room for the body, even within a single grid cell.
    const end=path[0];
    assert.ok(c.free(end.x,end.z));
    assert.ok(Math.abs(end.x-(.67-.4-c.body))<.002);
    const clear=c.route(0,0,-.12,0);
    assert.equal(clear.length,1);
    assert.equal(clear[0].x,-.12);
    assert.equal(clear[0].z,0);
    assert.equal(path[0].z,0);
});

test('Нельзя сдвинуть стену или отменить строительство за счёт чужих клеток',()=>{
    const {ctx,earth:e,saved}=yard(),corner={x:1,z:1};
    assert.ok(e.buildRoom(a,corner,undefined,'foundation').count);
    assert.ok(e.buildRoom(a,corner).count);
    const run=e.wallRun('z:2,0');
    assert.ok(e.planMove(run,-1).count);
    ctx.landOwns=x=>x===0;
    const before=[...saved];
    assert.match(e.moveWall(run,-1).reason||'',/чуж/);
    assert.match(e.replayBuild().reason||'',/чуж/);
    assert.deepEqual([...saved],before);
});

test('Отпускание пальца над новой кнопкой сноса не считается вторым касанием',()=>{
    const {ctx}=yard(),handlers={},button={closest:()=>button,click:()=>hits++};
    let hits=0;
    ctx.document={elementFromPoint:()=>button};
    ctx.bindPlotButtons({addEventListener:(type,fn)=>handlers[type]=fn});
    function emit(type,pointerType,detail=1){
        let blocked=false;
        handlers[type]({pointerType,isPrimary:true,pointerId:3,clientX:69,clientY:485,target:button,detail,
            preventDefault(){},stopImmediatePropagation(){blocked=true;}});
        if(type==='click'&&!blocked)button.click();
    }
    // pointerdown и pointerup пришли на карту. Браузер пересчитал адрес
    // отложенного click по координатам на уже открытой панели.
    emit('click','touch');
    assert.equal(hits,0);
    for(const device of ['touch','mouse','pen']){
        const before=hits;
        for(const type of ['pointerdown','pointerup','click'])emit(type,device);
        assert.equal(hits,before+1);
        emit('click','touch');
        assert.equal(hits,before+1);
    }
    emit('click','',0);
    assert.equal(hits,4);
});
