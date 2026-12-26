'use strict';
// Дрифт (23.12.2026, отзыв «дрифтить не получается, машина в занос не идёт»). На дрифт-трассу ребёнку давали
// переднеприводный хэтчбек, а помощники гасили любой занос. Проверяем езду теми же касаниями: газ и руль.
const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path');
const walk=path.join(__dirname,'../walk');
const {createCarPhysics,carSpecs}=require('../walk/car-physics.js');
async function make(model,{event=false,tune={},hz=30,ground=()=>5}={}){
    const C=await import(path.join(walk,'vendor/cannon-es.min.js'));
    const P=createCarPhysics(C,{ground,soft:()=>0,collision:{gather:()=>[]}});
    const wheels=[[.75,1.3,true],[-.75,1.3,true],[.75,-1.25,false],[-.75,-1.25,false]]
        .map(([x,z,front])=>({pivot:{position:{x,y:.31,z}},hub:.31,radius:.31,front}));
    const c={model,x:0,z:0,rot:0,hw:.9,hd:2.1,v:0,steer:0,slip:0,tune,driftEvent:event};
    P.attach(c,wheels);
    const run=(sec,gas,turn=0,hand=false,each)=>{for(let i=0;i<sec*hz;i++){P.step(1/hz,gas,turn,false,hand);each?.(c);}};
    const speed=()=>Math.hypot(P.body.velocity.x,P.body.velocity.z);
    for(let i=0;i<900&&c.v<11;i++)P.step(1/hz,1,0);
    return {c,P,run,speed};
}
for(const model of Object.keys(carSpecs).filter(m=>carSpecs[m].stiff||carSpecs[m].drive))for(const hz of [60,30]){
    test(`дрифт-заезд: ${model} держит занос и перекладывается (${hz} кадров/с)`,async()=>{
        const m=await make(model,{event:true,hz});
        let first=null,t=0,low=9,high=0,slow=99;
        m.run(5,1,1,false,c=>{t+=1/hz;if(first===null&&c.drift>.35)first=t;if(t>1.5){low=Math.min(low,c.drift);high=Math.max(high,c.drift);slow=Math.min(slow,m.speed());}});
        assert.ok(first!==null&&first<1,'сорвалась за '+first);
        assert.ok(low>.5&&high<.95,'угол '+(low*57.3).toFixed(0)+'…'+(high*57.3).toFixed(0)+'°');
        assert.ok(slow>5.5,'скорость в заносе '+slow.toFixed(1));
        const side=Math.sign(m.c.slideAngle);let other=null;t=0;
        m.run(2,1,-1,false,c=>{t+=1/hz;if(other===null&&c.slideAngle*side<-.35)other=t;});
        assert.ok(other!==null&&other<1.3,'переложилась за '+other);
        m.run(1.5,1,0);
        assert.ok(m.c.drift<.09&&!m.c.sliding,'после руля едет прямо: '+(m.c.drift*57.3).toFixed(0)+'°');
    });
}
test('руль наполовину — длинная дуга с меньшим углом',async()=>{
    const m=await make('hatchback',{event:true});let a=0,n=0;m.run(4,1,.6,false,c=>{a+=c.drift;n++;});
    assert.ok(a/n>.3&&a/n<.55&&m.speed()>9,(a/n*57.3).toFixed(0)+'° '+m.speed().toFixed(1));
});
test('обычная заднеприводная: без рывка держит дорогу, после рывка ручником идёт боком',async()=>{
    const grip=await make('muscle');let most=0;grip.run(3,1,1,false,c=>most=Math.max(most,c.drift));
    assert.ok(most<.2,'без рывка '+(most*57.3).toFixed(0)+'°');
    const m=await make('muscle');m.run(.45,0,1,true);let low=9;m.run(1,1,1);m.run(2,1,1,false,c=>low=Math.min(low,c.drift));
    assert.ok(low>.35,'после рывка '+(low*57.3).toFixed(0)+'°');
});
test('переднеприводная после рывка сама выравнивается, волчком не крутится',async()=>{
    const m=await make('hatchback');let most=0;m.run(.45,0,1,true,c=>most=Math.max(most,c.drift));m.run(2.5,1,0,false,c=>most=Math.max(most,c.drift));
    assert.ok(most<1&&m.c.drift<.1,'угол '+(most*57.3).toFixed(0)+'°');
});
test('полосы резины: число кусков ограничено, пустой след не рисуется',()=>{
    class Attr{constructor(a,n){this.array=a;this.itemSize=n;}}
    class Geo{constructor(){this.attributes={};}setAttribute(k,v){this.attributes[k]=v;}setIndex(){}setDrawRange(a,n){this.n=n;}}
    const T={BufferGeometry:Geo,BufferAttribute:Attr,MeshBasicMaterial:class{},Mesh:class{constructor(g){this.geometry=g;}},DoubleSide:2};
    require('../walk/drift-fx.js');
    const marks=globalThis.createSkidMarks(T,{add(){}},()=>0,50);
    marks.wheel(0,{x:0,z:0,yaw:0});assert.equal(marks.count,0);
    for(let i=1;i<200;i++)marks.wheel(0,{x:0,z:i*.3,yaw:0});
    assert.equal(marks.count,50);
    assert.ok([...marks.mesh.geometry.attributes.position.array].every(Number.isFinite));
    const before=marks.count;marks.lift(0);marks.wheel(0,{x:9,z:9,yaw:0});assert.equal(marks.count,before);
});
