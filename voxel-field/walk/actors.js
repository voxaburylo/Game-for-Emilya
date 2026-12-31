'use strict';
// Движения людей из базы захвата движений CMU (mocap.cs.cmu.edu, свободно и для коммерческих проектов),
// перенесённые на скелет жителей скриптом retarget.py (project-files/animations/). Грузятся один раз на всех.
// upper: клип только для верха тела, ноги и таз берутся из стойки Idle.
// legs: имя клипа, из которого взять ноги и таз (быстрый бег Sprint — руки из записи CC0, ноги из Running_A).
const ResidentMotions=(()=>{
    let loading=null;
    const load=()=>loading??=fetch('models/motions.json?v=run1').then(r=>r.ok?r.json():[]).catch(()=>[]);
    const legs=/^(hips|thigh[lr]|shin[lr]|foot[lr]|skirt|hem0[0-7])\./;
    // В общих записях CMU ключицы подняты на 30–45° даже у свободной руки,
    // а повороты шеи и головы частично гасят друг друга. Перераспределяем
    // вращение внутри пары костей, сохраняя направление руки и лица.
    const fitted=new WeakMap();
    function fitGesture(source){
        if(fitted.has(source))return fitted.get(source);
        const clip=THREE.AnimationClip.parse(source);
        const parent=new THREE.Quaternion(),combined=new THREE.Quaternion();
        const direction=new THREE.Vector3(),angles=new THREE.Euler();
        function pair(a,b,side){
            const first=clip.tracks.find(t=>t.name===a+'.quaternion');
            const second=clip.tracks.find(t=>t.name===b+'.quaternion');
            if(!first||!second||first.times.length!==second.times.length||
                first.times.some((t,i)=>t!==second.times[i]))return;
            for(let i=0;i<first.values.length;i+=4){
                parent.fromArray(first.values,i).normalize();
                combined.fromArray(second.values,i).premultiply(parent).normalize();
                if(side){
                    // Ось плечевой кости в исходной позе. Ключица подаётся
                    // вперёд при вытягивании руки, вверх при подъёме локтя.
                    direction.set(side*.72,-.69,.035).applyQuaternion(combined);
                    const lift=THREE.MathUtils.smoothstep(direction.y,-.9,.72);
                    parent.setFromEuler(angles.set(0,-side*.15*direction.z,side*.30*lift,'YXZ'));
                }else{
                    parent.identity().slerp(combined,.43);
                }
                parent.toArray(first.values,i);
                combined.premultiply(parent.invert()).toArray(second.values,i);
            }
        }
        pair('neck','head',0);
        pair('shoulderl','upperarml',1);
        pair('shoulderr','upperarmr',-1);
        // У коротких записей 30 Гц встречаются скачки до 47° за ключ.
        // Сглаживаем только вращения жестов один раз при разборе записи.
        // Симметричное окно не смещает момент взмаха относительно лица.
        const span=({Wave:.16,Happy:.16,Laugh:.15,HoldHand:.13})[source.name];
        if(span)for(const track of clip.tracks){
            if(!/^(shoulder[lr]|upperarm[lr]|lowerarm[lr]|hand[lr]|neck|head)\.quaternion$/.test(track.name))continue;
            const {times,values}=track,original=values.slice(),last=times.length-1;
            for(let i=0;i<=last;i++){
                const mid=4*i;
                parent.fromArray(original,mid);
                let x=0,y=0,z=0,w=0;
                for(let j=Math.max(0,i-5);j<=Math.min(last,i+5);j++){
                    const d=Math.abs(times[i]-times[j])/span;
                    if(d>=1)continue;
                    combined.fromArray(original,4*j);
                    // q и −q означают один поворот. Согласуем полусферы.
                    const k=(1+Math.cos(Math.PI*d))*(parent.dot(combined)<0?-1:1);
                    x+=combined.x*k;y+=combined.y*k;z+=combined.z*k;w+=combined.w*k;
                }
                combined.set(x,y,z,w).normalize().toArray(values,mid);
            }
            if(source.loop){
                parent.fromArray(values).slerp(combined.fromArray(values,last*4),.5);
                parent.toArray(values,0);parent.toArray(values,4*last);
            }
        }
        fitted.set(source,clip);
        return clip;
    }
    // Для верхних клипов делаем ещё и сидячий вариант «Sit»+имя: ноги и таз из Sit_Chair_Idle.
    // У жителей с одним телом исходные движения общие, значит, и эти наборы общие.
    const sets=new WeakMap();
    function clips(idle,sit,run){
        if(!idle)return build(idle,sit,run);
        if(!sets.has(idle)){
            const set=build(idle,sit,run);sets.set(idle,set);set.catch(()=>sets.delete(idle));
        }
        return sets.get(idle);
    }
    async function build(idle,sit,run){
        const list=await load(),out=[];
        const make=(c,base,name)=>{
            const clip=fitGesture(c).clone();
            clip.name=name;
            if((c.upper||c.legs)&&base)for(const t of base.tracks)if(legs.test(t.name))clip.tracks.push(t.clone());
            clip.userData={loop:!!c.loop};
            return clip;
        };
        for(const c of list){
            if(c.legs&&!run)continue;
            out.push(make(c,c.legs?run:idle,c.name));
            if(c.upper&&sit)out.push(make(c,sit,'Sit'+c.name));
        }
        return out;
    }
    return {load,clips};
})();
// В части записей жест начинается с уже поднятой руки. Смешивание
// клипов двигает её быстрее всего на первом кадре. Подводим руки к
// текущей позе отдельно от ног, чтобы не задерживать первый шаг.
function gestureTransition(joints){
    const parts=[];
    function add(name,delay){
        const bone=joints[name];
        if(bone)parts.push({bone,delay,from:new THREE.Quaternion(),raw:new THREE.Quaternion()});
    }
    add('spine',0);add('chest',0);
    for(const side of ['l','r']){
        add('shoulder'+side,0);add('upperarm'+side,.012);
        add('lowerarm'+side,.038);add('hand'+side,.062);
        for(const key of ['thumb','index','middle','ring','pinky']){
            for(let i=1;i<=3;i++)add(key+i+side,.052+.012*i);
        }
    }
    let elapsed=0,span=0,restore=false;
    return {
        // Сначала запоминаем видимую позу, включая прерванный жест.
        // Микшеру и слоям захвата возвращаем их исходные повороты.
        prepare(duration){
            if(duration>0){
                for(const p of parts)p.from.copy(p.bone.quaternion);
                elapsed=0;
            }
            if(duration!==undefined)span=duration;
            if(restore){
                for(const p of parts)p.bone.quaternion.copy(p.raw);
                restore=false;
            }
        },
        apply(dt){
            if(!span)return;
            const next=elapsed+dt;
            if(next>=span-1e-6){span=0;return;}
            for(const p of parts){
                const q=p.bone.quaternion;
                p.raw.copy(q);
                // Доля оставшегося поворота между двумя моментами плавной
                // кривой. Цель движется на каждом кадре вместе с клипом.
                const start=span*p.delay*2;
                const a=THREE.MathUtils.smoothstep(elapsed,start,span);
                const b=THREE.MathUtils.smoothstep(next,start,span);
                q.copy(p.from.slerp(p.raw,(b-a)/(1-a)));
            }
            elapsed=next;
            restore=true;
        }
    };
}
const socialMotion=new Set(['wave','happy','laugh','sad','hug','hand','stretch','yawn',
    'sit_wave','sit_happy','sit_laugh','sit_sad']);
// Girl.glb has painted eyes and a tied ponytail. Keep all updates local to the
// actor (including a remote copy), and restore the fixed knot on every tick.
function girlSecondaryMotion(scene,body,joints){
    const eyes=[],tail=[joints.tail1,joints.tail2,joints.tail3,joints.tail4];
    scene.traverse(m=>{
        const i=m.morphTargetDictionary?.Blink;
        if(i!=null)eyes.push([m.morphTargetInfluences,i]);
    });
    const lids=value=>{for(const [weights,i] of eyes)weights[i]=value;};
    let time=0,until=2.4,age=1,lastYaw=body.rotation.y,lastHeight=body.position.y;
    const bend=tail.map(()=>({x:0,z:0,vx:0,vz:0}));
    const requestBlink=()=>{if(age>.55)until=Math.min(until,.045);};
    return {eyelids:lids,requestBlink,relax:()=>lids(0),
        react(kind){if(['smile','happy','laugh','brake','relief'].includes(kind))requestBlink();},
        update(dt){
            dt=clamp(dt,0,.1);time+=dt;until-=dt;age+=dt;
            if(until<=0){age=0;until=3.7+1.18*Math.sin(time*1.63);}
            const smooth=THREE.MathUtils.smoothstep;
            lids(smooth(age,0,.069)*(1-smooth(age,.088,.205)));
            if(!dt)return;
            const yaw=body.rotation.y-lastYaw;
            const twist=clamp(Math.atan2(Math.sin(yaw),Math.cos(yaw))/dt,-5,5);
            const rise=clamp((body.position.y-lastHeight)/dt,-3,3);
            lastYaw=body.rotation.y;lastHeight=body.position.y;
            // Derive impulses from the live stride instead of looping hair at
            // a fixed frequency. Substep the damped spring on slower phones.
            const swing=joints.thighl.quaternion.x-joints.thighr.quaternion.x;
            const steps=Math.ceil(dt*90),h=dt/steps;
            for(let step=0;step<steps;step++){
                let x=.048+Math.abs(swing)*.30+rise*.026,z=-twist*.037+swing*.18+.01*Math.sin(time*1.83);
                for(const v of bend){
                    v.vx+=((x-v.x)*248-21*v.vx)*h;
                    v.vz+=((z-v.z)*206-19*v.vz)*h;
                    v.x=clamp(v.x+h*v.vx,-.05,.24);v.z=clamp(v.z+h*v.vz,-.22,.22);
                    x=v.x*.64;z=v.z*.78;
                }
            }
            for(let i=0;i<tail.length;i++)tail[i].rotation.set(bend[i].x,0,bend[i].z);
        }};
}

async function loadForestActor(type, height, model=type, look=null, {savedFace=true,shapes=[],portraitKey,built}={}) {
    const breathe=()=>typeof personBreathe==='function'?personBreathe():null;   // шаги сборки (person.js)
    // Житель, настроенный в редакторе (people.html): та же модель, но со своим лицом, телом и одеждой.
    let person=null,scene,animations;
    // У Элины свой рост, UV, мимика и костюмы. Атлас обычных жителей
    // не применяется ни к локальному персонажу, ни к копии из сетевой игры.
    const elina=type==='resident'&&model==='elina';
    const girl=type==='resident'&&model==='girl';
    const alternate=elina&&look?.base===model&&look.costume==='rumi';
    const detail=type==='resident'&&typeof ResidentLOD!=='undefined'&&ResidentLOD.load(alternate?'elina-rumi':model);
    if(!girl&&!elina&&type==='resident'&&look&&look.base===model&&typeof Person!=='undefined'){
        try{
            person=await Person.create(model,look,{only:[...Object.keys(look.shape||{}),...shapes]});await PersonLook.apply(person,look);
            person.holder.scale.setScalar(1);person.root.traverse(o=>{if(o.isMesh)o.castShadow=true;});
            scene=person.root;animations=[...person.clips.values()];height*=PersonLook.ratio(look);
        }catch(e){console.warn('look',e);person=null;}
    }
    const custom=elina&&look?.base===model&&typeof PersonLook!=='undefined'?PersonLook.clean(look):null;
    if(!person){
        const path=(elina||girl)&&typeof PersonLook!=='undefined'?PersonLook.modelPath(model,custom):'models/'+model+'.glb';
        // Звери одного вида (две косули, два волка) разбирают файл один раз: у каждой
        // особи свои узлы и скелет, сетки и материалы общие. Жители — по-старому:
        // их сетки и материалы меняются на месте (лицо, одежда, облегчение вдали).
        if(type!=='resident'&&THREE.GLTFLoader.shared){
            const gltf=await THREE.GLTFLoader.shared(path);
            scene=THREE.GLTFLoader.cloneScene(gltf.scene);animations=gltf.animations;
        }else ({scene,animations}=await new THREE.GLTFLoader().loadAsync(path));
    }
    if(girl)height=1.314;
    let portrait=null;
    if(elina){
        height=custom?.height||1.20;
        if(typeof ElinaLook!=='undefined'){
            portrait=ElinaLook.attach(scene);
            if(custom)portrait.apply(custom);
        }
    }
    const traits=portraitKey&&typeof PersonLook!=='undefined'?PersonLook.citizen({base:model},portraitKey):null;
    if(type==='resident'){
        if(!person&&!girl&&!elina){refineResident(scene,model,traits?.shape);finishResidentCards(scene);}
        const extra=await ResidentMotions.clips(animations.find(c=>c.name==='Idle'),animations.find(c=>c.name==='Sit_Chair_Idle'),animations.find(c=>c.name==='Running_A'));
        // Только эти два жеста содержат абсолютный перенос таза взрослой модели.
        // Правим копии дорожек, общий кэш движений остаётся неизменным.
        if(elina||girl)for(const clip of extra){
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
        // Отмечаем только клипы без записанных фаланг. Собственный Wave
        // Эмилии заменяет общий клип целиком и сохраняет авторскую позу.
        const relaxed=animations.filter(c=>['Swim','Tread','Sit_Chair_Idle'].includes(c.name));
        for(const clip of [...extra,...relaxed]){
            if(clip.tracks.some(t=>t.name.startsWith('index1')))continue;
            (clip.userData??={}).fingers=clip.name.replace(/^Sit/,'');
        }
        animations=[...animations,...extra.filter(c=>!animations.some(a=>a.name===c.name))];
        if(!elina&&!girl&&typeof relaxShoulders==='function')animations.forEach(relaxShoulders);
    }
    // В исходных клипах медведя и оленя весь скелет за цикл проходит
    // ещё 3–4,6 м мимо коллизии. Перемещает зверя только симуляция.
    if(type==='bear'||type==='stag'||type==='deer'){
        for(const clip of animations){
            const root=clip.tracks.find(t=>t.name==='RigRoot_01.position');
            if(!root||!['Walk','Gallop'].includes(clip.name))continue;
            for(let i=3;i<root.values.length;i+=3){
                root.values[i]=root.values[0];
                root.values[i+2]=root.values[2];
            }
        }
    }
    await breathe();
    const body=new THREE.Group();
    body.name=type;
    body.add(scene);
    const mixer=new THREE.AnimationMixer(scene);
    const actions=new Map(animations.map(clip=>[clip.name,mixer.clipAction(clip)]));
    const clips=type==='resident'?{chop:'Fishing',idle:'Idle',walk:'Walking_A',run:'Running_A',sprint:'Sprint',swim:'Swim',tread:'Tread',fish:'Fishing',reel:'Reel',equip:'EquipRod',dig:'Dig',plant:'Plant',harvest:'Harvest',sit:'Sit_Chair_Idle',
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
        await breathe();
        const v=new THREE.Vector3();let low=Infinity;
        person.root.traverse(o=>{
            if(!o.isMesh||!o.geometry?.attributes.position)return;
            for(let q=o;q&&q!==person.root.parent;q=q.parent)if(!q.visible)return;
            const n=o.geometry.attributes.position.count,step=Math.max(1,Math.floor(n/4000));
            for(let i=0;i<n;i+=step){o.getVertexPosition?o.getVertexPosition(i,v):v.fromBufferAttribute(o.geometry.attributes.position,i);v.applyMatrix4(o.matrixWorld);if(v.y<low)low=v.y;}
        });
        if(low<box.min.y)box.min.y=low;
    }
    const scale=height/(custom?.costume==='rumi'&&portrait?ElinaLook.referenceHeight:box.max.y-box.min.y);
    if(type==='resident'&&!girl&&!elina&&!person&&savedFace&&typeof ResidentFace!=='undefined'){
        const face=ResidentFace.read(model);
        if(ResidentFace.keys.some(key=>face[key]>=0)){
            const [sheet,images]=await Promise.all([face.brows>=0?ResidentFace.artwork():null,ResidentWardrobe.assets(face,model)]);
            ResidentFace.prepare(scene,model)?.apply(face,sheet,images);
        }
    }
    await breathe();
    if(type==='resident'&&!girl&&!elina&&!person)lightResidentFace(scene,traits?.eyeColor);
    const expression=girl?girlSecondaryMotion(scene,body,joints):elina?portrait:person?.expression??(type==='resident'&&typeof residentExpressions==='function'?residentExpressions(scene):null);
    scene.scale.setScalar(scale);
    scene.position.y=-box.min.y*scale;
    scene.rotation.y=Math.PI;
    if(detail)detail.then(data=>ResidentLOD.attach(scene,joints.hips||scene,height,data));
    const contactBones=type==='resident'?['hips','thighl','shinl','footl','thighr','shinr','footr','upperarmr','lowerarmr','handr','upperarml','lowerarml','handl','spine','chest','neck','head','hem00'].filter(n=>joints[n]).map(n=>({
        bone:joints[n],position:new THREE.Vector3(),rotation:new THREE.Quaternion()
    })):[];
    let restoreContacts=false;
    // Живой слой (дыхание, взгляд, эмоции) только у жителей.
    const life=type==='resident'&&typeof AnimLayers!=='undefined'?AnimLayers.attach(scene,joints,model,expression):null;
    // После подбора век и взгляда: они ищут кромки на исходной, ещё не изменённой сетке.
    await breathe();
    person?.freeze(shapes);
    await breathe();
    // Плавное смешивание: у каждого клипа свой вес, веса плавно перетекают к выбранному клипу.
    // Ходьба, бег и стойка смешиваются дольше, чтобы шаг начинался и останавливался мягко.
    const loco=new Set(['idle','walk','run','sprint']);
    const weights=new Map([[running,1]]);
    const plantFeet=type==='resident'?null:animalFootContacts(body,height,()=>weights.get(actions.get('Idle'))||0);
    let runningName='idle',fade=.22;
    const travelPair=()=>[actions.get(clips.walk),actions.get(clips.run)];
    const steps=new Set(['walk','run','sprint']);
    // Жест (помахать, обнять, потянуться…): играет один раз вместо стойки и сам заканчивается.
    let gesture=null,transition=null;
    function gestureFn(name){
        const action=actions.get(clips[name]);
        if(!action)return false;
        const clip=action.getClip();
        const duration=clip.userData?.loop?Math.max(3.5,clip.duration):clip.duration;
        // Не обрываем начатый взмах повторным нажатием. После первого
        // движения можно попросить ещё одно, но не накопить очередь.
        if(gesture?.name===name&&socialMotion.has(name)&&!clip.userData?.loop){
            if(gesture.left<duration-.25)gesture.repeat=true;
        }else gesture={name,left:duration,fresh:true};
        return true;
    }
    if(life)life.gesture=gestureFn;
    // Сохраняем нейтральные плечи до первого действия. Расчёты пальцев
    // создаём только для тех жителей, которые действительно пользуются руками.
    const restArms={};
    if(type==='resident')for(const key of ['upperarml','lowerarml','upperarmr','lowerarmr']){
        if(joints[key])restArms[key]=joints[key].quaternion.clone();
    }
    let grip;
    const getGrip=()=>grip??=residentGrip(joints,restArms);
    // Capture once before the first clip. Shoe height and ankle orientation also
    // remain valid for a network guest who switches vehicles in mid-stride.
    const rideFeet=type==='resident'?['l','r'].map(side=>{
        const foot=joints['foot'+side],knee=joints['shin'+side],hip=joints['thigh'+side];
        const p=foot.getWorldPosition(new THREE.Vector3()),k=knee.getWorldPosition(new THREE.Vector3());
        return {neutral:foot.getWorldQuaternion(new THREE.Quaternion()).premultiply(body.quaternion.clone().invert()),
            length:k.distanceTo(p)+k.distanceTo(hip.getWorldPosition(new THREE.Vector3())),sole:p.y-body.position.y};
    }):null;
    // Житель (горожанин, сотрудник больницы, учитель, ребёнок, гость по сети) отдаётся
    // игре, когда видеокарта уже собрала его программы и скопировала картинки
    // (gpu-warm.js). Иначе кадр, где он впервые виден, замирал на 0,06–0,15 с
    // на каждую часть тела (ПК пользователя 19.12, больница). До входа в игру
    // prepareForScreen ещё нет — там всё готовит экран загрузки.
    built?.();   // дальше только ждём видеокарту: можно собирать следующего (net-crowd.js)
    if(typeof globalThis.prepareForScreen==='function')await Promise.resolve(globalThis.prepareForScreen(body)).catch(()=>{});
    // Чужой игрок ушёл (net-crowd.js): отпускаем его сетки, кости и обёртки картинок. Сами картинки
    // (Source), одежда и движения общие, ими пользуются другие: видеокарта ведёт им счёт сама.
    function dispose(){
        mixer.stopAllAction();mixer.uncacheRoot(scene);
        body.removeFromParent();
        if(person){person.dispose();return;}
        portrait?.dispose?.();
        const own=new Set();
        scene.traverse(m=>{
            if(!m.isMesh)return;
            own.add(m.geometry);
            if(m.skeleton)own.add(m.skeleton);
            if(m.isInstancedMesh)own.add(m);
            for(const material of [].concat(m.material)){
                own.add(material);
                for(const v of Object.values(material))if(v?.isTexture)own.add(v);
            }
        });
        for(const x of own)x.dispose();
    }
    return {body,joints,life,height,model,plantFeet,expression,rideFeet,dispose,
        get stridePhase(){return running.time/running.getClip().duration;},
        get strideFrequency(){return running.timeScale/running.getClip().duration;},
        get grip(){return getGrip();},morph:person&&shapes.length?((k,v)=>person.set(k,v)):null,
        // Новая причёска и цвет волос прямо на живом жителе (парикмахерская, biz-crew.js).
        haircut:person?(async s=>{person.hair(s.hairColor);await person.wardrobe({hair:s.hairStyle,hat:s.hat,glasses:s.glasses,ears:s.earrings});person.hair(s.hairColor);}):portrait?(async s=>portrait.apply(s)):null,gesture:gestureFn,has:n=>!!actions.get(clips[n]),react:kind=>expression?.react(kind),duration:name=>(actions.get(clips[name])||running).getClip().duration,play(name,rate,dt,progress,keepPose=false,entryPhase,allowGesture=!keepPose){
        // Неизвестное действие (клипа ещё нет) показываем стойкой, а не ломаем игру.
        if(!actions.get(clips[name]))name='idle';
        if(gesture){
            if(name!=='idle'||life?.riding||!allowGesture)gesture=null;
            else if((gesture.left-=dt)<=0){
                if(gesture.repeat){
                    gesture.left+=actions.get(clips[gesture.name]).getClip().duration;
                    gesture.repeat=false;gesture.fresh=true;
                }else gesture=null;
            }
        }
        if(gesture)name=gesture.name;
        const action=actions.get(clips[name]);
        // LoopOnce оставляет действие на последнем кадре. При повторе
        // запускаем клип заново даже пока его прежний вес ещё ненулевой.
        const replay=gesture?.fresh&&socialMotion.has(name)&&weights.has(action);
        if(gesture)gesture.fresh=false;
        if(type==='resident'){
            let duration;
            if(progress!==undefined||life?.riding||life?.sleeping||life?.detailed===false||(keepPose&&!allowGesture&&loco.has(name)))duration=0;
            else if(action!==running||replay){
                const enter=socialMotion.has(name),leave=socialMotion.has(runningName);
                const free=loco.has(name)||name==='sit';
                if((enter||leave)&&(enter||free)){
                    transition??=gestureTransition(joints);
                    duration=enter ? .48 : .44;
                    if(leave&&!enter&&runningName==='wave')duration=.54;
                    if(name==='stretch'||name==='yawn')duration=.64;
                    if(elina&&name==='wave'&&!replay)duration=.20;
                }else if(!free)duration=0;
            }
            transition?.prepare(duration);
        }
        plantFeet?.restore();
        grip?.restore();
        if(restoreContacts)for(const b of contactBones){
            b.bone.position.copy(b.position);b.bone.quaternion.copy(b.rotation);
        }
        life?.restore();
        if(action!==running||replay){
            const travel=steps.has(name);
            const previousTravel=steps.has(runningName);
            const phase=running.time/running.getClip().duration;
            if(replay||(weights.get(action)||0)<.02){action.reset();weights.set(action,weights.get(action)||0);}
            action.enabled=true;action.play();
            if(travel&&previousTravel)action.time=phase*action.getClip().duration;
            const clip=action.getClip();
            if(name==='reel'||name==='dig'||name==='equip'||name==='plant'||name==='harvest'||(clip.userData&&clip.userData.loop===false)){action.setLoop(THREE.LoopOnce,1);action.clampWhenFinished=true;}
            fade=loco.has(name)&&loco.has(runningName)?(name==='idle'?.42:travel&&previousTravel?.35:.3):.22;
            // Запускаем реакцию один раз при смене клипа, в том числе у сетевых копий.
            if(expression){
                const cue=name.startsWith('sit_')?name.slice(4):name;
                if(cue==='laugh'||cue==='happy'||cue==='sad'||cue==='yawn')expression.react(cue);
                if(cue==='wave'||cue==='hug')expression.react('smile');
                if(cue==='hand')expression.react('warm');
            }
            running=action;runningName=name;
        }
        // Короткие детские ноги компенсируют скорость и длиной шага.
        // Не разгоняем взмахи рук быстрее, чем успевает смениться опора.
        // Ровно 2,5 цикла в секунду при 15 Гц дают одни и те же 6 фаз.
        // В зависимости от старта между кадрами может пропадать весь полёт.
        const limit=(elina||girl)&&steps.has(name)?(name==='walk'?1.86:2.45)*action.getClip().duration:2.6;
        // Вход в шаг выбирает свободную ногу один раз. Дальше микшер
        // сам движет клип и при смене темпа синхронизирует ходьбу с бегом.
        if(entryPhase!==undefined)action.time=entryPhase*action.getClip().duration;
        action.timeScale=Math.max(.02,Math.min(limit,rate/24));
        if(progress!==undefined){action.timeScale=0;action.time=Math.min(.999999,progress)*action.getClip().duration;}
        // Веса: экспоненциально к цели, за время fade проходит ~95% пути.
        const k=dt>0?1-Math.exp(-dt*3/fade):0;
        let sum=0;
        for(const [a,w] of weights){
            const nw=w+((a===running?1:0)-w)*k;
            if(a!==running&&nw<.004){a.stop();weights.delete(a);continue;}
            weights.set(a,nw);sum+=nw;
        }
        let fingerWeight=0;
        for(const [a,w] of weights){
            a.setEffectiveWeight(w/sum);
            if(a.getClip().userData?.fingers)fingerWeight+=w;
        }
        // Ходьба и бег во время смешивания шагают в ногу.
        const [walkA,runA]=travelPair(),sprintA=actions.get(clips.sprint);
        if(steps.has(name)&&running===action)for(const other of [walkA,runA,sprintA]){
            if(other&&other!==running&&weights.has(other)){
                const ratio=other.getClip().duration/running.getClip().duration;
                other.time=running.time*ratio;other.timeScale=running.timeScale*ratio;
            }
        }
        if(type==='resident'&&name==='idle'){
            // На остановке затухает последний взмах, без ещё одного шага в воздухе.
            if(weights.has(walkA))walkA.timeScale=0;
            if(weights.has(runA))runA.timeScale=0;
            if(weights.has(sprintA))sprintA.timeScale=0;
        }
        mixer.update(dt);expression?.update(dt);
        restoreContacts=keepPose||name==='chop'||name==='harvest'||name==='plant'||name==='dig';
        grip?.restore();
        if(restoreContacts)for(const b of contactBones){
            b.position.copy(b.bone.position);b.rotation.copy(b.bone.quaternion);
        }
        const runWeight=(weights.get(runA)||0)+(weights.get(sprintA)||0),travelWeight=((weights.get(walkA)||0)+runWeight)/sum;
        if(life){
            // У Элины движение ключиц, запястий и пальцев уже записано в клипах.
            const free=!girl&&!elina&&loco.has(name)?getGrip():null;
            life.apply(dt,(weights.get(actions.get(clips.idle))||0)/sum,travelWeight,runWeight/sum,free,name,getGrip);
        }
        // Смешиваем и исходящий жест. Захват реального предмета вызывается
        // позже и имеет приоритет даже вдали от камеры.
        if(fingerWeight>0&&life?.detailed!==false){
            let accumulated=sum-fingerWeight;
            for(const [a,w] of weights){
                const clip=a.getClip(),cue=clip.userData?.fingers;
                if(!cue)continue;
                accumulated+=w;
                const hands=getGrip(),phase=a.time/clip.duration;
                hands?.l.gesture(cue,phase,w/accumulated);
                hands?.r.gesture(cue,phase,w/accumulated);
            }
        }
        transition?.apply(dt);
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
            origin.copy(baseOrigin);dirty=false;
        }
        const baseOrigin=origin.clone(),poses=new Map();
        const palmWidth=bones[3]?.position.distanceTo(bones[12]?.position||origin)||.06;
        const worldScale=hand.getWorldScale(vec()).x||1;
        // Для широкого предмета сначала смещаем центр хвата, затем решаем
        // положение запястья. Та же точка используется при размещении предмета.
        function centreFor(shape,out){
            if(typeof shape!=='number'||shape<=.013)return out.copy(baseOrigin);
            if(shape<=.02){
                // Малый сдвиг оставляет ось ведущей руки на касательной обода.
                const shift=Math.min((shape-.013)/worldScale,.075*palmWidth);
                return out.set(sign*shift,0,0).applyQuaternion(frame).add(baseOrigin);
            }
            const shift=shape/worldScale-palmWidth*.06;
            return out.set(sign*shift,0,palmWidth*.14).applyQuaternion(frame).add(baseOrigin);
        }
        // В плоскости поперёк ручки направляем фаланги по касательной
        // к окружности с запасом на подушечки. Длины берём со скелета,
        // поэтому одна и та же ручка по-разному лежит в детской и взрослой ладони.
        function wrap(shape,d){
            if(shape==='seed'){
                if(d===0)return [[.94,.22,1],[.16,.22,1],[-.22,-.10,1]];
                if(d===1)return [[.03,-.06,1],[1,.02,.27],[.33,-.06,-1]];
                return [[.29,0,1],[1,0,.43],[.61,.04,-1]];
            }
            const i=d*3;
            const pos=bones[i].position.clone().sub(centreFor(shape,vec())).applyQuaternion(inverse);
            let u=pos.x*sign,v=pos.z;
            const first=bones[i+1].position.length(),second=bones[i+2].position.length();
            if(shape==='book'){
                const half=.0155/worldScale;
                const open=THREE.MathUtils.clamp(half/palmWidth-.24,0,.14);
                if(!d)return [[1,.2,1],[.067+2*open,.05,1],[-.22+open,-.06,1]];
                const gap=half+palmWidth*(d===4?.13:.166);
                return [[(-gap-u)/first,(2-d)*.045,1],[-open,0,1],[-open,0,1]];
            }
            const pad=shape>.02?[.235,.185,.162,.135,.091]:[.203,.191,.132,.156,.15];
            const radius=shape/worldScale+palmWidth*pad[d];
            const dirs=[];
            let last=0;
            for(let k=0;k<3;k++){
                const length=k?second:first;
                let angle;
                if(!d){
                    angle=Math.atan2(-u,-v)+Math.asin(Math.min(1,radius/Math.hypot(u,v)));
                    angle=k?THREE.MathUtils.clamp(angle,last-.86,last-.09):Math.max(.58,angle);
                }else if(!k){
                    angle=THREE.MathUtils.clamp((-radius-u)/length,-.36,.41);
                }else{
                    angle=Math.atan2(u,v)+Math.PI-Math.asin(Math.min(1,radius/Math.hypot(u,v)));
                    angle=THREE.MathUtils.clamp(angle,last+.08,Math.min(3.04,last+(k===1?1.78:1.14)));
                }
                const dir=vec().set(Math.sin(angle),d?(d-2.4)*.038:(k===2?-.025:.069),Math.cos(angle)).normalize();
                dirs.push(dir.toArray());
                u+=dir.x*length;v+=dir.z*length;last=angle;
            }
            return dirs;
        }
        // Directions of the three phalanges in the palm frame. Oppose the
        // thumb, stagger the fingertips and give thinner handles a tighter curl.
        function pose(slim,shape){
            const targets=[];
            for(let d=0;d<digits.length;d++){
                const directions=shape?wrap(shape,d):d===0?[[.76,.13,1],[-.08,-.14,1],[-.55,-.3,1]]:
                    [[.04+slim*.21,(2-d)*.09,1],[1,0,(d===4?.03:-.16)-slim*.32],
                        [d===4?.67:.32,-.07,-1]];
                let parent=quat();
                for(let i=0;i<3;i++){
                    const base=d*3,bone=bones[base+i],next=bones[base+Math.min(i+1,2)];
                    if(!bone||!next)continue;
                    const dir=vec().fromArray(directions[i]);dir.x*=sign;
                    // В локальной системе предыдущей фаланги не возникает
                    // разворота вокруг оси пальца при сильном сгибе.
                    const local=dir.normalize().applyQuaternion(frame).applyQuaternion(parent.clone().invert());
                    const q=quat().setFromUnitVectors(next.position.clone().normalize(),local);
                    targets.push({bone,q});
                    parent.multiply(q);
                }
            }
            return targets;
        }
        const round=pose(0),thin=pose(1);
        function close(weight=1,shape=false){
            if(weight<=0)return;
            begin();
            let targets=shape?thin:round;
            if(typeof shape!=='boolean'&&round.length===15){
                if(!poses.has(shape))poses.set(shape,pose(0,shape));
                targets=poses.get(shape);
            }
            for(const {bone,q} of targets)bone.quaternion.slerp(q,weight);
        }
        // У четырёх скелетов нейтральная поза кисти совпадает с локальными
        // осями костей. В свободной руке мизинец согнут сильнее указательного.
        const neutral=quat(),bendAxis=vec().set(0,sign,0).applyQuaternion(frame),flex=quat();
        function relax(curl,weight=1,knuckle=0){
            if(weight<=0)return;
            begin();
            hand.quaternion.slerp(neutral,weight);
            for(let i=0;i<round.length;i++){
                const {bone,q}=round[i];
                const finger=Math.floor(i/3);
                const amount=curl*(finger===0?.45:.73+finger*.09)*(i%3===2?.7:1);
                // Убираем веер исходной позы. Основные фаланги мягко
                // сгибаются у костяшек, даже когда кончики уже расслаблены.
                if(knuckle&&i%3===0&&finger){
                    rotation.identity().slerp(q,.77);
                    rotation.premultiply(flex.setFromAxisAngle(bendAxis,knuckle*(.72+finger*.12)));
                }else rotation.identity().slerp(q,amount+(i===0?.48*knuckle:0));
                bone.quaternion.slerp(rotation,weight);
            }
        }
        // Фаза берётся из миксера, поэтому жест можно перематывать и повторять
        // на удалённом жителе. Открытие ладони и сгибание фаланг независимы.
        const smooth=THREE.MathUtils.smoothstep;
        function gesture(cue,phase,weight){
            if(weight<=0||round.length!==15)return;
            begin();
            const right=side==='r',t=phase*Math.PI*2;
            const beat=Math.sin(t+(right?0:Math.PI));
            let curl=.18+.038*beat,spread=.2,press=0;
            switch(cue){
                case 'Wave':
                    if(right){
                        const wave=smooth(phase,0,.12)*(1-smooth(phase,.75,.97));
                        spread=.16+wave*(.41+.085*Math.cos(3*t));
                        curl=.21-wave*(.16+.025*Math.sin(3*t));
                    }
                    break;
                case 'Brush':
                case 'Collar':{
                    const brush=cue==='Brush';
                    // Раскрываем пальцы перед касанием. При отводе руки
                    // сначала сгибаются кончики со стороны мизинца.
                    const touch=smooth(phase,.24,.39)*(1-smooth(phase,.54,.69));
                    curl=.19-touch*(brush?.135:.055);
                    spread=.14+touch*(brush?.22:.07);
                    break;
                }
                case 'PickUp':
                    curl=.09+.65*smooth(phase,.15,.31)*(1-smooth(phase,.78,1));
                    break;
                case 'Stretch':curl=.11-.08*Math.sin(.5*t);spread=.46;break;
                case 'Happy':curl=.20-.16*Math.sin(3*t+sign*.56);spread=.4;break;
                case 'Sad':curl=.29+.12*Math.cos(2*t+sign*.48);break;
                case 'Laugh':curl=.19+.10*Math.cos(3*t+sign*.86);break;
                case 'Lie':curl=.21+.027*beat;break;
                case 'Eat':curl=(right?.46:.25)+.08*Math.cos(3*t);break;
                case 'Cook':curl=(right?.58:.32)+.06*Math.sin(3*t);break;
                case 'Typing':
                    press=smooth(phase,.12,.21)*(1-smooth(phase,.66,.79));
                    curl=.24+.04*beat;spread=.39;
                    break;
                case 'Phone':if(right)curl=.46+.045*beat;break;
                case 'Wash':curl=.14+.095*Math.sin(5*t+sign*.48);break;
                case 'Drink':if(right)curl=.14+.33*(1-smooth(phase,.64,.88));break;
                case 'Hug':curl=.07+.2*smooth(phase,.20,.46)*(1-smooth(phase,.67,.98));break;
                case 'HoldHand':curl=.30+.10*beat;break;
                case 'Swim':curl=.11+.08*beat;spread=.12-.085*beat;break;
                case 'Tread':curl=.14+.07*Math.cos(t+sign*1.57);spread=.12;break;
            }
            for(let d=0;d<5;d++){
                const tap=press>0?press*smooth(Math.sin(t*12+d*2.3+sign*1.1),.12,.95):0;
                let bend=curl*(.76+d*.10);
                if(cue==='Brush'||cue==='Collar'){
                    bend+=.09*smooth(phase,.55-d*.017,.69-d*.017)*(1-smooth(phase,.70,.84));
                }
                if(cue==='Phone'&&right&&d===0)bend+=.12*Math.sin(3*t);
                // Сначала раскрывается указательный палец, мизинец чуть позже.
                if(cue==='Wave'&&right)bend+=.087*(smooth(phase,0,.07+d*.03)-smooth(phase,.09,.22+d*.02));
                for(let k=0;k<3;k++){
                    const {bone,q}=round[d*3+k];
                    if(d===0){
                        rotation.identity().slerp(q,.12+bend*.88+tap*.11);
                    }else if(k===0){
                        rotation.identity().slerp(q,1-spread);
                        rotation.premultiply(flex.setFromAxisAngle(bendAxis,bend*.57+tap*.24));
                    }else rotation.identity().slerp(q,(bend+tap*.14)*(k===1?1:.67));
                    bone.quaternion.slerp(rotation,weight);
                }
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
        function reach(target,axis,approach,pole,weight=1,shape){
            if(weight<=0||!upper||!lower||!orient(axis,approach))return;
            begin();
            centreFor(shape,origin);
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
            if(!middle||shape==='book')return;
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
        return {point,reach,close,relax,assist,gesture};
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
    const {joints:j,model}=actor,body=physics.root||actor.body,ground=physics.support;
    const vec=()=>new THREE.Vector3(),up=vec().set(0,1,0),normal=vec(),forward=vec(),side=vec();
    const delta=vec(),p=vec(),axis=vec(),rotation=new THREE.Quaternion(),parent=new THREE.Quaternion();
    const child=model==='elina'||model==='girl',scale=child?actor.height/1.20:1;
    const step=THREE.MathUtils.smoothstep,neutralHip=j.hips.getWorldPosition(p).y-body.position.y;
    const inverse=body.quaternion.clone().invert();
    // Восемь точек на подоле. На склонах поднимаем ткань с высокой
    // стороны, не меняя положения таза и коллизии жителя.
    const hems=model==='elina'?Array.from({length:8},(_,i)=>({
        joint:j['hem0'+i],edge:vec().set(.28*Math.sin(i*Math.PI/4),-.401,.28*Math.cos(i*Math.PI/4))
    })):[];
    // Измеряем скелет в исходной стойке, с учётом роста из редактора и масштаба ребёнка.
    const legs=['l','r'].map((s,i)=>{
        const foot=j['foot'+s],thigh=j['thigh'+s],knee=j['shin'+s];
        const ankle=foot.getWorldPosition(vec()),mid=knee.getWorldPosition(vec());
        const length=mid.distanceTo(ankle)+mid.distanceTo(thigh.getWorldPosition(p));
        const rest=ankle.sub(body.position).applyQuaternion(inverse);
        const neutral=foot.getWorldQuaternion(new THREE.Quaternion()).premultiply(inverse);
        return {foot,thigh,knee,rest,neutral,length,offset:i*.5,toe:vec(),heel:vec(),
            target:vec(),anchor:vec(),correction:vec(),lastContact:vec(),locked:false,twist:0,lift:0,pitch:0,stopPitch:0,stop:vec()};
    });
    const length=(legs[0].length+legs[1].length)*.5,size=length/.835;
    // У части обуви даже подошва привязана одновременно к стопе и голени.
    // Оставляем мягкий переход над лодыжкой, но подошву делаем жёсткой.
    // Сохраняем геометрию для переключателей детализации лица, одежды
    // и теней. Они обращаются к тому же drawRange в onBeforeRender.
    // SkinnedMesh.updateMatrixWorld также обновляет bindMatrixInverse.
    actor.body.updateMatrixWorld(true);
    if(!child)actor.body.traverse(mesh=>{
        if(!mesh.isSkinnedMesh)return;
        const {skinIndex:indices,skinWeight:weights}=mesh.geometry.attributes;
        const bones=mesh.skeleton.bones;
        if(!weights||!indices||!bones.includes(j.footl)&&!bones.includes(j.footr))return;
        let copy=null;
        for(let i=0;i<indices.count;i++){
            if(!weights.getY(i))continue;
            const a=bones[indices.getX(i)],b=bones[indices.getY(i)];
            if(!(a===j.footl&&b===j.shinl||a===j.footr&&b===j.shinr||
                 b===j.footl&&a===j.shinl||b===j.footr&&a===j.shinr))continue;
            const leg=a===j.footl||b===j.footl?legs[0]:legs[1];
            p.fromBufferAttribute(mesh.geometry.attributes.position,i).applyMatrix4(mesh.matrixWorld);
            const rigid=1-step((p.y-body.position.y)/leg.rest.y,.55,1.12);
            if(!rigid)continue;
            if(!copy)copy=weights.clone();
            const from=a===leg.knee?0:1;
            const shift=weights.getComponent(i,from)*rigid;
            copy.setComponent(i,from,weights.getComponent(i,from)-shift);
            copy.setComponent(i,1-from,weights.getComponent(i,1-from)+shift);
        }
        if(!copy)return;
        // Данные GLB загружаются на каждого жителя. Вещи из гардероба
        // могут ссылаться на один шаблон, его нужно оставить нетронутым.
        if(mesh.name.startsWith('worn-')&&mesh.onBeforeRender===THREE.Object3D.prototype.onBeforeRender)
            mesh.geometry=mesh.geometry.clone();
        mesh.geometry.setAttribute('skinWeight',copy);
    });
    // Один раз собираем нижний профиль видимой обуви в стойке. В редакторе
    // у сменных ботинок своя подошва, скрытые треугольники ног не учитываем.
    function fitSoles(){
        const profiles=[[],[]];
        actor.body.traverseVisible(mesh=>{
            if(!mesh.isSkinnedMesh)return;
            const {index,drawRange,attributes:{skinIndex,aHide}}=mesh.geometry;
            const bones=mesh.skeleton.bones;
            if(!skinIndex||!bones.includes(j.footl)&&!bones.includes(j.footr))return;
            const seen=index&&new Uint8Array(skinIndex.count);
            const end=Math.min(index?index.count:skinIndex.count,drawRange.start+drawRange.count);
            for(let k=drawRange.start;k<end;k++){
                const i=index?index.getX(k):k;
                if(seen){if(seen[i])continue;seen[i]=1;}
                if(aHide?.getX(i)>.999)continue;
                const bone=bones[skinIndex.getX(i)];
                const side=bone===j.footl||bone===j.shinl?0:bone===j.footr||bone===j.shinr?1:-1;
                if(side<0)continue;
                const leg=legs[side];
                mesh.getVertexPosition(i,p).applyMatrix4(mesh.matrixWorld).sub(body.position)
                    .applyQuaternion(inverse).sub(leg.rest);
                if(p.y<-.35*leg.rest.y)profiles[side].push({y:p.y,z:p.z});
            }
        });
        for(const [i,leg] of legs.entries()){
            const points=profiles[i];
            const {rest,toe,heel,length}=leg;
            toe.set(0,-rest.y,-length*(child?.259:.19));
            heel.set(0,-rest.y,length*(child?.074:.048));
            let front=Infinity,back=-Infinity;
            for(const q of points){front=Math.min(front,q.z);back=Math.max(back,q.z);}
            if(back-front<length*.1)continue;
            // Угол, при котором опора переходит с носка на пятку.
            // У Лины подошва в исходной позе поднята сзади почти на 2 см.
            function bottom(angle){
                const c=Math.cos(angle),s=Math.sin(angle);
                let height=Infinity,z=0,y=0;
                for(const q of points){
                    const h=q.y*c-q.z*s;
                    if(h<height){height=h;z=q.z;y=q.y;}
                }
                return {height,z,y};
            }
            let lo=-.16,hi=.16;
            for(let n=0;n<12;n++){
                const mid=(lo+hi)*.5;
                if(bottom(mid).z<(front+back)*.5)lo=mid;else hi=mid;
            }
            const pitch=(lo+hi)*.5;
            rest.y=-bottom(pitch).height;
            leg.neutral.premultiply(rotation.setFromAxisAngle(axis.set(1,0,0),pitch));
            // The rolling contact point is inside the shoe. For a riser we
            // need the actual outline, including the upturned toe box.
            leg.front=front*Math.cos(pitch)-rest.y*Math.sin(pitch);
            leg.back=back*Math.cos(pitch)-rest.y*Math.sin(pitch);
            // Для закруглённой подошвы измеряем плечо переката по высоте
            // опоры при касании пяткой и отталкивании носком.
            const lever=a=>(-rest.y*Math.cos(a)-bottom(pitch+a).height)/Math.sin(a);
            toe.set(0,-rest.y,lever(-.12));
            heel.set(0,-rest.y,lever(.07));
            const edge=bottom(pitch-.43);
            leg.tip=vec().set(0,edge.y,edge.z).applyAxisAngle(axis,pitch);
            // На входе в ложбину за носком уже начинается встречный склон.
            const rim=bottom(pitch-1.03);
            leg.rim=vec().set(0,rim.y,rim.z).applyAxisAngle(axis,pitch);
        }
    }
    fitSoles();
    // Gardening uses the same calibrated shoe orientation as walking.
    actor.workSoles=legs.map(({neutral,rest})=>({neutral,height:rest.y}));
    const arms=['l','r'].map(s=>({shoulder:j['upperarm'+s],rest:j['upperarm'+s].quaternion.clone()}));
    // Длина шага, движение плеч и перенос веса индивидуальны, но все
    // расстояния по-прежнему зависят от длины ног конкретного скелета.
    const style=({
        mark:{stride:1.025,sway:.92},
        ilya:{stride:.988,sway:.96},
        lina:{stride:.978,sway:1.1},
        elina:{stride:1,sway:1.08},girl:{stride:.99,sway:.92}
    })[model]||{stride:1,sway:1};
    let tired=0,softness=0,pivot=null,pivotTime=0,planted=false;
    let leadSide=0,pivotDest=0,pivotLag=0;
    const wrap=a=>Math.atan2(Math.sin(a),Math.cos(a));
    const settleStep=.18,stopTime=settleStep*2;
    let running=false,walking=false,active=false,yaw=0,speed=0,bank=0,lean=0,fall=0,landing=0;
    let release=0,phase=0,runMix=0,sprintMix=0,sprinting=false,stopping=0,look=0,grade=0,distance=0;
    let torsoPitch=0,turnRate=0,lastX=0,lastZ=0,brake=0;
    const course=vec();
    let lastY=body.position.y,descent=0,impactAge=0,joy=0;
    let cutTime=0,pathGrade=0,across=0,previousHip=null;
    function releaseFeet(){
        for(const leg of legs){leg.toeOff=null;leg.across=0;leg.locked=leg.leaving=leg.prepared=leg.starting=false;leg.correction.set(0,0,0);leg.twist=leg.lift=0;}
        stopping=leadSide=pivotLag=0;pivot=null;planted=false;
    }
    function reset(){
        descent=impactAge=joy=0;lastY=body.position.y;
        cutTime=release=tired=softness=torsoPitch=turnRate=brake=pathGrade=across=0;previousHip=null;
        for(const {joint} of hems)joint.scale.y=1;
        running=walking=active=sprinting=false;speed=bank=lean=fall=landing=phase=runMix=sprintMix=look=grade=distance=0;
        releaseFeet();
    }
    function turn(bone,direction,angle){
        if(Math.abs(angle)<.0001)return;
        axis.copy(direction).applyQuaternion(bone.parent.getWorldQuaternion(parent).invert());
        bone.quaternion.premultiply(rotation.setFromAxisAngle(axis,angle));
    }
    function placeFoot(leg,angle,t,stance,swing,lift){
        const {target,anchor,correction}=leg;
        let heading=angle;
        if(walking){
            if(t<=stance){
                leg.starting=false;
                if(!leg.locked){
                    if(!leg.prepared){
                        anchor.copy(target);leg.anchorYaw=angle;
                    }
                    leg.locked=true;leg.leaving=leg.prepared=false;
                }
                correction.subVectors(anchor,target);correction.y=0;
                // Support is a world-space constraint. A change in heading alone
                // must not move the loaded shoe. Reset handles map jumps.
                leg.twist=wrap(leg.anchorYaw-angle);
                heading+=leg.twist;
                target.add(correction);
                leg.lastContact.copy(target);
                leg.contactYaw=heading;
            }else{
                const keep=1-step(swing,0,.52);
                if(leg.locked){leg.leaving=true;leg.locked=false;}
                heading+=leg.twist*keep;
                target.addScaledVector(correction,keep);
                if(leg.starting){
                    // Из стойки начинаем с подъёма на месте, без замаха назад.
                    const plant=1-step(swing,.46,.86);
                    heading+=wrap(leg.idleYaw-heading)*plant;
                    target.lerp(anchor,plant);
                }else if(leg.leaving){
                    // У короткой ноги носок ещё касается земли в начале маха.
                    // На бегу он поднимается быстрее, но опора не исчезает мгновенно.
                    const plant=child?1-step(swing,.10-.06*runMix,.19-.10*runMix):1-step(swing,.035,.18);
                    heading+=Math.atan2(Math.sin(leg.contactYaw-heading),Math.cos(leg.contactYaw-heading))*plant;
                    target.lerp(leg.lastContact,plant);
                    if(!plant)leg.leaving=false;
                }
            }
        }else{
            leg.locked=leg.leaving=leg.prepared=leg.starting=false;leg.twist=0;correction.set(0,0,0);
            if(stopping>0){
                // Сначала снимаем вес, затем переносим и разворачиваем ботинок.
                // До этого даже неподвижная опора сразу принимала угол таза.
                const elapsed=stopTime-stopping;
                const u=clamp((elapsed-leg.delay)/settleStep,0,1);
                const turn=wrap(leg.stopYaw-angle);
                const span=Math.hypot(leg.stop.x-target.x,leg.stop.z-target.z)+.12*Math.abs(turn);
                const arc=Math.min(.06,length*.10)*step(span,0,.045);
                const raised=leg.delay?0:step(leg.stopLift,0,.04);
                const move=step(u,.14*(1-raised),.78);
                target.lerp(leg.stop,1-move);
                heading+=turn*(1-move);
                // Если бег прервался в полёте, нижняя стопа первой принимает вес.
                // Уже поднятая нога сразу опускается без второго замаха.
                const land=leg.delay?step(elapsed,0,.08):step(u,0,1);
                lift=leg.stopLift*(1-land)+arc*(1-.85*raised)*Math.sin(Math.PI*u);
            }
        }
        leg.lift=lift;
        return heading;
    }
    function groundFoot(leg,heading,t,stance,swing,arch,effort){
        const {foot,target,lift,rest}=leg;
        const x=target.x,z=target.z;
        const dx=ground(x-.10,z)-ground(x+.10,z),dz=ground(x,z-.10)-ground(x,z+.10);
        normal.set(clamp(dx,-.12,.12),.20,clamp(dz,-.12,.12)).normalize();
        leg.slope=-normal.dot(forward)/normal.y;
        leg.across=-normal.dot(side)/normal.y;
        normal.lerp(up,step(lift/length,.025,.18)).normalize();
        // Перекат с пятки на носок и подхват стопы при выносе колена.
        const push=.26*step(grade,.08,.42);
        const roll=.07*(1-step(t,0,.07))-.12*step(t,stance-.08,stance)+.19*step(swing,.2,1);
        const toeDown=push*(step(t,stance-.19,stance)-step(swing,0,.44))+
            (.43+.55*runMix)*arch*(1-step(swing,.2,.66));
        const pitch=walking?effort*(roll-toeDown*(child?.65:1)):leg.stopPitch*(1-step(stopTime-stopping,0,.13));
        // Вращаем вокруг точки касания в плоскости склона. Подъём пятки
        // на поперечном уклоне смещает голеностоп и вперёд, и вбок.
        if(walking){leg.stop.copy(target);leg.stopYaw=heading;}
        leg.pitch=pitch;
        const contact=pitch>0?leg.heel:leg.toe;
        rotation.setFromUnitVectors(up,normal).multiply(parent.setFromAxisAngle(up,heading));
        parent.setFromAxisAngle(axis.set(1,0,0),pitch);
        const shift=delta.copy(contact).applyQuaternion(parent).sub(contact);
        // В гору отталкиваемся самым краем носка. У изогнутой подошвы
        // край обуви опускается ниже обычной точки переката.
        let front=leg.toe;
        if(leg.tip&&pitch<0){
            const drop=p.copy(leg.tip).sub(front).applyQuaternion(parent).y;
            if(drop<0){front=leg.tip;shift.y+=drop;}
        }
        shift.applyQuaternion(rotation);
        target.addScaledVector(shift,step(lift/length,child?.04:0,.10)-1);
        rotation.multiply(parent);
        const toe=delta.copy(front).applyQuaternion(rotation);
        const heel=axis.copy(leg.heel).applyQuaternion(rotation);
        foot.quaternion.copy(foot.parent.getWorldQuaternion(parent).invert()).multiply(rotation).multiply(leg.neutral);
        let base=Math.max(ground(target.x+toe.x,target.z+toe.z)-toe.y,ground(target.x+heel.x,target.z+heel.z)-heel.y);
        // На выпуклом перегибе середина подошвы может оказаться ниже
        // поверхности, даже если пятка и носок на своих местах.
        if(Math.abs(dx)+Math.abs(dz)>.006||Math.abs(pathGrade)>.03){
            const mid=ground(target.x+(toe.x+heel.x)*.5,target.z+(toe.z+heel.z)*.5)-(toe.y+heel.y)*.5;
            base=Math.max(base,mid);
            if(leg.rim){
                const edge=p.copy(leg.rim).applyQuaternion(rotation);
                base=Math.max(base,ground(target.x+edge.x,target.z+edge.z)-edge.y);
            }
        }
        target.y=body.position.y+clamp(base-body.position.y,rest.y-.27,rest.y+.31)+lift;
        if(walking)leg.stop.y=target.y;
    }
    // При развороте на месте сначала переступает внешняя нога, вторая
    // не поворачивается вместе с корпусом, пока на неё приходится вес.
    function pivotFeet(dt,angle){
        if(walking||stopping>0){
            planted=false;pivot=null;
            // Если ввод движения прервал разворот, корпус завершает его уже
            // во время первого шага без скачка таза или задержки управления.
            pivotLag-=clamp(pivotLag,-dt*7,dt*7);
            turn(j.hips,up,pivotLag);
            turn(j.chest,up,clamp(-pivotLag,-.13,.13));
            return;
        }
        if(!planted){
            pivotLag=0;
            for(const leg of legs)leg.idleYaw=angle;
            planted=true;
        }
        if(!pivot){
            const l=wrap(angle-legs[0].idleYaw),r=wrap(angle-legs[1].idleYaw);
            if(Math.max(Math.abs(l),Math.abs(r))<.13)return;
            pivot=legs[Math.abs(l)===Math.abs(r)?(l>0?0:1):Math.abs(l)>Math.abs(r)?0:1];
            pivotTime=0;
            pivot.startYaw=pivot.idleYaw;
        }
        // Даже при резком развороте на 180° опорная нога остаётся в мире.
        // Переставляем свободную не дальше одного шага от опорной.
        const support=pivot===legs[0]?legs[1]:legs[0];
        const arc=wrap(angle-support.idleYaw);
        const reach=clamp(arc,-Math.PI/3,Math.PI/3);
        const starting=pivotTime===0;
        pivotTime=Math.min(1,pivotTime+dt/.14);
        // До касания пяткой фиксируем цель. Последующая смена направления
        // переносится на следующий шаг, пока вторая нога держит вес.
        if(starting||pivotTime<.74)pivotDest=support.idleYaw+reach;
        pivot.idleYaw=pivot.startYaw+wrap(pivotDest-pivot.startYaw)*step(pivotTime,.22,.78);
        if(pivotTime===1)pivot=null;
        // Если стопы отстали от направления ввода, таз следует за опорами.
        // Возвращаем взгляд первым, не задерживая сам поворот коллизии.
        const centre=legs[0].idleYaw+.5*wrap(legs[1].idleYaw-legs[0].idleYaw);
        const lead=wrap(angle-centre),lag=clamp(lead,-.39,.39)-lead;
        pivotLag=lag;
        if(Math.abs(lag)>.0001){
            turn(j.hips,up,lag);
            turn(j.chest,up,clamp(-lag,-.13,.13));
            forward.applyAxisAngle(up,lag);
            side.applyAxisAngle(up,lag);
        }
    }
    function pivotFoot(leg){
        const u=leg===pivot?pivotTime:0;
        const heading=leg.idleYaw;
        const c=Math.cos(heading),s=Math.sin(heading);
        leg.target.x=body.position.x+leg.rest.x*c+leg.rest.z*s;
        leg.target.z=body.position.z-leg.rest.x*s+leg.rest.z*c;
        const width=u?Math.abs(wrap(pivotDest-leg.startYaw)):0;
        leg.lift=length*(.043+.04*step(width,.16,.78))*Math.sin(Math.PI*u)**2;
        return heading;
    }

    // Опору ставим на плоскую проступь. При подъёме пятка поднимается до
    // переноса вперёд, при спуске носок опускается после пересечения края.
    function treadCenter(leg,depth,facing){
        const offset=facing*(leg.toe.z+leg.heel.z)*.5;
        const edge=facing>0?(leg.front??leg.toe.z):(leg.back??leg.heel.z);
        // On narrow steps let the lower end overhang, never the uphill end.
        return depth*.5+Math.min(offset,depth*.5+facing*edge-.008*size);
    }
    function stepFoot(leg,stair,direction,u,free){
        const {dx,dz,depth,rise,along,y}=stair;
        const x0=body.position.x,z0=body.position.z;
        const center=treadCenter(leg,depth,direction)-along;
        const sideOffset=leg.rest.x*direction;
        const x=x0+dx*center-dz*sideOffset,z=z0+dz*center+dx*sideOffset;
        // Shift the swing later going up so the toe clears the riser,
        // earlier going down so the heel clears it before descending.
        const stride=free?direction*depth*(2*step(u,direction>0?.14:.025,direction>0?.975:.86)-1):0;
        leg.target.set(x+dx*stride,y+leg.rest.y,z+dz*stride);
        leg.pitch=leg.slope=leg.lift=0;
        if(free){
            const prev=ground(x-dx*direction*depth,z-dz*direction*depth)-y;
            const next=ground(x+dx*direction*depth,z+dz*direction*depth)-y;
            const takeoff=direction>0?step(u,0,.24):step(u,.31,.60);
            const landing=direction>0?step(u,.27,.59):step(u,.71,1);
            // Вверх носок поднимается над ребром ступени. Вниз человек
            // отталкивается с носка, ставит ногу носком вперёд и только
            // потом опускает пятку на проступь.
            leg.pitch=direction>0?.225*Math.sin(Math.PI*u)**2:-.42*step(u,0,.15)*(1-step(u,.75,1));
            leg.lift=length*.083*Math.sin(Math.PI*u)**2;
            leg.target.y+=clamp(prev,-rise,rise)*(1-takeoff)+clamp(next,-rise,rise)*landing+leg.lift;
            if(leg.pitch<0){
                // Поворачиваем стопу вокруг носка, пока она у самой ступени.
                parent.setFromAxisAngle(axis.set(1,0,0),leg.pitch);
                const shift=delta.copy(leg.toe).applyQuaternion(parent).sub(leg.toe).applyQuaternion(body.quaternion);
                leg.target.addScaledVector(shift,step(leg.lift/length,0,.10)-1);
            }
        }
        leg.stop.copy(leg.target);leg.stopYaw=body.rotation.y;
        leg.foot.quaternion.copy(leg.foot.parent.getWorldQuaternion(parent).invert())
            .multiply(body.quaternion).multiply(rotation.setFromAxisAngle(axis.set(1,0,0),leg.pitch)).multiply(leg.neutral);
        leg.toeOff=null;leg.locked=leg.leaving=leg.prepared=false;leg.twist=0;leg.correction.set(0,0,0);
    }
    // При остановке на лестнице возвращаем обе ноги на одну ступень.
    // Точки носка и пятки не должны нащупать соседние ступеньки.
    function restOnTread(leg,stair,angle){
        const {dx,dz,depth,along,y}=stair;
        const heading=planted?pivotFoot(leg):angle;
        const x=Math.cos(heading)*leg.rest.x,z=-Math.sin(heading)*leg.rest.x;
        const facing=-Math.sin(heading)*dx-Math.cos(heading)*dz;
        const center=treadCenter(leg,depth,facing)-along-(x*dx+z*dz);
        leg.target.set(body.position.x+x+dx*center,y+leg.rest.y,body.position.z+z+dz*center);
        if(stopping){
            const u=step(stopTime-stopping,leg.delay,leg.delay+settleStep);
            leg.target.lerp(leg.stop,1-u);
            leg.target.y+=Math.sin(Math.PI*u)*length*.066;
        }else leg.target.y+=leg.lift;
        leg.foot.quaternion.copy(leg.foot.parent.getWorldQuaternion(parent).invert())
            .multiply(rotation.setFromAxisAngle(up,heading)).multiply(leg.neutral);
        leg.slope=leg.pitch=0;
        leg.toeOff=null;leg.locked=leg.leaving=leg.prepared=false;leg.twist=0;leg.correction.set(0,0,0);
    }
    function walkFoot(leg,t,angle,stance,weight,effort,pace,spin,accelerating){
        const {target,rest}=leg;
        // During a reversal velocity changes before the body finishes turning.
        // Unload the shoe early instead of pulling the hips down to chase it.
        if(!walking||t<leg.lastPhase||leg.starting)leg.toeOff=null;
        if((leg.locked||leg.prepared)&&t<=stance&&runMix>.2&&cutTime>0){
            const span=delta.subVectors(leg.anchor,body.position);span.y=0;
            if(span.length()>length*.45&&span.dot(course)<-length*.20){
                leg.toeOff=Math.max(0,t-.08);
                if(leg.prepared){
                    leg.lastContact.copy(leg.anchor);leg.contactYaw=leg.anchorYaw;
                    leg.prepared=false;leg.leaving=true;
                }
            }
        }
        leg.lastPhase=t;
        if(leg.toeOff!=null)stance=Math.min(stance,leg.toeOff);
        const swing=clamp((t-stance)/(1-stance),0,1);
        const arch=Math.sin(Math.PI*swing);
        // На границе опоры скорость вдоль тела равна минус скорости
        // движения. В момент касания нога уже неподвижна относительно земли.
        // На склоне точка смены ног смещается вверх по рельефу.
        // Под длинной юбкой не отбрасываем пятку назад после отталкивания.
        // Сохраняем скорость стопы на границе опоры и время контакта.
        const transfer=step(swing,0,1);
        const tuck=child?step(arch,.05,.39)*(.46+.48*runMix)*(1-stance)*(transfer-swing):0;
        const along=distance*(stance*.5-t+transfer-tuck)*weight+
            clamp(pathGrade,-.45,.45)*length*effort*.41;
        target.copy(body.position).addScaledVector(forward,along-rest.z)
            .addScaledVector(side,rest.x*(1-.18*weight));
        if(walking&&course.lengthSq()>.5&&runMix>.1){
            const blend=step(1-course.dot(forward),.005,.55)*runMix;
            target.addScaledVector(course,along*blend).addScaledVector(forward,-along*blend);
        }
        // На тесном повороте шаг короткий, но ботинку всё равно нужен просвет.
        const clearance=Math.max(leg.starting?.88*step(pace,.3,1.4):0,effort,weight*((child?.62:.35)+.32*step(turnRate,.1,1.2)));
        const lift=clearance*length*(.119+(child?.137:.17)*runMix+.085*sprintMix+.026*softness+.035*joy-.019*tired)*arch*(1+.14*Math.cos(Math.PI*swing));
        // Приближаем свободную стопу к будущей точке касания. На дуге
        // учитываем не только ход, но и поворот туловища до приземления.
        let heading=placeFoot(leg,angle,t,stance,swing,lift);
        if(walking&&swing>.72){
            const landing=(1-t)/actor.strideFrequency;
            const ahead=child?step(swing,.79+.06*runMix,.89+.04*runMix):step(swing,.72,.95);
            const yawAhead=clamp(spin,-3,3)*landing*ahead;
            heading+=yawAhead;
            target.addScaledVector(forward,weight*distance*(1-transfer+tuck)*ahead+
                rest.x*(1-.18*weight)*yawAhead);
            target.addScaledVector(side,-(along-rest.z+pace*landing*.5)*yawAhead);
            // Между кадрами пятка может уже коснуться земли. Сохраняем
            // рассчитанное место посадки, чтобы не сдвинуть его на целый кадр.
            if(leg.prepared&&lift<.02&&(cutTime>0||accelerating||leg.starting)){
                target.copy(leg.anchor);heading=leg.anchorYaw;
            }else if(ahead>.98||(child&&swing>.86&&lift<.018)){
                leg.anchor.copy(target);leg.anchorYaw=heading;leg.prepared=true;
            }
        }
        // При сбросе скорости цель длинного бегового шага уходит за предел
        // досягаемости. Укорачиваем мах, пока ботинок ещё над землёй.
        // При касании оставляем опору и её угол под контролем placeFoot.
        if(walking&&brake>.1&&lift>.005){
            const reach=length*.22+lift*.91;
            const stride=delta.subVectors(target,body.position).dot(forward);
            const cut=step(brake,.1,.7)*step(lift,.005,length*.073);
            target.addScaledVector(forward,(clamp(stride,-reach,reach)-stride)*cut);
            if(leg.prepared)leg.anchor.copy(target);
        }
        // Only the airborne leg may shorten its arc to stay within reach.
        if(walking&&swing>0&&swing<.8&&runMix>.1&&cutTime>0){
            delta.subVectors(target,body.position);delta.y=0;
            const radius=length*.46+lift*.72;
            if(delta.lengthSq()>radius*radius)
                target.addScaledVector(delta,(radius/delta.length()-1)*step(lift,.019,.05));
        }
        if(planted){
            heading=pivotFoot(leg);
            leg.anchor.copy(target);leg.anchorYaw=heading;
        }
        groundFoot(leg,heading,t,stance,swing,arch,effort);
    }
    function update(dt,measured,params){
        const pace=clamp(measured,0,8);
        // После перехода по карте старые точки опоры могут остаться в другом районе.
        // Обычный бег и пропуск кадра укладываются в предел скорости с запасом.
        const {x,z}=body.position;
        if(active&&(x-lastX)**2+(z-lastZ)**2>Math.max(1.1,8*dt+.25)**2)reset();
        course.set(x-lastX,0,z-lastZ);
        if(!active||course.lengthSq()<1e-9)course.set(0,0,0);
        else course.normalize();
        const vertical=active&&dt>0?(body.position.y-lastY)/dt:0;
        lastY=body.position.y;lastX=x;lastZ=z;
        const angle=body.rotation.y;
        const spin=active&&dt>0?Math.atan2(Math.sin(angle-yaw),Math.cos(angle-yaw))/dt:0;
        const accel=active&&dt>0?(pace-speed)/dt:0;
        const smooth=1-Math.exp(-dt*10);
        // При резкой остановке колени принимают вес раньше, чем выпрямится
        // корпус. Медленная смена темпа не требует такого приседа.
        const slowing=walking&&!physics.falling?step(speed,1.35,3.3)*step(-accel,4,28):0;
        brake+=(slowing-brake)*(1-Math.exp(-dt*(slowing>brake?24:6)));
        bank+=(clamp(-spin*pace*.016,-.17,.17)-bank)*smooth;
        lean+=(clamp(accel*.009,-.095,.11)-lean)*smooth;
        const releaseTime=.30;
        if(!active&&actor.grip?.capture())release=releaseTime;
        yaw=angle;speed=pace;active=true;
        forward.set(-Math.sin(angle),0,-Math.cos(angle));side.set(-forward.z,0,forward.x);
        const cutting=Math.abs(spin)>3||(course.lengthSq()>.5&&course.dot(forward)<.9);
        cutTime=cutting ? .45 : Math.max(0,cutTime-dt);
        tired+=((params?.tired||0)-tired)*smooth;
        softness+=((params?.softness||0)-softness)*smooth;
        joy+=(clamp(actor.life?.mood||0,0,1)*(1-tired)-joy)*smooth;
        const moved=walking;
        running=!physics.falling&&pace>(running?2.05:2.45)*Math.sqrt(size);
        walking=!physics.falling&&pace>(walking?.08:.14);
        const tread=physics.tread?.(body.position.x,body.position.z);
        const facing=tread?forward.x*tread.dx+forward.z*tread.dz:0;
        const onTread=tread&&Math.abs(body.position.y-tread.y)<.06;
        const stairs=walking&&onTread&&Math.abs(facing)>.74;
        const direction=facing>0?1:-1;
        const progress=stairs?clamp(tread.along/tread.depth,0,1):0;
        const u=direction>0?progress:1-progress;
        if(stairs)running=false;
        // Быстрый бег: шире шаг, выше колено, руки из отдельной записи.
        sprinting=running&&pace>(sprinting?5.3:5.7);
        const name=sprinting&&actor.has('sprint')?'sprint':running?'run':walking?'walk':'idle';
        // Один цикл клипа — два шага. На малой скорости делаем короткие
        // шаги, вместо замедленного переноса ноги на полную длину.
        // На уклоне уменьшаем перепад высоты между ногами более частым
        // и коротким шагом.
        // Следующий след выбираем по участку перед корпусом. Наклон
        // под задней ногой на вершине уже может иметь обратный знак.
        if(walking&&!stairs&&!physics.falling){
            const ahead=length*.46,behind=length*.12;
            const a=ground(x+forward.x*ahead,z+forward.z*ahead);
            const b=ground(x-forward.x*behind,z-forward.z*behind);
            const slope=clamp((a-b)/(ahead+behind),-.68,.68);
            pathGrade+=(slope-pathGrade)*(moved?1-Math.exp(-dt*17):1);
        }else pathGrade=0;
        const hill=step(Math.max(Math.abs(pathGrade),Math.abs(grade)),.07,.48);
        runMix+=(Number(running)-runMix)*smooth;
        sprintMix+=(Number(sprinting)-sprintMix)*(1-Math.exp(-dt*6));
        const stride=length*(1.53+.91*runMix+1.05*sprintMix)*(1-hill*.34)*(1-.17*runMix*step(cutTime,0,.38))*
            (1-.09*tired-.08*softness+.045*joy)*style.stride;
        // За полшага не даём тазу развернуться слишком далеко от опорной
        // ноги. Сглаживание убирает подскоки при рывках джойстика.
        const turning=walking&&!running&&!stairs&&!physics.falling;
        turnRate=turning?turnRate+(Math.min(Math.abs(spin),2.1)-turnRate)*smooth:0;
        // На переходе из бега в ходьбу завершаем шаг в прежнем ритме.
        // Иначе фаза опоры растёт быстрее цикла и носок повторно цепляет землю.
        const cadence=Math.max(pace/stride,turnRate*.8,moved?2.15*brake:0);
        const frequency=clamp(cadence,running?1.32:.79,(running?2.35:1.8)/Math.sqrt(size));
        const rate=walking?24*actor.duration(name)*frequency:24;
        const stairPhase=stairs?((tread.index%2+u)*.5)%1:undefined;
        // Сторона схода сохраняется, пока игрок выбирает направление.
        // Стартуем из середины опоры, иначе первые кадры клипа отбрасывают
        // стопу на длину полушага вперёд. На ступенях фазу задаёт проступь.
        if(params?.supportSide)leadSide=params.supportSide;
        let entryPhase;
        if(walking&&!moved&&!stairs&&!physics.falling&&planted){
            const closest=Math.abs(wrap(angle-legs[0].idleYaw))>Math.abs(wrap(angle-legs[1].idleYaw))?1:0;
            const support=pivot?legs[+(pivot===legs[0])]:legs[leadSide?+(leadSide>0):closest];
            entryPhase=.16+support.offset;
            support.locked=true;
            for(const leg of legs)leg.starting=leg!==support;
        }
        if(walking)leadSide=0;
        const travel=actor.play(name,rate,dt,stairPhase,true,entryPhase,true);
        if(walking){
            phase=actor.stridePhase;
            // У стены или при переходе с ходьбы на бег мгновенная скорость
            // может измениться за один кадр. Нога завершает уже начатый мах.
            const next=stairs?2*tread.depth:pace/actor.strideFrequency;
            distance+=(next-distance)*(moved||stopping?1-Math.exp(-dt*11):1);
            stopping=0;
        }else if(moved&&!physics.falling&&!fall){
            // Сначала приставляем свободную ногу, затем разгружаем опорную.
            stopping=stopTime;
            const free=legs[0].lift>legs[1].lift?legs[0]:legs[1];
            for(const leg of legs){
                leg.stopLift=leg.lift;leg.stopPitch=leg.pitch;
                leg.delay=leg===free?0:stopTime-settleStep;
            }
        }
        // На коротком шаге размах плеч тоже меньше.
        if(travel>0&&distance<length){
            const ease=travel*(1-step(distance/length,0,1))*.82;
            for(const hand of arms)hand.shoulder.quaternion.slerp(hand.rest,ease);
        }
        if(release>0){
            release=Math.max(0,release-dt);
            actor.grip.release(THREE.MathUtils.smoothstep(release,0,releaseTime));
        }
        if(physics.falling){
            previousHip=null;across=0;fall+=dt;landing=0;
            for(const {joint} of hems)joint.scale.y=1;
            // The collision body owns the trajectory. Use its actual descent
            // and clearance, including when the landing surface is higher.
            const jump=physics.jumping;
            const height=body.position.y-ground(x,z);
            const air=step(fall,0,.15);
            descent=Math.max(descent,-vertical);
            const prepare=step(descent,.2,1.8)*(1-step(height,.025,.32*size));
            const tuck=air*(1-.88*prepare);
            const spread=air*(jump?.39:.66)*(1-.4*prepare);
            turn(j.upperarml,forward,spread);turn(j.upperarmr,forward,-spread);
            turn(j.spine,side,-.095*air-.09*prepare);
            const lead=phase<.5?'r':'l';
            for(const s of ['l','r']){
                const drive=jump&&s===lead;
                turn(j['thigh'+s],side,(drive?.61:jump?.22:.16)*tuck+.11*prepare);
                turn(j['shin'+s],side,-(drive?.82:jump?.52:.32)*tuck-.22*prepare);
                turn(j['foot'+s],side,-.14*tuck);
                turn(j['upperarm'+s],side,(s===lead?-1:1)*tuck*(jump?.32:.10));
            }
            // Даже при dt=0 в воздухе нет шага, который нужно завершить.
            walking=false;
            releaseFeet();
            return;
        }
        if(fall){
            landing=Math.min(.135,fall*.29,.095+.009*descent);
            impactAge=fall=descent=0;
        }
        // Compress on contact, then release over several frames.
        const sink=landing*(.76+.24*step(impactAge,0,.05))*(1-step(impactAge,.05,.32))+length*.01*brake;
        if(landing){impactAge+=dt;if(impactAge>.32)landing=0;}
        // При торможении корпус выпрямляется с небольшим запаздыванием.
        // Удар при приземлении передаём сразу, независимо от темпа бега.
        // В гору человек заметно подаётся грудью вперёд, под гору почти
        // не откидывается назад: вес гасят согнутые колени. Стоя на склоне,
        // корпус чуть наклонён к подъёму.
        const route=grade*.6+pathGrade*.4;
        const hillLean=route>0?(.65+.1*runMix)*route:.12*route;
        const stairLean=stairs?(direction>0?.148:.018)*step(tread.rise/tread.depth,0,.65):0;
        const pitch=lean+travel*(.025+.101*runMix+.05*sprintMix+hillLean+stairLean)+(1-travel)*(onTread?0:.12*grade);
        torsoPitch+=(pitch-torsoPitch)*(1-Math.exp(-dt*14));
        turn(j.spine,side,-torsoPitch-sink*.9-.095*tired);
        // Небольшой противовес в сторону подъёма при движении вдоль
        // косогора. Учитываем обе подошвы, не наклоняем голову вместе с грудью.
        const cross=walking&&!onTread?((legs[0].across||0)+(legs[1].across||0))*.5:0;
        across+=(cross-across)*smooth;
        const balanceRoll=bank+travel*clamp(across*.16,-.09,.09);
        turn(j.chest,forward,balanceRoll);
        look+=(clamp(spin*.04,-.24,.24)-look)*smooth;
        turn(j.neck,up,look*.43);
        turn(j.head,up,look*.57);
        // В повороте плечи наклоняются сильнее головы, взгляд держит горизонт.
        turn(j.neck,forward,-.62*balanceRoll);
        // Look along the next patch of ground, especially on descent.
        const down=stairs?(direction<0?1:0):step(-route,.05,.46);
        turn(j.neck,side,.4*torsoPitch-.06*tired-.14*down*travel);
        // Половина цикла на опору при ходьбе, более короткий контакт и полёт при беге.
        const stance=Math.min(.5-.21*runMix,(.78-.26*sprintMix)*length/Math.max(.001,distance));
        const weight=walking?travel:0;
        const effort=weight*clamp(distance/length,.18,1);
        const cycle=2*Math.PI*phase;
        stopping=Math.max(0,stopping-dt);
        pivotFeet(dt,angle);
        // Во время переступания и торможения смещаем таз к опорной ноге.
        let balance=0;
        if(pivot)balance=(pivot===legs[0]?1:-1)*Math.sin(Math.PI*pivotTime)**2;
        else if(stopping)balance=(legs[0].delay?-1:1)*Math.sin(2*Math.PI*(1-stopping/stopTime));
        const sway=length*style.sway*(balance*.027-Math.sin(cycle)*effort*(.019-.01*runMix));
        // Противоход плеч и таза уже записан в клипах вместе со взмахом рук.
        // Второй поворот груди гасил этот взмах и раскачивал голову.
        turn(j.spine,forward,-sway*.8);
        const swingStyle=effort*(1-runMix)*(.12*joy-.085*tired)*Math.sin(cycle);
        turn(j.upperarml,side,swingStyle);
        turn(j.upperarmr,side,-swingStyle);
        let ceiling=Infinity,footing=0;
        for(const leg of legs){
            const {thigh,target}=leg;
            const t=(phase+leg.offset+1-.035*runMix)%1;
            if(stairs){
                stepFoot(leg,tread,direction,u,(tread.index+2*leg.offset)%2===1);
            }else if(onTread&&!walking){
                restOnTread(leg,tread,angle);
            }else{
                walkFoot(leg,t,angle,stance,weight,effort,pace,spin,accel>5);
            }
            const start=thigh.getWorldPosition(p).addScaledVector(side,sway);
            const horizontal=(start.x-target.x)**2+(start.z-target.z)**2;
            const bend=walking?.012*Math.sin(2*Math.PI*t)**2*(.48+runMix):.001;
            const reach=leg.length*(!walking&&!stopping&&!onTread?.9985:.996-bend);
            ceiling=Math.min(ceiling,target.y+Math.sqrt(Math.max(0,reach*reach-horizontal))-start.y);
            footing+=.5*(ground(target.x,target.z)-body.position.y);
        }
        grade+=((legs[0].slope+legs[1].slope)*.5-grade)*smooth;
        // В исходных клипах таз резко проседает при смене опоры. Восстанавливаем
        // высоту по реальной длине ноги, оставляя мягкое колено при приёме веса.
        j.hips.getWorldPosition(p);
        const load=Math.sin(2*Math.PI*(phase-.03*runMix))**2;
        const walkBob=THREE.MathUtils.lerp(.046-.036*load,.058-.048*load,hill);
        const bob=(1-runMix)*walkBob*(1+.22*joy-.18*tired)+runMix*(.038*load+.006);
        const neutral=body.position.y+neutralHip-p.y;
        // На кочке обе стопы могут оказаться выше опоры под центром тела.
        // Absorb the downhill transfer before the leading foot takes
        // weight. A straight knee otherwise forces an abrupt drop.
        const receiving=Math.cos(2*Math.PI*(phase+.058))**2;
        const cushion=length*down*(1-runMix)*(child?.152*(.42+.58*receiving):.074*(.62+.38*(1-load)));
        const moving=travel*(neutral+Math.max(0,footing)*step(route,.02,.12)+clamp(distance/length,.18,1)*(Math.min(.058,grade*grade*.47)-length*bob-cushion));
        const upright=clamp(ceiling,neutral,neutral+.065);
        // На лестнице опора тела меняется ступенчато. Таз следует наклону
        // марша непрерывно, хотя каждая опорная подошва остаётся на месте.
        const rise=stairs?neutral-tread.rise*(1-progress)-length*(.042+.027*down*(1-load)):
            walking?moving:THREE.MathUtils.lerp(moving,upright,step(stopTime-stopping,0,stopTime));
        p.addScaledVector(side,sway);
        p.y+=clamp(Math.min(ceiling,rise-length*.026*brake)-sink,stairs?-.39:-.24,.18);
        // После отталкивания задней ногой предел досягаемости резко
        // поднимается. Разгибаем колено постепенно, не сдвигая саму опору.
        if(walking&&!stairs&&previousHip!==null&&dt>0&&hill>.02){
            const limit=previousHip+dt*(.54*size+pace*(.34+Math.max(0,pathGrade)));
            p.y-=Math.min(.085*size,Math.max(0,p.y-limit))*hill;
        }
        // A short leg can unload abruptly on the first running stride.
        // Limit upward recovery only. Lowering remains free to reach the floor.
        if(walking&&!stairs&&previousHip!==null&&dt>0&&hill<.02&&runMix>.1)
            p.y=Math.min(p.y,previousHip+dt*(1.25*size+.29*pace));
        previousHip=walking&&!stairs?p.y:null;
        j.hips.position.copy(j.hips.parent.worldToLocal(p));
        for(const {thigh,knee,foot,target} of legs){
            delta.subVectors(target,foot.getWorldPosition(p));
            fitLimb(thigh,knee,foot,delta,forward);
        }
        holdRail(dt,stairs?tread:null,direction);
        for(const {joint,edge} of hems){
            joint.scale.y=1;
            joint.localToWorld(p.copy(edge));
            // На гребне опора под краем юбки выше, чем под каблуками.
            const margin=Math.min(.042,Math.abs(legs[0].slope-legs[1].slope)*.048);
            let surface=ground(p.x,p.z);
            if(onTread){
                // Interpolated cloth spans two neighbouring hem bones.
                // Follow the ramp through the riser tops before the next
                // panel reaches the edge, including on the way down.
                const along=tread.along+(p.x-body.position.x)*tread.dx+(p.z-body.position.z)*tread.dz;
                const ramp=tread.y+tread.rise*Math.min(tread.count-1-tread.index,(along+.11*scale)/tread.depth);
                surface=Math.max(surface,ramp);
            }
            const lift=surface+(.024+margin)*scale-p.y;
            joint.scale.y=1-clamp(lift/(.38*scale),0,onTread?.86:.55);
        }
    }
    // На лестнице с перилами ближняя к ним рука скользит по поручню чуть
    // впереди тела. Перила у всех лестниц с обеих сторон (furniture.js buildStair).
    const railHand=new THREE.Vector3(),railShoulder=new THREE.Vector3(),railPole=new THREE.Vector3();
    let railGrip=0,railSide=0;
    function holdRail(dt,tread,direction){
        const o=tread?.item;
        let want=0,best=null;
        if(o&&(o.id==='stair_open'||o.id==='stair_wood'||o.id==='stair_white')){
            const c=Math.cos(o.rot||0),s=Math.sin(o.rot||0),n=tread.count,h=tread.rise*n,run=tread.depth*n;
            const offset=(o.treadWidth||.95)/2+.025;
            // Положение тела вдоль марша и рука чуть впереди по ходу.
            const lz=(body.position.x-o.x)*s+(body.position.z-o.z)*c+direction*(direction>0?.12:.2)*scale;
            for(const sign of [-1,1]){
                const x=o.x+sign*offset*c+lz*s,z=o.z-sign*offset*s+lz*c;
                const y=o.y+h/2+h/(2*n)+.925+lz*h/run+.035;
                for(const k of ['l','r']){
                    const a=j['upperarm'+k];if(!a||!j['lowerarm'+k]||!j['hand'+k])continue;
                    a.getWorldPosition(railShoulder);
                    // Посередине марша обе руки одинаково близко: держимся той, что уже на поручне.
                    const d=Math.hypot(x-railShoulder.x,z-railShoulder.z)-(k===railSide&&railGrip>.05?.12:0);
                    if(d<.62*scale&&(!best||d<best.d))best={d,k,x,y,z};
                }
            }
            if(best&&y0(best)){want=1;railSide=best.k;railHand.set(best.x,best.y,best.z);}
        }
        function y0(b){j['upperarm'+b.k].getWorldPosition(railShoulder);return b.y<railShoulder.y+.02*scale&&b.y>railShoulder.y-.62*scale;}
        railGrip+=(want-railGrip)*Math.min(1,dt*(want?6:8));
        if(railGrip<.01||!railSide)return;
        const a=j['upperarm'+railSide],b=j['lowerarm'+railSide],hand=j['hand'+railSide];
        hand.getWorldPosition(railShoulder);
        delta.subVectors(railHand,railShoulder).multiplyScalar(railGrip);
        // Локоть немного наружу и назад, как у руки, лежащей на поручне.
        railPole.copy(railHand).sub(body.position);railPole.y=0;railPole.normalize().addScaledVector(forward,-.5);railPole.y=-.6;
        fitLimb(a,b,hand,delta,railPole);
    }
    return {update,reset};
}

// Житель берётся обеими руками за ствол и ритмично раскачивает дерево:
// толкает от себя и тянет на себя, корпус и колени работают вместе с руками.
// act.spot смотрит от дерева; ствол стоит на расстоянии act.trunkGap.
const poseTreeShake=(()=>{
    const v=()=>new THREE.Vector3();
    const dir=v(),side=v(),trunk=v(),target=v(),hand=v(),delta=v(),pole=v(),axis=v();
    const q=new THREE.Quaternion(),parent=new THREE.Quaternion();
    function turn(bone,worldAxis,angle){
        if(!bone||!angle)return;
        axis.copy(worldAxis).applyQuaternion(bone.parent.getWorldQuaternion(parent).invert());
        bone.quaternion.premultiply(q.setFromAxisAngle(axis.normalize(),angle));
        bone.updateWorldMatrix(false,true);
    }
    const ray=new THREE.Raycaster(),from=v(),look=v();
    // Ствол модели не всегда в точке посадки дерева и наклонён. Один раз
    // ищем ближайшую кору лучами вокруг жителя на высоте груди.
    function findBark(person,s,floor,scale){
        let root=person.body;while(root.parent)root=root.parent;
        // Только неподвижные меши: без травы (тысячи копий), людей и зверей.
        const list=[];
        root.traverse(o=>{
            if(!o.isMesh||o.isSkinnedMesh||!o.visible||o.isInstancedMesh&&o.count>64)return;
            for(let p=o;p;p=p.parent)if(p===person.body)return;
            list.push(o);
        });
        from.set(s.x,floor+1.1*scale,s.z);ray.near=.12;ray.far=1.4;
        let best=null;
        for(let i=0;i<24;i++){
            const a=s.yaw+Math.PI+i/24*2*Math.PI*(i%2?1:-1)*.5;
            look.set(Math.sin(a),0,Math.cos(a));ray.set(from,look);
            const hit=ray.intersectObjects(list,false)[0];
            // При равном расстоянии оставляем направление, выбранное садом.
            if(hit&&(!best||hit.distance<best.distance-.05))best={point:hit.point.clone(),distance:hit.distance,yaw:a};
        }
        return best;
    }
    return function poseTreeShake(person,act,weight){
        const j=person.joints;
        if(!j?.handl||!j.handr||weight<=.001)return;
        const s=act.spot,yaw=s.yaw+Math.PI,gap=act.trunkGap??.75,r=act.trunkRadius??.2;
        dir.set(Math.sin(yaw),0,Math.cos(yaw));side.set(dir.z,0,-dir.x);
        const floor=act.from?.y??person.body.position.y,scale=(person.height||1.76)/1.76;
        // Толчок и рывок на себя, около двух с половиной раз в секунду.
        // Первые полсекунды житель только берётся за ствол.
        const grab=THREE.MathUtils.smoothstep(act.t||0,0,.5);
        const push=Math.sin(2*Math.PI*2.4*(act.t||0))*grab*weight;
        // Каждый рывок отдаём саду: крона качается, плоды срываются.
        const stroke=Math.floor(2.4*(act.t||0));
        if(grab>=1&&weight>.9&&stroke!==act.stroke&&!act.leaving){act.stroke=stroke;act.onShake?.(stroke);}
        trunk.set(s.x,floor,s.z).addScaledVector(dir,gap);
        if(act.bark===undefined){
            act.bark=findBark(person,s,floor,scale);
            if(act.bark){
                // Встаём к коре лицом, на удобное для рук расстояние.
                const {point,yaw:face}=act.bark,want=.42*scale;
                s.yaw=face+Math.PI;
                s.x=point.x-Math.sin(face)*want;s.z=point.z-Math.cos(face)*want;
            }
        }
        if(act.bark){
            const face=act.bark.yaw;
            dir.set(Math.sin(face),0,Math.cos(face));side.set(dir.z,0,-dir.x);
            trunk.copy(act.bark.point).addScaledVector(dir,r+.03);trunk.y=floor;
        }
        // Корпус подаётся к стволу и качается вместе с руками.
        turn(j.spine,side,(.10+.05*push)*weight);
        turn(j.chest,side,(.05+.03*push)*weight);
        turn(j.thighl,side,-.10*weight);turn(j.shinl,side,.18*weight);
        turn(j.thighr,side,-.10*weight);turn(j.shinr,side,.18*weight);
        for(const [k,sign] of [['l',1],['r',-1]]){
            const a=j['upperarm'+k],b=j['lowerarm'+k],c=j['hand'+k];
            if(!a||!b||!c)continue;
            // Ладони на коре: чуть впереди оси ствола, на уровне груди.
            target.copy(trunk).addScaledVector(dir,-(r+.03)).addScaledVector(side,sign*.14*scale)
                .addScaledVector(dir,.045*push);
            target.y=floor+(1.1+.015*sign)*scale;
            c.getWorldPosition(hand);
            delta.subVectors(target,hand).multiplyScalar(weight*grab+(1-grab)*weight*.6);
            pole.copy(side).multiplyScalar(sign).addScaledVector(dir,-.4).add(v().set(0,-.8,0));
            fitLimb(a,b,c,delta,pole);
        }
        // Голова смотрит вверх, в крону, где висят плоды.
        turn(j.neck,side,-.18*weight);
        turn(j.head,side,-.12*weight);
    };
})();

// Клипы работы уже наклоняют корпус. Доворачиваем только шею и голову
// на оставшийся угол к предмету, не сдвигая плечи после расчёта хвата.
const aimWorkHead=(()=>{
    const from=new THREE.Vector3(),aim=new THREE.Vector3(),axis=new THREE.Vector3();
    const parent=new THREE.Quaternion(),delta=new THREE.Quaternion();
    function turn(bone,angle){
        bone.parent.getWorldQuaternion(parent).invert();
        from.copy(axis).applyQuaternion(parent);
        bone.quaternion.premultiply(delta.setFromAxisAngle(from,angle));
    }
    return (actor,target,weight=1)=>{
        if(weight<=0)return;
        const {head,neck}=actor.joints;
        head.getWorldPosition(aim).sub(target).negate();
        if(aim.lengthSq()<.001)return;
        from.set(0,0,1).applyQuaternion(head.getWorldQuaternion(parent));
        axis.crossVectors(from,aim);
        if(axis.lengthSq()<1e-9)return;
        const angle=Math.min(1.03,from.angleTo(aim))*weight;
        axis.normalize();
        turn(neck,angle*.42);
        turn(head,angle*.58);
    };
})();

// Lower pelvis limit (metres at 1.76 m) and extra torso pitch (radians)
// compensate for the different bend already baked into each planting clip.
const gardenStance={
    resident:{height:.35,lean:.52},elina:{height:.36,lean:.21},girl:{height:.36,lean:.21},
    lina:{height:.39,lean:.18},mark:{height:.39,lean:.09},ilya:{height:.39,lean:.09}
};
function fitGardenContacts(actor,job,t,ground){
    const joints=actor.joints;
    const v=()=>new THREE.Vector3();
    const stance=THREE.MathUtils.smoothstep(t,.12,.39)*(1-THREE.MathUtils.smoothstep(t,.62,.94));
    let support=-Infinity;
    const crouch=job.kind!=='dig';
    const soles=['l','r'].map((s,i)=>{
        const point=joints['foot'+s].getWorldPosition(v());
        const ankleHeight=actor.body.worldToLocal(point.clone()).y;
        const h=ground(point.x,point.z);
        support=Math.max(support,h);
        point.y=h+ankleHeight;
        const shoe=actor.workSoles?.[i];
        if(crouch&&shoe&&stance){
            // Sample the ground under this foot, not at the seed hole.
            const {x,z}=point,r=.105*actor.height/1.76;
            const n=v().set(ground(x-r,z)-ground(x+r,z),2*r,ground(x,z-r)-ground(x,z+r));
            n.x=THREE.MathUtils.clamp(n.x,-r,r);
            n.z=THREE.MathUtils.clamp(n.z,-r,r);
            n.normalize();
            const foot=joints['foot'+s],up=v().set(0,1,0);
            const flat=new THREE.Quaternion().setFromUnitVectors(up,n)
                .multiply(new THREE.Quaternion().setFromAxisAngle(up,actor.body.rotation.y)).multiply(shoe.neutral);
            const local=foot.parent.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(flat);
            foot.quaternion.slerp(local,stance);
            point.y+=stance*(shoe.height/n.y-ankleHeight);
        }
        return point;
    });
    // A hole is a target for the hand, not for the hips. Move the pelvis
    // behind the heels as the legs fold. Measure from the two loaded soles
    // so the same limit applies on a slope and to the smaller skeleton.
    const forward=v().set(0,0,-1).applyQuaternion(actor.body.quaternion);
    forward.y=0;forward.normalize();
    const side=v().set(-forward.z,0,forward.x);
    const hip=joints.hips,pelvis=hip.getWorldPosition(v());
    const size=actor.height/1.76;
    // The hands release the crop before the mocap has started to
    // straighten the knees. Keep supporting the pelvis until it rises.
    const fold=crouch?THREE.MathUtils.smoothstep(t,.07,.25)*(1-THREE.MathUtils.smoothstep(t,.84,1)):0;
    const squat=fold*(1-THREE.MathUtils.smoothstep((pelvis.y-support)/size,.29,.73));
    if(squat>0){
        const {height,lean}=gardenStance[actor.model]||gardenStance.mark;
        const lift=Math.max(0,support+height*size-pelvis.y);
        pelvis.y+=lift*fold;
        // Reach downhill with a small forward weight shift, keeping
        // both heels planted. The hole itself never lowers the support.
        const depth=Number.isFinite(job.x)&&Number.isFinite(job.z)?support-ground(job.x,job.z):0;
        const drop=THREE.MathUtils.clamp(depth,0,.12*size);
        // У глибокій борозні згинаємо коліна й корпус, не подовжуючи руку.
        const targetHeight=job.contactHeight??(typeof gardenFruitHeight==='function'?gardenFruitHeight(job):0);
        const smooth=THREE.MathUtils.smoothstep;
        const deep=job.bed&&stance?smooth((depth-targetHeight)/size,.06,.20)*
            smooth(t,.35,.46)*(1-smooth(t,.51,.65)):0;
        pelvis.y-=.095*size*deep;
        pelvis.addScaledVector(forward,(-.16*size+drop*.61)*squat);
        hip.position.copy(hip.parent.worldToLocal(pelvis));
        hip.updateWorldMatrix(false,true);
        // Hinge the torso over the planting hand, keeping the neck free.
        const spine=joints.spine;
        const axis=side.clone().applyQuaternion(spine.parent.getWorldQuaternion(new THREE.Quaternion()).invert());
        spine.quaternion.premultiply(new THREE.Quaternion().setFromAxisAngle(axis,-lean*squat-.19*deep));
    }
    for(const [i,s] of ['l','r'].entries()){
        const foot=joints['foot'+s],p=foot.getWorldPosition(v());
        // The original knee direction becomes ambiguous when the ankle
        // nearly meets the hip. Give each knee its own outward bend plane.
        const pole=crouch?forward.clone().addScaledVector(side,(i?1:-1)*.54*squat):null;
        fitLimb(joints['thigh'+s],joints['shin'+s],foot,soles[i].sub(p),pole);
    }
    if(squat>0){
        // The free hand takes part of the weight above the bent knee.
        const knee=joints.shinl.getWorldPosition(v()),hip=joints.thighl.getWorldPosition(v());
        const brace=knee.lerp(hip,.33).addScaledVector(side,-.046*size);
        brace.y+=.085*size;
        const hand=joints.handl;
        const bend=joints.lowerarml.getWorldPosition(v()).sub(joints.upperarml.getWorldPosition(v())).normalize();
        bend.lerp(side.clone().negate().addScaledVector(forward,-.36),squat);
        fitLimb(joints.upperarml,joints.lowerarml,hand,brace.sub(hand.getWorldPosition(v())).multiplyScalar(.93*squat),bend);
    }
    if(stance&&Number.isFinite(job.x)&&Number.isFinite(job.z)){
        const h=job.contactHeight??(typeof gardenFruitHeight==='function'?gardenFruitHeight(job):0);
        // Поднимаем голову вслед за лопатой. При развороте черенка возле
        // лица его положение уже зависит от свободного места у подбородка.
        const lift=job.kind==='dig'?THREE.MathUtils.smoothstep(t,.49,.61):0;
        aimWorkHead(actor,v().set(job.x,ground(job.x,job.z)+h+.05,job.z),stance*(1-lift));
    }
    // During the grip the fingers meet the crown. The terrain correction fades
    // as the harvested plant comes up towards the chest.
    if(job.kind==='dig')return;
    const grip=THREE.MathUtils.smoothstep(t,.19,.405)*(1-THREE.MathUtils.smoothstep(t,.55,.83));
    if(actor.grip){
        const smooth=THREE.MathUtils.smoothstep;
        // Семя покидает кончики пальцев в середине посева. Если кисть
        // ещё сжата, точка seedr остаётся выше лунки даже на прямой руке.
        const curl=job.kind==='plant'?smooth(t,.14,.35)*(1-smooth(t,.42,.50)):
            smooth(t,.39,.49)*(1-smooth(t,.87,.98));
        if(job.kind==='plant')actor.grip.r.close(curl,'seed');
        else actor.grip.r.close(curl*.74,true);
    }
    if(grip>0){
        const hand=joints.seedr.getWorldPosition(v());
        const pull=job.kind==='plant'?0:.034*THREE.MathUtils.smoothstep(t,.44,.52)+.26*THREE.MathUtils.smoothstep(t,.52,.65);
        const fruit=job.contactHeight??(.055+(typeof gardenFruitHeight==='function'?gardenFruitHeight(job):0));
        const desired=v().set(job.x,job.kind==='plant'?job.surface+.065:ground(job.x,job.z)+fruit+pull,job.z);
        // Point the fingertips along the reach before solving the wrist.
        const wrist=joints.handr,shoulder=joints.upperarmr.getWorldPosition(v());
        const palm=hand.clone().sub(wrist.getWorldPosition(v())).normalize();
        const reach=desired.clone().sub(shoulder).normalize();
        const parent=wrist.parent.getWorldQuaternion(new THREE.Quaternion());
        const turn=new THREE.Quaternion().setFromUnitVectors(palm,reach);
        turn.slerp(new THREE.Quaternion(),1-grip);
        wrist.quaternion.premultiply(parent.clone().invert().multiply(turn).multiply(parent));
        joints.seedr.getWorldPosition(hand);
        fitLimb(joints.upperarmr,joints.lowerarmr,wrist,desired.sub(hand).multiplyScalar(grip));
    }
    if((actor.model==='elina'||actor.model==='girl')&&job.kind==='plant'&&t>.55){
        const hand=joints.seedr.getWorldPosition(v());
        const rise=ground(hand.x,hand.z)+.018-hand.y;
        if(rise>0)fitLimb(joints.upperarmr,joints.lowerarmr,joints.handr,v().set(0,rise,0));
    }
}

// Сохраняем подошву, носок и пятку в стойке. На переломе рельефа
// самой низкой относительно земли может оказаться любая из этих точек.
// Кости ног у разных моделей: Quaternius (FrontUpperLeg), WildMesh (RigLFLeg1),
// лошадь (BN_L_UpperArm, BN_L_Thing). Ключица, лопатка и таз — уже корпус.
const legBone=/Leg|Arm|Forearm|Hand|Foot|Toe|Thing|Thigh|Calf|HorseLink/;
const bodyBone=/Collarbone|Clavicle|Shoulder|Pelvis|Spine|Chest|Root/;
function animalFootContacts(body,height,idleWeight){
    // При загрузке выбираем нижние точки контура. В игре обходим
    // только их. Для широких лап и копыт добавляем косые направления.
    const hoofed=body.name==='stag'||body.name==='deer';   // косуля сделана из того же оленя
    const directions=[[0,-1.3],[0,0],[0,1.3],[-.74,0],[.74,0]];
    if(body.name==='bear'||body.name==='horse'||hoofed)directions.push([.23,.34],[-.23,.34],[.23,-.34],[-.23,-.34]);
    const paws=[],v=new THREE.Vector3(),local=new THREE.Vector3(),inverse=new THREE.Matrix4();
    body.updateMatrixWorld(true);
    inverse.copy(body.matrixWorld).invert();
    body.traverse(mesh=>{
        if(!mesh.isSkinnedMesh)return;
        for(let i=0;i<mesh.geometry.attributes.position.count;i++){
            mesh.getVertexPosition(i,v).applyMatrix4(mesh.matrixWorld).applyMatrix4(inverse);
            if(v.y>height*(body.name==='bear'?.10:.075))continue;
            // У собаки стойка асимметрична. Край левой лапы попадает
            // в правую половину габаритов, поэтому берём сторону из скелета.
            const bone=mesh.skeleton.bones[mesh.geometry.attributes.skinIndex.getX(i)].name;
            const side=/^[LR][FB]?_.*_jnt/.test(bone)?bone[0]==='R':v.x<0;
            const quadrant=(side?2:0)+(v.z<0?1:0);
            const paw=paws[quadrant]??={points:[]};
            // Сгибающиеся пальцы и копыта на переломе опираются и
            // серединой стопы. Отбираем точки один раз при загрузке.
            if(body.name==='bear'||(hoofed&&bone.includes('Leg3'))){
                const band=Math.floor(v.z/(height*(hoofed?.012:.035)));
                const bands=paw.bands??=new Map();
                if(!bands.has(band)||v.y<bands.get(band).y)bands.set(band,{mesh,i,y:v.y});
            }
            // Кроме носка и пятки проверяем края широкой лапы поперёк склона.
            for(let j=0;j<directions.length;j++){
                const [x,z]=directions[j];
                const score=v.y+x*v.x+z*v.z;
                if(!paw.points[j]||score<paw.points[j].score)paw.points[j]={mesh,i,score};
            }
        }
    });
    const feet=paws.filter(Boolean);
    for(const paw of feet){
        const {mesh,i}=paw.points[1],attr=mesh.geometry.attributes;
        paw.center=paw.points[1];
        if(paw.bands){
            paw.points.push(...paw.bands.values());
            delete paw.bands;
        }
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
        // Верх ноги (бедро или плечо). Поворачиваем от него всю ногу
        // к отвесу, когда корпус наклонён вдоль склона.
        let top=bone,foot=null;
        // У моделей Quaternius копыто висит на отдельной кости-цели
        // (IKFrontLegL с пальцем FFL) вне цепочки ноги. Её переносим вместе с ногой.
        const target=/^(?:IK(Front|Back)Leg|FF(B?))([LR])$/.exec(bone?.name||'');
        if(target){
            const back=target[1]?target[1]==='Back':!!target[2];
            foot=body.getObjectByName((back?'IKBackLeg':'IKFrontLeg')+target[3]);
            top=body.getObjectByName((back?'BackLeg':'FrontUpperLeg')+target[3]);
        }else while(top?.parent?.isBone&&legBone.test(top.parent.name)&&!bodyBone.test(top.parent.name))top=top.parent;
        if(top&&(top!==bone||legBone.test(top.name))&&(!target||foot))paw.top={bone:top,rest:new THREE.Quaternion(),
            foot,footPosition:new THREE.Vector3(),footRotation:new THREE.Quaternion(),
            // Подошва остаётся параллельной склону: сохраняем её поворот в мире.
            end:!foot&&bone!==top?bone:null,endRest:new THREE.Quaternion(),endWorld:new THREE.Quaternion()};
    }
    // Длинные хвосты лисы и волка при галопе опускаются ниже крупа.
    const tail=body.getObjectByName('Tail1'),end=body.getObjectByName('Tail8');
    const base=new THREE.Vector3(),axis=new THREE.Vector3(),up=new THREE.Vector3(0,1,0);
    const rest=new THREE.Quaternion(),rotation=new THREE.Quaternion();
    const neck=findNeck(body);
    const ears=[];
    body.traverse(bone=>{
        if(!bone.isBone)return;
        const match=/^(?:Ear1([LR])$|Rig(?:Rig)?([LR])Ear1_|BN_([LR])_Ear_00_)/.exec(bone.name);
        if(match)ears.push({bone,side:(match[1]||match[2]||match[3])==='L'?1:-1,rest:new THREE.Quaternion()});
    });
    const sideways=new THREE.Vector3(1,0,0);
    function findNeck(root){
        let first;
        root.traverse(o=>{if(!first&&o.isBone&&/^(RigNeck1_|Neck1$|BN_Neck_00_)/.test(o.name))first=o;});
        return first;
    }
    const headRest=new THREE.Quaternion();
    let lifted=false,looking=false;
    function restore(){
        if(looking){neck.quaternion.copy(headRest);looking=false;}
        for(const ear of ears)if(ear.applied){ear.bone.quaternion.copy(ear.rest);ear.applied=false;}
        if(lifted){tail.quaternion.copy(rest);lifted=false;}
        for(const paw of feet)if(paw.applied){
            for(let j=0;j<3;j++)paw.leg[j].quaternion.copy(paw.pose[j]);
            paw.applied=false;
        }
        for(const paw of feet)if(paw.plumbed)unplumb(paw);
    }
    function unplumb(paw){
        const top=paw.top;
        top.bone.quaternion.copy(top.rest);
        if(top.end)top.end.quaternion.copy(top.endRest);
        if(top.foot){top.foot.position.copy(top.footPosition);top.foot.quaternion.copy(top.footRotation);}
        paw.plumbed=false;
    }
    // Корпус лежит вдоль склона, но ноги животного держат вес по отвесу.
    // Возвращаем ноги к вертикали на долю наклона корпуса, лапы остаются
    // под плечом и тазом. Высоту и тангаж потом уточняют точки опоры.
    const tilt=new THREE.Quaternion(),bodyRotation=new THREE.Quaternion(),
        boneWorld=new THREE.Quaternion(),parentWorld=new THREE.Quaternion();
    function plumbLegs(share){
        for(const paw of feet)if(paw.plumbed)unplumb(paw);
        if(share<.01)return;
        body.updateMatrixWorld(true);
        body.getWorldQuaternion(bodyRotation);
        // Убираем только продольный наклон. Поперёк склона узкая постановка
        // лап сохраняется, иначе копыта заходят друг за друга.
        const f=v.set(0,0,1).applyQuaternion(bodyRotation);
        const level=Math.hypot(f.x,f.z);
        if(level<1e-6||Math.abs(f.y)<1e-4)return;
        tilt.setFromUnitVectors(f,base.set(f.x/level,0,f.z/level));
        tilt.slerp(rotation.identity(),1-share);
        for(const paw of feet){
            if(!paw.top)continue;
            const {bone,foot,end}=paw.top;
            paw.top.rest.copy(bone.quaternion);paw.plumbed=true;
            if(foot){
                // Цель копыта переносим вокруг того же сустава, что и ногу.
                paw.top.footPosition.copy(foot.position);paw.top.footRotation.copy(foot.quaternion);
                bone.getWorldPosition(base);foot.getWorldPosition(local);
                local.sub(base).applyQuaternion(tilt).add(base);
                foot.position.copy(foot.parent.worldToLocal(local));
            }
            if(end){paw.top.endRest.copy(end.quaternion);end.getWorldQuaternion(paw.top.endWorld);}
            bone.getWorldQuaternion(boneWorld);bone.parent.getWorldQuaternion(parentWorld);
            bone.quaternion.copy(parentWorld.invert().multiply(tilt).multiply(boneWorld));
            if(end){
                bone.updateWorldMatrix(false,true);
                end.parent.getWorldQuaternion(parentWorld);
                end.quaternion.copy(parentWorld.invert().multiply(paw.top.endWorld));
            }
        }
    }
    function plantFeet(ground,a,detail=true){
        if(!a.grounded||!feet.length||a.mood==='trick')return;
        // На склоне зверь держит голову ближе к горизонту, чем спину.
        const level=-.4*clamp(a.pitch||0,-.6,.6);
        if(neck&&(Math.abs(a.lead)>.002||Math.abs(level)>.02)){
            headRest.copy(neck.quaternion);looking=true;
            neck.parent.getWorldQuaternion(rotation).invert();
            axis.copy(up).applyQuaternion(rotation);
            base.set(1,0,0).applyQuaternion(body.quaternion).applyQuaternion(rotation);
            neck.quaternion.premultiply(tilt.setFromAxisAngle(axis,a.lead||0));
            neck.quaternion.premultiply(tilt.setFromAxisAngle(base,level));
        }
        const standing=detail?idleWeight():0;
        // Раздельные короткие движения ушей в паузах. Возвращаем кости
        // до следующего шага микшера даже при смене дальности отрисовки.
        if(standing>.02&&a.attention!==undefined)for(const ear of ears){
            const t=(a.attention+(ear.side>0?0:2.16))%5.3;
            if(t>.38)continue;
            ear.rest.copy(ear.bone.quaternion);ear.applied=true;
            axis.copy(sideways).applyQuaternion(body.quaternion)
                .applyQuaternion(ear.bone.parent.getWorldQuaternion(rotation).invert());
            ear.bone.quaternion.premultiply(rotation.setFromAxisAngle(axis,.28*standing*Math.sin(Math.PI*t/.38)**2));
        }
        // На резком переломе склона длина шага выходит за пределы
        // опорной базы. Поворачиваем корпус по передней и задней опоре,
        // вычитая подъём лапы при переносе, чтобы не раскачивать спину.
        const walking=detail&&(a.anim==='walk'||a.anim?.travel);
        const curve=walking?THREE.MathUtils.smoothstep(a.bend||0,.035,.27):0;
        const align=Math.max(standing,curve);
        let correction,lift,low;
        // В прыжке и галопе ноги работают по клипу, на шаге и в стойке — к отвесу.
        // На переломе (дно оврага, гребень) передние и задние лапы стоят
        // на разных скатах, там наклон корпуса уже усреднён.
        const plumb=(a.anim==='run'||a.anim?.name==='Trot'?.35:.7)*(1-THREE.MathUtils.smoothstep(a.bend||0,.1,.2));
        // В стойке передние и задние лапы могут быть на разном расстоянии
        // от гребня. Уточняем тангаж по реальным точкам опоры обеих пар.
        // Сохраняем наклон, заданный физикой. У питомцев и лесных
        // зверей продольные оси направлены в разные стороны.
        for(let pass=0;pass<2;pass++){
            plumbLegs(plumb);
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
                const level=paw.depth+Math.max(0,paw.lift)*curve*(1-standing);
                if(paw.z<0&&level>front){front=level;frontZ=paw.z;}
                if(paw.z>0&&level>back){back=level;backZ=paw.z;}
            }
            if(pass||align<.02||backZ-frontZ<height*.23||!Number.isFinite(front-back))break;
            const adjust=clamp((front-back)/(backZ-frontZ),-.17,.17);
            if(Math.abs(adjust)<.01)break;
            body.rotation.x+=adjust*.9*align;
        }
        // Сохраняем высоту полёта, заданную галопом. Остальное смещение
        // делят корпус и согнутые лапы, не растягивая кости.
        const flight=a.anim==='run'||a.anim?.name==='Trot'?Math.max(0,lift)*Math.cos(a.pitch)*Math.cos(a.roll):0;
        const flex=standing*clamp((correction-low-.015)*.68,0,height*.092);
        const offset=clamp(correction+flight-flex,-height*.14,height*(.24+.045*curve+.06*plumb));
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
            // Во время шага у медведя фаланги сгибаются независимо от
            // голеностопа. Не тянем свободную лапу к земле за лодыжку.
            if(body.name==='bear'&&standing<.5&&paw.depth<offset)continue;
            const dy=clamp(paw.depth-offset,-height*.05,height*.11);
            if(Math.abs(dy)<.006||flight>.01)continue;
            if(!paw.applied)for(let j=0;j<3;j++)paw.pose[j].copy(paw.leg[j].quaternion);
            paw.applied=true;
            fitLimb(...paw.leg,v.set(0,dy,0));
        }
    }
    plantFeet.restore=restore;
    return plantFeet;
}
