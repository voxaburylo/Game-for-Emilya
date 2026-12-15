'use strict';
// Движения людей из базы захвата движений CMU (mocap.cs.cmu.edu, свободно и для коммерческих проектов),
// перенесённые на скелет жителей скриптом retarget.py (project-files/animations/). Грузятся один раз на всех.
// upper: клип только для верха тела, ноги и таз берутся из стойки Idle.
const ResidentMotions=(()=>{
    let loading=null;
    const load=()=>loading??=fetch('models/motions.json').then(r=>r.ok?r.json():[]).catch(()=>[]);
    const legs=/^(hips|thigh[lr]|shin[lr]|foot[lr]|skirt|hem0[0-7])\./;
    // Для верхних клипов делаем ещё и сидячий вариант «Sit»+имя: ноги и таз из Sit_Chair_Idle.
    async function clips(idle,sit){
        const list=await load(),out=[];
        const make=(c,base,name)=>{
            const clip=THREE.AnimationClip.parse(c);
            clip.name=name;
            clip.uuid=THREE.MathUtils.generateUUID();   // parse() оставляет uuid пустым, а миксер различает клипы по нему
            if(c.upper&&base)for(const t of base.tracks)if(legs.test(t.name))clip.tracks.push(t.clone());
            clip.userData={loop:!!c.loop};
            return clip;
        };
        for(const c of list){
            out.push(make(c,idle,c.name));
            if(c.upper&&sit)out.push(make(c,sit,'Sit'+c.name));
        }
        return out;
    }
    return {load,clips};
})();
async function loadForestActor(type, height, model=type, look=null) {
    // Житель, настроенный в редакторе (people.html): та же модель, но со своим лицом, телом и одеждой.
    let person=null,scene,animations;
    // У Элины свой рост, UV, мимика и платье. Атлас обычных жителей
    // не применяется ни к локальному персонажу, ни к копии из сетевой игры.
    const elina=type==='resident'&&model==='elina';
    if(!elina&&type==='resident'&&look&&look.base===model&&typeof Person!=='undefined'){
        try{
            person=await Person.create(model);await PersonLook.apply(person,look);
            person.holder.scale.setScalar(1);person.root.traverse(o=>{if(o.isMesh)o.castShadow=true;});
            scene=person.root;animations=[...person.clips.values()];height*=PersonLook.ratio(look);
        }catch(e){console.warn('look',e);person=null;}
    }
    if(!person)({scene,animations}=await new THREE.GLTFLoader().loadAsync('models/'+model+'.glb'));
    let portrait=null;
    if(elina){
        const custom=look?.base===model&&typeof PersonLook!=='undefined'?PersonLook.clean(look):null;
        height=custom?.height||1.20;
        if(typeof ElinaLook!=='undefined'){
            portrait=ElinaLook.attach(scene);
            if(custom)portrait.apply(custom);
        }
    }
    if(type==='resident'){
        if(!person&&!elina){refineResident(scene,model);finishResidentCards(scene);}
        const extra=await ResidentMotions.clips(animations.find(c=>c.name==='Idle'),animations.find(c=>c.name==='Sit_Chair_Idle'));
        // Только эти два жеста содержат абсолютный перенос таза взрослой модели.
        // Правим копии дорожек, общий кэш движений остаётся неизменным.
        if(elina)for(const clip of extra){
            if(clip.name==='Lie'||clip.name==='PickUp'){
                const track=clip.tracks.find(t=>t.name==='hips.position');
                if(!track)continue;
                const v=track.values;
                for(let i=0;i<v.length;i+=3){
                    v[i]*=.718;
                    v[i+1]=clip.name==='Lie'?v[i+1]*.718:.56+(v[i+1]-.881)*.718;
                    v[i+2]=(v[i+2]+.015)*.718;
                }
            }
        }
        animations=[...animations,...extra.filter(c=>!animations.some(a=>a.name===c.name))];
    }
    // В исходных клипах медведя и оленя весь скелет за цикл проходит
    // ещё 3–4,6 м мимо коллизии. Перемещает зверя только симуляция.
    if(type==='bear'||type==='stag'){
        for(const clip of animations){
            const root=clip.tracks.find(t=>t.name==='RigRoot_01.position');
            if(!root||!['Walk','Gallop'].includes(clip.name))continue;
            for(let i=3;i<root.values.length;i+=3){
                root.values[i]=root.values[0];
                root.values[i+2]=root.values[2];
            }
        }
    }
    const body=new THREE.Group();
    body.name=type;
    body.add(scene);
    const mixer=new THREE.AnimationMixer(scene);
    const actions=new Map(animations.map(clip=>[clip.name,mixer.clipAction(clip)]));
    const clips=type==='resident'?{chop:'Fishing',idle:'Idle',walk:'Walking_A',run:'Running_A',swim:'Swim',tread:'Tread',fish:'Fishing',reel:'Reel',equip:'EquipRod',dig:'Dig',plant:'Plant',harvest:'Harvest',sit:'Sit_Chair_Idle',
        wave:'Wave',pick:'PickUp',stretch:'Stretch',yawn:'Stretch',happy:'Happy',sad:'Sad',laugh:'Laugh',lie:'Lie',
        eat:'Eat',cook:'Cook',computer:'Typing',phone:'Phone',wash:'Wash',shower:'Wash',drink:'Drink',hug:'Hug',hand:'HoldHand',
        sit_eat:'SitEat',sit_cook:'SitCook',sit_computer:'SitTyping',sit_phone:'SitPhone',sit_drink:'SitDrink',sit_wave:'SitWave',sit_laugh:'SitLaugh',sit_sad:'SitSad',sit_happy:'SitHappy'}:{idle:'Idle',browse:'Eating',walk:'Walk',run:'Gallop',trick:'Trick'};
    const joints={};
    scene.traverse(node=>{
        if(node.isBone)joints[node.name]=node;
        if(node.isSkinnedMesh)node.frustumCulled=false;
    });
    // glTF bind transforms can differ from the first standing pose. Measure
    // skinned vertices in the posed skeleton before placing the feet on terrain.
    let running=actions.get('Idle');
    running.play();mixer.update(.001);scene.updateMatrixWorld(true);
    const box=new THREE.Box3().setFromObject(person?person.skin:scene,true);
    // Под костюмом или платьем часть тела жителя из редактора спрятана (ноги — в «worn-…» одежде),
    // поэтому низ ищем по всему видимому: обувь и брюки тоже стоят на земле.
    if(person){
        const v=new THREE.Vector3();let low=Infinity;
        person.root.traverse(o=>{
            if(!o.isMesh||!o.geometry?.attributes.position)return;
            for(let q=o;q&&q!==person.root.parent;q=q.parent)if(!q.visible)return;
            const n=o.geometry.attributes.position.count,step=Math.max(1,Math.floor(n/4000));
            for(let i=0;i<n;i+=step){o.getVertexPosition?o.getVertexPosition(i,v):v.fromBufferAttribute(o.geometry.attributes.position,i);v.applyMatrix4(o.matrixWorld);if(v.y<low)low=v.y;}
        });
        if(low<box.min.y)box.min.y=low;
    }
    const scale=height/(box.max.y-box.min.y);
    if(type==='resident'&&!elina&&!person&&typeof ResidentFace!=='undefined'){
        const face=ResidentFace.read(model);
        if(ResidentFace.keys.some(key=>face[key]>=0)){
            const [sheet,images]=await Promise.all([face.brows>=0?ResidentFace.artwork():null,ResidentWardrobe.assets(face,model)]);
            ResidentFace.prepare(scene,model)?.apply(face,sheet,images);
        }
    }
    if(type==='resident'&&!elina&&!person)lightResidentFace(scene);
    const expression=elina?portrait:type==='resident'&&!person&&typeof residentExpressions==='function'?residentExpressions(scene):null;
    scene.scale.setScalar(scale);
    scene.position.y=-box.min.y*scale;
    scene.rotation.y=Math.PI;
    const contactBones=type==='resident'?['hips','thighl','shinl','footl','thighr','shinr','footr','upperarmr','lowerarmr','handr','upperarml','lowerarml','handl','spine','neck'].filter(n=>joints[n]).map(n=>({
        bone:joints[n],position:new THREE.Vector3(),rotation:new THREE.Quaternion()
    })):[];
    let restoreContacts=false;
    // Живой слой (дыхание, взгляд, эмоции) только у жителей.
    const life=type==='resident'&&typeof AnimLayers!=='undefined'?AnimLayers.attach(scene,joints):null;
    // Плавное смешивание: у каждого клипа свой вес, веса плавно перетекают к выбранному клипу.
    // Ходьба, бег и стойка смешиваются дольше, чтобы шаг начинался и останавливался мягко.
    const loco=new Set(['idle','walk','run']);
    const weights=new Map([[running,1]]);
    const plantFeet=type==='resident'?null:animalFootContacts(body,height,()=>weights.get(actions.get('Idle'))||0);
    let runningName='idle',fade=.22;
    const travelPair=()=>[actions.get(clips.walk),actions.get(clips.run)];
    // Жест (помахать, обнять, потянуться…): играет один раз вместо стойки и сам заканчивается.
    let gesture=null;
    const gestureFn=n=>{const a=actions.get(clips[n]);if(!a)return false;const c=a.getClip();gesture={name:n,left:c.userData&&c.userData.loop?Math.max(3.5,c.duration):c.duration};return true;};
    if(life)life.gesture=gestureFn;
    // Сохраняем нейтральные плечи до первого действия. Расчёты пальцев
    // создаём только для тех жителей, которые действительно пользуются руками.
    const restArms={};
    if(type==='resident')for(const key of ['upperarml','lowerarml','upperarmr','lowerarmr']){
        if(joints[key])restArms[key]=joints[key].quaternion.clone();
    }
    let grip;
    return {body,joints,life,height,model,plantFeet,get grip(){return grip??=residentGrip(joints,restArms);},morph:person?((k,v)=>person.set(k,v)):null,gesture:gestureFn,has:n=>!!actions.get(clips[n]),react:kind=>expression?.react(kind),duration:name=>(actions.get(clips[name])||running).getClip().duration,play(name,rate,dt,progress,keepPose=false){
        plantFeet?.restore();
        grip?.restore();
        if(restoreContacts)for(const b of contactBones){
            b.bone.position.copy(b.position);b.bone.quaternion.copy(b.rotation);
        }
        life?.restore();
        // Неизвестное действие (клипа ещё нет) показываем стойкой, а не ломаем игру.
        if(!actions.get(clips[name]))name='idle';
        if(gesture){
            if(name!=='idle')gesture=null;
            else if((gesture.left-=dt)<=0)gesture=null;
            else name=gesture.name;
        }
        const action=actions.get(clips[name]);
        if(action!==running){
            const travel=name==='walk'||name==='run';
            const previousTravel=runningName==='walk'||runningName==='run';
            const phase=running.time/running.getClip().duration;
            if((weights.get(action)||0)<.02){action.reset();weights.set(action,weights.get(action)||0);}
            action.enabled=true;action.play();
            if(travel&&previousTravel)action.time=phase*action.getClip().duration;
            const clip=action.getClip();
            if(name==='reel'||name==='dig'||name==='equip'||name==='plant'||name==='harvest'||(clip.userData&&clip.userData.loop===false)){action.setLoop(THREE.LoopOnce,1);action.clampWhenFinished=true;}
            fade=loco.has(name)&&loco.has(runningName)?(name==='idle'?.42:travel&&previousTravel?.35:.3):.22;
            running=action;runningName=name;
        }
        action.timeScale=Math.max(.02,Math.min(2.6,rate/24));
        if(progress!==undefined){action.timeScale=0;action.time=Math.min(.999999,progress)*action.getClip().duration;}
        // Веса: экспоненциально к цели, за время fade проходит ~95% пути.
        const k=dt>0?1-Math.exp(-dt*3/fade):0;
        let sum=0;
        for(const [a,w] of weights){
            const nw=w+((a===running?1:0)-w)*k;
            if(a!==running&&nw<.004){a.stop();weights.delete(a);continue;}
            weights.set(a,nw);sum+=nw;
        }
        for(const [a,w] of weights)a.setEffectiveWeight(w/sum);
        // Ходьба и бег во время смешивания шагают в ногу.
        const [walkA,runA]=travelPair();
        if(walkA&&runA&&(running===walkA||running===runA)){
            const other=running===walkA?runA:walkA;
            if(weights.has(other)){
                const ratio=other.getClip().duration/running.getClip().duration;
                other.time=running.time*ratio;other.timeScale=running.timeScale*ratio;
            }
        }
        mixer.update(dt);expression?.update(dt);
        restoreContacts=keepPose||name==='chop'||name==='harvest'||name==='plant'||name==='dig';
        grip?.restore();
        if(restoreContacts)for(const b of contactBones){
            b.position.copy(b.bone.position);b.rotation.copy(b.bone.quaternion);
        }
        const travelWeight=((weights.get(walkA)||0)+(weights.get(runA)||0))/sum;
        if(life)life.apply(dt,(weights.get(actions.get(clips.idle))||0)/sum,travelWeight);
        return loco.has(name)?travelWeight:0;
    }};
}

function residentGrip(joints,restArms){
    const {rodgripr,rodguider,toolright}=joints;
    if(!rodgripr||!rodguider||!toolright||!joints.handl||!joints.handr)return null;
    const vec=()=>new THREE.Vector3(),quat=()=>new THREE.Quaternion();
    const basis=new THREE.Matrix4(),x=vec(),y=vec(),z=vec(),offset=vec(),rotation=quat();
    const hands={},active=[],arms=[];
    function makeHand(side){
        const sign=side==='r'?1:-1,hand=joints['hand'+side];
        const origin=rodgripr.position.clone();
        y.subVectors(rodguider.position,origin).normalize();
        x.subVectors(toolright.position,origin);
        x.addScaledVector(y,-x.dot(y)).normalize();
        origin.x*=sign;y.x*=sign;x.y*=sign;x.z*=sign;
        const frame=quat().setFromRotationMatrix(basis.makeBasis(x,y,z.crossVectors(x,y)));
        const inverse=frame.clone().invert();
        const upper=joints['upperarm'+side],lower=joints['lowerarm'+side];
        const restUpper=restArms['upperarm'+side],restLower=restArms['lowerarm'+side];
        const digits=['thumb','index','middle','ring','pinky'];
        const bones=digits.flatMap(d=>[1,2,3].map(i=>joints[d+i+side]));
        const saved=[upper,lower,hand,...bones].filter(Boolean).map(bone=>({bone,q:quat()}));
        arms.push({saved,begin});
        let dirty=false;
        function begin(){
            if(dirty)return;
            for(const b of saved)b.q.copy(b.bone.quaternion);
            dirty=true;active.push(restore);
        }
        function restore(){
            for(const b of saved)b.bone.quaternion.copy(b.q);
            dirty=false;
        }
        // Directions of the three phalanges in the palm frame. Oppose the
        // thumb, stagger the fingertips and give thinner handles a tighter curl.
        function pose(slim){
            const targets=[];
            for(let d=0;d<digits.length;d++){
                const directions=d===0?[[.76,.13,1],[-.08,-.14,1],[-.55,-.3,1]]:
                    [[.04+slim*.21,(2-d)*.09,1],[1,0,(d===4?.03:-.16)-slim*.32],
                        [d===4?.67:.32,-.07,-1]];
                let parent=quat();
                for(let i=0;i<3;i++){
                    const base=d*3,bone=bones[base+i],next=bones[base+Math.min(i+1,2)];
                    if(!bone||!next)continue;
                    const dir=vec().fromArray(directions[i]);dir.x*=sign;
                    const absolute=quat().setFromUnitVectors(next.position.clone().normalize(),dir.normalize().applyQuaternion(frame));
                    targets.push({bone,q:parent.invert().multiply(absolute)});
                    parent=absolute;
                }
            }
            return targets;
        }
        const round=pose(0),thin=pose(1);
        function close(weight=1,slim=false){
            if(weight<=0)return;
            begin();
            for(const {bone,q} of slim?thin:round)bone.quaternion.slerp(q,weight);
        }
        // У четырёх скелетов нейтральная поза кисти совпадает с локальными
        // осями костей. В свободной руке мизинец согнут сильнее указательного.
        const neutral=quat();
        function relax(curl,weight=1){
            if(weight<=0)return;
            begin();
            hand.quaternion.slerp(neutral,weight);
            for(let i=0;i<round.length;i++){
                const {bone,q}=round[i];
                const finger=Math.floor(i/3);
                const amount=curl*(finger===0?.45:.73+finger*.09)*(i%3===2?.7:1);
                bone.quaternion.slerp(rotation.identity().slerp(q,amount),weight);
            }
        }
        function point(out){return hand.localToWorld(out.copy(origin));}
        // The middle knuckle gives the anatomical direction of the hand.
        const middle=joints['middle1'+side],forearm=vec(),knuckles=vec(),wrist=vec(),roll=quat();
        // Поворот вокруг рукояти меняет положение запястья. На вытянутой
        // руке оставляем только достижимую часть поворота, иначе ладонь соскочит.
        const shoulder=vec(),radius=vec(),centre=vec(),trial=vec();
        function reachableAngle(pivot,angle){
            shoulder.setFromMatrixPosition(upper.matrixWorld);
            trial.setFromMatrixPosition(lower.matrixWorld);
            const reach=shoulder.distanceTo(trial)+trial.distanceTo(wrist)-.0001;
            centre.subVectors(pivot,shoulder);
            radius.subVectors(wrist,pivot);
            let ok=0;
            for(let i=0;i<7;i++){
                const test=i?(ok+angle)*.5:angle;
                trial.copy(radius).applyAxisAngle(y,test).add(centre);
                if(trial.lengthSq()<=reach*reach){
                    if(!i)return angle;
                    ok=test;
                }else angle=test;
            }
            return ok;
        }
        // Project the approach onto the plane normal to the shaft, then
        // solve to the palm centre. fitLimb preserves the new wrist rotation.
        function orient(axis,approach){
            y.copy(axis).normalize();x.crossVectors(y,approach);
            if(x.lengthSq()<1e-8)return false;
            x.normalize();z.crossVectors(x,y);
            rotation.setFromRotationMatrix(basis.makeBasis(x,y,z)).multiply(inverse);
            return true;
        }
        // Насколько нужно подать предмет к плечу, чтобы до него достала
        // и вторая рука. Оставляем небольшой запас для сгиба локтя.
        function assist(target,axis,approach,out){
            out.set(0,0,0);
            if(!upper||!lower||!orient(axis,approach))return out;
            upper.getWorldPosition(shoulder);
            lower.getWorldPosition(trial);
            hand.getWorldPosition(wrist);
            const reach=shoulder.distanceTo(trial)+trial.distanceTo(wrist)-.014;
            hand.getWorldScale(offset);
            offset.multiply(origin).applyQuaternion(rotation);
            out.subVectors(shoulder,target).add(offset);
            const d=out.length();
            return out.setLength(Math.max(0,d-reach));
        }
        function reach(target,axis,approach,pole,weight=1){
            if(weight<=0||!upper||!lower||!orient(axis,approach))return;
            begin();
            const local=hand.parent.getWorldQuaternion(working).invert().multiply(rotation);
            hand.quaternion.slerp(local,weight);
            const delta=point(offset).lerp(target,weight);
            // При подгонке от исходной позы клипа локоть мог переворачиваться
            // на сбросе земли. Начинаем от нейтральных плеча и предплечья.
            hand.getWorldQuaternion(rotation);
            upper.quaternion.slerp(restUpper,weight);
            lower.quaternion.slerp(restLower,weight);
            hand.quaternion.copy(lower.getWorldQuaternion(working).invert().multiply(rotation));
            delta.sub(point(trial));
            fitLimb(upper,lower,hand,delta,pole);
            if(!middle)return;
            wrist.setFromMatrixPosition(hand.matrixWorld);
            forearm.setFromMatrixPosition(lower.matrixWorld).sub(wrist).normalize().negate();
            knuckles.copy(middle.position).transformDirection(hand.matrixWorld);
            // Снимаем сгиб вокруг оси ручки, сохраняя направление хвата.
            const bend=.82*weight*knuckles.cross(forearm).dot(y);
            if(Math.abs(bend)<.001)return;
            // Preserve the current contact point during pickup and release.
            // Convert the world-space handle axis to the parent bone frame.
            const pivot=knuckles.copy(origin).applyMatrix4(hand.matrixWorld);
            const angle=reachableAngle(pivot,bend);
            y.applyQuaternion(lower.getWorldQuaternion(working).invert());
            hand.quaternion.premultiply(roll.setFromAxisAngle(y,angle));
            fitLimb(upper,lower,hand,pivot.sub(point(offset)),pole);
        }
        const working=quat();
        return {point,reach,close,relax,assist};
    }
    for(const side of ['r','l'])hands[side]=makeHand(side);
    hands.restore=()=>{while(active.length)active.pop()();};
    // Снимаем позу обеих рук до восстановления исходного клипа. При рубке
    // это особенно важно для свободной руки, в клипе она держала бы удочку.
    hands.capture=()=>{
        if(!active.length)return false;
        for(const arm of arms)for(const b of arm.saved)(b.last??=quat()).copy(b.bone.quaternion);
        return true;
    };
    hands.release=weight=>{
        for(const arm of arms){
            arm.begin();
            for(const b of arm.saved)b.bone.quaternion.slerp(b.last,weight);
        }
    };
    return hands;
}

function fishingRod(){
    const rod=new THREE.Group(), carbon=new THREE.MeshStandardMaterial({color:0x27373a,roughness:.36});
    const cork=new THREE.MeshStandardMaterial({color:0xb88b59,roughness:.88});
    const metal=new THREE.MeshStandardMaterial({color:0x9ba7aa,metalness:.55,roughness:.29});
    function tube(parent,material,r1,r2,length,y){
        const mesh=new THREE.Mesh(new THREE.CylinderGeometry(r2,r1,length,10),material);
        mesh.position.y=y;parent.add(mesh);return mesh;
    }
    tube(rod,cork,.037,.032,.36,.07);
    tube(rod,carbon,.023,.007,1.48,.99);
    tube(rod,metal,.036,.035,.09,.16);
    const reel=tube(rod,metal,.071,.071,.105,.12);
    reel.position.z=.072;reel.rotation.z=Math.PI/2;
    const crank=tube(rod,carbon,.017,.017,.11,.105);
    crank.position.set(.075,.10,.11);crank.rotation.x=.8;
    for(const y of [.42,.78,1.09,1.39,1.70]){
        const r=.024*(1-y/2)+.009;
        const guide=new THREE.Mesh(new THREE.TorusGeometry(r,.005,5,12),metal);
        guide.rotation.x=Math.PI/2;guide.position.set(0,y,r+.012);rod.add(guide);
    }
    rod.scale.set(.38,1,.38);
    return rod;
}

// A small freshwater fish suspended from the hook, with a forked tail and dorsal fin.
function makeCatchFish(){
    const fish=new THREE.Group();
    const coat=new THREE.MeshStandardMaterial({color:0xa6ad70,metalness:.18,roughness:.5});
    const body=new THREE.Mesh(new THREE.SphereGeometry(1,16,10),coat);
    body.scale.set(.22,.085,.048);fish.add(body);
    const fins=new THREE.MeshLambertMaterial({color:0xac724c,side:THREE.DoubleSide});
    function fin(points){
        const g=new THREE.BufferGeometry();
        g.setAttribute('position',new THREE.Float32BufferAttribute(points.flatMap(([x,y])=>[x,y,0]),3));
        g.computeVertexNormals();fish.add(new THREE.Mesh(g,fins));
    }
    fin([[-.17,0],[-.32,.095],[-.29,0],[-.17,0],[-.29,0],[-.32,-.08]]);
    fin([[-.08,.06],[-.055,.13],[.065,.07]]);
    const eye=new THREE.SphereGeometry(.012,7,5);
    const iris=new THREE.MeshBasicMaterial({color:0x1c2020});
    for(const side of [-1,1]){
        const e=new THREE.Mesh(eye,iris);e.position.set(.15,.027,side*.034);fish.add(e);
    }
    fish.userData.coat=coat;return fish;
}

// Reuse the same two-bone solver for driving, gardening and riding.
const fitLimb=(()=>{
    const v=()=>new THREE.Vector3(),q=()=>new THREE.Quaternion();
    const start=v(),mid=v(),end=v(),target=v(),line=v(),upper=v(),lower=v(),bend=v(),elbow=v();
    const world=q(),parent=q(),delta=q(),endRotation=q();
    function aim(bone,from,to){
        if(from.lengthSq()<1e-8||to.lengthSq()<1e-8)return;
        bone.getWorldQuaternion(world);bone.parent.getWorldQuaternion(parent);
        delta.setFromUnitVectors(from.normalize(),to.normalize());
        bone.quaternion.copy(parent.invert().multiply(delta).multiply(world));
    }
    return function fitLimb(a,b,c,offset,pole=null){
        if(offset.lengthSq()<1e-8)return;
        a.getWorldPosition(start);b.getWorldPosition(mid);c.getWorldPosition(end);
        c.getWorldQuaternion(endRotation);target.copy(end).add(offset);
        upper.subVectors(mid,start);lower.subVectors(end,mid);line.subVectors(target,start);
        const lenA=upper.length(),lenB=lower.length();
        const d=Math.max(Math.abs(lenA-lenB)+.0001,Math.min(lenA+lenB-.0001,line.length()));
        line.normalize();
        const along=(lenA*lenA-lenB*lenB+d*d)/(2*d);
        bend.copy(pole||upper).addScaledVector(line,-(pole||upper).dot(line));
        if(bend.lengthSq()<1e-8)return;
        elbow.copy(line).multiplyScalar(along).addScaledVector(bend.normalize(),Math.sqrt(Math.max(0,lenA*lenA-along*along)));
        aim(a,upper,elbow);
        b.getWorldPosition(mid);c.getWorldPosition(end);
        aim(b,end.sub(mid),target.sub(mid));
        c.quaternion.copy(c.parent.getWorldQuaternion(parent).invert().multiply(endRotation));
        c.updateWorldMatrix(false,true);
    };
})();

// Перемещение и столкновения по-прежнему определяет физика. Поза работает
// только с костями, после смешивания клипов и до отображения кадра.
function createResidentGait(actor,physics){
    const {body,joints:j,model}=actor,ground=physics.support;
    const vec=()=>new THREE.Vector3(),up=vec().set(0,1,0),normal=vec(),forward=vec(),side=vec();
    const delta=vec(),p=vec(),axis=vec(),rotation=new THREE.Quaternion(),parent=new THREE.Quaternion();
    const child=model==='elina',scale=child?actor.height/1.20:1;
    const stride=({elina:[.63*scale,1.08*scale],resident:[1.36,2.11],lina:[1.34,2.08],mark:[1.41,2.19],ilya:[1.41,2.20]})[model]||[1.38,2.14];
    // Восемь точек на подоле. На склонах поднимаем ткань с высокой
    // стороны, не меняя положения таза и коллизии жителя.
    const hems=child?Array.from({length:8},(_,i)=>({
        joint:j['hem0'+i],edge:vec().set(.28*Math.sin(i*Math.PI/4),-.401,.28*Math.cos(i*Math.PI/4))
    })):[];
    const legs=['l','r'].map(s=>{
        const foot=j['foot'+s],ankle=foot.getWorldPosition(vec());
        const neutral=foot.getWorldQuaternion(new THREE.Quaternion()).invert();
        const height=ankle.y-body.position.y;
        const probe=z=>vec().set(0,-height,z).applyQuaternion(body.quaternion).applyQuaternion(neutral);
        return {foot,thigh:j['thigh'+s],knee:j['shin'+s],target:vec(),anchor:vec(),locked:false,
            height,toe:probe(child?-.130*scale:-.156),heel:probe(child?.037*scale:.04),last:vec(),initialized:false,clearance:0};
    });
    const arms=['l','r'].map(s=>({s,sign:s==='r'?1:-1,shoulder:j['upperarm'+s],wrist:j['hand'+s],depth:null,drag:0}));
    let running=false,walking=false,active=false,yaw=0,speed=0,bank=0,lean=0,fall=0,landing=0;
    let release=0;
    function resetArms(){for(const arm of arms){arm.depth=null;arm.drag=0;}}
    function reset(){
        resetArms();release=0;
        for(const {joint} of hems)joint.scale.y=1;
        running=walking=active=false;speed=bank=lean=fall=landing=0;
        for(const leg of legs){leg.locked=leg.initialized=false;leg.clearance=0;}
    }
    function turn(bone,direction,angle){
        if(Math.abs(angle)<.0001)return;
        axis.copy(direction).applyQuaternion(bone.parent.getWorldQuaternion(parent).invert());
        bone.quaternion.premultiply(rotation.setFromAxisAngle(axis,angle));
    }
    function update(dt,measured){
        const pace=clamp(measured,0,5.5);
        const angle=body.rotation.y;
        const spin=active&&dt>0?Math.atan2(Math.sin(angle-yaw),Math.cos(angle-yaw))/dt:0;
        const accel=active&&dt>0?(pace-speed)/dt:0;
        const smooth=1-Math.exp(-dt*10);
        bank+=(clamp(-spin*pace*.016,-.17,.17)-bank)*smooth;
        lean+=(clamp(accel*.009,-.095,.11)-lean)*smooth;
        const releaseTime=.30;
        if(!active&&actor.grip?.capture())release=releaseTime;
        yaw=angle;speed=pace;active=true;
        forward.set(-Math.sin(angle),0,-Math.cos(angle));side.set(-forward.z,0,forward.x);
        running=pace>(running?2.05:2.45);
        walking=pace>(walking?.10:.18);
        const name=running?'run':walking?'walk':'idle';
        const rate=walking?24*actor.duration(name)*pace/stride[Number(running)]:24;
        const travel=actor.play(name,rate,dt,undefined,true);
        // Кисть слегка отстаёт от взмаха предплечья. Берём реальное
        // направление движения руки, включая замедление перед остановкой.
        // У Элины запаздывание запястья и сгиб каждого пальца уже есть в клипе.
        if(travel>0&&!child&&actor.grip){
            const effort=THREE.MathUtils.smoothstep(pace,.4,3.7);
            for(const hand of arms){
                hand.wrist.getWorldPosition(p).sub(hand.shoulder.getWorldPosition(delta));
                const depth=p.dot(forward);
                const velocity=hand.depth===null||dt<=0?0:(depth-hand.depth)/dt;
                hand.depth=depth;
                hand.drag+=(clamp(-velocity*.054,-.115,.115)-hand.drag)*(1-Math.exp(-dt*16));
                actor.grip[hand.s].relax(.11+effort*.28+.04*Math.abs(hand.drag)/.115,travel);
                turn(hand.wrist,side,travel*hand.drag);
                turn(hand.shoulder,forward,-hand.sign*travel*(.035+.047*effort));
            }
        }else resetArms();
        if(release>0){
            release=Math.max(0,release-dt);
            actor.grip.release(THREE.MathUtils.smoothstep(release,0,releaseTime));
        }
        if(physics.falling){
            fall+=dt;landing=0;
            for(const {joint} of hems)joint.scale.y=1;
            const lift=Math.min(1,fall*5);
            turn(j.upperarml,forward,lift*.39);turn(j.upperarmr,forward,-lift*.39);
            turn(j.spine,side,-lift*.11);
            turn(j.thighl,side,lift*.30);turn(j.shinl,side,-lift*.47);
            turn(j.thighr,side,lift*.12);turn(j.shinr,side,-lift*.31);
            for(const leg of legs){leg.locked=leg.initialized=false;leg.clearance=0;}
            return;
        }
        if(fall){landing=Math.min(.135,fall*.29);fall=0;}
        const sink=landing;
        landing*=Math.exp(-dt*11);
        turn(j.spine,side,-lean-sink*.9);
        turn(j.chest,forward,bank);
        turn(j.neck,up,clamp(spin*.024,-.17,.17));
        let lower=sink,air=Infinity;
        for(const leg of legs){
            const {thigh,knee,foot,target,anchor}=leg;
            foot.getWorldPosition(target);
            // При смешивании со стойкой маховая нога иногда движется
            // вперёд на уровне земли. Переносим её над землёй до опоры.
            const driftSpeed=leg.initialized&&dt>0?Math.hypot(target.x-leg.last.x,target.z-leg.last.z)/dt:0;
            leg.initialized=true;leg.last.copy(target);
            const clearance=.052*THREE.MathUtils.smoothstep(driftSpeed,.38,1.8);
            leg.clearance+=(clearance-leg.clearance)*(1-Math.exp(-dt*(clearance>leg.clearance?28:24)));
            const lift=target.y-body.position.y-leg.height;
            // Короткая фиксация опорной стопы в мире. При развороте отпускаем
            // её до того, как колено окажется перекручено.
            if(lift>.042||Math.abs(spin)>1.8||Math.hypot(anchor.x-target.x,anchor.z-target.z)>.115)leg.locked=false;
            if(!leg.locked&&lift<.016&&Math.abs(spin)<1){anchor.copy(target);leg.locked=true;}
            if(leg.locked){
                const drift=Math.hypot(anchor.x-target.x,anchor.z-target.z);
                const w=(1-THREE.MathUtils.smoothstep(lift,.014,.042))*(1-THREE.MathUtils.smoothstep(drift,child?.034:.018,child?.102:.075));
                target.x+=(anchor.x-target.x)*w;target.z+=(anchor.z-target.z)*w;
            }
            const x=target.x,z=target.z;
            const dx=ground(x-.10,z)-ground(x+.10,z),dz=ground(x,z-.10)-ground(x,z+.10);
            normal.set(clamp(dx,-.12,.12),.20,clamp(dz,-.12,.12)).normalize();
            const weight=1-THREE.MathUtils.smoothstep(lift,.025,.16);
            normal.lerp(up,1-weight).normalize();
            rotation.setFromUnitVectors(up,normal);
            foot.parent.getWorldQuaternion(parent);
            rotation.multiply(parent);
            foot.quaternion.premultiply(rotation.premultiply(parent.invert()));
            // Сохраняем перекат с пятки на носок и просвет при переносе ноги.
            const rise=clamp(ground(x,z)-body.position.y,-.27,.31);
            target.y=body.position.y+rise+leg.height/normal.y+Math.max(0,lift);
            foot.getWorldQuaternion(rotation);
            const toe=delta.copy(leg.toe).applyQuaternion(rotation);
            const toeY=ground(x+toe.x,z+toe.z)-toe.y;
            const heel=axis.copy(leg.heel).applyQuaternion(rotation);
            const heelY=ground(x+heel.x,z+heel.z)-heel.y;
            target.y+=clamp(Math.max(toeY,heelY)+leg.clearance-target.y,0,.12);
            leg.gap=target.y-Math.max(toeY,heelY);
            air=Math.min(air,leg.gap);
        }
        // При ходьбе хотя бы одна стопа несёт вес. На бегу сохраняем фазу полёта.
        for(const {thigh,knee,foot,target,clearance} of legs){
            if(!running&&air>0)target.y-=Math.min(air,clearance);
            const start=thigh.getWorldPosition(p),mid=knee.getWorldPosition(axis);
            const reach=start.distanceTo(mid)+mid.distanceTo(foot.getWorldPosition(delta))-.002;
            const horizontal=(start.x-target.x)**2+(start.z-target.z)**2;
            lower=Math.max(lower,start.y-target.y-Math.sqrt(Math.max(0,reach*reach-horizontal)));
        }
        if(lower>0){
            j.hips.getWorldPosition(p);p.y-=Math.min(.22,lower);
            j.hips.position.copy(j.hips.parent.worldToLocal(p));
        }
        for(const {thigh,knee,foot,target} of legs){
            delta.subVectors(target,foot.getWorldPosition(p));
            fitLimb(thigh,knee,foot,delta,forward);
        }
        for(const {joint,edge} of hems){
            joint.scale.y=1;
            joint.localToWorld(p.copy(edge));
            const lift=ground(p.x,p.z)+.024*scale-p.y;
            joint.scale.y=1-clamp(lift/(.38*scale),0,.55);
        }
    }
    return {update,reset};
}

function fitGardenContacts(actor,job,t,ground){
    const joints=actor.joints;
    const v=()=>new THREE.Vector3();
    const stance=THREE.MathUtils.smoothstep(t,.12,.39)*(1-THREE.MathUtils.smoothstep(t,.62,.94));
    const soles=['l','r'].map(s=>{
        const point=joints['foot'+s].getWorldPosition(v());
        const ankleHeight=actor.body.worldToLocal(point.clone()).y;
        point.y=ground(point.x,point.z)+ankleHeight;
        return point;
    });
    // A recessed furrow needs a deeper squat. Keep both planted feet in place
    // while lowering the pelvis; leaning the actor root would move both boots.
    const lowering=job.kind==='dig'?0:stance*Math.max(0,Math.min(.36,job.floor-job.surface+.045));
    if(lowering>0){
        const hip=joints.hips,target=hip.getWorldPosition(v());target.y-=lowering;
        hip.position.copy(hip.parent.worldToLocal(target));hip.updateWorldMatrix(false,true);
    }
    for(const [i,s] of ['l','r'].entries()){
        const foot=joints['foot'+s],p=foot.getWorldPosition(v());
        fitLimb(joints['thigh'+s],joints['shin'+s],foot,soles[i].sub(p));
    }
    // During the grip the fingers meet the crown. The terrain correction fades
    // as the harvested plant comes up towards the chest.
    if(job.kind==='dig')return;
    const grip=THREE.MathUtils.smoothstep(t,.19,.405)*(1-THREE.MathUtils.smoothstep(t,.55,.83));
    if(grip>0){
        const hand=joints.seedr.getWorldPosition(v());
        const pull=job.kind==='plant'?0:.034*THREE.MathUtils.smoothstep(t,.44,.52)+.26*THREE.MathUtils.smoothstep(t,.52,.65);
        const desired=v().set(job.x,(job.kind==='plant'?job.surface+.065:ground(job.x,job.z)+.055+pull),job.z);
        fitLimb(joints.upperarmr,joints.lowerarmr,joints.handr,desired.sub(hand).multiplyScalar(grip));
    }
    if(actor.model==='elina'&&job.kind==='plant'&&t>.55){
        const hand=joints.seedr.getWorldPosition(v());
        const rise=ground(hand.x,hand.z)+.018-hand.y;
        if(rise>0)fitLimb(joints.upperarmr,joints.lowerarmr,joints.handr,v().set(0,rise,0));
    }
}

// Сохраняем подошву, носок и пятку в стойке. На переломе рельефа
// самой низкой относительно земли может оказаться любая из этих точек.
function animalFootContacts(body,height,idleWeight){
    const paws=[],v=new THREE.Vector3(),local=new THREE.Vector3(),inverse=new THREE.Matrix4();
    body.updateMatrixWorld(true);
    body.traverse(mesh=>{
        if(!mesh.isSkinnedMesh)return;
        for(let i=0;i<mesh.geometry.attributes.position.count;i++){
            mesh.getVertexPosition(i,v).applyMatrix4(mesh.matrixWorld);
            if(v.y>height*.075)continue;
            const quadrant=(v.x<0?2:0)+(v.z<0?1:0);
            const paw=paws[quadrant]??={points:[]};
            for(let j=0;j<3;j++){
                const score=v.y+(j-1)*.62*v.z;
                if(!paw.points[j]||score<paw.points[j].score)paw.points[j]={mesh,i,score};
            }
        }
    });
    const feet=paws.filter(Boolean);
    for(const paw of feet){
        const {mesh,i}=paw.points[1],attr=mesh.geometry.attributes;
        paw.center=paw.points[1];
        paw.points=paw.points.filter((p,j,all)=>all.findIndex(q=>q.i===p.i&&q.mesh===p.mesh)===j);
        let best=0,bone;
        for(const get of ['getX','getY','getZ','getW']){
            const w=attr.skinWeight[get](i);
            if(w>best){best=w;bone=mesh.skeleton.bones[attr.skinIndex[get](i)];}
        }
        // У лошади опорная кость выше копыта. У моделей с отдельным
        // контроллером стопы нет связанной цепочки бедро–колено–лапа.
        if(bone?.name.includes('_Toe_'))bone=bone.parent;
        if(bone?.parent?.parent?.isBone&&/LegAnkle|_Foot_|_Hand_/.test(bone.name)){
            paw.leg=[bone.parent.parent,bone.parent,bone];
            paw.pose=paw.leg.map(b=>b.quaternion.clone());
        }
    }
    // Длинные хвосты лисы и волка при галопе опускаются ниже крупа.
    const tail=body.getObjectByName('Tail1'),end=body.getObjectByName('Tail8');
    const base=new THREE.Vector3(),axis=new THREE.Vector3(),up=new THREE.Vector3(0,1,0);
    const rest=new THREE.Quaternion(),rotation=new THREE.Quaternion();
    const neck=findNeck(body);
    function findNeck(root){
        let first;
        root.traverse(o=>{if(!first&&o.isBone&&/^(RigNeck1_|Neck1$|BN_Neck_00_)/.test(o.name))first=o;});
        return first;
    }
    const headRest=new THREE.Quaternion();
    let lifted=false,looking=false;
    function restore(){
        if(looking){neck.quaternion.copy(headRest);looking=false;}
        if(lifted){tail.quaternion.copy(rest);lifted=false;}
        for(const paw of feet)if(paw.applied){
            for(let j=0;j<3;j++)paw.leg[j].quaternion.copy(paw.pose[j]);
            paw.applied=false;
        }
    }
    function plantFeet(ground,a,detail=true){
        if(!a.grounded||!feet.length||a.mood==='trick')return;
        if(neck&&Math.abs(a.lead)>.002){
            headRest.copy(neck.quaternion);looking=true;
            axis.copy(up).applyQuaternion(neck.parent.getWorldQuaternion(rotation).invert());
            neck.quaternion.premultiply(rotation.setFromAxisAngle(axis,a.lead));
        }
        const standing=detail?idleWeight():0;
        let correction,lift,low;
        // В стойке передние и задние лапы могут быть на разном расстоянии
        // от гребня. Уточняем тангаж по реальным точкам опоры обеих пар.
        body.rotation.x=a.pitch;
        for(let pass=0;pass<2;pass++){
            body.updateMatrixWorld(true);
            inverse.copy(body.matrixWorld).invert();
            correction=-Infinity;lift=Infinity;low=Infinity;
            let front=-Infinity,back=-Infinity,frontZ=0,backZ=0;
            for(const paw of feet){
                paw.depth=-Infinity;paw.lift=Infinity;
                for(const point of paw.points){
                    if(!detail&&point!==paw.center)continue;
                    const {mesh,i}=point;
                    mesh.getVertexPosition(i,v).applyMatrix4(mesh.matrixWorld);
                    const depth=ground(v.x,v.z)-v.y;
                    local.copy(v).applyMatrix4(inverse);
                    if(depth>paw.depth){paw.depth=depth;paw.z=local.z;}
                    paw.lift=Math.min(paw.lift,local.y);
                }
                correction=Math.max(correction,paw.depth);
                lift=Math.min(lift,paw.lift);
                if(paw.leg&&paw.lift<height*.04)low=Math.min(low,paw.depth);
                if(paw.z<0&&paw.depth>front){front=paw.depth;frontZ=paw.z;}
                if(paw.z>0&&paw.depth>back){back=paw.depth;backZ=paw.z;}
            }
            if(pass||standing<.02||backZ-frontZ<height*.23||!Number.isFinite(front-back))break;
            const adjust=clamp((front-back)/(backZ-frontZ),-.17,.17);
            if(Math.abs(adjust)<.01)break;
            body.rotation.x+=adjust*.9*standing;
        }
        // Сохраняем высоту полёта, заданную галопом. Остальное смещение
        // делят корпус и согнутые лапы, не растягивая кости.
        const flight=a.anim==='run'?Math.max(0,lift)*Math.cos(a.pitch)*Math.cos(a.roll):0;
        const flex=standing*clamp((correction-low-.015)*.68,0,height*.092);
        const offset=clamp(correction+flight-flex,-height*.14,height*.24);
        body.position.y=a.y+offset;
        if(!detail)return;
        if(tail&&end){
            end.getWorldPosition(v);
            const depth=ground(v.x,v.z)+height*.155-v.y;
            if(depth>0){
                tail.getWorldPosition(base);
                axis.subVectors(v,base);axis.y=0;
                const turn=Math.min(.85,depth/Math.max(.05,axis.length()));
                axis.cross(up).normalize().applyQuaternion(tail.parent.getWorldQuaternion(rotation).invert());
                rest.copy(tail.quaternion);lifted=true;
                tail.quaternion.premultiply(rotation.setFromAxisAngle(axis,turn));
                tail.updateWorldMatrix(false,true);
            }
        }
        for(const paw of feet){
            if(!paw.leg||paw.lift>height*.08)continue;
            const dy=clamp(paw.depth-offset,-height*.05,height*.11);
            if(Math.abs(dy)<.006||flight>.01)continue;
            for(let j=0;j<3;j++)paw.pose[j].copy(paw.leg[j].quaternion);
            paw.applied=true;
            fitLimb(...paw.leg,v.set(0,dy,0));
        }
    }
    plantFeet.restore=restore;
    return plantFeet;
}
