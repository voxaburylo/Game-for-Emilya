'use strict';

// Городские часы идут и вдали от игрока. Одна минута города = 1,5 с.
// Деньги и встречи считаются от начала дня, без таймеров на каждого жителя.
const TownLife=(()=>{
    const minuteMs=1500,day=1440,originKey='riverside.town.started.v1';
    const cast=[
        // Внешность из редактора, занятие, адрес, рабочее место, смена, заработок, сбережения.
        [5,'Врач','Заботливый','Каменный дом','hospital',435,945,32,86,'После приёма люблю посидеть с удочкой.'],
        [1,'Учительница','Терпеливая','Дом с цветами','school',405,850,26,58,'Сегодня мы рисовали реку. У всех получилась разная!'],
        [2,'Пекарь','Щедрый','Кирпичный дом','bakery',365,805,24,42,'Самый первый хлеб отдаю соседям.'],
        [0,'Бариста','Общительная','Дом с черепицей','cafe',455,930,22,64,'Я уже запомнила, кто любит какао с корицей.'],
        [4,'Продавец','Внимательная','Красный дом','shop',422,900,23,51,'Утром привезли яблоки. Как же они пахнут!'],
        [3,'Пожарный','Решительный','Дом у лавки','fire',395,935,31,77,'Перед сменой всегда проверяю снаряжение.'],
        [6,'Школьница','Любознательная','Дом у сквера','school',440,795,12,24,'Хочу узнать, откуда берётся радуга.'],
        [7,'Курьер','Энергичный','Дом с аркой','office',470,920,21,39,'Знаю все короткие дорожки в Старом городе.']
    ];
    const names=['Олег','Света','Дима','Катя','Зарина','Артём','Ника','Ваня'];
    const dogs={1:{name:'Буся',color:0xc13535},5:{name:'Рекс',color:0x187ccc},7:{name:'Норд',color:0xf4ae18}};
    const places={home:'Дома',hospital:'Больница',cafe:'Кафе',bakery:'Пекарня',shop:'Магазин',
        fire:'Пожарная часть',office:'Офис',school:'Школа',pier:'Речные мостки',square:'У фонтана',
        park:'Сквер',hall:'Ратуша',market:'У лавки',bridge:'Набережная'};
    const time=m=>[Math.floor(m/60)%24,Math.floor(m%60)].map(v=>String(v).padStart(2,'0')).join(':');
    const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
    // Сон в палатке (forest-camp.js) проматывает ночь: все часы города сдвигаются вместе.
    // saved — сколько минут уже записано в originKey: новые часы их второй раз не прибавят.
    let ahead=0,saved=0;
    const skip=minutes=>{if(minutes>0)ahead+=minutes;};
    function keepSkip(store){
        if(ahead===saved)return;
        try{
            const zero=Number(store.getItem(originKey));
            if(Number.isSafeInteger(zero)&&zero>0){store.setItem(originKey,String(Math.round(zero-(ahead-saved)*minuteMs)));saved=ahead;}
        }catch{}
    }
    function clock(store,now=Date.now){
        const base=saved;
        const start=now();
        let zero;
        try{zero=Number(store.getItem(originKey));}catch{}
        if(!Number.isSafeInteger(zero)||zero<=0||zero>start){
            zero=start;
            try{store.setItem(originKey,String(zero));}catch{}
        }
        return ()=>435+Math.max(0,now()-zero)/minuteMs+ahead-base;
    }
    // Узлы следуют изгибам тротуаров. Переходы через главную улицу
    // привязаны к трём зебрам, подходы к дверям — к фасадам из редактора.
    // В каком доме живёт каждый горожанин: модель, перекрёсток у двери, номер такого дома в городе.
    const homes=[['stone','stone'],['flowers','flowers'],['brick','brick'],['tiled','tile'],['red','red'],
        ['twin','twin'],['arcade','asia'],['twin','arch',1]];
    function streets(plan,piers,meetings){
        const nodes=new Map(),items=plan.layout.items;
        function node(id,x,z){nodes.set(id,{x,z,edges:new Map()});}
        function link(a,b){
            const p=nodes.get(a),q=nodes.get(b),d=distance(p,q);
            p.edges.set(b,d);q.edges.set(a,d);
        }
        function line(...points){
            let prev;
            for(const point of points){
                if(Array.isArray(point))node(...point);
                const id=Array.isArray(point)?point[0]:point;
                if(prev)link(prev,id);
                prev=id;
            }
        }
        line(['west',20.5,-21.6],['stone',27,-21.6],['market',36.3,-21.6],['twin',45.4,-21.6],['east',51,-21.6]);
        line('west',['mid',20.5,-34],['nw',20.5,-48.22],['asia',31.5,-48.22],['archWest',44,-48.22],['arch',45.8,-48.55],['archEast',47.7,-48.22],['ne',51,-48.22],'east');
        line('nw',['brick',20.5,-55.6],['flowers',26,-55.6],['hall',36,-55.6],['red',45.9,-55.6],['tile',54.3,-55.6],'ne');
        line('mid',['bridge',14.5,-34]);
        line('west',['westTurn',20.5,-14.8],['side',20.5,2.23]);
        line('westTurn',['eastTurn',51,-14.8],'east');
        line('eastTurn',['walk',53.8,-11.3],['corner',53.8,-1.5],['gate',54,2.23]);
        line('side',['bread',37,2.23],['shopCross',46,2.23],['lampTurn',51,2.23],['binTurn',53,2.75],'gate',['centre',64,2.23],['eastLamp',70,2.23],['cafeWalk',75.5,2.74],['coffeeCross',82,2.23]);
        line(['fireGate',29.5,11.65],['binSouth',37,11.65],['officeCross',46,11.65],['south',64,11.65],['clinicCross',82,11.65]);
        link('officeCross','shopCross');link('centre','south');link('clinicCross','coffeeCross');
        line('corner',['notice',57.2,-1.94],['square',63.9,-1.5],['park',70.5,-1.5],['schoolWalk',73.6,-1.5],['eastPark',73.6,-10.2],['schoolGate',76,-12.6]);
        link('square','centre');line('schoolWalk',['cafeTurn',74.38,.7],['cafeBin',74.52,2.67],'cafeWalk');
        const pier=piers?.find(p=>p.dir===-1);
        line('fireGate',['riverTurn',18,12.4],['trail',17,24],['slope',15,35],['bank',11.3,44],
            ['shore',11.9,54],['shore2',13,69],['deck',pier?.x0??12.1,pier?.z??75],['pier',pier?.end.x??6.6,pier?.z??75]);
        const stops=[];
        function facade(o,side,front){
            const d=plan.dims(o).d/2+front,a=o.r||0;
            return {x:o.x+Math.cos(a)*side+Math.sin(a)*d,z:o.z-Math.sin(a)*side+Math.cos(a)*d};
        }
        function stop(id,o,gate,side=0,front=1){
            const at=o?facade(o,side,front):nodes.get(gate);
            node(id,at.x,at.z);link(id,gate);
            return id;
        }
        const gates={shop:'shopCross',bakery:'bread',office:'officeCross',hospital:'clinicCross',
            school:'schoolGate',fire:'fireGate',cafe:'coffeeCross'};
        // Тот же план, что и у игрока. Двери, мебель и точки остановок
        // поворачиваются вместе со зданием. В тесных домах остаётся вход.
        const interiors=new Map(),facing=new Map();
        for(const [job,gate] of Object.entries(gates)){
            const o=items.find(o=>o.s===job);
            const room=o&&typeof cityVenuePlan==='function'&&cityVenuePlan(o,plan);
            if(!room||o.w<6||o.d<6)continue;
            const add=(from,id,x,z,yaw)=>{
                const p=room.point(x,z);
                node(id,p.x,p.z);link(from,id);
                if(yaw!=null)facing.set(id,(o.r||0)+yaw);
                return id;
            };
            const pavement=add(gate,job+'-outside',0,o.d/2+1.1);
            const door=add(pavement,job+'-door',0,o.d/2);
            const hall=add(door,job+'-hall',0,job==='hospital'?1.25:.85);
            const counter=room.local(room.counter.x,room.counter.z)[1];
            interiors.set(job,(id,i,other=false)=>{
                if(job==='hospital'){
                    if(i===7)return add(hall,id,1.23,counter,0);
                    return add(hall,id,other?3:-3,1.25,other?-.4:.4);
                }
                if(job==='cafe'&&i===0&&o.w>=7.6){
                    return add(hall,id,-o.w*.295+1.25,.85,Math.PI/2);
                }
                if(job==='office'){
                    // Курьер у своего стола с компьютером, гость у стойки приёмной.
                    if(i===7&&!other)return add(hall,id,-Math.min(2.1,o.w/2-2.9),-.55,-Math.PI/2);
                    return add(hall,id,1.1,counter,0);
                }
                if(job==='shop'){
                    if(other==='pay')return add(hall,id,-1.15,counter,0);
                    const shelf=other||i!==4;
                    const x=shelf?([1,3,5].includes(i)?-1:1)*Math.min(2.46,o.w/2-1.2):1.28;
                    const z=shelf?[0,1.65,.72,.54,-.59,-.65,1.96,.75][i]:counter;
                    // Не доходить до стеллажей в уменьшенном магазине.
                    return add(hall,id,shelf&&o.d>=8&&o.w>=7.6?x:x*.68,z,shelf?Math.sign(x)*Math.PI/2:0);
                }
                const side=(i===2&&job==='bakery'||i===3&&job==='cafe')?1:-1;
                return add(hall,id,side*(other?-1:1)*Math.min(1.28,o.w*.17),counter,0);
            });
        }
        for(let i=0;i<cast.length;i++){
            const [model,gate,n=0]=homes[i];
            const home=items.filter(o=>o.m===model)[n];
            const row={home:stop('home'+i,home,gate,0,i===2?.48:.34)};
            for(const [job,entry] of Object.entries(gates)){
                const inside=interiors.get(job);
                if(inside){
                    row[job]=inside(job+i,i);
                    if(job==='shop')row.pay=inside('pay'+i,i,'pay');
                    if(cast[i][4]===job)row.second=inside(job+i+'-second',i,true);
                    continue;
                }
                const building=items.find(o=>o.s===job||o.use===job);
                const side=job==='bakery'&&i===7?-1.6:job==='hospital'&&i===7?-1.6:job==='school'?(i===6?-1.45:1.45):job==='office'&&i===5?-1.45:job==='cafe'?(i===3?1.7:-1.7):job==='shop'?[0,-1.5,1.45,-.64,2.6,-2.44,.5,-3.36][i]:1.45;
                row[job]=stop(job+i,building,entry,side,job==='office'?.62:1.05);
            }
            // Разные места у фонтана и в сквере, в том числе в обеденный час.
            for(const area of ['square','park']){
                const at=nodes.get(area);
                row[area]=area+i;
                node(row[area],at.x+[-1.43,-1.58,.74,1.78,-2.2,-.65,.8,1.86][i],at.z+(i<4?.88:-.94));
                link(row[area],area);
            }
            // Беседуют в стороне от сквозного прохода и перехода к фонтану.
            const meet=meetings[i>>1],q=nodes.get(meet);
            node('friend'+i,q.x+(i%2?.86:-.86),q.z+(meet==='hall'?-1.2:1.75));link('friend'+i,meet);
            row.friend='friend'+i;stops.push(row);
        }
        const paths=new Map();
        function path(from,to){
            const key=from+'/'+to;
            if(paths.has(key))return paths.get(key);
            const costs=new Map([[from,0]]),via=new Map(),queue=new Set([from]);
            while(queue.size){
                let id;
                for(const k of queue)if(id===undefined||costs.get(k)<costs.get(id))id=k;
                if(id===to)break;
                queue.delete(id);
                for(const [k,d] of nodes.get(id).edges){
                    const v=costs.get(id)+d;
                    if(v>=(costs.get(k)??Infinity))continue;
                    costs.set(k,v);via.set(k,id);queue.add(k);
                }
            }
            const points=[];
            for(let k=to;k!==undefined;k=via.get(k)){
                const p=nodes.get(k);
                if(!points.length||distance(points[0],p)>.001)points.unshift({x:p.x,z:p.z,m:costs.get(k)});
            }
            paths.set(key,points);return points;
        }
        return {path,stops,facing};
    }
    function raining(total){
        // Погода общая для всего мира (weather.js): зонтики у горожан, когда там идёт дождь.
        if(typeof WorldWeather!=='undefined')return WorldWeather.raining(total);
        const minute=total%day,shift=(Math.floor(total/day)*43)%145;
        return minute>=482+shift&&minute<527+shift||minute>=915+shift&&minute<959+shift;
    }
    // В этих заведениях за прилавком стоит свой работник (venue-crew.js,
    // venue-kitchen.js, clinic-staff.js). Горожанин с той же работой во время
    // смены «становится» им и не стоит вторым у той же печи или кассы.
    function staffed(job,o,crew=globalThis.VenueCrew){
        if(!o||o.w<6||o.d<6)return false;
        if(job==='hospital')return typeof createClinicStaff==='function'&&o.w>=14&&o.d>=9&&o.h>=3.6;
        if(job==='cafe')return !!crew?.cafe&&o.w>=7.6;
        return (job==='bakery'||job==='shop')&&!!crew?.[job];
    }
    function build(plan,piers,date=0){
        const even=date%2===1;
        const meetings=even?['park','square','bridge','hall']:['square','park','hall','market'];
        const {path,stops,facing}=streets(plan,piers,meetings);
        return cast.map(([look,job,trait,home,work,start,end,pay,cash,line],i)=>{
            const friend=i^1,speed=[1.34,1.39,1.25,1.42,1.32,1.56,1.45,1.61][i];
            const agenda=[];
            function add(at,where,action,anim='idle',amount=0,dog=false,station=where){
                const id=stops[i][station]||stops[i][where]||where,prev=agenda[agenda.length-1];
                const route=path(prev?.id||id,id),length=route[route.length-1].m;
                const carry=prev?.where==='shop'&&prev.amount<0?'groceries':
                    (i===2&&where==='cafe'||i===7&&where==='hospital')?'order':null;
                const place=where==='friend'?meetings[i>>1]:where;
                agenda.push({at,where,id,action,anim,amount,dog,carry,yaw:facing.get(id),place:places[place],route,length,
                    arrive:at+length/(speed*minuteMs/1000)});
            }
            add(0,'home','Спит');
            add(start-52,'home','Просыпается','stretch');
            add(start-40,'home','Завтракает','eat',-2);
            const duty=['Принимает пациентов','Ведёт урок','Печёт хлеб','Готовит кофе','Обслуживает покупателей','На дежурстве','Учится','Принимает заказы'][i];
            const shift=at=>add(at,work,duty,i===2||i===3?'cook':'idle');
            function errand(at,back,label){
                add(at,work,label,'idle',0,false,'second');
                shift(back);
            }
            shift(start);
            if(i===0)errand(546,608,'Проверяет самочувствие пациентов');
            if(i===3)errand(583,635,'Проверяет заказы');
            if(i===4)errand(529,592,'Проверяет запасы');
            if(i===1||i===6){
                add(i===1?575:577,even?'square':'park',i===1?'Ведёт урок рисования':even?'Рисует фонтан':'Рисует деревья');
                agenda[agenda.length-1].lesson=true;
                add(i===1?611:613,work,duty);
            }
            if(i===2){
                add(495,'cafe','Доставляет свежий хлеб');
                shift(551);
            }
            if(i===5){
                add(530,'office','Проверяет пожарную безопасность');
                add(594,work,duty);
            }
            if(i!==7){
                const lunch=i===3?685:653+13*i;
                add(lunch,i===0||i===3?'park':'square','Обедает','eat',-1);
                shift(lunch+47);
                if(i===0)errand(783,849,'Проводит осмотр');
                if(i===2)errand(773,791,'Выкладывает хлеб');
                if(i===3)errand(815,868,'Принимает заказы');
                if(i===4)errand(811,864,'Расставляет товары');
            }
            if(i===7){add(620,'bakery','Забирает заказ');add(684,'hospital','Доставляет заказ');add(755,'office','На смене');}
            if(i===0){
                add(end,'cafe','Пьёт чай','drink',-4);
                add(1020,'friend','Встреча со Светой','idle');
                add(1090,'pier','Рыбачит','fish');
            }else{
                const meet=[1020,1020,1000,1000,1070,1062,1060,1060][i];
                add(end,'shop','Выбирает продукты','idle',0,false,i===4?'second':'shop');
                // Развести очередь по времени. Покупку оплачивают у кассы.
                const payAt=[0,886,836,974,909,960,828,931][i];
                add(payAt,'shop','Оплачивает покупки','idle',-6,false,'pay');
                if(i===7)add(payAt+7,'bakery','Уточняет заказ на завтра');
                else if(i!==3){
                    const fountain=i===2||i===4;
                    add(payAt+7,fountain?'square':'park',fountain?'Гуляет у фонтана':'Отдыхает в сквере');
                }
                add(meet,'friend',['','Встреча с Олегом','Встреча с Катей','Встреча с Димой','Встреча с Артёмом','Встреча с Зариной','Встреча с Ваней','Встреча с Никой'][i]);
                if(i===1||i===5||i===7){
                    add(meet+(i===1?(even?43:48):i===5?76:55),'home','Забирает собаку');
                    if(i===5)agenda[agenda.length-1].carry='apples';
                    add(meet+135,(even?{1:'hall',5:'bridge',7:'market'}:{1:'bridge',5:'market',7:'hall'})[i],'Гуляет с собакой','idle',0,true);
                    add(meet+195,'home','Возвращается с прогулки','idle',0,true);
                    add(Math.ceil(agenda[agenda.length-1].arrive)+2,'home','Кормит собаку');
                }else if(i===3||i===4){
                    add(meet+75,'bakery','Покупает хлеб','idle',-3);
                    add(meet+(i===3?156:134),'home','Готовит ужин','cook');
                }else if(i===6)add(meet+74,'home','Делает уроки');
                else add(meet+80,'home','Отдыхает дома');
            }
            add(i===0?1235:1280+i*3,'home','Ужинает','eat',-3);
            add(1408+i*3,'home','Спит');
            const daily=pay+agenda.reduce((n,a)=>n+a.amount,0);
            const behind=staffed(work,plan.layout.items.find(o=>o.s===work));
            return {i,date,name:names[i],dog:dogs[i],look,job,trait,home,friend,line,work,behind,speed,end,pay,cash,daily,agenda,
                meet:agenda.find(a=>a.where==='friend')};
        });
    }
    function point(route,m){
        for(let i=1;i<route.length;i++){
            const a=route[i-1],b=route[i];
            if(m>b.m)continue;
            const t=Math.max(0,(m-a.m)/(b.m-a.m));
            return {x:a.x+(b.x-a.x)*t,z:a.z+(b.z-a.z)*t,yaw:Math.atan2(a.x-b.x,a.z-b.z)};
        }
        const p=route[route.length-1];return {x:p.x,z:p.z,yaw:0};
    }
    // На остановке собака обходит хозяина сбоку. Уходим с проезжей
    // части к набережной, площади или вдоль ряда магазинов.
    const sniffSpots={bridge:[-.85,-2.55],hall:[1.25,-2.45],market:[2.6,.77]};
    function companion(r,s){
        const leg=s.at,m=s.meters,home=leg.where==='home';
        const prev=r.agenda[r.agenda.indexOf(leg)-1];
        const place=home?prev.where:leg.where;
        const sign=place==='market'?1:-1;
        const lag=Math.min(m,leg.length)-1.05;
        if(!home&&!s.walk){
            const t=(s.minute-leg.arrive)*minuteMs/1000;
            const left=(s.next.at-s.minute)*minuteMs/1000;
            const from=point(leg.route,leg.length-1.05);
            if(t<1.5){
                const a=Math.PI*.5*t/1.5,side=Math.sign(from.x-s.x);
                return {x:s.x+side*1.05*Math.cos(a),z:s.z+sign*1.05*Math.sin(a),
                    yaw:Math.atan2(side*Math.sin(a),-sign*Math.cos(a)),anim:'walk'};
            }
            const [dx,z]=sniffSpots[place],dz=z-sign*1.05;
            const cycle=12+r.i%4,phase=(t-1.5)%cycle;
            // Не начинаем новый круг, если пора возвращаться.
            const u=left+phase>=9?phase:9;
            const k=Math.min(1,Math.max(0,Math.min(u,8-u)/2.15));
            const back=u>5.85,walking=k>0&&k<1;
            const yaw=walking?Math.atan2(-dx,-dz)+(back?Math.PI:0):
                k===1?Math.atan2(-dx,-dz):Math.atan2(0,sign);
            return {x:s.x+dx*k,z:s.z+sign*1.05+dz*k,yaw,
                anim:walking?'walk':k===1?'browse':'idle'};
        }
        if(home&&m<1.05){
            const a=Math.PI*.5*m/1.05;
            const side=Math.sign(leg.route[1].x-leg.route[0].x);
            return {x:s.x-side*1.05*Math.sin(a),z:s.z+sign*1.05*Math.cos(a),yaw:s.yaw};
        }
        const p=point(leg.route,Math.max(0,lag));
        if(!home&&m<1.5){
            const side=Math.sign(leg.route[1].x-leg.route[2].x);
            p.x+=side*.84*(1-m/1.5);
        }
        return p;
    }
    function sample(town,r,total){
        const days=Math.floor(total/day),minute=total%day;
        let index=0,cash=r.cash+r.daily*days+(minute>=r.end?r.pay:0);
        for(const [i,a] of r.agenda.entries()){
            if(minute<a.at)break;
            if(minute>=a.arrive)cash+=a.amount;
            index=i;
        }
        const a=r.agenda[index],next=r.agenda[index+1],walk=minute<a.arrive;
        const meters=(minute-a.at)*r.speed*minuteMs/1000;
        const p=point(a.route,meters);
        const metAt=Math.max(r.meet.arrive,town[r.friend].meet.arrive);
        const other=town[r.friend];
        const meetEnd=Math.min(r.agenda[r.agenda.indexOf(r.meet)+1].at,other.agenda[other.agenda.indexOf(other.meet)+1].at);
        const meeting=a.where==='friend'&&!walk&&minute>=metAt&&minute<meetEnd;
        const bond=Math.min(100,34+(r.i>>1)*8+(days+Number(minute>=metAt))*3);
        if(!walk){
            if(a.lesson)p.yaw=r.i===1?-1.04:1.38;
            else if(a.dog&&a.where!=='home')p.yaw=a.where==='market'?Math.PI:0;
            else if(a.yaw!=null)p.yaw=a.yaw;
            else if(a.where==='friend')p.yaw=r.i%2?Math.PI/2:-Math.PI/2;
            else if(a.where==='pier')p.yaw=Math.PI/2;
            else if(['hospital','office','fire'].includes(a.where)||a.where==='home'&&r.i>=6)p.yaw=0;
            else if(a.where==='school')p.yaw=Math.PI/2;
            else p.yaw=Math.PI;
        }
        const elapsed=minute-metAt;
        const tasting=meeting&&r.i===3&&elapsed>=3&&elapsed<9;
        const showing=meeting&&(r.i===1||r.i===6);
        // Передача корзины. Каждый делает полшага к другому, затем
        // отступает. Момент смены владельца общий для обоих персонажей.
        const handoff=meeting&&(r.i===4||r.i===5)?Math.max(0,1-Math.abs(elapsed-4)/1.15):0;
        if(handoff)p.x+=(r.i===4?.25:-.25)*Math.min(1,handoff*1.6);
        let carry=walk?a.carry:null;
        if(a.where==='friend'&&(r.i===4&&elapsed<4||r.i===5&&elapsed>=4))carry='apples';
        const action=tasting?'Пробует булочку Димы':showing?'Показывает рисунок':
            walk?(a.dog?'Гуляет с собакой':'В пути')+' · '+(a.where==='home'?'домой':a.place):
            a.where==='friend'&&!meeting?(minute<metAt?'Ждёт у места встречи':'Отдыхает после встречи'):a.action;
        return {...p,walk,meeting,meetAt:metAt,carry,tasting,showing,handoff,action,at:a,next,cash,bond,minute,meters,atWork:!walk&&a.where===r.work,
            indoors:!walk&&(a.where==='home'&&!a.dog||r.behind&&a.where===r.work)};
    }
    return {build,homes,staffed,clock,skip,keepSkip,time,sample,point,companion,minuteMs,day,raining};
})();
