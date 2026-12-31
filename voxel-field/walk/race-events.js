'use strict';

// Выбор заезда, соперники и расчёт итогов. Один и тот же маршрут может быть
// кольцевой гонкой или дрифтом, у каждого события свой рекорд и сетевой канал.
// Новый вид гонки: трасса в raceTracks (race-track.js), строка здесь [название, подсказка]
// и снимок race/cards/<id>.webp (tools/race-cards.py). Карточка в окне выбора появится сама.
const raceEvents={
    ring:['Лугове кільце','Швидкі дуги'],ridge:['Серпантин','Підйоми та шпильки'],
    dirt:['Болотна петля','Багно і трамплін'],gravel:['Кам’яний кряж','Гравій і гребінь'],
    drift:['Арена','Вільний дрифт'],slide:['Гірський дрифт','Заноси на трасі']
};
function raceSlide(r,dt,v,a,inside){
    if(v>4&&a>.2&&a<1.5&&inside){
        r.combo=Math.min(5,r.combo+dt*.5);
        r.score+=dt*a*v*4*(1+r.combo);
    }else r.combo=Math.max(0,r.combo-dt*1.5);
}
function racePoint(t,s,offset=0){
    const L=t.line;
    s=(s%t.length+t.length)%t.length;
    let lo=0,hi=L.length;
    while(hi-lo>1){const m=(lo+hi)>>1;if(L[m].s<=s)lo=m;else hi=m;}
    const a=L[lo],b=L[hi]||L[0],f=(s-a.s)/((hi<L.length?b.s:t.length)-a.s);
    const tx=a.tx+(b.tx-a.tx)*f,tz=a.tz+(b.tz-a.tz)*f;
    return {x:a.x+(b.x-a.x)*f-tz*offset,z:a.z+(b.z-a.z)*f+tx*offset,yaw:Math.atan2(tx,tz)};
}
// Подвеска машин без физики. Критически затухающий g-h фильтр: сглаживает кочки и стыки
// земли, но не отстаёт на ровном подъёме (простое усреднение утопило бы машину в горку).
function raceSettle(state,target,dt,stiff=18){
    const still=Math.exp(-stiff*dt),g=1-still*still,h=(1-still)**2;
    for(const [key,want] of Object.entries(target)){
        const a=state[key];
        // Первый кадр и перенос на старт: сразу на место, без пролёта.
        if(!a||Math.abs(want-a.x)>1.5){state[key]={x:want,v:0};continue;}
        if(dt<=0)continue;
        const guess=a.x+a.v*dt,miss=want-guess;
        a.x=guess+g*miss;a.v+=h*miss/dt;
    }
    return state;
}
// Полёт с бугра для машин без физики: ride — земля под машиной (raceSettle), state — высота и скорость.
// Возвращает y, наклон и air — высоту над землёй. Земля уходит вниз быстрее свободного падения — летим.
function raceFlight(state,ride,dt){
    const land=ride.y;
    if(state.y===undefined||Math.abs(state.y-land.x)>2.5||dt<=0){
        if(state.y===undefined||dt>0)Object.assign(state,{y:land.x,v:land.v,pitch:ride.pitch.x});
    }else{
        state.y+=state.v*dt-4.91*dt*dt;state.v-=9.82*dt;
        if(state.y<=land.x+.004){state.y=land.x;state.v=Math.min(5,land.v);}
        state.pitch+=(ride.pitch.x-state.pitch)*(1-Math.exp(-(state.y>land.x+.03?3:22)*dt));
    }
    state.air=state.y-land.x;
    return state;
}
// Скорость соперников на прямой, м/с. Менять темп гонки — только здесь.
const raceBotSpeed={pad:8.2,dirt:10.6,asphalt:14.4};
// Соперники едут по трём траекториям. Фиксированный шаг независим от частоты кадров.
// На финише можно досчитать время отставших. 22.12.2026 — не едут сквозь машины:
//   bot.around=[{s,u,v}] — кто рядом (метры вдоль круга, смещение поперёк, скорость): объезжают
//     медленного с той стороны, где больше места, а если места нет — тормозят за ним;
//   bot.bump(dvx,dvz,spin) — толчок от движка физики (car-physics.js, rivals): теряют ход и сдвигаются;
//   bot.ease — темп относительно игрока (raceEase), после финиша едут дальше круг остывания.
function raceOpponent(t,i){
    const pad=t.kind==='pad',dirt=t.kind==='dirt',slot=i+1;
    const lane=(slot%2?-1:1)*(t.half||4)*.45;
    const bot={name:['Ліза','Данило','Софія'][i],id:'npc'+i,score:0,combo:0,
        s:slot<2?-7:-14,v:0,angle:0,steer:0,step:0,u:pad?0:lane,offV:0,twist:0,twistV:0,ease:1,around:null,braking:false,mud:0,slip:0,roll:0};
    // На арене медленный соперник едет по меньшей дуге. Одинаковая средняя
    // угловая скорость и разнос на треть круга исключают наезд на соседа.
    // Внешнюю полосу у стартового места оставляем игроку.
    const pace=1-i*.103;
    const radius=pad?t.r*.48*pace:0;
    const phi=pad?(i+.5)*2*Math.PI/3:0;
    // Расчёт идёт шагами по 0,05 с, а экран рисует чаще. Показываем место между двумя
    // последними шагами, иначе машина две трети кадров стоит и потом прыгает.
    let before={s:bot.s,angle:0,steer:0,u:bot.u,twist:0},part=1;
    const mix=key=>before[key]+(bot[key]-before[key])*part;
    function pose(){
        const s=mix('s'),angle=mix('angle'),steer=mix('steer'),u=mix('u'),twist=mix('twist');
        if(pad){
            const a=phi+s/radius,r=radius+u;
            return {x:t.x-r*Math.cos(a),z:t.z+r*Math.sin(a),yaw:a+angle+twist,dir:a,s,angle,steer};
        }
        const p=racePoint(t,s,u);
        p.dir=p.yaw;
        // Перестраивается — нос чуть смотрит туда, куда едет.
        p.yaw+=angle+twist-Math.atan2(bot.offV*part,Math.max(6,bot.v))*.8;
        return Object.assign(p,{s,angle,steer});
    }
    // Своя полоса: со старта плавно на гоночную линию.
    function track(s){
        const f=raceSmooth(0,30,s);
        return lane*(1-f)+f*([-1.85,1.85,0][i]+.52*Math.sin(s*.08+i));
    }
    // Крайнее положение центра машины поперёк дороги: колёса остаются на покрытии.
    // На арене наружу места больше, чем внутрь: иначе за стоящей машиной игрока соперник застревал до конца заезда.
    const lim=pad?t.r-1.6-radius:(t.half||4)-1.15,inner=pad?radius-3.4:lim;
    const base=()=>pad?0:track(bot.s);
    // Где машина (x,z) относительно этого соперника: ds вперёд по кругу, u поперёк.
    bot.locate=(x,z,near)=>{
        if(pad){
            const a=Math.atan2(z-t.z,-(x-t.x)),d=a-phi-bot.s/radius;
            return {ds:Math.atan2(Math.sin(d),Math.cos(d))*radius,u:Math.hypot(x-t.x,z-t.z)-radius};
        }
        if(!near)return null;
        const d=near.s-bot.s,L=t.length;
        return {ds:d-Math.round(d/L)*L,u:near.offset};
    };
    // Объезд. Возвращает {to: куда ехать поперёк дороги, top: предел скорости, lo, hi: не ближе к соседям}.
    function avoid(){
        // В заносе машина стоит боком и занимает больше места.
        const wide=2.35+1.6*Math.abs(Math.sin(bot.angle));
        let to=base(),top=Infinity,lo=-inner,hi=lim;
        for(const o of bot.around||[]){
            const ds=o.ds-(bot.s-o.at),lat=o.u-bot.u||(i-1)*.01,same=Math.abs(lat)<wide-.25;
            if(Math.abs(ds)<3.9||Math.abs(ds)<4.6&&!same){
                // Бок о бок: не прижимаемся.
                if(lat>0)hi=Math.min(hi,o.u-wide+.1);else lo=Math.max(lo,o.u+wide-.1);
                if(same&&ds>0)top=Math.min(top,Math.max(0,o.v-1.5));
            }else if(ds>0&&ds<6+bot.v*1.1&&o.v<bot.v+.8){
                if(Math.abs(o.u-to)<wide){
                    // Медленный впереди: обходим там, где больше места.
                    const left=o.u-wide,right=o.u+wide,okL=left>=-inner,okR=right<=lim;
                    if(okL||okR)to=okL&&(!okR||bot.u<=o.u)?left:right;
                }
                if(same&&ds<5+Math.max(0,bot.v-o.v)*1.3)top=Math.min(top,Math.max(0,o.v+(ds-5)*1.3));
            }
        }
        if(lo>hi){to=(lo+hi)/2;top=Math.min(top,bot.v-1);lo=hi=to;}   // зажали с двух сторон — отстаём
        return {to:Math.max(lo,Math.min(hi,to)),top:Math.max(0,top),lo,hi};
    }
    // Толчок другой машины: dvx,dvz — изменение скорости (м/с), spin — вращение (рад/с).
    bot.bump=(dvx,dvz,spin=0)=>{
        const yaw=pose().dir,x=Math.sin(yaw),z=Math.cos(yaw);
        bot.v=Math.max(0,Math.min(18,bot.v+dvx*x+dvz*z));
        bot.offV=Math.max(-5,Math.min(5,bot.offV-dvx*z+dvz*x));
        bot.twistV=Math.max(-2.5,Math.min(2.5,bot.twistV+spin));
    };
    if(pad)bot.s=before.s=0;
    const dt=.05;
    // seconds=Infinity — досчитать время отставшего без показа: никого вокруг, темп обычный.
    function advance(seconds){
        const live=Number.isFinite(seconds);
        if(!live){bot.around=null;bot.ease=1;}
        const exact=Math.min(seconds,t.time||(live?Infinity:600))/dt+1e-6,target=Math.floor(exact);
        while(bot.step<target&&(!bot.ms||live)){
            const time=++bot.step*dt;
            before={s:bot.s,angle:bot.angle,steer:bot.steer,u:bot.u,twist:bot.twist};
            let bend=1;
            if(!pad){
                const a=racePoint(t,bot.s),b=racePoint(t,bot.s+10);
                bend=Math.sin(b.yaw-a.yaw);
            }
            const top=raceBotSpeed[pad?'pad':dirt?'dirt':'asphalt'];
            const way=avoid();
            // В яме соперник сбавляет: там его и обгоняют.
            // Дождь и снег: на асфальте соперники сбавляют в поворотах, как и игрок (road-grip.js).
            const wx=dirt?null:globalThis.WorldWeather?.uniforms;
            const slick=wx&&typeof roadPace==='function'?roadPace(wx.wxWet.value,wx.wxSnow.value,pad?1:bend):1;
            const speed=slick*(1-.15*bot.mud)*Math.min(way.top,top*bot.ease*(bot.ms?.62:1)*(pace+.044*Math.sin(time*.8+i))*(pad?1:1-.42*Math.abs(bend)));
            bot.braking=speed<bot.v-.55;
            bot.offV+=Math.max(-.4,Math.min(.4,((way.to-bot.u)*6-bot.offV*4.9)*dt));
            if(bot.offV>0&&bot.u+bot.offV*.35>way.hi||bot.offV<0&&bot.u+bot.offV*.35<way.lo)bot.offV*=.55;
            bot.u+=bot.offV*dt;
            const rim=bot.u<0?inner:lim;
            if(Math.abs(bot.u)>rim){bot.u=Math.sign(bot.u)*rim;if(bot.offV*bot.u>0)bot.offV*=-.2;}
            bot.twistV+=(-bot.twist*22-bot.twistV*7)*dt;bot.twist+=bot.twistV*dt;
            // Грязь держит соперника по той же формуле, что игрока (raceMud в car-physics.js): влетает быстро,
            // теряет ход, колёса буксуют.
            let pull=4.4;
            if(dirt){
                const at=racePoint(t,bot.s,bot.u);
                bot.mud+=((raceMudAt(at.x,at.z)||0)-bot.mud)*.4;
                pull=4.4*(1-.4*bot.mud*.48)-(typeof raceMud==='function'?raceMud(bot.mud,bot.v,.48):0);
                bot.slip=bot.mud*(.35+.65*Math.max(0,1-bot.v/14));
            }
            bot.v+=Math.max(-7*dt,Math.min(pull*dt,speed-bot.v));
            bot.s+=dt*bot.v;bot.roll+=dt*bot.v*(1+2.2*bot.slip);bot.steer=.48*bend;
            const slip=t.time&&Math.abs(bend)>.24?.42+.19*Math.sin(time*1.8+i)-i*.055:0;
            bot.angle+=(Math.sign(bend)*slip-bot.angle)*.24;
            if(bot.ms)continue;
            if(t.time){
                raceSlide(bot,dt,bot.v,Math.abs(bot.angle),true);
                if(time>=t.time)bot.ms=t.time*1000;
            }else if(bot.s>=t.length*t.laps)bot.ms=(time-(bot.s-t.length*t.laps)/bot.v)*1000;
        }
        part=bot.step?Math.min(1,exact-target):1;
    }
    return Object.assign(bot,{t,pose,advance});
}
// Гонка держится рядом с игроком: далеко убежавший соперник чуть сбавляет, отставший чуть прибавляет.
// lead — на сколько метров соперник впереди игрока. Не больше −14% и +5% скорости.
// На грунте запас больше (−26%): ребёнок на обычной городской машине тоже догоняет.
const raceEase=(lead,dirt=false)=>1-(dirt?.36:.14)*raceSmooth(12,70,lead)+(dirt?.42:.05)*raceSmooth(12,70,-lead);
// Машины соперников: на грунте — Нивы на грязевых шинах, на асфальте — хэтчбеки на сликах.
const raceBotCars={
    dirt:{model:'niva',hw:.86,hd:1.86,tunes:[{paint:0x255dd2,tyre:2,lift:1,bull:true},{paint:0xc8741a,tyre:2,lift:1,rack:true},{paint:0x36836c,tyre:1,lift:1}]
        .map((t,i)=>({...t,num:12+i,hp:62}))},   // hp — чуть забрызганы грязью
    asphalt:{model:'hatchback',hw:1.025,hd:1.915,tunes:[0x255dd2,0xf9ae1b,0x36836c].map((paint,i)=>({paint,num:12+i,wing:true,race:1}))}
};
// me — игрок: {x,z,v (вдоль дороги),near (raceNear),metres (путь от старта)}.
function raceFleet(T,root,ground,shadows,puffs=null,tyres=null){
    // Продавленную землю пересобирает машина игрока (street-cars.js tracks) — одна пересборка на всех.
    const sets={},solid=[];
    let active=null,current=null,dark=false;
    function garage(kind){
        if(sets[kind])return sets[kind];
        const spec=raceBotCars[kind],cars=sets[kind]=[];
        if(!T.GLTFLoader)return cars;
        const got=g=>{
            for(const tune of spec.tunes){
                const c={mesh:g.scene.clone(true),model:spec.model,hw:spec.hw,hd:spec.hd,netTune:{...tune}};
                c.mesh.traverse(o=>{if(o.isMesh)o.castShadow=o.receiveShadow=true;});
                globalThis.carGarage?.dress(c);
                c.rig??=carRig(T,c);
                for(const l of c.rig.lamps||[])l.bulb.material.emissive.setHex(l.end<0?0xff1710:0xfff6d2);
                c.mesh.visible=false;root.add(c.mesh);cars.push(c);
            }
            if(active)show(active,0);
        };
        const url='city/cars/'+spec.model+'.glb',miss=()=>{delete sets[kind];};
        if(T.GLTFLoader.shared)T.GLTFLoader.shared(url).then(got,miss);
        else new T.GLTFLoader().load(url,got,undefined,miss);
        return cars;
    }
    function look(bots,me){
        for(const bot of bots){
            bot.around=[];
            if(me){
                const q=bot.locate(me.x,me.z,me.near);
                if(q)bot.around.push({...q,v:me.v,at:bot.s});
                if(!bot.t.time)bot.ease=raceEase(bot.s-me.metres,bot.t.kind==='dirt');
            }
            for(const o of bots)if(o!==bot){
                const p=o.pose(),q=bot.locate(p.x,p.z,{s:o.s,offset:o.u});
                if(q)bot.around.push({...q,v:o.v,at:bot.s});
            }
        }
    }
    function show(bots,seconds,me=null){
        active=bots;solid.length=0;
        const kind=bots?.[0].t.kind==='dirt'?'dirt':'asphalt',cars=bots?garage(kind):null;
        if(current&&current!==cars)for(const c of current)c.mesh.visible=false;
        current=cars;
        if(!bots){for(const v of shadows)v.setScalar(0);return;}
        if(me){look(bots,me);dark=!!me.lights;}
        for(const [i,bot] of bots.entries()){
            bot.advance(seconds);
            const p=bot.pose(),x=Math.sin(p.yaw),z=Math.cos(p.yaw),spec=raceBotCars[kind];
            const dx=Math.sin(p.dir),dz=Math.cos(p.dir);
            const rival={key:bot.id,x:p.x,z:p.z,yaw:p.yaw,vx:dx*bot.v-dz*bot.offV,vz:dz*bot.v+dx*bot.offV,hw:spec.hw,hd:spec.hd,
                mass:globalThis.carSpecs?.[spec.model]?.mass,bump:bot.bump};
            solid.push(rival);
            const c=cars[i];if(!c)continue;
            c.mesh.visible=true;
            shadows[i].set(p.x,p.z,z,x);
            const front=ground(p.x+x*1.22,p.z+z*1.22),back=ground(p.x-x*1.22,p.z-z*1.22);
            const left=ground(p.x-z*.76,p.z+x*.76),right=ground(p.x+z*.76,p.z-x*.76);
            // Новый заезд начинается с чистой подвески.
            if(c.bot!==bot||seconds<c.time){c.bot=bot;c.ride={};c.fly={};c.time=seconds;}
            const dt=seconds-c.time;
            const ride=raceSettle(c.ride,{y:(front+back+left+right)*.25+.06,
                pitch:Math.atan2(back-front,2.44),roll:Math.atan2(right-left,1.52)+p.steer*.065},dt);
            c.time=seconds;
            // С бугра на скорости машина летит по баллистике, пока земля не догонит.
            const fly=raceFlight(c.fly??={},ride,dt);
            c.mesh.position.set(p.x,fly.y,p.z);rival.y=fly.y;
            c.mesh.rotation.set(fly.pitch,p.yaw,ride.roll.x,'YXZ');
            const dirt=kind==='dirt';
            for(const w of c.rig.wheels)w.pivot.rotation.set((dirt?bot.roll:p.s)/w.radius,w.front?p.steer-p.angle:0,0,'YXZ');
            globalThis.VehicleFinish?.distance(c.mesh,me||globalThis.walkResident?.position);
            const braking=bot.braking||bot.v<.5;
            for(const {end,bulb} of c.rig.lamps||[]){
                bulb.visible=dark||end<0&&braking;
                if(end<0)bulb.material.emissive.setHex(braking?0xff1710:0x801008);
            }
            // Колея и комья грязи — те же, что от машины игрока (tyre-tracks.js); в полёте следа нет.
            if(dirt&&tyres&&dt>0)for(const side of [-1,1]){
                const id='race:'+i+side,wx=p.x+z*side*spec.hw*.8-x*1.1,wz=p.z-x*side*spec.hw*.8-z*1.1;
                if(fly.air>.06){tyres.lift(id);continue;}
                tyres.wheel(id,wx,wz,p.yaw,.1,.7,1,side,bot.v,bot.slip);
            }
            if(fly.air<.06)puffs?.wheels(bot.id,{x:p.x,z:p.z,yaw:p.yaw,v:bot.v,hw:spec.hw,hd:spec.hd,dt,kind:dirt?bot.mud>.25?'mud':'dust':'smoke',
                power:dirt?Math.min(1,bot.mud>.25?bot.mud*(.35+bot.v/12):bot.v/11):bot.v>4?Math.max(0,Math.abs(p.angle)-.16)*2.2:0});
        }
    }
    show.solid=solid;
    return show;
}
function raceStandings(r,ms){
    const rows=[{me:true,name:'Ви',ms,score:Math.round(r.score)}];
    for(const bot of r.bots||[]){
        bot.advance(Infinity);
        rows.push({name:bot.name,ms:bot.ms,score:Math.round(bot.score)});
    }
    return rows.sort((a,b)=>r.t.time?b.score-a.score:a.ms-b.ms).map((row,i)=>({...row,place:i+1}));
}
function raceAward(r,places,earth){
    if(r.settled)return r.award;
    r.settled=true;
    const me=places.find(o=>o.me),balance=globalThis.GameBalance?.race;
    let coins=0,key='';
    if(me&&Number.isFinite(me.ms)&&me.ms>0&&(!r.t.time||me.score>0)){
        if(r.mode==='solo'){
            if(r.t.time){
                const tier=[500,1500,3000].filter(n=>me.score>=n).length;
                coins=(balance?.drift||[20,40,70])[tier-1]||0;key='drift';
            }else if(r.recordLap){coins=balance?.record??30;key='record';}
        }else if(places.length>=2&&places.length<=4&&places.some(o=>!o.me&&Number.isFinite(o.ms))){
            coins=globalThis.raceGarage?.prize(me.place)??[90,60,40,25][me.place-1]??0;
        }
    }
    let failed;
    if(coins&&key&&earth?.earnDaily){
        coins=earth.earnDaily(key,coins);
        failed=coins<0;
    }else failed=coins>0&&!earth?.pay?.(-coins);
    return r.award={places,coins:failed?0:coins,failed};
}

function raceMenu(start,stop,fmt){
    const box=document.createElement('dialog');
    box.id='cup';
    document.body.append(box);
    const modes={npc:'Суперники',solo:'Соло',online:'Мережа'};
    // T5 (21.12): у каждой кнопки меню своя картинка, слово — мелко под ней (дети не читают).
    const car=(x,y,c)=>'<g transform="translate('+x+' '+y+')"><rect x="-7" y="-3.5" width="14" height="6" rx="2.2" fill="'+c+'"/><path d="M-4.2-3.5l2-3h4.4l2 3z" fill="'+c+'"/><circle cx="-4" cy="2.8" r="1.9" fill="#222"/><circle cx="4" cy="2.8" r="1.9" fill="#222"/></g>';
    const pics={
        ring:'<ellipse cx="20" cy="16" rx="16" ry="10" fill="none" stroke="#555" stroke-width="5"/><ellipse cx="20" cy="16" rx="16" ry="10" fill="none" stroke="#fff" stroke-width="1" stroke-dasharray="3 3"/>',
        dirt:'<path d="M2 26q6-10 11-2t11-6 14 4v6H2z" fill="#8a6038"/><circle cx="10" cy="27" r="2" fill="#5b3c22"/><circle cx="27" cy="25" r="2.4" fill="#5b3c22"/>'+car(21,14,'#c94a2a'),
        drift:'<path d="M6 25c5-1 4-9 10-9" fill="none" stroke="#999" stroke-width="3" stroke-linecap="round" opacity=".7"/><circle cx="7" cy="22" r="4" fill="#ccc" opacity=".8"/><circle cx="4" cy="17" r="3" fill="#ddd" opacity=".8"/>'+car(24,15,'#2a62c9'),
        npc:car(10,10,'#c94a2a')+car(30,10,'#2a62c9')+car(20,24,'#2f9a52'),
        solo:car(20,17,'#2f9a52'),
        online:'<circle cx="20" cy="16" r="12" fill="none" stroke="currentColor" stroke-width="2.4"/><path d="M8 16h24M20 4c-6 6-6 18 0 24M20 4c6 6 6 18 0 24" fill="none" stroke="currentColor" stroke-width="2"/>'
    };
    const pic=k=>'<svg class="cup-pic" viewBox="0 0 40 32" aria-hidden="true">'+pics[k]+'</svg>';
    let track='ring',mode='npc',page='',last='';
    const btn=(action,title,selected=false)=>'<button type="button" data-cup="'+action+'" aria-pressed="'+selected+'">'+title+'</button>';
    function draw(title,html){
        box.innerHTML='<div class="cup-heading"><strong>'+title+'</strong>'+btn('close','×')+'</div>'+html;
        box.querySelector('[data-cup="close"]').setAttribute('aria-label','Закрити');
        if(!box.open)box.showModal();
        box.scrollTop=0;
    }
    function preview(t){
        const path=t.line?'<path d="M'+t.line.filter((_,i)=>i%3===0).map(p=>p.x.toFixed(1)+' '+p.z.toFixed(1)).join(' L')+' Z"/>':'<circle cx="0" cy="0" r="15"/>';
        const xs=t.line?.map(p=>p.x)||[-15,15],zs=t.line?.map(p=>p.z)||[-15,15];
        const x=Math.min(...xs),z=Math.min(...zs),w=Math.max(...xs)-x,h=Math.max(...zs)-z;
        const m=Math.max(w,h)*.12;
        return '<svg aria-hidden="true" viewBox="'+[x-m,z-m,w+2*m,h+2*m].join(' ')+'" fill="none" stroke="currentColor" stroke-width="'+m*.58+'" stroke-linejoin="round">'+path+
            '<circle cx="'+(t.line?.[0].x??-15)+'" cy="'+(t.line?.[0].z??0)+'" r="'+m*.56+'" fill="#efaa45" stroke="none"/></svg>';
    }
    // Одно окно на все гонки: карточка-снимок трассы, с кем ехать, зелёный флаг «Старт».
    function choose(id=track){
        page='choose';track=id;
        const t=raceTracks[id],bal=globalThis.GameBalance?.race;
        const cards=Object.keys(raceEvents).map(k=>{
            const q=raceTracks[k],kind=q.icon==='mud'?'dirt':q.icon;
            return btn(k,'<span class="cup-shot">'+preview(q)+'<img alt="" draggable="false" src="race/cards/'+k+'.webp?v=1">'+pic(kind)+'</span><small>'+raceEvents[k][0]+'</small>',k===id);
        }).join('');
        // «По сети» показываем, только когда есть с кем: лишняя серая кнопка путает.
        const online=!!globalThis.RaceNet;
        if(mode==='online'&&!online)mode='npc';
        const who=Object.keys(modes).filter(k=>k!=='online'||online)
            .map(k=>btn(k,pic(k)+'<small>'+modes[k]+'</small>',mode===k)).join('');
        const tip=mode!=='solo'?['🥇','🥈','🥉'].map((m,i)=>m+' '+(bal?.prize||[90,60,40])[i]).join('  ')+' ₵':
            t.time?'🔥 '+(bal?.drift||[20,40,70]).join(' / ')+' ₵':'👻 +'+(bal?.record??30)+' ₵';
        const top=box.open?box.querySelector('section')?.scrollTop||0:0;
        draw('🏁 Гонки','<section class="cup-cards">'+cards+'</section><nav>'+who+'</nav><p>'+tip+'</p>'+
            '<button type="button" class="cup-start" data-cup="start" aria-label="Старт">'+
            '<svg class="cup-flag" viewBox="0 0 40 32" aria-hidden="true"><path d="M9 3v27" stroke="#fff" stroke-width="2.6" stroke-linecap="round"/><path d="M10 4h22l-5 6 5 6H10z" fill="#fff"/><path d="M10 4h5.5v4H10zm11 0h5.5v4H21zM15.5 8H21v4h-5.5zm11 0h3.6l-1.6 2 1.6 2h-3.6zM10 12h5.5v4H10zm11 0h5.5v4H21z" fill="#1d1d1d"/></svg>'+
            '<small>Старт</small></button>');
        box.querySelector('section').scrollTop=top;
        // Нет снимка — под ним остаётся рисунок трассы.
        for(const img of box.querySelectorAll('.cup-shot img'))img.onerror=()=>img.remove();
    }
    function dismiss(){
        if(box.open)box.close();
        page='';
    }
    function wait(n,done=false,count=0){
        const text=done?'Чекаємо на фініш інших учасників':count?'На старті '+n+' / 4 · Старт через '+count+' с':n?'На старті '+n+' / 4 · Чекаємо на суперників':'З’єднання…';
        if(page==='wait'&&text===last)return;
        page='wait';last=text;
        // Без чтения: четыре места, занятые — цветными машинками; перед стартом — крупная цифра.
        const seats=done?'<b class="cup-count">🏁</b>':count?'<b class="cup-count">'+count+'</b>':
            '<div class="cup-seats">'+['#2f9a52','#c94a2a','#2a62c9','#e0a020'].map((c,i)=>'<svg class="cup-pic'+(i<n?'':' empty')+'" viewBox="0 0 40 32" aria-hidden="true">'+car(20,17,i<n?c:'#b9bfb4')+'</svg>').join('')+'</div>';
        draw(raceEvents[track][0],seats+'<p>'+text+'</p>');
    }
    function podium(r){
        // Вызов с трассы может запустить другую гонку, минуя меню.
        track=r.t.id;mode=r.mode;page='results';
        const {places,coins,failed}=r.award;
        const me=places.find(x=>x.me);
        // Дети не читают: крупная медаль в заголовке и крупный приз.
        const medal=!Number.isFinite(me?.ms)?'':r.mode==='solo'?r.recordLap||coins?'🏆':'🏁':['🥇','🥈','🥉'][me.place-1]||'🏁';
        draw((medal?'<span class="cup-medal" aria-hidden="true">'+medal+'</span> ':'')+(!Number.isFinite(me?.ms)?'Не фінішували':r.mode==='solo'?'Фініш':me.place+' місце'),
            '<ol></ol><p'+(coins?' class="cup-prize"':'')+'>'+(failed?'Не вдалося зберегти приз':coins?'Приз +'+coins+' ₵':r.mode==='online'&&places.filter(o=>Number.isFinite(o.ms)).length<2?'Для призу потрібні два фініші':'Без призу')+
            '</p><nav>'+btn('again','<b class="cup-ico">↻</b><small>Ще раз</small>')+btn('menu','<b class="cup-ico">🏁</b><small>Гонки</small>')+'</nav>');
        for(const row of places){
            const li=document.createElement('li'),name=document.createElement('b'),result=document.createElement('span');
            li.className=row.me?'me':'';
            name.textContent=(Number.isFinite(row.ms)?['🥇','🥈','🥉','4'][row.place-1]:'—')+' '+(row.me?'Ви':row.name||'Гравець');
            result.textContent=!Number.isFinite(row.ms)?'Схід':r.t.time?row.score+' б.':fmt(row.ms);
            li.append(name,result);box.querySelector('ol').append(li);
        }
    }
    box.onclick=e=>{
        const key=e.target.closest('[data-cup]')?.dataset.cup;
        if(!key)return;
        if(key==='close')return stop();
        if(key==='menu'){stop();return choose();}
        if(key==='start'||key==='again'){stop();return start(track,mode);}
        if(Object.hasOwn(modes,key)){mode=key;choose();}
        else if(Object.hasOwn(raceEvents,key))choose(key);
    };
    box.oncancel=e=>{e.preventDefault();stop();};
    return {dismiss,choose,wait,podium,get open(){return box.open;}};
}
