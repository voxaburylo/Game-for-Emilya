'use strict';
// Жизнь на автодроме, пока игрок не в заезде (20.12.2026):
//  - гонщики катаются кругами по кольцу, грунтовке и крутят дрифт на площадке;
//    перед игроком (пешком или на машине) притормаживают; рядом с гонщиком — значок 🏁:
//    нажал — заезд с соперниками (race-track.js begin(id,'npc'));
//  - бокс у въезда: навес, два подъёмника, инструменты Poly Haven. Механик чинит машину
//    на подъёмнике, подходит к машине игрока, когда её чинят во втором боксе
//    (второй бокс — общий гараж: garage.js видит globalThis.publicGarageItems);
//  - зрители у старта машут проезжающим машинам.
// Без THREE (для тестов): raceLifeDriver, raceLifePit, raceLifeAhead.
// Поездка гонщика — по центр-линии трассы (racePoint из race-events.js), без физики,
// как у соперников в заезде: дёшево и ровно на телефоне.

// Бокс у въезда на автодром (с юга, от «Дальних лугов»). Открытой стороной к кольцу.
const raceLifePit={x:226,z:-166,yaw:Math.PI/2,w:13,d:8,h:3.4};
// Точка бокса в мировых координатах: u — вдоль навеса, v — вглубь (0 — открытый край).
function raceLifePitPoint(u,v){
    const c=Math.cos(raceLifePit.yaw),s=Math.sin(raceLifePit.yaw),P=raceLifePit;
    // Ось «вперёд» бокса (к открытой стороне) = (sin yaw, cos yaw).
    const fx=s,fz=c,rx=c,rz=-s,back=P.d/2-v;
    return {x:P.x+rx*u+fx*back,z:P.z+rz*u+fz*back};
}
// Подъёмники: машина въезжает носом из открытой стороны. bay 0 — машина механика, bay 1 — игрока.
const raceLifeBays=[-3.2,3.2].map(u=>({u,...raceLifePitPoint(u,4.2),rot:raceLifePit.yaw+Math.PI/2}));

// Под боксом и у въезда в него не растут деревья, кусты и трава (дополняет raceTrackClear).
function raceLifeClear(x,z,m=0){
    const P=raceLifePit,dx=x-P.x,dz=z-P.z;
    if(Math.abs(dx)>20||Math.abs(dz)>20)return false;
    const c=Math.cos(P.yaw),s=Math.sin(P.yaw),u=dx*c-dz*s,v=dx*s+dz*c;
    return Math.abs(u)<P.w/2+2+m&&v>-P.d/2-2-m&&v<P.d/2+9+m;
}
if(typeof raceTrackClear==='function'){
    const raceTrackOnly=raceTrackClear;
    // eslint-disable-next-line no-global-assign
    raceTrackClear=(x,z,m=0)=>raceTrackOnly(x,z,m)||raceLifeClear(x,z,m);
}
// Есть ли кто-то впереди на полосе: возвращает расстояние или Infinity.
function raceLifeAhead(pose,yaw,others,range=14,width=2.6){
    const fx=Math.sin(yaw),fz=Math.cos(yaw);let best=Infinity;
    for(const o of others){
        if(!o)continue;
        const dx=o.x-pose.x,dz=o.z-pose.z,ahead=dx*fx+dz*fz,side=Math.abs(-dx*fz+dz*fx);
        if(ahead>0&&ahead<range&&side<width)best=Math.min(best,ahead);
    }
    return best;
}

// Гонщик на тренировке: едет бесконечно, скорость от изгиба впереди, тормозит перед людьми.
function raceLifeDriver(t,{lane=0,pace=1,start=0,pad=false}={}){
    const d={t,s:start,v:0,steer:0,angle:0,lane,pace,pad,time:0,laps:0,wait:0};
    const radius=pad?t.r-5.5:0;
    d.pose=()=>{
        if(pad){
            const a=d.s/radius;
            return {x:t.x-radius*Math.cos(a),z:t.z+radius*Math.sin(a),yaw:a+d.angle};
        }
        const p=racePoint(t,d.s,d.lane+.45*Math.sin(d.s*.05+d.pace*7));
        p.yaw+=d.angle;return p;
    };
    d.step=(dt,others=[])=>{
        d.time+=dt;
        let bend=1,top;
        if(pad){top=7.6*d.pace;bend=1;}
        else{
            const a=racePoint(t,d.s),b=racePoint(t,d.s+12);
            bend=Math.sin(b.yaw-a.yaw);
            top=(t.kind==='dirt'?10:13.5)*d.pace*(1-.45*Math.abs(bend));
        }
        // Кто-то на дороге впереди — тормозим до нуля метров за 5 м до него.
        const p=d.pose(),gap=raceLifeAhead(p,p.yaw-d.angle,others);
        if(gap<Infinity)top=Math.min(top,Math.max(0,(gap-5)*1.1));
        if(d.wait>0){d.wait-=dt;top=0;}
        d.v+=Math.max(-8*dt,Math.min(3.6*dt,top-d.v));
        const before=d.s;
        d.s+=dt*Math.max(0,d.v);
        if(!pad&&Math.floor(d.s/t.length)>Math.floor(before/t.length))d.laps++;
        d.steer=pad?.42:.48*bend;
        const slip=pad?.55+.12*Math.sin(d.time*1.3):0;
        d.angle+=(slip-d.angle)*Math.min(1,dt*4);
        return d;
    };
    return d;
}

function createRaceLife(T,scene,{ground,autos,raceTrack,camera,mobile,shadow,prepare,collision}){
    if(!raceTrack||typeof racePoint!=='function')return {update(){}};
    const tracks=raceTrack.tracks,root=new T.Group();root.name='race-life';root.visible=false;scene.add(root);
    const loader=T.GLTFLoader?new T.GLTFLoader():null;
    const glb=new Map();
    function model(path){
        if(!glb.has(path))glb.set(path,T.GLTFLoader?.shared?T.GLTFLoader.shared(path).then(g=>g.scene.clone(true)):
            new Promise((ok,fail)=>loader?loader.load(path,g=>ok(g.scene),undefined,fail):fail(new Error('нет GLTFLoader'))));
        return glb.get(path);
    }
    function shadows(o){o.traverse(m=>{if(m.isMesh){m.castShadow=true;m.receiveShadow=true;}});return o;}

    // ---------- гонщики ----------
    const crew=[
        {track:'ring',model:'hatchback',hw:1.025,hd:1.915,lane:-1.2,pace:.96,start:40,tune:{paint:0x255dd2,num:7,wing:true,race:1,rim:2}},
        {track:'dirt',model:'niva',hw:.86,hd:1.86,lane:.6,pace:.9,start:120,tune:{paint:0x5a6b3a,tyre:2,lift:1,bull:true,rack:true}},
        {track:'drift',model:'hatchback',hw:1.025,hd:1.915,pad:true,pace:1,start:0,tune:{paint:0xf9ae1b,num:3,race:2,wing:true}},
        {track:'ring',model:'Hybrid',hw:.972,hd:2.23,lane:1.1,pace:.88,start:200,tune:{paint:0xb3262b,num:21,race:1}}
    ].slice(0,mobile?2:4);
    const drivers=crew.map(c=>({...c,brain:raceLifeDriver(tracks[c.track],{lane:c.lane||0,pace:c.pace,start:c.start,pad:c.pad}),car:null,loading:false}));
    function loadCar(d){
        if(d.car||d.loading)return;d.loading=true;
        model('city/cars/'+d.model+'.glb').then(src=>{
            const c={mesh:shadows(src.clone(true)),model:d.model,hw:d.hw,hd:d.hd,netTune:{...d.tune}};
            try{globalThis.carGarage?.dress?.(c);}catch(e){console.warn('race-life dress',e);}
            if(typeof carRig==='function')c.rig=carRig(T,c);
            c.mesh.name='race-life-'+d.track;root.add(c.mesh);d.car=c;
        }).catch(e=>{console.warn('race-life car',e);setTimeout(()=>{d.loading=false;},30000);});
    }
    function place(c,p,b){
        const flip=typeof carSpec==='function'&&carSpec(c).flip?Math.PI:0,yaw=p.yaw;
        const x=Math.sin(yaw),z=Math.cos(yaw),L=c.hd*.64,W=c.hw*.74;
        const front=ground(p.x+x*L,p.z+z*L),back=ground(p.x-x*L,p.z-z*L);
        const left=ground(p.x-z*W,p.z+x*W),right=ground(p.x+z*W,p.z-x*W);
        c.mesh.position.set(p.x,(front+back+left+right)*.25+.04,p.z);
        c.mesh.rotation.set(Math.atan2(back-front,2*L),yaw+flip,Math.atan2(right-left,2*W)+b.steer*.05,'YXZ');
        for(const w of c.rig?.wheels||[])w.pivot.rotation.set(b.s/(w.radius||.31),w.front?b.steer-b.angle:0,0,'YXZ');
        c.x=p.x;c.z=p.z;c.rot=yaw;
    }

    // ---------- бокс ----------
    const pit={built:false,lifts:[],car:null,raise:0};
    const items=globalThis.publicGarageItems||(globalThis.publicGarageItems=[]);
    function texture(path,repeat){
        const tex=new T.TextureLoader().load(path);
        tex.wrapS=tex.wrapT=T.RepeatWrapping;tex.repeat.set(repeat[0],repeat[1]);
        if('colorSpace' in tex&&!path.includes('_nor'))tex.colorSpace=T.SRGBColorSpace;
        return tex;
    }
    function buildPit(){
        if(pit.built)return;pit.built=true;
        const P=raceLifePit,g=new T.Group();g.name='race-pit';
        // Пол: бетонная плита чуть выше самой высокой точки под ней.
        let top=-Infinity;
        for(const u of [-P.w/2,0,P.w/2])for(const v of [-1,P.d/2,P.d+1]){const q=raceLifePitPoint(u,v);top=Math.max(top,ground(q.x,q.z));}
        pit.floor=top+.08;
        g.position.set(P.x,0,P.z);g.rotation.y=P.yaw;
        const concrete=new T.MeshStandardMaterial({map:texture('race/pad.webp',[3,2]),normalMap:texture('race/pad-nor.webp',[3,2]),roughness:.92,color:0xd8d6d0});
        const slab=new T.Mesh(new T.BoxGeometry(P.w+1,.5,P.d+2),concrete);
        slab.position.set(0,pit.floor-.25,-.5);slab.receiveShadow=true;g.add(slab);
        // Навес: стальные стойки, балки и профнастил (Poly Haven box_profile_metal_sheet).
        const steel=new T.MeshStandardMaterial({color:0x6f7579,metalness:.7,roughness:.45});
        const sheet=new T.MeshStandardMaterial({map:texture('roof/corrugated_iron_diff.jpg',[4,2]),
            normalMap:texture('roof/corrugated_iron_nor_gl.jpg',[4,2]),roughnessMap:texture('roof/corrugated_iron_rough.jpg',[4,2]),
            metalness:.5,color:0xdfe4e6,side:T.DoubleSide});
        const add=(geo,mat,x,y,z)=>{const m=new T.Mesh(geo,mat);m.position.set(x,y,z);m.castShadow=m.receiveShadow=true;g.add(m);return m;};
        const y0=pit.floor,H=P.h;
        for(const sx of [-1,0,1])for(const sz of [-1,1])add(new T.BoxGeometry(.16,H,.16),steel,sx*(P.w/2-.1),y0+H/2,sz*(P.d/2-.1));
        for(const sz of [-1,1])add(new T.BoxGeometry(P.w,.18,.14),steel,0,y0+H,sz*(P.d/2-.1));
        const roof=add(new T.BoxGeometry(P.w+.8,.05,P.d+1.2),sheet,0,y0+H+.25,0);roof.rotation.x=-.06;
        // Задняя и боковые стены из того же профнастила (рисунок вертикальный).
        const wall=sheet.clone();wall.map=sheet.map.clone();wall.map.repeat.set(5,1.4);wall.map.needsUpdate=true;
        add(new T.BoxGeometry(P.w,H,.06),wall,0,y0+H/2,-P.d/2);
        for(const sx of [-1,1])add(new T.BoxGeometry(.06,H,P.d),wall,sx*P.w/2,y0+H/2,0);
        // Жёлто-чёрная полоса по краю пола (как в автосервисе).
        const stripe=new T.MeshStandardMaterial({color:0xe0b324,roughness:.6});
        add(new T.BoxGeometry(P.w,.012,.18),stripe,0,y0+.006,P.d/2-.2);
        root.add(g);pit.group=g;
        // Столкновения: стены и стойки.
        const solids=[];
        const box=(u,v,hw,hd)=>{const q=raceLifePitPoint(u,v);solids.push({x:q.x,z:q.z,hw,hd,rot:P.yaw,tag:'race-pit'});};
        box(0,0,P.w/2,.12);for(const s of [-1,1])box(s*P.w/2,P.d/2,.12,P.d/2);
        for(const sx of [-1,0,1])for(const v of [.1,P.d-.1])box(sx*(P.w/2-.1),v,.12,.12);
        // Подъёмники (furnitureBuilds.car_lift из garage.js).
        for(const [i,b] of raceLifeBays.entries()){
            const lift=globalThis.furnitureBuilds?.car_lift?.(T,{});
            if(!lift)continue;
            shadows(lift);lift.position.set(b.x,y0,b.z);lift.rotation.y=b.rot-Math.PI/2;root.add(lift);
            const item={id:'car_lift',x:b.x,z:b.z,rot:b.rot-Math.PI/2,obj:lift,public:'race-pit',bay:i};
            pit.lifts.push(item);items.push(item);
            const c=Math.cos(item.rot),s=Math.sin(item.rot);
            for(const side of [-1,1])solids.push({x:b.x+c*side*1.62,z:b.z-s*side*1.62,hw:.2,hd:.22,rot:item.rot,tag:'race-pit'});
        }
        // Инструменты и запчасти Poly Haven (те же, что в гараже игрока).
        const props=[['tool_cart',-.8,1.2,0],['metal_tool_chest',-5.6,.6,0],['tire_pump',.9,1.1,.4],['old_military_compressor',5.6,1,0],
            ['bench_vice_01',2.2,.7,0],['metal_jerrycan',-6,2.8,1.2],['barrel_03',6,6.6,0],['old_tyre',-6,5.6,0],['old_tyre',-6,5.6,.2],['old_tyre',-6.1,4.8,.6],
            ['hanging_industrial_lamp',-3.2,4,0],['hanging_industrial_lamp',3.2,4,0]];
        for(const [id,u,v,turn] of props){
            const q=raceLifePitPoint(u,v);
            model('furniture/'+id+'/'+id+'.glb').then(src=>{
                const o=shadows(src.clone(true)),bb=new T.Box3().setFromObject(o);
                const hang=id.startsWith('hanging');
                o.position.set(q.x,hang?y0+H-(bb.max.y):y0-bb.min.y+(id==='old_tyre'?props.filter(p=>p[0]==='old_tyre'&&p[1]===u&&p[2]===v).findIndex(p=>p[3]===turn)*(bb.max.y-bb.min.y):0),q.z);
                o.rotation.y=P.yaw+turn;root.add(o);
                if(!hang&&id!=='old_tyre'){const item={id,x:q.x,z:q.z,rot:P.yaw,obj:o,public:'race-pit'};items.push(item);}
            }).catch(e=>console.warn('race-life prop',id,e));
        }
        pit.solids=solids;
        collision?.add?.((x0,z0,x1,z1,out)=>{
            for(const s of solids)if(s.x>x0-3&&s.x<x1+3&&s.z>z0-3&&s.z<z1+3)out.push(s);
            const c=pit.car;if(c?.mesh)out.push(c.solid);
        });
        // Машина механика на подъёмнике 0: внедорожник Gazebo (suv), открытый капот не нужен.
        model('city/cars/suv.glb').then(src=>{
            const b=raceLifeBays[0],c={mesh:shadows(src.clone(true)),model:'suv',hw:1.12,hd:2.16,netTune:{paint:0x2e4f6e}};
            try{globalThis.carGarage?.dress?.(c);}catch{}
            if(typeof carRig==='function')c.rig=carRig(T,c);
            const flip=typeof carSpec==='function'&&carSpec(c).flip?Math.PI:0;
            c.mesh.position.set(b.x,y0,b.z);c.mesh.rotation.y=b.rot+flip;root.add(c.mesh);
            c.solid={x:b.x,z:b.z,hw:c.hw,hd:c.hd,rot:b.rot,tag:'race-pit'};
            pit.car=c;
        }).catch(e=>console.warn('race-life suv',e));
    }

    // ---------- люди: механик, гонщик в боксе, зрители ----------
    const looks=typeof PersonLook!=='undefined'?PersonLook.presets:[];
    const lookOf=(i,tweak)=>looks[i]?{...structuredClone(looks[i]),...tweak}:null;
    const ring=tracks.ring,startLine=ring.gateList?.[0];
    const fans=[];
    if(startLine){
        // Зрители за отбойником у старта, лицом к трассе.
        for(const [k,f] of [[-1,.0],[1,.03]].slice(0,mobile?1:2).entries()){
            const p=racePoint(ring,startLine.s+f*ring.length+6+k*4,(ring.half+5.5)*(k%2?1:1));
            fans.push({x:p.x,z:p.z,yaw:p.yaw+Math.PI/2,look:k?6:0,tweak:{name:k?'Ніка':'Катя',cloth:k?'#c0392b':'#2a6fb0'}});
        }
    }
    const people=[
        {role:'mechanic',look:7,tweak:{name:'Механік',hairColor:'#2b211a',cloth:'#2f4f7e'},...raceLifePitPoint(-3.2,2.3),yaw:raceLifePit.yaw+Math.PI},
        ...(mobile?[]:[{role:'racer',look:3,tweak:{name:'Гонщик',hairColor:'#1b140f'},...raceLifePitPoint(1,5.2),yaw:raceLifePit.yaw-.4}]),
        ...fans.map(f=>({role:'fan',...f}))
    ];
    for(const m of people)Object.assign(m,{actor:null,loading:false,anim:'idle',phase:0,task:0,timer:0,goal:null,cheer:0});
    function loadPerson(m){
        if(m.actor||m.loading||typeof loadForestActor!=='function')return;
        const look=lookOf(m.look,m.tweak);if(!look)return;
        m.loading=true;
        loadForestActor('resident',PersonLook.BASES[look.base],look.base,look,{savedFace:false}).then(actor=>{
            const body=actor.body;body.name='race-life-'+m.role;body.visible=false;scene.add(body);
            m.unshadow=shadow?.(body);
            return Promise.resolve(prepare?.(body)).then(()=>{m.actor=actor;body.visible=true;});
        }).catch(e=>{console.warn('race-life person',e);setTimeout(()=>{m.loading=false;},60000);});
    }
    // Механик: по кругу капот → поднять машину → под машиной → шина → опустить.
    const mechanicPlan=[
        {at:[-3.2,2.3],anim:'cook',time:11,lift:0},
        {at:[-1.2,4.2],anim:'computer',time:3,lift:1},
        {at:[-3.2,4.6],anim:'wash',time:12,lift:1},
        {at:[-5.4,5.4],anim:'pick',time:2.6,lift:1},
        {at:[-2,4.9],anim:'dig',time:6,lift:1},
        {at:[-1.2,4.2],anim:'computer',time:3,lift:0}
    ];
    const walkSpeed=1.25;
    function steer(m,goal,dt){
        const dx=goal.x-m.x,dz=goal.z-m.z,d=Math.hypot(dx,dz);
        if(d<.08)return true;
        const step=Math.min(d,walkSpeed*dt);m.x+=dx/d*step;m.z+=dz/d*step;
        const want=Math.atan2(dx,dz);m.yaw+=Math.atan2(Math.sin(want-m.yaw),Math.cos(want-m.yaw))*Math.min(1,dt*8);
        m.anim='walk';return false;
    }
    function face(m,x,z,dt){const want=Math.atan2(x-m.x,z-m.z);m.yaw+=Math.atan2(Math.sin(want-m.yaw),Math.cos(want-m.yaw))*Math.min(1,dt*5);}
    function think(m,dt,me){
        if(m.role==='mechanic'){
            // Машину игрока чинят во втором боксе (garage.js поднимает её) — механик идёт к ней.
            const helping=me?.raised>.05&&pit.lifts[1]&&Math.hypot(me.x-raceLifeBays[1].x,me.z-raceLifeBays[1].z)<2.5;
            if(helping){
                const q=raceLifePitPoint(3.2,2.4);
                if(steer(m,q,dt)){m.anim='wash';face(m,raceLifeBays[1].x,raceLifeBays[1].z,dt);}
                return;
            }
            const job=mechanicPlan[m.task%mechanicPlan.length],q=raceLifePitPoint(job.at[0],job.at[1]);
            if(!steer(m,q,dt)){return;}
            const b=raceLifeBays[0];face(m,b.x,b.z,dt);
            m.anim=job.anim;m.timer+=dt;pit.want=job.lift;
            if(m.timer>job.time){m.timer=0;m.task++;}
            return;
        }
        if(m.role==='racer'){
            m.timer+=dt;const k=Math.floor(m.timer/9)%3;m.anim=['phone','drink','idle'][k];return;
        }
        // Зритель: машет, когда рядом проносится машина.
        let near=false;
        for(const d of drivers)if(d.car?.mesh.visible&&Math.hypot(d.car.x-m.x,d.car.z-m.z)<16)near=true;
        if(me&&Math.hypot(me.x-m.x,me.z-m.z)<16&&Math.abs(me.v||0)>3)near=true;
        if(near)m.cheer=2.5;
        m.cheer-=dt;m.anim=m.cheer>0?(m.look===6?'happy':'wave'):'idle';
    }
    function showPerson(m,dt){
        const a=m.actor;if(!a)return;
        const b=a.body;
        b.position.set(m.x,(pit.floor&&m.role!=='fan'?pit.floor:ground(m.x,m.z)),m.z);
        b.rotation.y=m.yaw;
        if(!a.has?.(m.anim))m.anim=m.anim==='walk'?'walk':'idle';
        m.phase+=dt;
        a.play(m.anim,m.anim==='walk'?24*walkSpeed/1.4:24,dt);
    }

    // ---------- значок «Погоняться» над гонщиком ----------
    const dare=document.createElement('button');
    dare.id='race-life-dare';dare.type='button';dare.hidden=true;dare.setAttribute('aria-label','Погонятися');
    dare.innerHTML='<svg viewBox="0 0 48 48" aria-hidden="true"><path d="M12 6v38" stroke="#3b2f25" stroke-width="3.4" stroke-linecap="round"/>'+
        [0,1,2,3].map(r=>[0,1,2,3].map(c=>'<rect x="'+(13.5+c*6.5)+'" y="'+(7+r*5.5)+'" width="6.5" height="5.5" fill="'+((r+c)%2?'#fff':'#1d1d1d')+'"/>').join('')).join('')+'</svg>';
    const css=document.createElement('style');
    css.textContent='#race-life-dare{position:fixed;z-index:89;width:62px;height:62px;margin:-31px 0 0 -31px;border-radius:50%;border:3px solid #fff;background:#e5553b;'+
        'box-shadow:0 5px 14px #0006;padding:0;display:grid;place-items:center;animation:race-life-pulse 1.4s infinite;touch-action:manipulation}'+
        '#race-life-dare svg{width:38px;height:38px}#race-life-dare[hidden]{display:none}@keyframes race-life-pulse{50%{transform:scale(1.1)}}';
    document.head.append(css);document.body.append(dare);
    let dareTrack=null;
    dare.onclick=()=>{if(dareTrack&&!raceTrack.active){dare.hidden=true;raceTrack.begin(dareTrack,'npc');}};
    const v3=new T.Vector3();
    function offer(me,walker){
        let best=null,bd=20;
        if(me&&!raceTrack.active&&!raceTrack.hold)for(const d of drivers){
            if(!d.car?.mesh.visible)continue;
            const dist=Math.hypot(d.car.x-me.x,d.car.z-me.z);if(dist<bd){bd=dist;best=d;}
        }
        if(!best||!camera){if(!dare.hidden)dare.hidden=true;dareTrack=null;return;}
        v3.set(best.car.x,best.car.mesh.position.y+2.3,best.car.z).project(camera);
        if(v3.z>1||Math.abs(v3.x)>.92||Math.abs(v3.y)>.85){dare.hidden=true;return;}
        dare.style.left=((v3.x+1)/2*innerWidth).toFixed(0)+'px';dare.style.top=((1-v3.y)/2*innerHeight).toFixed(0)+'px';
        dareTrack=best.track;dare.hidden=false;
    }

    // ---------- кадр ----------
    const A={x:(raceArea.x0+raceArea.x1)/2,z:(raceArea.z0+raceArea.z1)/2};
    let wasRacing=false;
    function update(dt,walker){
        const me=autos.car||null,p=me||walker;
        if(!p)return;
        const far=Math.hypot(p.x-A.x,p.z-A.z);
        const near=far<230,racing=!!raceTrack.active;
        root.visible=near;
        if(!near){dare.hidden=true;for(const m of people)if(m.actor)m.actor.body.visible=false;return;}
        buildPit();
        dt=Math.min(dt,.1);
        // Во время заезда тренировочные машины уезжают «в бокс» (прячутся): там свои соперники.
        const others=[me?{x:me.x,z:me.z}:null,walker&&!me?{x:walker.x,z:walker.z}:null];
        for(const d of drivers){
            loadCar(d);
            const c=d.car;if(!c)continue;
            if(racing){c.mesh.visible=false;continue;}
            if(wasRacing)d.brain.wait=3;
            d.brain.step(dt,[...others,...drivers.filter(o=>o!==d&&o.track===d.track&&o.car).map(o=>({x:o.car.x,z:o.car.z}))]);
            c.mesh.visible=true;place(c,d.brain.pose(),d.brain);
            const lamps=c.rig?.lamps;if(lamps)for(const l of lamps)if(l.end<0)l.bulb.visible=d.brain.v<2;
        }
        wasRacing=racing;
        // Подъёмник механика плавно поднимает машину.
        const want=(pit.want||0)*1.15;
        pit.raise+=(want-pit.raise)*(1-Math.exp(-1.6*dt));
        const lift0=pit.lifts[0];
        if(lift0){const arms=lift0.obj.getObjectByName('lift-arms');if(arms)arms.position.y=pit.raise;}
        if(pit.car)pit.car.mesh.position.y=pit.floor+pit.raise;
        // Люди: грузим, когда игрок ближе 70 м, прячем дальше 95 м.
        for(const m of people){
            const d=Math.hypot(p.x-m.x,p.z-m.z);
            if(d<70)loadPerson(m);
            if(m.actor)m.actor.body.visible=d<95;
            if(d>95)continue;
            think(m,dt,me);showPerson(m,dt);
        }
        offer(me,walker);
    }
    return {update,drivers,people,pit,get dare(){return dareTrack;}};
}
if(typeof module!=='undefined')module.exports={raceLifeClear,raceLifeDriver,raceLifeAhead,raceLifePit,raceLifePitPoint,raceLifeBays,createRaceLife};
