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
        if(cab)state.contact?.(person,t,leaving,side);
        return smooth(t,cab?.37:.05,cab?.82:.49);
    }
    return {begin,blend,cancel(){state=null;},get state(){return state;}};
}

// Камера и курс на велосипеде и самокате. Джойстик вверх — прямо от камеры, вбок — поворот,
// и камера сама заходит за спину, поэтому дорога впереди всегда видна. Вниз — один
// разворот: курс запоминаем, иначе камера и руль гонялись бы друг за другом по кругу.
function rideView(){
    let base=null,wait=0,fast=0,last=null;
    const wrap=a=>Math.atan2(Math.sin(a),Math.cos(a));
    const push=(right,forward)=>Math.min(1,Math.hypot(right,forward));
    function heading(yaw,right,forward){
        const angle=Math.abs(Math.atan2(right,forward));
        if(push(right,forward)<.04||angle<2)base=null;
        else if(base===null&&angle>2.3)base=yaw;
        return base??yaw;
    }
    // course — куда смотрит руль, в той же системе, что и угол камеры.
    function update(yaw,...rest){
        // Камеру между кадрами повернул свайп: он поворачивает и курс, как при ходьбе.
        const swipe=last===null?0:wrap(yaw-last);
        if(Math.abs(swipe)>1e-6){if(base!==null)base+=swipe;wait=1.2;}
        return last=follow(yaw,...rest);
    }
    function follow(yaw,right,forward,course,speed,dt,touching,auto=true){
        fast+=(clamp((speed-1)/4.5,0,1)-fast)*(-Math.expm1(-dt*1.6));
        if(touching)wait=1.2;
        if(wait>0){wait=Math.max(0,wait-dt);return yaw;}
        if(!auto)return yaw;
        const moving=clamp(speed/1.4,0,1),pressure=push(right,forward);
        if(base!==null||pressure<.04){
            // Разворот и накат: плавно встаём за спину.
            // В развороте доводим и у препятствия, чтобы было видно, во что упёрся.
            if(base===null&&speed<.3)return yaw;
            const turn=wrap(course-yaw)*(-Math.expm1(-dt*2.6));
            return yaw+clamp(turn,-2.1*dt,2.1*dt)*(base===null?moving:1);
        }
        // Маленький наклон пальца не уводит с прямой.
        const angle=Math.atan2(right,forward),beyond=Math.max(0,Math.abs(angle)-.2);
        return yaw-Math.sign(angle)*Math.min(1.25,.95*beyond)*pressure*moving*dt;
    }
    return {heading,update,
        reset(){base=last=null;wait=fast=0;},
        relax(dt){base=last=null;fast*=Math.exp(-dt*4);},
        // На скорости смотрим чуть дальше вперёд, но не ниже горизонта.
        lower:pitch=>Math.max(0,Math.min(.14,pitch-.24))*fast,
        get fast(){return fast;}};
}

function rideAssets(THREE){
    const loader=new THREE.GLTFLoader(),assets=new Map();
    return function load(id){
        if(assets.has(id))return assets.get(id);
        const promise=loader.loadAsync(rideKinds[id].url+'?v=25');
        assets.set(id,promise);
        promise.catch(()=>assets.delete(id));
        return promise;
    };
}

function createRide(THREE,{resident,person,earth,field,message,closeCatalog,stop,guest,canStand,floor,water,walkTo}){
    const key='riverside.walk.ride.v1';
    const state={owned:{},riding:null,parked:{}};
    const view=rideView();
    // Глубже этого колёса не едут и транспорт не оставляем.
    const FORD=.3,wet=(x,z)=>!!water&&water(x,z)>FORD;
    let dry=null,shoreTimer=0,shake=0,going=null;
    // Ближайший берег: сначала место, где ехали посуху, потом кольцами вокруг.
    function ashore(x,z){
        if(!wet(x,z))return {x,z};
        if(dry&&Math.hypot(dry.x-x,dry.z-z)<30&&!wet(dry.x,dry.z))return dry;
        for(let r=1;r<=40;r++)for(let i=0;i<24;i++){
            const a=i*Math.PI/12,px=x+Math.sin(a)*r,pz=z+Math.cos(a)*r;
            if(water(px,pz)<0)return {x:px,z:pz};
        }
        return {x,z};
    }
    // Стоящий транспорт опирается на оба колеса и по склону, и на ровном.
    function settle(m,id,x,z,yaw,y){
        const kind=rideKinds[id],spot=ashore(x,z);
        m.rotation.order='YXZ';m.rotation.set(0,yaw,id==='bike'?.09:.05);
        m.position.set(spot.x,y,spot.z);
        if(!floor)return;
        const at=d=>floor(spot.x-Math.sin(yaw)*d,spot.z-Math.cos(yaw)*d);
        const front=at(kind.front),rear=at(kind.rear);
        const slope=(front-rear)/(kind.front-kind.rear);
        if(Math.abs(slope)<1.2){m.rotation.x=Math.atan(slope);m.position.y=rear-slope*kind.rear;}
        else m.position.y=floor(spot.x,spot.z);
    }
    const boarding=vehicleBoarding(THREE,person,()=>{
        // Если к кабине подъехали на велосипеде, убираем его до начала подъёма.
        if(state.riding)dismount();
        else cancelTransfer();
    });
    if(!guest)try{const s=JSON.parse(localStorage.getItem(key)||'{}');Object.assign(state.owned,s.owned||{});if(rideKinds[s.riding]&&state.owned[s.riding])state.riding=s.riding;
        for(const [id,at] of Object.entries(s.parked||{}))if(rideKinds[id]&&state.owned[id]&&id!==state.riding&&[at?.x,at?.y,at?.z,at?.yaw].every(Number.isFinite))state.parked[id]=at;}catch{}
    const save=()=>{try{localStorage.setItem(key,JSON.stringify({owned:state.owned,riding:state.riding,parked:state.parked}));}catch{}};
    // T5: слез — велосипед/самокат остаётся стоять там, где слезли (как трактор и машина), а не исчезает.
    // Рядом с ним круглый значок-руль: нажми — и снова едешь.
    function park(id){
        const m=models[id],world=resident.parent;
        if(guest||!m||!world)return false;
        world.attach(m);
        settle(m,id,m.position.x,m.position.z,resident.rotation.y,m.position.y);m.visible=true;m.userData.parked=true;
        state.parked[id]={x:m.position.x,y:m.position.y,z:m.position.z,yaw:resident.rotation.y};save();
        return true;
    }
    function unpark(id){
        const m=models[id];
        if(m?.userData.parked){resident.attach(m);m.userData.parked=false;m.position.set(0,0,0);m.rotation.set(0,0,0);m.visible=false;}
        delete state.parked[id];
    }
    let restored=false,parkPin=null,parkId='';
    function restoreParked(){
        if(restored||guest||!resident.parent)return;restored=true;
        for(const [id,at] of Object.entries(state.parked)){
            const m=model(id);resident.parent.attach(m);
            settle(m,id,at.x,at.z,at.yaw,at.y);m.scale.setScalar(1);m.visible=true;m.userData.parked=true;
            at.x=m.position.x;at.y=m.position.y;at.z=m.position.z;
        }
    }
    function parkedNear(){
        if(state.riding||boarding.state||going||globalThis.walkTractor?.driving||globalThis.walkAutos?.active)return null;
        const p=resident.position;let best=null,bd=7;
        for(const [id,at] of Object.entries(state.parked)){
            const d=Math.hypot(p.x-at.x,p.z-at.z);
            if(d<bd&&models[id]?.userData.parked){bd=d;best=id;}
        }
        return best;
    }
    const parkedAway=id=>Math.hypot(resident.position.x-state.parked[id].x,resident.position.z-state.parked[id].z);
    // Издалека житель сначала подходит сам, вплотную садится.
    function remount(id){
        if(!state.parked[id]||state.riding)return;
        if(walkTo&&parkedAway(id)>.7){going={id,active:walkTo(state.parked[id].x,state.parked[id].z)};return;}
        board(id);
    }
    function board(id){
        const at=state.parked[id];going=null;if(!at||state.riding)return;
        // Рядом с велосипедом могли поставить забор: тогда берём его к себе.
        if(!canStand||canStand(at.x,at.z)){resident.position.x=at.x;resident.position.z=at.z;resident.rotation.y=at.yaw;}
        mount(id);
    }
    function walkUp(){
        if(!going)return;
        const {id,active}=going;
        if(!state.parked[id]||state.riding){going=null;return;}
        const d=parkedAway(id);
        if(d<.7)board(id);
        else if(!active())going=null;
    }
    const models={};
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
    // У всех ездоков общие геометрия и текстуры, а узлы колёс и руля свои.
    const asset=guest?.asset||rideAssets(THREE);
    function prepare(o,kind){
        globalThis.VehicleFinish?.apply(o,kind===rideKinds.bike?'bike':'scooter');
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
            if(models[id]!==g)return;  // гость уже сошёл или покинул игру
            const o=prepare(gltf.scene.clone(),rideKinds[id]);
            g.add(o);
            const part=name=>o.getObjectByName(name);
            const steering=part('steering');
            g.userData.parts={
                steering,axis:steering?new THREE.Vector3().fromArray(steering.userData.axis).normalize():null,
                gripL:part('gripL'),gripR:part('gripR'),shoeL:part('shoeL'),shoeR:part('shoeR'),
                front:part('frontWheel'),rear:part('rearWheel'),
                crank:part('crank'),left:part('pedalL'),right:part('pedalR'),
                chain:part('chain'),prop:part('stand')
            };
        }).catch(()=>{
            delete models[id];resident.remove(g);
            if(guest)return;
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
    const gripAxis=new THREE.Vector3(),approach=new THREE.Vector3(),groundFoot=new THREE.Vector3();
    const probeShift=new THREE.Vector3(),up=new THREE.Vector3(0,1,0),turnHead=new THREE.Quaternion(),footQ=new THREE.Quaternion();
    const smooth=THREE.MathUtils.smoothstep,turn=Math.PI*2;
    const damp=(a,b,k,dt)=>a+(b-a)*(-Math.expm1(-k*dt));
    let steer=0,effort=0,brakeLoad=0,pushing=false,rollingSpeed=0;
    let parked=false,stand=0,stance=-1,kick=0,kickWeight=0,kickLength=2.2;
    const kickAnchor=new THREE.Vector3();
    let anchored=false;
    function resetRidePose(){
        steer=effort=brakeLoad=rollingSpeed=stand=kick=kickWeight=0;
        parked=pushing=anchored=false;
    }
    function freeSide(preferred){
        if(!canStand)return preferred;
        const yaw=resident.rotation.y,p=resident.position;
        const dx=.4*Math.cos(yaw),dz=-.4*Math.sin(yaw);
        for(const side of [preferred,-preferred]){
            if(canStand(p.x+dx*side,p.z+dz*side))return side;
        }
        return 0;
    }
    // Prefer a standing foot only after slowing right down. At a walking start
    // leave it on the ground until the other foot has taken the first load.
    function balance(kind,dt,speed,falling,remotePhase){
        if(parked&&(falling||speed>.36))parked=false;
        if(!parked&&!falling&&speed<.09&&stand<.02){
            const side=freeSide(stance);
            if(side){stance=side;parked=true;}
        }
        stand=clamp(stand+(parked?3.6:-4.2)*dt,0,1);
        effort=damp(effort,pushing?1:0,7,dt);
        brakeLoad=damp(brakeLoad,controller.braking?smooth(speed,0,2):0,9,dt);
        if(kind.seat)return;
        // A kick covers a short patch of road, with a longer recovery at speed.
        kickWeight=damp(kickWeight,pushing&&!parked?1:0,12,dt);
        if(Number.isFinite(remotePhase))kick=remotePhase;
        else if(pushing){
            kickLength=Math.max(2.2,speed/1.6);
            kick=(kick+turn*dt*speed/kickLength)%turn;
        }
        else if(kickWeight<.01)kick=0;
    }
    // Подножка: на стоянке опущена, в пути сложена назад вдоль колеса.
    function propUp(parts,up,dt){
        if(!parts.prop)return;
        const k=parts.prop.userData.up=damp(parts.prop.userData.up??0,up?1:0,9,dt);
        parts.prop.rotation.set(1.45*k,0,-.3*k);
    }
    function spin(parts,kind,path,size,dt,falling,remotePhase){
        let metres=path;
        if(falling){
            rollingSpeed*=Math.exp(-dt*.65);
            metres=rollingSpeed*dt;
        }else rollingSpeed=dt>0?path/dt:0;
        const wheel=metres/(size*kind.radius);
        if(parts.front)parts.front.rotation.x+=wheel/Math.cos(steer);
        if(parts.rear)parts.rear.rotation.x+=wheel;
        if(!parts.crank)return;
        // Wheel travel scales with tyre radius. Crank travel is in world metres
        // per revolution. A short starting gear eases into the cruising gear.
        if(Number.isFinite(remotePhase))parts.crank.rotation.x=remotePhase;
        else if(pushing){
            const gear=3.4+1.2*smooth(rollingSpeed,3.4,6.3);
            parts.crank.rotation.x=(parts.crank.rotation.x+Math.min(path/gear,dt*110/60)*turn)%turn;
        }
        parts.left.rotation.x=parts.right.rotation.x=-parts.crank.rotation.x;
        // Цепь идёт вместе со звездой: сдвиг на одно звено замыкается сам в себя.
        const links=parts.chain?.userData.linksPerRadian*parts.crank.rotation.x;
        if(links>=0)parts.chain.children[0].morphTargetInfluences[0]=links%1;
    }
    function ridingPose(m,kind,dt,support){
        const j=person.joints,parts=m.userData.parts,scale=resident.scale.y||1;
        const bike=!!kind.seat,phase=bike?parts.crank?.rotation.x||0:kick;
        const rest=smooth(stand,0,1),size=m.scale.y*scale;
        const u=kick/turn;
        const reach=bike?0:kickWeight*(1-rest);
        const liftAt=.20+.50*size/kickLength;
        const push=reach*(smooth(u,.04,.20)-smooth(u,liftAt,liftAt+.18));
        if(!push)anchored=false;
        const load=bike?effort*Math.sin(phase*2):push;
        const heightM=(person.height||1.76)*scale;
        // Hip and shoulder effort follows the pedal that is bearing weight.
        const bend=bike?.94+effort*(.035+.10*clamp(pitch*3,0,1))+.018*load-.045*brakeLoad:
            clamp((heightM-1.72)*.96,0,.26)+push*.115;
        setLift(0);
        bendTorso(j.hips,-bend);
        // В сидячем клипе подол уже лежит на коленях. Сохраняем его
        // наклон отдельно от корпуса, чтобы колени не прорезали ткань.
        if(bike&&j.skirt){
            bendTorso(j.skirt,bend-.155);
            // Между коленями убираем край от передней шины. При остановке
            // таз сдвигается к рулю, ткань нужно подобрать чуть сильнее.
            if(j.hem00)j.hem00.position.z-=.083+.072*rest;
        }
        bendTorso(j.thighl,bend);
        bendTorso(j.thighr,bend);
        bendTorso(j.neck,bend*.73);
        // Turn the shoulders with the bars so the outer arm stays in reach.
        if(j.chest&&Math.abs(steer)>.0001){
            const twist=steer*(bike?.52:.38);
            j.chest.parent.getWorldQuaternion(parentRotation);
            axis.copy(up).applyQuaternion(resident.quaternion).applyQuaternion(parentRotation.invert());
            j.chest.quaternion.premultiply(turnHead.setFromAxisAngle(axis,twist));
            j.neck.parent.getWorldQuaternion(parentRotation);
            axis.copy(up).applyQuaternion(resident.quaternion).applyQuaternion(parentRotation.invert());
            j.neck.quaternion.premultiply(turnHead.setFromAxisAngle(axis,-twist*.75));
        }
        // The eyes stay close to the horizon while the frame leans into a bend.
        axis.set(0,0,1).applyQuaternion(resident.quaternion);
        j.neck.parent.getWorldQuaternion(parentRotation);
        j.neck.quaternion.premultiply(turnHead.setFromAxisAngle(axis.applyQuaternion(parentRotation.invert()),-lean*.56));
        const anchor=bike?j.thighl:j.footl;
        resident.worldToLocal(anchor.getWorldPosition(probe));
        const height=bike?(kind.seat+.024+.006*load)*m.scale.y:
            (kind.deck-.052)*m.scale.y+person.rideFeet[0].sole;
        // Slide forward off the saddle to put a shoe down. The collision root
        // never moves with this correction. It remains the sole owner of travel.
        const shift=(bike?-.125*rest+.024*brakeLoad:-.036*push)*size;
        if(shift){
            j.hips.getWorldPosition(goal);
            goal.add(probeShift.set(0,0,shift).applyQuaternion(resident.quaternion));
            j.hips.position.copy(j.hips.parent.worldToLocal(goal));
        }
        setLift(m.position.y+height-probe.y);
        const weight=Math.max(rest,push);
        const soleIndex=stance<0?0:1;
        if(rest||reach){
            const foot=person.rideFeet[soleIndex];
            // The kick comes forward alongside the deck, travels backwards
            // during stance, then clears the surface on its return.
            const stroke=clamp((u-.2)*kickLength/size,-.06,.57);
            const z=bike?-.12:rest*-.02+(1-rest)*(-.21+stroke);
            m.localToWorld(groundFoot.set(stance*(bike?.235:.16),.03,z));
            // During the loaded part of a kick the ground owns the shoe.
            // Release on a turn that takes the foot out of reach or on coast.
            if(!bike&&pushing&&u>=.2&&u<=liftAt){
                if(!anchored||kickAnchor.distanceToSquared(groundFoot)>.12*size*size)
                    kickAnchor.copy(groundFoot);
                anchored=true;
                groundFoot.copy(kickAnchor);
            }else anchored=false;
            groundFoot.y=support(groundFoot.x,groundFoot.z)+foot.sole*scale;
            const hip=j[stance<0?'thighl':'thighr'].getWorldPosition(goal);
            const flat=(hip.x-groundFoot.x)**2+(hip.z-groundFoot.z)**2;
            const vertical=Math.sqrt(Math.max(0,(foot.length*scale*.99)**2-flat));
            const lower=clamp(hip.y-groundFoot.y-vertical,0,.29*size);
            setLift(m.position.y+height-probe.y-lower*weight/(scale*Math.cos(pitch)*Math.cos(lean)));
        }
        for(let i=0;i<2;i++){
            const sign=i?1:-1,side=i?'r':'l',foot=j['foot'+side],fit=person.rideFeet[i];
            const shoe=i?parts.shoeR:parts.shoeL;
            const grounded=sign===stance?weight:0;
            if(bike&&shoe){
                m.worldToLocal(shoe.getWorldPosition(goal));
                goal.y+=fit.sole*scale/size;
                goal.z+=.098;
            }else if(bike){
                goal.set(sign*.135,.382-sign*.163*Math.sin(phase),-.214-sign*.163*Math.cos(phase));
            }else{
                goal.set(sign*.026,kind.deck+fit.sole*scale/size,sign===stance?.109:-.109);
                if(sign===stance&&reach){
                    goal.x+=sign*.13*reach;
                    goal.z+=reach*(-.30+.51*Math.sin(u*Math.PI)*Math.sin(u*Math.PI));
                    goal.y+=.09*reach*smooth(u,.55,.76)*(1-smooth(u,.76,1));
                }
            }
            m.localToWorld(goal);
            if(grounded)goal.lerp(groundFoot,grounded);
            pole.set(sign*.11,0,-1).applyQuaternion(resident.quaternion);
            fitLimb(j['thigh'+side],j['shin'+side],foot,goal.sub(foot.getWorldPosition(probe)),pole);
            footQ.copy(resident.quaternion);
            if(grounded)footQ.slerp(rotation.setFromAxisAngle(up,resident.rotation.y),grounded);
            foot.quaternion.copy(foot.parent.getWorldQuaternion(parentRotation).invert()).multiply(footQ).multiply(fit.neutral);
        }
        const handWeight=boarding.blend(dt);
        const sideOffset=boarding.state?1-smooth(boarding.state.t,.06,.78):0;
        m.position.x=-stance*sideOffset*.34*m.scale.x;
        for(const side of ['l','r']){
            const sign=side==='l'?-1:1;
            const grip=sign<0?parts.gripL:parts.gripR;
            if(grip){
                grip.getWorldPosition(goal);
                gripAxis.set(1,0,0).transformDirection(grip.matrixWorld);
            }else{
                // Older cached GLB files have the bars baked into the frame.
                if(bike)goal.set(sign*.249,.845,-.754);
                else goal.set(sign*.172,1.129,-.380);
                m.localToWorld(goal);
                gripAxis.set(-sign,0,bike?-.10:0).transformDirection(m.matrixWorld);
            }
            pole.set(sign*.48,-1,.45).applyQuaternion(resident.quaternion);
            approach.set(0,bike?-.87:-.71,-1).transformDirection(m.matrixWorld);
            if(person.grip){
                const radius=bike?.020:.019;
                person.grip[side].reach(goal,gripAxis,approach,pole,handWeight,radius);
                person.grip[side].close(handWeight,radius);
            }
        }
    }
    function cancelTransfer(){
        const a=boarding.state;
        if(a&&a.kind!=='cab'&&a.leaving){const f=models[a.kind];f.position.x=0;if(!park(a.kind))f.visible=false;}
        boarding.cancel();
    }
    function mount(id){
        if(!state.owned[id])return;
        if(!guest&&wet(resident.position.x,resident.position.z)){message('Здесь глубокая вода.');return;}
        // Тесно с обеих сторон — садимся всё равно: ребёнок не прочтёт, почему нельзя.
        const preferred=id==='bike'?-1:1,side=freeSide(preferred)||preferred;
        if(state.riding)dismount();
        else stop();
        cancelTransfer();unpark(id);resetRidePose();going=null;dry=null;view.reset();stance=side;boarding.begin(id,false,side);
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
        if(stepOff&&m?.userData.parts){
            // На крутом склоне или у стены сходим на месте, а не остаёмся в седле.
            boarding.begin(state.riding,true,freeSide(stance)||stance);
        }
        else{
            if(boarding.state?.kind!=='cab')boarding.cancel();
            if(m&&!park(state.riding))m.visible=false;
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
    let brakePointer=null,space=false;
    function releaseBrake(){
        brakePointer=null;space=false;
        brake.classList.remove('held');
    }
    let bar,brake;
    if(!guest){
        muscles();
        addEventListener('skill-levelup',e=>{if(e.detail?.id==='sport'){muscles();message('💪 Мышцы окрепли! «Спорт» — уровень '+e.detail.level+'.');}});
        // Кнопки в «Транспорте» и кнопка «Слезть» над джойстиком.
        bar=document.createElement('div');bar.id='ride-bar';bar.hidden=true;
        // T5: те же кнопки, что у трактора и машины: тормоз — красная педаль справа внизу,
        // «слезть» — круглая дверь со стрелкой справа вверху. Без слов.
        bar.innerHTML='<span></span><button type="button" id="ride-brake" aria-label="Тормоз (пробел)" title="Тормоз (пробел)"><svg viewBox="0 0 26 22" fill="none" stroke="currentColor" stroke-width="2.5" aria-hidden="true"><circle cx="13" cy="11" r="8"/><path d="M13 6v6m0 2v2M4 3Q-2 11 4 19M22 3Q28 11 22 19"/></svg></button>'+
            '<button type="button" id="ride-exit" aria-label="Слезть" title="Слезть"><svg viewBox="0 0 40 40" fill="none" stroke="currentColor" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17 6h14v28H17"/><path d="M17 6l-7 3v22l7 3z" fill="currentColor"/><path d="M24 20h13M32 15l5 5-5 5"/></svg></button>';
        document.body.append(bar);
        parkPin=document.createElement('button');parkPin.type='button';parkPin.className='ride-park-pin';parkPin.hidden=true;
        parkPin.onclick=()=>{if(parkId)remount(parkId);};
        document.body.append(parkPin);
        brake=bar.querySelector('#ride-brake');
        bar.querySelector('#ride-exit').onclick=()=>dismount('',true);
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
        // E — сесть и слезть, как у трактора и машины.
        addEventListener('keydown',e=>{
            if(e.code!=='KeyE'||e.repeat||e.defaultPrevented||e.ctrlKey||e.metaKey||e.altKey||
                e.target.closest?.('input,textarea,select,[contenteditable]')||
                document.querySelector('dialog[open],#life-menu[open],#hero-panel:not([hidden]),#goals-panel:not([hidden]),#landscape-menu:not([hidden])'))return;
            if(state.riding)dismount('',true);
            else if(parkId&&!parkPin.hidden&&parkedAway(parkId)<2.6)remount(parkId);
            else return;
            e.preventDefault();
        });
        addEventListener('keyup',e=>{
            if(e.code!=='Space')return;
            space=false;brake.classList.toggle('held',brakePointer!==null);
        });
        addEventListener('blur',releaseBrake);
        document.addEventListener('visibilitychange',()=>{if(document.hidden)releaseBrake();});
        const css=document.createElement('style');
        css.textContent=`#ride-bar{position:static}
        #ride-bar[hidden]{display:none}
        #ride-bar span{display:none}
        #ride-bar button{position:fixed;z-index:11;display:grid;place-items:center;padding:0;cursor:pointer;-webkit-tap-highlight-color:transparent}
        #ride-bar #ride-exit{right:max(10px,env(safe-area-inset-right));top:calc(max(10px,env(safe-area-inset-top)) + 60px);
          width:46px;height:46px;border-radius:50%;border:3px solid #2f7a52;background:#fbfaf3;color:#24302a;box-shadow:0 4px 14px #0005}
        #ride-bar #ride-exit svg{width:28px;height:28px}
        #ride-bar #ride-brake{right:max(14px,env(safe-area-inset-right));bottom:calc(max(12px,env(safe-area-inset-bottom)) + 60px);
          width:clamp(64px,17vmin,92px);height:clamp(64px,17vmin,92px);border-radius:19px;touch-action:none;user-select:none;
          background:#782e24f2;color:#fff;border:1px solid #ffc9b0;box-shadow:0 3px 8px #10261a40,inset 0 1px #ffffff38,inset 0 -3px #0002}
        #ride-bar #ride-brake svg{width:34px;height:30px}
        #ride-bar #ride-brake.held{background:#ffc1a8;color:#43180d;transform:translateY(2px)}
        body:has(#life-menu[open],dialog[open],#hero-panel:not([hidden]),#goals-panel:not([hidden])) #ride-bar{display:none}`;
        document.head.append(css);
        document.addEventListener('click',e=>{
            const s=e.target.closest?.('[data-shop]');if(s?.dataset?.shop){shopClick(s);return;}
            const b=e.target.closest?.('[data-ride]');if(!b)return;
            const id=b.dataset.ride;if(!rideKinds[id])return;
            if(state.riding===id){dismount('',true);refresh();return;}
            const run=()=>{
                if(!buy(id)){refresh();return;}
                closeCatalog?.();document.activeElement?.blur?.();
                if(globalThis.objectActs?.schedule)globalThis.objectActs.schedule(rideKinds[id].name,()=>mount(id));
                else mount(id);
            };
            const kind=rideKinds[id];
            if(!state.owned[id]&&globalThis.confirmItem&&earth.family.coins>=kind.price){
                confirmItem({label:kind.name,image:'../ui/toys/'+id+'.webp',detail:'У тебя ₵ '+earth.family.coins,
                    model:async()=>{const preview=prepare((await asset(id)).scene.clone(),kind);preview.rotation.set(0,Math.PI-.67,0);return preview;},
                    action:'Купить · ₵ '+kind.price,run});
            }else run();
        });
        refresh();
    }
    // T5: в «Транспорте» и техника «Сельхозтехники», и внедорожники с площадки рядом (tractor.js farmShop,
    // street-cars.js carShop). Под картинкой — цена или зелёная галочка, если уже твоё.
    function shopItems(){
        return [...(globalThis.farmShop?.offers?.()||[]).map(o=>({key:o.kind,price:o.price,owned:o.owned})),...(globalThis.carShop?.list?.()||[])];
    }
    function shopClick(b){
        const k=b.dataset.shop,it=shopItems().find(o=>o.key===k);if(!it||it.owned)return;
        if(k.startsWith('offroad-'))globalThis.carShop?.buy(k);else globalThis.farmShop?.buy(k);
    }
    function refresh(){
        for(const b of document.querySelectorAll('[data-shop]')){
            const it=shopItems().find(o=>o.key===b.dataset.shop),small=b.querySelector('small');
            b.hidden=!it;if(!it||!small)continue;
            const text=it.owned?'✓':'₵ '+it.price;
            if(small.textContent!==text){small.textContent=text;small.classList.toggle('owned',it.owned);}
        }
        for(const b of document.querySelectorAll('[data-ride]')){
            const id=b.dataset.ride,kind=rideKinds[id],small=b.querySelector('small');
            if(small)small.textContent=state.riding===id?'Слезть':state.owned[id]?'Сесть и поехать':'Купить · ₵ '+kind.price;
        }
        bar.hidden=!state.riding;
        if(state.riding)bar.querySelector('span').textContent=(state.riding==='bike'?'🚲 ':'🛴 ')+rideKinds[state.riding].name;
    }
    if(guest)state.riding=guest.kind;
    if(state.riding){
        stance=state.riding==='scooter'?1:-1;
        model(state.riding).visible=true;
    }
    const controller={
        get riding(){return state.riding;},
        // Пока GLB не готов, поза остаётся стоячей. Не разгоняем скрытую
        // раму на спуске или от уже нажатого джойстика.
        get braking(){return !!state.riding&&(space||brakePointer!==null||!models[state.riding]?.userData.parts);},
        kinds:rideKinds,boarding,view,
        get shake(){return shake;},
        // Впереди глубоко? Из воды на берег выехать можно всегда.
        shore(x,z,nx,nz){
            if(!wet(nx,nz)||water(nx,nz)<water(x,z))return false;
            if(shoreTimer<=0)message('Впереди глубокая вода.');
            shoreTimer=4;
            return true;
        },
        bump(speed){
            if(speed<2.2||shoreTimer>3.5)return;
            shake=Math.min(1,speed/6);
        },
        // скорость шага и бега, когда едем (residentMotion в walk.js)
        gait(){
            const k=rideKinds[state.riding];if(!k)return null;
            const fit=typeof Skills!=='undefined'?Skills.bonus('sport'):1,f=road*fit;
            return {drag:k.drag,acceleration:k.acceleration,turnRate:k.turnRate,walk:k.walk*Math.max(.75,f),run:Math.max(2.2,k.run*f)};
        },
        get road(){return roadName;},
        pose(){return models[state.riding]?.userData.parts?rideKinds[state.riding].pose:'idle';},
        snapshot(){
            const parts=models[state.riding]?.userData.parts;
            if(!parts)return null;
            return {kind:state.riding,pedaling:pushing,braking:this.braking,steer,phase:parts.crank?.rotation.x??kick};
        },
        dismount,
        // Вызывается каждый кадр после выбора анимации.
        update(dt,{busy,pace=0,support,pedaling,falling,remoteSteer,remotePhase}){
            if(!guest&&(uiTimer-=dt)<=0){uiTimer=.5;refresh();}
            if(!guest){
                shoreTimer=Math.max(0,shoreTimer-dt);shake*=Math.exp(-dt*7);
                if(!state.riding)view.relax(dt);
                restoreParked();walkUp();
                for(const key in state.parked)if(models[key]?.userData.parts){
                    globalThis.VehicleFinish?.distance(models[key],resident.position);
                    propUp(models[key].userData.parts,false,dt);
                }
                const id=parkedNear(),m=id&&models[id];
                if(parkPin){
                    parkPin.hidden=!id;
                    if(id&&globalThis.WorldPins)WorldPins.set(parkPin,{icon:'wheel',label:'Сесть · '+rideKinds[id].name,at:{x:m.position.x,y:m.position.y+1.5,z:m.position.z}});
                    parkId=id||'';
                }
            }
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
                            frame.position.x=-a.side*.34*frame.scale.x*THREE.MathUtils.smoothstep(a.t,.22,.94);
                            if(!boarding.state&&!park(a.kind))frame.visible=false;
                        }
                    }
                }
                lastX=resident.position.x;lastZ=resident.position.z;return;
            }
            if(busy){dismount(busy===true?'':busy);return;}
            const kind=rideKinds[state.riding],m=models[state.riding],p=resident.position;
            if(water&&!falling&&water(p.x,p.z)<0)dry={x:p.x,z:p.z};
            if(m.userData.parts)globalThis.VehicleFinish?.detail(m,guest&&globalThis.walkResident?
                globalThis.walkResident.position.distanceToSquared(p):0);
            if(!m.userData.parts){lastX=p.x;lastZ=p.z;return;}
            if(!guest&&(roadTimer-=dt)<=0){roadTimer=.25;roadName=surfaceAt(p.x,p.z);}
            road+=((rideSurface[roadName]??.6)-road)*Math.min(1,dt*3);
            // Опыт «Спорта»: каждые 60 м езды (на велосипеде больше, чем на самокате).
            const moved=Math.hypot(p.x-lastX,p.z-lastZ);lastX=p.x;lastZ=p.z;
            if(!guest&&moved<3){distance+=moved;if(distance>=60){distance-=60;globalThis.Skills?.addXp?.('sport',state.riding==='bike'?3:2);}}
            const yaw=resident.rotation.y;
            const turn=yaw-lastYaw;
            lastYaw=yaw;
            const angularSpeed=Math.atan2(Math.sin(turn),Math.cos(turn))/Math.max(.001,dt);
            const speed=dt>0&&moved<3?moved/dt:0;
            pushing=!!pedaling&&!falling&&!this.braking&&speed>.015;
            balance(kind,dt,speed,falling,remotePhase);
            const target=clamp(Math.atan(angularSpeed*pace/9.81),-kind.lean,kind.lean)-
                (kind.seat?.11:.045)*stance*smooth(stand,0,1);
            lean+=(target-lean)*(-Math.expm1(-dt*7));
            // Size the bicycle frame to shorter legs. The same wheelbase and
            // radius must drive suspension, rotation and both contact pairs.
            const height=(person.height||1.76)*resident.scale.y;
            // Элине нужна меньшая рама, чтобы стопа доставала до педали в нижней точке.
            const size=(person.model==='elina'||person.model==='girl')?height/(kind.seat?2:1.76):kind.seat?clamp(height/1.76,.8,1):1;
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
            const parts=m.userData.parts;
            const desired=Math.atan((frontAxle-rearAxle)*angularSpeed/Math.max(.85,pace))*smooth(speed,.05,.8);
            steer=Number.isFinite(remoteSteer)?clamp(remoteSteer,-.6,.6):
                damp(steer,clamp(desired,-.48,.48),13,dt);
            if(parts.steering)parts.steering.quaternion.setFromAxisAngle(parts.axis,steer);
            propUp(parts,true,dt);
            spin(parts,kind,moved<3?moved/Math.cos(pitch):0,size,dt,falling,remotePhase);
            m.position.x=0;
            ridingPose(m,kind,dt,support);
        }
    };
    if(!guest){
        controller.guest=(actor,kind)=>createRide(THREE,{person:actor,resident:actor.body,guest:{asset,kind}});
        return controller;
    }
    // Визуальный двойник. До загрузки показываем стойку, без посадки в воздухе.
    const kind=guest.kind;
    return {
        update(dt,pace,support,pose){
            space=pose.braking;
            const ready=!!models[kind]?.userData.parts;
            person.life?.ride?.(ready?kind:null,resident.rotation.y,pace,pose.pedaling,space);
            person.play(ready?rideKinds[kind].pose:'idle',24,dt,undefined,true);
            if(ready)controller.update(dt,{pace,support,pedaling:pose.pedaling,
                remoteSteer:pose.steer,remotePhase:pose.phase});
            else{lastX=resident.position.x;lastZ=resident.position.z;lastYaw=resident.rotation.y;}
        },
        dispose(){
            if(models[kind])resident.remove(models[kind]);
            delete models[kind];
            setLift(0);
            resident.rotation.x=resident.rotation.z=0;
            person.life?.ride?.(null,resident.rotation.y,0,false,false);
        }
    };
}
