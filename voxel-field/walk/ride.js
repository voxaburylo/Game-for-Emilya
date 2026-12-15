// Велосипед и самокат: купить в «Транспорте», сесть и ездить быстрее, чем пешком.
// Модели: «City commute transport pack» (assetfactory, Sketchfab), облегчены (models/ride/).
const rideKinds={
    bike:{name:'Велосипед',price:120,url:'models/ride/bike.glb',drag:1.9,acceleration:3.1,turnRate:3.5,scale:.72,walk:3.4,run:7.2,pose:'sit',seat:.97,front:.8925,rear:-.0925,radius:.334,lean:.24,shift:-.4},
    scooter:{name:'Самокат',price:80,url:'models/ride/scooter.glb',drag:2.8,acceleration:3.8,turnRate:4.5,scale:.86,walk:2.8,run:5.6,pose:'idle',deck:.149,front:.5485,rear:-.295,radius:.116,lean:.16,shift:-.12}
};
// Дорога под колёсами: по асфальту, плитке и доскам быстрее всего, по грунтовке и тропе тяжелее,
// по траве ещё медленнее, в лесной чаще совсем трудно.
const rideSurface={stone:1,wood:1,gravel:.85,dirt:.72,carpet:.9,trail:.75,grass:.58,thicket:.42};
// Посадка не перемещает коллизию героя. Между кадром на земле и позой
// на транспорте ведём таз и каждую стопу по отдельным дугам в мировых координатах.
function vehicleBoarding(THREE,person,park){
    const j=person.joints,root=person.body;
    const vec=()=>new THREE.Vector3(),quat=()=>new THREE.Quaternion();
    const smooth=THREE.MathUtils.smoothstep;
    const hip=vec(),position=vec(),initial=vec(),rotation=quat(),neck=quat(),q=quat(),parent=quat();
    const delta=vec(),pole=vec(),deltaFoot=vec();
    const feet=['l','r'].map(s=>({bone:j['foot'+s],thigh:j['thigh'+s],knee:j['shin'+s],
        sign:s==='l'?-1:1,point:vec(),angle:quat()}));
    let state=null;
    function begin(kind,leaving=false,side=-1){
        if(kind==='cab'&&!leaving)park();
        state={kind,leaving,side,t:0,duration:kind==='cab'?.98:kind==='bike'?.80:.57};
        initial.copy(root.position);neck.copy(j.neck.quaternion);
        j.hips.getWorldPosition(hip);j.hips.getWorldQuaternion(rotation);
        for(const f of feet){f.bone.getWorldPosition(f.point);f.bone.getWorldQuaternion(f.angle);}
    }
    function blend(dt){
        if(!state)return 1;
        const {kind,leaving,side,duration}=state;
        const t=state.t=Math.min(1,state.t+dt/duration);
        if(t>=1){state=null;return 1;}
        const cab=kind==='cab',bike=kind==='bike',size=person.height/1.76;
        const rise=smooth(t,.06,.94);
        // У велосипеда/самоката рама движется с игроком. Подножка кабины неподвижна.
        const shift=delta.subVectors(root.position,initial);
        j.hips.getWorldPosition(position).lerp(hip,1-rise).addScaledVector(shift,cab?0:1-rise);
        position.y+=Math.sin(t*Math.PI)*size*(cab?.16:bike?.075:-.045);
        j.hips.position.copy(j.hips.parent.worldToLocal(position));
        j.hips.getWorldQuaternion(q).slerp(rotation,1-smooth(t,0,.83));
        j.hips.quaternion.copy(j.hips.parent.getWorldQuaternion(parent).invert().multiply(q));
        j.neck.quaternion.slerp(neck,1-smooth(t,0,.83));
        for(const f of feet){
            const first=leaving?f.sign===side:f.sign!==side;
            const u=first?smooth(t,.04,.73):smooth(t,.29,.99);
            const arch=Math.sin(u*Math.PI);
            const dest=f.bone.getWorldPosition(position).lerp(f.point,1-u).addScaledVector(shift,cab?0:1-u);
            if(bike&&f.sign!==side){
                // Дальняя нога проходит за седлом, вторая остаётся на земле.
                dest.add(pole.set(f.sign*.11,.46,.41).multiplyScalar(size*arch).applyQuaternion(root.quaternion));
            }else{
                dest.y+=size*arch*(cab?.23:.095);
            }
            f.bone.getWorldQuaternion(q).slerp(f.angle,1-u);
            f.bone.quaternion.copy(f.bone.parent.getWorldQuaternion(parent).invert().multiply(q));
            pole.set(f.sign*(bike?.43:.25),0,-1).applyQuaternion(root.quaternion);
            fitLimb(f.thigh,f.knee,f.bone,dest.sub(f.bone.getWorldPosition(deltaFoot)),pole);
        }
        return smooth(t,cab?.37:.05,cab?.82:.49);
    }
    return {begin,blend,cancel(){state=null;},get state(){return state;}};
}

function createRide(THREE,{resident,person,earth,field,message,closeCatalog,stop}){
    const key='riverside.walk.ride.v1';
    const state={owned:{},riding:null};
    const boarding=vehicleBoarding(THREE,person,()=>{
        // Если к кабине подъехали на велосипеде, убираем его до начала подъёма.
        if(state.riding)dismount();
        else cancelTransfer();
    });
    try{const s=JSON.parse(localStorage.getItem(key)||'{}');Object.assign(state.owned,s.owned||{});if(rideKinds[s.riding]&&state.owned[s.riding])state.riding=s.riding;}catch{}
    const save=()=>{try{localStorage.setItem(key,JSON.stringify({owned:state.owned,riding:state.riding}));}catch{}};
    const loader=new THREE.GLTFLoader(),models={};
    let pitch=0,lean=0,lastYaw=resident.rotation.y,uiTimer=0;
    let road=1,roadTimer=0,roadName='grass',distance=0,lastX=resident.position.x,lastZ=resident.position.z;
    // Какая дорога под колёсами (звуки шагов уже умеют это определять: ambience.js).
    function surfaceAt(x,z){
        let kind=globalThis.walkAmbience?.surfaceAt?.(x,z)||'grass';
        if(kind==='grass'){
            if(field?.trailDistance&&field.trailDistance(x,z)<1.3)kind='trail';
            else if(field?.groveMask&&field.groveMask(x,z)>.35)kind='thicket';
        }
        return kind;
    }
    // Мышцы: чем выше навык «Спорт», тем рельефнее житель (если у него настроенная внешность).
    function muscles(){
        if(!person.morph||typeof Skills==='undefined')return;
        const base=+(typeof PersonLook!=='undefined'&&PersonLook.mine()?.shape?.muscle)||0;
        person.morph('muscle',Math.min(1,base+.06*(Skills.level('sport')-1)));
    }
    muscles();
    addEventListener('skill-levelup',e=>{if(e.detail?.id==='sport'){muscles();message('💪 Мышцы окрепли! «Спорт» — уровень '+e.detail.level+'.');}});
    // The catalogue uses a detached clone. Opening it never mounts a vehicle.
    const assets=new Map();
    function asset(id){
        if(assets.has(id))return assets.get(id);
        const promise=loader.loadAsync(rideKinds[id].url);
        assets.set(id,promise);
        promise.catch(()=>assets.delete(id));
        return promise;
    }
    function prepare(o,kind){
        o.scale.setScalar(kind.scale);
        o.rotation.y=Math.PI;o.position.z=kind.shift||0;   // у модели перёд в +Z, а житель смотрит в −Z; седло — под таз
        o.traverse(m=>{
            if(!m.isMesh)return;m.castShadow=m.receiveShadow=true;
            for(const mat of [].concat(m.material)){
                // без карты отражений металл выглядит чёрным: делаем его «крашеным»
                if(mat.metalness>.4)mat.metalness=.4;
                if(mat.roughness<.25)mat.roughness=.25;
            }
        });
        return o;
    }
    function model(id){
        if(models[id])return models[id];
        const g=new THREE.Group();g.visible=false;g.userData.ride=true;resident.add(g);models[id]=g;
        asset(id).then(gltf=>{
            const o=prepare(gltf.scene,rideKinds[id]);
            g.add(o);
            const part=name=>o.getObjectByName(name);
            g.userData.parts={
                front:part('frontWheel'),rear:part('rearWheel'),
                crank:part('crank'),left:part('pedalL'),right:part('pedalR')
            };
        }).catch(()=>{
            delete models[id];resident.remove(g);
            if(state.riding===id)dismount('Модель транспорта не загрузилась. Выбери её снова в разделе «Транспорт».');
        });
        return g;
    }
    // Детали жителя (всё, кроме транспорта) поднимаем на сиденье.
    function setLift(y){

        for(const c of resident.children){
            if(c.userData.ride)continue;
            c.userData.rideBase??=c.position.y;
            c.position.y=c.userData.rideBase+y;
        }
    }
    const probe=new THREE.Vector3(),goal=new THREE.Vector3(),pole=new THREE.Vector3();
    const axis=new THREE.Vector3(),rotation=new THREE.Quaternion(),parentRotation=new THREE.Quaternion();
    function bendTorso(bone,angle){
        if(!bone)return;
        bone.parent.getWorldQuaternion(parentRotation);
        axis.set(1,0,0).applyQuaternion(resident.quaternion).applyQuaternion(parentRotation.invert());
        bone.quaternion.premultiply(rotation.setFromAxisAngle(axis,angle));
    }
    // All targets are metres in the frame of the vehicle. Its nose points along local -Z.
    const gripAxis=new THREE.Vector3(),approach=new THREE.Vector3();
    function ridingPose(m,kind,phase,frameDt){
        const j=person.joints;
        const scale=resident.scale.y||1;
        const bike=!!kind.seat;
        setLift(0);
        // Tall riders need a slight forward lean on the fixed-height scooter.
        const heightM=(person.height||1.76)*scale;
        const lean=bike?.96:clamp((heightM-1.75)*.90,0,.24);
        if(lean){
            bendTorso(j.hips,-lean);
            bendTorso(j.thighl,lean);
            bendTorso(j.thighr,lean);
            bendTorso(j.neck,lean*.73);
        }
        const anchor=bike?j.thighl:j.footl;
        const height=(bike?kind.seat+.024:kind.deck+.073)*m.scale.y;
        resident.worldToLocal(anchor.getWorldPosition(probe));
        setLift(m.position.y+height-probe.y);
        for(const side of ['l','r']){
            const sign=side==='l'?-1:1;
            const foot=j['foot'+side];
            if(bike){
                goal.set(sign*.135,.382-sign*.163*Math.sin(phase),-.214-sign*.163*Math.cos(phase));
            }else{
                goal.set(sign*.026,kind.deck+.073,sign*.109);
            }
            m.localToWorld(goal);
            pole.set(sign*.11,0,-1).applyQuaternion(resident.quaternion);
            fitLimb(j['thigh'+side],j['shin'+side],foot,goal.sub(foot.getWorldPosition(probe)),pole);
        }
        const weight=boarding.blend(frameDt);
        const sideOffset=boarding.state?1-THREE.MathUtils.smoothstep(boarding.state.t,.06,.78):0;
        m.position.x=sideOffset*.34*m.scale.x;
        for(const side of ['l','r']){
            const sign=side==='l'?-1:1;
            if(bike)goal.set(sign*.249,.845,-.754);
            else goal.set(sign*.172,1.129,-.380);
            m.localToWorld(goal);
            pole.set(sign*.48,-1,.45).applyQuaternion(resident.quaternion);
            gripAxis.set(-sign,0,bike?-.10:0).transformDirection(m.matrixWorld);
            approach.set(0,bike?-.87:-.71,-1).transformDirection(m.matrixWorld);
            if(person.grip){
                person.grip[side].reach(goal,gripAxis,approach,pole,weight);
                person.grip[side].close(weight);
            }
        }
    }
    function spin(parts,meters,pedaling,kind){
        if(!parts?.front||!parts.rear)return 0;
        parts.front.rotation.x+=meters/kind.radius;
        parts.rear.rotation.x+=meters/kind.radius;
        if(!parts.crank)return 0;
        // One turn of the crank per 4.6 m. Freewheeling leaves the pedals level relative to the frame.
        if(pedaling)parts.crank.rotation.x=(parts.crank.rotation.x+meters*2*Math.PI/4.6)%(2*Math.PI);
        const phase=parts.crank.rotation.x;
        parts.left.rotation.x=parts.right.rotation.x=-phase;
        return phase;
    }
    function cancelTransfer(){
        const a=boarding.state;
        if(a&&a.kind!=='cab'&&a.leaving)models[a.kind].visible=false;
        boarding.cancel();
    }
    function mount(id){
        if(!state.owned[id])return;
        if(state.riding)dismount();
        else stop();
        cancelTransfer();boarding.begin(id);
        lean=pitch=0;
        lastYaw=resident.rotation.y;
        lastX=resident.position.x;lastZ=resident.position.z;
        roadName=surfaceAt(lastX,lastZ);road=rideSurface[roadName]??.6;
        state.riding=id;model(id).visible=true;save();refresh();
        message(rideKinds[id].name+': держи джойстик дальше от центра, чтобы ехать быстрее.');
    }
    function dismount(text,stepOff=false){
        if(!state.riding)return;
        const m=models[state.riding];
        if(stepOff&&m?.userData.parts)boarding.begin(state.riding,true);
        else{
            if(boarding.state?.kind!=='cab')boarding.cancel();
            if(m)m.visible=false;
        }
        if(m)m.rotation.z=0;
        releaseBrake();stop();state.riding=null;setLift(0);lean=pitch=0;save();refresh();
        if(text)message(text);
    }
    function buy(id){
        const kind=rideKinds[id];
        if(state.owned[id])return true;
        if(earth.family.coins<kind.price){message('Не хватает ₵ '+(kind.price-earth.family.coins)+' на '+kind.name.toLowerCase()+'.');return false;}
        if(!earth.pay(kind.price)){message('Покупка не сохранилась.');return false;}
        state.owned[id]=true;save();return true;
    }
    // Кнопки в «Транспорте» и кнопка «Слезть» над джойстиком.
    const bar=document.createElement('div');bar.id='ride-bar';bar.hidden=true;
    bar.innerHTML='<span></span><button type="button" id="ride-brake" aria-label="Тормоз" title="Тормоз (пробел)">Тормоз</button><button type="button" id="ride-exit">Слезть</button>';
    document.body.append(bar);
    const brake=bar.querySelector('#ride-brake');
    bar.querySelector('#ride-exit').onclick=()=>dismount('',true);
    let brakePointer=null,space=false;
    function releaseBrake(){
        brakePointer=null;space=false;
        brake.classList.remove('held');
    }
    brake.onpointerdown=e=>{
        if(brakePointer!==null||e.button!==0)return;
        e.preventDefault();
        brakePointer=e.pointerId;
        brake.setPointerCapture(e.pointerId);
        brake.classList.add('held');
    };
    brake.onpointerup=brake.onpointercancel=brake.onlostpointercapture=e=>{
        if(e.pointerId!==brakePointer)return;
        brakePointer=null;
        brake.classList.toggle('held',space);
    };
    addEventListener('keydown',e=>{
        if(!state.riding||e.code!=='Space'||e.target.closest?.('input,textarea,[contenteditable],button:not(#ride-brake)'))return;
        e.preventDefault();space=true;brake.classList.add('held');
    });
    addEventListener('keyup',e=>{
        if(e.code!=='Space')return;
        space=false;brake.classList.toggle('held',brakePointer!==null);
    });
    addEventListener('blur',releaseBrake);
    document.addEventListener('visibilitychange',()=>{if(document.hidden)releaseBrake();});
    const css=document.createElement('style');
    css.textContent=`#ride-bar{position:fixed;z-index:11;left:50%;bottom:calc(92px + env(safe-area-inset-bottom));transform:translateX(-50%);display:flex;align-items:center;gap:10px;
      padding:6px 8px 6px 14px;border-radius:999px;background:var(--ui-paper,#fbf7ee);border:1px solid var(--ui-line,#ddd3bd);box-shadow:0 3px 10px #0003;
      font:700 14px var(--ui-font,system-ui);color:var(--ui-ink,#2a2a22)}
    #ride-bar[hidden]{display:none}
    #ride-bar button{border:0;border-radius:999px;padding:6px 12px;background:#efe7d4;font:inherit;cursor:pointer;min-height:42px}
    #ride-bar #ride-brake{touch-action:none;user-select:none;background:#365c45;color:#fff}
    #ride-bar #ride-brake.held{background:#923c27}
    @media(max-width:540px){#ride-bar{gap:5px;padding:4px}#ride-bar span{display:none}}
    @media(max-width:340px){#ride-bar button{padding-inline:7px}}`;
    document.head.append(css);
    document.addEventListener('click',e=>{
        const b=e.target.closest?.('[data-ride]');if(!b)return;
        const id=b.dataset.ride;if(!rideKinds[id])return;
        if(state.riding===id){dismount('',true);refresh();return;}
        const run=()=>{
            if(!buy(id)){refresh();return;}
            closeCatalog?.();document.activeElement?.blur?.();mount(id);
        };
        const kind=rideKinds[id];
        if(!state.owned[id]&&globalThis.confirmItem&&earth.family.coins>=kind.price){
            confirmItem({label:kind.name,image:'../ui/toys/'+id+'.webp',detail:'У тебя ₵ '+earth.family.coins,
                model:async()=>{const preview=prepare((await asset(id)).scene.clone(),kind);preview.rotation.set(0,Math.PI-.67,0);return preview;},
                action:'Купить · ₵ '+kind.price,run});
        }else run();
    });
    function refresh(){
        for(const b of document.querySelectorAll('[data-ride]')){
            const id=b.dataset.ride,kind=rideKinds[id],small=b.querySelector('small');
            if(small)small.textContent=state.riding===id?'Слезть':state.owned[id]?'Сесть и поехать':'Купить · ₵ '+kind.price;
        }
        bar.hidden=!state.riding;
        if(state.riding)bar.querySelector('span').textContent=(state.riding==='bike'?'🚲 ':'🛴 ')+rideKinds[state.riding].name;
    }
    refresh();
    if(state.riding)model(state.riding).visible=true;
    return {
        get riding(){return state.riding;},
        // Пока GLB не готов, поза остаётся стоячей. Не разгоняем скрытую
        // раму на спуске или от уже нажатого джойстика.
        get braking(){return !!state.riding&&(space||brakePointer!==null||!models[state.riding]?.userData.parts);},
        kinds:rideKinds,boarding,
        // скорость шага и бега, когда едем (residentMotion в walk.js)
        gait(){
            const k=rideKinds[state.riding];if(!k)return null;
            const fit=typeof Skills!=='undefined'?Skills.bonus('sport'):1,f=road*fit;
            return {drag:k.drag,acceleration:k.acceleration,turnRate:k.turnRate,walk:k.walk*Math.max(.75,f),run:Math.max(2.2,k.run*f)};
        },
        get road(){return roadName;},
        pose(){return models[state.riding]?.userData.parts?rideKinds[state.riding].pose:'idle';},
        dismount,
        // Вызывается каждый кадр после выбора анимации.
        update(dt,{busy,pace,support,pedaling,falling}){
            if((uiTimer-=dt)<=0){uiTimer=.5;refresh();}
            if(!state.riding){
                const a=boarding.state;
                if(a?.leaving){
                    if(busy||falling)cancelTransfer();
                    else{
                        // Уже на выходе джойстик может быть нажат. Быстрее переносим
                        // вес на ноги, не обрывая спуск скачком от кресла к земле.
                        const hurry=THREE.MathUtils.smoothstep(pace||0,.15,1.6);
                        boarding.blend(dt*(1+.35*hurry));
                        if(a.kind!=='cab'){
                            const frame=models[a.kind];
                            frame.position.x=.34*frame.scale.x*THREE.MathUtils.smoothstep(a.t,.22,.94);
                            if(!boarding.state)frame.visible=false;
                        }
                    }
                }
                lastX=resident.position.x;lastZ=resident.position.z;return;
            }
            if(busy){dismount(busy===true?'':busy);return;}
            const kind=rideKinds[state.riding],m=models[state.riding],p=resident.position;
            if(!m.userData.parts){lastX=p.x;lastZ=p.z;return;}
            if((roadTimer-=dt)<=0){roadTimer=.25;roadName=surfaceAt(p.x,p.z);}
            road+=((rideSurface[roadName]??.6)-road)*Math.min(1,dt*3);
            // Опыт «Спорта»: каждые 60 м езды (на велосипеде больше, чем на самокате).
            const moved=Math.hypot(p.x-lastX,p.z-lastZ);lastX=p.x;lastZ=p.z;
            if(moved<3){distance+=moved;if(distance>=60){distance-=60;globalThis.Skills?.addXp?.('sport',state.riding==='bike'?3:2);}}
            const yaw=resident.rotation.y;
            const turn=yaw-lastYaw;
            lastYaw=yaw;
            const angularSpeed=Math.atan2(Math.sin(turn),Math.cos(turn))/Math.max(.001,dt);
            const target=clamp(Math.atan(angularSpeed*pace/9.81),-kind.lean,kind.lean);
            lean+=(target-lean)*(-Math.expm1(-dt*7));
            // Size the bicycle frame to shorter legs. The same wheelbase and
            // radius must drive suspension, rotation and both contact pairs.
            const height=(person.height||1.76)*resident.scale.y;
            // Элине нужна меньшая рама, чтобы стопа доставала до педали в нижней точке.
            const size=person.model==='elina'?height/(kind.seat?2:1.76):kind.seat?clamp(height/1.76,.8,1):1;
            const frontAxle=kind.front*size,rearAxle=kind.rear*size;
            const dx=-Math.sin(yaw)*Math.cos(pitch),dz=-Math.cos(yaw)*Math.cos(pitch);
            const front=support(p.x+dx*frontAxle,p.z+dz*frontAxle);
            const rear=support(p.x+dx*rearAxle,p.z+dz*rearAxle);
            const slope=Math.atan2(front-rear,(frontAxle-rearAxle)*Math.cos(pitch));
            pitch+=(clamp(slope,-.72,.72)-pitch)*(-Math.expm1(-dt*19));
            resident.rotation.x=pitch;resident.rotation.z=lean;
            const axleHeight=Math.max(front-frontAxle*Math.sin(pitch),rear-rearAxle*Math.sin(pitch));
            const offset=falling?0:clamp(axleHeight-p.y,-.12,.24);
            m.position.y=offset/(resident.scale.y*Math.cos(pitch));
            m.scale.setScalar(size/resident.scale.x);
            const meters=moved<3?moved/(size*Math.cos(pitch)):0;
            const phase=spin(m.userData.parts,meters,pedaling,kind);
            m.position.x=0;
            ridingPose(m,kind,phase,dt);
        }
    };
}
