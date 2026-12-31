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
    for(const [type,h] of Object.entries({wolf:1,fox:.57,husky:.66,deer:1.43,stag:2.2,horse:1.85})){
        const actor=await c.loadForestActor(type,h,({stag:'elk',horse:'horse-real',wolf:'wolf-real',deer:'deer-real',husky:'husky-real'})[type]||type);
        const feet=Object.values(actor.joints).filter(b=>/^FF(B)?[RL]$|^BN_[LR]_Toe.*end|LegAnkle_/.test(b.name));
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
    const actor=await c.loadForestActor('wolf',1,'wolf-real'),neck=Object.values(actor.joints).find(b=>b.name.startsWith('BN_Neck_00_'));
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

// Observe rendered soles independently of the mixer's phase or IK target.
for(const model of ['resident','mark','lina','ilya','elina']){
    test(model+' transfers weight through turns and returns to ground between running strides',async()=>{
        const actor=await c.loadForestActor('resident',1.76,model);
        const ground=()=>0,gap=feet(actor),body=actor.body;
        const gait=c.createResidentGait(actor,{support:ground,falling:false});
        const legs=['l','r'].map(s=>({
            hip:actor.joints['thigh'+s],knee:actor.joints['shin'+s],foot:actor.joints['foot'+s]
        }));
        const v=()=>new THREE.Vector3(),h=v(),k=v(),a=v();
        for(const [hz,speed,turn] of [[60,1.5,1.6],[30,3.5,0],[15,3.5,0]]){
            const bends=[];
            let drift=0,count=0,air=0;
            for(const l of legs){l.prev=null;l.steps=0;}
            for(let i=0;i<hz*3;i++){
                body.rotation.y+=turn/hz;
                body.position.x-=Math.sin(body.rotation.y)*speed/hz;
                body.position.z-=Math.cos(body.rotation.y)*speed/hz;
                gait.update(1/hz,speed);
                if(i<hz)continue;
                const soles=gap(ground);
                if(Math.min(...soles)>.018)air++;
                for(const [side,l] of legs.entries()){
                    if(soles[side]>.018){l.prev=null;continue;}
                    l.foot.getWorldPosition(a);l.hip.getWorldPosition(h);l.knee.getWorldPosition(k);
                    bends.push(h.sub(k).angleTo(k.sub(a))*180/Math.PI);
                    if(l.prev){
                        drift+=Math.hypot(a.x-l.prev.x,a.z-l.prev.z);
                        count++;
                    }else{l.steps++;l.prev=v();}
                    l.prev.copy(a);
                }
            }
            const label=model+' at '+hz+' Hz, '+speed+' m/s';
            assert.ok(legs.every(l=>l.steps>=2),label+' must alternate support');
            if(turn){
                assert.equal(air,0,label+' walk should have continuous support');
                assert.ok(count>hz && drift*hz/count<.17,label+' planted ankle drift '+drift*hz/count);
            }else{
                assert.ok(air>0&&air<hz,label+' flight frames '+air+' of '+2*hz);
            }
            bends.sort((x,y)=>x-y);
            const p90=bends[Math.floor(bends.length*.9)];
            assert.ok(p90<(turn?32:36),label+' support knee p90 '+p90);
        }
    });
}

test('Short steps, a change of pace, an abrupt turn and landing after a reset',async()=>{
    const a=await c.loadForestActor('resident',1.76,'mark'),body=a.body;
    const physics={support:()=>0,falling:false},g=c.createResidentGait(a,physics);
    const ankle=a.joints.footl,foot=new THREE.Vector3(),rot=new THREE.Quaternion();
    body.rotation.y=7*Math.PI;
    function frame(speed){
        body.position.x-=Math.sin(body.rotation.y)*speed/60;
        body.position.z-=Math.cos(body.rotation.y)*speed/60;
        g.update(1/60,speed);
        ankle.getWorldPosition(foot);ankle.getWorldQuaternion(rot);
    }
    let max=0;
    for(let i=0;i<180;i++){
        frame(.22);
        if(i>=60)max=Math.max(max,Math.abs(foot.z-body.position.z));
    }
    assert.ok(max<.15,'short steps should not stretch the full leg '+max);
    for(let i=0;i<160;i++){
        const previous=foot.clone(),q=rot.clone();
        if(i>=90&&i<135)body.rotation.y+=9/60;
        frame(i===68?.16:i<90?3.5:4.8);
        assert.ok(previous.distanceTo(foot)<.22,'foot jumped at '+i);
        assert.ok(q.angleTo(rot)<.8,'foot flipped at '+i);
    }
    g.reset();physics.falling=true;frame(1.5);
    physics.falling=false;frame(0);
    assert.ok(Number.isFinite(foot.y)&&foot.y<.12,'landing needs a valid contact without a previous step');
});

test('Elina keeps the raised heel inside the profile of the dress during a sprint',async()=>{
    const actor=await c.loadForestActor('resident',1.76,'elina');
    const gait=c.createResidentGait(actor,{support:()=>0});
    const shoes=[],dress=[],p=new THREE.Vector3();
    actor.body.traverse(m=>{
        if(!m.isSkinnedMesh)return;
        const {position,skinIndex}=m.geometry.attributes;
        for(let i=0;i<position.count;i++){
            if(m.name==='ElinaDress')dress.push([m,i]);
            else if(/^foot/.test(m.skeleton.bones[skinIndex.getX(i)].name))shoes.push([m,i]);
        }
    });
    assert.ok(dress.length&&shoes.length);
    let raised=0;
    for(const speed of [3.86,4.85]){
        for(let frame=0;frame<60;frame++){
            actor.body.position.z-=speed/60;
            gait.update(1/60,speed);
            if(frame<30)continue;
            actor.body.updateMatrixWorld(true);
            // Compare the silhouettes in horizontal slices. The toe may appear
            // below the hem, but a raised shoe shouldn't pierce the back panel.
            const back=[];
            for(const [m,i] of dress){
                m.getVertexPosition(i,p).applyMatrix4(m.matrixWorld).sub(actor.body.position);
                const y=Math.round(p.y*100);
                for(let h=y-2;h<=y+2;h++)back[h]=Math.max(back[h]||0,p.z);
            }
            for(const [m,i] of shoes){
                m.getVertexPosition(i,p).applyMatrix4(m.matrixWorld).sub(actor.body.position);
                if(p.y<.13||p.z<.1)continue;
                raised++;
                assert.ok(p.z<=back[Math.round(p.y*100)]+.005,'heel outside dress at '+speed+' m/s');
            }
        }
    }
    assert.ok(raised>0);
});

test('Elina still has a flight phase after accelerating at low update rates',async()=>{
    const actor=await c.loadForestActor('resident',1.76,'elina'),flat=()=>0,soles=feet(actor);
    const gait=c.createResidentGait(actor,{support:flat,falling:false});
    let air=0;
    for(const [n,stage] of [[9,'rest'],[8,'start'],[8,'settle'],[45,'run']]){
        for(let i=0;i<n;i++){
            const pace=stage==='rest'?0:stage==='start'?3.5*(i+1)/n:3.5;
            actor.body.position.z-=pace/15;
            gait.update(1/15,pace);
            if(stage==='run'&&Math.min(...soles(flat))>.018)air++;
        }
    }
    assert.ok(air>=8&&air<=22,'flight frames '+air+' / 45');
});

test('Подъём и спуск по ступеням — ботинок целиком проходит над ребром',async()=>{
    const depth=.30,rise=.19;
    const support=(x,z)=>rise*(1+Math.floor(z/depth));
    const tread=(x,z)=>({index:Math.floor(z/depth),count:14,depth,rise,along:z%depth,y:support(x,z),dx:0,dz:1});
    for(const model of ['mark','ilya','resident','lina','elina']){
        const actor=await c.loadForestActor('resident',1.76,model);
        const gap=feet(actor),g=c.createResidentGait(actor,{support,tread});
        for(const dir of [1,-1])for(const hz of [15,30,60]){
            g.reset();actor.body.rotation.y=dir===1?Math.PI:0;
            for(let i=0;i<hz;i++){
                const z=1.95+dir*(i-hz/2+.5)*1.5/hz;
                actor.body.position.set(0,support(0,z),z);g.update(1/hz,1.5);
                const d=Math.min(...gap(support));
                assert.ok(d>-.018&&d<.018,model+' '+hz+' Hz '+dir+' '+i+' sole '+d);
            }
        }
    }
});

test('При спуске на уклоне 43% колени заранее принимают вес',async()=>{
    for(const model of ['mark','resident','elina']){
        const a=await c.loadForestActor('resident',1.76,model),support=(x,z)=>z*.43;
        const g=c.createResidentGait(a,{support}),p=new THREE.Vector3();
        for(const hz of [15,30,60]){
            g.reset();
            let prev,drop=0;
            for(let i=0;i<2*hz;i++){
                const z=-i*1.5/hz;
                a.body.position.set(0,support(0,z),z);
                g.update(1/hz,1.5);
                const hip=a.joints.hips.getWorldPosition(p).y;
                if(i>hz/2)drop=Math.max(drop,prev-hip);
                prev=hip;
            }
            assert.ok(drop*hz<2.18,model+' '+hz+' Hz '+drop);
        }
    }
});
