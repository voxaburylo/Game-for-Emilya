'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {THREE,context:c}=require('../tools/actor-harness');

// Measure in body space. A turn of the player must not count as a shoulder
// swing. The clips use different local bone axes for the child and adults.
async function sample(model,hz,pace,spin){
    const a=await c.loadForestActor('resident',1.76,model);
    const gait=c.createResidentGait(a,{support:()=>0});
    const q=()=>new THREE.Quaternion(),v=()=>new THREE.Vector3();
    const bones=['hips','chest','head'];
    const neutral=Object.fromEntries(bones.map(n=>[n,a.joints[n].getWorldQuaternion(q()).invert()]));
    const frames=[];
    for(let i=0;i<=2*hz;i++){
        const speed=i<2*hz?pace:0;
        const yaw=a.body.rotation.y+=speed?spin/hz:0;
        a.body.position.x-=Math.sin(yaw)*speed/hz;
        a.body.position.z-=Math.cos(yaw)*speed/hz;
        gait.update(1/hz,speed);
        if(i<hz)continue;
        const inverse=a.body.quaternion.clone().invert();
        const frame={};
        for(const n of bones){
            const local=a.joints[n].getWorldQuaternion(q()).premultiply(inverse).multiply(neutral[n]);
            frame[n]=new THREE.Euler().setFromQuaternion(local,'YXZ');
        }
        for(const n of ['handl','footl']){
            frame[n]=a.joints[n].getWorldPosition(v()).sub(a.body.position).applyQuaternion(inverse).z;
        }
        frames.push(frame);
    }
    const stop=frames.pop(),end=frames.at(-1);
    const mean=f=>frames.reduce((sum,k)=>sum+f(k),0)/hz;
    const span=f=>Math.max(...frames.map(f))-Math.min(...frames.map(f));
    const opposed=(f,g)=>mean(k=>f(k)*g(k))<mean(f)*mean(g);
    return {swing:span(k=>k.chest.y),yaw:span(k=>k.head.y),
        torso:opposed(k=>k.hips.y,k=>k.chest.y),arm:opposed(k=>k.handl,k=>k.footl),
        roll:mean(k=>k.chest.z),tilt:mean(k=>k.head.z),
        stop:Math.abs(stop.head.x-end.head.x)};
}

const deg=Math.PI/180;
for(const id of ['elina','mark','lina','ilya','resident']){
    test(id+' keeps the upper body in counter-swing while the gaze stays steady',async()=>{
        for(const pace of [1.5,3.55]){
            const m=await sample(id,60,pace,0);
            assert.ok(m.torso&&m.arm,'shoulders and hands oppose hips and legs');
            assert.ok(m.swing>4*deg&&m.swing<10*deg,'chest yaw '+m.swing/deg);
            assert.ok(m.yaw<2.5*deg,'head yaw '+m.yaw/deg);
            assert.ok(m.stop<1*deg,'head pitch at first braking frame '+m.stop/deg);
        }
    });
}
for(const id of ['elina','mark']){
    test(id+' banks into a running turn without tilting the gaze as far as the shoulders',async()=>{
        for(const hz of [15,30,60]){
            for(const spin of [-1.6,1.6]){
                const m=await sample(id,hz,3.55,spin);
                assert.ok(m.roll*Math.sign(spin)>4*deg);
                assert.ok(Math.abs(m.tilt)<.72*Math.abs(m.roll),'tilt '+m.tilt/deg+' at '+hz+' Hz');
            }
        }
    });
}
