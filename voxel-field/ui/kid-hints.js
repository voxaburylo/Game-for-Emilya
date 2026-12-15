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
        [/трактор|прицеп/i,'kid-tractor'],
        [/мухомор|гриб|лисичк|подосинов/i,'kid-mushroom'],
        [/черник/i,'harvest-bilberry'],[/малин/i,'harvest-raspberry'],[/яблон|яблок/i,'harvest-apple'],
        [/морков/i,'harvest-carrot'],[/помидор|томат/i,'harvest-tomato'],[/капуст/i,'harvest-cabbage'],[/пшениц/i,'harvest-wheat'],
        [/тыкв/i,'harvest-pumpkin'],[/клубник/i,'harvest-strawberry'],[/кукуруз/i,'harvest-corn'],[/огур/i,'harvest-cucumber'],
        [/букет|цвет(ы|ов|ок)|клумб/i,'harvest-flowers'],
        [/рыб|удочк|рыбач|клюёт|клюет|поплав/i,'fishing-rod'],
        [/кур(иц|ы|ятник)|яйц|яиц|ко-ко/i,'kitchen-eggs'],
        [/корм|миск|зерно|кормушк/i,'life-pet-food'],
        [/полив|полит|влажн|лейк/i,'garden-watering-can'],
        [/семен|семян|посев|посад|саженец|грядк|огород|урож/i,'garden-seedling'],
        [/лопат|копа|вскоп|вскопа/i,'garden-spade'],
        [/топор|рубк|руби|ствол|брёвн|бревн/i,'yard-axe'],
        [/забор|калитк/i,'outdoors-fence'],
        [/мусор|мешок|урн|свалк|убор/i,'trash'],
        [/письм|почт/i,'life-letter'],
        [/пожар|ог(онь|н)|огнетуш|копот|искр|дым/i,'outdoors-fire'],
        [/поспи|спать|(^|[^а-яё])сон|устал|бодрост/i,'furnishings-bed'],
        [/врач|больниц|скор|лечи|приём|заболел/i,'emotions-sick'],
        [/школ|урок/i,'town-scenes-school'],
        [/район|карт[аеуы]/i,'kid-map'],
        [/друз|(^|[^а-яё])друг(а|у|ом|и)?([^а-яё]|$)/i,'kid-friends'],
        [/еда|ед(у|ы) |вкусно|сытост|блюд|пожар(ить|ь)|плит|готовить|приготов/i,'kitchen-meal'],
        [/рюкзак/i,'menu-bag'],
        [/обои|стен/i,'outdoors-wall'],
        [/комнат|фундамент|дом|ступеньк|лестниц|пол\b|пола\b/i,'kid-home'],
        [/участ|земл|продаётся|табличк/i,'utility-location'],
        [/лавк|выручк|рын(ок|ке)|продаж|прода/i,'town-market'],
        [/копилк/i,'town-coins'],
        [/мечт|желани/i,'emotions-love'],
        [/уров(ень|ня)|навык|окрепл/i,'star'],
        [/шарик|малыш|нашёлся|нашелся/i,'town-gift'],
        [/монет|₵/i,'coin'],
        [/камер/i,'utility-camera']
    ];
    const BAD=/не хватает|недостаточно|нельзя|не получилось|не удалось|не сохранил|не поставить|здесь не |негде|не плавают|ещё не твоя|еще не твоя|на чужой|не включился|ядовит|(^|[^а-яё])ой!/i;
    const GOOD=/готово|готов[аоы]?[.!]|куплен|полито|сбылась|исполнено|доставлен|твой!|твоя!|нашёлся|получилось|\+\s*₵|\+₵|убрано|собрано|поднято|оплачен|сыт/i;
    const TAP=/коснись|нажми|выбери|подойди|зайди/i, SWIPE=/протяни|проведи|потяни|свайп|мазок|тяни/i, STICK=/джойстик/i;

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
    function pickVoice(){if(!synth)return;const vs=synth.getVoices();ruVoice=vs.find(v=>/^ru/i.test(v.lang)&&/female|жен|milena|irina|svetlana|google/i.test(v.name))||vs.find(v=>/^ru/i.test(v.lang))||null;}
    if(synth){pickVoice();synth.addEventListener?.('voiceschanged',pickVoice);}
    const said=new Map();
    function speak(text,force){
        if(!synth||!ruVoice)return;
        const t=clean(text);if(!t)return;
        const now=Date.now();
        if(!force){if(!voiceOn)return;if(now-(said.get(t)||0)<60000)return;}
        said.set(t,now);
        try{synth.cancel();const u=new SpeechSynthesisUtterance(t);u.lang='ru-RU';u.voice=ruVoice;u.rate=.95;u.pitch=1.05;synth.speak(u);}catch{}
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
    const hint=document.getElementById('hint');
    let lastHint='';
    function onHint(){
        if(!hint)return;
        const t=(hint.textContent||'').trim();
        if(hint.hidden||!t){lastHint='';return;}
        if(t===lastHint)return;lastHint=t;
        dress(hint,t);
        // перезапускаем анимацию пальца
        hint.classList.remove('kh-pop');void hint.offsetWidth;hint.classList.add('kh-pop');
        // Пока игра грузится или открыто окно (вход, выбор героя, участка) — не читаем вслух, ждём.
        if(busy()){clearTimeout(waitSpeak);const again=()=>{waitSpeak=setTimeout(()=>{if(hint.hidden||hint.textContent.trim()!==t)return;busy()?again():speak(t);},500);};again();return;}
        speak(t);
    }
    let waitSpeak=0;
    function busy(){const st=document.getElementById('status');return (st&&!st.hidden&&getComputedStyle(st).display!=='none')||document.body.classList.contains('home-picking')||!!document.querySelector('dialog[open]');}
    if(hint){
        new MutationObserver(onHint).observe(hint,{attributes:true,attributeFilter:['hidden'],childList:true,characterData:true,subtree:true});
        hint.addEventListener('click',()=>speak(hint.textContent,true));
        hint.title='Нажми — прочитаю вслух';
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
        dress(card,t);speak((card.firstChild?.textContent||'')+'. '+(card.lastChild?.textContent||''));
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
