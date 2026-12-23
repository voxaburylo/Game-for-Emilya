'use strict';
// Живые каналы (walk/net-live.js): много игроков в памяти, без сети и базы (tools/net-sim.js).
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {createSim,createPlayers,measure}=require('../tools/net-sim.js');
const {THREE,context}=require('../tools/actor-harness');
const read=f=>fs.readFileSync(path.join(__dirname,'../walk',f),'utf8');
const lib=vm.createContext({console,URLSearchParams});vm.runInContext(read('net-live.js'),lib);
const FRAME=1000/60,town={x:60,z:5},valley={x:-20,z:30};

test('Причина: в одном общем канале 100 игроков превышают 2500 сообщений/с, по копиям — нет',async()=>{
    const old=await measure(100,{live:false,share:.4,seconds:1});
    assert.ok(old.perSecond>2500,'на старой частоте '+old.perSecond+'/с');
    const all=await measure(100,{city:true,seconds:6});
    assert.ok(all.perSecond<1500,'по копиям '+all.perSecond+'/с');
    assert.ok(all.copies>=6&&all.copies<=9&&all.biggest<=19,JSON.stringify(all));
    const full=await measure(16,{city:true,seconds:6});
    assert.ok(full.perSecond>120&&full.perSecond<240,'полная копия '+full.perSecond+'/с');
});

test('Вдвоём и втроём позиции идут так же часто, как раньше',async()=>{
    for(const n of [2,3]){
        const was=await measure(n,{live:false,seconds:4}),now=await measure(n,{seconds:4});
        assert.ok(now.perSecond>=was.perSecond*.9,n+': было '+was.perSecond+', стало '+now.perSecond);
    }
});

test('Один в копии почти молчит: 1000 одиночек в разных районах не съедают запас сообщений',async()=>{
    const one=await measure(1,{seconds:10});
    assert.ok(one.perSecond<=1,'одиночка шлёт '+one.perSecond+'/с');
});

test('Частота: стоящего не забывают (порог 8 с), едущий шлёт чаще идущего, копия держит бюджет',()=>{
    for(let n=2;n<=19;n++)for(const squeeze of [1,.5,.125])assert.ok(lib.netPeriod(n,0,0,squeeze)<7000);
    assert.equal(lib.netPeriod(3,3,1),120);
    assert.ok(lib.netPeriod(16,17,2)<lib.netPeriod(16,17,1));
    for(let n=4;n<=16;n++)for(let m=1;m<=n;m++){
        const perSecond=n*m*1000/lib.netPeriod(n,m,1)+n*(n-m)*1000/lib.netPeriod(n,m,0);
        assert.ok(perSecond<=205,n+' человек, идут '+m+': '+perSecond);
    }
});

test('Границы: город, новые кварталы и автодром — город; усадьбы и карьер — район; на черте не прыгаем',()=>{
    const {plan,ctx}=require('../tools/harness').load(),z=lib.netZone;
    for(const b of plan.buildings)assert.equal(z((b.x0+b.x1)/2,(b.z0+b.z1)/2),'city',b.name);
    const run=c=>vm.runInContext(c,ctx);
    const a=run('raceArea'),g=run('raceGate');
    for(const [x,q] of [[a.x0,a.z0],[a.x1,a.z1],[g.x,g.z],[g.arrive.x,g.arrive.z]])assert.equal(z(x,q),'city','автодром '+x+','+q);
    // d8 «Горный перевал» по координатам лежит на северном квартале города — там живёт город.
    for(const e of run('homeEstates'))if(e.id!=='d8')for(const [x,q] of [[e.x0,e.z0],[e.x1,e.z1],[e.x0,e.z1],[e.x1,e.z0]])
        assert.equal(z(x,q),'home',e.name+' '+x+','+q);
    assert.equal(z(-4,36),'home');assert.equal(z(333,62),'home');
    assert.equal(z(12,8,'city'),'city');assert.equal(z(12,8,'home'),'home');assert.equal(z(-8,8,'city'),'home');
});

// Игроки прямо на createNetLive: видно места, копии и друзей.
function lives(sim){
    const list=[];
    function add(id,at,pals=()=>[]){
        const p={id,at:{...at},got:[],dropped:[],said:null,client:sim.client()};
        p.live=lib.createNetLive({client:p.client,id,hood:'riverside',where:()=>p.at,now:()=>sim.clock,stamp:()=>sim.clock,later:sim.later,random:sim.random,
            friends:{uids:()=>[],copies:zone=>pals().filter(f=>f.said?.zone===zone).map(f=>f.said.copy),
                tell(place){p.said=place;for(const f of pals())sim.later(()=>f.live.friendAt(place),60);}},
            on:{pos:m=>p.got.push(m),social(){},shun(){},drop:pid=>p.dropped.push(pid),count(){}}});
        list.push(p);return p;
    }
    const tick=()=>{for(const p of list)p.live.update();};
    return {add,list,run:(ms)=>sim.run(ms,50,tick)};
}

test('100 человек вошли в одну и ту же секунду: каждому место, в копиях не больше 19',async()=>{
    const sim=createSim(),w=lives(sim);
    for(let i=0;i<100;i++)w.add('p'+i,town);
    await w.run(20000);
    const sizes={};for(const p of w.list){assert.ok(p.live.ready);sizes[p.live.name]=(sizes[p.live.name]||0)+1;}
    assert.ok(Object.values(sizes).every(n=>n<=19),JSON.stringify(sizes));
    assert.ok(Object.keys(sizes).length<=9,JSON.stringify(sizes));
    for(const p of w.list)assert.equal(p.client.list.filter(c=>c).length,1,'лишние каналы');
});

test('Друзья попадают в одну копию: и в полную, и когда вошли одновременно',async()=>{
    const sim=createSim(),w=lives(sim),pals=[];
    for(let i=0;i<15;i++)w.add('p'+i,town);
    pals.push(w.add('a',town,()=>pals.filter(f=>f!==pals[0])));
    await w.run(12000);
    assert.equal(w.list.filter(p=>p.live.place.copy===1).length,16);
    pals.push(w.add('b',town,()=>[pals[0]]));   // копия друга уже полная
    await w.run(3000);
    assert.equal(pals[1].live.place.copy,pals[0].live.place.copy);
    const stranger=w.add('c',town);await w.run(3000);
    assert.notEqual(stranger.live.place.copy,1);
    // Двое друзей, разнесённые по разным копиям, сходятся сами.
    const s2=createSim(),v=lives(s2),duo=[];
    for(let i=0;i<14;i++)v.add('q'+i,town);
    await v.run(8000);
    for(const id of ['x','y'])duo.push(v.add(id,town,()=>duo.filter(f=>f.id!==id)));
    for(let i=0;i<6;i++)v.add('r'+i,town);
    await v.run(15000);
    assert.equal(duo[0].live.name,duo[1].live.name);
});

test('Свёрнутая игра молчит и освобождает место, открытая возвращается к своим',async()=>{
    const sim=createSim(),w=lives(sim),a=w.add('a',town),b=w.add('b',town);
    await w.run(3000);
    b.live.hide(true);await w.run(10000);
    assert.equal(a.live.count,2,'коротко переключился на другое приложение');
    await w.run(12000);
    assert.equal(a.live.count,1);assert.equal(b.live.ready,false);assert.equal(b.client.list.length,0);
    assert.deepEqual(a.dropped,['b']);
    b.live.hide(false);await w.run(3000);
    assert.equal(a.live.count,2);assert.equal(b.live.name,a.live.name);
});

test('Обрыв у всех: возвращаются в те же копии, шлют реже, потом частота восстанавливается',async()=>{
    const sim=createSim(),w=lives(sim);
    for(let i=0;i<20;i++)w.add('p'+i,town);
    await w.run(15000);
    const before=w.list.map(p=>p.live.name);
    for(const p of w.list)p.client.list[0].cut(600+sim.random()*3400);
    await w.run(200);
    for(const p of w.list){assert.equal(p.live.ready,false);p.live.send('pos',{id:p.id});}   // не падает и не шлёт
    await w.run(9000);
    assert.deepEqual(w.list.map(p=>p.live.name),before);
    assert.ok(w.list.every(p=>p.live.ready&&p.live.squeeze<1));
    await w.run(200000);
    assert.ok(w.list.every(p=>p.live.squeeze===1));
});

test('Двое вместе идут в город и обратно: друг у друга на экране не исчезают; с чужими общего канала нет',async()=>{
    const sim=createSim(),P=createPlayers(sim),a=P.add(valley),b=P.add(valley),far=P.add(valley);
    await sim.run(4000,FRAME,()=>P.step(FRAME/1000,0));
    assert.equal(a.net.players,3);
    let lost=0;
    const walk=async(x0,x1,ms)=>{const t0=sim.clock;await sim.run(ms,FRAME,()=>{
        const k=Math.min(1,(sim.clock-t0)/(ms-4000));
        a.self.x=x0+(x1-x0)*k;b.self.x=a.self.x-1.5;a.self.z=b.self.z=8;a.self.anim=b.self.anim='walk';
        P.players.forEach(q=>q.net.update(FRAME/1000));
        for(const q of [a,b])if(!q.net.people.some(p=>Math.abs(p.x-q.self.x)<6))lost++;
    });};
    await walk(-20,60,25000);
    assert.equal(lost,0,'друг моргнул по дороге в город');
    assert.equal(a.net.players,2,'оставшийся в долине ещё виден');
    assert.equal(far.net.players,1);
    const names=()=>a.client.list.length;
    assert.equal(names(),2,'каналы: район и копия');
    await walk(60,-20,25000);
    assert.equal(lost,0,'друг моргнул по дороге домой');
    assert.equal(a.net.players,3);
});

test('Внешность едет только новичкам, житель собирается один раз и сразу одетым',async()=>{
    const sim=createSim(),P=createPlayers(sim),a=P.add(valley);
    await sim.run(3000,FRAME,()=>P.step(FRAME/1000,1));
    const b=P.add(valley);
    await sim.run(3000,FRAME,()=>P.step(FRAME/1000,1));
    for(const q of [a,b]){assert.equal(q.loaded.length,1);assert.ok(q.loaded[0]?.hair,'собран без внешности');}
    const was=sim.count.bytes,n=sim.count.broadcast;
    await sim.run(20000,FRAME,()=>P.step(FRAME/1000,1));
    const size=(sim.count.bytes-was)/(sim.count.broadcast-n);
    assert.ok(size<260,'средняя позиция '+Math.round(size)+' байт');
});

test('Редкие позиции (раз в 1,3 с): чужой идёт ровно, без рывков и остановок',async()=>{
    const sim=createSim(),P=createPlayers(sim);
    for(let i=0;i<16;i++)P.add({x:-20-i,z:30});
    const move=()=>{for(const q of P.players){q.self.z=30+1.5*sim.clock/1000;q.self.anim='walk';}for(const q of P.players)q.net.update(FRAME/1000);};
    await sim.run(12000,FRAME,move);
    const see=()=>P.players[0].net.people.find(p=>Math.abs(p.x+27)<.01).z;
    let last=see(),min=9,max=0;
    await sim.run(8000,FRAME,()=>{move();const z=see(),v=(z-last)*60;last=z;min=Math.min(min,v);max=Math.max(max,v);});
    assert.ok(max<2.6,'рывок '+max+' м/с');assert.ok(min>=0,'назад '+min);
    assert.ok(Math.abs(last-P.players[7].self.z)<4.5,'отстал на '+(P.players[7].self.z-last));
});

test('Друзья по закрытому каналу пары говорят, где они; мусор из сети не принимается',async()=>{
    const el=()=>new Proxy(function(){},{get:(o,k)=>k==='style'||k==='dataset'||k==='classList'?el():k===Symbol.toPrimitive?()=>'':k==='open'?false:k==='offsetWidth'?0:o[k]??el(),set:(o,k,v)=>(o[k]=v,true),apply:()=>el()});
    const sim=createSim(),ids=['a','b'].map(c=>c.repeat(8)+'-0000-4000-8000-000000000000'),said=[];
    const make=i=>{
        const ctx=vm.createContext({console,setInterval(){},clearInterval(){},setTimeout:sim.later,clearTimeout(){},addEventListener(){},Event:class{},Audio:class{},walkFeedback(){},
            document:{createElement:el,querySelectorAll:()=>[],getElementById(){},head:el(),body:el(),dispatchEvent(){}}});
        vm.runInContext(read('friends.js'),ctx);
        const rows={friendships:[{a:ids[0],b:ids[1],requester:ids[0],status:'accepted',secret:'s'}],profiles:[{id:ids[1-i],nick:'Друг'+i}],blocks:[]};
        const client=Object.assign(sim.client(),{from:t=>({select(){const r=Promise.resolve({data:rows[t]});r.in=()=>r;return r;}})});
        return ctx.createFriends({client,me:ids[i],people:()=>[],onWhere:p=>said.push([i,p.copy])});
    };
    const a=make(0);await sim.run(500);
    a.tellWhere({zone:'city',hood:'riverside',copy:3,x:60,z:5,model:'mark'});
    const b=make(1);await sim.run(1000);   // друг зашёл позже — узнал сразу
    assert.deepEqual(said,[[1,3]]);
    const w=b.wheres()[0];assert.equal(w.uid,ids[0]);assert.equal(w.zone,'city');assert.equal(w.x,60);
    a.tellWhere({zone:'home',hood:'<b>',copy:-1,x:NaN,z:5});await sim.run(300);
    assert.equal(b.wheres()[0].zone,'city','мусор из сети принят');
});

test('Машина в людной копии (раз в 0,6 с) едет плавно, без замираний',async()=>{
    let clock=1_000_000;
    class FakeDate extends Date{static now(){return clock;}}
    context.Date=FakeDate;context.performance={now:()=>clock};
    for(const f of ['vendor/snapshot-interpolation.min.js','net-cars.js'])vm.runInContext(read(f)+(f.includes('snapshot')?';this.Snap=Snap;':''),context);
    const cars=context.createNetCars(THREE,new THREE.Scene(),{load:async()=>new THREE.Group(),dress(){}});
    const send=()=>cars.receive('p',context.packNetCar({model:'hatchback',x:0,y:0,z:(clock-1e6)/1000*12,v:12,steer:0}),null,clock);
    send();await new Promise(setImmediate);
    let last=null,min=99,max=0;
    for(let i=1;i<=60*12;i++){
        clock+=FRAME;if(i%36===0)send();cars.update(FRAME/1000);
        const z=cars.car('p').mesh?.position.z;
        if(i>60*5&&last!==null){const v=(z-last)*60;min=Math.min(min,v);max=Math.max(max,v);}last=z;
    }
    assert.ok(min>9&&max<15,'скорость '+min.toFixed(1)+'…'+max.toFixed(1)+' при 12 м/с');
});

test('Свой сервер: копию назначает он, позиции пачкой; не отвечает — игра уходит на Supabase',async()=>{
    const sim=createSim(),sockets=[];
    class Socket{constructor(url,protocols){Object.assign(this,{url,protocols,readyState:1,bufferedAmount:0,sent:[]});sockets.push(this);}send(m){this.sent.push(JSON.parse(m));}close(){this.closed=true;}}
    const got=[],client=sim.client();client.auth={getSession:async()=>({data:{session:{access_token:'a.b.c'}}})};
    const live=lib.createNetLive({client,id:'me',hood:'riverside',where:()=>town,server:'wss://game.test/',Socket,now:()=>sim.clock,stamp:()=>sim.clock,later:sim.later,random:sim.random,
        on:{pos:m=>got.push(m),drop(){},count(){}}});
    const run=ms=>sim.run(ms,50,()=>live.update());
    await run(100);
    const s=sockets[0];
    assert.match(s.url,/^wss:\/\/game\.test\/live\?zone=city&id=me/);assert.ok(!s.url.includes('a.b.c'),'токен в адресе');
    assert.deepEqual([...s.protocols],['riverside','jwt.a.b.c']);
    s.onmessage({data:JSON.stringify({e:'seat',copy:4,who:['x']})});await run(100);
    assert.equal(live.name,'live:city:4');assert.equal(live.count,2);assert.equal(live.period(1),120);
    s.onmessage({data:JSON.stringify({e:'tick',d:[{id:'x',x:1,z:2,yaw:0,look:null},{id:'me',x:0,z:0,yaw:0}]})});
    assert.deepEqual(got.map(m=>m.id),['x']);
    s.onmessage({data:JSON.stringify({e:'tick',d:[{id:'x',x:5,ride:[1,1,0,0]},{id:'x',ride:null}]})});
    assert.equal(got[1].z,2);assert.ok(got[1].ride);assert.ok(!('look' in got[1])&&!('ride' in got[2])&&got[2].x===5);
    s.onclose();await run(8000);
    assert.equal(live.name,'live:city:4','соседи по копии остаются вместе');assert.ok(live.ready);assert.equal(sockets.length,1);
    for(let i=0;i<95&&sockets.length<2;i++)await run(1000);assert.equal(sockets.length,2,'на сервер не вернулся');assert.ok(live.ready,'пока ждём сервер, люди видны');
    sockets[1].onmessage({data:JSON.stringify({e:'seat',copy:2,who:[]})});await run(5000);
    assert.equal(live.period(1),120);assert.equal(client.list.length,0,'лишний канал Supabase');
});

test('Переподключение вразнобой: паузы из account.js доходят до supabase-js и разбросаны',()=>{
    const options=read('account.js').match(/const ACCOUNT_REALTIME=[\s\S]*?\};\n/)[0];
    const ctx=vm.createContext({console,URL,Headers,fetch(){},setTimeout,clearTimeout,setInterval,clearInterval,WebSocket:class{},AbortController,TextEncoder,TextDecoder,btoa,atob});
    vm.runInContext(options+read('supabase.js')+';this.c=supabase.createClient("https://x.test","k",{auth:{persistSession:false,autoRefreshToken:false},realtime:ACCOUNT_REALTIME});',ctx);
    const first=Array.from({length:100},()=>ctx.c.realtime.reconnectAfterMs(1));
    assert.ok(Math.min(...first)>=500&&Math.max(...first)<=4000);
    const busiest=Math.max(...Array.from({length:10},(_,i)=>first.filter(t=>t>=i*400&&t<i*400+400).length));
    assert.ok(busiest<=30,'в одни 0,4 с вернулись '+busiest+' из 100');
    assert.ok(ctx.c.realtime.reconnectAfterMs(9)<=30000);
});
