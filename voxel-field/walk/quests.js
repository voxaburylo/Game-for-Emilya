'use strict';
// Задания: сюжетная цепочка «Новый житель» и три ежедневных задания с сундуком.
// Файл только наблюдает за игрой (монеты, урожай, улов, стройка, мебель, район)
// и не вмешивается в её правила. Свои данные хранит отдельно от сохранения участка.
const questStorage='riverside.walk.quests.v1';
const questBedIds=['GothicBed_01','old_bed_frame','vintage_day_bed'];

// Каждый шаг смотрит на счётчик и считает, сколько прибавилось с начала шага.
// gift — подарок сверх монет и опыта; open — кнопка-подсказка «куда нажать».
const storySteps=[
    {id:'spade',title:'Купи лопату',hint:'Предметы → Инструменты → Лопата.',count:'spadeOwned',need:1,coins:10,xp:10,open:'tools'},
    {id:'dig',title:'Вскопай грядку',hint:'Коснись земли рядом с домом и выбери «Вскопать».',count:'dug',need:1,coins:10,xp:10},
    {id:'carrot',title:'Посади морковь',hint:'Коснись вскопанной грядки и выбери «Морковь».',count:'carrotSown',need:1,coins:12,xp:10},
    {id:'harvest',title:'Собери урожай',hint:'Подожди, пока вырастет, и коснись значка над грядкой.',count:'picked',need:1,coins:15,xp:15,gift:'rod'},
    {id:'fish',title:'Поймай 3 рыбы',hint:'Подойди к реке и коснись воды, чтобы забросить удочку.',count:'caught',need:3,coins:15,xp:15},
    {id:'soup',title:'Приготовь уху',hint:'Рюкзак → Улов → рыба → «Приготовить».',count:'cooked',need:1,coins:15,xp:15,open:'bag'},
    {id:'eat',title:'Поешь',hint:'Рюкзак → Готовые блюда → «Съесть». Сытость вырастет.',count:'ate',need:1,coins:10,xp:10,open:'bag'},
    {id:'sell',title:'Продай что-нибудь через телефон',hint:'Меню → Телефон. Выбери овощ или рыбу.',count:'sold',need:1,coins:10,xp:10,open:'phone'},
    {id:'job',title:'Выполни подработку в саду',hint:'Ниже в этом окне: «Взять заказ», вскопай 3 клетки и получи оплату.',count:'jobs',need:1,coins:15,xp:20},
    {id:'foundation',title:'Заложи фундамент комнаты',hint:'Предметы → Стройка → Фундамент. Нужно 4 клетки.',count:'foundation',need:4,coins:20,xp:20,open:'building'},
    {id:'walls',title:'Построй стены комнаты',hint:'Предметы → Стройка → Стены. Поставь 4 стены вокруг фундамента.',count:'walls',need:4,coins:25,xp:25,open:'building'},
    {id:'bed',title:'Поставь кровать',hint:'Предметы → Мебель → Спальня → любая кровать.',count:'bedsPlaced',need:1,coins:15,xp:15,open:'building'},
    {id:'sleep',title:'Поспи в кровати',hint:'Нажми «Лечь спать» здесь, когда кровать стоит дома.',count:'slept',need:1,coins:15,xp:20,sleep:true},
    {id:'crops',title:'Собери 5 урожаев',hint:'Посади несколько грядок сразу — так быстрее.',count:'picked',need:5,coins:25,xp:25},
    {id:'travel',title:'Сходи в соседний район',hint:'Нажми на название района сверху и выбери другой район.',count:'travels',need:1,coins:20,xp:20,open:'map'},
    {id:'home',title:'Вернись домой',hint:'Меню → «Домой» или снова карта районов.',count:'atHome',need:1,coins:40,xp:40,open:'home'}
];

// Ежедневные: каждый день три разных из этого списка. need зависит от дня.
const dailyPool=[
    {id:'sellVeg',title:n=>'Продай '+n+' '+questWord(n,'овощ','овоща','овощей'),count:'soldVeg',needs:[5,8,10]},
    {id:'pick',title:n=>'Собери '+n+' '+questWord(n,'урожай','урожая','урожаев'),count:'picked',needs:[4,6,8]},
    {id:'fish',title:n=>'Поймай '+n+' '+questWord(n,'рыбу','рыбы','рыб'),count:'caught',needs:[2,3,5]},
    {id:'cook',title:n=>'Приготовь '+n+' '+questWord(n,'блюдо','блюда','блюд'),count:'cooked',needs:[2,3]},
    {id:'dig',title:n=>'Вскопай '+n+' '+questWord(n,'клетку','клетки','клеток'),count:'dug',needs:[4,6,8]},
    {id:'sow',title:n=>'Посади '+n+' '+questWord(n,'растение','растения','растений'),count:'sown',needs:[4,6,8]},
    {id:'job',title:()=>'Выполни подработку в саду',count:'jobs',needs:[1]},
    {id:'travel',title:n=>n>1?'Побывай в '+n+' других районах':'Сходи в другой район',count:'travels',needs:[1,2]},
    {id:'sellFish',title:n=>'Продай '+n+' '+questWord(n,'рыбу','рыбы','рыб'),count:'soldFish',needs:[2,3]}
];
function questWord(n,one,few,many){
    const a=n%10,b=n%100;
    return a===1&&b!==11?one:a>=2&&a<=4&&(b<12||b>14)?few:many;
}
function questDay(date=new Date()){
    return date.getFullYear()+'-'+String(date.getMonth()+1).padStart(2,'0')+'-'+String(date.getDate()).padStart(2,'0');
}
function questDaysBetween(a,b){return Math.round((new Date(b+'T12:00')-new Date(a+'T12:00'))/864e5);}
// Одинаковый «случайный» выбор на весь день, даже если перезагрузить страницу.
function questRandom(seed){
    let h=2166136261;for(const c of seed)h=Math.imul(h^c.charCodeAt(0),16777619);
    return ()=>{h=Math.imul(h^h>>>15,2246822507);h=Math.imul(h^h>>>13,3266489909);return ((h^=h>>>16)>>>0)/4294967296;};
}

function createQuests(earth,{showPage=()=>{},openBag=null}={}){
    const family=earth.family,find=id=>document.getElementById(id);
    let state;
    try{state=JSON.parse(localStorage.getItem(questStorage)||'null');}catch{state=null;}
    if(!state||typeof state!=='object')state={};
    state.counts={caught:0,cooked:0,ate:0,sold:0,soldVeg:0,soldFish:0,jobs:0,travels:0,slept:0,...state.counts};
    state.story={step:0,base:null,...state.story};
    state.visited=Array.isArray(state.visited)?state.visited:[];
    state.streak={day:null,days:0,...state.streak};
    function save(){try{localStorage.setItem(questStorage,JSON.stringify(state));}catch{}}

    function furnitureList(){
        try{return JSON.parse(localStorage.getItem('riverside.walk.furniture.v1')||'[]');}catch{return [];}
    }
    let district='';
    function readDistrict(){return (find('district-chip')?.textContent||'').replace('📍','').trim();}
    // Текущее значение каждого счётчика. Часть берётся прямо из игры, часть
    // (продажи, готовка, поездки) мы досчитываем сами по изменениям.
    function counter(name){
        switch(name){
        case 'spadeOwned':return family.tools.spade?1:0;
        case 'dug':return family.dug;
        case 'sown':return family.sown;
        case 'picked':return family.picked;
        case 'carrotSown':return [...earth.beds.values()].some(b=>b.crop==='carrot')||family.harvest.carrot>0?1:0;
        case 'foundation':{let n=0;for(const c of earth.landscape.values())if(c?.type==='foundation')n++;return n;}
        case 'walls':return earth.walls.size;
        case 'bedsPlaced':return furnitureList().filter(f=>questBedIds.includes(f.id)).length;
        case 'atHome':return state.story.home&&district===state.story.home?1:0;
        default:return state.counts[name]||0;
        }
    }
    // Шаги «есть/нет» (лопата, морковь, дома) засчитываются сразу, остальные — прибавкой.
    const presence=new Set(['spadeOwned','carrotSown','atHome']);
    function progress(count,base,need){
        const now=counter(count);
        return Math.min(need,presence.has(count)?now:Math.max(0,now-(base??now)));
    }

    // Снимок игры, чтобы понять, что произошло между двумя проверками.
    function snapshot(){
        const sum=o=>Object.values(o).reduce((s,n)=>s+n,0);
        let caught=0;for(const id of Object.keys(fishStock))caught+=earth.quantity(id)+family.fishUsed[id];
        return {coins:family.coins,harvest:sum(family.harvest),cooked:sum(family.cooked),fishUsed:sum(family.fishUsed),caught,work:family.workStart};
    }
    let last=null,lastRevision=-1,ignoreCoins=0;
    function observe(){
        const now=snapshot();
        if(last){
            const c=state.counts,earned=now.coins-last.coins-ignoreCoins>0;
            const dCooked=now.cooked-last.cooked,dFish=now.fishUsed-last.fishUsed,dVeg=now.harvest-last.harvest;
            if(now.caught>last.caught)c.caught+=now.caught-last.caught;
            if(dCooked>0)c.cooked+=dCooked;
            if(dVeg<0&&earned){c.soldVeg-=dVeg;c.sold-=dVeg;}
            if(dFish>0&&dCooked===0){if(earned){c.soldFish+=dFish;c.sold+=dFish;}else c.ate+=dFish;}
            if(dCooked<0){if(earned)c.sold-=dCooked;else c.ate-=dCooked;}
            if(last.work!==null&&now.work===null&&earned)c.jobs++;
        }
        ignoreCoins=0;last=now;
    }

    function give(coins,xp,gift){
        family.coins+=coins;family.xp+=xp;ignoreCoins+=coins;
        let note='+₵ '+coins+' · +'+xp+' опыта';
        if(gift==='rod'){
            if(!family.tools.rod){family.tools.rod=true;note+=' · подарок: удочка!';}
            else {family.coins+=16;ignoreCoins+=16;note+=' · подарок: ₵ 16';}
        }
        earth.touch();
        return note;
    }

    // ---------- Сюжетная цепочка ----------
    function storyStep(){return storySteps[state.story.step]||null;}
    function startStep(){
        const step=storyStep();if(!step)return;
        state.story.base=counter(step.count);
        if(step.id==='travel')state.story.home=district||state.story.home||'';
        save();
    }
    if(state.story.base===null)startStep();
    function checkStory(){
        const step=storyStep();
        if(!step||progress(step.count,state.story.base,step.need)<step.need)return;
        const note=give(step.coins,step.xp,step.gift);
        state.story.step++;startStep();
        celebrate(storyStep()?'Шаг выполнен: '+step.title:'Цепочка «Новый житель» пройдена!',note);
    }

    // ---------- Ежедневные ----------
    function rollDay(){
        const today=questDay();
        if(state.daily?.day===today)return;
        const random=questRandom('daily:'+today);
        // Без удочки не даём заданий про рыбу и готовку.
        const fishy=new Set(['fish','cook','sellFish']);
        const pool=dailyPool.filter(t=>family.tools.rod||!fishy.has(t.id));
        const tasks=[];
        while(tasks.length<3&&pool.length){
            const t=pool.splice(Math.floor(random()*pool.length),1)[0];
            if(tasks.some(x=>x.count===t.count))continue;
            const need=t.needs[Math.floor(random()*t.needs.length)];
            tasks.push({id:t.id,need,base:counter(t.count)});
        }
        // Серия: сколько дней подряд игрок заходил. Пропуск дня — серия с начала.
        const gap=state.streak.day?questDaysBetween(state.streak.day,today):null;
        state.streak.days=gap===1?state.streak.days+1:gap===0?state.streak.days:1;
        state.streak.day=today;
        state.daily={day:today,tasks,opened:false};save();
    }
    function chestReward(){
        const d=Math.min(state.streak.days,7);
        return {coins:30+10*(d-1),xp:20+5*(d-1)};
    }
    function dailyDone(t){const spec=dailyPool.find(p=>p.id===t.id);return progress(spec.count,t.base,t.need)>=t.need;}
    function openChest(){
        if(state.daily.opened||!state.daily.tasks.every(dailyDone))return;
        const r=chestReward();state.daily.opened=true;save();
        celebrate('Сундук открыт!',give(r.coins,r.xp)+(state.streak.days>1?' · серия '+state.streak.days+' '+questWord(state.streak.days,'день','дня','дней'):''),true);
        render(true);
    }

    // ---------- Экран ----------
    const style=document.createElement('style');
    style.textContent=`
#goals-panel{max-height:min(78vh,640px);overflow:auto}
#goals-panel #goals-list,#goals-panel #first-tool{display:none!important}
.quest-box{margin:0 0 12px;padding:10px 12px;border:1px solid #d6dccd;border-radius:12px;background:#f3f5ec}
.quest-box h3{margin:0 0 6px;font-size:15px;display:flex;justify-content:space-between;gap:8px;align-items:baseline}
.quest-box h3 small{font-weight:400;color:#65745f;font-size:12px}
.quest-now{font-weight:600;margin:2px 0}
.quest-hint{margin:2px 0 6px;color:#526455;font-size:13px;line-height:1.3}
.quest-reward{font-size:12px;color:#7a5a1d}
.quest-bar{display:block;width:100%;height:8px;accent-color:#4f8a43}
.quest-box button{margin-top:8px;padding:7px 12px;border-radius:10px;border:1px solid #52745a;background:#dae7d6;color:#293e31;font:inherit;cursor:pointer}
.quest-daily{list-style:none;margin:0;padding:0;display:grid;gap:7px}
.quest-daily li{display:grid;grid-template-columns:22px 1fr auto;gap:6px;align-items:center;font-size:14px}
.quest-daily li.done{color:#4f8a43}.quest-daily li.done span{text-decoration:line-through}
.quest-chest{display:flex;gap:10px;align-items:center;margin-top:10px}
.quest-chest i{font-style:normal;font-size:30px;line-height:1}
.quest-chest.ready i{animation:quest-wiggle 1.2s ease-in-out infinite}
.quest-chest p{margin:0;font-size:13px;color:#526455}
#quest-toast{position:fixed;left:50%;top:calc(max(10px,env(safe-area-inset-top)) + 92px);transform:translateX(-50%);z-index:30;
 background:#fff8e0;border:1px solid #d9b65c;border-radius:14px;padding:10px 16px;box-shadow:0 6px 20px #18322240;
 color:#3b2f12;text-align:center;max-width:min(90vw,380px);pointer-events:none}
#quest-toast b{display:block;font-size:15px}#quest-toast span{font-size:13px}
#quest-night{position:fixed;inset:0;z-index:40;background:#0d1730;color:#e8ecff;display:grid;place-items:center;font-size:22px;opacity:0;transition:opacity .9s}
#quest-night.on{opacity:.94}
@keyframes quest-wiggle{0%,100%{transform:none}20%{transform:rotate(-9deg)}40%{transform:rotate(8deg)}60%{transform:rotate(-4deg)}}
@keyframes quest-pop{from{opacity:0;transform:translate(-50%,-8px) scale(.94)}to{opacity:1;transform:translate(-50%,0)}}
`;
    document.head.append(style);
    const panel=find('goals-panel'),heading=panel?.querySelector('h2');
    const storyBox=document.createElement('section'),dailyBox=document.createElement('section');
    storyBox.className=dailyBox.className='quest-box';
    heading?.after(storyBox,dailyBox);

    let toastTimer=0;
    function celebrate(title,detail,big=false){
        let toast=find('quest-toast');
        if(!toast){toast=document.createElement('div');toast.id='quest-toast';toast.setAttribute('role','status');document.body.append(toast);}
        toast.replaceChildren(Object.assign(document.createElement('b'),{textContent:(big?'🎁 ':'⭐ ')+title}),Object.assign(document.createElement('span'),{textContent:detail}));
        toast.hidden=false;toast.style.animation='none';void toast.offsetWidth;toast.style.animation='quest-pop .25s ease-out';
        clearTimeout(toastTimer);toastTimer=setTimeout(()=>{toast.hidden=true;},big?4200:3200);
    }
    function sleep(){
        if(!furnitureList().some(f=>questBedIds.includes(f.id))){celebrate('Сначала поставь кровать','Предметы → Мебель → Спальня');return;}
        const night=document.createElement('div');night.id='quest-night';night.textContent='Спокойной ночи… 💤';document.body.append(night);
        requestAnimationFrame(()=>night.classList.add('on'));
        setTimeout(()=>{night.textContent='Доброе утро! ☀️';},1700);
        setTimeout(()=>{night.classList.remove('on');setTimeout(()=>night.remove(),900);state.counts.slept++;save();lastKey='';},2800);
    }
    function openHelp(kind){
        if(panel)panel.hidden=true;
        if(kind==='map'){find('district-chip')?.click();return;}
        if(kind==='home'){find('center')?.click();return;}
        if(kind==='phone'){find('open-phone')?.click();return;}
        if(kind==='bag'){if(openBag)openBag();else find('hero-toggle')?.click();return;}
        showPage(kind==='building'?'building':kind);
    }
    const helpLabels={tools:'Открыть инструменты',bag:'Открыть рюкзак',phone:'Открыть телефон',building:'Открыть стройку',map:'Открыть карту районов',home:'Домой'};
    function el(tag,props={},...kids){const e=Object.assign(document.createElement(tag),props);e.append(...kids);return e;}

    let lastKey='',goalLabel='';
    // Старая подсказка задач тоже пишет в эту строку — возвращаем наш текст сразу.
    if(find('goal-name'))new MutationObserver(()=>{const n=find('goal-name');if(goalLabel&&n.textContent!==goalLabel)n.textContent=goalLabel;})
        .observe(find('goal-name'),{childList:true,characterData:true,subtree:true});
    function render(force=false){
        const step=storyStep();
        const daily=state.daily.tasks.map(t=>{const spec=dailyPool.find(p=>p.id===t.id);return {t,spec,have:progress(spec.count,t.base,t.need)};});
        const allDone=daily.every(d=>d.have>=d.t.need);
        const key=JSON.stringify([state.story.step,step&&progress(step.count,state.story.base,step.need),daily.map(d=>d.have),state.daily.opened,state.streak.days]);
        const name=find('goal-name');
        const label=step?step.title+(step.need>1?' · '+progress(step.count,state.story.base,step.need)+'/'+step.need:''):
            state.daily.opened?'Сундук дня открыт ✓':allDone?'Открой сундук дня 🎁':'Задания дня · '+daily.filter(d=>d.have>=d.t.need).length+'/3';
        goalLabel=label;if(name&&name.textContent!==label)name.textContent=label;
        if(!force&&key===lastKey)return;
        lastKey=key;

        if(step){
            const have=progress(step.count,state.story.base,step.need);
            const kids=[
                el('h3',{},'Новый житель',el('small',{textContent:'шаг '+(state.story.step+1)+' из '+storySteps.length})),
                el('p',{className:'quest-now',textContent:step.title+(step.need>1?' · '+have+'/'+step.need:'')}),
                el('p',{className:'quest-hint',textContent:step.hint}),
                el('progress',{className:'quest-bar',max:step.need,value:have}),
                el('p',{className:'quest-reward',textContent:'Награда: ₵ '+step.coins+' · '+step.xp+' опыта'+(step.gift==='rod'?' · подарок 🎁':'')})
            ];
            if(step.sleep)kids.push(el('button',{type:'button',textContent:'🛏 Лечь спать',onclick:sleep}));
            else if(step.open)kids.push(el('button',{type:'button',textContent:helpLabels[step.open],onclick:()=>openHelp(step.open)}));
            storyBox.replaceChildren(...kids);
        }else storyBox.replaceChildren(el('h3',{},'Новый житель',el('small',{textContent:'пройдено ✓'})),
            el('p',{className:'quest-hint',textContent:'Ты освоился в районе! Теперь каждый день тебя ждут новые задания.'}));

        const list=el('ul',{className:'quest-daily'});
        for(const d of daily){
            const done=d.have>=d.t.need;
            list.append(el('li',{className:done?'done':''},done?'✅':'⬜',el('span',{textContent:d.spec.title(d.t.need)}),el('small',{textContent:Math.min(d.have,d.t.need)+'/'+d.t.need})));
        }
        const r=chestReward(),chest=el('div',{className:'quest-chest'+(allDone&&!state.daily.opened?' ready':'')});
        const streak=state.streak.days>1?' Серия: '+state.streak.days+' '+questWord(state.streak.days,'день','дня','дней')+' подряд.':'';
        chest.append(el('i',{textContent:state.daily.opened?'📭':'🎁'}),
            el('div',{},el('p',{textContent:state.daily.opened?'Сундук открыт. Новые задания — завтра утром.'+streak:
                'Сундук: ₵ '+r.coins+' · '+r.xp+' опыта.'+streak+' Заходи каждый день — награда растёт.'}),
                state.daily.opened?'':el('button',{type:'button',textContent:allDone?'Открыть сундук':'Выполни все три',disabled:!allDone,onclick:openChest})));
        dailyBox.replaceChildren(el('h3',{},'Задания дня',el('small',{textContent:'новые каждое утро'})),list,chest);
    }

    function tick(){
        rollDay();
        const d=readDistrict();
        if(d&&d!==district){
            if(district){state.counts.travels++;}
            district=d;
            if(!state.visited.includes(d))state.visited.push(d);
            save();
        }
        // Дом — район, откуда игрок отправился в путешествие.
        if(storyStep()?.id==='travel'&&!state.story.home&&district){state.story.home=district;save();}
        if(earth.revision!==lastRevision){lastRevision=earth.revision;observe();save();}
        checkStory();
        render();
    }
    rollDay();tick();
    setInterval(tick,400);
    return {get state(){return state;},tick};
}
