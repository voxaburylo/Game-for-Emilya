'use strict';
// «Живой» слой поверх клипов жителя: дыхание, перенос веса с ноги на ногу,
// взгляд на тех, кто рядом, случайные оглядывания и короткие эмоции телом.
// Кости поворачиваются в осях модели (Y вверх, Z вперёд, X вбок), а не в своих локальных осях.
// Миксер three.js не перезаписывает кость, если значение клипа не изменилось,
// поэтому перед каждым mixer.update() слой возвращает кости к последнему значению клипа (restore).
const AnimLayers=(()=>{
    const D=Math.PI/180;
    const AX=new THREE.Vector3(1,0,0),AY=new THREE.Vector3(0,1,0),AZ=new THREE.Vector3(0,0,1);
    const qa=new THREE.Quaternion(),qp=new THREE.Quaternion(),qs=new THREE.Quaternion(),va=new THREE.Vector3(),vb=new THREE.Vector3();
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
        let glance=null,nextGlance=rnd(2,6),emote=null,mood=0;
        // Повернуть кость на угол вокруг оси модели.
        function turn(bone,axis,angle){
            if(Math.abs(angle)<1e-5)return;
            bone.parent.updateWorldMatrix(true,false);
            scene.getWorldQuaternion(qs);
            va.copy(axis).applyQuaternion(qs);
            bone.parent.getWorldQuaternion(qp);
            qa.setFromAxisAngle(va,angle);
            // q' = P⁻¹·R·P·q
            bone.quaternion.premultiply(qp.clone().invert().multiply(qa).multiply(qp));
        }
        const J=n=>bones[names.indexOf(n)];
        return {
            restore(){bones.forEach((b,i)=>b.quaternion.copy(saved[i]));},
            lookAt(point){target=point?(target||new THREE.Vector3()).copy(point):null;},
            emote(kind){const e=EMOTES[kind];if(e)emote={...e,age:0};},
            // -1 грустный/усталый .. 0 обычный .. +1 бодрый
            set mood(v){mood=Math.max(-1,Math.min(1,v||0));},
            // still: вес стойки (0..1), moving: вес ходьбы/бега (0..1)
            apply(dt,still,moving){
                bones.forEach((b,i)=>saved[i].copy(b.quaternion));
                t+=dt;
                const calm=still+moving;
                if(calm<.02)return;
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
                        const s=Math.sin(Math.PI*Math.min(1,k*1.25))*(k<.8?1:1-(k-.8)/.2);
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
