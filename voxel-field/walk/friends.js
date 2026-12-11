'use strict';

// Friends and voice chat.
//  - Every game keeps a long random player number (riverside.pid) and a secret word
//    (riverside.palkey). The number is shown to the other players in the same room;
//    the secret word is only given to friends.
//  - A friend request goes to the other player's public mailbox «hi:<number>». Nothing
//    else is accepted there. When the request is accepted, both players swap their
//    secret words, and from then on they talk through private mailboxes
//    «pal:<number>:<secret>». Messages from anybody who is not a friend are ignored.
//  - Blocking somebody removes them from friends and changes the secret word, so the
//    blocked player cannot even ring the bell any more; the other friends get the new word.
//  - Voice goes straight from one browser to the other (WebRTC). The mailboxes only carry
//    the short «handshake» messages. Calls are only possible between friends, the other
//    side has to press «Ответить», and both have a microphone button and «Положить трубку».
//  - Friends, requests and the block list are kept in this browser (localStorage).
function createFriends({client,people,nick}){
    const store={
        get(key,fallback){try{const v=JSON.parse(localStorage.getItem(key));return v??fallback;}catch{return fallback;}},
        set(key,value){try{localStorage.setItem(key,JSON.stringify(value));}catch{}}
    };
    const token=()=>{const a=new Uint8Array(12);crypto.getRandomValues(a);return [...a].map(b=>(b%36).toString(36)).join('');};
    const okId=v=>typeof v==='string'&&/^[a-z0-9]{8,32}$/.test(v);
    const safe=text=>String(text||'').replace(/[\u0000-\u001f<>&"'`]/g,'').replace(/\s+/g,' ').trim().slice(0,16)||'Гость';
    let pid=store.get('riverside.pid',null);if(!okId(pid)){pid=token();store.set('riverside.pid',pid);}
    let key=store.get('riverside.palkey',null);if(!okId(key)){key=token();store.set('riverside.palkey',key);}
    const friends=new Map(Object.entries(store.get('riverside.friends',{})).filter(([id,f])=>okId(id)&&okId(f?.key)));
    const blocked=new Map(Object.entries(store.get('riverside.blocked',{})).filter(([id])=>okId(id)));
    const saveFriends=()=>store.set('riverside.friends',Object.fromEntries([...friends].map(([id,f])=>[id,{nick:f.nick,key:f.key}])));
    const saveBlocked=()=>store.set('riverside.blocked',Object.fromEntries(blocked));
    const requests=new Map();   // pid -> nick: people who asked to be my friend
    const asked=new Set();      // pids I asked
    const accepted=new Set();   // pids whose request I accepted, waiting for their secret word
    const online=new Map();     // friend pid -> last time heard

    // ---------- mailboxes ----------
    const outbox=new Map();
    function sendTo(topic,payload){
        let box=outbox.get(topic);
        if(!box){
            box={ch:client.channel(topic,{config:{broadcast:{self:false}}}),ready:false,queue:[],used:0};
            outbox.set(topic,box);
            box.ch.subscribe(status=>{
                if(status==='SUBSCRIBED'){box.ready=true;for(const p of box.queue.splice(0))box.ch.send({type:'broadcast',event:'m',payload:p});}
                else if(status==='CHANNEL_ERROR'||status==='TIMED_OUT'||status==='CLOSED'){box.ready=false;}
            });
        }
        box.used=performance.now();
        payload={...payload,from:pid,nick:safe(nick())};
        if(box.ready)box.ch.send({type:'broadcast',event:'m',payload});else box.queue.push(payload);
    }
    // forget mailboxes nobody wrote to for two minutes
    setInterval(()=>{const now=performance.now();for(const [t,b] of outbox)if(now-b.used>120000){client.removeChannel(b.ch);outbox.delete(t);}},30000);
    const toFriend=(id,payload)=>{const f=friends.get(id);if(f)sendTo(`pal:${id}:${f.key}`,payload);};
    const toPublic=(id,payload)=>sendTo('hi:'+id,payload);

    let hiBox=null,palBox=null;
    function listen(){
        if(hiBox)client.removeChannel(hiBox);
        if(palBox)client.removeChannel(palBox);
        hiBox=client.channel('hi:'+pid,{config:{broadcast:{self:false}}});
        hiBox.on('broadcast',{event:'m'},({payload})=>publicMail(payload||{}));hiBox.subscribe();
        palBox=client.channel(`pal:${pid}:${key}`,{config:{broadcast:{self:false}}});
        palBox.on('broadcast',{event:'m'},({payload})=>privateMail(payload||{}));
        palBox.subscribe(status=>{if(status==='SUBSCRIBED')pingAll();});
    }

    function publicMail(m){
        if(!okId(m.from)||m.from===pid||blocked.has(m.from))return;
        const who=safe(m.nick);
        if(m.t==='req'){
            if(friends.has(m.from)){toPublic(m.from,{t:'ok',key});return;}
            if(requests.size>=8&&!requests.has(m.from))return;
            const fresh=!requests.has(m.from);requests.set(m.from,who);
            if(fresh)toast(`${who} хочет дружить`);paint();
        }else if(m.t==='ok'&&asked.has(m.from)&&okId(m.key)){
            asked.delete(m.from);
            friends.set(m.from,{nick:who,key:m.key});saveFriends();
            toFriend(m.from,{t:'hello',key});
            online.set(m.from,performance.now());toast(`${who} теперь твой друг`);paint();
        }else if(m.t==='no'&&asked.has(m.from)){
            asked.delete(m.from);paint();
        }
    }
    function privateMail(m){
        if(!okId(m.from)||blocked.has(m.from))return;
        if(m.t==='hello'&&accepted.has(m.from)&&okId(m.key)){
            accepted.delete(m.from);friends.set(m.from,{nick:safe(m.nick),key:m.key});saveFriends();
            online.set(m.from,performance.now());toast(`${safe(m.nick)} теперь твой друг`);paint();return;
        }
        const f=friends.get(m.from);if(!f)return;   // only friends may talk here
        online.set(m.from,performance.now());
        const name=safe(m.nick);if(name!==f.nick){f.nick=name;saveFriends();}
        if(m.t==='ping')toFriend(m.from,{t:'pong'});
        else if(m.t==='bye')online.delete(m.from);
        else if(m.t==='key'&&okId(m.key)){f.key=m.key;saveFriends();}
        else if(m.t==='unfriend'){friends.delete(m.from);online.delete(m.from);saveFriends();if(call?.with===m.from)endCall('');}
        else voiceMail(m);
        paint();
    }
    function pingAll(){for(const id of friends.keys())toFriend(id,{t:'ping'});}
    setInterval(()=>{
        pingAll();
        const now=performance.now();let changed=false;
        for(const [id,t] of online)if(now-t>70000){online.delete(id);changed=true;}
        if(changed)paint();
    },25000);
    addEventListener('pagehide',()=>{for(const id of friends.keys())toFriend(id,{t:'bye'});if(call)hangUp();});

    // ---------- friend actions ----------
    function ask(id){if(!okId(id)||friends.has(id))return;asked.add(id);toPublic(id,{t:'req'});paint();}
    function accept(id){if(!requests.has(id))return;requests.delete(id);accepted.add(id);toPublic(id,{t:'ok',key});paint();}
    function decline(id){if(!requests.has(id))return;requests.delete(id);toPublic(id,{t:'no'});paint();}
    function unfriend(id){toFriend(id,{t:'unfriend'});friends.delete(id);online.delete(id);saveFriends();if(call?.with===id)hangUp();paint();}
    function block(id,name){
        if(call?.with===id)hangUp();
        friends.delete(id);online.delete(id);requests.delete(id);asked.delete(id);accepted.delete(id);
        blocked.set(id,safe(name));saveFriends();saveBlocked();
        // a new secret word, given only to the friends who stay
        key=token();store.set('riverside.palkey',key);
        for(const fid of friends.keys())toFriend(fid,{t:'key',key});
        setTimeout(listen,1500);
        paint();
    }
    function unblock(id){blocked.delete(id);saveBlocked();paint();}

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
        if(!online.has(id)){toast('Друг сейчас не в игре');return;}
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
#voice-bar span{white-space:nowrap}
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
        const label='👥 Друзья'+(requests.size?requests.size:'');
        if(openBtn.dataset.label!==label){openBtn.dataset.label=label;openBtn.replaceChildren('👥',el('span',{className:'word'},' Друзья'));openBtn.setAttribute('aria-label','Друзья');if(requests.size)openBtn.append(el('b',{},String(requests.size)));}
        if(!panel.open)return;
        // rebuild only when something changed, so buttons do not jump under the finger
        const sig=JSON.stringify([[...requests],[...friends].map(([id,f])=>[id,f.nick,online.has(id)]),people().map(p=>[p.pid,p.name]),
            [...asked],[...accepted],[...blocked],!!call]);
        if(sig===painted&&force!==true)return;painted=sig;
        const close=btn('×',()=>panel.close());close.setAttribute('aria-label','Закрыть');
        const reqs=[...requests].map(([id,name])=>row(el('span',{},name),btn('Принять',()=>accept(id),'main'),btn('Нет',()=>decline(id)),btn('🚫',()=>block(id,name),'warn')));
        const fr=[...friends].sort((a,b)=>(online.has(b[0])-online.has(a[0]))||a[1].nick.localeCompare(b[1].nick)).map(([id,f])=>{
            const on=online.has(id);
            const label=el('span',{},el('i',{className:on?'on':''}),f.nick);label.title=on?'В игре':'Не в игре';
            const more=btn('⋯',()=>{
                more.replaceWith(btn('Удалить',()=>unfriend(id)),btn('🚫 Заблокировать',()=>block(id,f.nick),'warn'));
            });more.setAttribute('aria-label','Ещё');
            const callBtn=btn('📞',()=>{panel.close();ring(id);},'main');callBtn.disabled=!on||!!call;callBtn.setAttribute('aria-label','Позвонить');
            return row(label,callBtn,more);
        });
        const near=[];const seen=new Set();
        for(const p of people()){
            if(!okId(p.pid)||p.pid===pid||friends.has(p.pid)||blocked.has(p.pid)||seen.has(p.pid))continue;seen.add(p.pid);
            const name=safe(p.name);
            near.push(row(el('span',{},name),
                asked.has(p.pid)||accepted.has(p.pid)?el('em',{className:'empty'},'ждём ответа'):btn('➕ Дружить',()=>ask(p.pid),'main'),
                btn('🚫',()=>block(p.pid,name),'warn')));
        }
        const bl=[...blocked].map(([id,name])=>row(el('span',{},name||'Игрок'),btn('Разблокировать',()=>unblock(id))));
        panel.replaceChildren(
            el('div',{className:'head'},el('h2',{},'Друзья'),close),
            ...(reqs.length?section('Хотят дружить',reqs,''):[]),
            ...section('Мои друзья',fr,'Пока никого. Добавь игроков, которые сейчас рядом.'),
            ...section('Сейчас в игре',near,'Других игроков сейчас нет.'),
            ...(bl.length?section('Заблокированы',bl,''):[]),
            el('p',{className:'note'},'🔒 Позвонить можно только другу, и он сам решает, ответить или нет. Не говори в игре свой адрес, школу и телефон. Если кто-то обижает — нажми 🚫.'));
    }
    // refresh the «Сейчас в игре» list while the panel is open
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

    listen();paint();
    return {pid,get friends(){return friends;},ask,ring};
}
