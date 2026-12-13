// Значки-картинки для детей, которые ещё не читают (стили — kid-icons.css).
// 1) Меню ☰ становится сеткой плиток: большая картинка и одно короткое слово.
// 2) Плашки сверху (район, связь, друзья, «Выбрать участок») стоят в одном ряду
//    #top-chips и больше не налезают друг на друга.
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
        'cdev-open':['tools',null]
    };
    const CHIPS=['net-badge','district-chip','friends-open','home-pick-chip','health-badge'];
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
    function fixChips(){
        if(!dock){dock=document.createElement('div');dock.id='top-chips';document.body.append(dock);}
        for(const id of CHIPS){
            const el=document.getElementById(id);
            if(el&&el.parentElement!==dock)dock.append(el);
        }
        // держим порядок: друзья, район, связь, участок
        const order=['friends-open','district-chip','net-badge','health-badge','home-pick-chip'];
        let prev=null;
        for(const id of order){const el=document.getElementById(id);if(!el||el.parentElement!==dock)continue;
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
    function run(){queued=false;try{fixMenu();fixChips();fixNet();}catch(e){console.warn('kid-icons',e);}}
    const later=()=>{if(!queued){queued=true;requestAnimationFrame(run);}};
    new MutationObserver(later).observe(document.body,{childList:true,subtree:true,characterData:true});
    run();
})();

// Mobile shortcuts use the original controls, including their current state and handlers.
(()=>{
    const list=document.getElementById('walk-shortcuts');
    if(!list)return;
    const menu=document.getElementById('life-menu');
    function refresh(){
        if(!menu.open)return;
        const buttons=[];
        for(const id of ['district-chip','friends-open','litter-bag']){
            const source=document.getElementById(id);
            if(!source||source.hidden||source.style.display==='none')continue;
            const shortcut=document.createElement('button');
            shortcut.type='button';shortcut.dataset.shortcut=id;
            if(id==='friends-open'){
                shortcut.dataset.art='kid-friends';
                shortcut.textContent='Друзья '+(source.querySelector('b:not([hidden])')?.textContent||'');
            }else shortcut.textContent=source.textContent.replace(/\s*▾$/,'');
            shortcut.onclick=()=>{
                menu.open=false;
                menu.querySelector('summary').focus({preventScroll:true});
                source.click();
            };
            buttons.push(shortcut);
        }
        list.replaceChildren(...buttons);
    }
    menu.addEventListener('toggle',refresh);
})();
