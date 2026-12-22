'use strict';
// Лопата (отвал) спереди трактора: сгребать и ровнять землю.
//
// Как играть:
//  - купи лопату в «Сельхозтехнике» — она сама встаёт на трактор;
//  - за рулём ▼ опускает лопату на высоту колёс, ▲ поднимает;
//    удерживай ▼/▲ для плавной настройки глубины, на компьютере — F (вниз) и R (вверх);
//  - едешь с опущенной лопатой: бугры выше лопаты срезаются, земля копится перед ней,
//    ямы ниже лопаты засыпаются этой землёй — получается ровная площадка;
//  - земля «настоящая» (earth.js, модель из LiveDirt): срезанная разрыхляется, сползает до ~34°,
//    стенки ям круче ~55° обваливаются;
//  - полный ковш (~1 м³) прекращает резать грунт. В режиме карьера можно толкать вал;
//    ▲ поднимает ковш вместе с землёй — её можно отвезти, «Высыпать» (клавиша G) — высыпать где нужно;
//  - у лопаты трактора вся земля едет перед ней валом; подняла лопату — вал остаётся кучей;
//  - вал больше ~3,5 м³ ссыпается валиками по бокам, а машина с большим валом едет тяжелее.
// Землю лопата меняет на участках с правом копки, и не трогает дороги, мосты, дома, грядки и деревья.
// В режиме «Карьер» (K) погрузчик снимает слой только вперёд. Изменения земли сохраняются без отмены.
//
// Сама лопата — геометрия игры с текстурами Poly Haven (rusty_painted_metal, rusty_metal_02, CC0),
// земля перед лопатой — текстура farm_soil (ground-soil.webp).
const bladeRules=Object.freeze({
    price:150,
    width:2.7,          // ширина лопаты, м (трактор ~2,1 м)
    capacity:1.0,       // сколько земли помещается в ковше погрузчика, м³ (у JCB 3CX ковш ~1 м³)
    hold:.15,           // сколько земли «прилипает» к лопате; остальное лопата толкает валом по земле
    push:3.5,           // самый большой вал перед лопатой/ковшом, м³; больше — ссыпается по бокам
    quarryPush:.2,      // в узком съезде раньше отводим грунт в боковые отвалы, иначе он засыпает дно
    raised:.5,          // на сколько поднята лопата над землёй в транспортном положении
    steps:[0,.12,.25,.45,.7],   // ступени: ровнять, копать, глубже, ещё глубже, яма (м ниже линии колёс)
    layers:[.10,.20,.30,.40,.50], // толщина слоя за проход в карьере, м
    skim:.05            // ковш погрузчика «на земле» идёт зубьями на 5 см в грунт — набирает, а не скользит
});

function createTractorBlade(THREE,{earth,ground,message,rig}){
    const B=bladeRules;
    // rig() — чем работаем сейчас: {kind:'blade',front} — отвал на старом тракторе (эта модель),
    // {kind:'loader',node,scale,front,width} — ковш погрузчика JCB (узел «loader» его модели).
    const front=()=>rig().front,width=()=>rig().width||B.width,loaderMode=()=>rig().kind==='loader';
    const tl=new THREE.TextureLoader();
    function tex(url,color){
        const t=tl.load(url);t.wrapS=t.wrapT=THREE.RepeatWrapping;t.anisotropy=4;
        if(color)t.colorSpace=THREE.SRGBColorSpace;return t;
    }
    function metal(name,repeat,extra){
        const maps=['diff','nor','arm'].map(k=>tex('models/blade/'+name+'-'+k+'.webp',k==='diff'));
        for(const m of maps)m.repeat.set(repeat[0],repeat[1]);
        return new THREE.MeshStandardMaterial({map:maps[0],normalMap:maps[1],roughnessMap:maps[2],metalnessMap:maps[2],
            aoMap:maps[2],roughness:1,metalness:1,side:THREE.DoubleSide,...extra});
    }
    const paint=metal('paint',[2.2,.9],{color:0xd8c2b8});
    const paintSmall=metal('paint',[.6,.6],{color:0xd8c2b8});
    const steel=metal('steel',[3,.15],{color:0x77706a});
    const chrome=new THREE.MeshStandardMaterial({color:0xd9dde0,metalness:1,roughness:.22});
    const rubber=new THREE.MeshStandardMaterial({color:0x1b1c1c,roughness:.85});

    // ---------- модель ----------
    // Начало координат — середина режущей кромки; вперёд +Z, вверх +Y.
    const group=new THREE.Group();group.name='tractor-blade';group.visible=false;
    const W=B.width,H=.86;
    // Отвал: изогнутый лист (как «C», открытый вперёд), низ на кромке, верх чуть загнут вперёд.
    const curve=t=>-.34*Math.sin(Math.PI*t*.92)+.06*t*t*t;
    {
        const g=new THREE.PlaneGeometry(W,H,1,14),p=g.attributes.position;
        for(let i=0;i<p.count;i++){const t=(p.getY(i)+H/2)/H;p.setXYZ(i,p.getX(i),t*H+.07,curve(t));}
        g.computeVertexNormals();g.setAttribute('uv2',g.attributes.uv);
        const m=new THREE.Mesh(g,paint);m.castShadow=m.receiveShadow=true;group.add(m);
        // задняя сторона чуть толще (лист ~4 см)
        const back=m.clone();back.position.z=-.04;group.add(back);
    }
    const box=(w,h,d,mat,x,y,z)=>{const m=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),mat);m.position.set(x,y,z);m.castShadow=m.receiveShadow=true;group.add(m);return m;};
    // Режущая кромка — светлая сталь, стёртая о землю.
    box(W+.02,.1,.06,steel,0,.05,.01);
    // Боковые щёки по форме листа.
    {
        const s=new THREE.Shape();s.moveTo(0,.02);
        for(let i=0;i<=14;i++){const t=i/14;s.lineTo(curve(t),t*H+.07);}
        s.lineTo(-.46,H*.75);s.lineTo(-.46,.12);s.lineTo(0,.02);
        const g=new THREE.ExtrudeGeometry(s,{depth:.035,bevelEnabled:false});g.setAttribute('uv2',g.attributes.uv);
        for(const x of [-W/2-.017,W/2-.018]){const m=new THREE.Mesh(g,paintSmall);m.rotation.y=-Math.PI/2;m.position.x=x+.035;m.castShadow=true;group.add(m);}
    }
    // Рёбра жёсткости сзади и поперечная балка.
    for(const x of [-.95,-.32,.32,.95])box(.06,H*.72,.22,paintSmall,x,H*.46,-.33);
    box(W*.92,.12,.12,paintSmall,0,.42,-.42);
    box(W*.92,.1,.1,paintSmall,0,.78,-.33);
    // Толкающие рамы и гидроцилиндры — тянутся от лопаты к трактору (обновляются каждый кадр).
    const links=new THREE.Group();
    const arm=()=>{const m=new THREE.Mesh(new THREE.BoxGeometry(.13,.13,1),paintSmall);m.castShadow=true;links.add(m);return m;};
    const ram=()=>{
        const g=new THREE.Group();
        const barrel=new THREE.Mesh(new THREE.CylinderGeometry(.065,.065,1,12),paintSmall);barrel.rotation.x=Math.PI/2;barrel.castShadow=true;
        const rod=new THREE.Mesh(new THREE.CylinderGeometry(.03,.03,1,10),chrome);rod.rotation.x=Math.PI/2;
        const hose=new THREE.Mesh(new THREE.CylinderGeometry(.015,.015,1,6),rubber);hose.rotation.x=Math.PI/2;hose.position.set(.06,.04,0);
        g.add(barrel,rod,hose);links.add(g);g.userData={barrel,rod,hose};return g;
    };
    const arms=[arm(),arm()],rams=[ram(),ram()];

    // Земля перед лопатой: бугристый вал по всей ширине, растёт с грузом.
    const ore=earth.job?.site.id;
    const soilMap=tex(ore==='stone'?'models/ground-gravel.webp':ore==='sand'?'models/foundation-sand.webp':'models/ground-soil.webp',true);soilMap.repeat.set(2,1);
    const soilMat=new THREE.MeshStandardMaterial({map:soilMap,color:ore?ore==='stone'?0xa6afba:0xe8b05a:0x9a8a78,roughness:1});
    const mound=new THREE.Mesh((()=>{
        const g=new THREE.SphereGeometry(1,28,10,0,Math.PI*2,0,Math.PI/2),p=g.attributes.position;
        for(let i=0;i<p.count;i++){
            const x=p.getX(i),y=p.getY(i),z=p.getZ(i);
            const n=1+.16*Math.sin(x*9.1+z*3.3)*Math.cos(z*7.7-x*2.1)+.08*Math.sin(x*23+z*17);
            p.setXYZ(i,x,y*n,z*(z<0?.35:1)*n);
        }
        g.computeVertexNormals();return g;
    })(),soilMat);
    mound.castShadow=mound.receiveShadow=true;mound.visible=false;group.add(mound);

    // ---------- состояние ----------
    const storage='riverside.walk.blade.v1';
    let st={};
    if(earth.job)st=earth.job.state.blade;
    else try{st=JSON.parse(localStorage.getItem(storage)||'{}')||{};}catch{}
    st.owned=!!st.owned;st.carry=Number.isFinite(st.carry)?Math.min(B.capacity,Math.max(0,st.carry)):0;
    // Пока ковш JCB с грузом стоит на парковке, отвал трактора двигает свою землю.
    st.bladeCarry=Number.isFinite(st.bladeCarry)?Math.min(B.hold,Math.max(0,st.bladeCarry)):0;
    for(const k of ['density','bladeDensity']){
        if(!Number.isFinite(st[k])||st[k]<1000||st[k]>2300)st[k]=1440;
    }
    const carry=()=>loaderMode()?st.carry:st.bladeCarry;
    function save(){if(earth.job)return;try{localStorage.setItem(storage,JSON.stringify({owned:st.owned,carry:st.carry,bladeCarry:st.bladeCarry,density:st.density,bladeDensity:st.bladeDensity}));}catch{}}
    let level=-1;          // -1 перевозка, 0…4 непрерывный ход между отметками
    let held=null;
    function depthAt(){
        if(level<0)return 0;
        const marks=quarry?B.layers:B.steps,i=Math.floor(level);
        return marks[i]+(marks[Math.ceil(level)]-marks[i])*(level-i)+(!quarry&&loaderMode()?B.skim:0);
    }
    function cancelPress(){held=null;}
    function press(dir,id){
        if(held||lever.hidden||!current||pour||(dir>0?down:up).disabled)return;
        // Запрос разрешения открываем только после отпускания пальца.
        const e=edgeWorld(current);
        const blocked=dir>0&&earth.offer&&earth.offer(e.x,e.z).status!=='ok';
        held={dir,id,blocked,time:0,started:false};
    }
    function release(id,cancel=false){
        if(!held||held.id!==id)return;
        const {dir,started}=held;
        cancelPress();
        if(cancel||started||lever.hidden||!current)return;
        if(dir>0)lower(current);
        else liftFully(current);
    }
    function liftFully(o){
        if(level>=0){level=0;raise(o);}
    }
    function hydraulics(dt){
        if(!held||held.blocked||dt<=0)return;
        const delay=.14,active=dt-Math.max(0,delay-held.time);
        held.time+=dt;
        if(active<=0)return;
        if(!held.started){
            held.started=true;
            collecting=false;
            if(level<0)lower(current);
            if(!held||level<0){cancelPress();return;}
        }
        const next=level+held.dir*active*3;
        if(next<=0){cancelPress();liftFully(current);return;}
        level=Math.min(B.steps.length-1,next);
        if(level===B.steps.length-1)cancelPress();
        ui.sync();
    }
    let collecting=false,quarry=!!earth.job,run=null,gradeRun=null,backing=false,resistance=0,kmh=0;
    let berm=0;            // сколько земли сейчас лежит валом перед лопатой, м³
    let lift=B.raised,show=0,commitClock=0,saveClock=0,dirty=false,cutting=0,toldFull=0,toldStuck=0,toldOutside=0;
    function edgeWorld(o){const f=front();return {x:o.x+Math.sin(o.yaw)*f,z:o.z+Math.cos(o.yaw)*f};}

    // Один раз опустить ковш до рабочего слоя. Движением управляет водитель.
    function canCollect(){
        return loaderMode()&&!pour&&level<0&&st.carry<B.capacity-.001;
    }
    function collect(o){
        if(!canCollect())return;
        cancelPress();
        const e=edgeWorld(o);
        if(earth.requestPermit?.(e.x,e.z))return;
        if(!earth.job&&!earth.bladeFree(e.x,e.z))return message('Перемести ковш на свободное место');
        if(quarry)startRun(o);else startGrade(o);
        collecting=true;level=quarry?1:2;
        message('Держи газ. Полный ковш поднимется сам.');
        ui.sync();
    }
    function toggleQuarry(o){
        cancelPress();
        if(earth.job||earth.district||!loaderMode()||!earth.quarryAt||pour)return;
        // Смена режима сама по себе не должна начать копку или засыпать въезд.
        liftFully(o);
        quarry=!quarry;
        ui.sync();
    }
    function lower(o){
        if(!usable()||pour)return;
        const e=edgeWorld(o);
        if(earth.requestPermit?.(e.x,e.z))return;
        if(quarry){
            if(level<0)startRun(o);
            level=Math.min(B.layers.length-1,Math.floor(level)+1);
            ui.sync();return;
        }
        if(level<0){
            startGrade(o);
            level=0;
            message(loaderMode()?'Едь вперёд для набора. Удерживай ▼ для заглубления, ▲ для подъёма.':
                'Отвал ровняет землю. Удерживай ▼ для заглубления, ▲ для подъёма.');
        }else if(level<B.steps.length-1){
            level=Math.floor(level)+1;
            message('Глубина '+Math.round(depthAt()*100)+' см');
        }
        ui.sync();
    }
    function raise(o){
        collecting=false;
        if(level<0)return;
        if(level>0){level=Math.ceil(level)-1;ui.sync();return;}
        level=-1;run=gradeRun=null;resistance=cutting=0;backing=false;
        if(loaderMode()){
            berm=0;earth.bladeCommit(true);dirty=false;save();ui.sync();
            if(st.carry>.05)message('Ковш поднят · '+Math.round(st.carry*1000)+' л');
            return;
        }
        // земля перед лопатой остаётся кучей
        if(st.bladeCarry>.02){
            const e=edgeWorld(o),f=.55+Math.sqrt(st.bladeCarry)*.3;
            const amount=earth.dumpBlade(e.x+Math.sin(o.yaw)*f,e.z+Math.cos(o.yaw)*f,st.bladeCarry,width(),st.bladeDensity);
            if(amount+berm>.3)message('Оставили кучу земли ('+(amount+berm).toFixed(1).replace('.',',')+' м³).');
            st.bladeCarry-=amount;
        }
        berm=0;earth.bladeCommit(true);dirty=false;save();ui.sync();
    }
    // Высыпать ковш погрузчика (14.12.2026): ковш наклоняется вперёд, земля сыплется из него
    // струёй комьев около секунды, и куча под кромкой растёт понемногу (а не появляется сразу).
    let pour=null,dumpBlocked=false;
    function dump(o){
        cancelPress();
        if(!loaderMode()||st.carry<=1e-6||pour)return;
        const lip=lipWorld();
        dumpBlocked=!lip||!earth.bladeFree(lip.x,lip.z);
        if(dumpBlocked){if(!lip||!earth.requestPermit?.(lip.x,lip.z))message('Здесь нельзя высыпать');ui.sync();return;}
        // Завершаем и ручной проход. Иначе после выгрузки gradeRun
        // повторно срежет путь, пройденный с опрокинутым ковшом.
        if(level>=0){level=0;raise(o);}
        pour={total:st.carry,acc:0,clock:0};
        ui.sync();
    }
    function endPour(blocked){
        dumpBlocked=blocked;pour=null;
        earth.bladeCommit(true);dirty=false;save();ui.sync();
    }
    function pouring(dt){
        if(!pour)return;
        if(bucketWorld<.45)return;   // ждём, пока ковш наклонится
        const lip=lipWorld();
        if(!lip||!earth.bladeFree(lip.x,lip.z)){endPour(true);return;}
        const flow=Math.min(st.carry-pour.acc,pour.total*dt/1.1);
        pour.acc+=flow;pour.clock+=dt;
        spawnClods(lip,Math.min(8,2+flow*80),1);
        if((pour.clock<.22||pour.acc<=1e-6)&&st.carry-pour.acc>1e-6)return;
        // Списываем только то, что приняла земля. При переезде за границу
        // разрешённого участка или выходе из машины остаток остаётся в ковше.
        const amount=st.carry-pour.acc<=1e-6?st.carry:pour.acc;
        const placed=earth.dumpBlade(lip.x,lip.z,amount,width()*.8,st.density);
        st.carry=Math.max(0,st.carry-placed);
        if(placed<amount-1e-6||st.carry<=1e-6){endPour(st.carry>1e-6);return;}
        pour.acc=pour.clock=0;earth.bladeCommit(false);
    }
    function stop(o){
        cancelPress();
        if(pour)endPour(false);
        if(level>=0)liftFully(o);else earth.bladeCommit(true);
        quarry=!!earth.job;run=null;dumpBlocked=false;
    }
    let settledTime=0;
    function settle(dt){if(dt>0&&earth.soilStep?.(dt))dirty=true;}

    // Сколько тянет трактор: с полной лопатой и когда она режет землю — тяжелее.
    function drag(){
        if(level<0)return 1;
        if(quarry)return backing?.52:Math.max(.20,.43-.14*resistance-.08*Math.min(1,berm/B.quarryPush));
        // с опущенной лопатой едут медленно (~10 км/ч), с полной и когда режет — ещё медленнее
        return Math.max(.2,.45-.17*Math.min(1,(carry()+berm)/B.push)-.1*Math.min(1,cutting*6));
    }

    // Каждый кадр (трактор зовёт, даже когда за рулём никого нет — чтобы лопата стояла на месте).
    const tw=new THREE.Vector3(),inv=new THREE.Matrix4();
    const usable=()=>loaderMode()||st.owned;
    function update(dt,o,tractorObj,v,driving){
        const R=rig();
        if(driving)hydraulics(dt);else cancelPress();
        kmh=Math.round(Math.abs(v)*3.6);
        settledTime=0;
        // Земля продолжает осыпаться и при смене машины на трактор
        // без отвала или пока загружается модель погрузчика.
        if(R.kind==='loader'?!R.node:!st.owned){group.visible=st.owned;housekeeping(dt,o,driving);return;}
        if(R.kind==='loader'){updateLoader(dt,o,tractorObj,v,driving,R);return;}
        group.visible=st.owned;
        if(group.parent!==tractorObj)tractorObj.add(group);
        const {e,g,edge}=work(dt,o,v,driving);
        // плавный ход лопаты вверх-вниз (гидравлика)
        const want=level<0?g+B.raised:Math.max(g-.3,Math.min(g+.6,edge));
        lift+=(want-g-lift)*Math.min(1,dt*5);
        tractorObj.updateMatrixWorld(true);
        inv.copy(tractorObj.matrixWorld).invert();
        tw.set(e.x,g+lift,e.z).applyMatrix4(inv);
        group.position.set(0,tw.y,front());group.updateMatrixWorld(true);
        bladeVisual(dt);
        housekeeping(dt,o,driving);
    }
    // Ковш погрузчика: поворачиваем стрелу вокруг её оси так, чтобы низ ковша был на нужной высоте.
    // Ось стрелы и низ ковша — точки модели JCB (в метрах модели, до масштаба).
    const PIVOT=new THREE.Vector3(0,1.65,.38),TIP=new THREE.Vector3(0,.03,3.0);
    let bucketSoil=null,boom=0,bucket=null,bucketTilt=0,bucketWorld=0;
    // Сам ковш в модели JCB — часть стрелы. Отделяем его один раз: куски модели дальше шарнира
    // (z > 2,1 в осях стрелы) — это ковш, его вешаем на шарнир и наклоняем отдельно от стрелы.
    const HINGE=new THREE.Vector3(0,-1.445,2.225),LIP=new THREE.Vector3(0,-.12,.82);
    function rigBucket(node){
        const mesh=node.getObjectByName('loader-mesh')||node.children.find(c=>c.isMesh);
        if(!mesh?.geometry?.attributes?.position)return {pivot:null};
        const g=mesh.geometry,pos=g.attributes.position,n=pos.count;
        mesh.updateMatrix();
        const index=g.index?Array.from(g.index.array):Array.from({length:n},(_,i)=>i);
        const par=new Int32Array(n).map((_,i)=>i),find=i=>{while(par[i]!==i)i=par[i]=par[par[i]];return i;};
        const v=new THREE.Vector3(),seen=new Map(),P=new Float32Array(n*3);
        for(let i=0;i<n;i++){
            v.fromBufferAttribute(pos,i).applyMatrix4(mesh.matrix);P[3*i]=v.x;P[3*i+1]=v.y;P[3*i+2]=v.z;
            const k=Math.round(v.x*1e4)+','+Math.round(v.y*1e4)+','+Math.round(v.z*1e4);
            if(seen.has(k))par[find(i)]=find(seen.get(k));else seen.set(k,i);
        }
        for(let t=0;t<index.length;t+=3){par[find(index[t+1])]=find(index[t]);par[find(index[t+2])]=find(index[t]);}
        const minZ=new Map();
        for(let i=0;i<n;i++){const r=find(i);minZ.set(r,Math.min(minZ.get(r)??Infinity,P[3*i+2]));}
        const arm=[],cup=[];
        for(let t=0;t<index.length;t+=3)(minZ.get(find(index[t]))>2.1?cup:arm).push(index[t],index[t+1],index[t+2]);
        if(!cup.length)return {pivot:null};
        const armGeo=new THREE.BufferGeometry(),cupGeo=new THREE.BufferGeometry();
        for(const [name,a] of Object.entries(g.attributes)){armGeo.setAttribute(name,a);cupGeo.setAttribute(name,a);}
        armGeo.setIndex(arm);cupGeo.setIndex(cup);armGeo.computeBoundingSphere();cupGeo.computeBoundingSphere();
        mesh.geometry=armGeo;
        const pivot=new THREE.Group();pivot.name='bucket';pivot.position.copy(HINGE);node.add(pivot);
        const cupMesh=new THREE.Mesh(cupGeo,mesh.material);
        cupMesh.position.copy(mesh.position).sub(HINGE);cupMesh.quaternion.copy(mesh.quaternion);cupMesh.scale.copy(mesh.scale);
        cupMesh.castShadow=mesh.castShadow;cupMesh.receiveShadow=mesh.receiveShadow;pivot.add(cupMesh);
        return {pivot};
    }
    const lipV=new THREE.Vector3();
    function lipWorld(){
        if(!bucket?.pivot)return null;
        bucket.pivot.updateMatrixWorld(true);lipV.copy(LIP).applyMatrix4(bucket.pivot.matrixWorld);
        return {x:lipV.x,y:lipV.y,z:lipV.z};
    }
    function updateLoader(dt,o,tractorObj,v,driving,R){
        const node=R.node;
        bucket??=rigBucket(node);
        const {e,g,edge}=work(dt,o,v,driving);
        // Высыпаем — стрела чуть приподнимает ковш, чтобы земля падала, а не размазывалась.
        const full=!quarry&&level>=0&&st.carry>=B.capacity-1e-6;
        const want=level<0?g+B.raised+.15+(pour?.4:0):full?g+.04:Math.max(g-.65,Math.min(g+.6,edge));
        lift+=(want-g-lift)*Math.min(1,dt*4);
        tractorObj.updateMatrixWorld(true);
        // высота низа ковша в координатах модели (родитель стрелы, в метрах модели)
        const par=node.parent;par.updateMatrixWorld(true);
        inv.copy(par.matrixWorld).invert();
        tw.set(e.x,g+lift,e.z).applyMatrix4(inv);
        // На срезе и при выгрузке целимся зубьями поворотного ковша.
        // Без поправки на наклон кромка при сбросе уходит внутрь насыпи.
        const digging=level>=0&&!backing;
        const trackLip=digging||!!pour;
        const attitude=pour?1.0:full?-.32:digging?.04+.035*level:level>=0?0:st.carry>.05?-.72:-.35;
        const dy=trackLip?HINGE.y:TIP.y-PIVOT.y,dz=trackLip?HINGE.z:TIP.z-PIVOT.z;
        const r=Math.hypot(dy,dz),b=Math.atan2(dy,dz);
        const py=node.position.y;   // узел стрелы стоит в её оси
        const lipY=trackLip?LIP.y*Math.cos(attitude)-LIP.z*Math.sin(attitude):0;
        const k=Math.max(-1,Math.min(1,(tw.y-py-lipY)/r));
        // При выгрузке нужен запас хода над насыпью от полного ковша.
        const th=Math.max(pour?-.80:-.62,Math.min(digging?.24:.1,b-Math.asin(k)));
        boom+=(th-boom)*Math.min(1,dt*6);
        node.rotation.x=boom;
        // Наклон ковша (как у настоящего погрузчика): на земле — ровно, зубья чуть вниз, когда копает;
        // поднят с землёй — запрокинут назад, чтобы не сыпалось; «Высыпать» — опрокинут вперёд.
        bucketTilt+=(attitude-boom-bucketTilt)*Math.min(1,dt*(pour?3.2:2.4));
        bucketWorld=bucketTilt+boom;
        const holder=bucket.pivot||node;
        if(bucket.pivot)bucket.pivot.rotation.x=bucketTilt;
        // земля в ковше
        if(!bucketSoil){bucketSoil=mound.clone();bucketSoil.material=soilMat;holder.add(bucketSoil);}
        show+=(st.carry-show)*Math.min(1,dt*(pour?14:6));
        bucketSoil.visible=show>.02;
        // внутри ковша (в осях шарнира ковша): ширина ±1,14, дно ≈ −0,14, середина ≈ 0,28 вперёд
        if(bucketSoil.visible){const q=Math.sqrt(Math.min(1,show/B.capacity));bucketSoil.scale.set(Math.min(1.02,.6+.45*q),.12+.8*q,.32+.28*q);
            if(bucket.pivot)bucketSoil.position.set(0,-1.58-HINGE.y,2.5-HINGE.z);else bucketSoil.position.set(0,-1.58,2.5);}
        // Полный ковш на ходу роняет комья через край; когда копает — земля пересыпается по бокам.
        if(driving&&Math.abs(v)>.4){
            const lip=lipWorld();
            if(lip&&(level>=0&&berm>.15||level<0&&st.carry>B.capacity*.9)&&Math.random()<dt*(level>=0?6:2.5))spawnClods(lip,1,.4);
        }
        pouring(dt);
        housekeeping(dt,o,driving);
    }
    // Комья земли: летят по дуге, падают, полежат и уходят в землю. Один InstancedMesh на всё.
    const CL=160,clodGeo=new THREE.IcosahedronGeometry(.1,0);
    // Одинаково смещаем общие вершины граней, чтобы комья не были дырявыми.
    const points=clodGeo.attributes.position;
    for(let i=0;i<points.count;i++){
        const x=points.getX(i),y=points.getY(i),z=points.getZ(i);
        const scale=1+.22*Math.sin(x*71+y*29+z*37);
        points.setXYZ(i,x*scale,y*.76*scale,z*scale);
    }
    clodGeo.computeVertexNormals();
    const clodMesh=new THREE.InstancedMesh(clodGeo,new THREE.MeshStandardMaterial({map:soilMap,color:0xcfb9a5,roughness:1}),CL);
    clodMesh.count=0;clodMesh.frustumCulled=false;clodMesh.castShadow=true;clodMesh.name='soil-clods';
    clodMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    let clodScene=null;const clodList=[];
    const cm=new THREE.Matrix4(),cq=new THREE.Quaternion(),cs=new THREE.Vector3(),cp=new THREE.Vector3(),ce=new THREE.Euler();
    function spawnClods(at,n,spread){
        for(let i=0;i<n&&clodList.length<CL;i++){
            const across=(Math.random()-.5)*width()*.9*spread+(spread<1?(Math.random()<.5?-1:1)*width()*.45:0);
            const sx=Math.cos(lastYaw),sz=-Math.sin(lastYaw);
            clodList.push({x:at.x+sx*across,y:at.y-.05,z:at.z+sz*across,vx:Math.sin(lastYaw)*(.3+Math.random()*.6),vy:-Math.random()*.5,
                vz:Math.cos(lastYaw)*(.3+Math.random()*.6),r:Math.random()*6,s:.6+Math.random()*.9,rest:0});
        }
    }
    let lastYaw=0;
    // Один пул комьев для ковша и осыпей. Щебень отскакивает,
    // мелкие песчинки затухают при первом касании. Масса уже на сетке.
    function slideClod(c){
        if(clodList.length>=CL-16)return;
        const stone=c.density>1760,sand=c.density>1490&&!stone;
        const d=Math.hypot(c.dx,c.dz),speed=Math.min(1.9,d/Math.sqrt(2*(c.y-c.bottom+.08)/9.8));
        const jitter=(Math.random()-.5)*.18;
        clodList.push({x:c.x-c.dz*jitter,y:c.y+.06,z:c.z+c.dx*jitter,
            vx:speed*c.dx/d,vz:speed*c.dz/d,vy:.12+Math.random()*.2,
            r:Math.random()*6,s:(sand?.34:stone?1.05:.77)*(.6+Math.random()*.7),
            rest:0,bounce:stone?.28:0,density:c.density});
    }
    const clodTint=new THREE.Color();
    function clods(dt,anchor){
        earth.drainSlides?.(slideClod);
        if(!clodScene&&anchor){let s=anchor;while(s.parent)s=s.parent;if(s.isScene){s.add(clodMesh);clodScene=s;}}
        for(let i=clodList.length-1;i>=0;i--){
            const c=clodList[i];
            if(c.rest>0){
                c.rest+=dt;
                if(c.rest>1.2){clodList.splice(i,1);continue;}
                c.y=ground(c.x,c.z)+.03;
                continue;
            }
            c.y+=(c.vy-4.9*dt)*dt;c.vy-=9.8*dt;
            c.x+=c.vx*dt;c.z+=c.vz*dt;c.r+=dt*5;
            const gy=ground(c.x,c.z);
            if(c.y<gy+.03){
                c.y=gy+.03;
                if(c.bounce&&c.vy<-.9){c.vy*=-c.bounce;c.bounce=0;c.vx*=.64;c.vz*=.64;}
                else c.rest=Math.max(.001,dt);
            }
        }
        clodMesh.count=clodList.length;
        clodList.forEach((c,i)=>{
            const sink=c.rest>0?Math.max(0,1-c.rest/1.2):1;
            cm.compose(cp.set(c.x,c.y-(1-sink)*.06,c.z),cq.setFromEuler(ce.set(c.r,c.r*.7,0)),cs.setScalar(c.s*(.4+.6*sink)));
            clodMesh.setMatrixAt(i,cm);
            const rho=c.density??st.density;
            clodMesh.setColorAt(i,clodTint.setHex(rho>1760?0xb8d9ff:rho>1490?0xffe0a3:0xffffff));
        });
        if(clodList.length){
            clodMesh.instanceMatrix.needsUpdate=true;
            clodMesh.instanceColor.needsUpdate=true;
        }
    }
    // Профиль текущего прохода. Снимаем высоты заранее, за 2,2 м перед
    // зубьями, чтобы не начать взбираться на свой же вал (длина до 1,58 м).
    // После возврата заново меряем уже пониженный грунт для следующего слоя.
    const spacing=.1,lookAhead=22;
    function startRun(o){
        const {x,z,yaw}=o,e=edgeWorld(o),sx=Math.sin(yaw),sz=Math.cos(yaw);
        const profile=Array.from({length:lookAhead},(_,i)=>ground(e.x+(i+1)*spacing*sx,e.z+(i+1)*spacing*sz));
        run={x,z,yaw,profile,edge:ground(e.x,e.z),distance:0,remaining:spacing};
        backing=false;resistance=0;
    }
    function quarryWork(dt,o,v,g){
        if(!run)startRun(o);
        const dx=o.x-run.x,dz=o.z-run.z,dist=Math.hypot(dx,dz);
        const turn=Math.atan2(Math.sin(o.yaw-run.yaw),Math.cos(o.yaw-run.yaw));
        if(v<0||dist>1.6||Math.abs(turn)>.65||dx*Math.sin(o.yaw)+dz*Math.cos(o.yaw)<-1e-6){
            // На заднем ходу запоминаем только координаты, без замера профиля каждый кадр.
            run={x:o.x,z:o.z,yaw:o.yaw,edge:g+.12};backing=v<0;berm=resistance=0;
            return g+.12;
        }
        if(!dist||v===0){
            if(backing)return g+.12;
            // При подъёме на месте зубья выходят из среза без нового прохода.
            return run.edge+Math.max(0,(run.depth||0)-depthAt());
        }
        if(!run.profile)startRun(run);
        backing=false;
        // Один и тот же ряд проб при 15 и 60 Гц. Не копаем на месте при пробуксовке.
        for(;run.remaining<=dist+1e-8;run.remaining+=spacing){
            const t=Math.min(1,run.remaining/dist),yaw=run.yaw+turn*t,sx=Math.sin(yaw),sz=Math.cos(yaw);
            const x=run.x+dx*t+sx*front(),z=run.z+dz*t+sz*front();
            // На редком кадре между двумя срезами вал тоже успевает осесть.
            settle(dt*t-settledTime);settledTime=dt*t;
            const surface=run.profile.shift();
            run.profile.push(ground(x+sx*spacing*lookAhead,z+sz*spacing*lookAhead));
            if(earth.job&&!earth.job.workable(x,z)){
                run.distance=0;run.edge=surface+.1;berm=resistance=0;continue;
            }
            if(!earth.bladeFree(x,z)){run.distance=0;run.edge=surface;berm=resistance=0;continue;}
            run.distance+=spacing;
            // Въезд в новый слой под 18%. При повторении прохода по старому
            // съезду ограничиваем суммарный уклон, чтобы оставался выезд.
            run.depth=Math.min(depthAt(),run.distance*.18);
            const target=surface-run.depth;
            // Не копируем каждый бугор на дно траншеи. Ограничиваем
            // подъём, как и спуск, оставляя запас хода на крутом склоне.
            run.edge=Math.max(surface-.65,run.edge-.35*spacing,Math.min(run.edge+.35*spacing,target));
            const r=earth.bladePass({x,z,yaw,width:width(),reach:.55,edge:run.edge,carry:st.carry,density:st.density,
                hold:B.capacity,capacity:B.capacity+B.quarryPush,fill:false,quarry:true,travel:spacing});
            resistance=r.resistance||0;berm=r.berm||0;
            if(r.cut||r.spilled){dirty=true;st.carry=r.carry;st.density=r.density??st.density;}
        }
        run.remaining-=dist;
        run.x=o.x;run.z=o.z;run.yaw=o.yaw;
        return run.edge;
    }
    // The hydraulic setting fixes a plane for the pass. Sample ahead once,
    // before any wheels enter the cut. Rebase on a turn or after reversing.
    function startGrade(o){
        const e=edgeWorld(o),sx=Math.sin(o.yaw),sz=Math.cos(o.yaw);
        const h=ground(e.x,e.z);
        const slope=(ground(e.x+sx*2,e.z+sz*2)-h)/2;
        gradeRun={x:o.x,z:o.z,yaw:o.yaw,heading:o.yaw,h,slope:Math.max(-.32,Math.min(.32,slope)),
            distance:0,remaining:spacing};
        backing=false;
    }
    function gradeEdge(r,d){
        return r.h+r.slope*d-depthAt();
    }
    function work(dt,o,v,driving){
        lastYaw=o.yaw;
        const e=edgeWorld(o),g=ground(e.x,e.z);
        cutting*=Math.exp(-dt*6);
        if(level<0||!driving||pour)return {e,g,edge:g+B.raised};
        if(quarry&&loaderMode())return {e,g,edge:quarryWork(dt,o,v,g)};
        if(!gradeRun)startGrade(o);
        const r=gradeRun,dx=o.x-r.x,dz=o.z-r.z;
        const turn=Math.atan2(Math.sin(o.yaw-r.yaw),Math.cos(o.yaw-r.yaw));
        const dist=dx*Math.sin(o.yaw)+dz*Math.cos(o.yaw);
        if(v<0||dist< -1e-6||Math.hypot(dx,dz)>1.6||Math.cos(o.yaw-r.heading)<.82){
            startGrade(o);backing=v<0;berm=cutting=0;
            return {e,g,edge:g+.12};
        }
        if(!(dist>1e-7)||v<=0)return {e,g,edge:backing?g+.12:gradeEdge(r,r.distance)};
        backing=false;
        const bucket=loaderMode(),hold=bucket?B.capacity:B.hold;
        for(;r.remaining<=dist+1e-8;r.remaining+=spacing){
            const t=Math.min(1,r.remaining/dist),yaw=r.yaw+t*turn;
            const x=r.x+dx*t+Math.sin(yaw)*front(),z=r.z+dz*t+Math.cos(yaw)*front();
            settle(dt*t-settledTime);settledTime=dt*t;
            if(!earth.bladeFree(x,z)){
                const now=performance.now();
                if(now-toldOutside>8000){toldOutside=now;message('Здесь копать нельзя. Подними ковш и выбери место заново.');}
                continue;
            }
            // A full bucket carries its load. Only the dozer and the
            // dedicated quarry mode push a berm ahead of the cutting edge.
            if(bucket&&st.carry>=hold-1e-6)continue;
            // A long pass can leave the initial slope. Follow changes
            // beyond the hydraulic travel, measured ahead of the berm.
            const at=r.distance+r.remaining;
            const ahead=ground(x+2*Math.sin(yaw),z+2*Math.cos(yaw));
            const error=ahead-(r.h+r.slope*(at+2));
            if(Math.abs(error)>.4){
                const slope=Math.max(-.5,Math.min(.5,r.slope+Math.sign(error)*.025));
                r.h+=(r.slope-slope)*at;r.slope=slope;
            }
            const edge=gradeEdge(r,at);
            const step=earth.bladePass({x,z,yaw,width:width(),reach:.55,edge,
                grade:r.slope,travel:spacing,bucket,carry:carry(),hold,capacity:hold+B.push,
                density:bucket?st.density:st.bladeDensity,fill:!bucket});
            berm=step.berm||0;
            if(step.cut||step.fill||step.spilled){
                dirty=true;
                if(bucket){st.carry=step.carry;st.density=step.density??st.density;}
                else{st.bladeCarry=step.carry;st.bladeDensity=step.density??st.bladeDensity;}
                // Integrate the bite over tread travel. A frame without
                // a new grid sample must not instantly release all drag.
                cutting=Math.min(.25,cutting+step.cut*.75);
            }
            const now=performance.now();
            if(step.spilled&&now-toldFull>6000){toldFull=now;message('Подними отвал, чтобы оставить кучу.');}
        }
        r.remaining-=dist;r.distance+=dist;
        r.x=o.x;r.z=o.z;r.yaw=o.yaw;
        return {e,g,edge:gradeEdge(r,r.distance)};
    }
    function bladeVisual(dt){
        // рамы: от задней балки лопаты к трактору
        const back=new THREE.Vector3(),pivot=new THREE.Vector3();
        for(let i=0;i<2;i++){
            const sx=i?1:-1;
            back.set(sx*.55,.42,-.42);pivot.set(sx*.5,.55-group.position.y,-front()+1.2);
            place(arms[i],back,pivot);
            back.set(sx*.32,.8,-.34);pivot.set(sx*.42,1.25-group.position.y,-front()+1.55);
            placeRam(rams[i],back,pivot);
        }
        // земля перед лопатой
        show+=(st.bladeCarry-show)*Math.min(1,dt*6);
        mound.visible=show>.02&&!loaderMode();
        if(mound.visible){
            const k=Math.sqrt(Math.min(1,show/B.hold));
            mound.scale.set(W*.46*Math.min(1,.45+k),.12+.5*k,.18+.45*k);mound.position.set(0,.02,.12+.2*k);
        }
    }
    function housekeeping(dt,o,driving){
        if(collecting&&driving&&loaderMode()&&level>=0&&!pour&&st.carry>=B.capacity-.001){
            level=0;raise(o);
        }
        settle(dt-settledTime);
        if(dirty&&(commitClock+=dt)>.2){commitClock=0;earth.bladeCommit(false);}
        if(dirty&&(saveClock+=dt)>3){saveClock=0;earth.bladeSave();save();}
        if(!driving&&level>=0)liftFully(o);
    }
    const tmp=new THREE.Vector3();
    function place(m,a,b){
        tmp.subVectors(b,a);const len=tmp.length();
        m.position.addVectors(a,b).multiplyScalar(.5);m.scale.set(1,1,len);
        m.lookAt(tmp.add(m.position).applyMatrix4(group.matrixWorld));
    }
    function placeRam(g,a,b){
        place(g,a,b);
        const {barrel,rod,hose}=g.userData,len=g.scale.z;
        g.scale.set(1,1,1);
        barrel.scale.y=len*.55;barrel.position.z=-len*.22;
        rod.scale.y=len*.5;rod.position.z=len*.25;
        hose.scale.y=len*.5;hose.position.z=-len*.2;
    }
    group.add(links);

    // ---------- кнопки ▲ ▼ ----------
    const css=document.createElement('style');css.textContent=`
#blade-lever{position:fixed;z-index:6;right:max(14px,env(safe-area-inset-right));bottom:calc(max(12px,env(safe-area-inset-bottom)) + 80px + var(--drive-size,64px)*2);
 display:flex;flex-direction:column;align-items:center;gap:6px;-webkit-user-select:none;user-select:none;touch-action:none}
#blade-lever[hidden]{display:none}
#blade-lever button{width:46px;height:46px;border:0;border-radius:14px;padding:0;
 background:var(--ui-paper,#fffbf2);color:var(--ui-ink,#22362b);box-shadow:0 4px 12px #0005;display:grid;place-items:center}
#blade-lever button:active{transform:scale(.92)}
#blade-lever button:disabled{opacity:.45}
#blade-lever button[hidden]{display:none}
#blade-lever .dump{background:#c9792f;color:#fff}
#blade-lever svg{width:62%;height:62%}
#blade-lever .gauge{position:relative;width:calc(clamp(64px,12.5vmin,100px)*.66);height:54px;border-radius:12px;background:#203b32dc;overflow:hidden}
#blade-lever .gauge i{position:absolute;left:8px;right:8px;height:9px;border-radius:3px;background:#c9792f;box-shadow:inset 0 -3px 0 #0003;transition:bottom .06s}
#blade-lever .gauge b{position:absolute;left:0;right:0;bottom:0;background:#7a5a3a;transition:height .25s}
#blade-lever .gauge u{position:absolute;left:0;right:0;border-top:1px dashed #ffffff55}
#blade-lever{pointer-events:none}
#blade-lever button{pointer-events:auto}
#blade-lever[data-loader=true] .dump[hidden]{display:grid;visibility:hidden;pointer-events:none}
#blade-lever .gauge span{position:absolute;inset:0;display:grid;place-items:center;color:white;font:800 11px var(--ui-font,system-ui);text-shadow:0 1px 4px #000,0 0 2px #000}
body.keys-drive #blade-lever{bottom:calc(max(12px,env(safe-area-inset-bottom)) + 58px)}
@media(max-height:520px) and (min-width:480px){
 #blade-lever{bottom:calc(max(12px,env(safe-area-inset-bottom)) + 56px);
 right:calc(max(14px,env(safe-area-inset-right)) + var(--drive-size,64px)*2 + 30px);gap:4px}
 #blade-lever .gauge{height:32px}
}
#quarry-panel{position:fixed;z-index:6;bottom:max(12px,env(safe-area-inset-bottom));left:50%;transform:translateX(-50%);
 display:flex;align-items:center;gap:6px;user-select:none;pointer-events:none}
#quarry-panel[hidden],body:has(#life-menu[open],dialog[open],#hero-panel:not([hidden]),#goals-panel:not([hidden])) :is(#quarry-panel,#blade-lever){display:none}
#quarry-panel .level{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
#quarry-panel button svg{width:40px;height:32px;display:block}
#quarry-panel button{height:52px;min-width:60px;border:0;border-radius:14px;padding:0 10px;white-space:nowrap;
 background:#173b30e6;color:#fff;box-shadow:0 3px 12px #132d2640;cursor:pointer;pointer-events:auto;
 touch-action:manipulation;font:800 14px var(--ui-font,system-ui)}
#quarry-panel #front-collect{background:#ffcf69;color:#432f12}
:is(#front-collect,#blade-lever .dump).cue{animation:blade-cue .9s ease-in-out infinite}
@keyframes blade-cue{50%{box-shadow:0 0 0 7px #ffcf6988}}
@media(prefers-reduced-motion:reduce){:is(#front-collect,#blade-lever .dump).cue{animation:none;outline:4px solid #fff}}
/* «Карьер» остаётся под тем же пальцем, пока ковш работает. */
#quarry-panel #front-collect[hidden]{display:block;visibility:hidden;pointer-events:none}
#quarry-panel #quarry-toggle[aria-pressed=true]{background:#faf8ec;color:#204e37}
#quarry-panel button:disabled{opacity:.65}
body.pc-drive #quarry-toggle:after{content:' · K'}
`;
    document.head.append(css);
    const arrow=d=>'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="'+d+'"/></svg>';
    const lever=document.createElement('div');lever.id='blade-lever';lever.hidden=true;
    lever.innerHTML='<button type="button" class="up" aria-label="Поднять лопату">'+arrow('M5 15l7-7 7 7')+'</button>'+
        '<div class="gauge" aria-hidden="true"><u style="bottom:62%"></u><b></b><i></i><span></span></div>'+
        '<button type="button" class="down" aria-label="Опустить лопату">'+arrow('M5 9l7 7 7-7')+'</button>'+
        '<button type="button" class="dump" aria-label="Высыпать ковш" aria-describedby="bucket-position"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7h11l-2 7H5z"/><path d="M14 7l4-3"/><path d="M8 17l-1 3M11 17l0 4M14 16l2 3"/></svg></button>';
    document.body.append(lever);
    const panel=document.createElement('div');panel.id='quarry-panel';panel.hidden=true;
    // T5: «Карьер» и «Набрать» — картинками: гора камней и ковш с землёй. Слова — в подсказке.
    panel.innerHTML='<button id="quarry-toggle" type="button" aria-pressed="false" aria-label="Режим Карьер" title="Карьер" aria-keyshortcuts="K">'+
        '<svg viewBox="0 0 40 32" aria-hidden="true"><path d="M2 30l11-17 6 7 6-11 13 21z" fill="currentColor"/><circle cx="12" cy="27" r="2.6" fill="#b4895a"/><circle cx="19" cy="25" r="2.2" fill="#b4895a"/><circle cx="26" cy="27.5" r="2.4" fill="#b4895a"/></svg></button>'+
        '<button id="front-collect" type="button" aria-label="Набрать" title="Набрать" aria-describedby="bucket-position">'+
        '<svg viewBox="0 0 40 32" aria-hidden="true"><path d="M5 10h22l-4 14H9z" fill="currentColor"/><path d="M27 10l8-6" stroke="currentColor" stroke-width="3.4" stroke-linecap="round"/><path d="M8 10q5-7 9-3 4-6 9 0z" fill="#7a5a3a"/><path d="M14 28l4 3 4-3" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg></button><span class="level" id="bucket-position"></span>';
    document.body.append(panel);
    const toggle=panel.querySelector('#quarry-toggle'),collectButton=panel.querySelector('#front-collect');
    toggle.hidden=!!(earth.district||earth.job);
    const setting=panel.querySelector('.level');
    collectButton.addEventListener('click',()=>{if(!panel.hidden)collect(current);});
    const up=lever.querySelector('.up'),down=lever.querySelector('.down'),dumpButton=lever.querySelector('.dump');
    const marker=lever.querySelector('.gauge i'),fill=lever.querySelector('.gauge b'),depth=lever.querySelector('.gauge span');
    let current=null;
    toggle.addEventListener('click',()=>{if(!panel.hidden)toggleQuarry(current);});
    addEventListener('keydown',ev=>{
        if(ev.code!=='KeyK'||ev.defaultPrevented||ev.repeat||ev.ctrlKey||ev.metaKey||ev.altKey||panel.hidden||toggle.disabled||
            ev.target?.closest?.('input,textarea,select,[contenteditable]')||document.querySelector('dialog[open],#life-menu[open],#hero-panel:not([hidden])'))return;
        ev.preventDefault();toggleQuarry(current);
    });
    for(const [button,dir] of [[up,-1],[down,1]]){
        let tap=false;
        button.addEventListener('pointerdown',ev=>{
            if(ev.button>0||held)return;
            ev.stopPropagation();
            tap=false;
            try{button.setPointerCapture(ev.pointerId);}catch{return;}
            press(dir,ev.pointerId);
        });
        button.addEventListener('pointerup',ev=>{
            // Дождаться click, иначе касание закроет открывшееся окно разрешения.
            tap=held?.id===ev.pointerId&&!held.started;
            release(ev.pointerId,true);
        });
        for(const type of ['pointercancel','lostpointercapture']){
            button.addEventListener(type,ev=>release(ev.pointerId,true));
        }
        // Enter, пробел и скринридер могут прислать click без pointerdown.
        button.addEventListener('click',ev=>{
            ev.stopPropagation();
            if(!tap&&(ev.detail||ev.pointerType))return;
            tap=false;
            if(button.disabled||lever.hidden||!current)return;
            if(dir>0)lower(current);else liftFully(current);
        });
        button.addEventListener('contextmenu',ev=>ev.preventDefault());
    }
    dumpButton.addEventListener('click',ev=>{
        ev.stopPropagation();
        if(!lever.hidden&&!dumpButton.disabled&&!dumpButton.hidden&&current)dump(current);
    });
    function survey(){
        toggle.disabled=!!pour;
        toggle.setAttribute('aria-pressed',String(quarry));
        collectButton.hidden=!canCollect();
        const cm=Math.round(depthAt()*100);
        const step=level<0?'Поднят':(Number.isInteger(level)?(level+1)+'/5 · ':'')+(quarry?'слой ':'зубья ')+cm+' см';
        setting.textContent=step+' · Ковш '+Math.round(st.carry/B.capacity*100)+'% · '+kmh+' км/ч';
    }
    const ui={
        show(on,o){
            current=o;lever.hidden=!on||!usable();
            if(lever.hidden)cancelPress();
            if(!lever.hidden){
                const loader=loaderMode();
                lever.setAttribute('data-loader',String(loader));
                up.setAttribute('aria-label',loader?'Поднять ковш':'Поднять отвал');
                up.title='Удерживай для плавного подъёма, нажми для полного';
                down.title='Удерживай для заглубления';
                down.setAttribute('aria-label',loader?'Опустить ковш':'Опустить отвал');
            }
            panel.hidden=lever.hidden||!loaderMode()||!earth.quarryAt;
            ui.sync();
        },
        sync(){
            if(lever.hidden)return;
            marker.style.bottom=Math.round(72-70*(level+1)/B.steps.length)+'%';
            const label=level<0?'':Math.round(depthAt()*100)+' см';
            if(depth.textContent!==label)depth.textContent=label;
            const fraction=loaderMode()?st.carry/B.capacity:(st.bladeCarry+berm)/(B.hold+B.push);
            fill.style.height=Math.round(Math.min(1,fraction)*100)+'%';
            up.disabled=level<0;down.disabled=level>=B.steps.length-1||!!pour;
            dumpButton.hidden=!loaderMode()||st.carry<=1e-6;dumpButton.disabled=st.carry<=1e-6||!!pour;
            if(!panel.hidden)survey();
        }
    };
    let syncClock=0;
    function tick(dt){if((syncClock+=dt)>.2){syncClock=0;ui.sync();}}

    // Отвал на стоящем тракторе (когда ездим на погрузчике или трактор только что загрузился).
    function park(obj,z){
        group.visible=st.owned;if(!st.owned)return;
        if(group.parent!==obj){obj.add(group);group.position.set(0,B.raised,z);}
        obj.updateMatrixWorld(true);bladeVisual(0);
    }
    return {get debug(){return {boom,lift,level,tw:tw.toArray(),clods:clodList.length,inScene:!!clodScene,tilt:bucketWorld,pour:!!pour};},group,rules:B,park,update(dt,o,obj,v,driving){update(dt,o,obj,v,driving);clods(dt,obj);tick(dt);},press,release,cancelPress,lower,raise,dump,stop,drag,ui,
        get owned(){return st.owned;},get usable(){return usable();},buy(){st.owned=true;save();},
        get lip(){return lipWorld();},get pouring(){return !!pour;},get collecting(){return collecting;},get quarry(){return quarry;},get level(){return level;},get carry(){return carry();},get mass(){return st.carry*st.density;},get load(){return carry()+berm;}};
}
