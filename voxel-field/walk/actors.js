'use strict';
// Движения людей из базы захвата движений CMU (mocap.cs.cmu.edu, свободно и для коммерческих проектов),
// перенесённые на скелет жителей скриптом retarget.py (project-files/animations/). Грузятся один раз на всех.
// upper: клип только для верха тела, ноги и таз берутся из стойки Idle.
const ResidentMotions=(()=>{
    let loading=null;
    const load=()=>loading??=fetch('models/motions.json').then(r=>r.ok?r.json():[]).catch(()=>[]);
    const legs=/^(hips|thigh[lr]|shin[lr]|foot[lr])\./;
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
    if(type==='resident'&&look&&look.base===model&&typeof Person!=='undefined'){
        try{
            person=await Person.create(model);await PersonLook.apply(person,look);
            person.holder.scale.setScalar(1);person.root.traverse(o=>{if(o.isMesh)o.castShadow=true;});
            scene=person.root;animations=[...person.clips.values()];height*=PersonLook.ratio(look);
        }catch(e){console.warn('look',e);person=null;}
    }
    if(!person)({scene,animations}=await new THREE.GLTFLoader().loadAsync('models/'+model+'.glb'));
    if(type==='resident'){
        const extra=await ResidentMotions.clips(animations.find(c=>c.name==='Idle'),animations.find(c=>c.name==='Sit_Chair_Idle'));
        animations=[...animations,...extra.filter(c=>!animations.some(a=>a.name===c.name))];
    }
    if(type==='resident'&&!person)refineResident(scene);
    const body=new THREE.Group();
    body.name=type;
    body.add(scene);
    const mixer=new THREE.AnimationMixer(scene);
    const actions=new Map(animations.map(clip=>[clip.name,mixer.clipAction(clip)]));
    const clips=type==='resident'?{chop:'Fishing',doze:'Idle',idle:'Idle',walk:'Walking_A',run:'Running_A',swim:'Swim',tread:'Tread',fish:'Fishing',reel:'Reel',equip:'EquipRod',dig:'Dig',plant:'Plant',harvest:'Harvest',sit:'Sit_Chair_Idle',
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
    if(type==='resident'&&!person&&typeof ResidentFace!=='undefined'){
        const face=ResidentFace.read(model);
        if(ResidentFace.keys.some(key=>face[key]>=0)){
            const [sheet,images]=await Promise.all([face.brows>=0?ResidentFace.artwork():null,ResidentWardrobe.assets(face,model)]);
            ResidentFace.prepare(scene,model)?.apply(face,sheet,images);
        }
    }
    const expression=type==='resident'&&!person&&typeof residentExpressions==='function'?residentExpressions(scene):null;
    scene.scale.setScalar(scale);
    scene.position.y=-box.min.y*scale;
    scene.rotation.y=Math.PI;
    const contactBones=type==='resident'?['hips','thighl','shinl','footl','thighr','shinr','footr','upperarmr','lowerarmr','handr','upperarml','lowerarml','handl','neck','spine'].filter(n=>joints[n]).map(n=>({
        bone:joints[n],position:new THREE.Vector3(),rotation:new THREE.Quaternion()
    })):[];
    let restoreContacts=false;
    // Живой слой (дыхание, взгляд, эмоции) только у жителей.
    const life=type==='resident'&&typeof AnimLayers!=='undefined'?AnimLayers.attach(scene,joints):null;
    // Плавное смешивание: у каждого клипа свой вес, веса плавно перетекают к выбранному клипу.
    // Ходьба, бег и стойка смешиваются дольше, чтобы шаг начинался и останавливался мягко.
    const loco=new Set(['idle','walk','run']);
    const weights=new Map([[running,1]]);
    let runningName='idle',fade=.22;
    const walkA=actions.get(clips.walk),runA=actions.get(clips.run);
    const stride=life&&walkA&&runA?residentStride(body,scene,joints,height):null;
    // Жест (помахать, обнять, потянуться…): играет один раз вместо стойки и сам заканчивается.
    let gesture=null;
    const gestureFn=n=>{const a=actions.get(clips[n]);if(!a)return false;const c=a.getClip();gesture={name:n,left:c.userData&&c.userData.loop?Math.max(3.5,c.duration):c.duration};return true;};
    if(life)life.gesture=gestureFn;
    const grip=type==='resident'?residentGrip(joints):null;
    return {body,joints,life,grip,height,
        locomote(dt,support,falling=false,compression=0){
            if(!stride)return this.play('idle',24,dt);
            const step=stride.advance(dt,support,falling,compression);
            this.play(step.name,step.rate,dt,undefined,false,step);
        },
        morph:person?((k,v)=>person.set(k,v)):null,gesture:gestureFn,has:n=>!!actions.get(clips[n]),react:kind=>expression?.react(kind),duration:name=>(actions.get(clips[name])||running).getClip().duration,play(name,rate,dt,progress,keepPose=false,step=null){
        grip?.restore();
        if(!step)stride?.reset();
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
        if(step){
            for(const clip of [walkA,runA])if(weights.has(clip)){
                clip.time=step.phase*clip.getClip().duration;
                clip.timeScale=0;
            }
        }else if(walkA&&runA&&(running===walkA||running===runA)){
            const other=running===walkA?runA:walkA;
            if(weights.has(other))other.time=running.time/running.getClip().duration*other.getClip().duration;
        }
        mixer.update(dt);expression?.update(dt);
        restoreContacts=!!step||keepPose||name==='chop'||name==='harvest'||name==='plant'||name==='dig';
        if(restoreContacts)for(const b of contactBones){
            b.position.copy(b.bone.position);b.rotation.copy(b.bone.quaternion);
        }
        if(life){
            const w=a=>a?(weights.get(a)||0)/sum:0;
            life.apply(dt,w(actions.get(clips.idle)),w(walkA)+w(runA),w(runA),keepPose);
            if(step&&loco.has(name))step.apply(dt);
        }
    }};
}

// Palm space: +Y follows the handle, +Z runs from wrist to knuckles.
// The left hand mirrors the authored right-hand socket across the bind plane.
function residentGrip(joints){
    const {rodgripr,rodguider,toolright}=joints;
    if(!rodgripr||!rodguider||!toolright||!joints.handl||!joints.handr)return null;
    const vec=()=>new THREE.Vector3(),quat=()=>new THREE.Quaternion();
    const basis=new THREE.Matrix4(),x=vec(),y=vec(),z=vec(),offset=vec(),rotation=quat();
    const hands={},active=[];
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
        const digits=['thumb','index','middle','ring','pinky'];
        const bones=digits.flatMap(d=>[1,2,3].map(i=>joints[d+i+side]));
        const saved=[upper,lower,hand,...bones].filter(Boolean).map(bone=>({bone,q:quat()}));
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
        function point(out){return hand.localToWorld(out.copy(origin));}
        // The middle knuckle gives the anatomical direction of the hand.
        const middle=joints['middle1'+side],forearm=vec(),knuckles=vec(),wrist=vec(),roll=quat();
        // Project the approach onto the plane normal to the shaft, then
        // solve to the palm centre. fitLimb preserves the new wrist rotation.
        function reach(target,axis,approach,pole,weight=1){
            if(weight<=0||!upper||!lower)return;
            y.copy(axis).normalize();x.crossVectors(y,approach);
            if(x.lengthSq()<1e-8)return;
            begin();
            x.normalize();z.crossVectors(x,y);
            rotation.setFromRotationMatrix(basis.makeBasis(x,y,z)).multiply(inverse);
            const local=hand.parent.getWorldQuaternion(working).invert().multiply(rotation);
            hand.quaternion.slerp(local,weight);
            const delta=point(offset).sub(target).multiplyScalar(-weight);
            fitLimb(upper,lower,hand,delta,pole);
            if(!middle)return;
            wrist.setFromMatrixPosition(hand.matrixWorld);
            forearm.setFromMatrixPosition(lower.matrixWorld).sub(wrist).normalize().negate();
            knuckles.copy(middle.position).transformDirection(hand.matrixWorld);
            // Signed bend around the handle. Fade with the grip, correcting
            // at most 15 degrees even when the forearm crosses the shaft.
            const angle=.26*weight*knuckles.cross(forearm).dot(y);
            if(Math.abs(angle)<.001)return;
            // Preserve the current contact point during pickup and release.
            // Convert the world-space handle axis to the parent bone frame.
            const pivot=knuckles.copy(origin).applyMatrix4(hand.matrixWorld);
            y.applyQuaternion(lower.getWorldQuaternion(working).invert());
            hand.quaternion.premultiply(roll.setFromAxisAngle(y,angle));
            fitLimb(upper,lower,hand,pivot.sub(point(offset)),pole);
        }
        const working=quat();
        return {point,reach,close};
    }
    for(const side of ['r','l'])hands[side]=makeHand(side);
    hands.restore=()=>{while(active.length)active.pop()();};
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

// Apply contact offsets to the articulated chains after sampling the gardening clip.
// Keep the animation's bend plane and the orientation of the ankle or wrist.
// The same analytic two-bone solve is used by both legs each frame,
// the tool grip and riders. Reuse scratch space across sequential calls.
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
    // Push into the cut with the knees and hips. Tall residents need more
    // travel to sink the same blade, particularly on the second scoop.
    const push=THREE.MathUtils.smoothstep(t,.35,.53)*(1-THREE.MathUtils.smoothstep(t,.58,.73));
    const lowering=job.kind==='dig'?
        push*THREE.MathUtils.clamp((job.reachLevel??job.surface)-job.surface+(actor.height-1.76)*.42+.024,0,.32):
        stance*Math.max(0,Math.min(.36,job.floor-job.surface+.045));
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
}

// Подъём на край. Координаты контактов остаются в мире при переносе тела.
const fitClimbContacts=(()=>{
    const target=new THREE.Vector3(),point=new THREE.Vector3(),pole=new THREE.Vector3();
    const smooth=THREE.MathUtils.smoothstep;
    return function(actor,c){
        const j=actor.joints,k=Math.min(1,c.t/c.dur);
        const dx=c.x1-c.x0,dz=c.z1-c.z0,len=Math.hypot(dx,dz);
        if(!len)return;
        const x=dx/len,z=dz/len;
        const crouch=.16*smooth(k,0,.18)*(1-smooth(k,.64,1));
        const hip=j.hips;
        hip.getWorldPosition(point).y-=crouch;
        hip.position.copy(hip.parent.worldToLocal(point));
        for(const s of ['l','r']){
            const sign=s==='l'?1:-1;
            const hand=j['hand'+s],arm=j['upperarm'+s];
            const reach=1-smooth(arm.getWorldPosition(point).y-c.y1,.45,.74);
            const grip=smooth(k,0,.16)*(1-smooth(k,.42,.7))*reach;
            if(grip>0){
                target.set(c.x1+z*.21*sign,c.y1+.045,c.z1-x*.21*sign);
                pole.set(z*sign-x,-.5,-x*sign-z);
                fitLimb(arm,j['lowerarm'+s],hand,target.sub(hand.getWorldPosition(point)).multiplyScalar(grip),pole);
            }
            const foot=j['foot'+s],lead=s==='l';
            const lift=smooth(k,lead?.12:.34,lead?.59:.78);
            const forward=smooth(k,lead?.59:.76,lead?.81:.98);
            const y=c.y0+(c.y1-c.y0)*lift+.075+.1*Math.sin(Math.PI*lift);
            target.set(c.x0+dx*forward+z*.09*sign,y,c.z0+dz*forward-x*.09*sign);
            const weight=smooth(k,0,.1)*(1-smooth(k,.94,1));
            pole.set(x,0,z);
            fitLimb(j['thigh'+s],j['shin'+s],foot,target.sub(foot.getWorldPosition(point)).multiplyScalar(weight),pole);
        }
    };
})();
