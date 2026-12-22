'use strict';
// Люди улицы заведений (biz-street.js): продавец за прилавком и посетитель с заказом в картинках.
// Нажал на продавца — плитки «купить», «помочь» и «моё заведение». Помочь — собрать заказ по
// картинкам: торт, букет, подарок, причёска или обед для зверей; вещь растёт на столе в 3D.
const BizCrew=(()=>{
    const S=BizStreet,K=VenueKitchen,icon=n=>'icons/biz/'+n+'.webp',HEART='../ui/toys/heart.webp';
    let hero=null;           // живой герой: ему парикмахер меняет причёску (walk.js)
    const live={};           // открытые сейчас заведения — для проверки
    const names={
        choco:'Шоколадный корж',vanilla:'Ванильный корж',berry:'Ягодный корж',strawberry:'Клубника',lemon:'Лимон',cherry:'Вишня',candles:'Свечки',
        tulipRed:'Красные тюльпаны',tulipYellow:'Жёлтые тюльпаны',tulip:'Тюльпаны',tulipPink:'Розовые тюльпаны',narcissus:'Нарциссы',anemone2:'Анемоны',
        dog:'Собачка',elephant:'Слонёнок',bunnycar:'Зайка на машинке',chickcar:'Цыплёнок на машинке',firetruck:'Пожарная машина',schoolbus:'Школьный автобус',
        helicopter:'Вертолёт',xylophone:'Ксилофон',rings:'Пирамидка',stackbear:'Мишка-пирамидка',castle:'Замок',blocks:'Кубики',sheep:'Овечка',
        dino:'Динозавр',dinoB:'Динозаврик',duck:'Уточка',horse:'Лошадка',babycar:'Машинка',dolls:'Матрёшки',puppy:'Плюшевый щенок',teaset:'Чайный набор',plane:'Самолёт',
        bone:'Косточка',fish:'Рыбка',seeds:'Зёрнышки',flakes:'Корм для рыбок'
    };
    const creams={white:'Белый крем',pink:'Розовый крем',cocoa:'Шоколадный крем'};
    const wraps={red:'Красная коробка',blue:'Синяя коробка',green:'Зелёная коробка'},bows={gold:'Золотой бант',white:'Белый бант',pink:'Розовый бант'};
    // Картинка и название варианта на шаге step.
    function face(style,step,id){
        if(style==='candy')return {img:icon((step===1?'cream-':'cake-')+id),label:step===1?creams[id]:names[id]};
        if(style==='toys'&&step)return {img:icon((step===1?'box-':'bow-')+id),label:(step===1?wraps:bows)[id]};
        if(style==='barber')return step?{img:icon('dye-'+S.dyes.indexOf(id)),label:'Цвет волос'}:{img:icon('hair-'+id),label:'Причёска'};
        if(style==='pets')return {img:icon('feed-'+id),label:names[id]};
        return {img:icon(id),label:names[id]};
    }
    const animalPic=a=>icon('pet-'+a);
    const wantPics=o=>o.style==='pets'?o.animals.map(animalPic):o.want.map((id,i)=>face(o.style,i,id).img);

    // ---------- заказ над головой: белое облачко с картинками ----------
    const pictures=new Map();
    function picture(src){
        if(!pictures.has(src))pictures.set(src,new Promise(done=>{const i=new Image();i.onload=()=>done(i);i.onerror=()=>done(null);i.src=src;}));
        return pictures.get(src);
    }
    function cloud(THREE,urls){
        const n=urls.length,c=document.createElement('canvas');c.width=128*n+32;c.height=176;
        const map=new THREE.CanvasTexture(c);map.colorSpace=THREE.SRGBColorSpace;
        const sprite=new THREE.Sprite(new THREE.SpriteMaterial({map,transparent:true,depthTest:false}));
        sprite.scale.set(.52*c.width/c.height,.52,1);sprite.renderOrder=5;sprite.visible=false;sprite.raycast=()=>{};
        const g=c.getContext('2d');
        if(g)Promise.all(urls.map(picture)).then(list=>{
            g.fillStyle='#fffdf6';g.beginPath();g.roundRect(4,4,c.width-8,140,44);g.fill();
            g.beginPath();g.moveTo(c.width/2-16,142);g.lineTo(c.width/2,172);g.lineTo(c.width/2+16,142);g.fill();
            list.forEach((im,i)=>im&&g.drawImage(im,20+i*128,14,120,120));
            map.needsUpdate=true;sprite.visible=true;
        });
        return {sprite,dispose(){sprite.removeFromParent();map.dispose();sprite.material.dispose();}};
    }

    // ---------- окно работы ----------
    function css(){
        if(document.getElementById('biz-card-css'))return;
        const s=document.createElement('style');s.id='biz-card-css';
        s.textContent=`
#kitchen-card .biz-want{display:flex;justify-content:center;gap:8px;margin:0 0 10px}
#kitchen-card .biz-want i{position:relative;width:58px;height:58px;border-radius:16px;background:#efe6d2;border:3px solid transparent;opacity:.55}
#kitchen-card .biz-want img{width:100%;height:100%;object-fit:contain}
#kitchen-card .biz-want .now{opacity:1;border-color:#2f7a52}
#kitchen-card .biz-want .ok{opacity:1}
#kitchen-card .biz-want .ok::after{content:"";position:absolute;right:-7px;bottom:-7px;width:24px;height:24px;border-radius:50%;
  background:#2f7a52 url('data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="m6 12.5 4 4 8-9" fill="none" stroke="white" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"/></svg>')}
#kitchen-card.biz .ui-tile{--tile-h:auto;width:min(96px,20vw);min-width:0;min-height:0;padding-bottom:8px}
#kitchen-card.biz .ui-tile-price{position:static}
#kitchen-card .kc-row{max-height:46vh;overflow:auto}
#kitchen-card .biz-new .ui-tile-pic img{filter:grayscale(1);opacity:.35}`;
        document.head.append(s);
    }
    const shake=b=>b.animate?.([{transform:'translateX(-7px)'},{transform:'translateX(7px)'},{transform:'translateX(-4px)'},{transform:'none'}],{duration:260});
    function hearts(){
        K.pop(0);const el=document.getElementById('kitchen-pop');
        if(el)el.replaceChildren(Object.assign(new Image(),{src:HEART,alt:''}),Object.assign(new Image(),{src:HEART,alt:''}));
    }
    const joy=text=>{try{window.dispatchEvent(new CustomEvent('riverside:joy',{detail:{kind:'social',text}}));}catch{}};
    const earth=()=>globalThis.walkEarth,coins=()=>earth()?.family?.coins??0;
    let book=null,bookOf=null;
    function property(){
        const e=earth();if(!e||typeof PropertyBook==='undefined')return null;
        if(bookOf!==e){book=PropertyBook.create(e);bookOf=e;}
        return book;
    }
    const owned=s=>!!property()?.read(s);

    // ---------- причёска героя ----------
    // Модель «Аделина» цельная: у неё волосы не меняются, показываем только работу.
    function heroLook(){
        const h=globalThis.walkHero;if(!hero?.haircut||!h||typeof PersonLook==='undefined')return null;
        return h.look()||PersonLook.clean({base:h.model});
    }

    function shop(THREE,{inside,plan,item:o,shared,details,mobile,base=0,gltf}){
        const style=o.s,X=o.w/2,Z=o.d/2,till=plan.props[0].z,work=plan.work,[wx,wz]=work.spot;
        const chair=!!work.chair,seat=.56,back={x:-.45,z:till-.74},front={x:1.15,z:till+.95};
        const people=[],timers=[],stage=new THREE.Group();inside.add(stage);
        const table={x:work.x,y:work.h,z:work.z};
        let disposed=false,visitor=null,nextIn=1.5,job=null,keeperBusy=false,seen=0,inRoom=false,bubble=null;
        const eye=new THREE.Vector3(),head=new THREE.Vector3();
        const after=(t,fn)=>timers.push({t,fn});

        // ---------- вещь, которую собирают ----------
        const product=new THREE.Group();product.position.set(table.x,table.y,table.z);stage.add(product);
        function wipe(g=product){
            for(const c of [...g.children]){c.removeFromParent();c.traverse(m=>{if(m.isMesh&&!m.geometry.userData?.kitchenKeep)m.geometry.dispose();});}
        }
        function build(done){
            wipe();if(!done.length)return;
            if(style==='candy')BizRooms.cake(THREE,details,product,done);
            else if(style==='toys'){
                if(done.length<2)product.add(BizRooms.thing(THREE,done[0],.24));
                else BizRooms.box(THREE,details,product,done[1],done[2]);
            }else if(style==='florist'){
                const n=done.length*3;
                for(let i=0;i<n;i++){
                    const a=i*2.4,r=.022*Math.sqrt(i),f=BizRooms.thing(THREE,done[i%done.length],.46);
                    f.position.set(Math.cos(a)*r,0,Math.sin(a)*r);f.rotation.set(Math.sin(a)*r*5,a,-Math.cos(a)*r*5,'XZY');product.add(f);
                }
                if(done.length===3)BizRooms.wrap(details,product);
            }
        }
        // Готовое уходит из рук в руки: снимаем со стола группой.
        function take(scale=.8){
            const g=new THREE.Group();while(product.children.length)g.add(product.children[0]);
            g.scale.setScalar(scale);return g;
        }

        // ---------- продавец ----------
        const who={candy:[0,1.66],toys:[1,1.8],pets:[2,1.7],florist:[4,1.68],barber:[3,1.78]}[style];
        function person(i,height,at,yaw,extra){
            const l=VenueCrewKit.look(i,height);
            const w=K.worker(THREE,{inside,shared,model:l.model,look:l.look,height,at,yaw,cap:false,apron:false,...extra});
            people.push(w);return w;
        }
        const keeper=person(who[0],who[1],back,Math.PI,{apron:style!=='toys'&&style!=='barber'});
        keeper.tap=true;keeper.watch=true;keeper.role='keeper';
        const gone=w=>{const i=people.indexOf(w);if(i>=0)people.splice(i,1);w.dispose();};
        const side=1.96;   // проход между прилавком и рабочим столом
        const toWork=[{x:side,z:back.z},{x:side,z:till+.8},{x:wx-(chair?.0:.35),z:wz}];
        const toTill=[{x:side,z:till+.8},{x:side,z:back.z},back];

        // ---------- посетитель ----------
        function enter(){
            const i=1+Math.floor(Math.random()*7),w=person(i,1.6+Math.random()*.16,{x:0,z:Z+.3},0,{onReady:w=>{
                w.speed=.95;
                const wait=()=>{w.anim=chair?'sit':'idle';w.waiting=true;w.left=55;w.watch=!chair;ask(w);};
                // У парикмахера садятся в кресло лицом к зеркалу.
                if(chair)w.go([{x:.9,z:1},{x:work.x-.95,z:wz+.2},{x:work.x-.72,z:work.z+.1}],()=>{w.x=work.x;w.z=work.z+.05;w.y=seat;w.yaw=0;wait();});
                else w.go([{x:front.x,z:1.2},front],()=>{w.yaw=0;wait();});
            }});
            w.role='visitor';w.order=S.order(style);w.tap=true;visitor=w;
        }
        function ask(w){
            bubble?.dispose();bubble=cloud(THREE,wantPics(w.order));inside.add(bubble.sprite);
        }
        function leave(w,gift){
            bubble?.dispose();bubble=null;w.waiting=false;w.anim='idle';w.y=0;w.watch=true;
            if(chair){w.x=work.x-.72;w.z=work.z+.1;}
            if(gift)w.hold(gift);
            w.actor?.react?.('smile');w.actor?.gesture?.('happy');
            w.after(1.9,()=>w.go([...(chair?[{x:work.x-.95,z:wz+.2}]:[]),{x:front.x-.5,z:1.2},{x:0,z:Z+.4}],()=>{
                if(w.held)wipe(w.held);gone(w);
                if(visitor===w){visitor=null;nextIn=6+Math.random()*8;}
            }));
        }
        // Никто не помог — продавец делает сам, и посетитель уходит довольный.
        function serveSelf(){
            if(keeperBusy||!keeper.ready||!visitor?.waiting)return;
            const w=visitor;keeperBusy=true;w.left=1e9;
            keeper.go(toWork,()=>{
                keeper.face(table.x,table.z);keeper.anim='cook';keeper.watch=false;
                keeper.after(5,async()=>{
                    keeper.anim='idle';keeper.watch=true;
                    if(!job&&w.waiting){
                        await cut(w,w.order.want);
                        if(style!=='pets'&&!chair)build(w.order.want);else if(style==='pets')w.order.animals.forEach(a=>zoo?.love(a));
                        leave(w,style==='pets'||chair?null:take());
                    }
                    keeper.go(toTill,()=>{keeper.yaw=Math.PI;keeperBusy=false;});
                });
            });
        }
        async function cut(w,done){
            if(!chair||!w?.actor?.haircut)return;
            try{await w.actor.haircut({hairStyle:done[0]??-1,hairColor:done[1]??null,hat:-1,glasses:-1,earrings:-1});}
            catch(e){console.warn('Причёска не загрузилась',e);}
        }

        // ---------- работа игрока ----------
        function help(){
            const acts=globalThis.objectActs;
            if(job||!acts?.perform||!globalThis.walkResident)return false;
            // Без посетителя собираем заказ «на витрину»; причёску — только тому, кто в кресле.
            if(chair&&!visitor?.waiting)return false;
            const order=visitor?.waiting?visitor.order:S.order(style);
            job={order,done:[],who:visitor?.waiting?visitor:null,started:false,t:0};
            if(job.who)job.who.left=1e9;
            const p=plan.point(wx,wz),spot={...p,yaw:(o.r||0),pose:'stand'},mine=job;
            acts.perform('cook',{spot,approach:spot,seconds:600,label:'Помогает',valid:()=>!disposed&&job===mine});
            step();return true;
        }
        function quit(){
            if(!job)return;const w=job.who;job=null;wipe();
            if(w?.waiting)w.left=40;
            K.closeCard();globalThis.objectActs?.cancel?.();
        }
        function step(){
            const {order,done}=job,i=done.length;
            if(i>=order.want.length)return finish();
            css();const c=K.showCard(icon('shop-'+style),'Помочь',order.choices[i].map(id=>({...face(style,i,id),fn:()=>choose(id)})),null);
            const strip=document.createElement('div');strip.className='biz-want';
            wantPics(order).forEach((src,k)=>{const b=document.createElement('i');b.className=k<i?'ok':k===i?'now':'';b.append(Object.assign(new Image(),{src,alt:''}));strip.append(b);});
            c.classList.add('biz');c.querySelector('.kc-row').before(strip);
            c.querySelector('.kc-x').onclick=quit;
            c.dataset.want=order.want[i];job.card=c;
        }
        function choose(id){
            if(!job||job.busy)return;
            const {order,done}=job,i=done.length;
            if(id!==order.want[i]){
                const tile=[...job.card.querySelectorAll('.ui-tile')][order.choices[i].indexOf(id)];if(tile)shake(tile);
                return;
            }
            done.push(id);
            if(style==='pets')zoo?.love(order.animals[i],id);
            else if(chair)cut(job.who,done);
            else build(done);
            step();
        }
        function finish(){
            const {who:w}=job;job=null;K.closeCard();globalThis.objectActs?.cancel?.();
            const n=S.finish(style,owned(style));
            if(n&&earth()?.pay?.(-n))K.pop(n);else hearts();
            globalThis.Skills?.addXp?.({candy:'cooking',florist:'garden',pets:'animals'}[style]||'social',2);
            keeper.actor?.gesture?.('happy');keeper.actor?.react?.('smile');
            after(1.2,()=>{
                if(w?.waiting)leave(w,style==='pets'||chair?null:take());
                else if(product.children.length)after(9,()=>{if(!job)wipe();});
            });
        }

        // ---------- покупки ----------
        // Заплатить или взять бесплатное своё (раз в день), потом дать вещь; не вышло — вернуть.
        function pay(price,give){
            const free=S.gift(style,owned(style));
            if(!free&&!earth()?.pay?.(price))return false;
            if(give()===false){if(!free)earth()?.pay?.(-price);return false;}
            if(free)S.useGift(style);
            keeper.actor?.react?.('smile');keeper.actor?.gesture?.('wave');
            return true;
        }
        const price=n=>S.gift(style,owned(style))?0:n;
        function tile(img,label,n,give,extra={}){
            return {img,label,price:price(n),coins:coins(),...extra,fn:()=>{if(pay(n,give))K.closeCard();else buy();}};
        }
        function buy(){
            const list=shelves[style]();if(!list)return;
            css();K.showCard(icon('shop-'+style),'Купить',list,main);
        }
        const shelves={
            candy(){
                const id=globalThis.ResidentChoice?.selected,full=id&&earth()?.satiety?.(id)>=100;
                return cityMeals.candy.map((m,i)=>{
                    const free=S.gift(style,owned(style)),offer=earth()?.mealOffer?.('candy',i);if(!offer)return null;
                    return {img:icon(m.img),label:m.name,price:free?0:offer.price,coins:coins(),locked:!!full,fn:()=>{
                        // Свой торт: сначала возвращаем цену, чтобы хватило и пустому кошельку.
                        if(free&&!earth().pay(-offer.price))return;
                        if(earth().orderMeal('candy',i,id,offer.price)){if(free)S.useGift(style);K.closeCard();K.eatHere();keeper.actor?.react?.('smile');}
                        else{if(free)earth().pay(offer.price);buy();}
                    }};
                }).filter(Boolean);
            },
            florist(){
                // Букет остаётся у ребёнка: ложится в подарки (gifts.js) и ставится дома в вазе.
                return [['tulipRed',['tulipRed','tulipRed','tulipRed']],['tulipYellow',['tulipYellow','tulipPink','tulip']],['narcissus',['narcissus','anemone2','narcissus']]].map(([pic,mix])=>
                    tile(icon('bouquet-'+pic),'Букет',S.prices.bouquet,()=>{
                        const id=S.bouquets[pic];if(!globalThis.WalkGifts?.add)return false;
                        WalkGifts.add(id);joy('Какой красивый букет!');
                        if(!job){build(mix);after(12,()=>{if(!job)wipe();});}
                        after(.1,()=>takeHome(id));
                    }));
            },
            toys(){
                const have=S.read().toys;
                return [...S.shelf().map(id=>tile(icon(id),names[id],S.prices.toy(id),()=>{if(!S.addToy(id))return false;joy('Новая игрушка!');after(.1,album);},{owned:!!have[id]})),
                    {img:icon('shop-toys'),label:'Моя коллекция',fn:album}].map(t=>t.owned?{...t,fn:()=>{}}:t);
            },
            pets(){
                const mine=globalThis.Pets;
                const own=mine?.list?.()||[],friends=mine?.adopt&&own.length<mine.max?Object.entries(mine.prices):[];
                // Сначала сами зверята: купленный идёт за героем, как из телефона (pets.js).
                return [...friends.map(([kind,n])=>({img:icon('friend-'+kind),label:kind==='cat'?'Кошка':'Собака',price:n,coins:coins(),fn:()=>{K.closeCard();mine.adopt(kind);}})),
                    ...(own.length?[tile('../ui/toys/food.webp','Корм для питомца',15,()=>{if(!mine?.addFood)return false;mine.addFood(5);})]:[]),
                    ...own.map(p=>tile('../ui/toys/'+(p.kind==='cat'?'cat':'dog')+'.webp',p.name,S.prices.treat,()=>mine.treat(p.id)))];
            },
            barber(){
                const l=heroLook();if(!l)return null;
                // То, что уже на голове, отмечено и монет не берёт.
                const wear=(change,on)=>on?{label:'',selected:true,fn:()=>{}}:tile(null,'',S.prices.cut,()=>{sitDown(change);});
                return [...(l.base==='elina'?[]:S.cuts.map(h=>({...wear({hairStyle:h},l.hairStyle===h),...face('barber',0,h)}))),
                    ...S.dyes.map(c=>({...wear({hairColor:c},l.hairColor===c),...face('barber',1,c)}))];
            }
        };
        // Все игрушки: собранные яркие, остальные серые — видно, за чем вернуться завтра.
        function album(){
            const have=S.read().toys;css();
            const c=K.showCard(icon('shop-toys'),'Моя коллекция',S.toys.map(id=>({img:icon(id),label:names[id],owned:!!have[id],fn:()=>{}})),buy);
            [...c.querySelectorAll('.ui-tile')].forEach((b,i)=>b.classList.toggle('biz-new',!have[S.toys[i]]));
        }
        // Куда деть букет, видно по картинке: ваза с домиком — поставить дома сейчас. Крестик — потом, букет подождёт.
        function takeHome(id){
            if(!globalThis.furnitureShop?.pickGift)return;
            css();K.showCard(WalkGifts.picture(id),'Букет твой!',[{img:'../ui/toys/house.webp',label:'Поставить дома',fn:()=>{
                K.closeCard();document.getElementById('center')?.click();furnitureShop.pickGift(id);}}]);
        }
        // Герой садится в левое кресло и встаёт с новой причёской.
        function sitDown(change){
            const look={...heroLook(),...change},person=hero;
            if('hairStyle' in change)Object.assign(look,{hat:-1});
            const next=PersonLook.clean(look);
            const wear=()=>{PersonLook.save(next);person.haircut(next).catch(e=>console.warn('Причёска не загрузилась',e));joy('Какая причёска!');person.react?.('smile');};
            const at=plan.point(-work.x,work.z+.05),by=plan.point(-work.x+.75,work.z+.35),acts=globalThis.objectActs;
            if(!acts?.perform)return wear();
            let ready=false;const once=()=>{if(!ready){ready=true;wear();}};
            acts.perform('sit',{spot:{...at,y:base+seat-.08,yaw:o.r||0,pose:'sit'},approach:{...by,yaw:o.r||0},seconds:4,label:'Стрижётся',done:once});
            // Ушёл, не досидев, — причёска всё равно оплачена.
            after(14,once);
        }

        function main(){
            css();
            const mine=owned(style),spec=S.catalog[style],busy=chair&&!visitor?.waiting,paid=S.left()>0,list=[];
            // Причёску меняют герою, собранному в редакторе. Остальным вместо ножниц — зеркало: оно ведёт в редактор.
            if(style==='barber'&&!heroLook()){
                if(globalThis.walkHero?.model!=='girl'&&globalThis.openWardrobe)list.push({img:icon('hair-6'),label:'Моя внешность',fn:()=>{K.closeCard();openWardrobe();}});
            }else list.push({img:icon({candy:'berrycake',toys:'gift',pets:'feed-bone',florist:'bouquet-tulipRed',barber:'scissors'}[style]),label:'Купить',fn:buy});
            list.push({svg:HAND,label:'Помочь',locked:busy,earn:paid&&!busy?S.pay(mine):0,fn:()=>{K.closeCard();help();}});
            if(property())list.push({img:icon('shop-'+style),label:mine?'Моё заведение':'Купить заведение',owned:mine,price:mine?0:spec.price,coins:coins(),fn:()=>{
                if(mine)return;
                const run=()=>{
                    const r=property().act(style,'buy');if(!r.ok)return main();
                    K.closeCard();keeper.actor?.gesture?.('happy');joy('Теперь это моё заведение!');globalThis.Economy?.tick?.();
                };
                K.closeCard();
                if(globalThis.confirmItem)confirmItem({label:spec.name,image:icon('shop-'+style),detail:spec.detail,action:'Купить · ₵ '+spec.price,run});else run();
            }});
            K.showCard(icon('shop-'+style),S.styles[style].label,list,null);
        }
        const open=()=>{if(job||disposed)return;keeper.actor?.gesture?.('wave');main();};
        const sign=K.pinSign(THREE,inside,icon('shop-'+style),S.styles[style].label,open);
        S.desks.set(o.id,open);

        // ---------- звери зоомагазина ----------
        const zoo=style==='pets'?animals(THREE,{inside,plan,gltf,stage,mobile}):null;

        function update(dt,u,v){
            if(disposed)return;
            inRoom=Math.abs(u)<X&&Math.abs(v)<Z;seen+=dt;
            eye.set(u,1.5,v);
            for(const t of timers.slice())if((t.t-=dt)<=0){timers.splice(timers.indexOf(t),1);t.fn();}
            if(!visitor&&inRoom&&keeper.ready&&(nextIn-=dt)<=0&&Math.hypot(u,v-Z)>.9)enter();
            if(visitor?.waiting){
                if((visitor.left-=dt)<=0)serveSelf();
                // Одно окно за раз: продавец не берётся за работу, пока игрок выбирает.
                if(K.card&&visitor.left<8)visitor.left=8;
            }
            // Игрок отошёл от стола или нажал «Хватит» — заказ остаётся у посетителя.
            if(job){
                job.t+=dt;const acting=!!globalThis.objectActs?.acting;
                if(acting)job.started=true;
                else if(job.started||job.t>25||!inRoom)quit();
            }
            for(const p of people)p.update(dt,eye);
            if(bubble&&visitor?.actor){
                visitor.actor.joints.head.getWorldPosition(head);inside.worldToLocal(head);
                bubble.sprite.position.copy(head);bubble.sprite.position.y+=.52;
            }
            zoo?.update(dt);
            sign.position.set(keeper.x,(keeper.actor?.height||1.7)+.3,keeper.z);
            sign.visible=!!keeper.actor&&inRoom&&Math.hypot(u-keeper.x,v-keeper.z)<6.5&&!job&&!K.card&&!globalThis.objectActs?.acting;
        }
        function pick(caster,limit){
            const hit=K.pickBodies(THREE,people,caster,limit),pet=zoo?.pick(caster,hit?.distance??limit);
            if(pet)return pet;
            if(!hit)return;
            // Нажал на посетителя с заказом — сразу за работу.
            return {distance:hit.distance,crew:()=>{if(hit.who===visitor&&visitor.waiting&&!job)help();else open();}};
        }
        function dispose(){
            if(job)quit();
            disposed=true;K.closeCard();S.desks.delete(o.id);bubble?.dispose();
            for(const p of people)p.dispose();people.length=0;
            zoo?.dispose();wipe();stage.removeFromParent();sign.removeFromParent();
            if(live[style]===api)delete live[style];
        }
        const api={update,pick,dispose,open,help,buy,people,
            get job(){return job;},get visitor(){return visitor;},get state(){return {keeper:keeper.ready,visitor:!!visitor?.waiting,job:!!job,people:people.length,zoo:zoo?.count};}};
        return live[style]=api;
    }

    // Щенок в вольере, котёнок на когтеточке, птичка в клетке, рыбки в аквариуме.
    function animals(THREE,{inside,plan,gltf,stage,mobile}){
        const at=m=>plan.props.find(p=>p.model===m),pen=at('pen'),tree=at('cat_tree'),cage=at('bird_cage'),tank=at('aquarium');
        const all={},fishes=[],box=new THREE.Box3(),point=new THREE.Vector3();
        let gone=false,time=0;
        const places={
            puppy:{file:'puppy',h:.5,x:pen.x-.1,y:.025,z:pen.z+.1,ry:-Math.PI/2,clips:['Sit','Idle']},
            kitten:{file:'kitten',h:.36,x:tree.x+.25,y:.76,z:tree.z+.2,ry:Math.PI/2,clips:['Idle','Lick']},
            canary:{file:'canary',h:.2,x:cage.x,y:1.29,z:cage.z,ry:Math.PI/2,clips:['idle','hop'],tint:0xffd84a}
        };
        const drop=root=>root.traverse(m=>{
            if(!m.isMesh)return;m.geometry.dispose();m.skeleton?.dispose();
            for(const k of [m.material].flat()){for(const v of Object.values(k))if(v?.isTexture)v.dispose();k.dispose();}
        });
        for(const [id,p] of Object.entries(places))gltf?.load('models/shop-pets/'+p.file+'.glb',({scene,animations})=>{
            if(gone)return drop(scene);
            const root=new THREE.Group();root.add(scene);scene.updateMatrixWorld(true);
            box.setFromObject(scene,true);const s=p.h/(box.max.y-box.min.y);
            scene.scale.multiplyScalar(s);scene.position.y-=box.min.y*s;
            scene.traverse(m=>{if(m.isMesh){m.castShadow=!mobile;m.receiveShadow=true;m.frustumCulled=false;if(p.tint)for(const k of [m.material].flat())k.color.set(p.tint);}});
            root.position.set(p.x,p.y,p.z);root.rotation.y=p.ry;stage.add(root);
            const mixer=new THREE.AnimationMixer(scene),clips=p.clips.map(n=>animations.find(a=>a.name===n)).filter(Boolean).map(c=>mixer.clipAction(c));
            clips[0]?.play();
            const bubble=VenueCrewKit.bubble(THREE);inside.add(bubble.sprite);
            all[id]={root,mixer,clips,now:0,left:4,bubble,p};
        },undefined,()=>{});
        for(let i=0;i<4;i++){const f=BizRooms.thing(THREE,i%2?'fishBlue':'fishGold',.13+.03*(i%3));stage.add(f);fishes.push({f,a:i*1.7,s:.35+.1*i,y:.95+.085*i,r:.4+.05*i});}
        const tankBubble=VenueCrewKit.bubble(THREE);inside.add(tankBubble.sprite);
        const head=new THREE.Vector3();
        function swap(a,k){if(!a.clips[k]||a.now===k)return;a.clips[k].reset().play();a.clips[a.now].crossFadeTo(a.clips[k],.3);a.now=k;}
        function love(id){
            if(id==='fish')return tankBubble.show('❤️');
            const a=all[id];if(!a)return;a.bubble.show('❤️');swap(a,1);a.left=3;
        }
        function update(dt){
            time+=dt;
            for(const a of Object.values(all)){
                a.mixer.update(dt);if((a.left-=dt)<=0){swap(a,a.now?0:1);a.left=a.now?3+Math.random()*2:5+Math.random()*7;}
                a.bubble.update(dt,head.set(a.p.x,a.p.y+a.p.h,a.p.z));
            }
            for(const q of fishes){
                const t=time*q.s+q.a;q.f.position.set(tank.x+Math.sin(t)*(q.r+.1),q.y+.02*Math.sin(t*3),tank.z+Math.cos(t)*.11);
                q.f.rotation.y=Math.atan2(Math.cos(t)*q.r,-Math.sin(t)*.11)+.12*Math.sin(time*9+q.a);   // нос модели смотрит в +Z
            }
            tankBubble.update(dt,head.set(tank.x,1.45,tank.z+.2));
        }
        function pick(caster,limit){
            let best=null;
            for(const [id,a] of Object.entries(all)){
                box.setFromObject(a.root).expandByScalar(.06);
                if(!caster.ray.intersectBox(box,point))continue;
                const distance=point.distanceTo(caster.ray.origin);
                if(distance<(best?.distance??limit))best={distance,crew:()=>love(id)};
            }
            return best;
        }
        return {love,update,pick,get count(){return Object.keys(all).length;},
            dispose(){gone=true;for(const a of Object.values(all)){a.mixer.stopAllAction();a.root.removeFromParent();drop(a.root);a.bubble.sprite.removeFromParent();}tankBubble.sprite.removeFromParent();}};
    }

    const HAND='<svg viewBox="0 0 64 64"><path d="M20 34V16a4 4 0 0 1 8 0v14-19a4 4 0 0 1 8 0v19-16a4 4 0 0 1 8 0v18-11a4 4 0 0 1 8 0v19c0 12-7 19-17 19-9 0-13-4-17-11l-8-13c-2-4 3-8 7-4z" fill="#ffd9b0" stroke="#8a5a34" stroke-width="2.6" stroke-linejoin="round"/></svg>';
    // Что едят в кондитерской; порции и цены — как в пекарне, покупает общий orderMeal.
    if(typeof cityMeals!=='undefined'){
        cityMeals.candy=[{name:'Морковный торт',price:12,gain:26,img:'carrotcake'},{name:'Клубничный торт',price:14,gain:30,img:'berrycake'},
            {name:'Круассан',price:6,gain:12,img:'croissant'},{name:'Чай',price:4,gain:6,img:'teapot'}];
    }
    for(const style of Object.keys(S.styles))VenueCrew[style]=(THREE,opts)=>opts.plan.work&&typeof loadForestActor==='function'?shop(THREE,opts):null;
    return {live,meet(actor){hero=actor;},face,animalPic,names};
})();
globalThis.BizCrew=BizCrew;
