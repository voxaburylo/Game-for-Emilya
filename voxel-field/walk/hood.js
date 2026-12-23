'use strict';

// Район домов (supabase/hoods.sql). Участков в одной комнате 44, поэтому комнат много:
// riverside, riverside-2, riverside-3… Район закреплён за аккаунтом навсегда по его участку.
//  - HomeHood.room  — район, который открыт сейчас (комната net.js, homestead.js, family.js);
//  - HomeHood.home  — свой район; если открыт другой, HomeHood.visiting === true (мы в гостях);
//  - HomeHood.ready — выполнится, когда район известен (walk.js ждёт его до createNet).
// Поход к другу в другой район: страница открывается заново с ?room=<район>&at=<участок>,
// «Домой» — без них. Город, стройка города, рынок и задания везде одни и те же.
//
// Участки во всех районах стоят на одних и тех же местах карты, а свой дом игра держит на
// устройстве. Чтобы в гостях он не смешался с домом друга, запись на устройство идёт через
// «вид из гостей» (guestStore): монеты, рюкзак и опыт сохраняются как всегда, а всё, что стоит
// на своей земле, лежит нетронутым до возвращения.
// Пока hoods.sql не вставлен, комната берётся из ?room=, как раньше.

const hoodRoom=/^riverside(-[1-9]\d*)?$/;
const roomParam=text=>(text||'riverside').toLowerCase().replace(/[^a-z0-9-]/g,'').slice(0,40)||'riverside';

// Записи о своей земле. Остальное в earth.v1 (монеты, инструменты, лес, карьер) — у игрока всегда с собой.
const hoodLand=['accessTerrain','landscape','walls','unfit','beds','projects','grades','ruts','rutBorn','pits','bare','scraped','loose','bulk','settling','cells','grid','pending','tyres'];
const hoodEarth='riverside.walk.earth.v1';
const hoodYard=/^riverside\.walk\.(furniture|orchard|farm|toys|stakes|woodshop|feeders|appliances)\.v1$|^riverside\.walk\.(homeplot\.v1$|house\.)/;
// raw — настоящее хранилище. Возвращает get/set/remove, какими их видит игра в гостях.
function guestStore(raw){
    const yard=new Map();
    let seen,view;
    const parse=t=>{try{return JSON.parse(t);}catch{return null;}};
    function get(key){
        if(hoodYard.test(key))return yard.get(key)??null;
        const text=raw.getItem(key);
        if(key!==hoodEarth||text===null)return text;
        if(text!==seen){   // первый раз или записала другая вкладка
            const d=parse(text);if(d)for(const k of hoodLand)delete d[k];
            seen=text;view=d?JSON.stringify(d):text;
        }
        return view;
    }
    function set(key,value){
        value=String(value);
        if(hoodYard.test(key)){yard.set(key,value);return;}
        if(key!==hoodEarth){raw.setItem(key,value);return;}
        const d=parse(value),home=parse(raw.getItem(key))||{};
        if(!d)return;
        for(const k of hoodLand)if(Object.hasOwn(home,k))d[k]=home[k];else delete d[k];
        const text=JSON.stringify(d);
        raw.setItem(key,text);seen=text;view=value;
    }
    return {get,set,remove(key){if(hoodYard.test(key))yard.delete(key);else raw.removeItem(key);}};
}

function createHomeHood({raw,search='',install=()=>{},go=()=>{},pause=ms=>new Promise(r=>setTimeout(r,ms))}){
    const KEY='riverside.walk.hood.v1';
    const params=new URLSearchParams(search);
    const asked=params.has('room')?roomParam(params.get('room')):null,at=params.get('at')||null;
    const parse=text=>{try{return JSON.parse(text);}catch{return null;}};
    const read=()=>{const d=parse(raw.getItem(KEY));return d&&hoodRoom.test(d.room)?d:null;};
    let client=null,uid=null,home=null,room=asked||'riverside',sure=true,works=null,started=null,done;
    const ready=new Promise(r=>{done=r;});
    const missing=e=>e&&(['PGRST202','42883','42P01'].includes(e.code)||/schema cache|does not exist/i.test(e.message||''));
    function keep(d){try{raw.setItem(KEY,JSON.stringify(d));}catch{}}
    const localPlots=()=>{const d=parse(raw.getItem('riverside.walk.homeplot.v1'));return Array.isArray(d?.mine)?d.mine.filter(p=>typeof p==='string').slice(0,4):[];};
    async function rpc(name,args){
        const {data,error}=await client.rpc(name,args);
        if(missing(error)){works=false;return null;}
        if(error)throw new Error(error.message||'нет связи');
        works=true;return data;
    }
    // Спросить сервер, где мой район. null — на сервере районов ещё нет.
    async function join(more={}){
        const old=read(),d=await rpc('hood_join',{p_room:asked&&hoodRoom.test(asked)?asked:old?.room||null,p_want:localPlots(),p_friend:null,...more});
        if(!d||!hoodRoom.test(d.room))return null;
        keep({room:d.room,uid,plots:old?.uid===uid&&old.room===d.room?old.plots||[]:[]});
        return d.room;
    }
    async function begin(account){
        client=account?.client||null;uid=account?.signedIn?account.id:null;
        if(asked&&!hoodRoom.test(asked)){works=false;return;}   // своя комната по ссылке ?room=…: как раньше
        const old=read();
        if(!uid){
            // Гость: живёт там, где построился; без дома — в районе из ссылки друга.
            home=old&&!old.uid?old.room:localPlots().length?'riverside':asked||'riverside';
            if(home!=='riverside'&&!old)keep({room:home,uid:null,plots:[]});
        }else if(old?.uid===uid&&old.plots?.length)home=old.room;
        else{
            try{home=await Promise.race([join(),pause(6000).then(()=>{throw new Error('timeout');})]);}
            catch(e){console.warn('hood',e.message);sure=false;home=old?.uid===uid?old.room:'riverside';}
            if(works===false){home=null;return;}
        }
        room=asked||home;
        if(visiting())install(guestStore(raw));
    }
    const visiting=()=>!!home&&home!==room;
    // Перезапуск в своём районе. flush — сначала отдать серверу всё несохранённое.
    function url(to,plot){
        const p=new URLSearchParams(search);
        p.delete('room');p.delete('at');
        if(to){p.set('room',to);if(plot)p.set('at',plot);}
        return '?'+p;
    }
    async function leave(to,plot){
        try{await Promise.race([globalThis.Progress?.saveAll?.(4000),pause(4500)]);}catch{}
        go(url(to,plot));
    }
    return {
        raw,ready,at,
        get room(){return room;},get home(){return home;},get visiting(){return visiting();},
        // Лавки свои у каждого района: мест под дело на карте всего полтора десятка.
        get shops(){return home||room;},
        get plots(){return read()?.plots||[];},
        // Известно ли серверу, что такое районы.
        get works(){return !!works||!!home&&!!uid&&works!==false;},
        start(account){return started||=begin(account).catch(e=>console.warn('hood',e)).then(()=>{done(room);});},
        // Вошли без ответа сервера: участков не показываем, пока не узнаем свой район.
        async check(){
            if(sure||!uid)return;
            const got=await join();
            sure=true;
            if(got&&got!==home)go(url(asked&&asked!==got?asked:null,at));
        },
        // Свои участки: по ним при следующем входе сервер не спрашиваем.
        remember(plots){
            if(!uid||visiting()||works===false||!hoodRoom.test(room))return;
            const old=read(),next={room,uid,plots:[...plots].sort()};
            if(JSON.stringify(old)!==JSON.stringify(next))keep(next);
        },
        // Мест в районе не осталось, а участка нет — сервер даст другой район.
        async rejoin(more){
            if(!uid||visiting()||works===false)return false;
            const got=await join(more);
            if(!got||got===room)return false;
            go(url(null));return true;
        },
        friends:async()=>uid&&works!==false?((await rpc('home_friend_list'))||[]).filter(f=>hoodRoom.test(f?.room)&&Array.isArray(f.plots)):[],
        visit(to,plot){if(to===home)return leave(null);if(hoodRoom.test(to))return leave(to,/^[a-z0-9-]{4,12}$/.test(plot||'')?plot:null);},
        goHome(){return leave(null);},
        // Ссылка «Пригласить»: друг попадёт в тот же район.
        get invite(){return room==='riverside'&&!works?'':'?room='+room;},
    };
}

if(typeof window!=='undefined'&&typeof localStorage!=='undefined'){
    const real=localStorage,proto=Object.getPrototypeOf(real),{getItem,setItem,removeItem}=proto;
    const raw={getItem:k=>getItem.call(real,k),setItem:(k,v)=>setItem.call(real,k,v),removeItem:k=>removeItem.call(real,k),
        key:i=>real.key(i),get length(){return real.length;}};
    window.HomeHood=createHomeHood({raw,search:location.search,
        install(view){
            proto.getItem=function(k){return this===real?view.get(String(k)):getItem.call(this,k);};
            proto.setItem=function(k,v){return this===real?view.set(String(k),v):setItem.call(this,k,v);};
            proto.removeItem=function(k){return this===real?view.remove(String(k)):removeItem.call(this,k);};
        },
        go(query){
            try{sessionStorage.removeItem('riverside.return');sessionStorage.removeItem('riverside.homeReload');}catch{}
            location.assign(location.pathname+(query==='?'?'':query));
        }});
}
if(typeof module!=='undefined')module.exports={createHomeHood,guestStore,hoodLand};
