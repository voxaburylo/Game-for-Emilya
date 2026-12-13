'use strict';
// Характер героя: черты (выбираются при создании), настроение со смайликом,
// бодрость (сон), радость и маленькие желания с наградой.
// Файл только наблюдает за игрой (как quests.js) и правила earth.js не меняет.
// Игра детская, поэтому «плохих» эмоций нет: самое грустное — «скучает немножко».
//
// Для других частей игры:
//   Mood.traits()            — id черт героя, например ['cheerful','nature']
//   Mood.traitList           — все черты {id,name,icon,text}
//   Mood.setTraits([...])    — задать черты (до двух)
//   Mood.skillXpBonus(id)    — множитель опыта навыка (skills.js спрашивает сам)
//   window 'riverside:joy'   — событие радости, detail {kind:'social', text:'Обнимашки!'}
const moodStorage='riverside.walk.mood.v1';
const moodTraitList=[
    {id:'cheerful',name:'Весёлый',icon:'😄',text:'Почти всегда в хорошем настроении'},
    {id:'hardworking',name:'Трудолюбивый',icon:'💪',text:'Меньше устаёт от работы и радуется ей'},
    {id:'nature',name:'Любит природу',icon:'🌿',text:'Радуется ягодам, лесу и прогулкам'},
    {id:'social',name:'Общительный',icon:'🤝',text:'Радуется друзьям, гостям и поездкам'},
    {id:'fisher',name:'Рыбак в душе',icon:'🎣',text:'Очень радуется каждой рыбке'},
    {id:'cook',name:'Повар',icon:'🍳',text:'Любит готовить и вкусно поесть'},
    {id:'gardener',name:'Садовод',icon:'🌱',text:'Счастлив, когда растёт и собирается урожай'},
    {id:'sleepy',name:'Соня',icon:'😴',text:'Быстро высыпается даже от короткого сна'}
];
// Множитель опыта навыков (skills.js): небольшой, +10–15%.
const moodSkillBonus={
    cheerful:{all:1.05},hardworking:{build:1.15,wood:1.1},nature:{animals:1.15,wood:1.05},social:{social:1.15,trade:1.1},
    fisher:{fishing:1.15},cook:{cooking:1.15},gardener:{garden:1.15},sleepy:{}
};
// Желания: count — что считаем, need — сколько, needs — какой инструмент нужен, likes — каким чертам нравится чаще.
const moodWishes=[
    {id:'berries',text:'Хочу собрать чернику',icon:'🫐',count:'berries',need:5,likes:['nature']},
    {id:'fish',text:'Хочу поймать рыбку',icon:'🐟',count:'caught',need:1,needs:'rod',likes:['fisher']},
    {id:'cook',text:'Хочу приготовить что-нибудь вкусное',icon:'🍲',count:'cooked',need:1,needs:'rod',likes:['cook']},
    {id:'eat',text:'Хочу вкусно поесть',icon:'😋',count:'ate',need:1,likes:['cook']},
    {id:'harvest',text:'Хочу собрать урожай',icon:'🥕',count:'picked',need:2,needs:'spade',likes:['gardener']},
    {id:'sow',text:'Хочу что-нибудь посадить',icon:'🌱',count:'sown',need:3,needs:'spade',likes:['gardener']},
    {id:'dig',text:'Хочу поработать лопатой',icon:'🪏',count:'dug',need:4,needs:'spade',likes:['hardworking']},
    {id:'wood',text:'Хочу заготовить дрова',icon:'🪵',count:'logs',need:3,needs:'axe',likes:['hardworking','nature']},
    {id:'travel',text:'Хочу погулять в другом районе',icon:'🗺️',count:'travels',need:1,likes:['social','nature']},
    {id:'friends',text:'Хочу пообщаться с друзьями',icon:'💬',count:'social',need:1,only:'social',likes:['social']},
    {id:'nap',text:'Хочу отдохнуть',icon:'🛏️',count:'slept',need:1,tired:true,likes:['sleepy']}
];
// Сколько радости даёт событие и каким чертам — вдвое больше.
const moodJoy={
    dug:{joy:1,love:['hardworking'],tire:1},sown:{joy:1,love:['gardener'],tire:.5},picked:{joy:3,love:['gardener'],tire:.5},
    berries:{joy:2,love:['nature'],tire:.3},caught:{joy:4,love:['fisher'],tire:1},cooked:{joy:3,love:['cook']},
    ate:{joy:2,love:['cook']},logs:{joy:1,love:['hardworking','nature'],tire:2},travels:{joy:4,love:['social','nature']},
    social:{joy:6,love:['social']},level:{joy:10,love:[]},fun:{joy:5,love:['cheerful']},plants:{joy:2,love:['gardener','nature']}
};
const moodLines={
    dug:['Хорошо поработал!','Хорошо поработала!'],sown:'Пусть растёт!',picked:'Какой урожай!',berries:'Вкусная черника!',caught:'Рыбка!',
    cooked:'Ммм, как пахнет!',ate:'Вкуснятина!',logs:'Дрова будут!',travels:'Как тут красиво!',level:['Я стал лучше!','Я стала лучше!']
};

const Mood=(()=>{
    let state;
    try{state=JSON.parse(localStorage.getItem(moodStorage)||'null');}catch{state=null;}
    if(!state||typeof state!=='object')state={};
    const now=()=>Date.now();
    const valid=id=>moodTraitList.some(t=>t.id===id);
    state.traits=Array.isArray(state.traits)?state.traits.filter(valid).slice(0,2):[];
    state.energy=Number.isFinite(state.energy)?state.energy:80;state.energyAt=state.energyAt||now();
    state.joy=Number.isFinite(state.joy)?state.joy:60;state.joyAt=state.joyAt||now();
    state.counts={...state.counts};
    state.wishesDone=state.wishesDone|0;
    let needs=null;
    function save(){
        if(needs){
            state.energy=needs.data.energy;state.energyAt=now();
            state.vitals[hero]={...needs.data,joy:state.joy,joyAt:state.joyAt};
        }
        try{localStorage.setItem(moodStorage,JSON.stringify(state));}catch{}}
    const has=id=>state.traits.includes(id);

    // Бодрость расходуется во время игры, радость возвращается к спокойной середине.
    function energy(){return needs?.data.energy??state.energy;}
    function joyRest(){return has('cheerful')?60:45;}
    function joy(){
        const rest=joyRest(),drift=(now()-state.joyAt)/180000,j=state.joy;
        return Math.max(0,Math.min(100,j>rest?Math.max(rest,j-drift):Math.min(rest,j+drift)));
    }
    function setEnergy(v){needs.data.energy=Math.max(0,Math.min(needs.data.exhausted?30:100,v));}
    function setJoy(v){state.joy=Math.max(has('cheerful')?40:0,Math.min(100,v));state.joyAt=now();}

    let earth=null,hero='resident',react=()=>{};
    // Позы тела делает anim-layers.js (ветка анимаций), если он уже есть в игре.
    function emote(kind){try{if(typeof AnimLayers!=='undefined')AnimLayers.emote?.(kind);}catch{}}

    // Алёна и Лина — девочки, Марк и Илья — мальчики.
    const g=(he,she)=>hero==='resident'||hero==='lina'?she:he;
    function satiety(){return earth?earth.satiety(hero):60;}
    function mood(){
        const s=satiety(),e=energy(),j=joy();
        const {relief,water,hygiene,wet,exhausted}=needs?.data||{};
        const score=.35*s+.3*e+.35*j+(has('cheerful')?10:0);
        if(relief<15)return {icon:'🚽',label:'Срочно в туалет!',tip:'Нажми «В туалет» или выбери унитаз в ванной.',score};
        if(e<5)return {icon:'🥱',label:'Глаза закрываются',tip:'Пора в кровать, иначе усну прямо здесь.',score};
        if(wet)return {icon:'😳',label:'Мокрая одежда',tip:'Нужен душ или ванна. Там можно переодеться.',score};
        if(exhausted)return {icon:'😠',label:g('Не выспался и злюсь','Не выспалась и злюсь'),tip:'Короткого сна мало. Нужно поспать в кровати.',score};
        if(water<15)return {icon:'💧',label:'Очень хочется пить',tip:'Нажми «Попить» или выбери раковину.',score};
        if(hygiene<20)return {icon:'🧼',label:'Пора помыться',tip:'Помой руки или прими душ.',score};
        // Болезнь ведёт clinic.js (window.Wellbeing), лечит врач.
        const ill=globalThis.Wellbeing?.state;
        if(ill&&ill!=='well')return {icon:'🤒',label:g('Немного приболел','Немного приболела')+(globalThis.Wellbeing.label?': '+String(globalThis.Wellbeing.label).toLowerCase():''),tip:'Сходи к врачу, он быстро вылечит.',score};
        if(e<15)return {icon:'😴',label:'Очень хочет спать',tip:'Ляг спать или вздремни.',score};
        if(s<15)return {icon:'😋',label:g('Проголодался','Проголодалась'),tip:'Поешь что-нибудь из рюкзака.',score};
        if(score>=72)return {icon:'😄',label:g('Счастлив','Счастлива'),tip:'Желания сейчас приносят больше монет!',score,happy:true};
        if(score>=52)return {icon:'🙂',label:'Хорошее настроение',tip:favouriteTip(),score};
        if(score>=34)return {icon:'😌',label:'Спокойно',tip:e<35?g('Немного устал','Немного устала')+', отдых поможет.':s<35?'Перекуси, станет веселее.':favouriteTip(),score};
        return {icon:'🥱',label:'Скучает немножко',tip:e<s?'Отдохни, и всё наладится.':'Поешь и займись любимым делом.',score};
    }
    function favouriteTip(){
        const t={nature:'собрать чернику',fisher:'порыбачить',cook:'приготовить ужин',gardener:'посадить грядку',social:'сходить в гости',hardworking:'поработать на участке',sleepy:'вздремнуть',cheerful:'заняться чем угодно'};
        const fav=state.traits.map(id=>t[id]).filter(Boolean);
        return fav.length?'Любимое дело: '+fav.join(' или ')+'.':'Займись любимым делом.';
    }

    // ---------- Наблюдение за игрой ----------
    function snapshot(){
        const f=earth.family;let caught=0,cooked=0,meals=0;
        for(const id of Object.keys(fishStock))caught+=earth.quantity(id)+f.fishUsed[id];
        for(const n of Object.values(f.cooked))cooked+=n;
        for(const n of Object.values(f.mealTime))meals+=n;
        let fishUsed=0;for(const n of Object.values(f.fishUsed))fishUsed+=n;
        return {dug:f.dug,sown:f.sown,picked:f.picked,berries:f.harvest.bilberry||0,caught,cooked,fishUsed,meals,logs:f.logs};
    }
    let last=null,district='';
    function observe(){
        const s=snapshot();
        if(last){
            const add=(name,n)=>{if(n>0)happen(name,n);};
            add('dug',s.dug-last.dug);add('sown',s.sown-last.sown);add('picked',s.picked-last.picked);
            add('berries',s.berries-last.berries);add('caught',s.caught-last.caught);add('logs',s.logs-last.logs);
            // Готовка: приготовленных блюд стало больше, а рыбы потрачено тоже больше.
            const dCook=s.fishUsed-last.fishUsed;if(dCook>0&&s.cooked>last.cooked)add('cooked',s.cooked-last.cooked);
            if(s.meals!==last.meals)add('ate',1);
        }
        last=s;
    }
    function happen(name,n=1,text){
        const spec=moodJoy[name];
        state.counts[name]=(state.counts[name]||0)+n;
        if(spec){
            const love=spec.love.some(has),gain=Math.min(25,spec.joy*n*(love?2:1));
            setJoy(joy()+gain);
            if(spec.tire)setEnergy(energy()-spec.tire*n*(has('hardworking')?.5:1));
            if(love||gain>=6||text){bubble(love?'💖':'😊',text||[].concat(moodLines[name]||'')[hero==='resident'||hero==='lina'?1:0]||[].concat(moodLines[name]||'')[0]);react('smile');}
        }
        checkWish();save();render();
    }

    // ---------- Желания ----------
    function pickWish(){
        const f=earth.family;
        const pool=moodWishes.filter(w=>(!w.needs||f.tools[w.needs])&&(!w.only||has(w.only))&&(!w.tired||energy()<50)&&w.id!==state.lastWish);
        const weights=pool.map(w=>w.likes.some(has)?3:1);
        let r=Math.random()*weights.reduce((a,b)=>a+b,0);
        const w=pool.find((_,i)=>(r-=weights[i])<0)||pool[0];
        if(!w)return;
        state.wish={id:w.id,base:state.counts[w.count]||0,since:now()};state.lastWish=w.id;save();
    }
    function wishSpec(){return moodWishes.find(w=>w.id===state.wish?.id)||null;}
    function wishHave(){const w=wishSpec();return w?Math.min(w.need,(state.counts[w.count]||0)-state.wish.base):0;}
    function wishReward(){return mood().happy?15:10;}
    function checkWish(){
        const w=wishSpec();if(!w||wishHave()<w.need)return;
        const coins=wishReward();
        earth.family.coins+=coins;earth.touch();
        state.wishesDone++;state.wish=null;state.nextWishAt=now()+45000;
        setJoy(joy()+20);save();
        react('smile');emote('happy');
        walkNotice('⭐ Желание исполнено: '+w.text.replace(/^Хочу /,''),'+₵ '+coins+' · радость +20');
    }
    function skipWish(){state.wish=null;state.nextWishAt=now()+1000;save();tick();}

    // ---------- Сон ----------
    function hasBed(){
        try{return JSON.parse(localStorage.getItem('riverside.walk.furniture.v1')||'[]').some(f=>['GothicBed_01','old_bed_frame','vintage_day_bed'].includes(f.id));}catch{return false;}
    }
    function request(kind){
        const panel=document.getElementById('hero-panel');
        if(panel&&!panel.hidden)document.getElementById('pantry-close')?.click();
        if(!canAct){bubble('✋','Сначала закончи текущее дело');return;}
        globalThis.objectActs?.useNeed(kind);
    }
    function sleep(requireBed=false){request(requireBed||hasBed()?'sleep':'rest');}
    const warnings={
        relief:['🚽','Мне нужно в туалет!'],energy:['🥱','Хочу спать…'],
        water:['💧','Очень хочется пить!'],hygiene:['🧼','Пора помыться']
    };
    let canAct=false,accum=0,unsaved=0;
    function advance(dt,safe,effort){
        canAct=safe;
        if(!needs||document.hidden||globalThis.FishingGame?.open_)return;
        accum+=dt;if(accum<.5)return;
        const seconds=accum;accum=0;
        if(document.querySelector('dialog[open],#status:not([hidden]),#life-menu[open],#hero-panel:not([hidden]),#goals-panel:not([hidden]),#cell-actions:not([hidden]),#animal-panel:not([hidden]),#pet-panel:not([hidden]),#farm-panel:not([hidden])'))return;
        const event=needs.advance(seconds,safe,effort);
        unsaved+=seconds;
        if(event==='doze'){
            globalThis.objectActs.useNeed('doze');bubble('💤','Не могу больше…');
        }else if(event==='accident'){
            setJoy(joy()-24);emote('sad');bubble('😳','Ой, не успел'+g('','а')+'! Пора в душ.');
        }else if(event){bubble(...warnings[event]);if(event==='energy')emote('yawn');}
        if(event||unsaved>=15){unsaved=0;save();}
    }
    function complete(d){
        if(d.phase!=='end')return;
        if(d.act==='doze'){
            needs.finish('doze',d.completed);setJoy(joy()-22);
            bubble('😠',g('Не выспался!','Не выспалась!')+' Нужна кровать');emote('sad');
        }else if(!d.completed)return;
        else if(d.act==='sleep'||d.act==='nap'){
            const bed=d.act==='sleep';
            needs.finish(d.act);
            if(!bed&&has('sleepy')&&!needs.data.exhausted)setEnergy(100);
            if(bed||has('sleepy'))setJoy(joy()+15);
            state.counts.slept=(state.counts.slept||0)+1;checkWish();
            bubble('☀️',bed?g('Выспался!','Выспалась!'):'Немного лучше…');emote('stretch');
        }else if(['toilet','wash','bath','shower','drink'].includes(d.act)){
            needs.finish(d.act);setJoy(joy()+4);
            bubble('😊',d.act==='toilet'?'Какое облегчение!':d.act==='drink'?'Хорошо!':'Чистота!');
        }else return;
        save();render();
    }

    // ---------- Экран ----------
    const style=document.createElement('style');
    style.textContent=`
#mood-badge{position:absolute;right:-6px;top:-8px;font-size:19px;line-height:1;filter:drop-shadow(0 1px 1px #fff)}
#hero-toggle{position:fixed}
.mood-box{margin:6px 0 10px;padding:9px 11px;border:1px solid #d6dccd;border-radius:12px;background:#f3f5ec;font-size:14px}
.mood-now{display:flex;align-items:center;gap:8px;margin:0 0 4px}.mood-now i{font-style:normal;font-size:26px;line-height:1}
.mood-now b{display:block;font-size:15px}.mood-now small{color:#526455;font-size:12px;line-height:1.25;display:block}
.mood-traits{display:flex;flex-wrap:wrap;gap:5px;margin:6px 0}
.mood-traits span{padding:2px 8px;border-radius:20px;background:#e1ead8;border:1px solid #c8d4bd;font-size:12.5px;cursor:help}
.mood-bars{display:grid;grid-template-columns:auto 1fr 24px;gap:3px 8px;align-items:center;font-size:12.5px;color:#3f5246}
.mood-bars progress{width:100%;height:8px;accent-color:#4f8a43}
.mood-wish{margin-top:8px;padding-top:7px;border-top:1px dashed #cbd3c1}
.mood-wish p{margin:0 0 3px}.mood-wish small{color:#7a5a1d}
.mood-row{display:flex;gap:6px;margin-top:7px;flex-wrap:wrap}
.mood-box button{min-height:42px;flex:auto;padding:6px 10px;border-radius:10px;border:1px solid #52745a;background:#dae7d6;color:#293e31;font:inherit;font-size:13px;cursor:pointer}
.mood-box button.quiet{border-color:#c8d0bf;background:#fbfbf6;color:#5c6b5e}
#mood-bubble{position:fixed;z-index:4;pointer-events:none;transform:translate(-50%,-100%);background:#fffdf4;border:1px solid #e3d6a7;border-radius:16px;
 padding:4px 10px;font:600 14px system-ui,sans-serif;color:#3b3a22;box-shadow:0 3px 12px #1d33262e;white-space:nowrap;display:flex;gap:5px;align-items:center}
#mood-bubble i{font-style:normal;font-size:20px;line-height:1}
#mood-bubble::after{content:'';position:absolute;left:50%;bottom:-6px;width:10px;height:10px;background:#fffdf4;border:solid #e3d6a7;border-width:0 1px 1px 0;transform:translateX(-50%) rotate(45deg)}
#mood-night{position:fixed;inset:0;z-index:40;background:#0d1730;color:#e8ecff;display:grid;place-items:center;font-size:22px;opacity:0;transition:opacity .9s}
#mood-night.on{opacity:.94}
@media(prefers-reduced-motion:no-preference){#mood-bubble:not([hidden]){animation:mood-pop .3s ease-out}
 @keyframes mood-pop{from{opacity:0;transform:translate(-50%,-80%) scale(.8)}to{opacity:1;transform:translate(-50%,-100%)}}}
`;
    document.head.append(style);
    const el=(tag,props={},...kids)=>{const e=Object.assign(document.createElement(tag),props);e.append(...kids);return e;};
    let box=null,badge=null,bubbleEl=null,bubbleUntil=0,lastKey='';
    function bubble(icon,text){
        if(!bubbleEl){bubbleEl=el('div',{id:'mood-bubble',hidden:true});bubbleEl.setAttribute('aria-hidden','true');document.body.append(bubbleEl);}
        bubbleEl.replaceChildren(el('i',{textContent:icon}),text);bubbleUntil=now()+2300;
        bubbleEl.hidden=true;void bubbleEl.offsetWidth;
    }
    // walk.js каждый кадр сообщает, где на экране голова героя.
    function place(x,y){
        if(!bubbleEl)return;
        const show=now()<bubbleUntil&&Number.isFinite(x)&&Number.isFinite(y);
        if(show){bubbleEl.style.left=x+'px';bubbleEl.style.top=(y-34)+'px';}
        if(bubbleEl.hidden===show)bubbleEl.hidden=!show;
    }
    function render(){
        if(!box)return;
        const m=mood(),e=Math.round(energy()),j=Math.round(joy()),w=wishSpec(),have=wishHave();
        const {water,relief,hygiene}=needs.data;
        const key=[Math.round(water),Math.round(relief),Math.round(hygiene),m.icon,m.label,m.tip,e,j,state.wish?.id,have,state.traits.join()].join('|');
        if(badge&&badge.textContent!==m.icon){badge.textContent=m.icon;badge.parentElement?.setAttribute('title','Настроение: '+m.label);}
        if(key===lastKey)return;lastKey=key;
        const traits=el('div',{className:'mood-traits'});
        for(const id of state.traits){const t=moodTraitList.find(x=>x.id===id);traits.append(el('span',{title:t.text,textContent:t.icon+' '+t.name}));}
        if(!state.traits.length)traits.append(el('span',{textContent:'Черты можно выбрать при входе в игру'}));
        const bars=el('div',{className:'mood-bars'});
        for(const [label,value] of [['Бодрость',e],['Вода',water],['Туалет',relief],['Чистота',hygiene],['Радость',j]]){
            const n=Math.round(value),meter=el('progress',{max:100,value:n,title:label+' '+n+' / 100'});
            meter.setAttribute('aria-label',label);
            if(n<20)meter.style.accentColor='#c45031';
            bars.append(label,meter,el('b',{textContent:String(n)}));
        }
        const wish=el('div',{className:'mood-wish'});
        if(w)wish.append(el('p',{},el('b',{textContent:'Желание: '}),w.icon+' '+w.text+(w.need>1?' · '+have+'/'+w.need:'')),
            el('small',{textContent:'Награда: ₵ '+wishReward()+' и радость'}));
        else wish.append(el('p',{textContent:'Скоро появится новое желание…'}));
        const bed=hasBed();
        const row=el('div',{className:'mood-row'});
        for(const [act,label] of [[bed?'sleep':'rest',bed?'🛏 Спать':'🌿 Вздремнуть'],['drink','💧 Попить'],['toilet','🚽 В туалет'],['clean','🚿 Помыться']]){
            const b=el('button',{type:'button',textContent:label,onclick:()=>request(act)});
            b.dataset.need=act;row.append(b);
        }
        if(w)row.append(el('button',{type:'button',className:'quiet',textContent:'Другое желание',onclick:skipWish}));
        box.replaceChildren(
            el('div',{className:'mood-now'},el('i',{textContent:m.icon}),el('div',{},el('b',{textContent:m.label}),el('small',{textContent:m.tip}))),
            traits,bars,wish,row);
    }
    function tick(){
        if(!earth)return;
        if(earth.revision!==lastRevision){lastRevision=earth.revision;observe();}
        const d=(document.getElementById('district-chip')?.textContent||'').replace('📍','').trim();
        if(d&&d!==district){if(district)happen('travels',1);district=d;}
        if(!state.wish&&now()>=(state.nextWishAt||0))pickWish();


        render();
    }
    let lastRevision=-1;

    function start(e,{hero:h,react:r}={}){
        earth=e;hero=h||'resident';if(r)react=r;
        const legacy=!state.vitals;
        if(!state.vitals||typeof state.vitals!=='object'||Array.isArray(state.vitals))state.vitals={};
        const profile=state.vitals[hero];
        needs=residentNeeds(profile,legacy?state.energy:80);
        if(!legacy){state.joy=Number.isFinite(profile?.joy)?profile.joy:60;state.joyAt=profile?.joyAt||now();}
        save();
        addEventListener('pagehide',save);
        document.addEventListener('visibilitychange',()=>{if(document.hidden)save();});
        last=snapshot();lastRevision=earth.revision;
        const toggle=document.getElementById('hero-toggle');
        if(toggle){badge=el('span',{id:'mood-badge'});badge.setAttribute('aria-hidden','true');toggle.append(badge);}
        const vitals=document.getElementById('pantry-scroll');
        box=el('section',{className:'mood-box'});box.setAttribute('aria-label','Характер и настроение');
        if(vitals)vitals.prepend(box);
        toggle?.addEventListener('click',()=>{lastKey='';render();});
        addEventListener('riverside:joy',ev=>happen(ev.detail?.kind==='social'?'social':'level',1,ev.detail?.text||''));
        addEventListener('skill-levelup',()=>happen('level',1));
        // Действия с мебелью (object-acts.js): сон и отдых восполняют бодрость, игры и книги радуют.
        addEventListener('walk:act',ev=>{
            const d=ev.detail||{};if(d.phase!=='end')return;
            complete(d);
            if(d.act==='sit'&&d.seconds>20){setEnergy(energy()+5);save();}
            else if(['tv','read','play','computer'].includes(d.act))happen('fun',1,{tv:'Интересно!',read:'Какая книга!',play:'Весело!',computer:'Здорово!'}[d.act]);

            else if(d.act==='water'||d.act==='pick')happen('plants',1);
        });
        tick();setInterval(tick,500);
    }
    function setTraits(list){
        state.traits=[...new Set((list||[]).filter(valid))].slice(0,2);save();lastKey='';render();
    }
    function skillXpBonus(id){
        let k=1;for(const t of state.traits){const b=moodSkillBonus[t]||{};k*=(b[id]||1)*(b.all||1);}return k;
    }
    return {start,advance,place,setTraits,skillXpBonus,sleep,traits:()=>[...state.traits],traitList:moodTraitList,
        get mood(){return mood();},get energy(){return energy();},get joy(){return joy();},get state(){return state;},happen};
})();
globalThis.Mood=Mood;
