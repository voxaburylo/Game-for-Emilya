'use strict';
// Домашние питомцы, как в «Симс»: кошка и собака живут в доме игрока.
//
// Как это устроено (просто):
//  - взять питомца и купить корм можно в телефоне, раздел «Зоомагазин»;
//  - лежанка и миска продаются в каталоге мебели, вкладка «Домашние звери»;
//  - у питомца четыре потребности: сытость, игра, бодрость и любовь к хозяину.
//    Потреби змінюються лише під час гри;
//  - раз в пару секунд питомец «думает»: считает, что ему сейчас важнее всего
//    (поесть из миски, поспать на лежанке, поиграть с тобой, погулять по дому,
//    выпросить еду), и идёт это делать. У каждого свой характер: игривый,
//    ленивый или любопытный, поэтому ведут себя по-разному;
//  - нажми на питомца — откроется окно: покормить, поиграть, погладить,
//    «Идём со мной» / «Домой», переименовать;
//  - если долго не кормить и не играть, питомец заболеет (вылечит врач, clinic.js);
//  - «Идём со мной» — питомец бежит следом. Уехал на машине или вернулся «Додому» —
//    он едет с тобой и появляется рядом, когда ты остановишься. Потеряться может, только
//    если уйти далеко пешком, а он где-то застрял (найдёт полиция, police.js, или найди сам).
//
// Модели (реалистичные, Sketchfab CC BY, авторы в models/CREDITS.md):
//   кошка — models/pet-cat.glb (сфинкс, свои анимации ходьбы, бега, прыжка);
//   собака — models/pet-dog.glb (сиба-ину; своей ходьбы у модели нет, шаг рысью
//   собирается здесь, в dogGaits).
// Миска — модель Poly Haven wooden_bowl_01, лежанка собрана из простых форм
// с тканью Poly Haven (CC0).
//
// Для других частей игры: window.Pets.list() → [{id,name,kind,x,z,sick,lost}],
// Pets.cure(id), Pets.bringHome(id).

const petKinds={
    cat:{name:'Кошка',baby:'котёнок',price:150,file:'models/pet-cat.glb',height:.36,body:.16,
        mealNear:.165,walk:.5,run:1.5,walkClip:'Walk',runClip:'Trot',stride:.29,runStride:.34,idle:'Idle',sit:'Lick',sitAt:0,
        sleep:'CatRest',sleepAt:0,tricks:['Jump','Pounce','Stalk'],beg:'Lick',
        sounds:['Мяу!','Мур-мур…','Мррр!'],names:['Мурка','Барсик','Пушок','Снежок','Луна','Тиша']},
    dog:{name:'Собака',baby:'щенок',price:200,file:'models/pet-dog.glb',height:.56,body:.2,
        mealNear:.145,walk:.85,run:2.1,walkClip:'Walk',runClip:'Trot',stride:.43,runStride:.68,idle:'Idle',sit:'Sit',sitAt:3,
        sleep:'Sleep',sleepAt:4,tricks:['Shake','Roll'],beg:'Sit',
        sounds:['Гав!','Гав-гав!','Ву-у-у!'],names:['Рекс','Шарик','Бим','Лайка','Джек','Тузик']},
};
const petRules=Object.freeze({max:3,foodPack:5,foodPrice:15,bowlPortions:3,
    // сколько пунктов (из 100) теряется за минуту
    hunger:1.1,boredom:1.4,tiredness:.9,rest:5,lonely:.25,
    sickAfter:5,           // минут подряд в плохом состоянии — и питомец заболел
    lostAt:38,             // м: так далеко убежать от питомца, который идёт за тобой, — потеряется
    rideSpeed:5,           // м/с: так быстро пешком не ходят — значит, хозяин едет или перенёсся
    offlineRate:.15,offlineHours:12});
const petCharacters={
    playful:{label:'любит играть',play:1.4,sleep:.8,wander:1.1},
    lazy:{label:'любит поспать',play:.7,sleep:1.4,wander:.7},
    curious:{label:'всё интересно',play:1,sleep:1,wander:1.5},
};
if(typeof furnitureSpecial!=='undefined')Object.assign(furnitureSpecial,{pet_bed:40,pet_kennel:60,pet_bowl:15});   // цены в каталоге мебели

// У сиба-ину нет шага в GLB. Один раз при загрузке запекаем две походки.
// Пока лапа на земле, её скорость относительно корпуса равна скорости пути.
// В переносе плавно возвращаем её вперёд, сохраняя скорость в точках касания.
function dogGaits(THREE,root,base){
    const mixer=new THREE.AnimationMixer(root),act=mixer.clipAction(base);
    act.play();mixer.update(0);root.updateMatrixWorld(true);
    const bones={};
    root.traverse(o=>{if(o.isBone)bones[o.name.replace(/\d+$/,'')]=o;});
    const k=petKinds.dog.height/(new THREE.Box3().setFromObject(root,true).getSize(new THREE.Vector3()).y||1);
    const pos=b=>b.getWorldPosition(new THREE.Vector3()).multiplyScalar(k);
    const legs=[];
    for(const side of ['L','R'])for(const front of [true,false]){
        const names=front?['shoulder','elbow','wrist','hand']:['hip','knee','ankle','foot'];
        const chain=names.map(n=>bones[side+'_'+n+'_jnt']);
        if(chain.some(b=>!b)){act.stop();return [];}
        const points=chain.map(pos);
        // Проекция на плоскость движения. Вращения вокруг мировой X
        // сохраняют поперечный разнос лап, заданный моделью.
        const lengths=[],angles=[];
        for(let i=0;i<3;i++){
            const d=points[i+1].clone().sub(points[i]);
            lengths.push(Math.hypot(d.y,d.z));angles.push(Math.atan2(d.z,-d.y));
        }
        legs.push({chain,front,right:side==='R',points,lengths,angles});
    }
    const cog=bones.COG_jnt,up=new THREE.Vector3(0,1,0).applyQuaternion(cog.parent.getWorldQuaternion(new THREE.Quaternion()).invert());
    function bake(name,duration,stride,stance,height){
        const trot=name==='Trot',frames=40,times=[],positions=[],tracks=[],keys=new Map();
        const axis=new THREE.Vector3(),q=new THREE.Quaternion(),parent=new THREE.Quaternion();
        let i;
        function rotate(b,angle,yaw=false){
            if(!b)return;
            if(!keys.has(b))keys.set(b,[]);
            axis.set(yaw?0:1,yaw?1:0,0).applyQuaternion(b.parent.getWorldQuaternion(parent).invert());
            q.setFromAxisAngle(axis,angle).multiply(b.quaternion).toArray(keys.get(b),4*i);
        }
        for(i=0;i<=frames;i++){
            const t=i/frames,cycle=t*2*Math.PI;
            const bob=-.026-(trot?.014:.006)*Math.cos((t-stance*.5)*4*Math.PI);
            times.push(t*duration);
            cog.position.clone().addScaledVector(up,bob/k).toArray(positions,i*3);
            for(const {chain,front,right,points,lengths:[a,b,c],angles} of legs){
                const phase=(t+(right?.5:0)+(front?0:trot?.5:.71))%1;
                const u=Math.max(0,(phase-stance)/(1-stance)),lift=Math.sin(Math.PI*u)**2;
                const reach=stride*(stance*.5-phase+u*u*(3-2*u));
                // Кисть (или плюсна) следует за шагом. Для оставшихся
                // двух звеньев решаем треугольник, локоть и колено гнутся в разные стороны.
                const end=(front?.12:.08)+reach*2.5-(front?.42:.24)*lift;
                const down=points[0].y-points[3].y+bob-height*lift-c*Math.cos(end);
                const z=reach-(front?0:.052)-c*Math.sin(end);
                const d=Math.min(a+b-.0001,Math.max(Math.abs(a-b)+.0001,Math.hypot(down,z)));
                const direction=Math.atan2(z,down);
                const alpha=direction+(front?-1:1)*Math.acos((a*a+d*d-b*b)/(2*a*d));
                const beta=Math.atan2(d*Math.sin(direction)-a*Math.sin(alpha),d*Math.cos(direction)-a*Math.cos(alpha));
                const upper=alpha-angles[0],middle=beta-angles[1],lower=end-angles[2];
                rotate(chain[0],-upper);rotate(chain[1],upper-middle);
                rotate(chain[2],middle-lower);rotate(chain[3],lower+.16*lift);
            }
            rotate(bones.neck_base_jnt,-.24+.036*Math.sin(cycle),true);
            rotate(bones.head_jnt,.035*Math.sin(2*cycle-.45));
            rotate(bones.tail_1_jnt,.19*Math.sin(cycle-.6),true);
            for(const side of ['L','R'])rotate(bones[side+'_ear_base_jnt'],.065*Math.sin(2*cycle-.8));
        }
        tracks.push(new THREE.VectorKeyframeTrack(cog.name+'.position',times,positions));
        for(const b of Object.values(bones)){
            const values=keys.get(b);
            tracks.push(new THREE.QuaternionKeyframeTrack(b.name+'.quaternion',values?times:[0],values||b.quaternion.toArray()));
        }
        return new THREE.AnimationClip(name,duration,tracks);
    }
    const K=petKinds.dog;
    const clips=[bake('Walk',.58,K.stride,.56,.047),bake('Trot',.4,K.runStride,.39,.068)];
    act.stop();mixer.uncacheRoot(root);
    return clips;
}

// Small, reversible offsets on top of the GLB clips. Restore before the next
// mixer tick, including paused actions whose unchanged tracks aren't rewritten.
function petPose(T,p,root){
    const dog=p.kind==='dog',vec=()=>new T.Vector3(),quat=()=>new T.Quaternion();
    const joints=new Map(),changed=[],parent=quat(),axis=vec(),delta=quat(),v=vec();
    root.traverse(b=>{if(b.isBone)joints.set(b.name.replace(/\d+$/,''),b);});
    const head=joints.get(dog?'head_jnt':'head_'),neck=joints.get(dog?'neck_base_jnt':'neck_01_');
    const tail=joints.get('tail_1_jnt'),jaw=joints.get(dog?'jaw_jnt':'jaw_');
    const rest=new Map(),legs=[];
    function keep(b){
        if(!rest.has(b))rest.set(b,quat());
        if(changed.includes(b))return;
        rest.get(b).copy(b.quaternion);changed.push(b);
    }
    function bend(b,angle,yaw=false){
        if(!b||Math.abs(angle)<.0001)return;
        keep(b);
        b.parent.getWorldQuaternion(parent).invert();
        axis.set(yaw?0:1,yaw?1:0,0).applyQuaternion(p.model.quaternion).applyQuaternion(parent);
        b.quaternion.premultiply(delta.setFromAxisAngle(axis,angle));
    }
    for(const side of ['L','R'])for(const front of [true,false]){
        const end=joints.get(dog?side+(front?'_hand_jnt':'_foot_jnt'):(front?'hand':'foot')+side+'_');
        if(!end)continue;
        const tip=dog?end.parent:end;
        legs.push({end,front,chain:[tip.parent.parent,tip.parent,tip],anchor:vec(),rotation:quat(),locked:false});
    }
    let time=0,look=0,wag=0,meal=0;
    function restore(){
        while(changed.length){const b=changed.pop();b.quaternion.copy(rest.get(b));}
    }
    function apply(dt,h){
        time+=dt;
        const a=p.anim,awake=p.doing!=='sleep'&&p.doing!=='trick'&&!p.lesson&&!p.game&&!p.groom;
        const close=h&&Math.hypot(h.x-p.x,h.z-p.z)<4;
        const focus=awake&&close&&p.doing!=='eat'&&!p.sick;
        const angle=focus?Math.atan2(h.x-p.x,h.z-p.z)-p.model.rotation.y:0;
        const aim=Math.atan2(Math.sin(angle),Math.cos(angle));
        const ease=1-Math.exp(-dt*8);
        look+=((Math.abs(aim)<2.25?Math.max(-.64,Math.min(.64,aim)):0)-look)*ease;
        const eager=p.doing==='greet'||p.heart>Date.now();
        wag+=((focus?(eager?.64:.29):0)-wag)*ease;
        const feeding=p.doing==='eat'&&p.dish;
        meal+=((feeding?1:0)-meal)*(1-Math.exp(-dt*9));
        if(meal>.001){
            // Lower the shoulders and fold the elbows, keeping the paws planted.
            for(const leg of legs)if(leg.front){
                leg.chain[2].getWorldPosition(leg.anchor);
                leg.chain[2].getWorldQuaternion(leg.rotation);
                leg.anchor.addScaledVector(axis.set(0,0,-1).applyQuaternion(p.model.quaternion),meal*(dog?.038:.10));
            }
            bend(joints.get(dog?'spine_1_jnt':'spine_01_'),meal*(dog?1.05:.53));
            for(const leg of legs)if(leg.front){
                const chain=leg.chain;
                chain.forEach(keep);
                chain[2].getWorldPosition(v);
                fitLimb(...chain,v.subVectors(leg.anchor,v),axis.set(0,0,-1).applyQuaternion(p.model.quaternion));
                chain[2].quaternion.copy(chain[2].parent.getWorldQuaternion(parent).invert().multiply(leg.rotation));
            }
            bend(neck,meal*((dog?.22:.38)+.075*Math.sin(time*7)));
        }else if(dog&&awake){
            bend(neck,look,true);
            bend(head,focus?-.11:0);
        }
        if(dog&&awake)bend(tail,wag*Math.sin(time*12),true);
        if(p.doing==='eat')bend(jaw,.11*(1+Math.sin(time*15)));
        if(p.doing==='sleep')bend(neck,.022*Math.sin(time*2.7));
        if(p.doing==='invite'){
            bend(neck,.25+.19*Math.sin(time*7));
            bend(head,-.22);
        }
        if(p.doing==='beg')bend(head,-.18+.07*Math.sin(time*4));
        if(p.doing==='greet'&&!dog)bend(head,-.16+.09*Math.sin(time*5));
    }
    // Hold a planted paw in world space until toe-off. Limit the adjustment
    // so a sharp turn, a teleport or a missed frame cannot stretch the limbs.
    function plant(active){
        for(const leg of legs){
            if(!active){leg.locked=false;continue;}
            leg.end.getWorldPosition(v);
            const offset=v.y-p.model.position.y;
            const low=dog?.031:leg.front?.039:.078;
            if(offset>low+.009){leg.locked=false;continue;}
            if(!leg.locked||v.distanceToSquared(leg.anchor)>.0016){
                leg.anchor.copy(v);leg.locked=offset<=low;continue;
            }
            v.subVectors(leg.anchor,v);v.y=0;
            if(v.lengthSq()<1e-7)continue;
            leg.chain.forEach(keep);
            fitLimb(...leg.chain,v);
        }
    }
    return {restore,apply,plant};
}

// ---------- лежанка и миска в каталоге мебели ----------
if(globalThis.furnitureBuilds)Object.assign(globalThis.furnitureBuilds,{
    pet_kennel:(T,options)=>PetGear.kennel(T,options),
    // Круглая лежанка: мягкий бортик и подушка, ткань букле (Poly Haven wool_boucle).
    pet_bed(THREE,{paint}){
        const g=new THREE.Group(),t=new THREE.TextureLoader().load('decor/wool_boucle.jpg');
        t.wrapS=t.wrapT=THREE.RepeatWrapping;t.repeat.set(3,1);t.colorSpace=THREE.SRGBColorSpace;
        const fabric=new THREE.MeshStandardMaterial({color:0xb7a48a,map:t,roughness:.95});
        const pillow=new THREE.MeshStandardMaterial({color:0xe9e1d2,map:t,roughness:.95});
        const rim=new THREE.Mesh(new THREE.TorusGeometry(.27,.075,14,40),fabric);rim.rotation.x=Math.PI/2;rim.position.y=.085;rim.scale.z=1.25;g.add(rim);
        const base=new THREE.Mesh(new THREE.CylinderGeometry(.33,.34,.05,40),paint?paint(0x6f6152,.9):fabric);base.position.y=.025;g.add(base);
        const pad=new THREE.Mesh(new THREE.CylinderGeometry(.24,.25,.06,36),pillow);pad.position.y=.07;pad.scale.set(1,1,1);g.add(pad);
        g.scale.set(1.44,1,1.36);
        return g;
    },
    // Деревянная миска (Poly Haven wooden_bowl_01) на коврике. Корм рисует pets.js.
    async pet_bowl(THREE,{paint,loader}){
        const g=new THREE.Group();
        const mat=new THREE.Mesh(new THREE.BoxGeometry(.42,.008,.28),paint?paint(0x5b6b58,.95):new THREE.MeshStandardMaterial({color:0x5b6b58}));mat.position.y=.004;g.add(mat);
        try{
            const bowl=(await loader.loadAsync('furniture/extra/wooden_bowl_01.glb')).scene;
            const b=new THREE.Box3().setFromObject(bowl),s=b.getSize(new THREE.Vector3()),k=.2/Math.max(s.x,s.z),c=b.getCenter(new THREE.Vector3());
            const w=new THREE.Group();bowl.position.set(-c.x,-b.min.y,-c.z);w.add(bowl);w.scale.setScalar(k);w.position.set(-.06,.008,0);g.add(w);
            const w2=w.clone();w2.position.x=.1;w2.scale.setScalar(k*.85);g.add(w2);   // вторая — с водой
            const water=new THREE.Mesh(new THREE.CircleGeometry(.07,24),new THREE.MeshStandardMaterial({color:0x8fb6c6,roughness:.05,metalness:.1,transparent:true,opacity:.8}));
            water.rotation.x=-Math.PI/2;water.position.set(.1,.008+s.y*k*.85*.7,0);g.add(water);
        }catch{}
        return g;
    },
});

function createPets(THREE,scene,{earth,floor:level,ground=level,collision,furniture,message,hero,acts,person,raining=()=>false,covered}){
    const stairs=furniture?.steps&&typeof createBodyPhysics==='function'?
        createBodyPhysics({floor:level,steps:()=>furniture.steps()}):null;
    const floor=stairs?stairs.support:level;
    let wet=false,wasHome;
    const approach=createCompanionInteraction({person,acts,collision,message});
    const storage='riverside.walk.pets.v1',root=new THREE.Group();root.name='pets';scene.add(root);
    let pets=[],food=0,bowlFood=0,dirty=false,nextId=1;
    const now=()=>Date.now();
    const clamp=v=>Math.max(0,Math.min(100,v));

    // ---------- сохранение ----------
    function save(){
        try{localStorage.setItem(storage,JSON.stringify({food,bowlFood,nextId,saved:now(),pets:pets.map(p=>({
            id:p.id,kind:p.kind,name:p.name,character:p.character,x:+p.x.toFixed(2),z:+p.z.toFixed(2),yaw:+p.yaw.toFixed(2),
            homeX:+p.homeX.toFixed(2),homeZ:+p.homeZ.toFixed(2),mode:p.mode,sick:p.sick,lost:p.lost,lostX:p.lost?+p.lostX.toFixed(2):undefined,lostZ:p.lost?+p.lostZ.toFixed(2):undefined,
            bond:p.bond,bondDay:p.bondDay,earned:p.earned,skills:p.skills,
            food:Math.round(p.food),fun:Math.round(p.fun),energy:Math.round(p.energy),love:Math.round(p.love),bad:+p.bad.toFixed(2),born:p.born}))}));}catch{}
        dirty=false;
    }
    function load(){
        let d=null;try{d=JSON.parse(localStorage.getItem(storage));}catch{}
        if(!d)return;
        food=Math.max(0,d.food|0);bowlFood=Math.max(0,Math.min(petRules.bowlPortions,d.bowlFood|0));nextId=Math.max(1,d.nextId|0);
        const away=Math.min(petRules.offlineHours*60,Math.max(0,(now()-(+d.saved||now()))/60000))*petRules.offlineRate;
        for(const s of d.pets||[]){
            if(!petKinds[s.kind]||!Number.isFinite(s.x)||!Number.isFinite(s.z))continue;
            const p=makePet(s.kind,String(s.name||petKinds[s.kind].name).slice(0,20),s.x,s.z,s);
            p.energy=clamp(p.energy+away*2);
            if(p.mode==='follow')p.mode='home';
            nextId=Math.max(nextId,p.id+1);
        }
    }

    const lessons=['sit','down','paw','fetch'];
    const points=(v,max)=>Math.max(0,Math.min(max,v|0));
    function reward(p,skill){
        // Local calendar days, without a streak or a penalty for missed days.
        const d=new Date(now()),day=d.getFullYear()*10000+(d.getMonth()+1)*100+d.getDate();
        if(day>p.bondDay){p.bondDay=day;p.earned=0;}
        if(p.earned<5&&p.bond<25){p.bond++;p.earned++;}
        if(skill&&p.skills[skill]<3)p.skills[skill]++;
        p.heart=now()+2600;
        save();
    }

    // ---------- модели ----------
    const files=new Map(),loader=new THREE.GLTFLoader();
    const file=url=>{if(!files.has(url))files.set(url,fetch(url).then(r=>{if(!r.ok)throw new Error(url);return r.arrayBuffer();}));return files.get(url);};
    function loadModel(p){
        const K=petKinds[p.kind];
        file(K.file).then(buf=>loader.parseAsync(buf.slice(0),'models/')).then(gltf=>{
            const o=gltf.scene,clips=gltf.animations;
            if(p.kind==='dog'&&!clips.find(c=>c.name==='Walk'))clips.push(...dogGaits(THREE,o,clips.find(c=>c.name==='Idle')));
            if(p.kind==='cat'&&typeof PetGear!=='undefined')clips.push(PetGear.catRest(THREE,o,clips.find(c=>c.name===K.sit)));
            const mixer=new THREE.AnimationMixer(o);
            const idle=mixer.clipAction(clips.find(c=>c.name===K.idle));idle.play();mixer.update(0);o.updateMatrixWorld(true);
            const box=new THREE.Box3().setFromObject(o,true),k=K.height/((box.max.y-box.min.y)||1);
            // Куда смотрит морда: голова впереди центра — значит модель смотрит в +Z.
            let head=null;o.traverse(n=>{if(n.isBone&&!head&&/head/i.test(n.name))head=n;if(n.isMesh){n.castShadow=true;n.frustumCulled=false;}});
            const hz=head?head.getWorldPosition(new THREE.Vector3()).z:box.max.z,cz=(box.min.z+box.max.z)/2;
            o.scale.setScalar(k);o.position.set(-(box.min.x+box.max.x)/2*k,-box.min.y*k,-cz*k);
            const turn=new THREE.Group();turn.rotation.y=hz<cz?Math.PI:0;turn.add(o);p.model.add(turn);
            const actions=new Map(clips.map(c=>[c.name,mixer.clipAction(c)]));
            // Точка у губ движется вместе с мордой, даже когда зверь
            // оглядывается в клипе Idle. Для поглаживания берём темя.
            const mouth=o.getObjectByName(p.kind==='cat'?'tongue_05_0':'R_upperlip_1_jnt91');
            p.anim={turn,mixer,actions,current:idle,weights:new Map([[idle,1]]),holding:false,name:K.idle,mouth,head};
            p.anim.pose=petPose(THREE,p,o);
            p.anim.feet=animalFootContacts(p.model,K.height,()=>0);
            // Команда могла прийти, пока модель ещё загружалась.
            if(p.doing==='sleep')play(p,K.sleep,{hold:K.sleepAt});
            else if(p.doing==='eat'&&p.dish)play(p,K.idle,{hold:p.kind==='dog'?3:0});
            else if(['sit','eat','beg','shelter'].includes(p.doing))play(p,K.sit,{hold:K.sitAt});
        }).catch(e=>console.warn('pet model',e));
    }
    // Плавно переключить анимацию. hold — остановить на этом кадре (сидит, спит).
    function play(p,clip,{once=false,rate=1,hold=null,fade=.3,travel=false}={}){
        const a=p.anim;if(!a)return 0;
        const next=a.actions.get(clip)||a.actions.get(petKinds[p.kind].idle);
        if(a.current===next&&!once&&(a.hold??null)===hold){
            next.timeScale=a.holding?0:rate;return 0;
        }
        const phase=travel&&a.travel?a.current.time/a.current.getClip().duration:0;
        const duration=next.getClip().duration;
        if(once||!a.weights.has(next))next.reset();
        next.setLoop(once?THREE.LoopOnce:THREE.LoopRepeat,Infinity);
        next.clampWhenFinished=once;next.paused=false;
        next.timeScale=hold===null?rate:0;
        if(hold!==null)next.time=Math.min(hold,duration-.01);
        else if(travel)next.time=phase*duration;
        if(!a.weights.has(next))a.weights.set(next,0);
        next.setEffectiveWeight(a.weights.get(next)).play();
        a.current=next;a.hold=hold;a.holding=hold!==null;a.name=clip;a.fade=fade;a.travel=travel;
        return duration/Math.max(.01,rate);
    }
    function animatePet(p,dt){
        const a=p.anim;if(!a)return;
        // При смене команды посреди перехода продолжаем с текущих весов.
        // Парные fadeIn/fadeOut начинали бы каждый переход с 0 и 1.
        if(a.weights.size>1){
            const keep=Math.exp(-3*dt/a.fade);
            let remaining=1;
            for(const [action,w] of a.weights){
                if(action===a.current)continue;
                const weight=w*keep;
                if(weight<.004){action.stop();a.weights.delete(action);continue;}
                action.setEffectiveWeight(weight);a.weights.set(action,weight);remaining-=weight;
            }
            a.weights.set(a.current,remaining);a.current.setEffectiveWeight(remaining);
        }
        a.mixer.update(dt);
        if(p.kind==='dog'){
            // The curled Sleep clip shifts the dog's body left of its rig.
            const w=a.weights.get(a.actions.get('Sleep'))||0;
            a.turn.position.set(.21*w,.006*w,-.035*w);
        }else a.turn.position.y=.001*(a.weights.get(a.actions.get('CatRest'))||0);
    }

    // Табличка над питомцем: 🍖 💤 🎾 🤒 ❤ …
    const badgeCache=new Map();
    function badgeTexture(text){
        if(badgeCache.has(text))return badgeCache.get(text);
        const c=document.createElement('canvas');c.width=128;c.height=128;const g=c.getContext?.('2d');if(!g)return null;
        g.fillStyle='#fffbf2e6';g.beginPath();g.arc(64,60,48,0,Math.PI*2);g.fill();
        g.beginPath();g.moveTo(52,104);g.lineTo(76,104);g.lineTo(64,122);g.fill();
        g.font='56px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif';g.textAlign='center';g.textBaseline='middle';g.fillText(text,64,64);
        const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;badgeCache.set(text,t);
        // One texture per need, shared by all pets. Keep the glyph until the image loads.
        const icon={'🏠':'house','❓':'help','💤':'sleep','😴':'sleep','❤️':'heart','🍖':'food','🎾':'ball_game','🤒':'ambulance'}[text];
        if(icon&&globalThis.WalkPanels){
            const img=WalkPanels.picture(icon);
            img.onload=()=>{
                g.fillStyle='#fffaf0';g.beginPath();g.arc(64,60,48,0,Math.PI*2);g.fill();
                g.drawImage(img,24,20,80,80);t.needsUpdate=true;
            };
        }
        return t;
    }
    function needPicture(p){
        if(p.lost)return '❓';
        if(p.sick)return '🤒';
        if(p.doing==='sleep')return '💤';
        if(p.doing==='eat')return null;
        const intent=p.goal?.then||p.doing;
        if(p.rest?.rain||intent==='shelter')return '🏠';
        if(intent==='beg')return '🍖';
        if(intent==='invite'||p.game)return '🎾';
        if(p.doing==='greet'||p.heart>now())return '❤️';
        return p.food<25?'🍖':p.fun<25?'🎾':p.energy<20?'😴':null;
    }
    function setBadge(p,text){
        if(p.badgeText===text)return;p.badgeText=text;
        p.badge.visible=!!text;if(text)p.badge.material.map=badgeTexture(text),p.badge.material.needsUpdate=true;
    }

    function makePet(kind,name,x,z,s={}){
        const K=petKinds[kind];
        const model=new THREE.Group();root.add(model);
        const badge=new THREE.Sprite(new THREE.SpriteMaterial({depthTest:false,transparent:true}));
        badge.scale.setScalar(.26);badge.position.y=K.height+.3;badge.visible=false;badge.renderOrder=5;model.add(badge);
        const p={id:s.id||nextId++,kind,name,character:petCharacters[s.character]?s.character:Object.keys(petCharacters)[Math.floor(Math.random()*3)],
            x,z,yaw:+s.yaw||0,homeX:Number.isFinite(s.homeX)?s.homeX:x,homeZ:Number.isFinite(s.homeZ)?s.homeZ:z,
            mode:['home','follow','stay'].includes(s.mode)?s.mode:'home',sick:!!s.sick,lost:!!s.lost,
            food:Number.isFinite(s.food)?s.food:80,fun:Number.isFinite(s.fun)?s.fun:70,energy:Number.isFinite(s.energy)?s.energy:80,
            bond:points(s.bond,25),bondDay:points(s.bondDay,99991231),earned:points(s.earned,5),
            skills:Object.fromEntries(lessons.map(k=>[k,points(s.skills?.[k],3)])),
            love:Number.isFinite(s.love)?s.love:30,bad:+s.bad||0,born:s.born||now(),
            model,badge,badgeText:null,anim:null,doing:'idle',path:null,goal:null,until:0,think:Math.random()*2,speed:0,
            trick:0,greeted:0,lostX:Number.isFinite(s.lostX)?s.lostX:x,lostZ:Number.isFinite(s.lostZ)?s.lostZ:z};
        model.position.set(x,floor(x,z),z);model.rotation.y=p.yaw;
        pets.push(p);loadModel(p);return p;
    }

    // ---------- дом ----------
    // Клетки фундамента — это пол дома. Питомец гуляет по ним, а если дома нет —
    // рядом с местом, где его взяли.
    let homeCells=[],homeRevision=-1;
    function refreshHome(){
        if(homeRevision===earth.revision)return;homeRevision=earth.revision;homeCells=[];
        for(const [key,cell] of earth.landscape)if(cell?.type==='foundation'){const [x,z]=key.split(',').map(Number);homeCells.push({x,z});}
    }
    function homeSpot(p){
        refreshHome();
        const near=homeCells.filter(c=>Math.hypot(c.x-p.homeX,c.z-p.homeZ)<14);
        for(let k=0;k<8;k++){
            const c=near.length?near[Math.floor(Math.random()*near.length)]:{x:p.homeX+(Math.random()-.5)*6,z:p.homeZ+(Math.random()-.5)*6};
            const x=c.x+(Math.random()-.5)*.6,z=c.z+(Math.random()-.5)*.6;
            if(collision.free(x,z,petKinds[p.kind].body))return {x,z};
        }
        return {x:p.homeX,z:p.homeZ};
    }
    function insideHome(x,z){return !!earth.foundationAt(x,z);}
    // Если игрок построил дом позже, «дом» питомца переезжает туда.
    function settleHome(p){
        refreshHome();if(!homeCells.length)return;
        if(homeCells.some(c=>Math.hypot(c.x-p.homeX,c.z-p.homeZ)<1.5))return;
        let best=null,bd=Infinity;for(const c of homeCells){const d=Math.hypot(c.x-p.homeX,c.z-p.homeZ);if(d<bd){bd=d;best=c;}}
        if(best&&bd<60){p.homeX=best.x;p.homeZ=best.z;dirty=true;}
    }

    // ---------- вещи питомцев в доме ----------
    const items=id=>(furniture?.items||[]).filter(o=>o.id===id&&o.obj);
    const nearest=(list,x,z)=>list.reduce((b,o)=>!b||Math.hypot(o.x-x,o.z-z)<Math.hypot(b.x-x,b.z-z)?o:b,null);
    const kibbleMat=new THREE.MeshStandardMaterial({color:0x7a4a22,roughness:.8});
    const kibbleGeo=new THREE.SphereGeometry(.012,6,4);
    function showBowls(){
        for(const b of items('pet_bowl')){
            let k=b.obj.getObjectByName('kibble');
            if(!k){
                k=new THREE.InstancedMesh(kibbleGeo,kibbleMat,40);k.name='kibble';const m=new THREE.Matrix4();
                for(let i=0;i<40;i++){const a=Math.random()*6.28,r=Math.sqrt(Math.random())*.06;m.makeTranslation(-.06+Math.cos(a)*r,.045+Math.random()*.012,Math.sin(a)*r);k.setMatrixAt(i,m);}
                b.obj.add(k);
            }
            k.count=Math.round(40*bowlFood/petRules.bowlPortions);k.visible=bowlFood>0;
        }
    }

    function bedFor(p,id){
        const candidates=(furniture?.items||[]).filter(o=>
            (id?o.id===id:o.id==='pet_bed'||o.id==='pet_kennel')&&o.obj&&o.obj.visible!==false&&
            Math.abs((o.y??floor(o.x,o.z))-floor(o.x,o.z))<.4&&
            Math.hypot(o.x-p.x,o.z-p.z)<55&&!pets.some(q=>q!==p&&q.rest?.item===o));
        return nearest(candidates,p.x,p.z);
    }
    function toBed(p,item){
        const {x,z,rot=0}=item;
        p.rest={item,x,z,rot,y:item.y};
        if(item.id==='pet_kennel'&&Math.hypot(p.x-x,p.z-z)>.32){
            // Approach straight through the narrow door even on a rotated plot.
            go(p,{x:x+.88*Math.sin(rot),z:z+.88*Math.cos(rot),near:.015,then:'door'});
        }else go(p,{x,z,near:.015,then:'sleep'});
    }
    function wake(p){
        p.rest=null;p.dish=null;p.caring=false;p.goal=p.path=null;p.until=0;p.doing='idle';play(p,petKinds[p.kind].idle);
    }

    // ---------- «мозг» ----------
    // Каждое возможное дело получает «важность» из потребностей и характера.
    // Питомец берёт самое важное (с капелькой случайности, чтобы не был роботом).
    function atBowl(p,bowl,then){
        // The food dish is offset from the origin of the two-bowl mat.
        const r=bowl.rot||0;
        go(p,{x:bowl.x-.06*Math.cos(r),z:bowl.z+.06*Math.sin(r),
            near:then==='eat'?petKinds[p.kind].mealNear:.38,then});
    }
    function underCover(x,z){
        return covered?covered(x,z):insideHome(x,z);
    }
    function shelterFromRain(p){
        if(now()<(p.seekAfter||0))return false;
        p.seekAfter=now()+5000;
        refreshHome();
        const kennel=bedFor(p,'pet_kennel');
        const spot=nearest(homeCells.filter(c=>Math.hypot(p.x-c.x,p.z-c.z)<32&&
            Math.hypot(p.homeX-c.x,p.homeZ-c.z)<14&&underCover(c.x,c.z)&&
            collision.free(c.x,c.z,petKinds[p.kind].body)),p.x,p.z);
        if(kennel&&(!spot||Math.hypot(kennel.x-p.x,kennel.z-p.z)<Math.hypot(spot.x-p.x,spot.z-p.z))){
            toBed(p,kennel);p.rest.rain=true;
        }else if(spot)go(p,{...spot,then:'shelter',near:.08,fast:true});
        else return false;
        return true;
    }
    // Wait on the indoor side, off the line the resident walks through.
    function meetAtDoor(p,h){
        if(now()-(p.metAtDoor||0)<15000||Math.hypot(h.x-p.homeX,h.z-p.homeZ)>16)return false;
        const door=nearest((furniture?.items||[]).filter(o=>o.id?.startsWith('door_')&&
            o.obj?.visible!==false&&Math.hypot(o.x-h.x,o.z-h.z)<2),h.x,h.z);
        if(!door)return false;
        const s=Math.sin(door.rot||0),c=Math.cos(door.rot||0);
        for(const sign of [1,-1])for(const side of [1,-1]){
            const x=door.x+.86*s*sign+.62*c*side,z=door.z+.86*c*sign-.62*s*side;
            if(!insideHome(x,z)||!collision.free(x,z,petKinds[p.kind].body)||
                pets.some(q=>q!==p&&Math.hypot((q.goal?.x??q.x)-x,(q.goal?.z??q.z)-z)<.48))continue;
            p.metAtDoor=p.greeted=now();
            go(p,{x,z,near:.10,then:'greet',fast:true});return true;
        }
        return false;
    }
    function reactAtHome(p,h){
        if(p.sick||p.doing==='eat'||p.doing==='trick')return false;
        if(!wet&&(p.goal?.then==='shelter'||p.doing==='shelter')){wake(p);return false;}
        if(p.doing==='walk'&&p.goal?.then!=='look')return false;
        if(wet&&!underCover(p.x,p.z)&&shelterFromRain(p))return true;
        if(p.doing==='sleep')return false;
        if(p.arrival&&now()<p.arrival&&now()>(p.doorCheck||0)){
            p.doorCheck=now()+350;
            if(meetAtDoor(p,h)){p.arrival=0;return true;}
        }
        return false;
    }
    function choose(p,h){
        const C=petCharacters[p.character],K=petKinds[p.kind];
        const heroNear=Math.hypot(h.x-p.x,h.z-p.z);
        const dish=nearest(items('pet_bowl').filter(b=>b.obj.visible!==false&&(!wet||underCover(b.x,b.z))),p.x,p.z);
        const bowl=bowlFood>0?dish:null;
        if(p.food<35&&dish)return atBowl(p,dish,bowl?'eat':'beg');
        if(wet&&underCover(p.x,p.z)&&p.energy>24&&!(bowl&&p.food<75)){
            p.doing='shelter';p.until=now()+3500;play(p,K.sit,{hold:K.sitAt});return;
        }
        const options=[
            ['eat',bowl&&p.food<75?(100-p.food)*1.3:0],
            ['beg',!bowl&&p.food<35&&heroNear<12?(100-p.food)*.9:0],
            ['sleep',(100-p.energy)*1.1*C.sleep+(p.sick?25:0)],
            ['play',heroNear<10&&p.energy>25?(100-p.fun)*.8*C.play:0],
            ['greet',heroNear<4&&now()-p.greeted>90e3&&p.love>20&&collision.noWall(p.x,p.z,h.x,h.z)?28:0],
            ['wander',24*C.wander],
            ['sit',18*(p.character==='lazy'?1.5:1)],
        ];
        for(const o of options)o[1]+=Math.random()*12;
        options.sort((a,b)=>b[1]-a[1]);
        const pick=options[0][0];
        if(pick==='eat')return atBowl(p,bowl,'eat');
        if(pick==='beg')return go(p,{x:h.x,z:h.z,near:.8,then:'beg'});
        if(pick==='sleep'){
            const bed=bedFor(p);
            return bed?toBed(p,bed):go(p,{...homeSpot(p),then:'sleep'});
        }
        if(pick==='play')return go(p,{x:h.x,z:h.z,near:1,then:'invite',fast:true});
        if(pick==='greet'){p.greeted=now();return go(p,{x:h.x,z:h.z,near:.9,then:'greet',fast:true});}
        if(pick==='sit'){p.doing='sit';p.until=now()+6e3+Math.random()*8e3;play(p,K.sit,{hold:K.sitAt});return;}
        go(p,{...homeSpot(p),then:'look'});
    }
    function go(p,{x,z,near=.2,then='idle',fast=false}){
        const r=petKinds[p.kind].body;
        p.goal={x,z,near,then,fast};p.doing='walk';
        // The 25 cm path grid may miss a diagonal doorway. Leave along the
        // kennel axis first, including when an old save starts on the cushion.
        if(!p.checkedShelter){
            p.checkedShelter=true;
            p.shelter=items('pet_kennel').find(o=>Math.hypot(o.x-p.x,o.z-p.z)<.35);
        }
        const house=p.shelter;
        if(house&&(!furniture.items.includes(house)||Math.hypot(house.x-p.x,house.z-p.z)>.75))p.shelter=null;
        if(p.shelter&&Math.hypot(house.x-x,house.z-z)>.5){
            const rot=house.rot||0,door={x:house.x+.94*Math.sin(rot),z:house.z+.94*Math.cos(rot)};
            p.path=[door,...collision.route(door.x,door.z,x,z,r)];
        }else p.path=collision.route(p.x,p.z,x,z,r);
        p.stuck=0;
    }
    function arrive(p,h){
        const K=petKinds[p.kind],goal=p.goal,what=goal?.then||'idle';p.goal=null;p.path=null;
        // A route can terminate at the nearest free point, short of its goal.
        if(goal&&Math.hypot(goal.x-p.x,goal.z-p.z)>goal.near+.09&&
            (p.game||p.rest||['eat','beg','invite','greet','shelter'].includes(what))){cancel(p);return;}
        if(what==='door'&&p.rest)return go(p,{x:p.rest.x,z:p.rest.z,near:.015,then:'sleep'});
        if(p.game)return caught(p,h,what);
        if(what==='eat'){
            const bowl=nearest(items('pet_bowl').filter(o=>o.obj.visible!==false),p.x,p.z);
            if(bowlFood>0&&bowl&&Math.hypot(bowl.x-p.x,bowl.z-p.z)<.41&&collision.noWall(p.x,p.z,bowl.x,bowl.z)){
                bowlFood--;p.food=clamp(p.food+45);p.doing='eat';p.until=now()+5e3;
                p.dish=bowl;play(p,K.idle,{hold:p.kind==='dog'?3:0});faceTo(p,goal);showBowls();reward(p);
            }
            else p.doing='idle';
            return;
        }
        if(what==='shelter'||(what==='sleep'&&p.rest?.rain)){
            if(p.rest){p.shelter=p.rest.item;p.yaw=p.rest.rot;}
            p.doing='shelter';p.until=now()+3500;play(p,K.sit,{hold:K.sitAt});return;
        }
        if(what==='sleep'){
            if(p.rest){
                p.yaw=p.rest.rot;
                if(p.rest.item.id==='pet_kennel')p.shelter=p.rest.item;
            }
            p.doing='sleep';p.until=now()+20e3+Math.random()*25e3;
            play(p,K.sleep,{hold:K.sleepAt,fade:.6});return;
        }
        if(what==='beg'){
            p.doing='beg';p.until=now()+6000;faceTo(p,h);play(p,K.beg,{hold:K.sitAt});return;
        }
        if(what==='greet'){
            p.doing='greet';p.until=now()+4000;p.love=clamp(p.love+2);dirty=true;faceTo(p,h);play(p,K.idle);return;
        }
        if(what==='trick'){faceTo(p,h);trick(p);return;}
        if(what==='invite'&&Math.hypot(p.x-h.x,p.z-h.z)<2&&collision.noWall(p.x,p.z,h.x,h.z)){
            p.doing='invite';p.until=now()+2200;faceTo(p,h);play(p,K.idle,{hold:0});return;
        }
        p.doing='look';p.until=now()+2e3+Math.random()*4e3;play(p,K.idle);
    }
    function trick(p){
        const K=petKinds[p.kind],name=K.tricks[Math.floor(Math.random()*K.tricks.length)];
        const t=play(p,name,{once:true,fade:.2});p.doing='trick';p.until=now()+Math.max(1.2,t)*1000;
        p.fun=clamp(p.fun+12);p.energy=clamp(p.energy-4);
        dirty=true;
    }
    function faceTo(p,o){if(o)p.yaw=Math.atan2(o.x-p.x,o.z-p.z);}
    // Ответ на нажатие в открытом окне питомца или в телефоне: строку-подсказку внизу за окном не видно.
    function tell(text){
        const phone=document.getElementById('sale-phone');
        if(phone?.open&&typeof walkFeedback==='function')return walkFeedback(phone,text,2600);
        if(!panel.hidden){
            panel.querySelector('.hud-feedback')?.remove();
            const note=document.createElement('p');note.className='hud-feedback';note.setAttribute('role','status');note.textContent=text;
            panel.prepend(note);setTimeout(()=>note.remove(),2600);
        }
        message(text);
    }

    // Temporary activities never enter the save. Only finished actions count.
    function gear(p,key){
        p.props??={};
        if(!p.props[key]){
            const obj=PetGear[key](THREE);
            root.add(obj);p.props[key]=obj;
        }
        const obj=p.props[key];obj.visible=true;return obj;
    }
    function detach(p){
        p.leashed=false;
        if(p.props?.leash)p.props.leash.visible=false;
    }
    function cancel(p){
        detach(p);
        if(p.props)for(const obj of Object.values(p.props))obj.visible=false;
        p.lesson=p.groom=p.game=p.post=p.invited=p.request=null;
        wake(p);
    }
    const hand=new THREE.Vector3(),neck=new THREE.Vector3();
    function grip(h,side,out){
        if(person?.grip?.[side])person.grip[side].point(out);
        else if(person?.joints?.['hand'+side])person.joints['hand'+side].getWorldPosition(out);
        else out.set(h.x,(h.y||0)+.82,h.z);
        return out;
    }
    function showGear(p,h,dt){
        const cat=p.kind==='cat',K=petKinds[p.kind];
        if(p.leashed){
            neck.set(p.x,p.model.position.y+K.height*.76,p.z);
            if(p.anim?.head){
                p.anim.head.getWorldPosition(neck);
                neck.x-=Math.sin(p.yaw)*.07;neck.z-=Math.cos(p.yaw)*.07;
            }
            gear(p,'leash').userData.connect(grip(h,'l',hand),neck);
        }
        if(p.groom){
            const {key}=p.groom,obj=gear(p,key),t=p.groom.t+=dt;
            obj.position.copy(p.model.position);obj.rotation.y=p.yaw;
            if(key==='brush'){
                if(p.anim?.head)p.anim.head.getWorldPosition(obj.position);
                else obj.position.y+=K.height*.82;
                obj.position.y+=cat?.081:.10;
                obj.translateZ(-.07+.09*Math.cos(t*10));
                obj.scale.setScalar(cat?.73:1);
            }else{
                if(p.anim?.head){
                    p.anim.head.getWorldPosition(obj.position);
                    obj.translateZ(cat?-.07:-.14);
                    obj.position.y-=cat?.035:.08;
                }else obj.position.y+=K.height*.76;
                obj.scale.setScalar(cat?.77:1.15);
                obj.userData.rinse(t);
            }
            if(t>1.5){obj.visible=false;p.groom=null;}
        }
        if(p.game?.phase==='return'){
            const ball=p.game.ball;
            if(p.anim?.mouth)p.anim.mouth.getWorldPosition(ball.position);
            else ball.position.set(p.x,p.model.position.y+K.height*.6,p.z);
            ball.position.y-=ball.scale.x*.55;
            ball.position.x+=Math.sin(p.yaw)*ball.scale.x*.45;
            ball.position.z+=Math.cos(p.yaw)*ball.scale.x*.45;
        }
    }

    function practice(p,dt,h){
        const lesson=p.lesson,{key}=lesson,K=petKinds[p.kind],level=p.skills[key];
        if(p.sick||Math.hypot(h.x-p.x,h.z-p.z)>4.5)return cancel(p);
        faceTo(p,h);
        lesson.t+=dt;
        // First imitate with a pause, then respond immediately and hold longer.
        if(lesson.t<.38*(2-Math.min(level,2)))return;
        if(!lesson.shown){
            lesson.shown=true;lesson.t=0;
            const paw=p.kind==='dog'?['Shake',2]:['Lick',3.5];
            const [clip,hold]=key==='paw'?paw:key==='sit'?[K.sit,K.sitAt]:[K.sleep,K.sleepAt];
            play(p,clip,{hold,fade:.48});
        }
        if(lesson.t>=1+level*.4){
            p.lesson=null;p.doing='trick';p.until=now()+1300;
            p.fun=clamp(p.fun+5);reward(p,key);
        }
    }

    function throwBall(p,h,fetch){
        const K=petKinds[p.kind],angle=Math.atan2(p.x-h.x,p.z-h.z);
        const distance=fetch?1.6+p.skills.fetch*.72:1.7;
        for(const offset of [0,1,-1,1.65,-1.65]){
            const x=p.x+Math.sin(angle+offset)*distance,z=p.z+Math.cos(angle+offset)*distance;
            if(!collision.free(x,z,K.body)||!collision.clearReach(h.x,h.z,x,z)||
                !animalPassable(ground,p.x,p.z,x,z,K.body,.95))continue;
            const ball=gear(p,'ball'),radius=p.kind==='cat'?.039:.059;
            ball.scale.setScalar(radius);grip(h,'r',ball.position);
            p.game={phase:'throw',ball,fetch,t:0,age:0,from:ball.position.clone(),x,z,y:floor(x,z)+radius};
            p.doing='play';return;
        }
        message('🎾 Тут тісно. Спробуй на галявині.');
    }
    function advanceGame(p,h,dt){
        const g=p.game;
        g.age+=dt;
        if(p.sick||g.age>18||Math.hypot(h.x-p.x,h.z-p.z)>10)return cancel(p);
        if(g.phase==='throw'){
            // One low arc and a smaller bounce, both landing at ground level.
            const u=Math.min(1,g.t+=dt*1.35),v=u<.75?u/.75:(u-.75)*4;
            const y=u<.75?g.from.y+(g.y-g.from.y)*v:g.y;
            g.ball.position.set(g.from.x+(g.x-g.from.x)*u,y+(u<.75?1.42:.39)*v*(1-v),g.from.z+(g.z-g.from.z)*u);
            g.ball.rotation.x+=dt*9;
            if(u===1){
                g.phase='chase';
                go(p,{x:g.x,z:g.z,near:petKinds[p.kind].body,fast:true,then:'ball'});
            }
        }else if(g.phase==='return'&&p.goal&&Math.hypot(h.x-p.goal.x,h.z-p.goal.z)>.48){
            go(p,{x:h.x,z:h.z,near:.68,fast:true,then:'return'});
        }
    }
    function caught(p,h,what){
        const g=p.game;
        if(what==='ball'&&g.fetch){
            g.phase='return';
            return go(p,{x:h.x,z:h.z,near:.68,fast:true,then:'return'});
        }
        if(g.fetch&&(what!=='return'||Math.hypot(h.x-p.x,h.z-p.z)>1.1||!collision.clearReach(h.x,h.z,p.x,p.z)))return cancel(p);
        g.ball.visible=false;p.game=null;
        p.fun=clamp(p.fun+30);p.energy=clamp(p.energy-8);p.love=clamp(p.love+4);
        faceTo(p,h);
        if(g.fetch){
            const K=petKinds[p.kind];p.doing='sit';p.until=now()+1800;play(p,K.sit,{hold:K.sitAt});
        }else trick(p);
        reward(p,g.fetch?'fetch':null);
    }

    // ---------- движение ----------
    function walk(p,dt,h){
        const K=petKinds[p.kind],step=p.path?.[0];
        if(!step){arrive(p,h);return;}
        const last=p.path.length===1,dx=step.x-p.x,dz=step.z-p.z,d=Math.hypot(dx,dz);
        const stopAt=last?p.goal.near:.025;
        if(d<=stopAt+.02){p.path.shift();if(!p.path.length)arrive(p,h);return;}
        const far=p.goal?.fast||d>4||p.mode==='follow'&&Math.hypot(h.x-p.x,h.z-p.z)>4;
        // Сильно отстал от хозяина — догоняет вдвое быстрее.
        const chase=p.mode==='follow'&&!p.lost?1+Math.min(1,Math.max(0,Math.hypot(h.x-p.x,h.z-p.z)-6)/6):1;
        const speed=(p.leashed?Math.max(K.run,Math.min(4.6,lead.speed+.8)):far?K.run:K.walk)*(p.sick?.55:1)*chase;
        const want=Math.atan2(dx,dz);let turn=want-p.yaw;turn=Math.atan2(Math.sin(turn),Math.cos(turn));
        p.yaw+=Math.sign(turn)*Math.min(Math.abs(turn),dt*(d<.6?10:6));
        // Сильно не туда смотрит — сначала разворот на месте, иначе кружит вокруг цели.
        const facing=Math.cos(turn),advance=facing<.5?0:Math.min(d-stopAt,speed*dt)*facing;
        const fromX=p.x,fromZ=p.z;
        const moved=collision.move(p.x,p.z,p.x+Math.sin(p.yaw)*advance,p.z+Math.cos(p.yaw)*advance,K.body);
        // Дверные пороги и лестницы дома обрабатывает collision.move.
        if(stairs?.tread(p.x,p.z)||stairs?.tread(moved.x,moved.z)||insideHome(p.x,p.z)||insideHome(moved.x,moved.z)||animalPassable(ground,p.x,p.z,moved.x,moved.z,K.body,.95)){
            p.x=moved.x;p.z=moved.z;
        }
        // Застрял (впереди дерево, стена, мебель): ждём чуть-чуть, потом либо «почти дошёл»,
        // либо бросаем эту цель и думаем заново.
        const left=Math.hypot(step.x-p.x,step.z-p.z);
        p.stuck=advance>1e-4&&left>d-advance*.3?(p.stuck||0)+dt:0;
        if(p.stuck>1.2){
            if(!p.goal.retried){
                const goal=p.goal;go(p,goal);p.goal.retried=true;
            }else cancel(p);
            return;
        }
        // Считаем путь после столкновений, включая уклон. Поворот на месте
        // даёт короткое переступание, упор в стену не запускает бег.
        const distance=Math.hypot(p.x-fromX,p.z-fromZ)*Math.hypot(1,p.grade||0);
        const pivot=Math.min(Math.abs(turn),dt*6)*K.body*.55;
        p.speed=dt>0?Math.max(distance,pivot)/dt:0;
        if(p.speed<.025){play(p,K.idle,{fade:.2});return;}
        const run=far&&p.speed>K.walk*(p.anim?.name===K.runClip?1:1.18);
        const name=run?K.runClip:K.walkClip;
        const duration=p.anim?.actions.get(name)?.getClip().duration||1;
        play(p,name,{rate:p.speed*duration/(run?K.runStride:K.stride),fade:.19,travel:true});
    }

    // ---------- кадр ----------
    let clock=0,saveClock=0;
    // Как двигается хозяин: едет/перенёсся (riding) или стоит (still, секунды).
    const lead={x:NaN,z:NaN,speed:0,riding:0,still:0};
    function watchHero(dt,h){
        const step=Number.isFinite(lead.x)?Math.hypot(h.x-lead.x,h.z-lead.z):0,speed=dt>0?step/dt:0;
        lead.x=h.x;lead.z=h.z;
        lead.speed+=(speed-lead.speed)*Math.min(1,dt*4);
        lead.riding=step>5||lead.speed>petRules.rideSpeed?1.5:Math.max(0,lead.riding-dt);
        lead.still=speed<.6?lead.still+dt:0;
    }
    // Свободное сухое место рядом с хозяином.
    function besideHero(p,h){
        const r=petKinds[p.kind].body,y=floor(h.x,h.z);
        for(const d of [1.4,2.2,3.2,4.5])for(let k=0;k<10;k++){
            const a=p.id*1.7+k*.628,x=h.x+Math.cos(a)*d,z=h.z+Math.sin(a)*d;
            if(collision.free(x,z,r)&&Math.abs(floor(x,z)-y)<1)return {x,z};
        }
        return null;
    }
    // Хозяин уехал — питомец «ехал с ним»: ставим рядом, как только хозяин остановился.
    function catchUp(p,h){
        const s=besideHero(p,h);if(!s)return;cancel(p);
        p.x=s.x;p.z=s.z;p.path=null;p.goal=null;p.carried=false;p.grounded=true;p.y=floor(s.x,s.z);
        p.doing='look';p.until=now()+1500;faceTo(p,h);play(p,petKinds[p.kind].idle);dirty=true;
    }
    // Питомец с хозяином или ждёт на месте тоже ест из миски рядом и спит, когда устал.
    function selfCare(p,h,heroD){
        const following=p.mode==='follow';
        if(p.doing==='walk')return p.caring;
        if(p.doing==='eat'){if(now()<p.until)return true;p.doing='look';}
        if(p.doing==='sleep'){
            if(p.energy<98&&!(following&&heroD>4))return true;
            p.until=0;p.doing='look';p.caring=false;
        }
        if(following&&(heroD>4||lead.still<4)){p.caring=false;return false;}
        const bowl=p.food<45&&bowlFood>0?nearest(items('pet_bowl'),p.x,p.z):null;
        if(bowl&&Math.hypot(bowl.x-p.x,bowl.z-p.z)<14&&now()>(p.tried||0)){
            p.tried=now()+20e3;if(!p.post&&!following)p.post={x:p.x,z:p.z};
            p.caring=true;atBowl(p,bowl,'eat');return true;
        }
        if(p.energy<22){
            p.caring=true;
            const bed=bedFor(p);
            if(!following&&bed&&Math.hypot(bed.x-p.x,bed.z-p.z)<12){
                p.post={x:p.x,z:p.z};toBed(p,bed);return true;
            }
            p.doing='sleep';p.until=now()+30e3;play(p,petKinds[p.kind].sleep,{hold:petKinds[p.kind].sleepAt,fade:.6});return true;}
        p.caring=false;return false;
    }
    function update(dt,h,treatment){
        watchHero(dt,h);
        wet=!!raining();
        const home=insideHome(h.x,h.z);
        if(wasHome===false&&home)for(const p of pets)if(p.mode==='home')p.arrival=now()+3500;
        wasHome=home;
        dt=Math.min(dt,.1);clock+=dt;saveClock+=dt;
        const minutes=dt/60;
        for(const p of pets){
            const K=petKinds[p.kind];
            p.anim?.feet.restore();
            p.anim?.pose.restore();
            // Borrow only the model for the examination. A save during this
            // animation still records the pet's real home and walking route.
            if(treatment?.kind==='pet'&&p.id===treatment.pet){
                if(p.game||p.lesson||p.leashed||p.rest||p.groom)cancel(p);
                const {plan,base,item}=treatment.room,table=plan.clinic.table;
                const q=plan.point(table.x,table.z);
                p.model.position.set(q.x,base+table.top,q.z);
                p.model.rotation.set(0,item.r-1.2,0,'YXZ');
                setBadge(p,null);
                play(p,K.idle);
                animatePet(p,dt);
                continue;
            }
            // потребности
            p.food=clamp(p.food-petRules.hunger*minutes);
            p.fun=clamp(p.fun-petRules.boredom*minutes*(p.mode==='follow'?.3:1));
            p.energy=clamp(p.energy+(p.doing==='sleep'?petRules.rest:-petRules.tiredness)*minutes);
            const heroD=Math.hypot(h.x-p.x,h.z-p.z);
            p.love=clamp(p.love+(heroD<6?.05:-petRules.lonely)*minutes);
            const bad=p.food<8||p.fun<8&&p.energy<12;
            p.bad=bad?p.bad+minutes:Math.max(0,p.bad-minutes);
            if(!p.sick&&p.bad>petRules.sickAfter){p.sick=true;p.bad=0;dirty=true;message('🤒 '+p.name+' заболел'+(K===petKinds.cat?'а':'')+'! Вызови врача в телефоне или отведи в больницу.');}
            // Хозяин уехал или перенёсся — питомец с ним. Отстал пешком (застрял далеко) — потерялся.
            if(p.mode==='follow'&&!p.lost){
                if(lead.riding&&heroD>6)p.carried=true;
                if(p.carried){if(heroD<5)p.carried=false;else if(lead.still>.6)catchUp(p,h);}
                else if(heroD>petRules.lostAt)lose(p);
            }
            // Ждёт на месте, проголодался, а миска далеко — сам идёт домой, туда, где его корм.
            if(p.mode==='stay'&&p.food<25&&!p.caring&&bowlFood>0&&items('pet_bowl').length&&p.doing!=='walk'){
                const b=nearest(items('pet_bowl'),p.x,p.z),d=Math.hypot(b.x-p.x,b.z-p.z);
                if(d>=14&&d<80){p.mode='home';p.post=null;p.until=0;dirty=true;message('🏠 '+p.name+' побежал'+(p.kind==='cat'?'а':'')+' домой.');}
            }
            if(p.dish&&p.doing==='eat'&&now()>=p.until){p.dish=null;p.doing='look';play(p,K.idle);}
            if(p.doing!=='eat')p.dish=null;
            if(p.dish&&(!furniture.items.includes(p.dish)||Math.hypot(p.x-p.dish.x,p.z-p.dish.z)>.43))wake(p);
            if(p.rest){
                const {item,x,z,y,rot}=p.rest;
                if((p.rest.rain&&!wet)||!furniture.items.includes(item)||!item.obj||item.obj.visible===false||x!==item.x||z!==item.z||
                    y!==item.y||rot!==(item.rot||0)||p.doing==='sleep'&&now()>=p.until&&p.energy>=98)wake(p);
            }
            if(p.invited&&!p.invited())p.invited=p.request=null;
            if(p.leashed){
                p.lineCheck=(p.lineCheck||0)-dt;
                if(heroD>3.2||lead.riding||p.lost||p.sick)detach(p);
                else if(p.lineCheck<=0){
                    p.lineCheck=.1;
                    if(!collision.clearReach(h.x,h.z,p.x,p.z))detach(p);
                }
            }
            if(p.invited&&!p.game){
                faceTo(p,h);
            }else if(p.lost){
                if(p.doing!=='walk'&&now()>p.until){const a=Math.random()*6.28;go(p,{x:p.lostX+Math.cos(a)*4,z:p.lostZ+Math.sin(a)*4,then:'look'});}
            }else if(p.game){
                advanceGame(p,h,dt);
            }else if(p.lesson){
                practice(p,dt,h);
            }else if(p.rest){
                // Walking to reserved bedding or sleeping on it.
            }else if(p.leashed){
                if(heroD>1.05&&(!p.goal||Math.hypot(p.goal.x-h.x,p.goal.z-h.z)>.32))go(p,{x:h.x,z:h.z,near:.8,fast:true,then:'look'});
                else if(heroD<=1.05&&p.goal)wake(p);
            }else if(p.mode==='follow'&&p.carried){
                if(p.doing==='walk'){p.path=null;p.goal=null;p.doing='look';p.until=0;play(p,K.idle);}
            }else if(p.mode==='follow'){
                if(p.caring&&heroD>4&&p.doing==='walk')wake(p);
                if(selfCare(p,h,heroD)){}else
                if(heroD>1.6&&(!p.goal||Math.hypot(p.goal.x-h.x,p.goal.z-h.z)>1)){go(p,{x:h.x,z:h.z,near:1.2,then:'look'});}
                else if(heroD<=1.6&&p.doing==='walk'){p.path=null;p.goal=null;p.doing='look';p.until=now()+1500;play(p,K.idle);faceTo(p,h);}
                else if(p.doing!=='walk'&&now()>p.until){p.doing='look';p.until=now()+2e3;play(p,K.idle);}
            }else if(p.mode==='stay'){
                if(selfCare(p,h,heroD)){}
                // Поел — обратно туда, где велели ждать.
                else if(p.post&&p.doing!=='walk'&&now()>p.until){const q=p.post;p.post=null;if(Math.hypot(q.x-p.x,q.z-p.z)>.6){p.caring=true;go(p,{...q,near:.2,then:'look'});}}
                else if(p.doing==='walk')arrive(p,h);
                else if(now()>p.until){p.doing='sit';p.until=now()+8e3;play(p,K.sit,{hold:K.sitAt});}
            }else{
                if(p.doing==='greet'||p.doing==='beg'||p.doing==='invite')faceTo(p,h);
                if(p.doing==='invite'&&now()>=p.until){
                    if(heroD<2&&collision.clearReach(p.x,p.z,h.x,h.z)&&collision.free(p.x,p.z,K.body+.29))trick(p);
                    else wake(p);
                }
                const reacted=reactAtHome(p,h);
                // дома: думаем, когда закончили прошлое дело
                if(p.doing==='sleep'&&p.energy>=98)p.until=0;
                if(!reacted&&p.doing!=='walk'&&now()>p.until){p.think-=dt;if(p.think<=0){p.think=.5+Math.random()*1.5;choose(p,h);}}
                // если игрок далеко, а питомец гуляет вне дома — пусть идёт домой
                if(p.doing!=='walk'&&Math.hypot(p.x-p.homeX,p.z-p.homeZ)>18&&now()>p.until)go(p,{...homeSpot(p),then:'look'});
            }
            if(p.doing==='walk'&&p.grounded!==false)walk(p,dt,h);
            if((p.doing!=='walk'||p.grounded===false)&&p.anim?.travel)play(p,K.idle,{fade:.2});
            // позиция и поворот модели
            const dy=p.yaw-p.model.rotation.y;
            const yaw=p.model.rotation.y+Math.max(-6*dt,Math.min(6*dt,Math.atan2(Math.sin(dy),Math.cos(dy))));
            supportAnimal(p,floor,yaw,K.body,K.body*.42,dt,ground);
            const onBed=p.rest&&(p.doing==='sleep'||Math.hypot(p.x-p.rest.x,p.z-p.rest.z)<.46);
            const lift=onBed?(p.rest.y??p.y)-p.y+.1:0;
            if(lift||p.lift){
                p.lift=(p.lift||0)+(lift-(p.lift||0))*Math.min(1,dt*9);
                if(Math.abs(p.lift)<.0001)p.lift=0;
            }
            p.model.position.set(p.x,p.y+(p.lift||0),p.z);
            const indoor=insideHome(p.x,p.z);
            if(indoor||onBed||stairs?.tread(p.x,p.z))p.pitch=p.roll=0;
            p.model.rotation.set(-p.pitch,yaw,-p.roll,'YXZ');
            // табличка
            p.badge.position.y=(p.doing==='sleep'?K.height*.42:K.height)+.20;
            setBadge(p,needPicture(p));
            animatePet(p,dt);
            p.anim?.pose.apply(dt,h);
            // Keep the horizontal lock on level ground. The slope solver
            // has the last word on vertical clearance, especially at a crest.
            p.anim?.pose.plant(p.grounded&&heroD<12&&p.anim.travel&&!onBed&&!p.lift&&
                Math.abs(p.pitch)+Math.abs(p.roll)+p.bend<.10);
            if(p.leashed||p.groom||p.game)showGear(p,h,dt);
            // Поправляем только отрисовку. Опора тела, маршрут и падение
            // остаются за физикой. Трюк или положение на лежанке задаёт клип.
            if(p.anim&&p.grounded&&heroD<20&&!onBed&&!p.lift&&(p.anim.travel||p.anim.name===K.idle||p.anim.name===K.sit)){
                p.anim.feet(floor,p,heroD<12);
            }
            // A seated hock is lower than the toe samples in the standing rig.
            if(p.anim?.name===K.sit){
                const weight=p.anim.weights.get(p.anim.current)||0;
                p.model.position.y+=weight*(p.kind==='dog'?.002:.0004);
            }
        }
        if(clock>1){clock=0;showBowls();if(!panel.hidden)renderPanel();}
        if(saveClock>5){saveClock=0;if(dirty)save();}
    }
    function lose(p){
        cancel(p);
        const a=Math.random()*6.28,r=22+Math.random()*14;
        let x=p.homeX+Math.cos(a)*r,z=p.homeZ+Math.sin(a)*r;
        const dry=(x,z)=>floor(x,z)>floor(p.homeX,p.homeZ)-2.5;   // не в реке
        for(let k=0;k<30&&(!collision.free(x,z,.4)||!dry(x,z));k++){const b=Math.random()*6.28;x=p.homeX+Math.cos(b)*r;z=p.homeZ+Math.sin(b)*r;}
        p.lost=true;p.mode='home';p.x=p.lostX=x;p.z=p.lostZ=z;p.path=null;p.goal=null;p.doing='look';p.until=0;dirty=true;
        message('❓ '+p.name+' отстал'+(p.kind==='cat'?'а':'')+' и потерял'+(p.kind==='cat'?'ась':'ся')+'! Поищи у леса около дома или позвони в полицию.');
    }

    // ---------- окно питомца ----------
    const css=document.createElement('style');css.textContent=`
#pet-panel{position:fixed;left:50%;transform:translateX(-50%);bottom:max(12px,env(safe-area-inset-bottom));z-index:31;width:min(380px,94vw);
  background:var(--ui-paper,#fffbf2);color:var(--ui-ink,#22362b);border-radius:18px;box-sizing:border-box;max-height:94dvh;overflow:auto;padding:10px 12px;box-shadow:0 8px 30px #0004;font-family:var(--ui-font,system-ui)}
#pet-panel[hidden]{display:none}
#pet-panel h2{margin:0 0 2px;font-size:19px;display:flex;align-items:center;gap:6px}
#pet-panel h2 .x{margin-left:auto;border:0;background:var(--ui-paper-2,#f3efe2);border-radius:50%;width:34px;height:34px;font-size:20px}
#pet-panel h2 .rn{border:0;background:none;font-size:16px;padding:2px 4px}
#pet-panel .who{margin:0 0 8px;font-size:13px;color:var(--ui-muted,#5d6f62)}
#pet-panel .bars{display:grid;grid-template-columns:auto 1fr auto 1fr;gap:5px;align-items:center;font-size:12px;margin-bottom:10px}
#pet-panel .bar{height:10px;border-radius:99px;background:#e6e1d2;overflow:hidden}#pet-panel .bar i{display:block;height:100%}
#pet-panel h2>span{min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#pet-panel h2 button{flex:none;min-width:40px;min-height:40px;cursor:pointer}
#pet-panel .bond{display:flex;gap:2px;flex:none;margin-left:auto}
#pet-panel .bond span,#pet-panel .bond i{display:block;width:clamp(16px,5.7vw,23px);height:22px;background:#ded7c9}
#pet-panel .bond span{clip-path:polygon(50% 97%,9% 56%,1% 36%,4% 18%,16% 6%,34% 6%,50% 20%,66% 6%,84% 6%,96% 18%,99% 36%,91% 56%)}
#pet-panel .bond i{background:#de455c}
#pet-panel .acts{display:grid;grid-auto-columns:minmax(0,1fr);grid-auto-flow:column;gap:5px;margin-top:7px}
#pet-panel .acts button{display:grid;align-content:center;justify-items:center;gap:3px;min-width:0;border:0;border-radius:13px;padding:6px 1px;min-height:52px;background:#f2ecde;color:#283e32;font:700 clamp(10px,2.9vw,12px) var(--ui-font,system-ui);cursor:pointer}
#pet-panel .acts img{width:100%;height:38px;object-fit:contain;pointer-events:none}
#pet-panel .tricks img{height:clamp(46px,14vw,60px)}
#pet-panel .tricks button{background:#e3eee5}
#pet-panel .doctor button{grid-auto-flow:column;align-items:center;justify-content:center;gap:14px;min-height:92px;background:#fde6e2;box-shadow:inset 0 0 0 3px #d8483b;font-size:17px}
#pet-panel .doctor img{width:96px;height:78px}
#pet-panel .dots{display:flex;gap:4px}
#pet-panel .dots i{width:8px;height:8px;background:#bbccbf;border-radius:50%}
#pet-panel .dots .filled{background:#297451}
#pet-panel .acts button[aria-pressed=true]{background:#2c6f4e;color:white}
#pet-panel .acts button:active{box-shadow:inset 0 0 0 2px #297451}
#pet-panel .acts button:disabled{opacity:.48}
#pet-panel .tip{margin:8px 0 0;font-size:12px;color:var(--ui-muted,#5d6f62)}
#pet-panel .tip:empty{display:none}
@media(min-width:610px) and (max-height:600px){
 #pet-panel{width:min(700px,94vw);display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px 12px}
 #pet-panel h2{grid-column:1;grid-row:1}
 #pet-panel .who{grid-column:1;grid-row:2;margin:0}
 #pet-panel .bars{grid-column:2;grid-row:1/3;margin:0}
 #pet-panel .acts{margin:0}
 #pet-panel :is(.tricks,.doctor){grid-column:2;grid-row:3/5}
 #pet-panel .tricks img{height:65px}
 #pet-panel .tip{grid-column:1/-1;margin:0}
 #pet-panel .acts img{max-height:32px}
 #pet-panel .tricks img{max-height:65px}
}
#pet-shop{display:grid;gap:8px;margin:0 18px 12px}
#pet-shop h3{margin:2px 0 0;font:800 15px var(--ui-font,system-ui)}
#pet-shop .row{display:grid;grid-template-columns:repeat(3,1fr);gap:8px}
#pet-shop button{display:grid;justify-items:center;gap:2px;border:1px solid var(--ui-line,#e2dccb);border-radius:14px;padding:9px 4px;min-height:64px;background:var(--ui-paper-2,#f3efe2);color:var(--ui-ink,#22362b);font:800 14px var(--ui-font,system-ui)}
#pet-shop button b{font-size:22px;line-height:1}#pet-shop button small{font:600 12px var(--ui-font,system-ui);color:var(--ui-muted,#5d6f62)}
#pet-shop p{margin:0;font:600 13px var(--ui-font,system-ui);color:var(--ui-muted,#5d6f62)}
#pet-name-dlg{border:0;border-radius:18px;padding:18px;width:min(360px,92vw);background:var(--ui-paper,#fffbf2);color:var(--ui-ink,#22362b);font-family:var(--ui-font,system-ui)}
#pet-name-dlg .face{display:block;width:110px;height:110px;margin:0 auto 6px;object-fit:contain}
#pet-name-dlg::backdrop{background:#0003}#pet-name-dlg h2{margin:0 0 10px;font-size:19px}
#pet-name-dlg input{width:100%;box-sizing:border-box;font:700 17px var(--ui-font,system-ui);padding:10px 12px;border-radius:12px;border:1px solid var(--ui-line,#e2dccb);margin-bottom:10px}
#pet-name-dlg .names{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:12px}#pet-name-dlg .names button{border:0;border-radius:99px;padding:6px 10px;background:var(--ui-paper-2,#f3efe2);font:700 13px var(--ui-font,system-ui)}
#pet-name-dlg .no{position:absolute;right:10px;top:10px;width:48px;height:48px;min-height:0;padding:0;border:0;border-radius:50%;background:var(--ui-paper-2,#f3efe2);color:inherit;font:600 30px/1 system-ui}
#pet-name-dlg .cost{display:inline-flex;align-items:center;gap:4px;margin-left:8px;vertical-align:middle}#pet-name-dlg .cost img{width:24px;height:24px}
#pet-name-dlg .ok{width:100%;border:0;border-radius:999px;padding:12px;background:var(--ui-primary,#2f7a52);color:#fff;font:800 16px var(--ui-font,system-ui)}`;
    document.head.append(css);
    const panel=document.createElement('section');panel.id='pet-panel';panel.hidden=true;panel.setAttribute('role','dialog');document.body.append(panel);
    let open=null;
    function mood(p){
        if(p.lost)return '❓ Надо найти';if(p.sick)return '🤒 Болеет — нужен врач';
        if(p.doing==='sleep')return '💤 Спит';
        if(p.food<25)return '🍖 Хочет есть';if(p.energy<20)return '😴 Хочет спать';if(p.fun<25)return '😕 Скучает';
        const avg=(p.food+p.fun+p.energy+p.love)/4;
        return avg>75?'😊 Всё отлично':avg>50?'🙂 Всё хорошо':'😐 Так себе';
    }
    const bar=(label,v,color)=>`<span>${label}</span><span class="bar"><i style="width:${Math.round(v)}%;background:${color}"></i></span>`;
    function renderPanel(){
        const p=pets.find(q=>q.id===open);if(!p)return closePanel();
        const h=hero(),near=Math.hypot(h.x-p.x,h.z-p.z)<4.5&&!p.lost,bowls=items('pet_bowl').length;
        const age=Math.floor((now()-p.born)/864e5);
        const picture=(key,label,img,enabled=true)=>{
            const skill=p.skills[key],dots=skill==null?'':'<span class="dots">'+[1,2,3].map(n=>'<i class="'+(n<=skill?'filled':'')+'"></i>').join('')+'</span>';
            return `<button data-pet="${key}" aria-label="${label}${dots?' '+skill+' / 3':''}" ${enabled?'':'disabled'} ${key==='leash'?'aria-pressed="'+!!p.leashed+'"':''}>
                <img alt="" src="${img.includes('/')?'icons/':'../ui/toys/'}${img}.webp"><span>${label}</span>${dots}</button>`;
        };
        const hearts=[0,1,2,3,4].map(i=>`<span><i style="width:${Math.min(100,Math.max(0,p.bond-i*5)*20)}%"></i></span>`).join('');
        const trick=(key,label)=>picture(key,label,'pets/'+p.kind+'-'+key,near&&!p.sick);
        const html=`<h2><img alt="" width="38" height="38" src="../ui/toys/${p.kind}.webp"><span>${esc(p.name)}</span>
<button class="rn" data-pet="rename" aria-label="Змінити ім’я">✏️</button>
<div class="bond" role="img" aria-label="Дружба ${p.bond} / 25">${hearts}</div>
<button class="x" data-pet="close" aria-label="Закрити">×</button></h2>
<div class="who">${mood(p)} · ${petCharacters[p.character].label}${age?' · разом '+age+' дн.':''}</div>
<div class="bars">${bar('🍖 Ситість',p.food,'#d08a3a')}${bar('🎾 Гра',p.fun,'#3f7fc4')}${bar('⚡ Енергія',p.energy,'#8a6fc0')}${bar('❤️ Ласка',p.love,'#d0506a')}</div>
<div class="acts care">
${picture('pet','Ласка','cheer',near)}
${picture('feed',(bowls?'Миска':'Їжа')+' · '+food,'food',food>0&&!p.lost)}
${picture('bath','Купати','soap',near)}
${picture('brush','Щітка','pets/brush',near)}
${picture('play','Грати','pets/ball',near&&!p.sick)}
</div>
${p.sick?`<div class="acts doctor">${picture('doctor','Лікар','ambulance',!p.lost)}</div>`:`<div class="acts tricks">
${trick('sit','Сидіти')}${trick('down','Лежати')}${trick('paw','Дай лапу')}${trick('fetch','Принеси')}
</div>`}
<div class="acts travel">
${p.lost?picture('find','Знайшов!','paw',Math.hypot(h.x-p.x,h.z-p.z)<4):[
    picture('leash',p.leashed?'Зняти':'Повідок','pets/leash',p.leashed||near&&!p.sick),
    p.mode==='follow'?picture('stay','Чекай','wave'):picture('follow','За мною','paw'),
    p.mode==='follow'||p.mode==='stay'?picture('home','Додому','house'):'',
    items('pet_bed').length?picture('bed','Лежанка','furniture/pet_bed',!!bedFor(p,'pet_bed')):'',
    items('pet_kennel').length?picture('kennel','Будка','furniture/pet_kennel',!!bedFor(p,'pet_kennel')):''
].join('')}
</div>
<p class="tip">${p.lost?'Підійди ближче або зателефонуй у поліцію.':p.sick?'':!near?'Підійди ближче.':!food?'Корм є в телефоні у розділі «Улюбленці».':!items('pet_bed').length&&!items('pet_kennel').length?'Лежанка та будка є в каталозі меблів.':''}</p>`;
        if(panel.dataset.html!==html){panel.dataset.html=html;panel.innerHTML=html;}
    }
    const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
    function openPanel(p){open=p.id;panel.hidden=false;panel.scrollTop=0;renderPanel();}
    function closePanel(){panel.hidden=true;open=null;}
    globalThis.addEventListener?.('keydown',e=>{if(e.key==='Escape'&&open&&!document.querySelector?.('dialog[open]'))closePanel();});
    panel.addEventListener('click',e=>{
        const b=e.target.closest('[data-pet]');if(!b)return;
        const p=pets.find(q=>q.id===open),act=b.dataset.pet,K=p&&petKinds[p.kind],h=hero();
        if(act==='close'||!p)return closePanel();
        if(act==='rename'){askName(p.kind,p.name,name=>{p.name=name;dirty=true;renderPanel();});return;}
        if(b.disabled||p.lost&&act!=='find')return;
        // Питомец болеет: скорая приезжает сюда и лечит его (clinic.js, бесплатно).
        if(act==='doctor'){
            closePanel();
            const clinic=globalThis.cityServices?.clinic;
            if(clinic?.callAmbulance)clinic.callAmbulance();else message('Отведи питомца в больницу.');
            return;
        }
        if(act==='bed'||act==='kennel'){
            const bed=bedFor(p,'pet_'+act);if(!bed)return;
            cancel(p);p.mode='home';toBed(p,bed);dirty=true;return closePanel();
        }
        if(act==='leash'&&p.leashed){detach(p);return closePanel();}
        if(lessons.includes(act)&&act!=='fetch'){
            if(p.sick||Math.hypot(h.x-p.x,h.z-p.z)>4.5||!collision.clearReach(h.x,h.z,p.x,p.z))return;
            cancel(p);p.doing='lesson';p.lesson={key:act,t:0};return closePanel();
        }
        if(['feed','pet','play','fetch','brush','bath','leash'].includes(act)){
            const ball=act==='play'||act==='fetch',groom=act==='brush'||act==='bath';
            if(act==='feed'&&food<=0||(ball||act==='leash')&&p.sick)return;
            const bowl=act==='feed'&&items('pet_bowl').sort((a,b)=>
                Math.hypot(h.x-a.x,h.z-a.z)-Math.hypot(h.x-b.x,h.z-b.z))[0];
            if(bowl&&bowlFood>=petRules.bowlPortions){tell('Миска и так полная.');return;}
            let request;
            const available=()=>(!request||request===p.request)&&pets.includes(p)&&!p.lost&&(!bowl||items('pet_bowl').includes(bowl)&&bowl.obj.visible);
            const feed=act==='feed',cat=p.kind==='cat';
            if(approach({animal:bowl||p,bowl:!!bowl,kind:ball?'playPet':feed?'feed':'pet',
                radius:bowl?0:feed?(cat?.28:.34):K.body,height:bowl?.09:K.height*(feed?.72:.88),available,
                contact:bowl?null:out=>{
                    const joint=feed?p.anim?.mouth:p.anim?.head;
                    if(!joint)return false;
                    joint.getWorldPosition(out);
                    if(!feed)out.y+=cat?.054:.075;
                    return true;
                },
                wait:watch=>{
                    if(bowl)return;
                    cancel(p);request=p.request={};p.doing='look';p.invited=watch;
                    play(p,K.idle);faceTo(p,h);
                },
                accept(){
                    if(!available())return;
                    if(act==='feed'){
                        if(food<=0||bowl&&bowlFood>=petRules.bowlPortions)return;
                        food--;
                        if(bowl){
                            bowlFood=petRules.bowlPortions;showBowls();message('🍖 Корм в миске. '+p.name+' поест, когда проголодается.');
                            if(p.food<70&&p.mode==='home')p.until=0;
                        }else{
                            p.food=clamp(p.food+45);p.love=clamp(p.love+3);p.until=now()+4e3;
                            p.doing='eat';play(p,K.sit,{hold:K.sitAt});
                            message('🍖 '+p.name+' ест с руки. '+K.sounds[1]);
                        }
                    }else if(ball){
                        throwBall(p,h,act==='fetch');return;
                    }else if(act==='leash'){
                        for(const other of pets)detach(other);
                        p.mode='follow';p.leashed=true;p.lineCheck=0;dirty=true;return;
                    }else{
                        if(groom){
                            p.groom={key:act==='bath'?'foam':'brush',t:0};
                            for(let i=0;i<3;i++)globalThis.GameAudio?.burst?.(act==='bath'?2400:1200,650,.17,.025,{type:'noise',delay:i*.32,q:.85,attack:.03});
                        }
                        p.love=clamp(p.love+8);p.fun=clamp(p.fun+4);
                        p.doing='sit';p.until=now()+4e3;play(p,K.sit,{hold:K.sitAt});message('❤️ '+K.sounds[1]);
                    }
                    globalThis.GameAudio?.cue?.(bowl?'feed':p.kind==='cat'?'cat':'dog');
                    if(bowl)save();else reward(p);
                }
            }))closePanel();
            return;
        }
        cancel(p);
        if(act==='follow'||act==='find'){p.mode='follow';p.lost=false;p.post=null;p.caring=false;p.doing='look';p.until=0;dirty=true;message('🐾 '+p.name+' идёт за тобой.');}
        if(act==='home'){p.mode='home';p.post=null;p.caring=false;p.doing='look';p.until=0;go(p,{...homeSpot(p),then:'look'});dirty=true;message('🏠 '+p.name+' побежал'+(p.kind==='cat'?'а':'')+' домой.');}
        if(act==='stay'){p.mode='stay';p.post=null;p.caring=false;p.path=null;p.goal=null;p.doing='look';p.until=0;dirty=true;message('✋ '+p.name+' ждёт здесь.');}
        renderPanel();
    });

    // ---------- имя ----------
    const nameDlg=document.createElement('dialog');nameDlg.id='pet-name-dlg';document.body.append(nameDlg);
    function askName(kind,current,done,price=0){
        const K=petKinds[kind];
        // Имя уже вписано: ребёнку, который не читает, хватит одного касания «Готово».
        const first=current||K.names[Math.floor(Math.random()*K.names.length)];
        nameDlg.innerHTML=`<button type="button" class="no" aria-label="Закрыть">×</button><img class="face" src="../ui/toys/${kind}.webp" alt=""><h2>${current?'Как назовёшь питомца?':kind==='cat'?'Как назовёшь котёнка?':'Как назовёшь щенка?'}</h2><input maxlength="20" value="${esc(first)}" placeholder="Имя"><div class="names">${K.names.map(n=>`<button type="button">${n}</button>`).join('')}</div><button type="button" class="ok">✓ Готово${price?` <span class="cost"><img alt="" src="../ui/toys/coins.webp">${price}</span>`:''}</button>`;
        const input=nameDlg.querySelector('input');
        nameDlg.querySelector('.names').onclick=e=>{if(e.target.tagName==='BUTTON')input.value=e.target.textContent;};
        const finish=()=>{const v=input.value.trim().slice(0,20)||K.names[Math.floor(Math.random()*K.names.length)];nameDlg.close();done(v);};
        nameDlg.querySelector('.no').onclick=()=>nameDlg.close();   // передумал: ничего не куплено и не списано
        nameDlg.querySelector('.ok').onclick=finish;input.onkeydown=e=>{if(e.key==='Enter')finish();};
        nameDlg.showModal();if(current)input.focus();else nameDlg.querySelector('.ok').focus();
    }

    // ---------- зоомагазин в телефоне ----------
    function pay(cost){
        const f=earth.family;if(f.coins<cost){tell('Не хватает ₵ '+(cost-f.coins)+'.');return false;}
        f.coins-=cost;earth.touch();return true;
    }
    const shop=document.createElement('section');shop.id='pet-shop';
    function renderShop(){
        shop.innerHTML=`<h3>Зоомагазин</h3><div class="row">
<button type="button" data-shop="cat"><b>🐈</b>Кошка<small>₵ ${petKinds.cat.price}</small></button>
<button type="button" data-shop="dog"><b>🐕</b>Собака<small>₵ ${petKinds.dog.price}</small></button>
<button type="button" data-shop="food"><b>🍖</b>Корм ×${petRules.foodPack}<small>₵ ${petRules.foodPrice} · есть ${food}</small></button></div>
<p>${pets.length?'Твои питомцы: '+pets.map(p=>esc(p.name)).join(', ')+'.':'Возьми питомца: он будет жить у тебя дома.'} Лежанка и миска — в каталоге мебели, вкладка «Домашние звери».</p>`;
    }
    function attachShop(){
        const phone=document.getElementById('sale-phone');if(!phone){setTimeout(attachShop,1000);return;}
        const sos=phone.querySelector('#sos-phone'),head=phone.querySelector('header');
        if(sos)sos.after(shop);else if(head)head.after(shop);else phone.prepend(shop);
        renderShop();
        new MutationObserver(()=>{if(phone.open)renderShop();}).observe(phone,{attributes:true,attributeFilter:['open']});
    }
    setTimeout(attachShop,0);
    shop.onclick=e=>{
        const k=e.target.closest('[data-shop]')?.dataset.shop;if(!k)return;
        if(k==='food'){
            globalThis.confirmItem({label:'Корм для питомца',image:'../ui/toys/food.webp',
                detail:'Пакетов в наборе · '+petRules.foodPack,action:'Купить за ₵ '+petRules.foodPrice,
                run:()=>{
                    if(pay(petRules.foodPrice)){
                        food+=petRules.foodPack;dirty=true;
                        message('🍖 Куплено '+petRules.foodPack+' пакетов корма. Всего: '+food+'.');renderShop();
                    }
                }});
            return;
        }
        adopt(k);
    };
    // Взять питомца: из телефона или прямо в зоомагазине города (biz-crew.js).
    function adopt(k){
        if(pets.length>=petRules.max){tell('Пока можно держать не больше '+petRules.max+' питомцев.');return;}
        const K=petKinds[k];if(earth.family.coins<K.price){tell('Не хватает ₵ '+(K.price-earth.family.coins)+'.');return;}
        document.getElementById('sale-phone')?.close?.();
        askName(k,'',name=>{
            if(!pay(K.price))return;
            const h=hero(),a=Math.random()*6.28;
            const p=makePet(k,name,h.x+Math.cos(a)*1.2,h.z+Math.sin(a)*1.2,{food:90,fun:80,energy:85,love:40});
            p.homeX=h.x;p.homeZ=h.z;settleHome(p);
            if(food<3)food+=3;   // в подарок к питомцу — немного корма
            p.mode='follow';dirty=true;save();renderShop();
            message('🎉 У тебя '+K.baby+' '+name+'! Он идёт за тобой. Нажми на него, чтобы покормить, поиграть или отправить домой.');
        },K.price);
    }

    // ---------- касание ----------
    const spot=new THREE.Vector3();
    function tap(ray){
        let best=null,bd=.4*.4;
        for(const p of pets){
            const K=petKinds[p.kind];spot.set(p.x,p.model.position.y+K.height*.5,p.z);
            const d=ray.ray.distanceSqToPoint(spot);if(d<bd){bd=d;best=p;}
        }
        if(!best)return false;
        if(best.lost&&Math.hypot(hero().x-best.x,hero().z-best.z)<4){best.lost=false;best.mode='follow';dirty=true;message('🐾 Нашёлся! '+best.name+' идёт за тобой.');}
        openPanel(best);return true;
    }

    // ---------- для других частей игры (больница, полиция) ----------
    globalThis.Pets={
        list:()=>pets.map(p=>({id:p.id,name:p.name,kind:p.kind,x:p.x,z:p.z,sick:p.sick,lost:p.lost})),
        cure(id){const p=pets.find(q=>q.id===id);if(!p)return false;p.sick=false;p.bad=0;p.food=Math.max(p.food,60);p.energy=Math.max(p.energy,60);dirty=true;return true;},
        bringHome(id){const p=pets.find(q=>q.id===id);if(!p)return false;const s=homeSpot(p);cancel(p);p.lost=false;p.mode='home';p.x=s.x;p.z=s.z;p.path=null;p.goal=null;p.doing='look';p.until=0;dirty=true;return true;},
        // Зоомагазин (biz-crew.js): лакомство питомцу и пакеты корма домой.
        treat(id){const p=pets.find(q=>q.id===id);if(!p||p.lost)return false;p.food=clamp(p.food+45);p.love=clamp(p.love+5);p.heart=now()+3e3;dirty=true;return true;},
        adopt,max:petRules.max,prices:{cat:petKinds.cat.price,dog:petKinds.dog.price},
        addFood(n){food+=n;dirty=true;save();},
        get food(){return food;},
    };

    load();
    for(const p of pets)settleHome(p);
    window.addEventListener('pagehide',()=>{if(dirty)save();});
    return {update,tap,save,get pets(){return pets;},closePanel};
}
