'use strict';

// Keep the GLB's cloth folds, seams, UVs and normals. Only change the
// uniform tint, leaving the shared face/eyes atlas untouched. Also used by
// the police crew (police-crew.js). mark: Mark's atlas, else Ilya's.
function staffShirt(THREE,body,mark,[r,g,b]){
    body.traverse(m=>{
        if(!m.isSkinnedMesh)return;
        const geo=m.geometry,{position,uv}=geo.attributes;
        if(!uv||uv.getX(0)<.5||uv.getY(0)>=.5)return;
        const color=new THREE.BufferAttribute(new Float32Array(position.count*3),3);
        for(let i=0;i<position.count;i++){
            // In Mark's atlas the trousers occupy the two central islands.
            // In Ilya's they are the entire bottom half of this tile.
            const u=uv.getX(i),shirt=mark?u<.68||u>.856:uv.getY(i)<.21;
            if(!shirt)color.setXYZ(i,1,1,1);
            else color.setXYZ(i,r,g,b);
        }
        geo.setAttribute('color',color);
        m.material=m.material.clone();
        m.material.vertexColors=true;
    });
}

// World-space points are used only for the gaze, hand and picking routines.
// Everything else lives in metres in the building (the editor can rotate it).
function createClinicStaff(THREE,{inside,plan,shared,details,mobile=false}){
    const {doctor,receptionist,exam,counter}=plan.clinic;
    const people=[],eye=new THREE.Vector3(),top=new THREE.Vector3(),bottom=new THREE.Vector3();
    let disposed=false;

    // Fixed workers do not need the unbounded skinned meshes used by the
    // travelling avatar. Cover a full wave, a forward lean and the bent knees.
    function uniform(actor,medical){
        const {body,joints,height}=actor;
        const scale=body.children[0].scale.x;
        body.traverse(m=>{
            if(!m.isSkinnedMesh)return;
            m.frustumCulled=true;
            m.boundingSphere=new THREE.Sphere(new THREE.Vector3(0,height*.5/scale,0),1.35/scale);
            if(!m.material.transparent)m.castShadow=m.receiveShadow=true;
        });
        staffShirt(THREE,body,medical,medical?[9,7,4.5]:[.1,.65,.61]);
        const bib=details.batch(),teal=0x126264;
        bib.box(teal,0,0,0,.102,.068,.009);
        bib.box(0xfffdf8,0,-.005,-.005,.094,.051,.003);
        bib.box(0xb7c4c9,0,.036,0,.025,.016,.012);
        for(const [w,h] of [[.026,.009],[.009,.026]])bib.box(0xb33131,.026,-.005,-.008,w,h,.002);
        for(const y of [0,-.01])bib.box(teal,-.016,y,-.008,.037,.004,.002);
        const badge=bib.finish(body);
        badge.matrixAutoUpdate=true;
        badge.position.set(-.105,medical?1.306:1.338,-.158);
        badge.rotation.y=.21;
        joints.chest.attach(badge);
    }

    // Each load owns a separate skeleton, atlas and geometry. A layout change
    // can retire a room while its GLBs are still in flight.
    function release(body){
        body.removeFromParent();
        const resources=new Set();
        body.traverse(m=>{
            if(!m.isMesh)return;
            resources.add(m.geometry);
            if(m.skeleton)resources.add(m.skeleton);
            for(const material of [].concat(m.material)){
                if(shared.has(material))continue;
                resources.add(material);
                for(const v of Object.values(material))if(v?.isTexture)resources.add(v);
            }
        });
        for(const resource of resources)resource.dispose();
    }
    async function load(model,height,position,target,station){
        let actor;
        try{
            actor=await loadForestActor('resident',height,model,null,{savedFace:false,portraitKey:'clinic-'+station});
            const {body}=actor;
            if(disposed){release(body);return;}
            const medical=station==='exam';
            body.name='clinic-'+station;
            uniform(actor,medical);
            const pose=medical?clinicExamPose(THREE,actor,details):null;
            // Халат и поза меняют вещи жителя: готовим их для видеокарты до показа.
            if(typeof globalThis.prepareForScreen==='function')await Promise.resolve(globalThis.prepareForScreen(body)).catch(()=>{});
            if(disposed){release(body);return;}
            body.position.set(position.x,0,position.z);
            const home=Math.atan2(position.x-target.x,position.z-target.z);
            body.rotation.y=home;
            inside.add(body);
            people.push({station,actor,home,pose,greeted:false,pause:0});
        }catch(error){
            if(actor)release(actor.body);
            if(!disposed)console.warn('Не удалось загрузить сотрудника больницы',error);
        }
    }
    if(typeof loadForestActor==='function'){
        load('mark',1.78,doctor,exam,'exam');
        load('ilya',1.72,receptionist,counter,'counter');
    }
    // Пациенты и обход врача (clinic-life.js).
    const patients=plan.clinic.seats&&typeof createClinicPatients==='function'?
        createClinicPatients(THREE,{inside,plan,details,mobile}):null;
    function update(dt,x,z,progress,kind,height=1.7,{busy=false,here=true}={}){
        const rounds=patients?.update(dt,{hold:busy,player:here?{x,z}:null});
        if(!people.length)return;
        inside.localToWorld(eye.set(x,height*.9,z));
        for(const worker of people){
            const {actor,pose}=worker,{body}=actor;
            let home=worker.home;
            // Врач на обходе: идёт к кушетке, слушает пациентов, возвращается.
            const round=pose&&rounds?rounds:null;
            if(round){
                body.position.set(round.x,0,round.z);
                home=round.yaw;
            }
            const walking=!!round?.walking;
            const dx=body.position.x-x,dz=body.position.z-z,d=Math.hypot(dx,dz);
            const checking=pose&&progress!=null&&kind!=='pet'&&d<1.3;
            const treating=round?.progress!=null&&!checking;
            const engage=here&&!walking&&!treating&&d<(pose?3.2:5.6)&&(!round||round.state==='desk');
            const delta=(engage?Math.atan2(dx,dz):home)-body.rotation.y;
            body.rotation.y+=Math.atan2(Math.sin(delta),Math.cos(delta))*(-Math.expm1(-dt*7));
            actor.life?.lookAt(engage?eye:null);
            worker.pause=Math.max(0,worker.pause-dt);
            if(!worker.greeted&&engage&&!worker.pause){
                worker.greeted=true;worker.pause=10;
                if(!pose)actor.gesture('wave');
                actor.react('smile');
            }
            if(d>(pose?5:7))worker.greeted=false;
            if(walking){
                actor.play('walk',24*round.speed/1.4,dt);
                pose(dt,null,d,height);
                continue;
            }
            actor.play('idle',24,dt,undefined,!!pose);
            if(!pose)continue;
            if(treating){
                // Лежащему слушают грудь на высоте кушетки, сидящему — как игроку.
                const p=round.patient,lying=p.kind==='bed';
                const gap=lying?.62:Math.hypot(body.position.x-p.x,body.position.z-p.z);
                pose(dt,round.progress,gap,lying?1.45:p.id===1?1.2:1.68);
            }else pose(dt,checking?progress:null,d,height);
        }
    }
    function pick(caster,limit=Infinity){
        if(!inside.visible)return;
        const ray=caster.ray;
        let hit=patients?.pick(caster,limit);
        if(hit)limit=hit.distance;
        for(const {station,actor} of people){
            if(!actor.body.visible)continue;
            const r=.28;
            actor.body.getWorldPosition(bottom);bottom.y+=r;
            actor.joints.head.getWorldPosition(top);top.y-=.1;
            const d2=ray.distanceSqToSegment(bottom,top,eye);
            if(d2>r*r)continue;
            const distance=Math.max(0,eye.distanceTo(ray.origin)-Math.sqrt(r*r-d2));
            if(distance<limit){
                limit=distance;
                hit={distance,station};
            }
        }
        return hit;
    }
    function dispose(){
        disposed=true;
        patients?.dispose();
        for(const {actor} of people)release(actor.body);
        people.length=0;
    }
    return {update,pick,dispose,patients};
}

// Hands take the chestpiece off the coat, listen and put it back. The same
// two-bone solver as the vehicle and garden keeps the feet on the tiles.
function clinicExamPose(THREE,actor,details){
    const {body,joints:j}=actor,hand=actor.grip.r;
    const vec=(...v)=>new THREE.Vector3(...v);
    const smooth=THREE.MathUtils.smoothstep;
    const chest=new THREE.Object3D();
    body.add(chest);j.chest.attach(chest);
    const steel=0xb3cbcd,blue=0x164751;
    const frame=details.batch(),end=details.batch();
    for(const s of [-1,1]){
        const curve=new THREE.CatmullRomCurve3([vec(.075*s,.24,.124),vec(.105*s,.231,.116),
            vec(.097*s,.126,.045),vec(.055*s,.034,.007),vec()]);
        const metal=new THREE.TubeGeometry(curve,14,.007,6);
        frame.add(metal,steel,0,0,0);metal.dispose();
        frame.can(blue,.076*s,.24,.124,.011,.026,.011,0,0,Math.PI/2);
    }
    frame.can(blue,0,.002,0,.016,.035,.016);
    end.can(steel,0,0,0,.011,.104,.011,0,Math.PI/2);
    end.can(blue,0,0,-.043,.028,.019,.028,0,Math.PI/2);
    end.can(steel,0,0,-.055,.036,.013,.036,0,Math.PI/2);
    end.can(blue,0,0,-.063,.032,.005,.032,0,Math.PI/2);
    const yoke=frame.finish(chest),bell=end.finish(chest);
    yoke.matrixAutoUpdate=bell.matrixAutoUpdate=true;
    bell.name='clinic-chestpiece';

    // A single reusable hose. Keep all rings in the same buffer and vary
    // the sag with the distance between the earpieces and the doctor's hand.
    const count=12,sides=6;
    const tube=details.batch(),shape=new THREE.CylinderGeometry(1,1,1,sides,count,true);
    tube.add(shape,blue,0,0,0);shape.dispose();
    const line=tube.finish(chest),attr=line.geometry.attributes;
    line.geometry.boundingSphere=new THREE.Sphere(vec(0,1.15,-.38),1.1);
    const right=vec(),normal=vec(),tangent=vec(),p=vec(),n=vec();
    const circle=Array.from({length:sides+1},(_,i)=>[Math.cos(i*2*Math.PI/sides),Math.sin(i*2*Math.PI/sides)]);
    function hose(){
        const a=yoke.position,b=bell.position,sag=Math.max(.028,.31-.38*a.distanceTo(b));
        for(let i=0,k=0;i<=count;i++){
            const t=i/count;
            p.lerpVectors(a,b,t);p.y-=4*t*(1-t)*sag;p.z-=.14*t*(1-t);
            tangent.subVectors(b,a);tangent.y-=4*(1-2*t)*sag;tangent.z-=.14*(1-2*t);tangent.normalize();
            right.set(1,0,0).addScaledVector(tangent,-tangent.x).normalize();
            normal.crossVectors(tangent,right);
            for(const [c,s] of circle){
                n.copy(right).multiplyScalar(c).addScaledVector(normal,s);
                attr.position.setXYZ(k,p.x+n.x*.009,p.y+n.y*.009,p.z+n.z*.009);
                attr.normal.setXYZ(k++,n.x,n.y,n.z);
            }
        }
        attr.position.needsUpdate=attr.normal.needsUpdate=true;
    }
    const footL=vec(),footR=vec(),axis=vec(),forward=vec(),pole=vec(),target=vec();
    const q=new THREE.Quaternion(),facing=new THREE.Quaternion();
    const world=v=>v.transformDirection(body.matrixWorld);
    let hold=0,extend=0,resting=false;
    function pose(dt,progress,d,height){
        const t=progress??0;
        if(resting&&(t<=.01||t>=.99))return;
        // Ease out on cancellation too, even when the last examination
        // frame was interrupted by a manual movement.
        hold=Math.max(hold-dt*5,smooth(t,.01,.21)*(1-smooth(t,.79,.99)));
        extend=Math.max(extend-dt*5,smooth(t,.21,.42)*(1-smooth(t,.58,.79)));
        resting=!hold&&!extend;
        yoke.position.set(0,1.236,-.188);
        bell.position.set(.106,1.07,-.145);
        bell.quaternion.identity();
        if(resting){
            hose();
            return;
        }
        if(extend>0){
            // The wrist must reach a small child without pulling the planted
            // feet forward. Lower the pelvis, then solve both legs to the
            // original foot positions in the current standing animation.
            const crouch=THREE.MathUtils.clamp(1.7-height,0,.62)*.68*extend;
            if(crouch){
                j.footl.getWorldPosition(footL);j.footr.getWorldPosition(footR);
                j.hips.getWorldPosition(target);target.y-=crouch;
                j.hips.position.copy(j.hips.parent.worldToLocal(target));
                fitLimb(j.thighl,j.shinl,j.footl,footL.sub(j.footl.getWorldPosition(p)),world(pole.set(-.36,0,-1)));
                fitLimb(j.thighr,j.shinr,j.footr,footR.sub(j.footr.getWorldPosition(p)),world(pole.set(.36,0,-1)));
            }
            world(axis.set(1,0,0)).applyQuaternion(j.spine.parent.getWorldQuaternion(q).invert());
            j.spine.quaternion.premultiply(q.setFromAxisAngle(axis,-.65*extend));
        }
        j.head.getWorldPosition(target);
        body.worldToLocal(target);target.y-=.192;target.z-=.124;
        yoke.position.lerp(chest.worldToLocal(body.localToWorld(target)),extend);
        // Account for the length of the head and the depth of the torso.
        target.set(.032,height*.731,-Math.min(d,1.02)+.065+.085*height);
        bell.position.lerp(chest.worldToLocal(body.localToWorld(target)),extend);
        chest.localToWorld(target.copy(bell.position));
        hand.reach(target,axis.set(0,1,0),world(forward.set(0,0,-1)),world(pole.set(.55,-1,0)),hold);
        hand.close(hold*.83,true);
        if(extend>0){
            // Keep the handle in the palm after the solver has applied its
            // reach limit. Align the membrane towards the patient independently
            // of the doctor's lean, in the moving frame of the chest bone.
            chest.worldToLocal(hand.point(bell.position));
            chest.getWorldQuaternion(q).invert().multiply(body.getWorldQuaternion(facing));
            bell.quaternion.slerp(q,extend);
        }
        hose();
    }
    pose(0,null,0,1.7);
    return pose;
}
