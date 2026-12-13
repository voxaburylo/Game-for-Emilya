'use strict';
// «Живой» слой поверх клипов жителя: дыхание, перенос веса с ноги на ногу,
// взгляд на тех, кто рядом, случайные оглядывания и короткие эмоции телом.
// Кости поворачиваются в осях модели (Y вверх, Z вперёд, X вбок), а не в своих локальных осях.
// Миксер three.js не перезаписывает кость, если значение клипа не изменилось,
// поэтому перед каждым mixer.update() слой возвращает кости к последнему значению клипа (restore).
const AnimLayers=(()=>{
    const D=Math.PI/180;
    const AX=new THREE.Vector3(1,0,0),AY=new THREE.Vector3(0,1,0),AZ=new THREE.Vector3(0,0,1);
    const qa=new THREE.Quaternion(),local=new THREE.Quaternion(),qp=new THREE.Quaternion(),qs=new THREE.Quaternion(),va=new THREE.Vector3(),vb=new THREE.Vector3();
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
    function attach(scene,joints){
        const names=['hips','spine','chest','neck','head','thighl','thighr'];
        if(!names.every(n=>joints[n]))return null;
        const bones=names.map(n=>joints[n]),saved=bones.map(b=>b.quaternion.clone());
        let t=Math.random()*20,target=null,lookYaw=0,lookPitch=0,lookW=0;
        let glance=null,nextGlance=rnd(2,6),emote=null,mood=0,free=1;
        // Повернуть кость на угол вокруг оси модели.
        function turn(bone,axis,angle){
            if(Math.abs(angle)<1e-5)return;

            va.copy(axis).applyQuaternion(qs);
            bone.parent.getWorldQuaternion(qp);
            qa.setFromAxisAngle(va,angle);
            // q' = P⁻¹·R·P·q
            bone.quaternion.premultiply(local.copy(qp).invert().multiply(qa).multiply(qp));
        }
        const J=n=>joints[n];
        const eyes=typeof residentEyes==='function'?residentEyes(scene):null;
        // Curl around the real palm axis. Each hand has its own bind rotation.
        const fingers=[];
        for(const s of ['l','r']){
            const index=J('index1'+s),little=J('pinky1'+s);
            if(!index||!little)continue;
            const palm=index.position.clone().sub(little.position).normalize();
            for(const [i,name] of ['index','middle','ring','pinky'].entries()){
                for(let k=1;k<=3;k++){
                    const bone=J(name+k+s);
                    if(bone)fingers.push({bone,palm,angle:(s==='l'?-1:1)*[0,.34,.42,.22][k]*(.79+.1*i),saved:bone.quaternion.clone()});
                }
            }
        }
        return {
            restore(){
                bones.forEach((b,i)=>b.quaternion.copy(saved[i]));
                for(const finger of fingers)finger.bone.quaternion.copy(finger.saved);
            },
            lookAt(point){target=point?(target||new THREE.Vector3()).copy(point):null;},
            emote(kind){const e=EMOTES[kind];if(e)emote={...e,age:0};},
            // -1 грустный/усталый .. 0 обычный .. +1 бодрый
            set mood(v){mood=Math.max(-1,Math.min(1,v||0));},
            // still: вес стойки (0..1), moving: вес ходьбы/бега (0..1)
            apply(dt,still,moving,running=0,holding=false){
                bones.forEach((b,i)=>saved[i].copy(b.quaternion));
                // Respect the grip immediately. Fade the idle layer back in on release.
                free=holding?0:damp(free,1,14,dt);
                still*=free;moving*=free;running*=free;
                for(const finger of fingers){
                    finger.saved.copy(finger.bone.quaternion);
                    if(!holding)finger.bone.quaternion.multiply(qa.setFromAxisAngle(finger.palm,
                        finger.angle*(.50*still+.77*moving+.72*running)));
                }
                scene.getWorldQuaternion(qs);
                t+=dt;
                const calm=still+moving;
                if(calm<.02){
                    // A former gaze target must not snap back after a long ride.
                    lookW=damp(lookW,0,4,dt);
                    eyes?.(dt,0,0);return;
                }
                // Дыхание: в покое медленно и глубже, при ходьбе почти незаметно.
                const breath=Math.sin(t*2*Math.PI/4.2);
                turn(J('chest'),AX,-breath*1.3*D*still);
                turn(J('spine'),AX,-breath*.5*D*still);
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
                // A short saccade precedes the slower turn of neck and head.
                eyes?.(dt,THREE.MathUtils.clamp(yaw*w-lookYaw*lookW*.88,-.19,.19),
                    THREE.MathUtils.clamp(pitch*w-lookPitch*lookW*.85,-.11,.11));
                lookW=damp(lookW,w,4,dt);
                lookYaw=damp(lookYaw,yaw,5,dt);lookPitch=damp(lookPitch,pitch,5,dt);
                if(lookW>.01){
                    turn(J('neck'),AY,lookYaw*.4*lookW);turn(J('head'),AY,lookYaw*.6*lookW);
                    turn(J('neck'),AX,-lookPitch*.35*lookW);turn(J('head'),AX,-lookPitch*.65*lookW);
                    // Сильный поворот головы чуть доворачивает и грудь.
                    turn(J('chest'),AY,lookYaw*.15*lookW);
                }
                // Эмоция телом: плавно наклониться и вернуться.
                if(emote){
                    emote.age+=dt;
                    const k=emote.age/emote.time;
                    if(k>=1)emote=null;
                    else{
                        const s=free*Math.sin(Math.PI*Math.min(1,k*1.25))*(k<.8?1:1-(k-.8)/.2);
                        turn(J('chest'),AX,emote.chest*D*s);turn(J('neck'),AX,emote.head*.4*D*s);turn(J('head'),AX,emote.head*.6*D*s);
                        if(emote.bounce)turn(J('hips'),AX,Math.sin(emote.age*14)*1.2*D*s);
                    }
                }
            }
        };
    }
    // Главный житель игрока: сюда walk.js кладёт его слой, чтобы другие модули звали эмоции.
    let hero=null;
    return {attach,
        set hero(l){hero=l;},get hero(){return hero;},
        // Сначала настоящее движение (если есть клип), иначе лёгкий наклон корпуса.
        emote(kind){if(!hero)return;if(!(hero.gesture&&hero.gesture(kind)))hero.emote(kind);}};
})();

// Footfalls are measured in world metres. The imported clips supply the
// shoulders and arms. Both gaits use one phase, even during a cross-fade.
function residentStride(body,scene,J,height){
    const V=()=>new THREE.Vector3(),Q=()=>new THREE.Quaternion();
    const clamp=THREE.MathUtils.clamp,smooth=THREE.MathUtils.smoothstep;
    const {sin,cos,PI}=Math;
    const root=V(),last=V(),forward=V(),side=V(),probe=V(),pole=V(),up=V().set(0,1,0);
    const model=Q(),parent=Q(),q=Q(),axis=V(),rotation=Q(),inv=Q();
    const restHip=J.hips.getWorldPosition(V());
    const feet=['l','r'].map((s,i)=>{
        const thigh=J['thigh'+s],shin=J['shin'+s],foot=J['foot'+s];
        const rest=foot.getWorldPosition(V()),knee=shin.getWorldPosition(V());
        const length=thigh.getWorldPosition(V()).distanceTo(knee)+knee.distanceTo(rest);
        return {thigh,shin,foot,rest,length,offset:i*.5,goal:V(),anchor:V(),error:V(),from:V(),planted:false,
            roll:0,stopRoll:0,bank:0,normal:scene.getWorldQuaternion(Q()).invert().multiply(foot.getWorldQuaternion(Q()))};
    });
    let ready=false,angle=0,phase=.25,speed=0,run=0,move=0,turn=0,grade=0,sink=0,flight=0,landing=0,brace=0;
    let scale=1,stride=1,unit=1,stance=.5,groundAt=null,stopping=0,traveling=false;
    let stepping=null,stepTime=0,lean=0;
    const state={name:'idle',rate:24,phase,apply};
    function reset(){
        stepping=null;lean=0;
        ready=traveling=false;speed=run=move=turn=grade=sink=flight=brace=stopping=0;phase=.25;
        for(const f of feet){f.yaw=undefined;f.bank=f.roll=f.stopRoll=0;f.planted=false;f.error.setScalar(0);}
    }
    function advance(dt,support,airborne=false,compression=0){
        body.getWorldPosition(root);scene.getWorldQuaternion(model);
        forward.set(0,0,1).applyQuaternion(model);forward.y=0;forward.normalize();
        side.crossVectors(up,forward);
        scale=body.getWorldScale(probe).y;
        unit=scale*height/1.76;
        const yaw=Math.atan2(forward.x,forward.z);
        const dist=Math.hypot(root.x-last.x,root.z-last.z);
        if(dist>Math.max(1.6,dt*10)||dt>.35)reset();
        const distance=ready&&!airborne?dist:0;
        const rate=ready&&dt>0?Math.atan2(sin(yaw-angle),cos(yaw-angle))/dt:0;
        last.copy(root);angle=yaw;ready=true;groundAt=support;
        const ease=-Math.expm1(-dt*14);
        turn+=(clamp(rate,-5,5)-turn)*ease;
        const active=distance>.0001;
        // На месте поворачиваем стопы по очереди. Опора сохраняет и точку, и направление.
        if((active&&(distance>dt*.35*unit||Math.abs(rate)<.5))||airborne||compression||(!rate&&stopping)){
            stepping=null;
        }else if(!stepping){
            const left=feet[0],right=feet[1];
            if(left.yaw!==undefined){
                const l=cos(yaw-left.yaw),r=cos(yaw-right.yaw);
                if(Math.abs(rate)>.5||Math.min(l,r)<.9985){
                    const liftLeft=l===r?rate>0:l<r;
                    stepping=liftLeft?left:right;
                    stepTime=0;
                    for(const f of feet){f.anchor.copy(f.goal);f.error.setScalar(0);}
                    stepping.from.copy(stepping.goal);
                    stepping.startYaw=stepping.yaw;
                }
            }
        }
        if(stepping)stepTime=Math.min(1,stepTime+dt/.145);
        if(active||airborne||stepping)stopping=0;
        else if(traveling&&move>.22){
            // Place the free foot first, then bring the supporting one home.
            stopping=.36;
            for(const f of feet){
                f.from.copy(f.goal);f.stopRoll=f.roll;f.delay=f.planted?.155:0;f.error.setScalar(0);
            }
        }
        traveling=active;
        stopping=Math.max(0,stopping-dt);
        // Как и в физике движения, учитываем изменение скорости внутри длинного кадра.
        // Скелет и опоры по-прежнему рассчитываются только один раз за кадр.
        if(support&&active&&!airborne){
            const d=.34*unit;
            const slope=(support(root.x+d*forward.x,root.z+d*forward.z)-support(root.x-d*forward.x,root.z-d*forward.z))/(2*d);
            grade+=(clamp(slope,-.55,.55)-grade)*ease;
        }else grade*=1-ease;
        const n=active?Math.max(1,Math.ceil(dt*60)):1;
        const measured=dt>0?distance/dt/unit:0;
        // При коротких шагах на крутом повороте частоту задаёт также дуга стопы.
        const travel=Math.max(distance,Math.abs(rate)*dt*.115*unit);
        const speedEase=n===1?ease:-Math.expm1(-dt*14/n);
        const moveEase=-Math.expm1(-dt*(active?22:15)/n);
        for(let i=0;i<n;i++){
            speed+=(measured-speed)*speedEase;
            run=smooth(speed,1.7,2.97);
            const walkLength=clamp(.44+speed*.60,.58,1.32);
            stride=unit*(1-.28*Math.abs(grade))*(walkLength+(1.65+.28*clamp(speed-2.1,0,2.9)-walkLength)*run);
            move+=((active?smooth(speed,0,.48):0)-move)*moveEase;
            if(active)phase=(phase+travel/n/stride)%1;
        }
        // Наклон реагирует на разгон и гасится при выходе на постоянную скорость.
        const impulse=airborne||stepping?0:clamp((measured-speed)*.16,-.11,.10);
        lean+=(impulse-lean)*(-Math.expm1(-dt*10));
        stance=.52-.195*run;
        if(!active&&move<.005){phase=.25;move=0;}
        brace+=((airborne?1:0)-brace)*ease;
        landing=compression;
        // При касании переносим амортизацию на таз, освобождая стопы для опоры.
        flight=landing?0:brace;
        state.name=active||move>.25?(run>.5?'run':'walk'):'idle';
        state.rate=state.name==='idle'?24:24*(run>.5?.72:1.05)*unit*speed/stride;
        state.phase=phase;
        return state;
    }

    function place(f,dt,base){
        const t=(phase+f.offset)%1;
        const swing=clamp((t-stance)/(1-stance),0,1);
        const lift=sin(PI*swing);
        const lead=stance*(.435-.065*run);
        // Cubic Hermite swing: match ground velocity at heel strike and toe-off.
        const reach=lead-t+swing*swing*(3-2*swing);
        const target=f.goal.copy(root).addScaledVector(side,-f.rest.x*scale)
            .addScaledVector(forward,-f.rest.z*scale+reach*stride*move);
        const planted=!stepping&&!stopping&&t<stance&&move>.2&&flight<.2;
        let settle=1;
        if(stopping){
            settle=smooth(.36-stopping-f.delay,0,.205);
            target.copy(root).addScaledVector(side,-f.rest.x*scale)
                .addScaledVector(forward,-f.rest.z*scale).lerp(f.from,1-settle);
        }
        if(planted){
            if(!f.planted)f.anchor.copy(target).add(f.error);
            f.error.subVectors(f.anchor,target);f.error.y=0;
            // Release the outside foot during a sharp pivot or a sudden stop.
            f.error.clampLength(0,.115*unit);
        }else f.error.multiplyScalar(Math.exp(-dt*20));
        f.planted=planted;
        target.add(f.error);
        if(stepping){
            const blend=f===stepping?smooth(stepTime,0,1):0;
            target.copy(root).addScaledVector(side,-f.rest.x*scale).addScaledVector(forward,-f.rest.z*scale);
            if(f===stepping){
                target.lerp(f.from,1-blend);
                const delta=angle-f.startYaw;
                f.yaw=f.startYaw+blend*Math.atan2(sin(delta),cos(delta));
            }else target.copy(f.anchor);
        }else f.yaw=angle;
        let y=groundAt?groundAt(target.x,target.z):base;
        if(groundAt&&grade<-.08&&y<base-.1){
            const heel=groundAt(target.x-forward.x*.065*unit,target.z-forward.z*.065*unit);
            if(heel-y>.1&&heel-y<=.42)y=heel;
        }
        // Тело сглаживает перепад, но опорная стопа должна оставаться на ступени.
        const surface=(clamp(y-base,-.32*unit,.42*unit)+clamp(base-root.y,-.42,.42))*(1-flight);
        let pitch=0,clearance=0,bank=0;
        if(groundAt){
            const d=.15*unit;
            const toe=groundAt(target.x+d*forward.x,target.z+d*forward.z);
            const across=groundAt(target.x+d*side.x,target.z+d*side.z)-y;
            // На ровной проступи носок не повторяет наклон воображаемой рампы.
            if(Math.abs(across)<d)bank=clamp(Math.atan(across/d),-.32,.32)*(1-flight);
            if(Math.abs(toe-y)<d)pitch=clamp(Math.atan((y-toe)/d),-.38,.38)*(1-flight);
            else if(toe>y&&toe-y<=.42&&swing>0)clearance=(toe-y)*smooth(swing,0,.36)*(1-flight);
        }
        f.bank+=(bank-f.bank)*(-Math.expm1(-dt*24));
        const push=smooth(t,stance-.13,stance+.04)*(1-smooth(swing,.06,.62));
        const heel=1-smooth(Math.min(t,1-t),0,.09);
        const roll=stopping||stepping?0:(push*(.32+.42*run)-heel*.13)*move;
        // Keep the toe-off angle through the first frame of braking.
        // The saved ankle already includes its pivot height, so ease only
        // the residual rotation while the foot returns to its resting spot.
        f.roll=stopping||stepping?f.stopRoll*(1-smooth(.36-stopping,0,.14)):roll;
        f.pitch=pitch+f.roll;
        const arc=lift*lift*(.103+.11*run)*(1+run*(.5-swing));
        const pivot=sin(roll)*(roll>0?.16:-.052);
        target.y=root.y+f.rest.y*scale/(cos(pitch)*cos(f.bank))+surface+clearance*move+unit*(move*arc+pivot+.065*flight);
        if(stepping)target.y=root.y+f.rest.y*scale+surface+(f===stepping?.055*unit*sin(PI*stepTime):0);
        if(stopping)target.y=f.from.y+(target.y-unit*move*arc-f.from.y)*settle+.047*unit*sin(PI*settle);
        // Lower the pelvis far enough that each weight-bearing leg can reach.
        const joint=f.thigh.getWorldPosition(probe);
        const dx=target.x-joint.x,dz=target.z-joint.z;
        const radius=f.length*scale-.001;
        const maxY=target.y+Math.sqrt(Math.max(0,radius*radius-dx*dx-dz*dz));
        // At rest both soles support the pelvis even though one saved
        // phase still lies inside the swing half of the gait.
        return Math.min(0,maxY-joint.y)*(stopping||stepping?1:1-move*lift*lift);
    }
    function bend(bone,dir,radians){
        if(Math.abs(radians)<.0001)return;
        bone.parent.getWorldQuaternion(parent);
        axis.copy(dir).applyQuaternion(parent.invert());
        bone.quaternion.premultiply(q.setFromAxisAngle(axis,radians));
    }
    function apply(dt){
        const cycle=2*PI*phase;
        const hip=J.hips,base=groundAt?groundAt(root.x,root.z):root.y;
        const drop=.032+.025*cos(2*cycle)+run*(.032*cos(2*cycle-1.2)-.025*cos(2*cycle));
        const y=root.y+restHip.y*scale-unit*(drop*move+.08*flight+landing);
        const hipWorld=hip.getWorldPosition(probe);
        // В середине опоры переносим вес к нагруженной стопе до решения углов ног.
        const shift=-feet[0].rest.x*.16*sin(cycle)*move*(1-run)*(1-flight);
        const balance=stepping?(stepping===feet[0]?-1:1)*.023*unit*sin(PI*stepTime):0;
        hipWorld.addScaledVector(side,shift*scale+balance);
        hipWorld.y=y;
        hip.position.copy(hip.parent.worldToLocal(hipWorld));
        const left=place(feet[0],dt,base),right=place(feet[1],dt,base);
        const lower=Math.max(-.24*unit,Math.min(left,right));
        // Respond immediately to a step down but let the pelvis rise gradually.
        sink=Math.min(lower,sink+(lower-sink)*(-Math.expm1(-24*dt)));
        hip.getWorldPosition(probe).y+=sink;
        hip.position.copy(hip.parent.worldToLocal(probe));
        for(const f of feet){
            pole.copy(forward).addScaledVector(side,f.offset?.05:-.05);
            f.foot.getWorldPosition(probe);
            fitLimb(f.thigh,f.shin,f.foot,probe.negate().add(f.goal),pole);
            rotation.setFromAxisAngle(forward,f.bank).multiply(q.setFromAxisAngle(side,f.pitch)).multiply(model).multiply(f.normal);
            if(stepping)rotation.premultiply(q.setFromAxisAngle(up,f.yaw-angle));
            f.foot.quaternion.copy(f.foot.parent.getWorldQuaternion(inv).invert().multiply(rotation));
        }
        if(stepTime===1)stepping=null;
        // The gaze leads the shoulders. Acceleration into a corner banks the
        // torso, while the upper body counters the rotation of the pelvis.
        const bank=clamp(speed*turn*.023,-.20,.20)*move;
        const lead=clamp(turn*.065,-.33,.33);
        bend(J.spine,side,move*(.028+.085*run+.23*grade)+flight*.10+landing+lean);
        bend(J.spine,forward,-bank);
        bend(J.chest,up,lead*.42+move*.07*cos(cycle));
        bend(J.head,up,lead*.68);
        bend(J.neck,side,-move*(.02+.045*run+.14*grade));
        bend(J.neck,forward,bank*.57);
        for(const s of ['l','r']){
            const sign=s==='l'?1:-1;
            bend(J['upperarm'+s],side,sign*.19*run*move*cos(cycle));
            bend(J['upperarm'+s],forward,sign*(.07+.08*move+.42*brace));
            bend(J['lowerarm'+s],side,-move*(.075+.29*run));
        }
    }
    return {advance,reset};
}
