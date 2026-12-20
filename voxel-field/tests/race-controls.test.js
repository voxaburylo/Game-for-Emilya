'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const T=require('../walk/three.min.js');
function load(context,...scripts){
    const ctx=vm.createContext(context);
    for(const file of scripts)vm.runInContext(fs.readFileSync(path.join(__dirname,'../walk/'+file+'.js'),'utf8'),ctx);
    return ctx;
}
test('Автомобиль: съезд с педали отпускает газ, скольжение не включает R',()=>{
    const noop=()=>{},pedals={},buttons={};
    for(const [k,x,y] of [['gas',200,80],['brake',130,80],['reverse',130,10],['left',0,80]]){
        buttons[k]={dataset:{k},classList:{toggle:noop},setPointerCapture:noop,
            addEventListener(e,fn){this[e]=fn;},getBoundingClientRect:()=>({left:x,right:x+60,top:y,bottom:y+60})};
    }
    const ctx=load({addEventListener:noop},'tractor');
    const release=ctx.bindDrivePad({id:'car-drive',querySelectorAll:()=>Object.values(buttons),
        querySelector:()=>({getBoundingClientRect:()=>({left:0,width:120})})},pedals,()=>false);
    const point=(clientX,clientY=100,pointerId=1)=>({clientX,clientY,pointerId,buttons:1,stopPropagation:noop,preventDefault:noop});
    buttons.gas.pointerdown(point(220));buttons.left.pointerdown(point(18,100,2));
    assert.ok(pedals.gas&&pedals.steer<0);
    buttons.gas.pointermove(point(80));
    assert.ok(!pedals.gas&&pedals.steer<0);
    buttons.gas.pointermove(point(150));
    assert.ok(pedals.brake&&!pedals.reverse);
    buttons.gas.pointermove(point(150,30));assert.ok(!pedals.reverse&&!pedals.brake);
    buttons.gas.pointerup(point(150,30));buttons.reverse.pointerdown(point(150,30));
    assert.ok(pedals.reverse);release();assert.ok(!pedals.reverse&&!pedals.gas&&!pedals.brake&&!pedals.steer);
});
test('Удержание тормоза не включает задний ход на 15, 30 и 60 Гц',async()=>{
    const {createCarPhysics}=require('../walk/car-physics.js'),C=await import('../walk/vendor/cannon-es.min.js');
    for(const hz of [15,30,60]){
        const p=createCarPhysics(C,{ground:()=>0,collision:{gather:()=>[]}}),car={model:'hatchback',x:0,z:0,rot:0,hw:.9,hd:2,v:0,steer:0,slip:0};
        p.attach(car,[[.75,1.3],[-.75,1.3],[.75,-1.25],[-.75,-1.25]].map(([x,z])=>({pivot:{position:{x,y:.31,z}},hub:.31,radius:.31,front:z>0})));
        for(let i=0;i<hz*3;i++)p.step(1/hz,1,0);
        assert.ok(car.v>7);
        const start=car.z;
        for(let i=0;i<hz*4;i++)p.step(1/hz,1,0,true);
        assert.ok(car.brake&&Math.abs(car.v)<.18&&car.z-start<18,hz+' Гц, скорость '+car.v);
        for(let i=0;i<hz;i++)p.step(1/hz,-1,0);
        assert.ok(car.v< -1);p.detach();
    }
});
function track(){
    let now=0;
    const canvas=new Proxy({},{get:(o,k)=>o[k]||(()=>{})});
    const hud={children:[{},{},{},{}],style:{},querySelector(){return this;},getContext:()=>canvas};
    const ctx=load({performance:{now:()=>now},document:{body:{append(){}},createElement:()=>hud},addEventListener(){}},'race-events','race-track');
    const car={x:0,z:0,v:0},autos={car,place(x,z,rot){Object.assign(car,{x,z,rot});}};
    const rt=ctx.createRaceTrack(T,new T.Scene(),{ground:()=>13,texture:async()=>new T.Texture(),autos,earth:{}});
    return {rt,car,autos,tick(n,delta=1000/30){for(let i=0;i<n;i++){now+=delta;rt.update(1/30);}}};
}
test('Пауза вкладки не пропускает старт и не завершает локальный дрифт за кадр',()=>{
    const {rt,tick}=track();
    rt.begin('drift','npc');tick(1,8000);assert.ok(rt.hold);
    tick(92);assert.ok(!rt.hold);tick(1,70000);assert.ok(!rt.result);
    tick(1801);assert.ok(rt.result);rt.stop();assert.ok(!rt.active&&!rt.hold);
});
test('Все шесть стартов, отмена, повтор, выход водителя во время отсчёта',()=>{
    const {rt,tick,autos}=track();
    for(const id of ['ring','dirt','ridge','gravel','drift','slide']){
        rt.begin(id,'solo');tick(5);assert.equal(rt.active,id);assert.ok(rt.hold);
        rt.stop();assert.ok(!rt.hold&&!rt.active);
        rt.begin(id,'npc');tick(95);assert.ok(!rt.hold&&rt.opponents.length===3);
        rt.stop();
    }
    rt.begin("ring","solo");autos.car=null;tick(1);assert.ok(!rt.active&&!rt.hold);
});

test('На арене соперники не пересекаются между собой и со стоящей на старте машиной',()=>{
    const ctx=load({},'race-events','race-track');
    const t=vm.runInContext('raceTracks.drift',ctx);
    const bots=[0,1,2].map(i=>ctx.raceOpponent(t,i));
    // Расстояние больше двух полудиагоналей кузова хэтчбека при любом развороте.
    const clearance=2*Math.hypot(1.025,1.915);
    for(let i=0;i<=t.time*20;i++){
        const points=[t.grid[0]];
        for(const bot of bots){
            bot.advance(i/20);
            const p=bot.pose();
            for(const q of points)assert.ok(Math.hypot(q.x-p.x,q.z-p.z)>clearance,'пересечение на '+i/20+' с');
            points.push(p);
        }
    }
});
