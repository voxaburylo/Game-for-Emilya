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
    const places={home:'Дома',hospital:'Больница',cafe:'Кафе',bakery:'Пекарня',shop:'Магазин',
        fire:'Пожарная часть',office:'Офис',school:'Школа',pier:'Речные мостки',square:'У фонтана',
        park:'Сквер',hall:'Ратуша',market:'У лавки',bridge:'Набережная'};
    const time=m=>[Math.floor(m/60)%24,Math.floor(m%60)].map(v=>String(v).padStart(2,'0')).join(':');
    const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
    function clock(store,now=Date.now){
        const start=now();
        let zero;
        try{zero=Number(store.getItem(originKey));}catch{}
        if(!Number.isSafeInteger(zero)||zero<=0||zero>start){
            zero=start;
            try{store.setItem(originKey,String(zero));}catch{}
        }
        return ()=>435+Math.max(0,now()-zero)/minuteMs;
    }
    // Узлы следуют изгибам тротуаров. Переходы через главную улицу
    // привязаны к трём зебрам, подходы к дверям — к фасадам из редактора.
    function streets(plan,piers){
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
        line('west',['mid',20.5,-34],['nw',20.5,-48.22],['asia',31.5,-48.22],['arch',45.8,-48.22],['ne',51,-48.22],'east');
        line('nw',['brick',20.5,-55.6],['flowers',26,-55.6],['hall',36,-55.6],['red',45.9,-55.6],['tile',54.3,-55.6],'ne');
        line('mid',['bridge',14.5,-34]);
        line('west',['westTurn',20.5,-14.8],['side',20.5,2.23]);
        line('westTurn',['eastTurn',51,-14.8],'east');
        line('eastTurn',['walk',53.8,-11.3],['corner',53.8,-1.5],['gate',54,2.23]);
        line('side',['bread',37,2.23],['shopCross',46,2.23],['lampTurn',51,2.23],['binTurn',53,2.75],'gate',['centre',64,2.23],['eastLamp',70,2.23],['cafeWalk',75.5,2.74],['coffeeCross',82,2.23]);
        line(['fireGate',29.5,11.65],['binSouth',37,12.4],['officeCross',46,11.65],['south',64,11.65],['clinicCross',82,11.65]);
        link('officeCross','shopCross');link('centre','south');link('clinicCross','coffeeCross');
        line('corner',['notice',57.2,-1.94],['square',63.9,-1.5],['park',70.5,-1.5],['schoolWalk',73.6,-1.5],['eastPark',73.6,-10.2],['schoolGate',76,-12.6]);
        link('square','centre');line('schoolWalk',['cafeTurn',74.38,.7],['cafeBin',74.52,2.67],'cafeWalk');
        const pier=piers?.find(p=>p.dir===-1);
        line('fireGate',['riverTurn',18,12.4],['trail',17,24],['slope',15,35],['bank',11.3,44],
            ['shore',11.9,54],['shore2',13,69],['deck',pier?.x0??12.1,pier?.z??75],['pier',pier?.end.x??6.6,pier?.z??75]);
        const homes=[['stone','stone'],['flowers','flowers'],['brick','brick'],['tiled','tile'],['red','red'],
            ['twin','twin'],['asia-row','asia'],['twin','arch',1]];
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
        for(let i=0;i<cast.length;i++){
            const [model,gate,n=0]=homes[i];
            const home=items.filter(o=>o.m===model)[n];
            const row={home:stop('home'+i,home,gate,0,.48)};
            for(const [job,entry] of Object.entries(gates)){
                const building=items.find(o=>o.s===job||o.use===job);
                const side=job==='bakery'&&i===7?-1.6:job==='hospital'&&i===7?-1.6:job==='school'?(i===6?-1.45:1.45):job==='office'&&i===5?-1.45:job==='cafe'?(i===3?1.7:-1.7):job==='shop'?[0,-1.5,1.45,-.64,2.6,-2.44,.5,-3.36][i]:1.45;
                row[job]=stop(job+i,building,entry,side,1.05);
            }
            // Разные места у фонтана и в сквере, в том числе в обеденный час.
            for(const area of ['square','park']){
                const at=nodes.get(area);
                row[area]=area+i;
                node(row[area],at.x+(i%4-1.5)*1.08,at.z+(i<4?.83:-.8));
                link(row[area],area);
            }
            const meet=['square','park','hall','market'][i>>1],q=nodes.get(meet);
            node('friend'+i,q.x+(i%2?.74:-.74),q.z);link('friend'+i,meet);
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
        return {path,stops};
    }
    function raining(total){
        const minute=total%day,shift=(Math.floor(total/day)*43)%145;
        return minute>=482+shift&&minute<527+shift||minute>=915+shift&&minute<959+shift;
    }
    function build(plan,piers){
        const {path,stops}=streets(plan,piers);
        return cast.map(([look,job,trait,home,work,start,end,pay,cash,line],i)=>{
            const friend=i^1,speed=[1.34,1.39,1.25,1.42,1.32,1.56,1.45,1.61][i];
            const agenda=[];
            function add(at,where,action,anim='idle',amount=0,dog=false){
                const id=stops[i][where]||where,prev=agenda[agenda.length-1];
                const route=path(prev?.id||id,id),length=route[route.length-1].m;
                const place=where==='friend'?['square','park','hall','market'][i>>1]:where;
                agenda.push({at,where,id,action,anim,amount,dog,place:places[place],route,length,
                    arrive:at+length/(speed*minuteMs/1000)});
            }
            add(0,'home','Спит');
            add(start-52,'home','Просыпается','stretch');
            add(start-40,'home','Завтракает','eat',-2);
            const duty=['Принимает пациентов','Ведёт урок','Печёт хлеб','Готовит кофе','Обслуживает покупателей','На дежурстве','Учится','Принимает заказы'][i];
            add(start,work,duty);
            if(i===1||i===6){
                add(i===1?575:577,'park',i===1?'Ведёт занятие в сквере':'Рисует на свежем воздухе');
                add(i===1?611:613,work,duty);
            }
            if(i===2){
                add(495,'cafe','Доставляет свежий хлеб');
                add(551,work,duty);
            }
            if(i===5){
                add(530,'office','Проверяет пожарную безопасность');
                add(594,work,duty);
            }
            if(i!==7){
                const lunch=653+13*i;
                add(lunch,i===0||i===3?'park':'square','Обедает','eat',-1);
                add(lunch+47,work,duty);
            }
            if(i===7){add(620,'bakery','Забирает заказ');add(684,'hospital','Доставляет заказ');add(755,'office','На смене');}
            if(i===0){
                add(end,'cafe','Пьёт чай','drink',-4);
                add(1020,'friend','Встреча со Светой','idle');
                add(1090,'pier','Рыбачит','fish');
            }else{
                const meet=[1020,1020,1000,1000,1070,1070,1060,1060][i];
                add(end,'shop','Покупает продукты','idle',-6);
                if(i===1||i===2||i===6)add(end+50,'park','Отдыхает в сквере');
                add(meet,'friend','Встреча · '+names[friend]);
                if(i===1||i===5||i===7){
                    add(meet+55,'home','Забирает собаку');
                    add(meet+135,i===1?'bridge':i===5?'market':'hall','Гуляет с собакой','idle',0,true);
                    add(meet+195,'home','Возвращается с прогулки','idle',0,true);
                }else if(i===3||i===4){
                    add(meet+75,'bakery','Покупает хлеб','idle',-3);
                    add(meet+134,'home','Готовит ужин','cook');
                }else if(i===6)add(meet+70,'home','Делает уроки');
                else add(meet+86,'home','Отдыхает дома');
            }
            add(i===0?1235:1280+i*3,'home','Ужинает','eat',-3);
            add(1408+i*3,'home','Спит');
            const daily=pay+agenda.reduce((n,a)=>n+a.amount,0);
            return {i,name:names[i],look,job,trait,home,friend,line,work,speed,end,pay,cash,daily,agenda,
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
    // Собака проходит те же повороты с небольшим отставанием.
    function companion(r,s){
        const leg=s.at;
        const lag=Math.min(s.meters,leg.length)-1.05;
        if(lag<0){
            const prev=r.agenda[r.agenda.indexOf(leg)-1];
            if(prev?.dog)return point(prev.route,prev.length+lag);
        }
        return point(leg.route,Math.max(0,lag));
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
            if(a.where==='friend')p.yaw=r.i%2?Math.PI/2:-Math.PI/2;
            else if(a.where==='pier')p.yaw=Math.PI/2;
            else if(['hospital','office','fire'].includes(a.where)||a.where==='home'&&r.i>=6)p.yaw=0;
            else if(a.where==='school')p.yaw=Math.PI/2;
            else p.yaw=Math.PI;
        }
        const action=walk?(a.dog?'Гуляет с собакой':'В пути')+' · '+(a.where==='home'?'домой':a.place):
            a.where==='friend'&&!meeting?(minute<metAt?'Ждёт у места встречи':'Отдыхает после встречи'):a.action;
        return {...p,walk,meeting,action,at:a,next,cash,bond,minute,meters,indoors:!walk&&a.where==='home'&&a.action==='Спит'};
    }
    return {build,clock,time,sample,point,companion,minuteMs,day,raining};
})();
