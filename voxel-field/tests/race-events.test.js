'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const {load,WALK}=require('../tools/harness');
const {field,world,ctx}=load(),tracks=vm.runInContext('raceTracks',ctx);
test('У каждого типа по две трассы, стартовая решётка помещается на покрытии',()=>{
    for(const icon of ['mud','ring','drift']){
        const choices=vm.runInContext('Object.keys(raceEvents)',ctx).map(k=>tracks[k]).filter(t=>t.icon===icon);
        assert.equal(choices.length,2);
        for(const t of choices){
            assert.equal(t.grid.length,4);
            for(const g of t.grid){
                assert.equal(ctx.raceTrackAt(g.x,g.z)?.id,t.route||t.id);
                assert.equal(ctx.racePavedAt(g.x,g.z),t.kind!=='dirt');
            }
        }
    }
});
test('Восточные кольца не прерываются ручьём, деревьями и обрывами',()=>{
    for(const t of [tracks.ridge,tracks.gravel]){
        for(const [i,p] of t.line.entries()){
            const q=t.line[(i+1)%t.line.length];
            const y=field.height(p.x,p.z);
            assert.ok(y>5);
            assert.ok(Math.abs(y-field.height(q.x,q.z))<.42,t.id+' '+i);
            assert.equal(ctx.raceTrackClear(p.x,p.z),true);
            assert.equal(!!ctx.raceDirtAt(p.x,p.z),t.kind==='dirt');
        }
    }
    for(let i=41;i<72;i++)for(let j=-35;j< -14;j++){
        const p=field.prop(i,j);
        if(p)assert.equal(ctx.raceTrackAt(p.x,p.z),null);
    }
});
test('Соперники проходят все маршруты, результат независим от шага отображения',()=>{
    for(const id of vm.runInContext('Object.keys(raceEvents)',ctx)){
        const t=tracks[id];
        for(let i=0;i<3;i++){
            const bot=ctx.raceOpponent(t,i),ref=ctx.raceOpponent(t,i);
            for(let time=0;time<250&&!bot.ms;time+=.5){
                bot.advance(time);
                const p=bot.pose();
                assert.equal(ctx.raceTrackAt(p.x,p.z)?.id,t.route||id,id+' '+bot.s);
            }
            ref.advance(Infinity);
            assert.ok(bot.ms>0);assert.equal(bot.ms,ref.ms);assert.equal(bot.score,ref.score);
            if(t.time)assert.ok(bot.score>0);
        }
    }
});
test('Приз однажды за гонку, сохранение баланса и отказ при сходе или ошибке записи',()=>{
    const store=new Map();
    ctx.localStorage={getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v)};
    world.frontier=field;
    for(const file of ['turned-soil.js','earth.js','prices.js'])vm.runInContext(fs.readFileSync(path.join(WALK,file),'utf8'),ctx);
    const open=()=>ctx.forestEarth(world,{district:true}),earth=open();
    const before=earth.family.coins;
    const result=[{me:true,ms:80000,place:1},{ms:85000,place:2}];
    const race=()=>({mode:'online',t:tracks.ring});
    const r=race();
    for(let i=0;i<3;i++)assert.equal(ctx.raceAward(r,result,earth).coins,90);
    assert.equal(open().family.coins,before+90);
    for(const places of [result.slice(0,1),[result[0],{ms:Infinity}],[{me:true,ms:Infinity,place:2},result[1]]])
        assert.equal(ctx.raceAward(race(),places,earth).coins,0);
    assert.equal(ctx.raceAward(race(),result,{pay:()=>false}).failed,true);
    assert.equal(earth.family.coins,before+90);
    for(const [score,coins] of [[0,0],[500,20],[1500,40],[3000,70]]){
        const drift={t:tracks.slide,mode:'solo'};
        assert.equal(ctx.raceAward(drift,[{me:true,score,ms:60000}],earth).coins,coins);
    }
});
