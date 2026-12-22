'use strict';

// Владелец — семья. Доход появляется в кассе, а не в кошельке.
// Время реальное. Пока никто не смотрит кассу, таймер или запись на диск не нужны.
const PropertyBook=(()=>{
    const shift=3*60*1000, orderWait=45*1000, helperPay=8;
    const wages=[3,6,10], skill=[0,4,10];
    const catalog={
        flat:{name:'Квартира в городе',art:'../walk/icons/interiors/living.webp',place:'Старый город',price:480,rent:9,model:'stone',
            detail:'Квартира в каменном доме. Здесь можно отдохнуть или поселить жильцов.'},
        flatHall:{name:'Квартира біля ратуші',art:'../walk/icons/interiors/hall.webp',place:'Старе місто',price:720,rent:14,model:'red',
            detail:'Простора оселя з вікнами на ратушу, спальнею та обідньою зоною.'},
        flatSouth:{name:'Квартира на бульварі',art:'../walk/icons/interiors/bedroom.webp',place:'Південний квартал',price:950,rent:18,model:'tenement',
            detail:'Велика сімейна квартира з широкою вітальнею та кухнею.'},
        cottage:{name:'Загородный дом',photo:'icons/places/cottage.webp',art:'house',place:'Ольховая слобода',price:720,rent:14,
            x:111,z:95,color:'#b76a46',detail:'Домик с верандой за городом. Отдыхай здесь или сдавай его семье.'},
        garage:{name:'Гараж',photo:'icons/places/garage.webp',art:'garage',place:'Берег притока',price:160,rent:4,
            x:-151,z:201,color:'#608695',detail:'Место для транспорта. Сдай гараж соседям и получай арендную плату.'},
        farm:{name:'Ферма',photo:'icons/places/farm.webp',art:'tractor',place:'Западная ферма',price:280,rate:9,
            x:-197,z:10,color:'#ba5947',faces:[1,3,4],team:['Вера','Иван','Ася'],role:'Фермер',
            gear:[['water','Поливочная система'],['icons/machines/tractor.webp','Мини-трактор']],room:'Теплица',
            orders:[['egg','Яйца'],['apple','Яблоки'],['seeds','Семена']],detail:'Собирай заказы на ферме и продавай урожай вместе с помощниками.'},
        store:{name:'Магазин',photo:'icons/places/shop.webp',art:'market',place:'Центр',door:'shop',price:360,rate:11,
            faces:[5,1,3],team:['Коля','Рита','Федя'],role:'Продавец',gear:[['chest','Витрина'],['abacus','Новая касса']],room:'Торговый зал',
            orders:[['soap','Мыло'],['book','Книга'],['ball_game','Мяч']],detail:'Открой отдел в городском магазине. Поставщики привозят товар сами.'},
        cafe:{name:'Кафе',photo:'icons/places/cafe.webp',art:'dish',place:'Центр',door:'cafe',price:510,rate:13,
            faces:[4,2,1],team:['Соня','Миша','Даша'],role:'Повар',gear:[['icons/furniture/electric_stove.webp','Новая печь'],['icons/furniture/kitchen_sink.webp','Кухонная линия']],room:'Веранда',
            orders:[['dish','Горячий обед'],['fish','Рыба'],['water','Вода']],detail:'Готовь заказы для гостей. Обслуживание столиков в городе продолжается.'},
        mill:{name:'Лесопилка',photo:'icons/places/mill.webp',art:'logs',place:'Северные холмы',price:630,rate:15,
            x:-37,z:-186,color:'#976043',faces:[5,4,3],team:['Пётр','Таня','Степан'],role:'Столяр',
            gear:[['tools','Пильный станок'],['icons/machines/jcb.webp','Погрузчик']],room:'Сушильный цех',
            orders:[['logs','Брёвна'],['axe','Топор'],['chest','Ящик']],detail:'Готовь древесину и отправляй заказы строителям.'},
        builder:{name:'Строительная компания',photo:'icons/places/office.webp',art:'blocks',place:'Центр',door:'office',price:960,rate:20,
            faces:[1,2,4],team:['Оля','Максим','Яна'],role:'Строитель',gear:[['tools','Бетономешалка'],['icons/machines/jcb.webp','Экскаватор']],room:'Проектный отдел',
            orders:[['pencil','Карандаш'],['blocks','Блоки'],['spade','Лопата']],detail:'Принимай заказы на стройку в офисе у площади.'},
        service:{name:'Автосервис',photo:'icons/places/service.webp',art:'tools',place:'Дальние луга',price:770,rate:17,
            x:231,z:-5,color:'#357f85',faces:[3,1,5],team:['Рома','Настя','Женя'],role:'Механик',
            gear:[['tools','Подъёмник'],['gear','Диагностика']],room:'Ремонтный бокс',
            orders:[['tools','Инструменты'],['gear','Шестерня'],['water','Вода']],detail:'Помогай водителям с ремонтом и открывай новые боксы.'}
    };
    // A family may grow just one business. Partners and professional
    // experience add to the reward but are never prerequisites.
    const plans={
        farm:{partner:'store',job:'farmer',role:'Фермер',names:['Корзины к ярмарке','Овощи для школьников','Урожай для всего района']},
        store:{partner:'farm',job:'driver',role:'Дальнобойщик',names:['Школьная полка','Лавка у реки','Доставка на дом']},
        cafe:{partner:'store',job:'cook',role:'Повар',names:['Завтрак для соседей','Пикник у моста','Праздник на площади']},
        mill:{partner:'builder',job:'builder',role:'Строитель',names:['Скамейки для парка','Доски для причала','Деревянный мост']},
        builder:{partner:'mill',job:'builder',role:'Строитель',names:['Беседка во дворе','Дом для семьи','Новая школа']},
        service:{partner:'garage',job:'driver',role:'Дальнобойщик',names:['Мастерская велосипедов','Ремонт тракторов','Городской автопарк']}
    };
    const repairs={
        flat:[['chair','Уютная мебель',3],['dish','Новая кухня',5]],
        cottage:[['garden','Фруктовый сад',4],['house','Тёплая веранда',7]],
        garage:[['tools','Полки для инструментов',2],['gear','Подъёмные ворота',3]]
    };
    for(let i=0;i<4;i++){
        const key='studio'+i;
        catalog[key]={name:'Студія №'+(i+1),art:'../walk/icons/interiors/kitchen.webp',num:i+1,place:'Виконкомівська, '+(i+1),price:330+i*30,
            rent:7+i,addressId:'sin-flat'+i,detail:'Мебльована студія з кухнею, ліжком та ванною кімнатою.'};
        repairs[key]=repairs.flat;
    }
    repairs.flatHall=repairs.flatSouth=repairs.flat;
    // Улица заведений (biz-street.js): ни команды, ни аренды — касса сама не растёт.
    Object.assign(catalog,globalThis.BizStreet?.catalog);
    // Квартиры в многоэтажках (apartments.js): тот же договор, та же касса аренды.
    if(typeof Apartments!=='undefined')for(const [key,spec] of Object.entries(Apartments.catalog)){
        catalog[key]={...spec};
        repairs[key]=repairs.flat;
    }
    // Баланс (prices.js): бизнес приносит деньги и без игрока и окупается
    // примерно за час-полтора. Выручку и аренду умножаем здесь, в одном месте.
    const boost=globalThis.GameBalance?.business||{rate:1,rent:1,shifts:12};
    // Касса «на день» (лестница бизнеса, 19.12): дело приносит без игрока не
    // больше дневного предела, а не «смены × комнаты». Раньше большое дело с
    // тремя помощниками давало ~5000 ₵ в день. Без prices.js — старые правила.
    const daily=boost.dayShare>0,DAY=24*60*60*1000;
    // Все дела и жильё семьи вместе: предел дня делится между ними по их силе (22.12).
    const familyDay=daily&&boost.familyDay||Infinity;
    const gearMax=daily?3:2;
    for(const spec of Object.values(catalog)){
        if(spec.rate)spec.rate=Math.round(spec.rate*boost.rate);
        if(spec.rent)spec.rent=Math.round(spec.rent*boost.rent);
        if(daily&&spec.gear)spec.gear.push(['icons/cars/niva.webp','Своя машина']);
    }
    const keys=Object.keys(catalog);
    for(const id of Object.keys(repairs))catalog[id].repairs=repairs[id];
    const valid=(n,max=Number.MAX_SAFE_INTEGER)=>Number.isSafeInteger(n)&&n>=0&&n<=max;
    const count=(n,max)=>valid(n,max)?n:0;
    const cap=p=>daily?1e6:(boost.shifts||12)*(1+p.rooms);
    const gearCost=(spec,p)=>Math.round(spec.price*(p.gear+1)*(boost.gear||.32));
    const roomCost=(spec,p)=>Math.round(spec.price*(p.rooms+1)*(boost.room||.55));
    // Ступенька 6: большая компания. Цена — несколько цен самого дела.
    const companyCost=spec=>Math.round(spec.price*(boost.companyPrice||4)/10)*10;
    // Сколько касса набирает за день без игрока: половина цены дела, плюс доля
    // от каждого улучшения (каждое окупается за 3–5 дней), компания — ещё ×1,5.
    // p.share — доля дела, когда у семьи их так много, что вместе они дают больше familyDay.
    // Она не сохраняется: каждый раз считается заново по тому, что куплено.
    function dayCap(spec,p){
        const own=ownCap(spec,p);
        return p.share<1?Math.floor(own*p.share):own;
    }
    function ownCap(spec,p){
        if(!daily)return Infinity;
        const grow=(assetCost(spec,p)-spec.price)*(spec.growShare??boost.growShare??0);
        const day=(spec.price*(spec.dayShare??boost.dayShare)+grow)*(p.company?boost.companyDay||1:1);
        return Math.min(boost.dayMax||Infinity,Math.round(day));
    }
    // Касса полна: за этот день уже набрано или незабранное копится целый день.
    const full=(spec,p)=>daily?Math.max(p.dayNet,p.idle)>=dayCap(spec,p):p.shifts>=cap(p);
    const trained=(p,id)=>p.staff.some(w=>w.id===id&&w.trained);
    const orderPay=(spec,p)=>(boost.order?boost.order.pay+boost.order.gear*p.gear:spec.rate+6+4*p.gear)+(trained(p,1)?3:0);
    const repairCost=(spec,step)=>Math.round(spec.price*(step+1)*.24);
    function rent(spec,p){
        const upgrades=spec.repairs;
        return spec.rent+(p.repairs?upgrades[0][2]:0)+(p.repairs===2?upgrades[1][2]:0);
    }
    function invested(spec,p){
        // Открытие компании — расход семьи. В формуле дохода у него свой множитель.
        return assetCost(spec,p)+(p.company?companyCost(spec):0);
    }
    function assetCost(spec,p){
        let amount=spec.price;
        for(let gear=0;gear<p.gear;gear++)amount+=gearCost(spec,{gear});
        for(let rooms=0;rooms<p.rooms;rooms++)amount+=roomCost(spec,{rooms});
        for(let i=0;i<p.repairs;i++)amount+=repairCost(spec,i);
        return amount;
    }
    function terms(spec,p){
        let sales=p.letOut?rent(spec,p):0,pay=0;
        for(const person of p.staff){
            const rank=wages.indexOf(person.wage);
            sales+=spec.rate+skill[rank]+p.gear*3;
            pay+=person.wage;
        }
        if(p.staff.length)sales+=2*(p.stars||0);
        return {sales,pay,net:sales-pay};
    }
    function clean(spec,data){
        const rooms=spec.team?count(data.rooms,2):0,staff=[];
        if(daily&&data.idle===undefined)data={...data,idle:Math.max(0,count(data.sales,1e7)-count(data.pay,1e7))};
        if(spec.team&&Array.isArray(data.staff))for(const a of data.staff.slice(0,rooms+1)){
            if(a&&valid(a.id,2)&&wages.includes(a.wage)&&!staff.some(b=>b.id===a.id))staff.push({id:a.id,wage:a.wage,trained:a.trained===true});
        }
        const p={rooms,staff,gear:spec.team?count(data.gear,gearMax):0,letOut:!!spec.rent&&data.letOut===true,
            sales:count(data.sales,1e7),pay:count(data.pay,1e7),shifts:count(data.shifts,daily?1e6:36),
            dayFrom:count(data.dayFrom),dayNet:count(data.dayNet,1e7),idle:count(data.idle,1e7),company:!!spec.team&&data.company===true,
            orders:count(data.orders),nextOrder:count(data.nextOrder),last:count(data.last),current:null};
        p.taken=count(data.taken);
        p.legacy=data.legacy===true||data.taken===undefined;
        p.repairs=spec.rent?count(data.repairs,2):0;
        p.stars=spec.team?count(data.stars,3):0;
        const task=data.project;
        p.project=spec.team&&p.stars<3&&task&&valid(task.orders,p.stars+1)&&valid(task.shifts,p.stars+1)
            ?{orders:task.orders,shifts:task.shifts}:null;
        p.pay=Math.min(p.pay,p.sales);
        p.shifts=Math.min(p.shifts,cap(p));
        const c=data.current;
        if(p.shifts<cap(p)&&c&&valid(c.sales,400)&&valid(c.pay,30)&&c.sales>c.pay&&valid(c.due)&&c.due>p.last&&c.due<=p.last+shift){
            p.current={sales:c.sales,pay:c.pay,due:c.due,crew:count(c.crew,7)};
        }
        return p;
    }
    // У начавшейся смены договор уже заключён. Задним числом ни повысить
    // цену, ни отменить зарплату нельзя. Считаем прошедшие смены за O(1).
    function shiftSales(spec,p,sales,pay){
        if(!daily)return sales;
        // Последняя смена может заполнить только остаток кассы. Зарплата по договору.
        const left=Math.max(0,dayCap(spec,p)-Math.max(p.dayNet,p.idle));
        return Math.min(sales,pay+left);
    }
    function start(spec,p,time){
        const {sales,pay}=terms(spec,p);
        if(!p.current&&sales&&!full(spec,p)){
            // Record who actually began this shift. Replacing a worker just
            // before payday must not grant experience to the new hire.
            const crew=p.staff.reduce((mask,w)=>mask|(1<<w.id),0);
            p.current={sales:shiftSales(spec,p,sales,pay),pay,due:time+shift,crew};
        }
    }
    // Новый день: дневной счёт кассы начинается заново.
    function roll(p,time){
        if(!p.dayFrom||p.dayFrom>time)p.dayFrom=time;
        else if(time>=p.dayFrom+DAY){p.dayFrom+=Math.floor((time-p.dayFrom)/DAY)*DAY;p.dayNet=0;}
    }
    function credit(p,sales,pay,n){
        p.sales+=sales;p.pay+=pay;p.shifts+=n;
        p.dayNet+=Math.max(0,sales-pay);p.idle+=Math.max(0,sales-pay);
        if(p.project)p.project.shifts=Math.min(p.stars+1,p.project.shifts+n);
    }
    // Дневная касса: доводим смены до «сейчас», не больше предела за день.
    function advance(spec,p){
        for(let guard=0;guard<64;guard++){
            if(!p.current){
                // Касса стояла полной. Следующий день начинается с его начала,
                // по одному дню: незабранное всё равно не больше одного дня.
                if(p.last<p.dayFrom+DAY)return;
                p.dayFrom+=DAY;p.dayNet=0;
                start(spec,p,p.dayFrom);
                if(!p.current){roll(p,p.last);return;}
                continue;
            }
            const c=p.current;
            if(c.due>p.last)return;
            roll(p,c.due);
            credit(p,shiftSales(spec,p,c.sales,c.pay),c.pay,1);
            const t=terms(spec,p),net=t.sales-t.pay;
            let extra=0;
            if(t.sales&&net>0){
                const room=dayCap(spec,p)-Math.max(p.dayNet,p.idle);
                extra=Math.max(0,Math.min(Math.floor((p.last-c.due)/shift),
                    Math.floor((p.dayFrom+DAY-1-c.due)/shift),Math.floor(room/net)));
            }
            if(extra)credit(p,t.sales*extra,t.pay*extra,extra);
            for(const w of p.staff)if(extra||(c.crew&(1<<w.id)))w.trained=true;
            p.current=null;
            start(spec,p,c.due+extra*shift);
        }
    }
    function project(spec,data,now,share=1){
        const p=clean(spec,data);
        if(share<1)Object.defineProperty(p,'share',{value:share});
        p.last=Math.max(now,p.last);
        if(daily){
            roll(p,p.dayFrom||p.last);
            if(!p.current)start(spec,p,p.last);
            advance(spec,p);
            return p;
        }
        const c=p.current;
        if(!c)start(spec,p,p.last);
        if(c&&c.due<=p.last){
            const t=terms(spec,p);
            const extra=t.sales?Math.min(cap(p)-p.shifts-1,Math.floor((p.last-c.due)/shift)):0;
            p.sales+=c.sales+t.sales*extra;p.pay+=c.pay+t.pay*extra;
            for(const w of p.staff)if(extra||(c.crew&(1<<w.id)))w.trained=true;
            if(p.project)p.project.shifts=Math.min(p.stars+1,p.project.shifts+1+extra);
            p.shifts+=1+extra;p.current=null;
            start(spec,p,c.due+extra*shift);
        }
        // Полная касса останавливает работу до сбора денег или расширения.
        return p;
    }
    function restore(data){
        const saved={};
        for(const id of keys){
            const entry=data?.[id];
            if(entry&&valid(entry.last)&&Array.isArray(entry.staff))saved[id]=clean(catalog[id],entry);
        }
        return saved;
    }
    function create(earth,clock=Date.now){
        const family=earth.family;
        function read(id){
            if(!Object.hasOwn(catalog,id))return null;
            const data=family.properties?.[id];
            if(!data||typeof data!=='object')return null;
            const p=project(catalog[id],data,clock(),share());
            if(boost.order)p.nextOrder=queue(p.last);
            return p;
        }
        function share(){
            if(familyDay===Infinity)return 1;
            let sum=0;
            for(const id of keys){
                const data=family.properties?.[id];
                if(data&&typeof data==='object')sum+=ownCap(catalog[id],clean(catalog[id],data));
            }
            return sum>familyDay?familyDay/sum:1;
        }
        // Одна очередь заказов на все дела семьи и подработку. Раньше шесть дел давали
        // шесть заказов подряд, и это было самым выгодным занятием в игре.
        function queue(now){
            let next=count(family.propertyWork?.nextOrder);
            for(const id of keys)next=Math.max(next,count(family.properties?.[id]?.nextOrder));
            // Переведённые назад часы планшета не должны закрыть заказы надолго.
            return Math.min(next,now+orderWait);
        }
        // Для первых заработков капитал не нужен. Одна очередь на все
        // предприятия, чтобы поездка в другое место не сбрасывала ожидание.
        function helper(){
            const data=family.propertyWork;
            const last=clock();
            return {orders:count(data?.orders),nextOrder:boost.order?queue(last):count(data?.nextOrder),last};
        }
        const fail=why=>({ok:false,why});
        // Лестница бизнеса (biz-ladder.js): каждая смена команды и заказ — «продано».
        const ladderSold=n=>{try{globalThis.BizLadder?.addSold?.(n,'property');}catch(e){console.warn('ladder',e);}};
        function contract(id,p=read(id)){
            if(!p||!catalog[id]?.team||p.stars>=3)return null;
            const plan=plans[id],n=p.stars+1;
            const work=family.professions?.version===1?family.professions:null;
            const skill=!work?0:typeof Professions==='undefined'?Math.min(9,count(work[plan.job]?.done)):Professions.level(Professions.read(work)[plan.job])-1;
            const skillBonus=2*skill;
            const partnerBonus=read(plan.partner)?10:0;
            const staffBonus=trained(p,2)?8:0;
            const base=n*(catalog[id].rate+18);
            const ready=!!p.project&&p.project.shifts>=n&&p.project.orders>=n&&p.staff.length>=n&&p.gear>=n-1;
            return {n,ready,name:plan.names[n-1],partner:plan.partner,job:plan.job,role:plan.role,
                skillBonus,partnerBonus,staffBonus,base,reward:base+partnerBonus+skillBonus+staffBonus};
        }
        // Commit all projected tills and the wallet in one save. A rejected
        // write (including a second open tab) leaves every till untouched.
        function commit(changes,cost){
            if(cost>family.coins)return fail('Не хватает '+(cost-family.coins)+' ₵.');
            if(!Number.isSafeInteger(family.coins-cost))return fail('Кошелёк заполнен.');
            const old=family.properties;
            family.properties={...old,...changes};
            if(!earth.pay(cost)){
                if(old===undefined)delete family.properties;else family.properties=old;
                return fail('Не удалось сохранить. Монеты остались на месте.');
            }
            return {ok:true,amount:-cost};
        }
        function collectAll(only){
            const changes={};
            let total=0,sold=0;
            for(const id of only?[only]:keys){
                const p=read(id);
                if(!p||p.sales<=p.pay)continue;
                const amount=p.sales-p.pay;
                total+=amount;
                if(!valid(p.taken+amount))return fail('Сумма слишком велика.');
                p.taken+=amount;
                if(catalog[id].team)sold+=p.shifts;
                p.sales=p.pay=p.shifts=p.idle=0;
                start(catalog[id],p,p.last);
                changes[id]=p;
            }
            if(!total)return fail('В кассе пока пусто.');
            const res=commit(changes,-total);
            if(res.ok&&sold)ladderSold(sold);
            return res;
        }
        function act(id,action,value){
            if(!Object.hasOwn(catalog,id))return fail('Нет такого объекта.');
            const spec=catalog[id];
            let p=read(id),cost=0;
            if(action==='help'&&!p&&spec.team){
                const w=helper(),previous=family.propertyWork;
                if(w.nextOrder>w.last)return fail('Следующий заказ ещё не готов.');
                if(value!==w.orders%spec.orders.length)return fail('Посмотри на заказ и попробуй ещё раз.');
                if(!Number.isSafeInteger(family.coins+helperPay))return fail('Кошелёк заполнен.');
                family.propertyWork={orders:w.orders+1,nextOrder:w.last+orderWait};
                if(!earth.pay(-helperPay)){
                    if(previous===undefined)delete family.propertyWork;else family.propertyWork=previous;
                    return fail('Не удалось сохранить заказ. Попробуй ещё раз.');
                }
                return {ok:true,amount:helperPay};
            }
            if(action==='buy'){
                if(p)return fail('Уже куплено.');
                const lock=cityLock(id);
                if(lock)return fail(lock);
                p=clean(spec,{taken:0});p.last=clock();cost=spec.price;
            }else if(!p)return fail('Сначала купи объект.');
            else if(action==='collect'){
                return collectAll(id);
            }else if(action==='renovate'&&spec.rent&&value===p.repairs&&value<2){
                cost=repairCost(spec,p.repairs++);
            }else if(action==='rent'&&spec.rent&&typeof value==='boolean'&&p.letOut!==value){
                p.letOut=value;
                if(!value)p.current=null;
            }else if(!spec.team)return fail('Такого действия здесь нет.');
            else if(action==='hire'){
                if(p.staff.length>=1+p.rooms)return fail('Сначала расширь помещение.');
                const member=typeof value==='number'?spec.team.findIndex((_,i)=>!p.staff.some(w=>w.id===i)):value?.id;
                const wage=typeof value==='number'?value:value?.wage;
                if(!valid(member,2)||p.staff.some(w=>w.id===member))return fail('Выбери свободного работника.');
                if(!wages.includes(wage))return fail('Выбери зарплату.');
                p.staff.push({id:member,wage,trained:false});
            }else if(action==='wage'||action==='dismiss'){
                const i=p.staff.findIndex(w=>w.id===value?.id);
                if(i<0)return fail('Выбери работника.');
                if(action==='dismiss'){
                    if(p.current)p.current.crew&=~(1<<value.id);
                    p.staff.splice(i,1);
                }else if(wages.includes(value.wage))p.staff[i].wage=value.wage;
                else return fail('Выбери зарплату.');
            }else if((action==='gear'||action==='expand')&&daily&&p.stars<1){
                return fail('Сначала сдай первый проект.');
            }else if(action==='gear'&&p.gear<gearMax&&value===p.gear){
                cost=gearCost(spec,p);p.gear++;
            }else if(action==='expand'&&p.rooms<2&&value===p.rooms){
                cost=roomCost(spec,p);p.rooms++;
            }else if(action==='accept'&&!p.project&&value===p.stars&&p.stars<3){
                p.project={orders:0,shifts:0};
            }else if(action==='deliver'&&p.project&&value===p.stars){
                const bid=contract(id,p);
                if(!bid.ready)return fail('Заверши все шаги проекта.');
                p.sales+=bid.reward;p.stars++;p.project=null;
            }else if(action==='order'){
                if(p.last<p.nextOrder)return fail('Следующий заказ ещё не готов.');
                if(value!==p.orders%spec.orders.length)return fail('Посмотри на заказ и попробуй ещё раз.');
                if(p.project)p.project.orders=Math.min(p.stars+1,p.project.orders+1);
                p.sales+=orderPay(spec,p);p.orders++;p.nextOrder=p.last+(trained(p,0)?30000:orderWait);
            }else if(action==='company'&&daily){
                if(p.company)return fail('Компания уже открыта.');
                if(p.stars<3)return fail('Сначала сдай три проекта.');
                if(companyOf())return fail('Большая компания у семьи уже есть.');
                cost=companyCost(spec);p.company=true;
            }else return fail('Проверь условия ещё раз.');
            start(spec,p,p.last);
            const result=commit({[id]:p},cost);
            if(result.ok&&action==='order')ladderSold(1);
            return result;
        }
        // Ступенька 4 лестницы: первое дело в городе — после 250 проданных вещей
        // (корзинка, лавка). Кто уже владеет делом, покупает дальше без замка.
        function cityLock(id){
            const L=globalThis.BizLadder;
            if(!catalog[id].team||!L?.can||L.can('city'))return '';
            if(keys.some(k=>catalog[k].team&&family.properties?.[k]))return '';
            return 'Сначала продай '+L.need('city')+' вещей в своей лавке. Продано: '+L.sold+'.';
        }
        // Своя большая компания (одна на семью): id дела или null.
        function companyOf(){
            return keys.find(k=>catalog[k].team&&family.properties?.[k]?.company===true)||null;
        }
        // Ступеньки 4–6 лестницы бизнеса по тому, что уже куплено.
        function ladder(){
            const own=keys.filter(k=>catalog[k].team).map(k=>[k,read(k)]).filter(([,p])=>p);
            // Не скрываем уже пройденную ступень из-за другого дела с дорогим оборудованием.
            const grown=p=>p.rooms>=1&&p.gear>=1;
            const candidates=own.filter(([,p])=>p.company);
            const expanded=own.filter(([,p])=>grown(p));
            const group=candidates.length?candidates:expanded.length?expanded:own;
            const best=group.sort(([,a],[,b])=>b.stars-a.stars||b.rooms+b.gear-a.rooms-a.gear)[0];
            const p=best?.[1];
            return {id:best?.[0]||null,city:!!p,grow:expanded.length>0,company:!!companyOf(),
                stars:p?.stars||0,rooms:p?.rooms||0,gear:p?.gear||0};
        }
        return {read,act,helper,contract,collectAll,ladder,companyOf,cityLock};
    }
    return {catalog,keys,restore,create,terms,wages,shift,helperPay,cap,orderPay,gearCost,roomCost,repairCost,rent,invested,
        daily,gearMax,dayCap,full,companyCost};
})();
