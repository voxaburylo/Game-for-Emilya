'use strict';
// Городской рынок и ярмарка (22.12.2026). Место на карте даёт город: CityParts.add('market', …) внизу.
//  • MarketDays — что сегодня на рынке: прилавки, угощения, товары для дома, редкий гость. Считается
//    только от даты и сезона, у всех игроков одинаково, без таймеров.
//  • CityMarket — деньги и сохранение. Рынок монет НЕ платит никогда: только продаёт и меняет, поэтому
//    накрутить на нём нельзя (tests/market.test.js это проверяет).
//  • createCityMarket — 3D: прилавки, товары, продавцы, покупатели, гирлянды, окна с картинками.
const MarketDays=(()=>{
    // Редкие вещи: каждый день гость привозит одну, за 12 дней — все. Дома они лежат в «Мебель → Декор».
    // look — номер внешности гостя (PersonLook.presets), h — высота вещи на его столе.
    const rares=[
        {id:'garden_gnome',name:'Садовый гном',price:90,look:5,h:.62},
        {id:'lambis_shell',name:'Морская раковина',price:60,look:7,h:.2},
        {id:'Ukulele_01',name:'Укулеле',price:120,look:6,h:.56},
        {id:'concrete_cat_statue',name:'Каменный кот',price:80,look:0,h:.5},
        {id:'dutch_ship_medium',name:'Кораблик',price:180,look:3,h:.66},
        {id:'carved_wooden_elephant',name:'Деревянный слон',price:70,look:4,h:.36},
        {id:'mantel_clock_01',name:'Старинные часы',price:110,look:2,h:.28},
        {id:'bronze_whale_statue',name:'Бронзовый кит',price:130,look:3,h:.42},
        {id:'chess_set',name:'Шахматы',price:100,look:5,h:.16},
        {id:'horse_statue_01',name:'Статуэтка лошади',price:90,look:1,h:.46},
        {id:'treasure_chest',name:'Сундук с сокровищем',price:200,look:7,h:.42},
        {id:'bronze_shark_statue',name:'Бронзовая акула',price:130,look:4,h:.36}
    ];
    // Обычные вещи мастеров: тоже для дома, но лежат на прилавках часто.
    const crafts={
        ceramic_vase_02:{name:'Глиняная ваза',price:30},ceramic_vase_04:{name:'Узкая ваза',price:30},jug_01:{name:'Кувшин',price:25},
        brass_vase_02:{name:'Латунная ваза',price:45},wooden_lantern_01:{name:'Деревянный фонарь',price:45},tea_set_01:{name:'Чайный сервиз',price:55},
        potted_plant_04:{name:'Цветок в горшке',price:30}
    };
    // Угощения: едят сразу у прилавка (earth.orderMeal), в рюкзак не кладут и продать не могут.
    // Номер в списке — номер блюда в cityMeals.market. Первое — бесплатная проба раз в день.
    const pics='icons/pics/',food='icons/food/';
    const treats=[
        {id:'taste',name:'Проба',price:0,gain:6,img:pics+'heart.webp'},
        {id:'apple',name:'Яблоко',price:5,gain:8,img:'models/harvest-apple.png'},
        {id:'pear',name:'Груша',price:6,gain:9,img:pics+'pear.webp'},
        {id:'banana',name:'Банан',price:6,gain:9,img:pics+'banana.webp'},
        {id:'croissant',name:'Круассан',price:6,gain:12,img:food+'croissant.webp'},
        {id:'bun',name:'Булочка',price:4,gain:8,img:food+'bun.webp'},
        {id:'pirozhok',name:'Пирожок с яблоком',price:7,gain:15,img:food+'pirozhok.webp'},
        {id:'pie',name:'Пирог с малиной',price:10,gain:22,img:food+'berry_cake.webp'},
        {id:'honey',name:'Мёд',price:6,gain:11,img:pics+'honey.webp'},
        {id:'tea',name:'Горячий чай',price:5,gain:9,img:'icons/park/tea.webp'},
        {id:'cheese',name:'Сыр',price:8,gain:16,img:pics+'cheese.webp'}
    ];
    const kinds={
        fruit:{name:'Фрукты',pic:'models/harvest-apple.png',treats:['apple','pear','banana'],cloth:'#3f7d4e',look:1},
        veg:{name:'Овощи',pic:'models/harvest-carrot.png',crops:true,cloth:'#b4652f',look:5},
        bakery:{name:'Выпечка',pic:food+'croissant.webp',treats:['croissant','bun','pirozhok','pie'],cloth:'#b04a3c',look:0},
        honey:{name:'Мёд',pic:pics+'honey.webp',treats:['honey','tea'],cloth:'#c9932e',look:2},
        cheese:{name:'Сыр',pic:pics+'cheese.webp',treats:['cheese'],cloth:'#3d6a8c',look:4},
        tea:{name:'Горячий чай',pic:'icons/park/tea.webp',treats:['tea','bun'],crafts:['tea_set_01'],cloth:'#7c3b52',look:6},
        pottery:{name:'Посуда',pic:'icons/furniture/ceramic_vase_02.webp',crafts:['ceramic_vase_02','ceramic_vase_04','jug_01'],cloth:'#8a5a3c',look:3},
        brass:{name:'Старина',pic:'icons/furniture/brass_vase_02.webp',crafts:['brass_vase_02','wooden_lantern_01'],cloth:'#5b4a78',look:7},
        plants:{name:'Растения',pic:'icons/furniture/potted_plant_04.webp',crafts:['potted_plant_04'],cloth:'#5c8a3a',look:1}
    };
    // Овощи и ягоды в рюкзак: по сезону. Стоят дороже, чем за них когда-нибудь заплатят (cropPrice).
    const seasonCrops={spring:['lettuce','peas','beet','cucumber'],summer:['tomato','watermelon','strawberry','cucumber','corn'],
        autumn:['pumpkin','carrot','cabbage','beet','eggplant'],winter:['carrot','cabbage','beet','garlic']};
    // Что гость берёт в обмен вместо монет (зимой огород спит — только яйца).
    const wants={spring:['lettuce','egg','peas','beet'],summer:['tomato','egg','strawberry','bilberry'],autumn:['carrot','egg','cabbage','apple'],winter:['egg']};
    // Самая высокая цена продажи: товар дня ×1,5, навык «Торговля» и черта «общительный», доплата города.
    // Сколько именно может заплатить игра, проверяет тест; запас здесь — четырёхкратный.
    const cropPrice=sale=>Math.ceil(sale*4);
    const mod=(a,n)=>((a%n)+n)%n;
    function random(seed){
        let s=(Math.imul(seed+1,2654435761)>>>0)||1;
        return ()=>{s^=s<<13;s>>>=0;s^=s>>>17;s^=s<<5;s>>>=0;return s/4294967296;};
    }
    function shuffle(list,rnd){
        const a=[...list];
        for(let i=a.length-1;i>0;i--){const j=Math.floor(rnd()*(i+1));[a[i],a[j]]=[a[j],a[i]];}
        return a;
    }
    // Номер календарного дня (по часам устройства, как сундук и товар дня).
    const dayNumber=(d=new Date())=>Math.round(Date.UTC(d.getFullYear(),d.getMonth(),d.getDate())/864e5);
    const rareOf=day=>rares[mod(day,rares.length)];
    // Ярмарка: каждый третий день и вся зима.
    const isFair=(day,season)=>season==='winter'||mod(day,3)===0;
    function plan(day=dayNumber(),season=globalThis.WorldWeather?.season||'summer'){
        const rnd=random(day),fair=isFair(day,season),count=fair?8:6;
        const pool=shuffle(['honey','cheese','tea','pottery','brass','plants'].filter(k=>season!=='winter'||k!=='plants'),rnd);
        // Зимой чай стоит всегда, без него на морозе скучно.
        if(season==='winter'){pool.splice(pool.indexOf('tea'),1);pool.unshift('tea');}
        const stalls=shuffle(['fruit','veg','bakery',...pool.slice(0,count-3)],rnd).map((kind,i)=>{
            const k=kinds[kind];
            return {kind,slot:i,treats:shuffle(k.treats||[],rnd).slice(0,3),crafts:k.crafts||[],
                crops:k.crops?shuffle(seasonCrops[season],rnd).slice(0,3):[]};
        });
        const eats=stalls.filter(s=>s.treats.length);
        const taste=eats[Math.floor(rnd()*eats.length)];
        taste.taste=true;taste.tasteOf=taste.treats[0];
        const r=rareOf(day),price=fair?Math.round(r.price*.8/5)*5:r.price;
        const want=wants[season][Math.floor(rnd()*wants[season].length)];
        return {day,season,fair,stalls,rare:{...r,price,want},tomorrow:rareOf(day+1)};
    }
    // Сколько штук просят в обмен: примерно две трети цены, от 3 до 8.
    const swapCount=(price,sale)=>Math.max(3,Math.min(8,Math.round(price*.65/Math.max(1,sale))));
    return {rares,crafts,treats,kinds,seasonCrops,wants,plan,dayNumber,rareOf,isFair,cropPrice,swapCount,random,
        meals:treats.map(({name,price,gain})=>({name,price,gain}))};
})();
globalThis.MarketDays=MarketDays;
if(typeof cityMeals!=='undefined')cityMeals.market=MarketDays.meals;

// ---------- покупки и сохранение ----------
const CityMarket=(()=>{
    const KEY='riverside.walk.market.v1',D=MarketDays;
    const homeItems=new Set([...D.rares.map(r=>r.id),...Object.keys(D.crafts)]);
    let state=null;
    function read(){
        let s=null;try{s=JSON.parse(localStorage.getItem(KEY)||'null');}catch{}
        return {owned:Array.isArray(s?.owned)?[...new Set(s.owned.filter(id=>homeItems.has(id)))]:[],taste:Number.isInteger(s?.taste)?s.taste:0};
    }
    const get=()=>state||=read();
    function save(){try{localStorage.setItem(KEY,JSON.stringify(state));return true;}catch{return false;}}
    const earth=()=>globalThis.walkEarth;
    const owned=id=>get().owned.includes(id);
    function own(id){
        if(!homeItems.has(id)||owned(id))return false;
        state.owned.push(id);
        if(!save()){state.owned.pop();return false;}
        if(D.rares.some(r=>r.id===id))globalThis.findAlbum?.collect?.('market',id);
        globalThis.Mood?.happen?.('fun',1);
        return true;
    }
    // Вещь для дома за монеты. Монеты уходят только вместе с вещью.
    function buyItem(id,price){
        const e=earth();
        if(!e||!homeItems.has(id)||owned(id)||!(price>0)||!e.pay(price))return false;
        if(own(id))return true;
        e.pay(-price);return false;
    }
    const swapNeed=r=>({id:r.want,n:D.swapCount(r.price,foodStock[r.want]?.sale||6)});
    // Обмен: отдаём товары из рюкзака. Монет за них не платят (earth.give).
    function swap(r){
        const e=earth(),{id,n}=swapNeed(r);
        if(!e||!homeItems.has(r.id)||owned(r.id)||!e.give(id,n))return false;
        if(own(r.id))return true;
        e.receive(id,n);return false;
    }
    const cropCost=id=>D.cropPrice(gardenCrops[id].sale);
    function buyCrop(id){
        const e=earth(),price=cropCost(id);
        if(!e?.pay(price))return false;
        if(e.receive(id,1))return true;
        e.pay(-price);return false;
    }
    const tasted=(day=D.dayNumber())=>get().taste===day;
    function eat(id,hero){
        const i=D.treats.findIndex(t=>t.id===id);
        const e=earth();if(!(i>0)||!e)return false;
        if(e.orderMeal('market',i,hero,D.treats[i].price))return true;
        // Сытый герой тоже может полакомиться: тогда просто платим, как у тележки в парке.
        return e.satiety(hero)>=100&&!!e.pay(D.treats[i].price);
    }
    // Бесплатная проба раз в день: сытому герою тоже дают, просто для радости.
    function taste(hero,day=D.dayNumber()){
        if(tasted(day))return false;
        get().taste=day;if(!save())return false;
        earth()?.orderMeal('market',0,hero,0);
        globalThis.Mood?.happen?.('fun',1);
        return true;
    }
    return {KEY,owned,buyItem,swap,swapNeed,cropCost,buyCrop,eat,taste,tasted,isItem:id=>homeItems.has(id),
        get list(){return [...get().owned];},reload(){state=null;}};
})();
globalThis.CityMarket=CityMarket;

// Страница рынка в альбоме находок (album.js): 12 редких вещей гостя, за все — кресло в подарок, не монеты.
MarketDays.page={id:'market',pic:'icons/furniture/treasure_chest.webp',name:'Рынок',gift:'ArmChair_01',
    items:MarketDays.rares.map(r=>r.id),art:id=>'icons/furniture/'+id+'.webp'};
if(typeof albumPages!=='undefined'&&!albumPages.some(p=>p.id==='market'))albumPages.push(MarketDays.page);

// ---------- расстановка (метры внутри рынка, вход со стороны +Z) ----------
const MarketMap=(()=>{
    const P=Math.PI;
    // Прилавок смотрит туда, куда повёрнут его +Z: к покупателю.
    const slots=[{x:-9,z:-6.4,r:0},{x:-3,z:-6.4,r:0},{x:3,z:-6.4,r:0},{x:9,z:-6.4,r:0},
        {x:-10.9,z:.4,r:P/2},{x:10.9,z:.4,r:-P/2},{x:-7.6,z:6.6,r:P},{x:7.6,z:6.6,r:P}];
    const guest={x:0,z:-.6,r:0};
    const barrels=[{x:-4.6,z:2.9},{x:4.6,z:2.9}];
    const poles=[[-12.4,-8.4],[-4.2,-8.4],[4.2,-8.4],[12.4,-8.4],[-12.4,8.4],[-3.1,8.4],[3.1,8.4],[12.4,8.4]];
    const at=(s,x,z)=>({x:s.x+x*Math.cos(s.r)+z*Math.sin(s.r),z:s.z-x*Math.sin(s.r)+z*Math.cos(s.r)});
    const turned=s=>Math.abs(Math.sin(s.r))>.5;
    // Твёрдое: прилавки, стол гостя, бочки, столбы.
    function solids(count=8){
        return [...slots.slice(0,count).map(s=>{const c=at(s,0,.05);return {x:c.x,z:c.z,hw:turned(s)?.62:1.75,hd:turned(s)?1.75:.62};}),
            {x:guest.x,z:guest.z,hw:.95,hd:.5},...barrels.map(b=>({...b,r:.42})),...poles.map(([x,z])=>({x,z,r:.09}))];
    }
    const front=(s,side=0)=>at(s,side,1.35);
    const hits=(a,b,o,pad)=>{
        const dx=b.x-a.x,dz=b.z-a.z,l2=dx*dx+dz*dz||1,t=Math.max(0,Math.min(1,((o.x-a.x)*dx+(o.z-a.z)*dz)/l2));
        const x=a.x+dx*t-o.x,z=a.z+dz*t-o.z;
        return o.r!==undefined?Math.hypot(x,z)<o.r+pad:Math.hypot(Math.max(0,Math.abs(x)-o.hw),Math.max(0,Math.abs(z)-o.hd))<pad;
    };
    const clear=(a,b,pad=.32)=>!solids().some(o=>hits(a,b,o,pad));
    // Развилки между прилавками: через них обходят стол гостя и бочки.
    const nodes=[{x:-7.2,z:-3.4},{x:0,z:-3.4},{x:7.2,z:-3.4},{x:-7.4,z:1},{x:7.4,z:1},{x:-2.2,z:4.9},{x:2.2,z:4.9},{x:0,z:7.6}];
    function path(a,b){
        if(clear(a,b))return [b];
        const all=[a,...nodes,b],cost=all.map(()=>Infinity),from=[],done=new Set();cost[0]=0;
        while(done.size<all.length){
            let i=-1;for(let k=0;k<all.length;k++)if(!done.has(k)&&(i<0||cost[k]<cost[i]))i=k;
            if(cost[i]===Infinity||i===all.length-1)break;
            done.add(i);
            for(let k=0;k<all.length;k++){
                const d=cost[i]+Math.hypot(all[i].x-all[k].x,all[i].z-all[k].z);
                if(d<cost[k]&&clear(all[i],all[k])){cost[k]=d;from[k]=i;}
            }
        }
        const out=[];
        for(let k=all.length-1;k&&k!==undefined;k=from[k])out.unshift(all[k]);
        return cost[all.length-1]<Infinity?out:[];
    }
    return {slots,guest,barrels,poles,at,solids,front,clear,path,nodes};
})();
globalThis.MarketMap=MarketMap;

// ---------- 3D ----------
function createCityMarket(THREE,{root,lot,ground,mobile,gltf,shared,sight,plan=MarketDays.plan()}){
    const D=MarketDays,M=MarketMap,group=new THREE.Group();
    group.name='city-market';group.position.set(lot.x,ground(lot.x,lot.z),lot.z);group.rotation.y=lot.r||0;root.add(group);group.updateMatrixWorld(true);
    let disposed=false;
    // Купленное раньше тоже должно быть в альбоме.
    for(const id of CityMarket.list)globalThis.findAlbum?.collect?.('market',id);
    const loader=new THREE.TextureLoader(),maps=new Map();
    function tex(url,srgb=true){
        if(!maps.has(url)){
            const t=loader.load(url);t.wrapS=t.wrapT=THREE.RepeatWrapping;t.anisotropy=4;
            if(srgb)t.colorSpace=THREE.SRGBColorSpace;maps.set(url,t);
        }
        return maps.get(url);
    }
    const lambert=o=>new THREE.MeshLambertMaterial(o);
    const mats={oak:lambert({map:tex('decor/oak_wood_planks.jpg')}),dark:lambert({map:tex('decor/dark_wooden_planks.jpg'),color:0xc9a684}),
        cloth:lambert({map:tex('market/canvas.jpg'),side:THREE.DoubleSide}),
        // Ковёр и кайма лежат почти вровень с плиткой: сдвиг глубины, чтобы издалека она их не закрывала.
        rug:lambert({map:tex('market/canvas.jpg'),color:0x8c2f35,polygonOffset:true,polygonOffsetFactor:-4,polygonOffsetUnits:-12}),
        edge:lambert({map:tex('market/canvas.jpg'),polygonOffset:true,polygonOffsetFactor:-6,polygonOffsetUnits:-20})};
    // Зимой плитка поднимается над снегом: ковёр, кайма и пятно света поднимаются вместе с ней.
    const overSnow=m=>globalThis.WorldWeather?.liftOverSnow?.(m)||m;
    mats.carpet=overSnow(mats.rug.clone());overSnow(mats.edge);
    const e=new THREE.Euler(),q=new THREE.Quaternion(),v=new THREE.Vector3(),k1=new THREE.Vector3(1,1,1);
    const matrix=(x,y,z,ry=0,rx=0,rz=0,s=1)=>new THREE.Matrix4().compose(v.set(x,y,z),q.setFromEuler(e.set(rx,ry,rz,'YXZ')),k1.set(s,s,s));
    // Склейка простых форм в одну сетку. Текстура лежит по метрам, а не растянута на доску.
    function gather(){
        const parts=[];
        const api={
            add(g,m){g.applyMatrix4(m);parts.push(g.index?g.toNonIndexed():g);return api;},
            box(w,h,d,x,y,z,ry=0,rx=0,rz=0){
                const g=new THREE.BoxGeometry(w,h,d),uv=g.attributes.uv,n=g.attributes.normal;
                for(let i=0;i<uv.count;i++){
                    const ax=Math.abs(n.getX(i)),ay=Math.abs(n.getY(i)),su=ax>.5?d:w,sv=ay>.5?d:h;
                    // Доски идут вдоль длинной стороны.
                    const a=uv.getX(i)*su,b=uv.getY(i)*sv;
                    uv.setXY(i,(su>=sv?a:b)+x*.37,(su>=sv?b:a)+y*.53);
                }
                return api.add(g,matrix(x,y,z,ry,rx,rz));
            },
            geometry(){
                const n=parts.reduce((s,g)=>s+g.attributes.position.count,0),out=new THREE.BufferGeometry();
                for(const [name,size] of [['position',3],['normal',3],['uv',2]]){
                    const a=new Float32Array(n*size);let i=0;
                    for(const g of parts){a.set(g.attributes[name].array,i);i+=g.attributes[name].array.length;}
                    out.setAttribute(name,new THREE.BufferAttribute(a,size));
                }
                for(const g of parts)g.dispose();
                out.computeBoundingSphere();return out;
            },
            mesh(material,cast=true){const m=new THREE.Mesh(api.geometry(),material);m.castShadow=cast;m.receiveShadow=true;group.add(m);return m;}
        };
        return api;
    }
    function instances(geometry,material,list,cast=true){
        const m=new THREE.InstancedMesh(geometry,material,list.length);
        list.forEach((x,i)=>m.setMatrixAt(i,x));m.castShadow=cast;m.receiveShadow=true;m.computeBoundingSphere();group.add(m);return m;
    }

    // Площадка: та же плитка, что на тротуарах города.
    {
        const g=new THREE.PlaneGeometry(lot.w,lot.d).rotateX(-Math.PI/2),uv=g.attributes.uv;
        for(let i=0;i<uv.count;i++)uv.setXY(i,uv.getX(i)*lot.w/2.4,uv.getY(i)*lot.d/2.4);
        const m=lambert({map:tex('city/paving-tile.webp'),polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-4});
        globalThis.WorldWeather?.liftOverSnow?.(m);
        const floor=new THREE.Mesh(g,m);floor.position.y=.035;floor.receiveShadow=true;floor.name='market-floor';group.add(floor);
    }
    // Каркас прилавка: доски, стойки, полка сзади. Одна форма на все прилавки.
    const used=plan.stalls.map(s=>({...s,at:M.slots[s.slot]}));
    const where=used.map(s=>matrix(s.at.x,0,s.at.z,s.at.r));
    const frame=gather();
    for(let i=0;i<5;i++)frame.box(3.3,.155,.03,0,.17+i*.165,.66);
    for(const s of [-1,1]){
        for(let i=0;i<5;i++)frame.box(.03,.155,.72,s*1.64,.17+i*.165,.3);
        frame.box(.08,2.3,.08,s*1.68,1.15,.72);frame.box(.08,2.62,.08,s*1.68,1.31,-.72);
        frame.box(.06,.06,1.5,s*1.68,2.44,0,0,.2);
    }
    frame.box(3.44,.05,.86,0,.95,.32);
    frame.box(3.3,.045,.4,0,1.16,-.5);frame.box(3.3,1.1,.03,0,.56,-.68);
    frame.box(3.36,.06,.06,0,2.29,.72);frame.box(3.36,.06,.06,0,2.6,-.72);
    instances(frame.geometry(),mats.oak,where);
    // Полосатый навес: белые полосы у всех одинаковые, цветные красятся по прилавку.
    const awning=odd=>{
        const g=gather(),n=10,w=3.7/n;
        for(let i=odd;i<n;i+=2){
            const x=-1.85+w*(i+.5);
            g.box(w,.015,1.98,x,2.5,.12,0,.2);
            g.box(w,.2,.012,x,2.2,1.09);
        }
        return g.geometry();
    };
    instances(awning(0),mats.cloth,where);
    const stripes=instances(awning(1),mats.cloth,where);
    used.forEach((s,i)=>stripes.setColorAt(i,new THREE.Color(D.kinds[s.kind].cloth)));
    if(stripes.instanceColor)stripes.instanceColor.needsUpdate=true;

    // Вывески: картинка вместо слов. Все на одном холсте.
    {
        const c=document.createElement('canvas');c.width=1024;c.height=512;const g=c.getContext('2d');
        const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;t.anisotropy=4;
        const wood=[],pos=[],nor=[],uv=[];
        used.forEach((s,i)=>{
            const cx=i%4*256,cy=(i>>2)*256;
            g.fillStyle='#f0e5cb';g.fillRect(cx,cy,256,256);
            g.strokeStyle=D.kinds[s.kind].cloth;g.lineWidth=14;g.strokeRect(cx+7,cy+7,242,242);
            const im=new Image();
            im.onload=()=>{if(disposed)return;g.save();g.beginPath();g.rect(cx+22,cy+22,212,212);g.clip();g.drawImage(im,cx+26,cy+26,204,204);g.restore();t.needsUpdate=true;};
            im.src=D.kinds[s.kind].pic;
            for(const side of [1,-1]){
                const m=where[i].clone().multiply(matrix(0,2.98,side>0?-.66:-.78,side>0?0:Math.PI));
                const p=new THREE.PlaneGeometry(.68,.68).applyMatrix4(m).toNonIndexed(),u=p.attributes.uv;
                pos.push(...p.attributes.position.array);nor.push(...p.attributes.normal.array);
                for(let j=0;j<u.count;j++)uv.push((cx+u.getX(j)*256)/1024,1-(cy+(1-u.getY(j))*256)/512);
                p.dispose();
            }
            wood.push(where[i].clone().multiply(matrix(0,2.98,-.72)));
        });
        const board=new THREE.BufferGeometry();
        board.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));board.setAttribute('normal',new THREE.Float32BufferAttribute(nor,3));
        board.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
        const signs=new THREE.Mesh(board,lambert({map:t}));signs.name='market-signs';group.add(signs);
        instances(gather().box(.76,.76,.1,0,0,0).geometry(),mats.dark,wood);
    }

    // ---------- товары ----------
    const rnd=D.random(plan.day+77);
    // На телефоне и планшете все товары в одном лёгком файле, на ПК — подробные, часть общая с магазинами.
    const lite=mobile||!!globalThis.matchMedia?.('(pointer:coarse)').matches,rooms=lite?null:createVenueGoods(THREE,{tex,shared,mobile,gltf}),
        fair=createVenueGoods(THREE,{tex,shared,mobile,gltf,file:lite?'market/fair-lite.glb':'market/fair.glb'});
    const basic=lite?null:rooms.stock(),extra=fair.stock();
    const fairNames=new Set('avocado lychee ginger batat cheesebox tray cask basket basketTall bucket lantern vaseA vaseB vaseC vaseD vaseE brassA brassB brassPot goblets bowl spoon succulent planter clayPot claySet duck ball jug tea hat'.split(' '));
    const crates=[],rounds=[];
    // Вещь в метрах прилавка: x вдоль, z к покупателю.
    // Телефон: из тяжёлых вещей (вазы, фонари, торты) ставится каждая вторая.
    const heavy=/^(vase|lantern|succulent|kettle|tea|carrotcake|chococake|cask)/,skip={};
    function put(s,name,x,y,z,o={}){
        if(lite&&!o.keep&&heavy.test(name)&&(skip[name]=!skip[name])===false)return;
        const p=M.at(s,x,z);(lite||fairNames.has(name)?extra:basic).put(name,p.x,y,p.z,{...o,ry:(o.ry||0)+s.r});
    }
    function crate(s,x,y,z){crates.push(matrix(s.x,0,s.z,s.r).multiply(matrix(x,y,z,0,.16)));}
    // Горка плодов в наклонном ящике: на телефоне один слой, на ПК два.
    function heap(s,name,x,y,z,size,{h=size}={}){
        crate(s,x,y,z);
        if(lite){h*=1.2;size*=1.2;}
        const step=size*1.02,cols=Math.floor(.74/step),rows=Math.floor(.44/step);
        for(let layer=0;layer<(lite?1:2);layer++)for(let r=0;r<rows-layer;r++)for(let c=0;c<cols-layer;c++){
            const dz=(r-(rows-1-layer)/2)*step;
            const o={h,ry:rnd()*6.28,rx:(rnd()-.5)*.7,rz:(rnd()-.5)*.7},px=x+(c-(cols-1-layer)/2)*step+(rnd()-.5)*step*.2,py=y+.1+layer*size*.72-dz*.16;
            if(name in natural)rounds.push({kind:name,m:matrix(s.x,0,s.z,s.r).multiply(matrix(px,py+size*.42,z+dz,o.ry,o.rx,o.rz,size))});
            else put(s,name,px,py,z+dz,o);
        }
    }
    // Помидоры, тыквы и арбузы: моделей Poly Haven нет, форма с дольками и цветом по вершинам.
    const natural={
        tomato:{ribs:5,deep:.05,flat:.84,a:'#a3281a',b:'#86200f',stem:'#3f5a24'},
        pumpkin:{ribs:11,deep:.13,flat:.76,a:'#d2741f',b:'#a9541a',stem:'#6b6a3a'},
        watermelon:{ribs:9,deep:0,flat:.92,a:'#2f5a2a',b:'#7d9a55',stem:'#5a5a34'}
    };
    function naturalGeometry(n){
        const g=new THREE.SphereGeometry(.5,mobile?14:22,mobile?8:12),p=g.attributes.position,col=new Float32Array(p.count*3);
        const A=new THREE.Color(n.a),B=new THREE.Color(n.b),S=new THREE.Color(n.stem),c=new THREE.Color();
        for(let i=0;i<p.count;i++){
            const x=p.getX(i),y=p.getY(i),z=p.getZ(i),a=Math.atan2(z,x),r=Math.hypot(x,z)*2,rib=.5+.5*Math.cos(a*n.ribs);
            const kk=1-n.deep*(1-rib),dip=n.deep*.9*Math.pow(1-r,2)*Math.sign(y);
            p.setXYZ(i,x*kk,y*n.flat-dip*.5,z*kk);
            c.copy(A).lerp(B,(n.deep?1-rib:rib)*.8);if(r<.14&&y>0)c.copy(S);
            c.toArray(col,i*3);
        }
        g.setAttribute('color',new THREE.BufferAttribute(col,3));g.computeVertexNormals();return g;
    }
    const amber=[],wheels=[];
    const fill={
        fruit(s){
            heap(s,'apple',-1.1,1,.36,.092);heap(s,'pear',-.02,1,.36,.1);heap(s,plan.season==='winter'?'pomegranate':'lemon',1.06,1,.36,.09);
            put(s,'banana',-1.1,1.19,-.5,{s:1.1});put(s,'banana',-.75,1.19,-.48,{s:1.1,ry:.8});
            put(s,'basket',.1,1.19,-.5);for(let i=0;i<9;i++)put(s,'kiwi',.1+(i%3-1)*.08,1.24+(i>6?.05:0),-.5+((i/3|0)-1)*.07,{ry:i});
            put(s,'basket',.95,1.19,-.5);for(let i=0;i<9;i++)put(s,'lime',.95+(i%3-1)*.08,1.24+(i>6?.05:0),-.5+((i/3|0)-1)*.07,{ry:i});
            put(s,'banana',-1.4,1.19,-.5,{s:1.1,ry:.4});
        },
        veg(s){
            const big=plan.season==='autumn'?'pumpkin':plan.season==='summer'?'watermelon':null;
            heap(s,'onion',-1.1,1,.36,.09);heap(s,'batat',-.02,1,.36,.1);heap(s,'tomato',1.06,1,.36,.098);
            if(big)for(let i=0;i<6;i++){const size=.3+rnd()*.1;rounds.push({kind:big,m:matrix(s.x,0,s.z,s.r).multiply(matrix(-1.3+i*.52,1.19+size*.38,-.5,rnd()*6,0,0,size))});}
            else{for(let i=0;i<4;i++)put(s,'ginger',-1.2+i*.22,1.24,-.5,{s:.6,rx:1.5,ry:i});put(s,'basket',.3,1.19,-.5);for(let i=0;i<8;i++)put(s,'lime',.3+(i%4-1.5)*.07,1.25,-.53+(i>3?.08:0),{ry:i});}
            // Мешки-горкой рядом с прилавком заменяют корзина и ведро.
            put(s,'bucket',2.05,0,.5,{ry:.4});
        },
        bakery(s){
            put(s,'tray',-1.2,.98,.36,{h:.14});for(let i=0;i<8;i++)put(s,'croissant',-1.45+(i%4)*.17,1.09+(i>3?.02:0),.28+(i>3?.16:0),{ry:.4+i*.3,s:1.15});
            put(s,'basket',-.35,.98,.36,{s:1.25});for(let i=0;i<9;i++)put(s,'bun',-.48+(i%3)*.13,1.05,.24+((i/3)|0)*.12,{ry:i});
            put(s,'carrotcake',.3,.98,.36,{s:1.3});put(s,'chococake',.8,.98,.36,{s:1.3});put(s,'carrotcake',1.3,.98,.36,{s:1.3});
            for(let i=0;i<5;i++)put(s,'bun',.05+i*.14,.98,.62,{ry:i*2});
            put(s,'basketTall',-1.2,1.19,-.5);for(let i=0;i<5;i++)put(s,'croissant',-1.28+i*.05,1.33,-.5,{ry:i*1.2,rz:.5});
            put(s,'chococake',-.6,1.19,-.5,{s:1.2});put(s,'carrotcake',.6,1.19,-.5,{s:1.2});
            put(s,'tray',1.2,1.19,-.5,{h:.12});for(let i=0;i<6;i++)put(s,'bun',1.03+(i%3)*.16,1.27,-.56+(i>2?.13:0),{ry:i});
        },
        honey(s){
            for(let i=0;i<(mobile?12:18);i++){const row=i/9|0;amber.push(matrix(s.x,0,s.z,s.r).multiply(matrix(-1.4+(i%9)*.17,.98+(row?.0:0),.5-row*.2,rnd()*6)));}
            for(let i=0;i<9;i++)amber.push(matrix(s.x,0,s.z,s.r).multiply(matrix(-1.3+i*.2,1.185,-.5,rnd()*6)));
            for(let i=0;i<6;i++)amber.push(matrix(s.x,0,s.z,s.r).multiply(matrix(-1.15+i*.17,1.11,.4,rnd()*6)));
            put(s,'bowl',.55,.98,.4,{s:.8});put(s,'spoon',.55,1.04,.4,{ry:.8});put(s,'jug',1.05,.98,.4);put(s,'cheesebox',1.35,.98,.55,{ry:.3});
            put(s,'brassPot',1,1.185,-.5,{s:.85});
        },
        cheese(s){
            for(const [x,y,z,k] of [[-1.25,.98,.36,1],[-1.25,1.09,.36,.86],[-.8,.98,.42,.8],[-1,1.185,-.5,1],[-.5,1.185,-.5,.85],[-.5,1.28,-.5,.7],[.1,1.185,-.5,1],[-.95,.98,.6,.62],[.55,1.185,-.5,.8],[.55,1.27,-.5,.62],[1.25,1.185,-.5,1]])
                wheels.push(matrix(s.x,0,s.z,s.r).multiply(matrix(x,y,z,rnd()*6,0,0,k)));
            for(let i=0;i<3;i++)put(s,'cheesebox',-.25+i*.3,.98,.4,{ry:.2-i*.2,s:1.1});
            put(s,'jug',.75,.98,.36);put(s,'bowl',1.2,.98,.4);put(s,'bucket',2.05,0,.4);put(s,'jug',.9,1.185,-.5,{ry:1});for(let i=0;i<2;i++)put(s,'cheesebox',-.1+i*.3,1.07,.4,{ry:.1+i*.3,s:1.1});
        },
        tea(s){
            put(s,'tea',-.95,.98,.36,{s:1.15});put(s,'kettle',-.15,.98,.34,{s:1.2});put(s,'brassPot',.3,.98,.34);
            put(s,'basket',.85,.98,.36,{s:1.2});for(let i=0;i<9;i++)put(s,'bun',.72+(i%3)*.13,1.05,.24+((i/3)|0)*.12,{ry:i});put(s,'jug',1.4,.98,.36,{s:1.1});
            put(s,'teaset',-.9,1.185,-.52);put(s,'lantern',.1,1.185,-.5,{s:.8});put(s,'kettle',.6,1.185,-.5);put(s,'brassPot',1.1,1.185,-.5,{s:.8});
            put(s,'cask',2.15,0,.2,{s:.75});
        },
        pottery(s){
            const big=['vaseA','vaseB','vaseC','vaseD','vaseE','jug'];
            for(let i=0;i<8;i++)put(s,big[i%6],-1.4+i*.4,.98,.24+(i%2)*.24,{ry:i,s:1.15});
            for(let i=0;i<7;i++)put(s,big[(i*2+3)%6],-1.4+i*.46,1.185,-.5,{ry:i*2});
            put(s,'claySet',2.2,0,.4,{ry:.3});put(s,'clayPot',-2.05,0,.5,{s:1.3});
        },
        brass(s){
            ['brassA','goblets','lantern','brassPot','brassB','goblets','brassA'].forEach((n,i)=>put(s,n,-1.35+i*.45,.98,.26+(i%2)*.2,{ry:i,s:1.2}));
            ['lantern','brassB','brassPot','brassA','jug','lantern'].forEach((n,i)=>put(s,n,-1.35+i*.54,1.185,-.5,{ry:i*1.7}));
            put(s,'cask',2.15,0,.2,{s:.8});
        },
        plants(s){
            for(let i=0;i<7;i++)put(s,'succulent',-1.35+i*.45,.98,.24+(i%2)*.24,{ry:i*1.4,s:1.25+(i%3)*.15});
            for(let i=0;i<5;i++)put(s,i%2?'clayPot':'basketTall',-1.3+i*.65,1.185,-.5,{ry:i,s:.95});
            for(let i=1;i<5;i+=2)put(s,'succulent',-1.3+i*.65,1.37,-.5,{ry:i});
            put(s,'planter',2.3,0,.3,{ry:1.57});
        }
    };
    for(const s of used)fill[s.kind](s.at);
    // Бочки-столики посреди рынка: наверху украшение сезона.
    M.barrels.forEach((b,i)=>{
        const s={x:b.x,z:b.z,r:i};
        put(s,'cask',0,0,0,{keep:true});
        if(plan.season==='autumn')rounds.push({kind:'pumpkin',m:matrix(b.x,1.02,b.z,i,0,0,.42)});
        else if(plan.season==='summer')rounds.push({kind:'watermelon',m:matrix(b.x,1.05,b.z,i,0,.2,.4)});
        else if(plan.season==='spring')put(s,'succulent',0,.87,0,{s:1.25,keep:true});
        else put(s,'lantern',0,.87,0,{s:.8,keep:true});
    });
    const ready=[basic,extra].filter(Boolean).map(k=>k.finish(group));
    if(crates.length){
        const c=gather();
        c.box(.84,.02,.56,0,.01,0);for(const z of [-.27,.27])c.box(.84,.13,.02,0,.075,z);for(const x of [-.41,.41])c.box(.02,.13,.52,x,.075,0);
        instances(c.geometry(),mats.dark,crates,!mobile);
    }
    for(const kind of new Set(rounds.map(r=>r.kind)))
        instances(naturalGeometry(natural[kind]),new THREE.MeshStandardMaterial({vertexColors:true,roughness:kind==='pumpkin'?.7:.42}),rounds.filter(r=>r.kind===kind).map(r=>r.m),!mobile);
    if(amber.length){
        const jar=new THREE.LatheGeometry([[0,0],[.058,0],[.064,.012],[.064,.1],[.05,.122],[.05,.128]].map(p=>new THREE.Vector2(...p)),14);
        instances(jar,new THREE.MeshStandardMaterial({color:0xc67a12,roughness:.12,emissive:0x5a2c00,emissiveIntensity:.35}),amber,false);
        const lid=new THREE.CylinderGeometry(.054,.054,.022,14).translate(0,.137,0);
        instances(lid,new THREE.MeshStandardMaterial({color:0xd8b25e,metalness:.15,roughness:.4}),amber,false);
    }
    if(wheels.length){
        const w=new THREE.LatheGeometry([[0,0],[.16,0],[.185,.025],[.185,.085],[.16,.11],[0,.11]].map(p=>new THREE.Vector2(...p)),22);
        instances(w,new THREE.MeshStandardMaterial({color:0xe2ab4c,roughness:.55}),wheels,false);
    }

    // ---------- стол редкого гостя ----------
    const G=M.guest;
    {
        const t=gather();t.box(1.8,.05,.8,G.x,.8,G.z);
        for(const x of [-.82,.82])for(const z of [-.32,.32])t.box(.07,.8,.07,G.x+x,.4,G.z+z);
        t.mesh(mats.dark);
        const c=gather();c.box(1.1,.012,.9,G.x,.832,G.z);
        for(const z of [-.45,.45])c.box(1.1,.34,.012,G.x,.665,G.z+z);
        const rug=new THREE.BoxGeometry(4.4,.02,3.4);const uv=rug.attributes.uv;for(let i=0;i<uv.count;i++)uv.setXY(i,uv.getX(i)*4.4,uv.getY(i)*3.4);
        c.mesh(mats.rug,false);
        gather().add(rug,matrix(G.x,.055,G.z)).mesh(mats.carpet,false).name='market-rug';
        // Светлая кайма ковра.
        const edge=gather();
        for(const z of [-1.5,1.5])edge.box(4.1,.004,.1,G.x,.068,G.z+z);for(const x of [-2,2])edge.box(.1,.004,3.1,G.x+x,.068,G.z);
        edge.mesh(mats.edge,false);
    }
    const show=new THREE.Group();show.position.set(G.x,.84,G.z);show.name='market-rare';group.add(show);
    ready.push(new Promise(done=>{
        if(!gltf)return done();
        gltf.load('furniture/'+plan.rare.id+'/'+plan.rare.id+'.glb',({scene})=>{
            if(disposed)return done();
            scene.updateMatrixWorld(true);
            const b=new THREE.Box3().setFromObject(scene),k=plan.rare.h/(b.max.y-b.min.y);
            scene.scale.multiplyScalar(k);
            scene.traverse(m=>{if(m.isMesh){m.castShadow=true;m.receiveShadow=true;}});
            show.add(scene);done();
        },undefined,()=>done());
    }));

    // ---------- столбы, гирлянды, флажки ----------
    const bulbs=[];
    let bulbGlow=null,pool=null,bulbMat=null;
    {
        // Столбы и ворота (поперечина над входом) не закрывают героя от камеры.
        const see=(a,b)=>{const m=mats.dark.clone();return typeof sightFade==='function'?sightFade(m,a,b,sight):m;};
        instances(gather().box(.11,3.9,.11,0,0,0).geometry(),see([0,-1.95,0],[0,1.95,0]),M.poles.map(([x,z])=>matrix(x,1.95,z))).name='market-poles';
        instances(gather().box(6.4,.12,.12,0,0,0).geometry(),see([-3.2,0,0],[3.2,0,0]),[matrix(0,3.86,8.4)]).name='market-gate';
        const H=3.8,A=M.poles,lines=[[0,1],[1,2],[2,3],[4,5],[6,7],[0,4],[3,7],[1,5],[2,6],[1,6],[2,5]],wire=[],flags=[];
        lines.forEach(([a,b],n)=>{
            const [x0,z0]=A[a],[x1,z1]=A[b],L=Math.hypot(x1-x0,z1-z0),count=Math.round(L/(mobile?1.1:.75)),sag=.055*L;
            let last=null;
            for(let i=0;i<=count;i++){
                const t=i/count,pt=[x0+(x1-x0)*t,H-sag*4*t*(1-t),z0+(z1-z0)*t];
                if(last)wire.push(...last,...pt);last=pt;
                if(i&&i<count)bulbs.push(pt);
            }
            // Флажки — только в дни ярмарки, по краю площади.
            if(plan.fair&&n<7){
                const f=Math.round(L/.42),yaw=Math.atan2(-(z1-z0),x1-x0);
                for(let i=1;i<f;i++){const t=i/f;flags.push({m:matrix(x0+(x1-x0)*t,H-.12-sag*.7*4*t*(1-t),z0+(z1-z0)*t,yaw),c:i%4});}
            }
        });
        const wg=new THREE.BufferGeometry();wg.setAttribute('position',new THREE.Float32BufferAttribute(wire,3));
        group.add(new THREE.LineSegments(wg,new THREE.LineBasicMaterial({color:0x26241f})));
        bulbMat=new THREE.MeshBasicMaterial({color:0xffe2a8});
        instances(new THREE.SphereGeometry(.036,mobile?4:6,mobile?3:5).translate(0,-.05,0),bulbMat,bulbs.map(b=>matrix(...b)),false).name='market-bulbs';
        if(flags.length){
            const g=new THREE.BufferGeometry();
            g.setAttribute('position',new THREE.Float32BufferAttribute([-.15,0,0,.15,0,0,0,-.32,0],3));
            g.setAttribute('normal',new THREE.Float32BufferAttribute([0,0,1,0,0,1,0,0,1],3));g.setAttribute('uv',new THREE.Float32BufferAttribute([0,.3,.3,.3,.15,0],2));
            const m=instances(g,mats.cloth,flags.map(f=>f.m),false);m.name='market-flags';
            const tint=['#b8433a','#e3b04b','#3f7d4e','#3d6a8c'].map(c=>new THREE.Color(c));
            flags.forEach((f,i)=>m.setColorAt(i,tint[f.c]));if(m.instanceColor)m.instanceColor.needsUpdate=true;
        }
        // Ночь: мягкое сияние лампочек и тёплое пятно света на плитке. Новых источников света нет.
        const c=document.createElement('canvas');c.width=c.height=64;const g=c.getContext('2d');
        const grad=g.createRadialGradient(32,32,0,32,32,32);grad.addColorStop(0,'rgba(255,214,140,1)');grad.addColorStop(.25,'rgba(255,190,100,.45)');grad.addColorStop(1,'rgba(255,170,80,0)');
        g.fillStyle=grad;g.fillRect(0,0,64,64);
        const halo=new THREE.CanvasTexture(c);halo.colorSpace=THREE.SRGBColorSpace;
        const bg=new THREE.BufferGeometry();bg.setAttribute('position',new THREE.Float32BufferAttribute(bulbs.flatMap(b=>[b[0],b[1]-.05,b[2]]),3));
        bulbGlow=new THREE.Points(bg,new THREE.PointsMaterial({map:halo,size:.55,transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,opacity:0}));
        bulbGlow.raycast=()=>{};bulbGlow.visible=false;group.add(bulbGlow);
        pool=new THREE.Mesh(new THREE.PlaneGeometry(lot.w+4,lot.d+4).rotateX(-Math.PI/2),overSnow(new THREE.MeshBasicMaterial({map:halo,transparent:true,depthWrite:false,
            blending:THREE.AdditiveBlending,opacity:0,polygonOffset:true,polygonOffsetFactor:-8,polygonOffsetUnits:-24})));
        pool.position.y=.09;pool.raycast=()=>{};pool.visible=false;group.add(pool);
    }
    // Вечером прилавки освещены гирляндами: их цвет становится теплее и ярче, рисунок и полоски остаются.
    let litNow=-1;
    function light(night){
        night=Math.max(0,Math.min(1,night||0));
        if(Math.abs(night-litNow)<.01)return;litNow=night;
        const lit=new Set();
        group.traverse(m=>{if(m.isMesh&&!m.isSkinnedMesh&&(m.material.isMeshLambertMaterial||m.material.isMeshStandardMaterial)&&m.name!=='market-floor')lit.add(m.material);});
        for(const m of lit){
            const day=m.userData.day||=m.color.clone();
            m.color.setRGB(day.r*(1+3.4*night),day.g*(1+2.3*night),day.b*(1+1.1*night));
        }
        bulbMat.color.setRGB(1,.86,.62).multiplyScalar(.75+.25*night);
        bulbGlow.visible=pool.visible=night>.02;
        bulbGlow.material.opacity=.85*night;pool.material.opacity=.34*night;
    }

    // ---------- люди ----------
    const people=[],hero={x:0,z:99},spot=new THREE.Vector3(),head=new THREE.Vector3(),eye=new THREE.Vector3();
    const limit=mobile?{sellers:1,buyers:1}:{sellers:4,buyers:3};
    // Гость всегда первый; продавцы — у ближних прилавков, их места меняются вслед за героем.
    let loading=false,broken=0;
    const wanted=[];
    const canLoad=typeof loadForestActor==='function'&&typeof VenueCrewKit!=='undefined';
    function hire(role,look,height){
        loading=true;
        return VenueCrewKit.person(THREE,look,height).then(actor=>{
            if(disposed){VenueCrewKit.release(THREE,actor.body,shared);return null;}
            const bubble=VenueCrewKit.bubble(THREE);group.add(actor.body,bubble.sprite);
            const p={role,look,actor,bubble,pause:0,phase:rnd()*4};people.push(p);return p;
        }).catch(err=>{broken=Date.now()+60000;console.warn('[market]',role,err);return null;}).finally(()=>{loading=false;});
    }
    function stand(p,s,z=-.12){
        const c=M.at(s,0,z);p.actor.body.position.set(c.x,.04,c.z);p.home=s.r+Math.PI;p.actor.body.rotation.y=p.home;p.greeted=false;
    }
    function staff(){
        if(!canLoad||loading||Date.now()<broken)return;
        const guest=people.find(p=>p.role==='guest');
        if(!guest){hire('guest',plan.rare.look,1.76).then(p=>{if(p)stand(p,G,-.85);});return;}
        const sellers=people.filter(p=>p.role==='seller');
        if(sellers.length<limit.sellers){
            // Все продавцы разные и не похожи на гостя.
            const busy=people.map(p=>p.look),own=D.kinds[used[sellers.length].kind].look;
            hire('seller',busy.includes(own)?[0,1,2,3,4,5,6,7].find(n=>!busy.includes(n)):own,1.68+rnd()*.12).then(p=>{if(p)p.stall=null;});return;
        }
        const buyers=people.filter(p=>p.role==='buyer');
        if(buyers.length<limit.buyers)hire('buyer',(plan.day+buyers.length*3+2)%8,1.6+rnd()*.2).then(p=>{
            if(!p)return;p.actor.body.position.set((buyers.length-1)*1.1,.04,8.2);p.route=[];p.wait=0;
        });
    }
    // Продавцы стоят за ближними к герою прилавками. Меняют место, только когда герой далеко от обоих.
    function assign(){
        const list=used.map(s=>({s,d:Math.hypot(s.at.x-hero.x,s.at.z-hero.z)})).sort((a,b)=>a.d-b.d);
        const sellers=people.filter(p=>p.role==='seller'),near=list.slice(0,sellers.length).map(x=>x.s);
        for(const p of sellers){
            if(p.stall&&near.includes(p.stall))continue;
            if(p.stall&&Math.hypot(p.stall.at.x-hero.x,p.stall.at.z-hero.z)<5)continue;
            const free=near.find(s=>!sellers.some(q=>q.stall===s));
            if(free){p.stall=free;stand(p,free.at);}
        }
        for(const p of sellers)p.actor.body.visible=!!p.stall;
    }
    function server(p,dt){
        const body=p.actor.body,dx=body.position.x-hero.x,dz=body.position.z-hero.z,d=Math.hypot(dx,dz);
        const buyer=people.find(b=>b.role==='buyer'&&b.act&&b.goal===p.stall);
        let face=p.home,look=null;
        if(d<5){face=Math.atan2(dx,dz);look=eye;}
        else if(buyer){const b=buyer.actor.body.position;face=Math.atan2(body.position.x-b.x,body.position.z-b.z);}
        // Не отворачиваемся спиной к покупателям, если герой за прилавком.
        const off=Math.atan2(Math.sin(face-p.home),Math.cos(face-p.home));
        body.rotation.y=VenueCrewKit.turn(body.rotation.y,p.home+Math.max(-1.1,Math.min(1.1,off)),dt);
        p.actor.life?.lookAt?.(look);
        p.pause=Math.max(0,p.pause-dt);
        if(d<5&&!p.greeted&&!p.pause){p.greeted=true;p.pause=12;p.actor.gesture('wave');p.actor.react('smile');}
        if(d>7)p.greeted=false;
        p.phase+=dt;
        p.actor.play(buyer&&buyer.act==='pay'?'pick':'idle',24,dt);
    }
    function stroll(p,dt){
        const body=p.actor.body,pos=body.position;
        if(p.act){
            p.left-=dt;
            body.rotation.y=VenueCrewKit.turn(body.rotation.y,p.face,dt);
            p.actor.play(p.act==='pay'&&p.left<1.8?'pick':'idle',24,dt);
            if(p.left<=0){if(p.act==='look'&&rnd()<.6){p.act='pay';p.left=2.6;p.bubble.show(p.like,2.2);}else p.act=null;}
            return;
        }
        if(!p.route.length){
            if(p.goal&&!p.arrived){
                p.arrived=true;p.act='look';p.left=2+rnd()*3;p.face=p.goal.at.r;
                p.like={fruit:'🍎',veg:'🥕',bakery:'🥐',honey:'🍯',cheese:'🧀',tea:'🍵',pottery:'🏺',brass:'🏮',plants:'🌱'}[p.goal.kind];
                return;
            }
            const taken=people.filter(q=>q!==p).map(q=>q.goal),free=used.filter(s=>s!==p.goal&&!taken.includes(s));
            p.goal=free[Math.floor(rnd()*free.length)];p.arrived=false;
            // Встают сбоку от середины, чтобы место перед прилавком было свободно для героя.
            p.route=M.path({x:pos.x,z:pos.z},M.front(p.goal.at,rnd()<.5?-1:1));
            return;
        }
        const t=p.route[0],dx=t.x-pos.x,dz=t.z-pos.z,d=Math.hypot(dx,dz);
        if(d<.08){p.route.shift();return;}
        const speed=.95,step=Math.min(d,speed*dt),nx=pos.x+dx/d*step,nz=pos.z+dz/d*step;
        const busy=(x,z,r)=>{const now=Math.hypot(pos.x-x,pos.z-z),next=Math.hypot(nx-x,nz-z);return next<r&&next<now;};
        if(busy(hero.x,hero.z,.75)||people.some(q=>q!==p&&q.role==='buyer'&&busy(q.actor.body.position.x,q.actor.body.position.z,.6))){
            p.actor.play('idle',24,dt);
            // Долго загораживают дорогу — идёт к другому прилавку.
            if((p.stuck=(p.stuck||0)+dt)>2.5){p.stuck=0;p.route=[];p.arrived=true;}
            return;
        }
        p.stuck=0;pos.x=nx;pos.z=nz;
        body.rotation.y=VenueCrewKit.turn(body.rotation.y,Math.atan2(-dx,-dz),dt,8);
        p.actor.play('walk',24*speed/1.4,dt);
    }

    // ---------- окна с картинками ----------
    const kitchen=()=>globalThis.VenueKitchen,who=()=>globalThis.ResidentChoice?.selected;
    const coins=()=>globalThis.walkEarth?.family?.coins??0;
    const say=(text,detail='')=>{if(typeof walkNotice==='function')walkNotice(text,detail,3200);};
    const itemPic=id=>'icons/furniture/'+id+'.webp';
    const done=p=>{p?.actor?.gesture?.('wave');p?.actor?.react?.('smile');};
    let opened=null;
    function cheer(id,p){done(p);say('Новая вещь для дома!','Она ждёт тебя дома: Мебель → Декор.');globalThis.dispatchEvent?.(new CustomEvent('market-item',{detail:{id}}));}
    function openStall(s){
        const k=kitchen();if(!k?.showCard)return;
        const p=people.find(q=>q.stall===s),kind=D.kinds[s.kind],hero=who(),have=coins(),tiles=[];
        if(s.taste&&!CityMarket.tasted(plan.day)){
            const t=D.treats.find(t=>t.id===s.tasteOf);
            tiles.push({img:pics.gift,label:'Проба: '+t.name,fn:()=>{if(CityMarket.taste(hero,plan.day)){k.closeCard();k.eatHere();done(p);say('Угощайся!','Завтра угостят снова.');}}});
        }
        for(const id of s.treats){
            const t=D.treats.find(t=>t.id===id);
            tiles.push({img:t.img,label:t.name,price:t.price,coins:have,fn:()=>{if(CityMarket.eat(id,hero)){k.closeCard();k.eatHere();done(p);}else openStall(s);}});
        }
        for(const id of s.crops)tiles.push({img:'models/harvest-'+id+'.png',label:gardenCrops[id].name,price:CityMarket.cropCost(id),coins:have,
            fn:()=>{if(CityMarket.buyCrop(id)){done(p);say('Куплено: '+gardenCrops[id].name);}openStall(s);}});
        for(const id of s.crafts){
            const c=D.crafts[id];
            tiles.push({img:itemPic(id),label:c.name,price:c.price,coins:have,owned:CityMarket.owned(id),fn:()=>{
                if(CityMarket.owned(id))return;
                if(CityMarket.buyItem(id,c.price)){cheer(id,p);openStall(s);}
            }});
        }
        k.showCard(kind.pic,kind.name,tiles,null);opened={x:s.at.x,z:s.at.z};
    }
    const pics={gift:'icons/pics/gift.webp',star:'icons/pics/star.webp',basket:'icons/pics/basket.webp'};
    const swapArrow='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8h13l-3.5-3.5M20 16H7l3.5 3.5" fill="none" stroke="#2f7a52" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
    function openGuest(){
        const k=kitchen();if(!k?.showCard)return;
        const p=people.find(q=>q.role==='guest'),r=plan.rare,mine=CityMarket.owned(r.id),need=CityMarket.swapNeed(r);
        const tiles=[{img:itemPic(r.id),label:r.name,price:r.price,coins:coins(),owned:mine,size:'l',fn:()=>{
            if(!CityMarket.owned(r.id)&&CityMarket.buyItem(r.id,r.price)){cheer(r.id,p);openGuest();}
        }}];
        if(!mine){
            const have=globalThis.walkEarth?.quantity?.(need.id)||0;
            tiles.push({img:need.id==='egg'?pics.egg:'models/harvest-'+need.id+'.png',label:'Обмен',swap:need.n,have,
                fn:()=>{if(CityMarket.swap(r)){cheer(r.id,p);openGuest();}else shake();}});
        }
        tiles.push({img:itemPic(plan.tomorrow.id),label:'Завтра',moon:true,fn:()=>{}});
        tiles.push({img:pics.star,label:'Коллекция',count:D.rares.filter(x=>CityMarket.owned(x.id)).length+'/'+D.rares.length,fn:openShelf});
        k.showCard(pics.star,'Редкая вещь',tiles,null);decorate(tiles);opened={x:G.x,z:G.z};
    }
    pics.egg='icons/pics/egg.webp';
    // Полка находок: чего ещё нет — бледный силуэт, внизу — подарок за все двенадцать.
    function openShelf(){
        const have=D.rares.filter(r=>CityMarket.owned(r.id)).length,all=D.rares.length;
        const card=kitchen().showCard(pics.star,'Коллекция',D.rares.map(r=>({img:itemPic(r.id),label:r.name,size:'s',owned:CityMarket.owned(r.id),fn:()=>{}})),openGuest);
        card?.classList?.add('market-shelf');
        opened={x:G.x,z:G.z};
        const tiles=card?.querySelectorAll?.('.kc-row .ui-tile')||[];
        D.rares.forEach((r,i)=>{if(!CityMarket.owned(r.id))tiles[i]?.classList.add('market-miss');});
        const goal=document.createElement('div');goal.className='market-goal'+(have===all?' done':'');
        goal.setAttribute('role','img');goal.setAttribute('aria-label','Подарок за всю коллекцию');
        goal.innerHTML=`<img alt="" src="${pics.star}"><span><i style="width:${Math.round(have/all*100)}%"></i></span><b><img alt="" src="${itemPic(D.page.gift)}"><img alt="" src="${pics.gift}"></b>`;
        card?.append?.(goal);
    }
    function css(){
        if(document.getElementById('market-css'))return;
        const s=document.createElement('style');s.id='market-css';s.textContent=`
#kitchen-card.market-shelf .ui-tile{width:78px}#kitchen-card.market-shelf .kc-row{max-width:350px;margin:0 auto}
#kitchen-card .market-miss{background:#f4efe2;box-shadow:none}#kitchen-card .market-miss img{filter:grayscale(1);opacity:.4}
#kitchen-card .market-miss .ui-tile-name{color:#6d736e}
#kitchen-card .market-need{display:flex;flex-wrap:wrap;justify-content:center;gap:2px;margin-top:auto;max-width:84px}
#kitchen-card .market-need img{width:19px;height:19px;object-fit:contain}
#kitchen-card .market-need .no{filter:grayscale(1);opacity:.35}
#kitchen-card .market-swap .ui-tile-name{display:none}
#kitchen-card .market-swap .ui-tile-pic{background:#e2f1df}
#kitchen-card .market-swap .market-arrow{position:absolute;top:3px;right:3px;width:26px;height:26px;padding:3px;box-sizing:border-box;border-radius:50%;background:#fff}
#kitchen-card .market-goal{display:flex;align-items:center;gap:10px;margin-top:10px;padding:6px 10px;border-radius:16px;background:#fff6d8}
#kitchen-card .market-goal>img{width:36px;height:36px}
#kitchen-card .market-goal span{flex:1;height:14px;border-radius:7px;background:#e6dcc3;overflow:hidden}
#kitchen-card .market-goal i{display:block;height:100%;border-radius:7px;background:#2f7a52}
#kitchen-card .market-goal b{position:relative;width:64px;height:64px;border:3px solid #f2b417;border-radius:16px;background:#fff;box-sizing:border-box}
#kitchen-card .market-goal b img:first-child{width:100%;height:100%;object-fit:contain}
#kitchen-card .market-goal b img+img{position:absolute;right:-10px;top:-12px;width:28px;height:28px}
#kitchen-card .market-goal.done b{border-color:#2f7a52;background:#e1f0e3}`;
        document.head.append(s);
    }
    css();
    // Пометки на плитках гостя: сколько чего принести, луна «завтра», счёт коллекции.
    function decorate(tiles){
        const row=document.querySelectorAll('#kitchen-card .kc-row .ui-tile');
        tiles.forEach((t,i)=>{
            if(!row[i])return;
            if(t.swap){
                // Ряд картинок вместо «0/5»: цветные уже есть в рюкзаке, бледные ещё нужно принести.
                const need=document.createElement('span');need.className='market-need';
                need.innerHTML=Array.from({length:t.swap},(_,n)=>`<img alt="" src="${t.img}"${n<t.have?'':' class="no"'}>`).join('');
                const arrow=document.createElement('span');arrow.className='market-arrow';arrow.innerHTML=swapArrow;
                row[i].classList.add('market-swap');row[i].append(need,arrow);
                row[i].setAttribute('aria-label',t.label+' '+Math.min(t.have,t.swap)+'/'+t.swap);
                return;
            }
            const text=t.count||(t.moon?'🌙':'');if(!text)return;
            const b=document.createElement('span');b.className='kc-earn market-mark';b.append(text);
            row[i].append(b);if(t.moon)row[i].style.filter='saturate(.5) brightness(.9)';
        });
    }
    // Не хватает для обмена: ряд картинок качается, показывая, чего не хватает.
    function shake(){
        document.querySelector('#kitchen-card .market-need')?.animate?.([{transform:'none'},{transform:'translateX(-6px) scale(1.15)'},{transform:'translateX(6px) scale(1.15)'},{transform:'none'}],{duration:360});
    }

    // ---------- значки над прилавком и гостем ----------
    const pinStall=document.createElement('button'),pinGuest=document.createElement('button');
    for(const b of [pinStall,pinGuest]){b.type='button';b.className='market-pin';b.hidden=true;document.body.append(b);}
    let near=null;
    pinStall.onclick=()=>{if(near)openStall(near);};pinGuest.onclick=openGuest;
    const worldAt=(x,y,z)=>{group.localToWorld(spot.set(x,y,z));return {x:spot.x,y:spot.y,z:spot.z};};
    function pins(){
        if(!globalThis.WorldPins)return;
        const card=document.getElementById('kitchen-card');
        near=null;let best=3.6;
        for(const s of used){const f=M.front(s.at),d=Math.hypot(f.x-hero.x,f.z-hero.z);if(d<best){best=d;near=s;}}
        pinStall.hidden=!near||!!card;
        if(near&&!card)WorldPins.set(pinStall,{img:near.taste&&!CityMarket.tasted(plan.day)?pics.gift:D.kinds[near.kind].pic,label:D.kinds[near.kind].name,soft:true,at:worldAt(near.at.x,1.75,near.at.z)});
        const g=Math.hypot(G.x-hero.x,G.z-hero.z);
        pinGuest.hidden=g>9||!!card;
        if(!pinGuest.hidden)WorldPins.set(pinGuest,{img:itemPic(plan.rare.id),label:'Редкая вещь: '+plan.rare.name,soft:true,badge:CityMarket.owned(plan.rare.id)?'✓':'★',at:worldAt(G.x,1.95,G.z)});
        if(opened&&(!card||Math.hypot(opened.x-hero.x,opened.z-hero.z)>7)){if(card)kitchen()?.closeCard?.();opened=null;}
    }

    // ---------- кадр ----------
    let check=0;
    function update(dt,p,{night=0}={}){
        if(disposed||!p)return;
        group.worldToLocal(spot.set(p.x,p.y??group.position.y,p.z));hero.x=spot.x;hero.z=spot.z;
        const far=Math.hypot(hero.x,hero.z);
        eye.set(p.x,(p.y??group.position.y)+1.5,p.z);
        light(night);
        if((check-=dt)<=0){check=.3;if(far<34)staff();assign();}
        show.rotation.y+=dt*.45;
        const alive=far<(mobile?26:36);
        for(const q of people){
            const body=q.actor.body;
            body.visible=alive&&(q.role!=='seller'||!!q.stall);
            if(!body.visible){q.bubble.sprite.visible=false;continue;}
            q.acc=(q.acc||0)+dt;
            // Вдали движение реже, как у горожан.
            const d=Math.hypot(body.position.x-hero.x,body.position.z-hero.z),every=d<10?0:d>20?.1:.05;
            if(q.acc<every)continue;
            const step=Math.min(q.acc,.2);q.acc=0;
            if(q.role==='buyer')stroll(q,step);else server(q,step);
            q.actor.joints.head.getWorldPosition(head);group.worldToLocal(head);q.bubble.update(step,head);
        }
        pins();
    }
    // Нажатие на продавца, прилавок или стол гостя.
    const box=new THREE.Box3(),inverse=new THREE.Matrix4(),local=new THREE.Ray(),hit=new THREE.Vector3();
    function pick(ray,max=Infinity){
        ray=ray.ray||ray;let out=null;
        const take=(distance,tap)=>{if(distance!=null&&distance<max){max=distance;out={distance,tap};}};
        for(const q of people){
            const d=VenueCrewKit.hitPerson(ray,q.actor,max);
            if(d==null)continue;
            take(d,()=>q.role==='guest'?openGuest():q.stall?openStall(q.stall):(q.bubble.show(q.like||'👋',2.4),q.actor.react('smile')));
        }
        local.copy(ray).applyMatrix4(inverse.copy(group.matrixWorld).invert());
        for(const s of M.solids(used.length).slice(0,used.length+1).map((o,i)=>({o,s:used.find(u=>u.slot===i)}))){
            const {o}=s,y=s.s?2.6:1.6;
            box.min.set(o.x-o.hw,0,o.z-o.hd);box.max.set(o.x+o.hw,y,o.z+o.hd);
            if(!local.intersectBox(box,hit))continue;
            const reach=Math.hypot(o.x-hero.x,o.z-hero.z);
            if(reach<6)take(hit.distanceTo(local.origin),()=>s.s?openStall(s.s):openGuest());
        }
        return out;
    }
    // Модели догружаются позже первого кадра: вечером их тоже надо подсветить.
    for(const r of ready)Promise.resolve(r).then(()=>{litNow=-1;});
    // Твёрдое — в координатах мира.
    const obstacles=M.solids(used.length).map(o=>{
        group.localToWorld(spot.set(o.x,0,o.z));
        return o.r!==undefined?{x:spot.x,z:spot.z,r:o.r}:{x:spot.x,z:spot.z,hw:o.hw,hd:o.hd,rot:lot.r||0};
    });
    function dispose(){
        disposed=true;pinStall.remove();pinGuest.remove();if(opened)kitchen()?.closeCard?.();
        for(const q of people){VenueCrewKit.release(THREE,q.actor.body,shared);q.bubble.sprite.material.dispose();}
        // Группу из сцены убирает city-parts.js вместе с root и освобождает её память:
        // если оторвать её здесь, освобождение её не найдёт (утечка ~10 МБ за приход).
        people.length=0;
    }
    return {update,obstacles,pick,dispose,group,plan,people,used,openStall,openGuest,openShelf,light,ready:Promise.all(ready)};
}
globalThis.createCityMarket=createCityMarket;
if(typeof CityParts!=='undefined')CityParts.add('market',kit=>createCityMarket(kit.THREE,kit));
