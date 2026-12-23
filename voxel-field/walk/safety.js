'use strict';

// Безопасность общения детей (требования Google Play для детских игр):
//  - имена, которые видят другие игроки, проверяются на грубые слова и номера телефонов;
//  - друзья и голосовые звонки включает взрослый (год рождения и пример);
//  - перед первым звонком ребёнок видит правила безопасности;
//  - на игрока можно пожаловаться (таблица player_reports, supabase/safety.sql);
//  - аккаунт можно удалить из игры (функция delete-account) и на странице ../delete-account.html.
// Первая часть файла (SafetyWords) работает и без страницы: её проверяет tests/safety.test.js.
const SafetyWords=(()=>{
    // Корни грубых слов. После normal() в слове нет повторов букв, поэтому и здесь их нет.
    const RU=['хуй','хуе','хуя','хуи','пизд','пізд','ебат','ебан','ебал','ебуч','еблан','ибат','йоб','бляд','блят','сука','сучк','сучар',
        'мудак','мудил','гандон','гондон','пидор','пидар','підор','підар','педик','шлюх','залуп','дроч','говн','срак','жоп',
        'сиськ','письк','пенис','вагин','секс','порн','курва','лайно','наркот','убью','убей','сдохни','здохни','гитлер','гітлер','нацист','фашист'];
    const EN=['fuck','fuk','shit','bitch','cunt','dick','pusy','niga','niger','porn','sex','rape','nazi','hitler','whore','slut','penis','vagina','asshole','ashole'];
    const LOOK={a:'а',b:'в',c:'с',e:'е',h:'н',k:'к',m:'м',o:'о',p:'р',t:'т',x:'х',y:'у','0':'о','3':'з','4':'ч','6':'б'};
    const LEET={'0':'o','1':'i','3':'e','4':'a','5':'s','@':'a','$':'s'};
    const squeeze=s=>s.replace(/(.)\1+/gu,'$1');
    const letters=s=>s.replace(/[^\p{L}\p{N}@$]/gu,'');
    function bad(text){
        const raw=String(text||'').toLowerCase().replace(/ё/g,'е');
        // Номер телефона или другой длинный номер в имени.
        if((raw.match(/\d/g)||[]).length>=6)return true;
        const base=letters(raw);
        const cyr=squeeze([...base].map(c=>LOOK[c]||c).join('')).replace(/барсук/g,'');
        const lat=squeeze([...base].map(c=>LEET[c]||c).join(''));
        return RU.some(w=>cyr.includes(w))||EN.some(w=>lat.includes(w));
    }
    // Чужое имя на экране: плохое заменяем на нейтральное.
    const shown=(name,fallback='Игрок')=>bad(name)?fallback:name;
    return {bad,shown};
})();
if(typeof module!=='undefined')module.exports={SafetyWords};

const Safety=typeof document==='undefined'?null:(()=>{
    const PRIVACY='../privacy.html',RULES='../safety.html',DELETE='../delete-account.html';
    const el=(tag,props={},...kids)=>{const n=Object.assign(document.createElement(tag),props);n.append(...kids);return n;};
    const get=k=>{try{return localStorage.getItem(k);}catch{return null;}};
    const put=(k,v)=>{try{if(v==null)localStorage.removeItem(k);else localStorage.setItem(k,v);}catch{}};
    // Account (walk/account.js) is a top-level const: visible by name, but not as globalThis.Account.
    const account=()=>typeof Account!=='undefined'?Account:globalThis.Account||null;
    const uid=()=>account()?.id||'';
    const say=text=>{if(typeof walkNotice==='function')walkNotice(text,'',5000);};

    const css=el('style');css.textContent=`
dialog.safety-box{box-sizing:border-box;width:min(420px,calc(100vw - 20px));max-height:calc(100dvh - 20px);overflow:auto;padding:18px;border:0;border-radius:18px;
  background:#fbfaf5;color:#24302a;font:15px/1.45 system-ui;box-shadow:0 10px 40px #0006;z-index:60}
dialog.safety-box::backdrop{background:#0007}
.safety-box h2{margin:0 0 8px;font-size:20px}
.safety-box p{margin:6px 0}
.safety-box ul{margin:6px 0;padding-left:0;list-style:none}
.safety-box li{padding:6px 0;border-bottom:1px solid #e6e8de;font-size:16px}
.safety-box label{display:grid;gap:4px;margin:10px 0;font-weight:600}
.safety-box label.check{display:flex;gap:8px;align-items:flex-start;font-weight:400}
.safety-box input[type=number],.safety-box input[type=password]{min-height:42px;border-radius:10px;border:1px solid #cfd6c6;padding:0 12px;font:16px system-ui}
.safety-box .row{display:flex;gap:8px;flex-wrap:wrap;margin-top:12px}
.safety-box button{flex:1 1 auto;min-height:44px;border-radius:12px;border:1px solid #cfd6c6;background:#fff;color:#24302a;font:600 15px system-ui;padding:6px 12px}
.safety-box button.main{background:#2f7d4f;border-color:#2f7d4f;color:#fff}
.safety-box button.warn{background:#c8483a;border-color:#c8483a;color:#fff}
.safety-box button.pick{display:block;width:100%;text-align:left;margin:6px 0}
.safety-box .err{color:#b3352a;font-weight:600;min-height:1.2em}
.safety-box a,.safety-links a{color:#1f5c38}
.safety-links{display:flex;flex-wrap:wrap;gap:4px 14px;margin:10px 0 0;font-size:13px}`;
    document.head.append(css);

    function box(title,...kids){
        const d=el('dialog',{className:'safety-box'});
        d.append(el('h2',{},title),...kids);
        document.body.append(d);d.showModal();
        return d;
    }
    const done=(d,resolve,value)=>{d.close();d.remove();resolve(value);};
    const link=(text,href)=>{const a=el('a',{href,target:'_blank',rel:'noopener',textContent:text});return a;};
    const links=()=>el('p',{className:'safety-links'},link('Правила безопасности',RULES),link('Конфиденциальность',PRIVACY),link('Удаление аккаунта',DELETE));

    // ---------- разрешение взрослого ----------
    const flag=()=>'riverside.adult.'+uid();
    function allowed(){
        if(!uid())return false;
        const local=get(flag());
        if(local==='1')return true;
        if(local==='0')return false;
        return account()?.user?.user_metadata?.comm===1;
    }
    function remember(on){
        put(flag(),on?'1':'0');
        account()?.client?.auth.updateUser({data:{comm:on?1:0}}).catch(()=>{});
    }
    const LOCK='riverside.adult.lock';
    function askAdult(){
        return new Promise(resolve=>{
            const wait=Number(get(LOCK)||0)-Date.now();
            if(wait>0){
                const d=box('Попроси взрослого',el('p',{},'Слишком много попыток. Попробуйте ещё раз через несколько минут.'));
                d.append(el('div',{className:'row'},el('button',{type:'button',className:'main',textContent:'Понятно',onclick:()=>done(d,resolve,false)})));
                d.addEventListener('cancel',()=>done(d,resolve,false));return;
            }
            const a=6+Math.floor(Math.random()*4),b=3+Math.floor(Math.random()*7);
            const year=el('input',{type:'number',inputMode:'numeric',min:1920,max:2100,required:true});
            const sum=el('input',{type:'number',inputMode:'numeric',required:true});
            const agree=el('input',{type:'checkbox',required:true});
            const err=el('p',{className:'err'});err.setAttribute('role','alert');
            const form=el('form',{},
                el('p',{},'Эта часть — для взрослого: мамы, папы или другого взрослого, который отвечает за ребёнка.'),
                el('p',{},'Вы включаете друзей и голосовые звонки. Ребёнок сможет добавлять других игроков в друзья и разговаривать с ними голосом. Позвонить может только друг, которого ребёнок сам принял. Разговоры не записываются и не сохраняются.'),
                el('p',{},'Выключить друзей и звонки можно в любой момент в окне «Друзья».'),
                el('label',{},'Год вашего рождения',year),
                el('label',{},`Сколько будет ${a} × ${b}?`,sum),
                el('label',{className:'check'},agree,el('span',{},'Я взрослый и разрешаю ребёнку друзей и голосовые звонки.')),
                err,
                el('div',{className:'row'},
                    el('button',{type:'button',textContent:'Отмена',onclick:()=>done(d,resolve,false)}),
                    el('button',{type:'submit',className:'main',textContent:'Разрешить'})),
                links());
            const d=box('Для взрослых',form);
            d.addEventListener('cancel',()=>done(d,resolve,false));
            let tries=0;
            form.onsubmit=e=>{
                e.preventDefault();
                const age=new Date().getFullYear()-Number(year.value);
                if(Number(sum.value)===a*b&&age>=18&&age<=110&&agree.checked){remember(true);done(d,resolve,true);return;}
                if(++tries>=3){put(LOCK,String(Date.now()+5*60000));done(d,resolve,false);say('Попроси взрослого помочь.');return;}
                err.textContent='Не подходит. Это окно должен заполнить взрослый.';
            };
        });
    }
    function revoke(){remember(false);put('riverside.safety.seen.'+uid(),null);}

    // ---------- правила перед звонком ----------
    function remind(force){
        const key='riverside.safety.seen.'+uid();
        if(!force&&get(key)==='1')return Promise.resolve(true);
        return new Promise(resolve=>{
            const d=box('Правила безопасности',
                el('ul',{},
                    el('li',{},'🏠 Не говори свой адрес, школу и телефон.'),
                    el('li',{},'🔑 Никому не говори пароль.'),
                    el('li',{},'👋 Дружи и разговаривай только с теми, кого знаешь.'),
                    el('li',{},'🚫 Обижают или просят о странном — положи трубку и нажми 🚫 или ⚠️.'),
                    el('li',{},'🧑 Расскажи взрослому, если что-то не так.')),
                el('div',{className:'row'},
                    el('button',{type:'button',textContent:'Назад',onclick:()=>done(d,resolve,false)}),
                    el('button',{type:'button',className:'main',textContent:'Понятно',onclick:()=>{put(key,'1');done(d,resolve,true);}})),
                links());
            d.addEventListener('cancel',()=>done(d,resolve,false));
        });
    }

    // ---------- жалоба ----------
    const REASONS=[['rude','😠 Обзывает или грубит'],['personal','🏠 Спрашивает адрес, телефон или пароль'],['name','🔤 Плохое имя'],['scary','😟 Пугает или просит о странном'],['other','❓ Другое']];
    function report(target,nick){
        return new Promise(resolve=>{
            const client=account()?.client;
            globalThis.ukKeep?.(String(nick||''));
            const d=box('Пожаловаться',el('p',{translate:'no',textContent:String(nick||'')}),el('p',{},'Что случилось?'));
            d.addEventListener('cancel',()=>done(d,resolve,false));
            for(const [code,text] of REASONS)d.append(el('button',{type:'button',className:'pick',textContent:text,onclick:async()=>{
                let ok=false;
                try{const {error}=await client.from('player_reports').insert({reported:target,reason:code});ok=!error;}catch{}
                done(d,resolve,ok);
                say(ok?'Жалоба отправлена. Игрок заблокирован. Расскажи взрослому.':'Не получилось отправить жалобу. Игрок заблокирован.');
            }}));
            d.append(el('div',{className:'row'},el('button',{type:'button',textContent:'Отмена',onclick:()=>done(d,resolve,null)})));
        });
    }

    // ---------- удаление аккаунта ----------
    function deleteAccount(){
        const acc=account();if(!acc?.client||!acc.user)return;
        const pass=el('input',{type:'password',required:true,minLength:6,maxLength:72,autocomplete:'current-password'});
        const err=el('p',{className:'err'});err.setAttribute('role','alert');
        const go=el('button',{type:'submit',className:'warn',textContent:'Удалить навсегда'});
        const form=el('form',{},
            el('p',{},'Аккаунт и всё, что с ним связано, будет удалено навсегда: ник, друзья, семья, дом, монеты и сохранённая игра. Вернуть это нельзя.'),
            el('p',{},'Удаляй аккаунт вместе со взрослым.'),
            el('label',{},'Пароль',pass),err,
            el('div',{className:'row'},el('button',{type:'button',textContent:'Отмена',onclick:()=>{d.close();d.remove();}}),go),
            links());
        const d=box('Удалить аккаунт',form);
        form.onsubmit=async e=>{
            e.preventDefault();go.disabled=true;err.textContent='';
            let ok=false,msg='';
            try{
                const res=await acc.client.functions.invoke('delete-account',{body:{password:pass.value}});
                if(res.error){try{msg=(await res.error.context?.json())?.error||'';}catch{}}else ok=!!res.data?.ok;
            }catch{}
            if(!ok){go.disabled=false;err.textContent=msg||'Не получилось удалить аккаунт. Проверь интернет.';return;}
            try{for(const k of Object.keys(localStorage))if(k.startsWith('riverside.'))localStorage.removeItem(k);}catch{}
            await acc.client.auth.signOut({scope:'local'}).catch(()=>{});
            alert('Аккаунт удалён.');location.reload();
        };
    }

    return {bad:SafetyWords.bad,shown:SafetyWords.shown,allowed,askAdult,revoke,remind,report,deleteAccount,links};
})();

// Other scripts look for globalThis.Safety: a top-level const alone is not a property of the global object.
if(Safety)globalThis.Safety=Safety;
