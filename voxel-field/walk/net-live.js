'use strict';

// Кто рядом: «живые» каналы (22.12.2026). Раньше вся комната слала позиции в один канал
// 8 раз в секунду: 16 игроков — уже 2100 сообщений/с, а у Supabase на весь проект 2500.
// Теперь:
//  - где стоит игрок, решает netZone: 'city' — город и автодром (общий для ВСЕХ районов),
//    'home' — долина и остальные места (свой район домов, HomeHood.room);
//  - в каждом месте люди разложены по копиям до 16 человек (live:city:3, live:home:riverside:1);
//    друга сажаем к другу, для этого в копии есть ещё 3 места;
//  - частота позиций — от числа людей в копии (netPeriod): вдвоём-втроём как раньше,
//    полная копия держится около 200 сообщений/с;
//  - внешность уходит новичкам и при смене; свёрнутая игра молчит и освобождает место.
// Дом района (событие house) идёт своим каналом room:<район> в net.js.
//
// Два транспорта с одним видом: Supabase Realtime и свой игровой сервер (game-server/).
// Адрес сервера — одна строка ниже. Пусто или сервер не отвечает — Supabase.
const NET_SERVER='';   // например 'wss://riverside-live.<имя>.workers.dev'

const netPlan=Object.freeze({seats:16,extra:3,budget:200,most:256,dwell:1200,gap:8000,grace:3000,hidden:20000});

// Прямоугольники города: главные кварталы с мостом, север и ратуша, автодром с дорогой к нему.
// Усадьбы «Дальние луга» (x 241+, z −59…0) и «Ольховая слобода» (z 117+) — это уже район домов.
const netCity=Object.freeze([[16,300,3,114],[8,232,-95,3],[150,318,-306,-95]]);
// was — где игрок сейчас: чтобы выйти из города, нужно отойти на 14 м (не прыгаем на границе).
function netZone(x,z,was='home'){
    const m=was==='city'?14:0;
    return netCity.some(([x0,x1,z0,z1])=>x>=x0-m&&x<=x1+m&&z>=z0-m&&z<=z1+m)?'city':'home';
}

// Через сколько мс слать следующую позицию. people — людей в копии вместе со мной; movers — сколько
// из них движется (машина считается за двоих); mine — мой вес: 0 стою, 1 иду, 2 еду.
// Одна отправка стоит people сообщений: сама и по одному на каждого слушателя.
function netPeriod(people,movers,mine,squeeze=1){
    if(people<=1)return 5000;   // слушать некому; войдёт человек — позиция с внешностью уйдёт сразу
    if(people<=3&&squeeze===1)return mine?120:1500;
    const rest=(people<=3?1500:3500)/Math.max(.55,squeeze);   // стоящий: другие забывают его через 8 с
    if(!mine)return rest;
    const idle=people*Math.max(0,people-movers)*1000/rest,budget=netPlan.budget*squeeze;
    // Если связь рвалась (squeeze<1), допускаем и редкие 7 с: лучше так, чем обрыв у всех сразу.
    return Math.round(Math.min(7000,2500/squeeze,Math.max(120,1000*people*Math.max(movers,mine)/(mine*Math.max(budget*.3,budget-idle)))));
}

// ---------- транспорт 1: каналы Supabase ----------
// open(zone,copy) подключается слушателем и узнаёт, сколько там людей; sit() занимает место.
function supabaseRooms({client,id,hood,later}){
    const closing=new Map();
    const title=(zone,copy)=>zone==='city'?'live:city:'+copy:'live:home:'+hood+':'+copy;
    async function open(zone,copy,on){
        const name=title(zone,copy);
        await closing.get(name);   // тот же канал ещё закрывается
        const ch=client.channel(name,{config:{broadcast:{self:false},presence:{key:id}}});
        const room={zone,copy,name,members:new Map(),seated:false,ready:false,closed:false};
        let meta=null,known=null;
        const read=()=>{
            const was=room.members;
            room.members=new Map(Object.entries(ch.presenceState?.()||{}).map(([key,m])=>[key,+m?.[0]?.at||0]));
            for(const key of was.keys())if(key!==id&&!room.members.has(key))on.leave(room,key);
            for(const key of room.members.keys())if(key!==id&&!was.has(key))on.join(room,key);
            if(room.seated)on.count(room);
        };
        for(const event of ['pos','social','shun'])ch.on('broadcast',{event},({payload})=>{if(!room.closed&&payload)on.message(room,event,payload);});
        ch.on('presence',{event:'sync'},()=>{if(!room.closed){read();known?.();}});
        room.sit=at=>{meta={at};room.seated=true;ch.track(meta);};
        room.send=(event,payload)=>{if(room.ready&&!room.closed)ch.send({type:'broadcast',event,payload});};
        room.close=()=>{
            if(room.closed)return;
            room.closed=true;room.ready=false;
            const gone=Promise.resolve(client.removeChannel(ch)).catch(()=>{}).then(()=>{if(closing.get(name)===gone)closing.delete(name);});
            closing.set(name,gone);
        };
        return new Promise(done=>{
            const answer=ok=>{if(known){known=null;if(!ok)room.close();done(ok?room:null);}};
            known=()=>answer(true);
            later(()=>later(()=>answer(room.ready),1500),3000);
            ch.subscribe(status=>{
                if(room.closed)return;
                if(status==='SUBSCRIBED'){room.ready=true;if(meta){ch.track(meta);on.back(room);}}
                else if(['CHANNEL_ERROR','TIMED_OUT','CLOSED'].includes(status)){
                    const was=room.ready;room.ready=false;
                    if(known)answer(false);else if(was&&room.seated)on.lost(room);
                }
            });
        });
    }
    return {open};
}

// ---------- транспорт 2: свой сервер (game-server/) ----------
// Копию и друзей выбирает сервер; позиции приходят пачкой раз в 100 мс.
function serverRooms({url,client,id,hood,later,friends=()=>[],Socket=globalThis.WebSocket}){
    const key=Math.random().toString(36).slice(2)+Math.random().toString(36).slice(2);
    async function seat(zone,want,on){
        let token='';
        try{token=(await client?.auth?.getSession?.())?.data?.session?.access_token||'';}catch{}
        const q=new URLSearchParams({zone:zone==='city'?'city':'home:'+hood,id,key,want:want||'',friends:friends().slice(0,60).join()});
        return new Promise(done=>{
            let ws,over=false;const full=new Map();   // pid -> последняя позиция целиком
            const room={zone,copy:0,name:'',members:new Map(),seated:true,ready:false,closed:false,server:true};
            const answer=ok=>{if(over)return;over=true;if(!ok)room.close();done(ok?room:null);};
            room.sit=()=>{};
            room.send=(event,payload)=>{if(room.ready&&!room.closed&&ws.readyState===1&&ws.bufferedAmount<65536)ws.send(JSON.stringify({e:event,d:payload}));};
            room.close=()=>{if(room.closed)return;room.closed=true;room.ready=false;try{ws?.close(1000);}catch{}};
            // Токен — в заголовке Sec-WebSocket-Protocol (так же делает сам Supabase), не в адресе.
            try{ws=new Socket(url.replace(/\/+$/,'')+'/live?'+q,token?['riverside','jwt.'+token]:['riverside']);}catch{return answer(false);}
            // Два шага: после «зависшего» кадра сначала дойдёт ответ сервера, потом мы решим, что он молчит.
            later(()=>later(()=>answer(room.ready),2000),4000);
            ws.onmessage=({data})=>{
                if(room.closed)return;
                let m;try{m=JSON.parse(data);}catch{return;}
                if(m.e==='tick')for(const d of m.d||[]){
                    // Приходят только изменившиеся поля; null — поля больше нет. Внешность — только когда прислали.
                    if(!d||typeof d.id!=='string'||d.id===id)continue;
                    const {look,...rest}=d,p={...full.get(d.id),...rest};
                    for(const k in p)if(p[k]===null)delete p[k];
                    full.set(d.id,p);on.message(room,'pos','look' in d?{...p,look}:p);
                }
                else if(m.e==='seat'){
                    room.copy=m.copy|0;room.name='live:'+(zone==='city'?'city':'home:'+hood)+':'+room.copy;room.ready=true;
                    room.members=new Map([[id,0],...(m.who||[]).map(w=>[w,0])]);answer(true);on.count(room);
                }
                else if(m.e==='in'){room.members.set(m.id,0);on.join(room,m.id);on.count(room);}
                else if(m.e==='out'){room.members.delete(m.id);full.delete(m.id);on.leave(room,m.id);on.count(room);}
                else if(m.e==='social'||m.e==='shun')on.message(room,m.e,m.d);
            };
            ws.onclose=ws.onerror=()=>{
                if(room.closed)return;
                if(!over)return answer(false);
                room.close();on.lost(room);
            };
        });
    }
    return {seat};
}

// where() — место игрока; friends — {uids(),copies(zone,hood):[номера копий друзей],tell(place)} (friends.js).
// on: pos, social, shun — сообщения; drop(pid) — человека здесь больше нет; count() — число людей изменилось.
function createNetLive({client,id,hood,where,friends=null,on,server=NET_SERVER,Socket,now=()=>performance.now(),stamp=()=>Date.now(),
    later=(f,ms)=>setTimeout(f,ms),random=Math.random}){
    const cloud=supabaseRooms({client,id,hood,later});
    const own=server?serverRooms({url:server,client,id,hood,later,friends:()=>friends?.uids()||[],Socket}):null;
    let cur=null,zone=null,turn=0,seeking=false,asleep=false,stopped=false;
    let candidate=null,since=0,lostAt=0,switched=-1e9,satAt=0,serverOff=-1e9,regrouped=-1e9,alone=0;
    let backAfter=60000+random()*30000;
    let retry=0,squeeze=1,strikes=0,eased=0;       // после обрыва связи шлём реже: см. lost()
    let look=true,lookAt=0;                // пора показать внешность (зашёл новичок)
    const lastCopy={},grace=new Set(),heard=new Map();   // heard: pid -> {room,at,moved,x,z,yaw,weight}

    const handlers={
        message(room,event,payload){
            if(room!==cur&&!grace.has(room))return;   // только примеряемся к копии
            if(event!=='pos')return on[event]?.(payload);
            const pid=payload.id;if(typeof pid!=='string'||pid===id)return;
            const t=now(),h=heard.get(pid)||{moved:-1e9,first:t};
            const moving=h.x!==payload.x||h.z!==payload.z||h.yaw!==payload.yaw;
            if(h.room&&moving)h.moved=t;
            Object.assign(h,{room,at:t,x:payload.x,z:payload.z,yaw:payload.yaw,weight:payload.car||payload.ride?2:1});
            // Внешность едет следом за входом: чуть ждём, чтобы не собирать жителя дважды.
            if(payload.look!==undefined)h.dressed=true;
            heard.set(pid,h);
            if(h.dressed||t-h.first>1500)on.pos(payload);
        },
        join(room){if(room===cur&&!look&&!room.server){look=true;lookAt=now()+(room.members.size<=3?0:100+random()*700);}},
        leave(room,pid){
            if(room!==cur)return;   // из прежней копии ушедших убирает moveTo
            // Мог перейти туда же, куда и я, или моргнула связь.
            later(()=>{const n=heard.get(pid);if(!cur?.members.has(pid)&&(!n||n.room===room||now()-n.at>2500)){heard.delete(pid);on.drop(pid);}},1200);
        },
        count(room){if(room===cur){crowded(room);on.count?.();}},
        back(room){if(room===cur){look=true;lookAt=now();on.count?.();}},
        lost(room){
            if(room!==cur)return;
            // Обрыв без нашего ведома: у всего проекта мог кончиться запас сообщений. Каждый
            // шлёт вдвое реже и возвращается понемногу, с каждым разом осторожнее.
            strikes++;squeeze=Math.max(1/8,squeeze/2);eased=now()+Math.min(16,2**strikes)*30000;
            lostAt=now()+30000+random()*30000;
            if(room.server){cur=null;serverOff=now();seek(zone,{wait:random()*3000});}
            on.count?.();
        }
    };
    // Зашло сразу много людей и мест не хватило: лишние — те, кто сел последним, — идут дальше.
    function crowded(room){
        if(seeking||room.server||now()-satAt>10000)return;
        const line=[...room.members].sort((a,b)=>a[1]-b[1]||(a[0]<b[0]?-1:1)).map(e=>e[0]),place=line.indexOf(id);
        if(place>=netPlan.seats+(room.pals?netPlan.extra:0))seek(zone,{after:room.copy,wait:random()*500});
    }
    function moveTo(room,{pals=false}={}){
        const old=cur;grace.delete(room);cur=room;room.pals=pals;zone=room.zone;lastCopy[zone]=room.copy;satAt=now();alone=now();
        if(!room.seated)room.sit(stamp());
        look=true;lookAt=now();
        if(old&&old!==room){
            // Ещё немного слышим и шлём в обе копии: кто идёт рядом, не моргнёт.
            grace.add(old);
            later(()=>{
                if(!grace.delete(old))return;   // успели вернуться
                old.close();
                for(const [pid,h] of heard)if(h.room===old&&!cur?.members.has(pid)){heard.delete(pid);on.drop(pid);}
            },netPlan.grace);
        }
        friends?.tell(place());on.count?.();
    }
    const place=()=>cur&&{zone:cur.zone,hood,copy:cur.copy};
    // Найти место: копия друга → копия, где только что был → самая первая свободная
    // (1, 2, 4, 8… и назад пополам: для 1000 человек это до 12 коротких подключений).
    async function seek(to,{after=0,only=null,wait=0}={}){
        const mine=++turn,stale=()=>mine!==turn||asleep||stopped;
        seeking=true;
        const {seats,extra,most}=netPlan;
        try{
            if(wait)await new Promise(ok=>later(ok,wait));
            if(stale())return false;
            if(own&&now()-serverOff>60000){
                const room=await own.seat(to,lastCopy[to],handlers);
                if(room){if(stale()){room.close();return false;}moveTo(room);return true;}
                if(stale())return false;
                serverOff=now();
            }
            // Свои каналы (нынешний и прежний, пока он не закрыт) второй раз не открываем.
            const ours=r=>r===cur||grace.has(r),shut=r=>{if(r&&!ours(r))r.close();};
            const open=async copy=>{
                const same=[cur,...grace].find(r=>r&&!r.server&&!r.closed&&r.zone===to&&r.copy===copy);
                if(same)return same;
                const r=await cloud.open(to,copy,handlers);
                if(r&&stale()){r.close();return null;}
                return r;
            };
            const free=(r,limit=seats)=>r.members.size-(r.members.has(id)?1:0)<limit;
            // Перед посадкой короткая случайная пауза: вошедшие разом успевают увидеть друг друга.
            const take=async(r,limit,pals)=>{
                if(r===cur){alone=now();return true;}
                await new Promise(ok=>later(ok,random()*300));
                if(!stale()&&free(r,limit)){moveTo(r,{pals});return true;}
                shut(r);return false;
            };
            const enter=async(copy,limit,pals)=>{
                const r=await open(copy);if(!r)return false;
                if(free(r,limit))return take(r,limit,pals);
                shut(r);return false;
            };
            const tried=new Set();
            for(const copy of only||(after?[]:friends?.copies(to,hood)||[]))if(!tried.has(copy)){
                tried.add(copy);
                if(await enter(copy,seats+extra,true))return true;
                if(stale())return false;
            }
            if(only)return false;
            const last=lastCopy[to];
            if(!after&&last&&!tried.has(last)&&!alone){if(await enter(last,seats))return true;if(stale())return false;}
            let low=after,copy=after+1,step=1,best=null;
            for(;copy<=most;copy=low+step,step*=2){
                const r=await open(copy);
                if(stale())return false;
                if(!r)break;
                if(free(r)){best=r;break;}
                shut(r);low=copy;
            }
            while(best&&best.copy-low>1){
                const mid=(best.copy+low)>>1,r=await open(mid);
                if(stale()){shut(best);return false;}
                if(r&&free(r)){shut(best);best=r;}else{shut(r);low=mid;}
            }
            if(!best)return false;
            if(await take(best,seats))return true;
            if(!stale())retry=0;   // место заняли у нас на глазах — сразу ещё раз
            return false;
        }finally{if(mine===turn){seeking=false;if(cur)crowded(cur);}}
    }
    // Друг сказал, где он (friends.js). Из двух копий идём в меньшую; она полна — пусть друг идёт к нам.
    async function friendAt(p){
        const t=now();
        if(!cur||cur.server||seeking||asleep||p?.zone!==cur.zone||p.zone==='home'&&p.hood!==hood||p.copy===cur.copy)return;
        if(!p.full&&p.copy>cur.copy||t-regrouped<20000||on.busy?.())return;
        regrouped=t;
        const from=cur;
        if(!await seek(cur.zone,{only:[p.copy]})&&cur===from&&!p.full)friends?.tell({...place(),full:1});
    }
    function update(){
        if(stopped||asleep)return;
        const t=now(),p=where(),to=netZone(p.x,p.z,zone||'home');
        if(squeeze<1&&t>eased){squeeze=Math.min(1,squeeze*1.5);eased=t+30000;}
        if(!zone){zone=to;seek(to);return;}
        if(to===zone){
            candidate=null;
            if(cur&&!cur.ready&&!seeking&&t>lostAt){const old=cur;cur=null;old.close();}   // канал сам не вернулся
            if((!cur||cur.zone!==zone)&&!seeking&&t>retry){retry=t+4000+random()*4000;seek(zone);}
            // Ушли на запасной Supabase — раз в минуту-полторы пробуем вернуться, иначе люди разделятся.
            if(own&&cur&&!cur.server&&!seeking&&t-serverOff>backAfter&&!on.busy?.()){backAfter=60000+random()*30000;seek(zone);return;}
            // Один в дальней копии: раз в минуту ищем, не освободилось ли место рядом с людьми.
            if(cur&&cur.members.size>1)alone=0;
            else if(cur&&!seeking&&cur.copy>1&&!cur.server&&!on.busy?.()){alone||=t;if(t-alone>45000+15000*random()){alone=t;seek(zone);}}
            return;
        }
        if(candidate!==to){candidate=to;since=t;}
        if(t-since<netPlan.dwell||t-switched<netPlan.gap||on.busy?.())return;
        switched=t;candidate=null;alone=0;zone=to;seek(to);
    }
    // Свёрнутая игра: место свободно, позиции не идут. Звонки и дом — в своих каналах.
    let sleepTurn=0;
    function hide(hidden){
        const mine=++sleepTurn;
        if(hidden)later(()=>{if(mine===sleepTurn&&!stopped)sleep();},netPlan.hidden);
        else if(asleep){asleep=false;alone=0;if(zone)seek(zone);}
    }
    function sleep(){asleep=true;turn++;seeking=false;for(const r of grace)r.close();grace.clear();cur?.close();cur=null;heard.clear();on.count?.();}
    function movers(){
        const t=now();let n=0;
        for(const [pid,h] of heard){
            if(t-h.at>9000){heard.delete(pid);continue;}
            if(h.room===cur&&t-h.moved<3000)n+=h.weight;
        }
        return n;
    }
    return {
        update,hide,friendAt,
        stop(){stopped=true;sleep();},
        send(event,payload){cur?.send(event,payload);for(const r of grace)r.send(event,payload);},
        // weight: 0 стою, 1 иду, 2 еду
        period(weight){return cur?.server?(weight?120:3000):netPeriod(cur?.members.size||1,weight+movers(),weight,squeeze);},
        // Один раз true, когда внешность нужно приложить к следующей позиции (и послать её сразу).
        get wantLook(){return look&&!!cur?.ready&&now()>=lookAt;},
        lookSent(){look=false;},
        get ready(){return !!cur?.ready;},
        get count(){return cur?.members.size||1;},
        get name(){return cur?.name||'';},
        get place(){return place();},
        get squeeze(){return squeeze;},
        has:pid=>!!cur?.members.has(pid)
    };
}

// Приём редких позиций. msg.p — через сколько мс придёт следующая: проходим отрезок ровно за это
// время, а большой шаг едущего не считаем переносом по карте (в remote() порог 3 м).
function netSpread(others,msg,remote){
    const p=Number.isFinite(msg?.p)&&msg.p>250&&msg.p<=7000?msg.p/1000:0,o=p&&others.get(msg.id);
    if(o&&Number.isFinite(msg.x)&&Number.isFinite(msg.z)&&Math.hypot(msg.x-o.tx,msg.z-o.tz)<3+(msg.ride||msg.car?25:9)*p){o.tx=msg.x;o.tz=msg.z;}
    remote(msg);
    const n=p&&others.get(msg.id);
    if(n){n.period=p;n.remaining=p+.08;}
}
Object.assign(globalThis,{createNetLive,netZone,netPeriod,netSpread,netPlan});
