'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {THREE,context:c}=require('../tools/actor-harness');

test('Elina has her own proportions, a complete action set and facial animation',async()=>{
    const actor=await c.loadForestActor('resident',1.76,'elina');
    assert.equal(actor.height,1.2);
    const joints=actor.joints;
    const neutral=await c.loadForestActor('resident',1.76,'resident');
    for(const bone of Object.keys(neutral.joints))assert.ok(joints[bone],bone);
    for(const bone of ['curll','curlr','skirt','veil'])assert.ok(joints[bone],bone);
    const targets=new Set();
    let triangles=0;
    actor.body.traverse(o=>{
        if(!o.isMesh)return;
        for(const name of Object.keys(o.morphTargetDictionary||{}))targets.add(name);
        triangles+=(o.geometry.index||o.geometry.attributes.position).count/3;
    });
    assert.deepEqual([...targets].sort(),['Blink.L','Blink.R','BrowLift','Smile']);
    assert.ok(triangles>0&&triangles<67000);
    const hip=new THREE.Vector3();
    for(const clip of ['idle','walk','run','swim','tread','fish','equip','reel','dig','plant','harvest',
        'sit','wave','pick','stretch','happy','sad','laugh','lie','eat','cook','computer','phone',
        'wash','drink','hug','hand','sit_eat','sit_computer','sit_phone','sit_wave']){
        assert.ok(actor.has(clip),clip);
        for(let f=0;f<15;f++){
            actor.play(clip,24,f?1/24:1,f/15,true);
            actor.body.updateMatrixWorld(true);
            joints.hips.getWorldPosition(hip);
            assert.ok(hip.length()<1.2,clip+' hips out of range');
            for(const bone of Object.values(joints))assert.ok(bone.matrixWorld.elements.every(Number.isFinite),clip+' '+bone.name);
        }
    }
});

test('Elina keeps her eyes above the water through the full swim and tread cycles',async()=>{
    const actor=await c.loadForestActor('resident',1.76,'elina');
    for(const [clip,line] of [['swim',.59],['tread',.79]]){
        for(let i=0;i<=48;i++){
            actor.play(clip,24,i?1/30:1,i/48,true);
            for(const eye of [actor.joints.eyel,actor.joints.eyer]){
                const point=eye.getWorldPosition(new THREE.Vector3());
                assert.ok(point.y-line*actor.height>.035,clip+' submerged at '+i);
            }
        }
    }
});

test('Elina turns at running speed and comes to rest without moving the physics body',async()=>{
    const actor=await c.loadForestActor('resident',1.76,'elina');
    const ground=(x,z)=>.14*x-.03*z;
    const gait=c.createResidentGait(actor,{support:ground,falling:false});
    for(const fps of [15,30,60]){
        const body=actor.body;
        gait.reset();
        for(let i=0;i<fps*3;i++){
            const t=i/fps,rate=t<2?4.85:0;
            body.rotation.y=Math.PI*Math.min(t,2)/2;
            body.position.x-=Math.sin(body.rotation.y)*rate/fps;
            body.position.z-=Math.cos(body.rotation.y)*rate/fps;
            body.position.y=ground(body.position.x,body.position.z);
            const pos=body.position.clone();
            gait.update(1/fps,rate);
            assert.ok(pos.equals(body.position));
            const head=actor.joints.head.getWorldPosition(new THREE.Vector3());
            assert.ok(head.y-pos.y>.68&&head.y-pos.y<1.12);
        }
        for(const foot of [actor.joints.footl,actor.joints.footr]){
            const p=foot.getWorldPosition(new THREE.Vector3());
            assert.ok(Math.abs(p.y-ground(p.x,p.z)-.06)<.015);
        }
    }
});

test('The 2D fallback has a full set of tool positions for every animation phase',()=>{
    const elina=require('../walk/map-tackle.json').elina;
    for(const key of ['fish','reel','dig','plant','harvest']){
        assert.equal(elina[key].length,8);
        for(const anchors of elina[key]){
            assert.equal(anchors.length,['fish','reel','dig'].includes(key)?4:2);
            assert.ok(anchors.every(Number.isFinite));
        }
    }
});
