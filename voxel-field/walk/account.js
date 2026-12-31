'use strict';

// Player accounts: a nick and a password, kept on the game's Supabase project.
//  - «Создать аккаунт» asks the «signup» function on the server to make the account
//    (it checks that the nick is free), then signs in.
//  - «Войти» signs in with the same nick and password on any phone or computer.
//  - The browser remembers the sign-in, so next time the game starts straight away.
// Supabase signs people in by e-mail, so every nick gets a made-up address that is
// never used for mail: p<first 32 letters of sha-256 of the lower-case nick>@<ACCOUNT_MAIL>.
// The same rule lives in supabase/functions/signup/index.ts.
const ACCOUNT_URL='https://wvbqkedzsijveyhuldqp.supabase.co';
const ACCOUNT_KEY='sb_publishable_6G_lLbkUOuX2kiDDNb3mtg_4_0bcFxn';
const ACCOUNT_MAIL='players.riverside-game.app';

// Связь оборвалась у всех сразу — возвращаемся вразнобой. Готовые паузы supabase-js (10, 50,
// 100 мс…, без разброса) приводили 100 игроков на сервер в одну и ту же долю секунды.
const ACCOUNT_REALTIME={params:{eventsPerSecond:20},
    reconnectAfterMs:n=>(.15+.85*Math.random())*Math.min(30000,4000*2**(n-1)),
    rejoinAfterMs:n=>(.3+.7*Math.random())*Math.min(20000,3000*2**(n-1))};
const Account=(()=>{
    const params=new URLSearchParams(location.search);
    const usable=typeof supabase!=='undefined'&&params.get('online')!=='0';
    const client=usable?supabase.createClient(ACCOUNT_URL,ACCOUNT_KEY,{auth:{persistSession:true,autoRefreshToken:true,storageKey:'riverside.account'},
        ...(globalThis.Calm?{global:{fetch:Calm.fetch}}:{}),
        realtime:ACCOUNT_REALTIME}):null;
    let user=null,nick='';
    const GUEST='riverside.account.guest';
    const guestBefore=()=>{try{return localStorage.getItem(GUEST)==='1';}catch{return false;}};
    const cleanNick=text=>String(text||'').replace(/[\u0000-\u001f<>&"'`]/g,'').replace(/\s+/g,' ').trim().slice(0,16);
    async function mailFor(n){
        const bytes=new TextEncoder().encode(cleanNick(n).toLowerCase());
        const hash=new Uint8Array(await crypto.subtle.digest('SHA-256',bytes));
        return 'p'+[...hash].map(b=>b.toString(16).padStart(2,'0')).join('').slice(0,32)+'@'+ACCOUNT_MAIL;
    }
    const pause=ms=>new Promise(r=>setTimeout(()=>r(null),ms));
    async function loadProfile(){
        // Сервер молчит — ник берём из записи о входе.
        const res=await Promise.race([(async()=>client.from('profiles').select('nick').eq('id',user.id).maybeSingle())().catch(()=>null),pause(5000)]);
        nick=res?.data?.nick||user.user_metadata?.nick||cleanNick(localStorage.getItem('riverside.nick'))||'';
        globalThis.ukKeep?.(nick);
    }
    // Много детей входят разом (класс за одним адресом): ждём очереди сами, а не показываем ошибку.
    // turn — {waiting(да), cancelled()} от окна входа.
    const inTurn=(job,turn)=>globalThis.Calm?Calm.queue(job,turn):job(0);
    const crowd=()=>new Error('Сейчас заходит очень много игроков. Подожди минутку и нажми ещё раз.');
    async function signIn(n,password,turn){
        const email=await mailFor(n);
        const {data,error}=await inTurn(()=>client.auth.signInWithPassword({email,password}),turn);
        if(error){
            if(error.status===429||error.status>=500)throw crowd();
            if(error.code==='user_banned')throw new Error('Вход заблокирован. Обратись к создателю игры.');
            if(!/invalid/i.test(error.message))throw new Error('Не получилось войти. Проверь интернет.');
            // Подсказка: такого ника нет (и какой похож) или ник есть, а пароль другой (supabase/login-help.sql).
            const hint=await nickHint(n);
            if(hint&&!hint.exists)throw Object.assign(new Error('Такого ника нет.'+(hint.similar?' Может, ты «'+hint.similar+'»?':' Проверь буквы или создай аккаунт.')),{code:'nonick',similar:hint.similar||''});
            if(hint&&hint.exists)throw Object.assign(new Error('Ник верный, а пароль не подходит. Проверь раскладку и большие буквы (нажми 👁, чтобы увидеть пароль).'),{code:'badpass'});
            throw new Error('Неверный ник или пароль');
        }
        // Пока ждали, ребёнок нажал «Играть без аккаунта»: вход уже не нужен.
        if(turn?.cancelled?.()){await client.auth.signOut({scope:'local'}).catch(()=>{});throw new Error('');}
        user=data.user;await loadProfile();
    }
    async function nickHint(n){
        try{const {data,error}=await client.rpc('nick_hint',{p_nick:cleanNick(n)});return error?null:data;}catch{return null;}
    }
    async function signUp(n,password,turn){
        let res,tries=0;
        try{res=await inTurn(async()=>{
            tries++;
            const r=await client.functions.invoke('signup',{body:{nick:cleanNick(n),password}});
            if(r.error)r.error.status=r.error.context?.status;
            return r;
        },turn);}
        catch{throw new Error('Не получилось создать аккаунт. Проверь интернет.');}
        if(res.error){
            let msg='';try{msg=(await res.error.context?.json())?.error||'';}catch{}
            // Прошлая попытка могла создать аккаунт, а ответ не дойти: тогда ник занят нами же.
            if(tries>1&&/занят/.test(msg)){try{return await signIn(n,password,turn);}catch{}}
            if(res.error.status===429||res.error.status>=500)throw crowd();
            throw Object.assign(new Error(msg||'Не получилось создать аккаунт. Проверь интернет.'),{code:/занят/.test(msg)?'taken':''});
        }
        await signIn(n,password,turn);
    }
    async function signOut(automatic=false){
        // Перед выходом отдаём серверу всё, что ещё не ушло (ждём не дольше 4 с).
        if(user&&automatic!==true)await globalThis.Progress?.saveAll?.(4000).catch(()=>{});
        if(client){
            // A rejected heartbeat concerns this session only. Do not reload in a
            // loop if a temporary network issue also prevents clearing the session.
            const local=automatic===true;
            const result=await client.auth.signOut({scope:local?'local':'global'}).catch(()=>null);
            if(local&&(!result||result.error))return;
        }
        // «Войти» у гостя тоже идёт сюда: окно входа покажется снова.
        try{localStorage.removeItem(GUEST);}catch{}
        user=null;nick='';location.reload();
    }

    // Enable the extended flow only after deploying the matching database and function.
    const access=client&&typeof createAccountAccess==='function'?createAccountAccess(client,signOut,{
        managed:document.currentScript?.dataset?.recovery==='on',
        currentUser:()=>user,
        passwordClient:()=>supabase.createClient(ACCOUNT_URL,ACCOUNT_KEY,{auth:{
            storageKey:'riverside.account.verify',persistSession:false,autoRefreshToken:false,detectSessionInUrl:false
        }}).auth
    }):null;

    // ---------- the sign-in window ----------
    function dialog(){
        return new Promise(resolve=>{
            const box=document.createElement('dialog');box.className='resident-choice account-box';box.setAttribute('aria-labelledby','account-title');
            const form=document.createElement('form');
            // Окно всегда открывается на «Войти»: так просил пользователь (12.12.2026).
            // Новичок нажмёт «Создать аккаунт», а если введёт незнакомый ник — появится кнопка «Создать аккаунт „ник“».
            let mode='in';
            const title=document.createElement('h1');title.id='account-title';
            const tabs=document.createElement('div');tabs.className='account-tabs';tabs.setAttribute('role','tablist');
            // 21.12: дети не читают — у вкладок большая картинка, выбранная зелёная с галочкой.
            const tab=(pic,word,full)=>{const b=Object.assign(document.createElement('button'),{type:'button',role:'tab',title:full});
                b.setAttribute('aria-label',full);b.append(Object.assign(document.createElement('span'),{className:'kid-emoji acc-pic',textContent:pic}),
                    Object.assign(document.createElement('span'),{className:'acc-word',textContent:word}));return b;};
            const tabIn=tab('🔑','Войти','Войти');
            const tabUp=tab('✨','Новый','Создать аккаунт');
            tabs.append(tabIn,tabUp);
            // Подпись поля — картинка (👤 ник, 🔒 пароль), слово остаётся для экранного диктора.
            const field=(label,input,pic)=>{const l=document.createElement('label');l.className='nick-field';const s=document.createElement('span');
                if(pic){s.className='kid-emoji acc-field-pic';s.textContent=pic;s.title=label;input.setAttribute('aria-label',label);}else s.textContent=label;
                l.append(s,input);return l;};
            const nickInput=Object.assign(document.createElement('input'),{name:'nick',required:true,maxLength:16,minLength:2,autocomplete:'username',placeholder:'Например, Солнышко'});
            try{nickInput.value=localStorage.getItem('riverside.nick')||'';}catch{}
            const pass=Object.assign(document.createElement('input'),{type:'password',name:'password',required:true,minLength:6,maxLength:72,autocomplete:'current-password'});
            const pass2=Object.assign(document.createElement('input'),{type:'password',name:'password2',minLength:6,maxLength:72,autocomplete:'new-password'});
            const repeat=field('Повтори пароль',pass2,'🔒🔒');
            const note=document.createElement('p');note.className='account-note';
            const error=document.createElement('p');error.className='account-error';error.setAttribute('role','alert');
            const fix=document.createElement('div');fix.className='account-fix';
            const forgot=Object.assign(document.createElement('button'),{type:'button',className:'account-guest account-forgot',textContent:'❓ Забыл пароль?'});
            const forgotText=document.createElement('p');forgotText.className='account-note';forgotText.hidden=true;
            forgotText.textContent='Нажми «Забыл пароль?», чтобы узнать, как вернуть доступ.';
            forgot.onclick=()=>{
                if(!access){forgotText.textContent='Свяжись с создателем игры вместе со взрослым.';forgotText.hidden=false;return;}
                pass.value=pass2.value='';pass.type=pass2.type='password';
                eye.textContent='👁';eye.setAttribute('aria-pressed','false');eye.setAttribute('aria-label','Показать пароль');
                access.recover(cleanNick(nickInput.value),name=>{
                    nickInput.value=name;error.textContent='';fix.replaceChildren();forgotText.hidden=true;
                });
            };
            const fixBtn=(text,act)=>{const b=Object.assign(document.createElement('button'),{type:'button',textContent:text});b.onclick=act;fix.append(b);};
            function showError(err,n){
                fix.innerHTML='';error.textContent='❗ '+err.message;
                if(err.code==='nonick'){
                    if(err.similar)fixBtn('✓ Я «'+err.similar+'»',()=>{nickInput.value=err.similar;error.textContent='';fix.innerHTML='';pass.focus();});
                    fixBtn('✨ Новый «'+n+'»',()=>{mode='up';paint();nickInput.value=n;pass2.focus();});
                }
                if(err.code==='badpass')forgotText.hidden=false;
                if(err.code==='taken')fixBtn('🔑 Это мой ник',()=>{mode='in';paint();nickInput.value=n;pass.focus();});
            }
            const go=Object.assign(document.createElement('button'),{type:'submit'});
            const guest=Object.assign(document.createElement('button'),{type:'button',className:'account-guest',title:'Играть без аккаунта'});
            guest.setAttribute('aria-label','Играть без аккаунта');
            guest.append(Object.assign(document.createElement('span'),{className:'kid-emoji acc-pic',textContent:'🎮'}),' Играть без аккаунта');
            // Глаз: показать или скрыть пароль (чтобы видеть, что набрал).
            const passField=field('Пароль',pass,'🔒');
            const eye=Object.assign(document.createElement('button'),{type:'button',className:'account-eye',textContent:'👁'});
            eye.setAttribute('aria-label','Показать пароль');eye.setAttribute('aria-pressed','false');
            eye.onclick=e=>{e.preventDefault();const show=pass.type==='password';pass.type=pass2.type=show?'text':'password';
                eye.textContent=show?'🙈':'👁';eye.setAttribute('aria-pressed',String(show));eye.setAttribute('aria-label',show?'Скрыть пароль':'Показать пароль');};
            passField.classList.add('pass-field');passField.append(eye);
            for(const [k,v] of [['flex','0 0 44px'],['width','44px'],['min-width','44px'],['max-width','44px'],['padding','0']])eye.style.setProperty(k,v,'important');
            const nickField=field('Ник',nickInput,'👤');
            const left=Object.assign(document.createElement('div'),{className:'acc-col'}),right=Object.assign(document.createElement('div'),{className:'acc-col'});
            left.append(tabs,nickField,passField,repeat);right.append(note,error,fix,go,forgot,forgotText,guest);if(globalThis.Safety)right.append(globalThis.Safety.links());
            // Очередь на вход: картинка вместо ошибки. «Играть без аккаунта» при этом работает.
            const line=document.createElement('div');line.className='account-line kid-emoji';line.hidden=true;line.setAttribute('role','img');
            line.setAttribute('aria-label','Сейчас заходит много игроков. Подожди, игра войдёт сама');
            for(const c of ['🧒','👦','👧','🚪','🏡'])line.append(Object.assign(document.createElement('span'),{textContent:c}));
            error.after(line);
            // Для первого входа на устройстве игра без пароля видна до полей ввода.
            let known=true;
            try{known=!!localStorage.getItem('riverside.account.known');}catch{}
            if(!nickInput.value&&!known){
                left.prepend(guest);guest.classList.add('kid-choice');guest.autofocus=true;
                left.addEventListener('pointerdown',e=>{if(!guest.contains(e.target))guest.classList.remove('kid-choice');});
                form.addEventListener('input',()=>guest.classList.remove('kid-choice'),{once:true});
            }
            form.append(title,left,right);
            box.append(form);document.body.append(box);box.showModal();
            box.addEventListener('cancel',e=>e.preventDefault());
            let gone=false;
            const turn={waiting:on=>{line.hidden=!on;guest.disabled=!on;},cancelled:()=>gone};
            function paint(){
                const up=mode==='up';line.hidden=true;
                title.textContent=up?'Новый аккаунт':'Вход в игру';
                tabIn.setAttribute('aria-selected',String(!up));tabUp.setAttribute('aria-selected',String(up));
                repeat.hidden=!up;pass2.required=up;pass.autocomplete=up?'new-password':'current-password';
                go.replaceChildren(Object.assign(document.createElement('span'),{className:'kid-emoji acc-pic',textContent:'▶'}),up?' Создать и играть':' Войти');
                go.setAttribute('aria-label',up?'Создать и играть':'Войти');
                // Одно короткое напоминание только при создании (раньше «Создать аккаунт» было написано трижды).
                note.textContent=up?'🧠 Запомни ник и пароль. Пароль никому не говори. Создавай аккаунт вместе со взрослым. Ник — выдуманное имя, не настоящая фамилия.':'';note.hidden=!up;
                error.textContent='';fix.innerHTML='';forgot.hidden=up;if(up)forgotText.hidden=true;
            }
            tabIn.onclick=()=>{mode='in';paint();};tabUp.onclick=()=>{mode='up';paint();};
            // Гость: запоминаем выбор, чтобы при следующем запуске окно входа не появлялось снова (T1, 21.12).
            guest.onclick=()=>{gone=true;try{localStorage.setItem(GUEST,'1');}catch{}box.close();box.remove();resolve(false);};
            form.onsubmit=async e=>{
                e.preventDefault();error.textContent='';
                const n=cleanNick(nickInput.value);
                if(n.length<2){error.textContent='Ник — от 2 до 16 букв';return;}
                if(pass.value.length<6){error.textContent='Пароль — хотя бы 6 знаков';return;}
                if(mode==='up'&&pass.value!==pass2.value){error.textContent='Пароли не совпадают';return;}
                if(mode==='up'&&globalThis.Safety?.bad(n)){error.textContent='Этот ник не подходит. Придумай другой: без грубых слов, фамилии и номеров.';return;}
                forgot.disabled=guest.disabled=tabIn.disabled=tabUp.disabled=go.disabled=true;go.textContent='⏳';fix.innerHTML='';
                try{
                    if(mode==='up')await signUp(n,pass.value,turn);else await signIn(n,pass.value,turn);
                    if(gone)return;
                    try{localStorage.setItem('riverside.account.known','1');localStorage.removeItem(GUEST);}catch{}
                    box.close();box.remove();resolve(true);
                }catch(err){if(gone)return;forgot.disabled=guest.disabled=tabIn.disabled=tabUp.disabled=go.disabled=false;paint();showError(err,n);}
            };
            paint();
        });
    }

    // Запись о входе на этом устройстве. Если сервер отказал во входе, библиотека её сама стирает.
    function storedUser(){
        try{const s=JSON.parse(localStorage.getItem('riverside.account'));return s?.refresh_token&&s.user?.id?s.user:null;}catch{return null;}
    }
    async function start(){
        if(!client)return false;
        try{
            // 22.12: вход старше часа нужно продлить на сервере. Если он молчит, библиотека ждёт 25 с
            // и говорит «входа нет», хотя запись о нём цела, и ребёнок видел окно с паролем.
            const res=await Promise.race([(async()=>client.auth.getSession())().catch(()=>null),pause(navigator.onLine===false?800:6000)]);
            user=res?.data?.session?.user||storedUser();
            if(user){await loadProfile();if(nick)return true;user=null;}
        }catch{user=null;}
        if(guestBefore())return false;
        return dialog();
    }

    // ---------- show the window before «За кого играть?», and lock the nick ----------
    const css=document.createElement('style');css.textContent=`
.account-box h1{margin-bottom:10px}
.account-tabs{display:flex;gap:6px;margin:0 0 14px}
html body .account-box .account-tabs button{flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;min-height:76px;margin:0;border-radius:16px;
  border:3px solid #cfd6c6;--face:none;background:#fff;color:#24302a;font:700 15px system-ui;position:relative;box-shadow:none;text-shadow:none;opacity:.75}
html body .account-box .account-tabs button[aria-selected=true]{background:#2f7d4f;border-color:#1f5c38;color:#fff;opacity:1;box-shadow:0 3px 0 #1f5c38}
html body .account-box .account-tabs button[aria-selected=true]::after{content:'✓';position:absolute;top:-10px;right:-8px;width:26px;height:26px;border-radius:50%;background:#ffd54a;color:#1f3a28;font:900 17px/26px system-ui;box-shadow:0 1px 3px #0005}
.account-box .acc-pic{font-size:30px;line-height:1}
.account-box button[type=submit] .acc-pic{font-size:20px}
html body .account-box .acc-field-pic{font-size:26px!important;min-width:36px;text-align:center}
html body .account-box button.account-guest:not(.account-forgot){display:flex;align-items:center;justify-content:center;gap:8px;width:100%;min-height:52px;margin-top:12px;
  border:2px solid #cfd6c6!important;border-radius:14px;background:#fff!important;color:#24302a!important;text-decoration:none;font:700 15px system-ui}
.account-box .account-guest .acc-pic{font-size:26px}
@media (max-height:520px) and (orientation:landscape){
  html body dialog.account-box{max-height:calc(100dvh - 12px);overflow:auto;padding:10px 14px!important}
  .account-box form{display:grid;grid-template-columns:1fr 1fr;gap:0 16px;align-items:start}
  .account-box form>h1{display:none}
  html body .account-box .account-tabs button{min-height:54px}
  .account-box .account-tabs{margin-bottom:8px}
  .account-box .nick-field{margin-bottom:6px!important}
  .account-box .acc-col>button{margin-top:6px!important}
}
.account-box .nick-field{display:grid;gap:4px;margin:0 0 10px}
.account-box .nick-field[hidden]{display:none}
.account-box .pass-field{display:flex!important;flex-direction:row;align-items:center}.account-box .pass-field input{flex:1 1 auto;min-width:0}
.account-box .account-eye{flex:0 0 44px;width:44px;max-width:44px;min-height:40px;padding:0;margin:0;border:0!important;border-radius:10px;background:#eef2ea!important;box-shadow:none!important;font-size:20px;line-height:1;cursor:pointer}
.account-box input{min-height:42px;border-radius:10px;border:1px solid #cfd6c6;padding:0 12px;font:16px system-ui}
.account-note{font-size:13px;color:#5b6a60;margin:4px 0 8px}.account-note[hidden]{display:none}
.account-line{display:flex;justify-content:center;gap:6px;margin:4px 0 10px;font-size:34px;line-height:1.2}.account-line[hidden]{display:none}
.account-line span{animation:acc-line 1.4s ease-in-out infinite}.account-line span:nth-child(2){animation-delay:.2s}.account-line span:nth-child(3){animation-delay:.4s}
.account-line span:nth-child(n+4){animation:none}
@keyframes acc-line{0%,60%,100%{transform:none}30%{transform:translateY(-8px)}}
@media (prefers-reduced-motion:reduce){.account-line span{animation:none}}
.account-error{color:#b3352a;font-weight:600;min-height:1.2em;margin:4px 0 8px}
.account-box button[type=submit]{width:100%}
.account-fix{display:flex;flex-wrap:wrap;gap:6px;margin:0 0 10px}.account-fix:empty{display:none}
html body .account-box .account-fix button{flex:1 1 auto;min-height:48px;margin:0;border-radius:14px;border:2px solid #2f7d4f!important;background:#eaf4ec!important;color:#1f4d2c!important;box-shadow:none!important;text-shadow:none!important;font:700 15px system-ui;padding:4px 10px}
.account-box .account-forgot{margin-top:8px}.account-box .account-forgot[hidden]{display:none}
.account-box .account-guest{display:block;width:auto;min-height:0;margin:10px auto 0;padding:4px 8px;border:0!important;background:none!important;box-shadow:none!important;color:#5b6a60!important;text-decoration:underline;font:14px system-ui;text-shadow:none}
body.signed-in .resident-choice .nick-field{display:none}`;
    document.head.append(css);
    if(typeof ResidentChoice!=='undefined'){
        const choose=ResidentChoice.choose;
        ResidentChoice.choose=async()=>{
            const ok=await start();
            // Записи этого игрока (progress.js). Поменялись — страница начинается заново уже с ними.
            if(await globalThis.Progress?.enter(client,ok?user:null))await new Promise(()=>{});
            if(ok&&nick){ResidentChoice.setNick(nick);document.body.classList.add('signed-in');}
            // Житель и его внешность запоминаются за аккаунтом: на другом телефоне выбирать заново не нужно.
            const meta=ok?user?.user_metadata||{}:null;
            // Сразу после сохранения в редакторе новый облик есть только на этом устройстве.
            let edited=null;
            try{edited=sessionStorage.getItem('riverside.hero.edited');sessionStorage.removeItem('riverside.hero.edited');}catch{}
            if(meta&&edited!==ResidentChoice.selected&&ResidentChoice.restore(meta.hero)){
                const look=meta.look&&typeof PersonLook!=='undefined'?PersonLook.clean(meta.look):null;
                if(look?.base===meta.hero&&JSON.stringify(look)!==JSON.stringify(PersonLook.mine())){
                    try{localStorage.setItem('riverside.look',JSON.stringify(look));localStorage.removeItem('riverside.look.portrait');}catch{}
                }
            }
            const chosen=await choose();
            if(ok&&nick)ResidentChoice.setNick(nick);
            if(ok)addSignOut();else addSignIn();
            if(meta){
                const mine=typeof PersonLook!=='undefined'?PersonLook.mine():null;
                const look=mine?.base===chosen?mine:null;
                if(meta.hero!==chosen||JSON.stringify(meta.look||null)!==JSON.stringify(look))
                    client.auth.updateUser({data:{hero:chosen,look}}).catch(()=>{});
            }
            return chosen;
        };
    }
    // Гость без аккаунта: в меню ☰ плитка «Войти» (окно входа больше не встречает его само).
    function addSignIn(){
        const menu=document.querySelector('#life-menu .life-card');if(!menu||!client||document.getElementById('sign-in'))return;
        const b=Object.assign(document.createElement('button'),{id:'sign-in',type:'button',textContent:'Войти',title:'Войти или создать аккаунт'});
        b.setAttribute('aria-label','Войти или создать аккаунт');
        b.onclick=()=>signOut();menu.append(b);
    }
    function addSignOut(){
        const menu=document.querySelector('#life-menu .life-card');if(!menu||document.getElementById('sign-out'))return;
        const b=Object.assign(document.createElement('button'),{id:'sign-out',type:'button',textContent:`Выйти (${nick})`});
        access?.attach(menu,nick,{id:user.id,renamed(n){
            nick=n;globalThis.ukKeep?.(n);ResidentChoice.setNick?.(n);b.textContent=`Выйти (${n})`;
            try{localStorage.setItem('riverside.nick',n);}catch{}
        }});
        b.onclick=()=>signOut();menu.append(b);
        // Удаление аккаунта (safety.js): вместе с ним на сервере стираются все записи игрока.
        if(globalThis.Safety&&!document.getElementById('delete-account')){
            const del=Object.assign(document.createElement('button'),{id:'delete-account',type:'button',textContent:'Удалить аккаунт'});
            del.onclick=()=>{document.getElementById('life-menu')?.removeAttribute('open');globalThis.Safety.deleteAccount();};menu.append(del);
        }
    }

    return {client,get user(){return user;},get id(){return user?.id||null;},get nick(){return nick;},get signedIn(){return !!user&&!!nick;},signOut,mailFor};
})();
