'use strict';
// Подвеска, пробуксовка и педали (23.12.2026). Просьба: «пружины, жёсткость, пробуксовка, только вперёд и назад».
const {test}=require('node:test'),assert=require('node:assert/strict'),path=require('node:path'),{pathToFileURL}=require('node:url');
const {createCarPhysics,carDriven}=require('../walk/car-physics.js');
const cannon=import(pathToFileURL(path.join(__dirname,'../walk/vendor/cannon-es.min.js')).href);
async function make({model='hatchback',shapes=[],soft=0,tune,...rest}={}){
    const P=createCarPhysics(await cannon,{ground:()=>0,collision:{gather:()=>shapes},soft:()=>soft,...rest});
    const car={model,x:0,z:0,rot:0,hw:.85,hd:2.05,v:0,steer:0,slip:0,tune};
    P.attach(car,[[.75,1.3,true],[-.75,1.3,true],[.75,-1.25,false],[-.75,-1.25,false]]
        .map(([x,z,front])=>({pivot:{position:{x,y:.31,z}},hub:.31,radius:.31,front})));
    const run=(sec,gas,turn=0,each)=>{for(let i=0;i<Math.round(sec*60);i++){P.step(1/60,gas,turn);each?.(car,P.pose().wheels);}};
    run(.7,0);
    return {P,car,run};
}
test('Стоя вес лежит на всех колёсах, на тормозе нос клюёт, в повороте грузятся внешние колёса',async()=>{
    const m=await make();
    // У хэтчбека мотор впереди: на передних колёсах 60% веса.
    for(const [i,w] of m.P.pose().wheels.entries())assert.ok(Math.abs(w.load-(i<2?1.2:.8))<.12,'нагрузка '+w.load.toFixed(2));
    while(m.car.v<14)m.run(1/60,1);
    let dive=0;m.run(.6,-1,0,(c,w)=>dive=Math.max(dive,w[0].press-w[2].press));
    assert.ok(dive>.08,'нос просел на '+dive.toFixed(2));
    const n=await make();while(n.car.v<12)n.run(1/60,1);
    let side=0;n.run(1,.5,1,(c,w)=>side=Math.max(side,w[0].load-w[1].load));
    assert.ok(side>.3,'разница бортов '+side.toFixed(2));
});
test('Семёрка кренится заметно сильнее суперкара',async()=>{
    const lean=async model=>{const m=await make({model});while(m.car.v<12)m.run(1/60,1);let best=0;
        m.run(1,.5,1,()=>{const q=m.P.body.quaternion;best=Math.max(best,Math.abs(2*(q.x*q.y+q.w*q.z)));});return best*57.3;};
    const soft=await lean('zhiguli'),hard=await lean('supercar');
    assert.ok(soft>hard*2.5&&soft>2&&soft<9,'Семёрка '+soft.toFixed(1)+'°, суперкар '+hard.toFixed(1)+'°');
});
test('Колесо крутится само: на рыхлом срывается, без газа катится со скоростью дороги',async()=>{
    const m=await make({soft:.5});let spin=0,rpm=0;
    m.run(1.5,1,0,(c,w)=>{spin=Math.max(spin,w[0].slipV);rpm=Math.max(rpm,c.rpm);assert.ok(!w[2].driven&&w[2].slipV<.6);});
    assert.ok(spin>2.5&&m.car.slip>=0&&rpm>4000,'протектор быстрее дороги на '+spin.toFixed(1)+' м/с, '+rpm.toFixed(0)+' об/мин');
    m.run(1,0);
    for(const w of m.P.pose().wheels)assert.ok(Math.abs(w.omega*.31-m.car.v)<.4,'колесо '+(w.omega*.31).toFixed(1)+' машина '+m.car.v.toFixed(1));
});
test('Маслкар жжёт резину задними, полный привод стартует без визга',async()=>{
    const start=async model=>{const m=await make({model});let skid=0;m.run(1.5,1,0,c=>skid=Math.max(skid,c.skid));return skid;};
    assert.ok(await start('muscle')>.3);assert.ok(await start('supercar')<.1);
    assert.ok(carDriven({model:'zhiguli'},false)&&!carDriven({model:'zhiguli'},true));
    assert.ok(carDriven({model:'hatchback',tune:{drive:1}},false));
});
test('«Назад» на ходу тормозит до остановки, потом везёт назад; колёса при торможении не блокируются',async()=>{
    const m=await make();while(m.car.v<14)m.run(1/60,1);
    const z=m.car.z;let least=0;m.run(1.5,-1,0,(c,w)=>{if(c.v>3){assert.ok(c.brake);least=Math.min(least,...w.map(w=>w.slipV/c.v));}});
    assert.ok(least>-.5,'юз '+least.toFixed(2));
    m.run(2.5,-1);assert.ok(m.car.v<-2&&m.car.gear===-1,'скорость '+m.car.v.toFixed(1));
    assert.ok(z<m.car.z+30);
});
test('Стыки отбойника не останавливают машину при любом крене',async()=>{
    const R=40,shapes=[];
    for(let k=0;k<40;k++){const a=k*2/R;shapes.push({x:-R+Math.cos(a)*(R+2.5),z:Math.sin(a)*(R+2.5),hw:1.1,hd:.14,rot:-a+Math.PI/2,tag:'rail'});}
    for(const model of ['hatchback','zhiguli','niva','supercar']){
        const m=await make({model,shapes});let least=99,t=0;m.run(4.5,1,0,c=>{if((t+=1/60)>2.2)least=Math.min(least,c.v);});
        assert.ok(least>6,model+': скорость падала до '+least.toFixed(1));
    }
});
test('Внедорожник с лифтом и багажником в крутом повороте на буграх не ложится на крышу',async()=>{
    const ground=(x,z)=>.5*Math.sin(x*.21)+.45*Math.sin(z*.17+1)+.12*Math.sin(x*1.1+z*.9);
    for(const model of ['niva','suv']){
        const P=createCarPhysics(await cannon,{ground,collision:{gather:()=>[]},soft:()=>.1}),flip=model==='suv'?-1:1;
        const car={model,x:0,z:0,rot:flip<0?Math.PI:0,hw:.9,hd:2.1,v:0,steer:0,slip:0,boost:1.5,tune:{lift:1,tyre:2,drive:2,rack:1,rise:.12}};
        P.attach(car,[[.75,1.3,true],[-.75,1.3,true],[.75,-1.25,false],[-.75,-1.25,false]]
            .map(([x,z,front])=>({pivot:{position:{x:x*flip,y:.33,z:z*flip}},hub:.33,radius:.33,front})));
        let least=1;
        for(let i=0;i<60*20;i++){P.step(1/60,1,Math.floor(i/70)%3-1);const q=P.body.quaternion;least=Math.min(least,1-2*(q.x*q.x+q.z*q.z));}
        assert.ok(least>.5,model+': наклон до '+(Math.acos(least)*57.3).toFixed(0)+'°');
    }
});
test('В болоте машина садится в грязь вместе с колёсами, а не приподнимается над ней',async()=>{
    const dry=await make({model:'niva'}),bog=await make({model:'niva',sink:()=>.15,soft:.5});
    dry.run(3,0);bog.run(3,0);
    const down=dry.P.pose().y-bog.P.pose().y;
    assert.ok(down>.1&&down<.18,'опустилась на '+down.toFixed(2)+' м');
    assert.ok(Math.abs(bog.P.pose().wheels[0].lift)<.03,'колесо ушло вниз вместе с кузовом');
    bog.run(4,1);assert.ok(bog.car.z>2,'выехала на '+bog.car.z.toFixed(1)+' м');
});
