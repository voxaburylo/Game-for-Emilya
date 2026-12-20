'use strict';
// В гору житель не идёт «на приседках»: таз поднимается вслед за
// опорной ногой, которая стоит выше по склону, чем центр тела.
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const {THREE,context:c,noop}=require('../tools/actor-harness');
c.Image=class{set src(value){this.height=1;queueMicrotask(()=>this.onload());}};
c.setInterval=noop;
vm.runInContext(fs.readFileSync(path.join(__dirname,'../walk/wildlife.js'),'utf8'),c);
const P=new THREE.Vector3(),K=new THREE.Vector3(),F=new THREE.Vector3();
function knee(a,s){
    a.joints['thigh'+s].getWorldPosition(P);a.joints['shin'+s].getWorldPosition(K);a.joints['foot'+s].getWorldPosition(F);
    const u=P.sub(K).normalize(),v=F.sub(K).normalize();
    return 180-Math.acos(clamp(u.dot(v)))*180/Math.PI;
}
const clamp=x=>Math.max(-1,Math.min(1,x));
// Средний изгиб более прямой (опорной) ноги за 3 с ходьбы.
async function supportKnee(model,grade){
    const a=await c.loadForestActor('resident',1.76,model),support=(x,z)=>-z*grade;
    const g=c.createResidentGait(a,{support,falling:false}),hz=30;
    let sum=0,n=0;
    for(let i=0;i<4*hz;i++){
        const z=-i*1.5/hz;a.body.position.set(0,support(0,z),z);g.update(1/hz,1.5);
        if(i<hz)continue;
        sum+=Math.min(knee(a,'l'),knee(a,'r'));n++;
    }
    return sum/n;
}
for(const model of ['mark','resident','elina']){
    test(model+': в гору 0.6 опорная нога почти прямая, как на ровном',async()=>{
        const flat=await supportKnee(model,0),hill=await supportKnee(model,.6);
        assert.ok(hill<flat+18,model+' колено '+hill.toFixed(0)+'° против '+flat.toFixed(0)+'° на ровном');
    });
}
