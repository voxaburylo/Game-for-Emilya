'use strict';
// Кошелёк семьи: мечты, на которые копить, и маленький счёт за дом раз в день.
// Нажми на монеты вверху слева — откроется окно кошелька.
// Правила сделаны мягкими для детей: долгов и штрафов нет, баланс не уходит в минус,
// а последние 30 ₵ счёт никогда не забирает — на лопату, удочку или топор хватит всегда.
// Все цифры здесь, наверху: их легко поменять.
const economyRules=Object.freeze({
    perSquareMetre:.2,   // ₵ в день за каждый м² дома (свет, вода, отопление)
    perShop:5,           // ₵ в день за каждую лавку или ресторан
    perLand:3,           // ₵ в день за каждый докупленный кусок земли у дома
    perCoop:2,           // ₵ в день за курятник
    perSeller:8,         // ₵ в день зарплата продавцу в лавке
    keep:30,             // счёт не трогает последние ₵ кошелька
    maxDays:3,           // если долго не играл, придёт счёт максимум за 3 дня
    maxPendingDays:1,    // ждёт оплаты не больше счёта за 1 день: старые неоплаченные дни прощаются (20.12)
    billShare:.5,        // счёт забирает не больше половины каждого заработка: монеты всегда растут (20.12)
    dreamXp:60,          // опыт за сбывшуюся мечту
    // Живой рынок: если продавать одно и то же подряд, цена ненадолго падает.
    freeSales:5,         // столько штук одного товара рынок берёт без скидки
    dropPerSale:.04,     // дальше каждая штука −4% цены
    lowest:.6,           // но не дешевле 60% от обычной
    recoverSeconds:90,   // каждые 90 с рынок «забывает» одну проданную штуку
    hotBonus:1.5,        // товар дня продаётся в 1,5 раза дороже
    // Копилка: деньги в ней каждый новый день немного растут.
    piggyRate:.03,       // +3% в день
    piggyCap:2000,       // проценты идут только на первые 2000 ₵ в копилке
});

// Мечты: большие цели. price — сколько примерно нужно накопить; done — сбылось ли.
const economyDreams=[
    {id:'bike',emoji:'🚲',name:'Велосипед или самокат',price:120,how:'Предметы → самокат ₵ 80 или велосипед ₵ 120.',done:s=>s.ride},
    {id:'pet',emoji:'🐈',name:'Кошка или собака',price:150,how:'Телефон → Зоомагазин: кошка ₵ 150, собака ₵ 200.',done:s=>s.pets>0},
    {id:'car',emoji:'🚗',name:'Своя машина',price:220,how:'Подойди к машине с ценой на улице и купи её.',done:s=>s.cars>0},
    {id:'tractor',emoji:'🚜',name:'Трактор',price:400,how:'«Сельхозтехника» у дороги: трактор ₵ 400.',done:s=>s.tractor},
    {id:'coop',emoji:'🐔',name:'Курятник с курами',price:200,how:'Предметы → Ферма → Курятник, потом забор вокруг.',done:s=>s.coops>0},
    {id:'farm',emoji:'🚜',name:'Своя ферма',price:280,how:'Дом и бизнес → Бизнес → Ферма. Можно подработать на месте.',done:s=>!!s.properties?.farm},
    {id:'flat',emoji:'🏙️',name:'Квартира в городе',price:480,how:'Дом и бизнес → Жильё → Квартира в городе.',done:s=>Object.keys(s.properties||{}).some(id=>/^(?:flat(?:Hall|South)?|studio[0-3])$/.test(id))},
    {id:'shop',emoji:'🥕',name:'Своя лавка',price:320,how:'Участок под бизнес в конце дороги района (200 ₵) и лавка на нём (120 ₵).',done:s=>s.shops>0},
    {id:'land',emoji:'🌳',name:'Большой участок: ещё 2 куска земли',price:650,how:'Подойди к краю своей земли — там табличка «Продаётся».',done:s=>s.land>=2},
    {id:'house',emoji:'🏡',name:'Дом мечты на 80 м²',price:900,how:'Предметы → Стройка → Комната. Построй несколько комнат.',done:s=>s.area>=80},
    {id:'restaurant',emoji:'🍽️',name:'Ресторан в «Центре»',price:750,how:'Участок на улице «Центра» (400 ₵) и ресторан на нём (350 ₵).',done:s=>s.restaurant},
    {id:'rich',emoji:'💰',name:'Накопить 2000 ₵',price:2000,how:'Просто копи: огород, рыбалка, лавки.',done:s=>s.coins>=2000},
].sort((a,b)=>a.price-b.price);  // от дешёвой мечты к дорогой

const dreamArt={bike:'bike',pet:'cat',car:'garage',tractor:'tractor',coop:'hen',farm:'egg',flat:'chair',shop:'market',land:'garden',house:'house',restaurant:'dish',rich:'coins'};

function createEconomy(earth,{message,openProperty,wages=0}={}){
    const storage='riverside.walk.economy.v1',family=earth.family;
    const find=id=>document.getElementById(id);
    const dayKey=(d=new Date())=>d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
    const dayIndex=k=>{const [y,m,d]=k.split('-').map(Number);return Math.round(Date.UTC(y,m-1,d)/864e5);};
    let state=null;
    try{state=JSON.parse(localStorage.getItem(storage)||'null');}catch{}
    if(!state||typeof state!=='object')state={};
    // У старых сохранений деньги копилки жили отдельно. После первой
    // транзакции баланс, копилка, счета и заработок берутся из одной записи.
    if(family.wallet?.version===1)state={...state,...family.wallet};
    const count=n=>Number.isSafeInteger(n)&&n>0?n:0;
    const today=state.today?.day===dayKey()?state.today:{};
    // Первый счёт приходит только завтра: сегодня можно спокойно осмотреться.
    state={lastDay:typeof state.lastDay==='string'?state.lastDay:dayKey(),pending:count(state.pending),
        paid:count(state.paid),dream:economyDreams.some(d=>d.id===state.dream)?state.dream:null,
        done:Array.isArray(state.done)?state.done.filter(id=>economyDreams.some(d=>d.id===id)):[],
        today:{day:dayKey(),earned:count(today.earned),spent:count(today.spent),bill:count(today.bill)},
        ready:!!state.ready,market:state.market,piggy:count(state.piggy),
        payable:Math.min(count(state.pending),Math.max(0,+state.payable||0))};
    const savings=()=>family.coins+(state.piggy||0);
    function save(){try{localStorage.setItem(storage,JSON.stringify(state));}catch{}}
    const emit=(type,detail={})=>dispatchEvent(new CustomEvent('economy',{detail:{type,...detail}}));

    // ---------- живой рынок ----------
    const market=state.market&&typeof state.market==='object'?state.market:{};
    state.market=market;
    function recent(id){
        const m=market[id];if(!m)return 0;
        const gone=Math.floor((Date.now()-m.t)/1000/economyRules.recoverSeconds);
        if(gone>0){m.n=Math.max(0,m.n-gone);m.t+=gone*economyRules.recoverSeconds*1000;if(!m.n)delete market[id];}
        return market[id]?.n||0;
    }
    function hash(str){let h=2166136261;for(const c of str)h=Math.imul(h^c.charCodeAt(0),16777619);return h>>>0;}
    // Товар дня: один овощ и одна рыба (или яйцо, черника), каждый день новые, у всех игроков одинаковые.
    function hotGoods(day=dayKey()){
        const crops=typeof gardenCrops==='object'?Object.keys(gardenCrops):[];
        const other=[...(typeof fishStock==='object'?Object.keys(fishStock):[]),'egg','bilberry','porcini'];
        const out=[];
        if(crops.length)out.push(crops[hash(day+'c')%crops.length]);
        if(other.length)out.push(other[hash(day+'f')%other.length]);
        return out;
    }
    const baseId=id=>String(id).replace(/Cooked$/,'');
    function factor(id){
        let f=Math.max(economyRules.lowest,1-economyRules.dropPerSale*Math.max(0,recent(id)-economyRules.freeSales+1));
        if(hotGoods().includes(baseId(id)))f*=economyRules.hotBonus;
        return f;
    }
    function price(id,base){
        return Math.max(1,Math.round(base*factor(id)*(globalThis.Skills?.bonus('trade')??1)));
    }
    function sold(id){
        recent(id);const m=market[id]||(market[id]={n:0,t:Date.now()});
        if(!m.n)m.t=Date.now();m.n++;save();
    }
    function note(id){
        const hot=hotGoods().includes(baseId(id)),n=recent(id),low=n>=economyRules.freeSales;
        if(hot)return ' 🔥 Сегодня это товар дня: платят в 1,5 раза больше!';
        if(low)return ' Рынок уже завален этим товаром, цена ниже. Продай что-то другое или подожди пару минут.';
        return '';
    }
    function badge(id){
        if(hotGoods().includes(baseId(id)))return ' 🔥';
        return recent(id)>=economyRules.freeSales?' ↓':'';
    }
    const goodName=id=>(typeof foodStock==='object'&&foodStock[id]?.name)||(id==='log'?'Бревно':id);

    // ---------- что есть у семьи ----------
    function readJSON(key){try{return JSON.parse(localStorage.getItem(key)||'null');}catch{return null;}}
    function assets(){
        let area=0;
        for(const cell of earth.landscape.values())if(cell?.type==='foundation')area++;
        const land=readJSON('riverside.walk.land.v1')||{},shops=Object.entries(land.shops||{}).filter(([id])=>id!=='basket').map(([,s])=>s);  // корзинка у калитки — не лавка
        const homeLots=globalThis.riversideLand?.lots?.().home;
        // Первый участок — свой дом, он бесплатный; «докупленные» — все остальные.
        const homeExtra=homeLots?Math.max(0,homeLots.filter(l=>l.owned).length-1):(land.owned||[]).filter(id=>String(id).startsWith('home-')&&id!=='home-1-0').length;
        const ride=readJSON('riverside.walk.ride.v1')?.owned||{},tractor=!!readJSON('riverside.walk.tractor.v1')?.tractor?.owned;
        const pets=(readJSON('riverside.walk.pets.v1')?.pets||[]).length,cars=Object.keys(family.cars||{}).length;
        const coops=(readJSON('riverside.walk.farm.v1')?.coops||[]).length;
        return {area,properties:family.properties,shops:shops.length,sellers:shops.filter(s=>s?.seller).length,restaurant:shops.some(s=>s?.kind==='food'),land:homeExtra,coops,ride:!!(ride.bike||ride.scooter),pets,cars,tractor,coins:family.coins+state.piggy};
    }
    function billParts(s=assets()){
        const parts=[];
        if(s.area)parts.push(['🏠 Дом '+s.area+' м²',s.area*economyRules.perSquareMetre]);
        if(s.shops)parts.push(['🏪 Лавки: '+s.shops,s.shops*economyRules.perShop]);
        if(s.land)parts.push(['🌳 Земля: '+s.land+' '+word(s.land,'кусок','куска','кусков'),s.land*economyRules.perLand]);
        if(s.coops)parts.push(['🐔 Курятник',s.coops*economyRules.perCoop]);
        if(s.sellers)parts.push(['🧑‍💼 Продавцы: '+s.sellers,s.sellers*economyRules.perSeller]);
        return parts.map(([t,n])=>[t,Math.round(n)]).filter(p=>p[1]>0);
    }
    const billTotal=parts=>parts.reduce((a,p)=>a+p[1],0);
    function word(n,one,few,many){n=Math.abs(n)%100;const k=n%10;return n>10&&n<20?many:k===1?one:k>=2&&k<=4?few:many;}

    // Название товара строчными: сначала перевод (ui/uk.js знает «Сёмга», а не «сёмга»), потом нижний регистр.
    const lowName=id=>{const n=goodName(id);return String(globalThis.ukTr?.(n)??n).toLowerCase();};
    // ---------- счёт за день ----------
    function rollDay(){
        const today=dayKey();
        if(state.today.day!==today)state.today={day:today,earned:0,spent:0,bill:0};
        if(state.lastDay===today)return;
        const days=Math.max(0,Math.min(economyRules.maxDays,dayIndex(today)-dayIndex(state.lastDay)));
        if(!Number.isFinite(days)){state.lastDay=today;save();return;}
        if(days<=0)return; // Перевод часов назад не открывает второй день процентов.
        state.lastDay=today;
        if(state.piggy>0&&days>0){
            let grow=0;for(let i=0;i<days;i++){const g=Math.floor(Math.min(state.piggy,economyRules.piggyCap)*economyRules.piggyRate);if(!Number.isSafeInteger(state.piggy+g))break;state.piggy+=g;grow+=g;}
            if(grow>0){walkNotice('🐷 Копилка выросла · +₵ '+grow,'теперь в копилке ₵ '+state.piggy);emit('piggy-grew',{amount:grow});}
        }
        const before=state.pending;
        state.pending=Math.min(state.pending+billTotal(billParts())*days,pendingCap());
        const bill=state.pending-before;   // в счёте только то, что правда ждёт оплаты
        if(bill>0){
            // Картинки вместо слов: 🧾 счёт, 💡 свет, 💧 вода. Если монет мало — сразу где заработать.
            const poor=family.coins<=economyRules.keep;
            walkNotice('🧾 💡 💧 Пришёл счёт за дом · ₵ '+bill,poor?'🫐 ✉️ 🎣 Заработай — счёт оплатится сам':
                'свет, вода, налог на землю',poor?6000:undefined);
        }
        if(earth.bindWallet)earth.pay(0); // Сохраняем новый день вместе с процентами.
        save();
    }
    // Ждёт оплаты не больше счёта за один день: долг не копится, и ребёнок не «застревает» на 30 ₵.
    function pendingCap(){return Math.max(0,billTotal(billParts())*economyRules.maxPendingDays);}
    // Оплата сама, но только из денег сверх запаса и не больше половины нового заработка:
    // игрок видит, что монеты растут, даже когда счёт ещё не оплачен.
    function payBills(){
        if(!state.pending){if(state.payable){state.payable=0;save();}return;}
        const cap=pendingCap();
        if(state.pending>cap){state.pending=cap;state.payable=Math.min(state.payable,cap);save();if(!state.pending)return;}
        const spare=Math.max(0,family.coins-economyRules.keep);
        // Денег с запасом (вдвое больше счёта) — платим сразу, как раньше. Иначе — из половины заработка.
        const can=spare>=(state.pending+state.today.bill)*2?state.pending:Math.min(state.pending,Math.floor(state.payable),spare);
        if(can<=0)return;
        const payable=state.payable;
        state.pending-=can;state.paid+=can;state.today.bill+=can;
        state.payable=state.pending?Math.max(0,payable-can):0;
        if(!internalPayment(can)){
            state.pending+=can;state.paid-=can;state.today.bill-=can;state.payable=payable;
            return;
        }
        save();
        emit('bill-paid',{amount:can});
        if(!state.pending)message?.('Счёт за дом оплачен · ₵ '+can+'.');
    }

    // ---------- приход и расход за день (по изменению кошелька) ----------
    // После возвращения из карьера оплата уже в кошельке к моменту запуска меню.
    let lastCoins=family.coins-wages;
    function preview(){
        const day=dayKey(),d=family.coins-lastCoins;
        const today=day===state.today.day?{...state.today}:{day,earned:0,spent:0,bill:0};
        let payable=state.payable;
        if(d>0){
            today.earned+=d;
            if(state.pending)payable=Math.min(state.pending,payable+d*economyRules.billShare);
        }else today.spent-=d;
        const {lastDay,pending,paid,piggy,done}=state;
        return {version:1,lastDay,pending,paid,piggy,done:done.slice(),today,payable};
    }
    function accept(receipt){
        state.today=receipt.today;state.payable=receipt.payable;
        lastCoins=family.coins;
    }
    earth.bindWallet?.({preview,accept});
    if(wages)earth.pay(0); // Сохраняем отчёт даже при немедленном выходе.
    function watchCoins(){
        if(family.coins===lastCoins)return;
        accept(preview());save();
    }
    // Счета и переводы внутри семьи не смешиваем с покупками и выручкой.
    function internalPayment(cost){
        const previous=lastCoins;
        lastCoins=family.coins-cost;
        if(earth.pay){
            if(earth.pay(cost))return true;
        }else{
            family.coins-=cost;
            if(earth.touch()!==false)return true;
            family.coins+=cost;
        }
        lastCoins=previous;
        return false;
    }
    function transfer(amount){
        rollDay();watchCoins();
        if(!amount||!Number.isSafeInteger(state.piggy+amount)||state.piggy+amount<0||amount>family.coins)return;
        state.piggy+=amount;
        if(!internalPayment(amount)){
            state.piggy-=amount;message?.('Перевод не сохранён. Монеты остались на месте.');return;
        }
        save();if(amount>0)emit('saved',{amount});render(true);refreshBar();
    }

    // ---------- мечты ----------
    function checkDreams(){
        const s=assets();
        for(const d of economyDreams){
            if(state.done.includes(d.id)||!d.done(s))continue;
            state.done.push(d.id);family.xp+=economyRules.dreamXp;
            if(!internalPayment(0)){state.done.pop();family.xp-=economyRules.dreamXp;continue;}
            if(state.dream===d.id){state.dream=null;state.ready=false;}
            save();emit('dream-done',{id:d.id});
            walkNotice('🌟 Мечта сбылась: '+d.name,'+'+economyRules.dreamXp+' опыта · выбери новую мечту в кошельке',4500);
        }
        const dream=economyDreams.find(d=>d.id===state.dream);
        if(dream){
            const enough=savings()>=dream.price;
            if(enough&&!state.ready)walkNotice(dream.emoji+' На мечту хватает!',dream.how,4500);
            if(enough!==state.ready){state.ready=enough;save();}
        }
    }

    // ---------- окно кошелька ----------
    const style=document.createElement('style');
    style.textContent=`
#wallet{cursor:pointer;pointer-events:auto}
#wallet .eco-dot{display:inline-block;width:8px;height:8px;border-radius:50%;background:#e2a33a;margin-left:6px;vertical-align:middle}
#eco-dream-bar{position:absolute;left:14px;right:14px;bottom:3px;display:block;height:3px;border-radius:2px;background:#e6e0cf;overflow:hidden}
#eco-dream-bar>i{display:block;height:100%;background:#d9a531}
#eco-dream-pic{width:28px;height:28px;object-fit:contain;cursor:pointer;pointer-events:auto;flex:none;filter:drop-shadow(0 1px 1px rgba(0,0,0,.25))}
#eco-dream-pic.ready{animation:eco-hop 1.1s ease-in-out infinite}
@keyframes eco-hop{0%,60%,100%{transform:translateY(0)}30%{transform:translateY(-5px) scale(1.08)}}
#wallet.eco-low{animation:eco-low 1.4s ease-in-out 3}
@keyframes eco-low{50%{background:#f6d48a}}
#economy-panel{position:fixed;z-index:25;left:50%;top:50%;transform:translate(-50%,-50%);width:min(92vw,400px);max-height:min(86vh,640px);overflow:auto}
#economy-panel h2{display:flex;justify-content:space-between;align-items:center;margin:0 0 8px;font-size:18px}
#economy-panel h3{font-size:15px;margin:14px 0 6px}
#economy-panel p{margin:4px 0;font-size:13px;color:#4c5a4f}
#economy-panel .eco-big{font-size:26px;font-weight:800;color:#2e3b2f}
#economy-panel .eco-row{display:flex;justify-content:space-between;gap:8px;font-size:14px;padding:3px 0}
#economy-panel .eco-dream{display:grid;grid-template-columns:28px 1fr auto;gap:8px;align-items:center;width:100%;text-align:left;
 border:1px solid #d9d3c0;border-radius:12px;background:#fffdf6;padding:8px 10px;margin:5px 0;font:inherit;color:inherit;cursor:pointer}
#economy-panel .eco-dream.on{border-color:#d9a531;background:#fff4d6}
#economy-panel .eco-dream.done{opacity:.6;cursor:default}
#economy-panel .eco-dream i{font-style:normal;font-size:22px}
#economy-panel .eco-dream small{display:block;color:#6a6f63;font-size:12px}
#economy-panel .eco-pig{display:flex;flex-wrap:wrap;gap:6px;margin-top:6px}#economy-panel .eco-pig button{flex:1 1 40%;min-height:40px}
#economy-panel progress{width:100%;height:10px;accent-color:#d9a531}
#economy-panel .eco-close{border:0;background:none;font-size:24px;line-height:1;cursor:pointer;color:#55604f}
`;
    document.head.append(style);

    function el(tag,props={},...kids){const e=Object.assign(document.createElement(tag),props);e.append(...kids);return e;}
    const coin=n=>'₵ '+Math.round(n).toLocaleString('ru-RU');

    const panel=el('section',{id:'economy-panel',className:'ui-panel',hidden:true});
    panel.setAttribute('role','dialog');panel.setAttribute('aria-label','Кошелёк');
    document.body.append(panel);
    let shown='',pickDream=false;
    function render(force){
        if(panel.hidden)return;
        // Перерисовываем, только когда что-то поменялось: иначе кнопки «дрожат» под пальцем.
        const key=JSON.stringify([family.coins,family.depot,Math.floor(Date.now()/60000),state,Object.keys(market).map(id=>[id,recent(id)]),assets(),dayKey()]);
        if(key===shown&&!force)return;
        shown=key;
        const s=assets(),parts=billParts(s),daily=billTotal(parts);
        const close=el('button',{className:'eco-close',type:'button',textContent:'×'});close.setAttribute('aria-label','Закрыть');close.onclick=hide;
        const kids=[el('h2',{},el('span',{textContent:'Кошелёк'}),close),
            el('div',{className:'eco-big',textContent:coin(family.coins)}),
            el('div',{className:'eco-row'},el('span',{textContent:'Сегодня заработано'}),el('b',{textContent:'+'+coin(state.today.earned)})),
            el('div',{className:'eco-row'},el('span',{textContent:'Сегодня потрачено'}),el('b',{textContent:'−'+coin(state.today.spent)}))];
        if(openProperty){
            const property=el('button',{id:'property-open',type:'button'},WalkPanels.picture('house'),'Дом и бизнес');
            property.onclick=()=>{hide();openProperty();};
            kids[1].append(property);
        }
        if(state.today.bill)kids.push(el('div',{className:'eco-row'},el('span',{textContent:'Сегодня оплачен счёт'}),el('b',{textContent:'−'+coin(state.today.bill)})));

        const dreamsAt=kids.length;
        const dream=economyDreams.find(d=>d.id===state.dream);
        if(dream){
            const bar=el('progress',{max:dream.price,value:Math.min(dream.price,savings())});
            kids.push(el('p',{},el('b',{textContent:dream.emoji+' '+dream.name})),bar,
                el('p',{textContent:savings()>=dream.price?'Хватает! '+(state.piggy?'Не забудь забрать деньги из копилки. ':'')+dream.how:'Накоплено '+coin(Math.min(savings(),dream.price))+' из '+coin(dream.price)+' (кошелёк и копилка). Ещё '+coin(dream.price-savings())+'.'}));
        }else kids.push(el('p',{textContent:'На что будем копить? Выбери мечту. За её исполнение получишь звезду и опыт.'}));
        if(dream&&!pickDream){
            const change=el('button',{type:'button',className:'ui-btn',textContent:'Сменить мечту'});
            change.onclick=()=>{pickDream=true;render(true);};kids.push(change);
        }
        if(!dream||pickDream)for(const d of economyDreams){
            const done=state.done.includes(d.id);
            const b=el('button',{type:'button',className:'eco-dream'+(done?' done':'')+(d.id===state.dream?' on':'')},
                el('i',{textContent:done?'⭐':d.emoji}),el('span',{},d.name,el('small',{textContent:done?'Сбылась!':d.how})),
                el('b',{textContent:done?'':coin(d.price)}));
            if(!done&&globalThis.WalkPanels){
                if(dreamArt[d.id])b.firstChild.replaceChildren(WalkPanels.picture(dreamArt[d.id]));
            }
            if(done)b.disabled=true;
            else b.onclick=()=>{pickDream=false;state.dream=d.id===state.dream?null:d.id;state.ready=savings()>=d.price;save();refreshBar();render();};
            kids.push(b);
        }

        const savingsAt=kids.length;
        const growth=Math.floor(Math.min(state.piggy,economyRules.piggyCap)*economyRules.piggyRate);
        kids.push(el('div',{className:'eco-row'},el('span',{textContent:'В копилке'}),el('b',{textContent:coin(state.piggy)})));
        kids.push(el('p',{textContent:'Каждый новый день копилка прибавляет '+Math.round(economyRules.piggyRate*100)+'%. '+(growth>0?'Завтра будет +'+coin(growth)+'.':'Положи хотя бы ₵ 34, чтобы она начала расти.')+' Деньги в копилке не тратятся на счета.'}));
        const pig=el('div',{className:'eco-pig'});
        const put=n=>transfer(Math.min(n,family.coins));
        const take=()=>transfer(-state.piggy);
        for(const [t,fn,off] of [['Положить '+coin(Math.min(family.coins,10)),()=>put(10),family.coins<1],
            ['Положить '+coin(Math.min(family.coins,50)),()=>put(50),family.coins<1],
            ['Половину · '+coin(Math.floor(family.coins/2)),()=>put(Math.floor(family.coins/2)),family.coins<2],['Забрать всё',take,!state.piggy]]){
            const b=el('button',{type:'button',className:'ui-btn',textContent:t});b.disabled=off;b.onclick=fn;pig.append(b);
        }
        kids.push(pig);
        const marketAt=kids.length;
        if(earth.orders){
            kids.push(el('h3',{textContent:'Заказы города'}),el('p',{textContent:'Отнеси товары к прилавку магазина. Доплата за дефицит уже в цене. Первыми показаны товары из рюкзака.'}));
            for(const q of earth.orders().slice(0,7)){
                const n=earth.quantity(q.id);
                kids.push(el('div',{className:'eco-row'},el('span',{textContent:q.buyer+' · '+q.name+' × '+q.need+(n?' · есть '+n:'')}),
                    el('b',{textContent:coin(q.price)+'/шт.'})));
            }
            kids.push(el('p',{textContent:'Продажи через телефон тоже пополняют склад. Местные продукты удешевляют блюда в кафе и пекарне. Жители расходуют по единице каждого запаса за 10 минут.'}),
                el('p',{textContent:'Брёвна на складе · '+earth.supply('log')+'. Скидка на фундамент по чертежу · '+earth.quarryDiscount()+'%. Первая оплата работы в каждом из двух карьеров даёт по 5%.'}));
        }

        kids.push(el('p',{textContent:'Сегодня в полтора раза дороже · '+hotGoods().map(lowName).join(' и ')+'. Завтра цена изменится.'}));
        const cheap=Object.keys(market).filter(id=>recent(id)>=economyRules.freeSales);
        kids.push(el('p',{textContent:cheap.length?'↓ Сейчас дешевле, потому что ты много продал: '+cheap.map(lowName).join(', ')+'. Цена вернётся сама через несколько минут.':
            'Продавай разное: если продать одного товара больше '+economyRules.freeSales+' штук подряд, цена на него ненадолго падает.'}));
        const billsAt=kids.length;
        kids.push(el('h3',{textContent:'Счёт за дом'}));
        if(!parts.length)kids.push(el('p',{textContent:'Пока платить не за что. Когда построишь дом, откроешь лавку или купишь землю, раз в день будет приходить небольшой счёт: свет, вода и налог на землю.'}));
        else{
            for(const [t,n] of parts)kids.push(el('div',{className:'eco-row'},el('span',{textContent:t}),el('span',{textContent:coin(n)+' в день'})));
            kids.push(el('div',{className:'eco-row'},el('b',{textContent:'Всего'}),el('b',{textContent:coin(daily)+' в день'})));
        }
        kids.push(el('p',{textContent:state.pending?'Ждёт оплаты: '+coin(state.pending)+'. Оплатится само из заработка: половина новых монет идёт на счёт, половина остаётся тебе. Штрафов нет.':
            'Все счета оплачены. Оплата идёт сама, последние '+coin(economyRules.keep)+' никогда не забираются.'}));
        const focused=panel.contains(document.activeElement)?document.activeElement:null;
        panel.replaceChildren(...kids);
        globalThis.WalkPanels?.pages(panel,kids[1],[
            ['piggy','Копилка',kids.slice(savingsAt,marketAt)],
            ['heart','Мечта',kids.slice(dreamsAt,savingsAt)],
            ['market','Рынок',kids.slice(marketAt,billsAt)],
            ['mail','Счета',[...kids.slice(2,dreamsAt),...kids.slice(billsAt)]]
        ]);
        if(focused){
            const buttons=Array.from(panel.querySelectorAll('button'));
            (buttons.find(b=>!b.disabled&&b.textContent===focused.textContent)||panel.querySelector('[aria-pressed=true]'))?.focus({preventScroll:true});
        }
    }
    function show(){tick();panel.hidden=false;render(true);panel.scrollTop=0;panel.querySelector('.eco-close')?.focus();}
    function hide(){panel.hidden=true;pickDream=false;}
    addEventListener('keydown',e=>{if(e.key==='Escape'&&!panel.hidden)hide();});

    // Тонкая золотая полоска мечты под монетами вверху.
    const wallet=find('wallet');
    let bar=null;
    if(wallet){
        wallet.setAttribute('role','button');wallet.tabIndex=0;wallet.title='Кошелёк';
        wallet.addEventListener('click',()=>panel.hidden?show():hide());
        wallet.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();panel.hidden?show():hide();}});
        bar=el('span',{id:'eco-dream-bar',hidden:true},el('i'));
        wallet.parentElement?.append(bar);
    }
    // Картинка мечты рядом с монетами: ребёнок видит, на что копит, без слов.
    // Когда денег хватает — картинка подпрыгивает. Нажатие открывает кошелёк.
    let pic=null;
    if(wallet&&globalThis.WalkPanels){
        pic=WalkPanels.picture('coins');pic.id='eco-dream-pic';pic.hidden=true;pic.alt='Мечта';
        pic.addEventListener('click',e=>{e.stopPropagation();panel.hidden?show():hide();});
        wallet.after(pic);
    }
    function refreshBar(){
        if(!bar)return;
        const dream=economyDreams.find(d=>d.id===state.dream);
        bar.hidden=!dream;
        if(dream)bar.firstChild.style.width=Math.min(100,savings()/dream.price*100)+'%';
        if(pic){
            pic.hidden=!dream;
            if(dream){
                const src='../ui/toys/'+(dreamArt[dream.id]||'coins')+'.webp';
                if(!pic.src.endsWith(src.slice(2)))pic.src=src;
                pic.classList.toggle('ready',savings()>=dream.price);
            }
        }
    }

    // Мало монет: кошелёк мигает и подсказывает картинками, где заработать бесплатно.
    const lowLine=globalThis.GameBalance?.lowCoins??40;
    let wasLow=family.coins<lowLine;
    // Зашёл в игру уже без денег — подсказать картинками один раз, чуть позже, когда всё загрузится.
    if(wasLow)setTimeout(()=>{if(family.coins<lowLine)walkNotice('🫐 ✉️ 🎣 Мало монет','Собери чернику в лесу, разнеси письма в городе или порыбачь.',4500);},12000);
    function watchLow(){
        const low=family.coins<lowLine;
        if(low&&!wasLow){
            wallet?.classList.remove('eco-low');void wallet?.offsetWidth;wallet?.classList.add('eco-low');
            walkNotice('🫐 ✉️ 🎣 Мало монет','Собери чернику в лесу, разнеси письма в городе или порыбачь.',4500);
        }
        wasLow=low;
    }
    addEventListener('economy',e=>{
        if(e.detail?.type!=='bed-limit')return;
        const now=Date.now();if(now-(watchLow.bedNote||0)<4000)return;watchLow.bedNote=now;
        walkNotice('🥕 Грядок: '+e.detail.limit,'Больше грядок — купи ещё участок у дома.',4000);
    });
    function tick(){rollDay();watchCoins();watchLow();payBills();checkDreams();refreshBar();render();}
    tick();
    setInterval(tick,1000);
    const api={get state(){return state;},price,sold,note,badge,hotGoods,assets,billParts,show,hide,tick,dreams:economyDreams,rules:economyRules};
    globalThis.Economy=api;
    return api;
}
