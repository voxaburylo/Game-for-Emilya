'use strict';
// Управление «как в автосимуляторе» (26.12.2026): плавный руль, педали с силой нажатия, геймпад, гоночная линия.
const {test}=require('node:test'),assert=require('node:assert/strict'),path=require('node:path'),{pathToFileURL}=require('node:url');
const {createCarInput,readCarPad}=require('../walk/car-controls.js');
const {createCarPhysics,steerAssist,carSpecs}=require('../walk/car-physics.js');
const {raceLinePath,raceLineSpeeds,raceLineHint}=require('../walk/race-line.js');
const vm=require('node:vm'),{ctx}=require('../tools/harness').load();
const raceTracks=Object.values(vm.runInContext('raceTracks',ctx)),raceNear=vm.runInContext('raceNear',ctx);
const cannon=import(pathToFileURL(path.join(__dirname,'../walk/vendor/cannon-es.min.js')).href),dt=1/60;
async function drive(model){
    const P=createCarPhysics(await cannon,{ground:()=>0,collision:{gather:()=>[]},soft:()=>0}),flip=carSpecs[model].flip?Math.PI:0;
    const car={model,x:0,z:0,rot:flip,hw:.9,hd:2,v:0,steer:0,slip:0},input=createCarInput();
    P.attach(car,[[.75,1.3,true],[-.75,1.3,true],[.75,-1.25,false],[-.75,-1.25,false]]
        .map(([x,z,front])=>({pivot:{position:{x:flip?-x:x,y:.31,z:flip?-z:z}},hub:.31,radius:.31,front})));
    const go=(turn,cap)=>{const o=input.update(dt,{turn,gas:car.v*3.6<cap?1:0},car);P.step(dt,o.gas,o.steer,false);};
    return {P,car,go};
}
test('Клавиша крутит руль плавно, отпустил — руль сам возвращается в ноль',()=>{
    const I=createCarInput(),first=I.update(dt,{turn:1}).steer;
    assert.ok(first>0&&first<.1,'первый кадр '+first);
    let n=1;while(I.update(dt,{turn:1}).steer<1&&n<200)n++;
    assert.ok(n*dt>.15&&n*dt<.45,'до упора '+(n*dt).toFixed(2)+' с');
    n=0;while(I.update(dt,{turn:0}).steer>0&&n<200)n++;
    assert.ok(n*dt<.35,'в ноль '+(n*dt).toFixed(2)+' с');
});
test('На скорости тот же руль крутится спокойнее',()=>{
    const slow=createCarInput(),fast=createCarInput();let a,b;
    for(let i=0;i<8;i++){a=slow.update(dt,{turn:1},{v:3}).steer;b=fast.update(dt,{turn:1},{v:20}).steer;}
    assert.ok(b<a*.75,a+' и '+b);
});
test('Сила нажатия доходит до педали, а отпускается педаль сразу',()=>{
    const I=createCarInput();let o;for(let i=0;i<60;i++)o=I.update(dt,{gas:.4,back:.6});
    assert.ok(Math.abs(o.gas-.4)<1e-9&&Math.abs(o.brake-.6)<1e-9);
    o=I.update(dt,{});assert.equal(o.gas,0);assert.equal(o.brake,0);
});
test('Геймпад: стик, газ и тормоз долями; дрожание стика и чужая раскладка не рулят',()=>{
    const pad=(x,b={},mapping='standard')=>({connected:true,mapping,axes:[x,0,0,0],buttons:Array.from({length:17},(_,i)=>({value:b[i]||0}))});
    const p=readCarPad([null,pad(.6,{7:.5,6:.2})]);
    assert.ok(p.turn>.2&&p.turn<.6&&p.gas>.4&&p.gas<.6&&p.back>.1&&p.back<.3&&p.used);
    assert.equal(readCarPad([pad(.06)]).used,false);
    assert.equal(readCarPad([pad(1,{},'')]),null);
    assert.equal(readCarPad([]),null);
});
test('Короткое касание стрелки на 65 км/ч лишь поправляет машину, она не виляет',async()=>{
    for(const model of ['hatchback','suv','niva','muscle','supercar']){
        const {car,go}=await drive(model);for(let i=0;i<900&&car.v*3.6<63;i++)go(0,65);
        const h=car.rot;for(let i=0;i<7;i++)go(1,65);for(let i=0;i<60;i++)go(0,65);
        const d=Math.abs(Math.atan2(Math.sin(car.rot-h),Math.cos(car.rot-h)))*57.3;
        assert.ok(d>.3&&d<2.6,model+' повернула на '+d.toFixed(1)+'°');
    }
});
test('Помощь рулю: на месте полный выворот, на скорости колесо держит лучший угол, занос ловится сам',()=>{
    const run=(turn,s)=>{const c={};let r;for(let i=0;i<60;i++)r=steerAssist(c,turn,s,dt);return r;};
    assert.ok(run(1,{v:0,front:0,rear:0,yaw:0})>.5);
    const fast=run(1,{v:18,front:0,rear:0,yaw:0});assert.ok(fast>.08&&fast<.3,'угол '+fast);
    assert.ok(run(1,{v:18,front:0,rear:0,yaw:0})>0&&run(-1,{v:18,front:0,rear:0,yaw:0})<0);
    assert.ok(run(0,{v:15,front:.2,rear:.3,yaw:0})>.1&&run(0,{v:15,front:-.2,rear:-.3,yaw:0})<-.1);
    // Мокрая или снежная дорога: колёса поворачиваются меньше, иначе машину сносит прямо.
    const wet={};let w;for(let i=0;i<60;i++)w=steerAssist(Object.assign(wet,{roadGrip:.5}),1,{v:18,front:0,rear:0,yaw:0},dt);
    assert.ok(w<fast*.9);
    // На грунте зад срывается раньше: с асфальтовым углом Ниву разворачивало на круге.
    const dirt={};let d;for(let i=0;i<60;i++)d=steerAssist(Object.assign(dirt,{dirt:true}),1,{v:18,front:0,rear:0,yaw:0},dt);
    assert.ok(d<fast*.85,d+' и '+fast);
});
test('Гоночная линия не выходит за дорогу, а перед крутым поворотом велит тормозить',()=>{
    const loops=raceTracks.filter(t=>t.line&&t.kind!=='drift');assert.ok(loops.length>=2);
    for(const t of loops){
        const path=raceLinePath(t);
        for(const p of path){const n=raceNear(p.x,p.z,t.route||t.id);assert.ok(n&&n.dist<=(t.half||4)-1,t.id+' '+n?.dist);}
        const safe=raceLineSpeeds(path,8.4,5.2);let i=0;safe.forEach((v,k)=>{if(v<safe[i])i=k;});
        assert.equal(raceLineHint(safe[i]+5,safe[i]),2);assert.equal(raceLineHint(safe[i]-3,safe[i]),0);
        // тормозить велят заранее: за несколько метров до поворота можно ехать лишь немного быстрее
        const n=path.length,before=safe[(i-2+n)%n];assert.ok(before<=Math.sqrt(safe[i]**2+2*5.2*(path[(i-1+n)%n].gap+path[(i-2+n)%n].gap))+.01);
    }
});
