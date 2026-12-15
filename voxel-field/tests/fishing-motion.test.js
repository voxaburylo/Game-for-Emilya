'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const {context:c,THREE:T}=require('../tools/actor-harness');
c.Image=class{set src(value){this.height=1;queueMicrotask(()=>this.onload());}};
for(const file of ['tools.js','fishing-tackle.js','fishing-game.js']){
    vm.runInContext(fs.readFileSync(require.resolve('../walk/'+file),'utf8'),c,{filename:file});
}
const tackle=vm.runInContext('FishingTackle',c);
const v=(...xyz)=>new T.Vector3(...xyz);

function bend(j,side){
    const point=name=>j[name+side].getWorldPosition(v());
    const wrist=point('hand');
    return wrist.clone().sub(point('lowerarm')).angleTo(point('middle1').sub(wrist));
}

test('Задняя ручка удочки держится без перегиба левого запястья',async()=>{
    const actor=await c.loadForestActor('resident',1.72,'mark');
    const holder=new T.Group(),mount=vm.runInContext('placeGardenSpade',c);
    for(const pitch of [.34,.62,1.3]){
        actor.play('fish',24,1);
        mount(holder,actor.joints);
        holder.rotation.x=pitch-Math.PI/2;
        c.poseFishingGrip(actor,holder,null,0);
        assert.ok(actor.grip.l.point(v()).distanceTo(holder.localToWorld(v(0,-.112,0)))<.001);
        const angle=bend(actor.joints,'l');
        assert.ok(angle<1.2,'left wrist flexion '+angle);
    }
});

for(const [model,hz,x] of [['mark',15,-6],['resident',30,0],['ilya',30,5],['lina',30,-4],['elina',60,5]]){
    test(model+' · заброс, вываживание и отпускание катушки при '+hz+' Гц',async()=>{
        const actor=await c.loadForestActor('resident',1.72,model);
        const holder=new T.Group(),stand=v(0,.62,.35),target=v(x,0,-7);
        const gear={rod:tackle.rods.carbon,reel:tackle.reels.simple};
        const rod=await tackle.models.rod(T,gear.rod,gear.reel);
        assert.ok(rod.userData.real);
        const api=rod.userData;
        holder.add(rod);
        actor.body.position.copy(stand);
        const pose=c.createAnglerPose(T,actor,holder,stand);
        const G={cast:{target},fish:{pos:target},floatPos:target,hook:target,tension:0,reelTurns:0};
        const pitch=()=>Math.asin(v(0,1,0).applyQuaternion(holder.quaternion).y);
        const trunk=()=>actor.joints.spine.getWorldQuaternion(new T.Quaternion());
        function frame(state,i,held=false){
            G.state=state;G.t=i/hz;
            if(held){G.reelTurns+=2.6/hz;api.spin(2.6/hz);}
            const flex=pose.update(1/hz,G,gear,held,api);
            api.bend(flex);
            assert.ok(actor.body.position.equals(stand));
            assert.ok(actor.grip.r.point(v()).distanceTo(holder.position)<.001);
            for(const side of ['l','r'])assert.ok(bend(actor.joints,side)<1.35,side+' wrist at '+state+' '+i);
            return flex;
        }
        frame('ready',0);
        const initial=pitch();
        for(let i=1;i<hz;i++)frame('ready',i);
        const ready=pitch();
        assert.ok(ready-initial>.2);
        let high=-Infinity,low=Infinity,wristHigh=0,wristLow=Infinity;
        for(let i=0;i<hz*.85;i++){
            frame('casting',i);
            if(G.t<.38){high=Math.max(high,pitch());wristHigh=Math.max(wristHigh,holder.position.y);}
            else{low=Math.min(low,pitch());wristLow=Math.min(wristLow,holder.position.y);}
        }
        assert.ok(high>ready+.5&&low<ready-.18,'lift before release, sweep forward afterwards');
        assert.ok(wristHigh-wristLow>.08,'cast with the arms');
        for(let i=0;i<hz;i++)frame('waiting',i);
        const rest=trunk(),base=pitch();
        G.tension=gear.rod.power*.8;
        for(let i=0;i<hz;i++)frame('fight',i);
        assert.ok(rest.angleTo(trunk())>.07&&pitch()>base+.15,'brace against tension');
        for(let i=0;i<hz;i++){
            assert.ok(frame('fight',i,true)>.85);
            assert.ok(actor.grip.l.point(v()).distanceTo(api.knob.getWorldPosition(v()))<.002);
        }
        // Dropping the line while the fish is pulling must leave the next
        // action free of arm, grip and torso offsets.
        actor.play('idle',24,1,0);
        const source=await c.loadForestActor('resident',1.72,model);
        source.play('idle',24,1,0);
        function comparePose(label){
            for(const key of ['spine','neck','upperarml','lowerarml','handl','middle2l',
                              'upperarmr','lowerarmr','handr','middle2r']){
                const q=actor.joints[key].quaternion.clone().normalize();
                assert.ok(q.angleTo(source.joints[key].quaternion.clone().normalize())<.001,key+' '+label);
            }
        }
        // Idle has independent breathing phases on both the grip and torso
        // layers. Remove those in the same order as the mixer before sampling.
        for(const a of [actor,source]){
            a.grip.restore();
            a.life.restore();
        }
        comparePose('held after release');

        // Regrip the moving reel, then let play() alone release both hands
        // when switching directly to the next two-handed activity.
        for(let i=0;i<hz;i++)frame('fight',i,true);
        assert.ok(actor.grip.l.point(v()).distanceTo(api.knob.getWorldPosition(v()))<.002);
        for(const a of [actor,source])a.play('dig',24,1,.47,true);
        comparePose('held after switching to the shovel');
    });
}
