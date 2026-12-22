'use strict';
// 22.12.2026: вход, сохранения и опросы, когда играют 100–1000 человек (walk/calm.js, supabase/load.sql).
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {createCalm}=require('../walk/calm.js'),{createProgress}=require('../walk/progress.js'),{createWallet}=require('../walk/wallet.js');
const walk=f=>fs.readFileSync(path.join(__dirname,'../walk',f),'utf8');

// Часы, которые идут сами: 5 минут игры сотни устройств за доли секунды.
function clock(seed=1){
    let now=0,seq=0;const jobs=new Map(),on={},doc={hidden:false,visibilityState:'visible',addEventListener:(k,f)=>(on['d:'+k]??=[]).push(f)};
    const random=()=>(seed=(seed*16807)%2147483647)/2147483647;
    const root={document:doc,Response,setTimeout:(f,ms=0)=>{jobs.set(++seq,{f,at:now+ms});return seq;},clearTimeout:n=>jobs.delete(n),
        addEventListener:(k,f)=>(on[k]??=[]).push(f),fetch:async()=>new Response('{}')};
    const settle=async()=>{for(let i=0;i<12;i++)await Promise.resolve();};
    return {root,doc,random,now:()=>now,fire:(k,e)=>(on[k]||[]).forEach(f=>f(e)),
        calm:()=>createCalm({root,random,now:()=>now}),
        async run(ms){
            const end=now+ms;await settle();
            for(;;){
                let id=0,first={at:Infinity};for(const [k,j] of jobs)if(j.at<first.at){first=j;id=k;}
                if(first.at>end)break;
                jobs.delete(id);now=Math.max(now,first.at);first.f();await settle();
            }
            now=end;
        }};
}

test('100 игр, запущенных в одну секунду, не бьют в сервер разом, а средняя частота прежняя',async()=>{
    const c=clock(),calm=c.calm(),hits=[];
    for(let i=0;i<100;i++)calm.every(20000,()=>{hits.push(c.now());return true;});
    await c.run(200000);
    const per=new Map();for(const t of hits)per.set(t/1000|0,(per.get(t/1000|0)||0)+1);
    assert.ok(hits.length>930&&hits.length<1070,'раз в 20 с: '+hits.length);
    assert.ok(Math.max(...per.values())<=20,'не больше 20 в секунду вместо 100: '+Math.max(...per.values()));
});
test('Сервер не отвечает — попытки реже; связь вернулась — сразу; вкладка скрыта — реже; вернулись — сразу',async()=>{
    const c=clock(),calm=c.calm();let n=0,ok=false;
    calm.every(20000,()=>{n++;return ok;},{hidden:4,longest:4});
    await c.run(400000);assert.ok(n>=5&&n<=9,'вместо 20 попыток '+n);
    ok=true;const was=n;c.fire('online');await c.run(3100);assert.equal(n,was+1);
    await c.run(100000);assert.ok(n>=was+5);
    c.doc.hidden=true;await c.run(30000);const hid=n;await c.run(320000);assert.ok(n-hid<=5,'скрыта: '+(n-hid));
    await c.run(60000);const back=n;c.doc.hidden=false;c.fire('d:visibilitychange');await c.run(25000);assert.ok(n>back);
});
// Ведро Supabase Auth: 30 входов сразу, дальше по 150 за 5 минут с одного адреса.
function bucket(c,burst=30,rate=.5){let left=burst,at=0;return ()=>{left=Math.min(burst,left+(c.now()-at)/1000*rate);at=c.now();if(left<1)return false;left--;return true;};}
test('Класс из 100 детей за одним адресом: входят все и никто не видит ошибки',async()=>{
    const c=clock(7),calm=c.calm(),take=bucket(c),done=[],shown=[];let errors=0,asked=0;
    for(let i=0;i<100;i++)calm.queue(async()=>{asked++;return take()?{data:{}}:{error:{status:429}};},{waiting:()=>{shown[i]=true;}})
        .then(r=>{if(r.error)errors++;else done.push(c.now()/1000);});
    await c.run(260000);
    assert.equal(errors,0);assert.equal(done.length,100);
    assert.ok(done.filter(t=>t<1).length>=30,'первые 30 сразу');
    assert.ok(Math.max(...done)<200,'последний через '+Math.max(...done)+' с');
    assert.ok(shown.filter(Boolean).length<=70);assert.ok(asked<1100,'запросов '+asked);
});
test('Неверный пароль не повторяется, сломанный сервер — не больше 4 раз, «Играть без аккаунта» обрывает ожидание',async()=>{
    const c=clock(),calm=c.calm();let n=0,r;
    r=await calm.queue(async()=>{n++;return {error:{status:400}};});assert.equal(n,1);assert.equal(r.error.status,400);
    n=0;let done=null;calm.queue(async()=>{n++;return {error:{status:503}};}).then(x=>{done=x;});await c.run(60000);
    assert.equal(n,4);assert.equal(done.error.status,503);
    n=0;let gone=false,end=null;calm.queue(async()=>{n++;return {error:{status:429}};},{cancelled:()=>gone}).then(x=>{end=x;});
    await c.run(1000);gone=true;await c.run(1000);assert.ok(end);const was=n;await c.run(60000);assert.equal(n,was);
});
test('429 при продлении входа не выбрасывает из аккаунта: библиотека получает 503',async()=>{
    const c=clock(),calm=c.calm();let status=429;
    c.root.fetch=async()=>new Response('{}',{status});
    const ask=async url=>{let out=null;calm.fetch(url,{body:'{}'}).then(r=>{out=r;});await c.run(1000);const early=out;await c.run(9000);return {out,early};};
    const refresh='https://x/auth/v1/token?grant_type=refresh_token';
    let r=await ask(refresh);assert.equal(r.early,null,'сначала пауза');assert.equal(r.out.status,503);
    r=await ask('https://x/auth/v1/token?grant_type=password');assert.equal(r.out.status,429,'обычный вход видит настоящий ответ');
    status=400;r=await ask(refresh);assert.equal(r.out.status,400,'отозванный вход по-прежнему стирается');
    // Настоящая библиотека: на 429 она стирает запись, через calm — бережёт.
    for(const [wrapped,kept] of [[false,false],[true,true]]){
        const store=new Map([['k',JSON.stringify({access_token:'a.b.c',refresh_token:'r',expires_at:1,expires_in:1,token_type:'bearer',user:{id:'u'}})]]);
        const ctx=vm.createContext({console:{...console,warn(){},error(){}},URL,URLSearchParams,Headers,Response,Request,TextEncoder,TextDecoder,AbortController,Event,EventTarget,
            setTimeout,clearTimeout,setInterval,clearInterval,atob,btoa,crypto:globalThis.crypto,WebSocket:class{}});
        ctx.globalThis=ctx;vm.runInContext(walk('supabase.js')+'\n;globalThis.supabase=supabase;',ctx);
        const limited=async()=>new Response('{"code":429,"error_code":"over_request_rate_limit","msg":"Request rate limit reached"}',{status:429,headers:{'content-type':'application/json'}});
        const quick=createCalm({root:{setTimeout:f=>setTimeout(f,1),clearTimeout,Response,fetch:limited}});
        const client=ctx.supabase.createClient('https://x.test','key',{auth:{storageKey:'k',persistSession:true,autoRefreshToken:false,
            storage:{getItem:k=>store.get(k)??null,setItem:(k,v)=>{store.set(k,v);},removeItem:k=>{store.delete(k);}}},global:{fetch:wrapped?quick.fetch:limited}});
        await Promise.race([client.auth.getSession(),new Promise(r=>setTimeout(r,900))]);
        assert.equal(store.has('k'),kept,wrapped?'вход цел':'без calm вход стирается (так было)');
    }
});
test('Закрытие игры: запросы уходят с keepalive, все вместе не больше 64 КБ',async()=>{
    const c=clock(),calm=c.calm(),sent=[];
    c.root.fetch=(u,o)=>{sent.push(o);return new Promise(()=>{});};
    calm.fetch('u',{body:'x'});assert.equal(sent[0].keepalive,undefined);
    c.fire('pagehide');
    calm.fetch('u',{body:'x'.repeat(40000)});calm.fetch('u',{body:'я'.repeat(15000)});calm.fetch('u',{body:'x'.repeat(9000)});
    assert.deepEqual(sent.map(o=>o.keepalive),[undefined,true,undefined,true]);
    c.fire('pageshow');calm.fetch('u',{body:'x'});assert.equal(sent[4].keepalive,undefined);
});
test('Подсказка сервера: спрашивают раз в 10 минут, без функции или с мусором остаются прежние числа',async()=>{
    const c=clock(),calm=c.calm();let n=0,data={perfFull:false,saveEvery:60};
    const client={rpc:async()=>{n++;return {data};}};
    await calm.load(client);await calm.load(client);assert.equal(n,1);assert.deepEqual(calm.hint,{perfFull:false,saveEvery:60});
    await c.run(601000);data={saveEvery:'x'};await calm.load(client);assert.deepEqual(calm.hint,{perfFull:true,saveEvery:20});
    const old=c.calm();n=0;const none={rpc:async()=>{n++;return {error:{code:'PGRST202'}};}};
    await old.load(none);await c.run(1200000);await old.load(none);assert.equal(n,1);assert.deepEqual(old.hint,{perfFull:true,saveEvery:20});
});

// ---------- прогресс ----------
const EARTH='riverside.walk.earth.v1',QUESTS='riverside.walk.quests.v1',SKILLS='riverside.walk.skills.v1';
const store=(items={})=>{const v=new Map(Object.entries(items));return {v,getItem:k=>v.get(k)??null,setItem:(k,x)=>{v.set(k,String(x));},removeItem:k=>{v.delete(k);},key:i=>[...v.keys()][i]??null,get length(){return v.size;}};};
function server(){
    const s={data:{},rev:0,session:null,calls:[],mode:'ok',hold:[]};
    s.rpc=async(name,a)=>{
        s.calls.push({name,a});
        if(s.mode==='down')return {error:{message:'Failed to fetch'}};
        if(s.mode==='hold')await new Promise(r=>s.hold.push(r));
        if(name==='progress_open'){s.session=a.p_session;return {data:{rev:s.rev,data:s.rev&&s.rev!==a.p_known?{...s.data}:null}};}
        if(s.session!==a.p_session)return {data:{taken:true}};
        for(const k of a.p_del)delete s.data[k];Object.assign(s.data,a.p_set);
        const rev=++s.rev;
        return s.mode==='lost'?{error:{message:'Failed to fetch'}}:{data:{rev}};
    };
    return s;
}
test('Ответ сервера пропал, играли дальше без связи: при входе побеждают свежие записи, а не старая копия',async()=>{
    const s=server(),d=store({[EARTH]:'{"family":{"xp":5}}',[QUESTS]:'1'});
    let p=createProgress({rpc:s.rpc,store:d,session:'a'});await p.open('fox');assert.equal(await p.save(),true);
    d.setItem(QUESTS,'2');s.mode='lost';assert.equal(await p.save(),false);   // сервер записал «2», мы об этом не знаем
    d.setItem(QUESTS,'3');s.mode='down';assert.equal(await p.save(),false);
    s.mode='ok';p=createProgress({rpc:s.rpc,store:d,session:'b'});
    assert.equal(await p.open('fox'),false);assert.equal(d.getItem(QUESTS),'3');
    assert.equal(await p.save(),true);assert.equal(s.data[QUESTS],'3');
});
test('Закрыли игру: уходит всё изменённое, мелкое отдельным запросом до 40 КБ, даже пока идёт прошлая отправка',async()=>{
    const s=server(),big='"'+'x'.repeat(120000)+'"',d=store({[EARTH]:'{"family":{"xp":5}}',[QUESTS]:'1',[SKILLS]:'1'});
    const p=createProgress({rpc:s.rpc,store:d,session:'a'});await p.open('fox');await p.save();s.calls.length=0;
    d.setItem(EARTH,'{"family":{"xp":6},"beds":'+big+'}');d.setItem(QUESTS,'2');
    assert.equal(await p.leave(),true);
    assert.equal(s.calls.length,2);
    assert.deepEqual(s.calls.map(c=>Object.keys(c.a.p_set)),[[QUESTS],[EARTH]]);
    assert.ok(JSON.stringify(s.calls[0].a).length<40000);
    s.calls.length=0;assert.equal(await p.leave(),true);assert.equal(s.calls.length,0,'ничего не менялось — запросов нет');
    // Идёт обычная отправка, и тут игру закрывают с новой записью.
    d.setItem(QUESTS,'3');s.mode='hold';const slow=p.save();await Promise.resolve();
    d.setItem(SKILLS,'9');const left=p.leave();await Promise.resolve();
    assert.equal(s.calls.length,2,'не ждёт ответа');assert.equal(s.calls[1].a.p_set[SKILLS],'9');
    s.mode='ok';s.hold.splice(0).forEach(f=>f());await slow;await left;
    assert.equal(s.data[SKILLS],'9');assert.equal(s.data[QUESTS],'3');
    await p.save();const n=s.calls.length;await p.save();assert.equal(s.calls.length,n);
});

// ---------- монеты ----------
function bank(coins=1000){
    const b={coins,mode:'ok',calls:0};
    b.rpc=async(name,a)=>{
        b.calls++;if(b.mode==='down')return {error:new Error('offline')};
        if(name==='wallet_open')return {data:{coins:b.coins,created:false}};
        const d=a.p_coins-a.p_base;b.coins=Math.max(0,b.coins+d);
        return b.mode==='lost'&&d?{error:new Error('504')}:{data:{coins:b.coins,cut:0}};
    };
    return b;
}
const farm=coins=>({family:{coins},touch(){}});
const timers={setTimeout:f=>f(),setInterval:()=>1,clearInterval(){}};
test('Ответ кошелька пропал (504, обрыв): заработок и покупка не считаются дважды',async()=>{
    for(const delta of [+200,-200]){
        const b=bank(),e=farm(1000),w=createWallet({rpc:b.rpc,store:store(),timers});await w.attach(e,'fox');
        e.family.coins+=delta;b.mode='lost';assert.equal(await w.sync(),false);
        e.family.coins+=10;b.mode='ok';assert.equal(await w.sync(),true);
        assert.equal(b.coins,1010+delta);assert.equal(e.family.coins,1010+delta);
        // Запрос не дошёл вовсе — разница уходит следующим разом.
        e.family.coins+=delta;b.mode='down';await w.sync();b.mode='ok';await w.sync();
        assert.equal(b.coins,1010+2*delta);assert.equal(e.family.coins,1010+2*delta);
    }
});
test('Закрыли игру сразу после заработка: при следующем входе монет ровно столько, сколько было',async()=>{
    for(const mode of ['lost','down']){
        const b=bank(),e=farm(1000),s=store();let w=createWallet({rpc:b.rpc,store:s,timers});await w.attach(e,'fox');
        e.family.coins=1300;b.mode=mode;await w.sync();b.mode='ok';
        const again=farm(1300);w=createWallet({rpc:b.rpc,store:s,timers});await w.attach(again,'fox');await w.sync();
        assert.equal(b.coins,1300,mode);assert.equal(again.family.coins,1300,mode);
    }
});
test('Монеты не меняются — баланс спрашивают раз в минуту, изменились — в тот же шаг',async()=>{
    const b=bank(),e=farm(1000);let tick,at=0;
    const w=createWallet({rpc:b.rpc,store:store(),timers,now:()=>at,repeat:(ms,f)=>{assert.equal(ms,15000);tick=f;return ()=>{tick=null;};}});await w.attach(e,'fox');
    b.calls=0;for(let i=0;i<8;i++){at+=15000;await tick();}assert.equal(b.calls,2);
    e.family.coins=1001;at+=15000;await tick();assert.equal(b.coins,1001);assert.equal(b.calls,3);
    w.stop();assert.equal(tick,null);
});

// ---------- чёрный ящик ----------
function box({hint,search='',consent='yes'}={}){
    let now=0;const on={},sent=[],ticks=[],data=new Map([['walk.perf.send.v1',consent]]);
    const add=(k,f)=>{(on[k]??=[]).push(f);};
    const ctx=vm.createContext({console,performance:{now:()=>now},navigator:{maxTouchPoints:5,userAgent:'x'},screen:{width:1,height:1},innerWidth:1,innerHeight:1,devicePixelRatio:1,
        crypto:{getRandomValues:a=>a.fill(7)},URLSearchParams,setInterval:f=>ticks.push(f),location:{protocol:'https:',search},addEventListener:add,
        PerformanceObserver:class{observe(){}},document:{hidden:false,addEventListener:add},localStorage:{getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)},
        fetch:async(u,o)=>{sent.push(JSON.parse(o.body));return {ok:true};},NET_URL:'https://db.test',NET_KEY:'k',Account:{client:{}},Calm:{load:async()=>hint},
        walkDiagnostics:{begin(){},part(){},end(){},loss(){},mark(){}}});
    ctx.globalThis=ctx;vm.runInContext(walk('blackbox.js'),ctx);
    const play=async(seconds,dt=20)=>{for(let t=0;t<seconds*1000;t+=dt){now+=dt;ctx.walkDiagnostics.begin(now);if(now%5000<dt){ticks.forEach(f=>f());await new Promise(r=>setImmediate(r));}}};
    return {play,sent,on,data,bb:()=>ctx.walkBlackbox};
}
test('Чёрный ящик: мало игроков — куски раз в 30 с, как раньше; много — только плохой отрезок и не чаще раза в 5 минут',async()=>{
    let b=box({hint:{perfFull:true}});await b.play(300);assert.ok(b.sent.length>=7&&b.sent.length<=10,'кусков '+b.sent.length);
    b=box({hint:{perfFull:false}});await b.play(120);assert.equal(b.sent.length,0);
    b.bb().event('error',1,1,'x');await b.play(60);assert.equal(b.sent.length,1);assert.ok(b.sent[0].data.device,'устройство названо в первом куске, который ушёл');
    b.bb().event('error',1,1,'y');await b.play(60);assert.equal(b.sent.length,1);
    await b.play(300);b.bb().event('gl-lost');await b.play(60);assert.equal(b.sent.length,2);
});
test('Чёрный ящик: ?blackbox=full включает полную запись на устройстве, но без согласия не уходит ничего',async()=>{
    let b=box({hint:{perfFull:false},search:'?blackbox=full'});await b.play(120);assert.ok(b.sent.length>=2);assert.equal(b.data.get('walk.blackbox.v1'),'full');
    b=box({hint:{perfFull:true},search:'?blackbox=full',consent:'no'});await b.play(120);assert.equal(b.sent.length,0);
});

// ---------- подключение ----------
test('calm.js подключён до прогресса и входа; город не подписывается на изменения таблицы',()=>{
    const html=walk('index.html');
    assert.ok(html.indexOf('src="supabase.js')<html.indexOf('src="calm.js')&&html.indexOf('src="calm.js')<html.indexOf('src="progress.js'));
    assert.match(walk('account.js'),/global:\{fetch:Calm\.fetch\}/);
    assert.doesNotMatch(walk('city-editor.js'),/postgres_changes/);
});
