'use strict';
// Лопата (отвал) спереди трактора: сгребать и ровнять землю.
//
// Как играть:
//  - купи лопату в «Сельхозтехнике» — она сама встаёт на трактор;
//  - за рулём ▼ опускает лопату на высоту колёс, ▲ поднимает;
//    ещё раз ▼ — лопата копает глубже (2 ступени), на компьютере — клавиши F (вниз) и R (вверх);
//  - едешь с опущенной лопатой: бугры выше лопаты срезаются, земля копится перед ней,
//    ямы ниже лопаты засыпаются этой землёй — получается ровная площадка;
//  - земля «настоящая» (earth.js, модель из LiveDirt): срезанная разрыхляется, сползает до ~34°,
//    стенки ям круче ~55° обваливаются;
//  - ковш погрузчика сначала набирается (~1 м³), дальше земля едет перед ним валом;
//    ▲ поднимает ковш вместе с землёй — её можно отвезти, «Высыпать» (клавиша G) — высыпать где нужно;
//  - у лопаты трактора вся земля едет перед ней валом; подняла лопату — вал остаётся кучей;
//  - вал больше ~3,5 м³ ссыпается валиками по бокам, а машина с большим валом едет тяжелее.
// Землю лопата меняет только в долине участков, и не трогает дороги, мосты, дома, грядки и деревья.
// Земля оседает сама. Перед работой красная разметка предупреждает о защищённой зоне.
//
// Сама лопата — геометрия игры с текстурами Poly Haven (rusty_painted_metal, rusty_metal_02, CC0),
// земля перед лопатой — текстура farm_soil (ground-soil.webp).
const bladeRules=Object.freeze({
    price:150,
    width:2.7,          // ширина лопаты, м (трактор ~2,1 м)
    capacity:1.0,       // сколько земли помещается в ковше погрузчика, м³ (у JCB 3CX ковш ~1 м³)
    hold:.15,           // сколько земли «прилипает» к лопате; остальное лопата толкает валом по земле
    push:3.5,           // самый большой вал перед лопатой/ковшом, м³; больше — ссыпается по бокам
    raised:.5,          // на сколько поднята лопата над землёй в транспортном положении
    steps:[0,.12,.25]   // ступени: ровнять, копать, копать глубже (м ниже точки, где опустили)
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
    const soilMap=tex('models/ground-soil.webp',true);soilMap.repeat.set(2,1);
    const soilMat=new THREE.MeshStandardMaterial({map:soilMap,color:0x9a8a78,roughness:1});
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
    let stored={};try{stored=JSON.parse(localStorage.getItem(storage)||'{}')||{};}catch{}
    // A parked JCB keeps its own load. Legacy saves stored the active machine only.
    const volume=(n,max)=>Number.isFinite(n)?Math.min(max,Math.max(0,n)):0;
    const st={
        owned:!!stored.owned,
        loader:volume(stored.loader??(loaderMode()?stored.carry:0),B.capacity),
        blade:volume(stored.blade??(!loaderMode()?stored.carry:0),B.hold),
        get carry(){return loaderMode()?this.loader:this.blade;},
        set carry(v){if(loaderMode())this.loader=v;else this.blade=v;}
    };
    function save(){
        try{localStorage.setItem(storage,JSON.stringify(st));}
        catch{message('Не удалось сохранить груз. Проверь свободное место.');}
    }
    let level=-1;          // -1 поднята, 0 ровнять, 1 копать, 2 глубже
    let berm=0;            // сколько земли сейчас лежит валом перед лопатой, м³
    let lift=B.raised,show=0,showBucket=st.loader,commitClock=0,saveClock=0,dirty=false,cutting=0,toldFull=0,toldOutside=-Infinity;
    function flush(){
        if(earth.bladeCommit(true)===false){message('Земля не сохранена. Проверь свободное место.');return;}
        save();dirty=false;saveClock=commitClock=0;
    }
    function savePending(){if(dirty)flush();}
    window.addEventListener('pagehide',savePending);
    document.addEventListener('visibilitychange',()=>{if(document.hidden)savePending();});
    function edgeWorld(o){const f=front();return {x:o.x+Math.sin(o.yaw)*f,z:o.z+Math.cos(o.yaw)*f};}

    function lower(o){
        if(!usable())return;
        if(level<0){
            level=0;
            message(loaderMode()?'▼ глубже · ▲ поднять с землёй · Высыпать землю':'▼ глубже · ▲ поднять и оставить кучу');
        }else if(level<B.steps.length-1){level++;message(level===1?'Копаем: лопата на 12 см ниже.':'Копаем глубоко: на 25 см ниже.');}
        ui.sync();
    }
    function raise(o){
        if(level<0)return;
        if(level>0){level--;ui.sync();return;}
        level=-1;
        if(loaderMode()){
            berm=0;flush();ui.sync();
            if(st.carry>.05)message('Ковш поднят, в нём '+st.carry.toFixed(1).replace('.',',')+' м³ земли. Отвези и нажми «Высыпать» (G).');
            return;
        }
        // земля перед лопатой остаётся кучей
        if(st.carry>.0001){
            const e=edgeWorld(o),f=.55+Math.sqrt(st.carry)*.3;
            const dropped=earth.dumpBlade(e.x+Math.sin(o.yaw)*f,e.z+Math.cos(o.yaw)*f,st.carry,width());
            if(!dropped)message('Здесь нельзя высыпать землю. Отъедь на свободное место.');
            else if(st.carry+berm>.3)message('Оставили кучу земли ('+(st.carry+berm).toFixed(1).replace('.',',')+' м³).');
            st.carry=Math.max(0,st.carry-dropped);
        }
        berm=0;flush();ui.sync();
    }
    // Высыпать ковш погрузчика: земля сыплется из ковша вперёд и сама осыпается конусом.
    function dump(o){
        if(!loaderMode()||st.carry<=.0001)return;
        const e=edgeWorld(o),f=.3;
        const x=e.x+Math.sin(o.yaw)*f,z=e.z+Math.cos(o.yaw)*f;
        const v=earth.dumpBlade(x,z,st.carry,width());
        if(!v){message('Здесь высыпать нельзя: дорога, дом, грядка или не долина.');return;}
        startPour(x,z,o.yaw,v);
        message(v<.05?'Земля высыпана.':'Высыпали '+v.toFixed(1).replace('.',',')+' м³ земли.');
        st.carry=Math.max(0,st.carry-v);showBucket=st.carry;flush();ui.sync();
    }
    // Re-use one small instanced mesh. Falling clods are purely visual,
    // the conserved soil volume was already transferred by dumpBlade.
    let shower=null,pour=null;
    const stone=new THREE.Object3D();
    function startPour(x,z,yaw,amount){
        const node=rig().node;
        if(!node||!border.parent)return;
        if(!shower){
            shower=new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1,0),soilMat,16);
            shower.name='bucket-soil';shower.raycast=()=>{};shower.userData.skipSunCast=true;
            shower.frustumCulled=false;border.parent.add(shower);
        }
        const start=node.localToWorld(new THREE.Vector3(0,-1.45,3.02));
        const end=ground(x,z),duration=Math.sqrt(2*Math.max(.18,start.y-end)/9.81);
        pour={x,z,start,end,duration,time:0,c:Math.cos(yaw),s:Math.sin(yaw),r:.098*Math.cbrt(amount)};
        shower.visible=true;updatePour(0);
    }
    function updatePour(dt){
        if(!pour)return;
        const p=pour;p.time+=dt;
        if(p.time>=p.duration+.15){shower.visible=false;pour=null;return;}
        let n=0;
        for(let i=0;i<16;i++){
            const f=(p.time-i*.01)/p.duration;
            if(f<0||f>=1)continue;
            const side=.52*Math.sin(i*3.93),forward=.28*f*Math.cos(i*5.12);
            stone.position.set(p.start.x+(p.x-p.start.x)*f+p.c*side+p.s*forward,
                p.start.y+(p.end-p.start.y)*f*f+.085*4*f*(1-f),
                p.start.z+(p.z-p.start.z)*f-p.s*side+p.c*forward);
            stone.rotation.set(i+f*3,i*2,f*5);
            const r=p.r*(1-.32*Math.cos(i*3.15))*(1-f*f);
            stone.scale.set(r,r*.82,r*1.22);stone.updateMatrix();
            shower.setMatrixAt(n++,stone.matrix);
        }
        shower.count=n;shower.instanceMatrix.needsUpdate=true;
    }
    function stop(o){
        if(level>=0){level=0;raise(o);}
        else savePending();
        border.visible=false;
    }
    function settle(dt){if(earth.soilStep?.(dt))dirty=true;}

    // Сколько тянет трактор: с полной лопатой и когда она режет землю — тяжелее.
    function drag(){
        if(level<0)return 1;
        // с опущенной лопатой едут медленно (~10 км/ч), с полной и когда режет — ещё медленнее
        return Math.max(.2,.45-.17*Math.min(1,(st.carry+berm)/B.push)-.1*Math.min(1,cutting*6));
    }

    // Каждый кадр (трактор зовёт, даже когда за рулём никого нет — чтобы лопата стояла на месте).
    const tw=new THREE.Vector3(),inv=new THREE.Matrix4();
    const usable=()=>loaderMode()||st.owned;
    // One red dashed boundary on the ground, visible only over protected
    // sections of the next swath. Its vertices follow the actual terrain.
    const guide=new THREE.BufferGeometry(),points=new THREE.BufferAttribute(new Float32Array(9*4*3),3);
    guide.setAttribute('position',points);
    const guideIndices=[];
    for(let i=0;i<9;i++){const k=i*4;guideIndices.push(k,k+1,k+2,k+2,k+1,k+3);}
    guide.setIndex(guideIndices);
    const border=new THREE.Mesh(guide,new THREE.MeshBasicMaterial({color:0xff492f,side:THREE.DoubleSide,toneMapped:false}));
    border.visible=false;border.userData.skipSunCast=true;border.raycast=()=>{};border.frustumCulled=false;
    let warnClock=0;
    function preview(dt,o,obj,driving){
        if(!driving||!usable()){border.visible=false;warnClock=0;return;}
        if((warnClock-=dt)>0)return;
        warnClock=.10;
        if(obj.parent&&border.parent!==obj.parent)obj.parent.add(border);
        const e=edgeWorld(o),step=width()/9,c=Math.cos(o.yaw),s=Math.sin(o.yaw);
        let count=0;
        for(let i=-4;i<=4;i++){
            const x=e.x+i*c*step,z=e.z-i*s*step;
            if(earth.bladeFree(x+s*.3,z+c*.3)&&earth.bladeFree(x+s*.78,z+c*.78))continue;
            for(const offset of [-.41,.41])for(const f of [.40,.53]){
                const u=x+c*step*offset+s*f,v=z-s*step*offset+c*f;
                points.setXYZ(count++,u,ground(u,v)+.055,v);
            }
        }
        border.visible=count>0;
        guide.setDrawRange(0,count/4*6);points.needsUpdate=true;
    }
    function update(dt,o,tractorObj,v,driving){
        const R=rig();
        preview(dt,o,tractorObj,driving);updatePour(dt);
        if(R.kind==='loader'){updateLoader(dt,o,tractorObj,v,driving,R);return;}
        group.visible=st.owned;
        if(!st.owned){housekeeping(dt,o,driving);return;}
        if(group.parent!==tractorObj)tractorObj.add(group);
        const {e,g}=work(dt,o,v,driving);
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
    let bucketSoil=null,boom=0;
    function updateLoader(dt,o,tractorObj,v,driving,R){
        const node=R.node;if(!node){housekeeping(dt,o,driving);return;}
        const {e,g}=work(dt,o,v,driving);
        tractorObj.updateMatrixWorld(true);
        // высота низа ковша в координатах модели (родитель стрелы, в метрах модели)
        const par=node.parent;par.updateMatrixWorld(true);
        inv.copy(par.matrixWorld).invert();
        tw.set(e.x,g+lift,e.z).applyMatrix4(inv);
        const dy=TIP.y-PIVOT.y,dz=TIP.z-PIVOT.z,r=Math.hypot(dy,dz),b=Math.atan2(dy,dz);
        const py=node.position.y;   // узел стрелы стоит в её оси
        const k=Math.max(-1,Math.min(1,(tw.y-py)/r));
        const th=Math.max(-.62,Math.min(.1,b-Math.asin(k)));
        boom=th;
        node.rotation.x=boom;
        // земля в ковше
        if(!bucketSoil){bucketSoil=mound.clone();bucketSoil.material=soilMat;node.add(bucketSoil);}
        showBucket+=(st.loader-showBucket)*Math.min(1,dt*6);
        bucketSoil.visible=showBucket>.002;
        // внутри ковша (в осях стрелы): ширина ±1,14, дно y≈−1,62, задняя стенка z≈2,0, кромка z≈3,1
        if(bucketSoil.visible){const q=Math.sqrt(Math.min(1,showBucket/B.capacity));bucketSoil.scale.set(Math.min(1.02,.6+.45*q),.12+.8*q,.32+.28*q);bucketSoil.position.set(0,-1.58,2.5);}
        housekeeping(dt,o,driving);
    }
    // Общая часть: срезать/засыпать землю под кромкой. Возвращает точку кромки, землю под ней и высоту кромки.
    function work(dt,o,v,driving){
        const e=edgeWorld(o),g=ground(e.x,e.z);
        // Как у настоящего бульдозера: кромка идёт по наклону машины (линия через её передние и задние колёса).
        // Бугор впереди выше этой линии — срезается, яма ниже — засыпается; несколько проходов — ровно.
        // Наклон берём на 60 %, чтобы склон с каждым проходом становился положе.
        let edge=g+B.raised;
        if(level>=0){
            const f=front(),wb=Math.max(1.2,f*.55),sx=Math.sin(o.yaw),sz=Math.cos(o.yaw);
            const yf=ground(o.x+sx*wb,o.z+sz*wb),yr=ground(o.x-sx*wb,o.z-sz*wb),mid=(yf+yr)/2;
            edge=mid+(yf-yr)/(2*wb)*f*.6-B.steps[level];
        }
        // Only cut where the animated lip has actually reached the dirt.
        // Never fill holes while the hydraulics are still lifting/lowering.
        const target=level<0?B.raised+(loaderMode()?.15:0):Math.max(-.3,Math.min(.6,edge-g));
        const dy=target-lift;
        lift+=Math.sign(dy)*Math.min(Math.abs(dy),dt*1.8);
        edge=g+lift;
        cutting=0;
        if(level>=0&&driving){
            // Работаем только на земле долины (дальше лопата едет над землёй).
            const inside=earth.bladeFree(e.x,e.z)||earth.bladeFree(e.x+Math.cos(o.yaw)*1.1,e.z-Math.sin(o.yaw)*1.1)||earth.bladeFree(e.x-Math.cos(o.yaw)*1.1,e.z+Math.sin(o.yaw)*1.1);
            if(v>.05&&inside&&Math.abs(target-lift)<.005){
                const hold=loaderMode()?B.capacity:B.hold;
                const r=earth.bladePass({x:e.x,z:e.z,yaw:o.yaw,width:width(),reach:.55,edge,carry:st.carry,hold,capacity:hold+B.push});
                berm=r.berm||0;
                if(r.cut||r.fill||r.spilled){dirty=true;st.carry=r.carry;cutting=r.cut/Math.max(dt,1e-3)/8;}
                const now=performance.now();
                if(r.spilled&&now-toldFull>6000){toldFull=now;message('Вал земли слишком большой — сыплется по бокам. Подними ▲ и отъедь, чтобы оставить кучу.');}
            }else if(v>.05&&!inside){
                const now=performance.now();
                if(now-toldOutside>8000){toldOutside=now;message('Здесь лопата землю не трогает: дорога, дом, грядка или чужая земля за долиной.');}
            }
        }
        return {e,g,edge};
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
        show+=(st.blade-show)*Math.min(1,dt*6);
        mound.visible=show>.02;
        if(mound.visible){
            const k=Math.sqrt(Math.min(1,show/B.hold));
            mound.scale.set(W*.46*Math.min(1,.45+k),.12+.5*k,.18+.45*k);mound.position.set(0,.02,.12+.2*k);
        }
    }
    function housekeeping(dt,o,driving){
        settle(dt);
        if(dirty&&(commitClock+=dt)>.2){commitClock=0;earth.bladeCommit(false);}
        if(dirty&&(saveClock+=dt)>3)flush();
        if(!driving&&level>=0)stop(o);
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
#blade-lever{position:fixed;z-index:6;right:max(14px,env(safe-area-inset-right));bottom:calc(max(12px,env(safe-area-inset-bottom)) + 70px + clamp(64px,12.5vmin,100px)*1.45 + 26px);
 display:flex;flex-direction:column;align-items:center;gap:6px;-webkit-user-select:none;user-select:none;touch-action:none}
#blade-lever[hidden]{display:none}
#blade-lever button{width:calc(clamp(64px,12.5vmin,100px)*.66);height:calc(clamp(64px,12.5vmin,100px)*.62);border:0;border-radius:14px;padding:0;
 background:var(--ui-paper,#fffbf2);color:var(--ui-ink,#22362b);box-shadow:0 4px 12px #0005;display:grid;place-items:center}
#blade-lever button:active{transform:scale(.92)}
#blade-lever button:disabled{opacity:.45}
#blade-lever button[hidden]{display:none}
#blade-lever .dump{background:#c9792f;color:#fff}
#blade-lever svg{width:62%;height:62%}
#blade-lever .gauge{position:relative;width:calc(clamp(64px,12.5vmin,100px)*.66);height:54px;border-radius:12px;background:#203b32dc;overflow:hidden}
#blade-lever .gauge i{position:absolute;left:8px;right:8px;height:9px;border-radius:3px;background:#c9792f;box-shadow:inset 0 -3px 0 #0003;transition:bottom .25s}
#blade-lever .gauge b{position:absolute;left:3px;right:3px;bottom:4px;height:54%;background:#fffc;clip-path:polygon(0 0,100% 0,80% 100%,20% 100%)}
#blade-lever .gauge em{position:absolute;inset:auto 0 0;background:#ad652c;transition:height .2s}
#blade-lever .gauge u{position:absolute;left:0;right:0;border-top:1px dashed #ffffff55}
body.keys-drive #blade-lever button{display:none}
body.keys-drive #blade-lever{bottom:calc(max(12px,env(safe-area-inset-bottom)) + 58px)}
/* телефон лёжа: рычаг слева от педалей, чтобы не закрывать «Газ» */
@media(max-height:460px){#blade-lever{bottom:calc(max(12px,env(safe-area-inset-bottom)) + 50px);
 right:calc(max(14px,env(safe-area-inset-right)) + clamp(64px,12.5vmin,100px)*2 + 44px);gap:4px}
 #blade-lever button{height:calc(clamp(64px,12.5vmin,100px)*.55)}
 #blade-lever .gauge{height:34px}}`;
    document.head.append(css);
    const arrow=d=>'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="'+d+'"/></svg>';
    const lever=document.createElement('div');lever.id='blade-lever';lever.hidden=true;
    lever.innerHTML='<button type="button" class="up" aria-label="Поднять лопату">'+arrow('M5 15l7-7 7 7')+'</button>'+
        '<div class="gauge" aria-hidden="true"><u style="bottom:38%"></u><b><em></em></b><i></i></div>'+
        '<button type="button" class="down" aria-label="Опустить лопату">'+arrow('M5 9l7 7 7-7')+'</button>'+
        '<button type="button" class="dump" aria-label="Высыпать ковш"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7h11l-2 7H5z"/><path d="M14 7l4-3"/><path d="M8 17l-1 3M11 17l0 4M14 16l2 3"/></svg></button>';
    document.body.append(lever);
    let current=null;
    for(const [cls,fn] of [['up',()=>raise(current)],['down',()=>lower(current)],['dump',()=>dump(current)]]){
        const b=lever.querySelector('.'+cls);
        b.addEventListener('pointerdown',ev=>{ev.preventDefault();ev.stopPropagation();if(current)fn();try{navigator.vibrate?.(10);}catch{}});
        b.addEventListener('contextmenu',ev=>ev.preventDefault());
    }
    const ui={
        show(on,o){current=o;lever.hidden=!on||!usable();ui.sync();},
        sync(){
            if(lever.hidden)return;
            const pos=[86,38,22,6][level+1];
            lever.querySelector('.gauge i').style.bottom=pos+'%';
            const fraction=loaderMode()?st.loader/B.capacity:(st.blade+berm)/(B.hold+B.push);
            const percent=Math.round(Math.min(1,fraction)*100);
            lever.querySelector('.gauge em').style.height=percent+'%';
            lever.querySelector('.up').disabled=level<0;lever.querySelector('.down').disabled=level>=B.steps.length-1;
            const d=lever.querySelector('.dump');d.hidden=!loaderMode();d.disabled=st.carry<=.0001;
            d.setAttribute('aria-label','Высыпать ковш. Заполнен на '+percent+'%');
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
    return {get debug(){return {boom,lift,level,tw:tw.toArray()};},group,rules:B,park,update(dt,o,obj,v,driving){update(dt,o,obj,v,driving);tick(dt);},lower,raise,dump,stop,drag,ui,
        get owned(){return st.owned;},get usable(){return usable();},buy(){st.owned=true;save();},
        get level(){return level;},get carry(){return st.carry;},get load(){return st.carry+berm;}};
}
