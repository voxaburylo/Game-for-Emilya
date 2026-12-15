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
    // У взрослых нет лицевых костей. Добавляем относительные формы к уже
    // настроенному лицу, не заменяя массивы редактора и реакции на события.
    function eyeMotion(scene){
        let skin,eyes,lashes;
        scene.traverse(m=>{
            if(!m.isSkinnedMesh||m.name.startsWith('worn-'))return;
            const g=m.geometry,uv=g.attributes.uv;
            if(g.userData.refined)skin=m;
            if(g.userData.irisTile)eyes=m;
            if(uv&&uv.getX(0)>.74&&uv.getY(0)>.5&&uv.getY(0)<.6)lashes=m;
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
        function target(mesh,name,shape){
            const g=mesh.geometry,pos=g.attributes.position,targets=g.morphAttributes.position??=[];
            const attribute=new THREE.BufferAttribute(new Float32Array(3*pos.count),3);
            attribute.name=name;
            for(let i=0;i<pos.count;i++)shape(attribute,i,pos.getX(i),pos.getY(i),pos.getZ(i));
            g.morphTargetsRelative=true;
            const index=targets.push(attribute)-1;
            (mesh.morphTargetDictionary??={})[name]=index;
            const weights=mesh.morphTargetInfluences??=[];
            weights[index]=0;
            return amount=>weights[index]=amount;
        }
        const smooth=THREE.MathUtils.smoothstep;
        // Размеры в миллиметрах. Верхнее веко проходит большую часть
        // пути, а линия смыкания чуть выше у уголков глаза.
        function close(out,i,x,y,z){
            const u=(Math.abs(x)-x0)/unit,v=(y-y0)/unit,d=(z-z0)/unit;
            if(Math.abs(u)>17||v>6||v< -17||d< -14)return;
            const slit=v+gap*.5-.05*u;
            const influence=(1-smooth(Math.abs(u),11,17))*(1-smooth(Math.abs(slit),gap*.56,10))*smooth(d,-14,-7);
            const line=-gap*.72+.05*u+.008*u*u;
            out.setXYZ(i,0,(line-v)*unit*influence,.55*unit*influence);
        }
        const lids=target(skin,'Blink',close);
        const fringe=lashes&&target(lashes,'Blink',close);
        const horizontal=target(eyes,'GazeX',(out,i,x,y,z)=>out.setXYZ(i,z-z0+.014,0,Math.sign(x)*x0-x));
        const vertical=target(eyes,'GazeY',(out,i,x,y,z)=>out.setXYZ(i,0,z-z0+.014,y0-.0035-y));
        let until=rnd(2.2,5.6),yaw=0,pitch=0;
        return (dt,x=0,y=0)=>{
            until-=dt;
            const blink=smooth(-until,0,.078)*(1-smooth(-until,.101,.246));
            if(until<-.246)until=rnd(2.6,5.8);
            lids(blink);fringe?.(blink);
            // Сначала взгляд доходит до цели, затем его догоняет голова.
            yaw=damp(yaw,THREE.MathUtils.clamp(x,-.105,.105),24,dt);
            pitch=damp(pitch,THREE.MathUtils.clamp(y,-.072,.072),24,dt);
            horizontal(yaw);vertical(pitch);
        };
    }
    function attach(scene,joints,child=false){
        const names=['hips','spine','chest','neck','head','thighl','thighr'];
        if(!names.every(n=>joints[n]))return null;
        const eyes=child?null:eyeMotion(scene);
        const arms=child?[]:['l','r'].map(key=>({
            key,sign:key==='r'?1:-1,clavicle:joints['shoulder'+key],
            shoulder:joints['upperarm'+key],elbow:joints['lowerarm'+key],wrist:joints['hand'+key],
            depth:null,drag:0
        })).filter(a=>a.clavicle&&a.shoulder&&a.elbow&&a.wrist);
        for(const a of arms)names.push(a.clavicle.name);
        const bones=names.map(n=>joints[n]),saved=bones.map(b=>b.quaternion.clone());
        let t=Math.random()*20,target=null,lookYaw=0,lookPitch=0,lookW=0;
        let glance=null,nextGlance=rnd(2,6),emote=null,mood=0;
        const delta=new THREE.Quaternion(),inverseScene=new THREE.Quaternion();
        // Повернуть кость на угол вокруг оси модели.
        function turn(bone,axis,angle){
            if(Math.abs(angle)<1e-5)return;
            va.copy(axis).applyQuaternion(qs);
            bone.parent.getWorldQuaternion(qp);
            qa.setFromAxisAngle(va,angle);
            // q' = P⁻¹·R·P·q
            bone.quaternion.premultiply(delta.copy(qp).invert().multiply(qa).multiply(qp));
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
                const sweep=phase*(travel*.054+run*.037);
                const lift=.017*still*breath+phase*(travel*.012+run*.03);
                turn(a.clavicle,AY,a.sign*(sweep+still*.012*Math.sin(t*1.42+a.sign*.3)));
                turn(a.clavicle,AZ,-a.sign*lift);
                // Сохраняем просвет между локтем и боком при подъёме ключицы.
                turn(a.shoulder,AZ,-a.sign*(travel*.052+run*.03-lift));
                turn(a.elbow,AX,-.026*still*breath-phase*travel*.039-run*(.084+.044*phase));
                turn(a.wrist,AX,-travel*a.drag+still*.025*Math.sin(1.5*t-.47+a.sign*.35));
            }
        }
        const J=n=>bones[names.indexOf(n)];
        return {
            restore(){bones.forEach((b,i)=>b.quaternion.copy(saved[i]));},
            lookAt(point){target=point?(target||new THREE.Vector3()).copy(point):null;},
            emote(kind){const e=EMOTES[kind];if(e)emote={...e,age:0};},
            // -1 грустный/усталый .. 0 обычный .. +1 бодрый
            set mood(v){mood=Math.max(-1,Math.min(1,v||0));},
            // still: вес стойки (0..1), moving: вес ходьбы/бега (0..1)
            apply(dt,still,moving,running=0,freeHands=null){
                bones.forEach((b,i)=>saved[i].copy(b.quaternion));
                t+=dt;
                const calm=still+moving;
                if(calm<.02){
                    eyes?.(dt);
                    for(const arm of arms){arm.depth=null;arm.drag=0;}
                    return;
                }
                inverseScene.copy(scene.getWorldQuaternion(qs)).invert();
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
                eyes?.(dt,yaw*w-.93*lookYaw*lookW,pitch*w-.9*lookPitch*lookW);
                lookW=damp(lookW,w,4,dt);
                lookYaw=damp(lookYaw,yaw,5,dt);lookPitch=damp(lookPitch,pitch,5,dt);
                if(lookW>.01){
                    turn(J('neck'),AY,lookYaw*.4*lookW);turn(J('head'),AY,lookYaw*.6*lookW);
                    turn(J('neck'),AX,-lookPitch*.35*lookW);turn(J('head'),AX,-lookPitch*.65*lookW);
                    // Сильный поворот головы чуть доворачивает и грудь.
                    turn(J('chest'),AY,lookYaw*.15*lookW);
                }
                swing(dt,still,moving,running,freeHands,breath);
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
