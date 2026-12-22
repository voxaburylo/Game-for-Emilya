'use strict';
// Редактор міста. Доступ за паролем або роллю, яку перевіряє сервер.
// Зміни зберігаються на пристрої, доки автор не збереже місто для всіх.
const cityServer=(()=>{
    const online=new URLSearchParams(location.search).get('online')!=='0';
    let client=null,channel=null;
    function get(){
        if(client||!online)return client;
        if(typeof Account!=='undefined'&&Account.client)client=Account.client;
        else if(typeof supabase!=='undefined'&&typeof ACCOUNT_URL!=='undefined')client=supabase.createClient(ACCOUNT_URL,ACCOUNT_KEY,{auth:{persistSession:false}});
        return client;
    }
    return {
        get online(){return !!get();},
        // at — какая версия города уже есть на устройстве: та же самая заново не скачивается.
        async load(at){
            const c=get();if(!c)return null;
            if(at){
                const {data,error}=await c.from('city_layout').select('updated_at').eq('id',1).maybeSingle();
                if(error)throw error;
                if(!data||data.updated_at===at)return data;
            }
            const {data,error}=await c.from('city_layout').select('data,updated_at').eq('id',1).maybeSingle();
            if(error)throw error;return data;
        },
        async check(code){
            const c=get();if(!c)return false;
            const {data,error}=await c.rpc('city_dev_check',{code});if(error)throw error;return data===true;
        },
        async save(code,layout){
            const c=get();if(!c)throw new Error('немає зв’язку із сервером');
            const {data,error}=await c.rpc('save_city_layout',{code,layout});
            if(error)throw new Error(/wrong code/.test(error.message)?'неправильний пароль':'сервер відхилив запит');
            try{channel?.send?.({type:'broadcast',event:'saved',payload:{}});}catch{/* місто вже збережено, решта побачить пізніше */}
            return data;
        },
        // A game account the owner marked as a builder (table city_devs): no password needed.
        async isDev(){
            const c=get();if(!c||typeof Account==='undefined'||!Account.signedIn)return false;
            const {data,error}=await c.rpc('city_dev_me');return !error&&data===true;
        },
        async change(code,next){
            const c=get();if(!c)throw new Error('немає зв’язку із сервером');
            const {error}=await c.rpc('change_city_secret',{old_code:code,new_code:next});
            if(error)throw new Error(/wrong code/.test(error.message)?'старий пароль не підходить':/short code/.test(error.message)?'новий пароль закороткий':
                /function|schema cache/.test(error.message)?'зміна пароля на сервері поки недоступна':'сервер відхилив запит');
        },
        watch(fn){
            const c=get();if(!c)return;
            // Хто зберіг місто, той каже «оновлено», а решта питає в сервера версію. Раніше кожен гравець
            // підписувався на зміни таблиці, і база заради цього читала всі записи всіх гравців.
            // Сигнал може надіслати будь-хто, тому питаємо не частіше разу на хвилину і врозкид.
            let asked=0,timer=null;
            const ask=()=>{
                if(timer)return;
                timer=setTimeout(()=>{timer=null;asked=Date.now();fn();},Math.max(asked+60000-Date.now(),0)+Math.random()*4000);
            };
            try{channel=c.channel('city-layout').on('broadcast',{event:'saved'},ask);channel.subscribe();}catch{}
            globalThis.Calm?.every(600000,()=>{if(!document.hidden)ask();});
        },
    };
})();

function createCityEditor(THREE,scene,{city,camera,canvas,ground,renderer,message,rayAt,terrain}){
    const P=cityPlan;
    const CACHE='riverside.city.v1',DRAFT='riverside.city.draft',FLAG='riverside.city.dev';
    const params=new URLSearchParams(location.search);
    let shared=null;   // {at, layout}: what everyone sees
    try{shared=JSON.parse(localStorage.getItem(CACHE)||'null');}catch{}
    // ---------- the shared town from the server ----------
    let active=false,dirty=false,base=null,loading=null,session=0;
    // Чернетка прив'язана до версії, яку редагували. Сповіщення не змінює її основу.
    function newer(at,previous){
        if(at==null||at===previous)return false;
        if(previous==null)return true;
        const time=v=>typeof v==='number'?v:Date.parse(v);
        const diff=time(at)-time(previous);
        // За невідомої версії краще запитати, ніж затерти зміни.
        if(diff!==0)return Number.isNaN(diff)||diff>0;
        // PostgreSQL зберігає мікросекунди, Date.parse — лише мілісекунди.
        const micros=v=>(String(v).match(/\.(\d+)/)?.[1]||'').padEnd(6,'0').slice(3,6);
        return micros(at)>micros(previous);
    }
    function useShared(row,announce){
        if(!row?.data||shared&&!newer(row.updated_at,shared.at))return;
        shared={at:row.updated_at,layout:row.data};
        try{localStorage.setItem(CACHE,JSON.stringify(shared));}catch{}
        if(active){
            if(announce)hint('Місто на сервері оновилося. Відкрий «⋯» і вибери «Завантажити із сервера».');
            return;
        }
        function show(){
            if(active||shared?.layout!==row.data)return;
            if(city.busy)setTimeout(show,1000);else city.setLayout(row.data);
        }
        show();
    }
    function refresh(){
        if(!cityServer.online)return Promise.resolve();
        if(loading)return loading;
        const before=shared;
        loading=cityServer.load(shared?.at).then(row=>{
            if(row)useShared(row,false);
            else if(shared&&shared===before&&!active){
                shared=null;try{localStorage.removeItem(CACHE);}catch{}
                city.setLayout(P.defaultLayout());
            }
        }).finally(()=>{loading=null;});
        return loading;
    }
    refresh().catch(()=>{});
    cityServer.watch(()=>cityServer.load(shared?.at).then(row=>useShared(row,true)).catch(()=>{}));

    // ---------- styles ----------
    const css=document.createElement('style');css.textContent=`
/* Запасна кнопка для сторінок без меню. */
body>#cdev-open{position:fixed;left:max(10px,env(safe-area-inset-left));bottom:calc(max(10px,env(safe-area-inset-bottom)) + 150px);z-index:6;
 border:0;border-radius:14px;min-width:46px;min-height:46px;background:#fbfaf3;color:#24302a;font:800 15px var(--ui-font,system-ui);box-shadow:0 3px 12px #0003;padding:0 12px}
#cdev-open[hidden]{display:none!important}
body.city-dev #cdev-open{display:none}
body.city-dev :is(#life-hud,#pad,#goals-toggle,#goals-panel,#hero-toggle,#hero-panel,#design,#district-chip,#city-act,#land-act,#net-badge,#wall-view,#roof-view,#center,#zoom-in,#zoom-out,#family-bar,#quest-toast,#harvest-pins,#life-menu,#hint){display:none!important}
#cdev{position:fixed;inset:0;pointer-events:none;display:grid;grid-template-columns:minmax(0,1fr);
 grid-template-rows:auto auto minmax(0,1fr) auto;justify-items:center;row-gap:6px;box-sizing:border-box;
 padding:max(8px,env(safe-area-inset-top)) max(8px,env(safe-area-inset-right)) 0 max(8px,env(safe-area-inset-left));z-index:8;font:600 14px var(--ui-font,system-ui);color:#22362b}
#cdev[hidden]{display:none}
#cdev .row{display:flex;gap:6px;align-items:center;flex-wrap:wrap}
#cdev button{pointer-events:auto;border:1px solid #cfd6c6;border-radius:12px;min-height:42px;padding:4px 11px;background:#fbfaf5;color:#22362b;font:700 14px var(--ui-font,system-ui);box-shadow:0 2px 8px #0002;cursor:pointer}
#cdev button[aria-pressed=true]{background:#276b70;color:#fff;border-color:#276b70}
#cdev button.go{background:#2f6f4f;color:#fff;border-color:#2f6f4f}
#cdev button.bad{background:#fff1ef;color:#a3352a;border-color:#efc4bd}
#cdev button:disabled{opacity:.45}
#cdev-top{grid-row:1;box-sizing:border-box;width:max-content;display:flex;gap:6px;align-items:center;
 background:#ffffffd9;border-radius:16px;padding:6px;box-shadow:0 3px 14px #0003;pointer-events:auto;max-width:100%;flex-wrap:wrap;justify-content:center}
#cdev-top b{padding:0 6px;font-size:15px;white-space:nowrap}
#cdev-top .dot{color:#c0392b}
#cdev-sel{grid-row:3;align-self:end;box-sizing:border-box;max-height:100%;overflow-y:auto;overscroll-behavior:contain;touch-action:pan-y;background:#ffffffeb;border-radius:16px;padding:8px;
 box-shadow:0 3px 14px #0003;pointer-events:auto;max-width:100%;display:flex;flex-direction:column;gap:6px;align-items:center}
#cdev-sel{width:max-content}#cdev-sel>*{flex:none;max-width:100%}#cdev-sel .row{justify-content:center}
#cdev-sel[hidden]{display:none}
@media (max-width:560px){
 #cdev-top{gap:4px;padding:4px}
 #cdev-top b,#cdev-top .long{display:none}
 #cdev button{min-height:40px;padding:3px 9px;font-size:13px}
 #cdev-sel{padding:6px;gap:4px}
 #cdev-sel .title{font-size:14px}
 #cdev-list button{min-width:66px;min-height:54px}
}
#cdev-sel .title{font-size:15px;font-weight:800}
#cdev-sel input{pointer-events:auto;font:700 15px var(--ui-font,system-ui);border:1px solid #cfd6c6;border-radius:10px;padding:8px;min-height:40px;width:150px}
#cdev-bar{grid-row:4;justify-self:stretch;min-width:0;padding:6px 0 max(8px,env(safe-area-inset-bottom));background:#ffffffeb;box-shadow:0 -3px 14px #0002;pointer-events:auto}
#cdev-tabs,#cdev-list{touch-action:pan-x;overscroll-behavior:contain}
#cdev-tabs{display:flex;gap:6px;margin-bottom:6px;overflow-x:auto}
#cdev-tabs button{min-height:36px;padding:2px 12px;white-space:nowrap;flex:0 0 auto}
#cdev-list{display:flex;gap:6px;overflow-x:auto;padding-bottom:2px}
#cdev-list button{flex:0 0 auto;display:flex;flex-direction:column;align-items:center;justify-content:center;min-width:74px;min-height:58px;padding:4px 8px;font-size:12px;line-height:1.15}
#cdev-list button span{font-size:22px;line-height:1.1}
#cdev-list button img{width:80px;height:60px;object-fit:cover;border-radius:8px;margin-bottom:3px;display:block}
@media (max-width:560px){#cdev-list button img{width:64px;height:48px}}
#cdev-hint{grid-row:2;box-sizing:border-box;pointer-events:none;background:#22362bde;color:#fff;border-radius:999px;padding:8px 14px;
 font-size:13px;max-width:min(640px,100%);text-align:center}
#cdev-hint:empty{display:none}
.cdev-dlg{border:0;border-radius:16px;padding:18px;width:min(380px,92vw);background:#fbfaf3;color:#22362b;font:600 15px var(--ui-font,system-ui)}
.cdev-dlg::backdrop{background:#14231bb0}
.cdev-dlg h2{margin:0 0 10px;font-size:19px}.cdev-dlg p{margin:0 0 12px;line-height:1.4;font-weight:500}
.cdev-dlg input{width:100%;box-sizing:border-box;font:700 17px var(--ui-font,system-ui);border:1px solid #cfd6c6;border-radius:12px;padding:10px;margin-bottom:12px}
.cdev-dlg .row{display:flex;gap:8px;flex-wrap:wrap;justify-content:flex-end}
.cdev-dlg button{border:1px solid #cfd6c6;border-radius:12px;min-height:44px;padding:4px 14px;background:#fff;font:700 15px var(--ui-font,system-ui);color:#22362b}
.cdev-dlg button.go{background:#2f6f4f;color:#fff;border-color:#2f6f4f}
.cdev-dlg button.bad{background:#fff1ef;color:#a3352a;border-color:#efc4bd}
.cdev-dlg .col{display:flex;flex-direction:column;gap:8px}.cdev-dlg .col button{text-align:left}
.cdev-dlg .err{color:#a3352a;min-height:1.2em;margin:-4px 0 8px;font-size:14px}`;
    document.head.append(css);

    // ---------- small dialogs (no browser alerts) ----------
    function dialog(html,setup){
        const d=document.createElement('dialog');d.className='cdev-dlg';d.innerHTML=html;document.body.append(d);
        d.addEventListener('close',()=>d.remove());
        setup?.(d);d.showModal();return d;
    }
    function askCode(title,then){
        const d=dialog(`<h2>${title}</h2><p>Введи пароль розробника.</p><form method="dialog"><input type="password" autocomplete="current-password" placeholder="Пароль"><div class="err"></div>
<div class="row"><button type="button" value="no">Скасувати</button><button class="go" value="ok">Увійти</button></div></form>`,d=>{
            const input=d.querySelector('input'),err=d.querySelector('.err');
            d.querySelector('[value=no]').onclick=()=>d.close();
            d.querySelector('form').onsubmit=async e=>{
                e.preventDefault();const code=input.value.trim();if(!code)return;
                err.textContent='Перевіряю…';
                try{
                    if(!await cityServer.check(code)){err.textContent='Пароль не підходить.';return;}
                }catch{err.textContent='Немає зв’язку із сервером. Перевір інтернет.';return;}
                try{sessionStorage.setItem('riverside.city.code',code);localStorage.setItem(FLAG,'1');}catch{}
                d.close();then(code);
            };
            setTimeout(()=>input.focus(),50);
        });
        return d;
    }
    const savedCode=()=>{try{return sessionStorage.getItem('riverside.city.code')||'';}catch{return '';}};

    // ---------- the 🛠 button ----------
    // Кнопка в меню не перекриває керування будинком.
    const menu=document.querySelector('#life-menu .life-card');
    const open=document.createElement('button');open.type='button';open.id='cdev-open';open.textContent=menu?'🛠 Будувати місто':'🛠';open.title='Режим розробника. Будувати місто';
    open.setAttribute('aria-label','Режим розробника');
    let flagged=false;try{flagged=localStorage.getItem(FLAG)==='1';}catch{}
    open.hidden=!(params.has('dev')||flagged);
    (menu||document.body).append(open);
    let builder=false;   // signed in with a builder account: 🛠 without a password
    cityServer.isDev().then(ok=>{if(ok){builder=true;open.hidden=false;}}).catch(()=>{});
    open.onclick=()=>{
        const lifeMenu=document.getElementById('life-menu');if(lifeMenu)lifeMenu.open=false;
        if(builder){enter();return;}
        if(!cityServer.online){enter();hint('Без інтернету можна будувати. Щоб зберегти місто для всіх, під’єднайся до мережі.');return;}
        if(savedCode())enter();else askCode('🛠 Режим розробника',()=>enter());
    };

    // ---------- the panel ----------
    const ui=document.createElement('div');ui.id='cdev';ui.hidden=true;
    ui.innerHTML=`<div id="cdev-top"><b>🛠 Місто</b><button type="button" data-a="undo" title="Скасувати (Ctrl+Z)">↶</button><button type="button" data-a="redo" title="Повторити">↷</button>
<button type="button" data-a="save" class="go">☁ Зберегти</button><button type="button" data-a="more" aria-label="Ще">⋯</button><button type="button" data-a="exit" aria-label="Вийти">✕<span class="long"> Вийти</span></button></div>
<div id="cdev-hint"></div><div id="cdev-sel" hidden></div>
<div id="cdev-bar"><div id="cdev-tabs"></div><div id="cdev-list"></div></div>`;
    document.body.append(ui);
    const hintBox=ui.querySelector('#cdev-hint'),selBox=ui.querySelector('#cdev-sel'),tabsBox=ui.querySelector('#cdev-tabs'),listBox=ui.querySelector('#cdev-list');
    const saveBtn=ui.querySelector('[data-a=save]');
    let hintTimer=0;
    function hint(t,sticky){hintBox.textContent=t||'';clearTimeout(hintTimer);if(t&&!sticky)hintTimer=setTimeout(()=>{hintBox.textContent='';},5000);}

    const S=P.styles;
    // Назви каталогу залежать від ключів моделей, а не від мови збереженого міста.
    const buildings={shop:'Магазин',cafe:'Кафе',bakery:'Пекарня',office:'Офіс',hospital:'Лікарня',
        police:'Поліція',fire:'Пожежна частина',school:'Школа',post:'Пошта',house:'Житловий будинок'};
    const signs={stop:'Стоп',giveway:'Дати дорогу',main:'Головна дорога',noentry:'В’їзд заборонено',
        speed20:'Обмеження 20',speed40:'Обмеження 40',crossing:'Пішохідний перехід',children:'Обережно, діти',
        parking:'Паркування',bus:'Зупинка автобуса',oneway:'Односторонній рух',noparking:'Стоянку заборонено'};
    const models={tenement:'Прибутковий будинок',narrow:'Вузький будинок',townhouse:'Міський будинок',
        guildhall:'Старовинна зала',tiled:'Будинок із черепицею',twin:'Два будинки з кафе',brick:'Цегляний будинок',
        mansion:'Особняк',stone:'Кам’яний будинок',pavilion:'Павільйон',townhall:'Ратуша з вежею',
        'corner-shop':'Будинок із магазином',row:'Три будинки в ряд',slim:'Вузький будинок із дверима',
        flowers:'Будинок із квітами',hotel:'Готель',red:'Червоний будинок',villa:'Вілла',museum:'Музей',
        bandstand:'Велика альтанка',gazebo:'Альтанка',rotunda:'Ротонда',gate:'Ворота з огорожею',
        gate2:'Ворота',footbridge:'Місток','asia-tall':'Високий азійський будинок','asia-shop':'Азійський будинок із крамницями',
        'asia-mid':'Азійський цегляний будинок','asia-low':'Азійська крамниця','asia-row':'Азійський будинок із балконом',
        graffiti:'Майстерня художників',street:'Макет вулиці',arcade:'Прибутковий будинок'};
    const defaultSign=k=>S[k]?.name?buildings[k]:'';
    const signText=o=>o.name===S[o.s||o.use]?.name?defaultSign(o.s||o.use):o.name||'';
    const catalog={
        'Вулиця':[['lamp','🏮','Ліхтар'],['bench','🪑','Лава'],['bin','🗑️','Смітник'],['planter','🌷','Вазон із квітами'],['table','☕','Столик кафе'],['crossing','🦓','Зебра'],['fountain','⛲','Фонтан'],['board','📋','Дошка оголошень'],
            ['locker','📦','Поштомат'],['busstop','🚏','Зупинка'],['kiosk','☕','Кіоск'],['container','🗑️','Сміттєвий контейнер'],['flagpole','🇺🇦','Прапор'],['chair','🪑','Пластиковий стілець'],['chalkboard','🪧','Дошка з меню'],['manhole','⚫','Люк'],['utilitybox','🔌','Електрощиток'],['utilitybox2','🔌','Широкий електрощиток']],
        'Будівлі':Object.keys(S).map(k=>['building:'+k,{shop:'🛒',cafe:'☕',bakery:'🥐',office:'🏢',hospital:'🏥',police:'🚓',fire:'🚒',school:'🏫',house:'🏠',post:'📦'}[k]||'🏠',buildings[k]]),
        'Готові будинки':[...P.models.values()].map(m=>['model:'+m.id,m.pack==='k'?'🗿':m.pack==='s'?'🛣️':m.pack==='a'?'🏮':m.pack===3?(m.id.startsWith('gate')?'🚧':m.id==='footbridge'?'🌉':'⛩️'):'🏛️',models[m.id]]),
        'Дороги':[['road:asphalt','🛣️','Дорога'],['road:lane','🛤️','Вузька дорога'],['road:dirt','🟫','Ґрунтова дорога'],['road:path','🚶','Тротуар'],['road:trail','👣','Стежка']],
        'Знаки':Object.keys(P.signKinds).map(k=>['sign:'+k,'🚸',signs[k]]),
        'Майдани':[['area:cobble','🧱','Бруківка'],['area:pavers','▦','Плитка'],['area:asphalt','⬛','Асфальт']],
        'Пензлі':[['brush:grass','🌱','Трава'],['brush:meadow','🌾','Лука'],['brush:flowers','🌼','Квіти'],['brush:fern','🌿','Папороть'],['brush:bush','🪴','Кущі'],
            ['brush:leafy','🌳','Дерева'],['brush:conifer','🌲','Ялини й сосни'],['brush:stone','🪨','Каміння'],['brush:boulder','⛰️','Валуни'],['brush:trail','👣','Стежка'],['brush:erase','🧽','Гумка']],
        // Рельєф: сама земля поза долиною дому (ділянки гравців не змінюються).
        'Рельєф':terrain?[['brush:up','⛰️','Гора'],['brush:down','🕳️','Яма'],['brush:flat','🟰','Вирівняти'],['brush:smooth','〰️','Згладити'],
            ['brush:river','🏞️','Річка'],['brush:dirt','🟫','Ґрунтова дорога'],['brush:asphalt','🛣️','Асфальт'],
            ['brush:leafy','🌳','Дерева'],['brush:conifer','🌲','Ялини й сосни'],['brush:stone','🪨','Каміння'],['brush:boulder','🗿','Валуни']]:[],
    };
    if(!terrain)delete catalog['Рельєф'];
    const sculptKinds=new Set(['up','down','flat','smooth','river']),roadBrush=new Set(['trail','dirt','asphalt']);
    const reliefSizes=[['Малий',3],['Середній',7],['Великий',14]],reliefPower=[['Слабко',.35],['Звичайно',.7],['Сильно',1.3]];
    const sculpting=()=>!!tool&&sculptKinds.has(tool.slice(6));
    const toolLabel=k=>{for(const list of Object.values(catalog)){const c=list.find(c=>c[0]===k);if(c)return c[2];}return '';};
    // What each brush grows: [kind, share].
    const brushes={grass:[['grass',.85],['meadow',.15]],meadow:[['meadow',.7],['grass',.3]],flowers:[['flowers',.6],['grass',.4]],fern:[['fern',.8],['grass',.2]],
        bush:[['bush',1]],leafy:[['oak',.55],['birch',.45]],conifer:[['pine',.5],['spruce',.5]],stone:[['stone',1]],boulder:[['boulder',1]]};
    const brushSizes=[['Малий',1.2],['Середній',2.8],['Великий',5.5]],brushDensity=[['Рідко',.35],['Звичайно',.7],['Густо',1.15]];
    let brushSize=1,brushDense=1;
    let tab='Вулиця';
    const names={coveredcar:'Машина під чохлом',...Object.fromEntries(Object.values(catalog).flat().map(([key,,label])=>[key,label]))};
    function paintCatalog(){
        tabsBox.innerHTML=Object.keys(catalog).map(t=>`<button type="button" data-tab="${t}" aria-pressed="${t===tab}">${t}</button>`).join('');
        listBox.innerHTML=catalog[tab].map(([k,e,n])=>`<button type="button" data-k="${k}" aria-pressed="${tool===k}">${thumbs.get(k)?`<img src="${thumbs.get(k)}" alt="">`:`<span>${e}</span>`}${n}</button>`).join('');
        for(const [k] of catalog[tab])if(canThumb(k)&&!thumbs.has(k))queueThumb(k);
    }
    // ---------- pictures of the real models on the buttons ----------
    // Each thing is drawn once, in a little scene of its own, into a picture (data URL).
    // Kept on the device, so they are drawn only the first time (bump v when the looks change).
    const THUMBS='riverside.city.thumbs.v2',thumbs=new Map(),thumbQueue=[];let thumbBusy=false;
    try{for(const [k,v] of Object.entries(JSON.parse(localStorage.getItem(THUMBS)||'{}')))thumbs.set(k,v);}catch{}
    function keepThumbs(){try{localStorage.setItem(THUMBS,JSON.stringify(Object.fromEntries([...thumbs].filter(([,v])=>v))));}catch{}}
    const canThumb=k=>!!renderer&&!!city.preview&&!k.startsWith('road:')&&!k.startsWith('area:')&&!k.startsWith('brush:')&&k!=='crossing';
    function queueThumb(k){if(!thumbQueue.includes(k)){thumbQueue.push(k);thumbs.set(k,null);}if(!thumbBusy)nextThumb();}
    let shot=null;
    function nextThumb(){
        const k=thumbQueue.shift();if(!k){thumbBusy=false;return;}
        thumbBusy=true;
        city.preview(k).then(obj=>{
            if(obj){try{thumbs.set(k,drawThumb(obj,k));if(!thumbQueue.length)keepThumbs();}catch(e){console.warn('thumb',k,e);}city.disposePreview?.(obj);}
            const b=listBox.querySelector(`[data-k="${CSS.escape(k)}"]`);
            if(b&&thumbs.get(k)){const span=b.querySelector('span');if(span){const img=new Image();img.src=thumbs.get(k);img.alt='';span.replaceWith(img);}}
            requestAnimationFrame(nextThumb);
        }).catch(()=>requestAnimationFrame(nextThumb));
    }
    function drawThumb(obj,k){
        if(!shot){
            const sc=new THREE.Scene();sc.background=new THREE.Color(0xe9efe6);
            sc.add(new THREE.HemisphereLight(0xffffff,0x8a8f80,1.6));const sun=new THREE.DirectionalLight(0xffffff,1.8);sun.position.set(4,8,6);sc.add(sun);
            const rt=new THREE.WebGLRenderTarget(160,120,{samples:4});rt.texture.colorSpace=THREE.SRGBColorSpace;
            const cv=document.createElement('canvas');cv.width=160;cv.height=120;
            shot={sc,rt,cam:new THREE.PerspectiveCamera(32,160/120,.05,500),cv,px:new Uint8Array(160*120*4)};
        }
        const {sc,rt,cam,cv,px}=shot;
        sc.add(obj);obj.updateMatrixWorld(true);
        const box=new THREE.Box3().setFromObject(obj),size=box.getSize(new THREE.Vector3()),c=box.getCenter(new THREE.Vector3());
        let r=Math.max(size.x,size.y*1.1,size.z)*.5||1;
        if(k.startsWith('sign:')){c.set(0,2.2,0);r=.62;}   // the plate, not the whole post
        const dist=r/Math.tan(16*Math.PI/180)*1.15;
        const dir=k.startsWith('sign:')?new THREE.Vector3(.15,.12,1).normalize():new THREE.Vector3(.75,.55,1).normalize();
        cam.position.copy(c).addScaledVector(dir,dist);cam.near=dist/50;cam.far=dist*4;cam.updateProjectionMatrix();cam.lookAt(c);
        const prev=renderer.getRenderTarget(),tone=renderer.toneMapping,sh=renderer.shadowMap.autoUpdate;
        renderer.shadowMap.autoUpdate=false;
        renderer.setRenderTarget(rt);renderer.clear();renderer.render(sc,cam);
        renderer.readRenderTargetPixels(rt,0,0,160,120,px);
        renderer.setRenderTarget(prev);renderer.shadowMap.autoUpdate=sh;renderer.toneMapping=tone;
        sc.remove(obj);
        const ctx=cv.getContext('2d'),img=ctx.createImageData(160,120);
        for(let y=0;y<120;y++)img.data.set(px.subarray((119-y)*640,(120-y)*640),y*640);
        ctx.putImageData(img,0,0);return cv.toDataURL('image/webp',.85);
    }
    tabsBox.onclick=e=>{const t=e.target.closest('[data-tab]')?.dataset.tab;if(t){tab=t;paintCatalog();}};
    listBox.onclick=e=>{const k=e.target.closest('[data-k]')?.dataset.k;if(!k)return;setTool(tool===k?null:k);};

    // ---------- state ----------
    let tool=null,selected=null,drag=null,road=null;   // road: {kind, pts, extend:id}
    const undo=[],redo=[];
    const layout=()=>P.layout;
    const find=id=>layout().items.find(o=>o.id===id);
    // Рослини, що вже росли на бруківці (так задумано в місті). Після правки зникають лише ті,
    // які щойно накрила нова дорога чи будинок. Скасування повертає їх зі знімка.
    let covered=null;
    const onPaving=()=>layout().plants.filter(p=>P.paved(p[1],p[2]));
    function snapshot(){covered=new Set(onPaving().map(String));undo.push(JSON.stringify(layout()));if(undo.length>80)undo.shift();redo.length=0;}
    let applyTimer=0,pending=false;
    function keepDraft(){
        try{localStorage.setItem(DRAFT,JSON.stringify({base,layout:layout()}));}catch{}
    }
    function commit(fast){
        dirty=true;paintTop();keepDraft();
        if(fast){pending=true;if(!applyTimer)applyTimer=setTimeout(()=>{applyTimer=0;if(pending){pending=false;city.setLayout(layout());paintSelection();}},60);return;}
        clearTimeout(applyTimer);applyTimer=0;pending=false;
        city.setLayout(layout());
        if(covered){
            const hidden=new Set(onPaving().filter(p=>!covered.has(String(p))));covered=null;
            if(hidden.size){layout().plants=layout().plants.filter(p=>!hidden.has(p));keepDraft();city.setLayout(layout());}
        }
        paintSelection();
    }
    function paintTop(){
        ui.querySelector('[data-a=undo]').disabled=!undo.length;ui.querySelector('[data-a=redo]').disabled=!redo.length;
        saveBtn.innerHTML=dirty?'☁ Зберегти<span class="long"> для всіх</span> <span class="dot">●</span>':'☁ Збережено';
    }

    // ---------- marks in the 3D scene: selection, road points ----------
    const marks=new THREE.Group();marks.name='city-dev-marks';marks.visible=false;scene.add(marks);
    const markMat=new THREE.LineBasicMaterial({color:0xffd23f,depthTest:false,transparent:true});
    const dotMat=new THREE.MeshBasicMaterial({color:0xffd23f,depthTest:false,transparent:true,opacity:.95});
    const dotEnd=new THREE.MeshBasicMaterial({color:0x2a9df4,depthTest:false,transparent:true,opacity:.95});
    const dotGeo=new THREE.CircleGeometry(.55,20).rotateX(-Math.PI/2);
    function clearMarks(){for(const c of [...marks.children]){marks.remove(c);if(c.geometry!==dotGeo)c.geometry.dispose();}}
    function loop(points,closed){
        const g=new THREE.BufferGeometry().setFromPoints(points.map(([x,z])=>new THREE.Vector3(x,city.surface(x,z)+.25,z)));
        const l=new(closed?THREE.LineLoop:THREE.Line)(g,markMat);l.renderOrder=20;marks.add(l);
    }
    function dot(x,z,end){const m=new THREE.Mesh(dotGeo,end?dotEnd:dotMat);m.position.set(x,city.surface(x,z)+.3,z);m.renderOrder=21;marks.add(m);}
    const radius={lamp:.8,bench:1.1,bin:.6,planter:1,table:1.1,crossing:3.3,fountain:3.6,board:1.6,sign:.6,locker:1.3,busstop:2,kiosk:1.6,container:.9,flagpole:.5,chair:.5,chalkboard:.5,manhole:.5,utilitybox:.5,utilitybox2:.7};
    // The blue handle in front of the selected thing: drag it round to turn the thing.
    function handleOf(o){
        if(!o||o.t==='road')return null;
        const reach=o.t==='building'||o.t==='area'||o.t==='model'?P.dims(o).d/2+2.6:(radius[o.t]||1)+1.3;
        const [dx,dz]=P.rot(0,reach,o.r);return {x:o.x+dx,z:o.z+dz,reach};
    }
    function paintSelection(){
        clearMarks();
        const o=selected&&find(selected);
        const h=handleOf(o);
        if(h){loop([[o.x,o.z],[h.x,h.z]]);dot(h.x,h.z,true);}
        if(o){
            if(o.t==='road'){const s=P.smoothLine(o.pts);loop(s.map(p=>[p.x,p.z]));o.pts.forEach(([x,z],i)=>dot(x,z,i===0||i===o.pts.length-1));}
            else if(o.t==='building'||o.t==='area'||o.t==='model'){
                const {w,d}=P.dims(o);
                const c=[[-1,-1],[1,-1],[1,1],[-1,1]].map(([a,b])=>{const [dx,dz]=P.rot(a*w/2,b*d/2,o.r);return [o.x+dx,o.z+dz];});loop(c,true);
                if(o.t!=='area'){const [dx,dz]=P.rot(0,d/2+1.6,o.r);const [ex,ez]=P.rot(0,d/2+.2,o.r);loop([[o.x+ex,o.z+ez],[o.x+dx,o.z+dz]]);}
            }else{
                const r=radius[o.t]||1,c=[];for(let k=0;k<24;k++)c.push([o.x+Math.cos(k/24*Math.PI*2)*r,o.z+Math.sin(k/24*Math.PI*2)*r]);loop(c,true);
                loop([[o.x,o.z],[o.x+Math.sin(o.r)*r*1.4,o.z+Math.cos(o.r)*r*1.4]]);
            }
        }
        if(road){
            if(road.pts.length>1){const s=P.smoothLine(road.pts);loop(s.map(p=>[p.x,p.z]));}
            road.pts.forEach(([x,z],i)=>dot(x,z,i===0));
        }
        paintPanel();
    }

    // ---------- the panel for the selected thing ----------
    const deg=r=>Math.round(((r*180/Math.PI)%360+360)%360);
    function paintPanel(){
        const o=selected&&find(selected);
        if(tool?.startsWith('brush:')){
            selBox.hidden=false;const b=tool.slice(6),label=toolLabel(tool),relief=sculpting();
            const sizes=relief?reliefSizes:brushSizes,dens=relief?reliefPower:brushDensity;
            selBox.innerHTML=`<div class="title">Пензель · ${label}</div>
${roadBrush.has(b)&&b!=='trail'?'':`<div class="row">${sizes.map(([n],i)=>`<button type="button" data-s="bsize:${i}" aria-pressed="${i===brushSize}">${n}</button>`).join('')}</div>`}
${b==='trail'||b==='erase'||b==='river'||roadBrush.has(b)?'':`<div class="row">${dens.map(([n],i)=>`<button type="button" data-s="bdense:${i}" aria-pressed="${i===brushDense}">${n}</button>`).join('')}</div>`}
<div class="row"><button type="button" data-s="bstop" class="go">✓ Готово</button></div>`;
            return;
        }
        if(road){
            selBox.hidden=false;
            selBox.innerHTML=`<div class="title">${names['road:'+road.kind]}: точок ${road.pts.length}</div>
<div class="row"><button type="button" data-s="road-back" ${road.pts.length?'':'disabled'}>↶ Прибрати точку</button><button type="button" data-s="road-cancel" class="bad">✕ Скасувати</button><button type="button" data-s="road-done" class="go" ${road.pts.length>1?'':'disabled'}>✓ Готово</button></div>`;
            return;
        }
        if(!o){selBox.hidden=true;selBox.innerHTML='';return;}
        selBox.hidden=false;
        const rotRow=`<button type="button" data-s="rot:-15">↺ 15°</button><button type="button" data-s="rot:15">↻ 15°</button><button type="button" data-s="rot:90">↻ 90°</button>`;
        const tail=`<button type="button" data-s="copy">📄 Копія</button><button type="button" data-s="del" class="bad">🗑 Видалити</button><button type="button" data-s="done">✓</button>`;
        if(o.t==='building'){
            selBox.innerHTML=`<div class="title">${buildings[o.s]}${signText(o)&&signText(o)!==buildings[o.s]?' «'+signText(o).replace(/[<>&"]/g,'')+'»':''} · ${o.w}×${o.d} м · ${o.h} м</div>
<div class="row"><input type="text" maxlength="24" placeholder="Назва на вивісці" value="${signText(o).replace(/[<>&"]/g,'')}"><button type="button" data-s="style">🔁 Вигляд</button><button type="button" data-s="wall">🎨 Стіни</button></div>
<div class="row"><button type="button" data-s="w:-1">Вужче</button><button type="button" data-s="w:1">Ширше</button><button type="button" data-s="d:-1">Мілкіше</button><button type="button" data-s="d:1">Глибше</button><button type="button" data-s="h:-1">Нижче</button><button type="button" data-s="h:1">Вище</button></div>
<div class="row">${rotRow}${tail}</div>`;
            const input=selBox.querySelector('input');
            input.onchange=()=>{snapshot();o.name=input.value.replace(/[<>]/g,'').slice(0,24);commit();};
        }else if(o.t==='area'){
            selBox.innerHTML=`<div class="title">${names['area:'+o.k]} · ${o.w}×${o.d} м</div>
<div class="row"><button type="button" data-s="w:-1">Вужче</button><button type="button" data-s="w:1">Ширше</button><button type="button" data-s="d:-1">Коротше</button><button type="button" data-s="d:1">Довше</button><button type="button" data-s="kind">🔁 Вигляд</button></div>
<div class="row">${rotRow}${tail}</div>`;
        }else if(o.t==='model'){
            const M=P.models.get(o.m);
            const use=o.use?buildings[o.use]:'немає кімнат';
            selBox.innerHTML=`<div class="title">${models[o.m]} · ${M.w.toFixed(0)}×${M.d.toFixed(0)} м</div><div style="font-weight:500;font-size:13px;text-align:center">Тягни за синє коло, щоб повернути будинок. Тягни за будинок, щоб пересунути.</div>
<div class="row"><button type="button" data-s="use">🚪 Усередині · ${use}</button>${o.use?`<input type="text" maxlength="24" placeholder="Назва" value="${signText(o).replace(/[<>&"]/g,'')}">`:''}</div><div class="row">${rotRow}${tail}</div>`;
            const input=selBox.querySelector('input');
            if(input)input.onchange=()=>{snapshot();o.name=input.value.replace(/[<>]/g,'').slice(0,24);commit();};
        }else if(o.t==='road'){
            selBox.innerHTML=`<div class="title">${names['road:'+o.k]} · точок ${o.pts.length}</div>
<div style="font-weight:500;font-size:13px;text-align:center">Тягни за жовті кола, щоб зігнути дорогу. Щоб пересунути її, тягни за саму дорогу.</div>
<div class="row"><button type="button" data-s="kind">🔁 Вигляд</button><button type="button" data-s="extend">➕ Продовжити</button><button type="button" data-s="del" class="bad">🗑 Видалити</button><button type="button" data-s="done">✓</button></div>`;
        }else{
            selBox.innerHTML=`<div class="title">${o.t==='sign'?'Знак «'+signs[o.k]+'»':names[o.t]} · ${deg(o.r)}°</div><div style="font-weight:500;font-size:13px">Потягни, щоб пересунути. Для повороту тягни за синє коло.</div><div class="row">${rotRow}${tail}</div>`;
        }
    }
    selBox.onclick=e=>{
        const a=e.target.closest('[data-s]')?.dataset.s;if(!a)return;
        if(a==='road-back'){road.pts.pop();paintSelection();return;}
        if(a==='road-cancel'){road=null;paintSelection();hint('');return;}
        if(a==='road-done'){finishRoad();return;}
        if(a.startsWith('bsize:')){brushSize=+a.slice(6);paintPanel();return;}
        if(a.startsWith('bdense:')){brushDense=+a.slice(7);paintPanel();return;}
        if(a==='bstop'){setTool(null);return;}
        const o=find(selected);if(!o)return;
        if(a==='done'){select(null);return;}
        if(a==='del'){snapshot();layout().items.splice(layout().items.indexOf(o),1);selected=null;commit();hint('Видалено. Щоб повернути, натисни ↶');return;}
        if(a==='copy'){
            snapshot();const c=JSON.parse(JSON.stringify(o));c.id=P.uid();
            if(c.t==='road')c.pts=c.pts.map(([x,z])=>[x+4,z+4]);
            else{const [dx,dz]=P.rot((P.dims(c).w||2)+1,0,c.r);c.x=+(c.x+dx).toFixed(2);c.z=+(c.z+dz).toFixed(2);}
            layout().items.push(c);commit();select(c.id);return;
        }
        if(a==='extend'){road={kind:o.k,pts:o.pts.map(p=>[...p]),extend:o.id};selected=null;setTool(null,true);paintSelection();hint('Торкайся землі, щоб продовжити дорогу від синьої точки. Потім натисни «✓ Готово».',true);return;}
        snapshot();
        const [k,v]=a.split(':');
        if(k==='rot')o.r=+(((o.r+(+v)*Math.PI/180)+Math.PI*4)%(Math.PI*2)).toFixed(4);
        else if(k==='w'||k==='d'){const lim=o.t==='building'?[4,40]:[1,120];o[k]=Math.max(lim[0],Math.min(lim[1],o[k]+(+v)));}
        else if(k==='h')o.h=Math.max(3,Math.min(30,+(o.h+(+v)*1.7).toFixed(1)));
        else if(k==='style'){const keys=Object.keys(S),i=keys.indexOf(o.s),n=keys[(i+1)%keys.length];if(!o.name||signText(o)===defaultSign(o.s))o.name=defaultSign(n);o.s=n;delete o.wall;}
        else if(k==='use'){const keys=['',...Object.keys(S)],n=keys[(keys.indexOf(o.use||'')+1)%keys.length];if(n){o.use=n;o.name=buildings[n];}else{delete o.use;delete o.name;}
            hint(n?'Тепер у будинок можна зайти. Посеред фасаду з’явиться кнопка «Увійти».':'У цей будинок зайти не можна.');}
        else if(k==='wall'){const i=P.walls.indexOf(o.wall||S[o.s].wall);o.wall=P.walls[(i+1)%P.walls.length];}
        else if(k==='kind'){
            const keys=Object.keys(o.t==='road'?P.roadKinds:P.areaKinds);o.k=keys[(keys.indexOf(o.k)+1)%keys.length];
        }
        commit();
    };

    // ---------- tools ----------
    function setTool(k,quiet){
        tool=k;if(k)select(null);
        if(k?.startsWith('brush:')){
            const b=k.slice(6);
            hint(b==='trail'?'Проведи пальцем по землі, щоб прокласти стежку. Щоб пересунути камеру, натисни ✋ праворуч.':
                b==='dirt'||b==='asphalt'?'Веди пальцем по землі — там буде дорога, земля під нею вирівняється. Щоб пересунути камеру, натисни ✋ праворуч.':
                b==='up'?'Веди пальцем або тримай на місці — земля підніметься горою. На ділянках гравців земля не змінюється.':
                b==='down'?'Веди пальцем або тримай на місці — земля опуститься. Нижче за річку вийде ставок.':
                b==='flat'?'Натисни там, якої висоти має бути земля, і веди — усе довкола стане такої ж висоти.':
                b==='smooth'?'Веди пальцем — гострі краї й горбики стануть м’якшими.':
                b==='river'?'Веди пальцем від річки чи ставка — земля опуститься нижче води, і там потече вода. Краще низиною.':
                b==='erase'?'Проведи пальцем, щоб стерти рослини й каміння. Щоб пересунути камеру, натисни ✋ праворуч.':
                'Проведи пальцем по землі. На дорогах і в будинках нічого не росте. Щоб пересунути камеру, натисни ✋ праворуч.',true);
            paintCatalog();paintSelection();return;
        }
        if(k?.startsWith('road:')){road={kind:k.slice(5),pts:[]};tool=null;hint('Позначай повороти дороги дотиком до землі. Потім натисни «✓ Готово».',true);}
        else if(k&&!quiet){const label=catalog[tab].find(c=>c[0]===k)?.[2]||'';hint(`Торкнися землі, щоб поставити предмет · ${label}. Можна ставити кілька поспіль. Щоб зупинитися, натисни кнопку ще раз.`,true);}
        else if(!quiet)hint('');
        paintCatalog();paintSelection();
    }
    function select(id){selected=id;if(id&&tool){tool=null;paintCatalog();hint('');}paintSelection();}
    const snap=v=>Math.round(v*4)/4;
    // Nearest road (any: the layout's, the home road, dirt roads): {x,z,tx,tz,gap,half}
    function nearestRoad(x,z,skip){
        let best=null;
        const consider=(s,half,kind)=>{
            for(let i=0;i<s.length-1;i++){
                const a=s[i],b=s[i+1],dx=b.x-a.x,dz=b.z-a.z,l2=dx*dx+dz*dz||1,t=Math.max(0,Math.min(1,((x-a.x)*dx+(z-a.z)*dz)/l2));
                const px=a.x+dx*t,pz=a.z+dz*t,d=Math.hypot(x-px,z-pz);
                if(!best||d-half<best.gap){const l=Math.sqrt(l2);best={x:px,z:pz,tx:dx/l,tz:dz/l,gap:d-half,d,half,kind};}
            }
        };
        for(const r of P.live.roads)if(r.item.id!==skip)consider(r.samples,r.half,r.kind);
        for(const r of P.roads)consider(r.kind==='asphalt'?r.samples.filter(p=>p.x<=P.street.x0+.5):r.samples,r.half,r.kind);
        return best;
    }
    function place(k,pt){
        snapshot();
        let x=snap(pt.x),z=snap(pt.z),r=0,o;
        const near=nearestRoad(x,z);
        const face=()=>near?Math.atan2(near.x-x,near.z-z):0;
        if(k.startsWith('building:')||k.startsWith('model:')){
            if(k.startsWith('model:'))o={t:'model',m:k.slice(6),x,z,r:0};
            else{const s=k.slice(9),st=S[s];o={t:'building',s,name:defaultSign(s),x,z,r:0,w:st.w,d:st.d,h:st.h};}
            const D=P.dims(o);o.d=D.d;
            if(near&&near.gap<14){
                o.r=face();const need=near.half+o.d/2+2.5;
                if(near.d<need&&near.d>.01){const ux=(x-near.x)/near.d,uz=(z-near.z)/near.d;o.x=snap(near.x+ux*need);o.z=snap(near.z+uz*need);o.r=Math.atan2(-ux,-uz);}
            }
            if(o.t==='model')delete o.d;
        }else if(k.startsWith('area:')){
            const kind=k.slice(5),size={cobble:[14,12],pavers:[10,3],asphalt:[12,8]}[kind];
            o={t:'area',k:kind,x,z,r:0,w:size[0],d:size[1]};
            if(near&&near.gap<10)o.r=Math.atan2(-near.tz,near.tx);
        }else if(k.startsWith('sign:')){
            o={t:'sign',k:k.slice(5),x,z,r:0};
            // On the verge, facing the cars that come towards it.
            if(near&&near.gap<6&&near.d>.01){
                const ux=(x-near.x)/near.d,uz=(z-near.z)/near.d;
                if(near.gap<.5){o.x=snap(near.x+ux*(near.half+.5));o.z=snap(near.z+uz*(near.half+.5));}
                // Right-hand traffic: on the right of the road the cars come along −t.
                const right=(ux*near.tz-uz*near.tx)>0;o.r=right?Math.atan2(-near.tx,-near.tz):Math.atan2(near.tx,near.tz);
            }
        }else if(k==='crossing'){
            if(!near||near.gap>2||!['asphalt','lane'].includes(near.kind)){hint('Торкнися асфальтованої дороги, щоб додати перехід.');undo.pop();return;}
            o={t:'crossing',x:snap(near.x),z:snap(near.z),r:Math.atan2(near.tx,near.tz)+Math.PI/2};
        }else{
            o={t:k,x,z,r:0};
            // Never on the asphalt: step onto the verge next to it, facing the road.
            if(near&&!['fountain'].includes(k)){
                const clear=k==='lamp'?.6:k==='board'?1.4:.9;
                if(near.gap<clear&&near.d>.01){const ux=(x-near.x)/near.d,uz=(z-near.z)/near.d,need=near.half+clear;o.x=snap(near.x+ux*need);o.z=snap(near.z+uz*need);hint('Предмет на узбіччі.');}
                else if(near.gap<.01&&near.d<=.01){undo.pop();hint('Це середина дороги. Постав поруч.');return;}
                if(near.gap<8)o.r=Math.atan2(near.x-o.x,near.z-o.z);
            }
        }
        o.id=P.uid();o.r=+(+o.r).toFixed(4);
        layout().items.push(o);commit();
        selected=o.id;paintSelection();
    }
    // A road point: sticks to the end of another road or onto its middle line (a junction).
    function roadPoint(pt,skip){
        let x=pt.x,z=pt.z;
        let end=null,endD=3;
        for(const r of P.live.roads){if(r.item.id===skip)continue;for(const p of [r.item.pts[0],r.item.pts[r.item.pts.length-1]]){const d=Math.hypot(p[0]-x,p[1]-z);if(d<endD){endD=d;end=p;}}}
        const base=P.samples.filter(p=>p.x<=P.street.x0+.5);
        for(const p of [base[0],base[base.length-1]]){const d=Math.hypot(p.x-x,p.z-z);if(d<endD){endD=d;end=[p.x,p.z];}}
        if(end)return [+end[0].toFixed(2),+end[1].toFixed(2)];
        const n=nearestRoad(x,z,skip);
        if(n&&n.d<n.half+.8)return [+n.x.toFixed(2),+n.z.toFixed(2)];
        return [snap(x),snap(z)];
    }
    function finishRoad(){
        if(!road||road.pts.length<2)return;
        snapshot();
        if(road.extend&&find(road.extend))find(road.extend).pts=road.pts;
        else layout().items.push({id:P.uid(),t:'road',k:road.kind,pts:road.pts});
        const id=road.extend||layout().items[layout().items.length-1].id;
        road=null;hint('Дорога готова.');commit();select(id);
    }

    // ---------- picking ----------
    function pickAt(e,pt){
        const ray=rayAt(e);
        const hit=ray&&city.pickRay(ray);if(hit)return hit;
        if(!pt)return null;
        const items=layout().items;let best=null,bestD=Infinity;
        for(const o of items){
            if(o.t==='road'||o.t==='area'||o.t==='building'||o.t==='model')continue;
            const d=Math.hypot(o.x-pt.x,o.z-pt.z);if(d<(radius[o.t]||1)&&d<bestD){bestD=d;best=o.id;}
        }
        if(best)return best;
        for(const o of items)if((o.t==='building'||o.t==='model')&&P.rectGap(o,P.dims(o).w,P.dims(o).d,pt.x,pt.z)<.3)return o.id;
        for(const r of P.live.roads)if(P.lineGap(r.samples,pt.x,pt.z)<r.half+.3)return r.item.id;
        let area=null;for(const o of items)if(o.t==='area'&&P.rectGap(o,o.w,o.d,pt.x,pt.z)<.01)area=o.id;
        return area;
    }

    // ---------- brushes: paint nature, rub it out, draw a trail ----------
    const K=P.plantKinds,layerOf=k=>['grass','meadow','flowers','fern'].includes(k)?'herb':K[k].src==='rock'?'rock':k==='bush'?'bush':'tree';
    const reach={herb:0,bush:.9,tree:1.6,rock:0};
    let stroke=null;
    function plantGrid(){
        const g=new Map();
        for(const p of layout().plants){const key=Math.floor(p[1]/2)+','+Math.floor(p[2]/2);if(!g.has(key))g.set(key,[]);g.get(key).push(p);}
        return g;
    }
    function crowded(g,kind,x,z){
        const L=layerOf(kind),space=K[kind].space,n=Math.ceil(space/2);
        const cx=Math.floor(x/2),cz=Math.floor(z/2);
        for(let i=-n;i<=n;i++)for(let j=-n;j<=n;j++)for(const p of g.get((cx+i)+','+(cz+j))||[]){
            const d=Math.hypot(p[1]-x,p[2]-z),other=layerOf(p[0]);
            if(other===L&&d<(L==='herb'&&p[0]!==kind?.22:Math.max(space,K[p[0]].space)*.85))return true;
            if(L!=='herb'&&other!=='herb'&&d<1.2)return true;   // a tree never grows out of a rock
        }
        return false;
    }
    function freeSpot(kind,x,z){
        if(typeof riverLevel!=='undefined'&&ground(x,z)<riverLevel+.2)return false;
        const r=kind==='boulder'?1.4:reach[layerOf(kind)];
        if(P.paved(x,z))return false;
        if(r)for(let k=0;k<6;k++){const a=k*Math.PI/3;if(P.paved(x+Math.cos(a)*r,z+Math.sin(a)*r))return false;}
        return true;
    }
    function dab(pt){
        const b=tool.slice(6),R=brushSizes[brushSize][1];
        stroke.last={x:pt.x,z:pt.z};
        if(sculptKinds.has(b)){sculpt(pt);return;}
        if(b==='erase'){
            const before=layout().plants.length;
            layout().plants=layout().plants.filter(p=>Math.hypot(p[1]-pt.x,p[2]-pt.z)>R);
            if(layout().plants.length!==before){stroke.changed=true;stroke.grid=plantGrid();commit(true);}
            return;
        }
        const mix=brushes[b],dense=brushDensity[brushDense][1];
        const space=mix.reduce((s,[k,w])=>s+K[k].space*w,0);
        const tries=Math.max(1,Math.round(Math.PI*R*R/(space*space)*dense*1.3));
        let added=0;
        for(let t=0;t<tries;t++){
            let roll=Math.random(),kind=mix[0][0];for(const [k,w] of mix){if(roll<w){kind=k;break;}roll-=w;}
            const a=Math.random()*Math.PI*2,d=R*Math.sqrt(Math.random());
            const x=Math.round((pt.x+Math.cos(a)*d)*10)/10,z=Math.round((pt.z+Math.sin(a)*d)*10)/10;
            if(Math.random()>dense&&dense<1)continue;
            if(!freeSpot(kind,x,z)||crowded(stroke.grid,kind,x,z))continue;
            const p=[kind,x,z];layout().plants.push(p);added++;
            const key=Math.floor(x/2)+','+Math.floor(z/2);if(!stroke.grid.has(key))stroke.grid.set(key,[]);stroke.grid.get(key).push(p);
        }
        if(added){stroke.changed=true;commit(true);}
        if(layout().plants.length>=40000)hint('Уже є 40 000 рослин. Щоб додати нові, зітри зайві гумкою.');
    }
    // ---------- relief: raise, lower, flatten, smooth, river beds, road beds ----------
    // Add/remove/flatten/smooth as in TerraBrush (github.com/spimort/TerraBrush, MIT, sculpt_tool.cpp):
    // a soft round brush, smoothing = blend towards the average of the four neighbours.
    function brushRadius(){
        const b=tool?.slice(6);
        if(b==='river')return [3,5.5,9][brushSize];
        return sculpting()?reliefSizes[brushSize][1]:brushSizes[brushSize][1];
    }
    const waterLevel=()=>typeof riverLevel!=='undefined'?riverLevel:4.38;
    function grow(box,x0,z0,x1,z1){
        if(!box)return {x0,z0,x1,z1};
        box.x0=Math.min(box.x0,x0);box.z0=Math.min(box.z0,z0);box.x1=Math.max(box.x1,x1);box.z1=Math.max(box.z1,z1);return box;
    }
    // Roads, squares, houses and players' house pads stay where they are; the ground right
    // next to them changes less, so no cliff opens at their edge.
    const builtAt=(x,z)=>P.paved(x,z)||typeof estatePadAt==='function'&&!!estatePadAt(x,z,1);
    function keepOut(x,z){
        if(builtAt(x,z))return 1;
        for(const [r,w] of [[1.5,.7],[3,.35]])for(let k=0;k<8;k++){const a=k*Math.PI/4;if(builtAt(x+Math.cos(a)*r,z+Math.sin(a)*r))return w;}
        return 0;
    }
    // changes: [[x,z,Δmetres]] on terrain vertices (x+.5, z+.5).
    function shift(changes,box){
        let moved=false;
        for(let [x,z,d] of changes){
            if(Math.abs(d)<.005)continue;
            d*=1-keepOut(x,z);if(Math.abs(d)<.005)continue;
            const k=P.reliefKey(x,z);
            if(P.relief.size>=150000&&!P.relief.has(k))continue;
            P.setRelief(k,(P.relief.get(k)||0)+d);moved=true;
        }
        if(moved)terrain.reshape(box,false);
        if(P.relief.size>=150000)hint('Рельєфу вже дуже багато, більше не вміститься. Вирівнюй і згладжуй те, що є.');
        return moved;
    }
    function sculpt(pt){
        const b=tool.slice(6),R=brushRadius(),power=reliefPower[brushDense][1],H=terrain.height,water=waterLevel();
        const changes=[];
        for(let z=Math.floor(pt.z-R)+.5;z<=pt.z+R;z++)for(let x=Math.floor(pt.x-R)+.5;x<=pt.x+R;x++){
            const d=Math.hypot(x-pt.x,z-pt.z);if(d>R||terrain.home(x,z))continue;
            const f=(1-(d/R)**2)**2,cur=H(x,z);let next=cur;
            if(b==='up')next=cur+.4*power*f;
            else if(b==='down')next=cur-.4*power*f;
            else if(b==='flat')next=cur+(stroke.start-cur)*Math.min(1,.45*power*f+.05);
            else if(b==='smooth'){const avg=(H(x-1,z)+H(x+1,z)+H(x,z-1)+H(x,z+1)+cur)/5;next=cur+(avg-cur)*Math.min(1,power*f);}
            else if(b==='river'){
                // A bed below the water with gentle banks up to the old ground.
                const bed=water-1.3+Math.max(0,d-R*.45)*.9;
                if(bed<cur)next=cur+(bed-cur)*.6;
            }
            changes.push([x,z,next-cur]);
        }
        stroke.at=performance.now();
        const box={x0:pt.x-R-1,z0:pt.z-R-1,x1:pt.x+R+1,z1:pt.z+R+1};
        if(shift(changes,box)){stroke.changed=true;stroke.box=grow(stroke.box,box.x0,box.z0,box.x1,box.z1);}
    }
    // Holding the finger still keeps raising (or lowering…) the ground.
    function holdBrush(){
        if(!stroke||stroke.trail||!sculpting())return;
        if(stroke.last&&performance.now()-stroke.at>120){sculpt(stroke.last);paintStroke();}
        requestAnimationFrame(holdBrush);
    }
    // The ground under a new road: level across, a smooth climb along, never under the water.
    function roadBed(line,half){
        const H=terrain.height,water=waterLevel();
        let ys=line.map(p=>Math.max(H(p.x,p.z),water+.6));
        for(let pass=0;pass<4;pass++)ys=ys.map((y,i)=>{let s=0,n=0;for(let j=Math.max(0,i-3);j<=Math.min(ys.length-1,i+3);j++){s+=ys[j];n++;}return s/n;});
        const reach=half+3.5;let box=null;
        for(const p of line)box=grow(box,p.x-reach-1,p.z-reach-1,p.x+reach+1,p.z+reach+1);
        const changes=[];
        for(let z=Math.floor(box.z0)+.5;z<=box.z1;z++)for(let x=Math.floor(box.x0)+.5;x<=box.x1;x++){
            if(terrain.home(x,z))continue;
            let best=Infinity,target=0;
            for(let i=0;i<line.length-1;i++){
                const a=line[i],c=line[i+1],dx=c.x-a.x,dz=c.z-a.z,l2=dx*dx+dz*dz||1;
                const t=Math.max(0,Math.min(1,((x-a.x)*dx+(z-a.z)*dz)/l2)),d=Math.hypot(x-a.x-dx*t,z-a.z-dz*t);
                if(d<best){best=d;target=ys[i]+(ys[i+1]-ys[i])*t;}
            }
            if(line.length===1){best=Math.hypot(x-line[0].x,z-line[0].z);target=ys[0];}
            if(best>reach)continue;
            const t=Math.max(0,Math.min(1,(best-half-.8)/(reach-half-.8))),w=1-t*t*(3-2*t),cur=H(x,z);
            changes.push([x,z,(target-cur)*w]);
        }
        if(shift(changes,box)){P.storeRelief();terrain.reshape(box,true);}
    }
    function brushRing(x,z,r){const c=[];for(let k=0;k<=28;k++)c.push([x+Math.cos(k/28*Math.PI*2)*r,z+Math.sin(k/28*Math.PI*2)*r]);return c;}
    function paintStroke(){
        clearMarks();if(!stroke)return;
        if(stroke.trail){if(stroke.trail.length>1)loop(stroke.trail);}
        else if(stroke.last)loop(brushRing(stroke.last.x,stroke.last.z,brushRadius()),true);
    }
    function brushDown(pt){
        snapshot();
        stroke={grid:plantGrid(),changed:false,last:null};
        const b=tool.slice(6);
        if(roadBrush.has(b)){stroke.kind=b;stroke.trail=[roadPoint(pt)];paintStroke();return;}
        if(sculptKinds.has(b)){stroke.start=terrain.height(pt.x,pt.z);stroke.at=0;requestAnimationFrame(holdBrush);}
        dab(pt);paintStroke();
    }
    function brushMove(pt){
        if(stroke.trail){
            const l=stroke.trail[stroke.trail.length-1];
            if(Math.hypot(pt.x-l[0],pt.z-l[1])>=2&&stroke.trail.length<200){stroke.trail.push([+pt.x.toFixed(2),+pt.z.toFixed(2)]);paintStroke();}
            return;
        }
        if(!stroke.last||Math.hypot(pt.x-stroke.last.x,pt.z-stroke.last.z)>brushRadius()*(sculpting()?.25:.4)){dab(pt);paintStroke();}
    }
    function brushUp(pt){
        const s=stroke;stroke=null;
        if(s.trail){
            if(pt){const l=s.trail[s.trail.length-1];if(Math.hypot(pt.x-l[0],pt.z-l[1])>.8)s.trail.push([+pt.x.toFixed(2),+pt.z.toFixed(2)]);}
            if(s.trail.length>=2){
                s.trail[s.trail.length-1]=roadPoint({x:s.trail[s.trail.length-1][0],z:s.trail[s.trail.length-1][1]});
                const kind=s.kind||'trail';
                if(kind!=='trail'){const line=P.smoothLine(s.trail);roadBed(line,P.roadKinds[kind].half);}
                layout().items.push({id:P.uid(),t:'road',k:kind,pts:s.trail});
                hint(kind==='trail'?'Стежка готова. Проведи пальцем ще раз, щоб додати іншу.':'Дорога готова. Проведи пальцем ще раз, щоб додати іншу.');commit();
            }else{undo.pop();clearMarks();hint('Щоб прокласти дорогу, веди пальцем по землі, не відриваючи його.');}
            paintSelection();return;
        }
        if(s.start!==undefined){
            if(s.changed){P.storeRelief();terrain.reshape(s.box,true);commit();}else{undo.pop();hint('Тут землю змінювати не можна: тут дорога, будинок або ділянка гравця.');clearMarks();}
            return;
        }
        if(!s.changed){undo.pop();hint(tool==='brush:erase'?'Тут нічого стирати. Гумка прибирає лише те, що додали пензлем.':'Тут нічого не виросло. Спробуй на вільній землі подалі від доріг, площ, будинків і води.');}
        commit();
    }

    // ---------- pointer (called from walk.js) ----------
    function down(e,pt){
        if(!active)return false;
        if(tool?.startsWith('brush:')){if(!pt)return false;brushDown(pt);return true;}
        const o=selected&&find(selected);
        if(!o||!pt||tool||road)return false;
        const h=handleOf(o);
        if(h&&Math.hypot(h.x-pt.x,h.z-pt.z)<1.3){snapshot();drag={id:o.id,turn:true};return true;}
        if(o.t==='road'){
            const i=o.pts.findIndex(([x,z])=>Math.hypot(x-pt.x,z-pt.z)<1.4);
            if(i>=0){snapshot();drag={id:o.id,point:i};return true;}
        }
        if(pickAt(e,pt)===o.id){
            snapshot();
            drag={id:o.id,from:{x:pt.x,z:pt.z},orig:o.t==='road'?o.pts.map(p=>[...p]):{x:o.x,z:o.z}};
            return true;
        }
        return false;
    }
    function move(e,pt){
        if(stroke){if(pt)brushMove(pt);return;}
        if(!drag||!pt)return;
        const o=find(drag.id);if(!o)return;
        if(drag.turn){const a=Math.atan2(pt.x-o.x,pt.z-o.z),step=Math.PI/36;o.r=+((Math.round(a/step)*step+Math.PI*2)%(Math.PI*2)).toFixed(4);}
        else if(drag.point!==undefined){o.pts[drag.point]=roadPoint(pt,o.id);}
        else{
            const dx=pt.x-drag.from.x,dz=pt.z-drag.from.z;
            if(o.t==='road')o.pts=drag.orig.map(([x,z])=>[+(x+dx).toFixed(2),+(z+dz).toFixed(2)]);
            else{o.x=snap(drag.orig.x+dx);o.z=snap(drag.orig.z+dz);}
        }
        commit(true);
    }
    function up(e,pt,tap){
        if(!active)return;
        if(stroke){brushUp(pt);return;}
        if(drag){
            const o=find(drag.id);
            // Dropped where it was: not a change.
            if(o&&undo[undo.length-1]===JSON.stringify(layout()))undo.pop();
            drag=null;commit();return;
        }
        if(!tap||!pt)return;
        if(road){road.pts.push(roadPoint(pt,road.extend));paintSelection();if(road.pts.length===2)hint('Додавай точки для поворотів. Наприкінці натисни «✓ Готово».',true);return;}
        if(tool){place(tool,pt);return;}
        select(pickAt(e,pt));
    }

    // ---------- top buttons ----------
    ui.querySelector('#cdev-top').onclick=e=>{
        const a=e.target.closest('[data-a]')?.dataset.a;if(!a)return;
        if(a==='undo'||a==='redo'){
            const from=a==='undo'?undo:redo,to=a==='undo'?redo:undo;if(!from.length)return;covered=null;
            to.push(JSON.stringify(layout()));P.setLayout(JSON.parse(from.pop()));
            if(selected&&!find(selected))selected=null;commit();return;
        }
        if(a==='save')save();
        if(a==='more')more();
        if(a==='exit')leave();
    };
    async function save(after){
        if(!dirty||saveBtn.disabled)return;
        if(!cityServer.online){hint('Щоб зберегти місто для всіх, потрібен інтернет.');return;}
        const editing=session;
        const go=async code=>{
            saveBtn.disabled=true;saveBtn.textContent='☁ Зберігаю…';
            try{
                await refresh();
                if(!active||session!==editing)return;
                if(newer(shared?.at,base)){
                    chooseVersion(useDraft=>{
                        if(useDraft){
                            base=shared.at;keepDraft();
                            hint('Перевір чернетку й натисни «Зберегти», щоб замінити місто на сервері.');
                        }else start(null);
                    });
                    return;
                }
                const sent=JSON.stringify(layout()),data=JSON.parse(sent);
                const at=await cityServer.save(code,data);
                useShared({updated_at:at,data},false);
                if(!active||session!==editing)return;
                base=at;
                if(sent!==JSON.stringify(layout())){keepDraft();return;}
                try{localStorage.removeItem(DRAFT);}catch{}
                dirty=false;hint('Місто збережено! Тепер його бачать усі гравці.');after?.();
            }catch(err){
                if(!active||session!==editing)return;
                if(/пароль/.test(err.message)){try{sessionStorage.removeItem('riverside.city.code');}catch{}askCode('Пароль не підходить',c=>go(c));}
                else hint('Не вдалося зберегти місто. Перевір з’єднання та спробуй ще раз.');
            }finally{saveBtn.disabled=false;paintTop();}
        };
        const code=savedCode();if(code||builder)go(code);else askCode('☁ Зберегти для всіх',go);
    }
    function more(){
        dialog(`<h2>Ще</h2><div class="col">
<button type="button" data-m="server">⬇ Завантажити із сервера</button>
<button type="button" data-m="default">↩ Повернути початкове місто</button>
<button type="button" data-m="password">🔑 Змінити пароль</button>
<button type="button" data-m="empty" class="bad">🧹 Очистити місто й почати спочатку</button>
<button type="button" data-m="close">Закрити</button></div>
<p style="margin:12px 0 0;font-size:13px">Зміниться лише чернетка. Інші гравці побачать зміни після натискання «Зберегти для всіх». Для скасування натисни ↶.</p>`,d=>{
            d.onclick=e=>{
                const m=e.target.closest('[data-m]')?.dataset.m;if(!m)return;d.close();if(m==='close')return;
                if(m==='password'){changePassword();return;}
                snapshot();covered=null;selected=null;
                if(m==='server'){base=shared?.at??null;P.setLayout(shared?.layout||P.defaultLayout());}
                if(m==='default')P.setLayout(P.defaultLayout());
                if(m==='empty'){P.setLayout({v:1,items:[]});hint('Місто порожнє. Залишилися дорога від дому й міст. Можна будувати!');}
                commit();if(m==='server'){dirty=false;try{localStorage.removeItem(DRAFT);}catch{}paintTop();}
            };
        });
    }

    function changePassword(){
        dialog(`<h2>🔑 Змінити пароль</h2><p>Новий пароль має містити щонайменше 6 знаків. Він одразу замінить старий на всіх пристроях.</p><form method="dialog">
<input type="password" name="old" autocomplete="current-password" placeholder="Старий пароль"><input type="password" name="new" autocomplete="new-password" placeholder="Новий пароль">
<input type="password" name="again" autocomplete="new-password" placeholder="Повтори новий пароль"><div class="err"></div>
<div class="row"><button type="button" value="no">Скасувати</button><button class="go" value="ok">Змінити</button></div></form>`,d=>{
            const f=d.querySelector('form'),err=d.querySelector('.err');
            f.old.value=savedCode();
            d.querySelector('[value=no]').onclick=()=>d.close();
            f.onsubmit=async e=>{
                e.preventDefault();
                const old=f.old.value.trim(),next=f.new.value.trim();
                if(!old){err.textContent='Введи старий пароль.';return;}
                if(next.length<6){err.textContent='Новий пароль закороткий. Потрібно щонайменше 6 знаків.';return;}
                if(next!==f.again.value.trim()){err.textContent='Нові паролі не збігаються.';return;}
                err.textContent='Змінюю…';
                try{await cityServer.change(old,next);}catch(x){err.textContent='Не вдалося змінити пароль. '+x.message+'.';return;}
                try{sessionStorage.setItem('riverside.city.code',next);}catch{}
                d.close();hint('Пароль змінено. Запам’ятай новий!');
            };
            setTimeout(()=>f.new.focus(),50);
        });
    }

    // ---------- entering and leaving ----------
    function chooseVersion(proceed){
        dialog(`<h2>Яке місто відкрити?</h2>
<p>На сервері є новіша версія міста. Чернетка з цього пристрою не містить останніх змін.</p>
<div class="col"><button type="button" data-version="server" class="go">Відкрити місто із сервера</button>
<button type="button" data-version="draft">Відкрити мою чернетку</button>
<button type="button" data-version="cancel">Скасувати</button></div>
<p>Інші гравці побачать зміни лише після збереження для всіх.</p>`,d=>{
            d.onclick=e=>{
                const choice=e.target.closest('[data-version]')?.dataset.version;
                if(!choice)return;
                d.close();
                if(choice!=='cancel')proceed(choice==='draft');
            };
        });
    }
    let opening=false;
    async function enter(){
        if(active||opening)return;
        let draft=null;try{draft=JSON.parse(localStorage.getItem(DRAFT)||'null');}catch{}
        if(draft?.layout&&cityServer.online){
            opening=true;
            try{await refresh();}catch{/* Звіримо з кешем і повторимо перевірку перед записом. */}
            finally{opening=false;}
        }
        if(draft?.layout&&newer(shared?.at,draft.base)){
            chooseVersion(useDraft=>start(useDraft?draft:null));
        }else start(draft);
    }
    function start(draft){
        if(document.body.classList.contains('home-picking'))document.querySelector('#home-pick .hp-later')?.click();
        session++;active=true;city.showAll=true;document.body.classList.add('city-dev');ui.hidden=false;marks.visible=true;
        base=shared?.at??draft?.base??null;
        dirty=!!draft?.layout;
        tool=selected=road=drag=stroke=null;clearMarks();
        if(dirty){
            city.setLayout(draft.layout);
            hint('Відкрито твою незбережену чернетку.');
        }else{
            if(shared)city.setLayout(shared.layout);
            hint('Торкнися предмета, щоб вибрати його. Нові предмети внизу. Повертай і наближай двома пальцями.');
        }
        undo.length=redo.length=0;paintCatalog();paintTop();paintSelection();
    }
    function close(){
        clearTimeout(applyTimer);applyTimer=0;pending=false;
        active=false;city.showAll=false;document.body.classList.remove('city-dev');ui.hidden=true;marks.visible=false;
        tool=null;selected=null;road=null;drag=null;clearMarks();selBox.hidden=true;
        city.setLayout(shared?.layout||P.defaultLayout());
    }
    function leave(){
        if(!dirty){close();return;}
        dialog(`<h2>Вийти з редактора?</h2><p>Інші гравці ще не бачать змін. Чернетка залишиться на цьому пристрої. Ти зможеш повернутися до неї.</p>
<div class="col"><button type="button" data-l="save" class="go">☁ Зберегти для всіх і вийти</button><button type="button" data-l="leave">Вийти й залишити чернетку</button><button type="button" data-l="stay">Залишитися</button></div>`,d=>{
            d.onclick=e=>{const l=e.target.closest('[data-l]')?.dataset.l;if(!l)return;d.close();if(l==='save')save(close);if(l==='leave')close();};
        });
    }
    window.addEventListener('keydown',e=>{
        if(!active||e.target.closest?.('input,textarea,select,dialog'))return;
        if((e.ctrlKey||e.metaKey)&&e.code==='KeyZ'){e.preventDefault();ui.querySelector(e.shiftKey?'[data-a=redo]':'[data-a=undo]').click();}
        else if(e.code==='Delete'||e.code==='Backspace'){if(selected)selBox.querySelector('[data-s=del]')?.click();}
        else if(e.code==='KeyR'&&selected)selBox.querySelector(e.shiftKey?'[data-s="rot:-15"]':'[data-s="rot:15"]')?.click();
        else if(e.code==='Escape'){if(road)road=null;setTool(null);select(null);}
        else if(e.code==='Enter'&&road)finishRoad();
    });
    return {down,move,up,get active(){return active;},
        focus:()=>({x:64,z:2}),
        // for checks
        enter,close,get selected(){return selected;},set selected(v){select(v);},place:(k,x,z)=>place(k,{x,z}),get tool(){return tool;}};
}
