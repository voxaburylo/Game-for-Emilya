'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {context:c,THREE:T,loaded,noop}=require('../tools/actor-harness');
const fs=require('node:fs'),vm=require('node:vm');
vm.runInContext(fs.readFileSync(require.resolve('../walk/person-look.js'),'utf8'),c);
const v=()=>new T.Vector3();
const pos=node=>node.getWorldPosition(v());
async function actor(kind,id,height,costume,hz=30){
    const look=costume?{base:id,height,costume}:undefined;
    const person=await c.loadForestActor('resident',height,id,look);
    const {body,joints:j}=person,dt=1/hz;
    const sole=pos(j.footl).y;
    body.rotation.order='YXZ';
    c.localStorage={getItem:()=>JSON.stringify({owned:{[kind]:true},riding:kind}),setItem:noop};
    const ride=c.createRide(T,{resident:body,person,stop:noop,message:noop});
    await loaded();
    const frame=body.children.find(o=>o.userData.ride&&o.visible);
    const parts=frame.userData.parts;
    function step(pace,turn=0,pedaling=true,falling=false,support=()=>0){
        body.rotation.set(0,body.rotation.y+turn*dt,0);
        body.position.z-=Math.cos(body.rotation.y)*pace*dt;
        body.position.x-=Math.sin(body.rotation.y)*pace*dt;
        body.position.y=support(body.position.x,body.position.z);
        person.life?.ride?.(kind,body.rotation.y,pace,pedaling,false);
        person.play(ride.pose(),24,dt,undefined,true);
        ride.update(dt,{pace,support,pedaling,falling});
    }
    return {step,person,body,ride,j,parts,sole,frame};
}

for(const hz of [15,30,60])for(const costume of [null,'dress','rumi']){
    const id=costume?'elina':'mark';
    test('Cadence, coasting and flight '+id+' '+(costume||'')+' '+hz,async()=>{
        const {step,parts,body}=await actor('bike',id,costume?1.2:1.76,costume,hz);
        const angle=()=>parts.crank.rotation.x;
        let turn=0;
        for(let i=0;i<2*hz;i++){
            const prev=angle();step(7.2);
            turn+=Math.atan2(Math.sin(angle()-prev),Math.cos(angle()-prev));
        }
        const rpm=turn*30/(Math.PI*2);
        assert.ok(rpm>=85&&rpm<=105,'crank rpm '+rpm);
        const crank=angle(),before=parts.rear.rotation.x;
        for(let i=0;i<hz;i++)step(5,0,false);
        assert.equal(angle(),crank);
        assert.ok(parts.rear.rotation.x>before);
        const rolling=parts.rear.rotation.x;
        step(4,0,true,true);
        assert.equal(angle(),crank);
        assert.ok(parts.rear.rotation.x>rolling);
        body.position.z-=25;step(0);
        assert.equal(angle(),crank);
    });
}

for(const kind of ['bike','scooter'])for(const id of ['mark','elina']){
    test(kind+' ground support and steering '+id,async()=>{
        const {person,step,frame,j,sole,parts}=await actor(kind,id,id==='mark'?1.76:1.2,id==='elina'?'dress':null);
        const onGround=()=>Math.min(pos(j.footl).y,pos(j.footr).y);
        for(let i=0;i<30;i++)step(0);
        assert.ok(Math.abs(onGround()-sole)<.02,'unsupported ankles '+onGround()+' sole '+sole);
        let air=0,ground=0;
        for(let i=0;i<90;i++){
            step(2);
            if(onGround()-sole<.025)ground++;
            if(onGround()-sole>.08)air++;
        }
        if(kind==='scooter')assert.ok(ground>3&&air>6,'scooter kick, airborne '+air+' ground '+ground);
        for(const sign of [1,-1]){
            for(let i=0;i<30;i++)step(3,sign*1.4);
            const bar=frame.getObjectByName('steering');
            assert.ok(bar&&bar.quaternion.y*sign>.05,'front assembly did not turn');
            for(const s of ['l','r']){
                const g=frame.getObjectByName('grip'+s.toUpperCase());
                const gap=person.grip[s].point(v()).distanceTo(pos(g));
                assert.ok(gap<.01,s+' hand missed by '+gap);
            }
        }
        for(let i=0;i<30;i++)step(2,0,false);
        assert.ok(onGround()-sole>.08);
        const surface=(x,z)=>x*.13-z*.09;
        for(let i=0;i<30;i++)step(0,0,false,false,surface);
        const lower=['l','r'].map(s=>pos(j['foot'+s])).sort((a,b)=>a.y-b.y)[0];
        assert.ok(Math.abs(lower.y-surface(lower.x,lower.z)-sole)<.02,'ground gap '+(lower.y-surface(lower.x,lower.z)-sole));
        const angle=parts.front.rotation.x;step(0);
        assert.equal(parts.front.rotation.x,angle);
    });
}

test('Scooter keeps the loaded shoe fixed on the road through a push',async()=>{
    for(const speed of [1.4,3,5.6]){
        const {j,sole,step}=await actor('scooter','mark',1.76,null,60);
        let prev=null,samples=0,slip=0;
        for(let i=0;i<180;i++){
            step(speed);
            const foot=pos(j.footr);
            if(Math.abs(foot.y-sole)>.003){prev=null;continue;}
            if(prev){samples++;slip=Math.max(slip,prev.distanceTo(foot));}
            prev=foot;
        }
        assert.ok(samples>6&&slip<.009,speed+' m/s, '+samples+' samples, drift '+slip);
    }
});

test('Эмилия — поверхность платья остаётся над коленями при подъёме педали',async()=>{
    for(const height of [1.08,1.2,1.32]){
        const {step,person,j,body,parts,frame}=await actor('bike','elina',height,'dress',36);
        const dress=body.getObjectByName('ElinaDress');
        dress.material.side=T.DoubleSide;
        const ray=new T.Raycaster(),up=v().set(0,1,0);
        for(let i=0;i<36;i++)step(3.4);
        for(let i=0;i<36;i++){
            step(3.4);
            body.updateMatrixWorld(true);
            dress.computeBoundingSphere();
            const front=frame.worldToLocal(pos(parts.front)),local=v();
            const inv=frame.matrixWorld.clone().invert().multiply(dress.matrixWorld);
            for(let k=0;k<dress.geometry.attributes.position.count;k++){
                dress.getVertexPosition(k,local).applyMatrix4(inv).sub(front);
                if(Math.abs(local.x)<.03)assert.ok(Math.hypot(local.y,local.z)>.334,'подол в переднем колесе');
            }
            for(const side of ['l','r']){
                ray.set(pos(j['shin'+side]),up);
                const hit=ray.intersectObject(dress,false)[0];
                assert.ok(hit?.distance>.03*height,height+' '+side+' фаза '+i+' зазор '+hit?.distance);
                ray.set(person.grip[side].point(v()),up);
                assert.equal(ray.intersectObject(dress,false).length,0,'рука внутри платья');
            }
        }
    }
});
