// Подсказки, понятные без чтения (стили — kid-icons.css, раздел «Подсказки»).
// Любая подсказка внизу (#hint) и всплывашка (#quest-toast) получает:
//  • большую картинку того, о чём речь (монета, черника, удочка, трактор…);
//  • жест: палец, который нажимает или ведёт по экрану, если надо «коснуться»/«протянуть»;
//  • цвет: зелёный — получилось, красный — не получилось / не хватает;
//  • голос: подсказку читает вслух (можно выключить плиткой «Голос» в меню ☰),
//    а нажатие на подсказку читает её ещё раз.
// Текст и кнопки других файлов не меняются: картинка — это ::before у самой подсказки.
(()=>{
    // [что ищем в тексте, картинка]. Первое совпадение — главная картинка.
    const PICS=[
        // Укус крокодила — грустное лицо и скорая; питомец — он сам, а не дом или рюкзак; лёд — замёрзшая река.
        [/крокодил/i,'kid-croc-bite'],[/котён|котен|кошен/i,'kid-cat'],[/щено?к|щеня|цуцен/i,'kid-dog'],
        [/^(?!.*[Кк]ур).*(питом|улюблен|(идёт|йде|іде) за (тобой|тобою)|жд[её]т здесь|чекає тут|(потерял|загуби|заблука)[а-яіїє]*[!. ].*(поищи|пошукай))/i,'kid-pet'],
        [/замёрз|замерз/i,'kid-ice'],
        // G2: подсказки стройки — картинка той самой постройки/места, а не общий домик
        [/гараж/i,'kid-garage'],[/свободный сухой|вільна суха|свободн\S* земл|вільн\S* земл/i,'kid-clear-land'],
        [/свой участок|свою ділянку|свою землю|на чужой|на чужій/i,'kid-map'],
        [/джойстик/i,'joystick'],[/оглядеться|роззирн|камер/i,'utility-camera'],
        // T5 (21.12): транспорт — снимок той самой машины из игры, а не общий значок.
        // «Выйти/слезть» — дверь со стрелкой (как кнопка выхода за рулём), «остановись» — педаль тормоза.
        [/(впереди|попереду|глубокая|глибока) вода|(^|[^а-яёіїєґ])(в|у) (воду|воде|воді)([^а-яёіїєґ]|$)/i,'kid-water'],
        [/слезть|злізти|злізь|выйти|вийти|выход|вихід|виходу|для схода|для сходу|место сбоку|місце збоку|місця збоку/i,'kid-exit'],
        [/остановись|остановитесь|зупинись|зупиніться|тормоз|гальм/i,'kid-brake'],
        [/погрузчик|навантажувач|jcb|ковш|экскаватор|екскаватор|самосвал|самоскид|грунт|глубин|глибин|высыпа|висипа|кучу земл|купу землі/i,'kid-jcb'],
        [/прицеп|причіп|причеп/i,'kid-trailer'],
        [/трактор|отвал|поворачивай|повертай|лопат\S* (для|на) трактор/i,'kid-tractor'],
        [/самокат/i,'kid-scooter'],
        [/велосипед|самокат|кататься|кататися|слезай/i,'kid-bike'],
        [/машин|авто|парковк|гонк|заїзд|заезд/i,'kid-car'],
        // T4 №11: «грибы есть, мухомор не трогаем» — белый гриб и перечёркнутый мухомор одной картинкой;
        // «это мухомор, ядовитый» — только перечёркнутый мухомор.
        [/ядовит|отруйн/i,'kid-amanita-no'],[/мухомор/i,'kid-mushroom-rule'],
        [/мухомор|гриб|лисичк|подосинов|підосич/i,'kid-mushroom'],
        [/черник|чорниц/i,'harvest-bilberry'],[/малин/i,'harvest-raspberry'],[/яблон|яблок|яблун|яблук/i,'harvest-apple'],
        [/морков|моркв/i,'harvest-carrot'],[/помидор|помідор|томат/i,'harvest-tomato'],[/капуст/i,'harvest-cabbage'],[/пшениц/i,'harvest-wheat'],
        [/тыкв|гарбуз/i,'harvest-pumpkin'],[/клубник|полуниц/i,'harvest-strawberry'],[/кукуруз/i,'harvest-corn'],[/огур|огір/i,'harvest-cucumber'],
        [/букет|цвет(ы|ов|ок)|квіт|клумб/i,'harvest-flowers'],
        [/рыб|риб|удочк|вудк|рыбач|рибал|клюёт|клюет|клює|поплав/i,'fishing-rod'],
        [/яйц|яиц|яєць/i,'kitchen-eggs'],[/кур(иц|ы|ятник|к|и|ей|ник)|ко-ко/i,'farm-hen'],
        [/корм|миск|зерно|кормушк|годівниц/i,'life-pet-food'],
        [/полив|полит|влажн|волог|лейк/i,'garden-watering-can'],
        [/семен|семян|насін|посев|посів|посад|саженец|саджан|грядк|огород|город|урож/i,'garden-seedling'],
        [/лопат|копа|вскоп|скоп/i,'garden-spade'],
        [/топор|сокир|рубк|рубан|руби|рубай|ствол|стовбур|брёвн|бревн|колод/i,'yard-axe'],
        [/забор|калитк|паркан|хвіртк/i,'farm-fence-wood'],
        [/мусор|смітт|мешок|мішок|урн|свалк|звалищ|убор|прибиранн/i,'trash'],
        [/письм|почт|пошт|листи|листа|лист |листів|листонош/i,'life-letter'],
        [/пожар|пожеж|ог(онь|н)|вог(онь|н)|огнетуш|копот|кіптяв|искр|іскр|дым|дим/i,'outdoors-fire'],
        [/поспи|спать|спати|(^|[^а-яёіїєґ])сон|устал|втоми|утоми|бодрост|бадьор/i,'furnishings-bed'],
        [/врач|лікар|больниц|скорая|скорую|швидк(а|у) |лечи|лікув|приём|прийом|заболел|захвор/i,'emotions-sick'],
        [/школ|урок/i,'town-scenes-school'],
        [/район|карт[аеуы]/i,'kid-map'],
        [/друз|(^|[^а-яёіїєґ])друг(а|у|ом|и|ові)?([^а-яёіїєґ]|$)/i,'kid-friends'],
        [/(^|[^а-яёіїєґ])ед(а|у|ы)([^а-яёіїєґ]|$)|їж|вкусно|смачн|сытост|ситіст|блюд|страв|пожар(ить|ь)|плит|готовить|готувати|приготов|приготу/i,'kitchen-meal'],
        [/рюкзак/i,'menu-bag'],
        [/обои|шпалер|стен|стін/i,'outdoors-wall'],
        [/комнат|кімнат|фундамент|дом|дім|будин|ступеньк|сходин|лестниц|підлог|пол\b|пола\b/i,'kid-home'],
        [/участ|ділянк|земл|продаётся|продається|табличк/i,'utility-location'],
        [/лавк|крамниц|выручк|виторг|рын(ок|ке)|рин(ок|ку)|продаж|прода/i,'town-market'],
        [/копилк|скарбничк/i,'town-coins'],
        [/мечт|мрі|желани|бажанн/i,'emotions-love'],
        [/уров(ень|ня)|рів(ень|ня)|навык|навичк|окрепл|зміцн/i,'star'],
        [/шарик|кульк|малыш|малюк|нашёлся|нашелся|знайшовся/i,'town-gift'],
        [/монет|₵/i,'coin']
    ];
    const BAD=/пришлось слезть|довелося злізти|хотя бы \d|хоча б \d|вернись на свой|повернися на свою|свободный сухой|вільна суха|не хватает|бракує|недостаточно|недостатньо|нельзя|не можна|не получилось|не вийшло|не удалось|не вдалося|не сохранил|не сохранен|не збереж|не поставить|не поставити|здесь не |тут не |негде|ніде|не плавают|ещё не твоя|еще не твоя|ще не твоя|на чужой|на чужій|не включился|не ввімкнувся|ядовит|отруйн|(^|[^а-яёіїєґ])ой!/i;
    const GOOD=/готово|готов[аоы]?[.!]|готовий[.!]|куплен|полито|сбылась|здійснилася|исполнено|виконано|доставлен|твой!|твоя!|твій!|нашёлся|знайшовся|получилось|вийшло!|\+\s*₵|\+₵|убрано|прибрано|собрано|зібрано|поднято|піднято|оплачен|сыт|сит/i;
    const TAP=/коснись|торкнися|нажми|натисни|выбери|вибери|подойди|підійди|зайди/i, SWIPE=/протяни|протягни|проведи|потяни|потягни|свайп|мазок|тяни|тягни/i, STICK=/джойстик/i;

    const clean=t=>String(t||'').replace(/[\u{1F000}-\u{1FFFF}☀-➿️]/gu,'').replace(/₵/g,' монет ').replace(/[«»]/g,'').replace(/\s+/g,' ').trim();
    function look(text){
        let art='';for(const [re,a] of PICS)if(re.test(text)){art=a;break;}
        const bad=BAD.test(text),good=!bad&&GOOD.test(text);
        if(bad&&/не хватает|недостаточно/i.test(text)&&/₵|монет/i.test(text))art='coin';
        const move=STICK.test(text)?'stick':SWIPE.test(text)?'swipe':TAP.test(text)?'tap':'';
        if(!art)art=bad?'cancel':good?'confirm':move?'':'emotions-idea';
        return {art,bad,good,move};
    }
    function dress(el,text){
        const {art,bad,good,move}=look(text);
        el.classList.add('kh');
        if(art)el.setAttribute('data-art',art);else el.removeAttribute('data-art');
        el.classList.toggle('kh-bad',bad);el.classList.toggle('kh-good',good);
        el.dataset.move=move;
    }

    // ---------- голос ----------
    // Озвучки голосом в игре нет (19.12 пользователь попросил убрать её совсем).
    // speak оставлен пустым, чтобы другие файлы могли его звать и ничего не ломалось.
    const voiceOn=false;
    function speak(){}
    try{globalThis.speechSynthesis?.cancel();}catch{}

    // ---------- следим за подсказкой и всплывашкой ----------
    // In-memory, per page. Keep the last few hints after they leave the HUD.
    const recent=[];
    function remember(t){
        if(recent.includes(t))recent.splice(recent.indexOf(t),1);
        recent.unshift(t);
        if(recent.length>4)recent.pop();
    }
    function guide(){
        const menu=document.getElementById('life-menu'),open=document.getElementById('menu-help');
        if(!open||!globalThis.WalkPanels)return;
        const dialog=document.createElement('dialog');
        dialog.id='help-book';dialog.setAttribute('aria-labelledby','help-title');
        dialog.innerHTML='<header><h2 id="help-title">Подсказки</h2><button type="button" aria-label="Закрыть подсказки" autofocus>×</button></header><div class="help-topics"></div><div class="help-history"></div>';
        document.body.append(dialog);
        const header=dialog.querySelector('header'),topics=dialog.querySelector('.help-topics'),history=dialog.querySelector('.help-history');
        const steps=[
            ['joystick','Как идти','Потяни джойстик слева в нужную сторону. Отпусти, чтобы остановиться.'],
            ['camera','Как оглядеться','Веди пальцем по правой части экрана. Дальность камеры можно менять в настройках.'],
            ['chat','Как поговорить','Нажми на жителя рядом. Выбери «Пошутить» или «Подбодрить». Если рядом никого нет, открой меню и нажми «Позвать к себе».'],
            ['bag','Как поесть','Нажми на портрет героя. Открой рюкзак и выбери еду.'],
            ['seeds','Как вырастить урожай','Открой «Предметы» и выбери «Сад». Вскопай грядку, посей семена и полей.'],
            ['house','Как построить дом','В «Предметах» открой «Стройку». Выбери комнату и отметь место на своей земле.'],
            ['tackle','Как поймать рыбу','Подойди к реке. На рыбалке коснись воды. Когда поплавок уйдёт под воду, нажми на крючок.'],
            ['bike','Как кататься','В «Предметах» выбери «Транспорт». Подойди к велосипеду или самокату и садись.'],
            ['paw','Как завести питомца','В меню открой «Телефон», затем «Питомцы». Выбери кошку или собаку и дай ей имя.'],
            ['coins','Как заработать','Собери ягоды или урожай. В телефоне выбери «Продажа». Нажми на продукт и проверь цену.'],
            ['map_pin','Как вернуться домой','Открой меню в правом верхнем углу и нажми «Домой».']
        ];
        function reader(text){
            const p=document.createElement('p');p.textContent=text;
            return p;
        }
        function topic([icon,label,text],i){
            const d=document.createElement('details'),title=document.createElement('summary');
            title.append(WalkPanels.picture(icon),label);
            d.append(title,reader(text));d.open=i===0;
            d.ontoggle=()=>{
                if(d.open)for(const other of topics.children)if(other!==d)other.open=false;
            };
            return d;
        }
        open.onclick=()=>{
            topics.replaceChildren(...steps.map(topic));
            history.replaceChildren();
            for(const t of recent){
                const row=document.createElement('article'),icon=document.createElement('i');
                icon.setAttribute('aria-hidden','true');dress(icon,t);row.append(icon,reader(t));history.append(row);
            }
            if(!recent.length)history.textContent='Здесь появятся последние подсказки из игры.';
            dialog.dataset.page='book';
            WalkPanels.pages(dialog,header,[['book','Как играть',[topics]],['mail','Недавние',[history]]]);
            dialog.showModal();dialog.scrollTop=0;
        };
        header.querySelector('button').onclick=()=>dialog.close();
        dialog.addEventListener('close',()=>{if(menu.open)open.focus({preventScroll:true});});
    }
    guide();
    const hint=document.getElementById('hint');
    let lastHint='';
    function onHint(){
        if(!hint)return;
        const t=(hint.textContent||'').trim();
        if(hint.hidden||!t){lastHint='';return;}
        if(t===lastHint)return;lastHint=t;
        dress(hint,t);remember(t);
        // перезапускаем анимацию пальца
        hint.classList.remove('kh-pop');void hint.offsetWidth;hint.classList.add('kh-pop');
    }
    if(hint){
        new MutationObserver(onHint).observe(hint,{attributes:true,attributeFilter:['hidden'],childList:true,characterData:true,subtree:true});
        hint.addEventListener('keydown',e=>{if(e.key==='Escape')hint.hidden=true;});
        onHint();
    }
    let toastSeen='';
    function onToast(){
        const card=document.getElementById('quest-toast');if(!card)return;
        if(!card.dataset.kh){card.dataset.kh='1';
            new MutationObserver(onToast).observe(card,{attributes:true,attributeFilter:['hidden'],childList:true,characterData:true,subtree:true});}
        const t=(card.textContent||'').trim();
        if(card.hidden||!t){toastSeen='';return;}
        if(t===toastSeen)return;toastSeen=t;
        const message=Array.from(card.children,b=>b.textContent).filter(Boolean).join('. ');
        dress(card,message);remember(message);
    }
    // «Задачи»: вместо значка-списка — картинка того, что надо сделать сейчас
    let goalSeen='';
    function onGoal(){
        const btn=document.getElementById('goals-toggle'),name=document.getElementById('goal-name');if(!btn||!name)return;
        const t=(name.textContent||'').trim();if(t===goalSeen)return;goalSeen=t;
        const {art}=look(t);
        btn.setAttribute('data-art',art&&art!=='emotions-idea'&&art!=='confirm'?art:'utility-checklist');
    }
    // В окне «Задачи»: у каждого задания — картинка того, что сделать.
    function onQuests(){
        const panel=document.getElementById('goals-panel');if(!panel||panel.hidden)return;
        for(const p of panel.querySelectorAll('.quest-now,.quest-daily li>span,.quest-chain summary>span')){
            const t=(p.textContent||'').trim();if(p.dataset.khText===t)continue;p.dataset.khText=t;
            const {art}=look(t);
            if(art&&!['emotions-idea','confirm','cancel'].includes(art)){p.setAttribute('data-art',art);p.classList.add('kh-q');}
            else{p.removeAttribute('data-art');p.classList.remove('kh-q');}
        }
    }
    const goalsPanel=document.getElementById('goals-panel');
    if(goalsPanel)new MutationObserver(onQuests).observe(goalsPanel,{attributes:true,attributeFilter:['hidden']});
    let queued=false;
    const run=()=>{queued=false;try{onToast();onGoal();onQuests();}catch(e){console.warn('kid-hints',e);}};
    new MutationObserver(()=>{if(!queued){queued=true;requestAnimationFrame(run);}}).observe(document.body,{childList:true,subtree:true,characterData:true});
    run();
    globalThis.KidHints={look,speak,get voice(){return voiceOn;}};
})();
