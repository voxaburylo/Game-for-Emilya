'use strict';

// Отдельный диалог, чтобы за ним не срабатывали нажатия по миру.
function createPropertyMenu({earth,estate,sites,homestead,pickHome,travel,blocked,rest,quarries}){
    const book=PropertyBook.create(earth);
    const {catalog,keys,terms,cap,wages,roomCost,gearCost,orderPay,full,dayCap,daily,gearMax,companyCost}=PropertyBook;
    const talents=[['mail','Заказы каждые 30 секунд вместо 45'],['coins','+3 ₵ за каждый твой заказ'],['medal','+8 ₵ при сдаче проекта']];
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
    let candidate=null,fromReport=false,fromContract=false,detailStamp='',lastNearCheck=0;
    function open(key,viaWallet=false,list){
        if(dlg.open||pending)return;
        fromWallet=viaWallet;fromReport=fromContract=false;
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
        else if(fromContract&&['staff','order','improve'].includes(page))go('contracts');
        else if(page==='accounts')go('list');
        else if(page==='plot')go('land');
        else go(page==='worker'?'staff':'asset');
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
        if(next==='asset'||next==='contracts')fromContract=false;
        page=next;
        notify(msg);
        draw();
        body.scrollTop=0;
        title.tabIndex=-1;title.focus({preventScroll:true});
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
        if(action==='order'&&fromContract)next='contracts';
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
        const grid=el('div','prop-grid');
        body.append(tabs,grid);
        for(const key of keys){
            const s=catalog[key],p=book.read(key),net=p?p.sales-p.pay:0;
            const trade=s.team||s.kind==='shop';
            if(tab==='mine'?!p:tab==='business'?!trade:trade)continue;
            if((s.model||s.addressId)&&!p&&!sites.apartment(key))continue;
            if(s.block&&!p)continue;   // свободные квартиры многоэтажек — одной плиткой дома ниже
            const tile=button(key,'prop-tile',()=>{id=key;go('asset');},
                art(s.art),el('strong','',s.name),el('span',p?'prop-mine':'prop-price',p?(net?'В кассе '+coin(net):'Куплено'):coin(s.price)));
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
            grid.append(tile);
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
        const box=el('div','prop-ledger',el('strong','',text),bar,
            el('small','','Вложено '+coin(paid)+' · заработано '+coin(earned)),
            el('small','','Уже забрали '+coin(p.taken)+' · в кассе '+coin(p.sales-p.pay)));
        if(p.legacy)box.append(el('small','','Снятые до обновления монеты в отчёт не входят.'));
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
    function orderButton(p,pay,label,info){
        const b=row('order','mail',label,info,'+'+coin(pay),()=>go('order'));
        if(p.nextOrder>p.last){b.disabled=true;b.querySelector('small').className='prop-wait';}
        return b;
    }
    function drawAsset(s,p){
        title.textContent=s.name;
        const visiting=sites.homes?.active?.key===id;
        const here=visiting||sites.near(id),target=sites.entrance(id);
        const location=el('div','prop-cover',art(s.art),el('div','',el('strong','',s.place),el('small','',here?'Ты на месте':s.addressId?'Студія':s.model?'Каменный дом':s.door==='office'?'Офис у площади':s.team?'Предприятие':'Недвижимость')));
        if(target&&!here)location.append(button('go','prop-go',()=>{
            const why=travel(target);
            if(why)notify(why);else dismiss();
        },art('map_pin'),'Поехать'));
        body.append(location);
        // Улица заведений: доход не капает, поэтому вместо кассы — что даёт своё заведение.
        if(s.kind==='shop'){
            body.append(hint(s.detail));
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
            body.append(hint(s.detail),el('div','prop-facts',art('coins'),el('div','',
                s.rent?'Аренда · +'+coin(s.rent):'С работником от +'+coin(s.rate-wages[0]),
                el('small','',s.rent?'Каждые 3 минуты после сдачи':'За смену в 3 минуты, уже после зарплаты'))));
            if(s.team){
                if(here)body.append(orderButton(book.helper(),PropertyBook.helperPay,'Подработать','Покупать бизнес не нужно'));
                else body.append(hint('Нажми «Поехать», чтобы подработать здесь за '+coin(PropertyBook.helperPay)+' без покупки.'));
            }
            const lock=book.cityLock(id);
            if(lock){body.append(el('div','prop-facts',art('market'),el('div','',lock)));return;}
            purchase('buy',s.price,'Купить',()=>change('buy',null,'Куплено! '+(s.rent?'Теперь можно сдавать в аренду.':'Возьми заказ или найми помощника.')));
            return;
        }
        const net=p.sales-p.pay,t=terms(s,p);
        const till=el('div','prop-till',el('div','',el('small','','В кассе'),el('strong','',coin(net))));
        const take=button('collect','prop-main',()=>change('collect'),'Забрать');
        take.disabled=!net;till.append(take);
        if(p.pay)till.append(el('small','','Выручка '+coin(p.sales)+' · зарплаты −'+coin(p.pay)));
        body.append(till);
        if(p.current){
            const c=p.current,info=el('div','prop-time',
                el('span','',(s.rent?'Аренда':'Смена')+' · +'+coin(c.sales-c.pay)),el('b','prop-clock'));
            body.append(info);
            if(c.sales!==t.sales||c.pay!==t.pay)body.append(hint(t.net?'Со следующей смены +'+coin(t.net):'Это последняя смена.'));
        }else if(full(s,p))body.append(hint(daily?'Касса на сегодня полная. Забери монеты, завтра будет новая выручка.':
            'Касса заполнена. Забери монеты, чтобы доход поступал снова.'));
        if(daily&&(p.staff.length||p.letOut))body.append(el('div','prop-facts',art('piggy'),el('div','','За день до +'+coin(dayCap(s,p)),
            el('small','','Сегодня уже '+coin(Math.min(p.dayNet,dayCap(s,p)))))));
        if(s.rent){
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
        const bid=book.contract(id,p);
        body.append(row('contracts','medal',bid?bid.name:'Все проекты готовы',
            bid?(bid.ready?'Забери награду':p.project?'Проект в работе':'Новый проект'):'Ещё 6 ₵ за смену команды',
            bid?'+'+coin(bid.reward):'3 из 3',()=>go('contracts')));
        body.append(orderButton(p,orderPay(s,p),'Взять заказ','Выполни заказ сам'),row('staff','skills','Команда',p.staff.length?'Зарплаты из выручки':'Нанять работника',
            p.staff.length+' из '+(1+p.rooms),()=>go('staff')),
            row('improve','tools','Улучшения','Оборудование и площадь',null,()=>go('improve')));
        if(daily)body.append(row('company','stars','Большая компания',p.company?'Вывеска с твоим ником в городе':
            p.stars>=3?'Открыть свою компанию':'Сдай 3 проекта',p.company?'★':p.stars+' из 3',()=>go('company')));
        body.append(ledger(s,p));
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
    function drawContract(s,p){
        title.textContent='Проекты';
        const bid=book.contract(id,p);
        if(!bid){
            body.append(el('div','prop-facts',art('medal'),el('div','','Три проекта завершены!',
                el('small','','Команда зарабатывает на 6 ₵ больше за смену.'))));
            return;
        }
        const {n,name,ready,reward,base,partner,partnerBonus,role,skillBonus,staffBonus}=bid;
        const task=p.project;
        body.append(el('div','prop-cover',art(s.art),el('div','',el('small','','Проект '+n+' из 3'),el('strong','',name))),
            el('div','prop-ledger',el('strong','','В кассу +'+coin(reward)),
                el('small','','После сдачи команда будет приносить ещё 2 ₵ за смену.'),
                el('small','',skillBonus||staffBonus?'За проект '+coin(base)+(skillBonus?' · '+role+' +'+coin(skillBonus):'')+
                    (staffBonus?' · команда +8 ₵':''):'За каждый новый уровень в профессии «'+role+'» награда вырастет на 2 ₵.'),
                el('small','',partnerBonus?'Партнёр «'+catalog[partner].name+'» добавляет 10 ₵.':
                    'Ещё 10 ₵, если у семьи есть «'+catalog[partner].name+'».')));
        if(!task){
            body.append(button('accept','prop-main',()=>change('accept',p.stars,'Проект начат. Срок не ограничен.','contracts'),'Начать проект'));
            body.append(hint('Засчитаются заказы и смены, завершённые после старта.'));
        }
        if(ready)body.append(button('deliver','prop-main',()=>change('deliver',p.stars,'Проект сдан! В кассе ещё '+coin(reward)+'.'),'Сдать проект'));
        function step(icon,label,have,need,action,where){
            if(!need)return;
            const done=have>=need;
            const b=row(action,icon,label,done?'Готово':Math.min(have,need)+' из '+need,done?'✓':'›',()=>{fromContract=true;go(where);});
            if(done||!task||!where)b.disabled=true;
            if(!done&&!task)b.querySelector('b').textContent='';
            if(done)b.classList.add('prop-done');
            body.append(b);
            return b;
        }
        step('skills','Работники',p.staff.length,n,'staff','staff');
        step('tools','Оборудование',p.gear,n-1,'improve','improve');
        const order=step('mail','Твои заказы',task?.orders||0,n,'order','order');
        if(!order.disabled&&p.nextOrder>p.last){
            order.disabled=true;order.querySelector('small').className='prop-wait';
        }
        const shifts=step('coins','Смены команды',task?.shifts||0,n,'shifts',null);
        if(task&&task.shifts<n){
            const info=full(s,p)?(daily&&p.dayNet>=dayCap(s,p)?'Продолжим завтра':'Забери деньги из кассы'):p.current?'По 3 минуты':'Найми работника';
            shifts.querySelector('small').append(' · '+info);
            const clock=shifts.querySelector('b');
            clock.textContent='';
            if(p.current)clock.className='prop-clock';
        }
    }
    function drawStaff(s,p){
        title.textContent='Команда';
        const t=terms(s,p);
        body.append(hint('Смена длится 3 минуты. Зарплаты выплачиваются из выручки. Семья не уходит в долг.'));
        for(const w of p.staff){
            const skill=talents[w.id][1];
            body.append(row('member-'+w.id,face(s,w.id),s.team[w.id],w.trained?skill:'Стажировка · изменить ставку',coin(w.wage),()=>{member=w.id;go('worker');}));
        }
        if(p.staff.length){
            body.append(el('div','prop-facts',art('coins'),el('div','','Прибыль · +'+coin(t.net),
                el('small','','За смену '+coin(t.sales)+' − '+coin(t.pay)+' зарплат'))));
            body.append(hint(daily?'Касса за день до '+coin(dayCap(s,p))+'. Команда работает и без тебя.':'Места в кассе на '+cap(p)+' смен. Команда работает и без тебя.'));
        }
        if(p.staff.length<=p.rooms)body.append(button('hire','prop-main',()=>{member=null;candidate=null;go('worker');},'Нанять работника'));
        else if(p.rooms<2)body.append(button('improve','prop-main',()=>go('improve'),'Добавить рабочее место'));
    }
    function drawWorker(s,p){
        const free=s.team.map((_,i)=>i).filter(i=>!p.staff.some(w=>w.id===i));
        const who=member??candidate??free[0];
        if(member===null){
            const choices=el('div','prop-choices');
            for(const i of free){
                const b=button('candidate-'+i,'',()=>{candidate=i;go('worker');},art(face(s,i)),s.team[i]);
                b.setAttribute('aria-pressed',String(who===i));choices.append(b);
            }
            body.append(choices);
        }
        title.textContent=s.team[who]+' · '+s.role;
        const current=p.staff.find(w=>w.id===who);
        body.append(el('div','prop-facts',art(face(s,who)),el('div','',talents[who][1],
            el('small','',current?.trained?'Способность действует':'После первой полной смены'))),
            hint('Чем выше ставка, тем больше заработает семья.'));
        if(p.current)body.append(hint('Новые условия начнут действовать со следующей смены.'));
        for(const wage of wages){
            const staff=p.staff.filter(w=>w.id!==who).concat({id:who,wage});
            const income=terms(s,{...p,staff}).net;
            const b=row('wage-'+wage,'coins',coin(wage)+' за смену','От команды +'+coin(income),
                current?.wage===wage?'✓':current?'Выбрать':'Нанять',()=>change(current?'wage':'hire',
                    {id:who,wage},s.team[who]+' · '+coin(wage)+' за смену','staff'));
            b.disabled=current?.wage===wage;body.append(b);
        }
        if(current)body.append(button('dismiss','prop-minor',()=>change('dismiss',{id:who},
            p.current?'Расчёт после текущей смены.':'Работник ушёл из команды.','staff'),'Завершить договор'));
    }
    function drawImprove(s,p){
        title.textContent='Улучшения';
        const plus=(over)=>daily?' · за день +'+coin(dayCap(s,{...p,...over})-dayCap(s,p)):'';
        if(daily&&p.stars<1){
            body.append(row('contracts','medal','Сначала сдай первый проект','Тогда откроются комнаты, оборудование и грузовичок','›',()=>go('contracts')));
            return;
        }
        body.append(hint('Оборудование · '+p.gear+' из '+gearMax));
        for(const [pic,name] of s.gear.slice(0,p.gear))
            body.append(el('div','prop-owned',art(pic),el('span','',name,el('small','','✓ Установлено'))));
        if(p.gear<gearMax){
            const [pic,label]=s.gear[p.gear];
            body.append(el('div','prop-facts',art(pic),el('div','',label,el('small','','+3 ₵ с работника за смену и +4 ₵ за твой заказ'+plus({gear:p.gear+1})))));
            purchase('gear',gearCost(s,p),'Купить',()=>change('gear',p.gear,'Установлено оборудование «'+label+'».','improve'));
        }
        body.append(hint('Помещения · '+(1+p.rooms)+' из 3'));
        if(p.rooms<2){
            body.append(el('div','prop-facts',art('blocks'),el('div','',s.room+' №'+(p.rooms+1),el('small','',daily?'Ещё один работник'+plus({rooms:p.rooms+1}):'Ещё один работник и место в кассе на 12 смен'))));
            purchase('expand',roomCost(s,p),'Расширить',()=>change('expand',p.rooms,'Можно нанять ещё одного работника.','improve'));
        }else body.append(hint('Все помещения открыты.'));
    }
    // Ступенька 6: своя большая компания. Вывеска с ником в городе и звезда у ника.
    function drawCompany(s,p){
        title.textContent='Большая компания';
        const owner=book.companyOf();
        body.append(el('div','prop-cover',art('stars'),el('div','',el('strong','',s.name),
            el('small','',p.company?'Компания открыта ★':owner?'Компания уже есть: «'+catalog[owner].name+'»':'Проектов '+p.stars+' из 3'))));
        const grown={...p,company:true};
        body.append(el('div','prop-facts',art('piggy'),el('div','','За день до +'+coin(dayCap(s,grown)),
            el('small','',p.company?'Касса за день ×1,5':'Сейчас до +'+coin(dayCap(s,p))))),
            el('div','prop-facts',art('flag'),el('div','','Вывеска с твоим ником',el('small','','У здания в городе'))),
            el('div','prop-facts',art('stars'),el('div','','Звезда у ника',el('small','','Её видят друзья'))));
        if(p.company||owner)return;
        if(p.stars<3){
            body.append(row('contracts','medal','Сначала сдай 3 проекта',p.stars+' из 3','›',()=>go('contracts')));
            return;
        }
        purchase('company',companyCost(s),'Открыть компанию',()=>change('company',null,'Ура! Своя компания открыта ★','company'));
    }
    function drawOrder(s,p){
        title.textContent='Заказ';
        const order=p||book.helper();
        const item=s.orders[order.orders%s.orders.length];
        body.append(el('div','prop-cover',art(item[0]),el('div','',el('strong','',item[1]),el('small','','Найди такую же картинку'))),
            hint('Выбери, что передать клиенту. Товары берём со склада, рюкзак останется у тебя.'));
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
        const spec=catalog[id],p=book.read(id);
        if(page==='vet')drawVet();
        if(page==='list')drawList();
        if(page==='land')drawLand();
        if(page==='asset')drawAsset(spec,p);
        if(page==='staff')drawStaff(spec,p);
        if(page==='renovate')drawRenovate(spec,p);
        if(page==='contracts')drawContract(spec,p);
        if(page==='accounts')drawAccounts();
        if(page==='worker')drawWorker(spec,p);
        if(page==='improve')drawImprove(spec,p);
        if(page==='order')drawOrder(spec,p);
        if(page==='company')drawCompany(spec,p);
        detailStamp=page==='accounts'?accountStamp():stamp(p);
        if(page==='asset'||page==='contracts')clocks(p||book.helper());
    }
    function clocks(p){
        const clock=body.querySelector('.prop-clock'),wait=body.querySelector('.prop-wait');
        if(clock){
            const left=Math.ceil((p.current.due-p.last)/1000);
            clock.textContent=Math.floor(left/60)+':'+String(left%60).padStart(2,'0');
        }
        if(wait)wait.textContent='Новый через '+Math.ceil((p.nextOrder-p.last)/1000)+' с';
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
        if(['asset','contracts','staff','worker'].includes(page)&&stamp(p)!==detailStamp){
            redraw();return;
        }
        if(page==='accounts'&&accountStamp()!==detailStamp){
            redraw();return;
        }
        if(page==='asset'||page==='contracts')clocks(p||book.helper());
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
    function update(dt){
        life?.update(dt);
        lastNearCheck+=dt;
        if(lastNearCheck<.2)return;
        lastNearCheck=0;
        const room=sites.homes?.active;
        exitFlat.hidden=!room||room.hall||blocked();
        const key=blocked()?null:room?(room.hall?null:room.key):(sites.vetNear?.()?'vet':keys.find(k=>!catalog[k].block&&sites.near(k)));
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
        city:{price:()=>cheapest,done:()=>book.ladder().city,progress:()=>book.ladder().city?1:Math.min(1,money()/cheapest),open:stepOpen},
        grow:{price:()=>{const [s,p]=own();return s&&p?roomCost(s,p):0;},done:()=>book.ladder().grow,progress:()=>{const l=book.ladder();return l.grow?1:(Math.min(1,l.rooms)+Math.min(1,l.gear))/2;},open:stepOpen},
        company:{price:()=>{const [s]=own();return s?companyCost(s):0;},done:()=>book.ladder().company,progress:()=>book.ladder().company?1:book.ladder().stars/3,open:stepOpen}
    };
    globalThis.BizCompany=()=>book.companyOf();   // звезда у ника (net.js)
    for(const [step,api] of Object.entries(steps)){
        if(globalThis.BizLadder?.register)globalThis.BizLadder.register(step,api);
        else (globalThis.__bizLadderQueue||=[]).push([step,api]);
    }
    return {open,update};
}
