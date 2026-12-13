'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {context,THREE}=require('../tools/actor-harness');
const flat=()=>0;
const pos=bone=>bone.getWorldPosition(new THREE.Vector3());
function checkFrame(actor){
    for(const bone of Object.values(actor.joints)){
        assert.ok(Math.abs(bone.quaternion.length()-1)<.0001,bone.name);
        assert.ok(Number.isFinite(bone.position.lengthSq()),bone.name);
    }
}
for(const model of ['resident','lina','ilya','mark']){
    test('Постановка стоп, высота шага и остановка — '+model,async()=>{
        const actor=await context.loadForestActor('resident',1.76,model);
        const {body,joints:j}=actor;
        actor.locomote(0,flat);
        const feet=[j.footl,j.footr];
        const rest=feet.map(pos);
        for(const [speed,hz] of [[1.55,60],[3.8,60],[1.55,15],[3.8,15]]){
            const planted=[0,0],peak=[0,0],dt=1/hz;
            let previous=feet.map(pos),minY=Infinity,maxY=-Infinity;
            for(let i=0;i<3*hz;i++){
                body.position.z-=speed*dt;
                actor.locomote(dt,flat);
                const current=feet.map(pos);
                if(i>=hz){
                    const head=pos(j.head);
                    minY=Math.min(minY,head.y);
                    maxY=Math.max(maxY,head.y);
                    current.forEach((p,k)=>{
                        const lift=p.y-rest[k].y;
                        peak[k]=Math.max(peak[k],lift);
                        assert.ok(lift>-.008,'стопа под полом');
                        if(Math.abs(lift)<.003&&Math.hypot(p.x-previous[k].x,p.z-previous[k].z)<.003)planted[k]++;
                    });
                }
                previous=current;
            }
            assert.ok(maxY-minY<.09,'резкие скачки головы');
            assert.ok(peak.every(h=>h>(speed>2?.15:.065)),'нет переноса стопы');
            assert.ok(planted.every(n=>n>=.1*hz),'опорная стопа скользит');
            for(let i=0;i<hz;i++)actor.locomote(dt,flat);
            feet.forEach((foot,k)=>{
                const atRest=pos(foot).sub(body.position);
                assert.ok(atRest.distanceTo(rest[k])<.005,'нога не вернулась в стойку');
            });
            checkFrame(actor);
        }
    });
}
test('Склон, быстрый разворот, падение и смена действия не накапливают повороты костей',async()=>{
    const a=await context.loadForestActor('resident',1.76,'resident');
    const {joints:j,body:b}=a;
    const slope=(x,z)=>.25*x+.12*z;
    const rest=pos(j.footr).y;
    const original=j.middle2l.quaternion.clone();
    for(let i=0;i<30;i++)a.locomote(.05,slope);
    for(const foot of [j.footl,j.footr]){
        const p=pos(foot);
        assert.ok(Math.abs(p.y-slope(p.x,p.z)-rest)<.008,'неверная опора на склоне');
    }
    assert.ok(original.angleTo(j.middle2l.quaternion)>.07);
    for(let i=0;i<64;i++){
        b.rotation.y+=.24;
        b.translateZ(-.1);
        b.position.y=slope(b.position.x,b.position.z)+(i>45?.4:0);
        a.locomote(.05,slope,i>45);
        checkFrame(a);
    }
    b.position.set(40,0,40);
    a.locomote(.1,flat);
    assert.ok(Math.abs(pos(j.footr).y-rest)<.008);
    for(let i=0;i<24;i++)a.play('dig',24,1/24,i/24);
    for(let i=0;i<12;i++)a.play('sit',24,.05,undefined,true);
    assert.ok(original.angleTo(j.middle2l.quaternion)<.001,'кисть не вернулась к позе клипа');
    checkFrame(a);
});

for(const id of ['resident','lina','ilya','mark']){
    test('Сетка лица, переходы детализации и привязка к скелету — '+id,async()=>{
        const {scene}=await new THREE.GLTFLoader().loadAsync('models/'+id+'.glb');
        let skin;
        scene.traverse(m=>{
            const uv=m.geometry?.attributes.uv;
            if(m.isSkinnedMesh&&uv?.getX(0)<.5&&uv.getY(0)<.5)skin=m;
        });
        const geo=skin.geometry, {position:p,normal,skinWeight,skinIndex}=geo.attributes;
        const base=p.count,indices=geo.index.count,old=p.array.slice();
        // The same displacement should be preserved on every new vertex.
        const shape=new THREE.BufferAttribute(new Float32Array(base*3).fill(.01),3);
        shape.name='smile';geo.morphAttributes.position=[shape];geo.morphTargetsRelative=true;
        skin.updateMorphTargets();
        context.refineResident(scene);
        assert.ok(p.count>base&&p.count<base*1.3);
        assert.equal(geo.drawRange.count,indices);
        assert.equal(shape.count,p.count);
        assert.equal(shape.name,'smile');
        for(let i=base;i<p.count;i++){
            assert.ok(Math.abs(shape.getX(i)-.01)<1e-6);
            assert.ok(Number.isFinite(p.getX(i)+p.getY(i)+p.getZ(i)));
            assert.ok(Math.abs(new THREE.Vector3().fromBufferAttribute(normal,i).length()-1)<1e-5);
            let weight=0;
            for(let j=0;j<4;j++){
                weight+=skinWeight.array[i*4+j];
                assert.ok(skinIndex.array[i*4+j]<skin.skeleton.bones.length);
            }
            assert.ok(Math.abs(weight-1)<.001);
        }
        // Refitting a face must not alter the hands, shoes or other body vertices.
        for(let i=0;i<base;i++)if(old[3*i+1]<1.2){
            for(let j=0;j<3;j++)assert.equal(p.array[3*i+j],old[3*i+j]);
        }
        scene.updateMatrixWorld(true);
        const head=skin.skeleton.bones.find(b=>b.name==='head'),focus=pos(head);
        const camera=new THREE.PerspectiveCamera(52,1,.1,100);
        function renderAt(distance){
            camera.position.copy(focus);camera.position.z+=distance;
            camera.lookAt(focus);camera.updateMatrixWorld();
            skin.onBeforeRender({domElement:{height:720}},scene,camera);
            const {start,count}=geo.drawRange;
            assert.ok(start+count<=geo.index.count);
            assert.equal(count%3,0);
            return count;
        }
        assert.equal(renderAt(11.5),indices);
        assert.ok(renderAt(1.2)>indices);
        skin.onBeforeShadow();
        assert.equal(geo.drawRange.count,indices);
        assert.ok(renderAt(1.2)>indices);
        assert.equal(renderAt(11.5),indices);
        for(let i=0;i<indices;i++)assert.ok(geo.index.array[i]<base);
        for(const i of geo.index.array)assert.ok(i<p.count);
    });
}

test('При приземлении стопы касаются пола сразу, таз опускается и возвращается в стойку',async()=>{
    const vm=require('node:vm'),fs=require('node:fs');
    const physics={};
    vm.runInNewContext(fs.readFileSync(require.resolve('../walk/physics.js'),'utf8'),physics);
    for(const model of ['resident','lina','ilya','mark'])for(const hz of [15,30,60]){
        const actor=await context.loadForestActor('resident',1.76,model);
        const {body,joints:j}=actor,p=body.position;
        const sim=physics.createBodyPhysics({floor:x=>x<0?1:0,steps:()=>[]});
        p.x=-.5;sim.update(p,0);actor.locomote(0,sim.support);
        const rest=pos(j.hips).y-1,feet=[j.footl,j.footr],base=feet.map(f=>pos(f).y-1);
        p.x=.5;
        let lowest=rest;
        for(let i=0;i<hz;i++){
            sim.update(p,1/hz);
            actor.locomote(1/hz,sim.support,sim.falling,sim.compression);
            if(sim.falling)continue;
            feet.forEach((f,k)=>assert.ok(Math.abs(pos(f).y-base[k])<.005,'Отрыв стопы '+(pos(f).y-base[k])+' при '+hz+' Гц'));
            lowest=Math.min(lowest,pos(j.hips).y);
        }
        assert.ok(rest-lowest>.09&&rest-lowest<.17);
        assert.ok(Math.abs(pos(j.hips).y-rest)<.005);
    }
});

for(const model of ['resident','lina','ilya','mark']){
    test('Перенос веса на опорную ногу и синхронность шага при 15–60 Гц — '+model,async()=>{
        let reference;
        for(const hz of [60,30,15]){
            const actor=await context.loadForestActor('resident',1.76,model);
            const {body,joints:j}=actor;
            actor.locomote(0,flat);
            const frames=[],shift=[0,0],count=[0,0];
            for(let i=1;i<=3*hz;i++){
                body.position.z-=1.55/hz;
                actor.locomote(1/hz,flat);
                if(i<=hz||i%(hz/15))continue;
                const feet=[pos(j.footl),pos(j.footr)];
                frames.push(feet);
                if(Math.abs(feet[0].y-feet[1].y)<.06)continue;
                const k=feet[0].y<feet[1].y?0:1;
                shift[k]+=pos(j.hips).x*Math.sign(feet[k].x);
                count[k]++;
                assert.ok(Math.abs(pos(j.head).x)<.035,'Сильное раскачивание головы');
            }
            if(reference)frames.forEach((feet,i)=>feet.forEach((foot,k)=>{
                assert.ok(foot.distanceTo(reference[i][k])<.012,'Положение стопы зависит от частоты кадров');
            }));
            else reference=frames;
            shift.forEach((sum,k)=>assert.ok(sum/count[k]>.017&&sum/count[k]<.035,
                'Смещение таза к опорной ноге '+sum/count[k]));
        }
    });
}

for(const model of ['resident','lina','ilya','mark']){
    test('Развороты на месте с опорой и возвратом в стойку — '+model,async()=>{
        for(const hz of [15,30,60]){
            const a=await context.loadForestActor('resident',1.76,model);
            const feet=[a.joints.footl,a.joints.footr];
            a.locomote(0,flat);
            const rest=feet.map(pos);
            for(const degrees of [45,-90,135,-180]){
                const frames=Math.ceil(Math.abs(degrees)/360*hz);
                const peak=[0,0];
                let previous=feet.map(pos);
                for(let i=0;i<frames+hz;i++){
                    if(i<frames)a.body.rotation.y+=degrees*Math.PI/(180*frames);
                    a.locomote(1/hz,flat);
                    const current=feet.map(pos);
                    current.forEach((p,k)=>peak[k]=Math.max(peak[k],p.y-rest[k].y));
                    assert.ok(current.some((p,k)=>Math.abs(p.y-rest[k].y)<.006&&
                        p.distanceTo(previous[k])<.006),'Потеря опоры '+degrees+'° '+hz+' Гц '+i);
                    previous=current;
                }
                assert.ok(peak.every(h=>h>.035&&h<.075),'Перенос стоп '+peak);
                feet.forEach((foot,k)=>assert.ok(pos(foot).distanceTo(rest[k].clone().applyQuaternion(a.body.quaternion))<.005));
            }
        }
    });
    test('Бег с отталкиванием, полётом и встречным движением рук — '+model,async()=>{
        for(const hz of [15,30,60]){
            const a=await context.loadForestActor('resident',1.76,model);
            const j=a.joints;
            a.locomote(0,flat);
            const floor=pos(j.footl).y;
            let flight=0,opposite=0,reach=0;
            for(let i=0;i<2*hz;i++){
                a.body.position.z-=4.85/hz;
                a.locomote(1/hz,flat);
                if(i<hz)continue;
                const l=pos(j.footl),r=pos(j.footr);
                const swing=pos(j.handl).z-pos(j.handr).z;
                reach=Math.max(reach,Math.abs(swing));
                if(swing*(l.z-r.z)<0)opposite++;
                if(Math.min(l.y,r.y)>floor+.012)flight++;
                assert.ok(Math.min(l.y,r.y)>floor-.008);
            }
            assert.ok(flight>0&&flight<hz*.65);
            assert.ok(opposite>hz*.65&&reach>.31,'Размах рук '+reach);
        }
    });
}

const terrainPhysics={};
require('node:vm').runInNewContext(require('node:fs').readFileSync(require.resolve('../walk/physics.js'),'utf8'),terrainPhysics);
const climbPose=require('node:vm').runInContext('fitClimbContacts',context);
for(const model of ['resident','lina','ilya','mark']){
    test('Лестница в обе стороны и опора на краю — '+model,async()=>{
        for(const hz of [15,30,60]){
            const a=await context.loadForestActor('resident',1.76,model);
            const p=a.body.position,j=a.joints;
            const step={x:0,z:0,y:0,sy:1,size:{x:1.2,z:1.2}};
            const sim=terrainPhysics.createBodyPhysics({floor:(x,z)=>z>.6?1:0,steps:()=>[step]});
            a.locomote(0,flat);
            const ankle=pos(j.footl).y;
            for(const dir of [-1,1]){
                sim.reset();
                a.body.rotation.y=dir===1?Math.PI:0;
                a.play('idle',24,0);
                for(let i=0;i<3*hz;i++){
                    p.z=dir*(i/hz*.8-1.2);
                    sim.update(p,1/hz);
                    assert.ok(!sim.falling);
                    a.locomote(1/hz,sim.support);
                    for(const foot of [j.footl,j.footr]){
                        const at=pos(foot);
                        assert.ok(at.y>=sim.support(at.x,at.z)+ankle-.008,'Стопа ниже ступени '+hz+' Гц '+i);
                    }
                }
            }
            const edge=terrainPhysics.createBodyPhysics({floor:(x,z)=>z>0?1.2:0,steps:()=>[]});
            p.z=-.05;edge.update(p,0);edge.startClimb(p,0,.3);
            let best=Infinity;
            for(let i=0;i<hz&&edge.climbing;i++){
                edge.update(p,1/hz);
                if(!edge.climbing)break;
                a.play('idle',24,1/hz,undefined,true);
                climbPose(a,edge.climb);
                best=Math.min(best,pos(j.handl).distanceTo(new THREE.Vector3(.21,1.245,.3)));
                checkFrame(a);
            }
            assert.ok(best<.1,'Кисть не достала до края '+best);
            assert.equal(p.y,1.2);
        }
    });
}

test('Обе стопы наклоняются поперёк склона и выравниваются на земле',async()=>{
    const a=await context.loadForestActor('resident',1.76,'resident');
    const feet=[a.joints.footl,a.joints.footr];
    const rotation=foot=>foot.getWorldQuaternion(new THREE.Quaternion());
    a.locomote(0,flat);
    const rest=feet.map(rotation);
    for(const hz of [15,30,60])for(const grade of [-.22,.22,0]){
        for(let i=0;i<hz;i++)a.locomote(1/hz,x=>grade*x);
        feet.forEach((foot,k)=>{
            const delta=rotation(foot).multiply(rest[k].clone().invert());
            const normal=new THREE.Vector3(0,1,0).applyQuaternion(delta);
            assert.ok(normal.distanceTo(new THREE.Vector3(-grade,1,0).normalize())<.005);
        });
    }
});
