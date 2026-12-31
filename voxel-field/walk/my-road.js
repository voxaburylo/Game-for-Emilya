// «Моя дорога»: главная цель игры шестью картинками вверху окна «Задачи».
// Дом → питомец → машина → своё дело → друг → парк для всего города.
// Картинка загорается, когда дело сделано, и больше не гаснет. Касание ведёт туда, где это делают.
// Наград монетами здесь нет: дорога показывает, куда играть дальше, а не ускоряет заработок.
const roadSteps=[
    {id:'house',name:'Свой дом',pic:'../ui/toys/house.webp'},
    {id:'pet',name:'Питомец',pic:'../ui/toys/cat.webp'},
    {id:'car',name:'Своя машина',pic:'icons/cars/hatchback.webp'},
    {id:'biz',name:'Своё дело',pic:'../ui/toys/market.webp'},
    {id:'friend',name:'Друг',pic:'icons/pics/handshake.webp'},
    {id:'park',name:'Парк для города',pic:'icons/pics/tree.webp'}
];

// Счёт дороги без экрана: facts() отдаёт, что уже есть у игрока, store хранит зажжённые картинки.
//   facts: {cells, walls, pets, petPrice, cars, carPrice, coins, shops, sold, sellNeed, shopPrice, friends, park}
//   friends — null, если друзей сейчас нельзя завести (игра без аккаунта); park — null, пока стройки города нет.
function createRoad({facts,store}){
    let lit=null;
    try{const d=store.load();if(Array.isArray(d))lit=d.filter(id=>roadSteps.some(s=>s.id===id));}catch{}
    const fresh=!lit;   // первая встреча с дорогой: прежние дела зажигаем без праздника
    lit??=[];
    const part=(have,need)=>need>0?Math.max(0,Math.min(1,have/need)):0;
    function look(id,f){
        switch(id){
        case 'house':return {done:f.cells>=4&&f.walls>=4,part:(part(f.cells,4)+part(f.walls,4))/2};
        case 'pet':return {done:f.pets>0,part:part(f.coins,f.petPrice)};
        case 'car':return {done:f.cars>0,part:part(f.coins,f.carPrice)};
        case 'biz':{
            // Сначала продажи из корзинки, потом монеты на участок и лавку.
            const lock=f.shops<1&&f.sold<f.sellNeed?{sold:f.sold,need:f.sellNeed}:null;
            return {done:f.shops>0,lock,part:lock?part(lock.sold,lock.need):part(f.coins,f.shopPrice)};
        }
        case 'friend':return {done:f.friends>0,off:f.friends===null,part:0};
        case 'park':return {done:!!f.park?.done,hidden:!f.park,part:part(f.park?.part||0,1)};
        }
    }
    function view(){
        const f=facts();let next=false;
        return roadSteps.map(s=>{
            const o=look(s.id,f),done=o.done||lit.includes(s.id);
            const now=!done&&!o.off&&!o.hidden&&!next;if(now)next=true;
            return {...s,...o,done,hidden:!!o.hidden&&!done,lock:done?null:o.lock||null,part:done?1:o.part,next:now};
        }).filter(s=>!s.hidden);
    }
    // Зажечь новые картинки; возвращает только что зажжённые.
    function check(){
        const now=view().filter(s=>s.done&&!lit.includes(s.id));
        if(now.length){lit.push(...now.map(s=>s.id));store.save(lit);}
        return now;
    }
    return {view,check,fresh,get lit(){return lit.slice();}};
}

if(typeof window!=='undefined'&&typeof document!=='undefined'){
    const storage='riverside.walk.road.v1';
    const store={load:()=>JSON.parse(localStorage.getItem(storage)||'null'),
        save:d=>{try{localStorage.setItem(storage,JSON.stringify(d));}catch{}}};
    const byId=id=>document.getElementById(id);
    const dreamPrice=id=>globalThis.Economy?.dreams.find(d=>d.id===id)?.price||0;
    function facts(){
        const earth=globalThis.walkEarth,s=globalThis.Economy?.assets()||{},ladder=globalThis.BizLadder,park=globalThis.CityBuild,H=globalThis.Homestead;
        let cells=0;for(const c of earth?.landscape?.values()||[])if(c?.type==='foundation'&&!H?.foreign?.(c.x,c.z))cells++;
        let walls=0;for(const w of earth?.walls?.values()||[])if(!H?.foreignWall?.(w))walls++;
        // Касание «машины» открывает полку «Транспорт», поэтому и цена — самой дешёвой машины оттуда.
        const cars=(globalThis.carShop?.list()||[]).map(c=>c.price);
        const team=!!ladder?.view().find(v=>v.id==='city')?.done;   // своё дело в городе тоже считается
        return {cells,walls,pets:s.pets||0,petPrice:dreamPrice('pet'),
            cars:s.cars||0,carPrice:cars.length?Math.min(...cars):dreamPrice('car'),coins:s.coins||0,
            shops:(s.shops||0)+(team?1:0),sold:ladder?.sold||0,sellNeed:!ladder||ladder.can('stall')?0:ladder.need('stall'),shopPrice:dreamPrice('shop'),
            friends:byId('friends-open')?(globalThis.walkFriendIds?.()?.size||0):null,
            park:park?.roadProgress?{done:!!park.roadDone?.(),part:+park.roadProgress()||0}:null};
    }
    const css=document.createElement('style');css.textContent=`
#my-road{position:relative;margin:4px 0 10px}
#my-road>svg{position:absolute;inset:0;width:100%;height:100%;pointer-events:none}
#my-road ol{position:relative;list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(3,1fr);gap:8px 4px;justify-items:center}
#my-road button{position:relative;width:76px;height:76px;padding:5px;border:0;border-radius:50%;cursor:pointer;
 background:conic-gradient(var(--ui-gold,#e8a92e) var(--part,0%),#ddd6c4 0)}
#my-road button>span{display:grid;place-items:center;width:100%;height:100%;border-radius:50%;background:#f7f4ee;overflow:hidden}
#my-road button>span img{width:80%;height:80%;object-fit:contain;filter:grayscale(1);opacity:.45}
#my-road .next button>span img{filter:none;opacity:1}
#my-road .next button{animation:road-glow 1.5s ease-in-out infinite alternate}
#my-road .done button{background:var(--ui-primary,#2f7a52)}
#my-road .done button>span{background:#fff3c9}
#my-road .done button>span img{filter:none;opacity:1}
#my-road button>i{position:absolute;right:-2px;top:-2px;width:26px;height:26px;border-radius:50%;background:var(--ui-primary,#2f7a52);color:#fff;font:800 16px/26px system-ui;text-align:center}
#my-road button>small{position:absolute;left:50%;bottom:-5px;transform:translateX(-50%);display:flex;align-items:center;gap:2px;white-space:nowrap;
 padding:1px 7px 1px 4px;border-radius:10px;background:#fff;box-shadow:0 1px 4px #0004;color:#24302a;font:800 12px system-ui}
#my-road button>small img{width:16px;height:16px}
/* Телефон боком: дорога в один ряд, чтобы задание под ней осталось на экране. */
@media(max-height:480px){#my-road>svg{display:none}#my-road ol{grid-template-columns:repeat(6,1fr);gap:4px}#my-road li{grid-area:auto!important}#my-road button{width:50px;height:50px;padding:4px}
 #my-road button>i{width:18px;height:18px;font-size:12px;line-height:18px}}
@keyframes road-glow{from{box-shadow:0 0 0 2px #e8a92e66}to{box-shadow:0 0 0 7px #e8a92e44}}
@media(prefers-reduced-motion:reduce){#my-road .next button{animation:none;box-shadow:0 0 0 5px #e8a92e55}}`;
    let road=null,box=null,list=null,openHelp=null,drawn='';
    function go(s){
        if(s.id==='house'){openHelp?.(facts().cells>=4?'walls':'foundations');return;}
        byId('goals-close')?.click();
        if(s.id==='pet'){byId('menu-phone')?.click();document.querySelector('#sale-phone [data-page=paw]')?.click();}
        else if(s.id==='car'){
            openHelp?.('transport');
            // На полке сначала велосипеды и трактор — подвинуть сразу к машинам.
            requestAnimationFrame(()=>document.querySelector('[data-shop^=offroad-]')?.scrollIntoView({inline:'center',block:'nearest'}));
        }
        else if(s.id==='biz')globalThis.BizLadder?.open();
        else if(s.id==='friend'){if(byId('friends-open'))byId('friends-open').click();else walkNotice('🤝 Друзья появятся, когда войдёшь под своим ником','');}
        else if(s.id==='park')globalThis.CityBuild?.open?.();
    }
    function draw(){
        if(!box)return;
        const steps=road.view(),key=JSON.stringify(steps);
        if(key===drawn)return;
        drawn=key;
        // Точки дороги кончаются у последней картинки: без стройки города шестой ещё нет.
        box.querySelector('path').setAttribute('d','M50 50H250C310 50 310 150 250 150H'+(steps.length>5?50:150));
        // Второй ряд идёт справа налево — так дорога не прерывается.
        const col=i=>i<3?i+1:6-i;
        list.replaceChildren(...steps.map((s,i)=>{
            const li=document.createElement('li'),b=document.createElement('button'),face=document.createElement('span'),img=document.createElement('img');
            li.className=s.done?'done':s.next?'next':'';li.style.gridArea=(i<3?1:2)+'/'+col(i);
            b.type='button';b.dataset.road=s.id;b.style.setProperty('--part',Math.round(s.part*100)+'%');
            b.title=s.name;b.setAttribute('aria-label',s.name+(s.done?' — есть':''));
            img.alt='';img.src=s.pic;face.append(img);b.append(face);
            if(s.done){const ok=document.createElement('i');ok.textContent='✓';b.append(ok);}
            else if(s.lock){
                // Сколько вещей уже продано из скольких.
                const n=document.createElement('small'),bag=document.createElement('img');bag.alt='';bag.src='../ui/toys/bag.webp';
                n.append(bag,s.lock.sold+'/'+s.lock.need);b.append(n);
            }
            b.onclick=()=>go(s);li.append(b);return li;
        }));
    }
    function mount({after,open}){
        if(box)return box;
        openHelp=open;road=createRoad({facts,store});
        document.head.append(css);
        box=document.createElement('section');box.id='my-road';box.setAttribute('aria-label','Моя дорога');
        box.innerHTML='<svg viewBox="0 0 300 200" preserveAspectRatio="none" aria-hidden="true"><path fill="none" stroke="#d9c99a" stroke-width="9" stroke-dasharray="2 14" stroke-linecap="round"/></svg>';
        list=document.createElement('ol');box.append(list);after.after(box);
        // Первые секунды мир и аккаунт ещё догружаются: старые дела зажигаем молча.
        const quietUntil=Date.now()+(road.fresh?15000:0);
        const tick=()=>{
            const now=road.check();
            if(now.length&&Date.now()>quietUntil)walkNotice('🌟 Моя дорога: '+now.at(-1).name,'',4200);
            if(!byId('goals-panel')?.hidden)draw();
        };
        byId('goals-toggle')?.addEventListener('click',draw);
        draw();setInterval(tick,1000);
        return box;
    }
    globalThis.MyRoad={mount,go,view:()=>road?.view()||[]};
}
if(typeof module!=='undefined')module.exports={roadSteps,createRoad};
