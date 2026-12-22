'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {context:c,THREE:T}=require('../tools/actor-harness');
for(const file of ['object-acts','tools'])vm.runInContext(fs.readFileSync(path.join(__dirname,'../walk/'+file+'.js'),'utf8'),c);
const v=(...args)=>new T.Vector3(...args),run=(seconds,step,rate=30)=>{
    for(let i=1;i<=Math.round(rate*seconds);i++)step(i/rate,1/rate);
};
const actor=(model='mark')=>c.loadForestActor('resident',1.76,model);
const palm=(a,s)=>a.grip[s].point(v());

test('CMU clips have different UUIDs after parsing, including seated copies and a second resident',async()=>{
    // У другого тела свои движения. У людей с одним телом набор общий (так меньше
    // памяти): у каждого свой AnimationMixer, поэтому номера не сталкиваются.
    const body=()=>new T.AnimationClip('Idle',1,[]),one=body();
    const batch=base=>vm.runInContext('ResidentMotions',c).clips(base,base);
    const clips=[...await batch(one),...await batch(body())];
    assert.ok(clips.length>=30);
    assert.equal(new Set(clips.map(x=>x.uuid).filter(Boolean)).size,clips.length);
    assert.equal(await batch(one),await batch(one));
});
test('At the sink both hands meet over the bowl even when the cabinet rotates',async()=>{
    const a=await actor();
    for(const rot of [0,1.2]){
        const act={kind:'wash',spot:{pose:'stand'},item:{id:'kitchen_sink',x:3,y:1,z:2,rot},k:1};
        a.body.rotation.y=rot;
        const origin=v(3,1,2);
        a.body.position.copy(v(0,0,.51).applyQuaternion(a.body.quaternion)).add(origin);
        run(1.8,(t,dt)=>{
            a.play('idle',24,dt,undefined,true);act.t=t;c.poseTaskHands?.(a,act);
            if(t<.7)return;
            assert.ok(palm(a,'r').distanceTo(palm(a,'l'))<.13,'hands apart');
            for(const side of ['l','r']){
                const p=palm(a,side).sub(origin).applyQuaternion(a.body.quaternion.clone().invert());
                assert.ok(p.y>.89&&p.y<1.09&&Math.abs(p.x)<.12&&Math.abs(p.z)<.18,p.toArray().join());
            }
        });
    }
});
test('Holding hands joins moving palms, releases at distance and does not drag the feet',async()=>{
    const a=await actor(),b=await actor('lina'),pair=c.createPairPose?.();
    b.body.position.x=.63;
    run(2,(t,dt)=>{
        for(const p of [a,b])p.play('walk',24,dt);
        const foot=b.joints.footr.getWorldPosition(v());
        pair?.(a,b,'hand',dt);
        assert.ok(foot.distanceTo(b.joints.footr.getWorldPosition(v()))<1e-6);
        if(t>.65)assert.ok(palm(a,'r').distanceTo(palm(b,'l'))<.068,'palms must meet');
    });
    b.body.position.x=2;
    run(.6,(t,dt)=>{a.play('idle',24,dt);b.play('idle',24,dt);pair(a,b,'hand',dt);});
    assert.ok(palm(a,'r').distanceTo(palm(b,'l'))>1);
});
test('Hug wraps both arms around the partner, without moving the collision roots',async()=>{
    const a=await actor(),b=await actor('lina'),pair=c.createPairPose?.();
    b.body.position.z=-.395;b.body.rotation.y=Math.PI;
    a.gesture('hug');b.gesture('hug');
    run(1.2,(t,dt)=>{a.play('idle',24,dt);b.play('idle',24,dt);pair?.(a,b,'hug',dt)});
    for(const [p,q] of [[a,b],[b,a]])for(const side of ['l','r']){
        const h=q.body.worldToLocal(palm(p,side));
        assert.ok(h.z>.01&&h.z<.23&&Math.abs(h.x)<.24,h.toArray().join());
    }
    assert.equal(b.body.position.z,-.395);
});
test('Spoon stays in the hand, visits the plate and lips and returns without an elbow flip',async()=>{
    const a=await actor();
    const spoon=new T.Group(),plate=new T.Group();
    spoon.name='spoon';spoon.userData.food=new T.Object3D();plate.position.set(0,.84,.28);
    for(const rate of [15,30,60]){
        const act={kind:'eat',table:{},item:{},propObj:plate,mouthProp:spoon,
            from:{x:0,y:0,z:.68,yaw:0},spot:{x:0,z:.68,y:.46,yaw:0,pose:'sit'}};
        let nearFood=1,nearMouth=1,prev;
        run(4.1,(t,dt)=>{
            act.t=t;act.k=Math.max(0,Math.min(t/1.12,1,(4.1-t)/.91));
            c.poseChair(a,act,dt);
            c.poseTaskHands(a,act);
            c.poseMouthProp(a,act);
            const elbow=a.joints.lowerarmr.getWorldPosition(v());
            if(prev&&t>1.3&&t<3.1)assert.ok(elbow.distanceTo(prev)<2*dt,'elbow jump at '+t);
            prev=elbow;
            if(act.k<1)return;
            assert.ok(spoon.visible);
            assert.ok(spoon.position.distanceTo(palm(a,'r'))<.001);
            const tip=spoon.localToWorld(v(0,0,-.175)),head=a.joints.head;
            const mouth=head.getWorldPosition(v()).add(v(0,-.031,.137).multiplyScalar(a.height/1.76)
                .applyQuaternion(head.getWorldQuaternion(new T.Quaternion())));
            nearFood=Math.min(nearFood,tip.distanceTo(v(0,.892,.28)));
            nearMouth=Math.min(nearMouth,tip.distanceTo(mouth));
        },rate);
        assert.ok(nearFood<.02&&nearMouth<.02,rate+' Hz: '+nearFood+', '+nearMouth);
        assert.equal(spoon.visible,false);
    }
});
test('Telephone is held at the ear, reuses its mesh, and disappears after hanging up',async()=>{
    const a=await actor();
    a.body.position.set(4,2,-3);a.body.rotation.y=.83;
    const tick=on=>(t,dt)=>{a.play(on?'phone':'idle',24,dt);c.updateActionPhone(a,on,dt);};
    run(1,tick(true));
    const phone=a.body.getObjectByName('action-phone');
    assert.ok(phone.visible);
    const at=phone.getWorldPosition(v());
    assert.ok(at.distanceTo(palm(a,'r'))<.001);
    assert.ok(at.distanceTo(a.joints.head.getWorldPosition(v()))<.19);
    run(.6,tick(false));assert.equal(phone.visible,false);
    run(.7,tick(true));assert.equal(a.body.getObjectByName('action-phone'),phone);
});
test('Open book and desk follow the seated rig on a different floor',async()=>{
    const a=await actor();
    const act={kind:'computer',item:{x:4,y:1,z:-2,rot:0},k:1,
        from:{x:3.88,y:1,z:-1.42,yaw:0},spot:{x:3.88,z:-1.42,y:1.46,yaw:0,pose:'sit'}};
    run(1.5,(t,dt)=>{
        act.t=t;c.poseChair(a,act,dt);c.poseTaskHands(a,act);
        if(t<.8)return;
        for(const s of ['l','r']){
            const p=palm(a,s);
            assert.ok(p.x>3.74&&p.x<4&&p.y>1.77&&p.y<1.85&&p.z>-2&&p.z<-1.83,p.toArray().join());
        }
    });
    const book=new T.Group();book.userData.page=new T.Group();
    act.kind='read';
    run(1,(t,dt)=>{
        act.t=t+4;c.poseChair(a,act,dt);c.poseTaskHands(a,act);
        c.poseResidentProp(a,book,'book',1,0,act.t);
        for(const s of ['l','r']){
            const edge=book.localToWorld(v(s==='r'?.129:-.129,-.039,.012));
            assert.ok(edge.distanceTo(palm(a,s))<.008);
        }
    });
    assert.equal(book.userData.page.visible,true);
});
