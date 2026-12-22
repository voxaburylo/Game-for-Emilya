'use strict';

// Playing together over the internet. Every open game joins one room (the link's
// ?room=…, «riverside» by default) on the game's own Supabase project:
//  - each player sends where their resident stands, which way they face and what they
//    are doing about eight times a second; the others draw that resident walking there;
//  - the house (foundations, walls, floors, wallpaper) and the furniture are one shared
//    copy kept in the room's row; whoever changes it saves the row and tells the others,
//    who load it. Each owner is in charge of their own plots: a save takes their own
//    plots from the device and everyone else's from the row (mergeHouseByOwner).
// Coins, the harvest in the bag and tools stay each player's own. Garden beds are shown
// to everyone: each owner sends their own beds, the others only look (earth.setRemoteBeds).
const NET_URL='https://wvbqkedzsijveyhuldqp.supabase.co';
const NET_KEY='sb_publishable_6G_lLbkUOuX2kiDDNb3mtg_4_0bcFxn';

// Общий дом комнаты собирается по хозяевам участков: своё (owner(o)==='mine') берётся
// с устройства, чужое — из базы, ничьё (вне участков) — из базы плюс новое с устройства.
// 20.12.2026: место и поворот округляем (ступеньки дублировались из-за 26.9 и 26.8999999,
// душ — из-за поворота 3π вместо π).
const houseRound=v=>Math.round((+v||0)*100)/100;
const houseEntryKey={beds:b=>b.x+','+b.z,landscape:b=>b.x+','+b.z,walls:w=>w.x+','+w.z+','+w.axis,furniture:i=>[i?.id,houseRound(i?.x),houseRound(i?.z),houseRound((((+i?.rot||0)%(2*Math.PI))+2*Math.PI)%(2*Math.PI))].join('|'),orchard:t=>t.x+','+t.z};
function mergeHouseByOwner(server,local,owner){
    const out={};
    for(const part of ['landscape','walls','furniture','orchard','beds']){
        const key=houseEntryKey[part],map=new Map();
        if(part==='beds'){
            // Грядки только на участках: свои с устройства, чужие из базы, ничьих не бывает.
            for(const o of server?.beds||[])if(o&&owner(o)==='other')map.set(key(o),o);
            for(const o of local?.beds||[])if(o&&owner(o)==='mine')map.set(key(o),o);
            out.beds=[...map.values()];continue;
        }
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

// 21.12.2026 «после перезахода мебель в другом месте / одна на другой»: вещь переставили,
// а до сервера это не дошло (вышли из игры за секунду, пропала связь). При входе старое место
// бралось из базы, а новое — с устройства как «новая вещь»: две кровати рядом, одна на другой.
// Теперь: вещь, которую сервер уже видел (seen), а на устройстве её на том месте больше нет,
// и такая же вещь стоит на новом месте — её переставили здесь: старую копию из базы не берём.
// Вещь с устройства, которую сервер ещё не видел, добавляем (новая или переставленная).
// Вещь, которую сервер видел, а сейчас в базе её нет, — её переставили с другого устройства:
// не возвращаем (20.12, «душ раздвоился»).
function mergeLocalFurniture(server,local,seen){
    const key=houseEntryKey.furniture,items=new Map(),mine=new Set((local||[]).map(key));
    // Новые места с устройства (сервер их ещё не видел), по видам вещей: сколько штук переехало.
    const moved=new Map();
    for(const i of local||[]){const k=key(i);if(seen&&!seen.has(k))moved.set(i?.id,(moved.get(i?.id)||0)+1);}
    let added=0;
    for(const i of server||[]){
        const k=key(i);
        // Сервер видел вещь здесь, на устройстве её тут нет, а такая же вещь стоит на новом месте —
        // её переставили на этом устройстве. Старое место не берём (одна за одну, чтобы при
        // пустой памяти устройства дом не опустел).
        if(seen?.has(k)&&!mine.has(k)&&moved.get(i?.id)>0){moved.set(i.id,moved.get(i.id)-1);added++;continue;}
        items.set(k,i);
    }
    for(const i of local||[]){const k=key(i);if(!items.has(k)&&!seen?.has(k)){items.set(k,i);added++;}}
    return {furniture:[...items.values()],added};
}

function createNet(THREE,scene,{earth,cottage,furniture,loadResident,floor,self,names,look,ride,car}){
    const params=new URLSearchParams(location.search);
    if(params.get('online')==='0'||typeof supabase==='undefined')return {update(){},people:[],friendIds:new Set()};
    const room=(params.get('room')||'riverside').toLowerCase().replace(/[^a-z0-9-]/g,'').slice(0,40)||'riverside';
    const id=Math.random().toString(36).slice(2,10);
    // one connection for everything; with an account (account.js) it is the signed-in one
    const client=(typeof Account!=='undefined'&&Account.client)||supabase.createClient(NET_URL,NET_KEY,{auth:{persistSession:false},realtime:{params:{eventsPerSecond:20}}});
    const me=(typeof Account!=='undefined'&&Account.signedIn&&Account.id)||null;

    // ---------- badge ----------
    const badge=document.createElement('button');badge.type='button';badge.id='net-badge';badge.textContent='🌐 Подключаемся…';
    document.body.append(badge);
    const css=document.createElement('style');css.textContent=`#net-badge{position:fixed;left:50%;transform:translateX(-50%);top:max(10px,env(safe-area-inset-top));z-index:6;
      padding:6px 12px;border-radius:999px;border:1px solid #cfd6c6;background:#fbfaf5ee;color:#24302a;font:600 13px system-ui;box-shadow:0 2px 8px #0002}
      body:has(#landscape-menu:not([hidden])) #net-badge{display:none}`;
    document.head.append(css);
    let online=false;
    const paintBadge=()=>{badge.textContent=online?`🌐 В игре: ${others.size+1} · Пригласить`:'🌐 Нет связи';};
    badge.onclick=async()=>{
        const link=location.origin+location.pathname+(room==='riverside'?'':'?room='+room);
        try{if(navigator.share)await navigator.share({title:'Прибрежный район',text:'Заходи ко мне в игру!',url:link});
            else{await navigator.clipboard.writeText(link);badge.textContent='🔗 Ссылка скопирована';setTimeout(paintBadge,1800);}}catch{}
    };

    // ---------- other players ----------
    const others=new Map();
    const shunned=new Set();   // игроки (pid), которые меня заблокировали
    function hidden(pid){const o=others.get(pid);return shunned.has(pid)||!!(o?.uid&&friendsApi?.isBlocked?.(o.uid));}
    // Чужие машины с тюнингом (net-cars.js): без физики, плавно по снимкам.
    let tyres=null;   // колея (tyre-tracks.js через трактор): чужие машины тоже оставляют следы
    const netCars=typeof createNetCars==='function'?createNetCars(THREE,scene,{tyres:()=>tyres,ground:floor}):null;
    // 21.12 (T8): ник крупнее и с тёмной обводкой (виден на светлой траве); у друга — зелёная плашка с 💚.
    function nameTag(text,friend=false){
        if(friend)text='💚 '+text;
        const c=document.createElement('canvas');c.width=256;c.height=64;const g=c.getContext('2d');
        g.font='700 30px system-ui';const w=Math.min(250,g.measureText(text).width+28);
        g.fillStyle=friend?'rgba(47,143,78,.95)':'rgba(251,250,245,.95)';g.beginPath();g.roundRect((256-w)/2,10,w,44,22);g.fill();
        if(g.stroke){g.lineWidth=3;g.strokeStyle=friend?'#1c5a31':'rgba(25,62,51,.55)';g.stroke();}
        g.fillStyle=friend?'#fff':'#193e33';g.textAlign='center';g.textBaseline='middle';g.fillText(text,128,32,w-20);
        const s=new THREE.Sprite(new THREE.SpriteMaterial({map:new THREE.CanvasTexture(c),depthTest:false,transparent:true}));
        s.scale.set(1.5,.375,1);s.renderOrder=10;s.friendTag=friend;return s;
    }
    const isFriendUid=uid=>!!(uid&&friendsApi?.isFriend?.(uid));
    // Names come from other players' games, so keep only plain short text.
    // Ник — имя: ui/uk.js его не переводит («Лиса» остаётся «Лиса», T8 21.12).
    const safeName=text=>{const n=String(text||'').replace(/[\u0000-\u001f<>&"'`]/g,'').replace(/\s+/g,' ').trim().slice(0,16)||'Гость';globalThis.ukKeep?.(n);return n;};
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
    function releaseTag(o){
        if(!o.tag)return;
        scene.remove(o.tag);o.tag.material.map.dispose();o.tag.material.dispose();o.tag=null;
    }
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
            others.set(msg.id,o);paintBadge();
        }
        // Внешность из редактора приходит время от времени; когда она меняется, жителя собираем заново.
        if(msg.look!==undefined||!o.lookKey||msg.model!==o.model){
            const l=typeof PersonLook!=='undefined'&&msg.look?PersonLook.clean(msg.look):null;
            const key=l&&l.base===msg.model?JSON.stringify(l):'plain:'+msg.model;
            if(key!==o.lookKey){
                const token={};o.model=msg.model;o.lookKey=key;o.loading=token;
                loadResident(msg.model,key.startsWith('plain:')?null:l).then(actor=>{
                    if(others.get(msg.id)!==o||o.loading!==token){scene.remove(actor.body);return;}
                    // Измерить ноги в исходной стойке, до первого кадра плавания или работы.
                    const gait=typeof createResidentGait==='function'?createResidentGait(actor,{support:floor,falling:false}):null;
                    releaseRide(o);
                    if(o.actor)scene.remove(o.actor.body);
                    o.actor=actor;o.gait=gait;o.stepping=false;
                    if(!o.tag){o.tag=nameTag(o.name,isFriendUid(o.uid));scene.add(o.tag);}
                }).catch(e=>console.warn('net resident',e));
            }
        }
        const uidNow=typeof msg.uid==='string'&&/^[0-9a-f-]{36}$/.test(msg.uid)?msg.uid:null;
        if(o.tag&&(o.name!==msg.name||!!o.tag.friendTag!==isFriendUid(uidNow))){releaseTag(o);o.tag=nameTag(msg.name,isFriendUid(uidNow));scene.add(o.tag);}
        o.canTalk=msg.social===1;
        // В машине: житель спрятан, рисуем его машину; вышел — машину убираем.
        const inCar=!!(netCars&&msg.car&&netCars.receive(msg.id,msg.car,msg.tune,msg.t));
        if(o.inCar&&!inCar)netCars?.drop(msg.id);
        o.inCar=inCar;
        o.uid=typeof msg.uid==='string'&&/^[0-9a-f-]{36}$/.test(msg.uid)?msg.uid:null;
        const now=performance.now(),interval=(now-o.seen)/1000,anim=msg.anim||'idle';
        // Высота из пакета относится к концу отрезка. Пол берём под каждым
        // шагом только если отправитель действительно стоит на этом полу.
        const trip=unpackRide(msg.ride);
        if(o.trip?.kind!==trip?.kind)releaseRide(o);
        o.trip=trip;
        o.grounded=(!!trip||anim==='idle'||anim==='walk'||anim==='run')&&
            (!Number.isFinite(msg.y)||Math.abs(msg.y-floor(msg.x,msg.z))<.065);
        if(o.grounded||trip){
            // При переносе по карте не проигрываем бег через весь район.
            if(Math.hypot(msg.x-o.tx,msg.z-o.tz)>3){
                o.x=msg.x;o.z=msg.z;o.yaw=msg.yaw;
                if(trip)releaseRide(o);
                if(o.stepping){o.gait.reset();o.stepping=false;}
            }
            // Равномерно проходим отрезок за один период пакетов с небольшим
            // запасом на разброс времени. После паузы не тянем первый шаг.
            if(!o.period||interval>.3)o.period=.13;
            else o.period+=.2*(interval-o.period);
            o.remaining=Math.max(.12,o.period+.024,Math.hypot(msg.x-o.x,msg.z-o.z)/(trip?14:5.5));
        }
        Object.assign(o,{tx:msg.x,tz:msg.z,ty:msg.y,tyaw:msg.yaw,anim,rate:msg.rate||24,seen:now,name:msg.name});
    }
    function drop(pid){
        const o=others.get(pid);if(!o)return;
        releaseRide(o);releaseTag(o);netCars?.drop(pid);
        if(o.actor)scene.remove(o.actor.body);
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
    let synced=null,applying=false,saving=null;
    // Какие вещи сервер уже знает (для mergeLocal): запоминаем после каждой загрузки и записи.
    const seenKey='riverside.walk.house.seen.'+room;
    function readSeen(){try{const v=JSON.parse(localStorage.getItem(seenKey)||'null');return Array.isArray(v)?new Set(v):null;}catch{return null;}}
    function rememberSeen(d){try{localStorage.setItem(seenKey,JSON.stringify((d?.furniture||[]).map(houseEntryKey.furniture)));}catch{}}
    async function apply(data){
        applying=true;
        try{
            earth.landscape.clear();for(const b of data.landscape||[])if(Number.isInteger(b?.x)&&Number.isInteger(b?.z))earth.landscape.set(b.x+','+b.z,b);
            earth.walls.clear();for(const w of data.walls||[])if(w&&['x','z'].includes(w.axis))earth.walls.set(wallKey(w.x,w.z,w.axis),w);
            localStorage.setItem(furnitureKey,JSON.stringify(dropStray(data).furniture||[]));
            rememberSeen(data);
            localStorage.setItem(orchardKey,JSON.stringify(Array.isArray(data.orchard)?data.orchard:[]));globalThis.orchard?.reload();
            earth.setRemoteBeds?.(H()?.lots?(Array.isArray(data.beds)?data.beds:[]).filter(b=>where(b)==='other'):[]);
            earth.touch();await furniture.reload();cottage.refreshWalls();
        }finally{applying=false;synced=snapshot();}
    }
    // The first copy from the room is joined with what is saved on this device, so a house
    // built while offline or before the room was last saved is never wiped on the next visit:
    // anything the room lacks is added to it and saved back. Later updates from other
    // players replace the house as before.
    let joined=false;
    function mergeLocal(server){
        let local=[];try{local=JSON.parse(localStorage.getItem(furnitureKey)||'[]');}catch{}
        const land=new Map(),walls=new Map(),items=new Map(),itemKey=houseEntryKey.furniture;
        for(const b of server.landscape||[])if(Number.isInteger(b?.x)&&Number.isInteger(b?.z))land.set(b.x+','+b.z,b);
        for(const w of server.walls||[])if(w&&['x','z'].includes(w.axis))walls.set(wallKey(w.x,w.z,w.axis),w);
        let added=0;
        for(const [k,b] of earth.landscape)if(!land.has(k)){land.set(k,b);added++;}
        for(const [k,w] of earth.walls)if(!walls.has(k)){walls.set(k,w);added++;}
        // 20.12.2026 «душ раздвоился»: вещь, которую сервер уже видел, а теперь её там нет, была
        // переставлена или убрана (с другого устройства или аккаунта) — её не возвращаем.
        // Добавляем только то, что сделано на этом устройстве и ещё ни разу не дошло до сервера.
        const fm=mergeLocalFurniture(server.furniture,local,readSeen());
        for(const i of fm.furniture)items.set(itemKey(i),i);added+=fm.added;
        const trees=new Map();for(const t of server.orchard||[])if(Number.isFinite(t?.x)&&Number.isFinite(t?.z))trees.set(t.x+','+t.z,t);
        for(const t of readList(orchardKey))if(Number.isFinite(t?.x)&&!trees.has(t.x+','+t.z)){trees.set(t.x+','+t.z,t);added++;}
        const beds=new Map();for(const b of server.beds||[])if(Number.isInteger(b?.x)&&Number.isInteger(b?.z))beds.set(b.x+','+b.z,b);
        for(const b of ownBeds())if(JSON.stringify(beds.get(b.x+','+b.z))!==JSON.stringify(b)){beds.set(b.x+','+b.z,b);added++;}
        const furniture=[...items.values()],kept=dropStray({furniture}).furniture;
        if(kept.length<furniture.length)added++;   // убрали мусор — сохранить мир заново
        return {data:{landscape:[...land.values()],walls:[...walls.values()],furniture:kept,orchard:[...trees.values()],beds:[...beds.values()]},added};
    }
    async function pull(){
        const {data,error}=await client.from('world_state').select('data').eq('id',room).maybeSingle();
        if(error)throw error;
        if(!joined){
            joined=true;
            // a spare copy of this device's house, just in case
            try{localStorage.setItem('riverside.walk.house.backup',snapshot());}catch{}
            if(data?.data){
                const merged=mergeLocal(data.data);
                await apply(merged.data);
                if(merged.added||earth.dropStarterGarden?.()){earth.touch();await push();}
            }else{synced=snapshot();await push();}
            return;
        }
        if(data?.data){
            // Своё, ещё не отправленное, не затираем чужим сохранением.
            const dirty=synced!==null&&snapshot()!==synced&&H()?.lots;
            await apply(dirty?byOwner(data.data,JSON.parse(snapshot())):data.data);
            if(dirty)synced='';   // своё ещё нужно отправить: таймер ниже это сделает
            if(earth.dropStarterGarden?.()){earth.touch();await push();}
        }
        else{synced=snapshot();await push();}
    }
    // Каждый хозяин отвечает за свои участки (homestead.js). Раньше игра отправляла весь
    // общий дом целиком, и если двое строили одновременно, последний стирал постройку первого.
    // Теперь при сохранении берём из базы всё чужое, а своё — с устройства; после записи
    // проверяем, что своё дошло (если кто-то записал в ту же секунду, отправляем ещё раз).
    const H=()=>globalThis.Homestead;
    function myLot(x,z){
        const h=H();if(!h?.lots)return false;
        const l=h.lots.find(l=>x>=l.x0-.5&&x<=l.x1+.5&&z>=l.z0-.5&&z<=l.z1+.5);
        return l?h.mine.has(l.id)?'mine':'other':false;
    }
    function where(o){
        const x=Math.round(o?.x??NaN),z=Math.round(o?.z??NaN),a=myLot(x,z);
        // Стена — край между двумя клетками: своя, если хоть одна из клеток своя.
        if(a!=='mine'&&(o?.axis==='x'||o?.axis==='z')){const b=o.axis==='x'?myLot(x,z-1):myLot(x-1,z);if(b==='mine')return b;return a||b;}
        return a;
    }
    // 20.12.2026: ничья мебель на дне реки (диван и кровать в точке 0,0) из общего мира выбрасывается.
    const dropStray=d=>d&&Array.isArray(d.furniture)&&globalThis.landStray?{...d,furniture:d.furniture.filter(f=>!globalThis.landStray(f?.x,f?.z))}:d;
    const byOwner=(server,local)=>dropStray(mergeHouseByOwner(server,local,where));
    const entryKey=houseEntryKey;
    const mineOnly=d=>JSON.stringify(['landscape','walls','furniture','orchard','beds'].map(p=>(d?.[p]||[]).filter(o=>where(o)==='mine').map(entryKey[p]).sort()));
    async function push(again=0){
        const local=JSON.parse(snapshot());
        let data=local;
        if(H()?.lots){
            const {data:row,error}=await client.from('world_state').select('data').eq('id',room).maybeSingle();
            if(error)return;
            if(row?.data)data=byOwner(row.data,local);
        }
        const {error}=await client.from('world_state').upsert({id:room,data,author:id,updated_at:new Date().toISOString()});
        if(error)return;
        rememberSeen(data);
        if(JSON.stringify(data)!==JSON.stringify(local))await apply(data);else synced=snapshot();
        channel.send({type:'broadcast',event:'house',payload:{id}});
        if(H()?.lots&&again<2)setTimeout(async()=>{
            const {data:row}=await client.from('world_state').select('data').eq('id',room).maybeSingle();
            if(row?.data&&mineOnly(row.data)!==mineOnly(JSON.parse(snapshot())))push(again+1).catch(()=>{});
        },900+Math.random()*900);
    }
    // 21.12.2026: уходят из игры сразу после перестановки — отправляем, не дожидаясь таймера.
    const flush=()=>{if(online&&!applying&&synced!==null&&snapshot()!==synced){clearTimeout(saving);push().catch(()=>{});}};
    globalThis.addEventListener?.('pagehide',flush);
    document.addEventListener?.('visibilitychange',()=>{if(document.visibilityState==='hidden')flush();});
    // look for local building changes a few times a second, save them shortly after the last one
    setInterval(()=>{
        if(!online||applying||synced===null)return;
        if(snapshot()!==synced){clearTimeout(saving);saving=setTimeout(push,700);}
    },600);

    // ---------- connection ----------
    const channel=client.channel('room:'+room,{config:{broadcast:{self:false},presence:{key:id}}});
    let onTalk;
    channel.on('broadcast',{event:'social'},({payload})=>{
        if(payload?.to===id&&payload.from!==id&&typeof payload.from==='string'&&others.get(payload.from)?.canTalk&&!hidden(payload.from))
            onTalk?.(payload.from,payload);
    });
    // 21.12 (T8): блокировка 🚫 убирает игрока из мира с обеих сторон. Кто заблокировал, тот
    // время от времени шлёт заблокированному «не показывай меня» — и они больше не видят друг друга.
    channel.on('broadcast',{event:'shun'},({payload})=>{
        if(payload?.to===id&&typeof payload.from==='string'&&payload.from!==id)shunned.add(payload.from);
    });
    channel.on('broadcast',{event:'pos'},({payload})=>remote(payload));
    channel.on('broadcast',{event:'house'},()=>{pull().catch(()=>{});});
    channel.on('presence',{event:'leave'},({key})=>drop(key));
    channel.subscribe(async status=>{
        if(status==='SUBSCRIBED'){
            online=true;paintBadge();channel.track({at:Date.now()});
            try{await pull();}catch(e){console.warn('net',e);}
        }else if(status==='CHANNEL_ERROR'||status==='TIMED_OUT'||status==='CLOSED'){online=false;paintBadge();}
    });

    // ---------- живые гонки (race-net.js): свой канал race:<комната>-<трасса> ----------
    const nick=()=>safeName((typeof ResidentChoice!=='undefined'&&ResidentChoice.nick)||names?.[self().model]);
    const race=typeof createRaceNet==='function'?createRaceNet({client,room,id,name:nick,car:()=>car?.()||null,
        feedCar(pid,data,tune,time){
            const o=others.get(pid);
            if(!o||!netCars?.receive(pid,data,tune,time))return;
            o.inCar=true;
        }}):null;
    globalThis.RaceNet=race;

    // ---------- friends and voice (friends.js) ----------
    const friendsApi=typeof createFriends==='function'?createFriends({client,me,
        people:()=>[...others].filter(([pid])=>!shunned.has(pid)).map(([,o])=>({uid:o.uid,name:o.name,model:o.model}))}):null;

    // ---------- every frame ----------
    let lastSend=0,lastSent='',lastLook=0,lastTune='',lastTuneAt=0,lastShun=0;
    function update(dt){
        const now=performance.now();
        race?.update();
        // В гонке машину видно по каналу гонки 5 раз/с, а в общий канал — раз в секунду (лимит Supabase).
        if(online&&now-lastSend>(race?.racing?1000:120)){
            const s=self();
            const msg={id,social:1,x:+s.x.toFixed(2),y:+s.y.toFixed(2),z:+s.z.toFixed(2),yaw:+s.yaw.toFixed(2),anim:s.anim,rate:Math.round(s.rate),model:s.model,uid:me||undefined,name:(typeof ResidentChoice!=='undefined'&&ResidentChoice.nick)||names[s.model]||'Гость',fam:(typeof Family!=='undefined'&&Family.surname)||undefined,star:globalThis.BizCompany?.()?1:undefined};
            const transport=packRide(ride?.snapshot?.());
            if(transport)msg.ride=transport;
            // Своя машина (street-cars.js): место, наклон, руль, фары; тюнинг — раз в 3 с или сразу после смены.
            const drive=car?.()||null,wheels=drive&&typeof packNetCar==='function'?packNetCar(drive):null;
            if(wheels){
                msg.car=wheels;msg.t=Date.now();
                const tune=JSON.stringify(drive.tune||{});
                if(tune!==lastTune||now-lastTuneAt>3000){msg.tune=drive.tune||{};lastTune=tune;lastTuneAt=now;}
            }else lastTune='';
            const key=msg.x+','+msg.z+','+msg.yaw+','+msg.anim+','+(transport||'')+','+(wheels||'');
            if(key!==lastSent||now-lastSend>1500){
                // Своя внешность уходит с каждым редким сообщением, чтобы её увидели и те, кто зашёл позже.
                if(now-lastLook>3000){msg.look=(look&&look())||null;lastLook=now;}
                channel.send({type:'broadcast',event:'pos',payload:msg});lastSent=key;lastSend=now;}
        }
        netCars?.update(dt);
        const blend=1-Math.exp(-dt*10),viewer=others.size&&self();
        if(online&&now-lastShun>2000){
            lastShun=now;
            for(const [pid,o] of others)if(o.uid&&friendsApi?.isBlocked?.(o.uid))channel.send({type:'broadcast',event:'shun',payload:{to:pid,from:id}});
        }
        for(const [pid,o] of others){
            if(now-o.seen>8000){drop(pid);continue;}
            if(hidden(pid)){
                if(o.actor)o.actor.body.visible=false;if(o.tag)o.tag.visible=false;
                const m=netCars?.car(pid)?.mesh;if(m)m.visible=false;
                o.blockHidden=true;continue;
            }
            if(o.blockHidden){o.blockHidden=false;if(o.actor)o.actor.body.visible=!o.inCar;if(o.tag)o.tag.visible=true;const m=netCars?.car(pid)?.mesh;if(m)m.visible=true;}
            const x=o.x,z=o.z;
            let k=blend;
            if(o.grounded||o.trip){
                k=o.remaining>0?Math.min(1,dt/o.remaining):1;
                o.remaining=Math.max(0,o.remaining-dt);
            }
            o.x+=(o.tx-o.x)*k;o.z+=(o.tz-o.z)*k;
            let d=o.tyaw-o.yaw;d=Math.atan2(Math.sin(d),Math.cos(d));o.yaw+=d*k;
            if(!o.actor)continue;
            if(o.inCar){
                o.actor.body.visible=false;o.carHidden=true;
                const m=netCars.car(pid)?.mesh;
                if(o.tag&&m)o.tag.position.set(m.position.x,m.position.y+2.4,m.position.z);
                continue;
            }
            if(o.carHidden){o.actor.body.visible=true;o.carHidden=false;}
            const ground=o.grounded||!Number.isFinite(o.ty)?floor(o.x,o.z):null;
            // Разные постройки у игроков не должны переносить гостя на чужой этаж.
            const onFloor=o.grounded&&(!Number.isFinite(o.ty)||
                Math.abs(ground-o.ty)<.08+.7*Math.hypot(o.tx-o.x,o.tz-o.z));
            const y=onFloor||!Number.isFinite(o.ty)?ground:o.ty;
            o.actor.body.position.set(o.x,y,o.z);o.actor.body.rotation.y=o.yaw;
            const near=(viewer.x-o.x)**2+(viewer.z-o.z)**2<26*26;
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
                if(near||o.rideTime>=.08){
                    o.rider.update(o.rideTime,dt>0?Math.hypot(o.x-x,o.z-z)/dt:0,
                        onFloor?floor:()=>y,pose);
                    o.rideTime=0;
                }
                o.tag.position.set(o.x,y+2.15,o.z);
                continue;
            }
            // Вблизи согласуем шаг с реальным перемещением на экране.
            // Вдали не тратим время кадра на решение суставов обеих ног.
            if(onFloor&&o.gait&&near){
                o.gait.update(dt,dt>0?Math.hypot(o.x-x,o.z-z)/dt:0);
                o.stepping=true;
            }else{
                if(o.stepping){o.gait.reset();o.stepping=false;}
                o.actor.play(o.anim,o.rate,dt);
            }
            o.tag.position.set(o.x,y+2.15,o.z);
        }
    }
    // Объятия из семей: партнёр на моём экране тоже обнимает (или берёт за руку).
    addEventListener('riverside:hug',e=>{
        const d=e.detail||{};
        for(const o of others.values())if(d.withUid&&o.uid===d.withUid)o.actor?.gesture?.(d.kind==='hand'?'hand':'hug');
    });
    const people=()=>[...others].filter(([pid])=>!hidden(pid)).map(([,o])=>({name:o.name||'Гость',uid:o.uid,model:o.model,friend:!!(o.uid&&friendsApi?.isFriend(o.uid)),x:o.x,z:o.z,yaw:o.yaw}));
    window.riversidePeople=people;   // for «Карта мира» (frontier.js)
    function socialTargets(){
        const list=[];
        if(online)for(const [pid,o] of others){
            if(!o.actor||performance.now()-o.seen>4000||hidden(pid))continue;
            list.push({id:'net:'+pid,pid,canTalk:o.canTalk,name:o.name,model:o.model,
                actor:o.actor,body:o.actor.body,height:o.actor.height});
        }
        return list;
    }
    function sendSocial(to,msg){
        if(online&&others.get(to)?.canTalk)channel.send({type:'broadcast',event:'social',payload:{...msg,to,from:id}});
    }
    function companionActor(uid){
        for(const [pid,o] of others)if(uid&&o.uid===uid&&o.actor?.body.visible&&!o.inCar&&
            !hidden(pid)&&performance.now()-o.seen<4000)return o.actor;
    }
    return {update,companionActor,useCar(fn,trail){car=fn;if(trail)tyres=trail;},socialTargets,sendSocial,onSocial(fn){onTalk=fn;},get online(){return online;},get players(){return others.size+1;},
        get people(){return people();},get friendIds(){return friendsApi?.friendIds||new Set();}};
}
