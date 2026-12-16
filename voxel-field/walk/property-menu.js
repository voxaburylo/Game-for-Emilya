'use strict';

// Отдельный диалог, чтобы за ним не срабатывали нажатия по миру.
function createPropertyMenu({earth,estate,sites,homestead,pickHome,travel,blocked,rest}){
    const book=PropertyBook.create(earth);
    const {catalog,keys,terms,cap,wages,roomCost,gearCost,orderPay}=PropertyBook;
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
    entry.id='property-menu';entry.dataset.art='market';
    menu.querySelector('.life-card').append(entry);
    const local=button('visit','',()=>{if(near)open(near);});
    local.hidden=true;local.id='property-near';
    (document.getElementById('top-chips')||document.getElementById('hud-activity')).append(local);
    const dlg=el('dialog');dlg.id='property-dialog';dlg.setAttribute('aria-labelledby','property-title');
    const body=el('div','prop-body'),title=el('h2'),balance=el('span','prop-balance');
    title.id='property-title';
    const back=button('back','prop-back',goBack,'‹'),close=button('close','prop-close',()=>dlg.close(),'×');
    back.setAttribute('aria-label','Назад');close.setAttribute('aria-label','Закрыть');
    const header=el('header','',back,title,balance,close);
    const notice=el('div','prop-note');notice.setAttribute('role','status');
    dlg.append(header,notice,body);document.body.append(dlg);
    let page='list',tab='homes',id=null,member=null,near=null,timer,origin,fromWallet=false,pending=false;
    let detailStamp='',lastNearCheck=0;
    function open(key,viaWallet=false){
        if(dlg.open||pending)return;
        fromWallet=viaWallet;
        origin=viaWallet?document.getElementById('wallet'):document.activeElement;
        tab=key&&catalog[key].team?'business':'homes';
        id=key||null;
        dlg.showModal();go(key?'asset':'list');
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
        if(page==='list')dlg.close();
        else if(page==='asset'||page==='land')go('list');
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
        const result=book.act(id,action,value);
        if(!result.ok){notify(result.why);return;}
        if(action==='gear'||action==='expand')sites.rebuild();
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
        title.textContent='Владения';
        const tabs=el('nav','prop-tabs');tabs.setAttribute('aria-label','Разделы');
        for(const [key,label] of [['homes','Жильё'],['business','Бизнес'],['mine','Моё']]){
            const b=button(key,'',()=>{tab=key;go('list');},label);
            b.setAttribute('aria-pressed',String(tab===key));tabs.append(b);
        }
        const grid=el('div','prop-grid');
        body.append(tabs,grid);
        for(const key of keys){
            const s=catalog[key],p=book.read(key),net=p?p.sales-p.pay:0;
            if(tab==='mine'?!p:tab==='business'?!s.team:s.team)continue;
            const tile=button(key,'prop-tile',()=>{id=key;go('asset');},
                art(s.art),el('strong','',s.name),el('span',p?'prop-mine':'prop-price',p?(net?'В кассе '+coin(net):'Куплено'):coin(s.price)));
            grid.append(tile);
        }
        if(tab!=='business'){
            const plots=estate.lots().home;
            const count=plots.filter(l=>l.owned).length;
            const prices=plots.filter(l=>l.buyable).map(l=>l.price);
            grid.append(button('land','prop-tile',()=>go('land'),art('garden'),el('strong','','Земельный участок'),
                el('span','prop-mine',tab==='mine'||!prices.length?'В семье · '+count:
                    count?'от '+coin(Math.min(...prices)):'Бесплатно')));
        }
        if(tab==='mine'){
            if(grid.children.length===1)body.append(hint('Выбери жильё или бизнес. После покупки здесь появится твоя касса.'));
            else{
                const totals=hint('');totals.classList.add('prop-total');
                body.insertBefore(totals,grid);
                updateCash();
            }
        }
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
        const here=sites.near(id),target=sites.entrance(id);
        const location=el('div','prop-cover',art(s.art),el('div','',el('strong','',s.place),el('small','',here?'Ты на месте':s.model?'Каменный дом':s.door==='office'?'Офис у площади':s.team?'Предприятие':'Недвижимость')));
        if(target&&!here)location.append(button('go','prop-go',()=>{
            const why=travel(target);
            if(why)notify(why);else dismiss();
        },art('map_pin'),'Поехать'));
        body.append(location);
        if(!p){
            body.append(hint(s.detail),el('div','prop-facts',art('coins'),el('div','',
                s.rent?'Аренда · +'+coin(s.rent):'С работником от +'+coin(s.rate-wages[0]),
                el('small','',s.rent?'Каждые 3 минуты после сдачи':'За смену в 3 минуты, уже после зарплаты'))));
            if(s.team){
                if(here)body.append(orderButton(book.helper(),PropertyBook.helperPay,'Подработать','Покупать бизнес не нужно'));
                else body.append(hint('Нажми «Поехать», чтобы подработать здесь за '+coin(PropertyBook.helperPay)+' без покупки.'));
            }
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
        }else if(p.shifts>=cap(p))body.append(hint('Касса заполнена. Забери монеты, чтобы доход поступал снова.'));
        if(s.rent){
            if(!p.letOut)body.append(hint('Соседи заплатят '+coin(s.rent)+' каждые 3 минуты. В кассе хватит места на 12 платежей.'));
            body.append(row('rent','coins',p.letOut?'Вернуть семье':'Сдать в аренду',
                p.letOut?'Неполный период не оплачивается':'Доход идёт даже вне игры',null,
                ()=>change('rent',!p.letOut,p.letOut?'Аренда завершена.':'Соседи получили ключи.')));
            if(here&&!p.letOut&&id!=='garage')body.append(row('rest','sleep','Отдохнуть','Восстановить силы',null,()=>{
                if(blocked()){notify('Заверши текущее действие.');return;}
                dismiss();rest();
            }));
            return;
        }
        body.append(orderButton(p,orderPay(s,p),'Взять заказ','Выполни заказ сам'),row('staff','skills','Команда',p.staff.length?'Зарплаты из выручки':'Нанять работника',
            p.staff.length+' из '+(1+p.rooms),()=>go('staff')),
            row('improve','tools','Улучшения','Оборудование и площадь',null,()=>go('improve')));
    }
    function drawStaff(s,p){
        title.textContent='Команда';
        const t=terms(s,p);
        body.append(hint('Смена длится 3 минуты. Зарплаты выплачиваются из выручки. Семья не уходит в долг.'));
        for(const w of p.staff)body.append(row('member-'+w.id,'skills',s.team[w.id],s.role+' · изменить ставку',coin(w.wage),()=>{member=w.id;go('worker');}));
        if(p.staff.length){
            body.append(el('div','prop-facts',art('coins'),el('div','','Прибыль · +'+coin(t.net),
                el('small','','За смену '+coin(t.sales)+' − '+coin(t.pay)+' зарплат'))));
            body.append(hint('Места в кассе на '+cap(p)+' смен. Команда работает и без тебя.'));
        }
        if(p.staff.length<=p.rooms)body.append(button('hire','prop-main',()=>{member=null;go('worker');},'Нанять работника'));
        else if(p.rooms<2)body.append(button('improve','prop-main',()=>go('improve'),'Добавить рабочее место'));
    }
    function drawWorker(s,p){
        const who=member??s.team.findIndex((_,i)=>!p.staff.some(w=>w.id===i));
        title.textContent=s.team[who]+' · '+s.role;
        const current=p.staff.find(w=>w.id===who);
        body.append(hint('Выбери зарплату за смену. Чем выше ставка, тем больше заказов возьмёт работник.'));
        if(p.current)body.append(hint('Новые условия начнут действовать со следующей смены.'));
        for(const wage of wages){
            const income=terms(s,{...p,staff:[{wage}]}).net;
            const b=row('wage-'+wage,'coins',coin(wage)+' за смену','Семье +'+coin(income),
                current?.wage===wage?'✓':current?'Выбрать':'Нанять',()=>change(current?'wage':'hire',
                    current?{id:who,wage}:wage,s.team[who]+' · '+coin(wage)+' за смену','staff'));
            b.disabled=current?.wage===wage;body.append(b);
        }
        if(current)body.append(button('dismiss','prop-minor',()=>change('dismiss',{id:who},
            p.current?'Расчёт после текущей смены.':'Работник ушёл из команды.','staff'),'Завершить договор'));
    }
    function drawImprove(s,p){
        title.textContent='Улучшения';
        body.append(hint('Оборудование · '+p.gear+' из 2'));
        for(const [pic,name] of s.gear.slice(0,p.gear))
            body.append(el('div','prop-owned',art(pic),el('span','',name,el('small','','✓ Установлено'))));
        if(p.gear<2){
            const [pic,label]=s.gear[p.gear];
            body.append(el('div','prop-facts',art(pic),el('div','',label,el('small','','+3 ₵ с работника за смену и +4 ₵ за твой заказ'))));
            purchase('gear',gearCost(s,p),'Купить',()=>change('gear',p.gear,'Установлено оборудование «'+label+'».','improve'));
        }
        body.append(hint('Помещения · '+(1+p.rooms)+' из 3'));
        if(p.rooms<2){
            body.append(el('div','prop-facts',art('blocks'),el('div','',s.room+' №'+(p.rooms+1),el('small','','Ещё один работник и место в кассе на 12 смен'))));
            purchase('expand',roomCost(s,p),'Расширить',()=>change('expand',p.rooms,'Можно нанять ещё одного работника.','improve'));
        }else body.append(hint('Все помещения открыты.'));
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
    function draw(){
        back.hidden=page==='list';balance.textContent=coin(money());
        body.replaceChildren();
        const spec=catalog[id],p=book.read(id);
        if(page==='list')drawList();
        if(page==='land')drawLand();
        if(page==='asset')drawAsset(spec,p);
        if(page==='staff')drawStaff(spec,p);
        if(page==='worker')drawWorker(spec,p);
        if(page==='improve')drawImprove(spec,p);
        if(page==='order')drawOrder(spec,p);
        detailStamp=stamp(p);if(page==='asset')clocks(p||book.helper());
    }
    function clocks(p){
        const clock=body.querySelector('.prop-clock'),wait=body.querySelector('.prop-wait');
        if(clock){
            const left=Math.ceil((p.current.due-p.last)/1000);
            clock.textContent=Math.floor(left/60)+':'+String(left%60).padStart(2,'0');
        }
        if(wait)wait.textContent='Новый через '+Math.ceil((p.nextOrder-p.last)/1000)+' с';
    }
    function refresh(){
        if(!dlg.open||pending)return;
        const p=book.read(id);
        if(page==='asset'&&stamp(p)!==detailStamp){draw();return;}
        if(page==='asset')clocks(p||book.helper());
        if(balance.textContent!==coin(money()))balance.textContent=coin(money());
        if(page==='list')updateCash();
        if(page==='land'&&homestead.loaded&&!body.querySelector('.prop-owned,button'))draw();
    }
    function updateCash(){
        let total=0;
        for(const key of keys){
            const text=body.querySelector('[data-action="'+key+'"] .prop-mine');
            if(!text)continue;
            const data=book.read(key),n=data.sales-data.pay;
            total+=n;
            const next=n?'В кассе '+coin(n):'Куплено';
            if(next!==text.textContent)text.textContent=next;
        }
        const summary=body.querySelector('.prop-total');
        if(summary){
            const label=total?'В кассах '+coin(total)+'. Выбери, откуда забрать монеты.':'';
            summary.hidden=!total;
            if(summary.textContent!==label)summary.textContent=label;
        }
    }
    function update(dt){
        lastNearCheck+=dt;
        if(lastNearCheck<.2)return;
        lastNearCheck=0;
        const key=blocked()?null:keys.find(k=>sites.near(k));
        if(key===near)return;
        near=key;local.hidden=!near;
        if(key)local.replaceChildren(art(catalog[key].art),catalog[key].name);
    }
    return {open,update};
}
