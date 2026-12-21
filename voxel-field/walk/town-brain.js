'use strict';
// Общий «мозг» расписания для всех жителей мира (20.12.2026).
// Любая часть игры может зарегистрировать место (place) и жителя с делами по часам (role).
// Где житель и что делает, считается только от времени (TownLife.clock: 1 минута города = 1,5 с),
// без таймеров и состояния: дальних никто не двигает каждый кадр, а sample() можно звать когда угодно.
//
//   TownBrain.place('park-bench',{x:64,z:-11,yaw:0})
//   TownBrain.place('street',{x:20.5,z:2.2,loop:[[20.5,2.2],[37,2.2],[51,2.2]],stay:6})   // обход по точкам
//   TownBrain.role('sweeper',{name:'Петрович',look:2,show:true,agenda:[
//       [0,'home','sleep'],[480,'street','sweep'],[720,'park-bench','sit'],[1080,'home','rest']]})
//   TownBrain.sample('sweeper') → {x,z,yaw,walk,run,anim,job,icon,place,indoor,…}
//
// Свои расписания (горожане TownLife с их встречами и собаками) тоже записываются сюда:
//   TownBrain.role('town.3',{name:'Катя',sample:total=>({x,z,yaw,walk,indoor,label,…})})
// — тогда мозг знает обо всех жителях мира (near(), roles()), а считает место сама эта часть.
//
// show:true — житель нарисует town-crowd.js (модель жителя, инструмент в руках, разговор и «Помочь»).
// Без show — рисуйте сами по sample(). Дела — TownBrain.jobs (можно добавить своё: TownBrain.job(id,{…})).
const TownBrain=(()=>{
    const minuteMs=1500,day=1440,walkSpeed=1.35;
    // anim — клип жителя (actors.js clips), prop — что в руках, icon — картинка ../ui/toys/<icon>.webp,
    // help — чем игрок может помочь (жест героя), indoor — дома, не виден.
    const jobs={
        sleep:{anim:'idle',icon:'sleep',indoor:true,label:'Спит'},
        rest:{anim:'idle',icon:'house',indoor:true,label:'Отдыхает дома'},
        sweep:{anim:'dig',prop:'broom',icon:'bin',help:'pick',label:'Подметает улицу',rate:.8},
        repair:{anim:'computer',prop:'wrench',ground:'toolbox',icon:'tools',help:'pick',label:'Чинит машину'},
        water:{anim:'harvest',prop:'can',icon:'water',help:'pick',label:'Поливает цветы'},
        jog:{anim:'run',icon:'medal',move:'run',label:'Бегает'},
        deliver:{anim:'pick',prop:'bag',icon:'mail',help:'wave',label:'Разносит письма'},
        feed:{anim:'pick',icon:'food',help:'pick',label:'Кормит птиц'},
        sit:{anim:'sit',icon:'chair',label:'Отдыхает на лавочке'},
        read:{anim:'phone',icon:'book',label:'Читает'},
        sell:{anim:'idle',icon:'market',help:'wave',label:'Продаёт'},
        buy:{anim:'idle',icon:'bag',label:'Покупает'},
        cook:{anim:'cook',icon:'dish',label:'Готовит'},
        eat:{anim:'eat',icon:'food',label:'Обедает'},
        drink:{anim:'drink',icon:'food',label:'Пьёт чай'},
        talk:{anim:'idle',icon:'chat',label:'Болтает'},
        wait:{anim:'idle',icon:'map_pin',label:'Ждёт'},
        heal:{anim:'idle',icon:'ambulance',label:'Лечит'},
        teach:{anim:'idle',icon:'school',label:'Учит'},
        learn:{anim:'computer',icon:'book',label:'Учится'},
        fish:{anim:'fish',icon:'fish',label:'Рыбачит'},
        farm:{anim:'dig',icon:'spade',help:'pick',label:'Работает в огороде'},
        drive:{anim:'idle',icon:'tractor',label:'За рулём'},
        phone:{anim:'phone',icon:'phone',label:'Говорит по телефону'},
        walk:{anim:'idle',icon:'paw',label:'Гуляет'}
    };
    const places=new Map(),roles=new Map();
    let clock=null;
    const listeners=new Set();
    function now(){
        if(!clock){
            if(typeof TownLife==='undefined')return 435;
            const store=typeof localStorage!=='undefined'?{getItem:k=>localStorage.getItem(k),setItem:(k,v)=>localStorage.setItem(k,v)}:{};
            clock=TownLife.clock(store);
        }
        return clock();
    }
    const dist=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
    const yawOf=(a,b)=>Math.atan2(a.x-b.x,a.z-b.z);
    function job(id,def){jobs[id]={anim:'idle',icon:'chat',label:id,...def};return id;}
    function place(id,p){
        const loop=p.loop?.map(([x,z,yaw])=>({x,z,yaw}));
        places.set(id,{id,yaw:0,stay:5,...p,loop,x:p.x??loop[0].x,z:p.z??loop[0].z});
        for(const r of roles.values())r.compiled=null;
        return id;
    }
    function role(id,def){
        roles.set(id,{id,speed:walkSpeed,...def,compiled:null});
        listeners.forEach(f=>f(id));
        return id;
    }
    function forget(id){roles.delete(id);listeners.forEach(f=>f(id));}
    // Обход: из точки в точку пешком (или бегом), в каждой точке дело stay секунд. Кольцом или туда-обратно.
    function patrol(p,speed,closed){
        const pts=p.loop,legs=[];
        const order=closed||pts.length<3?pts:[...pts,...pts.slice(1,-1).reverse()];
        let t=0;
        for(let i=0;i<order.length;i++){
            const a=order[i],b=order[(i+1)%order.length];
            legs.push({a,b,stay:p.stay,walk:dist(a,b)/speed,start:t});
            t+=p.stay+dist(a,b)/speed;
        }
        return {legs,cycle:Math.max(t,.001)};
    }
    function patrolAt(path,seconds){
        const t=((seconds%path.cycle)+path.cycle)%path.cycle;
        for(const leg of path.legs){
            const local=t-leg.start;
            if(local>leg.stay+leg.walk)continue;
            const n=path.legs.indexOf(leg);
            if(local<leg.stay)return {x:leg.a.x,z:leg.a.z,yaw:leg.a.yaw,walk:false,phase:local,leg:n,next:n};
            const k=leg.walk?(local-leg.stay)/leg.walk:1;
            return {x:leg.a.x+(leg.b.x-leg.a.x)*k,z:leg.a.z+(leg.b.z-leg.a.z)*k,yaw:yawOf(leg.a,leg.b),walk:true,phase:local,leg:n,next:n+1};
        }
        const a=path.legs[0].a;return {x:a.x,z:a.z,yaw:a.yaw,walk:false,phase:0,leg:0,next:0};
    }
    function compile(r){
        const list=r.agenda.map(([at,where,kind,opt={}])=>{
            const p=places.get(where);
            if(!p)throw new Error('TownBrain: нет места '+where+' у '+r.id);
            const j=jobs[kind]||jobs.wait,run=j.move==='run'||opt.run;
            return {at,where,kind,job:j,place:p,opt,run,
                path:p.loop?patrol(p,run?r.run||2.9:r.speed,p.closed):null};
        });
        // Дорога к месту: от того, где житель был в момент выхода (на обходе — от точки обхода).
        for(let i=0;i<list.length;i++){
            const e=list[i],prev=list[(i-1+list.length)%list.length];
            const leave=prev===e?{x:e.place.x,z:e.place.z}:prev.path?
                patrolAt(prev.path,((e.at-prev.at+day)%day)*60*minuteMs/1000/60-(prev.travel||0)):{x:prev.place.x,z:prev.place.z};
            const via=(r.via?.[prev.where+'>'+e.where]||[]).map(([x,z])=>({x,z}));
            // С обхода уходят по тем же тротуарам обхода до точки, ближайшей к цели (не напрямик через дорогу).
            const along=[];
            if(prev.path&&prev!==e){
                const goal=via[0]||e.place,legs=prev.path.legs;
                let best=-1,bd=Math.hypot(leave.x-goal.x,leave.z-goal.z);
                for(let k=0;k<legs.length;k++){
                    const q=legs[(leave.next+k)%legs.length].a,d=Math.hypot(q.x-goal.x,q.z-goal.z);
                    if(d<bd-.01){bd=d;best=k;}
                }
                for(let k=0;k<=best;k++){const q=legs[(leave.next+k)%legs.length].a;along.push({x:q.x,z:q.z});}
            }
            const pts=[{x:leave.x,z:leave.z},...along,...via,{x:e.place.x,z:e.place.z}];
            let m=0;
            const route=pts.map((p,k)=>{if(k)m+=dist(pts[k-1],p);return {...p,m};});
            e.route=route;e.length=m;
            // в секундах: speed — метры в секунду по часам города
            e.travel=m/(e.run?r.run||2.9:r.speed);
        }
        return list;
    }
    function along(route,m){
        for(let i=1;i<route.length;i++){
            const a=route[i-1],b=route[i];
            if(m>b.m&&i<route.length-1)continue;
            const k=b.m>a.m?Math.min(1,Math.max(0,(m-a.m)/(b.m-a.m))):1;
            return {x:a.x+(b.x-a.x)*k,z:a.z+(b.z-a.z)*k,yaw:yawOf(a,b)};
        }
        const p=route[0];return {x:p.x,z:p.z,yaw:0};
    }
    // Секунды «реального» времени игры с минуты дня: 1 минута города = 1,5 с.
    const seconds=min=>min*minuteMs/1000;
    function sample(id,total=now()){
        const r=typeof id==='string'?roles.get(id):id;
        if(!r)return null;
        if(typeof r.sample==='function'){
            const s=r.sample(total);
            return s&&{role:r,minute:((total%day)+day)%day,...s};
        }
        const list=r.compiled??=compile(r);
        const minute=((total%day)+day)%day;
        let e=list[list.length-1];
        for(const a of list){if(minute<a.at)break;e=a;}
        const since=seconds((minute-e.at+day)%day);
        const j=e.job,base={job:e.kind,icon:j.icon,label:e.opt.label||j.label,place:e.where,entry:e,role:r,minute};
        if(since<e.travel&&e.length>.05){
            const p=along(e.route,since*(e.run?r.run||2.9:r.speed));
            return {...base,...p,walk:true,run:e.run,anim:e.run?'run':'walk',indoor:false,working:false};
        }
        const work=since-e.travel;
        if(e.path){
            const p=patrolAt(e.path,work);
            return {...base,...p,yaw:p.yaw??e.place.yaw,run:p.walk&&e.run,anim:p.walk?(e.run?'run':'walk'):j.anim,
                indoor:false,working:!p.walk,phase:p.phase};
        }
        return {...base,x:e.place.x,z:e.place.z,yaw:e.opt.yaw??e.place.yaw,walk:false,run:false,anim:j.anim,
            indoor:!!(j.indoor||e.place.indoor),working:!j.indoor,phase:work};
    }
    function list(filter){return [...roles.values()].filter(r=>!filter||filter(r));}
    function near(x,z,radius,total=now()){
        const out=[];
        for(const r of roles.values()){
            const s=sample(r,total);
            if(s&&!s.indoor&&Math.hypot(s.x-x,s.z-z)<radius)out.push({role:r,sample:s,d:Math.hypot(s.x-x,s.z-z)});
        }
        return out.sort((a,b)=>a.d-b.d);
    }
    return {jobs,job,place,role,forget,roles:list,get:id=>roles.get(id),places:id=>id?places.get(id):[...places.values()],
        sample,near,now,onChange:f=>listeners.add(f),minuteMs,day,
        time:m=>typeof TownLife!=='undefined'?TownLife.time(m):String(Math.floor(m/60)%24)};
})();
globalThis.TownBrain=TownBrain;
