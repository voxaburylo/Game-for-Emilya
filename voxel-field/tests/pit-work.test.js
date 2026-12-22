'use strict';
// Большой карьер: земля, дороги, круг самосвала и пять работ (quarry-ground.js, pit-work.js).
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const {load,WALK}=require('../tools/harness');
const {world,field,ctx,riverLevel,plan}=load();
for(const name of ['prices','turned-soil','earth','quarry-business','quarry-jobs','pit-work'])
    vm.runInContext(fs.readFileSync(path.join(WALK,name+'.js'),'utf8'),ctx);
const get=code=>vm.runInContext(code,ctx),Q=get('quarryPlan');

test('Карьер не меняет землю усадеб и участков города',()=>{
    for(const e of get('homeEstates'))for(let x=e.x0;x<=e.x1;x+=2)for(let z=e.z0;z<=e.z1;z+=2)assert.equal(ctx.pitElevation(x,z,9),9,e.id);
    for(const [id,l] of Object.entries(get('cityLots')))if(!l.open&&id!=='quarry')
        for(let x=l.x-l.w/2;x<=l.x+l.w/2;x+=2)for(let z=l.z-l.d/2;z<=l.z+l.d/2;z+=2)assert.equal(ctx.pitElevation(x,z,9),9,id);
});
test('Двор ровный, дно ниже двора на 10 м, пруд с водой, остальное сухо',()=>{
    const Y=Q.yard;
    for(let x=Y.x0+1;x<Y.x1;x+=2)for(let z=Y.z0+3;z<Y.z1;z+=2)assert.ok(Math.abs(field.height(x,z)-Q.level)<.12,[x,z,field.height(x,z)].join());
    assert.ok(Math.abs(field.height(Q.dig.x,Q.dig.z)-Q.floor)<.05);
    assert.ok(field.height(Q.pond.x,Q.pond.z)<riverLevel);
    for(const p of [Q.jcb,Q.bucket,Q.load,Q.loader])assert.ok(field.height(p.x,p.z)>riverLevel+.3);
});
test('Дорога самосвала проходима: ни ям, ни ступенек, ни крутых подъёмов',()=>{
    for(const leg of ctx.pitRoute())for(const side of [-1.5,0,1.5]){
        let last=null;
        for(let s=0;s<=leg.line.length;s+=.5){
            const p=ctx.pitLineAt(leg.line,s),x=p.x+Math.cos(p.yaw)*side,z=p.z-Math.sin(p.yaw)*side,h=field.height(x,z);
            assert.ok(h>riverLevel+.3,leg.id+' вода '+[x,z].map(Math.round));
            if(last!==null)assert.ok(Math.abs(h-last)<.24,`${leg.id} ${side}: перепад ${(h-last).toFixed(2)} у ${x.toFixed(0)},${z.toFixed(0)}`);
            last=h;
        }
    }
});
test('Круг самосвала замкнут, на весы и к куче он встаёт точно',()=>{
    const r=ctx.pitRoute(),at=(l,s)=>ctx.pitLineAt(l.line,s);
    for(let i=0;i<3;i++){const a=at(r[i],1e9),b=at(r[(i+1)%3],0);assert.ok(Math.hypot(a.x-b.x,a.z-b.z)<.1);}
    const w=at(r[0],1e9);assert.ok(Math.hypot(w.x-Q.scale.x,w.z-Q.scale.z)<.1);
    assert.equal(r[1].dir,-1);
    const d=at(r[1],1e9);assert.ok(Math.hypot(d.x-Q.raw.x,d.z-Q.raw.z)<9);
});
test('Ковш погрузчика: набрал, поднял, высыпал в кузов, вернулся',()=>{
    const P=ctx.pitLoaderPose,scoop=get('pitScoop'),a=P(0),b=P(scoop);
    for(const k of ['side','drive','arm','bucket'])assert.ok(Math.abs(a[k]-b[k])<.02,k);
    assert.ok(P(3.9).bucket<-.4&&P(3.9).full);
    const dump=P(10.6);assert.ok(dump.side>.95&&dump.arm>.95&&dump.drive>.95&&dump.bucket>1&&!dump.full);
});
test('Экскаватор: круг замкнут, ковш не уходит под землю и высыпает над кучей',()=>{
    const P=ctx.pitExcavatorPose,E=get('pitExcavator'),a=P(0),b=P(E.time);
    for(const k of ['side','boom','stick','bucket'])assert.ok(Math.abs(a[k]-b[k])<.03,k);
    let last=a;
    for(let t=0;t<=E.time;t+=.05){
        const k=P(t),low=Math.min(ctx.pitBucketAt(k.boom,k.stick,k.bucket)[1],ctx.pitBucketAt(k.boom,k.stick,k.bucket,E.heel)[1]);
        assert.ok(low>-.05,t.toFixed(1)+' под землёй '+low.toFixed(2));
        for(const j of ['boom','stick','bucket'])assert.ok(Math.abs(k[j]-last[j])<.1,j+' рывок у '+t.toFixed(1));
        if(k.side>.1&&k.side<.9)assert.ok(low>.7,'поворот с ковшом у земли '+t.toFixed(1)+' '+low.toFixed(2));
        last=k;
    }
    const d=P(10.6),[reach,h]=ctx.pitBucketAt(d.boom,d.stick,d.bucket,E.bucket),G=Q.excavator,yaw=Math.atan2(Q.loader.pile[0]-G.x,Q.loader.pile[1]-G.z);
    assert.ok(d.side>.98);
    const x=G.x+Math.sin(yaw)*reach*E.scale,z=G.z+Math.cos(yaw)*reach*E.scale;
    assert.ok(Math.hypot(x-Q.loader.pile[0],z-Q.loader.pile[1])<3,'мимо кучи');assert.ok(h>2.6,h);
});
test('Рейс игрока: погрузка, весы, выгрузка, снова вниз',()=>{
    const d=ctx.pitDriver({capacity:4}),rig={...Q.load,speed:0,volume:0,driving:false};
    assert.equal(d.update(rig,.1).event,'sit');
    rig.driving=true;assert.equal(d.update(rig,.1).event,'fill');
    rig.speed=2;assert.notEqual(d.update(rig,.1).event,'fill');
    rig.volume=4;assert.equal(d.update(rig,.1).x,Q.scale.x);
    Object.assign(rig,{...Q.raw,speed:0});assert.notEqual(d.update(rig,.1).event,'tip','без весов не принимают');
    Object.assign(rig,Q.scale);let e;for(let i=0;i<20&&e!=='weighed';i++)e=d.update(rig,.1).event;
    assert.equal(e,'weighed');
    Object.assign(rig,{x:Q.raw.x,z:Q.raw.z-7});assert.equal(d.update(rig,.1).event,'tip');
    rig.volume=0;d.done();assert.equal(d.update(rig,.1).road,'down');
});
test('Копка: считается и набранное, и высыпанное в кузов',()=>{
    const d=ctx.pitDigger(.6);
    d.update({carry:.3,bed:0});d.update({carry:0,bed:0});
    assert.equal(d.update({carry:0,bed:0}).loaded,0,'мимо кузова не считается');
    d.update({carry:.5,bed:0});d.update({carry:0,bed:.5});
    assert.equal(d.update({carry:0,bed:.65}).done,true);
});
test('Лунки для зарядов у южной стены, далеко от машин и укрытия',()=>{
    for(const h of ctx.pitHoles()){
        assert.ok(Math.abs(field.height(h.x,h.z)-Q.floor)<.9);
        assert.ok(Math.hypot(h.x-Q.load.x,h.z-Q.load.z)>40);
        assert.ok(Math.hypot(h.x-Q.blast.box[0],h.z-Q.blast.box[1])>12);
    }
});
test('Пять работ с картинками, совладелец получает больше, сортировка разная',()=>{
    const jobs=get('pitJobs');assert.equal(jobs.length,5);
    for(const j of jobs){assert.ok(fs.existsSync(path.join(WALK,j.img)),j.img);assert.ok(ctx.pitPay(j.id,true)>ctx.pitPay(j.id,false));assert.ok(get('GameBalance').daily['pit_'+j.id]);}
    for(let k=0;k<30;k++){const s=ctx.pitStones();assert.equal(s.length,9);for(let i=2;i<9;i++)assert.ok(!(s[i]===s[i-1]&&s[i]===s[i-2]));}
});
test('Копать можно только в рабочей части ямы, и земля там меняется',()=>{
    ctx.localStorage={getItem:()=>null,setItem(){}};world.frontier=field;
    const earth=ctx.forestEarth(world,{district:true});
    earth.bindPlots({onChange(){},loaded:true,mine:new Set(),lots:[]});
    assert.equal(earth.bladeFree(Q.scale.x,Q.scale.z),false);assert.equal(earth.bladeFree(Q.dig.x,Q.dig.z),true);
    const before=field.height(Q.dig.x,Q.dig.z);
    const r=earth.backhoeCut({x:Q.dig.x,z:Q.dig.z,yaw:0,width:.64,edge:4.7,travel:.15,capacity:.25});
    assert.ok(r.cut>0&&field.height(Q.dig.x,Q.dig.z)<before);
});
