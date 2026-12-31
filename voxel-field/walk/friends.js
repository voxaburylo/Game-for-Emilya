'use strict';

// Friends and voice chat between player accounts (account.js).
//  - The friend list, requests and blocks live on the server (tables friendships and
//    blocks), so they follow the player to any phone or computer.
//  - Asking, answering, removing and blocking go through server functions that check
//    the rules (no requests to or from somebody who blocked you, at most 20 open requests).
//  - Two friends talk through their own private channel «pair:<a>:<b>:<secret>». The
//    server lets only those two accounts in, so nobody else can listen or pretend to be
//    a friend. When a friendship ends, the channel closes for good.
//  - The same channel tells whether the friend is in the game right now, and carries
//    the short «handshake» messages of a voice call. The voice itself goes straight from
//    one browser to the other (WebRTC).
//  - Calls only between friends, the other side has to press «Ответить», both have a
//    microphone button and «Положить трубку». Guests without an account cannot do any of this.
function createFriends({client,me,people,onWhere=null}){
    // Ник — имя, его не переводят (ui/uk.js: «Лиса» не должна стать «Лисиця»).
    const safe=text=>{const n=String(text||'').replace(/[\u0000-\u001f<>&"'`]/g,'').replace(/\s+/g,' ').trim().slice(0,16)||'Игрок';const shown=globalThis.Safety?.shown(n)||n;globalThis.ukKeep?.(shown);return shown;};
    // Друзья и звонки включает взрослый (safety.js).
    const allowed=()=>!globalThis.Safety||globalThis.Safety.allowed();
    const okId=v=>typeof v==='string'&&/^[0-9a-f-]{36}$/.test(v);
    const friends=new Map();    // uid -> {nick,topic,ch,online}
    const requests=new Map();   // uid -> nick: asked to be my friend
    const asked=new Map();      // uid -> nick: I asked them
    const blocked=new Map();    // uid -> nick
    let loaded=false,failed=false;
    const openMore=new Set();   // у каких друзей раскрыто «⋯» (не сворачиваем при перерисовке)

    // ---------- loading the lists from the server ----------
    let loading=null,again=false;
    function load(){
        if(!me)return;
        if(loading){again=true;return loading;}
        loading=(async()=>{
            try{
                const [{data:rows,error},{data:bl}]=await Promise.all([
                    client.from('friendships').select('a,b,requester,status,secret'),
                    client.from('blocks').select('blocked')]);
                if(error)throw error;
                const ids=new Set();for(const r of rows||[])ids.add(r.a===me?r.b:r.a);for(const r of bl||[])ids.add(r.blocked);
                const names=new Map();
                if(ids.size){const {data:ps}=await client.from('profiles').select('id,nick').in('id',[...ids]);for(const p of ps||[])names.set(p.id,safe(p.nick));}
                const keep=new Set(),before=new Set(requests.keys());requests.clear();asked.clear();blocked.clear();
                for(const r of rows||[]){
                    const other=r.a===me?r.b:r.a,nick=names.get(other)||'Игрок';
                    if(r.status==='accepted'){
                        keep.add(other);
                        const topic=`pair:${r.a}:${r.b}:${r.secret}`;
                        let f=friends.get(other);
                        const added=loaded&&!f;
                        if(f&&f.topic!==topic){client.removeChannel(f.ch);friends.delete(other);f=null;}
                        if(!f){f={nick,topic,ch:null,online:false};friends.set(other,f);join(other,f);}
                        if(added){
                            document.dispatchEvent(new Event('riverside:friend-added'));
                            toast(`${nick} теперь твой друг`);
                            loadHomes();   // у нового друга сразу появляется 🏠 «В гости»
                        }
                        f.nick=nick;
                    }else if(r.requester===me)asked.set(other,nick);
                    else{if(loaded&&allowed()&&!before.has(other))askedToast(nick);requests.set(other,nick);}
                }
                for(const [id,f] of friends)if(!keep.has(id)){client.removeChannel(f.ch);friends.delete(id);if(call?.with===id)endCall('');}
                for(const r of bl||[])blocked.set(r.blocked,names.get(r.blocked)||'Игрок');
                loaded=true;failed=false;
            }catch(e){console.warn('friends',e);failed=true;}
            finally{loading=null;paint();if(again){again=false;load();}}
        })();
        return loading;
    }
    function join(id,f){
        f.ch=client.channel(f.topic,{config:{private:true,broadcast:{self:false},presence:{key:me}}});
        f.ch.on('broadcast',{event:'m'},({payload})=>{if(friends.get(id)!==f)return;if(payload?.t==='where')whereMail(id,payload);else voiceMail({...(payload||{}),from:id});});
        f.ch.on('presence',{event:'sync'},()=>{
            const on=Object.keys(f.ch.presenceState()).includes(id);
            if(on!==f.online){f.online=on;if(on)tellWhere(id);else f.where=null;paint();if(!on&&call?.with===id&&call.state!=='talking')endCall(`${f.nick} вышел из игры`);}
        });
        f.ch.subscribe(status=>{if(status==='SUBSCRIBED')f.ch.track({at:Date.now()});});
    }
    // Где я сейчас (net-live.js): друзья попадают в одну копию города и видят друг друга на карте,
    // даже если они в разных местах. Только друзьям, только через закрытый канал пары.
    let spot=null,spotAt=0;
    const tellWhere=id=>{if(spot&&allowed())toFriend(id,{t:'where',...spot});};
    function tellAll(place){
        if(place)spot=place;
        spotAt=Date.now();
        for(const [id,f] of friends)if(f.online)tellWhere(id);
    }
    function whereMail(id,m){
        const f=friends.get(id);if(!f||!allowed()||blocked.has(id))return;
        const n=v=>Number.isFinite(v)&&Math.abs(v)<2000;
        if(!['city','home'].includes(m.zone)||typeof m.hood!=='string'||!Number.isInteger(m.copy)||m.copy<1||m.copy>999||!n(m.x)||!n(m.z))return;
        f.where={zone:m.zone,hood:m.hood.slice(0,40),copy:m.copy,full:m.full===1,x:m.x,z:m.z,model:typeof m.model==='string'?m.model.slice(0,20):undefined,at:Date.now()};
        onWhere?.(f.where);
    }
    const toFriend=(id,payload)=>{const f=friends.get(id);if(f?.ch)f.ch.send({type:'broadcast',event:'m',payload});};

    // the server rings this when somebody asks, answers or removes
    let notices=null;
    if(me){
        notices=client.channel('notice:'+me,{config:{private:true}});
        notices.on('broadcast',{event:'friends'},()=>load());
        notices.subscribe();
        load();
        // О заявках сразу говорит канал notice. Пока он жив, список сверяем раз в 4 минуты, без него — раз в минуту.
        if(globalThis.Calm){let at=Date.now();Calm.every(60000,async()=>{
            if(notices.state==='joined'&&!failed&&Date.now()-at<230000)return true;
            at=Date.now();await load();return !failed;
        },{hidden:3});}else setInterval(load,60000);
    }

    // ---------- friend actions ----------
    const said={pending:'Запрос отправлен',friends:'Теперь вы друзья',blocked:'Не получилось: этот игрок недоступен',too_many:'Слишком много запросов. Подожди ответа.',bad:'Не получилось'};
    async function rpc(name,args){
        const {data,error}=await client.rpc(name,args);
        if(error){console.warn(name,error);toast('Нет связи с сервером. Попробуй ещё раз.');return null;}
        return data;
    }
    async function ask(id,nick){
        if(!okId(id)||id===me||!allowed())return;
        asked.set(id,safe(nick));paint();
        const r=await rpc('send_friend_request',{target:id});
        if(r&&said[r])toast(said[r]);
        load();
    }
    async function askByNick(nick){
        if(!allowed())return;
        const {data,error}=await client.rpc('find_player',{p_nick:nick});
        if(error){toast('Нет связи с сервером. Попробуй ещё раз.');return;}
        const p=data?.[0];
        if(!p){toast('Игрока с таким ником нет');return;}
        if(friends.has(p.id)){toast(`${safe(p.nick)} уже твой друг`);return;}
        ask(p.id,p.nick);
    }
    async function answerRequest(id,yes){if(yes&&!allowed())return;requests.delete(id);paint();if(yes)globalThis.Skills?.addXp('social',15);await rpc('answer_friend_request',{other:id,yes});load();}
    async function unfriend(id){if(call?.with===id)hangUp();await rpc('remove_friend',{other:id});load();}
    async function block(id,nick){
        if(call?.with===id)hangUp();
        const f=friends.get(id);if(f){client.removeChannel(f.ch);friends.delete(id);}
        requests.delete(id);asked.delete(id);blocked.set(id,safe(nick));paint();
        await rpc('block_player',{other:id});toast(`${safe(nick)} заблокирован`);load();
    }
    // Жалоба: причина из списка уходит на сервер, игрок сразу блокируется.
    async function report(id,nick){
        if(!okId(id)||!globalThis.Safety)return;
        const sent=await globalThis.Safety.report(id,safe(nick));
        if(sent===null)return;
        block(id,nick);
    }
    async function unblock(id){blocked.delete(id);paint();await rpc('unblock_player',{other:id});load();}
    addEventListener('pagehide',()=>{if(call)hangUp();});

    // ---------- voice ----------
    // Free public STUN servers help two browsers find each other. On some mobile and
    // school networks that is not enough and a TURN relay is needed: put it in TURN below.
    const TURN=[];   // e.g. {urls:'turn:…',username:'…',credential:'…'}
    const ICE=[{urls:['stun:stun.l.google.com:19302','stun:stun.cloudflare.com:3478']},...TURN];
    let call=null;   // {with,nick,state:'calling'|'ringing'|'talking',pc,mic,started,timer}
    const voice=new Audio();voice.autoplay=true;voice.playsInline=true;

    async function microphone(){
        if(!navigator.mediaDevices?.getUserMedia)throw new Error('nomic');
        return navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true},video:false});
    }
    function peer(){
        const pc=new RTCPeerConnection({iceServers:ICE});
        pc.onicecandidate=e=>{if(e.candidate&&call)toFriend(call.with,{t:'ice',c:e.candidate.toJSON()});};
        pc.ontrack=e=>{voice.srcObject=e.streams[0]||new MediaStream([e.track]);voice.play().catch(()=>{});};
        pc.onconnectionstatechange=()=>{
            if(!call||call.pc!==pc)return;
            if(pc.connectionState==='connected'){call.state='talking';call.started=Date.now();clearTimeout(call.timer);paintCall();}
            else if(pc.connectionState==='failed'){toFriend(call.with,{t:'hangup'});endCall('📵 Не получилось соединиться. Возможно, мешает сеть.');}
        };
        return pc;
    }
    async function ring(id){
        if(call||!friends.has(id)||!allowed())return;
        document.getElementById('life-menu')?.removeAttribute('open');
        if(!friends.get(id).online){toast('Друг сейчас не в игре');return;}
        if(globalThis.Safety&&!await globalThis.Safety.remind())return;
        if(call||!friends.has(id))return;
        call={with:id,nick:friends.get(id).nick,state:'calling',pc:null,mic:null,pending:[]};
        paintCall();
        try{call.mic=await microphone();}catch{endCall('Нет доступа к микрофону. Разреши его в браузере.');return;}
        if(!call)return;
        toFriend(id,{t:'call'});
        call.timer=setTimeout(()=>{if(call?.state==='calling'){toFriend(id,{t:'hangup'});endCall('Друг не ответил');}},35000);
        beep('out');
    }
    async function answer(){
        if(!call||call.state!=='ringing')return;
        if(globalThis.Safety&&!await globalThis.Safety.remind()){if(call?.state==='ringing')declineCall();return;}
        if(!call||call.state!=='ringing')return;
        stopBeep();call.state='connecting';paintCall();
        try{call.mic=await microphone();}catch{toFriend(call.with,{t:'decline'});endCall('Нет доступа к микрофону. Разреши его в браузере.');return;}
        if(!call)return;
        call.pc=peer();for(const t of call.mic.getTracks())call.pc.addTrack(t,call.mic);
        toFriend(call.with,{t:'accept'});
        call.timer=setTimeout(()=>{if(call&&call.state!=='talking'){toFriend(call.with,{t:'hangup'});endCall('Не получилось соединиться. Возможно, мешает сеть.');}},25000);
    }
    function declineCall(){if(!call)return;toFriend(call.with,{t:'decline'});endCall('');}
    function hangUp(){if(!call)return;toFriend(call.with,{t:'hangup'});endCall('');}
    function endCall(note){
        if(!call)return;
        // «Общение»: 5 опыта за каждую минуту разговора (до 30 за звонок).
        if(call.state==='talking'&&call.started)globalThis.Skills?.addXp('social',Math.min(30,5*Math.floor((Date.now()-call.started)/60000)));
        clearTimeout(call.timer);stopBeep();
        call.pc?.close();call.mic?.getTracks().forEach(t=>t.stop());
        voice.srcObject=null;call=null;paintCall();if(note)toast(note);
    }
    async function voiceMail(m){
        if(m.t==='call'){
            if(!allowed()){toFriend(m.from,{t:'decline'});return;}
            if(call){toFriend(m.from,{t:'busy'});return;}
            call={with:m.from,nick:friends.get(m.from).nick,state:'ringing',pc:null,mic:null,pending:[]};
            call.timer=setTimeout(()=>{if(call?.state==='ringing')endCall(`Пропущенный звонок от ${call.nick}`);},35000);
            beep('in');paintCall();return;
        }
        if(!call||call.with!==m.from)return;
        if(m.t==='busy')endCall(`${call.nick} сейчас разговаривает`);
        else if(m.t==='decline')endCall(`${call.nick} не может ответить`);
        else if(m.t==='hangup')endCall(call.state==='ringing'?`Пропущенный звонок от ${call.nick}`:'Разговор закончен');
        else if(m.t==='accept'&&call.state==='calling'){
            stopBeep();call.state='connecting';paintCall();
            clearTimeout(call.timer);
            call.timer=setTimeout(()=>{if(call&&call.state!=='talking'){toFriend(call.with,{t:'hangup'});endCall('📵 Не получилось соединиться. Возможно, мешает сеть.');}},25000);
            call.pc=peer();for(const t of call.mic.getTracks())call.pc.addTrack(t,call.mic);
            const offer=await call.pc.createOffer();await call.pc.setLocalDescription(offer);
            toFriend(call.with,{t:'sdp',d:{type:offer.type,sdp:offer.sdp}});
        }else if(m.t==='sdp'&&call.pc&&m.d&&['offer','answer'].includes(m.d.type)&&typeof m.d.sdp==='string'){
            try{
                await call.pc.setRemoteDescription(m.d);
                for(const c of call.pending.splice(0))await call.pc.addIceCandidate(c).catch(()=>{});
                if(m.d.type==='offer'){
                    const ans=await call.pc.createAnswer();await call.pc.setLocalDescription(ans);
                    toFriend(call.with,{t:'sdp',d:{type:ans.type,sdp:ans.sdp}});
                }
            }catch(e){console.warn('voice',e);}
        }else if(m.t==='ice'&&m.c){
            if(call.pc?.remoteDescription)call.pc.addIceCandidate(m.c).catch(()=>{});else call.pending.push(m.c);
        }
    }
    function toggleMic(){
        if(!call?.mic)return;
        const track=call.mic.getAudioTracks()[0];if(!track)return;
        track.enabled=!track.enabled;paintCall();
    }

    // a soft telephone tone made on the spot, no sound files
    let tone=null;
    function beep(kind){
        stopBeep();
        const bus=globalThis.GameAudio;
        if(!bus?.wake())return;
        // A call owns its ringer, never the shared game context.
        let current=null;
        function play(){
            if(!bus.enabled())return;
            const ctx=bus.context,t=ctx.currentTime,incoming=kind==='in';
            const o=ctx.createOscillator(),g=ctx.createGain();
            o.frequency.value=incoming?660:440;
            g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(.058,t+.04);
            g.gain.setValueAtTime(.058,t+(incoming?.32:.75));
            g.gain.linearRampToValueAtTime(0,t+(incoming?.43:.91));
            o.connect(g).connect(bus.output);o.start(t);o.stop(t+1);
            current=()=>{g.gain.cancelScheduledValues(ctx.currentTime);g.gain.setTargetAtTime(0,ctx.currentTime,.01);};
        }
        play();tone={stop:()=>current?.(),timer:setInterval(play,kind==='in'?1400:3000)};
    }
    function stopBeep(){if(!tone)return;clearInterval(tone.timer);tone.stop();tone=null;}

    // ---------- look ----------
    const css=document.createElement('style');css.textContent=`
#friends-open{position:fixed;left:calc(50% + var(--net-w,190px)/2 + 6px);top:max(10px,env(safe-area-inset-top));z-index:6;
  padding:6px 12px;border-radius:999px;border:1px solid #cfd6c6;background:#fbfaf5ee;color:#24302a;font:600 13px system-ui;box-shadow:0 2px 8px #0002}
@media (max-width:560px){#friends-open{left:max(10px,env(safe-area-inset-left));top:calc(max(10px,env(safe-area-inset-top)) + 62px);padding:8px 12px;font-size:16px}#friends-open .word{display:none}}
#friends-open b{display:inline-block;min-width:18px;margin-left:4px;padding:0 5px;border-radius:9px;background:#d9553f;color:#fff;font-size:12px}
body:has(#landscape-menu:not([hidden])) #friends-open{display:none}
#friends-panel{box-sizing:border-box;position:fixed;inset:0;margin:auto;z-index:40;width:min(380px,calc(100vw - 20px));max-height:min(620px,calc(100dvh - 20px));overflow:auto;
  padding:16px;border:0;border-radius:18px;background:#fbfaf5;color:#24302a;font:15px system-ui;box-shadow:0 10px 40px #0005}
#friends-panel::backdrop{background:#0004}
#friends-panel h2{margin:0;font-size:20px}#friends-panel h3{margin:16px 0 6px;font-size:14px;color:#5b6a60;text-transform:uppercase;letter-spacing:.04em}
#friends-panel .head{display:flex;justify-content:space-between;align-items:center}
#friends-panel .head button{width:36px;height:36px;border-radius:50%;border:0;background:#ecefe6;font-size:20px;color:#24302a}
#friends-panel ul{list-style:none;margin:0;padding:0}
#friends-panel li{display:flex;align-items:center;gap:8px;padding:7px 0;border-bottom:1px solid #e6e8de}
#friends-panel li span{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#friends-panel li i{display:inline-block;width:9px;height:9px;border-radius:50%;background:#b9beb4;margin-right:6px}
#friends-panel li i.on{background:#3fae5b}
#friends-panel li button,#voice-bar button{border:1px solid #cfd6c6;background:#fff;color:#24302a;border-radius:10px;padding:6px 10px;font:600 13px system-ui;min-height:34px}
#friends-panel li button.main,#voice-bar button.main{background:#2f7d4f;border-color:#2f7d4f;color:#fff}
#friends-panel li button.warn,#voice-bar button.warn{background:#c8483a;border-color:#c8483a;color:#fff}
#friends-panel .empty,#friends-panel .note{color:#6c776f;font-size:13px;margin:4px 0}
#friends-panel .note{margin-top:14px;padding:9px 11px;border-radius:12px;background:#eef3e8}
#friends-panel .handset,#voice-bar .handset{display:grid;place-items:center}
.handset svg{width:22px;height:22px;fill:#fff;display:block}.handset.down svg{transform:rotate(135deg)}
#voice-bar .handset svg{width:28px;height:28px}
#friends-panel .grown{margin-top:10px;border-top:1px solid #e6e8de}
#friends-panel .grown summary{display:flex;align-items:center;justify-content:center;gap:6px;min-height:44px;cursor:pointer;list-style:none;color:#5b6a60;font:600 14px system-ui}
#friends-panel .grown summary::-webkit-details-marker{display:none}
#friends-panel .grown summary::after{content:'▾'}#friends-panel .grown[open] summary::after{content:'▴'}
#voice-bar[hidden]{display:none}
/* Пока идёт звонок, плашки наград стоят под его полоской, а не за ней. */
body:has(#voice-bar:not([hidden])) #hud-activity{margin-top:70px}
#voice-bar:popover-open{right:auto;bottom:auto;margin:0;border:0;overflow:visible}
#voice-bar button.big{min-width:52px;min-height:46px;font-size:24px;padding:4px 10px;border-radius:14px}
#friends-panel .fr-face{flex:0 0 auto;width:34px;height:34px;border-radius:50%;object-fit:cover;background:#dfe6d8;display:inline-flex;align-items:center;justify-content:center;font:700 16px system-ui;color:#35503f}
#friends-panel li button{min-width:40px;font-size:18px}
#friends-panel li button.warn{background:#fff;border:2px solid #c8483a;color:#c8483a}
#friends-panel button.plus{font:900 24px/1 system-ui!important;color:#fff}
#friends-panel .fr-offline{display:flex;align-items:center;justify-content:center;gap:14px;padding:14px 0;font-size:30px}
#friends-panel .by-nick .kid-emoji{font-size:22px;align-self:center}
#voice-bar span{white-space:nowrap;min-width:0;overflow:hidden;text-overflow:ellipsis}
#voice-bar button{flex:none}
#friends-panel .by-nick{display:flex;gap:6px;margin:10px 0 0}
#friends-panel .by-nick input{flex:1;min-width:0;min-height:36px;border-radius:10px;border:1px solid #cfd6c6;padding:0 10px;font:15px system-ui}
#friends-panel .by-nick button{border-radius:10px;padding:6px 10px;font:600 13px system-ui;background:#2f7d4f;border:1px solid #2f7d4f;color:#fff}
#friends-panel > button.main{width:100%;min-height:42px;border-radius:12px;border:0;background:#2f7d4f;color:#fff;font:600 15px system-ui}
#voice-bar{position:fixed;left:50%;transform:translateX(-50%);top:calc(max(10px,env(safe-area-inset-top)) + 60px);z-index:41;display:flex;gap:8px;align-items:center;flex-wrap:nowrap;justify-content:center;
  width:max-content;box-sizing:border-box;max-width:calc(100vw - 20px);padding:8px 10px;border-radius:16px;background:#fbfaf5;color:#24302a;font:600 14px system-ui;box-shadow:0 4px 18px #0004}
`;
    document.head.append(css);
    const el=(tag,props={},...kids)=>{const n=Object.assign(document.createElement(tag),props);n.append(...kids);return n;};

    const openBtn=el('button',{type:'button',id:'friends-open'});
    document.body.append(openBtn);
    const panel=el('dialog',{id:'friends-panel'});panel.setAttribute('aria-label','Друзья');
    document.body.append(panel);
    openBtn.onclick=()=>{panel.showModal();paint(true);loadHomes();};
    // 🏠 — в гости к другу: его участок рядом или в другом районе (hood.js).
    const homes=new Map();   // uid -> {room,plots}
    async function loadHomes(){
        try{
            const list=await globalThis.HomeHood?.friends()||[];
            homes.clear();for(const f of list)if(okId(f.friend)&&f.plots.length&&!homes.has(f.friend))homes.set(f.friend,f);
            paint(true);
        }catch(e){console.warn('friends homes',e);}
    }
    function visitFriend(id){
        const h=homes.get(id),hood=globalThis.HomeHood,H=globalThis.Homestead;
        if(!h||!hood)return;
        const spot=h.room===hood.room&&H?.spotOf(h.plots[0]);
        if(call&&!spot)hangUp();   // другой район — страница откроется заново
        panel.close();globalThis.Skills?.visitGift();
        if(spot)globalThis.walkTravel?.(spot.x,spot.z);else hood.visit(h.room,h.plots[0]);
    }
    panel.addEventListener('click',e=>{if(e.target===panel)panel.close();});
    // keep the button next to the «В игре» badge whatever its width
    setInterval(()=>{const b=document.getElementById('net-badge');if(b)openBtn.style.setProperty('--net-w',b.offsetWidth+'px');},1000);

    function toast(text){walkFeedback(panel,text,3500);}
    function row(label,...buttons){return el('li',{},label,...buttons);}
    function btn(text,onclick,cls='',label=''){const b=el('button',{type:'button',className:cls,onclick},text);if(label){b.setAttribute('aria-label',label);b.title=label;}return b;}
    // Лицо игрока рядом с ником: его житель (если он сейчас в игре), иначе первая буква.
    function face(uid,name){
        const p=uid&&people().find(x=>x.uid===uid);
        let src=null;try{src=p?.model&&typeof ResidentFace!=='undefined'?ResidentFace.portrait(p.model):null;}catch{}
        if(!src&&p?.model)src='models/'+p.model+'-portrait.jpg?v=people6';
        if(src){const img=el('img',{className:'fr-face',alt:'',src:String(src)});img.onerror=()=>img.replaceWith(el('b',{className:'fr-face'},String(name||'?')[0]));return img;}
        return el('b',{className:'fr-face'},String(name||'?')[0]);
    }
    // Белая трубка: на зелёной кнопке — говорить, на красной лежит — закончить (📞 и 📵 на цветном фоне сливались).
    function handset(down=false){
        const s=el('span',{className:'handset'+(down?' down':'')});
        s.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6.6 10.8c1.4 2.8 3.8 5.1 6.6 6.6l2.2-2.2c.3-.3.7-.4 1-.2 1.1.4 2.3.6 3.6.6.6 0 1 .4 1 1V20c0 .6-.4 1-1 1C10.6 21 3 13.4 3 4c0-.6.4-1 1-1h3.5c.6 0 1 .4 1 1 0 1.2.2 2.4.6 3.6.1.4 0 .7-.2 1z"/></svg>';
        return s;
    }
    function nickSpan(text,...before){const s=el('span',{},...before,text);s.setAttribute('translate','no');return s;}
    // Заявка в друзья: плашку можно нажать — откроется окно друзей.
    function askedToast(nick){
        walkNotice(`👋 ${nick} хочет дружить`,'',6000,()=>openBtn.click());
    }
    function section(title,items,empty){
        const ul=el('ul');ul.append(...items);
        return [el('h3',{},title),items.length?ul:el('p',{className:'empty'},empty)];
    }
    // Всё для взрослого — под одной строкой, чтобы ребёнок видел в окне только друзей.
    let grownOpen=false;
    function grownUps(...kids){
        const d=el('details',{className:'grown',open:grownOpen},el('summary',{},'🧑 Для взрослых'),...kids);
        d.ontoggle=()=>{grownOpen=d.open;};
        return d;
    }
    let painted='';
    function paint(force){
        const waiting=allowed()?requests.size:0;
        const label='👥'+(waiting||'');
        if(openBtn.dataset.label!==label){
            openBtn.dataset.label=label;openBtn.replaceChildren(el('span',{className:'kid-emoji'},'👥'),el('span',{className:'word'},' Друзья'));openBtn.setAttribute('aria-label','Друзья');
            if(waiting)openBtn.append(el('b',{},String(waiting)));
        }
        if(!panel.open)return;
        const sig=JSON.stringify([me,loaded,failed,[...openMore],[...requests],[...friends].map(([id,f])=>[id,f.nick,f.online]),people().map(p=>[p.uid,p.name]),[...asked.keys()],[...blocked.keys()],!!call,globalThis.Family?.sig,allowed()]);
        if(sig===painted&&force!==true)return;painted=sig;
        const close=btn('×',()=>panel.close(),'ui-icon-btn','Закрыть');
        const head=el('div',{className:'head'},el('h2',{},'Друзья'),close);
        if(!me){
            const signIn=btn('🔑 Войти',()=>Account.signOut(),'main','Войти или создать аккаунт');
            panel.replaceChildren(head,el('p',{className:'note'},'🔑 → 👥 📞 Дружить и звонить можно только с аккаунтом.'),signIn);
            return;
        }
        if(!allowed()){
            // Пока взрослый не разрешил, друзей, заявок и звонков нет.
            const grown=btn('🧑 Позвать взрослого',async()=>{if(await globalThis.Safety.askAdult()){await globalThis.Safety.remind(true);load();paint(true);}},'main','Взрослый включает друзей и звонки');
            panel.replaceChildren(head,el('p',{className:'note'},'🔒 Друзей и звонки включает взрослый. Позови маму, папу или другого взрослого.'),grown,globalThis.Safety.links());
            return;
        }
        // 21.12 (T8): кнопки — значками (✓ ✕ 🚫 💔 🔓 📞), у каждого игрока — лицо его жителя.
        // 🚫 и ⚠️ везде за одной кнопкой «⋯»: рядом с «✓» и «+» малыш нажимал их случайно.
        const guard=(id,name)=>{
            const extra=()=>[btn('🚫',()=>{openMore.delete(id);block(id,name);},'warn','Заблокировать'),btn('⚠️',()=>{openMore.delete(id);report(id,name);},'warn','Пожаловаться')];
            if(openMore.has(id))return extra();
            const more=btn('⋯',()=>{openMore.add(id);more.replaceWith(...extra());},'','Ещё');
            return [more];
        };
        const reqs=[...requests].map(([id,name])=>row(face(id,name),nickSpan(name),btn('✓',()=>answerRequest(id,true),'main','Принять'),btn('✕',()=>answerRequest(id,false),'','Нет'),...guard(id,name)));
        const fr=[...friends].sort((a,b)=>(b[1].online-a[1].online)||a[1].nick.localeCompare(b[1].nick)).map(([id,f])=>{
            const label=nickSpan(f.nick,el('i',{className:f.online?'on':''}));label.title=f.online?'В игре':'Не в игре';
            const kin=globalThis.Family?.friendButtons?.(id,f.nick)||[];   // «Позвать в семью» нужна редко: она за «⋯», чтобы ник помещался
            const extra=()=>[...kin.filter(k=>k.tagName==='BUTTON'),btn('💔',()=>{openMore.delete(id);unfriend(id);},'','Удалить из друзей'),btn('🚫',()=>{openMore.delete(id);block(id,f.nick);},'warn','Заблокировать'),btn('⚠️',()=>{openMore.delete(id);report(id,f.nick);},'warn','Пожаловаться')];
            const more=btn('⋯',()=>{openMore.add(id);more.replaceWith(...extra());},'','Ещё');
            const callBtn=btn(handset(),()=>{panel.close();ring(id);},'main','Позвонить');callBtn.disabled=!f.online||!!call;callBtn.dataset.act='call';
            const visitBtn=homes.has(id)?[btn('🏠',()=>visitFriend(id),'','В гости')]:[];if(visitBtn[0])visitBtn[0].dataset.act='visit';
            return row(face(id,f.nick),label,callBtn,...visitBtn,...kin.filter(k=>k.tagName!=='BUTTON'),...(openMore.has(id)?extra():[more]));
        });
        const out=[...asked].map(([id,name])=>row(face(id,name),nickSpan(name),el('em',{className:'empty',title:'Ждём ответа'},'⏳')));
        const near=[];const seen=new Set();
        for(const p of people()){
            if(p.uid===me||seen.has(p.uid||p.name))continue;seen.add(p.uid||p.name);
            // Кто сам прислал заявку, уже стоит наверху в «Хотят дружить» — второй раз не показываем.
            if(p.uid&&(friends.has(p.uid)||blocked.has(p.uid)||asked.has(p.uid)||requests.has(p.uid)))continue;
            const name=safe(p.name);
            near.push(okId(p.uid)?row(face(p.uid,name),nickSpan(name),btn('+',()=>ask(p.uid,name),'main plus','Дружить'),...guard(p.uid,name))
                :row(face(null,name),nickSpan(name),el('em',{className:'empty',title:'Без аккаунта'},'👤✖')));
        }
        const byNick=el('form',{className:'by-nick'});
        const nickField=el('input',{placeholder:'Ник друга',maxLength:16,required:true,autocomplete:'off'});nickField.setAttribute('aria-label','Ник друга');
        byNick.append(el('span',{className:'kid-emoji',title:'Найти по нику'},'🔎'),nickField,el('button',{type:'submit',className:'main plus',title:'Добавить',ariaLabel:'Добавить'},'+'));
        byNick.onsubmit=e=>{e.preventDefault();const n=nickField.value.trim();if(n.length>=2){askByNick(n);nickField.value='';}};
        const bl=[...blocked].map(([id,name])=>row(face(id,name),nickSpan(name),btn('🔓',()=>unblock(id),'','Разблокировать')));
        // Нет связи: значок и кнопка «ещё раз» вместо вечного «Загружаем…».
        const offline=el('div',{className:'fr-offline'},el('span',{className:'kid-emoji',title:'Нет связи с сервером'},'📡✖'),btn('⟳',()=>{failed=false;paint(true);load();},'main','Попробовать ещё раз'));
        panel.replaceChildren(head,
            ...(globalThis.Family?.panelTop?.()||[]),
            ...(reqs.length?section('Хотят дружить',reqs,''):[]),
            ...(failed&&!loaded?[offline]:section('Мои друзья',fr,loaded?'Пока никого. Добавь игроков, которые сейчас рядом, или найди друга по нику.':'⏳')),
            byNick,
            ...(out.length?section('Ждут ответа',out,''):[]),
            ...section('Сейчас в игре',near,'Других игроков сейчас нет.'),
            ...(bl.length?section('Заблокированы',bl,''):[]),
            el('p',{className:'note'},'🔒 Не говори свой адрес, школу и телефон. Обижают — нажми 🚫 или ⚠️ и расскажи взрослому.'),
            ...(globalThis.Safety?[grownUps(btn('Выключить друзей и звонки',async()=>{if(!await globalThis.Safety.askAdult())return;globalThis.Safety.revoke();if(call)hangUp();paint(true);},'','Взрослый выключает друзей и звонки'),globalThis.Safety.links())]:[]));
    }
    setInterval(()=>{if(panel.open)paint();},3000);

    // 21.12 (T8): полоска звонка — «поверх всего» (popover): её не прячут ни меню ☰, ни любое окно.
    // Раньше она жила в #top-chips, а тот скрыт, пока открыто меню или окно, и звонка не было видно.
    const bar=el('div',{id:'voice-bar',hidden:true});bar.setAttribute('translate','no');
    const top=typeof bar.showPopover==='function';if(top)bar.popover='manual';
    document.body.append(bar);
    let clock=0,raised=0;
    function raise(){
        // Окно, открытое после звонка, ложится сверху — поднимаем полоску снова.
        if(!top||bar.hidden)return;
        const n=document.querySelectorAll('dialog[open]').length;
        if(bar.matches(':popover-open')&&n<=raised)return;
        try{if(bar.matches(':popover-open'))bar.hidePopover();bar.showPopover();}catch{}
        raised=n;
    }
    setInterval(raise,500);
    function showBar(on){
        bar.hidden=!on;
        if(!top)return;
        try{if(on){raised=-1;raise();}else if(bar.matches(':popover-open'))bar.hidePopover();}catch{}
    }
    function paintCall(){
        globalThis.GameAudio?.setCall?.(call?voice:null);
        clearInterval(clock);
        if(!call){showBar(false);bar.replaceChildren();paint();return;}
        if(panel.open)panel.close();showBar(true);
        const who=call.nick;
        if(call.state==='ringing'){
            bar.replaceChildren(nickSpan(who,'📞 '),btn(handset(),answer,'main big','Ответить'),btn(handset(true),declineCall,'warn big','Отклонить'));
        }else{
            const status=el('span');
            const muted=call.mic&&!call.mic.getAudioTracks()[0]?.enabled;
            const mic=btn(muted?'🔇':'🎤',toggleMic,'big',muted?'Микрофон выключен':'Микрофон включён');mic.setAttribute('aria-pressed',String(!muted));
            mic.disabled=!call.mic;
            const tick=()=>{
                if(!call)return;
                if(call.state==='talking'){const s=Math.floor((Date.now()-call.started)/1000);status.textContent=`🔊 ${who} · ${Math.floor(s/60)}:${String(s%60).padStart(2,'0')}`;}
                else status.textContent=call.state==='calling'?`📞 ${who} …`:`📞 ${who} ⏳`;
            };
            tick();clock=setInterval(tick,1000);
            status.setAttribute('translate','no');
            bar.replaceChildren(status,mic,btn(handset(true),hangUp,'warn big','Положить трубку'));
        }
        paint();
    }


    paint();
    return {get friendIds(){return new Set(friends.keys());},isFriend:id=>friends.has(id),isBlocked:id=>blocked.has(id),ask,ring,
        tellWhere:tellAll,get toldAt(){return spotAt;},
        // Друзья в игре, которые сказали, где они: [{uid,name,...where}]
        wheres:()=>allowed()?[...friends].filter(([,f])=>f.online&&f.where).map(([uid,f])=>({uid,name:f.nick,...f.where})):[]};
}
