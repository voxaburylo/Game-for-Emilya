'use strict';
// Улица заведений за катком: кондитерская, игрушки, зоомагазин, цветы, парикмахерская.
// Здесь только данные и правила (без 3D): стили домов для city.js, места, планы комнат,
// заказы, дневной счёт и коллекции. Комнаты — biz-rooms.js, люди и окна — biz-crew.js.
// Деньги: за помощь платят не больше BizStreet.limit раз за день на ВСЕ пять заведений, а
// своё заведение не приносит монет само — в нём раз в день одна вещь бесплатно и чаевые.
const BizStreet=(()=>{
    const KEY='riverside.walk.bizstreet.v1',limit=10;
    const styles={
        candy:{label:'Кондитерская',name:'Кондитерская',wall:'beige_wall_001',wallSize:2,trim:0xfff6ec,sign:0xb23a63,awning:['#c94f78','#fff3ec']},
        toys:{label:'Магазин игрушек',name:'Игрушки',wall:'yellow_plaster',wallSize:2,trim:0xffffff,sign:0x1f5fa8,awning:['#2468b2','#ffd25a']},
        pets:{label:'Зоомагазин',name:'Зоомагазин',wall:'painted_brick',wallSize:1.8,trim:0xf6f1e4,sign:0x39783a,awning:['#4a8f45','#f5efdc']},
        florist:{label:'Цветы',name:'Цветы',wall:'white_stucco',wallSize:2,trim:0xf4f7ef,sign:0x7a3f93,awning:['#8e55a6','#f4ecf7']},
        barber:{label:'Парикмахерская',name:'Парикмахерская',wall:'castle_brick_02_white',wallSize:2.5,trim:0xe9edf0,sign:0xb4282d,awning:['#b4282d','#f4f6f8']}
    };
    for(const s of Object.values(styles))Object.assign(s,{w:8.8,d:8,h:4.8});
    // Места от «Карты новых кварталов»: ряд вдоль аллеи z=70.
    const places=[['candy',213,62,0],['toys',222,62,0],['pets',231,62,0],['florist',213,78,Math.PI],['barber',222,78,Math.PI]];
    // Один раз добавить дома в раскладку (и в сохранённую на сервере тоже).
    function extend(l,near=()=>false){
        if(!l.east||l.biz||l.items.some(o=>o.id.startsWith('biz-')))return l;
        if(places.some(([,x,z])=>near(x,z)))return l;
        return {...l,biz:1,items:[...l.items,...places.map(([s,x,z,r])=>{
            const {name,w,d,h}=styles[s];return {id:'biz-'+s,t:'building',s,name,x,z,r,w,d,h};
        })]};
    }

    // ---------- комната ----------
    // Место работы: стол (или кресло), куда встать игроку (spot) и где растёт вещь (top).
    const works={
        candy:{x:2.95,z:-1.95,w:1.5,d:.75,h:.9},toys:{x:2.95,z:-1.95,w:1.5,d:.75,h:.9},
        florist:{x:2.95,z:-1.95,w:1.5,d:.75,h:.9},pets:{x:2.95,z:-1.95,w:1.5,d:.75,h:.9},
        barber:{x:2.75,z:-2.05,w:.8,d:1.1,h:1.2,chair:true}
    };
    function plan(o,{place,built,solid,pots}){
        if(!Object.hasOwn(styles,o.s))return null;
        const X=o.w/2,Z=o.d/2,till=-Z+Math.min(2,o.d*.26),work=works[o.s];
        const roomy=o.w>=8&&o.d>=7;
        place('counter',0,till,o.s==='barber'||!roomy?Math.min(2,o.w*.4):3.4,1,.72);
        if(!roomy)return {counter:[0,till+1.1],work:null};
        if(o.s==='barber'){
            for(const k of [-1,1]){built('barber_chair',k*work.x,work.z,work.w,1.45,work.d,Math.PI);built('mirror_shelf',k*work.x,-Z+.45,1.7,.85,.4);}
            built('waiting',-X+1.6,Z-.62,1.7,.9,.56);
            built('low_shelf',X-.52,1.2,.42,.8,1.9);
        }else{
            for(const k of [-1,1])built('back_shelf',k*1.45,-Z+.5,2.6,2.05,.48);
            built('work_table',work.x,work.z,work.w,work.h,work.d);
            if(o.s==='pets'){
                built('aquarium',-2.95,-1.95,1.5,1.5,.62);
                built('pen',X-1.25,.95,2,.6,2.3);
                built('cat_tree',-X+.75,.9,.9,1.5,.9);
                built('bird_cage',-X+.75,2.75,.7,1.9,.7);
            }else{
                built('side_table',-2.95,-1.95,1.5,.8,.75);
                for(const k of [-1,1])for(const z of [.25,2.35])built('low_shelf',k*(X-.52),z,.42,.8,1.75);
            }
        }
        return {counter:[0,till+1.1],work:{...work,z:work.z,spot:[work.x,work.chair?work.z+1.02:work.z+.85]}};
    }

    // ---------- заказы ----------
    const flowers=['tulipRed','tulipYellow','tulip','tulipPink','narcissus','anemone2'];
    const toys=['dog','elephant','bunnycar','chickcar','firetruck','schoolbus','helicopter','xylophone','rings','stackbear',
        'castle','blocks','sheep','dino','dinoB','duck','horse','babycar','dolls','puppy','teaset','plane'];
    const cuts=[0,6,12,13,15,20],dyes=['#3a2418','#d8b071','#a23a20','#16110e','#e08ab0','#5a6fd0'];
    const feeds={puppy:'bone',kitten:'fish',canary:'seeds',fish:'flakes'};
    // Шаги работы: из каких картинок выбирать на каждом.
    const steps={
        candy:[['choco','vanilla','berry'],['white','pink','cocoa'],['strawberry','lemon','cherry','candles']],
        florist:[flowers,flowers,flowers],
        toys:[toys,['red','blue','green'],['gold','white','pink']],
        barber:[cuts,dyes],
        pets:[Object.values(feeds),Object.values(feeds),Object.values(feeds)]
    };
    const pickOf=(list,rnd)=>list[Math.floor(rnd()*list.length)%list.length];
    function mix(list,rnd){const a=list.slice();for(let i=a.length-1;i>0;i--){const j=Math.floor(rnd()*(i+1));[a[i],a[j]]=[a[j],a[i]];}return a;}
    // want — что просят; choices — картинки на каждом шаге (правильная всегда среди них).
    function order(style,rnd=Math.random){
        if(style==='pets'){
            const animals=mix(Object.keys(feeds),rnd).slice(0,3);
            return {style,animals,want:animals.map(a=>feeds[a]),choices:animals.map(()=>mix(Object.values(feeds),rnd))};
        }
        const want=steps[style].map(list=>pickOf(list,rnd));
        return {style,want,choices:steps[style].map((list,i)=>{
            if(list.length<=4)return list.slice();
            const others=mix(list.filter(v=>v!==want[i]),rnd).slice(0,3);
            return mix([want[i],...others],rnd);
        })};
    }

    // ---------- дневной счёт ----------
    const store=()=>globalThis.localStorage;
    const today=(now=Date.now())=>{const d=new Date(now);return d.getFullYear()+'-'+(d.getMonth()+1)+'-'+d.getDate();};
    const whole=n=>Number.isSafeInteger(n)&&n>=0?n:0;
    function read(now){
        let s;try{s=JSON.parse(store().getItem(KEY));}catch{}
        s=s&&typeof s==='object'?s:{};
        const same=s.day===today(now),bag=(v,allowed)=>Object.fromEntries(Object.entries(v&&typeof v==='object'?v:{}).filter(([k,n])=>allowed.includes(k)&&whole(n)).slice(0,60));
        return {day:today(now),paid:same?whole(s.paid):0,free:same?bag(s.free,Object.keys(styles)):{},
            done:bag(s.done,Object.keys(styles)),toys:bag(s.toys,toys)};
    }
    function write(s){try{store().setItem(KEY,JSON.stringify(s));return true;}catch{return false;}}
    const left=now=>Math.max(0,limit-read(now).paid);
    const pay=owned=>{const j=globalThis.GameBalance?.jobs||{};return (j.bizHelp??8)+(owned?j.bizOwnTip??2:0);};
    // Сколько монет положено за сделанный заказ: после дневного предела — 0 (только сердечки).
    function finish(style,owned,now){
        const s=read(now),coins=s.paid<limit?pay(owned):0;
        if(coins)s.paid++;
        s.done[style]=(s.done[style]||0)+1;
        return write(s)?coins:0;
    }
    // Своё заведение: одна вещь в день бесплатно.
    const gift=(style,owned,now)=>!!owned&&!read(now).free[style];
    function useGift(style,now){const s=read(now);if(s.free[style])return false;s.free[style]=1;return write(s);}
    function addToy(id,now){const s=read(now);if(!toys.includes(id))return false;s.toys[id]=(s.toys[id]||0)+1;return write(s);}
    // На витрине каждый день другие шесть игрушек: коллекцию не собрать за один раз.
    function shelf(now=Date.now()){
        const d=new Date(now),n=Math.floor(Date.UTC(d.getFullYear(),d.getMonth(),d.getDate())/864e5);
        return Array.from({length:6},(_,i)=>toys[(n*6+i)%toys.length]);
    }
    const prices={toy:id=>({castle:45,dolls:40,dog:35,elephant:35,horse:35,teaset:30,xylophone:30})[id]||22,bouquet:14,cut:20,treat:9};

    // ---------- покупка: записи для property.js ----------
    const deeds={
        candy:{price:900,detail:'Твоя кондитерская. Раз в день один торт бесплатно, а за помощь платят больше.'},
        toys:{price:850,detail:'Твой магазин игрушек. Раз в день одна игрушка бесплатно, а за помощь платят больше.'},
        pets:{price:750,detail:'Твой зоомагазин. Раз в день угощение для питомцев бесплатно, а за помощь платят больше.'},
        florist:{price:550,detail:'Твой цветочный магазин. Раз в день один букет бесплатно, а за помощь платят больше.'},
        barber:{price:650,detail:'Твоя парикмахерская. Раз в день причёска бесплатно, а за помощь платят больше.'}
    };
    const art=s=>'../walk/icons/biz/shop-'+s+'.webp';
    const catalog=Object.fromEntries(Object.entries(deeds).map(([s,d])=>[s,{name:styles[s].label,art:art(s),place:'Улица заведений',door:s,kind:'shop',...d}]));
    const desks=new Map();   // id здания → открыть окно продавца (biz-crew.js)
    // Букет с витрины → вещь для дома (furniture/<id>, tools/bouquets.mjs).
    const bouquets={tulipRed:'bouquet_tulips',tulipYellow:'bouquet_spring',narcissus:'bouquet_field'};
    return {styles,places,extend,plan,works,steps,order,feeds,toys,flowers,cuts,dyes,bouquets,limit,left,pay,finish,gift,useGift,addToy,shelf,read,prices,catalog,desks,key:KEY,
        has:s=>Object.hasOwn(styles,s),desk:o=>desks.get(o?.id)};
})();
globalThis.BizStreet=BizStreet;
