'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {load,WALK}=require('../tools/harness');
const {ctx,plan:P,field}=load();
for(const f of ['city-real','collision'])vm.runInContext(fs.readFileSync(path.join(WALK,f+'.js'),'utf8'),ctx);
const items=P.layout.items,lamps=items.filter(o=>o.t==='lamp');

test('Вдоль улиц бетонные столбы с лампой над дорогой, на площади, в парке и на мосту чугунные фонари',()=>{
    const poles=lamps.map(o=>({o,pose:ctx.cityLampPose(P,o)}));
    assert.ok(poles.filter(p=>p.pose.pole).length>=45);
    for(const {o,pose} of poles){
        if(o.id.startsWith('park-'))assert.equal(pose.pole,false,o.id);
        if(!pose.pole){assert.equal(pose.head.x,o.x);continue;}
        const gap=(x,z)=>P.liveAt(x,z,30).roadGap;
        assert.ok(gap(pose.head.x,pose.head.z)<gap(o.x,o.z)-1,'лампа смотрит на дорогу '+o.id);
        assert.ok(!P.liveAt(o.x,o.z,.15)?.house,o.id);
    }
    for(const o of lamps.filter(o=>o.id.startsWith('rl-'))){
        assert.ok(Math.abs(field.mapHeight(o.x,o.z)-P.level)<.3,o.id);
        assert.ok(!P.liveAt(o.x,o.z,.2)?.road,o.id);
    }
});

test('Провода идут только между соседними столбами одной стороны улицы',()=>{
    const spans=ctx.cityWireSpans(P,items);
    assert.ok(spans.length>=30);
    for(const [a,b] of spans){
        assert.equal(a.pose.street,b.pose.street);
        assert.ok(Math.hypot(a.o.x-b.o.x,a.o.z-b.o.z)<30);
    }
});

test('Заборы не стоят на дорогах, тротуарах и в домах, к двери каждого дома можно пройти с улицы',()=>{
    const fences=ctx.cityFences(P,items,P.layout.plants);
    assert.ok(fences.length>=30);
    const pads=items.filter(o=>o.t==='area'&&items.some(c=>c.t==='container'&&P.rectGap(o,o.w,o.d,c.x,c.z)<.01));
    for(const f of fences){
        if(pads.some(o=>P.rectGap(o,o.w,o.d,f.x,f.z)<.01))continue;
        const at=P.liveAt(f.x,f.z,.05);
        assert.ok(!at||!at.road&&!at.house&&!at.area,JSON.stringify(f));
    }
    const collision=ctx.createCollision();
    collision.add((x,z,X,Z,out)=>{for(const f of fences)out.push({x:f.x,z:f.z,hw:f.w/2,hd:.06,rot:f.r});});
    for(const o of items.filter(o=>o.id.startsWith('sin-home')))for(let d=o.d/2+.6;d<o.d/2+4;d+=.1){
        const [dx,dz]=P.rot(0,d,o.r);
        assert.ok(collision.free(o.x+dx,o.z+dz),o.id+' '+d);
    }
});

test('Остановка не закрывает вход в «Усе для дому», почтомат у маркета повёрнут к улице, правки не возвращаются',()=>{
    const door=o=>{const [dx,dz]=P.rot(0,o.d/2+1.2,o.r);return {x:o.x+dx,z:o.z+dz};};
    const avr=door(items.find(o=>o.id==='sin-avr')),stop=items.find(o=>o.id==='dt-m');
    assert.ok(Math.hypot(stop.x-avr.x,stop.z-avr.z)>5);
    const atb=items.find(o=>o.id==='sin-atb'),locker=items.find(o=>o.id==='dt-n');
    const front={x:locker.x+Math.sin(locker.r),z:locker.z+Math.cos(locker.r)};
    assert.ok(P.rectGap(atb,atb.w,atb.d,front.x,front.z)>P.rectGap(atb,atb.w,atb.d,locker.x,locker.z)+.5);
    const copy=JSON.parse(JSON.stringify(P.layout));
    copy.items=copy.items.filter(o=>!o.id.startsWith('rl-'));
    assert.ok(!P.setLayout(copy).items.some(o=>o.id.startsWith('rl-')));
    P.setLayout(P.defaultLayout());
});
