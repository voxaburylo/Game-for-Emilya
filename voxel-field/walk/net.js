'use strict';

// Playing together over the internet. Every open game joins one room (the link's
// ?room=…, «riverside» by default) on the game's own Supabase project:
//  - each player sends where their resident stands, which way they face and what they
//    are doing to the people of their copy of the town or valley (net-live.js: up to 16
//    people, up to eight times a second); the others draw that resident walking there;
//  - the house (foundations, walls, floors, wallpaper) and the furniture are one shared
//    copy kept in the room's row; whoever changes it saves the row and tells the others,
//    who load it. Each owner is in charge of their own plots: a save takes their own
//    plots from the device and everyone else's from the row (mergeHouseByOwner).
//    С supabase/hoods.sql у каждого участка своя строка: игра шлёт только свои участки,
//    а у соседей дочитывает только изменившиеся (house_save, house_read). Без него — всё как было.
// Coins, the harvest in the bag and tools stay each player's own. Garden beds are shown
// to everyone: each owner sends their own beds, the others only look (earth.setRemoteBeds).
const NET_URL='https://wvbqkedzsijveyhuldqp.supabase.co';
const NET_KEY='sb_publishable_6G_lLbkUOuX2kiDDNb3mtg_4_0bcFxn';

// Общий дом комнаты собирается по хозяевам участков: чужое берётся из базы, своё (owner(o)==='mine')
// и ничьё сводится (meetPart). Без записи seen, как раньше: своё с устройства, ничьё — из базы плюс новое.
// 20.12.2026: место и поворот округляем (ступеньки дублировались из-за 26.9 и 26.8999999,
// душ — из-за поворота 3π вместо π).
const houseRound=v=>Math.round((+v||0)*100)/100;
const houseEntryKey={beds:b=>b.x+','+b.z,landscape:b=>b.x+','+b.z,walls:w=>w.x+','+w.z+','+w.axis,furniture:i=>[i?.id,houseRound(i?.x),houseRound(i?.z),houseRound((((+i?.rot||0)%(2*Math.PI))+2*Math.PI)%(2*Math.PI))].join('|'),orchard:t=>t.x+','+t.z};
function mergeHouseByOwner(server,local,owner,seen){
    const out={};
    for(const part of ['landscape','walls','furniture','orchard','beds']){
        const key=houseEntryKey[part],map=new Map();
        if(part==='beds'){
            // Грядки только на участках: свои с устройства, чужие из базы, ничьих не бывает.
            for(const o of server?.beds||[])if(o&&owner(o)==='other')map.set(key(o),o);
            for(const o of local?.beds||[])if(o&&owner(o)==='mine')map.set(key(o),o);
            out.beds=[...map.values()];continue;
        }
        if(seen?.[part]){out[part]=meetPart(part,server?.[part],local?.[part]||[],owner,seen[part]);continue;}
        for(const o of server?.[part]||[])if(o&&owner(o)!=='mine')map.set(key(o),o);
        for(const o of local?.[part]||[]){
            if(!o)continue;
            const w=owner(o);
            if(w==='mine'||(!w&&!map.has(key(o))))map.set(key(o),o);
        }
        out[part]=[...map.values()];
    }
    return out;
}

// Одинаковый текст для одинаковых вещей: база хранит поля в другом порядке, чем игра.
const houseText=v=>Array.isArray(v)?'['+v.map(houseText).join()+']':v&&typeof v==='object'?
    '{'+Object.keys(v).filter(k=>v[k]!==undefined).sort().map(k=>k+':'+houseText(v[k])).join()+'}':JSON.stringify(v)??'null';
function houseSum(v){let h=5381;for(const c of houseText(v))h=(h*33^c.codePointAt(0))>>>0;return h.toString(36);}
// Что сервер показывал этому устройству в последний раз: {часть: {место: отпечаток}}.
function houseSeen(d){
    const out={};
    for(const part of ['landscape','walls','furniture','orchard'])
        out[part]=Object.fromEntries((d?.[part]||[]).filter(Boolean).map(o=>[houseEntryKey[part](o),houseSum(o)]));
    return out;
}
const sameHouse=(a,b)=>['landscape','walls','furniture','orchard','beds'].every(part=>{
    const list=d=>(d?.[part]||[]).map(houseText).sort().join('\n');
    return list(a)===list(b);
});
// Одна часть дома: база + устройство, known — что было в базе, когда они в последний раз совпадали.
function meetPart(part,server,local,owner,known){
    const key=houseEntryKey[part],mine=new Map(),map=new Map();
    const saved=k=>known&&Object.hasOwn(known,k)?known[k]:null;   // отпечаток; true — старая запись без отпечатка
    for(const o of local||[])if(o)mine.set(key(o),o);
    const there=new Set();
    for(const o of server||[]){
        if(!o)continue;
        const k=key(o),was=saved(k),here=mine.get(k),sum=houseSum(o);
        there.add(k);
        if(owner(o)==='other'){map.set(k,o);continue;}
        if(!here){
            const gone=local&&was!==null&&(was===true||was===sum);
            if(!gone)map.set(k,o);
        }else map.set(k,was===sum?here:o);
    }
    const added=[...mine].filter(([k,o])=>!map.has(k)&&saved(k)===null&&owner(o)!=='other');
    // 31.12.2026: один и тот же диван переставили на двух устройствах в разные места. Старого места нет
    // нигде, новых два: оставляем то, что уже в базе, иначе диван раздвоится.
    if(part==='furniture'&&known&&added.length){
        const twice=new Map(),name=k=>k.slice(0,k.indexOf('|'));
        for(const k of Object.keys(known))if(!there.has(k)&&!mine.has(k))twice.set(name(k),[(twice.get(name(k))?.[0]||0)+1,0]);
        for(const o of server||[])if(o&&owner(o)==='mine'&&saved(key(o))===null&&!mine.has(key(o))){const n=twice.get(name(key(o)));if(n)n[1]++;}
        for(const [k,o] of added){
            const n=twice.get(name(k));
            if(n&&n[0]>0&&n[1]>0&&owner(o)==='mine'){n[0]--;n[1]--;}else map.set(k,o);
        }
    }else for(const [k,o] of added)map.set(k,o);
    return [...map.values()];
}
// Встреча дома из базы с домом на устройстве: при входе и перед каждой отправкой. Сравниваем обоих с тем, что сервер
// показывал в прошлый раз (seen), и узнаём, кто что поменял:
//  - на устройстве вещи уже нет — её продали, снесли или переставили здесь: не возвращаем
//    (21.12 «кровать раздвоилась», 22.12 «проданный диван вернулся, а монеты остались»);
//  - в базе вещи уже нет — её убрали с другого устройства: тоже не возвращаем
//    (20.12 «душ раздвоился», 22.12 «снесённые стены вернулись»);
//  - сервер её ещё не видел — новая, добавляем; перекрасили здесь — берём здешнюю.
// Чужие участки всегда из базы. Нет записи seen или памяти устройства — ничего не удаляем.
function mergeHouseJoin(server,local,owner,seen){
    const out={};
    for(const part of ['landscape','walls','furniture','orchard'])out[part]=meetPart(part,server?.[part],local?.[part],owner,seen?.[part]);
    const beds=new Map();
    for(const b of server?.beds||[])if(Number.isInteger(b?.x)&&Number.isInteger(b?.z))beds.set(houseEntryKey.beds(b),b);
    for(const b of local?.beds||[])beds.set(houseEntryKey.beds(b),b);
    out.beds=[...beds.values()];
    return out;
}

function createNet(THREE,scene,{earth,cottage,furniture,loadResident,floor,self,names,look,ride,car,uniform,shade}){
    const params=new URLSearchParams(location.search);
    if(params.get('online')==='0'||typeof supabase==='undefined')return {update(){},people:[],friendIds:new Set()};
    const hood=globalThis.HomeHood;   // район домов (hood.js)
    const room=hood?.room||(params.get('room')||'riverside').toLowerCase().replace(/[^a-z0-9-]/g,'').slice(0,40)||'riverside';
    const id=Math.random().toString(36).slice(2,10);
    // one connection for everything; with an account (account.js) it is the signed-in one
    const client=(typeof Account!=='undefined'&&Account.client)||supabase.createClient(NET_URL,NET_KEY,{auth:{persistSession:false},realtime:typeof ACCOUNT_REALTIME==='object'?ACCOUNT_REALTIME:{params:{eventsPerSecond:20}}});
    const me=(typeof Account!=='undefined'&&Account.signedIn&&Account.id)||null;

    // ---------- badge ----------
    const badge=document.createElement('button');badge.type='button';badge.id='net-badge';badge.textContent='🌐 Подключаемся…';
    document.body.append(badge);
    const css=document.createElement('style');css.textContent=`#net-badge{position:fixed;left:50%;transform:translateX(-50%);top:max(10px,env(safe-area-inset-top));z-index:6;
      padding:6px 12px;border-radius:999px;border:1px solid #cfd6c6;background:#fbfaf5ee;color:#24302a;font:600 13px system-ui;box-shadow:0 2px 8px #0002}
      body:has(#landscape-menu:not([hidden])) #net-badge{display:none}
      #net-lost{position:fixed;left:50%;transform:translateX(-50%);top:calc(max(10px,env(safe-area-inset-top)) + 62px);z-index:6;pointer-events:none;
      width:44px;height:44px;border-radius:50%;background:#fbfaf5f2;border:3px solid #e0503d;font:24px/38px system-ui;text-align:center;box-shadow:0 2px 8px #0004;box-sizing:border-box}
      #net-lost::after{content:'';position:absolute;left:3px;right:3px;top:17px;height:4px;border-radius:2px;background:#e0503d;transform:rotate(-45deg)}
      body:is(.home-picking,.city-dev) #net-lost{display:none}`;
    document.head.append(css);
    let online=false;
    const paintBadge=()=>{badge.textContent=online?`🌐 В игре: ${others.size+1} · Пригласить`:'🌐 Нет связи';};
    badge.onclick=async()=>{
        const link=location.origin+location.pathname+(hood?hood.invite:room==='riverside'?'':'?room='+room);
        try{if(navigator.share)await navigator.share({title:'Прибрежный район',text:'Заходи ко мне в игру!',url:link});
            else{await navigator.clipboard.writeText(link);badge.textContent='🔗 Ссылка скопирована';setTimeout(paintBadge,1800);}}catch{}
    };

    // ---------- other players ----------
    const others=new Map();
    const shunned=new Set();   // игроки (pid), которые меня заблокировали
    function hidden(pid){const o=others.get(pid);return shunned.has(pid)||!!(o?.uid&&friendsApi?.isBlocked?.(o.uid));}
    // Чужие машины с тюнингом (net-cars.js): без физики, плавно по снимкам.
    let tyres=null;   // колея (tyre-tracks.js через трактор): чужие машины тоже оставляют следы
    const netCars=typeof createNetCars==='function'?createNetCars(THREE,scene,{tyres:()=>tyres,ground:floor,allow:pid=>crowd?.car(pid)??true}):null;
    globalThis.netCars=netCars;   // звук чужих моторов (ambience.js)
    // Кто из чужих игроков получает тело, полное или лёгкое, и плавность движения — net-crowd.js.
    const crowd=typeof createNetCrowd==='function'?createNetCrowd(THREE,{scene,load:loadResident,viewer:self,hidden,shade,
        friend:uid=>isFriendUid(uid),mobile:typeof mobileGraphics==='function'&&mobileGraphics()}):null;
    if(crowd)crowd.floor=floor;
    const isFriendUid=uid=>!!(uid&&friendsApi?.isFriend?.(uid));
    // Names come from other players' games, so keep only plain short text.
    // Ник — имя: ui/uk.js его не переводит («Лиса» остаётся «Лиса», T8 21.12).
    const safeName=text=>{const n=String(text||'').replace(/[\u0000-\u001f<>&"'`]/g,'').replace(/\s+/g,' ').trim().slice(0,16)||'Гость';const shown=globalThis.Safety?.shown(n,'Гость')||n;globalThis.ukKeep?.(shown);return shown;};
    // Добавка к pos, только во время поездки. Тип, усилие/тормоз, руль
    // в миллирадианах, доля оборота в 1/1024. Никаких путей к файлам из сети.
    const turn=2*Math.PI;
    function packRide(s){
        const type=s?.kind==='bike'?1:s?.kind==='scooter'?2:0;
        if(!type)return;
        const steer=Math.round(Math.max(-1.57,Math.min(1.57,s.steer||0))*1000);
        const phase=Math.round((s.phase||0)*1024/turn)&1023;
        return [type,s.braking?2:s.pedaling?1:0,steer,phase];
    }
    function unpackRide(v){
        if(!ride?.guest||!Array.isArray(v)||v.length!==4)return null;
        const [type,mode,angle,step]=v;
        if((type!==1&&type!==2)||!Number.isInteger(mode)||mode<0||mode>2||
            !Number.isInteger(angle)||Math.abs(angle)>1570||!Number.isInteger(step)||step<0||step>=1024)return null;
        return {kind:type===1?'bike':'scooter',pedaling:mode===1,braking:mode===2,steer:angle/1000,phase:step*turn/1024};
    }
    function releaseRide(o){
        o.rider?.dispose();o.rider=null;o.pose=null;o.rideTime=0;
    }
    // Форма профессии (врач, повар…) надета поверх внешности и в look не входит.
    const uniforms=['farmer','builder','driver','doctor','cook'];
    const uniformId=v=>uniforms.includes(v)?v:'';
    function remote(msg){
        if(!msg||(names&&!Object.hasOwn(names,msg.model))||!Number.isFinite(msg.x)||!Number.isFinite(msg.z)||!Number.isFinite(msg.yaw))return;
        msg.name=safeName(msg.name);
        // фамилия семьи (family.js) — после ника
        if(msg.fam)msg.name=msg.name+' '+safeName(msg.fam);
        // своя большая компания (property.js, ступенька 6 лестницы бизнеса) — звезда у ника
        if(msg.star===1)msg.name='★ '+msg.name;
        let o=others.get(msg.id);
        if(!o){
            o={x:msg.x,z:msg.z,yaw:msg.yaw,tx:msg.x,tz:msg.z,tyaw:msg.yaw,anim:'idle',rate:24,model:msg.model,seen:0,actor:null,lookKey:null};
            others.set(msg.id,o);crowd?.add(msg.id,o);paintBadge();
        }
        // Внешность из редактора приходит время от времени; когда она меняется, жителя собираем заново.
        const uid=typeof msg.uid==='string'&&/^[0-9a-f-]{36}$/.test(msg.uid)?msg.uid:null;
        o.name=msg.name;o.uid=uid;
        if(msg.look!==undefined||!o.want||msg.model!==o.model){
            o.model=msg.model;
            crowd?.dress(o,msg.model,typeof PersonLook!=='undefined'&&msg.look?PersonLook.clean(msg.look):null,msg.look!==undefined);
        }
        crowd?.tag(o);
        o.canTalk=msg.social===1;
        o.uniform=uniformId(msg.job);
        // В машине: житель спрятан, рисуем его машину; вышел — машину убираем.
        const inCar=!!(netCars&&msg.car&&netCars.receive(msg.id,msg.car,msg.tune,msg.t));
        if(o.inCar&&!inCar)netCars?.drop(msg.id);
        o.inCar=inCar;
        const now=performance.now(),interval=(now-o.seen)/1000,anim=msg.anim||'idle';
        // Высота из пакета относится к концу отрезка. Пол берём под каждым
        // шагом только если отправитель действительно стоит на этом полу.
        const trip=unpackRide(msg.ride);
        if(o.trip?.kind!==trip?.kind)releaseRide(o);
        o.trip=trip;
        o.grounded=(!!trip||anim==='idle'||anim==='walk'||anim==='run'||anim==='sprint'||anim==='winded')&&
            (!Number.isFinite(msg.y)||Math.abs(msg.y-floor(msg.x,msg.z))<.065);
        const jump=crowd?.arrive(o,msg,interval,trip);
        if(jump&&(o.grounded||trip||o.slow)){
            o.x=msg.x;o.z=msg.z;o.yaw=msg.yaw;o.y=NaN;
            if(trip)releaseRide(o);
            if(o.stepping){o.gait.reset();o.stepping=false;}
        }
        Object.assign(o,{tx:msg.x,tz:msg.z,ty:msg.y,tyaw:msg.yaw,anim,rate:msg.rate||24,seen:now});
    }
    function drop(pid){
        const o=others.get(pid);if(!o)return;
        netCars?.drop(pid);crowd?.remove(o);
        others.delete(pid);paintBadge();
    }

    // ---------- shared house ----------
    const furnitureKey=furniture.storage,orchardKey='riverside.walk.orchard.v1';   // фруктовые деревья (plant-life.js)
    const readList=key=>{try{const v=JSON.parse(localStorage.getItem(key)||'[]');return Array.isArray(v)?v:[];}catch{return [];}};
    function snapshot(){
        let items=[];try{items=JSON.parse(localStorage.getItem(furnitureKey)||'[]');}catch{}
        return JSON.stringify({landscape:[...earth.landscape.values()],walls:[...earth.walls.values()],furniture:items,orchard:readList(orchardKey),beds:ownBeds()});
    }
    // Свои грядки для гостей: только то, что видно. Часы роста (lag) и здоровье округлены,
    // чтобы огород не отправлялся заново каждые несколько секунд.
    function ownBeds(){
        if(!H()?.lots||!earth.beds)return [];
        const out=[];
        for(const b of earth.beds.values()){
            if(b.remote||where(b)!=='mine')continue;
            const o={x:b.x,z:b.z};
            if(b.crop){o.crop=b.crop;o.planted=b.planted;o.covered=b.covered;if(b.watered)o.watered=b.watered;}
            if(b.lag)o.lag=Math.round(b.lag/60000)*60000;
            if(b.health!==undefined)o.health=Math.round(b.health*10)/10;
            for(const k of ['weeds','bugs','fed','hard','dead'])if(b[k])o[k]=b[k];
            out.push(o);
        }
        return out;
    }
    let synced=null,applying=false;
    // В гостях (hood.js) только смотрим: свой дом ждёт в своём районе, сюда ничего не пишем.
    const guest=!!hood?.visiting;
    // Что сервер уже знает (для mergeHouseJoin): запоминаем после каждой загрузки и записи.
    const seenKey='riverside.walk.house.seen.'+room;
    let seenNow=null;
    function readSeen(){
        if(seenNow)return seenNow;
        try{
            const v=JSON.parse(localStorage.getItem(seenKey)||'null');
            // До 22.12 здесь был только список мебели.
            if(Array.isArray(v))return {furniture:Object.fromEntries(v.map(k=>[k,true]))};
            return v&&typeof v==='object'?v:null;
        }catch{return null;}
    }
    function rememberSeen(d){if(guest)return;seenNow=houseSeen(d);try{localStorage.setItem(seenKey,JSON.stringify(seenNow));}catch{}}
    // base — что на самом деле лежит в базе. Раньше запоминали сам сведённый дом: если он до базы не
    // дошёл (пропала связь), при следующем входе новые вещи считались убранными и исчезали (31.12.2026).
    async function apply(data,base=data){
        applying=true;let touched=false;
        try{
            // Сосед полил грядку, а дома те же: мебель и стены заново не собираем.
            if(joined&&sameHouse({...data,beds:[]},{...JSON.parse(snapshot()),beds:[]})){
                rememberSeen(base);
                if(showBeds(data))earth.touch();
                return;
            }
            earth.landscape.clear();for(const b of data.landscape||[])if(Number.isInteger(b?.x)&&Number.isInteger(b?.z))earth.landscape.set(b.x+','+b.z,b);
            earth.walls.clear();for(const w of data.walls||[])if(w&&['x','z'].includes(w.axis))earth.walls.set(wallKey(w.x,w.z,w.axis),w);
            localStorage.setItem(furnitureKey,JSON.stringify(dropStray(data).furniture||[]));
            rememberSeen(base);
            localStorage.setItem(orchardKey,JSON.stringify(Array.isArray(data.orchard)?data.orchard:[]));globalThis.orchard?.reload();
            showBeds(data);
            const built=()=>JSON.stringify([[...earth.landscape.values()],[...earth.walls.values()]]),before=built();
            earth.touch();await furniture.reload();cottage.refreshWalls();
            touched=built()!==before;   // пока грузилась мебель, успели что-то построить
        }finally{applying=false;synced=touched?'':snapshot();}
    }
    const showBeds=data=>earth.setRemoteBeds?.(H()?.lots?(Array.isArray(data.beds)?data.beds:[]).filter(b=>where(b)==='other'):[]);
    // The first copy from the room is joined with what is saved on this device, so a house
    // built while offline or before the room was last saved is never wiped on the next visit:
    // anything the room lacks is added to it and saved back. Later updates from other
    // players replace the house as before.
    let joined=false;
    // Игрок сам снёс весь дом и продал вещи. Без этой отметки пустой дом при входе принимали
    // за очищенную память: дом возвращался, а монеты за снос оставались (22.12.2026).
    const razedKey='riverside.walk.house.razed.'+room;
    const razed=()=>{try{return localStorage.getItem(razedKey)==='1';}catch{return false;}};
    function markRazed(){
        if(!joined||applying||guest)return;
        const bare=!earth.landscape.size&&!earth.walls.size&&(localStorage.getItem(furnitureKey)||'[]')==='[]';
        if(bare!==razed())try{bare?localStorage.setItem(razedKey,'1'):localStorage.removeItem(razedKey);}catch{}
    }
    function mergeLocal(server){
        const local=fromElsewhere(JSON.parse(snapshot()));
        // Память устройства пустая (почистили браузер) — это не «всё продал».
        if(localStorage.getItem(furnitureKey)===null)delete local.furniture;
        if(localStorage.getItem(orchardKey)===null)delete local.orchard;
        if(!earth.landscape.size&&!earth.walls.size&&!local.furniture?.length&&!razed()){delete local.landscape;delete local.walls;}
        const ok={landscape:b=>Number.isInteger(b?.x)&&Number.isInteger(b?.z),walls:w=>w&&['x','z'].includes(w.axis),
            orchard:t=>Number.isFinite(t?.x)&&Number.isFinite(t?.z)};
        const clean={...server};
        for(const part in ok)clean[part]=(server[part]||[]).filter(ok[part]);
        // Что этот мир не смог поставить при загрузке, не считаем снесённым.
        const seen=readSeen();
        if(seen&&earth.unfit)for(const part of ['landscape','walls'])for(const k of earth.unfit)if(seen[part])delete seen[part][k];
        const data=dropStray(mergeHouseJoin(clean,local,where,seen));
        return {data,added:!sameHouse(data,server)};
    }
    // Чей дом лежит на устройстве: район и то, что старая версия игры в последний раз видела в riverside.
    // Своё в новый район переезжает (гость завёл аккаунт), а чужие дома прежнего района — нет.
    // Старая версия второго района не знает: если её открывали на этом устройстве, здесь лежит
    // дом из riverside, и верим только серверу.
    const placeKey='riverside.walk.house.place',oldKey='riverside.walk.house.seen.riverside';
    const oldSeen=()=>{try{const t=localStorage.getItem(oldKey);return t?houseSum(t):'';}catch{return '';}};
    function fromElsewhere(local){
        let was=null;try{was=JSON.parse(localStorage.getItem(placeKey)||'null');}catch{}
        const from=was?.room||'riverside';
        if(!hood?.home||room==='riverside'&&from===room)return local;
        if(from===room)return was.old===oldSeen()?local:{};
        let known=null;try{known=JSON.parse(localStorage.getItem('riverside.walk.house.seen.'+from)||'null');}catch{}
        for(const part of ['landscape','walls','furniture','orchard'])local[part]=(local[part]||[]).filter(o=>
            o&&(where(o)==='mine'||!Object.hasOwn(known?.[part]||{},houseEntryKey[part](o))));
        return local;
    }
    function rememberPlace(){
        if(!hood?.home||guest)return;
        try{room==='riverside'?localStorage.removeItem(placeKey):localStorage.setItem(placeKey,JSON.stringify({room,old:oldSeen()}));}catch{}
    }

    // ---------- дом по участкам (supabase/hoods.sql) ----------
    // parts — что лежит на сервере: участок → {rev,data}. byParts: null — ещё не знаем, есть ли на
    // сервере house_read; false — нет, тогда читаем и пишем общий ряд world_state, как раньше.
    const houseKinds=['landscape','walls','furniture','orchard','beds'];
    const parts=new Map();
    let byParts=typeof client.rpc==='function'?null:false;
    async function houseRpc(name,args){
        const {data,error}=await client.rpc(name,args);
        if(error&&(['PGRST202','42883','42P01'].includes(error.code)||/schema cache|does not exist/i.test(error.message||''))){byParts=false;return null;}
        if(error)throw error;
        byParts=true;return data;
    }
    // Дом района целиком; null — здесь ещё ничего нет. fresh — пришло ли что-то новое.
    let fresh=true;
    async function readHouse(only=null){
        if(byParts!==false){
            const known={};for(const [id,p] of parts)known[id]=p.rev;
            const got=await houseRpc('house_read',{p_room:room,p_known:known,p_only:only});
            if(byParts){
                fresh=!joined;
                for(const [id,p] of Object.entries(got||{}))if(p?.data&&typeof p.data==='object'){ownEcho(id,p.data);parts.set(id,p);fresh=true;}
                for(const [id,rev] of stale)if(!only||only.includes(id)||parts.get(id)?.rev>=rev)stale.delete(id);
                shared=null;return parts.size?whole():null;
            }
        }
        const {data,error}=await client.from('world_state').select('data').eq('id',room).maybeSingle();
        if(error)throw error;
        fresh=true;return data?.data||null;
    }
    // Сервер записал наш участок, а ответ до нас не дошёл. Узнаём свою же запись: иначе вещь, которую
    // потом переставили или продали здесь, показалась бы новой с другого устройства и раздвоилась.
    const tried=new Map();
    function ownEcho(id,data){
        const mine=tried.get(id);tried.delete(id);
        if(!mine||partText(mine)!==partText(data))return;
        const seen=readSeen(),was=houseSeen(parts.get(id)?.data),is=houseSeen(data);
        if(seen)for(const kind in is)if(seen[kind]){for(const k in was[kind])delete seen[kind][k];Object.assign(seen[kind],is[kind]);}
    }
    function whole(){
        const out={};
        for(const kind of houseKinds){
            const map=new Map();
            for(const p of parts.values())for(const o of Array.isArray(p.data[kind])?p.data[kind]:[])if(o)map.set(houseEntryKey[kind](o),o);
            out[kind]=[...map.values()];
        }
        return out;
    }
    const lotOf=(x,z)=>H()?.lots?.find(l=>x>=l.x0-.5&&x<=l.x1+.5&&z>=l.z0-.5&&z<=l.z1+.5)||null;
    const wallSides=w=>[lotOf(w.x,w.z),w.axis==='x'?lotOf(w.x,w.z-1):lotOf(w.x-1,w.z)];
    // Стены соседа на самой границе: край общий, но стена его.
    let shared=null;
    function neighbourWall(w){
        if(!byParts)return false;
        if(!shared){shared=new Set();for(const [id,p] of parts)if(id!=='land'&&!H().mine.has(id))for(const o of p.data.walls||[])shared.add(houseEntryKey.walls(o));}
        return shared.has(houseEntryKey.walls(w));
    }
    // Мой дом по участкам и ничья земля.
    function splitHouse(data){
        const mine=H().mine,out={land:{}};for(const id of mine)out[id]={};
        for(const kind of houseKinds)for(const o of data[kind]||[]){
            const w=o&&where(o);let id='land';
            if(!o||w==='other'||!w&&kind==='beds')continue;
            if(w==='mine'){
                const [a,b]=kind==='walls'?wallSides(o):[lotOf(Math.round(o.x),Math.round(o.z))];
                id=a&&mine.has(a.id)?a.id:b.id;
            }
            (out[id][kind]||=[]).push(o);
        }
        return out;
    }
    const partText=d=>houseKinds.map(k=>(d?.[k]||[]).map(houseText).sort().join('\n')).join('\f');
    // Отправить изменившиеся участки. Ничью землю мог поменять другой — тогда сводим и шлём ещё раз.
    // Сначала дочитываем свои участки: на другом устройстве под тем же ником (или у того же гостя)
    // могли построить, пока здесь не было связи. 31.12.2026: раньше телефон, вернувшись в сеть, писал
    // свой старый дом поверх правок планшета. leaving — игру закрывают, второй запрос уже не уйдёт:
    // шлём сразу, если связь не прерывалась, иначе правки ждут на устройстве до следующего входа.
    async function pushParts(leaving=false){
        if(!leaving){await readHouse([...H().mine,'land']);if(!byParts)return push();}
        if(fresh)synced='';   // пришло новое, а отправка может сорваться: сводим, даже если правку здесь отменят
        const sent=snapshot(),local=JSON.parse(sent);
        let data=byOwner(whole(),local),told={};
        for(let n=0;n<4;n++){
            const now=splitHouse(data),send={};
            for(const [id,d] of Object.entries(now))if(id!=='land'&&!denied.has(id)&&partText(d)!==partText(parts.get(id)?.data))send[id]=d;
            const land=partText(now.land)!==partText(parts.get('land')?.data)?now.land:null;
            if(!land&&!Object.keys(send).length)break;
            for(const [id,d] of Object.entries(send))tried.set(id,d);
            const got=await houseRpc('house_save',{p_room:room,p_parts:send,p_land:land,p_land_rev:parts.get('land')?.rev||0});
            if(!byParts)return push();
            for(const [id,rev] of Object.entries(got.revs||{})){parts.set(id,{rev,data:id==='land'?land:send[id]});told[id]=rev;tried.delete(id);}
            // Участок оказался чужим (или у гостя без аккаунта — хозяйским): больше его не шлём.
            for(const id of got.refused||[])if(id!=='land'){denied.add(id);if(H().server)H().load().catch(()=>{});}
            if(!got.land)break;
            parts.set('land',got.land);
            data=byOwner(whole(),local);
        }
        shared=null;misses=0;retryAt=0;sure=true;
        const base=whole(),now=snapshot(),news=!sameHouse(data,local);
        if(news)await apply(now===sent?data:afterSend(data,local,now),base);else rememberSeen(base);
        rememberPlace();
        synced=now===sent?(news?synced:sent):'';
        tellSoon(told);
        return true;
    }
    // Сообщить соседям, какие участки поменялись. Когда людей много, несколько сохранений подряд
    // уходят одним сообщением (до 6 с): каждое сообщение сервер рассылает всем в районе.
    const untold={};
    let tellTimer=null;
    function tellSoon(told){
        Object.assign(untold,told);
        const now=others.size<4||document.visibilityState==='hidden';
        if(tellTimer&&!now||!Object.keys(untold).length)return;
        const tell=()=>{
            clearTimeout(tellTimer);tellTimer=null;
            channel.send({type:'broadcast',event:'house',payload:{id,parts:{...untold}}});
            for(const k in untold)delete untold[k];
        };
        if(now)tell();else tellTimer=setTimeout(tell,Math.min(6000,others.size*150));
    }
    const denied=new Set();
    // Сосед сохранил дом. Когда людей мало, дочитываем сразу. Когда много — вразброс (до 6 с), чтобы
    // не ударить по базе всем вместе, и сначала только дома рядом: дальних отсюда не видно, они
    // подождут до минуты или пока игрок к ним не подойдёт.
    const stale=new Map();   // участок → новый номер, который мы ещё не прочитали
    let houseTimer=null,farAt=0;
    const lotNear=id=>{
        const l=H()?.lots?.find(l=>l.id===id),p=l&&self?.();
        return !p||Math.hypot(Math.max(l.x0-p.x,0,p.x-l.x1),Math.max(l.z0-p.z,0,p.z-l.z1))<120;
    };
    function houseNews(m){
        if(!plotsKnown())return;
        const told=byParts&&m?.parts&&typeof m.parts==='object'?Object.entries(m.parts).slice(0,45).filter(([,rev])=>Number.isSafeInteger(rev)):null;
        if(!told?.length){readSoon(null);return;}   // сохранила старая версия игры: что поменялось, не сказано
        for(const [k,rev] of told)if(!(parts.get(k)?.rev>=rev))stale.set(k,rev);
        readStale();
    }
    function readStale(){
        if(!stale.size||houseTimer)return;
        const now=Date.now(),near=[...stale.keys()].some(lotNear);
        if(others.size>=4&&!near&&now<(farAt||=now+30000+Math.random()*30000))return;
        const far=others.size<4||farAt&&now>=farAt;
        readSoon(()=>{if(far)farAt=0;return far?null:[...stale.keys()].filter(lotNear);});
    }
    function readSoon(only){
        if(houseTimer)return;
        const load=()=>{
            houseTimer=null;
            const ids=only&&only();
            if(!ids||ids.length)inTurn(()=>pull(ids)).catch(()=>{});
        };
        if(others.size<4)load();else houseTimer=setTimeout(load,Math.random()*Math.min(6000,others.size*150));
    }
    // В районе ещё ничего не построено.
    async function first(){
        const local=dropStray(fromElsewhere(JSON.parse(snapshot())));
        if(hood?.home&&!sameHouse(local,JSON.parse(snapshot())))await apply(local);
        // В базе пусто: прежние отметки «это там уже было» больше не верны, иначе дом показался бы снесённым.
        rememberSeen({});
        synced='';joined=true;rememberPlace();await push();
    }
    async function pull(only=null){
        const data={data:await readHouse(joined?only:null)};
        sure=true;
        if(guest){if(fresh&&data.data)await apply(data.data);joined=true;return;}
        if(joined&&!fresh)return;
        if(!joined){
            // a spare copy of this device's house, just in case
            try{localStorage.setItem('riverside.walk.house.backup',snapshot());}catch{}
            if(data?.data){
                const merged=mergeLocal(data.data);
                earth.unfit?.clear();await apply(merged.data,data.data);joined=true;rememberPlace();if(merged.added)synced='';
                if(merged.added||earth.dropStarterGarden?.()){earth.touch();await push();}
            }else{await first();}
            return;
        }
        if(data?.data){
            // Своё, ещё не отправленное, не затираем чужим сохранением.
            const dirty=synced!==null&&snapshot()!==synced&&H()?.lots;
            await apply(dirty?byOwner(data.data,JSON.parse(snapshot())):data.data,data.data);
            if(dirty)synced='';   // своё ещё нужно отправить: таймер ниже это сделает
            if(earth.dropStarterGarden?.()){earth.touch();await push();}
        }
        else{rememberSeen({});synced='';await push();}
    }
    // Каждый хозяин отвечает за свои участки (homestead.js). Раньше игра отправляла весь
    // общий дом целиком, и если двое строили одновременно, последний стирал постройку первого.
    // Теперь при сохранении берём из базы всё чужое, а своё — с устройства; после записи
    // проверяем, что своё дошло (если кто-то записал в ту же секунду, отправляем ещё раз).
    function H(){return globalThis.Homestead;}
    function myLot(x,z){
        const h=H();if(!h?.lots)return false;
        const l=h.lots.find(l=>x>=l.x0-.5&&x<=l.x1+.5&&z>=l.z0-.5&&z<=l.z1+.5);
        return l?h.mine.has(l.id)?'mine':'other':false;
    }
    function where(o){
        const x=Math.round(o?.x??NaN),z=Math.round(o?.z??NaN),a=myLot(x,z);
        // Стена — край между двумя клетками: своя, если хоть одна из клеток своя.
        if((o?.axis==='x'||o?.axis==='z')&&neighbourWall(o))return 'other';
        if(a!=='mine'&&(o?.axis==='x'||o?.axis==='z')){const b=o.axis==='x'?myLot(x,z-1):myLot(x-1,z);if(b==='mine')return b;return a||b;}
        return a;
    }
    // 20.12.2026: ничья мебель на дне реки (диван и кровать в точке 0,0) из общего мира выбрасывается.
    const dropStray=d=>d&&Array.isArray(d.furniture)&&globalThis.landStray?{...d,furniture:d.furniture.filter(f=>!globalThis.landStray(f?.x,f?.z))}:d;
    const byOwner=(server,local)=>dropStray(mergeHouseByOwner(server,local,where,readSeen()));
    // Пока шла отправка, игрок строил дальше: общее начало для сведения — то, что отправляли.
    const afterSend=(data,sent,now)=>dropStray(mergeHouseByOwner(data,JSON.parse(now),where,houseSeen(sent)));
    const entryKey=houseEntryKey;
    const mineOnly=d=>JSON.stringify(['landscape','walls','furniture','orchard','beds'].map(p=>(d?.[p]||[]).filter(o=>where(o)==='mine').map(entryKey[p]).sort()));
    // Отправить дом. Возвращает, дошло ли. Пока идёт отправка, игрок может строить дальше:
    // такие правки остаются «неотправленными» и уходят следующим разом.
    async function push(again=0,leaving=false){
        if(guest)return true;
        if(byParts&&H()?.lots)return pushParts(leaving);
        const sent=snapshot(),local=JSON.parse(sent);
        let data=local;
        if(H()?.lots){
            const {data:row,error}=await client.from('world_state').select('data').eq('id',room).maybeSingle();
            if(error)return missed();
            // Проверка после записи (again): своё только что отправили, в базе его затёрли — берём с устройства.
            if(row?.data)data=again?dropStray(mergeHouseByOwner(row.data,local,where,{...readSeen(),landscape:null,walls:null,furniture:null,orchard:null})):byOwner(row.data,local);
        }
        const {error}=await client.from('world_state').upsert({id:room,data,author:id,updated_at:new Date().toISOString()});
        if(error)return missed();
        misses=0;retryAt=0;sure=true;
        const now=snapshot(),news=!sameHouse(data,local);
        if(news)await apply(now===sent?data:afterSend(data,local,now),data);else rememberSeen(data);
        synced=now===sent?(news?synced:sent):'';
        channel.send({type:'broadcast',event:'house',payload:{id}});
        if(H()?.lots&&again<2)setTimeout(()=>inTurn(async()=>{
            const {data:row}=await client.from('world_state').select('data').eq('id',room).maybeSingle();
            if(row?.data&&mineOnly(row.data)!==mineOnly(JSON.parse(snapshot())))await push(again+1);
        }).catch(()=>{}),900+Math.random()*900);
        return true;
    }
    // Загрузки и отправки идут по очереди: две сразу путали, что уже отправлено.
    let queue=Promise.resolve(),working=0;
    function inTurn(job){
        working++;
        const next=queue.then(job).finally(()=>{working--;});
        queue=next.catch(()=>{});
        return next;
    }
    // Сервер не ответил: пробуем снова через 3, 6, 12… секунд, не чаще раза в полминуты.
    let misses=0,retryAt=0;
    // Связь с прошлого ответа сервера не прерывалась: дом на устройстве сведён со всем, что есть в базе.
    let sure=false;
    globalThis.addEventListener?.('offline',()=>{sure=false;});
    function missed(){misses++;sure=false;retryAt=Date.now()+Math.min(30000,3000*2**(misses-1));return false;}
    // Чей участок, знаем только после ответа сервера участков. Раньше этого дом не сводим:
    // своё показалось бы чужим, и снесённое вернулось бы из базы.
    const plotsKnown=()=>{const h=H();return !h?.lots||!h.server||h.loaded;};
    const unsent=()=>joined&&!guest&&!applying&&snapshot()!==synced;
    // 21.12.2026: уходят из игры сразу после перестановки — отправляем, не дожидаясь таймера.
    const flush=()=>{markRazed();tellSoon({});if(online&&sure&&unsent())(working?inTurn(()=>sure&&push(0,true)):push(0,true)).catch(missed);};
    globalThis.addEventListener?.('pagehide',flush);
    document.addEventListener?.('visibilitychange',()=>{if(document.visibilityState==='hidden')flush();});
    // 22.12.2026: раньше таймер отправки (700 мс) каждые 600 мс ставился заново и не срабатывал
    // никогда, дом уходил на сервер только при выходе. Теперь: стройка затихла на один шаг — отправляем,
    // а если строят без остановки — раз в 4 секунды.
    let last=null,since=0;
    setInterval(()=>{
        paintLost();markRazed();
        if(!online||applying||working||Date.now()<retryAt)return;
        if(!joined){if(plotsKnown())inTurn(()=>pull()).catch(missed);return;}
        readStale();
        if(guest)return;
        const s=snapshot();
        if(s===synced){last=s;since=0;return;}
        since||=Date.now();
        if(s===last||Date.now()-since>4000){since=0;inTurn(()=>push()).catch(missed);}
        last=s;
    },600);
    // «Сохранить» в меню (progress.js): true — дом точно на сервере.
    // last — игру сейчас остановят, живого канала можно не ждать.
    globalThis.walkSaveHouse=async(last=false)=>{
        if(guest)return true;
        if(!online&&!last||!joined)return false;
        await queue;
        return unsent()?!!await inTurn(()=>push()).catch(()=>false):true;
    };
    // Нет связи посреди игры: маленький значок-картинка сверху. Сам пропадает, когда связь вернулась.
    let lostIcon=null,lostSince=Date.now();
    function paintLost(){
        const lost=globalThis.navigator?.onLine===false||!online||misses>1;
        if(!lost)lostSince=0;else lostSince||=Date.now();
        const show=lost&&!parked&&Date.now()-lostSince>8000&&!document.getElementById?.('home-net-chip');
        if(!!lostIcon===show)return;
        if(!show){lostIcon.remove();lostIcon=null;return;}
        lostIcon=document.createElement('div');lostIcon.id='net-lost';lostIcon.textContent='📡';
        lostIcon.title='Нет связи. Играть можно, всё сохранится на этом устройстве';
        lostIcon.setAttribute('role','img');lostIcon.setAttribute('aria-label',lostIcon.title);
        document.body.append(lostIcon);
    }
    // Игру открыли в другом месте (progress.js): эта вкладка замолкает и уходит из мира.
    let parked=false;
    globalThis.addEventListener?.('walk:parked',()=>{parked=true;online=false;retryAt=Infinity;live?.stop();client.removeAllChannels?.();});

    // ---------- connection ----------
    // Канал района room:<район> несёт только «дом изменился». Люди — в живых каналах net-live.js.
    // Без net-live.js (не загрузился) всё идёт через канал района, как раньше.
    const channel=client.channel('room:'+room,{config:{broadcast:{self:false},presence:{key:id}}});
    let onTalk;
    const hear={
        social(payload){
            if(payload?.to===id&&payload.from!==id&&typeof payload.from==='string'&&others.get(payload.from)?.canTalk&&!hidden(payload.from)){
                crowd?.meet(others.get(payload.from));
                onTalk?.(payload.from,payload);
            }
        },
    // 21.12 (T8): блокировка 🚫 убирает игрока из мира с обеих сторон. Кто заблокировал, тот
    // время от времени шлёт заблокированному «не показывай меня» — и они больше не видят друг друга.
        shun(payload){if(payload?.to===id&&typeof payload.from==='string'&&payload.from!==id)shunned.add(payload.from);},
        pos(payload){remote(payload);},
        drop
    };
    const live=typeof createNetLive==='function'?createNetLive({client,id,hood:room,where:self,
        friends:me?{uids:()=>[...friendsApi?.friendIds||[]],
            copies:(zone,hood)=>(friendsApi?.wheres?.()||[]).filter(f=>f.zone===zone&&(zone==='city'||f.hood===hood)&&Date.now()-f.at<70000).map(f=>f.copy),
            tell:tellFriends}:null,
        on:{...hear,busy:()=>race?.racing,count:()=>paintBadge()}}):null;
    // Друзьям — где я: одна копия города на всех друзей и точка на карте. Издалека — раз в 30 с.
    function tellFriends(place){
        const s=self();
        if(place)friendsApi?.tellWhere?.({...place,x:Math.round(s.x),z:Math.round(s.z),model:s.model});
    }
    if(!live){
        for(const event of ['social','shun','pos'])channel.on('broadcast',{event},({payload})=>hear[event](payload));
        channel.on('presence',{event:'leave'},({key})=>drop(key));
    }
    // Свёрнутая игра дом не перезагружает: сделает это один раз, когда её откроют.
    let staleHouse=false,hiddenAt=Infinity;
    channel.on('broadcast',{event:'house'},({payload}={})=>{
        if(document.hidden){staleHouse=true;return;}
        houseNews(payload);
    });
    document.addEventListener?.('visibilitychange',()=>{
        if(parked)return;
        live?.hide(document.hidden);
        // Планшет спал: пока экран был погашен, сообщения о доме могли не дойти. Спрашиваем сервер.
        if(document.hidden){hiddenAt=Date.now();return;}
        const slept=Date.now()-hiddenAt>15000;
        if(slept)sure=false;
        if(staleHouse||slept){staleHouse=false;if(online&&plotsKnown())inTurn(()=>pull()).catch(()=>{});}
    });
    channel.subscribe(async status=>{
        if(status==='SUBSCRIBED'){
            if(parked)return;
            online=true;retryAt=misses=0;paintBadge();if(!live)channel.track({at:Date.now()});
            // Участки ещё не пришли — таймер выше загрузит дом, как только узнаем, где чьё.
            if(plotsKnown())try{await inTurn(()=>pull());}catch(e){missed();console.warn('net',e);}
        }else if(status==='CHANNEL_ERROR'||status==='TIMED_OUT'||status==='CLOSED'){online=sure=false;paintBadge();}
    });

    // ---------- живые гонки (race-net.js): свой канал race:<комната>-<трасса> ----------
    const nick=()=>safeName((typeof ResidentChoice!=='undefined'&&ResidentChoice.nick)||names?.[self().model]);
    const race=typeof createRaceNet==='function'?createRaceNet({client,room:()=>live?.name||room,id,name:nick,car:()=>car?.()||null,
        feedCar(pid,data,tune,time){
            const o=others.get(pid);
            if(!o||!netCars?.receive(pid,data,tune,time))return;
            o.inCar=true;crowd?.racing(o);
        },rivalCar:pid=>netCars?.solid?.(pid)}):null;
    globalThis.RaceNet=race;

    // ---------- friends and voice (friends.js) ----------
    const friendsApi=typeof createFriends==='function'?createFriends({client,me,onWhere:p=>live?.friendAt(p),
        people:()=>[...others].filter(([pid])=>!shunned.has(pid)).map(([,o])=>({uid:o.uid,name:o.name,model:o.model}))}):null;

    const sayTo=(event,payload)=>live?live.send(event,payload):channel.send({type:'broadcast',event,payload});

    // ---------- every frame ----------
    let lastSend=0,lastTry=0,lastSent='',lastLook=0,lookText='',lastTune='',lastTuneAt=0,lastShun=0,lastLookSent=0;
    function update(dt){
        const now=performance.now();
        race?.update();
        if(live&&!parked){
            live.update();
            if(friendsApi?.toldAt&&Date.now()-friendsApi.toldAt>30000)tellFriends(live.place);
        }
        // Как часто слать, решает net-live.js по числу людей рядом: до трёх — 8 раз/с.
        // В гонке машину видно по каналу гонки 5 раз/с, а в общий канал — раз в секунду (лимит Supabase).
        if((live?live.ready:online)&&now-lastTry>=120){
            lastTry=now;
            const s=self();
            const msg={id,social:1,x:+s.x.toFixed(2),y:+s.y.toFixed(2),z:+s.z.toFixed(2),yaw:+s.yaw.toFixed(2),anim:s.anim,rate:Math.round(s.rate),model:s.model,uid:me||undefined,name:(typeof ResidentChoice!=='undefined'&&ResidentChoice.nick)||names[s.model]||'Гость',fam:(typeof Family!=='undefined'&&Family.surname)||undefined,star:globalThis.BizCompany?.()?1:undefined};
            const job=uniformId(uniform?.());
            if(job)msg.job=job;
            const transport=packRide(ride?.snapshot?.());
            if(transport)msg.ride=transport;
            // Своя машина (street-cars.js): место, наклон, руль, фары; тюнинг — раз в 3 с или сразу после смены.
            const drive=car?.()||null,wheels=drive&&typeof packNetCar==='function'?packNetCar(drive):null;
            if(wheels){
                msg.car=wheels;msg.t=Date.now();
                const tune=JSON.stringify(drive.tune||{});
                if(tune!==lastTune||now-lastTuneAt>3000){msg.tune=drive.tune||{};lastTune=tune;lastTuneAt=now;}
            }else lastTune='';
            const key=msg.x+','+msg.z+','+msg.yaw+','+msg.anim+','+(transport||'')+','+(wheels||'')+','+job;
            const moved=key!==lastSent,fresh=!!live?.wantLook;
            const gap=Math.max(race?.racing?1000:0,live?live.period(moved?wheels||transport?2:1:0):moved?120:1500);
            if(fresh||now-lastSend>=gap){
                // Внешность (большая) — когда зашёл новичок, после смены и на всякий случай раз в минуту.
                if(fresh||now-lastLook>3000){
                    const mine=(look&&look())||null,text=JSON.stringify(mine);
                    if(!live||fresh||text!==lookText||now-lastLookSent>60000){msg.look=mine;lookText=text;lastLookSent=now;}
                    lastLook=now;live?.lookSent();
                    if(fresh&&wheels)msg.tune=drive.tune||{};
                }
                if(moved&&gap>250)msg.p=gap;   // следующая позиция через столько мс (net-crowd.js)
                if(live)live.send('pos',msg);else channel.send({type:'broadcast',event:'pos',payload:msg});
                lastSent=key;lastSend=now;
            }
        }
        netCars?.update(dt);
        if(others.size)crowd?.update(dt);
        const viewer=others.size&&self();
        if(online&&now-lastShun>2000){
            lastShun=now;
            for(const [pid,o] of others)if(o.uid&&friendsApi?.isBlocked?.(o.uid))sayTo('shun',{to:pid,from:id});
        }
        for(const [pid,o] of others){
            if(now-o.seen>8000){drop(pid);continue;}
            if(!crowd)continue;
            if(hidden(pid)){
                if(o.actor)o.actor.body.visible=false;if(o.tag)o.tag.visible=false;
                const m=netCars?.car(pid)?.mesh;if(m)m.visible=false;
                o.blockHidden=true;continue;
            }
            if(o.blockHidden){o.blockHidden=false;if(o.actor)o.actor.body.visible=!o.inCar;if(o.tag)o.tag.visible=true;const m=netCars?.car(pid)?.mesh;if(m)m.visible=true;}
            const x=o.x,z=o.z;
            const k=crowd.share(o,dt);
            o.x+=(o.tx-o.x)*k;o.z+=(o.tz-o.z)*k;
            let d=o.tyaw-o.yaw;d=Math.atan2(Math.sin(d),Math.cos(d));o.yaw+=d*k;
            if(o.inCar){
                if(o.actor)o.actor.body.visible=false;
                o.carHidden=true;
                const m=netCars.car(pid)?.mesh;
                if(o.tag&&m)o.tag.position.set(m.position.x,m.position.y+2.4,m.position.z);
                continue;
            }
            if(!o.actor)continue;
            if(o.carHidden){o.actor.body.visible=true;o.carHidden=false;}
            // Жилет кроится по видимой одежде, поэтому не раньше, чем житель показан.
            o.wear?.(o.uniform);
            const ground=o.grounded||!Number.isFinite(o.ty)?floor(o.x,o.z):null;
            // Разные постройки у игроков не должны переносить гостя на чужой этаж.
            const onFloor=o.grounded&&(!Number.isFinite(o.ty)||
                Math.abs(ground-o.ty)<.08+.7*Math.hypot(o.tx-o.x,o.tz-o.z));
            let y=onFloor||!Number.isFinite(o.ty)?ground:o.ty;
            if(o.slow&&!onFloor&&Number.isFinite(o.y))y=o.y+(y-o.y)*k;
            o.y=y;
            o.actor.body.position.set(o.x,y,o.z);o.actor.body.rotation.y=o.yaw;
            // Кто за кадром или далеко в толпе, тот меняет позу реже: beat — время с прошлой позы, 0 — не сейчас.
            o.path=(o.path||0)+Math.hypot(o.x-x,o.z-z);
            const beat=crowd.beat(o,dt),near=crowd.near(o,viewer)&&beat<=dt+.02;
            const speed=beat>0?o.path/beat:0;
            if(beat)o.path=0;
            if(o.trip){
                if(o.stepping){o.gait.reset();o.stepping=false;}
                if(!o.rider){
                    o.actor.body.rotation.order='YXZ';
                    o.rider=ride.guest(o.actor,o.trip.kind);
                    o.pose={...o.trip};
                    o.rideTime=0;
                }
                // Угол и ноги проходят ту же долю пути, что и герой.
                // Циклическая фаза переходит через ноль без оборота назад.
                const pose=o.pose,target=o.trip;
                pose.pedaling=target.pedaling;pose.braking=target.braking;
                pose.steer+=(target.steer-pose.steer)*k;
                const angle=target.phase-pose.phase;
                const delta=target.pedaling?(angle+turn)%turn:Math.atan2(Math.sin(angle),Math.cos(angle));
                pose.phase=(pose.phase+delta*k+turn)%turn;
                // Вдали оставляем плавное перемещение, реже решаем суставы.
                o.rideTime+=dt;
                if(beat&&(near||o.rideTime>=.08)){
                    // За секунду педали делают больше оборота: фаза из сообщения уже не годится, крутим по скорости.
                    o.rider.update(o.rideTime,dt>0?Math.hypot(o.x-x,o.z-z)/dt:0,
                        onFloor?floor:()=>y,o.slow&&pose.pedaling?{...pose,phase:undefined}:pose);
                    o.rideTime=0;
                }
                o.tag.position.set(o.x,y+2.15,o.z);
                continue;
            }
            if(o.skating&&!globalThis.IceSkates?.inside(o.x,o.z)){o.skating=false;SeasonPark.barefoot(o.actor);}
            o.tag.position.set(o.x,y+2.15,o.z);
            if(!beat)continue;
            // Вблизи согласуем шаг с реальным перемещением на экране.
            // Вдали не тратим время кадра на решение суставов обеих ног.
            if(onFloor&&globalThis.IceSkates?.inside(o.x,o.z)){
                // На катке в парке друзья тоже едут на коньках (season-park.js).
                if(o.stepping){o.gait?.reset();o.stepping=false;}
                o.skating=true;globalThis.IceSkates.other(o.actor,beat,speed);
            }else if(onFloor&&o.gait&&near){
                o.gait.update(beat,speed);
                o.stepping=true;
                // Друг выдохся после быстрого бега: видно, как он переводит дух (sprint.js).
                const tired=o.anim==='winded'?1:0;
                o.bend=(o.bend||0)+(tired-(o.bend||0))*(1-Math.exp(-beat*5));
                if(o.bend>.004)(o.winded??=createWindedPose(o.actor)).update(beat,o.bend,o.bend);
            }else{
                if(o.stepping){o.gait.reset();o.stepping=false;}
                o.actor.play(crowd.clip(o,speed),o.rate,beat);
            }
        }
    }
    // Объятия из семей: партнёр на моём экране тоже обнимает (или берёт за руку).
    addEventListener('riverside:hug',e=>{
        const d=e.detail||{};
        for(const o of others.values())if(d.withUid&&o.uid===d.withUid){crowd?.meet(o);o.actor?.gesture?.(d.kind==='hand'?'hand':'hug');}
    });
    // Рядом (своя копия) и друзья из других мест: из города любого района, из долины — своего.
    const people=()=>{
        const near=[...others].filter(([pid])=>!hidden(pid)).map(([,o])=>({name:o.name||'Гость',uid:o.uid,model:o.model,friend:!!(o.uid&&friendsApi?.isFriend(o.uid)),x:o.x,z:o.z,yaw:o.yaw}));
        const seen=new Set(near.map(p=>p.uid));
        for(const f of live&&friendsApi?.wheres?.()||[])if(!seen.has(f.uid)&&Date.now()-f.at<70000&&(f.zone==='city'||f.hood===room))
            near.push({name:f.name,uid:f.uid,model:f.model,friend:true,x:f.x,z:f.z,yaw:0,far:true});
        return near;
    };
    window.riversidePeople=people;   // for «Карта мира» (frontier.js)
    const seenFor=live?8000:4000;   // стоящий в людной копии шлёт раз в 3,5 с
    function socialTargets(){
        const list=[];
        if(live?live.ready:online)for(const [pid,o] of others){
            if(!o.actor||performance.now()-o.seen>seenFor||hidden(pid))continue;
            list.push({id:'net:'+pid,pid,canTalk:o.canTalk,name:o.name,model:o.model,
                actor:o.actor,body:o.actor.body,height:o.actor.height});
        }
        return list;
    }
    function sendSocial(to,msg){
        if(!(live?live.ready:online)||!others.get(to)?.canTalk)return;
        crowd?.meet(others.get(to));
        sayTo('social',{...msg,to,from:id});
    }
    function companionActor(uid){
        for(const [pid,o] of others)if(uid&&o.uid===uid&&o.actor?.body.visible&&!o.inCar&&
            !hidden(pid)&&performance.now()-o.seen<seenFor)return o.actor;
    }
    return {update,companionActor,useCar(fn,trail){car=fn;if(trail)tyres=trail;},socialTargets,sendSocial,onSocial(fn){onTalk=fn;},get online(){return online;},crowd,get players(){return others.size+1;},
        get people(){return people();},get friendIds(){return friendsApi?.friendIds||new Set();}};
}
