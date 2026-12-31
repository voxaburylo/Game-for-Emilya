'use strict';

// Отдельный диалог, чтобы за ним не срабатывали нажатия по миру.
function createPropertyMenu({earth,estate,sites,homestead,pickHome,travel,blocked,rest,quarries}){
    const book=PropertyBook.create(earth);
    const {catalog,keys,terms,wages,roomCost,gearCost,orderPay,full,dayCap,daily,gearMax,companyCost}=PropertyBook;
    const talents=[['mail','Заказы каждые 30 секунд вместо 45','⏱ 30'],['coins','+3 ₵ за каждый твой заказ','+3 ₵'],['medal','+8 ₵ при сдаче проекта','+8 ₵']];
    // Самая высокая ставка всегда выгоднее семье, поэтому ребёнку не нужно её угадывать.
    const best=wages[wages.length-1];
    // Работника узнают по лицу, а не по картинке его умения.
    const face=(s,i)=>'models/look-'+s.faces[i]+'.jpg';
    const coin=n=>n.toLocaleString('ru-RU')+' ₵';
    const el=(tag,cls,...children)=>{
        const node=document.createElement(tag);
        if(cls)node.className=cls;
        node.append(...children);
        return node;
    };
    const art=WalkPanels.picture;
    const button=(key,cls,fn,...children)=>{
        const b=el('button',cls,...children);
        b.type='button';b.dataset.action=key;
        b.onclick=()=>{if(!b.disabled&&b.isConnected)fn();};
        return b;
    };
    const menu=document.getElementById('life-menu');
    const entry=button('property','',()=>{menu.open=false;open();},'Владения');
    // Один «Бизнес» (21.12): дела в городе открываются только из лестницы «Мой бизнес»,
    // а «Владения» — это жильё, земля и свои кассы. Картинка — городские дома, не лавка.
    entry.id='property-menu';entry.dataset.art='town-market';entry.style.setProperty('--sheet','url(../ui/icons/home.webp)');
    menu.querySelector('.life-card').append(entry);
    const local=button('visit','',()=>{if(near)open(near);});
    const exitFlat=button('exit-flat','',()=>leaveFlat(),'↩ Вийти');
    exitFlat.id='flat-exit';exitFlat.hidden=true;
    document.getElementById('hud-activity').append(exitFlat);
    local.hidden=true;local.id='property-near';
    (document.getElementById('top-chips')||document.getElementById('hud-activity')).append(local);
    const dlg=el('dialog');dlg.id='property-dialog';dlg.setAttribute('aria-labelledby','property-title');
    const body=el('div','prop-body'),title=el('h2'),balance=el('span','prop-balance');
    title.id='property-title';
    // F2 (20.12): «назад» — стрелка слева, «закрыть» — крестик справа, как в окне стройки и мебели
    const back=button('back','prop-back',goBack,''),close=button('close','prop-close',()=>dlg.close(),'');
    back.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 12H6"/><path d="m11 6-6 6 6 6"/></svg>';
    close.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>';
    back.setAttribute('aria-label','Назад');close.setAttribute('aria-label','Закрыть');
    const header=el('header','',back,title,balance,close);
    const notice=el('div','prop-note');notice.setAttribute('role','status');
    dlg.append(header,notice,body);document.body.append(dlg);
    let page='list',tab='homes',id=null,member=null,near=null,timer,origin,fromWallet=false,pending=false;
    let fromReport=false,detailStamp='',lastNearCheck=0;
    function open(key,viaWallet=false,list){
        if(dlg.open||pending)return;
        fromWallet=viaWallet;fromReport=false;
        origin=viaWallet?document.getElementById('wallet'):key?local:menu.querySelector('summary');
        tab=list||(key&&catalog[key]?.team?'business':'homes');
        id=key||null;
        dlg.showModal();go(key==='vet'?'vet':key?'asset':'list');
        timer=setInterval(refresh,1000);
    }
    function dismiss(){
        fromWallet=false;dlg.close();
    }
    dlg.addEventListener('close',()=>{
        clearInterval(timer);
        if(fromWallet)globalThis.Economy.show();
        else if(origin?.isConnected)origin.focus({preventScroll:true});
    });
    dlg.addEventListener('cancel',e=>{e.preventDefault();goBack();});
    function goBack(){
        if(pending)return;
        if(page==='list'||page==='vet')dlg.close();
        else if(page==='asset'&&fromReport)go('accounts');
        else if(page==='asset'||page==='land')go('list');
        else if(page==='accounts')go('list');
        else if(page==='plot')go('land');
        else go('asset');
    }
    const hint=text=>el('p','prop-hint',text);
    const money=()=>earth.family.coins;
    const missing=cost=>cost>money()?'Не хватает '+coin(cost-money()):'';
    function notify(msg=''){
        notice.textContent=msg;
        notice.hidden=!msg;
    }
    function go(next,msg=''){
        if(next==='list')fromReport=false;
        page=next;
        notify(msg);
        draw();
        body.scrollTop=0;
        title.tabIndex=-1;title.focus({preventScroll:true});
        body.querySelector('.prop-next')?.scrollIntoView({block:'nearest'});   // подсвеченный шаг всегда виден
    }
    function change(action,value,msg,next='asset'){
        if(action==='help'&&!sites.near(id)){notify('Вернись ко входу, чтобы отдать заказ.');return;}
        if(action==='expand'&&!sites.canExpand(id)){
            notify('Освободи место у боковых стен. Проверь, где стоит транспорт.');return;
        }
        if((action==='rent'&&value||action==='renovate')&&sites.homes?.active?.key===id){
            notify('Спочатку вийди з квартири.');return;
        }
        const result=book.act(id,action,value);
        if(!result.ok){notify(result.why);return;}
        if(action==='gear'||action==='expand'||action==='company')sites.rebuild();
        globalThis.Economy.tick();
        go(next,action==='collect'?'В кошелёк поступило '+coin(result.amount):msg);
    }
    function row(key,picture,label,info,amount,fn){
        return button(key,'prop-row',fn,art(picture),el('span','',label,el('small','',info)),el('b','',amount||'›'));
    }
    function purchase(key,cost,text,fn){
        const b=button(key,'prop-main',fn,text+' · '+coin(cost));
        b.disabled=cost>money()||pending;
        body.append(b);
        if(missing(cost))body.append(hint(missing(cost)+'. Помогай в городе или продавай урожай.'));
    }
    function drawList(){
        title.textContent=tab==='business'?'Дело в городе':'Владения';
        const tabs=el('nav','prop-tabs');tabs.setAttribute('aria-label','Разделы');
        // F2: вкладки — картинка сверху, слово мелко снизу; выбранная в зелёной рамке.
        // Вкладки «Бизнес» здесь больше нет: список дел открывает ступенька «Дело в городе»
        // в окне «Мой бизнес» (biz-ladder.js), и тогда вкладок не видно совсем.
        if(tab==='business')tabs.hidden=true;
        for(const [key,label,pic] of [['homes','Жильё','house'],['mine','Моё','coins']]){
            const b=button(key,'',()=>{tab=key;go('list');},art(pic),el('small','',label));b.setAttribute('aria-label',label);
            b.setAttribute('aria-pressed',String(tab===key));tabs.append(b);
        }
        const grid=el('div','prop-grid'),gifts=el('div','prop-grid');
        // Две полки: сверху дела, которые каждый день приносят монеты, ниже — магазинчики с подарком.
        const shelf=(pic,text)=>el('div','prop-shelf',art(pic),el('span','',text));
        body.append(tabs);
        if(tab==='business')body.append(shelf('coins','Каждый день монеты'),grid,shelf('icons/biz/gift.webp','Каждый день подарок'),gifts);
        else body.append(grid);
        const fresh={gear:0,rooms:0,repairs:0,company:false};
        const order=tab==='business'?[...keys].sort((a,b)=>!!book.read(b)-!!book.read(a)||catalog[a].price-catalog[b].price):keys;
        const shelves=key=>tab==='business'&&catalog[key].kind==='shop'?gifts:grid;
        for(const key of order){
            const s=catalog[key],p=book.read(key),net=p?p.sales-p.pay:0;
            const trade=s.team||s.kind==='shop';
            if(tab==='mine'?!p:tab==='business'?!trade:trade)continue;
            if((s.model||s.addressId)&&!p&&!sites.apartment(key))continue;
            if(s.block&&!p)continue;   // свободные квартиры многоэтажек — одной плиткой дома ниже
            const tile=button(key,'prop-tile',()=>{id=key;go('asset');},
                art(s.photo||s.art),el('strong','',s.name),el('span',p?'prop-mine':'prop-price',p?(net?'В кассе '+coin(net):'Куплено'):coin(s.price)));
            if(s.photo||s.kind==='shop')tile.classList.add('prop-photo');
            // Сколько монет дело даёт за день: солнышко и число.
            if(tab==='business'&&s.team&&daily){
                const day=el('span','prop-day','☀ +'+dayCap(s,p||fresh));day.title='За день до +'+coin(dayCap(s,p||fresh));tile.append(day);
            }
            if(p?.staff.length){const crew=el('span','prop-crew');for(const w of p.staff)crew.append(art(face(s,w.id)));tile.append(crew);}
            if(!p&&s.team&&book.cityLock(key)){
                const need=BizLadder.need('city'),sold=Math.min(need,BizLadder.sold);
                const bar=el('progress','prop-sales');
                bar.max=need;bar.value=sold;
                bar.style.cssText='width:90%;height:12px;accent-color:#2f8056;grid-column:1/-1';
                const lock=el('span','prop-locked','🔒 '+sold+' / '+need);
                lock.style.gridColumn='1/-1';
                tile.append(lock,bar);
                tile.setAttribute('aria-label',s.name+' · Залишилося продати '+(need-sold));
            }
            shelves(key).append(tile);
        }
        // Многоэтажка — одна плитка: поехать к подъезду, а квартиру выбирают на этаже.
        if(tab==='homes'&&life)for(const b of Apartments.blocks){
            const free=Object.values(Apartments.flats).filter(f=>f.block===b.id&&!book.read(f.key));
            if(!free.length||!sites.apartment(free[0].key))continue;
            grid.append(button(b.id,'prop-tile',()=>{
                const why=travel(sites.entrance(free[0].key));
                if(why)notify(why);else dismiss();
            },art('../walk/icons/flats/'+b.id+'.webp'),el('strong','',b.name),el('span','prop-price','від '+coin(Math.min(...free.map(f=>f.price))))));
        }
        if(tab!=='business'){
            const plots=estate.lots().home;
            const count=plots.filter(l=>l.owned).length;
            const prices=plots.filter(l=>l.buyable).map(l=>l.price);
            grid.append(button('land','prop-tile',()=>go('land'),art('garden'),el('strong','','Земельный участок'),
                el('span','prop-mine',tab==='mine'||!prices.length?'В семье · '+count:
                    count?'от '+coin(Math.min(...prices)):'Бесплатно')));
        }
        // Лавки и ресторан на участках (land.js) — в том же списке, что и остальной бизнес.
        // Свободный участок под лавку — ступенька «Лавка у дороги» в «Мой бизнес»; здесь только свои лавки во «Моё».
        if(tab==='mine'){
            const shopArt={veg:'garden',fish:'fish',food:'dish'},shopName={veg:'Овощная лавка',fish:'Рыбная лавка',food:'Ресторан'};
            const all=estate.lots().business||[];
            for(const l of all.filter(l=>l.owned)){
                const shop=l.shop,label=shop?shopName[shop.kind]||'Лавка':'Участок под лавку';
                const info=shop?(shop.till?'В кассе '+coin(shop.till):'Куплено'):l.owned?'Выбери лавку':coin(l.price);
                grid.append(button('lot-'+l.id,'prop-tile',()=>{
                    // Встаём рядом с прилавком: пробуем несколько свободных мест вокруг участка.
                    let why='';
                    for(const [dx,dz] of [[0,3],[0,-3],[3,0],[-3,0],[0,5],[0,-5],[5,0],[-5,0]]){
                        why=travel({x:l.x+dx,z:l.z+dz,yaw:Math.atan2(-dx,-dz)});
                        if(!why)break;
                    }
                    if(why){notify(why);return;}
                    dismiss();
                },art(shop?shopArt[shop.kind]||'market':'market'),el('strong','',label,el('small','prop-place',l.place)),el('span',l.owned?'prop-mine':'prop-price',l.owned?info:'от '+info)));
            }
        }
        const pits=tab==='homes'?[]:(quarries?.list()||[]).filter(q=>tab==='business'||q.owned);
        if(tab==='mine'){
            if(grid.children.length===1&&!pits.length)body.append(hint('Выбери жильё или бизнес. После покупки здесь появится твоя касса.'));
            else if(grid.children.length>1){
                const till=el('div','prop-till prop-total',
                    el('div','',el('small','',pits.length?'Смены и аренда':'Во всех кассах'),el('strong')),
                    button('collect-all','prop-main',()=>{
                        const result=book.collectAll();
                        if(!result.ok){notify(result.why);return;}
                        globalThis.Economy.tick();
                        go('list','В кошелёк поступило '+coin(result.amount));
                    },'Забрать всё'));
                const report=row('accounts','abacus','Семейный отчёт','',null,()=>go('accounts'));
                body.insertBefore(till,grid);
                body.insertBefore(report,grid);
                updateCash();
            }
        }
        // A visit opens the same gate as the district map. The cash belongs
        // to the yard until the player chooses to withdraw it on departure.
        if(pits.length)body.append(hint('Карьеры · выручку можно забрать на выезде'));
        for(const {site,owned,business,price} of pits){
            const info=owned?'Свой · в кассе '+coin(business?.cash||0):'Работа по найму или купить за '+coin(price.land);
            body.append(row('pit-'+site.id,site.id==='sand'?'loader':'tools',site.name,info,'Ехать ›',()=>{
                const why=travel({x:site.x,z:site.z,yaw:0});
                if(why){notify(why);return;}
                dismiss();quarries.open(site);
            }));
        }
    }
    function ledger(s,p){
        const paid=PropertyBook.invested(s,p),earned=p.taken+p.sales-p.pay;
        const bar=el('progress');
        bar.max=paid;bar.value=Math.min(paid,earned);
        bar.setAttribute('aria-label','Возврат вложений');
        const text=earned<paid?'Осталось вернуть '+coin(paid-earned):'Вложения вернулись! Сверх затрат +'+coin(earned-paid);
        const box=el('div','prop-ledger prop-back-money',art('piggy'),el('div','',bar,el('small','',text)));
        box.title='Вложено '+coin(paid)+' · заработано '+coin(earned);
        return box;
    }
    function drawAccounts(){
        title.textContent='Семейный отчёт';
        let sales=0,pay=0,staff=0,cost=0,taken=0,cash=0,stars=0,old=false;
        const list=[];
        for(const key of keys){
            const p=book.read(key);
            if(!p||catalog[key].kind==='shop')continue;   // у улицы заведений кассы нет
            const s=catalog[key],c=p.current;
            if(c){sales+=c.sales;pay+=c.pay;}
            staff+=p.staff.length;cost+=PropertyBook.invested(s,p);
            taken+=p.taken;cash+=p.sales-p.pay;stars+=p.stars;old||=p.legacy;
            const label=c?'За текущие 3 минуты':full(s,p)?'Касса заполнена':s.team?'Нужен работник':'Не сдаётся';
            list.push(row(key,s.art,s.name,label,c?'+'+coin(c.sales-c.pay):'›',()=>{id=key;fromReport=true;go('asset');}));
        }
        body.append(el('div','prop-ledger',el('small','','От текущих смен и аренды'),
            el('strong','', '+'+coin(sales-pay)+' семье'),
            el('small','','Выручка '+coin(sales)+' · зарплаты −'+coin(pay)),
            el('small','','Работников '+staff+' · проектов '+stars+' из 18')),
            el('div','prop-facts',art('piggy'),el('div','','Вложено '+coin(cost),
                el('small','','Забрали '+coin(taken)+' · в кассах '+coin(cash)))),
            hint('Здесь учтены здания и улучшения. Земельные участки считаются отдельно.'));
        if(old)body.append(hint('Для прежних владений считаем снятия с момента обновления.'));
        body.append(...list);
    }
    function drawLand(){
        title.textContent='Земля';
        const lots=estate.lots().home,own=lots.filter(l=>l.owned),available=lots.filter(l=>l.buyable);
        if(!homestead.loaded){body.append(hint('Ищем свободную землю…'));return;}
        if(!own.length){
            body.append(art('garden'),hint('Выбери на карте свой первый участок бесплатно.'),
                button('pick-home','prop-main',()=>{dismiss();pickHome();},'Выбрать на карте'));
            return;
        }
        for(const l of own)body.append(el('div','prop-owned',art('garden'),el('span','',l.name,el('small','',l.place+' · '+l.w+' × '+l.d+' м'))));
        if(!available.length){body.append(hint('Нет доступных соседних участков.'));return;}
        body.append(hint('Расширь свою землю. На новом участке можно сажать и строить.'));
        for(const l of available){
            const origin=own.find(o=>homestead.neighbours(o,l));
            const side=l.c!==origin.c?(l.c>origin.c?'Справа':'Слева'):(l.r>origin.r?'Снизу':'Сверху');
            const b=row(l.id,'map_pin',l.name,side+' от «'+origin.name+'» · '+l.w+' × '+l.d+' м',coin(l.price),()=>{
                body.replaceChildren(el('div','prop-cover',art('garden'),el('strong','',l.name)),
                    hint(l.place+' · '+l.w+' × '+l.d+' м. Этот участок останется у семьи.'));
                page='plot';body.scrollTop=0;
                purchase('buy-land',l.price,'Купить участок',async()=>{
                    if(pending)return;
                    pending=back.disabled=close.disabled=true;
                    body.querySelector('button').disabled=true;
                    try{
                        const res=await estate.buyHome(l.id,l.price);
                        globalThis.Economy.tick();
                        go('land',res.ok?'Участок «'+l.name+'» теперь твой.':res.why);
                    }finally{pending=back.disabled=close.disabled=false;}
                });
            });
            body.append(b);
        }
    }
    // Большая картинка-кнопка: дело, число и что сейчас (часы, замок или монеты).
    function deed(key,picture,label,mark,fn,{off=false,next=false,photo=false}={}){
        const b=button(key,'prop-deed'+(next?' prop-next':'')+(photo?' prop-photo':''),fn,art(picture),el('small','',label),el('b','',mark));
        b.disabled=off;b.setAttribute('aria-label',label+' · '+mark);
        return b;
    }
    function orderDeed(s,p,pay,next){
        const wait=p.nextOrder>p.last,b=deed('order',s.orders[p.orders%s.orders.length][0],'Взять заказ','+'+coin(pay),()=>go('order'),{off:wait,next:next&&!wait});
        if(wait)b.querySelector('b').className='prop-wait';
        return b;
    }
    function starsRow(n){
        const row=el('div','prop-stars');
        for(let i=0;i<3;i++){const img=art('stars');if(i>=n)img.classList.add('prop-off');row.append(img);}
        row.setAttribute('role','img');row.setAttribute('aria-label','Проектов '+n+' из 3');
        return row;
    }
    // Что сделать, чтобы получить следующую звезду: картинка и «сколько из скольких».
    function goal(s,p,bid,next){
        const {n,name,ready,reward}=bid,task=p.project||{orders:0,shifts:0};
        const box=el('div','prop-goal'),chips=el('div','prop-chips');
        const chip=(key,icon,label,have,need,where)=>{
            if(!need)return;
            const done=have>=need,b=button('goal-'+key,'prop-chip'+(done?' prop-done':''),()=>go(where),art(icon),el('b','',done?'✓':Math.min(have,need)+' / '+need));
            b.disabled=done||!where;b.setAttribute('aria-label',label+' · '+(done?'Готово':Math.min(have,need)+' из '+need));
            if(key==='shifts'&&!done&&p.current)b.append(el('small','prop-clock'));
            chips.append(b);
        };
        chip('staff',face(s,s.team.findIndex((_,i)=>!p.staff.some(w=>w.id===i))>=0&&p.staff.length<n?s.team.findIndex((_,i)=>!p.staff.some(w=>w.id===i)):p.staff[0]?.id||0),'Работники',p.staff.length,n,'staff');
        chip('gear',s.gear[Math.max(0,n-2)][0],'Оборудование',p.gear,n-1,'improve');
        chip('order','mail','Твои заказы',task.orders,n,p.nextOrder>p.last?null:'order');
        chip('shifts','coins','Смены команды',task.shifts,n,null);
        box.append(el('div','prop-goal-top',starsRow(p.stars),el('span','prop-mine','+'+coin(reward))),chips);
        box.title=name;
        if(ready)box.append(button('deliver','prop-main'+(next?' prop-next':''),()=>change('deliver',p.stars,'Проект сдан! В кассе ещё '+coin(reward)+'.'),art('stars'),'Сдать проект'));
        return box;
    }
    // Места команды: лицо — работает, «+» — можно нанять, замок — нужна новая комната.
    function teamRow(s,p,next){
        const row=el('div','prop-team');
        for(let i=0;i<3;i++){
            const w=p.staff[i];
            if(w){
                const b=button('member-'+w.id,'prop-seat prop-busy',()=>{member=w.id;go('worker');},art(face(s,w.id)),el('small','',s.team[w.id]));
                if(w.wage<best)b.append(el('b','prop-raise','↑'));
                row.append(b);
            }else if(i<=p.rooms){
                const b=button('hire-'+i,'prop-seat'+(next&&i===p.staff.length?' prop-next':''),()=>go('staff'),el('b','prop-plus','+'));
                b.setAttribute('aria-label','Нанять работника');row.append(b);
            }else{
                const b=button('seat-'+i,'prop-seat prop-shut',()=>go('improve'),el('b','','🔒'));
                b.setAttribute('aria-label','Добавить рабочее место');row.append(b);
            }
        }
        return row;
    }
    // Один следующий шаг: только он подсвечен, поэтому читать не нужно.
    function nextStep(s,p,bid,net){
        if(bid?.ready)return 'deliver';
        if(full(s,p)&&net)return 'collect';
        if(!p.staff.length)return 'hire';
        const n=bid?.n||3;
        if(bid&&(p.project?.orders||0)<n&&p.nextOrder<=p.last)return 'order';
        if(bid&&p.staff.length<n)return p.staff.length<=p.rooms?'hire':'improve';
        if(bid&&p.gear<n-1)return 'improve';
        if(!bid&&!p.company&&!book.companyOf()&&daily)return 'company';
        return net?'collect':'';
    }
    function drawAsset(s,p){
        title.textContent=s.name;
        const visiting=sites.homes?.active?.key===id;
        const here=visiting||sites.near(id),target=sites.entrance(id);
        const location=el('div','prop-cover'+(s.photo?' prop-wide':'')+(p&&s.team?' prop-slim':''),art(s.photo||s.art),el('div','',el('strong','',s.place),el('small','',here?'Ты на месте':s.addressId?'Студія':s.model?'Каменный дом':s.door==='office'?'Офис у площади':s.team?'Предприятие':'Недвижимость')));
        if(target&&!here)location.append(button('go','prop-go',()=>{
            const why=travel(target);
            if(why)notify(why);else dismiss();
        },art('map_pin'),'Поехать'));
        body.append(location);
        // Улица заведений: доход не капает, поэтому вместо кассы — что даёт своё заведение.
        if(s.kind==='shop'){
            body.append(el('div','prop-facts',art('icons/biz/gift.webp'),el('div','','Каждый день подарок')),hint(s.detail));
            if(!p)purchase('buy',s.price,'Купить',()=>change('buy',null,'Куплено! Загляни внутрь: сегодня одна вещь бесплатно.'));
            return;
        }
        if(s.model||s.addressId){
            if(!target){
                body.append(hint('Будинок зараз відсутній на карті.'));
                if(!p)return;
            }else if(p?.letOut)body.append(hint('У квартирі живуть орендарі. Поверни її сім’ї, щоб увійти.'));
            else if(visiting){
                body.append(row('leave-flat','map_pin','Вийти на вулицю',s.place,null,leaveFlat));
            }else if(here){
                body.append(row('enter-flat','house',p?'Увійти у квартиру':'Оглянути квартиру',
                    p?'Торкнися меблів, щоб ними скористатися':'Можна подивитися до покупки',null,enterFlat));
            }
        }
        if(!p){
            const day=daily?dayCap(s,{gear:0,rooms:0,repairs:0,company:false}):0;
            // Дело: люди работают — каждый день капают монеты. Понятно без слов.
            if(s.team)body.append(el('div','prop-story',...s.faces.map(i=>art('models/look-'+i+'.jpg')),el('b','','→'),art('coins'),
                el('strong','',daily?'☀ +'+day:'+'+coin(s.rate-wages[0]))));
            else body.append(hint(s.detail),el('div','prop-facts',art('coins'),el('div','','Аренда · +'+coin(s.rent),
                el('small','','Каждые 3 минуты после сдачи'))));
            if(s.team&&here)body.append(orderDeed(s,book.helper(),PropertyBook.helperPay,true));
            const lock=book.cityLock(id);
            if(lock){body.append(el('div','prop-facts',art('market'),el('div','',lock)));return;}
            purchase('buy',s.price,'Купить',()=>change('buy',null,s.rent?'Куплено! Теперь можно сдавать в аренду.':'Куплено!'));
            return;
        }
        const net=p.sales-p.pay,t=terms(s,p);
        const bid=s.team?book.contract(id,p):null,next=s.team?nextStep(s,p,bid,net):'';
        const till=el('div','prop-till',el('div','',el('small','','В кассе'),el('strong','',coin(net))));
        const take=button('collect','prop-main'+(next==='collect'?' prop-next':''),()=>change('collect'),art('wallet'),'Забрать');
        take.disabled=!net;till.append(take);
        if(daily&&(p.staff.length||p.letOut)){
            const day=dayCap(s,p),got=Math.min(p.dayNet,day),bar=el('progress');
            bar.max=day;bar.value=got;bar.setAttribute('aria-label','За день до +'+coin(day));
            till.append(el('div','prop-sun',el('span','','☀'),bar,el('span','',got+' / '+day)));
        }
        body.append(till);
        if(s.rent){
            if(p.current){
                const c=p.current;
                body.append(el('div','prop-time',el('span','','Аренда · +'+coin(c.sales-c.pay)),el('b','prop-clock')));
                if(c.sales!==t.sales||c.pay!==t.pay)body.append(hint(t.net?'Со следующей смены +'+coin(t.net):'Это последняя смена.'));
            }else if(full(s,p))body.append(hint(daily?'Касса на сегодня полная. Забери монеты, завтра будет новая выручка.':
                'Касса заполнена. Забери монеты, чтобы доход поступал снова.'));
            if(!p.letOut)body.append(hint('Соседи заплатят '+coin(PropertyBook.rent(s,p))+' каждые 3 минуты. '+(daily?'За день до '+coin(dayCap(s,p))+'.':'В кассе хватит места на 12 платежей.')));
            body.append(row('rent','coins',p.letOut?'Вернуть семье':'Сдать в аренду',
                p.letOut?'Неполный период не оплачивается':'Доход идёт даже вне игры',null,
                ()=>change('rent',!p.letOut,p.letOut?'Аренда завершена.':'Соседи получили ключи.')));
            if(here&&!p.letOut&&id!=='garage')body.append(row('rest','sleep','Отдохнуть','Восстановить силы',null,()=>{
                if(blocked()){notify('Заверши текущее действие.');return;}
                dismiss();rest();
            }));
            body.append(row('renovate','house','Обустройство','Выше арендная плата',p.repairs+' из 2',()=>go('renovate')),
                ledger(s,p));
            return;
        }
        body.append(teamRow(s,p,next==='hire'));
        if(bid)body.append(goal(s,p,bid,next==='deliver'));
        const gear=s.gear[Math.min(p.gear,gearMax-1)],closed=daily&&p.stars<1,grown=p.gear>=gearMax&&p.rooms>=2;
        const deeds=el('div','prop-deeds',orderDeed(s,p,orderPay(s,p),next==='order'),
            deed('improve',gear[0],'Улучшения',grown?'✓':closed?'🔒 ★':p.gear<gearMax?coin(gearCost(s,p)):coin(roomCost(s,p)),()=>go('improve'),{off:closed,next:next==='improve'}));
        if(daily)deeds.append(deed('company','medal','Большая компания',p.company?'★':p.stars>=3?coin(companyCost(s)):'🔒 '+p.stars+' / 3',()=>go('company'),{next:next==='company'}));
        body.append(deeds,ledger(s,p));
    }
    function drawRenovate(s,p){
        title.textContent='Обустройство';
        const current=PropertyBook.rent(s,p);
        body.append(el('div','prop-facts',art(s.art),el('div','',s.name,
            el('small','','Аренда '+coin(current)+' за 3 минуты'))));
        for(const [i,[icon,name,extra]] of s.repairs.entries()){
            const bought=i<p.repairs;
            body.append(el('div','prop-owned',art(icon),el('div','',name,
                el('small','',(bought?'✓ Готово · ':'')+'+'+coin(extra)+' к аренде'))));
            if(i!==p.repairs)continue;
            const cost=PropertyBook.repairCost(s,i);
            body.append(hint('Новая ставка '+coin(current+extra)+'. Улучшение окупится за '+Math.ceil(cost/extra)+' платежей.'));
            purchase('repair',cost,'Улучшить',()=>change('renovate',i,'Готово! Ставка для новых периодов выросла.','renovate'));
        }
        if(p.current&&p.current.sales!==current)body.append(hint('Текущий платёж останется прежним.'));
        if(p.repairs===2)body.append(hint('Все улучшения готовы.'));
    }
    // Команда: нажал на лицо — человек уже работает. Ставка сразу самая выгодная для семьи.
    function drawStaff(s,p){
        title.textContent='Команда';
        const room=p.staff.length<=p.rooms,choices=el('div','prop-choices prop-people');
        for(const [i,name] of s.team.entries()){
            const w=p.staff.find(w=>w.id===i),[icon,skill,short]=talents[i];
            const b=button((w?'member-':'candidate-')+i,w?'prop-busy':room?'prop-free':'',()=>{
                if(w){member=i;go('worker');}
                else change('hire',{id:i,wage:best},name+' теперь в команде!');
            },art(face(s,i)),el('strong','',name),el('span','prop-skill',art(icon),el('small','',short)),el('b','',w?'✓':room?'+':'🔒'));
            b.title=skill;b.setAttribute('aria-label',(w?'':'Нанять · ')+name+' · '+skill);
            b.disabled=!w&&!room;choices.append(b);
        }
        const staff=p.staff.map(w=>w),grow=room?terms(s,{...p,staff:staff.concat({id:-1,wage:best})}):terms(s,p);
        body.append(choices,el('div','prop-story',art('coins'),el('strong','','+'+coin(grow.net)),el('small','','За 3 минуты. Работают и без тебя.')));
        if(!room&&p.rooms<2)body.append(button('improve','prop-main',()=>go('improve'),art('blocks'),'Добавить рабочее место'));
    }
    function drawWorker(s,p){
        const current=p.staff.find(w=>w.id===member);
        if(!current){go('staff');return;}
        const [icon,skill]=talents[member];
        title.textContent=s.team[member]+' · '+s.role;
        body.append(el('div','prop-cover prop-person',art(face(s,member)),el('div','',el('span','prop-skill',art(icon),el('strong','',skill)),
            el('small','',current.trained?'Способность действует':'После первой полной смены'))));
        if(current.wage<best){
            const staff=p.staff.map(w=>w.id===member?{...w,wage:best}:w);
            body.append(row('wage-'+best,'coins','Повысить зарплату','От команды +'+coin(terms(s,{...p,staff}).net),'↑',()=>change('wage',
                {id:member,wage:best},s.team[member]+' · '+coin(best)+' за смену','asset')));
        }
        body.append(button('dismiss','prop-minor',()=>change('dismiss',{id:member},
            p.current?'Расчёт после текущей смены.':'Работник ушёл из команды.','asset'),'Завершить договор'));
    }
    // Две полки улучшений: техника и комнаты. Что куплено — в цвете, что дальше — с ценой.
    function drawImprove(s,p){
        title.textContent='Улучшения';
        if(daily&&p.stars<1){
            body.append(row('goal','stars','Сначала сдай первый проект','Тогда откроются комнаты, оборудование и машина','›',()=>go('asset')));
            return;
        }
        const track=(key,items,have,cost,gain,label,fn)=>{
            const line=el('div','prop-track');
            for(const [i,[pic,name]] of items.entries()){
                const cell=el('div',i<have?'prop-got':i===have?'prop-now':'prop-later',art(pic),el('small','',name),el('b','',i<have?'✓':i===have?gain:'🔒'));
                line.append(cell);
            }
            body.append(line);
            if(have<items.length)purchase(key,cost,label,fn);
        };
        const plus=over=>daily?'☀ +'+(dayCap(s,{...p,...over})-dayCap(s,p)):'+';
        track('gear',s.gear,p.gear,p.gear<gearMax?gearCost(s,p):0,plus({gear:p.gear+1}),'Купить',
            ()=>change('gear',p.gear,'Установлено оборудование «'+s.gear[p.gear][1]+'».','improve'));
        track('expand',[1,2].map(n=>['blocks',s.room+' №'+n]),p.rooms,p.rooms<2?roomCost(s,p):0,plus({rooms:p.rooms+1}),'Расширить',
            ()=>change('expand',p.rooms,'Можно нанять ещё одного работника.','improve'));
    }
    // Ступенька 6: своя большая компания. Вывеска с ником в городе и звезда у ника.
    function drawCompany(s,p){
        title.textContent='Большая компания';
        const owner=book.companyOf();
        body.append(el('div','prop-cover prop-wide',art(s.photo||s.art),el('div','',el('strong','',s.name),
            el('small','',p.company?'Компания открыта ★':owner?'Компания уже есть: «'+catalog[owner].name+'»':'Проектов '+p.stars+' из 3'))));
        const grown={...p,company:true};
        body.append(el('div','prop-facts',art('piggy'),el('div','','За день до +'+coin(dayCap(s,grown)),
            el('small','',p.company?'Касса за день ×1,5':'Сейчас до +'+coin(dayCap(s,p))))),
            el('div','prop-facts',art('flag'),el('div','','Вывеска с твоим ником',el('small','','У здания в городе'))),
            el('div','prop-facts',art('stars'),el('div','','Звезда у ника',el('small','','Её видят друзья'))));
        if(p.company||owner)return;
        if(p.stars<3){
            body.append(starsRow(p.stars),row('goal','stars','Сначала сдай 3 проекта',p.stars+' из 3','›',()=>go('asset')));
            return;
        }
        purchase('company',companyCost(s),'Открыть компанию',()=>change('company',null,'Ура! Своя компания открыта ★','company'));
    }
    function drawOrder(s,p){
        title.textContent='Заказ';
        const order=p||book.helper();
        const item=s.orders[order.orders%s.orders.length];
        body.append(el('div','prop-cover prop-wish',art(item[0]),el('div','',el('strong','',item[1]),el('small','','Найди такую же картинку'))));
        const choices=el('div','prop-choices');
        const first=(Math.floor(order.orders/3)+2)%3;
        for(let i=0;i<3;i++){
            const n=(first+i)%3,[icon,label]=s.orders[n];
            const message=p?'В кассе ещё '+coin(orderPay(s,p)):'В кошельке ещё '+coin(PropertyBook.helperPay);
            choices.append(button('give-'+n,'',()=>change(p?'order':'help',n,'Заказ готов! '+message+'.'),art(icon),label));
        }
        body.append(choices);
    }
    function stamp(p){
        const a=p||book.helper();
        return [a.sales,a.pay,a.current?.due,a.nextOrder>a.last,money()].join('/');
    }
    function accountStamp(){
        return keys.map(key=>book.read(key)?.current?.due).join('/');
    }
    function draw(){
        back.hidden=page==='list'||page==='vet';balance.textContent=coin(money());
        body.replaceChildren();
        const spec=catalog[id];
        let p=book.read(id);
        // Следующий проект начинается сам: лишний шаг дети пропускали, и заказы не засчитывались.
        if(page!=='list'&&p&&spec.team&&p.stars<3&&!p.project&&book.act(id,'accept',p.stars).ok)p=book.read(id);
        if(page==='vet')drawVet();
        if(page==='list')drawList();
        if(page==='land')drawLand();
        if(page==='asset')drawAsset(spec,p);
        if(page==='staff')drawStaff(spec,p);
        if(page==='renovate')drawRenovate(spec,p);
        if(page==='accounts')drawAccounts();
        if(page==='worker')drawWorker(spec,p);
        if(page==='improve')drawImprove(spec,p);
        if(page==='order')drawOrder(spec,p);
        if(page==='company')drawCompany(spec,p);
        detailStamp=page==='accounts'?accountStamp():stamp(p);
        if(page==='asset')clocks(p||book.helper());
    }
    function clocks(p){
        const clock=body.querySelector('.prop-clock'),wait=body.querySelector('.prop-wait');
        if(clock){
            const left=Math.ceil((p.current.due-p.last)/1000);
            clock.textContent=Math.floor(left/60)+':'+String(left%60).padStart(2,'0');
        }
        if(wait)wait.textContent='⏱ '+Math.ceil((p.nextOrder-p.last)/1000);
    }
    function redraw(){
        const y=body.scrollTop,key=document.activeElement?.dataset?.action;
        draw();
        body.scrollTop=y;
        if(key)body.querySelector('[data-action="'+key+'"]')?.focus({preventScroll:true});
    }
    function refresh(){
        if(!dlg.open||pending)return;
        const p=book.read(id);
        if(['asset','staff','worker'].includes(page)&&stamp(p)!==detailStamp){
            redraw();return;
        }
        if(page==='accounts'&&accountStamp()!==detailStamp){
            redraw();return;
        }
        if(page==='asset')clocks(p||book.helper());
        if(balance.textContent!==coin(money()))balance.textContent=coin(money());
        if(page==='list')updateCash();
        if(page==='land'&&homestead.loaded&&!body.querySelector('.prop-owned,button'))draw();
    }
    function updateCash(){
        let total=0,income=0;
        for(const key of keys){
            const text=body.querySelector('[data-action="'+key+'"] .prop-mine');
            if(!text)continue;
            const data=book.read(key),n=data.sales-data.pay;
            total+=n;
            if(data.current)income+=data.current.sales-data.current.pay;
            const next=n?'В кассе '+coin(n):'Куплено';
            if(next!==text.textContent)text.textContent=next;
        }
        const summary=body.querySelector('.prop-total');
        if(summary){
            const amount=summary.querySelector('strong'),line=body.querySelector('[data-action="accounts"] small');
            if(amount.textContent!==coin(total))amount.textContent=coin(total);
            summary.querySelector('button').disabled=!total;
            const word='Текущие смены и аренда · +'+coin(income);
            if(line.textContent!==word)line.textContent=word;
        }
    }
    function enterFlat(){
        if(catalog[id].block){dismiss();life?.enterFlat(id);return;}
        if(blocked()||!sites.near(id)||book.read(id)?.letOut)return notify('Підійди до вільної квартири пішки.');
        const spawn=sites.homes.open(id,sites.apartment(id),book.read(id)?.repairs||0);
        if(!spawn)return notify('Немає місця для входу.');
        const why=travel(spawn);
        if(why){sites.homes.close();notify(why);return;}
        dismiss();
    }
    function leaveFlat(){
        if(life?.room){if(dlg.open)dismiss();life.leave();return;}
        const room=sites.homes?.active;
        if(!room||blocked())return;
        const q=sites.entrance(room.key);
        if(!q)return;
        const why=travel(q);
        if(why){if(dlg.open)notify(why);return;}
        sites.homes.close();exitFlat.hidden=true;
        if(dlg.open)dismiss();
    }
    // Подъезды многоэтажек: лифт, двери, соседи, обстановка (apartment-life.js).
    const life=typeof createApartmentLife==='function'&&globalThis.THREE&&sites.homes?.adopt?createApartmentLife({earth,sites,book,travel,
        blocked:()=>blocked()||dlg.open||pending,openAsset:key=>open(key),tick:()=>globalThis.Economy.tick()}):null;
    globalThis.apartmentLife=life;   // для проверки
    function drawVet(){
        title.textContent='🐾 Ветклініка «Лапка»';
        const pets=globalThis.Pets?.list()||[];
        body.append(hint(pets.length?'Огляд і лікування улюбленців безкоштовні.':'Тут лікують котів та собак. Спершу заведи улюбленця.'));
        for(const pet of pets){
            const label=pet.lost?'Спочатку знайди улюбленця':pet.sick?'Вилікувати':'Здоровий · огляд пройдено';
            const b=row('vet-'+pet.id,'heart',pet.name,label,pet.kind==='cat'?'🐈':'🐕',()=>{
                if(!sites.vetNear()||blocked())return notify('Повернися до клініки.');
                const animal=globalThis.Pets.list().find(o=>o.id===pet.id);
                if(animal&&!animal.lost&&animal.sick&&globalThis.Pets.cure(pet.id))go('vet',pet.name+' тепер здоровий!');
                else redraw();
            });
            b.disabled=pet.lost||!pet.sick;body.append(b);
        }
    }
    // Двери на улице заведений стоят рядом: предлагаем то дело, у чьей двери герой, а не первое по списку.
    function closest(){
        let best=null,d=Infinity;
        for(const k of keys)if(!catalog[k].block&&sites.near(k)){const g=sites.gap?.(k)??0;if(g<d){best=k;d=g;}}
        return best;
    }
    function update(dt){
        life?.update(dt);
        lastNearCheck+=dt;
        if(lastNearCheck<.2)return;
        lastNearCheck=0;
        sites.tick?.();
        const room=sites.homes?.active;
        exitFlat.hidden=!room||room.hall||!!life?.room||blocked();   // в квартире многоэтажки выход — значок двери (apartment-life.js)
        const key=blocked()?null:room?(room.hall?null:room.key):(sites.vetNear?.()?'vet':closest());
        if(key===near)return;
        near=key;local.hidden=!near;
        if(key==='vet')local.replaceChildren('🐾 Ветклініка');
        else if(key)local.replaceChildren(art(catalog[key].art),catalog[key].name);
    }
    // Лестница бизнеса (biz-ladder.js, окно «Мой бизнес»): ступеньки 4–6 —
    // дело в городе, расширение, большая компания. Окно может загрузиться позже.
    const stepOpen=()=>{const l=book.ladder();if(l.id)open(l.id);else open(null,false,'business');};
    const cheapest=Math.min(...keys.filter(k=>catalog[k].team).map(k=>catalog[k].price));
    // Цена на ступеньке — та же, что в окне дела: самое дешёвое дело, следующая комната, компания.
    const own=()=>{const l=book.ladder();return l.id?[catalog[l.id],book.read(l.id)]:[null,null];};
    const steps={
        // «Дело в городе» всегда открывает список дел: там и своё, и следующее.
        city:{pic:()=>{const [s]=own();return s?.photo;},cash:()=>keys.reduce((n,k)=>{const p=catalog[k].team&&book.read(k);return p?n+p.sales-p.pay:n;},0),price:()=>cheapest,done:()=>book.ladder().city,progress:()=>book.ladder().city?1:Math.min(1,money()/cheapest),open:()=>open(null,false,'business')},
        grow:{price:()=>{const [s,p]=own();return !s||!p?0:p.stars<1?-1:roomCost(s,p);},done:()=>book.ladder().grow,progress:()=>{const l=book.ladder();return l.grow?1:(Math.min(1,l.rooms)+Math.min(1,l.gear))/2;},open:stepOpen},
        company:{price:()=>{const [s,p]=own();return !s||!p?0:p.stars<3?-1:companyCost(s);},done:()=>book.ladder().company,progress:()=>book.ladder().company?1:book.ladder().stars/3,open:stepOpen}
    };
    globalThis.BizCompany=()=>book.companyOf();   // звезда у ника (net.js)
    for(const [step,api] of Object.entries(steps)){
        if(globalThis.BizLadder?.register)globalThis.BizLadder.register(step,api);
        else (globalThis.__bizLadderQueue||=[]).push([step,api]);
    }
    return {open,update,outside:p=>life?.outside?.(p)||null};
}
