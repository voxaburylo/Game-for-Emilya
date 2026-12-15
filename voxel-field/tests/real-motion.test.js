'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {context,THREE}=require('../tools/actor-harness');
const adults=['resident','mark','lina','ilya'];
const flat={falling:false,support:()=>0};

test('Adult clavicles, elbows, wrists and knuckles follow the stride and settle after stopping',async()=>{
    for(const id of adults){
        const actor=await context.loadForestActor('resident',1.76,id);
        const gait=context.createResidentGait(actor,flat);
        const names=['shoulder','upperarm','lowerarm','hand','index1','pinky1'].flatMap(k=>[k+'l',k+'r']);
        for(const speed of [1.56,4.28,0]){
            const reference={},range={};
            for(let i=0;i<108;i++){
                actor.body.position.z-=speed/30;
                gait.update(1/30,speed);
                if(i<18)continue;
                for(const n of names){
                    const q=actor.joints[n].quaternion.clone().normalize();
                    reference[n]??=q;
                    range[n]=Math.max(range[n]||0,q.angleTo(reference[n]));
                }
            }
            for(const n of names){
                assert.ok(range[n]>.009,id+' '+speed+' '+n+' is rigid');
                if(n.startsWith('shoulder')){
                    assert.ok(range[n]<(speed?.27:.061),'shoulder rolled too far');
                    if(speed)assert.ok(range[n]>.041,'too little shoulder swing');
                }
            }
        }
        // Release the live layer before sampling a clip with a two-handed prop.
        const baseline=await context.loadForestActor('resident',1.76,id);
        for(const a of [actor,baseline])a.play('dig',24,2,.47,true);
        for(const n of names){
            const a=actor.joints[n].quaternion.clone().normalize();
            const b=baseline.joints[n].quaternion.clone().normalize();
            assert.ok(a.angleTo(b)<.0001,id+' '+n+' drifted');
        }
    }
});

test('Turning is shared by neck and head and settles without offsets when the turn ends',async()=>{
    for(const id of [...adults,'elina']){
        const actor=await context.loadForestActor('resident',1.76,id);
        const control=await context.loadForestActor('resident',1.76,id);
        const gait=context.createResidentGait(actor,flat);
        const step=()=>{gait.update(1/60,0);control.play('idle',24,1/60);};
        const difference=()=>actor.joints.head.quaternion.clone().normalize()
            .angleTo(control.joints.head.quaternion.clone().normalize());
        step();
        for(let i=0;i<20;i++){
            actor.body.rotation.y+=.04;
            step();
        }
        const turn=difference();
        assert.ok(turn>.04&&turn<.11,id+' lead '+turn);
        for(let i=0;i<45;i++)step();
        assert.ok(difference()<.007,id+' head failed to return');
    }
});

test('Adults blink in short pulses, with a glance preceding head motion',async()=>{
    for(const id of adults){
        const actor=await context.loadForestActor('resident',1.76,id);
        let skin,eye;
        actor.body.traverse(m=>{
            if(m.geometry?.userData.refined)skin=m;
            if(m.geometry?.userData.irisTile)eye=m;
        });
        const index=skin.morphTargetDictionary?.Blink;
        assert.ok(index>=0,id+' missing eyelid movement');
        const lid=skin.geometry.morphAttributes.position[index];
        let drop=0;
        for(let i=0;i<lid.count;i++)drop=Math.min(drop,lid.getY(i));
        assert.ok(drop<-.004&&drop>-.012,id+' lid travel '+drop);
        actor.life.lookAt(new THREE.Vector3(1,1.65,-2));
        const eyeX=()=>eye.morphTargetInfluences[eye.morphTargetDictionary.GazeX];
        actor.play('idle',24,1/30);
        const lead=eyeX();
        assert.ok(lead<-.04&&lead>-.11,id+' eye lead '+lead);
        let peak=0,frames=0;
        for(let i=0;i<180;i++){
            actor.play('idle',24,1/30);
            const w=skin.morphTargetInfluences[index];
            peak=Math.max(peak,w);
            if(w>.05)frames++;
        }
        assert.ok(peak>.94&&frames>=5&&frames<=15,id+' blink '+peak+' over '+frames+' frames');
        assert.ok(Math.abs(eyeX())<Math.abs(lead),id+' gaze failed to settle');
    }
});
