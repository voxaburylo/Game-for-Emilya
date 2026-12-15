'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {context,THREE}=require('../tools/actor-harness');
context.Image=class{set src(value){this.height=1;queueMicrotask(()=>this.onload());}};
for(const file of ['tools.js','object-acts.js','fishing-tackle.js']){
    vm.runInContext(fs.readFileSync(path.join(__dirname,'../walk',file),'utf8'),context,{filename:file});
}
const v=(...xyz)=>new THREE.Vector3(...xyz);
const placeGardenSpade=vm.runInContext('placeGardenSpade',context);
const models=['resident','lina','mark','ilya'];

for(const model of models){
    test('Лопата — обе ладони остаются на ручках, острие сохраняет траекторию — '+model,async()=>{
        for(const height of [1.5,1.76,1.95]){
            const a=await context.loadForestActor('resident',height,model);
            const tool=new THREE.Group();
            a.body.rotation.set(-.13,.95,.10,'YXZ');
            a.body.position.set(8,9,-20);
            let prevElbow;
            for(let i=0;i<=92;i++){
                const phase=i/100;
                a.play('dig',24,.025,phase);
                if(i<20)continue;
                placeGardenSpade(tool,a.joints);
                const blade=tool.localToWorld(v(0,1.04,0));
                context.poseGardenSpade(a,tool,phase);
                assert.ok(tool.localToWorld(v(0,1.04,0)).distanceTo(blade)<1e-6);
                if(i<27||i>85)continue;
                const l=tool.worldToLocal(a.grip.l.point(v()));
                const r=tool.worldToLocal(a.grip.r.point(v()));
                const head=tool.worldToLocal(a.joints.head.getWorldPosition(v()));
                assert.ok(l.distanceTo(v(0,-.449,0))<.001);
                assert.ok(Math.hypot(r.x,r.z)<.001&&r.y>=-.221&&r.y<.001);
                const elbow=a.joints.lowerarml.quaternion;
                if(prevElbow)assert.ok(prevElbow.angleTo(elbow)<.77,'Разворот локтя на фазе '+phase);
                prevElbow=elbow.clone();
                for(const s of ['l','r']){
                    const at=name=>a.joints[name+s].getWorldPosition(v());
                    const wrist=at('hand'),palm=at('middle1').sub(wrist);
                    const bend=wrist.sub(at('lowerarm')).angleTo(palm);
                    assert.ok(bend<1.26,'Сгиб '+s+' на фазе '+phase+' при росте '+height+' равен '+bend);
                }
                const edge=v(THREE.MathUtils.clamp(head.x,-.08,.08),-.449,0);
                assert.ok(head.distanceTo(edge)>.12);
            }
        }
    });
}
test('Книга, ручка лейки и катушка следуют за ладонями при смене поз',async()=>{
    const a=await context.loadForestActor('resident',1.76);
    const prop=new THREE.Group(),knob=new THREE.Object3D();
    prop.add(knob);
    const local=side=>prop.worldToLocal(a.grip[side].point(v()));
    for(let i=0;i<30;i++){
        a.body.rotation.y=i*.07;
        a.play('sit',24,.04);
        context.poseResidentProp(a,prop,'book',1);
        for(const side of ['r','l'])assert.ok(local(side).distanceTo(v(side==='r'?.076:-.076,-.04,0))<.001);
    }
    // The GLB is now mounted with its rear handle at the group origin.
    const can=new THREE.Group(),metal=new THREE.Object3D();
    can.add(metal);can.scale.setScalar(1.5);
    metal.position.set(0,-.082,.173);
    for(let i=0;i<=24;i++){
        a.play('idle',24,.04);
        context.poseResidentProp(a,can,'can',1,i/24);
        const hand=a.grip.r.point(v());
        assert.ok(metal.worldToLocal(hand).distanceTo(v(0,.082,-.173))<.001);
    }
    a.body.rotation.y=0;
    for(let i=0;i<50;i++){
        a.play('fish',24,.04);
        placeGardenSpade(prop,a.joints);
        prop.rotation.set(-.85+.13*Math.sin(i*.2),0,0);
        knob.position.set(-.068,.05*Math.cos(i*.2),-.11+.05*Math.sin(i*.2));
        const blend=Math.min(i/15,1);
        context.poseFishingGrip(a,prop,knob,blend);
        assert.ok(local('r').length()<.001);
        if(i>=15)assert.ok(local('l').distanceTo(knob.position)<.001);
    }
});
test('Большой палец напротив остальных, после отпускания не остаётся кулак',async()=>{
    const a=await context.loadForestActor('resident',1.76);
    const tool=new THREE.Group();
    a.play('idle',24,0,undefined,true);
    const before=Object.values(a.joints).map(j=>j.quaternion.clone());
    placeGardenSpade(tool,a.joints);
    a.grip.r.close();
    const p=name=>tool.worldToLocal(a.joints[name].getWorldPosition(v()));
    assert.ok(p('thumb3r').x>.017&&p('middle2r').x<-.013);
    assert.ok(p('middle3r').x>0&&p('middle3r').z<p('middle2r').z);
    a.play('idle',24,0,undefined,true);
    Object.values(a.joints).forEach((j,i)=>assert.ok(j.quaternion.equals(before[i]),j.name));
});

test('На замахе кисть ближе к линии предплечья, хват не смещается при повороте корпуса',async()=>{
    const a=await context.loadForestActor('resident',1.76);
    const axe=context.makeWoodAxe(),j=a.joints;
    const position=bone=>bone.getWorldPosition(v());
    for(const yaw of [0,1.2,-2.7]){
        a.body.rotation.set(.12,yaw,-.08,'YXZ');
        a.body.position.set(-14,2,9);
        for(let i=0;i<15;i++)a.play('chop',24,1/30,.55/3.6);
        context.poseWoodAxe(a,axe,.55);
        const wrist=position(j.handr);
        const forearm=wrist.clone().sub(position(j.lowerarmr));
        const palm=position(j.middle1r).sub(wrist);
        const angle=THREE.MathUtils.radToDeg(forearm.angleTo(palm));
        assert.ok(angle<67,'Угол кисти на замахе '+angle);
        assert.ok(j.middle2l.quaternion.angleTo(new THREE.Quaternion())<.35,'Свободная рука сжата');
        const axis=position(j.rodguider).sub(position(j.rodgripr)).normalize();
        assert.ok(axis.dot(v(0,1,0).applyQuaternion(axe.quaternion))>.9999);
        assert.ok(axe.position.distanceTo(position(j.rodgripr))<1e-5);
    }
});

test('Подмотка на настоящем rod.glb — центр кноба и ладонь за полный оборот',async()=>{
    const tackle=vm.runInContext('FishingTackle',context);
    const a=await context.loadForestActor('resident',1.50);
    const holder=new THREE.Group();
    a.body.position.set(18,5,13);
    a.body.rotation.y=.65;
    a.play('fish',24,1);
    for(const spec of Object.values(tackle.rods)){
        const rod=await tackle.models.rod(THREE,spec,tackle.reels.simple);
        const {knob,spin,real}=rod.userData;
        assert.ok(real,'Нужна модель с костями');
        // Независимо проверяем видимую крайнюю секцию ручки, даже если
        // сам ориентир кноба когда-нибудь снова окажется на ступице.
        const crank=rod.getObjectByName('rod03_rod06_0');
        rod.updateMatrixWorld(true);
        const pos=crank.geometry.attributes.position,section=new THREE.Box3();
        for(let i=0;i<pos.count;i++){
            const pt=v().fromBufferAttribute(pos,i).applyMatrix4(crank.matrixWorld);
            if(pt.x<-.016*spec.length)section.expandByPoint(pt);
        }
        assert.ok(!section.isEmpty());
        const centre=crank.worldToLocal(section.getCenter(v()));
        holder.clear();holder.add(rod);
        for(let i=0;i<48;i++){
            a.play('fish',24,1/30);
            placeGardenSpade(holder,a.joints);
            holder.rotation.set(-.68,.25,0,'YXZ');
            spin(1/48);
            context.poseFishingGrip(a,holder,knob,1);
            const contact=crank.localToWorld(centre.clone());
            assert.ok(a.grip.l.point(v()).distanceTo(contact)<.002,spec.name+' фаза '+i);
            assert.ok(a.grip.r.point(v()).distanceTo(holder.position)<.001);
        }
    }
});

test('Свободные кисти следуют за шагом и расслабляются при остановке',async()=>{
    for(const fps of [15,30,60]){
        const a=await context.loadForestActor('resident',1.76);
        const gait=context.createResidentGait(a,{support:()=>0,falling:false});
        const neutral=new THREE.Quaternion();
        for(const speed of [1.5,3.75,0]){
            const peak={l:0,r:0};
            for(let i=0;i<fps;i++){
                a.body.position.z-=speed/fps;
                gait.update(1/fps,speed);
                for(const side of ['r','l']){
                    const flex=a.joints['hand'+side].quaternion.angleTo(neutral);
                    assert.ok(flex<.12);
                    peak[side]=Math.max(peak[side],flex);
                }
            }
            for(const side of ['r','l']){
                const curl=a.joints['middle2'+side].quaternion.angleTo(neutral);
                if(speed){
                    assert.ok(peak[side]>.015);
                    assert.ok(curl>(speed===1.5?.05:.24));
                }else assert.ok(curl<.001);
            }
        }
    }
});

test('После рубки руки плавно переходят в стойку и ходьбу',async()=>{
    const a=await context.loadForestActor('resident',1.76);
    const gait=context.createResidentGait(a,{support:()=>0,falling:false});
    const axe=context.makeWoodAxe();
    const wrists=()=>[a.joints.handl,a.joints.handr].map(j=>j.getWorldPosition(v()));
    for(const speed of [0,1.5]){
        gait.reset();
        for(let i=90;i<108;i++){
            a.play('chop',24,1/30,i/108);
            context.poseWoodAxe(a,axe,i/30);
        }
        let prev=wrists();
        for(let i=0;i<20;i++){
            gait.update(1/30,speed);
            const next=wrists();
            const distance=Math.max(...next.map((p,k)=>p.distanceTo(prev[k])));
            assert.ok(distance<(i===0?.04:.11),'Скачок кисти '+distance+' на кадре '+i);
            prev=next;
        }
        assert.ok(a.joints.middle2r.quaternion.angleTo(new THREE.Quaternion())<.32);
    }
});
