'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const {THREE:T,context:c}=require('../tools/actor-harness');
for(const file of ['person-look','elina-look','interaction-motion','furniture']){
    vm.runInContext(fs.readFileSync(require.resolve('../walk/'+file+'.js'),'utf8'),c,{filename:file});
}
const v=()=>new T.Vector3();

// Геометрия ручек panelDoor и doubleDoor. Петли и движение створок из игры.
function makeDoor(pair=false){
    const model=new T.Group(),id=pair?'door_double_oak':'door_white_panel';
    for(const x of pair?[-.1,.1]:[.304])for(const side of [-1,1]){
        const knob=new T.Object3D();
        knob.name='door-handle';knob.position.set(x,1,side*.0725);
        model.add(knob);
    }
    c.rigOpening(T,model,id);
    return c.createDoorMotion({id,x:0,y:0,z:0,rot:0,obj:new T.Group().add(model)});
}

test('При открытии двери кисть доходит до ручки, локоть и пальцы возвращаются к шагу без рывка',async()=>{
    for(const [model,costume,hz=60] of [['mark'],['mark',null,15],['resident'],['lina'],['ilya'],['elina','dress'],['elina','rumi']]){
        for(const sign of [1,-1]){
            const a=await c.loadForestActor('resident',costume?1.2:1.76,model,costume?{base:model,height:1.2,costume}:null);
            const door=makeDoor(),p=a.body.position,gait=c.createResidentGait(a,{support:()=>0});
            const hand=c.createDoorContact(T,a,{clearInteraction:()=>true});
            const side=sign>0?'r':'l',at=key=>a.joints[key+side],dt=1/hz;
            a.body.rotation.y=sign>0?0:Math.PI;
            const bones=['upperarm','lowerarm','hand','middle2'].map(at);
            let gap=Infinity,jump=0,angle=0,prev,prior;
            for(let i=0;i<=hz*1.5;i++){
                p.set(0,0,(1.42-1.26*dt*i)*sign);
                gait.update(dt,1.26);
                hand.begin(true,dt);
                door.update(dt,p,false,hand);
                hand.finish();
                const wrist=at('hand').getWorldPosition(v()).sub(p);
                if(door.progress<.2)gap=Math.min(gap,a.grip[side].point(v()).distanceTo(door.handle(v(),p,sign)));
                if(i*dt>.24){
                    jump=Math.max(jump,wrist.distanceTo(prev));
                    bones.forEach((b,j)=>{angle=Math.max(angle,b.quaternion.angleTo(prior[j]));});
                }
                prev=wrist;prior=bones.map(b=>b.quaternion.clone());
            }
            const name=(costume||model)+' '+side+' '+hz+' Гц';
            assert.ok(gap<.021,name+' отрыв от ручки '+gap);
            assert.ok(jump<4.26*dt,name+' скачок запястья '+jump);
            assert.ok(angle<12*dt,name+' скачок угла '+angle);
            assert.ok(door.progress>.99&&!hand.holding);
        }
    }
});

test('У двойной двери рука не прыгает между створками, обход препятствия и инструмент отменяют хват',async()=>{
    const a=await c.loadForestActor('resident',1.76,'mark'),p=a.body.position,door=makeDoor(true);
    let clear=true;
    const hand=c.createDoorContact(T,a,{clearInteraction:()=>clear});
    const dt=1/30;
    function frame(free=true){
        hand.begin(free,dt);door.update(dt,p,false,hand);hand.finish();
    }
    for(let i=0;i<=18;i++){
        a.play('idle',24,dt);
        p.set(i<16?.005:-.005,0,1.1-.03*i);
        frame();
    }
    const knob=door.handle(v(),{x:.005,z:p.z},1);
    assert.ok(a.grip.r.point(v()).distanceTo(knob)<.035&&hand.holding);
    clear=false;
    const wrist=a.joints.handr.getWorldPosition(v());
    a.play('idle',24,dt);frame();
    assert.ok(!hand.holding&&wrist.distanceTo(a.joints.handr.getWorldPosition(v()))<.06);
    a.play('dig',24,dt,.35);a.grip.r.close(1,.02);
    const before=Object.values(a.joints).map(j=>j.quaternion.clone());
    frame(false);
    Object.values(a.joints).forEach((j,i)=>assert.ok(j.quaternion.equals(before[i]),j.name));
    assert.ok(!hand.holding&&hand.limit===Infinity);
});

test('С противоположного края двери ребёнок тянется к скобе корпусом, стопы и длина костей не меняются',async()=>{
    const id='door_barn',model=new T.Group();
    for(const side of [-1,1]){
        const bar=new T.Object3D();
        bar.name='door-handle';
        // Полотно висит снаружи стены (barnDoor в furniture.js): внутренняя ручка утоплена в проём.
        bar.position.set(side>0?-.3:-.24,1,side>0?.221:.059);
        model.add(bar);
    }
    c.rigOpening(T,model,id);
    const door=c.createDoorMotion({id,x:0,y:0,z:0,rot:0,obj:new T.Group().add(model)});
    const a=await c.loadForestActor('resident',1.2,'elina',{base:'elina',height:1.2,costume:'rumi'});
    const gait=c.createResidentGait(a,{support:()=>0}),hand=c.createDoorContact(T,a,{clearInteraction:()=>true});
    const p=a.body.position,dt=1/60,spine=a.joints.spine;
    const at=k=>a.joints[k].getWorldPosition(v());
    const original=spine.position.clone();
    let gap=Infinity,lean=0;
    a.body.rotation.y=Math.PI;
    for(let i=0;i<96;i++){
        p.set(.28,0,-1.42+1.26*dt*i);
        gait.update(dt,1.26);
        const left=at('footl'),right=at('footr'),loc=p.clone();
        hand.begin(true,dt);door.update(dt,p,false,hand);hand.finish();
        if(door.progress<.2){
            const delta=a.grip.r.point(v()).sub(door.handle(v(),p,-1));
            // По 43 мм от краёв скобы оставляем для пальцев.
            delta.y=Math.max(0,Math.abs(delta.y)-.052);
            gap=Math.min(gap,delta.length());
        }
        lean=Math.max(lean,original.angleTo(spine.position));
        assert.ok(at('footl').distanceTo(left)<1e-6&&at('footr').distanceTo(right)<1e-6&&loc.equals(p));
        assert.ok(Math.abs(spine.position.length()-original.length())<1e-6);
    }
    assert.ok(gap<.019,'до скобы '+gap);
    assert.ok(lean>.15&&lean<=.38,'наклон '+lean);
    assert.ok(original.distanceTo(spine.position)<1e-6,'наклон остался после прохода');
});
