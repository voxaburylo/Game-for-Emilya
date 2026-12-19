'use strict';
// День, ночь и погода (weather.js) и зарастание ям от техники (earth.healRuts), 19.12.2026.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const {load,WALK}=require('../tools/harness');
const W=require('../walk/weather.js');

test('Ночью темно, днём светло, рассвет около 6:00, закат около 20:00',()=>{
    assert.equal(W.daylight(2*60).light,0);
    assert.equal(W.daylight(13*60).light,1);
    assert.ok(W.daylight(5*60).light<.05&&W.daylight(8*60).light>.5);
    assert.ok(W.daylight(19*60).light>.3&&W.daylight(21*60+30).light<.05);
});
test('Зимой идёт снег, летом — только дождь; погода одна и та же при каждом входе',()=>{
    let snowWinter=0,rainWinter=0,snowSummer=0,rainSummer=0;
    for(let t=0;t<60*1440;t+=30){
        const w=W.at(t,0),s=W.at(t,6);
        snowWinter+=w.snow>.3;rainWinter+=w.rain>.3;snowSummer+=s.snow>.3;rainSummer+=s.rain>.3;
        assert.deepEqual(W.at(t,0),w,'по номеру дня, без случайности');
    }
    assert.ok(snowWinter>rainWinter*2,'зимой снег чаще: '+snowWinter+' / '+rainWinter);
    assert.equal(snowSummer,0);
    assert.ok(rainSummer>50,'летом бывают дожди: '+rainSummer);
    const dry=Array.from({length:60},(_,d)=>W.plan(d,6).episodes.length===0).filter(Boolean).length;
    assert.ok(dry>10&&dry<40,'есть и сухие дни: '+dry);
});
test('Дождь не начинается рывком',()=>{
    for(let t=0;t<20*1440;t++){
        const a=W.at(t,6),b=W.at(t+1,6);
        assert.ok(Math.abs(a.rain-b.rain)<.06&&Math.abs(a.cloud-b.cloud)<.06,'минута '+t);
    }
});

// ---------- ямы от техники ----------
const {ctx,world}=load();
for(const f of ['turned-soil.js','earth.js'])vm.runInContext(fs.readFileSync(path.join(WALK,f),'utf8'),ctx,{filename:f});
const store=new Map();
function fresh(){
    store.clear();
    ctx.localStorage={getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v)};
    return ctx.forestEarth(world);
}
const sh=(x,z)=>ctx.surveyHeight(world,x,z);
function spot(earth){
    for(let z=world.z+8;z<world.z+world.depth-8;z+=1)for(let x=world.x+8;x<world.x+world.width-8;x+=1){
        let ok=true,h=sh(x,z);
        for(let d=-4;d<=4&&ok;d+=.5)for(let e=-4;e<=4&&ok;e+=.5)ok=earth.bladeFree(x+d,z+e)&&Math.abs(sh(x+d,z+e)-h)<.25;
        if(ok&&h>4.38+1)return {x,z,h};
    }
    throw new Error('нет места');
}
function dig(earth,p){
    for(let pass=1;pass<=3;pass++){
        let carry=0;
        for(let s=0;s<40;s++){
            const r=earth.bladePass({x:p.x-2+s*.1,z:p.z,yaw:Math.PI/2,width:2.4,reach:.55,edge:p.h-.2*pass,carry,hold:99,capacity:102.5,fill:false});
            carry=r.carry;earth.soilStep(1/60);
        }
        for(let i=0;i<600;i++)earth.soilStep(1/60);
    }
    earth.bladeCommit(true);
}
test('Яма от ковша зарастает за трое игровых суток, трава возвращается',()=>{
    const earth=fresh(),p=spot(earth);
    dig(earth,p);
    const depth=p.h-sh(p.x,p.z);
    assert.ok(depth>.3,'вырыли '+depth.toFixed(2));
    assert.ok(earth.scraped.size>0);
    const t0=50000;
    earth.healRuts(t0);
    earth.healRuts(t0+1440);
    const left=p.h-sh(p.x,p.z);
    assert.ok(left>depth*.5&&left<depth*.8,'через сутки осталось около 2/3: '+left.toFixed(2)+' из '+depth.toFixed(2));
    earth.save();
    // Загрузка сохранения: время ямы не сбрасывается.
    const again=ctx.forestEarth(world);
    again.healRuts(t0+3*1440);
    assert.ok(Math.abs(sh(p.x,p.z)-p.h)<.03,'через трое суток яма засыпана: '+(p.h-sh(p.x,p.z)).toFixed(3));
    assert.equal(again.scraped.size,0,'трава снова растёт');
});
test('Выровненная за монеты земля не «зарастает» обратно',()=>{
    const earth=fresh(),p=spot(earth);
    assert.equal(earth.levelStroke([{x:p.x,z:p.z}],1.5,p.h+.4),'level');
    const raised=sh(p.x,p.z);
    earth.healRuts(1000);earth.healRuts(1000+5*1440);
    assert.ok(Math.abs(sh(p.x,p.z)-raised)<1e-6);
});
