'use strict';

// Signed-out players can only request a letter or redeem a code. The server
// independently checks the current account and every privileged operation.
function createAccountAccess(client,signOut,{managed,currentUser,passwordClient}){
    const messages={
        unavailable:'Сервис аккаунтов пока недоступен. Попробуй позже или обратись к создателю игры.',
        mail:'Письма пока недоступны. Если почта не привязана, попроси код у создателя игры.',
        email:'Проверь адрес почты.',invalid:'Проверь поля и попробуй ещё раз.',
        expired:'Код не подходит или уже истёк. Проверь ник и код. После использования нужен новый код.',
        session:'Срок входа истёк. Войди в игру снова.',denied:'Действие недоступно для этого аккаунта.',
        missing:'Не нашли игрока. Проверь точный ник.',wait:'Слишком много попыток. Подожди 15 минут.',
        current:'Проверь действующий пароль.',same:'Придумай другой пароль.',
        password:'Придумай новый пароль от 8 знаков. Если пароль длинный, попробуй короче.',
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
    const current=()=>field('current','Действующий пароль','password','current-password');
    const codeInput=()=>field('code','Код из 16 знаков','text','one-time-code');
    const passwords=()=>[field('password','Новый пароль · от 8 знаков','password','new-password'),
        field('repeat','Повтори новый пароль','password','new-password')];
    const date=value=>value?new Date(value).toLocaleString('ru-RU',{dateStyle:'short',timeStyle:'short'}):'Нет данных';

    function open(nick,returnToLogin){
        if(document.getElementById('account-access'))return;
        const dlg=node('dialog',''),body=node('section','aa-body'),title=node('h2',''),
            error=node('p','aa-error'),notice=node('p','aa-info');
        dlg.id='account-access';title.id='aa-title';dlg.setAttribute('aria-labelledby',title.id);
        error.setAttribute('role','alert');notice.setAttribute('role','status');
        let busy=false,backTo=null,me,player,query='',forgetNick=nick,expiry;
        const back=btn('back','‹',()=>backTo?.()),close=btn('close','×',finish);
        back.setAttribute('aria-label','Назад');close.setAttribute('aria-label','Закрыть');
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
                    error.textContent='Пароли не совпадают.';f.elements.repeat.focus();return;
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
                screen('Помощь со входом',null,art('help'),
                    hint('Попроси взрослого связаться с создателем игры. Назови свой ник. Пароль никому не сообщай.'),
                    hint('Чтобы сохранить прогресс, вернись в свой прежний аккаунт.'),
                    btn('login','Ко входу',finish,'aa-primary'));
                return;
            }
            screen('Вернуть доступ',null,
                choice('mail','mail','Получить письмо','Если почта уже подтверждена',requestMail),
                choice('help','help','Нет почты','Попросить помощи у создателя',help),
                choice('code','pencil','У меня есть код','Ввести код и новый пароль',()=>redeem(forgot)));
        }
        function help(){
            screen('Помощь со входом',forgot,art('help'),
                hint('Попроси взрослого связаться с создателем игры. Назови свой ник. После проверки создатель передаст одноразовый код лично.'),
                hint('Никому не сообщай пароль и код. Вводи их только в игре.'),
                btn('code','Ввести код',()=>redeem(help),'aa-primary'));
        }
        const nickInput=()=>field('nick','Ник игрока','text','username',forgetNick);
        function requestMail(){
            screen('Код на почту',forgot,hint('Укажи ник. Письмо придёт на почту, которую ты подтвердил в настройках.'),
                form('request','Получить код',[nickInput()],async v=>{
                    await call('request',{nick:v.nick});forgetNick=v.nick;
                    redeem(requestMail);
                    notice.textContent='Если почта привязана, проверь письма и папку «Спам». Код действует 10 минут.';
                }));
        }
        function redeem(parent){
            screen('Новый пароль',parent,form('reset','Сохранить пароль',[nickInput(),codeInput(),...passwords()],async v=>{
                await call('reset',v);returnToLogin(v.nick);
                screen('Пароль изменён',null,art('medal'),hint('Войди с прежним ником и новым паролем.'),
                    btn('login','Ко входу',finish,'aa-primary'));
            }));
        }
        function home(msg=''){
            const menu=[node('div','aa-player',art('house'),node('strong','',nick)),
                choice('change','gear','Сменить пароль','Нужен действующий пароль',change)];
            if(!managed)menu.push(hint('Запомни свой ник. Пароль никому не сообщай.'));
            else if(me.admin)menu.push(choice('team','police','Игроки','Поиск, помощь и блокировка',search));
            else if(me.mailEnabled||me.email)menu.push(choice('mail','mail','Почта для восстановления',
                me.email||'Подтверди адрес вместе со взрослым',mail));
            else menu.push(hint('Отправка писем пока не подключена. Если забудешь пароль, обратись к создателю игры.'));
            screen('Аккаунт',null,...menu);notice.textContent=msg;
        }
        function change(){
            screen('Смена пароля',()=>home(),hint('После смены пароля войди заново.'),
                form('save','Изменить пароль',[current(),...passwords()],async v=>{
                    if(managed)await call('change',v);else await changeOwn(v);
                    screen('Пароль изменён',null,art('medal'),hint('Теперь войди с новым паролем.'),btn('again','Войти заново',signOut,'aa-primary'));
                    close.onclick=signOut;dlg.oncancel=e=>{e.preventDefault();signOut();};
                }));
        }
        function mail(){
            const rows=[hint(me.email?'Почта подтверждена · '+me.email:'Вместе со взрослым укажи его почту. На неё придёт код. Другие игроки не увидят адрес.')];
            if(me.mailEnabled)rows.push(form('send','Отправить код',[field('email','Адрес почты','email','email'),current()],async v=>{
                await call('link',v);verify();
            }),btn('verify','Уже есть код',verify));
            if(me.email)rows.push(btn('unlink','Отвязать почту',unlink));
            screen('Почта',()=>home(),...rows);
        }
        function verify(){
            screen('Подтверди почту',mail,hint('Введи код из письма. Он действует 10 минут.'),
                form('confirm','Подтвердить',[codeInput()],async v=>{
                    await call('verify',v);me=await call('me');home('Почта подтверждена.');
                }));
        }
        function unlink(){
            screen('Отвязать почту',mail,hint('Без почты вернуть доступ сможет только создатель игры.'),
                form('remove','Отвязать',[current()],async v=>{
                    await call('unlink',v);me.email=null;home('Почта отвязана.');
                },true));
        }
        function search(){
            screen('Игроки',()=>home(),form('search','Найти игрока',[field('nick','Точный ник','text','off',query)],async v=>{
                query=v.nick;player=await call('inspect',v);profile();
            }));
        }
        function profile(msg=''){
            const p=player;
            const rows=[node('div','aa-player',art('skills'),node('div','',node('strong','',p.nick),
                node('small','',p.protected?'Администратор':p.blocked?'Вход заблокирован':'Вход открыт')))];
            for(const [label,value] of [['Регистрация',date(p.created)],['Последний вход',date(p.lastLogin)],
                ['Был в игре',date(p.lastVisit)],['Почта',p.hasEmail?'Подтверждена':'Не привязана']])
                rows.push(node('div','aa-row',label,node('strong','',value)));
            if(!p.protected){
                if(!p.blocked&&!p.hasEmail)rows.push(choice('support','mail','Выдать код','Для восстановления пароля',()=>confirm('support')));
                if(!p.blocked&&p.hasEmail)rows.push(hint('Игрок может получить код через «Забыл пароль?» на свою почту.'));
                rows.push(btn('block',p.blocked?'Разблокировать':'Заблокировать',()=>confirm(p.blocked?'restore':'suspend')));
            }
            screen('Профиль',search,...rows);notice.textContent=msg;
        }
        function confirm(action){
            const reset=action==='support',ban=action==='suspend',label=reset?'Выдать код':ban?'Заблокировать':'Разблокировать';
            const check=Object.assign(node('input',''),{type:'checkbox',required:true});
            screen(label,()=>profile(),node('strong','',player.nick),
                hint(reset?'Свяжись с владельцем или его родителем по знакомому каналу. Одного ника недостаточно.':
                    ban?'Игрок не сможет войти. Уже выданный сеанс может действовать до обновления.':'Игрок сможет снова войти под тем же ником.'),
                form('confirm',label,[node('label','aa-check',check,reset?'Я проверил владельца аккаунта':'Подтверждаю действие'),field('current','Мой пароль администратора','password','current-password')],async v=>{
                    const data=await call(action,{nick:player.nick,target:player.id,current:v.current,confirmed:check.checked});
                    if(reset){
                        const code=node('code','',data.code);
                        screen('Код для '+player.nick,()=>profile(),code,hint('Передай лично владельцу. Код виден один раз и действует 10 минут. Игрок вводит его через «Забыл пароль?» → «У меня есть код».'),
                            btn('done','Готово',()=>profile(),'aa-primary'));
                        expiry=setTimeout(()=>{code.textContent='Код истёк';},data.minutes*60000);
                    }else{player=data;profile(ban?'Вход заблокирован.':'Вход разрешён.');}
                },ban));
        }
        if(returnToLogin)forgot();
        else if(!managed)home();
        else{
            screen('Аккаунт',null,art('house'));
            run(async()=>{me=await call('me');home();});
        }
    }
    function attach(menu,nick){
        const b=btn('account','Аккаунт',()=>{document.getElementById('life-menu').open=false;open(nick);});
        b.id='account-settings';b.dataset.art='mail';b.setAttribute('aria-haspopup','dialog');
        menu.append(b);
        if(!managed)return;
        let last=0;
        async function visit(){
            if(document.hidden||Date.now()-last<300000)return;
            last=Date.now();
            try{await call('seen');}
            catch(e){if(e.reason==='session')await signOut(true);}
        }
        visit();document.addEventListener('visibilitychange',visit);setInterval(visit,300000);
    }
    return {attach,recover:open};
}
