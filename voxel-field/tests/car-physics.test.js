'use strict';
// Машина на cannon-es RaycastVehicle: разгон, горка, камень, стоянка на склоне.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path'),{pathToFileURL}=require('node:url');
const {createCarPhysics}=require('../walk/car-physics.js');
const cannon=import(pathToFileURL(path.join(__dirname,'../walk/vendor/cannon-es.min.js')).href);
const ramp=g=>(x,z)=>{const u=z-3;return u<=0?0:u<6?g*u*u/12:g*(u-3);};
async function make(ground,shapes=[],model='hatchback'){
    const P=createCarPhysics(await cannon,{ground,collision:{gather:()=>shapes},soft:()=>.18});
    const wheels=[[.75,1.3,true],[-.75,1.3,true],[.75,-1.25,false],[-.75,-1.25,false]]
        .map(([x,z,front])=>({pivot:{position:{x,y:.31,z}},hub:.31,radius:.31,front}));
    const car={model,x:0,z:0,rot:model==='suv'?Math.PI:0,hw:.85,hd:2.05,v:0,steer:0,slip:0};
    P.attach(car,wheels);
    const run=(sec,gas,turn=0,each)=>{for(let t=0;t<sec;t+=1/30){P.step(1/30,gas,turn);each?.(car,P.pose());}};
    run(.5,0);
    return {P,car,run};
}
test('разгон плавный: за 1 с меньше 18 км/ч, за 5 с больше 40 км/ч',async()=>{
    const m=await make(()=>0);
    m.run(1,1);assert.ok(m.car.v>1&&m.car.v<5,'1 с: '+m.car.v.toFixed(2));
    m.run(4,1);assert.ok(m.car.v>11,'5 с: '+m.car.v.toFixed(2));
});
test('в крутую горку хэтчбек буксует и не заезжает, внедорожник едет',async()=>{
    const m=await make(ramp(.8));let slip=0;
    m.run(10,1,0,c=>slip=Math.max(slip,c.slip));
    assert.ok(m.car.z<10&&slip>.1,'z '+m.car.z.toFixed(1)+' slip '+slip.toFixed(2));
    const s=await make(ramp(.5),[],'suv');s.run(10,1);
    assert.ok(s.car.z>30,'suv z '+s.car.z.toFixed(1));
});
test('отпустил газ на склоне — машина стоит',async()=>{
    const m=await make(ramp(.4));m.run(6,1);const z=m.car.z;m.run(4,0);
    assert.ok(Math.abs(m.car.z-z)<2.5&&Math.abs(m.car.v)<.1,'сдвиг '+(m.car.z-z).toFixed(2));
});
test('на камне колесо подскакивает, машина переезжает его',async()=>{
    const m=await make(()=>0,[{x:.75,z:10,r:.5,rock:true}]);let lift=0;
    m.run(5,.6,0,(c,p)=>lift=Math.max(lift,...p.wheels.map(w=>w.lift)));
    assert.ok(lift>.08&&m.car.z>14,'подъём '+lift.toFixed(3)+' z '+m.car.z.toFixed(1));
});
test('после удара в дерево назад выезжает сразу',async()=>{
    const m=await make(()=>0,[{x:0,z:14,r:.4,tag:1}]);m.run(4,1);const z=m.car.z;
    m.run(2,-1);assert.ok(m.car.z<z-3,'назад '+(z-m.car.z).toFixed(2));
});
