'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const {load,WALK}=require('../tools/harness');
const THREE=require('../walk/three.min.js');
const {ctx,world}=load();
for(const f of ['turned-soil.js','earth.js','blade.js','physics.js'])
    vm.runInContext(fs.readFileSync(path.join(WALK,f),'utf8'),ctx,{filename:f});
const flat=8.5;
world.heights.fill(16);
const x=-7,z=34;
const ground=(u,v)=>ctx.surveyHeight(world,u,v);
const store=new Map();
ctx.localStorage={getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v)};
ctx.performance=performance;
function fresh(){
    store.clear();delete ctx.fishingPiers;
    const earth=ctx.forestEarth(world);
    assert.ok(earth.bladeFree(x,z));
    return earth;
}
function stroke(earth,options={}){
    return earth.bladePass({x,z,yaw:0,width:1.95,edge:flat-.25,reach:.55,carry:0,hold:1,capacity:4.5,...options});
}
const near=(a,b,tol=1e-5)=>assert.ok(Math.abs(a-b)<tol,a+' ≠ '+b);
test('Ковш: связная земля разрыхляется один раз, перевозка и разгрузка не теряют объём',()=>{
    const earth=fresh();
    const first=stroke(earth);
    assert.ok(first.cut>0);
    near(first.carry,first.cut);
    const bank=[...earth.graded].reduce((v,k)=>{const p=earth.coords(k);return v-earth.gradeOffset(p.x,p.z)*.25;},0);
    near(first.carry,bank*1.25);
    const filled=stroke(earth,{edge:flat,carry:first.carry});
    near(filled.fill,bank);
    near(filled.carry+filled.fill,first.carry);
    const next=stroke(earth);
    near(next.cut,bank);
    const load=next.carry+filled.carry;
    near(earth.dumpBlade(x,z+4,load,1.95),load);
    for(let i=0;i<90;i++)earth.soilStep(1/30);
    near(earth.loose.reduce((a,b)=>a+b)*.25,load);
    earth.bladeCommit(false);earth.bladeCommit(true);
    const loaded=ctx.forestEarth(world);
    near(loaded.gradeOffset(x,z),-.25);
    near(loaded.loose.reduce((a,b)=>a+b)*.25,load,.002);
});
test('Ковш и осыпание не задевают ступени, грядки, дом, мостки и дорожки',()=>{
    const earth=fresh();
    stroke(earth,{edge:flat}); // cache free cells before construction
    for(const [dx,type] of [[-1,'foundation'],[1,'path']])earth.landscape.set(x+dx+','+z,{x:x+dx,z,type});
    earth.beds.set(x+','+(z+1),{x,z:z+1});
    earth.setStairPads([{x,z,y:flat,rot:0,size:{x:1,z:1}}]);
    for(const [u,v] of [[x-1,z],[x+1,z],[x,z+1],[x,z]]){
        assert.equal(earth.bladeFree(u,v),false);
        assert.equal(earth.dumpBlade(u,v,.8,1.95),0);
    }
    ctx.fishingPiers={deckAt:(u,v)=>v===z+3?flat:null};
    assert.equal(earth.bladeFree(x,z+3),false);
    assert.equal(stroke(earth).cut,0);
    earth.dumpBlade(x,z-2,.95,1.95);
    for(let i=0;i<60;i++)earth.soilStep(1/30);
    for(const [u,v] of [[x-1,z],[x+1,z],[x,z+1],[x,z]])near(earth.gradeOffset(u,v),0);
});
test('Полный ковш не срезает грунт, когда впереди и по бокам нельзя оставить вал',()=>{
    const earth=fresh();
    ctx.fishingPiers={deckAt:(u,v)=>u===x&&v===z?null:flat};
    const result=stroke(earth,{carry:1});
    assert.equal(result.cut,0);assert.equal(result.carry,1);assert.equal(earth.graded.size,0);
});
test('На склоне насыпи пешеход следует поверхности при 15, 30 и 60 Гц',()=>{
    const earth=fresh();
    assert.ok(earth.dumpBlade(x,z,.9,1.95)>0);
    for(let i=0;i<90;i++)earth.soilStep(1/30);
    for(const hz of [15,30,60]){
        const body=ctx.createBodyPhysics({floor:ground,steps:()=>[]});
        const p={x:x-2,y:flat,z};
        for(let i=0;i<=hz*2;i++){
            const u=x-2+i*2/hz;
            assert.equal(body.reach(p.x,z,u,z,p.y),'walk');
            p.x=u;body.update(p,1/hz);near(p.y,ground(u,z));
        }
    }
});

// Use the actual loading arm and hydraulic logic with a headless UI.
function loader(earth){
    const children=new Map(),listeners={};
    const element=()=>({style:{},addEventListener(){},setAttribute(){},querySelector(name){
        if(!children.has(name))children.set(name,element());
        return children.get(name);
    }});
    ctx.document={head:{append(){}},body:{append(){}},createElement:element,addEventListener(){}};
    ctx.window={addEventListener(name,f){listeners[name]=f;}};
    const engine={...THREE,TextureLoader:class{load(){return new THREE.Texture();}}};
    const scene=new THREE.Group(),obj=new THREE.Group(),node=new THREE.Group();
    scene.add(obj);obj.add(node);obj.position.set(x,flat,z-2.55);node.position.set(0,1.65,.38);
    const pose={x,z:z-2.55,yaw:0};
    const rig={kind:'loader',node,width:1.95,front:2.55};
    const blade=ctx.createTractorBlade(engine,{earth,ground,message(){},rig:()=>rig});
    blade.ui.show(true,pose);
    return {blade,pose,rig,children,scene,listeners,tick:v=>blade.update(1/30,pose,obj,v,true)};
}
test('Стрела опускается до копки. При выходе, смене машины и загрузке грунт остаётся в ковше',()=>{
    const earth=fresh(),{blade,pose,rig,tick,children}=loader(earth);
    blade.lower(pose);blade.lower(pose);blade.lower(pose);
    tick(1);assert.equal(blade.carry,0);
    for(let i=0;i<18;i++)tick(-1);
    assert.equal(blade.carry,0);
    tick(1);
    const amount=blade.carry;assert.ok(amount>0);
    blade.stop(pose);assert.equal(blade.level,-1);
    assert.equal(children.get('.gauge em').style.height,Math.round(amount*100)+'%');
    rig.kind='blade';assert.equal(blade.carry,0);
    rig.kind='loader';near(blade.carry,amount);
    const revived=loader(ctx.forestEarth(world));
    near(revived.blade.carry,amount);
    revived.blade.dump({...pose,x:900});
    near(revived.blade.carry,amount);
    revived.blade.dump({...pose,z:pose.z+4});
    assert.equal(revived.blade.carry,0);
});
test('Ковш предупреждает о границе до работы, выгрузка создаёт один временный эффект',()=>{
    const earth=fresh();
    store.set('riverside.walk.blade.v1',JSON.stringify({owned:true,carry:.43}));
    const {blade,pose,tick,scene}=loader(earth);
    ctx.fishingPiers={deckAt:()=>flat};
    tick(0);
    const warning=scene.children.find(o=>o.isMesh);
    assert.ok(warning.visible&&warning.geometry.drawRange.count>0);
    blade.dump(pose);near(blade.carry,.43);
    assert.equal(earth.graded.size,0);
    delete ctx.fishingPiers;
    for(let j=0;j<7;j++)tick(0);
    assert.equal(warning.visible,false);
    blade.dump(pose);assert.equal(blade.carry,0);
    const clods=scene.getObjectByName('bucket-soil');
    assert.ok(clods.visible&&clods.count>0);
    for(let j=0;j<45;j++)tick(0);
    assert.equal(clods.visible,false);
    near(earth.loose.reduce((a,b)=>a+b)*.25,.43);
});
test('На дороге долины техника не режет грунт и не высыпает груз',()=>{
    const earth=fresh();
    assert.ok(vm.runInContext('cityPlan.paved(21,22)',ctx));
    assert.equal(earth.bladeFree(21,22),false);
    assert.equal(earth.dumpBlade(21,22,1,1.95),0);
    stroke(earth,{x:21,z:22});
    assert.equal(earth.gradeOffset(21,22),0);
});
test('При перегрузке весь избыток попадает в свободный боковой вал',()=>{
    const earth=fresh();
    ctx.fishingPiers={deckAt:(u,v)=>u<x-1?flat:null};
    const result=stroke(earth,{carry:1,capacity:1});
    assert.ok(result.spilled>0);
    near(result.spilled,result.cut);
    near(earth.loose.reduce((a,b)=>a+b)*.25,result.spilled);
    for(const k of earth.graded)assert.ok(earth.coords(k).x>=x-1);
});
test('Закрытие страницы до автосохранения сохраняет незавершённый набор в ковш',()=>{
    const earth=fresh(),{blade,pose,tick,listeners}=loader(earth);
    blade.lower(pose);blade.lower(pose);
    for(let i=0;i<17;i++)tick(1);
    assert.ok(blade.carry>0);listeners.pagehide();
    const loaded=ctx.forestEarth(world);
    near(loaded.gradeOffset(x,z),earth.gradeOffset(x,z));
    near(loader(loaded).blade.carry,blade.carry);
});

test('Яму можно углубить тремя взмахами. Земля остаётся рядом, даже после загрузки в середине броска',()=>{
    let e=fresh();
    const pile={x:x+1,z};
    assert.equal(e.scoopPit(x,z,pile),0);
    e.family.tools.spade=true;
    const initial=ground(x,z);
    e.pressSpade(x,z,.19);
    assert.ok(ground(x,z)<initial-.1);
    e.closeHole();
    near(ground(x,z),initial);
    for(let i=1;i<=3;i++){
        near(e.scoopPit(x,z,pile),.12*.25*1.25);
        assert.equal(e.scoopPit(x,z,pile),0);
        if(i===2)e=ctx.forestEarth(world);
        else e.deposit();
        near(initial-ground(x,z),i*.12);
        assert.equal(e.beds.size,0);
        const volume=[...e.graded].reduce((a,k)=>a+e.loose[k]*.25,0);
        near(volume,i*.12*.25*1.25,.001);
        assert.ok(ground(pile.x,z)>initial);
    }
    assert.equal(e.pitCut(x,z),0);
    assert.equal(e.scoopPit(x,z,pile),0);
    const again=ctx.forestEarth(world);
    near(again.pitDepth(x,z),.36);
});

test('Лопата сохраняет опору дома и не выбрасывает землю на соседний участок',()=>{
    const e=fresh();e.family.tools.spade=true;
    const pile={x:x+1,z};
    ctx.landOwns=u=>u<x+.8;
    try{assert.equal(e.scoopPit(x,z,pile),0);}finally{delete ctx.landOwns;}
    e.landscape.set(x+','+z,{type:'foundation',x,z,deck:9});
    assert.equal(e.pitCut(x,z),0);
    assert.equal(e.graded.size,0);
});

test('Лопата фактически входит в яму до извлечения земли, в том числе при редких кадрах',async()=>{
    const e=fresh();e.family.tools.spade=true;
    const {context,noop}=require('../tools/actor-harness');
    vm.runInContext(fs.readFileSync(path.join(WALK,'tools.js'),'utf8'),context);
    vm.runInContext(fs.readFileSync(path.join(WALK,'clods.js'),'utf8'),ctx);
    const poses=JSON.parse(fs.readFileSync(path.join(WALK,'models/tool-poses.json')));
    const el=()=>({hidden:true,dataset:{},style:{},classList:{toggle:noop},querySelectorAll:()=>[],querySelector:()=>null,
        addEventListener:noop,setAttribute:noop});
    ctx.document={querySelector:el,addEventListener:noop,getElementById:()=>null,dispatchEvent:noop};
    const tool=new THREE.Group(),v=()=>new THREE.Vector3();
    for(const [index,height] of [1.5,1.76,1.95].entries()){
        const actor=await context.loadForestActor('resident',height);
        const p=actor.body.position.set(x,flat,z-2);
        const garden=ctx.gardenWork(world,e,poses.resident,()=>p,to=>{if(to)p.set(to.x,ground(to.x,to.z),to.z);},
            noop,{update:noop,previewWall:noop});
        const dt=index===2 ? .15 : .04;
        let dipped=false,thrown=false;
        garden.startAt({x,z},'pit');
        for(let frame=0;frame<5/dt;frame++){
            garden.update(dt);
            const job=garden.action;
            if(!job)continue;
            const t=job.time/job.duration;
            actor.body.rotation.set(job.pitch,job.yaw,job.roll,'YXZ');
            actor.play('dig',24,dt,t);
            context.fitGardenContacts(actor,job,t,ground);
            context.poseGardenSpade(actor,tool,t,job);
            const toe=tool.localToWorld(v().set(0,1.04,0));
            const bowl=tool.localToWorld(v().set(0,.91,.035));
            garden.interact(toe,bowl);
            if(e.hole?.cut&&toe.y<job.surface-.07)dipped=true;
            if(job.thrown)thrown=true;
        }
        assert.ok(dipped&&thrown);
        assert.equal(e.hole,null);
        near(e.pitDepth(x,z),.12*(index+1));
    }
});
