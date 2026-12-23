'use strict';

// Монеты аккаунта на сервере (supabase/wallet.sql).
// Игра по-прежнему меняет earth.family.coins у себя, как раньше, а этот модуль раз в ~15 с
// отправляет на сервер РАЗНИЦУ «было → стало» и получает обратно баланс сервера.
// Монеты не менялись — спрашивает баланс раз в минуту.
//  - Новый телефон или очищенный браузер: при входе монеты приходят с сервера.
//  - Два устройства одного аккаунта не затирают друг друга: каждое шлёт свою разницу.
//  - Ответ сервера пропал по дороге (обрыв, 5xx, закрыли игру): сначала спрашиваем баланс и узнаём,
//    дошла ли разница (pending), иначе она посчиталась бы дважды.
//  - Монеты, заработанные без связи, запоминаются (riverside.wallet) и уходят при следующей связи.
//  - Покупка в чужой лавке списывается прямо на сервере и сама приезжает сюда.
// Без аккаунта (гость, ?online=0) ничего не меняется: монеты только на устройстве.
// Копилка (21.12) тоже на сервере, рядом с монетами: wallet_piggy(перевод, копилка_устройства).
// Проценты считает сервер по своему времени. Копилка устройства переносится один раз, и только
// аккаунту, которому отданы монеты устройства (CLAIM) — второй аккаунт её не видит.
function createWallet({rpc,store=globalThis.localStorage,every=15000,timers=globalThis,piggy=null,repeat=null,now=Date.now}={}){
    const STATE='riverside.wallet.v1',CLAIM='riverside.wallet.claimed';
    let earth=null,uid=null,base=null,busy=false,timer=null,cut=0,stopped=false,pending=null,asked=0;
    const read=key=>{try{return store.getItem(key);}catch{return null;}};
    const write=(key,value)=>{try{store.setItem(key,value);}catch{}};
    function remember(){write(STATE,JSON.stringify(pending===null?{uid,base}:{uid,base,pending}));}
    // Баланс сервера сдвинулся от прежней базы в сторону неподтверждённой отправки: значит, она дошла
    // (заработок мог прийти не весь: сервер срезает слишком быстрый).
    const arrived=(coins,from,sent)=>sent>from?coins>from&&coins<=sent:coins<from&&coins>=sent;
    function setCoins(n,move=0){
        n=Math.max(0,Math.round(n));
        if(earth.family.coins!==n){
            // Монеты, пришедшие с сервера (вход на новом устройстве, траты с другого телефона),
            // не заработаны здесь: задания (quests.js) вычитают этот сдвиг и не дают за него «Богача».
            // Перевод в копилку и обратно (move) — свои деньги, не сдвиг: копилку задания считают отдельно.
            globalThis.walletServerShift=(globalThis.walletServerShift||0)+n-earth.family.coins+move;
            earth.family.coins=n;earth.touch?.();
        }
    }
    async function call(name,args){
        const res=await rpc(name,args);
        if(res?.error)throw res.error;
        return res?.data;
    }
    async function attach(e,id){
        if(!e||!id||earth)return false;
        earth=e;uid=id;
        let saved=null;try{saved=JSON.parse(read(STATE));}catch{}
        const claimed=read(CLAIM);
        const claim=!claimed||claimed===uid,start=earth.family.coins;
        for(let attempt=0;;attempt++){
            if(stopped)return false;
            const sent=earth.family.coins;
            try{
                const res=await call('wallet_open',{p_device:sent,p_claim:claim});
                if(!Number.isSafeInteger(res?.coins))throw new Error('wallet');
                if(claim)write(CLAIM,uid);
                const during=earth.family.coins-sent;
                // То, что накопилось на этом устройстве с прошлой связи (тот же аккаунт), не теряем.
                // Кошелёк не отвечал, а игрок уже играл: заработанное за это время тоже его.
                const known=saved?.uid===uid&&Number.isSafeInteger(saved.base);
                // Последняя отправка перед закрытием игры дошла, а ответа мы не видели.
                const from=known&&Number.isSafeInteger(saved.pending)&&arrived(res.coins,saved.base,saved.pending)?saved.pending:saved?.base;
                const offline=res.created?(claim?0:sent-start):known?sent-from:sent-start;
                base=res.coins;
                setCoins(res.coins+offline+during);
                remember();
                break;
            }catch{
                // 22.12: раньше после 6 неудач (30 с) кошелёк молчал до перезахода. Теперь пробуем раз в полминуты.
                await new Promise(r=>timers.setTimeout(r,Math.min(30000,2000*(attempt+1))));
            }
        }
        asked=now();
        const tick=()=>earth.family.coins===base&&pending===null&&now()-asked<55000?true:sync();
        timer=repeat?repeat(every,tick,{hidden:4,longest:4}):timers.setInterval?.(tick,every);
        if(piggy){
            // Копилка устройства уходит на сервер только от «хозяина» устройства.
            const local=claim?Math.max(0,Math.floor(+piggy.local?.()||0)):0;
            await movePiggy(0,local).catch(()=>null);
        }
        return true;
    }
    // Перевод в копилку (>0) или из неё (<0). Сначала отдаём серверу накопленную разницу монет,
    // потом сервер одним шагом двигает монеты и копилку. Возвращает {coins,piggy,grew} или бросает ошибку.
    async function movePiggy(amount,claim=0){
        if(base===null||!earth)throw new Error('нет кошелька');
        await sync();
        while(busy)await new Promise(r=>timers.setTimeout(r,50));
        if(pending!==null)throw new Error('нет связи');   // неизвестно, дошла ли прошлая разница
        busy=true;
        const sent=earth.family.coins,pre=sent-base;   // pre — ещё не отданная серверу разница (обычно 0)
        try{
            const res=await call('wallet_piggy',{p_move:Math.trunc(amount),p_claim:Math.trunc(claim)});
            if(!Number.isSafeInteger(res?.coins)||!Number.isSafeInteger(res?.piggy))throw new Error('wallet');
            const during=earth.family.coins-sent;
            base=res.coins;
            setCoins(res.coins+pre+during,Math.trunc(amount));
            remember();
            piggy?.set?.(res);
            return res;
        }finally{busy=false;}
    }
    // Покупка прямо на сервере (общая стройка города): функция name сама списывает монеты
    // и возвращает {coins,took,…}. Ошибка — монеты не тронуты.
    async function pay(name,args){
        if(base===null||!earth)throw new Error('нет кошелька');
        await sync();
        while(busy)await new Promise(r=>timers.setTimeout(r,50));
        if(pending!==null)throw new Error('нет связи');   // неизвестно, дошла ли прошлая разница
        busy=true;
        const sent=earth.family.coins,pre=sent-base;
        try{
            const res=await call(name,args);
            if(!Number.isSafeInteger(res?.coins))throw new Error('wallet');
            const during=earth.family.coins-sent;
            base=res.coins;
            setCoins(res.coins+pre+during,Number.isSafeInteger(res.took)?res.took:0);
            remember();
            return res;
        }finally{busy=false;}
    }
    async function sync(){
        if(busy||base===null||!earth)return false;
        busy=true;asked=now();
        try{
            if(pending!==null){
                // Прошлая отправка осталась без ответа. Разница 0 монеты не меняет, только узнаёт баланс.
                const seen=await call('wallet_sync',{p_base:base,p_coins:base});
                if(stopped||!Number.isSafeInteger(seen?.coins))return false;
                const extra=earth.family.coins-(arrived(seen.coins,base,pending)?pending:base);
                base=seen.coins;pending=null;
                setCoins(base+extra);remember();
            }
            const sent=earth.family.coins;
            if(sent!==base){pending=sent;remember();}
            const res=await call('wallet_sync',{p_base:base,p_coins:sent});
            if(stopped||!Number.isSafeInteger(res?.coins))return false;
            const during=earth.family.coins-sent;
            base=res.coins;pending=null;
            if(res.cut>0)cut+=res.cut;
            setCoins(res.coins+during);
            remember();
            return true;
        }catch{return false;}
        finally{busy=false;}
    }
    // Игра открыта в другом месте: больше ничего не отправляем, иначе та же разница ушла бы дважды.
    function stop(){if(typeof timer==='function')timer();else if(timer!=null)timers.clearInterval?.(timer);timer=null;base=null;stopped=true;}
    return {attach,sync,stop,movePiggy,pay,get base(){return base;},get cut(){return cut;},get ready(){return base!==null;}};
}

if(typeof window!=='undefined'){
    // walk.js зовёт Wallet.attach(earth) после создания земли.
    const Wallet={
        inner:null,
        attach(earth){
            const acc=typeof Account!=='undefined'?Account:null;
            if(!acc?.client||!acc.signedIn||this.inner)return;
            // Копилку ведёт economy.js: отдаём ей баланс сервера, берём копилку устройства для переноса.
            const piggy={local:()=>globalThis.Economy?.state.piggy||0,set:res=>{this.piggy=res;globalThis.Economy?.serverPiggy?.(res);}};
            this.inner=createWallet({rpc:(name,args)=>acc.client.rpc(name,args),piggy,repeat:globalThis.Calm?.every});
            this.inner.attach(earth,acc.id);
            const flush=()=>{if(this.inner&&this.inner.base!==earth.family.coins)this.inner.sync();};
            addEventListener('pagehide',flush);
            document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden')flush();});
        },
        sync(){return this.inner?.sync();},
        piggy:null,   // последний ответ сервера про копилку {coins,piggy,grew}
        // Перевод в копилку на сервере; null — копилка на устройстве (гость, нет связи).
        get piggyReady(){return !!this.inner?.ready&&!!this.piggy;},
        movePiggy(amount){return this.inner.movePiggy(amount);},
        pay(name,args){return this.inner?this.inner.pay(name,args):Promise.reject(new Error('нет кошелька'));}
    };
    window.Wallet=Wallet;
}
if(typeof module!=='undefined')module.exports={createWallet};
