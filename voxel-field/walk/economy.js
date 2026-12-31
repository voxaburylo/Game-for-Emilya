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

// Сколько копилка прибавит за ночь. Не меньше ₵ 1: и маленькие сбережения должны расти
// (так же считает сервер, supabase/wallet.sql).
function piggyGrowth(sum){
    return sum>0?Math.max(1,Math.floor(Math.min(sum,economyRules.piggyCap)*economyRules.piggyRate)):0;
}

// Мечты: большие цели. price — сколько примерно нужно накопить; done — сбылось ли.
// Вокруг дома не осталось свободной земли (все участки уже у соседей).
const landGone=()=>{const H=globalThis.Homestead,home=globalThis.riversideLand?.lots?.().home;return !!(H?.loaded&&H.mine?.size&&home&&!home.some(l=>l.buyable));};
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

// Картинка мечты: игрушка из ui/toys или снимок вещи из игры (путь с «/»).
// 21.12: машина — машина, а не гараж; ферма — трактор с полем, квартира — комната, не кресло.
const dreamArt={bike:'bike',pet:'cat',car:'../walk/icons/cars/hatchback.webp',tractor:'../walk/icons/machines/tractor.webp',coop:'hen',
    farm:'../walk/models/harvest-wheat.png',flat:'../ui/icons/home.webp',shop:'market',land:'garden',house:'house',restaurant:'dish',rich:'coins'};
const dreamSrc=id=>{const a=dreamArt[id]||'coins';return a.includes('/')?a:'../ui/toys/'+a+'.webp';};

// Эти дела открывает лестница бизнеса: пока вещей продано мало, одних монет не хватит.
const dreamRung={shop:'stall',restaurant:'stall',farm:'city'};
function dreamLock(id,ladder=globalThis.BizLadder){
    const rung=dreamRung[id];
    return !rung||!ladder?.can||ladder.can(rung)?null:{sold:ladder.sold,need:ladder.need(rung)};
}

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
    // ahead — сколько таких же штук уже продано в этой же продаже (earth.saleTotal).
    function factor(id,ahead=0){
        let f=Math.max(economyRules.lowest,1-economyRules.dropPerSale*Math.max(0,recent(id)+ahead-economyRules.freeSales+1));
        if(hotGoods().includes(baseId(id)))f*=economyRules.hotBonus;
        return f;
    }
    function price(id,base,ahead=0){
        return Math.max(1,Math.round(base*factor(id,ahead)*(globalThis.Skills?.bonus('trade')??1)));
    }
    function sold(id,count=1){
        recent(id);const m=market[id]||(market[id]={n:0,t:Date.now()});
        if(!m.n)m.t=Date.now();m.n+=count;save();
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
    function ownCells(){
        const H=globalThis.Homestead,all=[...earth.landscape.values()];
        if(H?.visiting){
            // В гостях свой дом лежит в записи участка (hood.js).
            const d=JSON.parse(globalThis.HomeHood.raw.getItem('riverside.walk.earth.v1')||'null'),mine=globalThis.HomeHood.plots.map(id=>H.byId.get(id)).filter(Boolean);
            return (Array.isArray(d?.landscape)?d.landscape:[]).filter(c=>mine.some(l=>c?.x>=l.x0&&c.x<=l.x1&&c.z>=l.z0&&c.z<=l.z1));
        }
        if(!H?.lots)return all;
        const other=H.lots.filter(l=>H.ownerOf(l.id));
        return all.filter(c=>!other.some(l=>c?.x>=l.x0&&c.x<=l.x1&&c.z>=l.z0&&c.z<=l.z1));
    }
    function assets(){
        let area=0;
        // Счёт за свой дом, а не за дома соседей: в общем районе earth.landscape держит их все.
        for(const cell of ownCells())if(cell?.type==='foundation')area++;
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
        // Третье поле — картинка строки в окне «Счета».
        if(s.area)parts.push(['🏠 '+s.area+' м²',s.area*economyRules.perSquareMetre,'house']);
        if(s.shops)parts.push(['🏪 × '+s.shops,s.shops*economyRules.perShop,'market']);
        if(s.land)parts.push(['🌳 × '+s.land,s.land*economyRules.perLand,'garden']);
        if(s.coops)parts.push(['🐔 × '+s.coops,s.coops*economyRules.perCoop,'hen']);
        if(s.sellers)parts.push(['🧑‍💼 × '+s.sellers,s.sellers*economyRules.perSeller,'abacus']);
        return parts.map(([t,n,pic])=>[t,Math.round(n),pic]).filter(p=>p[1]>0);
    }
    const billTotal=parts=>parts.reduce((a,p)=>a+p[1],0);
    function word(n,one,few,many){n=Math.abs(n)%100;const k=n%10;return n>10&&n<20?many:k===1?one:k>=2&&k<=4?few:many;}

    // ---------- счёт за день ----------
    function rollDay(){
        const today=dayKey();
        if(state.today.day!==today)state.today={day:today,earned:0,spent:0,bill:0};
        if(state.lastDay===today)return;
        const days=Math.max(0,Math.min(economyRules.maxDays,dayIndex(today)-dayIndex(state.lastDay)));
        if(!Number.isFinite(days)){state.lastDay=today;save();return;}
        if(days<=0)return; // Перевод часов назад не открывает второй день процентов.
        state.lastDay=today;
        // С аккаунтом проценты копилки считает сервер (wallet_piggy), по своему времени.
        if(state.piggy>0&&days>0&&!serverPiggy()){
            let grow=0;for(let i=0;i<days;i++){const g=piggyGrowth(state.piggy);if(!Number.isSafeInteger(state.piggy+g))break;state.piggy+=g;grow+=g;}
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
    // Копилка на сервере (21.12): есть аккаунт и связь — копилка этого аккаунта, а не устройства.
    function serverPiggy(){return !!globalThis.Wallet?.inner;}
    function applyServer(res){
        if(!res||!Number.isSafeInteger(res.piggy))return;
        state.piggy=res.piggy;save();
        if(res.grew>0){walkNotice('🐷 Копилка выросла · +₵ '+res.grew,'теперь в копилке ₵ '+state.piggy);emit('piggy-grew',{amount:res.grew});}
        render(true);refreshBar?.();
    }
    let moving=false;
    function transfer(amount){
        if(globalThis.Wallet?.piggyReady){
            if(moving)return;
            rollDay();watchCoins();
            if(!amount||amount>family.coins||state.piggy+amount<0)return;
            moving=true;
            globalThis.Wallet.movePiggy(amount).then(res=>{
                // Монеты ушли в копилку (или вернулись) — это не трата и не заработок.
                lastCoins=family.coins;
                if(amount>0)emit('saved',{amount});
                applyServer({...res,grew:res.grew});
            }).catch(()=>message?.('Перевод не сохранён. Монеты остались на месте.'))
              .finally(()=>{moving=false;render(true);});
            return;
        }
        rollDay();watchCoins();
        if(!amount||!Number.isSafeInteger(state.piggy+amount)||state.piggy+amount<0||amount>family.coins)return;
        state.piggy+=amount;
        if(!internalPayment(amount)){
            state.piggy-=amount;message?.('Перевод не сохранён. Монеты остались на месте.');return;
        }
        save();if(amount>0)emit('saved',{amount});render(true);refreshBar();
    }

    // ---------- мечты ----------
    const dreamReady=d=>savings()>=d.price&&!dreamLock(d.id);
    // Доля полоски: у закрытой мечты — проданные вещи, у открытой — монеты.
    const dreamPart=d=>{const l=dreamLock(d.id);return Math.min(1,l?l.sold/l.need:savings()/d.price);};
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
            const enough=dreamReady(dream);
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
#economy-panel .eco-piggy{display:flex;align-items:center;gap:12px;flex-wrap:wrap}
#economy-panel .eco-piggy>img{width:84px;height:84px;object-fit:contain}
#economy-panel .eco-sum{font-size:30px;font-weight:900}
#economy-panel .eco-night{display:inline-flex;align-items:center;gap:6px;margin-left:auto;padding:6px 12px;border-radius:999px;background:#e9f5e1;font-size:17px}
#economy-panel .eco-night.off{opacity:.45;filter:grayscale(1)}
#economy-panel .eco-night img{width:32px;height:32px;object-fit:contain}
#economy-panel .eco-pig{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:10px}
#economy-panel .eco-pig button{display:grid;grid-template-columns:44px auto 44px;justify-content:center;align-items:center;gap:2px 6px;min-height:84px;padding:8px 6px}
#economy-panel .eco-pig button img{width:44px;height:44px;object-fit:contain}
#economy-panel .eco-pig button i{font-style:normal}
#economy-panel .eco-pig button b{grid-column:1/-1;font-size:16px}
#economy-panel progress{width:100%;height:10px;accent-color:#d9a531}
#economy-panel .eco-close{border:0;background:none;font-size:24px;line-height:1;cursor:pointer;color:#55604f}
/* 21.12: картинки вместо абзацев */
#economy-panel .eco-dreams{display:grid;grid-template-columns:repeat(auto-fill,minmax(96px,1fr));gap:8px;margin-top:6px}
#economy-panel .eco-dreams .eco-dream{display:flex;flex-direction:column;align-items:center;gap:4px;margin:0;padding:8px 6px;text-align:center}
#economy-panel .eco-dreams .eco-dream b{font-size:15px}
#economy-panel .eco-dreams .eco-dream progress{height:7px}
#economy-panel .eco-dream.locked>.eco-pic{filter:grayscale(1);opacity:.55}
#economy-panel .eco-lock{display:flex;align-items:center;justify-content:center;gap:3px;font:800 13px system-ui;color:#5a6670;white-space:nowrap}
#economy-panel .eco-lock i{font-style:normal;font-size:14px}
#economy-panel .eco-lock img{width:20px;height:20px}
#economy-panel .eco-pic{width:64px;height:64px;object-fit:contain}
#economy-panel .eco-goal{display:grid;grid-template-columns:96px 1fr;gap:12px;align-items:center;border:2px solid #d9a531;border-radius:16px;background:#fff4d6;padding:10px}
#economy-panel .eco-goal .eco-pic{width:96px;height:96px}
#economy-panel .eco-goal b{display:block;font-size:15px;margin-bottom:6px}
#economy-panel .eco-goal.ready{animation:eco-hop 1s ease-in-out infinite alternate}
@keyframes eco-hop{to{box-shadow:0 0 0 6px #f2b41755}}
@media(prefers-reduced-motion:reduce){#economy-panel .eco-goal.ready{animation:none}}
#economy-panel .eco-sum{font:800 16px system-ui;color:#2e3b2f}
#economy-panel .eco-acts{display:flex;gap:8px;margin-top:8px}
#economy-panel .eco-acts button{flex:1;display:flex;align-items:center;justify-content:center;gap:8px;min-height:64px;border-radius:16px;border:2px solid #dfe3d6;background:#fff;font:800 26px system-ui;color:#2f7a52;cursor:pointer}
#economy-panel .eco-acts button.eco-go{border-color:#2f7a52;background:#e9f5e1}
#economy-panel .eco-acts img{width:48px;height:48px;object-fit:contain}
#economy-panel .eco-orders{display:grid;grid-template-columns:repeat(auto-fill,minmax(104px,1fr));gap:8px}
#economy-panel .eco-order{position:relative;display:flex;flex-direction:column;align-items:center;gap:2px;padding:8px 4px 6px;border:2px solid #dfe3d6;border-radius:14px;background:#fff}
#economy-panel .eco-order.have{border-color:#9fcf86;background:#f2f9ec}
#economy-panel .eco-order b{font-size:16px;color:#2e3b2f}
#economy-panel .eco-need{font:800 14px system-ui;color:#5a6670}
#economy-panel .eco-buyer{position:absolute;left:4px;top:4px;width:30px;height:30px;object-fit:contain}
#economy-panel .eco-has{position:absolute;right:4px;top:4px;font:700 12px system-ui;color:#3d7a32}
#economy-panel .eco-good{display:inline-flex;--icon-size:54px;font-style:normal}
#economy-panel .eco-trend{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin-top:10px;padding:8px 12px;border-radius:14px;background:#fff1e0}
#economy-panel .eco-trend.low{background:#eef1f6}
#economy-panel .eco-trend i{font-style:normal;font-size:28px}
#economy-panel .eco-trend .eco-good{--icon-size:44px}
#economy-panel .eco-trend b{font-size:18px;margin-left:auto}
#economy-panel .eco-day{display:flex;gap:8px;margin-bottom:6px}
#economy-panel .eco-day span{flex:1;display:flex;align-items:center;gap:6px;padding:6px 10px;border-radius:14px;background:#f2f9ec;font-size:17px}
#economy-panel .eco-day .down{background:#fbeeee}
#economy-panel .eco-day img,#economy-panel .eco-bill img{width:40px;height:40px;object-fit:contain}
#economy-panel .eco-bill{display:grid;grid-template-columns:44px 1fr auto;align-items:center;gap:10px;padding:4px 8px;margin:4px 0;border-radius:12px;background:#fffdf6;font-size:16px}
#economy-panel .eco-bill i{font-style:normal;font-size:28px;text-align:center}
#economy-panel .eco-bill.total{background:#fff4d6;font-weight:800}
#economy-panel .eco-bill.wait{background:#fff1e0}
`;
    document.head.append(style);

    function el(tag,props={},...kids){const e=Object.assign(document.createElement(tag),props);e.append(...kids);return e;}
    const coin=n=>'₵ '+Math.round(n).toLocaleString('ru-RU');
    const picture=n=>globalThis.WalkPanels?.picture?globalThis.WalkPanels.picture(n):el('img',{alt:'',src:n.includes('/')?n:'../ui/toys/'+n+'.webp'});
    const dreamPic=d=>el('img',{className:'eco-pic',src:dreamSrc(d.id),alt:''});
    // Замок мечты: сколько вещей уже продано из скольких.
    const lockRow=l=>el('span',{className:'eco-lock'},el('i',{textContent:'🔒'}),picture('bag'),el('span',{textContent:l.sold+'/'+l.need}));
    // Товар — той же картинкой, что в рюкзаке и телефоне (life-hud.js отдаёт свою карту картинок).
    function goodPic(id){
        const i=el('i',{className:'eco-good'});
        i.setAttribute('data-art',globalThis.goodArt?.(id)||(typeof foodStock==='object'&&foodStock[id]?.art)||'kitchen-meal');
        i.title=goodName(id);return i;
    }
    const buyerPics={'Кафе':'../walk/icons/food/coffee.webp','Пекарня':'../walk/icons/food/bread.webp','Стройка':'../ui/toys/logs.webp','Магазин':'../ui/toys/market.webp'};
    const buyerPic=b=>buyerPics[b]||'../ui/toys/market.webp';
    // Куда идти за мечтой: картинка места и стрелка. Нет места — нет кнопки (машину ищут на улице).
    function dreamGo(d){
        const click=id=>()=>document.getElementById(id)?.click();
        const shop=()=>{click('design')();};
        switch(d.id){
        case 'bike':case 'coop':case 'house':return {pic:'tools',run:shop};
        case 'pet':return {pic:'paw',run:()=>{click('menu-phone')();document.querySelector('#sale-phone [data-page=paw]')?.click();}};
        case 'farm':case 'shop':case 'restaurant':return globalThis.BizLadder?{pic:'abacus',run:()=>globalThis.BizLadder.open()}:null;
        case 'flat':return openProperty?{pic:'../ui/icons/home.webp',run:()=>openProperty()}:null;
        default:return null;
        }
    }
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
            el('div',{className:'eco-big',textContent:coin(family.coins)})];
        // 21.12: окно для ребёнка, который не читает — картинки, числа и стрелки вместо абзацев.
        // Кнопки «Дом и бизнес» тут больше нет: жильё — «Владения», дела — «Бизнес» в меню.

        const dreamsAt=kids.length;
        const dream=economyDreams.find(d=>d.id===state.dream);
        if(dream&&!pickDream){
            const have=Math.min(savings(),dream.price),ready=dreamReady(dream),lock=dreamLock(dream.id);
            const card=el('div',{className:'eco-goal'+(ready?' ready':'')},dreamPic(dream),
                el('div',{},el('b',{textContent:dream.name}),el('progress',{max:1,value:dreamPart(dream)}),
                    el('span',{className:'eco-sum',textContent:coin(have)+' / '+coin(dream.price)}),lock?lockRow(lock):''));
            card.title=dream.how;kids.push(card);
            const row=el('div',{className:'eco-acts'});
            const go=dreamGo(dream);
            if(go){
                const b=el('button',{type:'button',className:'eco-go'},picture(go.pic),el('span',{textContent:'➜'}));
                b.setAttribute('aria-label',dream.how);b.title=dream.how;b.onclick=()=>{hide();go.run();};row.append(b);
            }
            const change=el('button',{type:'button',className:'eco-swap'},picture('stars'),el('span',{textContent:'⟳'}));
            change.setAttribute('aria-label','Сменить мечту');change.title='Сменить мечту';
            change.onclick=()=>{pickDream=true;render(true);};row.append(change);
            kids.push(row);
        }else{
            const grid=el('div',{className:'eco-dreams'});
            for(const d of economyDreams){
                // Соседние куски земли заняты другими игроками: такую мечту не предлагаем, её не исполнить.
                if(d.id==='land'&&state.dream!=='land'&&!state.done.includes('land')&&landGone())continue;
                const done=state.done.includes(d.id);
                const b=el('button',{type:'button',className:'eco-dream'+(done?' done':'')+(d.id===state.dream?' on':'')},
                    dreamPic(d),el('b',{textContent:done?'⭐':coin(d.price)}));
                const lock=done?null:dreamLock(d.id);
                if(lock){b.classList.add('locked');b.append(lockRow(lock));}
                if(!done)b.append(el('progress',{max:1,value:dreamPart(d)}));
                b.setAttribute('aria-label',d.name+(done?' — сбылась':' · '+coin(d.price)));b.title=d.name+'. '+d.how;
                if(done)b.disabled=true;
                else b.onclick=()=>{pickDream=false;state.dream=d.id===state.dream?null:d.id;state.ready=dreamReady(d);save();refreshBar();render(true);};
                grid.append(b);
            }
            kids.push(grid);
        }

        const savingsAt=kids.length;
        const growth=piggyGrowth(state.piggy);
        // Копилка картинками: сколько внутри, сколько прибавится за ночь, положить и забрать.
        // Слова остаются в title/aria-label для взрослого и голоса.
        const grows='Каждый новый день копилка прибавляет '+Math.round(economyRules.piggyRate*100)+'%. '+(growth>0?'Завтра будет +'+coin(growth)+'.':'Положи монеты, чтобы она росла.');
        const night=el('span',{className:'eco-night'+(growth>0?'':' off'),title:grows},picture('sleep'),el('b',{textContent:'+'+coin(growth)}));
        night.setAttribute('role','img');night.setAttribute('aria-label',grows);
        const box=el('div',{className:'eco-piggy'},picture('piggy'),el('b',{className:'eco-sum',textContent:coin(state.piggy)}),night);
        box.setAttribute('role','group');box.setAttribute('aria-label','В копилке');
        kids.push(box);
        const pig=el('div',{className:'eco-pig'}),half=Math.floor(family.coins/2);
        const put=n=>transfer(Math.min(n,family.coins));
        const act=(say,from,to,sum,fn,off)=>{
            const b=el('button',{type:'button',className:'ui-btn',title:say},picture(from),el('i',{textContent:'➜'}),picture(to),el('b',{textContent:coin(sum)}));
            b.setAttribute('aria-label',say);b.disabled=off;b.onclick=fn;pig.append(b);
        };
        // Одинаковые суммы не повторяем: с пятью монетами «10», «50» и «половина» — почти одно и то же.
        for(const n of new Set([Math.min(family.coins,10),Math.min(family.coins,50),half].filter(n=>n>0)))
            act('Положить '+coin(n),'coins','piggy',n,()=>put(n),false);
        if(!family.coins)act('Положить '+coin(10),'coins','piggy',10,()=>{},true);
        act('Забрать всё','piggy','coins',state.piggy,()=>transfer(-state.piggy),!state.piggy);
        kids.push(pig);
        const marketAt=kids.length;
        // «Рынок»: что ждут кафе, пекарня, магазин и стройка — картинка товара, сколько нужно и цена.
        // Цена та же, что в «Телефон → Продажа» (earth.sellPrice): один товар — одна цена.
        if(earth.orders){
            const grid=el('div',{className:'eco-orders'});
            for(const q of earth.orders().slice(0,8)){
                const n=earth.quantity(q.id);
                const tile=el('div',{className:'eco-order'+(n?' have':'')},
                    el('img',{className:'eco-buyer',src:buyerPic(q.buyer),alt:''}),goodPic(q.id),
                    el('span',{className:'eco-need',textContent:'× '+q.need}),el('b',{textContent:coin(q.price)}));
                if(n)tile.append(el('span',{className:'eco-has',textContent:'🎒 '+n}));
                tile.setAttribute('aria-label',q.buyer+' · '+q.name+' × '+q.need+' · '+coin(q.price));tile.title=q.buyer+' · '+q.name;
                grid.append(tile);
            }
            if(grid.childElementCount)kids.push(grid);
        }
        const hot=el('div',{className:'eco-trend hot'},el('i',{textContent:'🔥'}));
        for(const id of hotGoods())hot.append(goodPic(id));
        hot.append(el('b',{textContent:'× 1,5'}));
        hot.title='Сегодня в полтора раза дороже · '+hotGoods().map(goodName).join(', ');
        kids.push(hot);
        const cheap=Object.keys(market).filter(id=>recent(id)>=economyRules.freeSales);
        if(cheap.length){
            const low=el('div',{className:'eco-trend low'},el('i',{textContent:'↓'}));
            for(const id of cheap)low.append(goodPic(id));
            low.append(el('b',{textContent:'⏳'}));
            low.title='Много продано — ненадолго дешевле: '+cheap.map(goodName).join(', ');
            kids.push(low);
        }
        const billsAt=kids.length;
        // «Счета»: картинка — за что, справа — сколько в день. Сверху заработано/потрачено сегодня.
        kids.push(el('div',{className:'eco-day'},
            el('span',{className:'up'},picture('coins'),el('b',{textContent:'+'+coin(state.today.earned)})),
            el('span',{className:'down'},picture('bag'),el('b',{textContent:'−'+coin(state.today.spent)}))));
        if(!parts.length)kids.push(el('div',{className:'eco-bill free'},picture('house'),el('b',{textContent:'✓ 0'})));
        else{
            for(const [t,n,pic] of parts){
                const r=el('div',{className:'eco-bill'},picture(pic||'house'),el('span',{textContent:t.replace(/^\S+\s/,'')}),el('b',{textContent:coin(n)}));
                r.title=t;kids.push(r);
            }
            kids.push(el('div',{className:'eco-bill total'},picture('mail'),el('span',{textContent:'☀️'}),el('b',{textContent:coin(daily)})));
        }
        kids.push(el('div',{className:'eco-bill '+(state.pending?'wait':'paid')},el('i',{textContent:state.pending?'⏳':'✅'}),
            el('span',{textContent:state.pending?'🧾':'🧾'}),el('b',{textContent:state.pending?coin(state.pending):'0'})));
        kids.at(-1).title=state.pending?'Ждёт оплаты: оплатится само из заработка':'Все счета оплачены';
        if(state.today.bill)kids.push(el('div',{className:'eco-bill paid'},el('i',{textContent:'✅'}),el('span',{textContent:'🧾'}),el('b',{textContent:'−'+coin(state.today.bill)})));
        const focused=panel.contains(document.activeElement)?document.activeElement:null;
        panel.replaceChildren(...kids);
        globalThis.WalkPanels?.pages(panel,kids[1],[
            ['piggy','Копилка',kids.slice(savingsAt,marketAt)],
            ['stars','Мечта',kids.slice(dreamsAt,savingsAt)],
            ['market','Рынок',kids.slice(marketAt,billsAt)],
            ['mail','Счета',kids.slice(billsAt)]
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
        pic=picture('coins');pic.id='eco-dream-pic';pic.hidden=true;pic.alt='Мечта';
        pic.addEventListener('click',e=>{e.stopPropagation();panel.hidden?show():hide();});
        wallet.after(pic);
    }
    function refreshBar(){
        if(!bar)return;
        const dream=economyDreams.find(d=>d.id===state.dream);
        bar.hidden=!dream;
        if(dream)bar.firstChild.style.width=dreamPart(dream)*100+'%';
        if(pic){
            pic.hidden=!dream;
            if(dream){
                const src=dreamSrc(dream.id);
                if(!pic.src.endsWith(src.slice(2)))pic.src=src;
                pic.classList.toggle('ready',dreamReady(dream));
            }
        }
    }

    // Мало монет: кошелёк мигает и подсказывает картинками, где заработать бесплатно.
    const lowLine=globalThis.GameBalance?.lowCoins??40;
    // Рыбалку советуем, только если есть удочка. Совсем без денег и инструментов — стрелки ведут к чернике
    // (зимой к доске с письмами): это бесплатный заработок.
    function lowNotice(){
        const winter=!!globalThis.WorldWeather?.winter,rod=!!family.tools?.rod&&!winter;
        walkNotice((winter?'':'🫐 ')+'✉️'+(rod?' 🎣':'')+' Мало монет',winter?'Разнеси письма в городе.':rod?'Собери чернику в лесу, разнеси письма в городе или порыбачь.':'Собери чернику в лесу или разнеси письма в городе.',4500);
        if(family.coins<12&&!family.tools?.rod)dispatchEvent(new CustomEvent('quest-guide',{detail:{count:winter?'letters':'got:bilberry'}}));
    }
    let wasLow=family.coins<lowLine;
    // Зашёл в игру уже без денег — подсказать картинками один раз, чуть позже, когда всё загрузится.
    if(wasLow)setTimeout(()=>{if(family.coins<lowLine)lowNotice();},12000);
    function watchLow(){
        const low=family.coins<lowLine;
        if(low&&!wasLow){
            wallet?.classList.remove('eco-low');void wallet?.offsetWidth;wallet?.classList.add('eco-low');
            lowNotice();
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
    if(globalThis.Wallet?.piggy)setTimeout(()=>applyServer(globalThis.Wallet.piggy),0);
    const api={serverPiggy:applyServer,get state(){return state;},price,sold,note,badge,hotGoods,assets,billParts,show,hide,tick,dreams:economyDreams,rules:economyRules};
    globalThis.Economy=api;
    return api;
}
