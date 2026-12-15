'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const {THREE,context:c,noop}=require('../tools/actor-harness');
c.Image=class{set src(value){this.height=1;queueMicrotask(()=>this.onload());}};
c.setInterval=noop;
vm.runInContext(fs.readFileSync(require.resolve('../walk/wildlife.js'),'utf8'),c);

// Track real skinned vertices, independently of the sole probes used by the solver.
function feet(actor){
    const samples=[],v=new THREE.Vector3();
    actor.body.updateMatrixWorld(true);
    actor.body.traverse(m=>{
        if(!m.isSkinnedMesh)return;
        for(let i=0;i<m.geometry.attributes.position.count;i+=3){
            m.getVertexPosition(i,v).applyMatrix4(m.matrixWorld);
            if(v.y<.075)samples.push([m,i,v.x<0?0:1]);
        }
    });
    return ground=>{
        actor.body.updateMatrixWorld(true);
        const min=[Infinity,Infinity];
        for(const [m,i,side] of samples){
            m.getVertexPosition(i,v).applyMatrix4(m.matrixWorld);
            min[side]=Math.min(min[side],v.y-ground(v.x,v.z));
        }
        return min;
    };
}
for(const model of ['resident','mark','lina','ilya','elina']){
    test(model+' follows the changing grade through steps, stop and landing',async()=>{
        const actor=await c.loadForestActor('resident',1.76,model);
        const ground=(x,z)=>.22*x+.35*Math.sin(z);
        const physics={support:ground,falling:false},gap=feet(actor),dt=1/30;
        const gait=c.createResidentGait(actor,physics);
        const root=actor.body.position,ankle=actor.joints.footl;
        let planted=0,slide=0,prev=null;
        for(let i=0;i<145;i++){
            const speed=i>=6&&i<118?1.65:0;
            root.z-=speed*dt;root.y=ground(root.x,root.z);
            const before=root.clone();
            gait.update(dt,speed);
            assert.ok(before.equals(root),'pose must not displace the collision body');
            const soles=gap(ground),min=Math.min(...soles);
            assert.ok(min>-.032&&min<.038,'support gap '+min+' at '+i);
            const point=ankle.getWorldPosition(new THREE.Vector3());
            if(i>16&&speed&&soles[0]<.018){
                if(prev){slide+=Math.abs(point.z-prev.z);planted++;}
                prev=point;
            }else prev=null;
        }
        assert.ok(planted>24 && slide/planted<.009,'foot sliding '+slide+' over '+planted+' frames');
        assert.ok(gap(ground).every(v=>Math.abs(v)<.024));
        const hips=()=>actor.joints.hips.getWorldPosition(new THREE.Vector3()).y;
        const standing=hips();
        physics.falling=true;
        for(let i=0;i<12;i++)gait.update(dt,0);
        physics.falling=false;
        gait.update(dt,0);
        assert.ok(hips()<standing-.065,'bend knees on impact');
        for(let i=0;i<30;i++)gait.update(dt,0);
        assert.ok(Math.abs(hips()-standing)<.035,'recover after landing');
    });
}

test('Wildlife steps into a turn, then switches to gallop with a finite lead and bank',()=>{
    for(const fps of [15,30,60]){
        const herd=c.createWildlife({plants:[],x:-80,z:-80,width:160,depth:160},()=>9);
        const wolf=herd.animals.find(a=>a.type==='wolf');
        herd.animals.splice(0,herd.animals.length,wolf);
        Object.assign(wolf,{x:0,z:0,yaw:0,lastYaw:0,velocity:0,alert:8,mood:'run',goal:{x:12,z:0}});
        let turned=false;
        for(let i=0;i<fps*2;i++){
            herd.update(1/fps,{x:-12,z:-12});
            if(!i)assert.equal(wolf.anim,'walk');
            if(wolf.lead>.12&&wolf.bank>.01)turned=true;
            assert.ok(Math.abs(wolf.lead)<.39&&Math.abs(wolf.bank)<.14);
        }
        assert.ok(turned&&Math.abs(wolf.lead)<.01&&Math.abs(wolf.bank)<.01);
        assert.equal(wolf.anim,'run');
    }
});

test('Walking stride stays close to the support phase of the animated paws',async()=>{
    const types=vm.runInContext('forestSpecies',c);
    for(const [type,h] of Object.entries({wolf:.86,fox:.57,husky:.66,deer:1.43,horse:1.85})){
        const actor=await c.loadForestActor(type,h,type==='horse'?'horse-real':type);
        const feet=Object.values(actor.joints).filter(b=>/^FF(B)?[RL]$|^BN_[LR]_Toe.*end/.test(b.name));
        assert.equal(feet.length,4);
        const tracks=feet.map(()=>[]),n=90;
        for(let i=0;i<n;i++){
            actor.play('walk',24,i?1/30:1,i/n);
            feet.forEach((b,k)=>tracks[k].push(b.getWorldPosition(new THREE.Vector3())));
        }
        const distances=[];
        for(const track of tracks){
            const low=Math.min(...track.map(p=>p.y));
            track.forEach((p,i)=>{
                const next=track[(i+1)%n];
                if(Math.max(p.y,next.y)<low+.025*h)distances.push((next.z-p.z)*n);
            });
        }
        distances.sort((a,b)=>a-b);
        const stride=distances[Math.floor(distances.length/2)];
        assert.ok(Math.abs(types[type].stride-stride)<.15,type+' stride '+stride);
    }
});

test('Running, turning and leaving the pose for another action do not accumulate offsets',async()=>{
    const actor=await c.loadForestActor('resident',1.76,'resident');
    const ground=(x,z)=>.12*x-.18*z;
    const gait=c.createResidentGait(actor,{support:ground,falling:false});
    const root=actor.body,foot=actor.joints.footl;
    const hipHeight=()=>actor.joints.hips.getWorldPosition(new THREE.Vector3()).y-root.position.y;
    const initial=hipHeight();
    for(const fps of [15,30,60]){
        let high=0,low=Infinity;
        for(let i=0;i<fps*2;i++){
            const yaw=i/fps*1.6;
            root.rotation.y=yaw;
            root.position.x-=Math.sin(yaw)*4/fps;
            root.position.z-=Math.cos(yaw)*4/fps;
            root.position.y=ground(root.position.x,root.position.z);
            gait.update(1/fps,4);
            const p=foot.getWorldPosition(new THREE.Vector3()),height=p.y-ground(p.x,p.z);
            high=Math.max(high,height);low=Math.min(low,height);
        }
        assert.ok(high>.19&&low>.025&&low<.12,'running ankle range '+low+' to '+high);
        gait.reset();
        actor.play('dig',24,1,.5);
        actor.play('idle',24,1,0);
        assert.ok(Math.abs(hipHeight()-initial)<.03,'release hip correction on action change');
    }
});
test('Head lead is temporary and does not distort the underlying clip',async()=>{
    const actor=await c.loadForestActor('wolf',.86),neck=actor.joints.Neck1;
    const wolf={grounded:true,pitch:0,y:0,lead:.28,anim:'walk'};
    actor.play('walk',24,1,.4);
    const base=neck.quaternion.clone();
    for(let i=0;i<15;i++){
        actor.body.position.y=0;
        actor.plantFeet(()=>0,wolf);
        assert.ok(Math.abs(neck.quaternion.angleTo(base)-.28)<.001);
        actor.play('walk',24,0,.4);
        assert.ok(neck.quaternion.angleTo(base)<.001);
    }
});
