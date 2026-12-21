'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const THREE=require('../walk/three.min.js');
function pickup(){
    let target=null,awards=0,wall=false;
    const ctx=vm.createContext({THREE,localStorage:{getItem(){return null},setItem(){}},console});
    for(const module of ['wild-berries','interaction-motion']){
        const file=__dirname+'/../walk/'+module+'.js';
        if(fs.existsSync(file))vm.runInContext(fs.readFileSync(file,'utf8'),ctx);
    }
    const p=new THREE.Vector3(.98,0,0);
    const walkTo=at=>target=at;
    const pickupRoute=ctx.createPickupRoute?.({collision:{clearReach:()=>!wall},walkTo,ground:()=>0,
        current:()=>target,message:()=>{}});
    const b=ctx.createWildBerries(THREE,{mesh:{geometry:new THREE.BufferGeometry()},entries:[[0,0]],pickupRoute,
        earth:{gather(){awards++;return true;}},message(){},react(){},walkTo});
    return {p,b,click:()=>b.tap({intersectObject:()=>[{instanceId:0}]},null,p),block(){wall=true;},
        change(){target={x:3,z:5}},get goal(){return target;},get awards(){return awards},
        tick(n){for(let i=0;i<n;i++)b.update(p,1/30,false);}};
}
test('Сбор ягод начинается только у куста и отменяется, если рука больше не достаёт',()=>{
    const a=pickup();
    a.click();a.tick(2);
    assert.ok(!a.b.picking,'started from 98 cm');
    a.p.set(a.goal.x,0,a.goal.z);a.tick(6);
    assert.ok(a.b.picking);a.block();a.tick(65);
    assert.equal(a.awards,0);assert.ok(!a.b.picking);
});
test('Смена цели исключает отложенный сбор при следующем проходе',()=>{
    const a=pickup();a.click();a.change();a.tick(1);a.p.x=.6;a.tick(100);
    assert.equal(a.awards,0);
});
test('Подход, контакт, одно начисление и возврат в стойку',()=>{
    const a=pickup();a.click();a.p.set(a.goal.x,0,a.goal.z);a.tick(10);
    assert.equal(a.awards,0);a.tick(90);assert.equal(a.awards,1);assert.ok(!a.b.picking);
});
test('Новая цель после получения ягод освобождает руки и сохраняет ровно одно начисление',()=>{
    const a=pickup();a.click();a.p.set(a.goal.x,0,a.goal.z);a.tick(40);
    assert.equal(a.awards,1);a.change();a.tick(1);
    assert.ok(!a.b.picking);a.tick(100);assert.equal(a.awards,1);
});

const {context:actorContext}=require('../tools/actor-harness');
vm.runInContext(fs.readFileSync(require.resolve('../walk/interaction-motion.js'),'utf8'),actorContext);
test('Характер шага на грядке, песке и в колее не переносится на дорожку, пол или мост',()=>{
    const p={x:1.1,y:2,z:2.7},out={},ground=2;
    let paved=false,rut=0,base=false;
    const earth={beds:new Map([['1,3',true]]),scraped:new Set(),foundationAt:()=>base,
        landscapeAt:()=>paved?{type:'path'}:null,rutAt:()=>rut};
    const sample=(energy=65,beach=1)=>{
        actorContext.sampleWalkingSurface(out,earth,p,ground,beach,energy);
        return out.softness;
    };
    assert.equal(sample(6),.76);assert.equal(out.tired,1);
    earth.beds.clear();assert.equal(sample(),0);assert.equal(out.tired,0);
    assert.equal(sample(100,-1),.6);
    rut=.1;assert.ok(Math.abs(sample()-.7)<1e-6);
    paved=true;assert.equal(sample(),0);
    paved=false;base=true;assert.equal(sample(),0);
    base=false;p.y+=.22;assert.equal(sample(),0);
});
test('На уступе колено идёт вперёд и вверх, затем нога опускается у всех пяти жителей',async()=>{
    for(const name of ['mark','resident','ilya','lina','elina']){
        const a=await actorContext.loadForestActor('resident',1.76,name);
        const joint=n=>a.joints[n].getWorldPosition(new THREE.Vector3());
        const rise=[];
        for(let f=0;f<=24;f++){
            actorContext.poseLedgeStep(a,1/30,f/24);
            rise.push(joint('footl').y-joint('footr').y);
            if(f===10)assert.ok(joint('shinl').z<joint('shinr').z-.11*a.height,name);
        }
        assert.ok(rise[10]>.08*a.height,name);
        assert.ok(Math.abs(rise[24])<.05*a.height,name);
    }
});

test('Кристалл не закрывает лицо на крупном плане и возвращается при отдалении',()=>{
    for(const height of [1.08,1.2,1.66,1.82,2.1]){
        for(const fov of [39,60,72]){
            const camera=new THREE.PerspectiveCamera(fov,.5,.12,175);
            const centre=new THREE.Vector3(0,height+.34,0);
            const scale=distance=>{
                camera.position.set(0,height,distance);
                camera.updateMatrixWorld();
                return actorContext.residentMarkerScale(centre,camera,height);
            };
            assert.equal(scale(.72),0);
            let prev=0;
            for(let n=1;n<=200;n++){
                const d=.72+n*.07,s=scale(d);
                assert.ok(s>=prev&&s<=1&&s-prev<.08,'плавное увеличение');
                assert.ok(.444*s*camera.projectionMatrix.elements[5]/(2*d)<=.068001);
                prev=s;
            }
            assert.equal(prev,1);assert.equal(scale(.72),0);
        }
    }
});

test('Гриб на склоне: житель, вставший на 0,33 м ниже, всё равно срезает (T4 №1)',()=>{
    let target=null;
    const ctx=vm.createContext({THREE,console});
    vm.runInContext(fs.readFileSync(__dirname+'/../walk/interaction-motion.js','utf8'),ctx);
    const route=ctx.createPickupRoute({collision:{clearReach:()=>true},walkTo:at=>target=at,
        ground:(x,z)=>x*.5,current:()=>target,message:()=>{}});
    const step=route({x:1,z:0},0,0,.41);
    assert.ok(step&&target);
    const p={x:target.x,z:target.z,y:-.33};// ноги на 0,33 м ниже земли у гриба
    assert.equal(step(p,false),'here');
    p.y=-.9;
    assert.equal(step(p,false),'cancel','с обрыва всё равно не дотянуться');
});
