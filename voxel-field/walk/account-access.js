'use strict';

// Signed-out players can only request a letter or redeem a code. The server
// independently checks the current account and every privileged operation.
function createAccountAccess(client,signOut,{managed,currentUser,passwordClient}){
    const messages={
        unavailable:'Сервіс акаунтів поки недоступний. Спробуй пізніше або звернися до творця гри.',
        mail:'Листи поки недоступні. Якщо пошту не прив’язано, попроси код у творця гри.',
        email:'Перевір адресу пошти.',invalid:'Перевір поля й спробуй ще раз.',
        expired:'Код не підходить або вже не діє. Перевір нік і код. Після використання потрібен новий код.',
        session:'Час входу минув. Увійди в гру знову.',denied:'Дія недоступна для цього акаунта.',
        missing:'Гравця не знайдено. Перевір точний нік.',wait:'Забагато спроб. Зачекай 15 хвилин.',
        current:'Перевір чинний пароль.',same:'Придумай інший пароль.',
        password:'Придумай новий пароль від 8 знаків. Якщо пароль довгий, спробуй коротший.',
    };
    // Supabase Auth supports a signed-in password change without the extra Edge Function.
    // Authenticate in memory and update only that session. Never fall back on an Edge error.
    async function changeOwn({current,password}){
        const self=currentUser();
        if(!self?.id||!self.email)throw new Error(messages.session);
        if(current===password)throw new Error(messages.same);
        if(password.trim().length<8||new TextEncoder().encode(password).length>72)throw new Error(messages.password);
        const auth=passwordClient();
        const fail=e=>{
            if(e?.status===429)return messages.wait;
            if(e?.code==='invalid_credentials')return messages.current;
            if(e?.code==='weak_password'||e?.code==='same_password')return messages.password;
            return messages.unavailable;
        };
        const result=await auth.signInWithPassword({email:self.email,password:current}).catch(()=>null);
        if(!result?.data?.session||result.error)throw new Error(fail(result?.error));
        try{
            if(result.data.user?.id!==self.id||currentUser()?.id!==self.id)throw new Error(messages.session);
            const saved=await auth.updateUser({password}).catch(()=>null);
            if(saved?.error||saved?.data?.user?.id!==self.id)throw new Error(fail(saved?.error));
        }finally{await auth.signOut({scope:'local'}).catch(()=>{});}
    }
    async function call(action,params={}){
        const abort=new AbortController(),timer=setTimeout(()=>abort.abort(),18000);
        try{
            const {data,error}=await client.functions.invoke('account-access',{body:{action,...params},signal:abort.signal});
            if(error){
                let reason;
                try{reason=(await error.context.json()).error;}catch{}
                throw Object.assign(new Error(messages[reason]||messages.unavailable),{reason});
            }
            if(!data||typeof data!=='object')throw new Error(messages.unavailable);
            return data;
        }catch(e){
            if(e?.reason)throw e;
            throw new Error(messages.unavailable);
        }finally{clearTimeout(timer);}
    }

    const node=(tag,cls,...contents)=>{
        const e=document.createElement(tag);
        e.className=cls;e.append(...contents);return e;
    };
    const art=name=>Object.assign(node('img',''),{src:'../ui/toys/'+name+'.webp',alt:''});
    const hint=text=>node('p','aa-help',text);
    const btn=(action,label,fn,cls='')=>{
        const b=node('button',cls,label);b.dataset.act=action;b.type='button';
        b.onclick=()=>{if(!b.disabled&&b.isConnected)fn();};
        return b;
    };
    const choice=(key,pic,label,sub,fn)=>btn(key,
        node('span','aa-option',art(pic),node('span','',label,node('small','',sub)),node('span','aa-arrow','›')),fn);
    const field=(key,label,type='text',autocomplete='off',value='')=>{
        const input=Object.assign(node('input',''),{name:key,type,autocomplete,required:true,value,
            maxLength:key==='nick'?16:key==='email'?254:key==='code'?32:72,spellcheck:false});
        if(key==='nick')input.minLength=2;
        if(key==='password'||key==='repeat')input.minLength=8;
        if(key==='code'){input.placeholder='XXXX-XXXX-XXXX-XXXX';input.autocapitalize='characters';}
        return node('label','aa-field',label,input);
    };
    const current=()=>field('current','Чинний пароль','password','current-password');
    const codeInput=()=>field('code','Код із 16 знаків','text','one-time-code');
    const passwords=()=>[field('password','Новий пароль · від 8 знаків','password','new-password'),
        field('repeat','Повтори новий пароль','password','new-password')];
    const date=value=>value?new Date(value).toLocaleString('uk-UA',{dateStyle:'short',timeStyle:'short'}):'Немає даних';

    let self=null;
    function open(nick,returnToLogin){
        if(document.getElementById('account-access'))return;
        const dlg=node('dialog',''),body=node('section','aa-body'),title=node('h2',''),
            error=node('p','aa-error'),notice=node('p','aa-info');
        // Ніки й одноразово показаний пароль не повинні потрапляти до кешу перекладів.
        globalThis.ukKeep?.(dlg);
        dlg.id='account-access';title.id='aa-title';dlg.setAttribute('aria-labelledby',title.id);
        error.setAttribute('role','alert');notice.setAttribute('role','status');
        let busy=false,backTo=null,me,player,query='',forgetNick=nick,expiry,admin=false,people=[],filter='';
        const back=btn('back','‹',()=>backTo?.()),close=btn('close','×',finish);
        back.setAttribute('aria-label','Назад');close.setAttribute('aria-label','Закрити');
        dlg.append(node('header','',back,title,close),body);
        document.body.append(dlg);dlg.showModal();
        function finish(){
            if(busy)return;
            clearTimeout(expiry);
            dlg.replaceChildren();dlg.close();dlg.remove();
        }
        dlg.oncancel=e=>{e.preventDefault();if(!busy)(backTo||finish)();};
        function screen(heading,parent,...content){
            clearTimeout(expiry);
            title.textContent=heading;backTo=parent;back.hidden=!parent;
            error.textContent=notice.textContent='';
            body.replaceChildren(notice,...content,error);body.scrollTop=0;
            title.tabIndex=-1;title.focus({preventScroll:true});
        }
        async function run(work){
            if(busy)return;
            busy=true;error.textContent=notice.textContent='';
            body.inert=true;close.disabled=back.disabled=true;
            dlg.setAttribute('aria-busy','true');
            try{await work();}
            catch(e){
                error.textContent=e.message;
                error.scrollIntoView({block:'nearest'});
            }finally{
                busy=body.inert=back.disabled=close.disabled=false;dlg.removeAttribute('aria-busy');
            }
        }
        function form(action,label,fields,submit,danger=false){
            const b=btn(action,label,()=>{},danger?'aa-primary aa-danger':'aa-primary');
            b.type='submit';b.onclick=null;
            const f=node('form','',...fields,b);f.method='post';
            f.onsubmit=e=>{
                e.preventDefault();
                if(busy)return;
                const v=Object.fromEntries(new FormData(f));
                if('repeat' in v&&v.repeat!==v.password){
                    error.textContent='Паролі не збігаються.';f.elements.repeat.focus();return;
                }
                delete v.repeat;
                if(v.nick)v.nick=v.nick.trim();
                run(async()=>{
                    try{await submit(v);}
                    finally{for(const input of f.querySelectorAll('input[type=password]'))input.value='';}
                });
            };
            return f;
        }
        function forgot(){
            if(!managed){
                screen('Допомога зі входом',null,art('help'),
                    hint('Попроси дорослого зв’язатися з творцем гри. Назви свій нік. Пароль нікому не кажи.'));
                return;
            }
            screen('Повернути доступ',null,
                choice('mail','mail','Отримати лист','Якщо пошту вже підтверджено',requestMail),
                choice('help','help','Немає пошти','Попросити допомоги у творця',help),
                choice('code','pencil','У мене є код','Ввести код і новий пароль',()=>redeem(forgot)));
        }
        function help(){
            screen('Допомога зі входом',forgot,art('help'),
                hint('Попроси дорослого зв’язатися з творцем гри. Назви свій нік. Після перевірки творець передасть одноразовий код особисто.'),
                hint('Нікому не кажи пароль і код. Вводь їх тільки в грі.'),
                btn('code','Ввести код',()=>redeem(help),'aa-primary'));
        }
        const nickInput=()=>field('nick','Нік гравця','text','username',forgetNick);
        function requestMail(){
            screen('Код на пошту',forgot,hint('Вкажи нік. Лист прийде на пошту, яку ти підтвердив у налаштуваннях.'),
                form('request','Отримати код',[nickInput()],async v=>{
                    await call('request',{nick:v.nick});forgetNick=v.nick;
                    redeem(requestMail);
                    notice.textContent='Якщо пошту прив’язано, перевір листи й папку «Спам». Код діє 10 хвилин.';
                }));
        }
        function redeem(parent){
            screen('Новий пароль',parent,form('reset','Зберегти пароль',[nickInput(),codeInput(),...passwords()],async v=>{
                await call('reset',v);returnToLogin(v.nick);
                screen('Пароль змінено',null,art('medal'),hint('Увійди з попереднім ніком і новим паролем.'),
                    btn('login','До входу',finish,'aa-primary'));
            }));
        }
        function home(msg=''){
            const menu=[node('div','aa-player',art('house'),node('strong','',nick)),
                choice('change','gear','Змінити пароль','Потрібен чинний пароль',change)];
            if(!managed&&admin)menu.push(choice('players','police','Гравці','Паролі, ніки, ділянки та вхід',players),
                choice('reports','help','Скарги','Хто на кого поскаржився',reports));
            if(!managed)menu.push(hint('Запам’ятай свій нік. Пароль нікому не кажи.'));
            else if(me.admin)menu.push(choice('team','police','Гравці','Пошук, допомога й блокування',search));
            else if(me.mailEnabled||me.email)menu.push(choice('mail','mail','Пошта для відновлення',
                me.email||'Підтверди адресу разом із дорослим',mail));
            else menu.push(hint('Надсилання листів поки не підключено. Якщо забудеш пароль, звернися до творця гри.'));
            screen('Акаунт',null,...menu);notice.textContent=msg;
        }
        function change(){
            screen('Зміна пароля',()=>home(),hint('Після зміни пароля увійди знову.'),
                form('save','Змінити пароль',[current(),...passwords()],async v=>{
                    if(managed)await call('change',v);else await changeOwn(v);
                    screen('Пароль змінено',null,art('medal'),hint('Тепер увійди з новим паролем.'),btn('again','Увійти знову',signOut,'aa-primary'));
                    close.onclick=signOut;dlg.oncancel=e=>{e.preventDefault();signOut();};
                }));
        }
        function mail(){
            const rows=[hint(me.email?'Пошту підтверджено · '+me.email:'Разом із дорослим вкажи його пошту. На неї прийде код. Інші гравці не побачать адресу.')];
            if(me.mailEnabled)rows.push(form('send','Надіслати код',[field('email','Адреса пошти','email','email'),current()],async v=>{
                await call('link',v);verify();
            }),btn('verify','Уже є код',verify));
            if(me.email)rows.push(btn('unlink','Відв’язати пошту',unlink));
            screen('Пошта',()=>home(),...rows);
        }
        function verify(){
            screen('Підтверди пошту',mail,hint('Введи код із листа. Він діє 10 хвилин.'),
                form('confirm','Підтвердити',[codeInput()],async v=>{
                    await call('verify',v);me=await call('me');home('Пошту підтверджено.');
                }));
        }
        function unlink(){
            screen('Відв’язати пошту',mail,hint('Без пошти повернути доступ зможе тільки творець гри.'),
                form('remove','Відв’язати',[current()],async v=>{
                    await call('unlink',v);me.email=null;home('Пошту відв’язано.');
                },true));
        }
        function search(){
            screen('Гравці',()=>home(),form('search','Знайти гравця',[field('nick','Точний нік','text','off',query)],async v=>{
                query=v.nick;player=await call('inspect',v);profile();
            }));
        }
        function profile(msg=''){
            const p=player;
            const rows=[node('div','aa-player',art('skills'),node('div','',node('strong','',p.nick),
                node('small','',p.protected?'Адміністратор':p.blocked?'Вхід заблоковано':'Вхід відкрито')))];
            for(const [label,value] of [['Реєстрація',date(p.created)],['Останній вхід',date(p.lastLogin)],
                ['Був у грі',date(p.lastVisit)],['Пошта',p.hasEmail?'Підтверджено':'Не прив’язано']])
                rows.push(node('div','aa-row',label,node('strong','',value)));
            if(!p.protected){
                if(!p.blocked&&!p.hasEmail)rows.push(choice('support','mail','Видати код','Для відновлення пароля',()=>confirm('support')));
                if(!p.blocked&&p.hasEmail)rows.push(hint('Гравець може отримати код через «Забув пароль?» на свою пошту.'));
                rows.push(btn('block',p.blocked?'Розблокувати':'Заблокувати',()=>confirm(p.blocked?'restore':'suspend')));
            }
            screen('Профіль',search,...rows);notice.textContent=msg;
        }
        function confirm(action){
            const reset=action==='support',ban=action==='suspend',label=reset?'Видати код':ban?'Заблокувати':'Розблокувати';
            const check=Object.assign(node('input',''),{type:'checkbox',required:true});
            screen(label,()=>profile(),node('strong','',player.nick),
                hint(reset?'Зв’яжися з власником або його батьками знайомим способом. Самого ніка недостатньо.':
                    ban?'Гравець не зможе увійти. Уже виданий сеанс може діяти до оновлення.':'Гравець зможе знову увійти під тим самим ніком.'),
                form('confirm',label,[node('label','aa-check',check,reset?'Я перевірив власника акаунта':'Підтверджую дію'),field('current','Мій пароль адміністратора','password','current-password')],async v=>{
                    const data=await call(action,{nick:player.nick,target:player.id,current:v.current,confirmed:check.checked});
                    if(reset){
                        const code=node('code','',data.code);
                        screen('Код для '+player.nick,()=>profile(),code,hint('Передай особисто власникові. Код видно один раз, і він діє 10 хвилин. Гравець вводить його через «Забув пароль?» → «У мене є код».'),
                            btn('done','Готово',()=>profile(),'aa-primary'));
                        expiry=setTimeout(()=>{code.textContent='Код більше не діє';},data.minutes*60000);
                    }else{player=data;profile(ban?'Вхід заблоковано.':'Вхід дозволено.');}
                },ban));
        }

        // ---- Меню «Гравці». Права адміністратора перевіряє сервер (supabase/admin-players.sql).
        async function rpc(name,args){
            const {data,error}=await client.rpc(name,args);
            if(error){
                const m=String(error.message||'');
                // Повідомлення старих RPC з admin-players.sql не показуємо дослівно.
                if(error.code==='42501'||/нет прав|другой админ/.test(m))throw new Error(messages.denied);
                if(/нет такого/.test(m))throw new Error(messages.missing);
                if(/себя/.test(m))throw new Error('Не можна закрити вхід собі.');
                if(/уже есть/.test(m))throw new Error('Цей нік уже зайнятий.');
                if(/ник:/.test(m))throw new Error('Введи нік від 2 до 16 знаків без лапок і символів < > &.');
                if(/пароль:/.test(m))throw new Error('Введи пароль від 6 знаків. Якщо він довгий, спробуй коротший.');
                throw new Error(messages.unavailable);
            }
            return data;
        }
        const ago=value=>{
            if(!value)return 'ніколи';
            const d=Math.floor((Date.now()-new Date(value))/864e5);
            return d<1?'сьогодні':d===1?'вчора':d+' дн. тому';
        };
        const old=p=>!p.admin&&p.plots.length&&(!p.last_seen||Date.now()-new Date(p.last_seen)>14*864e5);
        const plotName=id=>{const [room,plot]=id.split(':');return (room==='riverside'?'':room+' · ')+(/^home-/.test(plot)?'долина ':'район ')+plot.replace(/^home-/,'');};
        async function reload(){people=(await rpc('admin_players'))||[];}
        function players(msg=''){
            run(async()=>{
                await reload();
                const list=node('div','aa-list');
                const draw=()=>{
                    const q=filter.trim().toLowerCase();
                    list.replaceChildren(...people.filter(p=>!q||p.nick.toLowerCase().includes(q)).map(p=>{
                        const b=choice('p',p.plots.length?'house':'skills',p.nick+(p.admin?' 🛠':'')+(p.blocked?' 🔒':''),
                            'у грі: '+ago(p.last_seen)+' · ділянок: '+p.plots.length+(old(p)?' · давно не заходить':''),()=>card(p.id));
                        if(old(p))b.classList.add('aa-old');
                        return b;
                    }));
                };
                const search=Object.assign(node('input',''),{type:'search',placeholder:'Знайти за ніком',value:filter,autocomplete:'off',spellcheck:false});
                search.oninput=()=>{filter=search.value;draw();};
                draw();
                const stale=people.filter(old).length;
                screen('Гравці · '+people.length,()=>home(),
                    hint('Угорі ті, хто найдовше не заходив у гру. '+(stale?'Мають ділянку й не заходили понад два тижні: '+stale+'.':'Покинутих ділянок немає.')),
                    search,list);
                notice.textContent=msg;
            });
        }
        // Скарги гравців (walk/safety.js, supabase/safety.sql): найновіші зверху, розглянуті зникають.
        function reports(msg=''){
            const why={rude:'обзиває або грубіянить',personal:'питає адресу, телефон або пароль',name:'погане ім’я',scary:'лякає або просить про дивне',other:'інше'};
            run(async()=>{
                const list=(await rpc('admin_reports'))||[];
                await reload();
                const rows=list.map(r=>node('div','aa-row',
                    node('div','',node('strong','',(r.reported_nick||'?')+' — '+(why[r.reason]||r.reason)),
                        node('small','',' · скаржиться '+(r.reporter_nick||'?')+' · '+ago(r.created)+' · усього скарг на гравця: '+r.total)),
                    btn('open','Гравець',()=>card(r.reported)),
                    btn('done','Розглянуто',()=>run(async()=>{await rpc('admin_report_done',{p_id:r.id});}).then(()=>reports('Готово.')))));
                screen('Скарги · '+list.length,()=>home(),
                    hint(list.length?'Перевір скаргу. Порушникові можна закрити вхід у картці гравця.':'Нових скарг немає.'),...rows);
                notice.textContent=msg;
            });
        }
        function card(id,msg=''){
            const p=people.find(x=>x.id===id);if(!p)return players();
            const rows=[node('div','aa-player',art('skills'),node('div','',node('strong','',p.nick),
                node('small','',(p.admin?'Адмін · ':'')+(p.blocked?'Вхід закрито':'Вхід відкрито'))))];
            for(const [label,value] of [['Реєстрація',date(p.created)],['Був у грі',date(p.last_seen)+' · '+ago(p.last_seen)]])
                rows.push(node('div','aa-row',label,node('strong','',value)));
            if(!p.plots.length)rows.push(node('div','aa-row','Ділянки',node('strong','','немає')));
            for(const plot of p.plots){
                const free=btn('free','Звільнити',()=>sure('Звільнити ділянку',p,'Ділянка «'+plotName(plot)+'» стане вільною, її зможе зайняти інший гравець. '+p.nick+' під час входу вибере нове місце.',
                    async()=>{await rpc('admin_free_plots',{p_id:p.id,p_plot:plot.split(':')[1]});}));
                rows.push(node('div','aa-row','Ділянка: '+plotName(plot),free));
            }
            const self=p.id===currentUser()?.id;
            if(p.admin&&!self)rows.push(hint('Це інший адмін — його змінювати не можна.'));
            else{
                rows.push(choice('pass','pencil','Новий пароль','Скажи його гравцеві особисто',()=>newPass(p)),
                    choice('nick','gear','Новий нік','З цим ніком гравець входитиме в гру',()=>newNick(p)));
                if(p.plots.length>1)rows.push(btn('freeall','Звільнити всі ділянки',()=>sure('Звільнити всі ділянки',p,
                    'Усі ділянки ('+p.plots.length+') стануть вільними. '+p.nick+' під час входу вибере нове місце.',
                    async()=>{await rpc('admin_free_plots',{p_id:p.id});}),'aa-danger aa-primary'));
                if(!self)rows.push(btn('block',p.blocked?'Відкрити вхід':'Закрити вхід',()=>sure(p.blocked?'Відкрити вхід':'Закрити вхід',p,
                    p.blocked?'Гравець знову зможе увійти зі своїм ніком і паролем.':'Гравець не зможе увійти, доки ти не відкриєш вхід. Ділянки й будинок залишаться.',
                    async()=>{await rpc('admin_block',{p_id:p.id,p_on:!p.blocked});},!p.blocked)));
            }
            screen('Гравець',()=>players(),...rows);notice.textContent=msg;
        }
        function sure(label,p,text,work,danger=true){
            screen(label,()=>card(p.id),node('strong','',p.nick),hint(text),
                form('yes',label,[],async()=>{await work();await reload();card(p.id,'Готово.');},danger));
        }
        const pass6=()=>{const f=field('password','Новий пароль · від 6 знаків','text','off');f.querySelector('input').minLength=6;return f;};
        function newPass(p){
            screen('Новий пароль',()=>card(p.id),node('strong','',p.nick),
                hint('Старий пароль перестане працювати. Скажи новий гравцеві або батькам особисто.'),
                form('save','Зберегти пароль',[pass6()],async v=>{
                    if(v.password.trim().length<6)throw new Error('Пароль — хоча б 6 знаків.');
                    await rpc('admin_set_password',{p_id:p.id,p_password:v.password});
                    card(p.id,'Пароль змінено. Нік: '+p.nick+' · пароль: '+v.password);
                }));
        }
        function newNick(p){
            screen('Новий нік',()=>card(p.id),hint('Зараз: '+p.nick+'. Пароль, друзі й ділянки залишаться без змін.'),
                form('save','Зберегти нік',[field('nick','Новий нік · 2–16 знаків','text','off',p.nick)],async v=>{
                    const n=await rpc('admin_rename',{p_id:p.id,p_nick:v.nick});
                    // Свій нік оновлюємо одразу, а не після перезавантаження.
                    if(self&&p.id===self.id){nick=n;self.renamed(n);}
                    await reload();card(p.id,'Новий нік: '+n);
                }));
        }
        if(returnToLogin)forgot();
        else if(!managed){
            screen('Акаунт',null,art('house'));
            run(async()=>{admin=await client.rpc('admin_me').then(r=>r.data===true,()=>false);home();});
        }
        else{
            screen('Акаунт',null,art('house'));
            run(async()=>{me=await call('me');home();});
        }
    }
    // own: {id, renamed(нік)} — хто зараз у грі та куди передати його новий нік.
    function attach(menu,nick,own=null){
        self=own&&{id:own.id,renamed(n){nick=n;own.renamed(n);}};
        const b=btn('account','Акаунт',()=>{document.getElementById('life-menu').open=false;open(nick);});
        b.id='account-settings';b.dataset.art='mail';b.setAttribute('aria-haspopup','dialog');
        menu.append(b);
        if(!managed)return;
        let last=0;
        async function visit(){
            if(document.hidden||Date.now()-last<240000)return;
            last=Date.now();
            try{await call('seen');}
            catch(e){if(e.reason==='session')await signOut(true);}
        }
        visit();document.addEventListener('visibilitychange',visit);if(globalThis.Calm)Calm.every(300000,visit);else setInterval(visit,300000);
    }
    return {attach,recover:open};
}
