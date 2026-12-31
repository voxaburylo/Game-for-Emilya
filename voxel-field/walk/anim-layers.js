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
        // Очень хочет в туалет: переминается с ноги на ногу.
        hurry:{chest:5,head:4,bounce:1,time:1.3},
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
        // Номер берём из словаря: Person.freeze убирает лишние формы и сдвигает остальные.
        const handle={weights,get i(){return dict[name];}};
        if(dict[name]!==undefined)return handle;
        const values=new THREE.BufferAttribute(new Float32Array(attr.count*3),3);
        values.name=name;
        for(let i=0;i<attr.count;i++)write(values,i,attr.getX(i),attr.getY(i),attr.getZ(i));
        g.morphTargetsRelative=true;
        const targets=g.morphAttributes.position??=[],i=targets.length;
        targets.push(values);dict[name]=i;weights[i]=0;
        return handle;
    }
    // У взрослых нет суставов глаз и волос. Находим те же детали атласа,
    // что и при обработке поверхности лица, после подгонки внешности.
    function softParts(scene,expression,isAsleep){
        let eyes,skin,lash,hair,skirt;
        scene.traverse(m=>{
            if(!m.isSkinnedMesh||!m.visible)return;
            if(m.name==='worn-skirt')skirt=m;
            const uv=m.geometry.attributes.uv;
            if(!uv||m.name.startsWith('worn-'))return;
            const x=uv.getX(0),y=uv.getY(0);
            if(m.geometry.userData.refined)skin=m;
            else if(m.geometry.userData.irisTile)eyes=m;
            else if(x<.5&&y>=.5)hair=m;
            // У Лины обувь занимает соседнюю область того же атласа.
            else if(x>.75&&x<.78&&y>.5&&y<.58)lash=m;
        });
        if(!skin||!eyes)return null;
        const {position:p,uv}=skin.geometry.attributes;
        // Общий атлас, но разные сетки. Находим обе кромки век на оси зрачка.
        function edge(u,v){
            let best=Infinity,lid=0;
            for(let i=0;i<p.count;i++){
                const d=(uv.getX(i)*2048-u)**2+(uv.getY(i)*2048-v)**2;
                if(d<best){best=d;lid=i;}
            }
            return lid;
        }
        const top=edge(854,496),bottom=edge(863,495);
        const x0=Math.abs(p.getX(top)),y0=p.getY(top),z0=p.getZ(top),unit=x0/28.3;
        const gap=(y0-p.getY(bottom))/unit;
        if(!(gap>4&&gap<14))return null;
        // Размеры в миллиметрах. Верхнее веко проходит большую часть
        // пути, а линия смыкания чуть выше у уголков глаза.
        function close(out,i,x,y,z){
            const u=(Math.abs(x)-x0)/unit,v=(y-y0)/unit,d=(z-z0)/unit;
            if(Math.abs(u)>17||v>6||v< -17||d< -16)return;
            const slit=v+gap*.5-.05*u;
            const influence=(1-smooth(Math.abs(u),12,17))*(1-smooth(Math.abs(slit),gap*.56,10))*smooth(d,-16,-10);
            const line=-gap*.72+.05*u+.008*u*u;
            out.setXYZ(i,0,(line-v)*unit*influence,.81*unit*influence);
        }

        const eyelids=[skin,lash].filter(Boolean).map(m=>shape(m,'Blink',close)).filter(Boolean);
        const yaw=shape(eyes,'GazeX',(out,i,x,y,z)=>out.setXYZ(i,z-z0+.014,0,Math.sign(x)*x0-x));
        const pitch=shape(eyes,'GazeY',(out,i,x,y,z)=>out.setXYZ(i,0,z-z0+.014,y0-.0035-y));
        const loose=[];
        for(const m of [hair,skirt]){
            if(!m)continue;
            const g=m.geometry;
            if(!g.boundingBox)g.computeBoundingBox();
            const top=m===hair?y0-.03:g.boundingBox.max.y;
            const span=top-g.boundingBox.min.y;
            if(span<.045)continue;
            // Неподвижные корни и пояс. Отклонение растёт к свободному концу.
            const max=Math.min(m===hair?.023:.033,span*.12);
            const across=shape(m,'BreezeX',(a,i,x,y)=>a.setX(i,max*smooth(top-y,0,span)));
            const back=shape(m,'BreezeZ',(a,i,x,y)=>a.setZ(i,max*smooth(top-y,0,span)));
            if(across&&back)loose.push({across,back,hair:m===hair});
        }
        let until=rnd(2.2,5.6),quiet=0;
        return (dt,x,y,quality,wear,side,back,hairSide=side,redirect=false)=>{
            if(isAsleep()){
                quiet=0;
                until=Math.max(1.25,until);
            }else if(redirect&&quiet>.9&&until>0)until=0;
            until-=dt;
            const age=-until,blink=Emotions.blinkWeight(age,dt);
            quiet=age>=0?0:quiet+dt;
            if(age>.246)until=rnd(2.6,5.8);
            // Верхнее веко следует за зрачком при взгляде вниз.
            const lidDrop=blink+(1-blink)*.105*smooth(-y,0,.115);
            for(const lid of eyelids)lid.weights[lid.i]=quality?lidDrop:0;
            expression?.eyelids?.(quality?blink:0);
            // Не выносим край сферы сквозь веко в крайнем положении взгляда.
            const gaze=quality?1-smooth(blink,.55,1):0;
            if(yaw)yaw.weights[yaw.i]=gaze*x;
            if(pitch)pitch.weights[pitch.i]=gaze*y;
            for(const part of loose){
                part.across.weights[part.across.i]=(part.hair?hairSide:side)*wear;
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
        const parts=joints.eyel?null:softParts(scene,expression,()=>sleeping);
        // Вес закрытия век накладываем после штатного моргания. Для Элины
        // сохраняем веса GLB, иначе миксер примет сон за часть следующего клипа.
        const lids=[];
        scene.traverse(mesh=>{
            if(!mesh.morphTargetDictionary)return;
            const dict=mesh.morphTargetDictionary;
            for(const key of ['Blink','Blink.L','Blink.R']){
                if(dict[key]!=null)lids.push({weights:mesh.morphTargetInfluences,get index(){return dict[key];},value:0});
            }
        });
        let recline=null,lidsHeld=false,sleeping=false,detailed=true;
        // Цель работы задаётся после укладки рук. Её хватает ровно на один
        // кадр, чтобы взгляд не возвращался к уже убранному предмету.
        const focusPoint=new THREE.Vector3();
        let focusing=false,focusX=0,focusY=0;
        function watchProp(dt,enabled){
            let x=0,y=0;
            if(enabled&&focusing){
                const head=joints.head;
                head.getWorldPosition(va);
                va.subVectors(focusPoint,va).applyQuaternion(head.getWorldQuaternion(qp).invert());
                if(va.z>.045){
                    x=clamp(Math.atan2(va.x,va.z),-.15,.15);
                    y=clamp(Math.atan2(va.y,Math.hypot(va.x,va.z)),-.13,.09);
                }
            }
            focusX=enabled?damp(focusX,x,13,dt):0;
            focusY=enabled?damp(focusY,y,13,dt):0;
            focusing=false;
        }
        const arms=(model==='elina'||model==='girl')?[]:['l','r'].map(key=>({
            key,sign:key==='r'?1:-1,clavicle:joints['shoulder'+key],
            shoulder:joints['upperarm'+key],elbow:joints['lowerarm'+key],wrist:joints['hand'+key],
            depth:null,drag:0
        })).filter(a=>a.clavicle&&a.shoulder&&a.elbow&&a.wrist);
        for(const n of ['shoulderl','shoulderr'])if(joints[n])names.push(n);
        // При далёкой ручке наклоняем корпус от таза. Восстанавливаем
        // и точку начала позвоночника до следующего обновления микшера.
        const spineBase=joints.spine.position.clone();

        const amplitude=({mark:.94,ilya:1.08,lina:.96})[model]||1;
        const period=({mark:4.52,ilya:4.1,lina:3.96,elina:3.43})[model]||4.26;
        const nod=({resident:.05,elina:.022,lina:.015,ilya:.018,mark:.034})[model]||.02;
        let greeting=1,wasGreeting=false;
        const inverseScene=new THREE.Quaternion();
        const bones=names.map(n=>joints[n]),saved=bones.map(b=>b.quaternion.clone());
        let t=Math.random()*20,target=null,lookYaw=0,lookPitch=0,leadYaw=0,leadPitch=0;
        let fixation=0,previousAim=0;
        let glance=null,nextGlance=rnd(2,6),emote=null,mood=0;
        let moodGoal=0;
        const frame=new THREE.Quaternion();
        // Повернуть кость на угол вокруг оси модели.
        function turn(bone,axis,angle){
            if(Math.abs(angle)<1e-5)return;
            va.copy(axis).applyQuaternion(frame).applyQuaternion(bone.parent.getWorldQuaternion(qp).invert());
            bone.quaternion.premultiply(qa.setFromAxisAngle(va,angle));
        }
        // Взмах берём из положения руки после смешивания клипов. В системе
        // героя разворот на месте и перемещение по миру не разгоняют кисти.
        function swing(dt,still,travel,run,grip,breath){
            const weight=still+travel;
            for(const a of arms){
                if(!grip||weight<.02){a.depth=null;a.drag=0;continue;}
                a.wrist.getWorldPosition(va).sub(a.shoulder.getWorldPosition(vb));
                const z=va.applyQuaternion(inverseScene).z;
                const v=a.depth===null||dt<=0?0:(z-a.depth)/dt;
                a.depth=z;
                a.drag=damp(a.drag,THREE.MathUtils.clamp(-v*.054,-.108,.108),16,dt);
                const phase=THREE.MathUtils.clamp((z-.05-.09*run)/.17,-1,1);
                const curl=travel*(.20+.04*phase)+.19*run;
                // При остановке распускаем пальцы, сохраняя лёгкое
                // сгибание у основания. Хват предмета имеет приоритет.
                grip[a.key].relax(curl,weight,.12+.03*breath*still+travel*(.065+.05*phase)+.12*run);
                const sweep=amplitude*phase*(travel*.054+run*.037);
                const lift=.017*still*breath+phase*(travel*.012+run*.03);
                turn(a.clavicle,AY,a.sign*(sweep+still*.012*Math.sin(t*1.42+a.sign*.3)));
                turn(a.clavicle,AZ,-a.sign*lift);
                // Сохраняем просвет между локтем и боком при подъёме ключицы.
                turn(a.shoulder,AZ,-a.sign*(travel*.052+run*.03-lift));
                turn(a.elbow,AX,-.026*still*breath-phase*travel*.039-run*(.084+.044*phase));
                turn(a.wrist,AX,-travel*a.drag+still*.025*Math.sin(1.5*t-.47+a.sign*.35));
            }
        }
        const J=n=>joints[n];
        // При повороте локоны, подол и фата догоняют корпус с запаздыванием.
        // Считать в осях персонажа, чтобы порыв не разворачивался вместе с ним.
        const position=new THREE.Vector3(),last=new THREE.Vector3();
        let heading,lastTurn=0,lock=0,airX=0,airZ=0,gust=0,side=0,back=0,trail=0,eyeX=0,eyeY=0;
        // На велосипеде играет сидячий клип, на самокате — стойка. У обоих
        // руки заняты и взгляд ориентируется по пути, независимо от камеры.
        let road=null;
        function ride(kind,yaw,speed,pushing,braking){
            if(!kind){road=null;return;}
            if(road?.kind!==kind){
                road={kind,lastYaw:yaw,lastSpeed:speed,previous:null,climb:0,rest:0,
                    trip:0,brakeTime:0,breath:0,aim:0,grade:0};
                glance=emote=null;
                fidget=0;release=1;wait=Math.max(wait,5);
            }
            road.yaw=yaw;road.speed=speed;road.pushing=pushing;road.braking=braking;
        }
        function watchRoad(dt){
            const r=road;
            const turn=r.yaw-r.lastYaw;
            r.lastYaw=r.yaw;
            const rate=dt>0?Math.atan2(Math.sin(turn),Math.cos(turn))/dt:0;
            // Цель на 0,24 секунды дальше по дуге, без рывка при смене +π на −π.
            r.aim=clamp(rate*.24,-.44,.44)*smooth(r.speed,.15,1.4);
            if(!r.previous)r.previous=position.clone();
            const distance=Math.hypot(position.x-r.previous.x,position.z-r.previous.z);
            const slope=distance>.003&&distance<2?(position.y-r.previous.y)/distance:0;
            r.previous.copy(position);
            r.grade=damp(r.grade,clamp(slope,-.36,.36),12,dt);
            r.breath+=dt*(1.68+.68*smooth(r.speed,1,5)+.96*smooth(r.grade,0,.2));
            // One cue per climb. The lower release threshold tolerates uneven roads.
            if(r.pushing&&r.speed>.5&&r.grade>(r.climb?.035:.08)){
                if(r.climb<.42&&r.climb+dt>=.42)expression?.react('uphill');
                r.climb+=dt;
            }else{
                if(r.climb>=.42&&!r.braking)expression?.react('exhale');
                r.climb=0;
            }
            if(r.speed>1)r.trip+=dt;
            r.rest=r.speed<.15?r.rest+dt:0;
            r.brakeTime=Math.max(0,r.brakeTime-dt);
            if(r.braking&&r.lastSpeed>3.5)r.brakeTime=.55;
            if(r.rest>0){
                if(r.brakeTime>0)expression?.react('brake');
                else if(r.trip>2.5)expression?.react('relief');
                r.trip=r.brakeTime=0;
            }
            r.lastSpeed=r.speed;
        }
        function follow(dt,detail,calm,x,y,redirect=false){
            if(!detail){
                if(parts)parts(dt,0,0,false,0,0,0);
                heading=undefined;gust=side=back=trail=lock=0;return;
            }
            va.set(0,0,-1).applyQuaternion(frame);
            const yaw=Math.atan2(va.x,va.z);
            const spin=heading===undefined||!dt?0:Math.atan2(Math.sin(yaw-heading),Math.cos(yaw-heading))/dt;
            const glanceSpeed=heading===undefined||!dt?0:(lookYaw-lastTurn)/dt;
            lastTurn=lookYaw;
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
            // Пряди отстают и при повороте одной головы, без движения пояса.
            lock=damp(lock,clamp(glanceSpeed*.19,-.55,.55),9,dt);
            const hairSide=clamp(side+lock,-1,1);
            // Зрачки начинают движение раньше головы, затем возвращаются к центру.
            eyeX=damp(eyeX,clamp(x-lookYaw,-.16,.16)*calm,19,dt);
            eyeY=damp(eyeY,clamp(y-lookPitch,-.105,.105)*calm,19,dt);
            const u=clamp(eyeX+focusX,-.16,.16),v=clamp(eyeY+focusY,-.13,.105);
            if(parts)parts(dt,u,v,detail,wear,side,back,hairSide,redirect);
            if(joints.eyel){
                if(redirect)expression?.requestBlink?.();
                for(const eye of [joints.eyel,joints.eyer]){
                    turn(eye,AY,u);turn(eye,AX,-v);
                }
            }
            if(wear&&joints.curll){
                turn(joints.curll,AZ,hairSide*wear*.14);turn(joints.curlr,AZ,(hairSide*.8+trail*.2)*wear*.14);
                turn(joints.curll,AX,-back*wear*.08);turn(joints.curlr,AX,-back*wear*.08);
                turn(joints.veil,AZ,(trail+.42*lock)*wear*.14);turn(joints.veil,AX,-back*wear*.06);
                // Небольшое закручивание вокруг пояса сохраняет просвет над туфлями.
                turn(joints.skirt,AY,(side-trail)*wear*.068);
            }
        }
        // Только после долгого бездействия, без запуска нового клипа: поправить
        // прядь у виска или ворот. Локоть идёт наружу, кисть следует предплечью.
        let wait=rnd(7,13),fidget=0,hair=true,release=1;
        const destination=new THREE.Vector3(),offset=new THREE.Vector3(),pole=new THREE.Vector3(),wrist=new THREE.Quaternion();
        const startUpper=new THREE.Quaternion(),startLower=new THREE.Quaternion();
        function idleHand(dt,still,action,getGrip){
            if(action!=='idle'&&action!=='walk'&&action!=='run'&&action!=='sprint'){
                fidget=0;release=1;wait=Math.max(wait,5);return;
            }
            if(!joints.middle1r||typeof fitLimb!=='function')return;
            const busy=target||emote||still<.995||action!=='idle';
            if(busy||release<1){
                wait=Math.max(wait,5);
                if(!fidget)return;
                release=Math.max(0,release-dt/.71);
            }else if(!fidget&&((wait-=dt)>0||Math.abs(lookYaw)>.22))return;
            if(release===1)fidget+=dt;
            if(fidget>=2.8||!release){wait=rnd(9,20);fidget=0;release=1;hair=!hair;return;}
            // Сначала сгибаем локоть, затем поднимаем плечо. На обратном
            // пути дольше удерживаем сгиб, чтобы кисть проходила ближе к телу.
            const shoulder=smooth(fidget,.13,1.16)*(1-smooth(fidget,1.57,2.66));
            const elbow=smooth(fidget,0,1.06)*(1-smooth(fidget,1.7,2.77));
            const palm=smooth(fidget,.075,1.19)*(1-smooth(fidget,1.65,2.79));
            const weight=smooth(release,0,1);
            const {handr,upperarmr,lowerarmr,head,neck}=joints;
            getGrip?.()?.r.gesture(hair?'Brush':'Collar',fidget/2.8,palm*weight);
            if(release<1){
                // Смена позы уже началась. Отпускаем последнюю видимую
                // позу, не пересчитывая захват у движущейся головы на бегу.
                upperarmr.quaternion.slerp(startUpper,weight);
                lowerarmr.quaternion.slerp(startLower,weight);
                handr.quaternion.slerp(wrist,weight);
                return;
            }
            const extent=upperarmr.getWorldPosition(va).distanceTo(lowerarmr.getWorldPosition(vb))*2;
            const stroke=smooth(fidget,1.08,1.69);
            const child=(model==='elina'||model==='girl');
            if(hair)destination.set(child?-.32:-.27,(child?.073:-.055)-.047*stroke,(child?.19:.17)-.092*stroke);
            else destination.set(-.195-.046*stroke,-.13-.037*stroke,child?.34:.29);
            destination.applyQuaternion(frame).multiplyScalar(extent).add((hair?head:neck).getWorldPosition(va));
            offset.subVectors(destination,handr.getWorldPosition(vb));
            pole.set(-.65,-1,.64).applyQuaternion(frame);
            startUpper.copy(upperarmr.quaternion);startLower.copy(lowerarmr.quaternion);
            wrist.copy(handr.quaternion);
            fitLimb(upperarmr,lowerarmr,handr,offset,pole);
            handr.quaternion.copy(wrist);
            const hand=handr.getWorldPosition(va);
            const dir=joints.middle1r.getWorldPosition(vb).sub(hand).normalize();
            pole.set(hair?.10:.82,hair?1:.60,hair?-.18:-.12).normalize().applyQuaternion(frame);
            const angle=dir.angleTo(pole);
            if(angle>1e-4){
                const axis=va.crossVectors(dir,pole);
                if(axis.lengthSq()>1e-9){
                    axis.normalize().applyQuaternion(lowerarmr.getWorldQuaternion(qp).invert());
                    handr.quaternion.premultiply(qa.setFromAxisAngle(axis,Math.min(angle,1.02)));
                }
            }
            // Решаем позу у цели и подводим суставы по дугам. У прямой
            // траектории кисти ось сгиба локтя переворачивалась на полпути.
            upperarmr.quaternion.copy(startUpper.slerp(upperarmr.quaternion,shoulder));
            lowerarmr.quaternion.copy(startLower.slerp(lowerarmr.quaternion,elbow));
            handr.quaternion.copy(wrist.slerp(handr.quaternion,palm));
        }

        return {
            restore(){
                bones.forEach((b,i)=>b.quaternion.copy(saved[i]));
                joints.spine.position.copy(spineBase);
                if(lidsHeld)for(const lid of lids)lid.weights[lid.index]=lid.value;
                lidsHeld=false;
            },
            // Одноразовый сигнал. При отмене даже без последнего кадра подъёма
            // следующая поза возвращается к обычному взгляду.
            rest(amount){recline=amount;},
            ride,
            get riding(){return !!road;},
            get sleeping(){return sleeping;},
            get detailed(){return detailed;},
            focus(point){focusing=!!point;if(point)focusPoint.copy(point);},
            lookAt(point){target=point?(target||new THREE.Vector3()).copy(point):null;},
            emote(kind){
                if(sleeping)return;
                if(road){if(kind!=='stretch')expression?.react(kind);return;}
                const e=EMOTES[kind];if(e)emote={...e,age:0};
                if(e&&kind!=='stretch')expression?.react(kind);
            },
            // -1 грустный/усталый .. 0 обычный .. +1 бодрый
            get mood(){return mood;},
            set mood(v){moodGoal=Math.max(-1,Math.min(1,v||0));},
            // still: вес стойки (0..1), moving: вес ходьбы/бега (0..1)
            apply(dt,still,moving,running=0,freeHands=null,action=moving?'walk':'idle',getGrip){
                bones.forEach((b,i)=>saved[i].copy(b.quaternion));
                spineBase.copy(joints.spine.position);
                t+=dt;
                const calm=road?1:still+moving;
                (scene.parent||scene).getWorldPosition(position);
                const radius=mode==='ultra'?25:mode==='high'?18:mode==='eco'?6:12;
                const detail=!observer||position.distanceToSquared(observer)<radius*radius;
                detailed=detail;
                if(detail)scene.getWorldQuaternion(frame);
                mood=damp(mood,moodGoal,2.8,dt);expression?.cheer?.(mood);
                const sleep=recline??(action==='lie'?1:null);
                recline=null;
                sleeping=sleep!==null&&sleep>.15;
                if(sleeping){emote=null;expression?.relax?.();}
                if(road&&sleep===null)watchRoad(dt);
                const wave=!road&&(action==='wave'||action==='sit_wave');
                const social=wave||action==='hand'||action==='hug'||action==='sit';
                const attention=social?1:calm;
                if(wave&&!wasGreeting)greeting=0;
                wasGreeting=wave;
                greeting=Math.min(1,greeting+dt/.79);
                watchProp(dt,detail&&!road&&sleep===null);
                if(attention<.02||!detail||sleep!==null){
                    for(const arm of arms){arm.depth=null;arm.drag=0;}
                    if(sleep!==null)eyeX=eyeY=0;
                    fixation=0;
                    follow(dt,detail,0,0,0);
                    if(sleep!==null){
                        const close=smooth(sleep,.15,.87);
                        if(close>0){
                            for(const lid of lids){
                                lid.value=lid.weights[lid.index];
                                lid.weights[lid.index]=Math.max(lid.value,close);
                            }
                            lidsHeld=true;
                            expression?.eyelids?.(close);
                        }
                        if(detail)turn(J('chest'),AX,-Math.sin(t*2*Math.PI/5)*1.15*D*still);
                    }
                    fidget=0;release=1;wait=Math.max(wait,5);
                    eyeX=eyeY=lookYaw=lookPitch=leadYaw=leadPitch=0;
                    if(emote&&(emote.age+=dt)>=emote.time)emote=null;
                    return;
                }
                // Дыхание: в покое медленно и глубже, при ходьбе почти незаметно.
                if(road){still=0;moving=0;freeHands=null;}
                const phase=t*2*Math.PI/period+.13*Math.sin(t*.83);
                const breath=Math.sin(phase)+.095*Math.sin(2*phase);
                if(road){
                    const pulse=Math.sin(road.breath);
                    turn(J('chest'),AX,-pulse*.75*D);
                    turn(J('neck'),AX,pulse*.55*D);
                }else if(greeting<1){
                    // При встрече лёгкий кивок отстаёт от начала взмаха.
                    const pulse=Math.sin(Math.PI*greeting)**2;
                    turn(J('head'),AX,pulse*nod);
                    turn(J('neck'),AZ,pulse*(model==='lina'?.047:-.012));
                }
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
                if(mood&&!road){turn(J('chest'),AX,-mood*4*D*calm);turn(J('neck'),AX,-mood*5*D*calm);}
                // Куда смотреть: цель рядом, иначе иногда оглядывается сам.
                let yaw=0,pitch=0,w=0;
                if(road){
                    yaw=road.aim;
                    pitch=road.grade*.25;
                    w=1;
                }
                // Остановившись, можно ненадолго перевести взгляд на знакомого.
                if(target&&Math.abs(focusX)+Math.abs(focusY)<.01&&(!road||road.rest>.22&&road.rest<1.65)){
                    const head=J('head');
                    // У ребёнка начало кости головы ниже глаз почти на 10 см.
                    if(joints.eyel&&joints.eyer){
                        joints.eyel.getWorldPosition(va).lerp(joints.eyer.getWorldPosition(vb),.5);
                    }else head.getWorldPosition(va);
                    scene.worldToLocal(vb.copy(target));scene.worldToLocal(va);
                    vb.sub(va);
                    const y=Math.atan2(vb.x,vb.z),p=Math.atan2(vb.y,Math.hypot(vb.x,vb.z));
                    if(road&&Math.abs(y)<82*D){
                        yaw=clamp(y,-.84,.84);pitch=clamp(p,-.32,.32);w=.62;
                    }else if(!road&&Math.abs(y)<105*D){
                        yaw=y;pitch=p;w=social?1:still+moving*.6;
                        // В записи приветствия и в стойке Эмилии взгляд уже немного отвёрнут.
                        // Не прибавляем этот наклон к направлению на собеседника.
                        if(social||(model==='elina'||model==='girl')&&action==='idle'){
                            head.getWorldQuaternion(qp).premultiply(qa.copy(frame).invert());
                            va.set(0,0,1).applyQuaternion(qp);
                            yaw-=Math.atan2(va.x,va.z);
                            pitch-=Math.asin(clamp(va.y,-1,1));
                        }
                        yaw=clamp(yaw,-70*D,70*D);
                        pitch=clamp(pitch,-25*D,30*D);
                    }
                }
                // A large switch between speakers after a sustained look can
                // replace a spontaneous blink. Walking past a target, small
                // gaze corrections and the first glance leave the eyes open.
                const engaged=!road&&action==='idle'&&w>.9;
                const jump=Math.abs(yaw-previousAim);
                const redirect=engaged&&fixation>.7&&jump>80*D;
                fixation=engaged?(jump>22*D?dt:fixation+dt):0;
                previousAim=yaw;
                if(w){
                    // После разговора не возобновляем прерванное оглядывание.
                    glance=null;nextGlance=Math.max(nextGlance,2);
                }else{
                    nextGlance-=dt*still;
                    if(!fidget&&!glance&&nextGlance<=0){glance={yaw:rnd(-45,45)*D,pitch:rnd(-12,4)*D,left:rnd(1.1,2.6)};}
                    if(glance){
                        glance.left-=dt;yaw=glance.yaw;pitch=glance.pitch;w=still;
                        if(glance.left<=0){glance=null;nextGlance=rnd(3.5,9);}
                    }
                }
                // Вес входит в цель. Отдельное затухание угла и веса давало
                // двойной рывок на первом кадре после ухода собеседника.
                yaw*=w;pitch*=w;
                // Два последовательных сглаживания с точным шагом по времени.
                // Ограничиваем опережение головы при смене стороны, а глаза
                // сразу направляются к новой цели.
                const step=9*dt,decay=Math.exp(-step);
                // У Эмилии часть небольшого поворота выполняют сами глаза.
                // При взгляде далеко вбок голова догоняет их полностью.
                const eyes=joints.eyel&&action==='idle'?.18*(1-smooth(Math.abs(yaw),.55,1.05)):0;
                const x=clamp(yaw*(1-eyes),lookYaw-.90,lookYaw+.90);
                const y=clamp(pitch,lookPitch-.55,lookPitch+.55);
                lookYaw=x+(lookYaw-x+step*(leadYaw-x))*decay;
                lookPitch=y+(lookPitch-y+step*(leadPitch-y))*decay;
                leadYaw=x+(leadYaw-x)*decay;
                leadPitch=y+(leadPitch-y)*decay;
                follow(dt,detail,attention,yaw,pitch,redirect);
                if(Math.abs(lookYaw)+Math.abs(lookPitch)>1e-5){
                    // Долю грудной клетки вычитаем из полного угла взгляда.
                    const torso=.15*calm*smooth(Math.abs(lookYaw),.13,.68);
                    const rest=lookYaw*(1-torso);
                    // Оси заданы относительно модели. Если сначала повернуть
                    // голову вбок, наклон к лицу ребёнка превращается в крен.
                    turn(J('neck'),AX,-lookPitch*.35);turn(J('head'),AX,-lookPitch*.65);
                    turn(J('neck'),AY,rest*.4);turn(J('head'),AY,rest*.6);
                    // Сильный поворот головы чуть доворачивает и грудь.
                    turn(J('chest'),AY,lookYaw*torso);
                }
                if(freeHands)inverseScene.copy(frame).invert();
                if(road)return;
                swing(dt,still,moving,running,freeHands,breath);
                idleHand(dt,still,action,getGrip);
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
        emote(kind){if(!hero||hero.sleeping)return;if(hero.riding||!hero.gesture?.(kind))hero.emote(kind);}};
})();
globalThis.AnimLayers=AnimLayers;   // город и стройка зовут смех через globalThis
