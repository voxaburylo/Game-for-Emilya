'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {context,THREE}=require('../tools/actor-harness');
for(const file of ['person-look.js','tipper.js','tractor.js']){
    vm.runInContext(fs.readFileSync(path.join(__dirname,'../walk',file),'utf8'),context,{filename:file});
}

for(const height of [1.08,1.20,1.32])test('Элина держит обод обеими руками в трёх машинах на склоне, рост '+height,async()=>{
    const actor=await context.loadForestActor('resident',1.76,'elina',{base:'elina',height});
    assert.equal(actor.height,height);
    const grip=context.farmDriverGrip(THREE);
    const [rims,turn,truck]=vm.runInContext('[farmRims,farmRimTurn,tipperSpec]',context);
    rims.tipper=truck.rim;
    const v=(...xyz)=>new THREE.Vector3(...xyz);
    const yaw=.94,pitch=-.14,roll=.11;
    for(const [kind,seat] of Object.entries({
        tractor:{x:-.06,y:1.4,z:-.57},jcb:{x:0,y:1.3,z:-.42},tipper:truck.seat
    })){
        const chassis=new THREE.Group(),wheel=new THREE.Group();
        chassis.userData={vehicle:kind,rim:wheel};
        chassis.add(wheel);
        chassis.position.set(16,12,3);chassis.rotation.set(pitch,yaw,roll,'YXZ');
        const {x,y,z,r,up}=rims[kind],axis=v(0,-Math.sqrt(1-up*up),up);
        wheel.position.set(x,y,z);
        const s={...chassis.localToWorld(v(seat.x,seat.y,seat.z)),yaw,pitch,roll,
            seatX:seat.x,seatY:seat.y,seatZ:seat.z,loader:kind==='jcb',tipper:kind==='tipper'};
        const first={};
        for(let i=0;i<=32;i++){
            const t=i*Math.PI/16;
            wheel.quaternion.setFromAxisAngle(axis,.62*turn*Math.sin(t));
            const bump={pitch:.22*Math.cos(t),roll:.23*Math.sin(t),compression:.038*Math.sin(3*t)};
            context.poseTractorDriver(actor,s,bump,1/30,()=>grip(actor,chassis));
            for(const side of ['l','r']){
                const hand=wheel.worldToLocal(actor.grip[side].point(v()));
                first[side]??=hand.clone();
                const label=kind+' '+side+' '+i;
                assert.equal(hand.x>0,side==='l',label);
                assert.ok(Math.abs(hand.dot(axis))<.002,label+' вне плоскости руля');
                assert.ok(Math.abs(hand.length()-r)<.002,label+' мимо обода');
                assert.ok(hand.distanceTo(first[side])<.002,label+' соскальзывание ладони');
                const guide=actor.joints.rodguider.position.clone();
                if(side==='l')guide.x*=-1;
                const along=wheel.worldToLocal(actor.joints['hand'+side].localToWorld(guide)).sub(hand).normalize();
                const tangent=axis.clone().cross(hand).normalize();
                assert.ok(Math.abs(along.dot(tangent))>.999,label+' разворот кисти поперёк обода');
                const at=name=>actor.joints[name+side].getWorldPosition(v());
                const wrist=at('hand');
                const angle=wrist.clone().sub(at('lowerarm')).angleTo(at('middle1').sub(wrist));
                assert.ok(angle<1.35,label+' перегиб запястья '+angle);
                if(i>=12){
                    const knee=at('shin');
                    const bend=at('thigh').sub(knee).angleTo(at('foot').sub(knee));
                    assert.ok(bend>1.25&&bend<1.9,label+' колени должны оставаться согнутыми');
                }
            }
        }
    }
});
