// Значки-картинки для детей, которые ещё не читают (стили — kid-icons.css).
// 1) Меню ☰ становится сеткой плиток: большая картинка и одно короткое слово.
// 2) Кнопки действий в мире и звонки делят строку #top-chips над уведомлением.
// Кнопки создают разные файлы в разное время, поэтому следим за страницей и
// доделываем всё, когда кнопка появилась. Сами кнопки, их id и действия не меняются.
(()=>{
    // id кнопки → [картинка, короткая подпись (null — подпись не трогаем), полное название для подсказки]
    const MENU={
        'menu-phone':['life-phone','Телефон'],
        'menu-skills':['star','Навыки'],
        'life-save':['confirm','Сохранить','Сохранить прогресс'],
        'life-sound':['utility-sound','Звук'],
        'world-atlas':['kid-map','Карта','Карта районов'],
        'center':['kid-home','Домой'],
        'edit-look':['kid-look','Внешность','Настроить внешность'],
        'change-hero':['kid-heroes','Жители','Сменить жителя'],
        'sign-out':['arrow',null],
        'cdev-open':['tools',null],
        // 20.12 (F3): в 2D-режиме — кадр из 3D-игры (долина с рекой из заставки)
        'retry-3d':['kid-3d',null]
    };
    const CHIPS=['fire-act','voice-bar','appl-act','city-act','land-act','school-diary','home-pick-chip'];
    // Главный экран — не место для кнопок (просьба 14.12.2026): друзья, самочувствие и мешок
    // с мусором живут плитками в меню ☰. Если там есть новость — на ☰ красная точка.
    const TRAY={'friends-open':['kid-friends','Друзья'],'health-badge':[null,null],'litter-bag':[null,null]};
    function fixTray(){
        const card=document.querySelector('#life-menu>.life-card');if(!card)return;
        for(const [id,[art,word]] of Object.entries(TRAY)){
            const el=document.getElementById(id);if(!el)continue;
            if(el.parentElement!==card){el.classList.add('kid-tray');card.append(el);}
            if(art&&el.getAttribute('data-art')!==art)el.setAttribute('data-art',art);
        }
        const friends=document.getElementById('friends-open'),count=friends?.querySelector('b:not([hidden])')?.textContent?.trim();
        const sick=document.getElementById('health-badge'),news=!!(count&&count!=='0')||!!(sick&&!sick.hidden);
        const sum=document.querySelector('#life-menu>summary');
        if(sum&&sum.classList.contains('kid-news')!==news)sum.classList.toggle('kid-news',news);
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
    // «🌐 В игре: 3 · Пригласить» → картинка-человечки и цифра; «Нет связи» → серый значок.
    function fixNet(){
        const b=document.getElementById('net-badge');if(!b)return;
        const t=b.textContent||'',m=t.match(/В игре:\s*(\d+)/);
        const state=m?'on':/Нет связи/i.test(t)?'off':/скопирована/i.test(t)?'copied':'wait';
        if(b.dataset.net!==state)b.dataset.net=state;
        const n=m?m[1]:'';if(b.dataset.count!==n)b.dataset.count=n;
        const title=m?`Сейчас в игре: ${n}. Нажми, чтобы позвать друга (ссылка скопируется)`:state==='off'?'Нет связи с сервером: играешь один':t.trim();
        if(b.title!==title){b.title=title;b.setAttribute('aria-label',title);}
    }
    let queued=false;
    function run(){queued=false;try{fixMenu();fixSwitches();fixChips();fixTray();fixNet();}catch(e){console.warn('kid-icons',e);}}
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
