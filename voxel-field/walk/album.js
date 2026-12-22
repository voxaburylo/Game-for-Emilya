'use strict';
// Находки (22.12.2026): игра молча помнит всё, что игрок поймал, вырастил, собрал и увидел. Собрал всю
// группу — подарок для дома (gifts.js). Окна, плитки в меню и всплывающих картинок нет: просьба 22.12.2026.
// Пять групп: рыба, огород, лес, звери, птицы. Старые находки засчитываются сразу.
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
    const album=createAlbum({known,
        store:{load:()=>JSON.parse(localStorage.getItem(storage)||'null'),save:s=>localStorage.setItem(storage,JSON.stringify(s))},
        onPage:p=>globalThis.WalkGifts?.add(p.gift)});
    setInterval(()=>{if(document.hidden)return;close=new Set(near());album.check();},1000);
    return album;
}
if(typeof module!=='undefined')module.exports={createAlbum,albumPages};
