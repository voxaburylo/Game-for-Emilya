'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {load,WALK}=require('../tools/harness');
const script=(name,ctx)=>vm.runInContext(fs.readFileSync(path.join(WALK,name+'.js'),'utf8'),ctx,{filename:name+'.js'});

function climate(search='',iso='2026-12-15T12:00Z'){
    const ctx=vm.createContext({URLSearchParams,location:{search},Date:class extends Date{
        static now(){return Date.parse(iso);}
        constructor(...args){super(...(args.length?args:[iso]));}
    }});
    script('weather',ctx);
    return ctx.WorldWeather;
}

test('A game year passes in one week: Mon–Tue spring, Wed–Thu summer, Fri–Sat autumn, Sunday winter',()=>{
    // Kyiv midnight = 22:00 UTC the day before (fixed UTC+2).
    for(const [iso,season] of [
        ['2026-12-20T12:00Z','winter'],   // Sunday
        ['2026-12-20T21:59Z','winter'],['2026-12-20T22:00Z','spring'],   // Monday 00:00
        ['2026-12-22T22:00Z','summer'],   // Wednesday
        ['2026-12-24T22:00Z','autumn'],   // Friday
        ['2026-12-26T21:59Z','autumn'],['2026-12-26T22:00Z','winter']    // Sunday 00:00
    ])assert.equal(climate('?season=invalid',iso).season,season,iso);
    const spring=climate('','2026-12-21T09:00Z');
    // planted Saturday 23:59, checked Monday 00:02: only the 3 minutes outside winter count
    assert.equal(spring.growingTime(Date.parse('2026-12-19T21:59Z'),Date.parse('2026-12-20T22:02Z')),180000);
    // two whole weeks contain two winter days
    assert.equal(spring.growingTime(Date.parse('2026-12-01T00:00Z'),Date.parse('2026-12-15T00:00Z')),12*864e5);
    assert.equal(climate('?season=winter&weather=clear').uniforms.wxSnow.value,.9);
    assert.equal(climate('?season=summer').uniforms.wxSnow.value,0);
});

test('Winter prevents sowing before payment, keeps an old crop and permits spring sowing',()=>{
    const key='riverside.walk.earth.v1',cell={x:-17,z:30};
    const saved=JSON.stringify({beds:[cell,{x:-16,z:30,crop:'carrot',planted:1,covered:1}]});
    const store=new Map([[key,saved]]);
    function enter(season){
        const {ctx,world}=load();
        Object.assign(ctx,{WorldWeather:climate('?season='+season),localStorage:{
            getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v)
        }});
        for(const file of ['turned-soil','earth','garden-care'])script(file,ctx);
        return {ctx,e:ctx.forestEarth(world)};
    }
    const {ctx,e}=enter('winter'),before=e.family.coins,bed=e.bedAt(-16,30);
    const original=JSON.stringify(bed);
    assert.equal(e.openHole(-17,30),false);
    assert.equal(e.sowSeed(-17,30,'carrot'),false);
    assert.equal(e.water(-16,30),false);
    assert.equal(e.graze(-16,30),null);
    assert.equal(ctx.GardenCare.needs(bed,0,false).length,0);
    // Спелая морковка под снегом не «молодеет» и зовёт собрать (T4 №10).
    assert.equal(e.growth(bed),1);
    assert.deepEqual([...ctx.GardenCare.needs(bed,1,false)],['harvest']);
    assert.equal(JSON.stringify(bed),original);
    assert.equal(ctx.gardenAreaPlan(e,'carrot',[cell]).items.length,0);
    assert.equal(e.decorate([cell],'rose').count,0);
    assert.equal(e.family.coins,before);
    assert.equal(store.get(key),saved);
    assert.equal(e.harvest(-16,30),true,'спелое собирается и зимой');
    assert.equal(e.bedAt(-16,30).crop,null);
    store.set(key,saved);
    const {ctx:warm,e:thawed}=enter('spring');
    assert.equal(thawed.bedAt(-16,30).crop,'carrot');
    assert.equal(warm.gardenAreaPlan(thawed,'carrot',[cell]).items.length,1);
    assert.ok(thawed.openHole(-17,30));
    assert.ok(thawed.sowSeed(-17,30,'carrot'));
    assert.ok(thawed.family.coins<before);
    assert.equal(enter('summer').e.bedAt(-17,30).crop,'carrot');
});

test('Packed oak and birch keep all bark triangles and lose every leaf card',()=>{
    const w=climate('?season=winter');
    for(const name of ['oak','birch']){
        const b=fs.readFileSync(path.join(WALK,'forest_'+name+'.mesh'));
        const n=b.readUInt32LE(0),len=b.readUInt32LE(4);
        const uv={getX:i=>b.readFloatLE(32*i+32),getY:i=>b.readFloatLE(32*i+36)};
        const array=Array.from({length:len},(_,i)=>b.readUInt16LE(8+n*32+2*i));
        let kept;
        w.winterTree({attributes:{uv},index:{array},setIndex:v=>{kept=v;}});
        const bark=i=>uv.getX(i)<1/7&&uv.getY(i)>6/7;
        assert.ok(kept.length>0&&kept.length<len);
        assert.equal(kept.length%3,0);
        assert.ok(kept.every(bark));
        assert.equal(kept.length,array.filter(bark).length);
    }
});

test('Winter offers three distinct daily activities even without tools, with farming back in spring',()=>{
    const ctx=vm.createContext({WorldWeather:climate('?season=winter')});
    script('quests',ctx);
    const counts=()=>ctx.availableDailies({}).map(t=>t.count);
    assert.equal(new Set(counts()).size,3);
    assert.ok(counts().includes('travels'));
    assert.ok(!ctx.availableDailies({rod:true,axe:true,coop:true}).some(t=>['picked','caught','dug','sown','jobs','mushrooms'].includes(t.count)));
    ctx.WorldWeather=climate('?season=spring');
    assert.ok(counts().includes('sown'));
    assert.ok(ctx.availableDailies({rod:true}).some(t=>t.count==='caught'));
});
