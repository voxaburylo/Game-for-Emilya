'use strict';

// Playing together over the internet. Every open game joins one room (the link's
// ?room=…, «riverside» by default) on the game's own Supabase project:
//  - each player sends where their resident stands, which way they face and what they
//    are doing about eight times a second; the others draw that resident walking there;
//  - the house (foundations, walls, floors, wallpaper) and the furniture are one shared
//    copy kept in the room's row; whoever changes it saves the row and tells the others,
//    who load it. Concurrent changes use the previous room revision.
// Coins, crops, the bag and tools stay each player's own.
const NET_URL='https://wvbqkedzsijveyhuldqp.supabase.co';
const NET_KEY='sb_publishable_6G_lLbkUOuX2kiDDNb3mtg_4_0bcFxn';

function createNet(THREE,scene,{earth,cottage,furniture,loadResident,floor,self,names,look}){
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
    // The player-count chip can be hidden by the mobile theme. Resolving
    // edits must remain accessible independently of that preference.
    const conflict=document.createElement('button');
    conflict.id='home-conflict';conflict.type='button';conflict.hidden=true;
    conflict.textContent='Правки дома · Выбрать версию';
    document.body.append(conflict);
    const css=document.createElement('style');css.textContent=`#net-badge{position:fixed;left:50%;transform:translateX(-50%);top:max(10px,env(safe-area-inset-top));z-index:6;
      padding:6px 12px;border-radius:999px;border:1px solid #cfd6c6;background:#fbfaf5ee;color:#24302a;font:600 13px system-ui;box-shadow:0 2px 8px #0002}
      body:has(#landscape-menu:not([hidden])) #net-badge{display:none}
      #home-conflict{position:fixed;top:calc(max(10px,env(safe-area-inset-top)) + 96px);left:50%;transform:translateX(-50%);z-index:7;
        width:max-content;max-width:95vw;min-height:44px;border-radius:16px;padding:8px 14px;border:1px solid #bf8726;background:#fff2c6;color:#543913;font:600 14px system-ui}
      #home-conflict[hidden]{display:none}`;
    document.head.append(css);
    let online=false;
    const paintBadge=()=>{conflict.hidden=!paused;badge.textContent=online?`🌐 В игре: ${others.size+1} · Пригласить`:'🌐 Нет связи';};
    conflict.onclick=async()=>{
        if(paused){
            if(!online||furniture.active){alert('Подключись к сети и закончи расстановку мебели.');return;}
            if(confirm('Вы изменили один объект одновременно. Загрузить общий дом? Местная копия останется в резерве. При отмене обмен домом останется на паузе.')){
                try{
                    const copy=snapshot();
                    localStorage.setItem(conflictKey+'.backup',copy);
                    await enqueue(()=>readRoom(2,copy));
                }catch{alert('Не удалось загрузить дом. Повтори позже.');}
            }
        }
    };
    badge.onclick=async()=>{
        const link=location.origin+location.pathname+(room==='riverside'?'':'?room='+room);
        try{if(navigator.share)await navigator.share({title:'Прибрежный район',text:'Заходи ко мне в игру!',url:link});
            else{await navigator.clipboard.writeText(link);badge.textContent='🔗 Ссылка скопирована';setTimeout(paintBadge,1800);}}catch{}
    };

    // ---------- other players ----------
    const others=new Map();
    function nameTag(text){
        const c=document.createElement('canvas');c.width=256;c.height=64;const g=c.getContext('2d');
        g.font='600 30px system-ui';const w=Math.min(250,g.measureText(text).width+28);
        g.fillStyle='rgba(251,250,245,.92)';g.beginPath();g.roundRect((256-w)/2,10,w,44,22);g.fill();
        g.fillStyle='#24302a';g.textAlign='center';g.textBaseline='middle';g.fillText(text,128,33);
        const s=new THREE.Sprite(new THREE.SpriteMaterial({map:new THREE.CanvasTexture(c),depthTest:false,transparent:true}));
        s.scale.set(1.2,.3,1);s.renderOrder=10;return s;
    }
    // Names come from other players' games, so keep only plain short text.
    const safeName=text=>String(text||'').replace(/[\u0000-\u001f<>&"'`]/g,'').replace(/\s+/g,' ').trim().slice(0,16)||'Гость';
    function remote(msg){
        msg.name=safeName(msg.name);
        // фамилия семьи (family.js) — после ника
        if(msg.fam)msg.name=msg.name+' '+safeName(msg.fam);
        let o=others.get(msg.id);
        if(!o){
            o={x:msg.x,z:msg.z,yaw:msg.yaw,tx:msg.x,tz:msg.z,tyaw:msg.yaw,anim:'idle',rate:24,model:msg.model,seen:0,actor:null,lookKey:null};
            others.set(msg.id,o);paintBadge();
        }
        // Внешность из редактора приходит время от времени; когда она меняется, жителя собираем заново.
        if(msg.look!==undefined||!o.lookKey){
            const l=typeof PersonLook!=='undefined'&&msg.look?PersonLook.clean(msg.look):null;
            const key=l&&l.base===msg.model?JSON.stringify(l):'plain:'+msg.model;
            if(key!==o.lookKey&&(msg.look!==undefined||!o.actor)){
                o.lookKey=key;const token=key;
                loadResident(msg.model,key.startsWith('plain:')?null:l).then(actor=>{
                    if(!others.has(msg.id)||o.lookKey!==token){scene.remove(actor.body);return;}
                    if(o.actor)scene.remove(o.actor.body);
                    o.actor=actor;if(!o.tag){o.tag=nameTag(o.name);scene.add(o.tag);}
                }).catch(e=>console.warn('net resident',e));
            }
        }
        if(o.tag&&o.name!==msg.name){scene.remove(o.tag);o.tag=nameTag(msg.name);scene.add(o.tag);}
        o.uid=typeof msg.uid==='string'&&/^[0-9a-f-]{36}$/.test(msg.uid)?msg.uid:null;
        Object.assign(o,{tx:msg.x,tz:msg.z,ty:msg.y,tyaw:msg.yaw,anim:msg.anim||'idle',rate:msg.rate||24,seen:performance.now(),name:msg.name});
    }
    function drop(pid){
        const o=others.get(pid);if(!o)return;
        if(o.actor)scene.remove(o.actor.body);if(o.tag)scene.remove(o.tag);
        others.delete(pid);paintBadge();
    }

    // ---------- shared house ----------
    const furnitureKey=furniture.storage,orchardKey='riverside.walk.orchard.v1';   // фруктовые деревья (plant-life.js)
    // Reject corrupt rows before clearing the current room or sending a
    // partial snapshot. A missing list on older clients is not a deletion.
    const validTree=t=>Number.isFinite(t?.x)&&Number.isFinite(t?.z);
    function localOrchard(){
        const trees=JSON.parse(localStorage.getItem(orchardKey)??'[]');
        if(!Array.isArray(trees)||!trees.every(validTree))throw new Error('Не удалось прочитать сад');
        return trees;
    }
    function localFurniture(){
        return furnitureRecords(JSON.parse(localStorage.getItem(furnitureKey)??'[]'));
    }
    function snapshot(){
        const items=localFurniture();
        return JSON.stringify({landscape:[...earth.landscape.values()],walls:[...earth.walls.values()],furniture:items,orchard:localOrchard()});
    }
    let synced=null,applying=false,saving=null;
    // Supabase broadcasts can arrive during a model download or a write.
    let queue=Promise.resolve();
    function enqueue(work){
        const task=queue.then(work);
        queue=task.catch(()=>{});
        return task;
    }
    async function apply(data){
        const incoming=furnitureRecords(data.furniture);
        const previous=localStorage.getItem(furnitureKey);
        furnitureRecords(JSON.parse(previous??'[]'));
        writeHomeSave(furnitureKey,previous,incoming);
        applying=true;
        try{
            earth.landscape.clear();for(const b of data.landscape||[])if(Number.isInteger(b?.x)&&Number.isInteger(b?.z))earth.landscape.set(b.x+','+b.z,b);
            earth.walls.clear();for(const w of data.walls||[])if(w&&['x','z'].includes(w.axis))earth.walls.set(wallKey(w.x,w.z,w.axis),w);
            localStorage.setItem(orchardKey,JSON.stringify(Array.isArray(data.orchard)?data.orchard:[]));globalThis.orchard?.reload();
            earth.touch();await furniture.reload();cottage.refreshWalls();
        }catch(error){synced=null;throw error;}finally{applying=false;}
    }
    // The first copy from the room is joined with what is saved on this device, so a house
    // built while offline or before the room was last saved is never wiped on the next visit:
    // anything the room lacks is added to it and saved back. Later updates are reconciled against the last revision.
    let joined=false;
    function mergeLocal(server){
        const local=localFurniture();
        const land=new Map(),walls=new Map();
        const items=[...furnitureRecords(server.furniture===undefined?[]:server.furniture)];
        const itemKey=i=>JSON.stringify([i.id,i.x,i.y,i.z,i.rot]);
        const counts=new Map();
        for(const b of server.landscape||[])if(Number.isInteger(b?.x)&&Number.isInteger(b?.z))land.set(b.x+','+b.z,b);
        for(const w of server.walls||[])if(w&&['x','z'].includes(w.axis))walls.set(wallKey(w.x,w.z,w.axis),w);
        for(const item of items){
            const key=itemKey(item);
            counts.set(key,(counts.get(key)||0)+1);
        }
        for(const [k,b] of earth.landscape)if(!land.has(k)){land.set(k,b);}
        for(const [k,w] of earth.walls)if(!walls.has(k)){walls.set(k,w);}
        for(const item of local){
            const key=itemKey(item),remaining=counts.get(key);
            if(remaining)counts.set(key,remaining-1);
            else{items.push(item);}
        }
        const trees=new Map();for(const t of server.orchard||[])if(Number.isFinite(t?.x)&&Number.isFinite(t?.z))trees.set(t.x+','+t.z,t);
        for(const t of localOrchard())if(Number.isFinite(t?.x)&&!trees.has(t.x+','+t.z)){trees.set(t.x+','+t.z,t);}
        return {landscape:[...land.values()],walls:[...walls.values()],furniture:items,orchard:[...trees.values()]};
    }
    // Compare each edit with the last acknowledged room. A catalog id is
    // not a unique piece of furniture: keep all copies at the same location.
    function reconcile(base,local,remote){
        const result={};
        const canonical=value=>JSON.stringify(value,(_,v)=>v&&typeof v==='object'&&!Array.isArray(v)
            ?Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v);
        for(const field of ['landscape','walls','orchard','furniture']){
            const group=rows=>{
                const map=new Map();
                for(const r of rows||[]){
                    const key=JSON.stringify(field==='furniture'?[r.id,r.x,r.y,r.z]:[r.x,r.z,r.axis]);
                    if(!map.has(key))map.set(key,[]);
                    map.get(key).push(r);
                }
                return map;
            };
            const before=group(base[field]),mine=group(local[field]),theirs=group(remote[field]);
            result[field]=[];
            for(const key of new Set([...theirs.keys(),...mine.keys(),...before.keys()])){
                const b=canonical(before.get(key)),m=canonical(mine.get(key)),t=canonical(theirs.get(key));
                // Two moves can both remove the old position but add different
                // destinations. Do not turn a single purchase into two copies.
                if(m!==b&&t!==b&&(m!==t||(field==='furniture'&&!m&&canonical(local[field])!==canonical(remote[field]))))
                    return null;
                result[field].push(...((m===b?theirs:mine).get(key)||[]));
            }
        }
        return result;
    }
    const conflictKey='riverside.walk.house.conflict.'+room;
    let revision=null,paused=false,pendingRead=false;
    try{paused=!!localStorage.getItem(conflictKey);}catch{paused=true;}
    paintBadge();
    function pull(){return enqueue(()=>readRoom(2));}
    async function readRoom(retries,acceptRemote=false){
        if(paused&&!acceptRemote)return;
        const {data,error}=await client.from('world_state').select('data,updated_at,author').eq('id',room).maybeSingle();
        if(error)throw error;
        if(furniture.active){if(acceptRemote)throw new Error('Расстановка мебели');pendingRead=true;return;}
        const state=data?.data;
        if(data&&(!state||!Array.isArray(state.landscape)||!Array.isArray(state.walls)||
            (state.orchard!==undefined&&!Array.isArray(state.orchard))))
            throw new Error('Неподдерживаемый формат дома');
        if(data){
            furnitureRecords(state.furniture);
            const gridCell=r=>Number.isInteger(r?.x)&&Number.isInteger(r?.z);
            if(!state.landscape.every(gridCell)||!state.walls.every(w=>gridCell(w)&&['x','z'].includes(w.axis))||
                (state.orchard!==undefined&&!state.orchard.every(validTree)))
                throw new Error('Повреждённые данные дома или сада');
            if(state.orchard===undefined)state.orchard=localOrchard();
        }
        const local=snapshot();
        let next=state;
        if(acceptRemote){
            if(!state||local!==acceptRemote)throw new Error('Дом изменился. Повтори выбор.');
        }else if(!joined||!synced){
            try{localStorage.setItem('riverside.walk.house.backup',local);}catch{}
            if(state)next=mergeLocal(state);
        }else if(state&&synced!==local){
            next=reconcile(JSON.parse(synced),JSON.parse(local),state);
            if(!next){
                paused=true;paintBadge();
                localStorage.setItem(conflictKey,local);
                return;
            }
        }
        if(next)await apply(next);
        revision=data;
        joined=true;
        if(acceptRemote){
            localStorage.removeItem(conflictKey);paused=false;paintBadge();
        }
        synced=state?JSON.stringify({landscape:state.landscape,walls:state.walls,
            furniture:state.furniture,orchard:state.orchard||[]}):'';
        if(state&&earth.dropStarterGarden?.())earth.touch();
        if(snapshot()!==synced&&retries>0)await push(retries-1);
    }
    async function push(retries=2){
        if(paused||!joined)return;
        const body=snapshot();
        const updated_at=new Date(Math.max(Date.now(),(Date.parse(revision?.updated_at)||0)+1)).toISOString();
        const row={data:{...revision?.data,...JSON.parse(body)},author:id,updated_at};
        const table=client.from('world_state');
        // A conditional update and the version check are one database operation.
        // An empty result means another player wrote first.
        let query;
        if(revision){
            query=table.update(row).eq('id',room);
            for(const key of ['updated_at','author'])
                query=revision[key]==null?query.is(key,null):query.eq(key,revision[key]);
        }else query=table.insert({id:room,...row});
        const {data,error}=await query.select('updated_at,author').maybeSingle();
        if(error&&error.code!=='23505')throw error;
        if(!data)return readRoom(retries);
        revision={...row,updated_at:data.updated_at,author:data.author};
        synced=body;
        channel.send({type:'broadcast',event:'house',payload:{id}});
    }
    // look for local building changes a few times a second, save them shortly after the last one
    setInterval(()=>{
        if(!online||applying||paused)return;
        if(pendingRead&&!furniture.active){pendingRead=false;pull().catch(e=>console.warn('net',e));return;}
        if(synced===null)return;
        try{
            if(snapshot()!==synced&&!saving)saving=setTimeout(()=>{
                saving=null;
                enqueue(async()=>{
                    if(online&&synced!==null&&snapshot()!==synced)await push();
                }).catch(e=>console.warn('net',e));
            },700);
        }catch(error){console.warn('net',error);}
    },600);

    // ---------- connection ----------
    const channel=client.channel('room:'+room,{config:{broadcast:{self:false},presence:{key:id}}});
    channel.on('broadcast',{event:'pos'},({payload})=>remote(payload));
    channel.on('broadcast',{event:'house'},()=>{pull().catch(()=>{});});
    channel.on('presence',{event:'leave'},({key})=>drop(key));
    channel.subscribe(async status=>{
        if(status==='SUBSCRIBED'){
            online=true;paintBadge();channel.track({at:Date.now()});
            try{await pull();}catch(e){console.warn('net',e);}
        }else if(status==='CHANNEL_ERROR'||status==='TIMED_OUT'||status==='CLOSED'){online=false;paintBadge();}
    });

    // ---------- friends and voice (friends.js) ----------
    const friendsApi=typeof createFriends==='function'?createFriends({client,me,
        people:()=>[...others.values()].map(o=>({uid:o.uid,name:o.name}))}):null;

    // ---------- every frame ----------
    let lastSend=0,lastSent='',lastLook=0;
    function update(dt){
        const now=performance.now();
        if(online&&now-lastSend>120){
            const s=self();
            const msg={id,x:+s.x.toFixed(2),y:+s.y.toFixed(2),z:+s.z.toFixed(2),yaw:+s.yaw.toFixed(2),anim:s.anim,rate:Math.round(s.rate),model:s.model,uid:me||undefined,name:(typeof ResidentChoice!=='undefined'&&ResidentChoice.nick)||names[s.model]||'Гость',fam:(typeof Family!=='undefined'&&Family.surname)||undefined};
            const key=msg.x+','+msg.z+','+msg.yaw+','+msg.anim;
            if(key!==lastSent||now-lastSend>1500){
                // Своя внешность уходит с каждым редким сообщением, чтобы её увидели и те, кто зашёл позже.
                if(now-lastLook>3000){msg.look=(look&&look())||null;lastLook=now;}
                channel.send({type:'broadcast',event:'pos',payload:msg});lastSent=key;lastSend=now;}
        }
        const k=1-Math.exp(-dt*10);
        for(const [pid,o] of others){
            if(now-o.seen>8000){drop(pid);continue;}
            o.x+=(o.tx-o.x)*k;o.z+=(o.tz-o.z)*k;
            let d=o.tyaw-o.yaw;d=Math.atan2(Math.sin(d),Math.cos(d));o.yaw+=d*k;
            if(!o.actor)continue;
            const y=Number.isFinite(o.ty)?o.ty:floor(o.x,o.z);
            o.actor.body.position.set(o.x,y,o.z);o.actor.body.rotation.y=o.yaw;
            if(o.anim==='walk'||o.anim==='run'||o.anim==='idle')o.actor.locomote(dt,floor);
            else o.actor.play(o.anim,o.rate,dt);
            o.tag.position.set(o.x,y+2.15,o.z);
        }
    }
    // Объятия из семей: партнёр на моём экране тоже обнимает (или берёт за руку).
    addEventListener('riverside:hug',e=>{
        const d=e.detail||{};
        for(const o of others.values())if(d.withUid&&o.uid===d.withUid)o.actor?.gesture?.(d.kind==='hand'?'hand':'hug');
    });
    const people=()=>[...others.values()].map(o=>({name:o.name||'Гость',uid:o.uid,friend:!!(o.uid&&friendsApi?.isFriend(o.uid)),x:o.x,z:o.z}));
    window.riversidePeople=people;   // for «Карта мира» (frontier.js)
    return {update,get online(){return online;},get players(){return others.size+1;},
        get people(){return people();},get friendIds(){return friendsApi?.friendIds||new Set();}};
}
