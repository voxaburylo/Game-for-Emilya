'use strict';
// Характер машин (26.12.2026): просьба «полноценный автосимулятор гонок». Раньше Нива держала поворот как суперкар,
// а потолок скорости почти у всех был один. Проверяем развесовку, шины, мотор и воздух.
const {test}=require('node:test'),assert=require('node:assert/strict'),path=require('node:path'),{pathToFileURL}=require('node:url');
const {createCarPhysics,carSpecs}=require('../walk/car-physics.js');
const cannon=import(pathToFileURL(path.join(__dirname,'../walk/vendor/cannon-es.min.js')).href),models=Object.keys(carSpecs);
async function make(model,tune={}){
    const P=createCarPhysics(await cannon,{ground:()=>0,soft:()=>0,collision:{gather:()=>[]}});
    const car={model,x:0,z:0,rot:0,hw:.85,hd:2.05,v:0,steer:0,slip:0,tune},flip=carSpecs[model].flip?-1:1;
    P.attach(car,[[.75,1.3,true],[-.75,1.3,true],[.75,-1.25,false],[-.75,-1.25,false]]
        .map(([x,z,front])=>({pivot:{position:{x,y:.31,z:z*flip}},hub:.31,radius:.31,front})));
    const run=(sec,gas,turn=0,brake=false)=>{for(let i=0;i<Math.round(sec*60);i++)P.step(1/60,gas,turn,brake);};
    run(1,0);
    return {P,car,run};
}
const front=w=>(w[0].load+w[1].load)/w.reduce((n,o)=>n+o.load,0);
test('Вес: у хэтчбека тяжёлый нос, у суперкара корма; стоят все ровно',async()=>{
    const part={};
    for(const m of models){
        const {P}=await make(m);part[m]=front(P.pose().wheels);
        assert.ok(Math.abs(part[m]-carSpecs[m].nose)<.03,m+' спереди '+part[m].toFixed(2));
        const q=P.body.quaternion;assert.ok(Math.abs(2*(q.w*q.x-q.y*q.z))<.012,m+' стоит с наклоном');
    }
    assert.ok(part.hatchback>.57&&part.supercar<.45);
});
test('Поворот: суперкар держит заметно крепче Нивы, никого не разворачивает',async()=>{
    const g={};
    for(const m of models){
        const {P,car}=await make(m);while(car.v<14)P.step(1/60,1,0);
        let sum=0;for(let i=0;i<180;i++){P.step(1/60,car.v<14?1:0,1);assert.ok(car.drift<.3,m+' занос '+(car.drift*57.3).toFixed(0)+'°');
            if(i>=90)sum+=Math.abs(P.body.angularVelocity.y)*Math.hypot(P.body.velocity.x,P.body.velocity.z)/9.82/90;}
        g[m]=sum;
    }
    assert.ok(g.supercar>g.niva*1.25,'суперкар '+g.supercar.toFixed(2)+'g, Нива '+g.niva.toFixed(2)+'g');
    assert.ok(g.coupe>g.hatchback&&g.hatchback>g.zhiguli);
});
test('Предел скорости у каждой свой, его задаёт воздух, а не стенка',async()=>{
    const top={};
    for(const m of models){const {P,car}=await make(m);for(let i=0;i<2400;i++)P.step(1/60,1,0);top[m]=car.v*3.6;}
    assert.ok(top.zhiguli<85&&top.supercar>120,JSON.stringify(top));
    const {P,car}=await make('hatchback');while(car.v<20)P.step(1/60,1,0);
    const a=car.v;for(let i=0;i<60;i++)P.step(1/60,1,0);const first=car.v-a;for(let i=0;i<300;i++)P.step(1/60,1,0);
    const b=car.v;for(let i=0;i<60;i++)P.step(1/60,1,0);
    assert.ok(first>(car.v-b)*2&&car.v>b,'у предела разгон гаснет плавно');
});
test('Суперкар прижимает к дороге воздухом',async()=>{
    const {P,car}=await make('supercar'),sum=()=>P.pose().wheels.reduce((n,w)=>n+w.load,0)/4;
    const still=sum();while(car.v<30)P.step(1/60,1,0);P.step(1/60,1,0);
    assert.ok(sum()>still*1.1,'нагрузка '+sum().toFixed(2));
});
