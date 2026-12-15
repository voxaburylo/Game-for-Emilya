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

test('Линия не пропускает этапы. Повторный пуск не дублирует материал и премию',()=>{
    const {ctx,sites}=setup(),j=ctx.quarryJob(sites[0]);
    j.receive(.9);
    assert.equal(j.process(1),0);
    j.receive(.6);
    assert.equal(j.process(1),1);
    assert.equal(j.process(2),0);
    j.receive(1.5);
    assert.equal(j.process(2),1);
    assert.equal(j.process(2),0);
    assert.equal(j.process(3),0);
    j.receive(3);
    assert.equal(j.process(3),1);
    assert.equal(j.process(3),0);
    for(const step of [1,2,3])assert.equal(j.process(step),5);
    assert.equal(j.bonus(),12);
    assert.equal(j.status().earned,64);
    assert.equal(j.process(4),0);
});

test('Готовая продукция и свет переживают перезапуск. Оплата за заказ и премия начисляются раздельно один раз',()=>{
    const {ctx,sites}=setup(),j=ctx.quarryJob(sites[1]),e=ctx.forestEarth(yard(),{job:j});
    j.restore({delivered:6250000});
    j.state.lights=true;
    assert.equal(j.process(1),6);
    assert.ok(e.save());
    const home=()=>ctx.forestEarth(yard(),{district:true});
    const initial=home().family.coins;
    assert.equal(ctx.collectQuarryPay(home()),88);
    const copy=ctx.quarryJob(sites[1]),next=ctx.forestEarth(yard(),{job:copy});
    assert.equal(copy.state.lights,true);
    assert.equal(copy.available(2),6);
    assert.equal(copy.process(2),6);
    assert.equal(copy.process(3),6);
    assert.equal(ctx.collectQuarryPay(home()),0);
    assert.ok(next.save());
    assert.equal(ctx.collectQuarryPay(home()),12);
    assert.equal(ctx.collectQuarryPay(home()),0);
    assert.equal(home().family.coins,initial+100);
    assert.equal(ctx.quarryJob(sites[0]).bonus(true),0);
});

test('На площадке видны и выбираются только построенные объекты. Кабина перекрывает касание решётки',()=>{
    const T=require('../walk/three.min.js');
    const {ctx,sites}=setup(),job=ctx.quarryJob(sites[0]);
    ctx.document={createElement:()=>({getContext:()=>({fillRect(){},strokeRect(){},fillText(){}})})};
    vm.runInContext(fs.readFileSync(path.join(WALK,'quarry-works.js'),'utf8'),ctx);
    const scene=new T.Scene(),blocks=[];
    const works=ctx.quarryWorks(T,scene,job,(...b)=>blocks.push(b));
    const camera=new T.PerspectiveCamera(49,1,.13,155);
    const pick=(x,y,z,obstacles=[])=>{
        scene.updateMatrixWorld(true);
        camera.position.set(x,15+y,z+7);
        camera.lookAt(x,15+y,z);camera.updateMatrixWorld(true);
        return works.hit(0,0,camera,obstacles);
    };
    assert.equal(pick(-11,1.6,-8),-1);
    assert.equal(pick(11,3,-8.5),undefined);
    assert.equal(pick(18.5,5,-8.5),undefined);
    works.level(1);
    assert.equal(pick(11,3,-8.5),1);
    works.level(2);
    assert.equal(pick(18.5,5,-8.5),undefined);
    works.level(3);
    assert.equal(pick(18.5,5,-8.5),3);
    assert.equal(blocks.filter(b=>b[0]===18.5).length,1);
    camera.position.set(0,21,-9.5);camera.lookAt(0,15,-9.5);camera.updateMatrixWorld(true);
    const cab=new T.Mesh(new T.BoxGeometry(2,2,2));
    cab.position.set(0,18,-9.5);cab.updateMatrixWorld(true);
    assert.equal(works.hit(0,0,camera,[]),0);
    assert.equal(works.hit(0,0,camera,[cab]),undefined);
    works.run(3);works.update(1);assert.equal(works.busy,true);
    works.update(2);assert.equal(works.busy,false);
    assert.equal(job.bonus(),0);
});

test('Два рейса после отгрузки. Весы, пауза, остаток и однократная оплата при возвращении',()=>{
    const {ctx,sites}=setup(),j=ctx.quarryJob(sites[1]),e=ctx.forestEarth(yard(),{job:j});
    const home=()=>ctx.forestEarth(yard(),{district:true}),initial=home().family.coins;
    assert.equal(j.depart('port'),false);
    j.receive(6);
    for(const n of [1,2,3])j.process(n);
    assert.equal(j.depart('missing'),false);
    assert.ok(j.depart('mill'));
    assert.equal(j.state.trip.cargo,4);
    assert.equal(j.depart('port'),false);
    assert.equal(j.weigh(),false);
    assert.equal(j.deliver(),0);
    j.state.trip.m=18;
    assert.equal(j.deliver(),0);
    assert.ok(j.weigh());
    assert.ok(e.save());
    assert.equal(ctx.collectQuarryPay(home()),100);
    const k=ctx.quarryJob(sites[1]),f=ctx.forestEarth(yard(),{job:k});
    assert.equal(k.state.trip.weighed,true);
    assert.equal(k.deliver(),0);
    k.state.trip.m=k.route().length;
    assert.equal(k.deliver(),12);
    assert.equal(k.deliver(),0);
    assert.ok(f.save());
    assert.equal(ctx.collectQuarryPay(home()),12);
    assert.ok(k.depart('port'));
    assert.equal(k.state.trip.cargo,2);
    k.state.trip.m=18;k.weigh();
    k.state.trip.m=k.route().length;
    assert.equal(k.deliver(),10);
    assert.equal(k.depart('mill'),false);
    assert.ok(f.save());
    assert.equal(ctx.collectQuarryPay(home()),10);
    assert.equal(ctx.collectQuarryPay(home()),0);
    assert.equal(home().family.coins,initial+122);
});

test('Самосвал останавливается у закрытого шлагбаума и лотка при 15, 30 и 60 Гц',()=>{
    const {ctx,sites}=setup();
    vm.runInContext(fs.readFileSync(path.join(WALK,'quarry-route.js'),'utf8'),ctx);
    for(const id of ['port','mill'])for(const hz of [15,30,60]){
        const job=ctx.quarryJob(sites[0]);
        job.restore({delivered:6e6,line:[6,6,6]});
        job.depart(id);
        const run=ctx.quarryDrive(job);
        const drive=(seconds,steer=0)=>{
            for(let i=0;i<seconds*hz;i++)run.advance(1/hz,true,false,steer);
        };
        assert.equal(run.action(),false);
        drive(8,1);
        assert.equal(run.trip.m,18);
        assert.equal(run.speed,0);
        assert.equal(run.action(),true);
        drive(.5);
        assert.equal(run.trip.m,18);
        drive(6,-1);
        assert.ok(run.trip.lane<0&&run.trip.lane>=-1.6);
        drive(30);
        assert.equal(run.trip.m,run.route.length);
        assert.ok(run.action());
        assert.equal(run.action(),false);
        drive(2);
        assert.ok(run.tilt>.9);
        assert.equal(job.freight(),0);
        drive(4);
        assert.equal(run.tilt,0);
        assert.equal(run.paid,id==='port'?20:12);
        assert.equal(job.freight(),run.paid);
        assert.equal(job.waiting(),2);
        assert.equal(run.action(),false);
    }
});
