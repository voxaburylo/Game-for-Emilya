'use strict';

// Чтобы сто и тысяча игр не стучали на сервер в одну и ту же секунду:
//  - every: таймер с разбросом; ошибка — следующая попытка позже, вкладка скрыта — реже,
//    вернулись в игру или вернулась связь — сразу;
//  - fetch для библиотеки supabase: при закрытии игры запросы доходят до сервера (keepalive),
//    а отказ «слишком много входов» (429) при продлении входа не выбрасывает игрока из аккаунта;
//  - queue: вход ждёт своей очереди, когда детей за одним адресом много (школа, мобильный оператор);
//  - load: подсказка сервера (supabase/load.sql, game_load), как часто писать.
// Числа по умолчанию — прежнее поведение игры для небольшого числа игроков.
function createCalm({root=globalThis,random=Math.random,now=Date.now}={}){
    const doc=root.document;
    const spread=(ms,k=.15)=>ms*(1-k+2*k*random());
    const later=(f,ms)=>root.setTimeout(f,ms);

    // job возвращает false (или бросает ошибку), если сервер не ответил. ms — число или функция.
    function every(ms,job,{hidden=1,longest=8}={}){
        const period=()=>typeof ms==='function'?ms():ms;
        let timer=null,misses=0,last=now(),running=false,stopped=false;
        function plan(wait){root.clearTimeout(timer);if(!stopped)timer=later(run,wait);}
        const next=()=>plan(spread(period()*Math.min(longest,2**misses)*(doc?.hidden?hidden:1)));
        async function run(){
            if(running)return;
            running=true;last=now();
            let ok;try{ok=await job();}catch{ok=false;}
            running=false;misses=ok===false?misses+1:0;next();
        }
        doc?.addEventListener?.('visibilitychange',()=>{if(!doc.hidden&&hidden>1&&!running&&now()-last>period())plan(random()*2000);});
        root.addEventListener?.('online',()=>{if(misses&&!running){misses=0;plan(random()*3000);}});
        plan(spread(period(),.4));
        return ()=>{stopped=true;root.clearTimeout(timer);};
    }

    // ---------- запросы библиотеки supabase ----------
    // Браузер держит в запросах keepalive не больше 64 КБ сразу на всю страницу.
    const ROOM=60000;
    let leaving=false,held=0;
    const bytes=text=>new TextEncoder().encode(text).length;
    doc?.addEventListener?.('visibilitychange',()=>{leaving=doc.visibilityState==='hidden';});
    root.addEventListener?.('pagehide',()=>{leaving=true;});
    root.addEventListener?.('pageshow',()=>{leaving=false;});
    async function calmFetch(url,options={}){
        const send=root.fetch;
        if(leaving&&typeof options.body==='string'){
            const size=bytes(options.body);
            if(held+size<=ROOM){
                held+=size;
                try{return await send(url,{...options,keepalive:true});}
                finally{held-=size;}
            }
        }
        const res=await send(url,options);
        // Библиотека на 429 стирает запись о входе, и ребёнок видел бы окно с паролем. На 503 она
        // бережёт вход и пробует ещё раз сама. Ждём с разбросом, чтобы соседи не вернулись вместе.
        if(res.status===429&&/\/token\?grant_type=refresh_token/.test(String(url))){
            const after=Number(res.headers?.get?.('Retry-After'));
            await new Promise(r=>later(r,spread(after>0?Math.min(20000,after*1000):4000,.5)));
            return new root.Response('{"message":"busy"}',{status:503,headers:{'Content-Type':'application/json'}});
        }
        return res;
    }

    // ---------- очередь на вход ----------
    // Повторяем тот же запрос, только если сервер сказал «позже» (429) или не справился (5xx):
    // неверный пароль сюда не попадает, и сам предел сервера на подбор пароля не меняется.
    // Предел Supabase — 150 входов за 5 минут с одного адреса: сотый ребёнок ждёт до 2,5 минут.
    const busy=e=>e?.status===429||e?.status>=500;
    async function queue(job,{patience=240000,waiting=()=>{},cancelled=()=>false}={}){
        const start=now();
        for(let n=0;;n++){
            const res=await job(n);
            if(!busy(res?.error)||cancelled())return res;
            // Сервер сломан, а не занят: долго ждать нечего.
            if(res.error.status!==429&&n>=3)return res;
            const pause=spread(Math.min(15000,3000*1.5**n),.5);
            if(now()-start+pause>patience)return res;
            waiting(true);
            const until=now()+pause;
            while(now()<until&&!cancelled())await new Promise(r=>later(r,Math.min(300,Math.max(1,until-now()))));
            if(cancelled())return res;
        }
    }

    // ---------- подсказка сервера ----------
    // Нет функции на сервере или связи — прежние числа.
    const USUAL={perfFull:true,saveEvery:20};
    let hint={...USUAL},asked=null,askedAt=-Infinity,missing=false;
    function load(client){
        if(!client||missing||now()-askedAt<600000)return asked||Promise.resolve(hint);
        askedAt=now();
        return asked=(async()=>{
            try{
                const {data,error}=await client.rpc('game_load');
                if(error&&['PGRST202','42883'].includes(error.code))missing=true;
                if(data&&typeof data==='object')hint={perfFull:data.perfFull!==false,
                    saveEvery:Math.min(120,Math.max(20,+data.saveEvery||20))};
            }catch{}
            return hint;
        })();
    }
    return {every,spread,fetch:calmFetch,queue,load,get hint(){return hint;},get leaving(){return leaving;}};
}
if(typeof window!=='undefined'&&typeof document!=='undefined')globalThis.Calm=createCalm();
if(typeof module!=='undefined')module.exports={createCalm};
