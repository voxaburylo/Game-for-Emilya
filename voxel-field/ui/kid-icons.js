// Значки-картинки для детей, которые ещё не читают (стили — kid-icons.css).
// 1) Меню ☰ становится сеткой плиток: большая картинка и одно короткое слово.
// 2) Кнопки действий в мире и звонки делят строку #top-chips над уведомлением.
// Кнопки создают разные файлы в разное время, поэтому следим за страницей и
// доделываем всё, когда кнопка появилась. Сами кнопки, их id и действия не меняются.
(()=>{
    // id кнопки → [картинка, короткая подпись (null — подпись не трогаем), полное название для подсказки]
    const MENU={
        'menu-phone':['life-phone','Телефон'],
        'life-save':['confirm','Сохранить','Сохранить прогресс'],
        'life-sound':['utility-sound','Звук'],
        'world-atlas':['kid-map','Карта','Карта районов'],
        'center':['kid-home','Домой'],
        'change-hero':['kid-heroes','Жители','Сменить жителя'],
        'sign-out':['arrow',null],
        'sign-in':['kid-login','Войти','Войти или создать аккаунт'],
        'cdev-open':['tools',null],
        // 20.12 (F3): в 2D-режиме — кадр из 3D-игры (долина с рекой из заставки)
        'retry-3d':['kid-3d',null]
    };
    // 21.12 (T8): #voice-bar больше не здесь — полоска звонка живёт поверх всего (popover в friends.js),
    // иначе её прятало открытое меню ☰ или любое окно.
    const CHIPS=['fire-act','appl-act','city-act','land-act','home-pick-chip','home-net-chip'];
    // Главный экран — не место для кнопок (просьба 14.12.2026), и меню ☰ тоже (22.12.2026): там только
    // то, что нужно каждый день. Всё про героя живёт в окне героя: самочувствие, внешность, мешок с мусором.
    const TRAY={'friends-open':['kid-friends','Друзья']};
    const HERO={'health-badge':'#hero-care','edit-look':'#care-figure','litter-bag':'#pantry-scroll'};
    const dot=(el,on)=>{if(el&&el.classList.contains('kid-news')!==on)el.classList.toggle('kid-news',on);};
    function fixTray(){
        const card=document.querySelector('#life-menu>.life-card');if(!card)return;
        for(const [id,[art,word]] of Object.entries(TRAY)){
            const el=document.getElementById(id);if(!el)continue;
            if(el.parentElement!==card){el.classList.add('kid-tray');card.append(el);}
            if(art&&el.getAttribute('data-art')!==art)el.setAttribute('data-art',art);
        }
        for(const [id,place] of Object.entries(HERO)){
            const el=document.getElementById(id),home=document.querySelector(place);
            if(!el||!home||el.parentElement===home)continue;
            id==='health-badge'?home.prepend(el):home.append(el);
            // «Внешность» открывает редактор, остальное закрывает окно героя и показывает дело в мире.
            if(id!=='edit-look')el.addEventListener('click',()=>document.getElementById('pantry-close')?.click());
            else{el.textContent='';el.title='Внешность';el.setAttribute('aria-label','Настроить внешность');el.setAttribute('data-art','kid-look');}
        }
        const friends=document.getElementById('friends-open'),count=friends?.querySelector('b:not([hidden])')?.textContent?.trim();
        const sick=document.getElementById('health-badge');
        dot(document.querySelector('#life-menu>summary'),!!(count&&count!=='0'));
        dot(document.getElementById('hero-toggle'),!!(sick&&!sick.hidden));
    }
    let dock=null;
    function fixMenu(){
        const card=document.querySelector('#life-menu>.life-card');if(!card)return;
        card.classList.add('kid-grid');
        for(const [id,[art,word,full]] of Object.entries(MENU)){
            const b=document.getElementById(id);if(!b)continue;
            if(id==='life-sound'){
                // звук: картинка меняется вместе с состоянием (life-hud.js ставит data-art сам)
                if(!b.getAttribute('data-art'))b.setAttribute('data-art',art);
            }else if(b.getAttribute('data-art')!==art)b.setAttribute('data-art',art);
            if(word&&b.textContent.trim()!==word){b.textContent=word;}
            const title=full||b.textContent.trim();
            if(b.title!==title)b.title=title;
            if(full&&b.getAttribute('aria-label')!==full)b.setAttribute('aria-label',full);
        }
    }
    // 20.12 (F1): все переключатели «вкл / выкл» в меню — одна плитка-картинка (класс kid-switch):
    // зелёная — включено, серая — выключено, без слов. «Автоповорот камеры» был строкой с ползунком,
    // теперь — такая же плитка, как «Звук». Сам флажок #camera-follow остаётся (его читает walk.js),
    // плитка лишь нажимает его и повторяет его состояние.
    function fixSwitches(){
        const card=document.querySelector('#life-menu>.life-card');if(!card)return;
        document.getElementById('life-sound')?.classList.add('kid-switch');
        const box=document.getElementById('camera-follow');if(!box)return;
        let t=document.getElementById('camera-follow-tile');
        if(!t){
            t=document.createElement('button');t.type='button';t.id='camera-follow-tile';t.className='kid-switch';
            t.setAttribute('data-art','kid-follow');t.textContent='Автоповорот';
            t.title='Автоповорот камеры при ходьбе';t.setAttribute('aria-label',t.title);
            t.onclick=()=>{box.click();};
            box.addEventListener('change',()=>t.setAttribute('aria-pressed',String(box.checked)));
            box.closest('label')?.classList.add('kid-switch-source');
            card.append(t);
        }
        if(t.getAttribute('aria-pressed')!==String(box.checked))t.setAttribute('aria-pressed',String(box.checked));
    }
    function fixChips(){
        if(!dock){dock=document.createElement('div');dock.id='top-chips';(document.getElementById('hud-activity')||document.body).prepend(dock);}
        for(const id of CHIPS){
            const el=document.getElementById(id);
            if(el&&el.parentElement!==dock)dock.append(el);
        }
        // Срочные действия первыми, независимо от порядка загрузки модулей.
        let prev=null;
        for(const id of CHIPS){const el=document.getElementById(id);if(!el||el.parentElement!==dock)continue;
            if(prev?prev.nextSibling!==el:dock.firstChild!==el)dock.insertBefore(el,prev?prev.nextSibling:dock.firstChild);prev=el;}
    }
    let queued=false;
    function run(){queued=false;try{fixMenu();fixSwitches();fixChips();fixTray();}catch(e){console.warn('kid-icons',e);}}
    const later=()=>{if(!queued){queued=true;requestAnimationFrame(run);}};
    new MutationObserver(later).observe(document.body,{childList:true,subtree:true,characterData:true});
    run();
})();
// 14.12.2026: на iPhone страница могла остаться приближенной после окна (например «Телефон»),
// и кнопки уезжали за край. Запрещаем щипок-зум и сбрасываем приближение, когда окно закрыто.
(()=>{
    const meta=document.querySelector('meta[name=viewport]');if(!meta)return;
    const base=meta.getAttribute('content');
    for(const t of ['gesturestart','gesturechange'])document.addEventListener(t,e=>e.preventDefault(),{passive:false});
    let busy=false;
    function unzoom(){
        const vv=globalThis.visualViewport;
        if(busy||!vv||vv.scale<=1.01)return;
        busy=true;
        meta.setAttribute('content',base+',minimum-scale=1');
        setTimeout(()=>{meta.setAttribute('content',base);busy=false;},300);
    }
    document.addEventListener('close',()=>setTimeout(unzoom,50),true);
    globalThis.visualViewport?.addEventListener('resize',()=>{if(!document.querySelector('dialog[open]'))setTimeout(unzoom,250);});
})();
