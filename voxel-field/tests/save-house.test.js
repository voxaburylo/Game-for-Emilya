'use strict';
// 22.12.2026 (R6 №1, №2, №5, №11): дом уходит на сервер во время игры, снесённое и проданное не возвращается.
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'../walk/net.js'),'utf8');
const tick=()=>new Promise(r=>setImmediate(r));
const cell=(x,z,more)=>({x,z,type:'foundation',...more}),wall=(x,z)=>({x,z,axis:'x'});

// Игра в памяти: настоящий net.js, общая база и часы под управлением теста.
function stand(){
    const db={row:null,writes:0,down:false,lots:true};
    const copy=v=>v&&JSON.parse(JSON.stringify(v));
    function device(){
        const values=new Map(),earthSave={landscape:[],walls:[]};
        function launch(){
            let now=1e6,seq=0,connect;const jobs=new Map(),events={};
            const localStorage={getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,String(v)),removeItem:k=>values.delete(k)};
            const earth={unfit:new Set(),landscape:new Map(earthSave.landscape.map(b=>[b.x+','+b.z,copy(b)])),walls:new Map(earthSave.walls.map(w=>[w.x+','+w.z+','+w.axis,copy(w)])),
                touch(){earthSave.landscape=copy([...earth.landscape.values()]);earthSave.walls=copy([...earth.walls.values()]);}};
            const furniture={storage:'riverside.walk.furniture.v1',reload:async()=>{}};
            const channel={on(){},send(){},track(){},subscribe(f){connect=f;}};
            const client={channel:()=>channel,from:()=>({
                select:()=>({eq:()=>({maybeSingle:async()=>db.down?{error:{message:'down'}}:{data:db.row&&{data:copy(db.row)}}})}),
                upsert:async({data})=>{if(db.down)return {error:{message:'down'}};db.row=copy(data);db.writes++;if(db.during)db.during();return {};}})};
            const el=()=>({style:{},setAttribute(){},append(){},remove(){}});
            const ctx=vm.createContext({window:{},URLSearchParams,location:{search:''},localStorage,Date:class extends Date{static now(){return now;}},Math,JSON,console:{warn(){}},
                document:{createElement:el,head:{append(){}},body:{append(){}},addEventListener(){}},
                addEventListener:(k,f)=>{events[k]=f;},wallKey:(x,z,a)=>x+','+z+','+a,
                setInterval:(f,ms)=>jobs.set(++seq,{f,ms,at:now+ms,again:true}),setTimeout:(f,ms)=>{jobs.set(++seq,{f,at:now+ms});return seq;},clearTimeout:n=>jobs.delete(n),
                Account:{client,signedIn:true,id:'a'},supabase:{},Homestead:{server:true,loaded:db.lots,mine:new Set(['m']),lots:[{id:'m',x0:0,x1:50,z0:0,z1:50},{id:'o',x0:100,x1:150,z0:0,z1:50}]}});
            vm.runInContext(source,ctx);
            ctx.createNet(null,null,{earth,cottage:{refreshWalls(){}},furniture});
            const items=()=>JSON.parse(values.get(furniture.storage)||'[]');
            return {earth,ctx,values,items,setItems:list=>values.set(furniture.storage,JSON.stringify(list)),connect:async()=>{await connect('SUBSCRIBED');await tick();},
                hide:async()=>{events.pagehide?.();await tick();},
                async run(ms){for(const end=now+ms;;){
                    const next=[...jobs].filter(([,j])=>j.at<=end).sort((a,b)=>a[1].at-b[1].at)[0];
                    if(!next){now=end;return;}
                    now=next[1].at;if(next[1].again)next[1].at+=next[1].ms;else jobs.delete(next[0]);
                    next[1].f();for(let i=0;i<8;i++)await tick();
                }},
                build(b){earth.landscape.set(b.x+','+b.z,b);earth.touch();},wall(w){earth.walls.set(w.x+','+w.z+','+w.axis,w);earth.touch();}};
        }
        return {launch};
    }
    return {db,device};
}
// 10 с после входа: проверочные отправки сразу после входа уже прошли.
async function start(db,dev){const g=dev.launch();await g.connect();await g.run(10000);return g;}

test('Построил и не сворачивал игру: дом на сервере через пару секунд',async()=>{
    const {db,device}=stand(),g=await start(db,device());
    g.build(cell(3,3));await g.run(3000);
    assert.equal(db.row.landscape.length,1);
    const n=db.writes;await g.run(20000);
    assert.equal(db.writes,n,'без изменений лишних отправок нет');
});
test('Строит без остановки: отправка всё равно идёт, не реже раза в ~5 секунд',async()=>{
    const {db,device}=stand(),g=await start(db,device());
    const n=db.writes;
    for(let i=0;i<30;i++){g.build(cell(i,1));await g.run(500);}
    assert.ok(db.writes-n>=2,'отправок '+(db.writes-n));
    await g.run(3000);assert.equal(db.row.landscape.length,30);
});
test('Правка во время отправки не теряется',async()=>{
    const {db,device}=stand(),g=await start(db,device());
    db.during=()=>{db.during=null;g.build(cell(9,9));};
    g.build(cell(3,3));await g.run(8000);
    assert.deepEqual(db.row.landscape.map(b=>b.x).sort(),[3,9]);
    assert.equal(g.earth.landscape.size,2);
});
test('Продал диван, игру закрыла система без связи: после входа дивана нет и в базе тоже',async()=>{
    const {db,device}=stand(),dev=device(),g=await start(db,dev);
    g.setItems([{id:'sofa',x:2,z:2,rot:0},{id:'bed',x:4,z:4,rot:0}]);await g.run(3000);
    assert.equal(db.row.furniture.length,2);
    db.down=true;g.setItems([{id:'bed',x:4,z:4,rot:0}]);await g.run(5000);   // сбой: ничего не ушло
    db.down=false;
    const again=await start(db,dev);await again.run(3000);
    assert.deepEqual(again.items().map(i=>i.id),['bed']);
    assert.deepEqual(db.row.furniture.map(i=>i.id),['bed']);
});
test('Снёс стены и пол на планшете — телефон их не возвращает',async()=>{
    const {db,device}=stand(),phone=device(),tablet=device();
    const p=await start(db,phone);for(let i=0;i<5;i++){p.build(cell(i,1));p.wall(wall(i,1));}await p.run(3000);
    const t=await start(db,tablet);assert.equal(t.earth.walls.size,5);
    for(const k of ['0,1,x','1,1,x'])t.earth.walls.delete(k);t.earth.landscape.delete('0,1');t.earth.touch();await t.run(3000);
    assert.equal(db.row.walls.length,3);
    const back=await start(db,phone);await back.run(3000);
    assert.equal(back.earth.walls.size,3);assert.equal(back.earth.landscape.size,4);
    assert.equal(db.row.walls.length,3);
});
test('Построил и перекрасил без связи: при входе это остаётся',async()=>{
    const {db,device}=stand(),dev=device(),g=await start(db,dev);
    g.build(cell(1,1));await g.run(3000);db.down=true;
    g.build(cell(1,1,{floor:'oak'}));g.build(cell(2,1));await g.run(3000);db.down=false;
    const again=await start(db,dev);await again.run(3000);
    assert.equal(db.row.landscape.find(b=>b.x===1).floor,'oak');assert.equal(db.row.landscape.length,2);
});
test('Первая загрузка дома не удалась: игра пробует снова и потом сохраняет',async()=>{
    const {db,device}=stand();db.down=true;
    const g=await start(db,device());g.build(cell(3,3));await g.run(10000);
    assert.equal(db.writes,0);
    db.down=false;await g.run(40000);
    assert.equal(db.row.landscape.length,1);
});
test('Пока участки не пришли, дом с базой не сводим: снесённое не возвращается',async()=>{
    const {db,device}=stand(),dev=device(),g=await start(db,dev);
    g.build(cell(1,1));g.build(cell(2,1));await g.run(3000);
    db.down=true;g.earth.landscape.delete('1,1');g.earth.touch();await g.run(1000);db.down=false;
    db.lots=false;const again=dev.launch();await again.connect();await again.run(2000);
    assert.equal(db.row.landscape.length,2,'ждём');
    again.ctx.Homestead.loaded=true;await again.run(5000);
    assert.equal(db.row.landscape.length,1);assert.equal(again.earth.landscape.size,1);
});
test('Чужая постройка не пропадает, когда сохраняю свою',async()=>{
    const {db,device}=stand();db.row={landscape:[cell(120,5)],walls:[],furniture:[],orchard:[],beds:[]};
    const g=await start(db,device());g.build(cell(3,3));await g.run(4000);
    assert.deepEqual(db.row.landscape.map(b=>b.x).sort(),[120,3]);
});
test('Старая запись о мебели (список) и пустая память устройства дом не стирают',async()=>{
    const {db,device}=stand();db.row={landscape:[cell(1,1)],walls:[wall(1,1)],furniture:[{id:'bed',x:4,z:4,rot:0}],orchard:[],beds:[]};
    const g=device().launch();g.values.set('riverside.walk.house.seen.riverside',JSON.stringify(['bed|4|4|0']));
    await g.connect();await g.run(3000);
    assert.equal(db.row.furniture.length,1);assert.equal(db.row.walls.length,1);assert.equal(g.earth.landscape.size,1);
});
test('Мир не смог поставить стену при загрузке (усадьба ещё не построена) — это не снос',async()=>{
    const {db,device}=stand(),dev=device(),g=await start(db,dev);
    g.build(cell(1,1));g.build(cell(2,1));g.wall(wall(1,1));await g.run(3000);
    const again=dev.launch();   // загрузка отбросила клетку и стену, но запомнила это
    again.earth.landscape.delete('1,1');again.earth.walls.clear();again.earth.unfit.add('1,1');again.earth.unfit.add('1,1,x');again.earth.touch();
    await again.connect();await again.run(5000);
    assert.equal(db.row.landscape.length,2);assert.equal(db.row.walls.length,1);assert.equal(again.earth.unfit.size,0);
});
test('Мебель, чья модель не загрузилась, остаётся в сохранении',()=>{
    const src=fs.readFileSync(path.join(__dirname,'../walk/furniture.js'),'utf8');
    assert.match(src,/JSON\.stringify\(\[\.\.\.placed,\.\.\.waiting\]/);
    assert.match(src,/here\(\);placed\.push\(item\)/);
});
