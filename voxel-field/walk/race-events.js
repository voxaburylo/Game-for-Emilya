'use strict';

// Выбор заезда, соперники и расчёт итогов. Один и тот же маршрут может быть
// кольцевой гонкой или дрифтом, у каждого события свой рекорд и сетевой канал.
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
// Скорость соперников на прямой, м/с. Менять темп гонки — только здесь.
const raceBotSpeed={pad:8.2,dirt:10.6,asphalt:14.4};
// Соперники едут по трём траекториям без жёстких контактов. Фиксированный шаг
// независим от частоты кадров. На финише можно досчитать время отставших.
function raceOpponent(t,i){
    const pad=t.kind==='pad',dirt=t.kind==='dirt',slot=i+1;
    const lane=(slot%2?-1:1)*(t.half||4)*.45;
    const bot={name:['Ліза','Данило','Софія'][i],id:'npc'+i,score:0,combo:0,
        s:slot<2?-7:-14,v:0,angle:0,steer:0,step:0};
    // На арене медленный соперник едет по меньшей дуге. Одинаковая средняя
    // угловая скорость и разнос на треть круга исключают наезд на соседа.
    // Внешнюю полосу у стартового места оставляем игроку.
    const pace=1-i*.103;
    const radius=pad?t.r*.48*pace:0;
    const phi=pad?(i+.5)*2*Math.PI/3:0;
    // Расчёт идёт шагами по 0,05 с, а экран рисует чаще. Показываем место между двумя
    // последними шагами, иначе машина две трети кадров стоит и потом прыгает.
    let before={s:bot.s,angle:0,steer:0},part=1;
    const mix=key=>before[key]+(bot[key]-before[key])*part;
    function pose(){
        const s=mix('s'),angle=mix('angle'),steer=mix('steer');
        if(pad){
            const a=phi+s/radius;
            return {x:t.x-radius*Math.cos(a),z:t.z+radius*Math.sin(a),yaw:a+angle,s,angle,steer};
        }
        const f=raceSmooth(0,30,s);
        const p=racePoint(t,s,lane*(1-f)+f*((i-1)*1.85+.52*Math.sin(s*.08+i)));
        p.yaw+=angle;
        return Object.assign(p,{s,angle,steer});
    }
    if(pad)bot.s=before.s=0;
    const dt=.05;
    function advance(seconds){
        const exact=Math.min(12000,Math.min(seconds,t.time||600)/dt+1e-6),target=Math.floor(exact);
        while(bot.step<target&&!bot.ms){
            const time=++bot.step*dt;
            before={s:bot.s,angle:bot.angle,steer:bot.steer};
            let bend=1;
            if(!pad){
                const a=racePoint(t,bot.s),b=racePoint(t,bot.s+10);
                bend=Math.sin(b.yaw-a.yaw);
            }
            const top=raceBotSpeed[pad?'pad':dirt?'dirt':'asphalt'];
            const speed=top*(pace+.044*Math.sin(time*.8+i))*(pad?1:1-.42*Math.abs(bend));
            bot.v+=Math.max(-7*dt,Math.min(4.4*dt,speed-bot.v));
            bot.s+=dt*bot.v;bot.steer=.48*bend;
            const slip=t.time&&Math.abs(bend)>.24?.42+.19*Math.sin(time*1.8+i)-i*.055:0;
            bot.angle+=(Math.sign(bend)*slip-bot.angle)*.24;
            if(t.time){
                raceSlide(bot,dt,bot.v,Math.abs(bot.angle),true);
                if(time>=t.time)bot.ms=t.time*1000;
            }else if(bot.s>=t.length*t.laps)bot.ms=(time-(bot.s-t.length*t.laps)/bot.v)*1000;
        }
        part=bot.step?Math.min(1,exact-target):1;
    }
    return Object.assign(bot,{pose,advance});
}
function raceFleet(T,root,ground,shadows){
    const cars=[];
    let loading=false,active=null;
    function show(bots,seconds){
        active=bots;
        if(!bots){for(const v of shadows)v.setScalar(0);for(const c of cars)c.mesh.visible=false;return;}
        if(!cars.length&&!loading&&T.GLTFLoader){
            loading=true;
            const got=g=>{
                for(const [i,paint] of [0x255dd2,0xf9ae1b,0x36836c].entries()){
                    const c={mesh:g.scene.clone(true),model:'hatchback',hw:1.025,hd:1.915,
                        netTune:{paint,num:12+i,wing:true,race:1}};
                    c.mesh.traverse(o=>{if(o.isMesh)o.castShadow=o.receiveShadow=true;});
                    globalThis.carGarage?.dress(c);
                    c.rig??=carRig(T,c);
                    c.mesh.visible=false;root.add(c.mesh);cars.push(c);
                }
                if(active)show(active,0);
            };
            const url='city/cars/hatchback.glb';
            if(T.GLTFLoader.shared)T.GLTFLoader.shared(url).then(got,()=>{loading=false;});
            else new T.GLTFLoader().load(url,got,undefined,()=>{loading=false;});
        }
        for(const [i,bot] of bots.entries()){
            bot.advance(seconds);
            const c=cars[i];if(!c)continue;
            c.mesh.visible=!bot.ms;
            if(bot.ms){shadows[i].setScalar(0);continue;}
            const p=bot.pose(),x=Math.sin(p.yaw),z=Math.cos(p.yaw);
            shadows[i].set(p.x,p.z,z,x);
            const front=ground(p.x+x*1.22,p.z+z*1.22),back=ground(p.x-x*1.22,p.z-z*1.22);
            const left=ground(p.x-z*.76,p.z+x*.76),right=ground(p.x+z*.76,p.z-x*.76);
            // Новый заезд начинается с чистой подвески.
            if(c.bot!==bot||seconds<c.time){c.bot=bot;c.ride={};c.time=seconds;}
            const ride=raceSettle(c.ride,{y:(front+back+left+right)*.25+.06,
                pitch:Math.atan2(back-front,2.44),roll:Math.atan2(right-left,1.52)+p.steer*.065},seconds-c.time);
            c.time=seconds;
            c.mesh.position.set(p.x,ride.y.x,p.z);
            c.mesh.rotation.set(ride.pitch.x,p.yaw,ride.roll.x,'YXZ');
            for(const w of c.rig.wheels)w.pivot.rotation.set(p.s/w.radius,w.front?p.steer-p.angle:0,0,'YXZ');
        }
    }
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
    const box=document.createElement('dialog'),flag=document.createElement('button');
    box.id='cup';flag.id='cup-key';flag.type='button';flag.hidden=true;
    flag.textContent='🏁 Гонки';
    document.body.append(box,flag);
    const modes={npc:'Суперники',solo:'Соло',online:'Мережа'};
    const kinds={ring:'Кільце',dirt:'Офроуд',drift:'Дрифт'};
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
    function choose(id=track){
        flag.hidden=true;page='choose';track=id;
        const t=raceTracks[id],kind=t.icon==='mud'?'dirt':t.icon;
        const tabs=(all,active)=>'<nav>'+Object.keys(all).map(k=>btn(all===kinds?"type-"+k:k,pic(k)+'<small>'+all[k]+'</small>',active===k)).join('')+'</nav>';
        const roads=Object.keys(raceEvents).filter(k=>raceTracks[k].icon===t.icon).map(k=>{
            const q=raceTracks[k];
            return btn(k,preview(q)+'<span><b>'+raceEvents[k][0]+'</b><small>'+raceEvents[k][1]+'</small><small>'+(q.time?'60 с':Math.round(q.length)+' м × '+q.laps)+'</small></span>',k===id);
        }).join('');
        const offline=mode==='online'&&!globalThis.RaceNet;
        const bal=globalThis.GameBalance?.race;
        const tip=offline?'Для мережевої гонки увійдіть у спільну кімнату.':
            mode==='solo'?(t.time?'500 / 1500 / 3000 очок · '+(bal?.drift||[20,40,70]).join(' / ')+' ₵':'Рекорд кола +'+(bal?.record??30)+' ₵'):
            (mode==='npc'?'3 суперники':'2–4 гравці')+' · '+(bal?.prize||[90,60,40,25]).join(' / ')+' ₵';
        draw('Автодром',tabs(kinds,kind)+'<section>'+roads+'</section>'+tabs(modes,mode)+'<p>'+tip+'</p>'+
            '<button class="cup-start" data-cup="start" aria-label="'+(mode==='online'?'До старту':'Старт')+'" '+(offline?'disabled':'')+'>'+
            '<svg class="cup-flag" viewBox="0 0 40 32" aria-hidden="true"><path d="M9 3v27" stroke="#fff" stroke-width="2.6" stroke-linecap="round"/><path d="M10 4h22l-5 6 5 6H10z" fill="#fff"/><path d="M10 4h5.5v4H10zm11 0h5.5v4H21zM15.5 8H21v4h-5.5zm11 0h3.6l-1.6 2 1.6 2h-3.6zM10 12h5.5v4H10zm11 0h5.5v4H21z" fill="#1d1d1d"/></svg>'+
            '<small>'+(mode==='online'?'До старту':'Старт')+'</small></button>');
    }
    function dismiss(){
        if(box.open)box.close();
        page='';flag.hidden=true;
    }
    function wait(n,done=false,count=0){
        const text=done?'Чекаємо на фініш інших учасників':count?'На старті '+n+' / 4 · Старт через '+count+' с':n?'На старті '+n+' / 4 · Чекаємо на суперників':'З’єднання…';
        if(page==='wait'&&text===last)return;
        page='wait';last=text;
        draw(raceEvents[track][0],'<p>'+text+'</p>'+btn('close','Вийти'));
    }
    function podium(r){
        // Вызов с трассы может запустить другую гонку, минуя меню.
        track=r.t.id;mode=r.mode;page='results';
        const {places,coins,failed}=r.award;
        const me=places.find(x=>x.me);
        draw(!Number.isFinite(me?.ms)?'Не фінішували':r.mode==='solo'?'Фініш':me.place+' місце',
            '<ol></ol><p>'+(failed?'Не вдалося зберегти приз':coins?'Приз +'+coins+' ₵':r.mode==='online'&&places.filter(o=>Number.isFinite(o.ms)).length<2?'Для призу потрібні два фініші':'Без призу')+
            '</p><nav>'+btn('again','Ще раз')+btn('menu','Траси')+'</nav>');
        for(const row of places){
            const li=document.createElement('li'),name=document.createElement('b'),result=document.createElement('span');
            li.className=row.me?'me':'';
            name.textContent=(Number.isFinite(row.ms)?['🥇','🥈','🥉','4'][row.place-1]:'—')+' '+(row.me?'Ви':row.name||'Гравець');
            result.textContent=!Number.isFinite(row.ms)?'Схід':r.t.time?row.score+' оч.':fmt(row.ms);
            li.append(name,result);box.querySelector('ol').append(li);
        }
    }
    flag.onclick=()=>choose(flag.dataset.id);
    box.onclick=e=>{
        const key=e.target.closest('[data-cup]')?.dataset.cup;
        if(!key)return;
        if(key==='close')return stop();
        if(key==='menu'){stop();return choose();}
        if(key==='start'||key==='again'){stop();return start(track,mode);}
        if(key.startsWith("type-"))return choose(key.slice(5));
        if(Object.hasOwn(modes,key)){mode=key;choose();}
        else if(Object.hasOwn(raceEvents,key))choose(key);
    };
    box.oncancel=e=>{e.preventDefault();stop();};
    return {dismiss,choose,wait,podium,get open(){return box.open;},offer(id){
        if(flag.hidden!==(!id||box.open))flag.hidden=!id||box.open;
        if(id&&flag.dataset.id!==id)flag.dataset.id=id;
    }};
}
