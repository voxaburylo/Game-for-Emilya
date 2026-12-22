'use strict';
// Each action builds a draft for one family. The whole draft and the wallet
// travel through the same earth.save, including the last step of a contract.
const Professions=(()=>{
    // Оплата — GameBalance.professions (prices.js); без него те же числа.
    const wage=globalThis.GameBalance?.professions||{orders:[0,1,2,3,4,5,6,7,8,9],builder:{house:52,step:8,master:20},level:{farmer:2,builder:1,driver:1/3,doctor:1/3,cook:1/3},
        driver:{trip:24,step:4,master:8},doctor:{room:8,call:14,call4:3,call7:6,master:5},
        cook:{dish:17,step:1,heat:2,star:1,tip4:1,tip7:2,master:2,food:[6,5,4,3]}};
    const roles={
        farmer:['Фермер','🚜','#347149','Соломенная шляпа','Плуг · сеялка · серп',
            ['Трактор','Семена дешевле на ₵ 1','Второе поле','Быстрый рост','Двойная сеялка','Третье поле','Урожай +2','Парная жатка','Бесплатные семена','Урожай +4']],
        builder:['Строитель','🏗️','#965027','Каска','Нивелир · ковш · кран',
            ['План участка','Материалы дешевле на ₵ 2','Широкий ковш','Экономная доставка','Парная заливка','Парная кладка','Скидка ₵ 5','Секции крыши','Бесплатные материалы','Премия за объект ₵ '+wage.builder.master]],
        driver:['Дальнобойщик','🚚','#385e97','Кепка водителя','Грузовик · лебёдка · домкрат',
            ['Аренда','Бак +2 л','Бережная подвеска','Аренда за ₵ 3','Ремонт за ₵ 2','Бак +5 л','Страховка груза','Бесплатная заправка','Усиленные колёса','Премия за рейс ₵ '+wage.driver.master]],
        doctor:['Врач','🩺','#167875','Медицинская шапочка','Фонендоскоп · термометр · скорая',
            ['Приём','Быстрый осмотр','Запас топлива','Выезд +₵ '+wage.doctor.call4,'Экспресс-осмотр','Усиленная скорая','Выезд +₵ '+wage.doctor.call7,'Мгновенный осмотр','Бесплатная заправка','Премия за выезд ₵ '+wage.doctor.master]],
        cook:['Повар','🍳','#993e52','Колпак','Нож · плита · поднос',
            ['Кухня','Скидка ₵ 1','Уверенный огонь','Чаевые +₵ '+wage.cook.tip4,'Скидка ₵ 2','Быстрый нагрев','Чаевые +₵ '+wage.cook.tip7,'Запас времени','Скидка ₵ 3','Блюдо дня +₵ '+wage.cook.master]]
    };
    const crops={carrot:'🥕',tomato:'🍅',wheat:'🌾'};
    const cropNames={carrot:'Морковь',tomato:'Томат',wheat:'Пшеница'};
    const orders={
        farmer:['Овощная лавка','Городской рынок','Пекарня'],
        builder:['Садовый домик','Мастерская','Дом с террасой'],
        driver:['Дрова для кафе','Стекло для теплицы','Яблоки на рынок'],
        doctor:['Мира','Саша','Ваня'],
        cook:['Овощной суп','Пицца','Морковный хлеб']
    };
    const loads=['🪵','🪟','🍎'],tools=['🌡️','🩺','🔍'],care=['🫖','💧','🩹'];
    const recipes=[['carrot','tomato'],['wheat','tomato'],['carrot','wheat']];
    const ingredients=['carrot','tomato','wheat'];
    const roads=[
        ['....T..','.TT..T.','..T....','T...TT.','..T....'],
        ['..T..^.','T...T..','..T.^T.','.TT...T','...^T..'],
        ['.^..T..','TT.^..T','...TT^.','.^T...T','...^T..']
    ];
    const names=['Берёзовый лес','Перевал','Горный серпантин'];
    const truckCapacity=l=>l>=6?17:l>=2?14:12;
    const num=(n,max=100000)=>Number.isSafeInteger(n)&&n>=0&&n<=max?n:0;
    // Уровень растёт всё медленнее (GameBalance.professions.orders). r.gift — заказы, подаренные
    // тем, кто набрал уровень по старому правилу «один заказ — один уровень»: уровень остаётся.
    const steps=wage.orders,slow=steps[9]>9;
    const level=r=>{let l=1;while(l<10&&r.done+(r.gift||0)>=steps[l])l++;return l;};
    // Сколько заказов сделано на этом уровне и сколько нужно до следующего.
    const climb=r=>{const l=level(r),n=r.done+(r.gift||0);return l>9?null:{have:n-steps[l-1],need:steps[l]-steps[l-1]};};
    const blank=()=>({done:0,gift:0,fields:0,stock:[0,0,0],truck:false,fuel:12,wear:0,stars:0,job:null});
    const stages={
        farmer:['plough','seed','feed','grow','reap','store','sell'],
        builder:['grade','dig','load','road','unload','base','wall','roof','inspect'],
        driver:['load','road','unload','deliver'],
        doctor:['road','receive','tool','listen','care','finish'],
        cook:['buy','prep','cook','serve','finish']
    };
    function read(raw){
        const s={version:1,...(slow?{pace:2}:{}),uniform:roles[raw?.uniform] instanceof Array?raw.uniform:'',revision:num(raw?.revision,Number.MAX_SAFE_INTEGER)};
        for(const id of Object.keys(roles)){
            const a=raw?.[id],r=s[id]=blank();
            if(!a)continue;
            r.done=num(a.done,Number.MAX_SAFE_INTEGER);r.fields=num(a.fields,3);r.stars=num(a.stars,3);
            r.gift=!slow?0:raw.pace===2?num(a.gift):Math.max(0,steps[Math.min(9,r.done)]-r.done);
            r.truck=a.truck===true;r.fuel=num(a.fuel,17);r.wear=num(a.wear,100);
            r.stock=r.stock.map((_,i)=>num(a.stock?.[i],Number.MAX_SAFE_INTEGER));
            const j=a.job;
            if(!j||!stages[id].includes(j.stage)||![0,1,2].includes(j.kind))continue;
            const grid=Array.isArray(j.grid)&&j.grid.length<=16?j.grid.map(x=>num(x,5)):[];
            r.job={kind:j.kind,stage:j.stage,grid,n:num(j.n,32),pos:num(j.pos,34),bonus:num(j.bonus,50),
                time:num(j.time,Number.MAX_SAFE_INTEGER),field:j.field===true,table:num(j.table,2),route:num(j.route,2),
                fuel:num(j.fuel,24),wear:num(j.wear,100),fees:num(j.fees,100)};
        }
        return s;
    }
    function create(earth,clock=Date.now){
        const f=earth.family;
        // Источник прогресса один для всех открытых карточек семьи.
        const revisionOf=()=>num(f.professions?.revision,Number.MAX_SAFE_INTEGER);
        function view(id,delivery=false){
            const s=read(f.professions),r=s[id],l=level(r),j=r.job,k=j?.kind,stage=j?.stage,t=clock();
            const actions=new Map(),buttons=[];
            const v={id,l,role:roles[id],stage:stage||'orders',buttons,
                active:s.uniform===id,title:orders[id][k]||'Выбери заказ',hint:'',stats:[],scene:id};
            let now=t,amount=0,food={},reply='',error='';
            function option(key,label,run,cost=0,group=buttons){
                const disabled=cost>f.coins;
                group.push({key,label:label+(cost?' · ₵ '+cost:''),disabled});
                if(!disabled)actions.set(key,()=>{amount=cost;run();});
            }
            const say=x=>{error=x;};
            const go=next=>{j.stage=next;j.n=0;j.time=0;};
            function start(kind,first,route=kind){
                s.uniform=id;
                return r.job={kind,stage:first,grid:[],pos:0,n:0,time:0,field:false,table:(kind+r.done)%3,
                    bonus:0,fees:0,route,fuel:12,wear:0};
            }
            function finish(label,base){
                const pay=Math.max(1,base+j.bonus+(wage.level[id][l-1]??Math.floor((l-1)*wage.level[id]+1e-9))-j.fees);
                v.reward=pay;
                option('finish',label+' · +₵ '+pay,()=>{
                    r.done++;r.job=null;amount=-pay;
                    reply='Готово! +₵ '+pay+(level(r)>l?' · Уровень '+level(r)+' · '+roles[id][5][l]:'');
                });
            }
            function grid(cols,count,draw){
                v.grid=[];v.cols=cols;
                for(let i=0;i<count;i++){
                    const cell=draw(i);
                    v.grid.push(cell);
                    if(cell.tap)actions.set('cell'+i,cell.tap);
                }
            }
            function route(){
                const map=roads[j.route].join(''),car=id==='driver'?r:j;
                const cap=id==='driver'?truckCapacity(l):id==='doctor'&&l>=3?18:14;
                const destination=id==='doctor'?'🏡':id==='driver'?'🏪':'🏗️';
                v.scene='road';v.title=names[j.route]+' · '+orders[id][k];
                v.hint='Веди машину к '+destination+'. Касайся соседней клетки или жми стрелки. Камни портят колёса, объезд бережёт груз.';
                v.stats=['⛽ '+car.fuel+' л','🔧 Износ '+car.wear+'%', '🛣️ '+j.n+' шагов'];
                const fuelCost=id==='driver'&&l>=8||id==='doctor'&&l>=9?0:3;
                const fixCost=id==='driver'&&l>=5?2:5;
                function service(key,name,cost,run){
                    const credit=f.coins<cost;
                    option(key,name+(credit?' · −₵ '+cost+' из оплаты':''),()=>{
                        if(credit)j.fees=Math.min(100,j.fees+cost);
                        run();
                    },credit?0:cost);
                }
                if(car.fuel<cap)service('fuel','⛽ Полный бак',fuelCost,()=>car.fuel=cap);
                if(car.wear)service('repair','🔧 Ремонт',fixCost,()=>car.wear=0);
                if(!car.fuel||car.wear>=100)v.hint=!car.fuel?'Заправь машину, чтобы ехать дальше.':'Машина остановилась. Нужен ремонт.';
                if(delivery&&id==='driver'&&car.fuel&&car.wear<100){
                    actions.set('drive',()=>{
                        car.fuel--;car.wear++;
                        if(delivery==='arrived')go('unload');
                    });
                }
                grid(7,35,i=>{
                    const marker=i===j.pos?(id==='doctor'?'🚑':'🚚'):i===34?destination:map[i]==='T'?'🌲':map[i]==='^'?'🪨':'';
                    const near=Math.abs(i%7-j.pos%7)+Math.abs(Math.floor(i/7)-Math.floor(j.pos/7))===1;
                    const tap=near&&map[i]!=='T'&&car.fuel&&car.wear<100?()=>{
                        j.pos=i;j.n=Math.min(32,j.n+1);car.fuel--;
                        const bump=map[i]==='^';
                        const cushion=id==='driver'?(l>=9?20:l>=3?10:0):id==='doctor'&&l>=6?10:0;
                        car.wear=Math.min(100,car.wear+(bump?32-cushion:1));
                        if(bump){
                            if(id==='driver'&&l<7)j.fees=Math.min(100,j.fees+(k===1?6:2));
                            reply='Камни на дороге! Проверь машину.';
                        }
                        if(i===34)go(id==='doctor'?'receive':'unload');
                    }:null;
                    return {marker,tap,style:map[i]==='T'?'tree':i===34?'target':'road'};
                });
            }
            function cargo(){
                const loading=stage==='load',symbols=id==='driver'?loads:['🧱','🪵','🪟'];
                const want=id==='driver'?k:j.n;
                v.title=loading?'Погрузка':'Разгрузка';
                v.hint=loading?'Найди на складе '+symbols[want]:'Передай '+symbols[want]+' на нужный склад';
                v.stats=['📦 '+j.n+' / 3',orders[id][k]];
                for(let i=0;i<3;i++){
                    const n=(i+j.n+1)%3;
                    option('box'+n,symbols[n]+' '+(id==='driver'?['Дрова','Стекло','Яблоки']:['Кирпич','Брус','Окна'])[n],()=>{
                        if(n!==want)return say('Сверь груз с накладной '+symbols[want]);
                        if(++j.n===3)go(loading?'road':id==='driver'?'deliver':'base');
                    });
                }
            }
            function farm(){
                const cap=l>=6?3:l>=3?2:1;
                const size=6+3*(r.fields-1),cost=[12,40,65][r.fields];
                v.stats=['🚜 Поля '+r.fields+' / '+cap,...r.stock.map((a,i)=>crops[ingredients[i]]+' '+a)];
                if(!j){
                    if(r.fields<cap)option('field','🌱 Взять поле '+(r.fields+1),()=>r.fields++,cost);
                    if(!r.fields){v.hint='Возьми первое поле. Трактор и инвентарь входят в стоимость.';return;}
                    v.hint='Выбери контракт. Для поставки нужно 6 единиц со склада.';
                    ingredients.forEach((c,i)=>option('order'+i,crops[c]+' '+orders[id][i]+' · '+cropNames[c],()=>{
                        const a=start(i,r.stock[i]>=6?'sell':'plough');a.grid=Array(size).fill(0);
                    },r.stock[i]>=6||l>=9?0:l>=2?1:2));
                    return;
                }
                const icon=crops[ingredients[k]],g=j.grid;
                v.stats.push('📦 '+orders[id][k]);
                const ready=t>=j.time;
                v.hint={plough:'Начни с флажка и веди трактор по соседним клеткам. Вспаши всё поле.',
                    seed:'Посей '+icon+' в тёмную землю.',feed:'Добавь удобрение на каждую грядку.',grow:ready?'Урожай созрел!':'Всходят растения. Можно закрыть окно и вернуться позже.',
                    reap:'Убери созревшие растения '+icon+'.',store:'Перевези урожай в амбар.',sell:'Отгрузи 6 единиц '+icon+' со склада заказчику.'}[stage];
                if(stage==='sell'){
                    if(r.stock[k]>=6)finish('🚚 Поставить в магазин',26+k*3);
                    else option('restart','Вернуться на поле',()=>{j.grid=Array(size).fill(0);j.pos=0;go('plough');});
                    return;
                }
                if(stage==='store'){
                    const count=g.length+(l>=10?4:l>=7?2:0);
                    option('store','📦 На склад +'+count+' '+icon,()=>{r.stock[k]+=count;go('sell');});
                    return;
                }
                if(stage==='grow'){
                    v.countdown=j.time;
                    if(ready)option('reap','🌾 Начать уборку',()=>go('reap'));
                }
                const phase=['plough','seed','feed','reap'].indexOf(stage);
                if(stage==='plough')actions.set('tractor',()=>{
                    const next=[0,1,2,5,4,3,6,7,8,11,10,9].find(i=>i<g.length&&!g[i]);
                    if(next===undefined)return;
                    j.pos=next;g[next]=1;
                    if(g.every(Boolean))go('seed');
                });
                grid(3,g.length,i=>{
                    const adjacent=Math.abs(i%3-j.pos%3)+Math.abs(Math.floor(i/3)-Math.floor(j.pos/3))===1;
                    const drive=phase===0&&(g[0]?adjacent:i===0);
                    const tap=drive||phase>0&&g[i]===phase?()=>{
                        if(drive)j.pos=i;
                        g[i]=phase+1;
                        if(phase===1&&l>=5||phase===3&&l>=8){
                            const next=g.indexOf(phase);if(next>=0)g[next]++;
                        }
                        if(g.every(x=>x===phase+1)){
                            go(['seed','feed','grow','store'][phase]);
                            if(phase===2)j.time=now+(l>=4?4000:8000);
                        }
                    }:null;
                    return {marker:phase===0&&i===j.pos?(g[0]?'🚜':'🚩'):['🌿','','🌱',phase===3||stage==='grow'&&ready?icon:'🌱','🧺'][g[i]],
                        style:['grass','dirt','dirt','rich','straw'][g[i]],tap};
                });
            }
            function build(){
                const g=j?.grid;
                if(!j){
                    v.hint='Выбери заказ. При приёме оплачиваются материалы.';
                    orders[id].forEach((name,i)=>option('order'+i,['🏡','🏠','🏘️'][i]+' '+name+' · '+[6,9,8][i]+' клеток',()=>{
                        const a=start(i,'grade');
                        a.grid=Array.from({length:i===0?6:9},(_,n)=>i===2&&n===1?5:(n+i+r.done)%3);
                        if(l>=4)a.fuel=14;
                    },l>=9?0:10-(l>=7?5:l>=2?2:0)));
                    return;
                }
                if(stage==='inspect'){
                    v.hint='Дом готов. Проверь план и передай ключи заказчику.';
                    finish('🔑 Сдать объект',wage.builder.house+k*wage.builder.step+(l>=10?wage.builder.master:0));
                }else v.hint={grade:'Подровняй участок до отметки 0. Коснись кочки или ямы.',dig:'Выбери грунт под котлован.',base:'Залей фундамент.',wall:'Поставь стены и оставь вход.',roof:'Собери кровлю по плану.'}[stage];
                const need={grade:1,dig:0,base:1,wall:2,roof:3,inspect:4}[stage];
                const pair=stage==='dig'&&l>=3||stage==='base'&&l>=5||stage==='wall'&&l>=6||stage==='roof'&&l>=8;
                grid(3,g.length,i=>{
                    const x=g[i],flat=stage==='grade';
                    const tap=x!==5&&(flat?x!==1:stage!=='inspect'&&x===need)?()=>{
                        g[i]=flat?1:x+1;
                        if(pair&&g.includes(need))g[g.indexOf(need)]++;
                        if(g.every(y=>y===5||y===(flat?1:need+1))){
                            if(flat)g.forEach((y,n)=>{if(y!==5)g[n]=0;});
                            go({grade:'dig',dig:'load',base:'wall',wall:'roof',roof:'inspect'}[stage]);
                        }
                    }:null;
                    return {tap,style:x===5?'grass':flat?'dirt':['dirt','pit','slab','brick','roof'][x],
                        marker:x===5?'🌳':flat?['−1','✓','+1'][x]:['','⛏️','▰',i===g.length-2?'🚪':'🪟',i===g.length-2?'🏠':''][x]};
                });
            }
            function trucking(){
                v.stats=[r.truck?'🚛 Свой грузовик':'🔑 Прокат','⛽ '+r.fuel+' л','🔧 '+r.wear+'%'];
                if(!j){
                    if(!r.truck)option('truck','🚛 Купить грузовик',()=>{r.truck=true;r.fuel=truckCapacity(l);r.wear=0;},95);
                    v.hint=r.truck?'Выбери груз и маршрут. Топливо и износ сохраняются между рейсами.':'Аренда на один рейс. Машину дадут с полным баком.';
                    orders[id].forEach((name,i)=>option('order'+i,(r.truck?'':'Аренда · ')+loads[i]+' '+name+' · '+names[i],()=>{
                        start(i,'load');if(!r.truck){r.fuel=truckCapacity(l);r.wear=0;}
                    },r.truck?0:l>=4?3:7));
                }else{
                    v.hint='Груз принят. Расходы в пути ₵ '+j.fees;
                    finish('📦 Получить оплату',wage.driver.trip+k*wage.driver.step+(l===10?wage.driver.master:0));
                }
            }
            function medical(){
                const patients=['🤧','🥱','🤕'];
                if(!j){
                    v.hint='Выбери пациента в клинике или отвези бригаду на вызов.';
                    patients.forEach((face,i)=>option('order'+i,face+' '+orders[id][i]+' · кабинет',()=>start(i,'receive')));
                    option('call','🚑 Вызов за город',()=>{
                        const a=start(r.done%3,'road');a.field=true;a.fuel=l>=3?18:14;
                    });
                    return;
                }
                v.patient=stage==='finish'?'😊':patients[k];
                v.stats=[j.field?'🚑 На выезде':'🏥 Кабинет',v.title];
                const toolNames=['Термометр','Фонендоскоп','Лупа'],helps=['Тёплый чай','Вода и отдых','Пластырь'];
                const symptom=['Я чихаю','Я устал после бега','Я поцарапал коленку'][k];
                if(stage==='receive'){
                    v.hint='«'+symptom+'». Узнай, как помочь.';
                    option('receive',j.field?'🧰 Открыть укладку':'🪑 Пригласить на осмотр',()=>go('tool'));
                }else if(stage==='tool'||stage==='care'){
                    const examine=stage==='tool',items=examine?tools:care,words=examine?toolNames:helps;
                    v.hint=examine?symptom+'. Выбери '+items[k]:'Осмотр закончен. Что поможет? '+items[k];
                    items.forEach((item,i)=>option('pick'+i,item+' '+words[i],()=>{
                        if(i!==k)return say('Посмотри на подсказку '+items[k]+' и попробуй ещё раз.');
                        go(examine?'listen':'finish');
                    }));
                }else if(stage==='listen'){
                    v.hint='Коснись подсвеченной точки на приборе '+tools[k]+'.';
                    v.stats.push('📈 '+j.n+' / '+(l>=8?1:l>=5?2:l>=2?3:4));
                    const point=(k+2*j.n+r.done)%5;
                    grid(5,5,i=>({style:'pulse',marker:i===point?'💗':'·',tap:i===point?()=>{
                        if(++j.n>=(l>=8?1:l>=5?2:l>=2?3:4))go('care');
                    }:null}));
                }else{
                    v.hint='«Мне уже лучше, спасибо!»';
                    finish('📋 Закрыть карту',wage.doctor.room+(j.field?wage.doctor.call+(l>=7?wage.doctor.call7:l>=4?wage.doctor.call4:0)+(l===10?wage.doctor.master:0):0));
                }
            }
            function kitchen(){
                const pay=wage.cook,price=pay.food[l>=9?3:l>=5?2:l>=2?1:0];
                const dishes=['🍲','🍕','🍞'];
                v.stats=[r.stars?'⭐'.repeat(r.stars)+' Место повара':'☕ Кафе','🧾 '+r.done+' заказов'];
                if(!j){
                    v.hint='Прими заказ. Для блюда можно купить продукты или взять их с фермы и из огорода.';
                    orders[id].forEach((name,i)=>option('order'+i,dishes[i]+' '+name,()=>start(i,'buy')));
                    if(r.stars<3)option('upgrade',['🍳 Новая плита для работы','🔪 Хорошие ножи','🧑‍🍳 Фартук шеф-повара'][r.stars],()=>r.stars++,[35,70,115][r.stars]);
                    return;
                }
                const recipe=recipes[k],dish=dishes[k],item=recipe[j.n];
                v.stats.push('Стол '+(j.table+1));
                if(stage==='buy'){
                    v.hint='Продукты для блюда '+recipe.map(c=>crops[c]).join(' ')+' · на очереди '+crops[item];
                    const inv=s.farmer.stock,slot=ingredients.indexOf(item);
                    function add(){if(++j.n===recipe.length)go('prep');}
                    option('shop','🛒 '+cropNames[item],add,price);
                    const sale=s.farmer.job;
                    const free=inv[slot]-(sale?.stage==='sell'&&sale.kind===slot?6:0);
                    if(free>0)option('barn','🚜 Со склада · '+free,()=>{inv[slot]--;add();});
                    if(f.harvest?.[item]>0)option('garden','🧺 Из огорода · '+f.harvest[item],()=>{food[item]=-1;add();});
                }else if(stage==='prep'){
                    v.hint='Следуй рецепту '+recipe.map(c=>crops[c]).join(' → ')+'. Сейчас '+crops[item]+'.';
                    ingredients.forEach((c,i)=>option('prep'+i,crops[c]+' '+(c==='wheat'?'Замесить тесто':'Нарезать'),()=>{
                        if(c!==item)return say('Проверь рецепт. Сейчас нужен '+crops[item]);
                        if(++j.n===recipe.length){go('cook');j.time=now;}
                    }));
                }else if(stage==='cook'){
                    const warm=l>=6?1000:2000,end=l>=8?9500:l>=3?7000:5000;
                    v.hint='Останови нагрев в зелёной зоне. За точность дадут чаевые.';
                    v.meter={time:j.time,warm,end};
                    option('heat','🔥 Снять с огня',()=>{
                        const elapsed=now-j.time;
                        if(elapsed<warm)return say('Ещё немного. Дождись зелёной зоны.');
                        if(elapsed<=end)j.bonus=wage.cook.heat;
                        go('serve');
                    });
                }else if(stage==='serve'){
                    v.hint=dish+' ждёт гость за столом '+(j.table+1)+'.';
                    grid(3,3,i=>({style:'table',marker:['👩🏻','🧑🏽','👴🏻'][i]+' '+(i+1),tap:()=>{
                        if(i!==j.table)return say('Это другой стол. Посмотри на номер.');
                        go('finish');
                    }}));
                }else{
                    v.hint='«Очень вкусно!» '+(j.bonus?'За точный нагрев +₵ '+pay.heat+'.':'')+' За звёзды кухни +₵ '+r.stars*pay.star;
                    finish('🧾 Рассчитать гостя',pay.dish+k*pay.step+r.stars*pay.star+(l>=7?pay.tip7:l>=4?pay.tip4:0)+(l>=10?pay.master:0));
                }
            }
            if(stage==='road')route();
            else if(stage==='load'||stage==='unload')cargo();
            else ({farmer:farm,builder:build,driver:trucking,doctor:medical,cook:kitchen})[id]();
            actions.set('wear',()=>{s.uniform=v.active?'':id;});
            if(j)actions.set('leave',()=>{r.job=null;reply='Заказ отменён.';});
            if(v.stage==='orders'&&buttons.every(b=>b.disabled))v.hint='Нужны монеты. В клинике всегда есть бесплатная смена.';
            // Never expose the mutable draft. Committing a rendered action twice must fail.
            const revision=s.revision;
            let used=false;
            function run(key){
                // Re-read the clock on input, even if a tab has been asleep.
                now=clock();
                if(used||revisionOf()!==revision||!actions.has(key))return {error:'Открой заказ заново.'};
                error=reply='';
                actions.get(key)();
                if(error)return {error};
                if(key==='finish'&&id==='farmer')r.stock[k]-=6;
                used=true;
                const previous=f.professions;
                for(const c in food)if(!(f.harvest[c]>=-food[c]))return {error:'Продукты закончились.'};
                for(const c in food)f.harvest[c]+=food[c];
                s.revision++;f.professions=s;
                const ok=amount||Object.keys(food).length?earth.pay(amount):earth.save();
                if(!ok){
                    f.professions=previous;
                    for(const c in food)f.harvest[c]-=food[c];
                    return {error:'Не удалось сохранить заказ. Проверь баланс и свободное место.'};
                }
                return {reply,amount};
            }
            return {...v,r:read(f.professions)[id],run};
        }
        return {view,get uniform(){return Object.hasOwn(roles,f.professions?.uniform)?f.professions.uniform:'';},get state(){return read(f.professions);}};
    }
    return {roles,orders,level,climb,create,read};
})();
