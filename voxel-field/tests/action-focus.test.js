'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const {context:c,THREE:T,noop}=require('../tools/actor-harness');
const v=(...p)=>new T.Vector3(...p);
Object.assign(c,{window:{dispatchEvent:noop,addEventListener:noop},
    performance,CustomEvent:class{},setTimeout:noop,
    Image:class{set src(_){this.height=1;queueMicrotask(()=>this.onload());}}});
for(const name of ['person-look','elina-look','tools','fishing-game','interaction-motion','object-acts','wildlife','pets','animal-care']){
    vm.runInContext(fs.readFileSync(require.resolve('../walk/'+name+'.js'),'utf8'),c,{filename:name});
}
function miss(person,at){
    const head=person.joints.head;
    return v(0,0,1).applyQuaternion(head.getWorldQuaternion(new T.Quaternion()))
        .angleTo(at.clone().sub(head.getWorldPosition(v())));
}
function makeActor(model,height){
    return c.loadForestActor('resident',height,model,model==='elina'?{base:model,height,costume:'rumi'}:null);
}

test('Рыбак следит за поплавком по высоте и направлению, затем за рыбой',async()=>{
    for(const [model,height,hz] of [['mark',1.95,15],['resident',1.50,30],['elina',1.08,60]]){
        const person=await makeActor(model,height),holder=new T.Group(),stand=v(0,.62,.35);
        person.body.position.copy(stand);
        const pose=c.createAnglerPose(T,person,holder,stand);
        const point=v(),G={fish:{pos:point},floatPos:point,hook:point,reelTurns:0,tension:0};
        const flying=v(-1.6,3,-4);
        G.state='casting';G.cast={target:v(-4,0,-11)};
        for(let i=0;i<hz*.72;i++){
            G.t=i/hz;
            pose.update(1/hz,G,{rod:{power:1}},false,null,G.t>.38?flying:null);
        }
        assert.ok(miss(person,flying)<.15,model+' полёт поплавка');
        for(const [state,x,y,z] of [['waiting',-4,0,-11],['bite',0,-.1,-1.9],['fight',3,-.12,-4],['retrieve',-2,-.08,-3]]){
            G.state=state;point.set(x,y,z);
            for(let i=0;i<hz;i++)pose.update(1/hz,G,{rod:{power:1}},false,null);
            assert.ok(miss(person,point)<.15,model+' '+state+' '+miss(person,point));
            assert.ok(person.grip.r.point(v()).distanceTo(holder.position)<.001);
        }
    }
});

async function offer(model,height,kind,hz){
    const person=await makeActor(model,height),resident=person.body,scene=new T.Scene(),events={};
    scene.add(resident);
    const yaw=-1.23,forward=v(-Math.sin(yaw),0,-Math.cos(yaw));
    resident.position.set(1,0,2);resident.rotation.y=yaw;
    const {x,z}=resident.position.clone().addScaledVector(forward,1.5);
    c.document.createElement=()=>({style:{},dataset:{},setAttribute:noop,
        querySelector:s=>s==='button'?{}:{style:{}},addEventListener(k,fn){events[this.id+'/'+k]=fn;}});
    c.localStorage={getItem:()=>JSON.stringify({food:3,pets:[{kind,x,z,yaw:yaw-2,food:67,mode:'stay'}]})};
    let target;
    const env={scene,person,resident,walkTo:p=>target=p,currentTarget:()=>target,
        collision:{free:()=>true,clearReach:()=>true},hero:()=>resident.position,floor:()=>0,
        earth:{revision:1,landscape:new Map(),foundationAt:()=>1},furniture:{items:[]},message:noop,react:noop};
    const acts=c.createObjectActs(T,env),pets=c.createPets(T,scene,{...env,acts});
    const pet=pets.pets[0];
    for(let i=0;i<30&&!pet.anim;i++)await new Promise(setImmediate);
    assert.ok(pet.anim,'загружена модель '+kind);
    const click=()=>{
        assert.ok(pets.tap({ray:new T.Ray(resident.position,forward)}));
        events['pet-panel/click']({target:{closest:()=>({dataset:{pet:'feed'}})}});
        resident.position.set(target.x,0,target.z);
    };
    function tick(n){
        for(let i=0;i<n;i++){
            pets.update(1/hz,resident.position);
            acts.update(1/hz);if(!acts.pose(1/hz))person.play('idle',24,1/hz);
        }
    }
    return {click,tick,pet,person,acts};
}
for(const [kind,model,height,hz] of [['cat','mark',1.95,30],['dog','elina',1.08,15],['dog','lina',1.5,60]]){
    test(model+' угощает '+kind+' у движущейся морды, списание только при касании',async()=>{
        const {click,tick,pet,person,acts}=await offer(model,height,kind,hz);
        click();tick(Math.floor(.85*hz));acts.cancel();tick(2);assert.equal(c.Pets.food,3);
        click();tick(Math.floor(.90*hz));assert.equal(c.Pets.food,3);
        for(let i=0;i<.4*hz&&c.Pets.food===3;i++)tick(1);
        assert.equal(c.Pets.food,2);
        const mouth=pet.model.getObjectByName(kind==='cat'?'tongue_05_0':'R_upperlip_1_jnt91').getWorldPosition(v());
        const treat=person.grip.r.point(v());treat.y+=.026;
        assert.ok(mouth.distanceTo(treat)<.054,'расстояние до корма '+mouth.distanceTo(treat));
        assert.ok(miss(person,mouth)<.38,'направление головы '+miss(person,mouth));
        acts.cancel();tick(hz);assert.equal(c.Pets.food,2);assert.ok(!acts.busy);
    });
}

test('На грядке взгляд опускается к месту удара и посева',async()=>{
    for(const [model,height] of [['mark',1.76],['elina',1.32]]){
        const actor=await makeActor(model,height);
        for(const kind of ['dig','plant']){
            const job={kind,x:.12,z:kind==='dig'?-.72:-.44,floor:0,surface:0};
            for(let i=0;i<=45;i++){
                actor.play(kind,24,1/40,i/100);
                c.fitGardenContacts(actor,job,i/100,()=>0);
            }
            const error=miss(actor,v(job.x,.05,job.z));
            assert.ok(error<.36,model+' '+kind+' '+error);
        }
    }
});

test('При подъёме головы и сбросе земли обе ладони остаются на лопате',async()=>{
    const actor=await makeActor('resident',1.50),spade=await c.loadGardenSpade();
    const job={kind:'dig',x:.12,z:-.72,floor:0,surface:0};
    for(let i=0;i<=85;i++){
        const phase=i/100;
        actor.play('dig',24,.028,phase);
        c.fitGardenContacts(actor,job,phase,()=>0);
        c.poseGardenSpade(actor,spade,phase);
        if(i<27)continue;
        const hand=spade.worldToLocal(actor.grip.r.point(v()));
        assert.ok(Math.hypot(hand.x,hand.z)<.001,'черенок на кадре '+i);
        assert.ok(actor.grip.l.point(v()).distanceTo(spade.localToWorld(v(0,-.449,0)))<.001);
    }
});

test('Оседание от усталости только на свободной остановке, первый шаг сразу доступен',async()=>{
    for(const [model,height] of [['mark',1.95],['elina',1.08]]){
        const actor=await makeActor(model,height),rest=c.createFatigueRest(actor),origin=v(4,2,-3);
        actor.body.position.copy(origin);actor.body.rotation.y=.83;
        const at=name=>actor.joints[name].getWorldPosition(v());
        const gait=c.createResidentGait(actor,{support:()=>origin.y,falling:false});
        for(let i=0;i<240;i++)assert.equal(rest.update(1/60,0,false),false);
        for(let i=0;i<240;i++)assert.equal(rest.update(1/60,25,true),false);
        let head=at('head');
        for(let i=0;i<300;i++){
            if(!rest.update(1/60,0,true))actor.play('idle',24,1/60);
            const next=at('head');
            assert.ok(next.distanceTo(head)<.055*height,'резкое падение на кадре '+i);
            assert.ok(at('footl').y>2.025&&at('footr').y>2.025);
            head=next;
        }
        assert.ok(actor.body.position.equals(origin));
        assert.ok(head.y-origin.y<height*.62&&actor.life.sleeping);
        assert.equal(rest.update(1/60,0,false),false);
        gait.update(1/60,1.4);
        assert.ok(!actor.life.sleeping&&at('head').y>head.y);
        for(let i=0;i<10;i++)gait.update(1/60,1.4);
        assert.ok(at('head').y-origin.y>height*.76);
    }
});

test('Вторая ладонь остаётся на бортике лейки даже у Эмилии ростом 108 см',async()=>{
    const actor=await makeActor('elina',1.08),can=new T.Group();
    can.scale.setScalar(1.5);
    actor.body.rotation.y=1.1;
    for(let i=0;i<=30;i++){
        actor.play('idle',24,1/30,undefined,true);
        c.poseResidentProp(actor,can,'can',1,i/30);
        const rim=can.localToWorld(v(.081,.064,.14));
        assert.ok(actor.grip.l.point(v()).distanceTo(rim)<.01,'бортик на кадре '+i);
        assert.ok(actor.grip.r.point(v()).distanceTo(can.position)<.005);
        if(i>27){
            const nozzle=can.localToWorld(v(0,.095,.4375));
            const bed=actor.body.localToWorld(v(0,0,-.75));
            assert.ok(Math.hypot(nozzle.x-bed.x,nozzle.z-bed.z)<.16);
        }
    }
});

test('После велосипеда жест доступен в свободной стойке и уступает действию с занятыми руками',async()=>{
    const actor=await makeActor('mark',1.76);
    const gait=c.createResidentGait(actor,{support:()=>0,falling:false});
    const hand=()=>actor.joints.handr.getWorldPosition(v());
    for(let i=0;i<30;i++){
        actor.life.ride('bike',0,3,true,false);
        actor.play('sit',24,1/30,0,true);
    }
    actor.life.ride(null,0,0,false,false);
    for(let i=0;i<45;i++)gait.update(1/30,0);
    function wave(free){
        const start=hand();
        assert.ok(actor.gesture('wave'));
        let travel=0;
        for(let i=0;i<60;i++){
            if(free)gait.update(1/30,0);
            else actor.play('idle',24,1/30,undefined,true);
            travel=Math.max(travel,start.distanceTo(hand()));
        }
        return travel;
    }
    assert.ok(wave(false)<.12,'жест поверх удержания предмета');
    assert.ok(wave(true)>.4,'жест заблокирован после схода');
});
