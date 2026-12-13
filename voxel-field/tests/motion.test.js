'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const {WALK}=require('../tools/harness');
const ctx=vm.createContext({document:{querySelector:()=>({querySelector:()=>null})}});
const read=name=>fs.readFileSync(path.join(WALK,name),'utf8');
vm.runInContext(read('walk.js').split('function bindWalkStick')[0],ctx);
for(const name of ['physics.js','collision.js','frontier.js','ride.js']){
    vm.runInContext(read(name),ctx,{filename:name});
}
const rides=vm.runInContext('rideKinds',ctx);
function drive(kind,hz,grade=0){
    const motion=ctx.residentMotion();
    ctx.walkRide={braking:false,gait:()=>kind?{...rides[kind],grade}:null};
    let x=0,z=0,speed=0;
    function tick(seconds,dx,dz){
        for(let i=0;i<seconds*hz;i++){
            const m=motion.update(dx,dz,null,0,1/hz);
            x+=m.vx/hz;z+=m.vz/hz;speed=m.speed;
        }
    }
    tick(1,0,0);assert.equal(speed,0);
    tick(2,0,1);tick(1,1,0);tick(1,0,0);
    const coast=speed;
    ctx.walkRide.braking=true;
    tick(1,0,0);assert.equal(speed,0);
    return {x,z,coast};
}
for(const kind of [null,'bike','scooter']){
    test('Путь при разгоне, повороте и остановке одинаков на 10–60 кадрах/с: '+(kind||'пешком'),()=>{
        const ref=drive(kind,60);
        assert.ok(ref.x>0&&ref.z>0);
        for(const hz of [10,15,20,30]){
            const p=drive(kind,hz);
            assert.ok(Math.hypot(p.x-ref.x,p.z-ref.z)<.001);
        }
        if(kind){
            assert.ok(drive(kind,30,.3).coast<ref.coast);
            assert.ok(drive(kind,30,-.3).coast>ref.coast);
        }
    });
}
test('Падение с края и остаток времени приземления не зависят от длины кадра',()=>{
    for(const hz of [10,30,60]){
        const body=ctx.createBodyPhysics({floor:x=>x<0?1:0,steps:()=>[]});
        const p={x:-.01,z:0};
        body.update(p,0);
        p.x=.6;
        for(let i=0;i<hz*.2;i++)body.update(p,1/hz);
        assert.equal(body.falling,true);
        assert.ok(Math.abs(p.y-(1-4.9*.2*.2))<1e-6);
        for(let i=0;i<Math.round(hz*.3);i++)body.update(p,1/hz);
        assert.equal(p.y,0);
        assert.equal(body.falling,false);
        assert.ok(Math.abs(body.update(p,0).recover-(.38+Math.sqrt(2/9.8)-.5))<1e-6);
        p.x=10;
        assert.equal(body.update(p,.01).recover,0);
    }
});
test('Быстрый спуск по ровному склону не считается прыжком',()=>{
    const body=ctx.createBodyPhysics({floor:x=>1-.8*x,steps:()=>[]});
    const p={x:0,z:0};
    body.update(p,0);p.x=1;
    assert.equal(body.update(p,.15).falling,false);
    assert.ok(Math.abs(p.y-.2)<1e-6);
});
test('Дополнительное дерево на границе чанков блокирует путь только до рубки',()=>{
    const c=ctx.createCollision(),felled=new Set();
    const chunks=new Map([['0,0',{solids:[{x:32,z:15,kind:0,scale:1,grove:true}]}]]);
    c.add(ctx.frontierObstacles({size:32,prop:()=>null},chunks,felled));
    assert.equal(c.free(32.4,15),false);
    const path=c.route(30,15,32,15);
    assert.ok(path.length>0);
    const end=path.at(-1);
    assert.ok(c.free(end.x,end.z)&&Math.hypot(end.x-32,end.z-15)<1);
    assert.ok(c.route(30,15,34,15).length>1);
    felled.add('32,15');
    assert.equal(c.free(32,15),true);
    assert.equal(c.route(30,15,34,15).length,1);
});
test('Нажатие на препятствие прямо под ногами всегда возвращает точку',()=>{
    const c=ctx.createCollision();
    c.add((a,b,d,e,out)=>out.push({x:0,z:0,hw:1,hd:.2}));
    const path=c.route(0,-.5,0,-.42);
    assert.ok(path.length>0&&c.free(path[0].x,path[0].z));
});

test('Вход в рыбалку сбрасывает джойстик и игнорирует старое касание',()=>{
    const stick={offsetWidth:20,style:{}};
    const pad={querySelector:()=>stick,getBoundingClientRect:()=>({left:0,top:0,width:100,height:100}),setPointerCapture(){}};
    const handlers=new Map();
    const zone=vm.createContext({document:{querySelector:()=>pad,addEventListener(){}},
        window:{addEventListener:(k,fn)=>handlers.set(k,fn)}});
    vm.runInContext(read('walk.js').split('// Step through the cells')[0],zone);
    const axes=zone.bindWalkStick(()=>{},()=>{});
    const touch={pointerId:2,button:0,clientX:90,clientY:50};
    pad.onpointerdown(touch);
    assert.ok(axes.right>0);
    handlers.get('fishing-start')();
    pad.onpointermove(touch);
    assert.equal(axes.right,0);
    assert.equal(stick.style.transform,'');
    pad.onpointerdown({...touch,pointerId:3});
    assert.ok(axes.right>0);
});

test('Пересечение пальцев не разворачивает камеру, следующий поворот и зум работают',()=>{
    const zone=vm.createContext({document:{querySelector:()=>({querySelector:()=>null}),addEventListener(){}},
        window:{addEventListener(){}}});
    vm.runInContext(read('walk.js').split('// Step through the cells')[0],zone);
    const canvas={setPointerCapture(){}},moves=[];
    zone.bindScenePointers(canvas,{down(){},cancel(){},up(){assert.fail('ложное касание');}},
        (x,y,twist,zoom)=>moves.push({twist,zoom}));
    const touch=(pointerId,clientX,clientY)=>({pointerId,clientX,clientY});
    canvas.onpointerdown(touch(1,100,100));
    canvas.onpointerdown(touch(2,122,100));
    canvas.onpointermove(touch(2,78,100));
    canvas.onpointermove(touch(2,78,89));
    assert.deepEqual(moves[0],{twist:0,zoom:1});
    assert.ok(Math.abs(moves[1].twist-Math.atan(.5))<1e-10);
    assert.ok(Math.abs(moves[1].zoom-Math.sqrt(1.25))<1e-10);
    canvas.onpointerup(touch(2,78,89));
    canvas.onpointerup(touch(1,100,100));
});

test('Переход на бег и торможение без рывка и лишнего пути',()=>{
    ctx.walkRide=null;
    for(const hz of [15,30,60]){
        const motion=ctx.residentMotion();
        const tick=pressure=>motion.update(0,pressure,null,0,1/hz).speed;
        let speed=0;
        for(let i=0;i<hz*2;i++){
            const next=tick(1);
            if(i===hz/3-1)assert.ok(next<1.7,'Резкий переход на бег '+next);
            assert.ok(next>=speed-1e-8);
            speed=next;
        }
        assert.equal(speed,4.85);
        let distance=0;
        for(let i=0;i<hz;i++){
            const next=tick(0);
            if(i===0)assert.ok((speed-next)*hz<6,'Резкое начало торможения');
            assert.ok(next<=speed);
            distance+=next/hz;
            speed=next;
        }
        assert.equal(speed,0);
        assert.ok(Math.abs(distance-4.85**2/36)<.003);
        tick(1);tick(0);tick(1);
        motion.stop();
        assert.equal(tick(0),0);
    }
});

test('Резкая смена направления на бегу требует повторного разгона',()=>{
    ctx.walkRide=null;
    for(const hz of [15,30,60]){
        const motion=ctx.residentMotion();
        const tick=dz=>motion.update(0,dz,null,0,1/hz).vz;
        for(let i=0;i<2*hz;i++)tick(1);
        const reverse=Array.from({length:2*hz},()=>tick(-1));
        assert.ok(reverse[0]>0);
        assert.ok(reverse.some(v=>Math.abs(v)<.65));
        const half=reverse[Math.floor(.5*hz)];
        assert.ok(half<0&&half>=-1.7,'Скорость после разворота '+half);
        assert.equal(reverse.at(-1),-4.85);
    }
});

test('Тонкая стена, скольжение в угол, отход и дверь при 15–60 Гц',()=>{
    for(const hz of [15,30,60]){
        const c=ctx.createCollision();
        c.add((x,z,u,v,out)=>out.push({x:0,z:0,hw:.03,hd:2,tag:'wall'},{x:-1,z:1,hw:1,hd:.03}));
        const hit=c.move(-.4,0,.4,0);
        assert.equal(hit.hit,'wall');
        assert.ok(hit.x<=-.29);
        let p={x:-1,z:-1};
        for(let i=0;i<hz;i++)p=c.move(p.x,p.z,p.x+3/hz,p.z+3/hz);
        assert.ok(Math.abs(p.x+.29)<1e-6&&Math.abs(p.z-.71)<1e-6);
        assert.ok(c.move(p.x,p.z,p.x-.1,p.z-.1).x<p.x);
        const door=ctx.createCollision();
        door.add((x,z,u,v,out)=>out.push({x:0,z:1,hw:.08,hd:.6},{x:0,z:-1,hw:.08,hd:.6}));
        assert.ok(door.move(-1,0,1,0).x>.99);
    }
});

test('Толчок мебели у стены не выбрасывает персонажа на улицу',()=>{
    for(const hz of [10,15,30,60])for(const direction of [1,-1]){
        const c=ctx.createCollision();
        c.add((a,b,d,e,out)=>out.push({x:0,z:0,hw:.5,hd:.08,wall:true},
            {x:0,z:direction*.65,hw:.5,hd:.5,tag:'furniture'}));
        const p=c.move(0,direction*.54,0,direction*(.54-.7/hz));
        assert.ok(direction*p.z>0&&c.free(p.x,p.z));
        assert.equal(c.clearWalls(p,{x:0,z:-direction*.5}),false);
    }
});

test('Посещение магазина оставляет твёрдыми боковые стены, заднюю стену и соседние здания',()=>{
    const source=read('city.js');
    const doorway=vm.runInContext(source.slice(source.indexOf('function cityDoorway('),source.indexOf('function createCity('))+'\ncityDoorway',ctx);
    for(const rot of [0,Math.PI/2,Math.PI,1.32]){
        const ox=Math.sin(rot),oz=Math.cos(rot),door={x:3*ox,z:3*oz,ox,oz,id:'shop'};
        const point=(x,z)=>[x*oz+z*ox,-x*ox+z*oz];
        const shapes=doorway([{x:0,z:0,hw:6,hd:3,rot,id:'shop'},{x:12,z:12,r:2}],door);
        const c=ctx.createCollision();
        c.add((a,b,d,e,out)=>out.push(...shapes));
        assert.ok(c.free(...point(0,1.4)));
        assert.ok(c.free(...point(0,3)));
        assert.ok(!c.free(...point(.62,3)));
        assert.ok(!c.free(...point(0,0)));
        assert.ok(!c.free(...point(0,-3)));
        assert.ok(!c.free(...point(-6,0)));
        assert.ok(!c.free(12,12));
        assert.equal(c.route(...point(0,2.3),...point(0,5.2)).length,1);
    }
});
