'use strict';
// Нива на двойном бугре грунтовой трассы (26.12.2026): приземлялась на корму, пружины швыряли её носом в землю,
// и на полном ходу машину останавливало и разворачивало на 55–90°.
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const {load,WALK}=require('../tools/harness');
const {ctx,field,world}=load();
ctx.localStorage={getItem:()=>null,setItem(){}};world.frontier=field;
for(const f of ['turned-soil.js','earth.js'])vm.runInContext(fs.readFileSync(path.join(WALK,f),'utf8'),ctx);
const earth=ctx.forestEarth(world,{district:true}),{dirt}=vm.runInContext('raceTracks',ctx);
const {createCarPhysics}=require('../walk/car-physics.js');
test('Приземление после бугра: машина едет дальше, а не втыкается носом',async()=>{
    const C=await import('../walk/vendor/cannon-es.min.js'),ground=(x,z)=>field.height(x,z),L=dirt.line,n=L.length;
    for(const from of [395,398,401,404,407,410]){
        const P=createCarPhysics(C,{rally:ctx.raceMudAt,verge:ctx.raceVerge,ground,soft:(x,z)=>earth.wheelSoftness(x,z),collision:{gather:()=>[]}});
        const s=L[from],car={model:'niva',x:s.x,z:s.z,rot:Math.atan2(s.tx,s.tz),hw:.91,hd:1.93,v:0,steer:0,slip:0,tune:{tyre:2,lift:1,drive:1}};
        P.attach(car,[[.75,1.3,true],[-.75,1.3,true],[.75,-1.25,false],[-.75,-1.25,false]]
            .map(([x,z,front])=>({pivot:{position:{x,y:.31,z}},hub:.31,radius:.31,front})));
        P.body.velocity.set(s.tx*17,0,s.tz*17);car.v=17;
        let slow=99,turned=0;
        for(let i=0;i<420;i++){
            const near=ctx.raceNear(car.x,car.z,'dirt');if(near.i>480||near.i<from-5)break;
            const p=L[(near.i+Math.floor(4+Math.abs(car.v)*.35))%n];let y=Math.atan2(p.x-car.x,p.z-car.z)-car.rot;y=Math.atan2(Math.sin(y),Math.cos(y));
            P.step(1/60,1,Math.max(-1,Math.min(1,-y*2.6)));
            slow=Math.min(slow,car.v);turned=Math.max(turned,car.drift);
        }
        assert.ok(slow>9&&turned<.6,`с точки ${from}: скорость упала до ${slow.toFixed(1)} м/с, развернуло на ${(turned*57.3).toFixed(0)}°`);
    }
});
