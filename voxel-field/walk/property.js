'use strict';

// Владелец — семья. Доход появляется в кассе, а не в кошельке.
// Время реальное. Пока никто не смотрит кассу, таймер или запись на диск не нужны.
const PropertyBook=(()=>{
    const shift=3*60*1000, orderWait=45*1000, helperPay=8;
    const wages=[3,6,10], skill=[0,4,10];
    const catalog={
        flat:{name:'Квартира в городе',art:'chair',place:'Старый город',price:480,rent:9,model:'stone',
            detail:'Квартира в каменном доме. Здесь можно отдохнуть или поселить жильцов.'},
        cottage:{name:'Загородный дом',art:'house',place:'Ольховая слобода',price:720,rent:14,
            x:111,z:95,color:'#b76a46',detail:'Домик с верандой за городом. Отдыхай здесь или сдавай его семье.'},
        garage:{name:'Гараж',art:'garage',place:'Берег притока',price:160,rent:4,
            x:-151,z:201,color:'#608695',detail:'Место для транспорта. Сдай гараж соседям и получай арендную плату.'},
        farm:{name:'Ферма',art:'tractor',place:'Западная ферма',price:280,rate:9,
            x:-197,z:10,color:'#ba5947',team:['Вера','Иван','Ася'],role:'Фермер',
            gear:[['water','Поливочная система'],['tractor','Мини-трактор']],room:'Теплица',
            orders:[['egg','Яйца'],['apple','Яблоки'],['seeds','Семена']],detail:'Собирай заказы на ферме и продавай урожай вместе с помощниками.'},
        store:{name:'Магазин',art:'market',place:'Центр',door:'shop',price:360,rate:11,
            team:['Коля','Рита','Федя'],role:'Продавец',gear:[['chest','Витрина'],['abacus','Новая касса']],room:'Торговый зал',
            orders:[['soap','Мыло'],['book','Книга'],['ball_game','Мяч']],detail:'Открой отдел в городском магазине. Поставщики привозят товар сами.'},
        cafe:{name:'Кафе',art:'dish',place:'Центр',door:'cafe',price:510,rate:13,
            team:['Соня','Миша','Даша'],role:'Повар',gear:[['food','Новая печь'],['dish','Кухонная линия']],room:'Веранда',
            orders:[['dish','Горячий обед'],['fish','Рыба'],['water','Вода']],detail:'Готовь заказы для гостей. Обслуживание столиков в городе продолжается.'},
        mill:{name:'Лесопилка',art:'logs',place:'Северные холмы',price:630,rate:15,
            x:-37,z:-186,color:'#976043',team:['Пётр','Таня','Степан'],role:'Столяр',
            gear:[['tools','Пильный станок'],['loader','Погрузчик']],room:'Сушильный цех',
            orders:[['logs','Брёвна'],['axe','Топор'],['chest','Ящик']],detail:'Готовь древесину и отправляй заказы строителям.'},
        builder:{name:'Строительная компания',art:'blocks',place:'Центр',door:'office',price:960,rate:20,
            team:['Оля','Максим','Яна'],role:'Строитель',gear:[['tools','Бетономешалка'],['loader','Экскаватор']],room:'Проектный отдел',
            orders:[['pencil','Карандаш'],['blocks','Блоки'],['spade','Лопата']],detail:'Принимай заказы на стройку в офисе у площади.'},
        service:{name:'Автосервис',art:'tools',place:'Дальние луга',price:770,rate:17,
            x:231,z:-5,color:'#357f85',team:['Рома','Настя','Женя'],role:'Механик',
            gear:[['tools','Подъёмник'],['gear','Диагностика']],room:'Ремонтный бокс',
            orders:[['tools','Инструменты'],['gear','Шестерня'],['water','Вода']],detail:'Помогай водителям с ремонтом и открывай новые боксы.'}
    };
    const keys=Object.keys(catalog);
    const valid=(n,max=Number.MAX_SAFE_INTEGER)=>Number.isSafeInteger(n)&&n>=0&&n<=max;
    const count=(n,max)=>valid(n,max)?n:0;
    const cap=p=>12*(1+p.rooms);
    const gearCost=(spec,p)=>Math.round(spec.price*(p.gear+1)*.32);
    const roomCost=(spec,p)=>Math.round(spec.price*(p.rooms+1)*.55);
    const orderPay=(spec,p)=>spec.rate+6+4*p.gear;
    function terms(spec,p){
        let sales=p.letOut?spec.rent:0,pay=0;
        for(const person of p.staff){
            const rank=wages.indexOf(person.wage);
            sales+=spec.rate+skill[rank]+p.gear*3;
            pay+=person.wage;
        }
        return {sales,pay,net:sales-pay};
    }
    function clean(spec,data){
        const rooms=spec.team?count(data.rooms,2):0,staff=[];
        if(spec.team&&Array.isArray(data.staff))for(const a of data.staff.slice(0,rooms+1)){
            if(a&&valid(a.id,2)&&wages.includes(a.wage)&&!staff.some(b=>b.id===a.id))staff.push({id:a.id,wage:a.wage});
        }
        const p={rooms,staff,gear:spec.team?count(data.gear,2):0,letOut:!!spec.rent&&data.letOut===true,
            sales:count(data.sales,1e7),pay:count(data.pay,1e7),shifts:count(data.shifts,36),
            orders:count(data.orders),nextOrder:count(data.nextOrder),last:count(data.last),current:null};
        p.pay=Math.min(p.pay,p.sales);
        p.shifts=Math.min(p.shifts,cap(p));
        const c=data.current;
        if(p.shifts<cap(p)&&c&&valid(c.sales,120)&&valid(c.pay,30)&&c.sales>c.pay&&valid(c.due)&&c.due>p.last&&c.due<=p.last+shift)p.current={sales:c.sales,pay:c.pay,due:c.due};
        return p;
    }
    // У начавшейся смены договор уже заключён. Задним числом ни повысить
    // цену, ни отменить зарплату нельзя. Считаем прошедшие смены за O(1).
    function start(spec,p,time){
        const {sales,pay}=terms(spec,p);
        if(!p.current&&sales&&p.shifts<cap(p))p.current={sales,pay,due:time+shift};
    }
    function project(spec,data,now){
        const p=clean(spec,data);
        p.last=Math.max(now,p.last);
        const c=p.current;
        if(!c)start(spec,p,p.last);
        if(c&&c.due<=p.last){
            const t=terms(spec,p);
            const extra=t.sales?Math.min(cap(p)-p.shifts-1,Math.floor((p.last-c.due)/shift)):0;
            p.sales+=c.sales+t.sales*extra;p.pay+=c.pay+t.pay*extra;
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
            return data&&typeof data==='object'?project(catalog[id],data,clock()):null;
        }
        // Для первых заработков капитал не нужен. Одна очередь на все
        // предприятия, чтобы поездка в другое место не сбрасывала ожидание.
        function helper(){
            const data=family.propertyWork;
            return {orders:count(data?.orders),nextOrder:count(data?.nextOrder),last:clock()};
        }
        function act(id,action,value){
            const fail=why=>({ok:false,why});
            if(!Object.hasOwn(catalog,id))return fail('Нет такого объекта.');
            const spec=catalog[id],old=family.properties;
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
                p=clean(spec,{});p.last=clock();cost=spec.price;
            }else if(!p)return fail('Сначала купи объект.');
            else if(action==='collect'){
                cost=p.pay-p.sales;
                if(cost>=0)return fail('В кассе пока пусто.');
                p.sales=p.pay=p.shifts=0;
            }else if(action==='rent'&&spec.rent&&typeof value==='boolean'&&p.letOut!==value){
                p.letOut=value;
                if(!value)p.current=null;
            }else if(!spec.team)return fail('Такого действия здесь нет.');
            else if(action==='hire'){
                if(p.staff.length>=1+p.rooms)return fail('Сначала расширь помещение.');
                const member=spec.team.findIndex((_,i)=>!p.staff.some(w=>w.id===i));
                if(!wages.includes(value))return fail('Выбери зарплату.');
                p.staff.push({id:member,wage:value});
            }else if(action==='wage'||action==='dismiss'){
                const i=p.staff.findIndex(w=>w.id===value?.id);
                if(i<0)return fail('Выбери работника.');
                if(action==='dismiss')p.staff.splice(i,1);
                else if(wages.includes(value.wage))p.staff[i].wage=value.wage;
                else return fail('Выбери зарплату.');
            }else if(action==='gear'&&p.gear<2&&value===p.gear){
                cost=gearCost(spec,p);p.gear++;
            }else if(action==='expand'&&p.rooms<2&&value===p.rooms){
                cost=roomCost(spec,p);p.rooms++;
            }else if(action==='order'){
                if(p.last<p.nextOrder)return fail('Следующий заказ ещё не готов.');
                if(value!==p.orders%spec.orders.length)return fail('Посмотри на заказ и попробуй ещё раз.');
                p.sales+=orderPay(spec,p);p.orders++;p.nextOrder=p.last+orderWait;
            }else return fail('Проверь условия ещё раз.');
            if(cost>family.coins)return fail('Не хватает '+(cost-family.coins)+' ₵.');
            if(!Number.isSafeInteger(family.coins-cost))return fail('Кошелёк заполнен.');
            start(spec,p,p.last);
            // Состояние и монеты проходят через одну запись earth.save, включая
            // защиту от устаревшей вкладки. При отказе откатываем и владение.
            family.properties={...old,[id]:p};
            if(!earth.pay(cost)){
                if(old===undefined)delete family.properties;else family.properties=old;
                return fail('Не удалось сохранить. Монеты остались на месте.');
            }
            return {ok:true,amount:-cost};
        }
        return {read,act,helper};
    }
    return {catalog,keys,restore,create,terms,wages,shift,helperPay,cap,orderPay,gearCost,roomCost};
})();
