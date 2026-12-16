'use strict';
// Приборы и посадка на реальных скелетах. Координаты измеряем в системе машины.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {context:c,THREE:T}=require('../tools/actor-harness');
for(const file of ['person-look','tipper','tractor']){
    vm.runInContext(fs.readFileSync(path.join(__dirname,'../walk/'+file+'.js'),'utf8'),c,{filename:file});
}
const [rims,truck]=vm.runInContext('[farmRims,tipperSpec]',c);
rims.tipper=truck.rim;
async function driver(kind='tractor',model='mark',hz=30,height=1.76){
    const slide=T.MathUtils.clamp((1.9-height)*.27,0,.11);
    const seat=kind==='tractor'?{x:-.06,y:1.4,z:-.68+slide}:kind==='jcb'?{x:0,y:1.3,z:-.42}:truck.seat;
    const actor=await c.loadForestActor('resident',height,model,model==='elina'?{base:model,height}:null);
    const body=new T.Group(),rim=new T.Group();
    const {x,y,z,r,up}=rims[kind];
    body.position.set(5,9,12);
    body.rotation.set(-.1,1.14,.045,'YXZ');
    body.add(rim);body.userData={rim,vehicle:kind};
    c.fitCabHardware?.(T,body,kind);
    rim.position.set(x,y,z);
    const axis=new T.Vector3(0,-Math.sqrt(1-up*up),up);
    const pos=body.localToWorld(new T.Vector3(seat.x,seat.y,seat.z));
    const response=c.driverResponse(),grip=c.farmDriverGrip(T);
    const joint=key=>body.worldToLocal(actor.joints[key].getWorldPosition(new T.Vector3()));
    const hand=side=>body.worldToLocal(actor.grip[side].point(new T.Vector3()));
    const head=()=>actor.joints.head.getWorldQuaternion(new T.Quaternion());
    function run(seconds,state={},boarding){
        const s={...pos,chassis:body,yaw:1.14,pitch:-.1,roll:.045,roadY:pos.y,accel:0,lateral:0,
            seatX:seat.x,seatY:seat.y,seatZ:seat.z,loader:kind==='jcb',tipper:kind==='tipper',...state};
        s.yaw-=Math.PI*(s.armView||0);
        rim.quaternion.setFromAxisAngle(axis,.8*(s.steer||0));
        for(let i=0;i<Math.round(seconds*hz);i++){
            const m=response(s,1/hz);
            c.poseTractorDriver(actor,s,m,1/hz,()=>{
                if(boarding)boarding.blend(1/hz);
                else grip(actor,body,1,m);
            });
        }
    }
    run(1);
    const parts=[],kit=body.getObjectByName('cabControls');
    for(let i=0;i<kit?.count;i++){
        const matrix=new T.Matrix4();
        kit.getMatrixAt(i,matrix);
        parts.push({p:new T.Vector3().setFromMatrixPosition(matrix),size:new T.Vector3().setFromMatrixScale(matrix)});
    }
    return {actor,body,rim,r,run,head,hand,joint,parts};
}
for(const hz of [15,30,60])test('Задний ход — короткий взгляд, обе руки на ободе, '+hz+' Гц',async()=>{
    for(const kind of ['tractor','jcb','tipper']){
        const d=await driver(kind,'mark',hz);
        const forward=d.head();
        d.run(.65,{speed:-1.6});
        const glance=d.head().angleTo(forward);
        assert.ok(glance>.68&&glance<1.25,kind+' поворот головы '+glance);
        for(const s of ['l','r'])assert.ok(Math.abs(d.hand(s).distanceTo(d.rim.position)-d.r)<.005);
        d.run(1.5,{speed:-1.6});
        assert.ok(d.head().angleTo(forward)<.13,'долгий взгляд назад');
    }
});
test('Сапоги на полу самосвала и нажатие правой ногой',async()=>{
    for(const model of ['lina','ilya','mark','resident']){
        const d=await driver('tipper',model);
        const rest=d.joint('footr');
        assert.ok(rest.y>1.18,model+' стопа проходит сквозь пол '+rest.y);
        d.run(.6,{gas:1});
        const down=d.joint('footr');
        assert.ok(down.z-rest.z>.015&&down.y>1.18);
        const left=d.joint('footl');
        d.run(.6,{brake:true});
        assert.ok(d.joint('footl').z-left.z>.015);
        assert.ok(d.joint('footr').distanceTo(rest)<.002);
        for(const [i,side] of ['l','r'].entries()){
            const sole=d.joint('foot'+side).y-d.actor.rideFeet[i].sole;
            assert.ok(Math.abs(sole-1.1285)<.002,model+' подошва над полом '+sole);
        }
    }
});
test('На полном вывороте водитель сдвигает один хват, обе ладони остаются на ободе',async()=>{
    for(const [kind,model,height] of [['tractor','mark',1.76],['tipper','resident',1.50],['jcb','elina',1.08]]){
        const d=await driver(kind,model,30,height);
        const local=s=>d.rim.worldToLocal(d.body.localToWorld(d.hand(s)));
        const l=local('l'),r=local('r');
        d.run(.7,{steer:.62});
        const a=local('l'),b=local('r');
        assert.ok(Math.abs(a.length()-d.r)<.002&&Math.abs(b.length()-d.r)<.002);
        assert.ok(a.distanceTo(l)>.02&&b.distanceTo(r)<.002);
        d.run(.8);
        assert.ok(local('l').distanceTo(l)<.002);
    }
});
test('Водитель отклоняется при старте и подаётся вперёд при торможении',async()=>{
    const d=await driver('jcb');
    const tilt=()=>d.joint('neck').z-d.joint('hips').z;
    const rest=tilt();
    d.run(.55,{accel:2.4,gas:1});
    assert.ok(tilt()<rest-.012);
    d.run(.55,{accel:-5,brake:true});
    assert.ok(tilt()>rest+.025);
    d.run(.8);
    assert.ok(Math.abs(tilt()-rest)<.008);
});
test('При движении рычага только правая рука покидает руль и возвращается после работы',async()=>{
    for(const kind of ['tractor','jcb','tipper']){
        const d=await driver(kind),r=d.hand('r'),l=d.hand('l');
        d.run(.7,{tool:true});
        assert.ok(d.hand('l').distanceTo(l)<.005);
        assert.ok(d.hand('r').distanceTo(r)>.10,kind+' рычаг');
        assert.ok(d.parts.some(({p})=>p.distanceTo(d.hand('r'))<.002));
        d.run(.85);
        assert.ok(d.hand('r').distanceTo(r)<.005);
    }
});

test('На склоне обе кисти JCB переходят на задние рычаги, взгляд следует стреле и возвращается',async t=>{
    for(const [model,height] of [['elina',1.08],['resident',1.5],['mark',1.95]]){
        const d=await driver('jcb',model,15,height);
        const forward=d.head();
        d.run(.5,{armView:.5});
        for(const s of ['l','r']){
            const p=d.hand(s).sub(d.rim.position),up=rims.jcb.up,fwd=Math.sqrt(1-up*up);
            const gap=Math.hypot(p.z*up-p.y*fwd,Math.hypot(p.x,p.y*up+p.z*fwd)-d.r);
            assert.ok(gap>.08,'ладонь остаётся на ободе при развороте сиденья');
        }
        let first,max=0;
        for(const swing of [1.35,-1.35]){
            d.run(1,{armView:1,swing});
            if(!first)first=d.head();
            else assert.ok(first.angleTo(d.head())>1.2,'голова не следует за ковшом');
            for(const s of ['l','r']){
                const hand=d.hand(s);
                assert.ok(hand.z<-.60&&(hand.x<0)===(s==='l'),'руки перекрещены или остались впереди');
                const handles=d.parts.filter(part=>Math.abs(part.size.y-.08)<.001);
                max=Math.max(max,Math.min(...handles.map(part=>part.p.distanceTo(hand))));
                const y=d.joint('foot'+s).y-d.actor.rideFeet[s==='l'?0:1].sole;
                const floor=model==='elina'?d.body.getObjectByName('cabFootboard').position.y:.911;
                assert.ok(Math.abs(y-floor)<.002,'опора в JCB '+y);
            }
        }
        assert.ok(max<.005,model+' зазор до рычага '+max);
        d.run(1);
        assert.ok(forward.angleTo(d.head())<.14);
        for(const s of ['l','r'])assert.ok(Math.abs(d.hand(s).distanceTo(d.rim.position)-d.r)<.005);
        t.diagnostic(model+' '+height+' м, максимальный зазор до заднего рычага '+max.toFixed(4)+' м');
    }
});

test('На входе и выходе нога стоит на подножке, затем ладонь держит поручень с обеих сторон',async t=>{
    const hz=30;
    for(const kind of ['tractor','jcb','tipper']){
        const d=await driver(kind,'mark',hz);
        const {body,actor}=d,boarding=c.vehicleBoarding(T,actor,()=>{});
        const [x,y,z]={tractor:[.87,.50,.078],jcb:[.872,.382,.157],tipper:[.843,.4665,2.258]}[kind];
        let maxFoot=0,maxHand=0;
        for(const side of [-1,1]){
            const limb=side===-1?'r':'l',sole=.075; // Марк, высота щиколотки в стойке.
            const ground=body.localToWorld(new T.Vector3(-side*1.6,0,z));
            const stand=()=>{
                actor.body.position.copy(ground);
                actor.body.rotation.set(0,1.14+Math.PI+side*Math.PI/2,0,'YXZ');
                actor.play('idle',24,1/hz,undefined,true);
            };
            for(let i=0;i<12;i++)stand();
            const rail=d.parts.find(({size,p})=>size.y>.70&&side*p.x<0);
            for(const leaving of [false,true]){
                boarding.begin('cab',leaving,side);
                boarding.state.contact=c.cabBoarding?.(T,body);
                let frames=0;
                while(boarding.state){
                    const phase=boarding.state;
                    if(leaving){stand();boarding.blend(1/hz);}
                    else d.run(1/hz,{},boarding);
                    const u=leaving?1-phase.t:phase.t;
                    if(u<.36||u>.47)continue;
                    frames++;
                    const foot=d.joint('foot'+limb);
                    maxFoot=Math.max(maxFoot,foot.distanceTo(new T.Vector3(-side*x,y+sole,z)));
                    assert.ok(maxFoot<.005,kind+' стопа мимо ступеньки '+maxFoot);
                    const hand=d.hand(limb);
                    maxHand=Math.max(maxHand,Math.hypot(hand.x-rail.p.x,hand.z-rail.p.z));
                    assert.ok(maxHand<.005&&Math.abs(hand.y-rail.p.y)<rail.size.y/2,kind+' хват '+maxHand);
                }
                assert.ok(frames>=3);
            }
        }
        t.diagnostic(kind+' на ступени, стопа '+maxFoot.toFixed(4)+' м, ладонь '+maxHand.toFixed(4)+' м');
    }
});
