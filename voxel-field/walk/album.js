'use strict';
// Альбом находок (22.12.2026): книга с картинками всего, что можно найти в игре. Пока не найдено —
// серая тень, нашёл — картинка стала цветной. Пять страниц: рыба, огород, лес, звери, птицы.
// Собрал страницу целиком — подарок для дома (gifts.js). Времени нет: альбом ждёт сколько угодно.
// Всё, что игрок уже ловил, выращивал и собирал раньше, попадает в альбом сразу.
// Открывается плиткой в меню ☰ и касанием картинки новой находки.
// Снимки зверей и птиц — модели самой игры (tools/icon-studio, группа album).
const albumPages=[
    {id:'fish',pic:'../ui/toys/fish.webp',name:'Рыбы',gift:'chinese_cabinet',
        items:['roach','perch','crucian','bream','carp','trout','pike','zander','salmon','catfish'],art:id=>'models/catch-'+id+'.webp'},
    {id:'garden',pic:'icons/garden/harvest.webp',name:'Грядки',gift:'gallinera_table',
        items:['carrot','lettuce','tomato','cabbage','wheat','cucumber','peas','beet','garlic','pepper','strawberry','raspberry','corn','eggplant','zucchini','sunflower','pumpkin','watermelon'],art:id=>'models/harvest-'+id+'.png'},
    {id:'forest',pic:'icons/wild/porcini.webp',name:'Лес',gift:'vintage_day_bed',
        items:['bilberry','flowers','apple','pear','chanterelle','boletus','porcini','amanita'],art:id=>id==='amanita'?'icons/wild/amanita.webp':'models/harvest-'+id+'.png'},
    {id:'animals',pic:'icons/album/fox.webp',name:'Звери',gift:'GothicCommode_01',
        items:['horse','deer','stag','fox','husky','wolf','bear'],art:id=>'icons/album/'+id+'.webp'},
    {id:'birds',pic:'icons/album/drake.webp',name:'Птицы',gift:'Chandelier_01',
        items:['sparrow','pigeon','crow','starling','duck','drake'],art:id=>'icons/album/'+id+'.webp'}
];

// Что найдено. known(page,id) — есть ли находка в игре прямо сейчас; onFind и onPage — новости.
function createAlbum({store,known,onFind=()=>{},onPage=()=>{},pages=albumPages}){
    let saved=null;try{saved=store.load();}catch{}
    const found=new Set(Array.isArray(saved?.found)?saved.found:[]),gifts=new Set(Array.isArray(saved?.gifts)?saved.gifts:[]);
    let first=!saved;
    const save=()=>{try{store.save({found:[...found],gifts:[...gifts]});}catch{}};
    const key=(p,id)=>p.id+':'+id;
    const view=p=>({page:p,done:p.items.filter(id=>found.has(key(p,id))).length,all:p.items.length});
    function check(){
        const fresh=[];
        for(const p of pages)for(const id of p.items){
            if(found.has(key(p,id))||!known(p.id,id))continue;
            found.add(key(p,id));fresh.push([p,id]);
        }
        const full=pages.filter(p=>!gifts.has(p.id)&&p.items.every(id=>found.has(key(p,id))));
        for(const p of full)gifts.add(p.id);
        if(fresh.length||full.length||first)save();
        // При первом запуске старые находки ложатся в альбом молча, а не двадцатью сообщениями.
        if(!first)for(const [p,id] of fresh)onFind(p,id);
        first=false;
        for(const p of full)onPage(p);
        return fresh.length;
    }
    // Находка из другой части игры (например, с рынка): альбом сам не видит её в рюкзаке.
    function collect(pageId,id){
        const p=pages.find(q=>q.id===pageId);if(!p||!p.items.includes(id)||found.has(key(p,id)))return false;
        found.add(key(p,id));save();onFind(p,id);check();return true;
    }
    return {pages,check,collect,view,has:(p,id)=>found.has(p+':'+id),get total(){return found.size;}};
}

// Живой альбом: quests — счётчики заданий, earth — рюкзак, near() — кто рядом с жителем.
function startAlbum({earth,quests,near=()=>[]}){
    const storage='riverside.walk.album.v1',family=earth.family;
    let close=new Set();
    const known=(page,id)=>{
        const got=quests.state.got||{};
        if(page==='fish')return earth.quantity(id)+(family.fishUsed?.[id]||0)>0;
        if(id==='amanita')return (quests.state.counts?.amanitaSeen||0)>0;
        if(page==='garden'||page==='forest')return (got[id]||0)>0||(family.harvest?.[id]||0)>0;
        return close.has(id);
    };
    const el=(tag,cls,text)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(text!==undefined)e.textContent=text;return e;};
    const pic=(src,cls)=>{const i=el('img',cls);i.alt='';i.loading='lazy';i.src=src;return i;};
    const css=el('style');css.textContent=`
#find-album{border:0;border-radius:22px;padding:0;width:min(620px,96vw);height:min(660px,92dvh);background:#fbf6e8;color:#24302a;overflow:hidden}
#find-album[open]{display:flex;flex-direction:column}
#find-album::backdrop{background:#14231bcc}
#find-album .al-tabs{display:flex;gap:6px;align-items:center;padding:10px;background:#efe6cd}
#find-album .al-tabs button{position:relative;flex:1 1 0;min-width:44px;max-width:92px;height:64px;padding:4px;border:3px solid transparent;border-radius:16px;background:#fbf6e8}
#find-album .al-tabs button[aria-selected=true]{border-color:#2f7a52;background:#fff}
#find-album .al-tabs img{width:100%;height:100%;object-fit:contain}
#find-album .al-tabs b{position:absolute;right:-4px;top:-6px;width:24px;height:24px;border-radius:50%;background:#2f7a52;color:#fff;font:900 15px/24px system-ui;text-align:center}
#find-album .al-close{flex:none!important;width:48px;min-width:48px!important;height:48px!important;margin-left:auto;border-radius:50%!important;font-size:26px;color:#24302a}
#find-album .al-page{flex:1;overflow:auto;padding:14px;display:grid;grid-template-columns:repeat(auto-fill,minmax(96px,1fr));gap:12px;align-content:start}
#find-album .al-item{aspect-ratio:1;display:grid;place-items:center;border-radius:18px;background:#f1e9d3;border:2px dashed #cfc3a0}
#find-album .al-item.on{background:#fff;border:2px solid #9fcf86}
#find-album .al-item img{width:82%;height:82%;object-fit:contain}
#find-album .al-item:not(.on) img{filter:brightness(0);opacity:.2}
/* У снимков из фотостудии есть фон: вместо силуэта — бледная серая картинка. */
#find-album .al-item:not(.on) img[src^="icons/"]{filter:grayscale(1) contrast(1.15);opacity:.38;mix-blend-mode:multiply}
#find-album .al-foot{display:flex;align-items:center;gap:12px;padding:10px 16px;background:#efe6cd}
#find-album .al-foot progress{flex:1;height:16px;accent-color:#4f9a43}
#find-album .al-gift{position:relative;width:68px;height:68px;border-radius:16px;background:#fff6d8;border:3px solid #f2b417;display:grid;place-items:center}
#find-album .al-gift img{width:54px;height:54px;object-fit:contain}
#find-album .al-gift b{position:absolute;right:-8px;top:-8px;width:26px;height:26px;border-radius:50%;background:#2f7a52;color:#fff;font:900 16px/26px system-ui;text-align:center}
#album-pop{position:fixed;left:50%;top:calc(var(--hud-top,10px) + 62px);z-index:5;transform:translateX(-50%);display:flex;align-items:center;gap:8px;padding:4px 10px 4px 6px;border:3px solid #f2b417;border-radius:18px;background:#fbf6e8;box-shadow:0 8px 26px #0005;animation:al-pop .45s ease-out}
#album-pop img{width:52px;height:52px;object-fit:contain}#album-pop .al-book{width:30px;height:30px}
@media(max-width:400px){#find-album .al-tabs{gap:3px}#find-album .al-tabs button{min-width:36px;padding:2px}}
@keyframes al-pop{from{transform:translateX(-50%) scale(.5);opacity:0}}
@media(prefers-reduced-motion:reduce){#album-pop{animation:none}}`;
    document.head.append(css);
    const dlg=el('dialog');dlg.id='find-album';dlg.setAttribute('aria-label','Альбом находок');document.body.append(dlg);
    dlg.addEventListener('click',e=>{if(e.target===dlg)dlg.close();});
    let tab='fish';
    const queue=[];let shown=null,wait=0;
    function next(){
        if(shown||!queue.length)return;
        // Открыто окно — находка подождёт, чтобы не закрывать его собой.
        if(document.querySelector(':is(dialog,#life-menu)[open],:is(#goals-panel,#hero-panel,#landscape-menu,#economy-panel,#skills-panel,#cell-actions,#pet-panel,#animal-panel,#farm-panel,#friends-panel,#family-panel,#object-acts,#roof-panel,#build-bar):not([hidden])')){clearTimeout(wait);wait=setTimeout(next,700);return;}
        const [src,page]=queue.shift(),b=shown=el('button');b.type='button';b.id='album-pop';b.title='Новая находка';b.setAttribute('aria-label',b.title);
        b.append(pic(src),pic('icons/pics/magnifier.webp','al-book'));
        const done=()=>{b.remove();shown=null;setTimeout(next,250);};
        const timer=setTimeout(done,3200);
        b.onclick=()=>{clearTimeout(timer);queue.length=0;done();open(page);};
        document.body.append(b);
    }
    const album=createAlbum({known,
        store:{load:()=>JSON.parse(localStorage.getItem(storage)||'null'),save:s=>localStorage.setItem(storage,JSON.stringify(s))},
        onFind:(p,id)=>{queue.push([p.art(id),p.id]);next();},
        onPage:p=>{globalThis.WalkGifts?.add(p.gift);queue.push(['icons/furniture/'+p.gift+'.webp',p.id]);next();}});
    function draw(){
        const p=album.pages.find(q=>q.id===tab),v=album.view(p);
        const tabs=el('div','al-tabs');tabs.setAttribute('role','tablist');
        for(const q of album.pages){
            const b=el('button'),w=album.view(q);b.type='button';b.setAttribute('role','tab');b.setAttribute('aria-selected',String(q.id===tab));
            b.title=q.name;b.setAttribute('aria-label',q.name+' · '+w.done+'/'+w.all);b.append(pic(q.pic));if(w.done===w.all)b.append(el('b','','✓'));
            b.onclick=()=>{tab=q.id;draw();};tabs.append(b);
        }
        const x=el('button','al-close','×');x.type='button';x.setAttribute('aria-label','Закрыть');x.onclick=()=>dlg.close();tabs.append(x);
        const page=el('div','al-page');
        for(const id of p.items){const c=el('div','al-item'+(album.has(p.id,id)?' on':''));c.append(pic(p.art(id)));page.append(c);}
        const foot=el('div','al-foot'),bar=el('progress'),gift=el('div','al-gift');
        bar.max=v.all;bar.value=v.done;gift.append(pic('icons/furniture/'+p.gift+'.webp'));if(v.done===v.all)gift.append(el('b','','✓'));
        foot.append(pic(p.pic),bar,gift);foot.firstChild.style.cssText='width:40px;height:40px;object-fit:contain';
        dlg.replaceChildren(tabs,page,foot);
    }
    function open(page){if(page)tab=page;album.check();draw();if(!dlg.open)dlg.showModal();}
    function addTile(){
        const card=document.querySelector('#life-menu>.life-card');if(!card||document.getElementById('album-open'))return;
        const b=el('button',null,'Альбом');b.type='button';b.id='album-open';b.dataset.art='town-market';b.style.setProperty('--sheet','url('+new URL('icons/pics/magnifier.webp',document.baseURI).href+')');b.title='Альбом находок';
        b.onclick=()=>{const m=document.getElementById('life-menu');if(m)m.open=false;open();};card.append(b);
    }
    addTile();
    setInterval(()=>{if(document.hidden)return;close=new Set(near());album.check();},1000);
    return Object.assign(album,{open});
}
if(typeof module!=='undefined')module.exports={createAlbum,albumPages};
