'use strict';

// Задний ковш JCB. Высота и вылет заданы в системе машины. Режет только
// фактическая кромка после решения кинематики, в мировых координатах.
function createBackhoe(THREE,{body,earth,ground,collision,state,save,receivers,scene,makeRig=createBackhoeRig}){
    const capacity=.25,width=.64,full=()=>state.jcb.bucket>=capacity-1e-6;
    const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
    const step=(x,target,d)=>x+clamp(target-x,-d,d);
    let rig=null,active=false,phase='',deploy=0,timer=0,dirty=false,resistance=0,warning='',warnTime=0;
    let source=null,destination=null,autoDump=false,stroke=0,depth=0;
    const pose={yaw:0,reach:2.65,height:1.1,curl:.18,fill:0,deploy:0};
    const tip=new THREE.Vector3(),last=tip.clone(),point=tip.clone(),center=tip.clone();
    state.jcb.bucket=clamp(Number.isFinite(state.jcb.bucket)?state.jcb.bucket:0,0,capacity);
    const load=()=>state.jcb.bucket;
    const density=()=>state.jcb.bucketDensity??1440;
    const bins=()=>receivers().filter(b=>b?.cargo);
    const under=()=>bins().find(b=>b.cargo.target(tip));
    const safe=()=>earth.bladeFree(tip.x,tip.z)&&(!collision||collision.free(tip.x,tip.z,.34));
    function flush(){
        if(!dirty)return;
        earth.bladeCommit(true);save();timer=0;dirty=false;
    }
    function warn(s){warning=s;warnTime=2.1;}
    function setPhase(next=''){phase=next;stroke=0;}
    function render(){
        pose.fill=load()/capacity;pose.deploy=deploy;
        tip.copy(rig.set(pose));
    }
    function open(){
        if(active)return true;
        rig??=makeRig(THREE,body,ground);
        if(!rig)return false;
        active=true;deploy=warnTime=resistance=0;autoDump=false;source=destination=null;
        Object.assign(pose,{yaw:0,reach:2.65,height:1.1,curl:load()?1:.18});
        setPhase('opening');render();return true;
    }
    function close(){
        if(!active)return;
        flush();active=false;setPhase();deploy=0;rig.stow(load()/capacity);
        if(marker)marker.visible=false;
        if(spray)spray.visible=false;
    }
    // Ищем точку внутри кузова в системе машины. Проверка после поворота
    // выполняется ещё раз по реальной кромке, чтобы не грузить на расстоянии.
    function locate(){
        if(!active)return null;
        for(const b of bins()){
            if(!b.available()||b.cargo.volume>=b.cargo.capacity-1e-6)continue;
            const v=center.set(0,b.rim,b.z);
            b.body.localToWorld(v);body.worldToLocal(v);
            const dx=v.x-rig.pivot.x,dz=rig.pivot.z-v.z;
            const yaw=Math.atan2(dx,dz),reach=Math.hypot(dx,dz);
            if(Math.abs(yaw)>1.46||reach<1.3||reach>3.68||v.y>2.15)continue;
            const turn=clamp(yaw,-1.35,1.35),span=clamp(reach,2.15,2.85),height=clamp(v.y+.37,1.45,2.25);
            point.set(rig.pivot.x+Math.sin(turn)*span,height,rig.pivot.z-Math.cos(turn)*span);
            body.localToWorld(point);
            if(!b.cargo.target(point)||point.y<b.cargo.height(point))continue;
            return {cargo:b.cargo,yaw:turn,reach:span,height,name:b.name};
        }
        return null;
    }
    function action(name){
        if(!active||phase==='opening')return;
        if(phase){setPhase();warn('Остановлено');autoDump=false;flush();return;}
        warnTime=0;
        if(name==='dump'){
            if(!load())return warn('Ковш пуст');
            if(!under()&&earth.requestPermit?.(tip.x,tip.z))return;
            autoDump=false;setPhase('dump');return;
        }
        if(load()){
            destination=locate();
            if(!destination)return warn(bins().some(b=>b.available()&&b.cargo.volume>=b.cargo.capacity-1e-6)?'Кузов полон':'Подай кузов ближе');
            source??={yaw:pose.yaw,reach:pose.reach};
            setPhase('raise');autoDump=true;
        }else{
            if(under())return warn('Поверни стрелу к земле');
            if(earth.requestPermit?.(tip.x,tip.z))return;
            source={yaw:pose.yaw,reach:Math.max(2.05,pose.reach)};
            destination=null;autoDump=false;setPhase('prepare');
        }
    }
    function move(target,dt){
        let done=true;
        for(const k of Object.keys(target)){
            const rate=k==='height'?1.65:k==='yaw'?1.12:k==='reach'?1.24:1.8;
            pose[k]=step(pose[k],target[k],rate*dt);
            if(pose[k]!==target[k])done=false;
        }
        return done;
    }
    let marker;
    // Точка сброса под зубьями. Над прицепом ориентир поднимается на борт.
    function guide(){
        if(!scene)return;
        if(!marker){
            marker=new THREE.Mesh(new THREE.RingGeometry(.275,.322,36).rotateX(-Math.PI/2),
                new THREE.MeshBasicMaterial({transparent:true,opacity:.9,depthWrite:false,side:THREE.DoubleSide}));
            marker.name='backhoe-guide';scene.add(marker);
        }
        marker.visible=deploy===1;
        const bin=under(),y=bin?bin.cargo.height(tip):ground(tip.x,tip.z);
        marker.position.set(tip.x,y+.046,tip.z);
        marker.material.color.setHex(bin?0x65ffbb:earth.bladeFree(tip.x,tip.z)?0xffdc68:0xff7451);
        if(!bin){
            const x=tip.x,z=tip.z;
            point.set(ground(x-.2,z)-ground(x+.2,z),.4,ground(x,z-.2)-ground(x,z+.2)).normalize();
            marker.quaternion.setFromUnitVectors(center.set(0,1,0),point);
        }else marker.quaternion.copy(bin.body.quaternion);
    }
    function deposit(){
        const bin=under();
        let placed=0;
        if(autoDump&&bin?.cargo!==destination.cargo){
            warn('Ковш не над кузовом');setPhase();autoDump=false;return;
        }
        if(bin){
            if(tip.y>=bin.cargo.height(tip))placed=bin.cargo.load(tip,load(),density());
        }else if(safe())placed=earth.dumpBlade(tip.x,tip.z,load(),width,density());
        if(placed>0){
            scatter(placed,bin);
            state.jcb.bucket=Math.max(0,load()-placed);
            if(load()<1e-6)state.jcb.bucket=0;
            dirty=true;flush();
        }
        if(load())warn(placed?(bin?'Кузов полон · остаток в ковше':'Нет места · остаток в ковше'):bin?'Подними ковш или проверь кузов':'Здесь нельзя высыпать');
        if(autoDump&&!load())setPhase('return');
        else{if(!load())source=null;setPhase();}
        autoDump=false;
    }
    // Короткий поток с зубьев падает в мировых координатах. Учитываем
    // объём один раз при приёме грунта. Комья остаются только визуальным следом.
    let spray=null,age=0,count=0,stopY=0;
    const origin=new THREE.Vector3();
    function scatter(amount,bin){
        if(!scene)return;
        if(!spray){
            spray=new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1,0),
                new THREE.MeshLambertMaterial({color:0x7f5131}),36);
            spray.name='bucket-clods';spray.frustumCulled=false;
            spray.instanceMatrix.setUsage(THREE.DynamicDrawUsage);scene.add(spray);
        }
        origin.copy(tip);age=0;count=Math.ceil(36*amount/capacity);
        stopY=bin?bin.cargo.height(tip)-.38:ground(tip.x,tip.z);
        spray.visible=true;spray.count=0;
    }
    const particle=new THREE.Object3D();
    function fall(dt){
        if(!spray?.visible)return;
        age+=dt;
        let n=0;
        for(let i=0;i<count;i++){
            const t=age-.16*i/count;
            if(t<0)continue;
            const y=origin.y-.52*t-4.905*t*t;
            if(y<stopY)continue;
            const r=.044+.018*(i%4);
            particle.position.set(origin.x+Math.sin(17*i)*(.13+t*.15),y,origin.z+Math.cos(7*i)*.11);
            particle.rotation.set(i,t*7+i,4*t);particle.scale.set(r,r*.8,r*1.3);particle.updateMatrix();
            spray.setMatrixAt(n++,particle.matrix);
        }
        spray.count=n;spray.instanceMatrix.needsUpdate=true;
        if(!n&&age>.16)spray.visible=false;
    }
    function tick(dt,input){
        if(phase==='opening'){
            deploy=Math.min(1,deploy+dt*1.45);render();
            if(deploy===1)setPhase();
            return;
        }
        last.copy(tip);
        const {swing=0,extend=0,lift=0,curl=0}=input;
        const manual=swing||extend||lift||curl;
        if(manual&&phase){setPhase();autoDump=false;warnTime=0;}
        const speed=1-.54*resistance;
        let digging=false,release=false;
        switch(phase){
        case 'prepare': {
            // На подъёме защита от заглубления удерживает зубья выше обычной
            // отметки. После выхода на нужный вылет можно начать рез от контакта.
            const ready=move({height:.8,curl:.14,reach:source.reach},dt);
            render();
            const contact=pose.curl===.14&&pose.reach===source.reach&&!under()&&
                tip.y<=ground(tip.x,tip.z)+.012&&safe();
            if(ready||contact){
                // Поверхность замеряется один раз в начале реза, даже при обвале.
                depth=clamp(pose.height+ground(tip.x,tip.z)-tip.y-.49,-2.2,2.25);
                setPhase('lower');
            }
            break;
        }
        case 'lower':
            digging=true;
            if(move({height:depth},dt*speed)||full())setPhase('rake');
            break;
        case 'rake':
            digging=true;
            if(full()||move({reach:Math.max(1.3,source.reach-1.03),curl:1},dt*speed))setPhase('lift');
            break;
        case 'lift':
            if(move({height:1.64,curl:load()?1:.18,reach:Math.max(2.15,source.reach-.34)},dt)){
                setPhase();flush();if(!load())warn('Нет грунта · смени вылет или место');
            }
            break;
        case 'raise':
            if(move({height:destination.height,curl:1,reach:destination.reach},dt))setPhase('swing');
            break;
        case 'swing':
            if(move({yaw:destination.yaw},dt))setPhase('dump');
            break;
        case 'dump':
            release=move({curl:0},dt*.82);
            break;
        case 'return':
            if(move({yaw:source.yaw,reach:source.reach,curl:.18},dt))setPhase('ready');
            break;
        case 'ready':
            if(move({height:1.1},dt))setPhase();
            break;
        default:
            if(!manual)return;
            pose.yaw=clamp(pose.yaw+swing*dt*1.03,-1.35,1.35);
            pose.reach=clamp(pose.reach+extend*dt*1.15*speed,1.3,3.15);
            pose.height=clamp(pose.height+lift*dt*1.45*speed,-2.2,2.25);
            pose.curl=clamp(pose.curl+curl*dt*1.25,0,1);
            digging=lift<0||extend<0||curl>0;
            release=curl<0&&pose.curl===0&&load()>0;
        }
        render();
        let bin=under();
        const surface=bin?bin.cargo.height(tip)+.08:ground(tip.x,tip.z);
        const allowed=digging&&!full()&&!bin&&safe();
        if(phase==='lower'&&allowed&&tip.y<=surface-.23)setPhase('rake');
        const floor=surface-(allowed?.25:0);
        if(tip.y<floor-.002&&pose.height<2.25){
            pose.height=Math.min(2.25,pose.height+floor-tip.y);
            render();
        }
        resistance=0;
        if(release){deposit();return;}
        if(!allowed||tip.y>surface+.01){
            if(digging&&phase==='lower'&&tip.y<surface+.035&&!allowed)setPhase('lift');
            return;
        }
        const travel=Math.min(last.distanceTo(tip),dt*2);
        if(travel<1e-6)return;
        const r=earth.backhoeCut({x:tip.x,z:tip.z,edge:tip.y,width,
            yaw:state.jcb.yaw+Math.PI-pose.yaw,travel,capacity,carry:load(),density:density()});
        resistance=r.resistance||0;
        if(r.cut>0){state.jcb.bucket=r.carry;state.jcb.bucketDensity=r.density??1440;dirty=true;}
        if(r.blocked&&phase)setPhase('lift');
    }
    function update(dt,input={}){
        if(!active)return;
        warnTime-=dt;fall(dt);
        const n=Math.ceil(dt*60);
        for(let i=0;i<n;i++){
            const before=phase;
            tick(dt/n,input);
            if(phase&&phase===before&&(stroke+=dt/n)>4.8){
                // Не менять рельеф бесконечно, если до заданной отметки не достать.
                if(phase==='lower'||phase==='rake')setPhase('lift');
                else{setPhase();warn('Смени положение стрелы');autoDump=false;}
            }
        }
        if(dirty&&(timer+=dt)>.24)flush();
        if(!phase||pose.fill!==load()/capacity)render();
        guide();
    }
    const labels={opening:'Ставим опоры',prepare:'Подготовка',lower:'Опускаем стрелу',rake:'Набираем грунт',
        lift:'Поднимаем ковш',raise:'Подъём к кузову',swing:'Поворот к кузову',dump:'Выгрузка',return:'Обратный поворот',ready:'Готовимся к копке'};
    function status(){
        if(warnTime>0)return warning;
        if(phase)return labels[phase];
        const bin=under();
        if(bin)return bin.name+' · '+Math.round(bin.cargo.volume*1000)+' л';
        const q=earth.quarryAt(tip.x,tip.z);
        return q.allowed?q.material+' · '+q.depth.toFixed(2).replace('.',',')+' м':'Копать здесь нельзя';
    }
    return {open,close,action,update,flush,status,tip,locate,capacity,warn,get active(){return active;},
        get notice(){return warnTime>0?warning:'';},get phase(){return phase;},get carry(){return load();},get pose(){return {...pose};}};
}
