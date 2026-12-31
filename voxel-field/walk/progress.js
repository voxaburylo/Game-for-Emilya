'use strict';

// Прогресс игрока на сервере и отдельно у каждого аккаунта (supabase/progress.sql).
// Игра, как и раньше, хранит всё в localStorage этого устройства, а этот модуль:
//  - раз в 20 с (и при сворачивании; когда игроков сотни — реже, calm.js) отправляет на сервер изменившиеся записи: инструменты,
//    рюкзак, уровень, навыки, задания, кур, трактор, питомцев, крышу и всё остальное riverside.walk.*;
//  - при входе сверяет устройство с сервером: на новом телефоне прогресс приходит с сервера;
//  - второй игрок на том же планшете получает свои вещи, а вещи первого ждут его (stash);
//  - гость, который создал аккаунт, забирает всё с собой;
//  - одна игра на аккаунт и одна вкладка на устройство: там, где открыли позже, играют,
//    а прежняя показывает картинку с кнопкой ▶ «Играть здесь».
// Дом (стены, мебель, деревья) ведёт net.js, монеты — wallet.js. Их сюда не кладём.
function createProgress({rpc=null,store,session=Math.random().toString(36).slice(2,12),now=Date.now,wait=null}={}){
    const MARK='riverside.progress.v1',STASH='riverside.progress.stash.',OLD='riverside.progress.legacy',LOST='riverside.progress.lost';
    const EARTH='riverside.walk.earth.v1',WALLET='riverside.wallet.v1',GUEST='guest';
    const more=/^riverside\.(race\.v2$|clinic\.aid\.v1$|town\.(friend|started)\.v1|guest\.joy\.v1\.|quarry\.|hints\.seen$)/;
    // Записи игрока на устройстве: у каждого аккаунта свои.
    const own=key=>key.startsWith('riverside.walk.')||more.test(key)||key===WALLET;
    // Из них на сервер идут все, кроме общего дома и кошелька (их ведут net.js и wallet.js).
    const cloud=key=>own(key)&&key!==WALLET&&!/^riverside\.walk\.(furniture\.v1$|orchard\.v1$|house\.)/.test(key);
    const read=key=>{try{return store.getItem(key);}catch{return null;}};
    const parse=text=>{try{return JSON.parse(text);}catch{return null;}};
    const keys=test=>{const out=[];for(let i=0;i<store.length;i++){const k=store.key(i);if(k&&test(k))out.push(k);}return out;};
    const sum=text=>{let a=5381,b=52711;for(let i=0;i<text.length;i++){const c=text.charCodeAt(i);a=(a*33^c)>>>0;b=(b*31^c)>>>0;}return a.toString(36)+'.'+b.toString(36);};

    let mark=parse(read(MARK)),ready=false,busy=null,parked=false,cloudOff=!rpc;
    const keep=()=>store.setItem(MARK,JSON.stringify(mark));

    // Участок без стен (они в общем доме) и без мелких следов колёс.
    let earthRaw=null,earthSlim=null;
    function slim(key,raw){
        if(key!==EARTH)return raw;
        if(raw!==earthRaw){
            const d=parse(raw);
            if(d&&typeof d==='object')for(const k of ['landscape','walls','unfit','tyres','wildRuts'])delete d[k];
            earthRaw=raw;earthSlim=d?JSON.stringify(d):raw;
        }
        return earthSlim;
    }
    // Участок с сервера: стены и пол оставляем здешние (net.js сверит их с базой), монеты тоже,
    // если кошелёк этого аккаунта уже есть на устройстве.
    function full(key,text){
        if(key!==EARTH)return text;
        const d=parse(text),here=parse(read(EARTH));
        if(!d||!here)return text;
        for(const k of ['landscape','walls','unfit'])if(here[k])d[k]=here[k];
        const w=parse(read(WALLET));
        if(w?.uid===mark?.uid&&Number.isSafeInteger(here.family?.coins)&&d.family)d.family.coins=here.family.coins;
        return JSON.stringify(d);
    }
    function snapshot(){
        const out={};
        for(const k of keys(cloud)){const v=read(k);if(v!==null)out[k]=slim(k,v);}
        return out;
    }
    const score=earth=>{const f=parse(earth||'')?.family;return Number.isFinite(f?.xp)?f.xp:-1;};

    // ---------- чьи записи лежат на устройстве ----------
    const take=()=>Object.fromEntries(keys(own).map(k=>[k,read(k)]));
    function put(items){
        for(const k of keys(own))if(!Object.hasOwn(items,k))store.removeItem(k);
        for(const [k,v] of Object.entries(items))store.setItem(k,v);
        earthRaw=null;
    }
    // Меняет записи одного игрока на записи другого. Возвращает, поменялось ли что-то.
    // hasCloud: true — у аккаунта есть прогресс на сервере, false — нет, null — неизвестно.
    function swap(uid,{born=0,hasCloud=null}={}){
        if(mark?.uid===uid)return false;
        if(!mark){
            // Первый запуск новой версии: чьё это было, не знаем. Остаётся тому, кто вошёл,
            // а копия ждёт других старых аккаунтов, которые играли на этом устройстве.
            const items=take();
            const copy=JSON.stringify({at:now(),uid,items});
            if(Object.keys(items).length&&copy.length<1e6)try{store.setItem(OLD,copy);}catch{}
            mark={uid,rev:0,base:{}};keep();return false;
        }
        const back=parse(read(STASH+uid));
        // Гость создал аккаунт: всё, что он сделал, идёт с ним.
        if(mark.uid===GUEST&&!back&&!hasCloud){mark={uid,rev:0,base:{}};keep();return false;}
        const items=take(),was=mark,old=parse(read(OLD)),pack=JSON.stringify({at:now(),mark,items});
        try{store.setItem(STASH+was.uid,pack);}
        catch{
            // Мало места: сначала выбрасываем запасные копии. Не помогло — чужое не трогаем.
            store.removeItem(LOST);store.removeItem(OLD);
            try{store.setItem(STASH+was.uid,pack);}catch{return null;}
        }
        let next={};
        if(back){next=back.items||{};mark=back.mark||{uid,rev:0,base:{}};}
        else{
            if(uid!==GUEST&&!hasCloud&&old?.items&&old.uid!==uid&&born&&born<old.at)next=old.items;
            mark={uid,rev:0,base:{}};
        }
        try{put(next);keep();}
        catch{mark=was;try{put(items);keep();}catch{}return null;}
        store.removeItem(STASH+uid);
        return true;
    }

    // ---------- сверка с сервером ----------
    // Для каждой записи знаем отпечаток последней общей версии (base). Поменялась только на одной
    // стороне — берём её. На обеих — ту сторону, где больше опыта у героя; проигравшая копия остаётся.
    function merge(server){
        const local=snapshot(),lost={},base={};
        const localWins=score(local[EARTH])>score(server[EARTH]);
        let changed=false;
        for(const k of new Set([...Object.keys(local),...Object.keys(server)])){
            if(!cloud(k))continue;
            const l=local[k],s=typeof server[k]==='string'?server[k]:undefined;
            const hl=l===undefined?undefined:sum(l),hs=s===undefined?undefined:sum(s);
            // Сервер записал наше, а ответ до нас не дошёл (обрыв, закрыли игру): это та же наша версия.
            const was=hs!==undefined&&mark.sent?.[k]?.includes(hs)?hs:mark.base[k];
            if(hs!==undefined)base[k]=hs;
            if(hl===hs||hs===was||(hl!==was&&localWins))continue;
            if(hl!==was)lost[k]=l??null;
            if(s===undefined)store.removeItem(k);else store.setItem(k,full(k,s));
            changed=true;
        }
        if(Object.keys(lost).length)try{store.setItem(LOST,JSON.stringify({at:now(),items:lost}));}catch{}
        earthRaw=null;mark.base=base;delete mark.sent;
        return changed;
    }
    async function call(name,args){
        const {data,error}=await rpc(name,args);
        if(error){
            // Таблицы на сервере ещё нет: играем, как раньше, только на устройстве.
            if(['PGRST202','42883','42P01'].includes(error.code)||/schema cache|does not exist/i.test(error.message||''))cloudOff=true;
            throw error;
        }
        return data;
    }
    const limit=(job,ms)=>ms&&wait?Promise.race([job,wait(ms).then(()=>{throw new Error('timeout');})]):job;
    // Вход аккаунта. true — записи поменялись, игру нужно начать с ними (перезагрузить страницу).
    async function open(uid,{born=0,ms=0}={}){
        let got=null;
        if(rpc)try{got=await limit(call('progress_open',{p_session:session,p_known:mark?.uid===uid?mark.rev:0}),ms);}catch{}
        // Сервер молчит, а на устройстве записи гостя: чьи они, решим при следующем входе.
        if(!got&&!cloudOff&&mark?.uid===GUEST)return false;
        const swapped=swap(uid,{born,hasCloud:got?got.rev>0:null});
        if(swapped===null){mark=null;return false;}   // без отметки ничего не отправляем
        if(!got)return swapped;
        let changed=false;
        if(got.data){changed=merge(got.data);mark.rev=got.rev;keep();}
        else if(got.rev===0){mark.rev=0;mark.base={};keep();}   // на сервере пусто: отправим всё
        ready=true;
        return swapped||changed;
    }
    function guest(){return !!swap(GUEST);}

    // Что изменилось с последней общей версии.
    function changes(){
        const all=snapshot(),set={},sums={};
        for(const [k,v] of Object.entries(all)){sums[k]=sum(v);if(sums[k]!==mark.base[k])set[k]=v;}
        return {set,sums,del:Object.keys(mark.base).filter(k=>!Object.hasOwn(all,k))};
    }
    // Отпечатки того, что ушло без ответа: по ним при входе узнаём свою же запись (merge).
    function noteSent(set,sums){
        const sent=mark.sent||={};
        for(const k of Object.keys(set))sent[k]=[...(sent[k]||[]).filter(h=>h!==sums[k]),sums[k]].slice(-4);
        try{keep();}catch{}
    }
    // Игру сворачивают или закрывают. Отправляем сейчас, даже если прошлая отправка ещё идёт: после
    // закрытия дождаться её некому. Большое делим: мелкие записи уходят запросом, который
    // браузер доставит и после закрытия (предел 64 КБ), крупные — следом обычным.
    const SMALL=40000;
    function leave(){
        if(parked||cloudOff||!mark||mark.uid===GUEST)return Promise.resolve(false);
        if(!ready)return save();
        if(!busy){const job=send(true);busy=job.finally(()=>{busy=null;});return job;}
        const {set,sums,del}=changes();
        if(!Object.keys(set).length&&!del.length)return Promise.resolve(true);
        noteSent(set,sums);
        // base не трогаем: какой из двух запросов сервер выполнит последним, неизвестно, и если
        // игра останется открытой, следующая отправка повторит эти записи.
        return Promise.all(parts(set,del).map(([s,d])=>call('progress_save',{p_session:session,p_set:s,p_del:d}))).then(()=>true,()=>false);
    }
    function parts(set,del){
        const size=v=>new TextEncoder().encode(JSON.stringify(v)).length;   // запись едет строкой внутри JSON
        const small={},big={};let room=SMALL;
        for(const [k,v] of Object.entries(set).sort((a,b)=>a[1].length-b[1].length)){
            const n=v.length>SMALL?Infinity:size(v)+k.length+8;
            if(n<=room){small[k]=v;room-=n;}else big[k]=v;
        }
        const out=[];
        if(Object.keys(small).length||del.length)out.push([small,del]);
        if(Object.keys(big).length)out.push([big,[]]);
        return out;
    }
    // Отправить изменения. true — на сервере всё свежее, false — не получилось.
    function save(){
        if(busy)return busy.then(()=>save());
        const job=send();busy=job.finally(()=>{busy=null;});
        return job;
    }
    async function send(leaving=false){
        if(parked||cloudOff||!mark||mark.uid===GUEST)return false;
        try{
            if(!ready){
                // Вошли без связи. Сервер ответил: если там то же, что мы знали, продолжаем,
                // а если новее (играли на другом устройстве) — сверимся при перезапуске.
                const got=await call('progress_open',{p_session:session,p_known:mark.rev});
                if(got.rev!==mark.rev){park('newer');return false;}
                ready=true;
            }
            const {set,sums,del}=changes();
            if(!Object.keys(set).length&&!del.length)return true;
            noteSent(set,sums);
            const all=await Promise.all((leaving?parts(set,del):[[set,del]]).map(([s,d])=>call('progress_save',{p_session:session,p_set:s,p_del:d})));
            if(all.some(r=>r?.taken)){park('device');return false;}
            if(!all.every(r=>Number.isSafeInteger(r?.rev))||parked)return false;
            mark.rev=Math.max(...all.map(r=>r.rev));mark.base=sums;delete mark.sent;
            try{keep();}catch{}
            return true;
        }catch{return false;}
    }

    // ---------- игра открыта в другом месте ----------
    const TAB='riverside.tab';
    let onPark=null;
    function park(why){if(parked)return;parked=true;onPark?.(why);}
    function claimTab(){try{store.setItem(TAB,session);}catch{}}
    // Другая вкладка этого же браузера стала главной?
    function lostTab(){
        if(parked)return true;
        const t=read(TAB);
        if(t===null||t===session)return false;
        park('tab');return true;
    }
    return {open,guest,save,leave,own,claimTab,lostTab,park,snapshot,set onPark(f){onPark=f;},
        get parked(){return parked;},get cloud(){return ready&&!cloudOff;},get cloudOff(){return cloudOff;},get mark(){return mark;}};
}

if(typeof window!=='undefined'&&typeof localStorage!=='undefined'){
    const wait=ms=>new Promise(r=>setTimeout(r,ms));
    const Progress={
        inner:null,signed:false,
        make(client){return this.inner||=createProgress({store:globalThis.HomeHood?.raw||localStorage,wait,   // в гостях сохраняем настоящие записи
            rpc:client?(name,args)=>client.rpc(name,args):null});},
        // account.js зовёт до выбора героя и до загрузки мира. true — страница перезагружается с нужными записями.
        async enter(client,user){
            const p=this.make(client);p.claimTab();this.signed=!!user;
            let changed=false;
            try{changed=user?await p.open(user.id,{born:Date.parse(user.created_at)||0,ms:navigator.onLine===false?1500:7000}):client?p.guest():false;}
            catch(e){console.warn('progress',e);}
            if(user){
                // Сервер отвечает дольше 4 секунд или с ошибкой — ему тяжело: следующий раз позже (не реже раза в минуту).
                const tick=async()=>{
                    if(p.parked||p.cloudOff)return true;
                    globalThis.Calm?.load(client);
                    const start=performance.now(),ok=await p.save();
                    return ok&&performance.now()-start<4000;
                };
                const calm=globalThis.Calm;
                if(calm)calm.every(()=>calm.hint.saveEvery*1000,tick,{longest:3});else setInterval(tick,20000);
                const leave=()=>{if(!p.parked)p.leave();};
                addEventListener('pagehide',leave);
                document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden')leave();});
            }
            if(!changed)return false;
            // Навыки и ещё кое-что читаются при загрузке страницы. Перезагружаем не чаще раза в 20 с.
            let last=0;try{last=+sessionStorage.getItem('riverside.progress.reload')||0;sessionStorage.setItem('riverside.progress.reload',String(Date.now()));}catch{}
            if(Date.now()-last<20000)return false;
            location.reload();return true;
        },
        lostTab(){return !!this.inner?.lostTab();},
        get parked(){return !!this.inner?.parked;},
        // «Сохранить»: дом, монеты и прогресс. true — всё на сервере, false — только на устройстве.
        async saveAll(ms=6000){
            const p=this.inner;
            if(!this.signed||!p||p.parked)return false;
            const all=Promise.all([globalThis.walkSaveHouse?.()??false,globalThis.Wallet?.sync?.()??false,p.save()]).then(r=>r.every(Boolean));
            return Promise.race([all.catch(()=>false),wait(ms).then(()=>false)]);
        }
    };
    window.Progress=Progress;
    const p=Progress.make;
    Progress.make=function(client){
        const fresh=!this.inner,inner=p.call(this,client);
        if(fresh)inner.onPark=why=>parkGame(inner,why);
        return inner;
    };
    addEventListener('storage',e=>{if(e.key==='riverside.tab'&&e.newValue)Progress.lostTab();});
    document.addEventListener('visibilitychange',()=>{if(!document.hidden)Progress.lostTab();});

    // Эта вкладка больше не главная: ничего не пишет и показывает одну картинку с кнопкой.
    function parkGame(inner,why){
        globalThis.Wallet?.inner?.stop();
        const lock=()=>{
            const proto=Object.getPrototypeOf(localStorage),{setItem,removeItem}=proto;
            proto.setItem=function(k,v){if(this!==localStorage||!inner.own(String(k)))return setItem.call(this,k,v);};
            proto.removeItem=function(k){if(this!==localStorage||!inner.own(String(k)))return removeItem.call(this,k);};
            dispatchEvent(new Event('walk:parked'));
        };
        // 31.12.2026: играют на другом устройстве, а здесь дом меняли без связи. Сначала отдаём эти правки
        // (net.js сведёт их с базой), иначе они ждали бы, пока это устройство откроют снова.
        // Другая вкладка пишет в ту же память — тогда замолкаем сразу.
        if(why!=='tab'&&globalThis.walkSaveHouse)Promise.race([globalThis.walkSaveHouse(true).catch(()=>{}),wait(8000)]).then(lock);else lock();
        const css=document.createElement('style');css.textContent=`
#game-parked{border:0;border-radius:24px;padding:22px 26px;background:#fbfaf5;text-align:center;box-shadow:0 8px 30px #0006}
#game-parked::backdrop{background:#16281fcc}
#game-parked .gp-pic{font-size:64px;line-height:1.15;display:flex;align-items:center;justify-content:center;gap:10px}
#game-parked .gp-pic i{font-style:normal;font-size:34px;color:#2f7d4f}
#game-parked p{margin:8px 0 14px;font:600 15px system-ui;color:#24302a}
html body #game-parked button{width:100%;min-height:76px;font:800 34px system-ui;border-radius:18px;border:0;background:#2f7d4f;color:#fff;box-shadow:0 4px 0 #1f5c38;cursor:pointer}`;
        document.head.append(css);
        const box=document.createElement('dialog');box.id='game-parked';
        const pic=Object.assign(document.createElement('div'),{className:'gp-pic'});
        pic.append('🎮',Object.assign(document.createElement('i'),{textContent:'➜'}),'📱');pic.setAttribute('aria-hidden','true');
        const text=Object.assign(document.createElement('p'),{textContent:'Игра открыта в другом месте'});
        const go=Object.assign(document.createElement('button'),{type:'button',textContent:'▶',title:'Играть здесь'});
        go.setAttribute('aria-label','Играть здесь');go.onclick=()=>location.reload();
        box.append(pic,text,go);box.addEventListener('cancel',e=>e.preventDefault());
        document.body.append(box);box.showModal();
    }
}
if(typeof module!=='undefined')module.exports={createProgress};
