'use strict';
// Отзыв 23.12.2026: «Хаммер еле плетётся», «Нива на трамплинах подпрыгивает очень высоко», «как у автосимулятора».
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path'),{pathToFileURL}=require('node:url');
const {createCarPhysics,carSpecs}=require('../walk/car-physics.js');
const cannon=import(pathToFileURL(path.join(__dirname,'../walk/vendor/cannon-es.min.js')).href);
async function make(model,{ground=()=>0,boost=1}={}){
    const P=createCarPhysics(await cannon,{ground,collision:{gather:()=>[]},soft:()=>.2});
    const flip=carSpecs[model].flip?Math.PI:0,car={model,x:0,z:0,rot:flip,hw:.85,hd:2.05,v:0,steer:0,slip:0,boost};
    P.attach(car,[[.75,1.3,true],[-.75,1.3,true],[.75,-1.25,false],[-.75,-1.25,false]]
        .map(([x,z,front])=>({pivot:{position:{x:flip?-x:x,y:.31,z:flip?-z:z}},hub:.31,radius:.31,front})));
    return {P,car};
}
const models=Object.keys(carSpecs);
test('Кочка в полметра на 60 км/ч не подбрасывает ни одну машину',async()=>{
    const hump=(x,z)=>z>40&&z<45?.5*Math.sin(Math.PI*(z-40)/5)**2:0;
    for(const model of models){
        const {P,car}=await make(model,{ground:hump});let high=0;
        for(let i=0;i<600&&car.z<90;i++){P.step(1/60,car.v<16.7?1:0,0);const p=P.pose();if(car.z>38)high=Math.max(high,p.y-hump(p.x,p.z));}
        assert.ok(car.z>=60&&high<1.1,model+' взлетела на '+high.toFixed(2)+' м');
    }
});
test('С настоящего трамплина машина всё же летит',async()=>{
    const ramp=(x,z)=>z>40&&z<48?(z-40)/8:0,{P,car}=await make('niva',{ground:ramp});let air=0;
    for(let i=0;i<600&&car.z<90;i++){P.step(1/60,car.v<16.7?1:0,0);if(P.pose().wheels.every(w=>!w.contact))air++;}
    assert.ok(air>15&&air<45,'в воздухе '+(air/60).toFixed(2)+' с');
});
test('Самая разбитая машина едет, а не ползёт',async()=>{
    const src=fs.readFileSync(path.join(__dirname,'../walk/garage.js'),'utf8').match(/function boostOf\(c\)\{[\s\S]*?\n    \}/)[0];
    const boost=vm.runInNewContext('const record=()=>({hp:0});'+src+';boostOf({})');
    for(const model of models){
        const {P,car}=await make(model,{boost});for(let i=0;i<900;i++)P.step(1/60,1,0);
        assert.ok(car.v*3.6>50,model+' '+(car.v*3.6).toFixed(0)+' км/ч');
    }
});
test('Передачи у каждой машины свои, на ровном ходу мотор не ревёт у предела',async()=>{
    const seen=new Set();
    for(const model of models){
        const {P,car}=await make(model);seen.add(carSpecs[model].gears.join());
        let first=0;for(let i=0;i<1200;i++){P.step(1/60,1,0);if(car.gear===1)first=Math.max(first,car.v*3.6);}
        assert.ok(first>17,model+' первая до '+first.toFixed(0));
        assert.ok(car.load>.2&&car.load<.75,model+' нагрузка '+car.load.toFixed(2));
        assert.ok(car.rpm<.72*6700,model+' '+car.rpm.toFixed(0)+' об/мин');
    }
    assert.equal(seen.size,models.length);
});
test('Разгон разный: суперкар быстрее всех, Семёрка медленнее хэтчбека',async()=>{
    const time=async model=>{const {P,car}=await make(model);let i=0;while(car.v<13.9&&i<1200){P.step(1/60,1,0);i++;}return i/60;};
    const t={};for(const m of models)t[m]=await time(m);
    assert.equal(Math.min(...Object.values(t)),t.supercar);
    assert.ok(t.zhiguli>t.hatchback&&t.suv>t.supercar+.4,JSON.stringify(t));
});
