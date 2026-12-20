'use strict';
// Живые гонки (walk/race-net.js): общий «брокер» в памяти вместо Supabase — без сети и базы.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const read=f=>fs.readFileSync(path.join(__dirname,'../walk',f),'utf8');

function world(){
    let clock=5_000_000;
    const events=[],channels=new Map(),sent={};
    const ctx=vm.createContext({console,CustomEvent:class{constructor(t,o){this.type=t;this.detail=o?.detail;}},
        dispatchEvent:e=>events.push(e)});
    ctx.globalThis=ctx;
    vm.runInContext(read('net-cars.js'),ctx);
    vm.runInContext(read('race-net.js'),ctx);
    function client(who){
        return {channel(name,{config}){
            const list=channels.get(name)||[];channels.set(name,list);
            const handlers=[],me={who,key:config.presence.key,meta:null,handlers};
            const sync=()=>{for(const c of list)for(const h of c.handlers)if(h.kind==='presence'&&h.event==='sync')h.cb();};
            const ch={
                on(kind,{event},cb){handlers.push({kind,event,cb});return ch;},
                subscribe(cb){list.push(me);cb('SUBSCRIBED');},
                track(meta){me.meta=meta;sync();},
                untrack(){me.meta=null;sync();},
                unsubscribe(){list.splice(list.indexOf(me),1);sync();},
                presenceState(){const o={};for(const c of list)if(c.meta)o[c.key]=[c.meta];return o;},
                send({event,payload}){
                    sent[name]=(sent[name]||0)+list.length;   // как считает Supabase: 1 + получатели
                    for(const c of list)if(c!==me)for(const h of c.handlers)if(h.kind==='broadcast'&&h.event===event)h.cb({payload:JSON.parse(JSON.stringify(payload))});
                }};
            return ch;
        },removeChannel(ch){ch.unsubscribe();}};
    }
    const players=[];
    function join(id,x=0){
        const fed=[];
        const p={id,x,z:0,fed,car:{model:'hatchback',x,y:0,z:0,q:{x:0,y:0,z:0,w:1},steer:0,v:0,tune:{paint:0xc0221d}}};
        p.race=ctx.createRaceNet({client:client(id),room:'riverside',id,name:'Игрок '+id,ui:false,now:()=>clock,
            car:()=>p.car,feedCar:(pid,c,t,time)=>fed.push({pid,c,t,time})});
        players.push(p);return p;
    }
    return {ctx,events,sent,join,players,tick(ms=50,n=1){for(let i=0;i<n;i++){clock+=ms;for(const p of players)p.race.update();}},get clock(){return clock;}};
}
const track={id:'dirt',laps:2,start:{x:0,z:0,yaw:0},grid:[{x:0,z:0},{x:3,z:0},{x:0,z:-5},{x:3,z:-5}]};

test('Двое на старте: оба готовы → общий отсчёт, места на старте, места в гонке, финиш',()=>{
    const w=world(),a=w.join('aaa'),b=w.join('bbb',3);
    a.race.track(track);w.tick();b.race.track(track);w.tick();
    assert.deepEqual([...a.race.lobby],['aaa','bbb']);
    assert.equal(a.race.state,'lobby');
    // Пока гонки нет — канал молчит.
    w.tick(50,40);
    assert.equal(w.sent['race:riverside-dirt']||0,0);
    a.race.track(track);   // повторный вызов каждый кадр ничего не ломает
    assert.equal(a.race.state,'lobby');
    a.race.ready(true);w.tick();
    assert.equal(a.race.state,'lobby','старт без второго игрока');
    b.race.ready(true);w.tick();
    const counts=w.events.filter(e=>e.type==='riverside:race-countdown');
    assert.equal(counts.length,2);
    assert.deepEqual(counts.map(e=>e.detail.slot).sort(),[0,1]);
    assert.ok(counts.every(e=>e.detail.at>w.clock&&e.detail.grid));
    assert.ok(a.race.racing&&b.race.racing);
    w.tick(100,31);
    assert.equal(w.events.filter(e=>e.type==='riverside:race-go').length,2);
    // Каждый шлёт 5 раз в секунду; машина доходит до соперника.
    const before=w.sent['race:riverside-dirt'];
    w.tick(50,20);   // 1 секунда
    const per=(w.sent['race:riverside-dirt']-before)/2/2;   // на игрока, без получателя
    assert.ok(per>=4&&per<=6,'сообщений в секунду: '+per);
    assert.ok(a.fed.length&&a.fed.at(-1).pid==='bbb'&&a.fed.at(-1).c.length===11);
    // Прогресс: b впереди по кругу.
    a.race.progress({lap:1,gate:3,frac:.5});b.race.progress({lap:2,gate:0,frac:.1});
    w.tick(250,2);
    assert.equal(a.race.places.find(r=>r.id==='bbb').place,1);
    assert.equal(b.race.places.find(r=>r.id==='aaa').place,2);
    // Финиш обоих → конец, одинаковые места у обоих.
    b.race.finish(61000);w.tick();
    assert.ok(a.race.racing,'гонка кончилась, а второй ещё едет');
    a.race.finish(64000);w.tick();
    const ends=w.events.filter(e=>e.type==='riverside:race-end');
    assert.equal(ends.length,2);
    for(const e of ends)assert.deepEqual([...e.detail.places.map(r=>r.id)],['bbb','aaa']);
    assert.equal(a.race.state,'lobby');
});

test('Пятый на старте только смотрит; уехал со старта — канал закрыт',()=>{
    const w=world();
    const ps=['p1','p2','p3','p4','p5'].map((id,i)=>{const p=w.join(id,i);p.race.track(track);w.tick();return p;});
    assert.deepEqual([...ps[4].race.lobby],['p1','p2','p3','p4']);
    for(const p of ps)p.race.ready(true);
    w.tick();
    assert.ok(ps.slice(0,4).every(p=>p.race.racing));
    assert.equal(ps[4].race.racing,false);
    // Пятый уезжает — отключается.
    ps[4].car.x=200;w.tick();
    assert.equal(ps[4].race.state,'idle');
});

test('Соперник закрыл игру посреди гонки — гонка не зависает',()=>{
    const w=world(),a=w.join('aaa'),b=w.join('bbb',3);
    a.race.track(track);b.race.track(track);w.tick();
    a.race.ready();b.race.ready();w.tick(100,35);
    assert.equal(a.race.state,'racing');
    w.players.splice(1,1);b.race.leave();   // вкладка закрыта
    w.tick(500,3);
    a.race.finish(70000);w.tick();
    const end=w.events.filter(e=>e.type==='riverside:race-end').at(-1);
    assert.ok(end,'гонка не закончилась');
    assert.equal(end.detail.places[0].id,'aaa');
});

test('Места: финишировавшие по времени, дрифт по очкам, остальные по пути',()=>{
    const {ctx}=world();
    const r=ctx.racePlaces([{id:'a',lap:3,gate:1},{id:'b',fin:true,ms:90000},{id:'c',fin:true,ms:80000},{id:'d',lap:3,gate:2,frac:.1}]);
    assert.deepEqual([...r.map(x=>x.id)],['c','b','d','a']);
    const d=ctx.racePlaces([{id:'a',fin:true,ms:60000,score:120},{id:'b',fin:true,ms:60000,score:300}]);
    assert.deepEqual([...d.map(x=>x.id)],['b','a']);
});

test('Дрифт: до финиша места по очкам, очки доходят до соперника',()=>{
    const w=world(),a=w.join('aaa'),b=w.join('bbb',3),drift={...track,id:'drift',laps:0};
    a.race.track(drift);b.race.track(drift);w.tick();
    a.race.ready();b.race.ready();w.tick(100,35);
    a.race.progress({lap:1,gate:0,frac:.5,score:300});b.race.progress({lap:1,gate:0,frac:.5,score:900});
    w.tick(250,2);
    assert.equal(a.race.places.find(r=>r.id==='bbb').place,1);
    assert.equal(b.race.places.find(r=>r.id==='bbb').place,1);
});
