'use strict';
// Управление велосипедом и самокатом: камера за спиной, горки, накат, берег, выход в тесноте.
// Запуск: node --test voxel-field/tests/ride-control.test.js
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const read=f=>fs.readFileSync(path.join(__dirname,'..',f),'utf8');
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const wrap=a=>Math.atan2(Math.sin(a),Math.cos(a));
const {context,THREE,noop,loaded}=require('../tools/actor-harness');

const gait=id=>vm.runInContext('({drag:rideKinds.'+id+'.drag,acceleration:rideKinds.'+id+'.acceleration,turnRate:rideKinds.'+id+'.turnRate,walk:rideKinds.'+id+'.walk,run:rideKinds.'+id+'.run})',context);
function motion(id){
    const source=read('walk/walk.js');
    return vm.runInNewContext(source.slice(source.indexOf('function residentMotion()'),source.indexOf('function bindWalkStick'))+'residentMotion()',
        {walkRide:{gait:()=>gait(id),braking:false},clamp});
}
// Джойстик, руль и камера вместе, как в кадре walk.js.
function rider(id,hz=30){
    const move=motion(id),view=context.rideView();
    const s={x:0,z:0,yaw:0,course:0,speed:0,turned:0,view};
    s.drive=(right,forward,seconds,options={})=>{
        const dt=1/hz;
        for(let i=0;i<seconds*hz;i++){
            const a=view.heading(s.yaw,right,forward);
            const m=move.update(forward*Math.sin(a)-right*Math.cos(a),forward*Math.cos(a)+right*Math.sin(a),null,0,dt,()=>0);
            s.x+=m.vx*dt;s.z+=m.vz*dt;s.speed=m.speed;
            if(m.speed>.01)s.course=Math.atan2(m.vx,m.vz);
            const before=s.yaw;
            s.yaw=view.update(s.yaw,right,forward,s.course,s.speed,dt,false,options.follow??true);
            s.turned+=s.yaw-before;
        }
        return s;
    };
    return s;
}

for(const id of ['bike','scooter'])for(const hz of [15,30,60]){
    test('Разворот на себя заканчивается прямой, камера за спиной — '+id+' '+hz+' Гц',()=>{
        const s=rider(id,hz);
        s.drive(0,1,2);s.drive(0,-1,4);
        assert.ok(Math.abs(wrap(s.course-s.yaw))<.15,'едет в камеру: '+wrap(s.course-s.yaw));
        const settled=s.course,z=s.z;
        s.drive(0,-1,3);
        assert.ok(Math.abs(wrap(s.course-settled))<.01,'кружит');
        assert.ok(s.z<z-8,'поехал назад');
        assert.ok(Math.abs(s.turned)<Math.PI*1.1);
    });
    test('Вбок — плавный поворот с видом на дорогу, маленький наклон не уводит — '+id+' '+hz+' Гц',()=>{
        const s=rider(id,hz);
        s.drive(0,1,2);s.drive(.17,.98,3);
        assert.ok(Math.abs(s.yaw)<.02,'палец чуть косо, а камера крутится');
        s.drive(1,0,1.5);
        assert.ok(s.yaw<-.9,'камера не заходит за спину: '+s.yaw);
        assert.ok(s.yaw>-2.2,'камера вертится слишком резко');
        s.drive(0,1,1);
        assert.ok(Math.abs(wrap(s.course-s.yaw))<.05);
    });
}

test('Свайп поворачивает вид и ждёт, выключенный автоповорот камеру не трогает',()=>{
    const s=rider('bike');
    s.drive(0,1,1);s.yaw+=.6;
    s.drive(1,0,1);
    assert.ok(Math.abs(s.yaw-.6)<1e-6);
    const off=rider('bike');
    off.drive(1,0,3,{follow:false});
    assert.equal(off.yaw,0);
});

for(const id of ['bike','scooter'])test('Крутая горка медленно, но едет. Отпустил джойстик — остановился — '+id,()=>{
    for(const grade of [0,.65,1]){
        const m=motion(id);let speed=0,way=0;
        for(let i=0;i<120;i++){speed=m.update(0,1,null,0,1/60,()=>grade).speed;way+=speed/60;}
        assert.ok(way>1.5,'стоит на подъёме '+grade+': '+way);
        const down=motion(id);
        for(let i=0;i<90;i++)down.update(0,1,null,0,1/60,()=>-grade);
        const first=down.update(0,0,null,0,1/60,()=>-grade).speed;
        assert.ok(first>1.5,'накат сразу после отпускания');
        for(let i=0;i<60*5;i++)speed=down.update(0,0,null,0,1/60,()=>-grade).speed;
        assert.equal(speed,0,'уносит вниз по склону '+grade);
    }
});

// Река: берег x<0, глубина растёт вправо.
async function river(saved,extra={}){
    const person=await context.loadForestActor('resident',1.76,'mark'),{body}=person;
    const world=new THREE.Group();world.add(body);body.rotation.order='YXZ';
    const {document,localStorage}=context,buttons={},said=[];
    const made=[];let ride;
    context.localStorage={getItem:()=>JSON.stringify(saved),setItem:(k,v)=>Object.assign(saved,JSON.parse(v))};
    const floor=x=>-.5*x;
    try{
        context.document={...document,querySelectorAll:()=>[],addEventListener:noop,
            createElement:()=>{const el={querySelector:id=>buttons[id]??={classList:{remove:noop}}};made.push(el);return el;}};
        ride=context.createRide(THREE,{resident:body,person,stop:noop,message:t=>said.push(t),floor,water:x=>-floor(x),...extra});
    }finally{context.document=document;}
    await loaded();
    return {body,ride,saved,said,world,pin:made.find(e=>e.className==='ride-park-pin'),leave:()=>buttons['#ride-exit'].onclick(),
        tick(n=1){for(let i=0;i<n;i++){
            person.play(ride.riding?ride.pose():'idle',24,1/30,undefined,true);
            ride.update(1/30,{pace:0,support:floor,busy:false});
        }},close(){context.localStorage=localStorage;}};
}

test('Велосипед, забытый в реке в старом сохранении, выходит на берег',async t=>{
    const g=await river({owned:{bike:true},riding:null,parked:{bike:{x:6,y:-3,z:0,yaw:1}}});t.after(g.close);
    g.body.position.set(-3,1.5,0);g.tick(2);
    const m=g.world.children.find(o=>o.userData.parked);
    assert.ok(m.position.x<0,'остался в воде: '+m.position.x);
    assert.ok(Math.abs(m.position.y+.5*m.position.x)<.02);
});

test('У кромки воды колёса останавливаются, из воды выехать можно',async t=>{
    const g=await river({owned:{bike:true},riding:'bike'});t.after(g.close);
    assert.equal(g.ride.shore(-1,0,-.8,0),false);
    assert.equal(g.ride.shore(.1,0,.4,0),false,'мелкий брод проезжаем');
    assert.equal(g.ride.shore(.5,0,.8,0),true);
    assert.equal(g.ride.shore(3,0,2.8,0),false,'к берегу дорога открыта');
    assert.equal(g.said.length,1);
});

test('В тесноте можно и слезть, и снова сесть',async t=>{
    const g=await river({owned:{bike:true},riding:'bike'},{canStand:()=>false});t.after(g.close);
    g.body.position.set(-4,2,0);g.tick(3);
    g.leave();g.tick(40);
    assert.equal(g.ride.riding,null,'застрял в седле');
    assert.ok(g.saved.parked.bike);
    context.WorldPins={set:noop};
    t.after(()=>delete context.WorldPins);
    g.tick(20);g.pin.onclick();
    assert.equal(g.ride.riding,'bike');
});

test('Полка «Транспорт» начинается с первой карточки',()=>{
    const rule=read('ui/play.css').match(/\[data-page=transport\]\):not\(\[hidden\]\)\{([^}]*)\}/)[1];
    assert.ok(!/justify-content:center/.test(rule));
});
