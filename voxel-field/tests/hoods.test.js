'use strict';
// Районы домов (walk/hood.js) и дом по участкам (walk/net.js). SQL проверяет supabase/tests/hoods.mjs.
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const file=name=>fs.readFileSync(path.join(__dirname,'..',name),'utf8');
const {createHomeHood,guestStore}=require('../walk/hood.js');
const copy=v=>v&&JSON.parse(JSON.stringify(v)),tick=()=>new Promise(r=>setImmediate(r));
const storage=start=>{const m=new Map(Object.entries(start||{}));
    return {m,getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,String(v)),removeItem:k=>m.delete(k)};};
const EARTH='riverside.walk.earth.v1',SOFA='riverside.walk.furniture.v1',HOOD='riverside.walk.hood.v1';

// ---------- вид из гостей ----------
test('В гостях свой дом на устройстве не меняется, а монеты и рюкзак сохраняются',()=>{
    const raw=storage({[EARTH]:JSON.stringify({landscape:[{x:1,z:1}],walls:[{x:1,z:1,axis:'x'}],beds:[[1]],family:{coins:10}}),[SOFA]:'[{"id":"sofa"}]'});
    const view=guestStore(raw);
    assert.equal(view.get(SOFA),null,'своей мебели в чужом районе нет');
    const d=JSON.parse(view.get(EARTH));assert.equal(d.landscape,undefined);assert.equal(d.family.coins,10);
    // Игра рисует дом друга и сохраняет всё как обычно.
    d.landscape=[{x:9,z:9}];d.walls=[];d.pits=[1];d.family.coins=25;
    view.set(EARTH,JSON.stringify(d));view.set(SOFA,'[{"id":"friend-bed"}]');
    assert.deepEqual(JSON.parse(view.get(EARTH)).landscape,[{x:9,z:9}]);assert.equal(view.get(SOFA),'[{"id":"friend-bed"}]');
    const home=JSON.parse(raw.getItem(EARTH));
    assert.deepEqual(home.landscape,[{x:1,z:1}]);assert.deepEqual(home.walls,[{x:1,z:1,axis:'x'}]);assert.deepEqual(home.beds,[[1]]);
    assert.equal(home.pits,undefined);assert.equal(home.family.coins,25);
    assert.equal(raw.getItem(SOFA),'[{"id":"sofa"}]');
});

// ---------- какой район открыть ----------
function hood(values,{search='',answer,signed=true,uid='u1'}={}){
    const raw=storage(values),calls=[],went=[];
    const client={rpc:async(name,args)=>{calls.push([name,args]);return answer?answer(name,args):{error:{code:'PGRST202',message:'schema cache'}};}};
    let installed=null;
    const h=createHomeHood({raw,search,install:v=>{installed=v;},go:q=>went.push(q),pause:()=>new Promise(()=>{})});
    return {h,raw,calls,went,view:()=>installed,start:()=>h.start({client,signedIn:signed,id:uid})};
}
const joined=room=>async()=>({data:{room,plots:0}});
test('Пока hoods.sql не вставлен, комната берётся из ссылки, как раньше',async()=>{
    for(const [search,room] of [['','riverside'],['?room=Proba 1','proba1'],['?room=riverside-2','riverside-2']]){
        const a=hood({},{search});await a.start();
        assert.equal(a.h.room,room);assert.equal(a.h.visiting,false);assert.equal(a.h.works,false);
        assert.equal(await a.h.rejoin(),false);assert.deepEqual(a.went,[]);
    }
});
test('Гость без аккаунта живёт в riverside и сервер не спрашивает',async()=>{
    const a=hood({},{signed:false});await a.start();
    assert.equal(a.h.room,'riverside');assert.equal(a.h.visiting,false);assert.equal(a.calls.length,0);
});
test('Новичок попадает в район, который дал сервер; с участком сервер больше не спрашиваем',async()=>{
    const a=hood({},{answer:joined('riverside-2')});await a.start();
    assert.equal(a.h.room,'riverside-2');assert.equal(a.h.visiting,false);
    a.h.remember(['home-1-0']);
    const b=hood(Object.fromEntries(a.raw.m),{answer:joined('riverside-9')});await b.start();
    assert.equal(b.h.room,'riverside-2');assert.equal(b.calls.length,0);
    // Другой ребёнок на том же планшете — со своим районом.
    const c=hood(Object.fromEntries(a.raw.m),{answer:joined('riverside'),uid:'u2'});await c.start();
    assert.equal(c.h.room,'riverside');
});
test('Сервер молчит: играем в последнем районе, а позже узнаём настоящий',async()=>{
    let down=true;
    const a=hood({},{answer:async()=>down?{error:{message:'нет связи'}}:{data:{room:'riverside-3'}}});
    await a.start();assert.equal(a.h.room,'riverside');
    down=false;await a.h.check();assert.deepEqual(a.went,['?']);
    assert.equal(JSON.parse(a.raw.getItem(HOOD)).room,'riverside-3');
});
test('В гости к другу и домой: чужой район по ссылке, свой остаётся своим',async()=>{
    const own={[HOOD]:JSON.stringify({room:'riverside',uid:'u1',plots:['home-0-0']}),[SOFA]:'[{"id":"sofa"}]'};
    const a=hood(own,{answer:joined('riverside')});await a.start();
    await a.h.visit('riverside-2','home-1-0');assert.deepEqual(a.went,['?room=riverside-2&at=home-1-0']);
    const b=hood(own,{search:a.went[0],answer:joined('riverside')});await b.start();
    assert.equal(b.h.visiting,true);assert.equal(b.h.home,'riverside');assert.equal(b.h.shops,'riverside');assert.equal(b.view().get(SOFA),null);
    b.h.remember(['home-3-2']);assert.deepEqual(JSON.parse(b.raw.getItem(HOOD)).plots,['home-0-0'],'чужое не запоминаем как своё');
    await b.h.goHome();assert.deepEqual(b.went,['?']);
});

// ---------- участки в игре и в hoods.sql одни и те же ----------
test('Границы участков в homestead.js и hoods.sql совпадают',()=>{
    const ctx=vm.createContext({});vm.runInContext(file('walk/homestead.js')+';this.lots=allHomeLots({x:-75,z:19,width:111,depth:100});',ctx);
    const sql=file('../supabase/hoods.sql'),[,xs,zs]=/values\(array\[([-\d,]+)\], array\[([-\d,]+)\]\)/.exec(sql).map(t=>t.split(',').map(Number));
    const want=new Map();
    for(let c=0;c<4;c++)for(let r=0;r<3;r++)want.set(`home-${c}-${r}`,[xs[c],c<3?xs[c+1]-1:xs[4],zs[r],r<2?zs[r+1]-1:zs[3]]);
    for(const [,id,x,z] of sql.matchAll(/\('(d\d)',(-?\d+),(-?\d+)\)/g))for(let c=0;c<2;c++)for(let r=0;r<2;r++)
        want.set(`${id}-${c}-${r}`,[+x+30*c,+x+30*c+29,+z+30*r,+z+30*r+29]);
    assert.equal(ctx.lots.length,44);assert.equal(want.size,44);
    for(const l of ctx.lots)assert.deepEqual([l.x0,l.x1,l.z0,l.z1],want.get(l.id),l.id);
});

// ---------- дом по участкам: настоящий net.js и сервер в памяти ----------
const {server,game,cell,kinds,built}=require('./fixtures/house-stand.js');

test('Двое строят одновременно: ничего не теряется, каждый шлёт только свой участок',async()=>{
    const db=server(),a=await game(db),b=await game(db,{who:'b',plots:['o']});db.saves.length=0;
    for(let i=0;i<10;i++){a.put(cell(1+i,1));b.put(cell(101+i,1));await Promise.all([a.run(900),b.run(900)]);}
    await Promise.all([a.run(6000),b.run(6000)]);
    assert.equal(built(db).length,20);assert.equal(a.earth.landscape.size,20);assert.equal(b.earth.landscape.size,20);
    for(const s of db.saves)assert.deepEqual(s.ids,s.who==='a'?['m']:['o']);
    assert.equal(db.rowWrites,0,'общий ряд клиент больше не пишет');
});
test('Повторная загрузка ничего не двоит и ничего не шлёт',async()=>{
    const db=server(),values=new Map(),a=await game(db,{values});
    a.put(cell(1,1));a.setItems([{id:'bed',x:2,z:2,rot:0}]);await a.run(3000);
    const before=JSON.stringify(db.rooms);db.saves.length=0;
    for(let i=0;i<2;i++){const again=await game(db,{values});assert.equal(again.earth.landscape.size,1);assert.equal(again.items().length,1);}
    assert.equal(db.saves.length,0);assert.equal(JSON.stringify(db.rooms),before);
});
test('Без функций на сервере дом сохраняется в общий ряд, как раньше',async()=>{
    const db=server(false),a=await game(db,{known:false});a.put(cell(3,3));await a.run(4000);
    assert.deepEqual(db.row.riverside.landscape.map(b=>b.x),[3]);
});
test('Общий ряд перенесён в участки, пока вкладка была закрыта: дом тот же',async()=>{
    const db=server(false),values=new Map(),a=await game(db,{values,known:false});
    a.put(cell(3,3));a.setItems([{id:'bed',x:4,z:4,rot:0}]);await a.run(4000);
    const r=db.row.riverside;db.functions=true;db.rooms.riverside={m:{rev:++db.rev,data:Object.fromEntries(kinds.map(k=>[k,r[k]||[]]))}};
    const b=await game(db,{values});await b.run(3000);
    assert.equal(b.earth.landscape.size,1);assert.deepEqual(b.items().map(i=>i.id),['bed']);assert.deepEqual(built(db),[3]);
});
test('В гостях ничего не пишем, а дома всё на месте',async()=>{
    const db=server(),values=new Map(),a=await game(db,{values});a.put(cell(1,1));await a.run(3000);
    await (await game(db,{who:'f',plots:['m'],room:'riverside-2'}).then(async f=>{f.put(cell(7,7));await f.run(3000);return f;}));
    db.saves.length=0;db.wire.length=0;
    const g=await game(db,{values,home:'riverside',room:'riverside-2'});
    assert.deepEqual([...g.earth.landscape.keys()],['7,7'],'виден дом друга, своего здесь нет');
    g.put(cell(8,8));await g.run(5000);assert.equal(db.saves.length,0);
    const back=await game(db,{values});assert.deepEqual([...back.earth.landscape.keys()],['1,1']);assert.deepEqual(built(db),[1]);
});
test('Гость построился в riverside и получил участок в другом районе: дом едет с ним, чужие дома — нет',async()=>{
    const db=server(),values=new Map();
    await (await game(db,{who:'b',plots:['o']}).then(async b=>{b.put(cell(101,1));await b.run(3000);return b;}));db.wire.length=0;
    // Сначала играл в riverside без участка: видел дом соседа.
    const a=await game(db,{values,plots:[]});assert.equal(a.earth.landscape.size,1);
    a.put(cell(5,5));   // на участке m, пока ещё не записанном за ним
    const moved=await game(db,{values,room:'riverside-2'});await moved.run(3000);
    assert.deepEqual([...moved.earth.landscape.keys()],['5,5']);
    assert.deepEqual(db.parts('riverside-2').m.data.landscape.map(b=>b.x),[5]);assert.equal(db.parts('riverside-2').o,undefined);
});
