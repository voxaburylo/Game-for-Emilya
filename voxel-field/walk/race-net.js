'use strict';

// Живые гонки до 4 машин по сети (этап 5 гоночного трека, 19.12.2026).
// Трассу, ворота, круги и светофор делает walk/race-track.js; он зовёт:
//   RaceNet.track({id,start,grid,laps}) — житель на машине въехал на старт трассы id;
//   RaceNet.progress({lap,gate,frac}) — каждый кадр гонки; RaceNet.finish(ms,{score}) — финиш.
// Отсюда уходят события окна: 'riverside:race-countdown' {at,slot,grid} (at — по Date.now()
// этого устройства), 'riverside:race-go', 'riverside:race-end' {places:[{id,name,ms,place,me}]}.
//
// Сеть. На старте трассы игра подключается к отдельному каналу race:<комната>-<трасса> (Supabase
// Realtime). Пока гонки нет, канал молчит: только presence (кто на старте). В гонке каждый шлёт
// 5 сообщений в секунду: машина (как в net-cars.js) + прогресс по кругу. Общий канал комнаты
// в это время шлёт позицию гонщика лишь раз в секунду. Бесплатный Supabase: 100 сообщений/с на
// проект, и каждое сообщение считается 1 + по 1 на получателя, поэтому гонщиков не больше 4
// (4 × 5 × 4 = 80/с), остальные на старте только смотрят.
const raceMax=4,raceHz=5,raceLeave=45;

function racePlaces(list){
    // Финишировавшие — по времени (или по очкам в дрифте), остальные — по кругу, воротам, доле пути.
    // В дрифте (есть score) и до финиша места — по очкам.
    const score=r=>r.gone?-1:r.fin?(Number.isFinite(r.score)?1e9+r.score:2e9-r.ms):Number.isFinite(r.score)?r.score:(r.lap||0)*1e4+(r.gate||0)*10+(r.frac||0);
    return [...list].sort((a,b)=>score(b)-score(a)||(a.id<b.id?-1:a.id>b.id?1:0)).map((r,i)=>({...r,place:i+1}));
}

function createRaceNet({client,room,id,name,car,feedCar,rivalCar=null,now=()=>Date.now(),ui=true}={}){
    let track=null,channel=null,state='idle',ready=false,racers=[],grid=[],startAt=0,endBy=0,lastSend=0,lastTune=0,mine={lap:0,gate:0,frac:0};
    let heat=null,sequence=0,entered=0,starting=0;
    const lobby=new Map(),progress=new Map(),readyIds=new Set();
    const emit=(type,detail)=>{try{globalThis.dispatchEvent?.(new CustomEvent('riverside:race-'+type,{detail}));}catch{}};

    // ---------- значки (дети не читают: только картинки) ----------
    let flag=null,medal=null,dots=null;
    if(ui&&typeof document!=='undefined'&&document.createElement){
        const box=document.createElement('div');box.id='race-net';
        box.innerHTML=`<style>
        #race-net{position:fixed;left:50%;transform:translateX(-50%);bottom:calc(178px + env(safe-area-inset-bottom));z-index:91;display:flex;flex-direction:column;align-items:center;gap:6px;pointer-events:none}
        #race-net button{pointer-events:auto;width:74px;height:74px;border-radius:50%;border:3px solid #fff;background:#174733f2;font-size:40px;box-shadow:0 3px 10px #0005}
        #race-net button.on{background:#2f8a3c}
        #race-net .dots{display:flex;gap:6px}
        #race-net .dots i{width:22px;height:22px;border-radius:50%;border:2px solid #fff;font:bold 13px system-ui;color:#fff;display:grid;place-items:center;font-style:normal}
        #race-medal{position:fixed;right:max(12px,env(safe-area-inset-right));top:calc(64px + env(safe-area-inset-top));z-index:91;font-size:54px;filter:drop-shadow(0 2px 4px #0006);pointer-events:none}
        </style><div class="dots"></div><button type="button" hidden aria-label="Гонка">🏁</button>`;
        document.body.append(box);
        flag=box.querySelector('button');dots=box.querySelector('.dots');
        medal=document.createElement('div');medal.id='race-medal';medal.hidden=true;document.body.append(medal);
        flag.onclick=()=>{if(state==='lobby')setReady(!ready);};
    }
    const colors=['#c0221d','#2c5fb5','#f2c230','#2f8a3c'];
    function paint(){
        if(!flag)return;
        const list=seats();
        flag.hidden=!!track?.autoReady||!(state==='lobby'&&list.length>=2&&list.includes(id));
        flag.classList.toggle('on',ready);flag.textContent=ready?'✅':'🏁';
        dots.innerHTML='';
        if(!track?.autoReady&&state==='lobby'&&list.length>=2)list.forEach((pid,i)=>{
            const d=document.createElement('i');d.style.background=colors[i];d.textContent=readyIds.has(pid)?'✓':'';dots.append(d);
        });
        if(state!=='racing'||track?.autoReady)medal.hidden=true;
    }
    function setReady(on){
        ready=on;if(on)readyIds.add(id);else readyIds.delete(id);
        send('ready',{id,on});paint();maybeStart();
    }

    // ---------- канал ----------
    // Места на старте — первые 4 по времени входа; остальные смотрят.
    function seats(){
        return [...lobby.entries()].sort((a,b)=>a[1].at-b[1].at||(a[0]<b[0]?-1:1)).slice(0,raceMax).map(e=>e[0]);
    }
    function send(event,payload){channel?.send({type:'broadcast',event,payload});}
    function open(t){
        close();
        track=t;state='lobby';entered=now();ready=!!t.autoReady;starting=0;
        const key=((typeof room==='function'?room():room)+'-'+t.id).toLowerCase().replace(/[^a-z0-9-]/g,'').slice(0,60);
        const own=channel=client.channel('race:'+key,{config:{broadcast:{self:false},presence:{key:id}}});
        channel.on('presence',{event:'sync'},()=>{
            if(channel!==own)return;
            const known=new Set(lobby.keys());
            lobby.clear();
            for(const [pid,metas] of Object.entries(channel.presenceState?.()||{})){
                const m=metas?.[0];if(m&&Number.isFinite(m.at)){
                    lobby.set(pid,{at:m.at,name:String(m.name||'').slice(0,16)});
                    if(m.autoReady)readyIds.add(pid);
                }
            }
            for(const pid of readyIds)if(!lobby.has(pid))readyIds.delete(pid);
            if(state==='lobby'&&ready&&!t.autoReady&&seats().some(pid=>!known.has(pid)))send('ready',{id,on:true});
            if(state==='racing'||state==='countdown'){
                for(const [pid,row] of progress)if(pid!==id&&!lobby.has(pid)&&!row.fin)
                    Object.assign(row,{gone:true,ms:Infinity,fin:true});
                checkEnd();
            }
            paint();maybeStart();
        });
        channel.on('broadcast',{event:'ready'},({payload:p})=>{
            if(channel!==own||state!=='lobby'||p?.id===id||!lobby.has(p?.id)||t.autoReady)return;
            if(p.on)readyIds.add(p.id);else readyIds.delete(p.id);
            paint();maybeStart();
        });
        channel.on('broadcast',{event:'start'},({payload:p})=>channel===own&&begin(p));
        channel.on('broadcast',{event:'r'},({payload:p})=>channel===own&&remote(p));
        channel.on('broadcast',{event:'fin'},({payload:p})=>{
            const was=progress.get(p?.id);
            // «Пропал со связи» — не навсегда: доехал, значит, финиш настоящий.
            if(channel!==own||state!=='racing'||p?.heat!==heat||p.id===id||!racers.includes(p.id)||
                was?.fin&&!was.gone||!Number.isFinite(p.ms)||p.ms<=0)return;
            if(!track.laps&&(!Number.isInteger(p.score)||p.score<0||p.score>1e7))return;
            const r=was||{id:p.id};
            Object.assign(r,{fin:true,gone:false,ms:Number.isFinite(p.ms)?p.ms:Infinity,score:track.laps?undefined:p.score});
            progress.set(p.id,r);checkEnd();
        });
        channel.subscribe(status=>{
            if(channel!==own)return;
            if(status==='SUBSCRIBED')own.track({at:entered,name:typeof name==='function'?name():name,autoReady:!!t.autoReady});
            else if(['CHANNEL_ERROR','TIMED_OUT','CLOSED'].includes(status))close();
        });
        paint();
    }
    function close(){
        const old=channel;channel=null;heat=null;
        if(old){try{old.untrack?.();client.removeChannel?.(old)??old.unsubscribe?.();}catch{}}
        channel=null;track=null;state='idle';ready=false;racers=[];lobby.clear();progress.clear();readyIds.clear();
        paint();
    }
    // Ведущий — первый по времени входа среди готовых; он и даёт старт всем сразу.
    function maybeStart(){
        if(state!=='lobby'||!ready)return;
        const list=seats();
        if(list.length<2||list[0]!==id||!list.every(pid=>readyIds.has(pid))){starting=0;return;}
        // После второго участника даём третьему и четвёртому время войти.
        if(track.autoReady){
            if(!starting)starting=now()+6000;
            if(now()<starting)return;
        }
        const p={in:3000,racers:list,laps:track.laps|0,heat:id+'-'+now()+'-'+(++sequence),track:track.id};
        send('start',p);begin(p);
    }
    function begin(p){
        if(state!=='lobby'||!ready||!Array.isArray(p?.racers)||!p.racers.includes(id)||
            p.track!==track.id||typeof p.heat!=='string'||p.racers.length<2||p.racers.length>raceMax||
            new Set(p.racers).size!==p.racers.length||p.racers.some((pid,i)=>pid!==seats()[i]))return;
        heat=p.heat;
        const list=p.racers.filter(x=>typeof x==='string').slice(0,raceMax);
        racers=list;state='countdown';ready=false;readyIds.clear();
        progress.clear();for(const pid of list)progress.set(pid,{id:pid,name:lobby.get(pid)?.name||'',lap:0,gate:0,frac:0});
        mine={lap:0,gate:0,frac:0};endBy=0;
        const slot=list.indexOf(id),wait=Math.max(1000,Math.min(5000,+p.in||3000));
        startAt=now()+wait;
        grid=track.grid||[];
        emit('countdown',{heat,track:track.id,at:startAt,slot,grid:grid[slot]||track.start});
        paint();
    }
    function remote(p){
        if(p?.heat!==heat||typeof p?.id!=='string'||p.id===id||!racers.includes(p.id))return;
        if(Array.isArray(p.car))feedCar?.(p.id,p.car,p.tune,Number.isFinite(p.t)?p.t:undefined);
        const r=progress.get(p.id);
        if(r?.gone)Object.assign(r,{fin:false,gone:false,ms:undefined});   // связь вернулась
        if(r&&Array.isArray(p.p)&&p.p.length===3&&p.p.every(Number.isInteger)&&!r.fin){
            if(!track.laps&&Number.isInteger(p.s)&&p.s>=0&&p.s<=1e7)r.score=p.s;
            r.lap=Math.max(0,Math.min(99,p.p[0]));r.gate=Math.max(0,Math.min(999,p.p[1]));r.frac=Math.max(0,Math.min(1,p.p[2]/1000));r.seen=now();
        }
    }
    function checkEnd(){
        if(state!=='racing')return;
        const fin=[...progress.values()].filter(r=>r.fin);
        if(fin.length===racers.length)return end();
        // Первый финишировал — остальным 60 секунд.
        if(fin.some(r=>!r.gone)&&!endBy)endBy=now()+60000;
    }
    function end(){
        if(state!=='racing'&&state!=='countdown')return;
        for(const row of progress.values())if(!row.fin)row.gone=true;
        const places=racePlaces([...progress.values()]).map(r=>({id:r.id,name:r.name,ms:r.ms,score:r.score,place:r.place,me:r.id===id}));
        state='lobby';racers=[];startAt=0;endBy=0;paint();
        emit('end',{places,heat});
        if(track?.autoReady)close();
    }

    // ---------- каждый кадр (из net.js) ----------
    function update(){
        const t=now();
        if(state==='lobby'&&starting&&t>=starting)maybeStart();
        if(state==='countdown'&&t>=startAt){state='racing';emit('go',{});}
        if(state==='racing'){
            if(endBy&&t>endBy)return end();
            // Гонщик пропал (вкладку закрыли) — без него.
            for(const pid of racers){
                const r=progress.get(pid);
                if(pid!==id&&r&&!r.fin&&t-(r.seen||startAt)>15000)Object.assign(r,{fin:true,ms:Infinity,gone:true});
            }
            checkEnd();
            if(state!=='racing')return;
            const me=progress.get(id);
            if(medal&&me&&!track?.autoReady){const place=racePlaces([...progress.values()]).find(r=>r.id===id)?.place;medal.hidden=false;medal.textContent=['🥇','🥈','🥉','4️⃣'][place-1]||'';}
        }
        if((state==='racing'||state==='countdown')&&t-lastSend>=1000/raceHz){
            const s=car?.(),packed=s&&typeof packNetCar==='function'?packNetCar(s):null;
            const msg={id,heat,t,p:[mine.lap|0,mine.gate|0,Math.round(Math.max(0,Math.min(1,mine.frac||0))*1000)]};
            if(packed)msg.car=packed;
            if(Number.isFinite(mine.score))msg.s=Math.max(0,Math.min(1e7,mine.score));
            if(s?.tune&&t-lastTune>3000){msg.tune=s.tune;lastTune=t;}
            send('r',msg);lastSend=t;
        }
        // Уехал со старта, гонки нет — отключаемся от канала.
        if(state==='lobby'&&track?.start){
            const s=car?.();
            // Пересаживается в прокатную: пару секунд машины ещё нет.
            if(!s&&t-entered<5000)return;
            if(!s||Math.hypot(s.x-track.start.x,s.z-track.start.z)>raceLeave)close();
        }
    }
    const api={
        track(t){
            if(!t||typeof t.id!=='string'){if(state==='lobby')close();return;}
            if(track?.id===t.id&&state!=='idle'){track={...track,...t};return;}
            if(state==='racing'||state==='countdown')return;
            open(t);
        },
        progress(p){
            if(!p||state!=='racing')return;
            mine={lap:+p.lap||0,gate:+p.gate||0,frac:Math.max(0,Math.min(1,+p.frac||0))};
            if(Number.isFinite(p.score))mine.score=Math.round(p.score);
            const me=progress.get(id);if(me&&!me.fin)Object.assign(me,mine);
        },
        finish(ms,{score}={}){
            if(state!=='racing'||!Number.isFinite(ms)||ms<=0)return;
            const me=progress.get(id);if(!me||me.fin)return;
            Object.assign(me,{fin:true,ms:+ms,score:track.laps?undefined:Math.max(0,Math.min(1e7,Math.round(score)||0))});
            send('fin',{id,heat,ms:+ms,score:me.score});checkEnd();
        },
        ready(on=true){if(state==='lobby')setReady(!!on);},   // то же, что кнопка-флаг
        leave:close,update,
        get starting(){return starting?Math.max(0,Math.ceil((starting-now())/1000)):0;},
        // Машины живых соперников на трассе (для столкновений, car-physics.js).
        get cars(){return state==='racing'?racers.filter(pid=>pid!==id&&!progress.get(pid)?.gone).map(pid=>rivalCar?.(pid)).filter(Boolean):[];},
        get racing(){return state==='racing'||state==='countdown';},
        get state(){return state;},get racers(){return [...racers];},get lobby(){return seats();},
        get myPlace(){return racePlaces([...progress.values()]).find(r=>r.id===id)?.place;},
        get places(){return racePlaces([...progress.values()]);}
    };
    return api;
}
globalThis.createRaceNet=createRaceNet;
globalThis.racePlaces=racePlaces;
