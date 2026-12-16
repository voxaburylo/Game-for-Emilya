'use strict';
// Actual GLB bones and face channels with a fixed animation sample and deterministic blinks.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const {context:c,THREE:T}=require('../tools/actor-harness');
for(const file of ['person-look','elina-look']){
    vm.runInContext(fs.readFileSync(require.resolve('../walk/'+file+'.js'),'utf8'),c);
}
const layers=vm.runInContext('Math.random=()=>.3; AnimLayers',c);
const quat=b=>b.quaternion.clone().normalize();
function shape(a,key){
    let mesh;
    a.body.traverse(o=>{if(!mesh&&o.morphTargetDictionary?.[key]!=null)mesh=o;});
    return ()=>mesh.morphTargetInfluences[mesh.morphTargetDictionary[key]];
}
async function ride(id,kind,hz=30){
    const child=id==='dress'||id==='rumi';
    const a=await c.loadForestActor('resident',1.76,child?'elina':id,child?{base:'elina',height:1.2,costume:id}:undefined);
    const {body,life,joints}=a;
    const dt=1/hz,pose=kind==='bike'?'sit':'idle';
    function tick(speed=4,turn=0,slope=0,brake=false){
        const yaw=body.rotation.y+=turn*dt;
        body.position.x-=speed*Math.sin(yaw)*dt;
        body.position.z-=speed*Math.cos(yaw)*dt;
        body.position.y+=speed*slope*dt;
        life.ride?.(kind,yaw,speed,!brake&&speed>0,brake);
        a.play(pose,24,dt,.1,true);
    }
    for(let n=0;n<hz;n++)tick();
    return {a,tick,life,body,joints,dt};
}

for(const kind of ['bike','scooter']){
    test(kind+' — eyes lead into turn, ignore passers-by at speed and follow again after dismount',async()=>{
        const {a,tick,life,joints,body}=await ride('mark',kind);
        const gaze=shape(a,'GazeX'),head=quat(joints.head);
        const guest=()=>life.lookAt(body.position.clone().add(new T.Vector3(2,1.5,-1).applyQuaternion(body.quaternion)));
        guest();tick();
        assert.ok(Math.abs(gaze())<.002,'looked at guest instead of road '+gaze());
        tick(4,1.2);
        assert.ok(gaze()>.05,'no eye lead '+gaze());
        assert.ok(head.angleTo(quat(joints.head))<.05);
        for(let i=0;i<15;i++)tick(4,1.2);
        assert.ok(head.angleTo(quat(joints.head))>.08,'no sustained head turn');
        for(let i=0;i<35;i++)tick();
        assert.ok(head.angleTo(quat(joints.head))<.01,'head failed to return');
        for(let i=0;i<20;i++){guest();tick(0);}
        assert.ok(head.angleTo(quat(joints.head))>.03,'no glance at guest while stationary');
        life.ride?.(null,0,0,false,false);
        body.rotation.y=0;
        for(let i=0;i<30;i++){guest();a.play('idle',24,1/30,.1,true);}
        assert.ok(head.angleTo(quat(joints.head))>.23,'foot gaze did not return');
    });
    test(kind+' — a reward can change the face without calling an arm gesture',async()=>{
        const {a,life,tick}=await ride('lina',kind);
        const smile=shape(a,'smile');
        const original=life.gesture;
        let calls=0;
        life.gesture=k=>{calls++;return original(k);};
        layers.hero=life;
        layers.emote('happy');
        for(let i=0;i<10;i++)tick();
        assert.equal(calls,0);
        assert.ok(smile()>.8);
        life.ride?.(null,0,0,false,false);
        layers.emote('happy');
        assert.equal(calls,1);
        layers.hero=null;
    });
}

for(const id of ['mark','dress','rumi']){
    test(id+' — both directions of turn at 15/30/60 Hz, face returns to personal settings after sleep',async()=>{
        for(const hz of [15,30,60]){
            const {a,tick,joints,life,dt}=await ride(id,'bike',hz);
            const head=quat(joints.head);
            for(let j=0;j<hz;j++)tick(4,-1.2);
            const left=quat(joints.head);
            for(let j=0;j<hz;j++)tick(4,1.2);
            const right=quat(joints.head);
            assert.ok(left.angleTo(right)>.21&&left.angleTo(right)<.48,'turn amplitude '+left.angleTo(right));
            assert.ok(Math.abs(left.angleTo(head)-right.angleTo(head))<.015,'asymmetry');
            life.ride?.(null,0,0,false,false);
            a.expression.set('smile',.21);
            const smile=shape(a,id==='mark'?'smile':'Smile');
            const sleep=()=>{life.rest(1);a.play('idle',24,dt,.1,true);};
            for(let i=0;i<hz;i++)sleep();
            const base=smile();
            for(let i=0;i<hz;i++)a.play('idle',24,dt,.1,true);
            a.react('laugh');
            for(let i=0;i<hz*.27;i++)a.play('idle',24,dt,.1,true);
            assert.ok(smile()>.75);
            for(let i=0;i<hz*.42;i++)sleep();
            assert.equal(smile(),base,'laugh persisted in sleep');
            assert.ok(shape(a,id==='mark'?'Blink':'Blink.L')()>.99);
        }
    });
}

test('A hill, coast and a hard stop cue a brief reaction once per event',async()=>{
    const {a,tick}=await ride('mark','bike');
    const effort=shape(a,'frown'),open=shape(a,'open');
    for(let i=0;i<25;i++)tick(3,0,.17);
    assert.ok(effort()>.09,'flat expression on climb '+effort());
    for(let i=0;i<12;i++)tick(4,0,0);
    assert.ok(open()>.04&&open()<.26,'short exhale '+open());
    for(let i=0;i<40;i++)tick(5);
    assert.equal(open(),0);
    for(let i=0;i<12;i++)tick(0,0,0,true);
    assert.ok(open()>.2&&open()<.6,'brake surprise '+open());
    for(let i=0;i<60;i++)tick(0,0,0,true);
    assert.equal(open(),0);
});
