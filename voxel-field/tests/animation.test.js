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
