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
function createFriends({client,me,people}){
    const safe=text=>String(text||'').replace(/[\u0000-\u001f<>&"'`]/g,'').replace(/\s+/g,' ').trim().slice(0,16)||'Игрок';
    const okId=v=>typeof v==='string'&&/^[0-9a-f-]{36}$/.test(v);
    const friends=new Map();    // uid -> {nick,topic,ch,online}
    const requests=new Map();   // uid -> nick: asked to be my friend
    const asked=new Map();      // uid -> nick: I asked them
    const blocked=new Map();    // uid -> nick
    let loaded=false;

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
                const keep=new Set();requests.clear();asked.clear();blocked.clear();
                for(const r of rows||[]){
                    const other=r.a===me?r.b:r.a,nick=names.get(other)||'Игрок';
                    if(r.status==='accepted'){
                        keep.add(other);
                        const topic=`pair:${r.a}:${r.b}:${r.secret}`;
                        let f=friends.get(other);
                        if(f&&f.topic!==topic){client.removeChannel(f.ch);friends.delete(other);f=null;}
                        if(!f){f={nick,topic,ch:null,online:false};friends.set(other,f);join(other,f);if(loaded)toast(`${nick} теперь твой друг`);}
                        f.nick=nick;
                    }else if(r.requester===me)asked.set(other,nick);
                    else{if(loaded&&!requests.has(other))toast(`${nick} хочет дружить`);requests.set(other,nick);}
                }
                for(const [id,f] of friends)if(!keep.has(id)){client.removeChannel(f.ch);friends.delete(id);if(call?.with===id)endCall('');}
                for(const r of bl||[])blocked.set(r.blocked,names.get(r.blocked)||'Игрок');
                loaded=true;
            }catch(e){console.warn('friends',e);}
            finally{loading=null;paint();if(again){again=false;load();}}
        })();
        return loading;
    }
    function join(id,f){
        f.ch=client.channel(f.topic,{config:{private:true,broadcast:{self:false},presence:{key:me}}});
        f.ch.on('broadcast',{event:'m'},({payload})=>{if(friends.get(id)===f)voiceMail({...(payload||{}),from:id});});
        f.ch.on('presence',{event:'sync'},()=>{
            const on=Object.keys(f.ch.presenceState()).includes(id);
            if(on!==f.online){f.online=on;paint();if(!on&&call?.with===id&&call.state!=='talking')endCall(`${f.nick} вышел из игры`);}
        });
        f.ch.subscribe(status=>{if(status==='SUBSCRIBED')f.ch.track({at:Date.now()});});
    }
    const toFriend=(id,payload)=>{const f=friends.get(id);if(f?.ch)f.ch.send({type:'broadcast',event:'m',payload});};

    // the server rings this when somebody asks, answers or removes
    let notices=null;
    if(me){
        notices=client.channel('notice:'+me,{config:{private:true}});
        notices.on('broadcast',{event:'friends'},()=>load());
        notices.subscribe();
        load();setInterval(load,60000);
    }

    // ---------- friend actions ----------
    const said={pending:'Запрос отправлен',friends:'Теперь вы друзья',blocked:'Не получилось: этот игрок недоступен',too_many:'Слишком много запросов. Подожди ответа.',bad:'Не получилось'};
    async function rpc(name,args){
        const {data,error}=await client.rpc(name,args);
        if(error){console.warn(name,error);toast('Нет связи с сервером. Попробуй ещё раз.');return null;}
        return data;
    }
    async function ask(id,nick){
        if(!okId(id)||id===me)return;
        asked.set(id,safe(nick));paint();
        const r=await rpc('send_friend_request',{target:id});
        if(r&&said[r])toast(said[r]);
        load();
    }
    async function askByNick(nick){
        const {data,error}=await client.rpc('find_player',{p_nick:nick});
        if(error){toast('Нет связи с сервером. Попробуй ещё раз.');return;}
        const p=data?.[0];
        if(!p){toast('Игрока с таким ником нет');return;}
        if(friends.has(p.id)){toast(`${safe(p.nick)} уже твой друг`);return;}
        ask(p.id,p.nick);
    }
    async function answerRequest(id,yes){requests.delete(id);paint();if(yes)globalThis.Skills?.addXp('social',15);await rpc('answer_friend_request',{other:id,yes});load();}
    async function unfriend(id){if(call?.with===id)hangUp();await rpc('remove_friend',{other:id});load();}
    async function block(id,nick){
        if(call?.with===id)hangUp();
        const f=friends.get(id);if(f){client.removeChannel(f.ch);friends.delete(id);}
        requests.delete(id);asked.delete(id);blocked.set(id,safe(nick));paint();
        await rpc('block_player',{other:id});toast(`${safe(nick)} заблокирован`);load();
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
            else if(pc.connectionState==='failed')endCall('Не получилось соединиться. Возможно, мешает сеть.');
        };
        return pc;
    }
    async function ring(id){
        if(call||!friends.has(id))return;
        if(!friends.get(id).online){toast('Друг сейчас не в игре');return;}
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
        let ctx;try{ctx=new (window.AudioContext||window.webkitAudioContext)();}catch{return;}
        const play=()=>{
            const o=ctx.createOscillator(),g=ctx.createGain();
            o.frequency.value=kind==='in'?660:440;g.gain.value=0;
            o.connect(g).connect(ctx.destination);const t=ctx.currentTime;
            g.gain.linearRampToValueAtTime(.08,t+.05);g.gain.setValueAtTime(.08,t+(kind==='in'?.35:.9));g.gain.linearRampToValueAtTime(0,t+(kind==='in'?.45:1));
            o.start(t);o.stop(t+1.1);
        };
        play();tone={ctx,timer:setInterval(play,kind==='in'?1400:3000)};
    }
    function stopBeep(){if(!tone)return;clearInterval(tone.timer);tone.ctx.close().catch(()=>{});tone=null;}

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
#voice-bar[hidden]{display:none}
#voice-bar span{white-space:nowrap}
#friends-panel .by-nick{display:flex;gap:6px;margin:10px 0 0}
#friends-panel .by-nick input{flex:1;min-width:0;min-height:36px;border-radius:10px;border:1px solid #cfd6c6;padding:0 10px;font:15px system-ui}
#friends-panel .by-nick button{border-radius:10px;padding:6px 10px;font:600 13px system-ui;background:#2f7d4f;border:1px solid #2f7d4f;color:#fff}
#friends-panel > button.main{width:100%;min-height:42px;border-radius:12px;border:0;background:#2f7d4f;color:#fff;font:600 15px system-ui}
#voice-bar{position:fixed;left:50%;transform:translateX(-50%);top:calc(max(10px,env(safe-area-inset-top)) + 44px);z-index:41;display:flex;gap:8px;align-items:center;flex-wrap:wrap;justify-content:center;
  max-width:calc(100vw - 20px);padding:8px 10px;border-radius:16px;background:#fbfaf5f5;color:#24302a;font:600 14px system-ui;box-shadow:0 4px 18px #0004}
#friends-toast{position:fixed;left:50%;transform:translateX(-50%);top:calc(max(10px,env(safe-area-inset-top)) + 96px);z-index:42;padding:8px 14px;border-radius:12px;
  background:#24302aee;color:#fff;font:600 14px system-ui;pointer-events:none;transition:opacity .4s}`;
    document.head.append(css);
    const el=(tag,props={},...kids)=>{const n=Object.assign(document.createElement(tag),props);n.append(...kids);return n;};

    const openBtn=el('button',{type:'button',id:'friends-open'});
    document.body.append(openBtn);
    const panel=el('dialog',{id:'friends-panel'});panel.setAttribute('aria-label','Друзья');
    document.body.append(panel);
    openBtn.onclick=()=>{panel.showModal();paint(true);};
    panel.addEventListener('click',e=>{if(e.target===panel)panel.close();});
    // keep the button next to the «В игре» badge whatever its width
    setInterval(()=>{const b=document.getElementById('net-badge');if(b)openBtn.style.setProperty('--net-w',b.offsetWidth+'px');},1000);

    let toastEl=null,toastTimer=0;
    function toast(text){
        if(!toastEl){toastEl=el('div',{id:'friends-toast',role:'status'});document.body.append(toastEl);}
        toastEl.textContent=text;toastEl.style.opacity=1;clearTimeout(toastTimer);
        toastTimer=setTimeout(()=>{toastEl.style.opacity=0;},3500);
    }
    function row(label,...buttons){return el('li',{},label,...buttons);}
    function btn(text,onclick,cls=''){const b=el('button',{type:'button',className:cls,onclick},text);return b;}
    function section(title,items,empty){
        const ul=el('ul');ul.append(...items);
        return [el('h3',{},title),items.length?ul:el('p',{className:'empty'},empty)];
    }
    let painted='';
    function paint(force){
        const label='👥'+(requests.size||'');
        if(openBtn.dataset.label!==label){
            openBtn.dataset.label=label;openBtn.replaceChildren(el('span',{className:'kid-emoji'},'👥'),el('span',{className:'word'},' Друзья'));openBtn.setAttribute('aria-label','Друзья');
            if(requests.size)openBtn.append(el('b',{},String(requests.size)));
        }
        if(!panel.open)return;
        const sig=JSON.stringify([me,loaded,[...requests],[...friends].map(([id,f])=>[id,f.nick,f.online]),people().map(p=>[p.uid,p.name]),[...asked.keys()],[...blocked.keys()],!!call,globalThis.Family?.sig]);
        if(sig===painted&&force!==true)return;painted=sig;
        const close=btn('×',()=>panel.close());close.setAttribute('aria-label','Закрыть');
        const head=el('div',{className:'head'},el('h2',{},'Друзья'),close);
        if(!me){
            const signIn=btn('Войти или создать аккаунт',()=>Account.signOut(),'main');
            panel.replaceChildren(head,el('p',{className:'note'},'Дружить и звонить можно только с аккаунтом. Так друзья сохранятся на любом телефоне и компьютере.'),signIn);
            return;
        }
        const reqs=[...requests].map(([id,name])=>row(el('span',{},name),btn('Принять',()=>answerRequest(id,true),'main'),btn('Нет',()=>answerRequest(id,false)),btn('🚫',()=>block(id,name),'warn')));
        const fr=[...friends].sort((a,b)=>(b[1].online-a[1].online)||a[1].nick.localeCompare(b[1].nick)).map(([id,f])=>{
            const label=el('span',{},el('i',{className:f.online?'on':''}),f.nick);label.title=f.online?'В игре':'Не в игре';
            const more=btn('⋯',()=>{more.replaceWith(btn('Удалить',()=>unfriend(id)),btn('🚫 Заблокировать',()=>block(id,f.nick),'warn'));});
            more.setAttribute('aria-label','Ещё');
            const callBtn=btn('📞',()=>{panel.close();ring(id);},'main');callBtn.disabled=!f.online||!!call;callBtn.setAttribute('aria-label','Позвонить');
            return row(label,callBtn,...(globalThis.Family?.friendButtons?.(id,f.nick)||[]),more);
        });
        const out=[...asked].map(([id,name])=>row(el('span',{},name),el('em',{className:'empty'},'ждём ответа')));
        const near=[];const seen=new Set();
        for(const p of people()){
            if(p.uid===me||seen.has(p.uid||p.name))continue;seen.add(p.uid||p.name);
            if(p.uid&&(friends.has(p.uid)||blocked.has(p.uid)||asked.has(p.uid)))continue;
            const name=safe(p.name);
            near.push(okId(p.uid)?row(el('span',{},name),btn('➕ Дружить',()=>ask(p.uid,name),'main'),btn('🚫',()=>block(p.uid,name),'warn'))
                :row(el('span',{},name),el('em',{className:'empty'},'без аккаунта')));
        }
        const byNick=el('form',{className:'by-nick'});
        const nickField=el('input',{placeholder:'Ник друга',maxLength:16,required:true,autocomplete:'off'});nickField.setAttribute('aria-label','Ник друга');
        byNick.append(nickField,el('button',{type:'submit',className:'main'},'➕ Добавить'));
        byNick.onsubmit=e=>{e.preventDefault();const n=nickField.value.trim();if(n.length>=2){askByNick(n);nickField.value='';}};
        const bl=[...blocked].map(([id,name])=>row(el('span',{},name),btn('Разблокировать',()=>unblock(id))));
        panel.replaceChildren(head,
            ...(globalThis.Family?.panelTop?.()||[]),
            ...(reqs.length?section('Хотят дружить',reqs,''):[]),
            ...section('Мои друзья',fr,loaded?'Пока никого. Добавь игроков, которые сейчас рядом, или найди друга по нику.':'Загружаем…'),
            byNick,
            ...(out.length?section('Ждут ответа',out,''):[]),
            ...section('Сейчас в игре',near,'Других игроков сейчас нет.'),
            ...(bl.length?section('Заблокированы',bl,''):[]),
            el('p',{className:'note'},'🔒 Позвонить можно только другу, и он сам решает, ответить или нет. Не говори в игре свой адрес, школу и телефон. Если кто-то обижает — нажми 🚫.'));
    }
    setInterval(()=>{if(panel.open)paint();},3000);

    const bar=el('div',{id:'voice-bar',hidden:true});document.body.append(bar);
    let clock=0;
    function paintCall(){
        clearInterval(clock);
        if(!call){bar.hidden=true;bar.replaceChildren();paint();return;}
        bar.hidden=false;if(panel.open)panel.close();
        const who=call.nick;
        if(call.state==='ringing'){
            bar.replaceChildren(el('span',{},`📞 Звонит ${who}`),btn('Ответить',answer,'main'),btn('Отклонить',declineCall,'warn'));
        }else{
            const status=el('span');
            const muted=call.mic&&!call.mic.getAudioTracks()[0]?.enabled;
            const mic=btn(muted?'🔇 Микрофон выкл.':'🎤 Микрофон вкл.',toggleMic);mic.setAttribute('aria-pressed',String(!muted));
            mic.disabled=!call.mic;
            const tick=()=>{
                if(!call)return;
                if(call.state==='talking'){const s=Math.floor((Date.now()-call.started)/1000);status.textContent=`🔊 ${who} · ${Math.floor(s/60)}:${String(s%60).padStart(2,'0')}`;}
                else status.textContent=call.state==='calling'?`📞 Звоним ${who}…`:`📞 Соединяем с ${who}…`;
            };
            tick();clock=setInterval(tick,1000);
            bar.replaceChildren(status,mic,btn('Положить трубку',hangUp,'warn'));
        }
        paint();
    }


    paint();
    return {get friendIds(){return new Set(friends.keys());},isFriend:id=>friends.has(id),ask,ring};
}
