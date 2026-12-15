'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const {load,WALK}=require('../tools/harness');
function setup(){
    const {world,ctx,field}=load();
    const store=new Map();
    ctx.localStorage={getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v)};
    for(const name of ['turned-soil.js','earth.js','quarry-jobs.js'])
        vm.runInContext(fs.readFileSync(path.join(WALK,name),'utf8'),ctx,{filename:name});
    const sites=vm.runInContext('quarrySites',ctx);
    return {world,ctx,field,store,sites};
}
function yard(){
    return {x:-24,z:-24,width:50,depth:50,plants:[],heights:Array(2500).fill(29)};
}
test('На участке оба ковша останавливаются на глубине пруда, в карьер можно приехать по сухой дороге',()=>{
    const {world,ctx,field,sites}=setup();
    for(const s of sites)assert.ok(field.mapHeight(s.x,s.z)>4.6&&field.within(s.x,s.z));
    const e=ctx.forestEarth(world,{district:true});
    const p={x:-43.5,z:71,edge:0,width:.49,reach:.4,travel:.1,yaw:0,quarry:true,capacity:20,hold:20,carry:0,fill:false};
    for(let i=0;i<130;i++)e.bladePass(p);
    assert.ok(Math.abs(e.quarryAt(p.x,p.z).depth-2.2)<.001);
    for(let i=0;i<130;i++)e.backhoeCut(p);
    assert.ok(Math.abs(e.quarryAt(p.x,p.z).depth-2.2)<.001);
});
test('Разные выработки, машины и выплаты сохраняются отдельно от дома и друг от друга',()=>{
    const {world,ctx,store,sites}=setup();
    const home=()=>ctx.forestEarth(world,{district:true}),initial=home().family.coins;
    const [sand,stone]=sites.map(s=>ctx.quarryJob(s));
    for(const j of [sand,stone]){
        const e=ctx.forestEarth(yard(),{job:j});
        const cut=e.bladePass({x:0,z:0,edge:0,width:.49,reach:.4,travel:.1,yaw:0,quarry:true,capacity:2,carry:0,fill:false});
        assert.ok(cut.cut>0);
        assert.ok(Math.abs(cut.density-j.site.density)<.01);
        assert.equal(e.gradeOffset(0,-9),0);
        e.dumpBlade(0,-9,j===sand?.8:1,1.8);
        j.state.blade.carry=.2;
        assert.ok(e.save());
    }
    assert.ok(!store.has('riverside.walk.earth.v1'));
    const next=ctx.quarryJob(sites[0]),e=ctx.forestEarth(yard(),{job:next});
    assert.ok(e.gradeOffset(0,0)<0);
    assert.equal(e.gradeOffset(0,-9),0);
    assert.equal(next.state.blade.carry,.2);
    assert.equal(next.status().progress,.8);
    assert.equal(e.dumpBlade(0,-9,.2,1.8),.2);
    e.save();
    const h=home();
    assert.equal(ctx.collectQuarryPay(h),20);
    assert.equal(home().family.coins,initial+20);
    assert.equal(ctx.collectQuarryPay(home()),0);
    assert.equal(home().family.coins,initial+20);
});
test('Малые порции переходят в следующий заказ, цена растёт после постройки',()=>{
    const {ctx,sites}=setup(),job=ctx.quarryJob(sites[0]);
    for(let i=0;i<25;i++)job.receive(.25);
    assert.equal(job.status().level,3);
    assert.equal(job.status().earned,64);
    assert.equal(job.status().progress,.25);
    job.receive(3.75);assert.equal(job.status().earned,120);
});
test('Полный куб, разделённый заслонкой на порции, оплачивается сразу даже после перезапуска',()=>{
    const {ctx,sites}=setup();
    let job=ctx.quarryJob(sites[0]);
    for(let i=0;i<3;i++){
        job.receive(1/3);
        const old=JSON.parse(JSON.stringify(job.state));
        job=ctx.quarryJob(sites[0]);job.restore(old);
    }
    assert.equal(job.status().earned,8);
    assert.equal(job.status().progress,0);
});
test('Старый глубокий котлован остаётся после переноса работ. Дальше углублять его нельзя',()=>{
    const {ctx}=setup();
    const p={x:0,z:0,yaw:0,width:.49,travel:.1,capacity:2,carry:0,edge:0};
    const old=ctx.forestEarth(yard());
    for(let i=0;i<90;i++)old.backhoeCut(p);
    old.bladeCommit(true);
    const depth=old.gradeOffset(0,0);
    assert.ok(depth<-3);
    const updated=ctx.forestEarth(yard(),{district:true});
    assert.equal(updated.gradeOffset(0,0),depth);
    assert.equal(updated.backhoeCut(p).cut,0);
    assert.equal(updated.gradeOffset(0,0),depth);
});
test('За пределами забоя нельзя накопать, перегрузка в отвал не оплачивается',()=>{
    const {ctx,sites}=setup(),job=ctx.quarryJob(sites[0]),e=ctx.forestEarth(yard(),{job});
    for(const z of [-10,-4,16]){
        assert.equal(e.bladePass({x:0,z,yaw:0,width:1,reach:.5,travel:.1,capacity:1,carry:0,edge:0,quarry:true}).cut,0);
        assert.equal(e.backhoeCut({x:0,z,yaw:0,width:1,travel:.1,capacity:1,carry:0,edge:0}).cut,0);
    }
    assert.equal(e.dumpBlade(0,5,1,1.8),1);
    assert.equal(job.status().progress,0);
    assert.equal(job.status().earned,0);
});
test('Сбой записи не создаёт заказ и не списывает зарплату. Повторное получение безопасно',()=>{
    const {ctx,sites}=setup(),job=ctx.quarryJob(sites[1]),e=ctx.forestEarth(yard(),{job});
    const home=ctx.forestEarth(yard(),{district:true}),initial=home.family.coins;
    const write=ctx.localStorage.setItem;
    ctx.localStorage.setItem=()=>{throw Error('full');};
    e.dumpBlade(0,-9,1,1.8);
    assert.equal(e.save(),false);
    assert.equal(ctx.collectQuarryPay(home),0);
    ctx.localStorage.setItem=write;assert.ok(e.save());
    ctx.localStorage.setItem=()=>{throw Error('full');};
    assert.equal(ctx.collectQuarryPay(home),0);
    assert.equal(home.family.coins,initial);
    ctx.localStorage.setItem=write;assert.equal(ctx.collectQuarryPay(home),12);
    assert.equal(ctx.collectQuarryPay(home),0);
});
