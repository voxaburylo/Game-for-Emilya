'use strict';
// На крутом склоне ноги зверя держат вес по отвесу, а не перпендикулярно
// склону вместе с наклонённым корпусом. Голова держится ближе к горизонту.
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');
const {context:c,THREE}=require('../tools/actor-harness');
c.Image=class{set src(value){this.height=1;queueMicrotask(()=>this.onload());}};
c.setInterval=()=>{};
vm.runInContext(fs.readFileSync(path.join(__dirname,'../walk/wildlife.js'),'utf8'),c);
const slope=(x,z)=>8+.6*z;
const assets={horse:'horse-real',stag:'elk',wolf:'wolf-real',deer:'deer-real'};
const flat=()=>8;
async function legLean(type,h,ground){
    const actor=await c.loadForestActor(type,h,assets[type]||type),body=actor.body;
    const stance=vm.runInContext('animalStance',c)[type],a={x:0,z:0,anim:'idle'};
    c.supportAnimal(a,ground,0,stance[0],stance[1],.1);
    body.position.set(0,a.y,0);body.rotation.set(a.pitch,Math.PI,a.roll,'YXZ');
    actor.play('idle',24,.9,0);
    actor.plantFeet(ground,a);
    body.updateMatrixWorld(true);
    // Ось ноги: от верхнего сустава до лодыжки (у Quaternius — до кости-цели копыта).
    const pairs=[];
    body.traverse(bone=>{
        if(!bone.isBone)return;
        let m,end;
        if((m=/^(FrontUpperLeg|BackLeg)([LR])$/.exec(bone.name)))end=body.getObjectByName((m[1]==='BackLeg'?'IKBackLeg':'IKFrontLeg')+m[2]);
        else if((m=/^Rig([LR][FB])Leg1_/.exec(bone.name)))bone.traverse(o=>{if(o.name.startsWith('Rig'+m[1]+'LegAnkle'))end=o;});
        else if(/^BN_[LR]_(UpperArm|Thing)_/.test(bone.name))bone.traverse(o=>{if(/^BN_[LR]_(Hand|Foot)_/.test(o.name))end=o;});
        if(end)pairs.push([bone,end]);
    });
    assert.equal(pairs.length,4,type+' four legs');
    const lean=pairs.map(([top,end])=>{
        const hip=top.getWorldPosition(new THREE.Vector3()),paw=end.getWorldPosition(new THREE.Vector3());
        return Math.atan2(paw.z-hip.z,hip.y-paw.y);
    });
    return {lean:lean.reduce((s,x)=>s+x,0)/lean.length,pitch:a.pitch};
}
for(const [type,h] of Object.entries({horse:1.85,deer:1.43,bear:1.25,wolf:1,stag:2.2})){
    test(type+' legs stay near vertical on a 0.6 slope',async()=>{
        const level=await legLean(type,h,flat),hill=await legLean(type,h,slope);
        assert.ok(hill.pitch>.45,'body follows the slope');
        // Без поправки ноги наклонены вместе с корпусом почти на весь его угол.
        assert.ok(Math.abs(hill.lean-level.lean)<.4*hill.pitch,
            type+' legs tilt '+(hill.lean-level.lean).toFixed(2)+' with body '+hill.pitch.toFixed(2));
    });
}
