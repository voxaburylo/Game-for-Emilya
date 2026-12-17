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
        [/джойстик/i,'joystick'],[/оглядеться|роззирн|камер/i,'utility-camera'],
        [/трактор|прицеп|причіп|причеп/i,'kid-tractor'],
        [/мухомор|гриб|лисичк|подосинов|підосич/i,'kid-mushroom'],
        [/черник|чорниц/i,'harvest-bilberry'],[/малин/i,'harvest-raspberry'],[/яблон|яблок|яблун|яблук/i,'harvest-apple'],
        [/морков|моркв/i,'harvest-carrot'],[/помидор|помідор|томат/i,'harvest-tomato'],[/капуст/i,'harvest-cabbage'],[/пшениц/i,'harvest-wheat'],
        [/тыкв|гарбуз/i,'harvest-pumpkin'],[/клубник|полуниц/i,'harvest-strawberry'],[/кукуруз/i,'harvest-corn'],[/огур|огір/i,'harvest-cucumber'],
        [/букет|цвет(ы|ов|ок)|квіт|клумб/i,'harvest-flowers'],
        [/рыб|риб|удочк|вудк|рыбач|рибал|клюёт|клюет|клює|поплав/i,'fishing-rod'],
        [/кур(иц|ы|ятник|к|и|ей|ник)|яйц|яиц|яєць|ко-ко/i,'kitchen-eggs'],
        [/корм|миск|зерно|кормушк|годівниц/i,'life-pet-food'],
        [/полив|полит|влажн|волог|лейк/i,'garden-watering-can'],
        [/семен|семян|насін|посев|посів|посад|саженец|саджан|грядк|огород|город|урож/i,'garden-seedling'],
        [/лопат|копа|вскоп|скоп/i,'garden-spade'],
        [/топор|сокир|рубк|рубан|руби|рубай|ствол|стовбур|брёвн|бревн|колод/i,'yard-axe'],
        [/забор|калитк|паркан|хвіртк/i,'outdoors-fence'],
        [/мусор|смітт|мешок|мішок|урн|свалк|звалищ|убор|прибиранн/i,'trash'],
        [/письм|почт|пошт|листи|листа|лист |листів|листонош/i,'life-letter'],
        [/пожар|пожеж|ог(онь|н)|вог(онь|н)|огнетуш|копот|кіптяв|искр|іскр|дым|дим/i,'outdoors-fire'],
        [/поспи|спать|спати|(^|[^а-яёіїєґ])сон|устал|втоми|утоми|бодрост|бадьор/i,'furnishings-bed'],
        [/врач|лікар|больниц|скорая|скорую|швидк(а|у) |лечи|лікув|приём|прийом|заболел|захвор/i,'emotions-sick'],
        [/школ|урок/i,'town-scenes-school'],
        [/район|карт[аеуы]/i,'kid-map'],
        [/друз|(^|[^а-яёіїєґ])друг(а|у|ом|и|ові)?([^а-яёіїєґ]|$)/i,'kid-friends'],
        [/еда|ед(у|ы) |їж|вкусно|смачн|сытост|ситіст|блюд|страв|пожар(ить|ь)|плит|готовить|готувати|приготов|приготу/i,'kitchen-meal'],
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
    const BAD=/не хватает|бракує|недостаточно|недостатньо|нельзя|не можна|не получилось|не вийшло|не удалось|не вдалося|не сохранил|не збереж|не поставить|не поставити|здесь не |тут не |негде|ніде|не плавают|ещё не твоя|еще не твоя|ще не твоя|на чужой|на чужій|не включился|не ввімкнувся|ядовит|отруйн|(^|[^а-яёіїєґ])ой!/i;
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
    const VOICE_KEY='riverside.kid.voice';
    let voiceOn=true;try{voiceOn=localStorage.getItem(VOICE_KEY)!=='0';}catch{}
    const synth=globalThis.speechSynthesis;
    let ruVoice=null;
    function pickVoice(){if(!synth)return;const vs=synth.getVoices();ruVoice=vs.find(v=>/^uk/i.test(v.lang)&&/female|lesya|polina|google|natural/i.test(v.name))||vs.find(v=>/^uk/i.test(v.lang))||vs.find(v=>/^ru/i.test(v.lang)&&/female|жен|milena|irina|svetlana|google/i.test(v.name))||vs.find(v=>/^ru/i.test(v.lang))||null;}
    if(synth){pickVoice();synth.addEventListener?.('voiceschanged',pickVoice);}
    const said=new Map();
    function speak(text,force){
        if(!synth||!ruVoice)return;
        const t=clean(globalThis.ukTr?ukTr(String(text||'')):text);if(!t)return;
        const now=Date.now();
        if(!force){if(!voiceOn)return;if(now-(said.get(t)||0)<60000)return;}
        said.set(t,now);
        try{synth.cancel();const u=new SpeechSynthesisUtterance(t);u.voice=ruVoice;u.lang=ruVoice.lang||'uk-UA';u.rate=.95;u.pitch=1.05;synth.speak(u);}catch{}
    }
    function voiceTile(){
        const card=document.querySelector('#life-menu>.life-card');if(!card||document.getElementById('kid-voice'))return;
        const b=document.createElement('button');b.type='button';b.id='kid-voice';
        const paint=()=>{b.textContent='Голос';b.setAttribute('data-art',voiceOn?'emotions-chat':'command-mute');b.setAttribute('aria-pressed',String(voiceOn));
            b.title=voiceOn?'Подсказки читаются вслух. Нажми, чтобы выключить':'Подсказки не читаются вслух. Нажми, чтобы включить';b.setAttribute('aria-label',b.title);};
        b.onclick=()=>{voiceOn=!voiceOn;try{localStorage.setItem(VOICE_KEY,voiceOn?'1':'0');}catch{}paint();if(voiceOn)speak('Буду читать подсказки вслух',true);else synth?.cancel();};
        paint();
        const sound=document.getElementById('life-sound');
        sound&&sound.parentElement===card?sound.after(b):card.append(b);
        if(!synth||!ruVoice)b.hidden=!synth; // голоса может не быть — тогда плитка всё равно есть, но молчит
    }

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
            ['chat','Как поговорить','Нажми на жителя рядом. Выбери «Пошутить» или «Подбодрить». Если рядом никого нет, открой меню и нажми «Позвать в гости».'],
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
            if(synth&&ruVoice){
                const listen=document.createElement('button');listen.type='button';listen.className='listen';
                listen.textContent='Послушать';listen.onclick=()=>speak(text,true);p.append(listen);
            }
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
        // Пока игра грузится или открыто окно (вход, выбор героя, участка) — не читаем вслух, ждём.
        if(busy()){clearTimeout(waitSpeak);const again=()=>{waitSpeak=setTimeout(()=>{if(hint.hidden||hint.textContent.trim()!==t)return;busy()?again():speak(t);},500);};again();return;}
        speak(t);
    }
    let waitSpeak=0;
    function busy(){if(globalThis.hintObscured)return globalThis.hintObscured();const st=document.getElementById('status');return (st&&!st.hidden&&getComputedStyle(st).display!=='none')||document.body.classList.contains('home-picking')||!!document.querySelector('dialog[open]');}
    if(hint){
        new MutationObserver(onHint).observe(hint,{attributes:true,attributeFilter:['hidden'],childList:true,characterData:true,subtree:true});
        hint.addEventListener('click',()=>speak(hint.textContent,true));
        hint.tabIndex=0;
        hint.addEventListener('keydown',e=>{
            if(e.key==='Enter'||e.key===' '){e.preventDefault();speak(hint.textContent,true);}
            if(e.key==='Escape')hint.hidden=true;
        });
        hint.title='Нажми, чтобы послушать';
        onHint();
    }
    let toastSeen='';
    function onToast(){
        const card=document.getElementById('quest-toast');if(!card)return;
        if(!card.dataset.kh){card.dataset.kh='1';card.addEventListener('click',()=>speak(card.textContent,true));
            new MutationObserver(onToast).observe(card,{attributes:true,attributeFilter:['hidden'],childList:true,characterData:true,subtree:true});}
        const t=(card.textContent||'').trim();
        if(card.hidden||!t){toastSeen='';return;}
        if(t===toastSeen)return;toastSeen=t;
        const message=Array.from(card.children,b=>b.textContent).filter(Boolean).join('. ');
        dress(card,message);remember(message);speak(message);
    }
    // «Задачи»: вместо значка-списка — картинка того, что надо сделать сейчас
    let goalSeen='';
    function onGoal(){
        const btn=document.getElementById('goals-toggle'),name=document.getElementById('goal-name');if(!btn||!name)return;
        const t=(name.textContent||'').trim();if(t===goalSeen)return;goalSeen=t;
        const {art}=look(t);
        btn.setAttribute('data-art',art&&art!=='emotions-idea'&&art!=='confirm'?art:'utility-checklist');
    }
    // В окне «Задачи»: у каждого задания — картинка того, что сделать; нажми на задание — прочитаю вслух.
    function onQuests(){
        const panel=document.getElementById('goals-panel');if(!panel||panel.hidden)return;
        for(const p of panel.querySelectorAll('.quest-now,.quest-daily li>span,.quest-chain summary>span')){
            const t=(p.textContent||'').trim();if(p.dataset.khText===t)continue;p.dataset.khText=t;
            const {art}=look(t);
            if(art&&!['emotions-idea','confirm','cancel'].includes(art)){p.setAttribute('data-art',art);p.classList.add('kh-q');}
            else{p.removeAttribute('data-art');p.classList.remove('kh-q');}
            if(!p.dataset.khSay){p.dataset.khSay='1';p.addEventListener('click',e=>{speak(p.textContent,true);});}
        }
    }
    const goalsPanel=document.getElementById('goals-panel');
    if(goalsPanel)new MutationObserver(onQuests).observe(goalsPanel,{attributes:true,attributeFilter:['hidden']});
    let queued=false;
    const run=()=>{queued=false;try{voiceTile();onToast();onGoal();onQuests();}catch(e){console.warn('kid-hints',e);}};
    new MutationObserver(()=>{if(!queued){queued=true;requestAnimationFrame(run);}}).observe(document.body,{childList:true,subtree:true,characterData:true});
    run();
    globalThis.KidHints={look,speak,get voice(){return voiceOn;}};
})();
