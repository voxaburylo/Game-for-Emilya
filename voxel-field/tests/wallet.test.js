'use strict';
// Монеты на сервере (walk/wallet.js + supabase/wallet.sql). Сервер здесь поддельный,
// но с теми же правилами, что в SQL (сам SQL проверяет supabase/tests/wallet.mjs).
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {createWallet}=require('../walk/wallet.js');

function fakeServer(){
    const wallets=new Map();
    let online=true,me=null;
    const rpc=async(name,args)=>{
        if(!online)return {error:new Error('offline')};
        if(name==='wallet_open'){
            if(!wallets.has(me)){
                wallets.set(me,{coins:args.p_claim?Math.min(Math.max(args.p_device,0),100000):300,room:2000});
                return {data:{coins:wallets.get(me).coins,created:true}};
            }
            return {data:{coins:wallets.get(me).coins,created:false}};
        }
        if(name==='wallet_sync'){
            const w=wallets.get(me),delta=args.p_coins-args.p_base;
            const took=delta>0?Math.min(delta,Math.floor(w.room)):delta;
            if(delta>0)w.room-=took;
            w.coins=Math.max(0,w.coins+took);
            return {data:{coins:w.coins,cut:delta-took}};
        }
        if(name==='wallet_piggy'){
            const w=wallets.get(me);w.piggy??=0;
            if(!w.claimed){w.piggy+=Math.min(args.p_claim||0,100000);w.claimed=true;}
            if(args.p_move>0){if(w.coins<args.p_move)return {error:new Error('мало монет')};w.coins-=args.p_move;w.piggy+=args.p_move;}
            if(args.p_move<0){if(w.piggy<-args.p_move)return {error:new Error('мало в копилке')};w.piggy+=args.p_move;w.coins-=args.p_move;}
            return {data:{coins:w.coins,piggy:w.piggy,grew:0}};
        }
        return {error:new Error('no '+name)};
    };
    return {rpc,wallets,as(uid){me=uid;},set online(v){online=v;}};
}
function device(){
    const values=new Map();
    return {getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,String(v)),values};
}
function earthWith(coins){
    let saves=0;
    return {family:{coins},touch(){saves++;},get saves(){return saves;}};
}
const timers={setTimeout:fn=>fn(),setInterval:()=>1,clearInterval(){}};

test('Первый вход: монеты с устройства переезжают на сервер без потерь',async()=>{
    const srv=fakeServer(),store=device(),earth=earthWith(1234);srv.as('A');
    const w=createWallet({rpc:srv.rpc,store,timers});
    assert.equal(await w.attach(earth,'A'),true);
    assert.equal(earth.family.coins,1234);
    assert.equal(srv.wallets.get('A').coins,1234);
});

test('Новый телефон (или очищенный браузер): монеты приходят с сервера',async()=>{
    const srv=fakeServer();srv.as('A');
    await createWallet({rpc:srv.rpc,store:device(),timers}).attach(earthWith(800),'A');
    const phone=earthWith(300);   // на новом устройстве игра начинается с 300
    const w=createWallet({rpc:srv.rpc,store:device(),timers});
    await w.attach(phone,'A');
    assert.equal(phone.family.coins,800);
    assert.equal(srv.wallets.get('A').coins,800,'300 нового телефона не прибавились');
});

test('Заработок и траты уходят на сервер разницей; два устройства не затирают друг друга',async()=>{
    const srv=fakeServer();srv.as('A');
    const pc=earthWith(500),tab=earthWith(300);
    const w1=createWallet({rpc:srv.rpc,store:device(),timers}),w2=createWallet({rpc:srv.rpc,store:device(),timers});
    await w1.attach(pc,'A');await w2.attach(tab,'A');
    assert.equal(tab.family.coins,500);
    pc.family.coins+=40;    // продал урожай на ПК
    tab.family.coins-=100;  // купил мебель на планшете
    await w1.sync();await w2.sync();
    assert.equal(srv.wallets.get('A').coins,440);
    await w1.sync();
    assert.equal(pc.family.coins,440,'ПК подтянул трату с планшета');
    assert.equal(tab.family.coins,440);
});

test('Монеты, заработанные без связи, не пропадают при следующем входе',async()=>{
    const srv=fakeServer(),store=device();srv.as('A');
    const earth=earthWith(200);
    await createWallet({rpc:srv.rpc,store,timers}).attach(earth,'A');
    earth.family.coins+=55;          // играл без интернета, страницу закрыли до сверки
    const again=earthWith(earth.family.coins);   // перезапуск: на устройстве 255
    const w=createWallet({rpc:srv.rpc,store,timers});
    await w.attach(again,'A');
    assert.equal(again.family.coins,255);
    assert.equal(srv.wallets.get('A').coins,200,'пока ещё не отправлено');
    await w.sync();   // следующая сверка отправит +55
    assert.equal(srv.wallets.get('A').coins,255);
    assert.equal(again.family.coins,255);
});

test('Трата во время запроса не теряется',async()=>{
    const srv=fakeServer();srv.as('A');
    const earth=earthWith(500);
    let shop=false;
    const rpc=async(n,a)=>{const r=await srv.rpc(n,a);if(shop){earth.family.coins-=12;shop=false;}return r;};
    const w=createWallet({rpc,store:device(),timers});
    await w.attach(earth,'A');
    earth.family.coins=520;shop=true;   // продал урожай, а пока шла сверка — купил лопату
    await w.sync();
    assert.equal(earth.family.coins,508);
    assert.equal(srv.wallets.get('A').coins,520);
    await w.sync();
    assert.equal(srv.wallets.get('A').coins,508);
});

test('Накрутка: резкий скачок монет срезается сервером',async()=>{
    const srv=fakeServer();srv.as('A');
    const earth=earthWith(300);
    const w=createWallet({rpc:srv.rpc,store:device(),timers});
    await w.attach(earth,'A');
    earth.family.coins=999999;   // «нарисовал» в localStorage
    await w.sync();
    assert.equal(earth.family.coins,2300);
    assert.ok(w.cut>990000);
});

test('Другой аккаунт на том же устройстве не получает чужие монеты',async()=>{
    const srv=fakeServer(),store=device();
    srv.as('A');const earth=earthWith(900);
    await createWallet({rpc:srv.rpc,store,timers}).attach(earth,'A');
    srv.as('B');const second=earthWith(900);   // та же земля на устройстве
    await createWallet({rpc:srv.rpc,store,timers}).attach(second,'B');
    assert.equal(second.family.coins,300);
    assert.equal(srv.wallets.get('A').coins,900);
    srv.as('A');const back=earthWith(second.family.coins);
    await createWallet({rpc:srv.rpc,store,timers}).attach(back,'A');
    assert.equal(back.family.coins,900,'вернулся первый — его монеты на месте');
});

test('Без связи игра работает как раньше, сверка просто ждёт',async()=>{
    const srv=fakeServer();srv.as('A');
    const earth=earthWith(300);
    const w=createWallet({rpc:srv.rpc,store:device(),timers});
    await w.attach(earth,'A');
    srv.online=false;earth.family.coins=350;
    assert.equal(await w.sync(),false);
    assert.equal(earth.family.coins,350);
    srv.online=true;
    assert.equal(await w.sync(),true);
    assert.equal(srv.wallets.get('A').coins,350);
});

// Копилка на сервере (21.12, T7 №10): у каждого аккаунта своя, копилка устройства уходит только «хозяину».
test('Копилка: своя у каждого аккаунта, перевод меняет монеты и копилку вместе',async()=>{
    const server=fakeServer(),store=device();
    let shown=null;
    const piggyA={local:()=>150,set:r=>shown=r};
    server.as('A');
    const a=createWallet({rpc:server.rpc,store,timers,piggy:piggyA}),ea=earthWith(500);
    assert.ok(await a.attach(ea,'A'));
    assert.equal(shown.piggy,150,'копилка устройства перенесена хозяину устройства');
    ea.family.coins+=20;            // заработал, ещё не отправлено
    const r=await a.movePiggy(100);
    assert.equal(r.piggy,250);
    assert.equal(ea.family.coins,420,'100 ушло в копилку, заработок не потерян');
    assert.equal(server.wallets.get('A').coins,420);
    await assert.rejects(a.movePiggy(-1000));
    assert.equal(ea.family.coins,420,'ошибка ничего не меняет');
    // Второй аккаунт на том же устройстве: копилка устройства ему не достаётся.
    server.as('B');
    let shownB=null;
    const b=createWallet({rpc:server.rpc,store,timers,piggy:{local:()=>150,set:r=>shownB=r}});
    assert.ok(await b.attach(earthWith(420),'B'));
    assert.equal(shownB.piggy,0);
});

test('22.12.2026: кошелёк не отвечал минуту — потом всё равно сверился и не потерял заработанное',async()=>{
    const srv=fakeServer(),store=device();srv.as('A');
    await createWallet({rpc:srv.rpc,store:device(),timers}).attach(earthWith(800),'A');
    srv.online=false;let tries=0;const earth=earthWith(300);
    const slow={...timers,setTimeout:fn=>{if(++tries===12){earth.family.coins+=40;srv.online=true;}setImmediate(fn);}};
    const w=createWallet({rpc:srv.rpc,store,timers:slow});
    assert.equal(await w.attach(earth,'A'),true);
    assert.ok(tries>=12);assert.equal(earth.family.coins,840);
});
test('22.12.2026: заснувшая вкладка больше ничего не отправляет',async()=>{
    const srv=fakeServer();srv.as('A');const earth=earthWith(500),w=createWallet({rpc:srv.rpc,store:device(),timers});
    await w.attach(earth,'A');w.stop();earth.family.coins+=100;
    assert.equal(await w.sync(),false);assert.equal(srv.wallets.get('A').coins,500);
});
