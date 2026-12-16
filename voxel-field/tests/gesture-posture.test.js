'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const {context:c,THREE}=require('../tools/actor-harness');
const v=(x,y,z)=>new THREE.Vector3(x,y,z);
const q=()=>new THREE.Quaternion();
const ids=['resident','lina','mark','ilya','elina'];
const load=id=>c.loadForestActor('resident',1.76,id);
vm.runInContext('Math.random=()=>.37',c);
const layers=vm.runInContext('AnimLayers',c);

test('Shared gestures keep the resting shoulder clear of the ear and distribute neck rotation',async()=>{
    for(const id of ids){
        const a=await load(id),j=a.joints;
        const down=()=>j.neck.getWorldPosition(v()).y-j.upperarml.getWorldPosition(v()).y;
        const rest=down();
        for(const action of ['wave','sit_wave','phone','hand','sit_drink','computer','sit_eat']){
            for(const phase of [.18,.39,.58,.77]){
                a.play(action,24,1,phase);
                const span=down(),label=id+' '+action+' '+phase;
                if(action.endsWith('wave'))assert.ok(span>rest*.52,label+' shoulder drop '+span+' vs rest '+rest);
                const n=j.neck.quaternion.clone().normalize(),h=j.head.quaternion.clone().normalize();
                const combined=n.clone().multiply(h);
                assert.ok(n.angleTo(q())+h.angleTo(q())-combined.angleTo(q())<.34,label+' opposing rotations');
            }
        }
    }
});

test('A greeting keeps visual contact and releases it without carrying a twist into work',async()=>{
    for(const id of ids){
        const a=await load(id),b=await load(id);
        const difference=()=>a.joints.head.getWorldQuaternion(q()).angleTo(b.joints.head.getWorldQuaternion(q()));
        a.life.lookAt(v(1,a.height*.89,-2));
        for(let i=0;i<50;++i)for(const actor of [a,b])actor.play('idle',24,1/30,.15);
        const lead=difference();
        assert.ok(lead>.31&&lead<.50,id+' gaze overshoot '+lead);
        for(let i=0;i<25;++i)for(const actor of [a,b])actor.play('wave',24,1/30,.45);
        assert.ok(difference()>.25,id+' lost focus when waving');
        a.life.lookAt(null);
        for(let i=0;i<40;++i)for(const actor of [a,b])actor.play('dig',24,1/30,.31);
        assert.ok(difference()<.002,id+' work pose drift');
    }
});

test('Detailed movements follow camera distance and never override sleep',async()=>{
    const a=await load('resident');
    const camera=v(0,0,18);
    layers.environment('eco',camera,null);
    a.play('idle',24,1/30);
    assert.equal(a.life.detailed,false);
    camera.z=2;
    a.play('idle',24,1/30);
    assert.equal(a.life.detailed,true);
    a.life.lookAt(v(1,0,-2));
    for(let i=0;i<12;i++){a.life.rest(1);a.play('idle',24,1/30);}
    a.body.traverse(m=>{
        if(m.geometry?.userData.irisTile)assert.equal(m.morphTargetInfluences[m.morphTargetDictionary.GazeY],0);
    });
    layers.environment('auto',null,null);
});

test('Eyes follow the held object independently of the wrist and let go on release',async()=>{
    for(const id of ['resident','elina']){
        const a=await load(id),control=await load(id),j=a.joints;
        let gaze;
        a.body.traverse(m=>{
            const idx=m.morphTargetDictionary?.GazeY;
            if(idx!=null)gaze=()=>Math.abs(m.morphTargetInfluences[idx]);
        });
        gaze??=()=>j.eyel.quaternion.clone().normalize().angleTo(control.joints.eyel.quaternion.clone().normalize());
        const pose=()=>{
            for(const actor of [a,control])actor.play('sit_drink',24,1/30,.16);
        };
        pose();
        const prop=v(.12,a.height*.56,-.62);
        for(let i=0;i<17;i++){a.life.focus(prop);pose();}
        assert.ok(gaze()>.045,id+' did not look at cup');
        assert.ok(j.handr.getWorldPosition(v()).distanceTo(control.joints.handr.getWorldPosition(v()))<.0001);
        for(let i=0;i<32;i++)pose();
        assert.ok(gaze()<.001,id+' stuck gaze');
    }
});
