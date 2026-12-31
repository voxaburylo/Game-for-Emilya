'use strict';

// A single action can finish a quest, fulfil a wish and pay out at once.
// Keep each message readable without stacking cards across the play area.
const walkNotice=(()=>{
    const pending=[];
    let card,host,timer=null,started;
    const now=()=>Date.now();
    function update(){
        if(!pending.length)return;
        const item=pending[0];
        // CSS прячет всю зону при открытии окна. Отсчёт идёт только на экране.
        if(document.hidden||(host&&!host.getClientRects().length)){
            if(!card.hidden){
                clearTimeout(timer);timer=null;
                item.ms=Math.max(0,item.ms-(now()-started));
                card.hidden=true;
            }
            return;
        }
        if(timer!==null)return;
        card.onclick=item.open;   // заявка в друзья: нажал — открылось окно друзей
        card.firstChild.textContent=item.title;
        card.lastChild.textContent=item.detail;
        card.hidden=false;
        started=now();
        timer=setTimeout(next,item.ms);
    }
    function next(){
        card.hidden=true;
        pending.shift();
        timer=pending.length?setTimeout(()=>{timer=null;update();},150):null;
    }
    // open — что сделать по нажатию. Такая новость важнее наград: идёт следующей и не теряется в очереди.
    return (title,detail='',ms=3500,open=null)=>{
        if(!card){
            host=document.getElementById?.('hud-activity');
            card=document.createElement('div');
            card.id='quest-toast';card.hidden=true;
            card.setAttribute('role','status');
            card.setAttribute('aria-atomic','true');
            card.append(document.createElement('b'),document.createElement('span'));
            card.addEventListener?.('click',()=>{if(!card.hidden){clearTimeout(timer);next();}});   // нажал — убрал
            (host||document.body).append(card);
            if(host){
                new ResizeObserver(update).observe(host);
                document.addEventListener('visibilitychange',update);
            }
        }
        if(pending.some(n=>n.title===title&&n.detail===detail))return;
        // Пока открыто окно или едет машина, новости копятся. Показываем только две последние.
        if(pending.length>2){const old=pending.findIndex((n,i)=>i&&!n.open);if(old>0)pending.splice(old,1);}
        const item={title,detail,open,ms:ms<5000?Math.min(ms,3000):ms};
        if(open&&pending.length)pending.splice(1,0,item);else pending.push(item);
        if(pending.length===1)update();
    };
})();

// Ответ на действие в открытом диалоге нужен сразу, в самом окне.
function walkFeedback(panel,text,ms){
    if(!panel.open){walkNotice(text,'',ms);return;}
    panel.querySelector('.hud-feedback')?.remove();
    const note=document.createElement('p');
    note.className='hud-feedback';note.setAttribute('role','status');note.textContent=text;
    panel.firstElementChild.after(note);
    note.scrollIntoView({block:'nearest'});
    setTimeout(()=>note.remove(),ms);
}

// Окно над точкой касания должно остаться в игре после поворота экрана,
// смены названия действия или появления новой строки.
function placeWalkPopup(el,x,y){
    // После pointerup на сцене телефон может отправить click уже на кнопку
    // под пальцем. Для выбора нужен новый жест в меню. Клавиатура работает сразу.
    let pressed=false;
    const start=()=>{pressed=true;};
    function guard(e){
        if(e.detail&&!pressed){e.preventDefault();e.stopImmediatePropagation();}
        pressed=false;
    }
    el.addEventListener('pointerdown',start,true);
    el.addEventListener('click',guard,true);
    function layout(){
        const w=el.offsetWidth,h=el.offsetHeight;
        el.style.left=`clamp(var(--hud-left), ${x-w/2}px, calc(100vw - var(--hud-right) - ${w}px))`;
        el.style.top=`clamp(calc(var(--hud-top) + 58px), ${y-h-12}px, calc(100dvh - var(--above-dock) - ${h}px))`;
    }
    layout();
    const observer=typeof ResizeObserver!=='undefined'?new ResizeObserver(layout):null;
    observer?.observe(el);
    return ()=>{
        observer?.disconnect();
        el.removeEventListener('pointerdown',start,true);
        el.removeEventListener('click',guard,true);
    };
}

// Keep the same plant as the touch target when two projected canopies
// overlap. A little extra clearance is needed to reveal a new shortcut.
function harvestTargets(beds,position,visible){
    const score=b=>Math.hypot(b.x-position.x,b.z-position.z)-(visible.has(b)?1.5:0);
    return beds.sort((a,b)=>score(a)-score(b)).slice(0,8)
        .sort((a,b)=>Number(visible.has(b))-Number(visible.has(a))||a.z-b.z||a.x-b.x);
}
function lifeHud(earth,garden,walkTo,react=()=>{}){
    const find=id=>document.getElementById(id);
    const panel=find('cell-actions'), list=find('action-list'),title=find('action-title');
    const goals=find('goals-panel'),goalsToggle=find('goals-toggle'),goalsClose=find('goals-close');
    const profile=find('hero-panel'),menu=find('life-menu'),summary=menu.querySelector('summary');
    const family=earth.family, format=n=>n.toLocaleString('ru-RU');
    const hero=ResidentChoice.selected;
    const heroName=ResidentChoice.names?.[hero]||hero;
    const heroCard=typeof ResidentChoice!=='undefined'&&ResidentChoice.card?.name&&ResidentChoice.card;
    find('hero-name').textContent=heroCard?.name||heroName;find('hero-face').src=heroCard?.portrait||(typeof ResidentChoice!=='undefined'&&ResidentChoice.portrait(hero))||(typeof ResidentFace!=='undefined'&&ResidentFace.portrait(hero))||'models/'+hero+'-portrait.jpg?v=people7';
    // Звіряємо показаний баланс, без синхронізації гаманця з іншого пристрою.
    const audibleCoins=()=>family.coins-(globalThis.walletServerShift||0);
    let lastCoins;
    let areaSeeds=false,cell=null,lastSecond=-1,lastRevision=-1,refreshMarkers=0;
    const pins=new Map(),shownPins=new Set();
    let stopLayout;
    let visibleBeds=[];
    function close(){
        stopLayout?.();stopLayout=null;
        panel.hidden=true;cell=null;areaSeeds=false;
    }
    function announce(message){
        const hint=find('hint');hint.textContent=message;hint.hidden=false;
    }
    function row(label,detail,art,fn,disabled=false){
        const b=document.createElement('button'),small=document.createElement('small');
        b.type='button';b.setAttribute('data-art',art);b.append(label);small.textContent=detail;b.append(small);
        b.disabled=disabled;b.onclick=()=>{close();fn();};list.append(b);return b;
    }
    const owns=b=>!globalThis.landOwns||globalThis.landOwns(b.x,b.z);
    const current=b=>owns(b)&&earth.bedAt(b.x,b.z)===b;
    const changedPlot=()=>announce('Огород изменился. Выбери грядку снова.');
    const dry=b=>b.crop&&b.covered&&!b.dead&&earth.growth(b)<1&&!earth.waterWait(b);
    // One connected plot for watering, harvesting and filling. A corner
    // contact or somebody else's bed cannot connect two separate gardens.
    function neighbours(first){
        const plot=[first],seen=new Set(plot);
        for(const b of plot){
            for(const [dx,dz] of [[1,0],[-1,0],[0,1],[0,-1]]){
                const n=earth.bedAt(b.x+dx,b.z+dz);
                if(n&&!seen.has(n)&&owns(n)){seen.add(n);plot.push(n);}
            }
        }
        return plot;
    }
    function waterPlot(plot){
        if(!plot.every(current))return changedPlot();
        const queue=plot.filter(dry);
        if(!queue.length)return announce('Сейчас полив не нужен.');
        if(globalThis.objectActs)return globalThis.objectActs.water(queue);
        for(const b of queue)if(!earth.water(b.x,b.z))return announce('Не удалось сохранить полив.');
    }
    function fillPlot(beds,point){
        if(!beds.every(current))return changedPlot();
        const snapshot=beds.map(b=>({crop:b.crop,planted:b.planted,covered:b.covered}));
        function fill(){
            if(beds.some((b,i)=>!current(b)||b.crop!==snapshot[i].crop||
                b.planted!==snapshot[i].planted||b.covered!==snapshot[i].covered))return changedPlot();
            if(!earth.fillBeds(beds))announce('Не удалось засыпать грядки. Посадки на месте.');
        }
        const planted=beds.filter(b=>b.crop);
        if(!planted.length&&beds.length===1)return fill();
        // row() closed the old menu and cleared cell. Keep this choice stable
        // while the growth clock advances, even if another bed becomes ripe.
        const previous=menuPoint;
        title.textContent=beds.length>1?'Засыпать весь огород?':'Засыпать грядку?';
        list.className='';list.replaceChildren();
        const back=row('Оставить','Вернуться',planted.length?'harvest-'+planted[0].crop:'arrow',()=>{
            open(point,{clientX:previous.x,clientY:previous.y});
        });
        const loss=planted.length?'Потеря посадок · '+planted.length:'Вернуть траву';
        row('Да, засыпать',loss,'garden-soil',fill).classList.add('remove-crop');
        panel.hidden=false;panel.scrollTop=0;
        stopLayout=placeWalkPopup(panel,previous.x,previous.y);
        back.focus({preventScroll:true});
    }
    // Второй шаг «Засыпать»: картинка-сетка показывает, сколько клеток уйдёт.
    function fillChoice(bed,plot,p){
        if(plot.length<2)return fillPlot([bed],p);
        const previous=menuPoint;
        title.textContent='Засыпать';list.className='';list.replaceChildren();
        const back=row('Оставить','Вернуться',bed.crop?'harvest-'+bed.crop:'arrow',()=>open(p,{clientX:previous.x,clientY:previous.y}));
        const scope=(b,n)=>{b.classList.add('remove-crop');b.dataset.scope=n;return b;};
        scope(row('Засыпать грядку',bed.crop?'Убрать растение':'Вернуть траву','garden-soil',()=>fillPlot([bed],p)),'one');
        scope(row('Засыпать участок','Выбрать грядки','garden-soil',here(()=>garden.selectArea('fillBeds',p))),'some');
        scope(row('Засыпать весь огород','Грядок · '+plot.length,'garden-soil',()=>fillPlot(plot,p)),'all');
        panel.hidden=false;panel.scrollTop=0;
        stopLayout=placeWalkPopup(panel,previous.x,previous.y);
        back.focus({preventScroll:true});
        function here(fn){return ()=>current(bed)?fn():changedPlot();}
    }
    function drawMenu(){
        const p=cell,bed=earth.bedAt(p.x,p.z);
        title.textContent=bed?(gardenCrops[bed.crop]?.name||(areaSeeds?'Засеять площадь':'Посадить на грядке')):'Участок';
        const block=earth.foundationAt(p.x,p.z);
        if(block)title.textContent=Object.hasOwn(floorMaterials,block.floor)?floorMaterials[block.floor]:foundationMaterials[foundationFinish(block)].title;
        list.className=bed&&!bed.crop?'seed-catalog':'';
        list.replaceChildren();
        if(earth.pileAt(p.x,p.z)){
            title.textContent='Брёвна';row('Подобрать','3 бревна','yard-lumber',()=>garden.pickup(p));return;
        }
        if(earth.treeAt(p.x,p.z)){
            title.textContent='Дерево';
            if(family.tools.axe)row('Срубить дерево','3 бревна · ₵ '+3*logSale+' при продаже','yard-axe',()=>garden.chop(p));
            else row('Купить топор','В инструменты · ₵ '+handTools.axe.price,'yard-axe',()=>garden.showPage('tools'));
            return;
        }
        if(bed&&!owns(bed)){
            row('Чужой участок','Выбери свою грядку','garden-soil',()=>{},true);
        }else if(bed&&globalThis.WorldWeather?.winter){
            title.textContent='❄️ Грядка взимку';list.className='';
            // Спелое под снегом можно собрать: оно созрело ещё до зимы.
            if(bed.crop&&bed.covered&&!bed.dead&&earth.growth(bed)>=1)
                row('Собрать урожай','Из-под снега · +1 в запасы','harvest-'+bed.crop,()=>current(bed)?garden.startAt(p,'harvest'):changedPlot());
            else row('До весни','Земля замерзла','garden-soil',()=>{},true);
            row('Засыпать грядку',bed.crop?'Убрать растение':'Вернуть траву','garden-soil',()=>fillPlot([bed],p));
        }else if(bed){
            const here=fn=>()=>current(bed)?fn():changedPlot();
            const plot=areaSeeds?null:neighbours(bed);
            // Пустая грядка: сначала семена — это то, зачем её касаются (T4 №8).
            if(!bed.crop&&!bed.hard)for(const [id,c] of Object.entries(gardenCrops)){
                const button=row(c.name,'₵ '+c.price+' · '+cropSeconds(id)+' с',c.seedArt||'harvest-'+id,
                    here(areaSeeds?()=>garden.selectArea(id,p):()=>garden.startAt(p,id)),family.coins<c.price);
                button.className='seed-option';
                button.setAttribute('aria-label',(areaSeeds?'Засеять площадь':'Посадить')+' · '+c.name+', ₵ '+c.price+' за клетку, рост '+cropSeconds(id)+' с');
            }
            // Уход (garden-care.js): сорняки, жуки, сухое растение, слёжанная земля, компост.
            const care=globalThis.gardenCare,tendRow=(kind,label,detail,art)=>row(label,detail,art,here(()=>care.run(kind,[bed])));
            if(care){
                if(bed.dead)tendRow('clear','Убрать сухое','Засохло без воды','garden-barrow');
                if(bed.bugs)tendRow('bugs','Собрать жуков','Жуки едят листья','garden-shears');
                if(bed.weeds)tendRow('weed','Прополоть','Сорняков · '+bed.weeds,'garden-rake');
                if(bed.hard)tendRow('loosen','Взрыхлить','Земля слежалась','garden-spade');
            }
            // Одно «Полить» и одно «Собрать» с одной картинкой, без пары-двойника (T4 №7).
            const thirsty=plot?plot.filter(dry):[];
            const waterAll=thirsty.length>1||thirsty.length===1&&thirsty[0]!==bed;
            const ripe=plot?.find(b=>b!==bed&&b.crop&&!b.dead&&b.covered&&earth.growth(b)>=1);
            if(bed.crop&&!bed.dead){
                const seconds=Math.max(0,Math.ceil((1-earth.growth(bed))*cropSeconds(bed.crop)));
                if(seconds===0&&bed.covered){
                    row('Собрать урожай','3 с · +1 в запасы · +5 опыта','harvest-'+bed.crop,here(()=>garden.startAt(p,'harvest')));
                }else{
                    row('Растёт',seconds+' с до сбора','harvest-'+bed.crop,()=>{},true);
                    if(bed.covered&&!waterAll){
                        const wait=Math.ceil(earth.waterWait(bed)/1000);
                        row(wait?'Полито':'Полить',wait?'Через '+wait+' с':'Вырастет быстрее','garden-watering-can',
                            ()=>waterPlot([bed]),!!wait);
                    }
                    if(ripe)row('Собрать участок','Только спелые','harvest-'+ripe.crop,here(()=>garden.selectArea('harvest',p)));
                }
            }else if(ripe)row('Собрать участок','Только спелые','harvest-'+ripe.crop,here(()=>garden.selectArea('harvest',p)));
            if(waterAll)row('Полить весь огород','Грядок · '+thirsty.length,'garden-watering-can',()=>waterPlot(plot));
            if(care&&!bed.fed&&!bed.dead&&(!bed.crop||earth.growth(bed)<1))
                row('Компост','Быстрее растёт · ₵ '+earth.compostPrice,'garden-barrow',here(()=>care.run('feed',[bed])),family.coins<earth.compostPrice);
            if(!areaSeeds&&!bed.crop&&!bed.hard){
                row('Засеять площадь',earth.level()<3?'С уровня 3':'Выбрать культуру','garden-planter',
                    here(()=>open(p,{clientX:menuPoint.x,clientY:menuPoint.y},true)),earth.level()<3);
            }
            // Убрать грядку — одна красная строка в самом низу; сколько засыпать,
            // выбирается на втором шаге картинками «одна / несколько / все клетки».
            if(plot)row('Засыпать','Убрать грядки','garden-soil',here(()=>fillChoice(bed,plot,p))).classList.add('remove-crop');
        }else if(!earth.landscapeAt(p.x,p.z)&&earth.workable(p.x,p.z)){
            if(globalThis.WorldWeather?.winter){
                row('❄️ Земля замерзла','Садити можна навесні','garden-soil',()=>{},true);return;
            }
            if(!family.tools.spade)row('Купить лопату','В инструменты · ₵ '+handTools.spade.price,'garden-spade',()=>garden.showPage('tools'));
            else {
                row('Вскопать','3 с · +2 опыта','garden-spade',()=>garden.startAt(p,'dig'));
                // Фруктовые деревья (plant-life.js): саженец растёт ~15 мин, потом можно трясти.
                const orchard=globalThis.orchard;
                if(orchard?.canPlant(Math.round(p.x),Math.round(p.z)))for(const [id,k] of Object.entries(orchard.kinds))
                    row('Посадить: '+k.name.toLowerCase(),'Саженец · ₵ '+k.price+' · растёт '+Math.round(k.grow/60e3)+' мин','harvest-'+k.fruit,()=>orchard.plantAt(p,id),family.coins<k.price);
                row('Вскопать площадь',earth.level()<2?'С уровня 2':'Выделить клетки','garden-soil',()=>garden.selectArea('dig',p),earth.level()<2);
            }
        }
        // Ходьба только джойстиком: пункта «Идти сюда» больше нет (19.12).
    }
    let menuPoint;
    function open(p,event,area=false){
        areaSeeds=area;menuPoint={x:event.clientX,y:event.clientY};
        cell={x:Math.round(p.x),z:Math.round(p.z)};
        closeMenu();hidePantry();closeGoals();closeStats();drawMenu();
        // Пустая земля: делать там нечего, меню не открываем.
        if(!list.children.length){close();return;}
        panel.hidden=false;
        stopLayout?.();panel.scrollTop=0;
        stopLayout=placeWalkPopup(panel,event.clientX,event.clientY);
    }
    const toggle=find('hero-toggle'),phone=find('sale-phone');
    const pantry=find('produce'),detail=find('pantry-detail'),note=find('food-note'),sales=find('sale-stock');
    const stockItems={...foodStock,...handTools,log:{name:'Бревно',sale:logSale}};
    const art={rod:'fishing-rod',spade:'garden-spade',axe:'yard-axe',log:'yard-lumber',...Object.fromEntries([...Object.keys(gardenCrops),...Object.keys(wildGoods)].map(id=>[id,'harvest-'+id])),fish:'fishing-silver-fish',
        egg:'kitchen-eggs',perch:'catch-perch',salmon:'catch-salmon',catfish:'catch-catfish',trout:'fishing-trout',bream:'catch-bream',carp:'catch-carp',pike:'catch-pike',zander:'catch-zander',roach:'catch-roach',crucian:'catch-crucian'};
    // Готовые блюда — те же картинки, что в книге рецептов (icons/dishes, tools/icon-studio/dishes.py).
    for(const id of Object.keys(family.cooked||{}))art[id]='dish-'+id;
    // Та же картинка товара для окна «Рынок» в кошельке (economy.js).
    const sellPrice=id=>earth.sellPrice?earth.sellPrice(id):salePrice(id);
    globalThis.goodArt=id=>art[id]||foodStock[id]?.art||'kitchen-meal';
    const groups=[['Урожай',{...gardenCrops,...wildGoods}],['Ферма',farmGoods],['Улов',fishStock],['Готовые блюда',family.cooked],['Материалы',{log:true}],['Инструменты',handTools]];
    let selected=null,visibleSatiety=-1,stockKey=null;
    const care=find('hero-care'),heroTab=find('show-hero'),packTab=find('show-pack');
    const pinsKey='riverside.walk.favourites.v1.'+hero, favourites=new Set();
    try{
        const saved=JSON.parse(localStorage.getItem(pinsKey));
        if(Array.isArray(saved))for(const id of saved)if(Object.hasOwn(stockItems,id))favourites.add(id);
    }catch{}
    function pin(id){
        if(favourites.has(id))favourites.delete(id);else favourites.add(id);
        try{localStorage.setItem(pinsKey,JSON.stringify([...favourites]));}catch{}
        stockKey=null;inventory();renderDetail();
        find('pack-pin')?.focus();
    }
    const tiles=new Map();
    find('satiety-hero').textContent=heroName;
    function hidePantry(){
        globalThis.ModelView?.leaveHero();
        profile.hidden=true;toggle.setAttribute('aria-expanded','false');
    }
    let bagGroup=null,fromCatalog=false;
    function dismissPantry(){
        hidePantry();(fromCatalog?find('design'):toggle).focus();
    }
    function closeGoals(restoreFocus=false){
        if(goals.hidden)return;
        goals.hidden=true;goalsToggle.setAttribute('aria-expanded','false');
        if(restoreFocus)goalsToggle.focus();
    }
    function closeMenu(){
        if(menu.open)menu.open=false;
    }
    function closeCatalog(){
        if(!find('landscape-menu').hidden)garden.closeCatalog();
    }
    function closeStats(target){
        if(!target?.closest('#wallet'))document.querySelector('#economy-panel:not([hidden]) .eco-close')?.click();
        if(!target?.closest('#skills-open'))document.querySelector('#skills-panel:not([hidden]) .ui-icon-btn')?.click();
    }
    function closeActions(){
        closeMenu();closeGoals();hidePantry();close();
    }
    menu.addEventListener('toggle',()=>{
        if(!menu.open)return;
        close();closeGoals();hidePantry();closeCatalog();closeStats();
    });
    document.addEventListener('ui-mode',()=>{
        closeActions();closeStats();
    });
    function onStats(e){
        if(e.type==='keydown'&&e.key!=='Enter'&&e.key!==' ')return;
        closeActions();closeCatalog();closeStats(e.target);
    }
    find('family-bar').addEventListener('click',onStats,true);
    find('family-bar').addEventListener('keydown',onStats,true);
    find('close-actions').onclick=close;
    document.addEventListener('pointerdown',e=>{
        if(!menu.contains(e.target)&&!e.target.closest('#help-book,#perf-dialog'))closeMenu();
        if(!panel.contains(e.target))close();
        if(!goals.contains(e.target)&&!goalsToggle.contains(e.target))closeGoals();
        if(!profile.hidden&&!phone.open&&!profile.contains(e.target)&&!toggle.contains(e.target))hidePantry();
    },true);
    document.addEventListener('keydown',e=>{
        if(e.key!=='Escape'||e.defaultPrevented||document.querySelector('dialog[open]'))return;
        if(menu.open){e.preventDefault();closeMenu();summary.focus();}
        else if(!goals.hidden){e.preventDefault();closeGoals(true);}
        else if(!profile.hidden){e.preventDefault();bagBack();}
        else if(!panel.hidden){e.preventDefault();close();}
    });
    goalsClose.onclick=()=>closeGoals(true);
    goalsToggle.onclick=()=>{
        if(!goals.hidden){closeGoals(true);return;}
        closeMenu();closeCatalog();close();hidePantry();closeStats();
        goals.hidden=false;goalsToggle.setAttribute('aria-expanded','true');
        goals.scrollTop=0;goalsClose.focus();
    };
    const jobButton=find('garden-job-action');
    jobButton.onclick=()=>{
        const claiming=family.workStart!==null;
        const ok=claiming?earth.collectPay():earth.takeWork();
        find('job-note').textContent=ok?(claiming?'Оплата получена · ₵ '+ok:'Заказ принят.'):'Действие недоступно.';
        updateJob();
    };
    function updateJob(){
        const active=family.workStart!==null,count=earth.workProgress(),total=gardenContract.cells;
        find('job-progress').textContent=active?'🪏 / 🥕 '+count+' из '+total+' · ₵ '+earth.dailyPay('garden',gardenContract.pay):'Вскопай или собери урожай: '+total+' · ₵ '+earth.dailyPay('garden',gardenContract.pay);
        jobButton.disabled=active&&count<total;
        jobButton.textContent=active?(count===total?'Получить оплату':'Заказ в работе'):'Взять заказ';
    }
    function showPack(group=null){
        globalThis.ModelView?.leaveHero();
        care.hidden=true;heroTab.setAttribute('aria-pressed','false');packTab.setAttribute('aria-pressed','true');
        bagGroup=group;selected=null;stockKey=null;note.textContent='';
        inventory();profile.scrollTop=0;find('pantry-scroll').scrollTop=0;
    }
    function showHero(){
        showPack();
        care.hidden=false;heroTab.setAttribute('aria-pressed','true');packTab.setAttribute('aria-pressed','false');
        find('pantry-title').textContent=find('hero-name').textContent;
        find('care-photo').src=find('hero-face').src;
        globalThis.ModelView?.showHero();
    }
    function openBag(catalog=false,group=null,personal=false){
        fromCatalog=catalog;
        closeMenu();closeCatalog();close();closeGoals();closeStats();
        profile.hidden=false;toggle.setAttribute('aria-expanded','true');
        heroTab.hidden=globalThis.Mood?.needs?.clean==null;
        find('pack-face').src=find('hero-face').src;
        if(personal&&!heroTab.hidden)showHero();else showPack(group);
        find('pantry-close').focus();
    }
    heroTab.onclick=showHero;
    packTab.onclick=()=>showPack();
    toggle.onclick=()=>{if(profile.hidden)openBag(false,null,true);else dismissPantry();};
    document.querySelector('[data-open="bag"]').onclick=()=>openBag(true);
    find('open-catch').onclick=()=>openBag(true,'Улов');
    care.onclick=event=>{
        const key=event.target.closest('button[data-care]')?.dataset.care;
        if(!key)return;
        if(key==='food'){showPack('Перекус');find('bag-up').focus();return;}
        if(!globalThis.objectActs?.care)return;
        const item=globalThis.objectActs.care(key);
        if(item){hidePantry();item();return;}
        // Чего не хватает — картинкой с ценой. Сами не покупаем: нажатие открывает
        // нужную полку магазина. Без кровати можно ещё и вздремнуть на месте.
        const shop=globalThis.furnitureShop,tiles=document.createElement('div');tiles.className='care-need';
        const tile=(art,src,label,text,run)=>{
            const b=document.createElement('button');b.type='button';b.title=label;b.setAttribute('aria-label',label);
            const img=document.createElement('img');img.alt='';img.src=src;b.append(img,text);
            b.onclick=()=>{hidePantry();run();};b.dataset.need=art;tiles.append(b);
        };
        const [id,shelf,label]={toilet:['bath_toilet','bath','Купить унитаз'],clean:['shower_cabin','bath','Купить душ'],
            sleep:['GothicBed_01','bedroom','Купить кровать']}[key];
        tile('buy','icons/furniture/'+id+'.webp',label,'₵ '+(shop?.priceOf?.(id)??''),()=>globalThis.buildMenu.shelf(shelf));
        if(key==='sleep')tile('nap','icons/pics/sleepy.webp','Вздремнуть здесь','',()=>globalThis.Mood.sleep());
        note.replaceChildren(tiles);
        tiles.scrollIntoView?.({block:'nearest'});
    };
    function bagBack(){
        if(selected){showShelf();return;}
        if(bagGroup!==null){
            const previous=bagGroup;bagGroup=null;stockKey=null;inventory();
            (pantry.querySelector('[data-stock-group="'+previous+'"]')||find('pantry-close')).focus();return;
        }
        dismissPantry();if(fromCatalog)garden.showPage('root','bag');
    }
    find('bag-up').onclick=bagBack;
    find('pantry-close').onclick=dismissPantry;
    function showShelf(){
        const last=selected;selected=null;note.textContent='';renderDetail();
        (tiles.get(last)||find('pantry-close')).focus();
    }
    find('pantry-back').onclick=showShelf;
    function use(id,action,count=1,paid=0){
        const before=earth.satiety(hero),ok=action==='sell'?earth.sellMany(id,count,hero,paid):earth.useFood(id,action,hero);
        if(!ok)globalThis.GameAudio?.cue?.('error');
        if(ok&&action==='eat')react(Object.hasOwn(fishStock,id)?'sad':'smile');
        const result=action==='sell'?'Продано'+(count>1?' × '+count:'')+' · +₵ '+paid:
            'Сытость +'+(earth.satiety(hero)-before);
        (action==='sell'?find('sale-note'):note).textContent=ok?result:'Сейчас это недоступно.';
        inventory();
        if(action==='sell'){
            (sales.querySelector('[data-sale="'+id+'"]')||sales.querySelector('button')||find('phone-close')).focus();
        }else (selected?find('pantry-back'):find('pantry-close')).focus();
    }
    function renderDetail(){
        pantry.hidden=!!selected;detail.hidden=!selected;
        find('bag-up').hidden=!!selected||(bagGroup===null&&!fromCatalog);
        if(!selected)return;
        const id=selected,isRaw=Object.hasOwn(fishStock,id),actions=find('food-actions');
        find('food-picture').setAttribute('data-art',art[id]);
        find('food-name').textContent=stockItems[id].name;
        find('food-count').textContent='В запасе: '+earth.quantity(id);
        actions.replaceChildren();
        const fav=document.createElement('button');fav.type='button';fav.id='pack-pin';
        fav.setAttribute('aria-pressed',String(favourites.has(id)));
        fav.textContent=favourites.has(id)?'★ В избранном':'☆ В избранное';
        fav.onclick=()=>pin(id);actions.append(fav);
        function action(label,fn,primary=false,disabled=false,picture=''){
            const button=document.createElement('button');button.type='button';button.className=primary?'food-primary':'food-secondary';
            button.textContent=label;
            if(picture){const img=document.createElement('img');img.src=picture;img.alt='';button.classList.add('food-pic');button.prepend(img);}
            button.disabled=disabled;button.onclick=fn;actions.append(button);
        }
        if(Object.hasOwn(handTools,id)){
            action(handTools[id].use,()=>{hidePantry();garden.useTool(id);},true);return;
        }
        if(id==='log'){
            action('Сделать мебель',()=>{hidePantry();globalThis.woodShop?.open();},true,!globalThis.woodShop);
            const price=document.createElement('p');price.textContent='Цена продажи — ₵ '+sellPrice('log')+' за штуку. Продать: «Продажа через телефон».';actions.append(price);return;}
        // Рыбу готовят на плите (22.12: раньше она жарилась прямо в рюкзаке). Нет плиты — вот она в магазине.
        if(isRaw&&globalThis.objectActs?.cookHelp){
            const have=globalThis.objectActs.cookPlace(),price=globalThis.furnitureShop?.priceOf?.('electric_stove');
            action('Приготовить'+(have||price==null?'':' · ₵ '+price),()=>{hidePantry();globalThis.objectActs.cookHelp(id);},true,false,
                have?'icons/acts/cook.webp':'icons/furniture/electric_stove.webp');
        }
        if(earth.nutrition(id)>0){
            const gain=Math.min(100-visibleSatiety,earth.nutrition(id));
            action(gain?(isRaw?'Съесть без готовки':'Съесть')+' · +'+gain+' сытости':'Сытость полная',()=>use(id,'eat'),!isRaw,!gain,'icons/acts/eat.webp');
            if(Object.hasOwn(wildGoods,id)||Object.hasOwn(gardenCrops,id)){const price=document.createElement('p');price.textContent='Цена продажи — ₵ '+sellPrice(id)+' за штуку.'+(globalThis.Economy?.note(id)||'');actions.append(price);}
        }else{
            const price=document.createElement('p');price.textContent='Цена продажи — ₵ '+sellPrice(id)+' за штуку.'+(globalThis.Economy?.note(id)||'');actions.append(price);
        }
    }
    function inventory(){
        const current=earth.satiety(hero),satietyChanged=current!==visibleSatiety;
        visibleSatiety=current;find('satiety').textContent=current+' / 100';find('satiety-meter').value=current;
        const key=bagGroup+'/'+Object.keys(stockItems).map(id=>earth.quantity(id)).join(',');
        find('pantry-title').textContent=care.hidden?(bagGroup||'Рюкзак'):find('hero-name').textContent;
        find('bag-up').hidden=!!selected||(bagGroup===null&&!fromCatalog);
        if(selected&&earth.quantity(selected)===0)selected=null;
        if(key!==stockKey){
            stockKey=key;tiles.clear();pantry.replaceChildren();sales.replaceChildren();
            const covers=['harvest-carrot','kitchen-eggs','catch-perch','menu-dishes','yard-lumber','menu-tools'];
            let hasSales=false;
            const snack=bagGroup==='Перекус';
            const quick=document.createElement('div');quick.className='pantry-grid';
            if(snack)pantry.append(quick);
            for(const [index,[label,stock]] of groups.entries()){
                const ids=Object.keys(stock).filter(id=>earth.quantity(id)>0);
                const count=ids.reduce((n,id)=>n+earth.quantity(id),0);
                const grid=document.createElement('div');grid.className='pantry-grid';
                if(bagGroup===null){
                    const group=document.createElement('button'),name=document.createElement('span'),qty=document.createElement('small');
                    group.type='button';group.className='pantry-tile';group.setAttribute('data-stock-group',label);
                    group.setAttribute('data-art',covers[index]);
                    group.classList.toggle('pack-empty',!count);
                    name.textContent=label;qty.textContent=String(count);group.append(name,qty);pantry.append(group);
                    group.onclick=()=>{bagGroup=label;note.textContent='';inventory();find('pantry-scroll').scrollTop=0;find('bag-up').focus();};
                }else if(bagGroup===label){
                    pantry.append(grid);
                    if(!ids.length)grid.textContent='Здесь пока пусто.';
                }
                for(const id of ids){
                    const spec=stockItems[id],count=earth.quantity(id);
                    const tile=document.createElement('button'),name=document.createElement('span'),quantity=document.createElement('small');
                    tile.type='button';tile.className='pantry-tile';tile.setAttribute('data-art',art[id]);
                    tile.setAttribute('aria-label',spec.name+', в запасе '+count);name.textContent=id==='fishCooked'?'Готовая рыба':spec.name;quantity.textContent='×'+count;
                    tile.append(name,quantity);
                    if(bagGroup===label){tiles.set(id,tile);grid.append(tile);}
                    if(snack&&earth.nutrition(id)>0||bagGroup===null&&favourites.has(id)){
                        tiles.set(id,tile);quick.append(tile);
                    }
                    tile.onclick=()=>{selected=id;note.textContent='';renderDetail();find('pantry-scroll').scrollTop=0;find('pantry-back').focus();};
                    if(Object.hasOwn(handTools,id))continue;
                    hasSales=true;
                    const sell=document.createElement('button'),price=document.createElement('b');
                    sell.type='button';sell.setAttribute('data-sale',id);sell.setAttribute('data-art',art[id]);sell.textContent=spec.name+' × '+count;
                    price.textContent='₵ '+sellPrice(id)+(globalThis.Economy?.badge(id)||'');sell.append(price);sell.onclick=()=>{
                        const sellSome=(n,total)=>{
                            if(!phone.open||earth.quantity(id)<n)return;
                            if(total!==earth.saleTotal(id,n)){
                                find('sale-note').textContent='Цена изменилась. Проверь её и выбери товар ещё раз.';
                                stockKey=null;inventory();return;
                            }
                            use(id,'sell',n,total);
                        };
                        if(!globalThis.sellAmount)return sellSome(1,earth.saleTotal(id,1));
                        globalThis.sellAmount({label:spec.name,art:art[id],have:earth.quantity(id),total:n=>earth.saleTotal(id,n),run:sellSome});
                    };
                    sales.append(sell);
                }
            }
            if(snack&&!quick.childElementCount)quick.textContent='Еда закончилась. Собери ягоды, овощи или поймай рыбу.';
            if(bagGroup===null&&quick.childElementCount){
                const title=document.createElement('b');title.textContent='Избранное';title.className='pack-fav';
                pantry.prepend(title,quick);
            }
            pantry.className=bagGroup===null?'bag-groups':'';
            if(!hasSales){
                // Без чтения: что можно собрать, стрелка, монеты.
                const row=document.createElement('div');row.className='sale-empty';row.title='Пока нечего продать.';
                for(const src of ['models/harvest-carrot.png','models/harvest-raspberry.png','../ui/toys/fish.webp','',"../ui/toys/coins.webp"]){
                    const pic=document.createElement(src?'img':'b');
                    if(src){pic.src=src;pic.alt='';}else pic.textContent='➜';
                    row.append(pic);
                }
                sales.append(row,Object.assign(document.createElement('small'),{textContent:'Пока нечего продать.'}));
            }
            const saleInfo=find('sale-info');if(saleInfo)saleInfo.hidden=!hasSales;   // «выбери, что продать» — только когда есть что
        }
        if(!selected||satietyChanged||detail.hidden||find('food-name').textContent!==stockItems[selected].name||
            find('food-count').textContent!==(globalThis.ukTr||String)('В запасе: '+earth.quantity(selected)))renderDetail();
    }
    function openPhone(){
        closeMenu();closeGoals();inventory();find('sale-note').textContent='';
        phone.dataset.page='market';
        globalThis.WalkPanels?.phone(phone);
        phone.showModal();
    }
    find('open-phone').onclick=openPhone;find('menu-phone').onclick=openPhone;
    find('phone-close').onclick=()=>phone.close();
    // «Люди» открывают своё окно: телефон перед этим убираем.
    find('phone-people')?.addEventListener('click',e=>{if(e.target.closest('button'))phone.close();},true);
    const thought=find('hero-thought'), picture=find('thought-picture'), smile=find('harvest-smile');
    const reducedMotion=globalThis.matchMedia?.('(prefers-reduced-motion: reduce)');
    const thoughtDuration=1650;
    let lastActivity='', lastThought=-Infinity, visibleUntil=0, greeted=false, previousPicked=family.picked;
    let motion=null;
    function showThought(art,time,point,celebrate=false){
        picture.setAttribute('data-art',art);
        smile.hidden=!celebrate;
        lastThought=time;
        visibleUntil=time+thoughtDuration;
        thought.hidden=false;
        thought.style.left=point.x+'px';
        thought.style.top=point.y+'px';
        motion?.cancel();
        const frames=reducedMotion?.matches ? [{opacity:0},{opacity:1,offset:.1},{opacity:1,offset:.86},{opacity:0}] : [
            {opacity:0,transform:'translate(-30%,-85%) scale(.76)'},
            {opacity:1,offset:.16,transform:'translate(-30%,-112%) scale(1.04)'},
            {opacity:1,offset:.26,transform:'translate(-30%,-110%) scale(1)'},
            {opacity:1,offset:.78,transform:'translate(-30%,-111%) scale(1)'},
            {opacity:0,transform:'translate(-30%,-132%) scale(.96)'}
        ];
        motion=thought.animate?.(frames,{duration:thoughtDuration,easing:'ease-out',fill:'both'});
    }
    function update(time,position,project,fishing){
        const action=garden.action;
        const activity=fishing?.biting?'fishing-float':action?.kind==='chop'?'yard-axe':action?.kind==='dig'?'garden-spade':action?.kind==='plant'?'garden-seeds':'';
        const harvested=family.picked>previousPicked && action?.kind==='harvest';
        if(harvested)react('smile');
        const newAction=activity && activity!==lastActivity;
        const shouldShow=newAction && (activity==='fishing-float'||lastThought===-Infinity||time-lastThought>2500);
        if(harvested||shouldShow||!greeted||time<visibleUntil){
            const point=project(position,2.15);
            if(point){
                if(harvested)showThought('harvest-'+action.crop,time,point,true);
                else if(shouldShow)showThought(activity,time,point);
                else if(!greeted){showThought('emotions-wave',time,point);lastThought=-Infinity;}
                greeted=true;
                thought.hidden=time>=visibleUntil;
                thought.style.left=point.x+'px';thought.style.top=point.y+'px';
            }else thought.hidden=true;
        }else thought.hidden=true;
        previousPicked=family.picked;
        lastActivity=activity;
        const sec=Math.floor(Date.now()/1000),changed=lastRevision!==earth.revision;
        if(changed){
            const balance=audibleCoins();
            if(lastCoins!=null&&balance!==lastCoins)globalThis.GameAudio?.cue?.(balance>lastCoins?'earn':'spend');
            lastCoins=balance;
            find('wallet').textContent='₵ '+format(family.coins);
            find('level').textContent='Ур. '+earth.level();
            find('xp').value=family.xp%50;find('xp').title=family.xp%50+' / 50 опыта';
            const level=earth.level(),unlock=find('next-unlock');
            unlock.hidden=level>=3;
            unlock.textContent=level===1?'Уровень 2 · вскапывание площади':'Уровень 3 · посев на площади';
            updateJob();
            if(!profile.hidden||phone.open)inventory();
        }
        if(!profile.hidden&&lastSecond!==sec&&earth.satiety(hero)!==visibleSatiety)inventory();
        if(cell&&(changed||(lastSecond!==sec&&earth.bedAt(cell.x,cell.z)?.crop)))drawMenu();
        if(changed||lastSecond!==sec||time>=refreshMarkers){
            refreshMarkers=time+1200;
            // Над огородом уже висит объёмный значок-корзина (garden-care.js):
            // второй, плоский кружок с тем же овощем не нужен (T4 №2).
            const nearest=globalThis.gardenCare?[]:harvestTargets([...earth.beds.values()].filter(b=>b.covered&&earth.growth(b)>=1&&
                Math.hypot(b.x-position.x,b.z-position.z)<40&&owns(b)),position,shownPins);
            visibleBeds=nearest;
            const keep=new Set(nearest);
            for(const [b,el] of pins)if(!keep.has(b)){el.remove();pins.delete(b);shownPins.delete(b);}
            for(const b of nearest)if(!pins.has(b)){
                const el=document.createElement('button');el.className='harvest-pin';const image=document.createElement('img');image.src=harvestImage(b.crop);image.alt='';
                el.append(image);
                el.setAttribute('aria-label','Сбор урожая · '+gardenCrops[b.crop].name);
                el.onclick=()=>{close();if(current(b))garden.startAt(b,'harvest');else changedPlot();};find('harvest-pins').append(el);pins.set(b,el);
            }
        }
        // A small fruit, but a full 42px touch target. At a distance the
        // visible bed keeps the shortcut. Each bed still has its own menu.
        const placed=[];
        // Keep nearby fruit off the resident's face, hand and watering can.
        // Use the projected height so the clearance follows zoom and tilt.
        const head=visibleBeds.length&&Number.isFinite(position.y)&&project(position,1.9);
        const feet=head&&project(position,.1);
        const clearance=feet?Math.max(14,Math.abs(feet.y-head.y)*.21):0;
        for(const b of visibleBeds){
            const el=pins.get(b),point=project(b);
            const margin=shownPins.has(b)?0:6;
            const onHero=feet&&point&&Math.abs(point.x-head.x)<clearance+15+margin&&
                point.y>head.y-margin&&point.y<feet.y+36+margin;
            el.hidden=!point||onHero||point.x<21||point.x>innerWidth-21||point.y<42||point.y>innerHeight||
                placed.some(p=>Math.abs(p.x-point.x)<43+margin&&Math.abs(p.y-point.y)<43+margin);
            if(el.hidden){shownPins.delete(b);continue;}
            if(!shownPins.has(b)&&!reducedMotion?.matches)el.animate?.([{opacity:0},{opacity:1}],{duration:150});
            shownPins.add(b);
            placed.push(point);
            el.style.left=point.x+'px';el.style.top=point.y+'px';
        }
        lastSecond=sec;lastRevision=earth.revision;
    }
    const audio=find('life-sound');
    function soundLabel(){
        audio.setAttribute('data-art',gardenSoundEnabled?'utility-sound':'utility-sound-off');
        audio.textContent=gardenSoundEnabled?'Звук включён':'Звук выключен';
        audio.setAttribute('aria-pressed',String(gardenSoundEnabled));
    }
    audio.onclick=()=>{
        gardenSoundEnabled=!gardenSoundEnabled;
        globalThis.GameAudio?.sync();
        try{localStorage.setItem('riverside.garden.sound',String(gardenSoundEnabled));}catch{}
        soundLabel();
    };
    soundLabel();
    find('life-save').onclick=()=>{
        closeMenu();
        if(!earth.save()){announce('Браузер не разрешил сохранить прогресс.');return;}
        // С аккаунтом «сохранено» говорим, только когда дом, монеты и вещи точно дошли до сервера.
        if(!globalThis.Progress?.signed){announce('Прогресс сохранён на этом устройстве.');return;}
        announce('⏳ Сохраняем…');
        Progress.saveAll().then(ok=>announce(ok?'Прогресс сохранён.':'📡 Нет связи. Сохранено только на этом устройстве.'));
    };
    find('life-hud').hidden=false;
    return {open,update,openBag:()=>openBag()};
}
