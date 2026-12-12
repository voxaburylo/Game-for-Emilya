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

const Account=(()=>{
    const params=new URLSearchParams(location.search);
    const usable=typeof supabase!=='undefined'&&params.get('online')!=='0';
    const client=usable?supabase.createClient(ACCOUNT_URL,ACCOUNT_KEY,{auth:{persistSession:true,autoRefreshToken:true,storageKey:'riverside.account'},
        realtime:{params:{eventsPerSecond:20}}}):null;
    let user=null,nick='';
    const cleanNick=text=>String(text||'').replace(/[\u0000-\u001f<>&"'`]/g,'').replace(/\s+/g,' ').trim().slice(0,16);
    async function mailFor(n){
        const bytes=new TextEncoder().encode(cleanNick(n).toLowerCase());
        const hash=new Uint8Array(await crypto.subtle.digest('SHA-256',bytes));
        return 'p'+[...hash].map(b=>b.toString(16).padStart(2,'0')).join('').slice(0,32)+'@'+ACCOUNT_MAIL;
    }
    async function loadProfile(){
        const {data}=await client.from('profiles').select('nick').eq('id',user.id).maybeSingle();
        nick=data?.nick||user.user_metadata?.nick||'';
    }
    async function signIn(n,password){
        const {data,error}=await client.auth.signInWithPassword({email:await mailFor(n),password});
        if(error)throw new Error(/invalid/i.test(error.message)?'Неверный ник или пароль':'Не получилось войти. Проверь интернет.');
        user=data.user;await loadProfile();
    }
    async function signUp(n,password){
        let res;
        try{res=await client.functions.invoke('signup',{body:{nick:cleanNick(n),password}});}
        catch{throw new Error('Не получилось создать аккаунт. Проверь интернет.');}
        if(res.error){
            let msg='';try{msg=(await res.error.context?.json())?.error||'';}catch{}
            throw new Error(msg||'Не получилось создать аккаунт. Проверь интернет.');
        }
        await signIn(n,password);
    }
    async function signOut(){if(client)await client.auth.signOut().catch(()=>{});user=null;nick='';location.reload();}

    // ---------- the sign-in window ----------
    function dialog(){
        return new Promise(resolve=>{
            const box=document.createElement('dialog');box.className='resident-choice account-box';box.setAttribute('aria-labelledby','account-title');
            const form=document.createElement('form');
            let mode='in';
            const title=document.createElement('h1');title.id='account-title';
            const tabs=document.createElement('div');tabs.className='account-tabs';tabs.setAttribute('role','tablist');
            const tabIn=Object.assign(document.createElement('button'),{type:'button',textContent:'Войти'});
            const tabUp=Object.assign(document.createElement('button'),{type:'button',textContent:'Создать аккаунт'});
            tabs.append(tabIn,tabUp);
            const field=(label,input)=>{const l=document.createElement('label');l.className='nick-field';const s=document.createElement('span');s.textContent=label;l.append(s,input);return l;};
            const nickInput=Object.assign(document.createElement('input'),{name:'nick',required:true,maxLength:16,minLength:2,autocomplete:'username',placeholder:'Например, Солнышко'});
            try{nickInput.value=localStorage.getItem('riverside.nick')||'';}catch{}
            const pass=Object.assign(document.createElement('input'),{type:'password',name:'password',required:true,minLength:6,maxLength:72,autocomplete:'current-password'});
            const pass2=Object.assign(document.createElement('input'),{type:'password',name:'password2',minLength:6,maxLength:72,autocomplete:'new-password'});
            const repeat=field('Повтори пароль',pass2);
            const note=document.createElement('p');note.className='account-note';
            const error=document.createElement('p');error.className='account-error';error.setAttribute('role','alert');
            const go=Object.assign(document.createElement('button'),{type:'submit'});
            const guest=Object.assign(document.createElement('button'),{type:'button',className:'account-guest',textContent:'Играть без аккаунта'});
            // Глаз: показать или скрыть пароль (чтобы видеть, что набрал).
            const passField=field('Пароль',pass);
            const eye=Object.assign(document.createElement('button'),{type:'button',className:'account-eye',textContent:'👁'});
            eye.setAttribute('aria-label','Показать пароль');eye.setAttribute('aria-pressed','false');
            eye.onclick=e=>{e.preventDefault();const show=pass.type==='password';pass.type=pass2.type=show?'text':'password';
                eye.textContent=show?'🙈':'👁';eye.setAttribute('aria-pressed',String(show));eye.setAttribute('aria-label',show?'Скрыть пароль':'Показать пароль');};
            passField.classList.add('pass-field');passField.append(eye);
            for(const [k,v] of [['flex','0 0 44px'],['width','44px'],['min-width','44px'],['max-width','44px'],['padding','0']])eye.style.setProperty(k,v,'important');
            form.append(title,tabs,field('Ник',nickInput),passField,repeat,note,error,go,guest);
            box.append(form);document.body.append(box);box.showModal();
            box.addEventListener('cancel',e=>e.preventDefault());
            function paint(){
                const up=mode==='up';
                title.textContent=up?'Новый аккаунт':'Вход в игру';
                tabIn.setAttribute('aria-selected',String(!up));tabUp.setAttribute('aria-selected',String(up));
                repeat.hidden=!up;pass2.required=up;pass.autocomplete=up?'new-password':'current-password';
                go.textContent=up?'Создать и играть':'Войти';
                note.textContent=up?'Запомни ник и пароль: с ними можно войти с любого телефона или компьютера. Пароль никому не говори.'
                    :'Нет аккаунта? Нажми «Создать аккаунт».';
                error.textContent='';
            }
            tabIn.onclick=()=>{mode='in';paint();};tabUp.onclick=()=>{mode='up';paint();};
            guest.onclick=()=>{box.close();box.remove();resolve(false);};
            form.onsubmit=async e=>{
                e.preventDefault();error.textContent='';
                const n=cleanNick(nickInput.value);
                if(n.length<2){error.textContent='Ник — от 2 до 16 букв';return;}
                if(pass.value.length<6){error.textContent='Пароль — хотя бы 6 знаков';return;}
                if(mode==='up'&&pass.value!==pass2.value){error.textContent='Пароли не совпадают';return;}
                go.disabled=true;go.textContent='Подождите…';
                try{
                    if(mode==='up')await signUp(n,pass.value);else await signIn(n,pass.value);
                    box.close();box.remove();resolve(true);
                }catch(err){error.textContent=err.message;go.disabled=false;paint();error.textContent=err.message;}
            };
            paint();
        });
    }

    async function start(){
        if(!client)return false;
        try{
            const {data}=await client.auth.getSession();
            if(data.session){user=data.session.user;await loadProfile();if(nick)return true;}
        }catch{}
        return dialog();
    }

    // ---------- show the window before «За кого играть?», and lock the nick ----------
    const css=document.createElement('style');css.textContent=`
.account-box h1{margin-bottom:10px}
.account-tabs{display:flex;gap:6px;margin:0 0 14px}
.account-tabs button{flex:1;min-height:40px;border-radius:12px;border:1px solid #cfd6c6;background:#fff;color:#24302a;font:600 15px system-ui}
.account-tabs button[aria-selected=true]{background:#2f7d4f;border-color:#2f7d4f;color:#fff}
.account-box .nick-field{display:grid;gap:4px;margin:0 0 10px}
.account-box .nick-field[hidden]{display:none}
.account-box .pass-field{display:flex!important;flex-direction:row;align-items:center}.account-box .pass-field input{flex:1 1 auto;min-width:0}
.account-box .account-eye{flex:0 0 44px;width:44px;max-width:44px;min-height:40px;padding:0;margin:0;border:0!important;border-radius:10px;background:#eef2ea!important;box-shadow:none!important;font-size:20px;line-height:1;cursor:pointer}
.account-box input{min-height:42px;border-radius:10px;border:1px solid #cfd6c6;padding:0 12px;font:16px system-ui}
.account-note{font-size:13px;color:#5b6a60;margin:4px 0 8px}
.account-error{color:#b3352a;font-weight:600;min-height:1.2em;margin:4px 0 8px}
.account-box button[type=submit]{width:100%}
.account-box .account-guest{display:block;width:auto;min-height:0;margin:10px auto 0;padding:4px 8px;border:0!important;background:none!important;box-shadow:none!important;color:#5b6a60!important;text-decoration:underline;font:14px system-ui;text-shadow:none}
body.signed-in .resident-choice .nick-field{display:none}`;
    document.head.append(css);
    if(typeof ResidentChoice!=='undefined'){
        const choose=ResidentChoice.choose;
        ResidentChoice.choose=async()=>{
            const ok=await start();
            if(ok&&nick){ResidentChoice.setNick(nick);document.body.classList.add('signed-in');}
            // Житель и его внешность запоминаются за аккаунтом: на другом телефоне выбирать заново не нужно.
            const meta=ok?user?.user_metadata||{}:null;
            if(meta){
                const hero=['resident','mark','lina','ilya'].includes(meta.hero)?meta.hero:null;
                const look=meta.look&&typeof PersonLook!=='undefined'?PersonLook.clean(meta.look):null;
                try{
                    if(hero){localStorage.setItem('riverside.resident',hero);localStorage.setItem('riverside.hero.chosen','1');ResidentChoice.selected=hero;}
                    else ResidentChoice.forget();
                    if(look&&JSON.stringify(look)!==JSON.stringify(PersonLook.mine())){localStorage.setItem('riverside.look',JSON.stringify(look));localStorage.removeItem('riverside.look.portrait');}
                }catch{}
            }
            const chosen=await choose();
            if(ok&&nick)ResidentChoice.setNick(nick);
            if(ok)addSignOut();
            if(meta){
                const look=typeof PersonLook!=='undefined'?PersonLook.mine():null;
                if(meta.hero!==chosen||JSON.stringify(meta.look||null)!==JSON.stringify(look))
                    client.auth.updateUser({data:{hero:chosen,look}}).catch(()=>{});
            }
            return chosen;
        };
    }
    function addSignOut(){
        const menu=document.querySelector('#life-menu .life-card');if(!menu||document.getElementById('sign-out'))return;
        const b=Object.assign(document.createElement('button'),{id:'sign-out',type:'button',textContent:`Выйти (${nick})`});
        b.onclick=()=>signOut();menu.append(b);
    }

    return {client,get user(){return user;},get id(){return user?.id||null;},get nick(){return nick;},get signedIn(){return !!user&&!!nick;},signOut,mailFor};
})();
