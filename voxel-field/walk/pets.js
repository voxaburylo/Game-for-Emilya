'use strict';
// Домашние питомцы, как в «Симс»: кошка и собака живут в доме игрока.
//
// Как это устроено (просто):
//  - взять питомца и купить корм можно в телефоне, раздел «Зоомагазин»;
//  - лежанка и миска продаются в каталоге мебели, вкладка «Домашние звери»;
//  - у питомца четыре потребности: сытость, игра, бодрость и любовь к хозяину.
//    Они понемногу падают со временем (и пока игра закрыта, но медленнее);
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
        walk:.5,run:1.5,walkClip:'Walk',runClip:'Trot',stride:.29,runStride:.34,idle:'Idle',sit:'Lick',sitAt:0,
        sleep:'Lick',sleepAt:0,tricks:['Jump','Pounce','Stalk'],beg:'Lick',
        sounds:['Мяу!','Мур-мур…','Мррр!'],names:['Мурка','Барсик','Пушок','Снежок','Луна','Тиша']},
    dog:{name:'Собака',baby:'щенок',price:200,file:'models/pet-dog.glb',height:.56,body:.2,
        walk:.85,run:2.1,walkClip:'Walk',runClip:'Trot',stride:.43,runStride:.68,idle:'Idle',sit:'Sit',sitAt:3,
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
    playful:{label:'игривый',play:1.4,sleep:.8,wander:1.1},
    lazy:{label:'ленивый',play:.7,sleep:1.4,wander:.7},
    curious:{label:'любопытный',play:1,sleep:1,wander:1.5},
};
if(typeof furnitureSpecial!=='undefined')Object.assign(furnitureSpecial,{pet_bed:40,pet_bowl:15});   // цены в каталоге мебели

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

// ---------- лежанка и миска в каталоге мебели ----------
if(globalThis.furnitureBuilds)Object.assign(globalThis.furnitureBuilds,{
    // Круглая лежанка: мягкий бортик и подушка, ткань букле (Poly Haven wool_boucle).
    pet_bed(THREE,{paint}){
        const g=new THREE.Group(),t=new THREE.TextureLoader().load('decor/wool_boucle.jpg');
        t.wrapS=t.wrapT=THREE.RepeatWrapping;t.repeat.set(3,1);t.colorSpace=THREE.SRGBColorSpace;
        const fabric=new THREE.MeshStandardMaterial({color:0xb7a48a,map:t,roughness:.95});
        const pillow=new THREE.MeshStandardMaterial({color:0xe9e1d2,map:t,roughness:.95});
        const rim=new THREE.Mesh(new THREE.TorusGeometry(.27,.075,14,40),fabric);rim.rotation.x=Math.PI/2;rim.position.y=.085;rim.scale.z=1.25;g.add(rim);
        const base=new THREE.Mesh(new THREE.CylinderGeometry(.33,.34,.05,40),paint?paint(0x6f6152,.9):fabric);base.position.y=.025;g.add(base);
        const pad=new THREE.Mesh(new THREE.CylinderGeometry(.24,.25,.06,36),pillow);pad.position.y=.07;pad.scale.set(1,1,1);g.add(pad);
        g.scale.set(1,1,.85);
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

function createPets(THREE,scene,{earth,floor,ground=floor,collision,furniture,message,hero,acts,person}){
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
            // Пока игра была закрыта, время шло, но медленнее. Совсем голодным за это время не станет.
            p.food=Math.max(Math.min(p.food,25),clamp(p.food-away*petRules.hunger));p.fun=Math.max(Math.min(p.fun,25),clamp(p.fun-away*petRules.boredom));
            p.energy=clamp(p.energy+away*2);
            if(p.mode==='follow')p.mode='home';
            nextId=Math.max(nextId,p.id+1);
        }
    }

    // ---------- модели ----------
    const files=new Map(),loader=new THREE.GLTFLoader();
    const file=url=>{if(!files.has(url))files.set(url,fetch(url).then(r=>{if(!r.ok)throw new Error(url);return r.arrayBuffer();}));return files.get(url);};
    function loadModel(p){
        const K=petKinds[p.kind];
        file(K.file).then(buf=>loader.parseAsync(buf.slice(0),'models/')).then(gltf=>{
            const o=gltf.scene,clips=gltf.animations;
            if(p.kind==='dog'&&!clips.find(c=>c.name==='Walk'))clips.push(...dogGaits(THREE,o,clips.find(c=>c.name==='Idle')));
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
            p.anim={mixer,actions,current:idle,weights:new Map([[idle,1]]),holding:false,name:K.idle,mouth,head};
            p.anim.feet=animalFootContacts(p.model,K.height,()=>0);
            // Команда могла прийти, пока модель ещё загружалась.
            if(p.doing==='sleep')play(p,K.sleep,{hold:K.sleepAt});
            else if(['sit','eat','beg'].includes(p.doing))play(p,K.sit,{hold:K.sitAt});
        }).catch(e=>console.warn('pet model',e));
    }
    // Плавно переключить анимацию. hold — остановить на этом кадре (сидит, спит).
    function play(p,clip,{once=false,rate=1,hold=null,fade=.3,travel=false}={}){
        const a=p.anim;if(!a)return 0;
        const next=a.actions.get(clip)||a.actions.get(petKinds[p.kind].idle);
        if(a.current===next&&!once&&a.holding===(hold!==null)){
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
        a.current=next;a.holding=hold!==null;a.name=clip;a.fade=fade;a.travel=travel;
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
    }

    // Табличка над питомцем: 🍖 💤 🎾 🤒 ❤ …
    const badgeCache=new Map();
    function badgeTexture(text){
        if(badgeCache.has(text))return badgeCache.get(text);
        const c=document.createElement('canvas');c.width=128;c.height=128;const g=c.getContext('2d');
        g.fillStyle='#fffbf2e6';g.beginPath();g.arc(64,60,48,0,Math.PI*2);g.fill();
        g.beginPath();g.moveTo(52,104);g.lineTo(76,104);g.lineTo(64,122);g.fill();
        g.font='56px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif';g.textAlign='center';g.textBaseline='middle';g.fillText(text,64,64);
        const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;badgeCache.set(text,t);
        // One texture per need, shared by all pets. Keep the glyph until the image loads.
        const icon={'❓':'help','💤':'sleep','😴':'sleep','❤️':'heart','🍖':'food','🎾':'ball_game','🤒':'ambulance'}[text];
        if(icon&&globalThis.WalkPanels){
            const img=WalkPanels.picture(icon);
            img.onload=()=>{
                g.fillStyle='#fffaf0';g.beginPath();g.arc(64,60,48,0,Math.PI*2);g.fill();
                g.drawImage(img,24,20,80,80);t.needsUpdate=true;
            };
        }
        return t;
    }
    function setBadge(p,text){
        if(p.badgeText===text)return;p.badgeText=text;
        p.badge.visible=!!text;if(text)p.badge.material.map=badgeTexture(text),p.badge.material.needsUpdate=true;
    }

    function makePet(kind,name,x,z,s={}){
        const K=petKinds[kind];
        const model=new THREE.Group();root.add(model);
        const badge=new THREE.Sprite(new THREE.SpriteMaterial({depthTest:false,transparent:true}));
        badge.scale.setScalar(.32);badge.position.y=K.height+.3;badge.visible=false;badge.renderOrder=5;model.add(badge);
        const p={id:s.id||nextId++,kind,name,character:petCharacters[s.character]?s.character:Object.keys(petCharacters)[Math.floor(Math.random()*3)],
            x,z,yaw:+s.yaw||0,homeX:Number.isFinite(s.homeX)?s.homeX:x,homeZ:Number.isFinite(s.homeZ)?s.homeZ:z,
            mode:['home','follow','stay'].includes(s.mode)?s.mode:'home',sick:!!s.sick,lost:!!s.lost,
            food:Number.isFinite(s.food)?s.food:80,fun:Number.isFinite(s.fun)?s.fun:70,energy:Number.isFinite(s.energy)?s.energy:80,
            love:Number.isFinite(s.love)?s.love:30,bad:+s.bad||0,born:s.born||now(),
            model,badge,badgeText:null,anim:null,doing:'idle',path:null,goal:null,until:0,think:Math.random()*2,speed:0,
            trick:0,greeted:0,said:0,lostX:Number.isFinite(s.lostX)?s.lostX:x,lostZ:Number.isFinite(s.lostZ)?s.lostZ:z};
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

    // ---------- «мозг» ----------
    // Каждое возможное дело получает «важность» из потребностей и характера.
    // Питомец берёт самое важное (с капелькой случайности, чтобы не был роботом).
    function choose(p,h){
        const C=petCharacters[p.character],K=petKinds[p.kind];
        const heroNear=Math.hypot(h.x-p.x,h.z-p.z),bowl=bowlFood>0?nearest(items('pet_bowl'),p.x,p.z):null;
        // Лежанка, которую не занял другой питомец.
        const taken=o=>pets.some(q=>q!==p&&(q.doing==='sleep'||q.goal?.then==='sleep')&&Math.hypot((q.goal?q.goal.x:q.x)-o.x,(q.goal?q.goal.z:q.z)-o.z)<.5);
        const bed=nearest(items('pet_bed').filter(o=>!taken(o)),p.x,p.z);
        const options=[
            ['eat',bowl&&p.food<75?(100-p.food)*1.3:0],
            ['beg',!bowl&&p.food<35&&heroNear<12?(100-p.food)*.9:0],
            ['sleep',(100-p.energy)*1.1*C.sleep+(p.sick?25:0)],
            ['play',heroNear<10&&p.energy>25?(100-p.fun)*.8*C.play:0],
            ['greet',heroNear<7&&now()-p.greeted>90e3&&p.love>20?35+p.love*.2:0],
            ['wander',24*C.wander],
            ['sit',18*(p.character==='lazy'?1.5:1)],
        ];
        for(const o of options)o[1]+=Math.random()*12;
        options.sort((a,b)=>b[1]-a[1]);
        const pick=options[0][0];
        if(pick==='eat')return go(p,{x:bowl.x,z:bowl.z,near:.32,then:'eat'});
        if(pick==='beg')return go(p,{x:h.x,z:h.z,near:.8,then:'beg'});
        if(pick==='sleep')return bed?go(p,{x:bed.x,z:bed.z,near:.05,then:'sleep'}):go(p,{...homeSpot(p),then:'sleep'});
        if(pick==='play')return go(p,{x:h.x,z:h.z,near:1,then:'trick',fast:true});
        if(pick==='greet'){p.greeted=now();return go(p,{x:h.x,z:h.z,near:.9,then:'greet',fast:true});}
        if(pick==='sit'){p.doing='sit';p.until=now()+6e3+Math.random()*8e3;play(p,K.sit,{hold:K.sitAt});return;}
        go(p,{...homeSpot(p),then:'look'});
    }
    function go(p,{x,z,near=.2,then='idle',fast=false}){
        const r=petKinds[p.kind].body;
        p.goal={x,z,near,then,fast};p.doing='walk';
        p.path=collision.route(p.x,p.z,x,z,r);p.stuck=0;
    }
    function arrive(p,h){
        const K=petKinds[p.kind],what=p.goal?.then||'idle';p.goal=null;p.path=null;
        if(what==='eat'){
            if(bowlFood>0){bowlFood--;p.food=clamp(p.food+45);p.doing='eat';p.until=now()+5e3;play(p,K.sit,{hold:K.sitAt});faceTo(p,nearest(items('pet_bowl'),p.x,p.z));showBowls();dirty=true;}
            else p.doing='idle';
            return;
        }
        if(what==='sleep'){p.doing='sleep';p.until=now()+20e3+Math.random()*25e3;play(p,K.sleep,{hold:K.sleepAt,fade:.6});return;}
        if(what==='beg'){p.doing='beg';p.until=now()+6e3;faceTo(p,h);play(p,K.beg,{hold:K.sitAt});say(p,'🍖 '+K.sounds[0]+' Хочу есть!');return;}
        if(what==='trick'||what==='greet'){faceTo(p,h);trick(p,what==='greet');return;}
        p.doing='look';p.until=now()+2e3+Math.random()*4e3;play(p,K.idle);
    }
    function trick(p,greet){
        const K=petKinds[p.kind],name=K.tricks[Math.floor(Math.random()*K.tricks.length)];
        const t=play(p,name,{once:true,fade:.2});p.doing='trick';p.until=now()+Math.max(1.2,t)*1000;
        if(greet){p.love=clamp(p.love+2);}
        else{p.fun=clamp(p.fun+12);p.energy=clamp(p.energy-4);}
        dirty=true;
    }
    function faceTo(p,o){if(o)p.yaw=Math.atan2(o.x-p.x,o.z-p.z);}
    function say(p,text){if(now()-p.said<60e3)return;p.said=now();message(p.name+': '+text);}

    // ---------- движение ----------
    function walk(p,dt,h){
        const K=petKinds[p.kind],step=p.path?.[0];
        if(!step){arrive(p,h);return;}
        const last=p.path.length===1,dx=step.x-p.x,dz=step.z-p.z,d=Math.hypot(dx,dz);
        const stopAt=last?p.goal.near:.12;
        if(d<=stopAt+.02){p.path.shift();if(!p.path.length)arrive(p,h);return;}
        const far=p.goal?.fast||d>4||p.mode==='follow'&&Math.hypot(h.x-p.x,h.z-p.z)>4;
        // Сильно отстал от хозяина — догоняет вдвое быстрее.
        const chase=p.mode==='follow'&&!p.lost?1+Math.min(1,Math.max(0,Math.hypot(h.x-p.x,h.z-p.z)-6)/6):1;
        const speed=(far?K.run:K.walk)*(p.sick?.55:1)*chase;
        const want=Math.atan2(dx,dz);let turn=want-p.yaw;turn=Math.atan2(Math.sin(turn),Math.cos(turn));
        p.yaw+=Math.sign(turn)*Math.min(Math.abs(turn),dt*(d<.6?10:6));
        // Сильно не туда смотрит — сначала разворот на месте, иначе кружит вокруг цели.
        const facing=Math.cos(turn),go=facing<.5?0:Math.min(d-stopAt,speed*dt)*facing;
        const fromX=p.x,fromZ=p.z;
        const moved=collision.move(p.x,p.z,p.x+Math.sin(p.yaw)*go,p.z+Math.cos(p.yaw)*go,K.body);
        // Дверные пороги и лестницы дома обрабатывает collision.move.
        if(insideHome(p.x,p.z)||insideHome(moved.x,moved.z)||animalPassable(ground,p.x,p.z,moved.x,moved.z,K.body,.95)){
            p.x=moved.x;p.z=moved.z;
        }
        // Застрял (впереди дерево, стена, мебель): ждём чуть-чуть, потом либо «почти дошёл»,
        // либо бросаем эту цель и думаем заново.
        const left=Math.hypot(step.x-p.x,step.z-p.z);
        p.stuck=go>1e-4&&left>d-go*.3?(p.stuck||0)+dt:0;
        if(p.stuck>1.2){p.stuck=0;if(last&&left<.8)arrive(p,h);else{p.path=null;p.goal=null;p.doing='idle';}return;}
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
        const s=besideHero(p,h);if(!s)return;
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
            p.caring=true;go(p,{x:bowl.x,z:bowl.z,near:.32,then:'eat'});return true;
        }
        if(p.energy<22){p.caring=true;p.doing='sleep';p.until=now()+30e3;play(p,petKinds[p.kind].sleep,{hold:petKinds[p.kind].sleepAt,fade:.6});return true;}
        p.caring=false;return false;
    }
    function update(dt,h,treatment){
        watchHero(dt,h);
        dt=Math.min(dt,.1);clock+=dt;saveClock+=dt;
        const minutes=dt/60;
        for(const p of pets){
            const K=petKinds[p.kind];
            p.anim?.feet.restore();
            // Borrow only the model for the examination. A save during this
            // animation still records the pet's real home and walking route.
            if(treatment?.kind==='pet'&&p.id===treatment.pet){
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
            if(p.invited&&!p.invited())p.invited=null;
            if(p.invited){
                faceTo(p,h);
            }else if(p.lost){
                if(p.doing!=='walk'&&now()>p.until){const a=Math.random()*6.28;go(p,{x:p.lostX+Math.cos(a)*4,z:p.lostZ+Math.sin(a)*4,then:'look'});}
            }else if(p.mode==='follow'&&p.carried){
                if(p.doing==='walk'){p.path=null;p.goal=null;p.doing='look';p.until=0;play(p,K.idle);}
            }else if(p.mode==='follow'){
                if(p.caring&&heroD>4&&p.doing==='walk'){p.caring=false;p.goal=null;}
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
                // дома: думаем, когда закончили прошлое дело
                if(p.doing==='sleep'&&p.energy>=98)p.until=0;
                if(p.doing!=='walk'&&now()>p.until){p.think-=dt;if(p.think<=0){p.think=.5+Math.random()*1.5;choose(p,h);}}
                // если игрок далеко, а питомец гуляет вне дома — пусть идёт домой
                if(p.doing!=='walk'&&Math.hypot(p.x-p.homeX,p.z-p.homeZ)>18&&now()>p.until)go(p,{...homeSpot(p),then:'look'});
            }
            if(p.doing==='walk'&&p.grounded!==false)walk(p,dt,h);
            if((p.doing!=='walk'||p.grounded===false)&&p.anim?.travel)play(p,K.idle,{fade:.2});
            // позиция и поворот модели
            const dy=p.yaw-p.model.rotation.y;
            const yaw=p.model.rotation.y+Math.atan2(Math.sin(dy),Math.cos(dy))*(p.doing==='walk'?1:1-Math.exp(-dt*10));
            supportAnimal(p,floor,yaw,K.body,K.body*.42,dt,ground);
            p.model.position.set(p.x,p.y,p.z);
            const indoor=insideHome(p.x,p.z);
            if(indoor)p.pitch=p.roll=0;
            p.model.rotation.set(-p.pitch,yaw,-p.roll,'YXZ');
            // табличка
            setBadge(p,p.lost?'❓':p.sick?'🤒':p.doing==='sleep'?'💤':p.heart>now()?'❤️':p.food<25?'🍖':p.fun<25?'🎾':p.energy<20?'😴':null);
            animatePet(p,dt);
            // Поправляем только отрисовку. Опора тела, маршрут и падение
            // остаются за физикой. Трюк или положение на лежанке задаёт клип.
            if(p.anim&&p.grounded&&heroD<20&&!indoor&&(p.anim.travel||p.anim.name===K.idle)){
                p.anim.feet(floor,p,heroD<12);
            }
        }
        if(clock>1){clock=0;showBowls();if(!panel.hidden)renderPanel();}
        if(saveClock>5){saveClock=0;if(dirty)save();}
    }
    function lose(p){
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
  background:var(--ui-paper,#fffbf2);color:var(--ui-ink,#22362b);border-radius:18px;padding:12px 14px;box-shadow:0 8px 30px #0004;font-family:var(--ui-font,system-ui)}
#pet-panel[hidden]{display:none}
#pet-panel h2{margin:0 0 2px;font-size:19px;display:flex;align-items:center;gap:6px}
#pet-panel h2 .x{margin-left:auto;border:0;background:var(--ui-paper-2,#f3efe2);border-radius:50%;width:34px;height:34px;font-size:20px}
#pet-panel h2 .rn{border:0;background:none;font-size:16px;padding:2px 4px}
#pet-panel .who{margin:0 0 8px;font-size:13px;color:var(--ui-muted,#5d6f62)}
#pet-panel .mood{margin:0 0 8px;font-weight:800;font-size:15px}
#pet-panel .bars{display:grid;grid-template-columns:auto 1fr;gap:4px 8px;align-items:center;font-size:13px;margin-bottom:10px}
#pet-panel .bar{height:10px;border-radius:99px;background:#e6e1d2;overflow:hidden}#pet-panel .bar i{display:block;height:100%}
#pet-panel .acts{display:grid;grid-template-columns:1fr 1fr;gap:6px}
#pet-panel .acts button{border:0;border-radius:12px;padding:10px 6px;min-height:44px;background:var(--ui-paper-2,#f3efe2);color:var(--ui-ink,#22362b);font:800 14px var(--ui-font,system-ui)}
#pet-panel .acts button.go{background:var(--ui-primary,#2f7a52);color:#fff}
#pet-panel .acts button:disabled{opacity:.45}
#pet-panel .tip{margin:8px 0 0;font-size:12.5px;color:var(--ui-muted,#5d6f62)}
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
#pet-name-dlg .ok{width:100%;border:0;border-radius:999px;padding:12px;background:var(--ui-primary,#2f7a52);color:#fff;font:800 16px var(--ui-font,system-ui)}`;
    document.head.append(css);
    const panel=document.createElement('section');panel.id='pet-panel';panel.hidden=true;panel.setAttribute('role','dialog');document.body.append(panel);
    let open=null;
    function mood(p){
        if(p.lost)return '❓ Потерялся';if(p.sick)return '🤒 Болеет — нужен врач';
        if(p.doing==='sleep')return '💤 Спит';
        if(p.food<25)return '🍖 Голодный';if(p.energy<20)return '😴 Сонный';if(p.fun<25)return '😕 Скучает';
        const avg=(p.food+p.fun+p.energy+p.love)/4;
        return avg>75?'😊 Счастлив':avg>50?'🙂 Доволен':'😐 Так себе';
    }
    const bar=(label,v,color)=>`<span>${label}</span><span class="bar"><i style="width:${Math.round(v)}%;background:${color}"></i></span>`;
    function renderPanel(){
        const p=pets.find(q=>q.id===open);if(!p)return closePanel();
        const K=petKinds[p.kind],h=hero(),near=Math.hypot(h.x-p.x,h.z-p.z)<4.5,bowls=items('pet_bowl').length,beds=items('pet_bed').length;
        const age=Math.floor((now()-p.born)/864e5);
        const html=`<h2>${p.kind==='cat'?'🐈':'🐕'} ${esc(p.name)} <button class="rn" data-pet="rename" aria-label="Переименовать">✏️</button><button class="x" data-pet="close" aria-label="Закрыть">×</button></h2>
<p class="who">${K.name}, характер: ${petCharacters[p.character].label}${age?' · с тобой '+age+' дн.':''}</p>
<p class="mood">${mood(p)}</p>
<div class="bars">${bar('🍖 Сытость',p.food,'#d08a3a')}${bar('🎾 Игра',p.fun,'#3f7fc4')}${bar('⚡ Бодрость',p.energy,'#8a6fc0')}${bar('❤️ Любовь',p.love,'#d0506a')}</div>
<div class="acts">
<button data-pet="feed" ${food>0&&!p.lost?'':'disabled'}>🍖 ${bowls?'Насыпать в миску':'Покормить'} (${food})</button>
<button data-pet="play" ${near&&!p.lost&&!p.sick?'':'disabled'}>🎾 Поиграть</button>
<button data-pet="pet" ${near&&!p.lost?'':'disabled'}>✋ Погладить</button>
${p.lost?`<button data-pet="find" class="go" ${near?'':'disabled'}>🐾 Нашёл! Идём</button>`:p.mode==='follow'?'<button data-pet="home" class="go">🏠 Иди домой</button>':'<button data-pet="follow" class="go">🐾 Идём со мной</button>'}
${p.mode==='follow'&&!p.lost?'<button data-pet="stay">✋ Жди здесь</button>':''}
</div>
<p class="tip">${p.lost?'Подойди к питомцу поближе или позвони в полицию (телефон).':food?'':'Корм кончился. Открой «Телефон» → «Питомцы» и купи корм. '}${!p.lost&&(!bowls||!beds)?'В каталоге мебели, вкладка «Домашние звери», есть '+(!bowls?'миска':'')+(!bowls&&!beds?' и ':'')+(!beds?'лежанка':'')+'.':''}${!near&&!p.lost?' Подойди ближе, чтобы поиграть или погладить.':''}</p>`;
        if(panel.dataset.html!==html){panel.dataset.html=html;panel.innerHTML=html;}
    }
    const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
    function openPanel(p){open=p.id;panel.hidden=false;renderPanel();}
    function closePanel(){panel.hidden=true;open=null;}
    panel.addEventListener('click',e=>{
        const b=e.target.closest('[data-pet]');if(!b)return;
        const p=pets.find(q=>q.id===open),act=b.dataset.pet,K=p&&petKinds[p.kind],h=hero();
        if(act==='close'||!p)return closePanel();
        if(act==='rename'){askName(p.kind,p.name,name=>{p.name=name;dirty=true;renderPanel();});return;}
        if(act==='feed'||act==='pet'||act==='play'){
            if(p.lost||act==='feed'&&food<=0||act==='play'&&p.sick)return;
            const bowl=act==='feed'&&items('pet_bowl').sort((a,b)=>
                Math.hypot(h.x-a.x,h.z-a.z)-Math.hypot(h.x-b.x,h.z-b.z))[0];
            if(bowl&&bowlFood>=petRules.bowlPortions){message('Миска и так полная.');return;}
            const available=()=>pets.includes(p)&&!p.lost&&(!bowl||items('pet_bowl').includes(bowl)&&bowl.obj.visible);
            const feed=act==='feed',cat=p.kind==='cat';
            if(approach({animal:bowl||p,bowl:!!bowl,kind:act==='play'?'playPet':act,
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
                    p.path=null;p.goal=null;p.doing='look';p.invited=watch;
                    play(p,K.idle);faceTo(p,h);
                },
                accept(){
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
                    }else if(act==='play'){
                        p.fun=clamp(p.fun+30);p.energy=clamp(p.energy-8);p.love=clamp(p.love+4);
                        trick(p,false);message('🎾 '+p.name+' играет с тобой!');
                    }else{
                        p.love=clamp(p.love+8);p.fun=clamp(p.fun+4);p.heart=now()+3e3;
                        p.doing='sit';p.until=now()+4e3;play(p,K.sit,{hold:K.sitAt});message('❤️ '+K.sounds[1]);
                    }
                    dirty=true;
                }
            }))closePanel();
            return;
        }
        if(act==='follow'||act==='find'){p.mode='follow';p.lost=false;p.post=null;p.caring=false;p.doing='look';p.until=0;dirty=true;message('🐾 '+p.name+' идёт за тобой.');}
        if(act==='home'){p.mode='home';p.post=null;p.caring=false;p.doing='look';p.until=0;go(p,{...homeSpot(p),then:'look'});dirty=true;message('🏠 '+p.name+' побежал'+(p.kind==='cat'?'а':'')+' домой.');}
        if(act==='stay'){p.mode='stay';p.post=null;p.caring=false;p.path=null;p.goal=null;p.doing='look';p.until=0;dirty=true;message('✋ '+p.name+' ждёт здесь.');}
        renderPanel();
    });

    // ---------- имя ----------
    const nameDlg=document.createElement('dialog');nameDlg.id='pet-name-dlg';document.body.append(nameDlg);
    function askName(kind,current,done){
        const K=petKinds[kind];
        // Имя уже вписано: ребёнку, который не читает, хватит одного касания «Готово».
        const first=current||K.names[Math.floor(Math.random()*K.names.length)];
        nameDlg.innerHTML=`<img class="face" src="../ui/toys/${kind}.webp" alt=""><h2>${current?'Как назовёшь питомца?':kind==='cat'?'Как назовёшь котёнка?':'Как назовёшь щенка?'}</h2><input maxlength="20" value="${esc(first)}" placeholder="Имя"><div class="names">${K.names.map(n=>`<button type="button">${n}</button>`).join('')}</div><button type="button" class="ok">✓ Готово</button>`;
        const input=nameDlg.querySelector('input');
        nameDlg.querySelector('.names').onclick=e=>{if(e.target.tagName==='BUTTON')input.value=e.target.textContent;};
        const finish=()=>{const v=input.value.trim().slice(0,20)||K.names[Math.floor(Math.random()*K.names.length)];nameDlg.close();done(v);};
        nameDlg.querySelector('.ok').onclick=finish;input.onkeydown=e=>{if(e.key==='Enter')finish();};
        nameDlg.showModal();if(current)input.focus();else nameDlg.querySelector('.ok').focus();
    }

    // ---------- зоомагазин в телефоне ----------
    function pay(cost){
        const f=earth.family;if(f.coins<cost){message('Не хватает ₵ '+(cost-f.coins)+'.');return false;}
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
        if(pets.length>=petRules.max){message('Пока можно держать не больше '+petRules.max+' питомцев.');return;}
        const K=petKinds[k];if(earth.family.coins<K.price){message('Не хватает ₵ '+(K.price-earth.family.coins)+'.');return;}
        document.getElementById('sale-phone')?.close?.();
        askName(k,'',name=>{
            if(!pay(K.price))return;
            const h=hero(),a=Math.random()*6.28;
            const p=makePet(k,name,h.x+Math.cos(a)*1.2,h.z+Math.sin(a)*1.2,{food:90,fun:80,energy:85,love:40});
            p.homeX=h.x;p.homeZ=h.z;settleHome(p);
            if(food<3)food+=3;   // в подарок к питомцу — немного корма
            p.mode='follow';dirty=true;save();renderShop();
            message('🎉 У тебя '+K.baby+' '+name+'! Он идёт за тобой. Нажми на него, чтобы покормить, поиграть или отправить домой.');
        });
    };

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
        bringHome(id){const p=pets.find(q=>q.id===id);if(!p)return false;const s=homeSpot(p);p.lost=false;p.mode='home';p.x=s.x;p.z=s.z;p.path=null;p.goal=null;p.doing='look';p.until=0;dirty=true;return true;},
        // Зоомагазин (biz-crew.js): лакомство питомцу и пакеты корма домой.
        treat(id){const p=pets.find(q=>q.id===id);if(!p||p.lost)return false;p.food=clamp(p.food+45);p.love=clamp(p.love+5);p.heart=now()+3e3;dirty=true;return true;},
        addFood(n){food+=n;dirty=true;save();},
        get food(){return food;},
    };

    load();
    for(const p of pets)settleHome(p);
    window.addEventListener('pagehide',()=>{if(dirty)save();});
    return {update,tap,save,get pets(){return pets;},closePanel};
}
