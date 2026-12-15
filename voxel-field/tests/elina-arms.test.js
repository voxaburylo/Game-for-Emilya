'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {context:c}=require('../tools/actor-harness');

const arms=['shoulder','upperarm','lowerarm','hand','thumb2','index1','middle2','ring2','pinky2']
    .flatMap(b=>[b+'l',b+'r']);
const next=()=>c.loadForestActor('resident',1.76,'elina');

for(const [name,speed,stride] of [['walk',1.55,.63],['run',4.85,1.08]]){
    test('Elina '+name+': gameplay keeps the authored arm swing and finger flexion',async()=>{
        const actor=await next(),source=await next();
        const gait=c.createResidentGait(actor,{support:()=>0,falling:false});
        const rate=24*source.duration(name)*speed/stride;
        const origin={},range={};
        for(let i=0;i<96;i++){
            actor.body.position.z-=speed/60;
            gait.update(1/60,speed);
            source.play(name,rate,1/60,undefined,true);
            for(const bone of arms){
                const q=actor.joints[bone].quaternion.clone().normalize();
                const expected=source.joints[bone].quaternion.clone().normalize();
                assert.ok(q.angleTo(expected)<1e-4,bone+' overwritten at frame '+i);
                if(i<45)continue;
                origin[bone]??=q;
                range[bone]=Math.max(range[bone]||0,q.angleTo(origin[bone]));
            }
        }
        for(const bone of arms){
            const minimum=/^(shoulder|hand)/.test(bone) ? .055 : .009;
            assert.ok(range[bone]>minimum,bone+' is rigid');
        }
    });
}
