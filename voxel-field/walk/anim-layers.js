'use strict';
// «Живой» слой поверх клипов жителя: дыхание, перенос веса с ноги на ногу,
// взгляд на тех, кто рядом, случайные оглядывания и короткие эмоции телом.
// Кости поворачиваются в осях модели (Y вверх, Z вперёд, X вбок), а не в своих локальных осях.
// Миксер three.js не перезаписывает кость, если значение клипа не изменилось,
// поэтому перед каждым mixer.update() слой возвращает кости к последнему значению клипа (restore).
const AnimLayers=(()=>{
    const D=Math.PI/180;
    const AX=new THREE.Vector3(1,0,0),AY=new THREE.Vector3(0,1,0),AZ=new THREE.Vector3(0,0,1);
    const qa=new THREE.Quaternion(),qp=new THREE.Quaternion(),va=new THREE.Vector3(),vb=new THREE.Vector3();
    const damp=(v,t,rate,dt)=>v+(t-v)*(1-Math.exp(-rate*dt));
    const rnd=(a,b)=>a+Math.random()*(b-a);
    // Эмоции: насколько наклонить грудь (вперёд +) и голову (вниз +), сколько секунд.
    const EMOTES={
        happy:{chest:-5,head:-9,bounce:1,time:1.4},
        sad:{chest:9,head:16,time:4},
        tired:{chest:8,head:12,time:3.5},
        yawn:{chest:-7,head:-20,time:2.6},
        stretch:{chest:-11,head:-12,time:2.2},
    };
    let mode='auto',observer=null,wind=null;
    function environment(quality,eye,field){
        mode=quality;observer=eye;wind=field;
    }
    const smooth=THREE.MathUtils.smoothstep,clamp=THREE.MathUtils.clamp;
    // Относительные формы создаём один раз, до первой отрисовки. Не вызываем
    // updateMorphTargets: миксер, редактор и улыбка уже хранят ссылки на веса.
    function shape(mesh,name,write){
        const g=mesh.geometry,attr=g.attributes.position;
        if(g.morphAttributes.position&&!g.morphTargetsRelative)return null;
        const weights=mesh.morphTargetInfluences??=[],dict=mesh.morphTargetDictionary??={};
        if(dict[name]!==undefined)return {weights,i:dict[name]};
        const values=new THREE.BufferAttribute(new Float32Array(attr.count*3),3);
        values.name=name;
        for(let i=0;i<attr.count;i++)write(values,i,attr.getX(i),attr.getY(i),attr.getZ(i));
        g.morphTargetsRelative=true;
        const targets=g.morphAttributes.position??=[],i=targets.length;
        targets.push(values);dict[name]=i;weights[i]=0;
        return {weights,i};
    }
    // У взрослых нет суставов глаз и волос. Находим те же детали атласа,
    // что и при обработке поверхности лица, после подгонки внешности.
    function softParts(scene,model){
        let eyes,skin,lash,hair,skirt;
        scene.traverse(m=>{
            if(!m.isSkinnedMesh||!m.visible)return;
            if(m.name==='worn-skirt')skirt=m;
            const uv=m.geometry.attributes.uv;
            if(!uv||m.name.startsWith('worn-'))return;
            const x=uv.getX(0),y=uv.getY(0);
            if(x<.5&&y<.5)skin=m;
            else if(m.geometry.userData.irisTile)eyes=m;
            else if(x<.5&&y>=.5)hair=m;
            else if(x>.72&&x<.78&&y>.5&&y<.58)lash=m;
        });
        if(!skin||!eyes)return null;
        const p=eyes.geometry.attributes.position,box=new THREE.Box3();
        for(let i=0;i<p.count;i++)if(p.getX(i)>0)box.expandByPoint(va.fromBufferAttribute(p,i));
        if(box.isEmpty())return null;
        const c=box.getCenter(new THREE.Vector3()),radius=(box.max.y-box.min.y)*.5;
        // Вращение вокруг центра роговицы в пределах малых углов.
        const centreZ=box.max.z-radius;
        const yaw=shape(eyes,'GazeX',(a,i,x,y,z)=>a.setXYZ(i,z-centreZ,0,-(x-Math.sign(x)*c.x)));
        const pitch=shape(eyes,'GazeY',(a,i,x,y,z)=>a.setXYZ(i,0,z-centreZ,c.y-y));
        const seam=c.y-radius*(model==='mark'||model==='ilya'?.28:.15);
        const eyelids=[];
        for(const m of [skin,lash]){
            if(!m)continue;
            const lid=shape(m,'Blink',(a,i,x,y,z)=>{
                const dx=Math.abs(Math.abs(x)-c.x)/radius,dy=(y-seam)/radius;
                if(dx>1.2||Math.abs(dy)>1.14||z<centreZ+.25*radius)return;
                // Замыкаем два края века по дуге, не трогая переносицу и брови.
                const w=(1-smooth(dx,.72,1.17))*(1-smooth(Math.abs(dy),.59,1.10));
                a.setXYZ(i,0,(seam-y)*w,Math.max(0,box.max.z+.001-dx*dx*radius*.38-z)*w);
            });
            if(lid)eyelids.push(lid);
        }
        const loose=[];
        for(const m of [hair,skirt]){
            if(!m)continue;
            const g=m.geometry;
            if(!g.boundingBox)g.computeBoundingBox();
            const top=m===hair?c.y-.027:g.boundingBox.max.y;
            const span=top-g.boundingBox.min.y;
            if(span<.045)continue;
            // Неподвижные корни и пояс. Отклонение растёт к свободному концу.
            const max=Math.min(m===hair?.023:.033,span*.12);
            const across=shape(m,'BreezeX',(a,i,x,y)=>a.setX(i,max*smooth(top-y,0,span)));
            const back=shape(m,'BreezeZ',(a,i,x,y)=>a.setZ(i,max*smooth(top-y,0,span)));
            if(across&&back)loose.push({across,back});
        }
        let until=rnd(1.2,4.1);
        return (dt,x,y,quality,wear,side,back)=>{
            until-=dt;
            const age=-until,blink=smooth(age,0,.1)*(1-smooth(age,.13,.29));
            if(age>.29)until=rnd(2.5,6.1);
            for(const lid of eyelids)lid.weights[lid.i]=quality?blink:0;
            if(yaw)yaw.weights[yaw.i]=quality?x:0;
            if(pitch)pitch.weights[pitch.i]=quality?y:0;
            for(const part of loose){
                part.across.weights[part.across.i]=side*wear;
                part.back.weights[part.back.i]=back*wear;
            }
        };
    }
    function attach(scene,joints,model,expression){
        const names=['hips','spine','chest','neck','head','thighl','thighr'];
        if(!names.every(n=>joints[n]))return null;
        for(const n of ['curll','curlr','skirt','veil','eyel','eyer','upperarmr','lowerarmr','handr']){
            if(joints[n])names.push(n);
        }
        const parts=joints.eyel?null:softParts(scene,model);
        const bones=names.map(n=>joints[n]),saved=bones.map(b=>b.quaternion.clone());
        let t=Math.random()*20,target=null,lookYaw=0,lookPitch=0,lookW=0;
        let glance=null,nextGlance=rnd(2,6),emote=null,mood=0;
        let moodGoal=0;
        const frame=new THREE.Quaternion();
        // Повернуть кость на угол вокруг оси модели.
        function turn(bone,axis,angle){
            if(Math.abs(angle)<1e-5)return;
            va.copy(axis).applyQuaternion(frame).applyQuaternion(bone.parent.getWorldQuaternion(qp).invert());
            bone.quaternion.premultiply(qa.setFromAxisAngle(va,angle));
        }
        const J=n=>joints[n];
        // При повороте локоны, подол и фата догоняют корпус с запаздыванием.
        // Считать в осях персонажа, чтобы порыв не разворачивался вместе с ним.
        const position=new THREE.Vector3(),last=new THREE.Vector3();
        let heading,airX=0,airZ=0,gust=0,side=0,back=0,trail=0,eyeX=0,eyeY=0;
        function follow(dt,detail,calm,x,y){
            if(!detail){
                if(parts)parts(dt,0,0,false,0,0,0);
                heading=undefined;gust=0;return;
            }
            va.set(0,0,-1).applyQuaternion(frame);
            const yaw=Math.atan2(va.x,va.z);
            const spin=heading===undefined||!dt?0:Math.atan2(Math.sin(yaw-heading),Math.cos(yaw-heading))/dt;
            const speed=heading===undefined||!dt?0:Math.hypot(position.x-last.x,position.z-last.z)/dt;
            last.copy(position);heading=yaw;
            if(!wind)airX=airZ=0;
            else if((gust-=dt)<=0){
                const sample=wind.at(position.x,position.z);
                airX=sample.x;airZ=sample.z;
                gust=mode==='ultra'?.04:mode==='eco'?.24:.12;
            }
            const wear=calm*(mode==='eco'?.35:1);
            const nextX=(airX*va.z-airZ*va.x)*.87+spin*.10;
            const nextZ=-(airX*va.x+airZ*va.z)*.62-Math.min(4,speed)*.17;
            side=damp(side,clamp(nextX,-1,1),8,dt);back=damp(back,clamp(nextZ,-1,1),7,dt);
            trail=damp(trail,side,5,dt);
            // Зрачки начинают движение раньше головы, затем возвращаются к центру.
            eyeX=damp(eyeX,clamp(x-lookYaw*lookW,-.16,.16)*calm,19,dt);
            eyeY=damp(eyeY,clamp(y-lookPitch*lookW,-.105,.105)*calm,19,dt);
            if(parts)parts(dt,eyeX,eyeY,detail,wear,side,back);
            if(joints.eyel){
                for(const eye of [joints.eyel,joints.eyer]){
                    turn(eye,AY,eyeX);turn(eye,AX,-eyeY);
                }
            }
            if(wear&&joints.curll){
                turn(joints.curll,AZ,side*wear*.14);turn(joints.curlr,AZ,(side*.8+trail*.2)*wear*.14);
                turn(joints.curll,AX,-back*wear*.08);turn(joints.curlr,AX,-back*wear*.08);
                turn(joints.veil,AZ,trail*wear*.14);turn(joints.veil,AX,-back*wear*.06);
                // Небольшое закручивание вокруг пояса сохраняет просвет над туфлями.
                turn(joints.skirt,AY,(side-trail)*wear*.068);
            }
        }
        // Только после долгого бездействия, без запуска нового клипа: поправить
        // прядь у виска или ворот. Локоть идёт наружу, кисть следует предплечью.
        let wait=rnd(7,13),fidget=0,hair=true,release=1;
        const destination=new THREE.Vector3(),offset=new THREE.Vector3(),pole=new THREE.Vector3(),wrist=new THREE.Quaternion();
        const startUpper=new THREE.Quaternion(),startLower=new THREE.Quaternion();
        function idleHand(dt,still,action){
            if(action!=='idle'&&action!=='walk'&&action!=='run'){
                fidget=0;release=1;wait=Math.max(wait,5);return;
            }
            if(!joints.middle2r||typeof fitLimb!=='function')return;
            const busy=target||emote||still<.995||action!=='idle';
            if(busy||release<1){
                wait=Math.max(wait,5);
                if(!fidget)return;
                release=Math.max(0,release-dt/.32);
            }else if(!fidget&&(wait-=dt)>0)return;
            if(release===1)fidget+=dt;
            if(fidget>=2.8||!release){wait=rnd(9,20);fidget=0;release=1;hair=!hair;return;}
            const w=smooth(fidget,0,1.14)*(1-smooth(fidget,1.62,2.80))*smooth(release,0,1);
            const {handr,upperarmr,lowerarmr,head,neck}=joints;
            const extent=upperarmr.getWorldPosition(va).distanceTo(lowerarmr.getWorldPosition(vb))*2;
            const stroke=smooth(fidget,.98,1.64);
            destination.set(hair?-.25:-.16,hair?-.08-.06*stroke:-.18,hair?.08:.25);
            destination.applyQuaternion(frame).multiplyScalar(extent).add((hair?head:neck).getWorldPosition(va));
            offset.subVectors(destination,handr.getWorldPosition(vb)).multiplyScalar(w);
            // Выносим запястье вперёд по дуге, обходя плечо и одежду.
            offset.addScaledVector(va.set(-.13,0,.22).applyQuaternion(frame),Math.sin(Math.PI*w)*extent);
            pole.set(-.72,-1,.55).applyQuaternion(frame);
            startUpper.copy(upperarmr.quaternion);startLower.copy(lowerarmr.quaternion);
            wrist.copy(handr.quaternion);
            fitLimb(upperarmr,lowerarmr,handr,offset,pole);
            const ease=1-smooth(w,0,.25);
            upperarmr.quaternion.slerp(startUpper,ease);
            lowerarmr.quaternion.slerp(startLower,ease);
            handr.quaternion.copy(wrist);
            // Пальцы скользят вдоль виска или воротника, не сквозь щёку.
            const hand=handr.getWorldPosition(va);
            const dir=joints.middle2r.getWorldPosition(vb).sub(hand).normalize();
            pole.set(hair?.19:.72,hair?1:.57,hair?-.21:0).normalize().applyQuaternion(frame);
            const angle=dir.angleTo(pole);
            if(angle>1e-4){
                const axis=va.crossVectors(dir,pole);
                if(axis.lengthSq()>1e-9){
                    axis.normalize().applyQuaternion(lowerarmr.getWorldQuaternion(qp).invert());
                    handr.quaternion.premultiply(qa.setFromAxisAngle(axis,Math.min(angle,1.02)*smooth(w,.25,.98)));
                }
            }
        }

        return {
            restore(){bones.forEach((b,i)=>b.quaternion.copy(saved[i]));},
            lookAt(point){target=point?(target||new THREE.Vector3()).copy(point):null;},
            emote(kind){
                const e=EMOTES[kind];if(e)emote={...e,age:0};
                if(kind==='happy'||kind==='sad'||kind==='yawn')expression?.react(kind==='happy'?'smile':kind==='sad'?'sad':'open');
            },
            // -1 грустный/усталый .. 0 обычный .. +1 бодрый
            set mood(v){moodGoal=Math.max(-1,Math.min(1,v||0));},
            // still: вес стойки (0..1), moving: вес ходьбы/бега (0..1)
            apply(dt,still,moving,action=moving?'walk':'idle'){
                bones.forEach((b,i)=>saved[i].copy(b.quaternion));
                t+=dt;
                const calm=still+moving;
                (scene.parent||scene).getWorldPosition(position);
                const radius=mode==='ultra'?25:mode==='high'?18:mode==='eco'?6:12;
                const detail=!observer||position.distanceToSquared(observer)<radius*radius;
                if(detail)scene.getWorldQuaternion(frame);
                mood=damp(mood,moodGoal,2.8,dt);
                if(calm<.02||!detail){
                    follow(dt,detail,0,0,0);
                    fidget=0;release=1;wait=Math.max(wait,5);
                    eyeX=eyeY=lookYaw=lookPitch=lookW=0;
                    if(emote&&(emote.age+=dt)>=emote.time)emote=null;
                    return;
                }
                // Дыхание: в покое медленно и глубже, при ходьбе почти незаметно.
                const breath=Math.sin(t*2*Math.PI/4.2+.13*Math.sin(t*.83));
                turn(J('chest'),AX,-breath*1.3*D*still);
                turn(J('spine'),AX,-breath*.5*D*still);
                turn(J('neck'),AX,breath*.9*D*still);
                // Перенос веса: таз качается, бёдра в обратную сторону, чтобы стопы оставались на земле.
                const sway=Math.sin(t*2*Math.PI/8.5)+.35*Math.sin(t*2*Math.PI/3.1+1.3);
                const roll=sway*1.5*D*still;
                turn(J('hips'),AZ,roll);
                turn(J('thighl'),AZ,-roll);turn(J('thighr'),AZ,-roll);
                turn(J('spine'),AZ,-roll*.6);turn(J('chest'),AZ,-roll*.35);
                // Настроение в осанке: грустный сутулится, бодрый держит грудь выше.
                if(mood){turn(J('chest'),AX,-mood*4*D*calm);turn(J('neck'),AX,-mood*5*D*calm);}
                // Куда смотреть: цель рядом, иначе иногда оглядывается сам.
                let yaw=0,pitch=0,w=0;
                if(target){
                    const head=J('head');
                    head.getWorldPosition(va);
                    scene.worldToLocal(vb.copy(target));scene.worldToLocal(va);
                    vb.sub(va);
                    const y=Math.atan2(vb.x,vb.z),p=Math.atan2(vb.y,Math.hypot(vb.x,vb.z));
                    if(Math.abs(y)<105*D){yaw=Math.max(-70*D,Math.min(70*D,y));pitch=Math.max(-25*D,Math.min(30*D,p));w=still+moving*.6;}
                }
                if(!w){
                    nextGlance-=dt*still;
                    if(!glance&&nextGlance<=0){glance={yaw:rnd(-45,45)*D,pitch:rnd(-12,4)*D,left:rnd(1.1,2.6)};}
                    if(glance){
                        glance.left-=dt;yaw=glance.yaw;pitch=glance.pitch;w=still;
                        if(glance.left<=0){glance=null;nextGlance=rnd(3.5,9);}
                    }
                }
                lookW=damp(lookW,w,4,dt);
                lookYaw=damp(lookYaw,yaw,5,dt);lookPitch=damp(lookPitch,pitch,5,dt);
                follow(dt,detail,calm,yaw*w,pitch*w);
                if(lookW>.01){
                    turn(J('neck'),AY,lookYaw*.4*lookW);turn(J('head'),AY,lookYaw*.6*lookW);
                    turn(J('neck'),AX,-lookPitch*.35*lookW);turn(J('head'),AX,-lookPitch*.65*lookW);
                    // Сильный поворот головы чуть доворачивает и грудь.
                    turn(J('chest'),AY,lookYaw*.15*lookW);
                }
                idleHand(dt,still,action);
                // Эмоция телом: плавно наклониться и вернуться.
                if(emote){
                    emote.age+=dt;
                    const k=emote.age/emote.time;
                    if(k>=1)emote=null;
                    else{
                        const s=calm*Math.sin(Math.PI*k)**2;
                        turn(J('chest'),AX,emote.chest*D*s);turn(J('neck'),AX,emote.head*.4*D*s);turn(J('head'),AX,emote.head*.6*D*s);
                        if(emote.bounce)turn(J('hips'),AX,Math.sin(emote.age*14)*1.2*D*s);
                    }
                }
            }
        };
    }
    // Главный житель игрока: сюда walk.js кладёт его слой, чтобы другие модули звали эмоции.
    let hero=null;
    return {attach,environment,
        set hero(l){hero=l;},get hero(){return hero;},
        // Сначала настоящее движение (если есть клип), иначе лёгкий наклон корпуса.
        emote(kind){if(!hero)return;if(!(hero.gesture&&hero.gesture(kind)))hero.emote(kind);}};
})();
