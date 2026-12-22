'use strict';
// Живая больница: пациенты ждут на диванах и лежат на кушетке, врач по очереди
// их осматривает, вылеченные уходят, приходят новые. Всё в метрах комнаты
// (как clinic-room.js), поэтому повёрнутое здание ничего не ломает.
// Чистая логика (clinicRounds) проверяется тестом tests/clinic-life.test.js,
// модели и значки рисует createClinicPatients. Модели и движения — те же
// жители игры (actors.js, клипы CMU), своих новых моделей нет.

const clinicLifeTune={walk:1.05,kid:.85,exam:4.2,bedExam:4.6,happy:1.8,rest:[5,9],away:[7,13],first:3};
// Значки болезней над головой: дети понимают без слов.
const clinicIlls=['🤒','🤧','🤕','😷'];

function clinicRounds(c,rand=Math.random,{absent=[]}={}){
    const T=clinicLifeTune,{Z}=c.room;
    const span=([a,b])=>a+(b-a)*rand();
    const door={x:0,z:Z+1.15},hall={x:0,z:Z-1.55};
    const bed={x:c.couch.x,z:c.couch.z};
    // Врач встаёт у края кушетки, лицом к груди лежащего.
    const bedside={x:c.couch.x+c.couch.w/2+.4,z:c.couch.z-.15};
    const bedStand={x:bedside.x+.15,z:bedside.z+.75};
    const home={x:c.doctor.x,z:c.doctor.z};
    let ill=0;
    const nextIll=()=>clinicIlls[ill++%clinicIlls.length];
    function patient(id,kind,seat){
        const spot=kind==='bed'?bed:c.seats[seat];
        return {id,kind,seat,x:spot.x,z:spot.z,yaw:kind==='bed'?Math.PI:0,state:kind==='bed'?'lie':'sit',
            path:[],timer:0,icon:nextIll(),helped:false,progress:null,speed:id===1?T.kid:T.walk};
    }
    const patients=[patient(0,'seat',0),patient(1,'seat',1),patient(2,'bed')];
    // Кого нет (не загрузился, на планшете): не ходит и не лечится.
    for(const id of absent)patients[id].state='off';
    const doctor={x:home.x,z:home.z,yaw:0,state:'desk',timer:T.first,path:[],progress:null,
        face:{...c.exam},patient:null,walking:false,speed:T.walk};
    const order=[0,2,1,2];let turn=0;
    const front=p=>({x:c.seats[p.seat].x,z:c.seats[p.seat].z-.75});
    function go(a,points){a.path=points.map(p=>({x:p.x,z:p.z}));}
    // Шагает по ломаной. true, когда дошёл до конца.
    function walk(a,dt){
        let left=a.speed*dt;
        while(a.path.length&&left>0){
            const q=a.path[0],dx=q.x-a.x,dz=q.z-a.z,d=Math.hypot(dx,dz);
            if(d>1e-4)a.yaw=Math.atan2(-dx,-dz);
            if(d<=left){a.x=q.x;a.z=q.z;a.path.shift();left-=d;}
            else{a.x+=dx/d*left;a.z+=dz/d*left;left=0;}
        }
        a.walking=a.path.length>0;
        return !a.walking;
    }
    const faceTo=(a,q)=>{a.yaw=Math.atan2(a.x-q.x,a.z-q.z);};
    function leave(p){
        p.state='leave';p.progress=null;
        go(p,p.kind==='bed'?[bedStand,hall,door]:[hall,door]);
    }
    function step(dt,{hold=false}={}){
        const d=doctor;
        // Игрок у врача: очередь ждёт, начатый осмотр пациента заканчивается.
        if(hold){
            for(const p of patients)if(p.state==='toExam'||p.state==='wait'||p.state==='exam'){
                p.state='enter';p.progress=null;
                go(p,[front(p),c.seats[p.seat]]);
            }
            if(d.state==='exam'){d.state='desk';d.progress=null;d.patient=null;d.timer=span(T.rest);}
        }
        for(const p of patients){
            if(p.state==='toExam'&&walk(p,dt)){
                p.state='wait';faceTo(p,home);
            }else if(p.state==='happy'&&(p.timer-=dt)<=0)leave(p);
            else if(p.state==='leave'&&walk(p,dt)){
                p.state='gone';p.timer=span(T.away);
            }else if(p.state==='gone'&&(p.timer-=dt)<=0){
                p.state='enter';p.icon=nextIll();p.helped=false;
                p.x=door.x;p.z=door.z;
                go(p,p.kind==='bed'?[hall,bedStand]:[hall,front(p),c.seats[p.seat]]);
            }else if(p.state==='enter'&&walk(p,dt)){
                const spot=p.kind==='bed'?bed:c.seats[p.seat];
                p.x=spot.x;p.z=spot.z;p.yaw=p.kind==='bed'?Math.PI:0;
                p.state=p.kind==='bed'?'lie':'sit';
            }
        }
        if(d.state==='desk'){
            d.walking=false;
            const waiting=patients.find(p=>p.state==='wait');
            if(waiting&&!hold){
                d.state='exam';d.patient=waiting;d.progress=0;waiting.state='exam';
            }else if(!hold&&!patients.some(p=>p.state==='toExam')&&(d.timer-=dt)<=0){
                // Следующий по кругу, если он на месте.
                for(let k=0;k<order.length;k++){
                    const p=patients[order[turn++%order.length]];
                    if(p.state==='sit'){p.state='toExam';go(p,[front(p),c.exam]);break;}
                    if(p.state==='lie'){d.state='toBed';d.patient=p;go(d,[bedside]);break;}
                }
                d.timer=span(T.rest);
            }
            d.face={...c.exam};
        }else if(d.state==='exam'){
            const p=d.patient;
            d.progress=Math.min(1,d.progress+dt/T.exam);p.progress=d.progress;
            d.face={x:p.x,z:p.z};
            if(d.progress>=1){
                p.state='happy';p.timer=T.happy;p.icon='😊';p.progress=null;
                d.state='desk';d.progress=null;d.patient=null;d.timer=span(T.rest);
            }
        }else if(d.state==='toBed'){
            if(walk(d,dt)){d.state='bedExam';d.progress=0;}
        }else if(d.state==='bedExam'){
            const p=d.patient;
            d.progress=Math.min(1,d.progress+dt/T.bedExam);p.progress=d.progress;
            d.face={x:bed.x,z:bedside.z};
            if(d.progress>=1){
                p.progress=null;p.icon='😊';p.state='happy';p.timer=T.happy;
                p.x=bedStand.x;p.z=bedStand.z;faceTo(p,bedside);
                d.state='back';d.progress=null;d.patient=null;go(d,[home]);
            }
        }else if(d.state==='back'){
            if(walk(d,dt)){d.state='desk';d.timer=span(T.rest);}
        }
        if(!d.walking&&d.state!=='toBed'&&d.state!=='back')faceTo(d,d.face);
        return {doctor:d,patients};
    }
    // Игрок помог пациенту (дал воды): сердечко вместо болезни.
    function help(id){
        const p=patients[id];
        if(!p||p.helped||!['sit','lie','wait'].includes(p.state))return false;
        p.helped=true;p.icon='❤️';
        return true;
    }
    return {step,help,doctor,patients,bed,bedside};
}

// Пациенты в 3D. Модели загружаются, только когда игрок в больнице или
// смотрит в её окна (как сотрудники в city-venues.js).
function createClinicPatients(THREE,{inside,plan,details,mobile=false}){
    const c=plan.clinic;
    // Не повторять лицо героя игрока. Врач — mark, регистратор — ilya.
    const hero=typeof ResidentChoice!=='undefined'?ResidentChoice.selected:null;
    const adults=['lina','resident','ilya'].filter(m=>m!==hero);
    // На планшете хватит двух: каждый житель — свой атлас 2048².
    const kid=!mobile&&hero!=='elina';
    const rounds=clinicRounds(c,Math.random,{absent:kid?[]:[1]});
    globalThis.clinicRoundsLive=rounds;   // для проверки
    const people=[],icons=new Map();
    const tmp=new THREE.Vector3(),top=new THREE.Vector3(),bottom=new THREE.Vector3(),eye=new THREE.Vector3();
    let disposed=false;
    const seatY=.47,bedTop=(c.couch.top??.895);
    function icon(text){
        if(icons.has(text))return icons.get(text);
        const canvas=document.createElement('canvas');canvas.width=canvas.height=128;
        const g=canvas.getContext('2d');
        g.fillStyle='rgba(255,255,255,.92)';g.beginPath();g.arc(64,60,54,0,Math.PI*2);g.fill();
        g.beginPath();g.moveTo(50,108);g.lineTo(64,126);g.lineTo(78,108);g.fill();
        g.font='72px system-ui,"Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif';
        g.textAlign='center';g.textBaseline='middle';g.fillText(text,64,64);
        const map=new THREE.CanvasTexture(canvas);map.colorSpace=THREE.SRGBColorSpace;
        const material=new THREE.SpriteMaterial({map,depthWrite:false,transparent:true});
        icons.set(text,material);
        return material;
    }
    function release(body){
        body.removeFromParent();
        body.traverse(m=>{
            if(!m.isMesh)return;
            m.geometry.dispose();
            for(const material of [].concat(m.material)){
                for(const v of Object.values(material))if(v?.isTexture)v.dispose();
                material.dispose();
            }
        });
    }
    async function load(i,model,height){
        let actor;
        try{
            actor=await loadForestActor('resident',height,model,null,{savedFace:false,portraitKey:'patient-'+i});
            if(disposed){release(actor.body);return;}
            actor.body.name='clinic-patient-'+i;
            actor.body.traverse(m=>{if(m.isSkinnedMesh&&!m.material.transparent)m.castShadow=m.receiveShadow=true;});
            const bubble=new THREE.Sprite(icon(rounds.patients[i].icon));
            bubble.scale.setScalar(.36);bubble.renderOrder=3;
            // Значок не мишень: птицы и камера бросают лучи без камеры спрайта.
            bubble.raycast=()=>{};
            inside.add(actor.body,bubble);
            people[i]={actor,bubble,shown:null};
        }catch(error){
            if(actor)release(actor.body);
            rounds.patients[i].state='off';
            if(!disposed)console.warn('Не удалось загрузить пациента больницы',error);
        }
    }
    if(typeof loadForestActor==='function'){
        load(0,adults[0],1.68);load(2,adults[1],1.74);
        if(kid)load(1,'elina',1.2);
    }
    function update(dt,{hold=false,player=null}={}){
        const state=rounds.step(dt,{hold});
        if(player)inside.localToWorld(eye.set(player.x,1.5,player.z));
        for(const p of state.patients){
            const slot=people[p.id];
            if(!slot)continue;
            const {actor,bubble}=slot,{body}=actor;
            const visible=p.state!=='gone';
            body.visible=bubble.visible=visible;
            if(!visible)continue;
            body.rotation.order='YXZ';
            const lying=p.state==='lie';
            const sitting=p.state==='sit';
            body.rotation.x=lying?Math.PI/2:0;
            const turn=p.yaw-body.rotation.y;
            body.rotation.y+=lying||sitting?Math.atan2(Math.sin(turn),Math.cos(turn)):
                Math.atan2(Math.sin(turn),Math.cos(turn))*(-Math.expm1(-dt*8));
            body.position.set(p.x,0,p.z);
            const moving=p.state==='toExam'||p.state==='leave'||p.state==='enter';
            if(moving)actor.play('walk',24*p.speed/1.4,dt);
            else if(sitting){
                actor.play(p.helped?'sit_drink':p.id===1?'sit_phone':'sit_sad',24,dt);
                body.updateMatrixWorld(true);
                const thigh=actor.joints.thighl;
                if(thigh){thigh.getWorldPosition(tmp);inside.worldToLocal(tmp);body.position.y=seatY+.13-tmp.y;}
            }else if(lying){
                // Ноги к изножью, голова на подушке (подушка у -z, clinic-room.js cart).
                actor.play('idle',24,dt);
                body.position.set(p.x,bedTop+.06,c.couch.z-.72+actor.height-.12);
            }else{
                if(p.state==='happy'&&slot.shown!=='happy')actor.gesture(p.kind==='bed'?'stretch':'happy');
                actor.play(p.state==='exam'||p.state==='wait'?'idle':'idle',24,dt);
            }
            globalThis.updateActionPhone?.(actor,sitting&&!p.helped&&p.id===1,dt);
            if(p.state==='happy'&&slot.shown!=='happy')actor.react?.('smile');
            if(p.helped&&slot.shown!=='helped'&&p.state!=='happy')actor.react?.('smile');
            slot.shown=p.state==='happy'?'happy':p.helped?'helped':p.state;
            actor.life?.lookAt(player&&!lying&&Math.hypot(player.x-p.x,player.z-p.z)<3.2?eye:null);
            const material=icon(p.icon);
            if(bubble.material!==material)bubble.material=material;
            // Значок над головой (у лежащего — над грудью).
            actor.joints.head.getWorldPosition(tmp);inside.worldToLocal(tmp);
            bubble.position.set(tmp.x,tmp.y+(lying?.45:.42),tmp.z);
        }
        return state.doctor;
    }
    function pick(caster,limit=Infinity){
        if(!inside.visible)return;
        const ray=caster.ray;
        let hit;
        for(const p of rounds.patients){
            const slot=people[p.id];
            if(!slot||!slot.actor.body.visible||p.helped||!['sit','lie','wait'].includes(p.state))continue;
            const r=p.state==='lie'?.42:.32;
            slot.actor.body.getWorldPosition(bottom);
            slot.actor.joints.head.getWorldPosition(top);
            if(p.state!=='lie')bottom.y+=r;
            const d2=ray.distanceSqToSegment(bottom,top,eye);
            if(d2>r*r)continue;
            const distance=Math.max(0,eye.distanceTo(ray.origin)-Math.sqrt(r*r-d2));
            if(distance<limit){limit=distance;hit={distance,station:'patient',patient:p.id};}
        }
        return hit;
    }
    // Куда встать, чтобы дать пациенту воды (в метрах комнаты).
    function spot(id){
        const p=rounds.patients[id];
        if(p.state==='lie')return {x:rounds.bedside.x,z:rounds.bed.z+.55,face:{x:rounds.bed.x,z:rounds.bed.z}};
        if(p.state==='sit')return {x:p.x,z:p.z-.85,face:{x:p.x,z:p.z}};
        return {x:p.x,z:p.z-.8,face:{x:p.x,z:p.z}};
    }
    function dispose(){
        disposed=true;
        for(const slot of people)if(slot)release(slot.actor.body),slot.bubble.removeFromParent();
        for(const m of icons.values()){m.map.dispose();m.dispose();}
        people.length=0;icons.clear();
    }
    return {update,pick,spot,help:id=>rounds.help(id),valid:id=>{
        const p=rounds.patients[id];return !!people[id]&&!p.helped&&['sit','lie','wait'].includes(p.state);
    },rounds,dispose};
}
