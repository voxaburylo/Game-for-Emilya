'use strict';

// Меню режима стройки: одна панель снизу с двумя большими разделами.
//   «Стройка» — только сам дом: комната, фундамент, стены, двери, окна, пол, обои, кафель, лестницы, участок.
//   «Мебель»  — вещи по комнатам: гостиная, спальня, кухня, ванная, прихожая, свет, декор, питомцы.
// Под разделом — ряд картинок-категорий, ещё ниже — карточки предметов с ценой.
// Панель сама ничего не строит: она нажимает старые кнопки каталога (earth.js, decor.js)
// и зовёт мебель через globalThis.furnitureShop (furniture.js). Старые страницы #landscape-menu
// остаются «открытыми» для логики стройки, но не видны. Старой полки мебели больше нет (A4):
// #furn-shelf — только невидимый флажок «выбираем мебель».
// «⌄» сворачивает панель: режим стройки и камера остаются, внизу полоска «Каталог / Отменить…».
(()=>{
    const menu=document.querySelector('#landscape-menu');if(!menu)return;
    const $=s=>document.querySelector(s);
    const page=k=>menu.querySelector(`[data-page="${k}"]`);
    const reduced=matchMedia('(prefers-reduced-motion: reduce)');

    // ---------- что в каком разделе ----------
    const T='furniture/thumbs/',D='decor/thumb-',I='icons/';   // I — снимки фотостудии значков (tools/icon-studio)
    const wallTiles=['interior_tiles','square_tiles','terrazzo_tiles'];
    // Снимки фотостудии (tools/icon-studio): у каждой фактуры пола и стены свой снимок с рельефом,
    // как в игре, и светлота lum — по ней образцы внутри группы идут от светлого к тёмному (B6).
    let icons={};
    fetch(I+'index.json').then(r=>r.ok?r.json():{}).then(j=>{icons=j||{};if(shown)renderItems();}).catch(()=>{});
    const shotOf=b=>{const d=b?.dataset||{};
        return (d.tool&&icons.floors?.[d.tool])||(d.decorWall&&icons.wallpaper?.[d.decorWall])||null;};
    const swatches=list=>list.map(i=>{const s=shotOf(i.btn);return s?{...i,img:s.file,lum:s.lum}:i;})
        .sort((a,b)=>(b.lum??-1)-(a.lum??-1));
    // Группа образцов с картинкой: в заголовке — средний по светлоте образец этой группы.
    const swatchGroup=(name,items)=>{const l=swatches(items);return l.length?[{group:name,img:l[l.length>>1].img},...l]:[];};
    const furn=(...cats)=>()=>(globalThis.furnitureShop?.catalog||[]).filter(c=>cats.includes(c.cat));
    const BUILD=[
        {k:'room',name:'Комната',img:I+'rooms/room.webp',icon:'room',items:()=>roomPath(pageItems('rooms'))},
        {k:'foundation',name:'Фундамент',img:I+'foundations/stone.webp',items:()=>pageItems('foundations')},
        {k:'walls',name:'Стены',img:I+'walls/brick.webp',items:()=>pageItems('walls')},
        {k:'doors',name:'Двери',img:I+'furniture/door_oak_panel.webp',items:()=>openings('Двери')},
        {k:'windows',name:'Окна',img:I+'furniture/win_shutters_green.webp',items:()=>openings('Окна')},
        {k:'roof',name:'Крыша',img:I+'roof-shapes/hip.webp',items:()=>roofItems()},
        {k:'floor',name:'Пол',img:I+'floors/floor-herringbone_parquet.webp',items:()=>[
            ...swatchGroup('Ламинат',pageItems('laminate')),...swatchGroup('Паркет',pageItems('fl-wood')),...swatchGroup('Мрамор',pageItems('marble')),
            ...swatchGroup('Ковёр',pageItems('fl-soft')),...group('Краска',decorFloorPaint())]},
        {k:'wallpaper',name:'Обои',img:I+'wallpaper/wp-flowers.webp',items:()=>[
            ...swatchGroup('Краска',pageItems('wp-paint')),...swatchGroup('Обои',pageItems('wp-paper')),
            ...swatchGroup('Дерево, кирпич',pageItems('wp-solid').filter(i=>!wallTiles.includes(i.btn?.dataset.decorWall)))]},
        {k:'tiles',name:'Кафель',img:I+'wallpaper/interior_tiles.webp',items:()=>[
            ...swatchGroup('На стены',pageItems('wp-solid').filter(i=>wallTiles.includes(i.btn?.dataset.decorWall))),
            ...swatchGroup('На пол',pageItems('fl-tile'))]},
        {k:'stairs',name:'Лестницы',img:I+'furniture/stair_wood.webp',items:()=>[...group('Ступени',furnItems(furn('Лестницы')())),...group('Перила',furnItems(furn('Перила')()))]},
        {k:'yard',name:'Участок',img:I+'sitework/yard.webp',items:()=>[...pageItems('sitework'),...furnItems(furn('Парковка')())]},
        {k:'garage',name:'Гараж',img:I+'rooms/garage.webp',items:()=>[...pageItems('rooms').filter(i=>i.btn?.dataset.tool==='garage'),
            ...group('Ворота',globalThis.carGarage?.gateItems?.()||[])]},
        {k:'demolish',name:'Снос',img:I+'sitework/removeWall.webp',items:()=>demolishItems()},
    ];
    // Мебель по комнатам. Где лежит вещь (rooms), её вид (type) и порядок (order) записаны
    // в furniture/catalog.json — тот же список читает и старая полка мебели (furniture.js).
    const inRoom=r=>()=>globalThis.furnitureShop?.inSection?.(r)||[];
    const byType=list=>{
        const shop=globalThis.furnitureShop,types=shop?.types||[],groups=new Map();
        for(const it of list){const t=shop?.typeOf?.(it)||'';if(!groups.has(t))groups.set(t,[]);groups.get(t).push(it);}
        const rank=t=>{const i=types.findIndex(x=>x.k===t);return i<0?99:i;};
        const title=t=>types.find(x=>x.k===t)?.name||t;
        // C2: в группе сначала то, на что хватает монет, потом от дешёвых к дорогим (menu-order.js);
        // у группы картинка-значок — снимок первой вещи. Пустые группы не показываются.
        return [...groups].sort((a,b)=>rank(a[0])-rank(b[0])).flatMap(([t,l])=>picGroup(title(t),sorted(l)));
    };
    const coinsNow=()=>globalThis.walkEarth?.family?.coins;
    const sorted=list=>typeof menuOrder==='function'?menuOrder(list,it=>globalThis.furnitureShop?.priceOf?.(it.id),coinsNow()):list;
    const picGroup=(name,list)=>{const l=furnItems(list);return l.length?[{group:name,img:l[0].img},...l]:[];};
    let chosenRoom=null;
    function roomCards(){
        const shop=globalThis.furnitureShop;
        if(!shop?.roomSets)return [];
        const photo=set=>I+'sets/'+set.id+'.webp';
        const select=set=>{
            chosenRoom=set;
            scrollMemo.delete('furn:sets');
            renderItems(set?1:-1);
            itemsEl.scrollLeft=0;
        };
        if(!chosenRoom)return shop.roomSets.filter(set=>set.parts.every(([id])=>shop.catalog.some(c=>c.id===id))).map(set=>({
            id:'set:'+set.id,label:set.name,img:photo(set),price:'₵ '+shop.setPrice(set),step:'−10%',run:()=>select(set)
        }));
        const set=chosenRoom;
        function offer(id,label,img,price){
            return {id:'offer:'+(id||set.id),label,img,price:'₵ '+price,run(){
                const active=()=>shown&&tab==='furn'&&cat.furn==='sets'&&chosenRoom===set;
                const run=()=>shop.buySet(set.id,id,active);
                confirmItem({label,image:img,action:'Купити · ₵ '+price,
                    detail:id?'Знайдемо вільне місце':set.parts.length+' 🪑 · −10%',run});
            }};
        }
        return [{id:'back:sets',label:'Усі набори',img:I+'rooms/room.webp',step:'←',run:()=>select(null)},
            offer(null,'Разом −10%',photo(set),shop.setPrice(set)),
            ...set.parts.map(([id])=>offer(id,shop.catalog.find(c=>c.id===id).name,I+'furniture/'+id+'.webp',shop.priceOf(id)))];
    }
    const FURN=[
        {k:'sets',name:'Набори',img:I+'sets/kids.webp',items:roomCards},
        {k:'living',name:'Гостиная',img:I+'interiors/living.webp',items:()=>byType(inRoom('Гостиная')())},
        {k:'bedroom',name:'Спальня',img:I+'interiors/bedroom.webp',items:()=>byType(inRoom('Спальня')())},
        {k:'kitchen',name:'Кухня',img:I+'interiors/kitchen.webp',items:()=>byType(inRoom('Кухня')())},
        {k:'bath',name:'Ванная',img:I+'interiors/bath.webp',fallback:T+'bath_toilet.jpg',items:()=>byType(inRoom('Ванная')())},
        {k:'hall',name:'Прихожая',img:I+'interiors/hall.webp',fallback:T+'hall_coat_stand.jpg',items:()=>byType(inRoom('Прихожая')())},
        {k:'light',name:'Свет',img:I+'furniture/Chandelier_01.webp',items:()=>furnItems(sorted(inRoom('Свет')()))},
        {k:'decor',name:'Декор',img:I+'furniture/fancy_picture_frame_01.webp',items:()=>[...picGroup('Картины, часы',sorted(inRoom('Декор')())),...picGroup('Шторы',sorted(furn('Шторы')()))]},
        {k:'garage',name:'Гараж',img:I+'interiors/garage.webp',items:()=>byType(inRoom('Гараж')())},
        {k:'pets',name:'Питомцы',img:I+'furniture/pet_bed.webp',items:()=>[...picGroup('Кошка, собака',sorted(inRoom('Домашние звери')())),...picGroup('Лес',sorted(inRoom('Лесные звери')()))]},
    ];
    const TABS={build:BUILD,furn:FURN};

    // ---------- предметы ----------
    const shortPrice=t=>{const m=/₵\s*(\d+)(.*)$/.exec(t||'');if(!m)return '';const per=/метр/.test(m[2])?'/м':/м²/.test(m[2])?'/м²':'';return '₵ '+m[1]+per;};
    const roomLabels={roomFoundation:['Фундамент',0],room:['Стены и пол',0],removeRoom:['Снести',0]};
    function fromButton(b){
        const label=b.querySelector('span')?.textContent.trim()||b.textContent.trim();
        const price=[...b.querySelectorAll('small')].map(s=>shortPrice(s.textContent)).find(Boolean)||'';
        const img=b.querySelector('img')?.getAttribute('src')||'';
        const [name,step]=roomLabels[b.dataset.tool]||[label,0];
        return {id:'b:'+(b.dataset.tool||b.dataset.decorWall||b.dataset.action||label),label:name,step,price,img,btn:b,danger:b.dataset.tool==='removeRoom',
            run(){b.click();}};
    }
    function pageItems(k){
        const p=page(k);if(!p)return [];
        return [...p.querySelectorAll(':scope > button')].filter(b=>!b.dataset.open&&!b.dataset.furnShop&&!b.dataset.decorFloor&&!b.hidden).map(fromButton);
    }
    function decorFloorPaint(){const b=page('floors')?.querySelector('[data-decor-floor]');return b?[fromButton(b)]:[];}
    function furnItems(list){
        const shop=globalThis.furnitureShop;
        // снимок той же модели из фотостудии (цвет как в доме); нет снимка — старая картинка
        return list.map(it=>({id:'f:'+it.id,label:it.name,price:'₵ '+(shop?.priceOf(it.id)??''),img:icons.furniture?.[it.id]?.file||it.thumb||T+it.id+'.jpg',furn:it.id,run(){shop?.pick(it.id);}}));
    }
    const group=(name,items)=>items.length?[{group:name,img:items[0].img},...items]:[];
    // B5: двери и окна по группам картинками («Одна створка / Две / Стеклянные», «Узкие / Широкие»)
    // из furnitureShop.openingGroups (furniture.js, ветка B5); без неё — одним рядом, как раньше.
    const openings=cat=>{const g=globalThis.furnitureShop?.openingGroups?.(cat);
        // T3 №16: у группы всегда кружок-картинка (первая вещь), а не слово, повёрнутое набок
        return g?g.flatMap(x=>{if(!x.items?.length)return [];const l=furnItems(x.items);return [{group:x.group,img:x.img||l[0].img},...l];}):furnItems(furn(cat)());};
    // B2: «сначала фундамент, потом стены» — дорожка из двух картинок со стрелкой вместо цифр 1 и 2.
    // Пока на участке нет ни одного фундамента, «Стены и пол» серые с замком, а «Фундамент» мигает;
    // нажатие на запертые стены само выбирает фундамент.
    const hasFoundation=()=>{const l=globalThis.walkEarth?.landscape;if(!l)return true;for(const c of l.values())if(c?.type==='foundation')return true;return false;};
    function roomPath(list){
        const base=list.find(i=>i.btn?.dataset.tool==='roomFoundation'),walls=list.find(i=>i.btn?.dataset.tool==='room');
        if(!base||!walls)return list;
        const ready=hasFoundation();
        // G2: фундамент готов, а стен на нём ещё нет — теперь мигают «Стены и пол».
        const bare=ready&&(globalThis.kidGuide?.bareFoundation?.()??false);
        // Второй этаж открыт, когда есть комната с полом, куда влезет лестница. Мешает мебель или дверь — скажет картинка у пальца.
        const at=globalThis.walkResident?.position||{x:0,z:0};
        const shut=t=>t==='balcony'?ready&&!globalThis.walkEarth.balconyFits?.():
            t==='upstairs'&&(!ready||/^Сначала построй|хотя бы/.test(globalThis.walkEarth.planUpstairs?.(at.x,at.z).reason||''));
        // T3 №13: «Снести» живёт только в разделе «Снос», «Гараж» — только в разделе «Гараж»
        const extra=list.filter(i=>i!==base&&i!==walls&&!['removeRoom','garage'].includes(i.btn?.dataset.tool)).map(i=>shut(i.btn?.dataset.tool)?{...i,locked:true}:i);
        return [{...base,blink:!ready},{arrow:true},{...walls,locked:!ready,unlock:base,blink:bare},...extra];
    }
    // T3 №3/№4: крыша — свой раздел с картинками формы (домики) и цвета (черепица), а не скрытое окно
    // «нажми ещё раз». Пока раздел открыт, крыша на доме видна (roofAway), камера показывает дом целиком.
    function roofItems(){
        const r=globalThis.walkRoofs;if(!r?.pick)return [];
        const names={none:'Без крыши',hip:'Общая',gable:'Двускатная',flat:'Плоская'};
        const shapes=['none',...r.styles].map(id=>({id:'r:'+id,label:names[id]||id,img:I+'roof-shapes/'+id+'.webp',on:r.style===id,run(){r.pick({style:id});}}));
        const colors=Object.entries(r.colors).map(([id,name])=>({id:'c:'+id,label:name,img:I+'roofs/'+id+'.webp',on:r.style!=='none'&&r.color===id,run(){r.pick({color:id});}}));
        return [{group:'Форма',img:I+'roof-shapes/'+(r.style==='none'?'hip':r.style)+'.webp'},...shapes,{group:'Цвет',img:I+'roofs/'+r.color+'.webp'},...colors];
    }
    // Снос: те же кнопки, что были в нижней полоске, только большими карточками с картинкой
    function demolishItems(){
        // картинка — снимок результата из фотостудии: стена / комната с красным крестиком (B8)
        return [['build-demolish','removeWall','Снести стену',I+'sitework/removeWall.webp',''],['build-demolish-room','removeRoom','Снести комнату',I+'rooms/removeRoom.webp','']]
            .filter(([id])=>$('#'+id)).map(([id,tool,label,img,price])=>({id:'d:'+tool,label,img,price,danger:true,on:$('#'+id)?.getAttribute('aria-pressed')==='true',run(){$('#'+id)?.click();}}));
    }

    // ---------- панель ----------
    const ICON={
        undo:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/></svg>',
        redo:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 14 5-5-5-5"/><path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13"/></svg>',
        grid:'<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="4" width="6.5" height="6.5" rx="1.5"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="1.5"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="1.5"/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.5"/></svg>',
        wallX:'<svg viewBox="0 0 64 64" aria-hidden="true" class="bm-big"><g fill="#e9c7a8" stroke="#8a5a3c" stroke-width="2"><rect x="8" y="14" width="22" height="10" rx="1.5"/><rect x="32" y="14" width="22" height="10" rx="1.5"/><rect x="4" y="26" width="14" height="10" rx="1.5"/><rect x="20" y="26" width="22" height="10" rx="1.5"/><rect x="44" y="26" width="14" height="10" rx="1.5"/><rect x="8" y="38" width="22" height="10" rx="1.5"/><rect x="32" y="38" width="22" height="10" rx="1.5"/></g><circle cx="48" cy="46" r="12" fill="#d64b3a" stroke="#fff" stroke-width="3"/><path d="m43 41 10 10m0-10-10 10" stroke="#fff" stroke-width="3.5" stroke-linecap="round"/></svg>',
        roomX:'<svg viewBox="0 0 64 64" aria-hidden="true" class="bm-big"><path d="M8 30 30 12l22 18" fill="none" stroke="#8a5a3c" stroke-width="3.5" stroke-linejoin="round" stroke-linecap="round"/><path d="M13 27v25h34V27L30 14z" fill="#f3e3cf" stroke="#8a5a3c" stroke-width="2.5" stroke-linejoin="round"/><rect x="25" y="37" width="10" height="15" fill="#c79a6f" stroke="#8a5a3c" stroke-width="2"/><circle cx="48" cy="46" r="12" fill="#d64b3a" stroke="#fff" stroke-width="3"/><path d="m43 41 10 10m0-10-10 10" stroke="#fff" stroke-width="3.5" stroke-linecap="round"/></svg>',
        build:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 11.5 12 4l9 7.5"/><path d="M5.5 9.8V20h13V9.8"/><path d="M10 20v-5.5h4V20"/></svg>',
        furn:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 11V8.5A2.5 2.5 0 0 1 7.5 6h9A2.5 2.5 0 0 1 19 8.5V11"/><path d="M3.5 11.5a1.5 1.5 0 0 1 3 0V14h11v-2.5a1.5 1.5 0 0 1 3 0V17h-17z"/><path d="M5.5 17v2M18.5 17v2"/></svg>',
        fold:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>',
        close:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>',
        arrow:'<svg viewBox="0 0 24 24"><path d="M4 12h14"/><path d="m13 6 6 6-6 6"/></svg>',
        back:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 12H6"/><path d="m11 6-6 6 6 6"/></svg>',
        lock:'<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="10.5" width="14" height="10" rx="2.2" fill="#fff" stroke="#5b5f63" stroke-width="1.6"/><path d="M8.2 10.5V8a3.8 3.8 0 0 1 7.6 0v2.5" fill="none" stroke="#5b5f63" stroke-width="2.2" stroke-linecap="round"/><circle cx="12" cy="15.2" r="1.6" fill="#5b5f63"/></svg>',
    };
    const panel=document.createElement('section');panel.id='bm';panel.hidden=true;panel.lang='uk';panel.setAttribute('aria-label','Стройка и мебель');
    panel.innerHTML=`<div class="bm-head">
<div class="bm-seg" role="tablist"><i class="bm-seg-thumb" aria-hidden="true"></i>
<button type="button" role="tab" data-tab="build" aria-label="Стройка" title="Стройка"><img class="bm-tab-pic" alt="" src="${I}rooms/room.webp"></button>
<button type="button" role="tab" data-tab="furn" aria-label="Мебель" title="Мебель"><img class="bm-tab-pic" alt="" src="${I}furniture/Sofa_01.webp"></button></div>
<div class="bm-hist"><button type="button" data-act="undo" title="Отменить последнее (Ctrl+Z)" aria-label="Отменить">${ICON.undo}</button><button type="button" data-act="redo" title="Вернуть отменённое" aria-label="Повторить">${ICON.redo}</button></div>
<button type="button" class="bm-sections" data-act="sections" title="Все разделы" aria-label="Все разделы">${ICON.back}</button>
<button type="button" class="bm-round" data-act="fold" title="Свернуть" aria-label="Свернуть меню">${ICON.fold}</button>
<button type="button" class="bm-round" data-act="close" title="Выйти из стройки" aria-label="Выйти из стройки">${ICON.close}</button></div>
<div class="bm-body"><div class="bm-cats" role="tablist"></div><div class="bm-items"></div></div>`;
    document.body.append(panel);
    const seg=panel.querySelector('.bm-seg'),catsEl=panel.querySelector('.bm-cats'),itemsEl=panel.querySelector('.bm-items');

    let tab='build',shown=false,openTimer=0;
    const cat={build:'room',furn:'sets'};
    const scrollMemo=new Map();
    function paintTabs(){
        for(const b of seg.querySelectorAll('[data-tab]'))b.setAttribute('aria-selected',String(b.dataset.tab===tab));
        seg.dataset.on=tab;
    }
    function renderCats(){
        catsEl.innerHTML=TABS[tab].map(c=>`<button type="button" role="tab" data-cat="${c.k}" aria-selected="${c.k===cat[tab]}"><i class="bm-pic${c.contain?' bm-contain':''}${c.svg?' bm-svg':''}">${c.svg?ICON[c.svg]:`<img alt="" src="${c.img}"${c.fallback?` data-fallback="${c.fallback}"`:''}>`}</i><span>${c.name}</span></button>`).join('');
        for(const img of catsEl.querySelectorAll('img[data-fallback]'))img.onerror=()=>{img.onerror=null;img.src=img.dataset.fallback;};
    }
    function activeIds(){
        const ids=new Set();
        for(const b of menu.querySelectorAll('button[data-tool][aria-pressed=true]'))ids.add('b:'+b.dataset.tool);
        return ids;
    }
    let lastItems=[];
    function renderItems(dir=0){
        const c=TABS[tab].find(x=>x.k===cat[tab])||TABS[tab][0];cat[tab]=c.k;
        globalThis.buildRoofView?.(tab==='build'&&c.k==='roof');
        panel.classList.toggle('bm-sets',tab==='furn'&&c.k==='sets');
        const list=c.items(),on=activeIds();lastItems=list.filter(i=>!i.group&&!i.arrow);
        const coins=globalThis.walkEarth?.family?.coins;
        itemsEl.innerHTML=list.length?list.map((it,i)=>it.arrow?`<i class="bm-arrow" aria-hidden="true">${ICON.arrow}</i>`:it.group?(it.img?`<b class="bm-group bm-group-pic"><img alt="" src="${it.img}"><span>${it.group}</span></b>`:`<b class="bm-group">${it.group}</b>`):
            `<button type="button" class="bm-card${it.danger?' bm-danger':''}${it.locked?' bm-locked':''}${it.blink?' bm-blink':''}" data-i="${lastItems.indexOf(it)}" data-item="${it.furn||it.btn?.dataset.tool||''}" aria-pressed="${on.has(it.id)||!!it.on}"${it.locked?' aria-disabled="true"':''}>`+
            `<i class="bm-pic${it.svg?' bm-svg':''}">${it.svg?ICON[it.svg]:it.img?`<img loading="lazy" alt="" src="${it.img}">`:''}${it.step?`<em>${it.step}</em>`:''}${it.locked?`<b class="bm-lock">${ICON.lock}</b>`:''}</i><span>${it.label}</span>${it.price?`<small>${it.price}</small>`:''}</button>`).join('')
            :'<p class="bm-empty">Скоро здесь появятся вещи</p>';
        // 3D-модели мебели этого раздела качаются заранее (в фоне, по одной), чтобы окно с предметом открывалось сразу
        const furnIds=lastItems.filter(it=>it.furn).map(it=>it.furn);
        if(furnIds.length)globalThis.furnitureShop?.prefetch?.(furnIds.slice(0,24));
        // картинки для кнопок без <img> (значки фундамента, стен, участка) берём у старой кнопки
        itemsEl.querySelectorAll('.bm-card').forEach(el=>{
            const it=lastItems[+el.dataset.i];if(it.img||it.svg||!it.btn)return;
            const cs=getComputedStyle(it.btn,'::before'),pic=el.querySelector('.bm-pic');
            if(!cs.backgroundImage||cs.backgroundImage==='none'){pic.classList.add('bm-blank');return;}
            // значок из общего листа (сетка %) — квадрат по центру; фото фактуры — на всю карточку
            const sheet=/%/.test(cs.backgroundSize)&&!/^100%/.test(cs.backgroundSize);
            const icon=/-icon\./.test(cs.backgroundImage);
            if(sheet||icon){const a=document.createElement('i');a.className='bm-art';
                Object.assign(a.style,{backgroundImage:cs.backgroundImage,backgroundSize:sheet?cs.backgroundSize:'contain',backgroundPosition:sheet?cs.backgroundPosition:'center'});pic.append(a);pic.classList.add('bm-soft');}
            else pic.style.backgroundImage=cs.backgroundImage;
        });
        if(coins!==undefined)itemsEl.querySelectorAll('.bm-card small').forEach(s=>{const n=+(/\d+/.exec(s.textContent)||[0])[0];s.classList.toggle('bm-short',!/\//.test(s.textContent)&&n>coins);});
        itemsEl.scrollLeft=scrollMemo.get(tab+':'+c.k)||0;
        if(dir&&!reduced.matches){itemsEl.classList.remove('bm-in-l','bm-in-r');void itemsEl.offsetWidth;itemsEl.classList.add(dir>0?'bm-in-r':'bm-in-l');}
        const sel=catsEl.querySelector('[aria-selected=true]');sel?.scrollIntoView?.({block:'nearest',inline:'nearest',behavior:reduced.matches?'auto':'smooth'});
    }
    function render(dir=0){
        paintTabs();renderCats();renderItems(dir);
        if(dir&&!reduced.matches){catsEl.classList.remove('bm-in-l','bm-in-r');void catsEl.offsetWidth;catsEl.classList.add(dir>0?'bm-in-r':'bm-in-l');}
    }
    catsEl.addEventListener('animationend',()=>catsEl.classList.remove('bm-in-l','bm-in-r'));
    itemsEl.addEventListener('scroll',()=>scrollMemo.set(tab+':'+cat[tab],itemsEl.scrollLeft),{passive:true});
    itemsEl.addEventListener('animationend',()=>itemsEl.classList.remove('bm-in-l','bm-in-r'));

    // ---------- показать / спрятать с анимацией ----------
    function show(){
        clearTimeout(openTimer);
        if(shown&&!panel.hidden&&!panel.classList.contains('bm-leaving'))return;
        shown=true;panel.classList.remove('bm-leaving');panel.hidden=false;document.body.classList.add('bm-open');
        panel.querySelector('[data-tab][aria-selected=true]')?.focus({preventScroll:true});
        if(!reduced.matches){panel.classList.remove('bm-entering');void panel.offsetWidth;panel.classList.add('bm-entering');}
    }
    function hide(){
        if(!shown)return;shown=false;document.body.classList.remove('bm-open');
        if(tab==='build'&&cat.build==='roof')globalThis.buildRoofView?.(false);
        if(reduced.matches||panel.hidden){panel.hidden=true;return;}
        panel.classList.remove('bm-entering');panel.classList.add('bm-leaving');
        clearTimeout(openTimer);openTimer=setTimeout(()=>{if(!shown){panel.hidden=true;panel.classList.remove('bm-leaving');}},230);
    }
    panel.addEventListener('animationend',e=>{if(e.target===panel)panel.classList.remove('bm-entering');});

    // ---------- что сейчас открыто под капотом ----------
    const buildTabs=$('#build-tabs'),furnShelf=()=>$('#furn-shelf');
    const buildCatalogOpen=()=>!menu.hidden&&!!buildTabs&&!buildTabs.hidden;
    const furnShelfOpen=()=>{const s=furnShelf();return !!s&&!s.hidden;};
    const pageToCat={rooms:'room',foundations:'foundation',walls:'walls',floors:'floor',laminate:'floor',marble:'floor',wallpaper:'wallpaper',sitework:'yard'};
    let wasBuild=false,wasFurn=false,queued=false;
    // T3 №12: дверь/окно/лестницу выбрали в «Стройке» — после покупки «Меню» снова открывает «Стройку», а не мебель
    let keepBuild=false;
    function sync(){
        queued=false;
        const b=buildCatalogOpen(),f=furnShelfOpen();
        document.body.classList.toggle('bm-hide-build',b);document.body.classList.toggle('bm-hide-furn',f);
        if(b&&!wasBuild&&!shown){
            tab='build';const cur=[...menu.querySelectorAll('[data-page]')].find(p=>!p.hidden)?.dataset.page;
            if(pageToCat[cur])cat.build=pageToCat[cur];
            render();
        }
        if(f&&!wasFurn&&!shown){tab=keepBuild?'build':'furn';render();}
        wasBuild=b;wasFurn=f;
        if(b||f){if(!shown)render();show();syncHist();}
        else hide();
    }
    const histBtns=[...panel.querySelectorAll('[data-act=undo],[data-act=redo]')];
    function syncHist(){for(const b of histBtns){const o=$('#build-'+b.dataset.act);b.disabled=!o||o.disabled;}}
    for(const id of ['build-undo','build-redo']){const o=$('#'+id);if(o)new MutationObserver(syncHist).observe(o,{attributes:true,attributeFilter:['disabled']});}
    const later=()=>{if(!queued){queued=true;requestAnimationFrame(sync);}};
    new MutationObserver(later).observe(menu,{attributes:true,attributeFilter:['hidden'],subtree:true});
    if(buildTabs)new MutationObserver(later).observe(buildTabs,{attributes:true,attributeFilter:['hidden']});
    const watchShelf=()=>{const s=furnShelf();if(s){new MutationObserver(later).observe(s,{attributes:true,attributeFilter:['hidden']});return true;}return false;};
    if(!watchShelf()){const w=new MutationObserver(()=>{if(watchShelf())w.disconnect();});w.observe(document.body,{childList:true});}
    // цены и «выбрано» меняются — карточки обновляются, пока панель открыта
    document.addEventListener('ui-mode',later);

    // ---------- переходы ----------
    function openBuild(){
        if(buildCatalogOpen())return;
        globalThis.furnitureShop?.close?.();
        const btn=$('#build-catalog');
        if(btn&&!btn.disabled&&!$('#build-bar')?.hidden)btn.dispatchEvent(new MouseEvent('click',{bubbles:true}));
        else{$('#design')?.click();}
        // если открылась не стройка, а другой раздел каталога — переходим в «Стройку»
        requestAnimationFrame(()=>{if(!buildCatalogOpen())menu.querySelector('[data-shelf-tab="building"]')?.click();});
    }
    function openFurn(){if(!furnShelfOpen())globalThis.furnitureShop?.open?.();}
    function setTab(t){
        if(t===tab&&shown)return;
        const dir=t==='furn'?1:-1;tab=t;render(dir);
        // Логика под панелью: для мебели держим открытой полку мебели, для стройки — каталог стройки.
        // Выбор предмета работает из любой вкладки, поэтому переключаем только при необходимости.
        if(t==='furn'&&!furnShelfOpen()&&!buildCatalogOpen())openFurn();
        if(t==='build'&&!furnShelfOpen()&&!buildCatalogOpen())openBuild();
    }
    function setCat(k){
        chosenRoom=null;
        const list=TABS[tab],from=list.findIndex(c=>c.k===cat[tab]),to=list.findIndex(c=>c.k===k);
        if(to<0)return;cat[tab]=k;
        for(const b of catsEl.querySelectorAll('[data-cat]'))b.setAttribute('aria-selected',String(b.dataset.cat===k));
        renderItems(Math.sign(to-from));
    }
    function setDocked(on){globalThis.buildDocked=!!on;globalThis.syncBuildBar?.();}
    function closeUnder(){
        if(furnShelfOpen())globalThis.furnitureShop?.close?.();
        if(!menu.hidden)$('#catalog-close')?.click();
    }
    function fold(){setDocked(true);closeUnder();}
    // G2: после покупки мебели панель не закрывает новую вещь — сворачиваем в полоску с «Меню».
    document.addEventListener('furniture-placed',()=>requestAnimationFrame(()=>requestAnimationFrame(()=>{if(shown||furnShelfOpen())fold();})));
    function sections(){
        setDocked(false);
        globalThis.furnitureShop?.close?.();
        menu.dispatchEvent(new Event('catalog-root'));
    }
    function exitBuild(){
        setDocked(false);closeUnder();
        if(!$('#build-bar')?.hidden)$('#design')?.click();
        globalThis.syncBuildBar?.();
    }
    // палец только коснулся кнопки — модель уже начинает готовиться, к открытию окна она почти готова
    itemsEl.addEventListener('pointerdown',e=>{
        const b=e.target.closest('.bm-card');const it=b&&lastItems[+b.dataset.i];
        if(it?.furn)globalThis.furnitureShop?.warm?.(it.furn);
    });
    panel.addEventListener('click',e=>{
        const b=e.target.closest('button');if(!b)return;
        if(b.dataset.tab){keepBuild=false;setTab(b.dataset.tab);return;}
        if(b.dataset.cat){setCat(b.dataset.cat);return;}
        if(b.dataset.act==='fold'){fold();return;}
        if(b.dataset.act==='close'){exitBuild();return;}
        if(b.dataset.act==='undo'||b.dataset.act==='redo'){const o=$('#build-'+b.dataset.act);if(o&&!o.disabled)o.click();syncHist();requestAnimationFrame(later);return;}
        if(b.dataset.act==='sections'){sections();return;}
        if(b.classList.contains('bm-card')){
            let it=lastItems[+b.dataset.i];if(!it)return;
            // запертые стены: сначала фундамент — меню само выбирает его и подсвечивает
            if(it.locked&&it.unlock){const i=lastItems.findIndex(x=>x.id===it.unlock.id),el=itemsEl.querySelector(`[data-i="${i}"]`);
                el?.classList.remove('bm-nudge');void el?.offsetWidth;el?.classList.add('bm-nudge');it=lastItems[i]||it.unlock;}
            b.classList.add('bm-tap');setTimeout(()=>b.classList.remove('bm-tap'),180);
            if(/^[rc]:/.test(it.id)&&cat.build==='roof'){it.run();renderItems();return;}
            keepBuild=tab==='build'&&!!it.furn;
            const run=()=>{setDocked(false);it.run();requestAnimationFrame(later);};
            if(it.furn&&globalThis.confirmItem){
                confirmItem({label:it.label,image:it.img,action:'Выбрать · '+it.price,
                    detail:'Выбери место перед покупкой',model:()=>furnitureShop.preview(it.furn),run});
            }else run();
        }
    });
    // «Каталог» в нижней полоске открывает панель на той вкладке, где была; «Готово» выключает свёрнутый режим
    $('#build-catalog')?.addEventListener('click',e=>{
        if($('#build-bar')?.classList.contains('yard-tools'))return;
        if(tab==='furn'){e.stopImmediatePropagation();e.preventDefault();openFurn();}
    },true);
    // 22.12.2026: режим выключаем после самого нажатия. Раньше полоска пряталась первой, кнопка считала,
    // что стройка уже закрыта, и вместо выхода открывала «Все разделы» — житель не мог пойти.
    $('#design')?.addEventListener('click',()=>requestAnimationFrame(()=>{if(globalThis.buildDocked)setDocked(false);globalThis.syncBuildBar?.();}),true);
    // другие окна (ферма, трактор, рыбалка…) выключают свёрнутый режим
    document.addEventListener('ui-mode',e=>{if(!['build','furniture','decor','catalog'].includes(e.detail)&&globalThis.buildDocked)setDocked(false);});
    menu.addEventListener('click',e=>{const t=e.target.closest('[data-shelf-tab]');if(t&&!['building','furniture'].includes(t.dataset.shelfTab))setDocked(false);},true);
    document.addEventListener('keydown',e=>{
        if(!shown||document.querySelector('dialog[open]')||e.defaultPrevented||e.target.closest?.('input,textarea,select'))return;
        if(e.key==='Escape'){e.preventDefault();e.stopImmediatePropagation();if(panel.classList.contains("bm-all")){categories(false);renderItems();}else sections();}
    },true);
    // свайп вниз по шапке — свернуть
    let swipe=null;
    panel.querySelector('.bm-head').addEventListener('pointerdown',e=>{if(!e.target.closest('button'))swipe={y:e.clientY,id:e.pointerId};});
    panel.addEventListener('pointerup',e=>{if(swipe&&swipe.id===e.pointerId&&e.clientY-swipe.y>40)fold();swipe=null;});
    panel.addEventListener('pointercancel',()=>{swipe=null;});
    // колесо мыши крутит ряд карточек вбок
    for(const row of [itemsEl,catsEl])row.addEventListener('wheel',e=>{if(Math.abs(e.deltaY)>Math.abs(e.deltaX)&&row.scrollWidth>row.clientWidth){row.scrollLeft+=e.deltaY;e.preventDefault();}},{passive:false});
    // Крыша прячется, пока открыто меню или ставим мебель, пол, обои (как в «Симс»), и возвращается, когда меню свёрнуто.
    const interiorPages=new Set(['floors','laminate','marble','fl-wood','fl-tile','fl-soft','wallpaper','wp-paint','wp-paper','wp-solid']);
    const visible=id=>{const el=document.getElementById(id);return !!el&&!el.hidden;};
    Object.defineProperty(globalThis,'roofAway',{configurable:true,get(){
        if(shown&&tab==='build'&&cat.build==='roof')return false;
        if(shown||visible('furn-bar')||visible('decor-bar'))return true;
        if(['build-demolish','build-demolish-room'].some(id=>$('#'+id)?.getAttribute('aria-pressed')==='true'))return true;
        const tool=menu.querySelector('button[data-tool][aria-pressed=true]');
        return !!tool&&interiorPages.has(tool.closest('[data-page]')?.dataset.page);
    }});
    for(const [id,ic] of [['build-catalog','grid'],['build-undo','undo'],['build-redo','redo']]){const b=$('#'+id+' b');if(b)b.innerHTML=ICON[ic];}
    for(const id of ['build-demolish','build-demolish-room']){const b=$('#'+id+' b');if(b){b.innerHTML=ICON[id==='build-demolish'?'wallX':'roomX'];b.classList.add('bm-bar-big');}}
    const cat0=$('#build-catalog');if(cat0)cat0.lastChild.textContent='Меню';
    // Полка мебели по ключу из FURN: «самочувствие» героя ведёт прямо к унитазу, душу или кровати.
    // want — вещь, которую показать первой: плита для того, кто захотел готовить.
    function shelf(key,want){
        cat.furn=key;
        openFurn();
        if(want)setTimeout(()=>{
            const i=lastItems.findIndex(it=>it.img?.includes('/'+want+'.')),card=itemsEl.querySelector('.bm-card[data-i="'+i+'"]');
            if(card)itemsEl.scrollLeft+=card.getBoundingClientRect().left-itemsEl.getBoundingClientRect().left-12;
        },80);
    }
    globalThis.buildMenu={shelf,bathroom:()=>shelf('bath'),get open(){return shown;},get roofOpen(){return shown&&tab==='build'&&cat.build==='roof';},get tab(){return tab;},setTab,setCat,fold,exit:exitBuild,refresh:()=>shown&&renderItems()};

    // ---------- вид ----------
    const css=document.createElement('style');css.textContent=`
#bm{--bm-ink:#24302a;--bm-green:#3d7a52;--bm-card:#fff;--bm-line:#dfe3d6;position:fixed;z-index:29;left:50%;transform:translateX(-50%);
  bottom:max(10px,env(safe-area-inset-bottom));width:min(980px,calc(100vw - 16px));
  background:#fbfaf5f7;border:1px solid #d9dccf;border-radius:20px;box-shadow:0 10px 34px #0003;color:var(--bm-ink);
  font:600 13px var(--ui-font,system-ui,sans-serif);padding:8px 10px 10px;display:flex;flex-direction:column;gap:8px;
  -webkit-backdrop-filter:blur(8px);backdrop-filter:blur(8px)}
#bm[hidden]{display:none!important}
#bm button{font:inherit;color:inherit;cursor:pointer;-webkit-tap-highlight-color:transparent}
#bm svg{width:20px;height:20px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round;flex:0 0 auto}
#bm.bm-entering{animation:bm-up .26s cubic-bezier(.2,.9,.25,1.05)}
#bm.bm-leaving{animation:bm-down .22s ease-in forwards;pointer-events:none}
@keyframes bm-up{from{transform:translate(-50%,28px);opacity:0}to{transform:translate(-50%,0);opacity:1}}
@keyframes bm-down{from{transform:translate(-50%,0);opacity:1}to{transform:translate(-50%,36px);opacity:0}}
.bm-head{display:flex;align-items:center;gap:8px;touch-action:none}
.bm-seg{position:relative;display:grid;grid-template-columns:1fr 1fr;background:#e9ede2;border-radius:14px;padding:3px;min-width:min(300px,56vw)}
.bm-seg button{position:relative;z-index:1;display:flex;align-items:center;justify-content:center;gap:7px;min-height:40px;padding:4px 14px;border:0;background:none;border-radius:11px;font-size:15px;font-weight:800;transition:color .2s}
#bm .bm-seg button[aria-selected=true]{color:#fff;font-weight:750}
.bm-seg-thumb{position:absolute;z-index:0;top:3px;bottom:3px;left:3px;width:calc(50% - 3px);border-radius:11px;background:var(--bm-green);box-shadow:0 2px 6px #2a5a3a55;transition:transform .28s cubic-bezier(.3,.9,.3,1.1)}
.bm-seg[data-on=furn] .bm-seg-thumb{transform:translateX(100%)}
#bm .bm-sections{order:-1;border:1px solid var(--bm-line);background:#edf3e8;border-radius:50%;width:44px;height:44px;min-height:44px;padding:0;display:grid;place-items:center;flex:none}
#bm .bm-sections svg{width:24px;height:24px;fill:none;stroke:currentColor;stroke-width:2.6;stroke-linecap:round;stroke-linejoin:round}
/* F2: вкладки «Стройка / Мебель» — картинки без слов, выбранная в зелёной рамке */
#bm .bm-seg button .bm-tab-pic{width:38px;height:38px;border-radius:10px;object-fit:cover;display:block;box-shadow:0 0 0 2px #fff}
#bm .bm-seg button[aria-selected=true] .bm-tab-pic{box-shadow:0 0 0 3px #fff}
.bm-round{width:40px;height:40px;border-radius:50%;border:1px solid var(--bm-line);background:#fff;display:grid;place-items:center;padding:0;transition:transform .15s,background .15s}
.bm-round:hover{background:#eef1e8}.bm-round:active{transform:scale(.92)}
.bm-body{display:flex;flex-direction:column;gap:8px;min-height:0}
.bm-cats{display:flex;gap:6px;overflow-x:auto;overflow-y:hidden;scrollbar-width:none;padding:2px 2px 4px;scroll-snap-type:x proximity}
.bm-cats::-webkit-scrollbar,.bm-items::-webkit-scrollbar{display:none}
.bm-cats button{flex:0 0 auto;display:flex;flex-direction:column;align-items:center;gap:3px;width:74px;padding:5px 2px 4px;border:0;border-radius:14px;background:none;scroll-snap-align:start;transition:background .2s,transform .15s}
.bm-cats button span{font-size:12px;font-weight:700;white-space:nowrap;opacity:.75;transition:opacity .2s}
.bm-cats .bm-pic{width:52px;height:52px;border-radius:15px;box-shadow:0 0 0 2px #fff,0 0 0 3px var(--bm-line);transition:box-shadow .2s,transform .2s}
.bm-cats button:hover .bm-pic{transform:translateY(-2px)}
.bm-cats button[aria-selected=true]{background:#e5efe3}
.bm-cats button[aria-selected=true] span{opacity:1}
.bm-cats button[aria-selected=true] .bm-pic{box-shadow:0 0 0 2px #fff,0 0 0 4px var(--bm-green);transform:scale(1.06)}
.bm-pic{position:relative;display:block;overflow:hidden;background:#eef1e8 center/cover no-repeat;flex:0 0 auto}
.bm-pic img{width:100%;height:100%;object-fit:cover;display:block}
.bm-pic.bm-contain,.bm-pic.bm-contain img{background-size:contain;object-fit:contain;background-color:#f3f5ef}
.bm-pic.bm-soft{background:#f3f5ef}.bm-art{position:absolute;inset:0;margin:auto;width:56px;height:56px;background-repeat:no-repeat}
.bm-pic em{position:absolute;left:4px;top:4px;min-width:20px;height:20px;border-radius:10px;background:var(--bm-green);color:#fff;font:800 12px/20px var(--ui-font,system-ui);font-style:normal;text-align:center;box-shadow:0 1px 3px #0004}
.bm-items{display:flex;gap:8px;overflow-x:auto;overflow-y:hidden;padding:2px 2px 4px;scroll-snap-type:x proximity;align-items:flex-start;height:142px;box-sizing:border-box}
:is(.bm-items,.bm-cats).bm-in-r{animation:bm-in-r .24s cubic-bezier(.2,.8,.3,1)}:is(.bm-items,.bm-cats).bm-in-l{animation:bm-in-l .24s cubic-bezier(.2,.8,.3,1)}
@keyframes bm-in-r{from{transform:translateX(26px);opacity:0}}@keyframes bm-in-l{from{transform:translateX(-26px);opacity:0}}
.bm-group{flex:0 0 auto;align-self:stretch;writing-mode:vertical-rl;transform:rotate(180deg);font-size:11px;font-weight:800;letter-spacing:.04em;color:#6b7a6f;text-transform:uppercase;
  padding:6px 2px;border-right:2px solid var(--bm-line);margin-left:4px;text-align:center}
.bm-group:first-child{margin-left:0}.bm-group{scroll-snap-align:start}
.bm-group-pic{writing-mode:horizontal-tb;transform:none;display:flex;flex-direction:column;align-items:center;gap:5px;width:46px;padding:4px 2px;border-right:0;border-left:2px solid var(--bm-line)}
.bm-group-pic img{width:40px;height:40px;border-radius:50%;object-fit:cover;box-shadow:0 0 0 2px #fff,0 1px 4px #0003;flex:0 0 auto}
.bm-group-pic span{writing-mode:vertical-rl;transform:rotate(180deg);flex:1;min-height:0;overflow:hidden}
.bm-card{flex:0 0 auto;width:98px;height:136px;box-sizing:border-box;display:flex;flex-direction:column;align-items:center;gap:3px;padding:5px 5px 6px;border:1px solid var(--bm-line);border-radius:14px;background:var(--bm-card);
  scroll-snap-align:start;line-height:1.15;font-size:11.5px;font-weight:600;text-align:center;transition:transform .15s,box-shadow .15s,border-color .15s}
.bm-card:hover{transform:translateY(-2px);box-shadow:0 5px 12px #0002}
.bm-card.bm-tap{transform:scale(.94)}
.bm-card[aria-pressed=true]{border-color:var(--bm-green);box-shadow:0 0 0 2px var(--bm-green)}
.bm-arrow{flex:0 0 auto;align-self:center;width:30px;height:30px;margin:0 -2px;color:var(--bm-green)}
.bm-arrow svg{width:100%;height:100%;fill:none;stroke:currentColor;stroke-width:3;stroke-linecap:round;stroke-linejoin:round}
.bm-card.bm-locked{background:#eeeeec;box-shadow:none}.bm-card.bm-locked .bm-pic{filter:grayscale(1);opacity:.6}.bm-card.bm-locked span{color:#7b807c}
#bm .bm-lock{position:absolute;left:50%;top:50%;width:40px;height:40px;transform:translate(-50%,-50%);filter:drop-shadow(0 1px 3px #0006)}#bm .bm-lock svg{width:40px;height:40px;display:block}
.bm-card.bm-blink{animation:bm-blink 1.3s ease-in-out infinite}
@keyframes bm-blink{50%{border-color:var(--bm-green);box-shadow:0 0 0 4px #4f9a6c88,0 0 16px #4f9a6c88}}
.bm-card.bm-nudge{animation:bm-nudge .5s ease-in-out 2}@keyframes bm-nudge{30%{transform:scale(1.08)}60%{transform:scale(.97)}}
@media (prefers-reduced-motion:reduce){.bm-card.bm-blink,.bm-card.bm-nudge{animation:none;box-shadow:0 0 0 3px #4f9a6c}}
.bm-card .bm-pic{width:86px;height:68px;border-radius:10px}
.bm-card span{hyphens:manual;overflow-wrap:break-word;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;flex:none;font-size:12px;line-height:14px;min-height:28px;max-height:28px}
.bm-card small{color:#2f6b45;font-weight:800;font-size:12px}
.bm-card small.bm-short{color:#b0463a}
.bm-card.bm-danger .bm-pic{background-color:#fbe9e6}.bm-card.bm-danger span{color:#9c3a2e}
.bm-empty{margin:auto;color:#6b7a6f}
/* отмена / повтор в шапке */
.bm-hist{display:flex;gap:4px;padding:3px;background:#e9ede2;border-radius:14px}
.bm-hist button{display:flex;align-items:center;gap:6px;min-height:36px;padding:0 12px 0 9px;border:0;border-radius:11px;background:#fff;box-shadow:0 1px 2px #0002;font-size:13px;font-weight:800;transition:transform .12s,opacity .15s}
.bm-hist button:active{transform:scale(.93)}
.bm-hist button:disabled{opacity:.38;box-shadow:none;background:transparent;cursor:default}
.bm-pic.bm-svg{background:#fdeeea;display:grid;place-items:center}
#bm .bm-pic.bm-svg svg.bm-big{width:88%;height:88%;stroke:none}
.bm-cats .bm-pic.bm-svg svg.bm-big{width:92%;height:92%}
.bm-card .bm-pic.bm-svg svg.bm-big{width:64px;height:64px}
.bm-card.bm-danger[aria-pressed=true]{border-color:#c4432f;box-shadow:0 0 0 2px #c4432f}
/* нижняя полоска не нужна, пока открыта панель: всё её есть в шапке и в «Сносе» */
body.bm-open #build-bar{display:none!important}
/* T3 №13: красные кнопки сноса в нижней полоске убраны — их легко нажать случайно; снос — раздел «Снос» в меню */
#build-bar :is(#build-demolish,#build-demolish-room):not([aria-pressed=true]){display:none!important}
/* T3 №19: нижняя полоска на планшете и ПК — только картинки: без «1. Фундамент под комнату», «Отменить», «Снести стену» */
html body #build-bar #build-active,#build-bar .bar-text{display:none!important}
#build-bar :is(#build-demolish,#build-demolish-room){font-size:0!important}
#build-bar .build-actions b svg{width:18px;height:18px;fill:none;stroke:currentColor;stroke-width:2.2;stroke-linecap:round;stroke-linejoin:round;display:block}
#build-bar .build-actions b.bm-bar-big svg{width:22px;height:22px;stroke:none}
/* старые полки остаются для логики, но не видны */
body.bm-hide-build #landscape-menu{display:none!important}
body.bm-open :is(#pad,#hero-toggle,#goals-toggle,#harvest-pins){display:none!important}
body.bm-open #hint{display:none!important}
/* телефон стоя */
@media (max-width:600px){
  #bm{padding:7px 7px 8px;gap:6px;border-radius:18px}
  .bm-seg{min-width:0;flex:1}.bm-seg button{font-size:14px;padding:4px 8px;min-height:38px}

  .bm-hist button{padding:0 8px}.bm-hist button span{display:none}
  .bm-seg button svg{display:none}.bm-seg button{padding:4px 6px}.bm-hist{padding:2px;gap:2px}.bm-hist button{min-height:34px;padding:0 6px}
  .bm-cats button{width:64px}.bm-cats .bm-pic{width:46px;height:46px;border-radius:13px}.bm-cats button span{font-size:11px}
  .bm-card{width:86px;height:124px}.bm-card .bm-pic{width:76px;height:58px}.bm-items{height:130px}
}
/* низкий экран (телефон лёжа): категории столбиком слева, карточки справа; столбик камеры справа не закрываем */
@media (max-height:560px){
  #bm{left:max(8px,env(safe-area-inset-left));right:calc(max(10px,env(safe-area-inset-right)) + 124px);width:auto;transform:none;max-width:900px;padding:6px 8px 7px;gap:5px}
  @keyframes bm-up{from{transform:translateY(24px);opacity:0}to{transform:none;opacity:1}}
  @keyframes bm-down{from{transform:none;opacity:1}to{transform:translateY(30px);opacity:0}}
  .bm-seg button{min-height:34px;font-size:13px}.bm-round{width:34px;height:34px}
  .bm-hist button{min-height:30px}.bm-hist button span{display:none}
  .bm-body{flex-direction:row}
  .bm-cats{flex-direction:column;overflow-x:hidden;overflow-y:auto;max-height:118px;width:64px;scroll-snap-type:y proximity;flex:0 0 64px;padding:2px}
  .bm-cats button{width:60px;flex-direction:row;gap:0;justify-content:center;padding:3px}.bm-cats button span{display:none}
  .bm-cats .bm-pic{width:38px;height:38px;border-radius:11px}
  .bm-cats button[aria-selected=true] .bm-pic{transform:none}
  .bm-items{flex:1;min-height:0}
  .bm-card{width:78px;padding:4px;height:112px}.bm-card .bm-pic{width:68px;height:50px}.bm-card span{font-size:11px}
  .bm-items{height:118px}
}
@media (max-height:560px) and (max-width:600px){#bm{right:max(8px,env(safe-area-inset-right))}}
#bm .bm-grid{display:none}
#bm[data-tab=furn] .bm-hist{display:none}
#bm[data-tab=furn] .bm-grid{display:grid;margin-left:auto}
#bm[data-tab=furn] .bm-seg{flex:1;min-width:0;max-width:380px}
#bm[data-tab=furn] .bm-round{flex:none;width:44px;height:44px}
#bm[data-tab=furn] .bm-seg button{min-height:40px;font-size:14px}
#bm[data-tab=furn] .bm-card{font-size:12px;line-height:1.15;padding:4px;gap:2px;width:101px}
#bm[data-tab=furn] .bm-card .bm-pic{width:100%;height:calc(100% - 50px)}
#bm[data-tab=furn] .bm-card img{object-fit:contain;background:#f7f4ee}
#bm.bm-sets[data-tab=furn] .bm-card{width:132px;min-width:112px}
#bm.bm-sets[data-tab=furn] .bm-card img{border-radius:10px}
#bm[data-tab=furn] .bm-card small{margin-top:auto;font-size:13px}
#bm[data-tab=furn] .bm-group:not(.bm-group-pic){display:none}
#bm[data-tab=furn] .bm-cats button{min-width:76px}
#bm[data-tab=furn] .bm-cats button span{font-size:12px;opacity:1}
#bm.bm-all .bm-grid{background:var(--bm-green);color:white}
#bm.bm-all .bm-items{display:none}
#bm.bm-all .bm-cats{
    display:grid;grid-template-columns:repeat(4,minmax(0,1fr));flex:1;width:100%;max-height:55dvh;
    overflow:auto;gap:6px;padding:6px;box-sizing:border-box;scroll-snap-type:none
}
#bm.bm-all .bm-cats button{width:100%;min-width:0;flex-direction:column;gap:5px}
#bm.bm-all .bm-cats button span{display:block;font-size:clamp(10px,3vw,13px)}
@media(max-width:370px){
    #bm[data-tab=furn] .bm-head{gap:3px}
    #bm[data-tab=furn] .bm-seg button{font-size:12px;padding:3px}
}
@media(max-height:560px){
    #bm.bm-all .bm-cats{max-height:42dvh;grid-template-columns:repeat(auto-fit,minmax(84px,1fr))}
    #bm.bm-all .bm-cats button{flex-direction:row;flex-wrap:wrap}
    #bm.bm-all .bm-cats button span{font-size:11px}
    #bm[data-tab=furn]:not(.bm-all) .bm-cats button{min-width:0}
}
#bm .bm-head{flex-wrap:wrap;gap:6px}
#bm .bm-round{width:44px;height:44px}
#bm .bm-hist{margin-left:auto}
#bm .bm-hist button{min-width:44px;min-height:44px}
#bm .bm-seg button{min-height:44px}
@media(max-width:960px){
 #bm .bm-seg{min-width:0;flex:1}
 #bm .bm-seg button{padding:4px 7px}
 #bm .bm-seg button svg,#bm .bm-hist button span{display:none}
}
@media(max-width:630px),(max-height:560px) and (max-width:790px){
 #bm .bm-head{display:grid;grid-template-columns:1fr 44px 44px}
 #bm .bm-seg{grid-column:1;grid-row:2}
 #bm .bm-grid{grid-column:2/4;grid-row:2}
 #bm .bm-hist{grid-column:2/4;grid-row:2}
 #bm .bm-sections{grid-column:1;grid-row:1;justify-self:start}
 #bm [data-act=fold]{grid-row:1;grid-column:2}
 #bm [data-act=close]{grid-row:1;grid-column:3;justify-self:end}
}
@media (prefers-reduced-motion: reduce){#bm *,#bm{animation:none!important;transition:none!important}}
`;
    document.head.append(css);
})();
