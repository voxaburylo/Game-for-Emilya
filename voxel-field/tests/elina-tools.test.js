'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {context,THREE}=require('../tools/actor-harness');
const poses=require('../walk/models/tool-poses.json').elina;
context.Image=class{set src(value){this.height=1;queueMicrotask(()=>this.onload());}};
for(const file of ['person-look.js','earth.js','tools.js','object-acts.js','fishing-tackle.js']){
    vm.runInContext(fs.readFileSync(path.join(__dirname,'../walk',file),'utf8'),context,{filename:file});
}
const v=(...xyz)=>new THREE.Vector3(...xyz);
const place=vm.runInContext('placeGardenSpade',context);
const load=height=>context.loadForestActor('resident',1.76,'elina',height?{base:'elina',height}:null);
const adjusted=height=>context.gardenToolPoses(poses,'elina',{base:'elina',height});

test('Элина — точки захвата, посадки, соприкосновения с грунтом и выгрузки',()=>{
    assert.ok(poses,'Нет данных для gardenWork и restTool');
    for(const key of ['equipPickup','digPickup','digTouch','digImpact','digThrow','digDrop','plantRelease','plantCover']){
        for(const attr of ['origin','axis','right']){
            assert.equal(poses[key][attr].length,3);
            assert.ok(poses[key][attr].every(Number.isFinite));
        }
    }
    assert.ok(Math.abs(poses.digTouch.toe[1])<.02);
    assert.ok(poses.digImpact.toe[1]<-.14);
});

test('Элина — лезвие и обе ладони на уклоне при смене роста',async()=>{
    const tool=await context.loadGardenSpade();
    for(const height of [1.08,1.20,1.32]){
        const a=await load(height),p=adjusted(height),at=name=>a.joints[name].getWorldPosition(v());
        assert.equal(a.height,height);
        a.body.position.set(8,4,-10);
        a.body.rotation.set(.09,1.12,-.08,'YXZ');
        const normal=v(0,1,0).applyQuaternion(a.body.quaternion);
        const ground=(x,z)=>4-((x-8)*normal.x+(z+10)*normal.z)/normal.y;
        let prev;
        for(let i=0;i<=95;i++){
            const t=i/100;
            a.play('dig',24,.028,t);
            context.fitGardenContacts(a,{kind:'dig'},t,ground);
            if(i<20||i>=92)context.restTool(tool,a.body,i<20?p.digPickup:p.digDrop);
            context.poseGardenSpade(a,tool,t);
            const toe=tool.localToWorld(v(0,1.04,0));
            if(i===20||i===92)assert.ok(toe.distanceTo(prev)<.03,'Скачок лопаты');
            prev=toe;
            if(i<20||i>=92)continue;
            assert.ok(tool.worldToLocal(a.grip.l.point(v())).distanceTo(v(0,-.449,0))<.001);
            const lower=tool.worldToLocal(a.grip.r.point(v()));
            assert.ok(Math.hypot(lower.x,lower.z)<.001&&lower.y>=-.221&&lower.y<.001);
            for(const s of ['l','r']){
                const hand=at('hand'+s);
                assert.ok(hand.clone().sub(at('lowerarm'+s)).angleTo(at('middle1'+s).sub(hand))<1.26);
            }
            if(i===55){
                assert.ok(ground(toe.x,toe.z)-toe.y>.14,'Лезвие не дошло до глубины вскопки');
                assert.ok(a.body.worldToLocal(toe.clone()).distanceTo(v(...p.digImpact.toe))<.005);
            }
            if(i===75){
                const clod=a.body.worldToLocal(tool.localToWorld(v(0,.91,.035)));
                assert.ok(clod.distanceTo(v(...p.digThrow.bowl))<.005);
            }
        }
    }
});

test('Элина — выпускает семя над лункой, прикрывает грунт и берёт урожай',async()=>{
    const a=await load();
    a.body.position.set(3,1,-8);
    a.body.rotation.y=1.56;
    const {x,z}=a.body.localToWorld(v(...poses.plantRelease.origin));
    for(const kind of ['plant','harvest']){
        const surface=kind==='plant'?.91:1;
        for(let i=0;i<=100;i++){
            const t=i/100;
            a.play(kind,24,.027,t);
            context.fitGardenContacts(a,{kind,floor:1,surface,x,z},t,()=>surface);
            const seed=a.joints.seedr.getWorldPosition(v());
            if(i===(kind==='plant'?50:44)){
                assert.ok(seed.distanceTo(v(x,surface+(kind==='plant'?.065:.055),z))<.005);
            }
            if(kind==='plant'&&i>=55&&i<=81)assert.ok(seed.y>surface+.01);
        }
    }
});

test('Элина — при подъёме удилища кончик над землёй, затем левая рука на катушке',async()=>{
    const rod=context.fishingRod();
    for(const height of [1.08,1.2,1.32]){
        const a=await load(height),p=adjusted(height);
        a.body.position.set(5,2,-10);
        a.body.rotation.y=.67;
        for(const kind of ['equip','fish','reel']){
            for(let i=0;i<=50;i++){
                const t=i/50,equip=kind==='equip'?t:1;
                a.play(kind,24,.024,t);
                if(equip<.30)context.restTool(rod,a.body,p.equipPickup);
                else context.poseFishingRod(a,rod,equip);
                assert.ok(rod.localToWorld(v(0,1.72,0)).y>2);
                if(equip>=.30)assert.ok(a.grip.r.point(v()).distanceTo(rod.position)<.001);
                if(equip>=.65){
                    const crank=rod.localToWorld(v(.075,.10,.11));
                    assert.ok(a.grip.l.point(v()).distanceTo(crank)<.001);
                }
            }
        }
    }
});

test('Элина — подмотка с поворотом каждой игровой удочки за полный оборот',async()=>{
    const a=await load(),holder=new THREE.Group(),tackle=vm.runInContext('FishingTackle',context);
    a.play('fish',24,1);
    for(const spec of Object.values(tackle.rods)){
        const rod=await tackle.models.rod(THREE,spec,tackle.reels.simple);
        const {knob,spin,real}=rod.userData;
        assert.ok(real);
        holder.clear();holder.add(rod);
        for(let i=0;i<48;i++){
            const phase=i/48*2*Math.PI;
            a.play('fish',24,1/30);
            place(holder,a.joints);
            holder.rotation.set(-.9+.62*Math.cos(phase),.55*Math.sin(phase),0,'YXZ');
            spin(1/48);
            context.poseFishingGrip(a,holder,knob,1);
            assert.ok(a.grip.l.point(v()).distanceTo(knob.getWorldPosition(v()))<.002);
            assert.ok(a.grip.r.point(v()).distanceTo(holder.position)<.001);
        }
    }
});
