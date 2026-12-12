'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {WALK,load}=require('../tools/harness');
const THREE=require('../walk/three.min.js');
const {world}=load();
const plots='riverside.walk.homeplot.v1',items='riverside.walk.furniture.v1';
const backup='.before-19.1';
const read=name=>fs.readFileSync(path.join(WALK,name),'utf8');
const el=()=>({dataset:{},append(){},querySelector:el,addEventListener(){}});
function sandbox(){
    const records=new Map(),warnings=[];
    const ctx=vm.createContext({
        console:{warn:(...args)=>warnings.push(args)},URLSearchParams,location:{search:'?online=0'},
        localStorage:{removeItem:k=>records.delete(k),getItem:k=>records.get(k)??null,setItem:(k,v)=>records.set(k,v)},
        document:{head:el(),body:el(),createElement:el,addEventListener(){}},
        setInterval(){},addEventListener(){},wallKey:(x,z,axis)=>axis+':'+x+','+z,
        fetch:async url=>{
            assert.equal(url,'furniture/catalog.json');
            return {json:()=>JSON.parse(read(url))};
        }
    });
    ctx.window=ctx;
    for(const file of ['home-save.js','homestead.js','furniture.js','net.js'])
        vm.runInContext(read(file),ctx,{filename:file});
    return {ctx,records,warnings};
}

test('Все 44 участка можно занять и открыть снова. Чужой район не заменяет дом',async()=>{
    const {ctx,records}=sandbox();
    const open=()=>ctx.createHomestead({world});
    const {lots}=open();
    assert.equal(lots.length,44);
    for(const lot of lots){
        records.clear();
        assert.ok((await open().claim(lot.id)).ok);
        const restored=open();
        assert.deepEqual([...restored.mine],[lot.id]);
        const {x,z}=restored.spawn();
        assert.ok(x>=lot.x0&&x<=lot.x1&&z>=lot.z0&&z<=lot.z1);
        if(lot.group!=='home')assert.equal((await restored.claim('home-0-0')).ok,false);
        assert.equal(JSON.parse(records.get(plots)).home,lot.id);
    }
});
test('Старая вкладка, недоступная память и неизвестный район не приводят к перезаписи',async()=>{
    const {ctx,records}=sandbox();
    const data=JSON.stringify({mine:['home-0-0'],home:'home-0-0',note:'kept'});
    records.set(plots,data);
    const open=()=>ctx.createHomestead({world});
    const stale=open();
    assert.ok((await open().claim('home-1-0')).ok);
    assert.equal(records.get(plots+backup),data);
    const fresh=records.get(plots);
    assert.equal(JSON.parse(fresh).note,'kept');
    assert.equal((await stale.claim('home-0-1')).ok,false);
    assert.equal(records.get(plots),fresh);
    for(const raw of ['{','{"mine":true}','{"mine":["future"],"home":"future"}']){
        records.set(plots,raw);
        assert.equal((await open().claim('home-0-0')).ok,false);
        assert.equal(records.get(plots),raw);
    }
    records.clear();records.set(plots,data);
    ctx.localStorage.setItem=()=>{throw Error('quota');};
    const denied=open();
    assert.equal((await denied.claim('home-1-0')).ok,false);
    assert.deepEqual([...denied.mine],['home-0-0']);
    assert.equal(records.get(plots),data);
});

test('Сдвиг стены не теряет шесть предметов, неизвестные записи и недоступную модель',async()=>{
    const {ctx,records}=sandbox();
    const ids=['GreenChair_01','Rockingchair_01','painted_wooden_chair_01','painted_wooden_chair_02','painted_wooden_stool','wooden_stool_01'];
    const data=ids.map((id,x)=>({id,x,y:5,z:0,rot:0,custom:{color:'gold'}}));
    const extra={id:'future',version:2,attrs:[1,2]};
    const raw=JSON.stringify([...data,extra]);
    records.set(items,raw);
    let fail=true;
    const three={...THREE,GLTFLoader:class{
        async loadAsync(url){
            if(fail&&url.includes('Rockingchair'))throw Error('offline');
            return {scene:new THREE.Mesh(new THREE.BoxGeometry())};
        }
    }};
    const f=ctx.createFurniture(three,new THREE.Scene(),{menu:el(),earth:{walls:new Map()},cottage:{},floorAt:()=>5});
    await f.ready;
    assert.equal(ctx.furnitureShop.catalog.length,111);
    assert.equal(f.items.length,5);
    const move=()=>ctx.shiftFurniture({axis:'x',line:0,from:-1,to:7},1);
    move();
    const saved=()=>JSON.parse(records.get(items));
    assert.equal(records.get(items+backup),raw);
    assert.deepEqual(saved().find(d=>d.id===ids[1]),data[1]);
    assert.deepEqual(saved().find(d=>d.id===ids[0]).custom,data[0].custom);
    assert.deepEqual(saved().find(d=>d.id==='future'),extra);
    fail=false;
    await Promise.all([f.reload(),f.reload()]);
    assert.equal(f.items.length,6);
    move();
    await f.reload();
    assert.equal(saved().length,7);
    assert.deepEqual([...f.items].map(d=>d.id).sort(),ids.sort());
    assert.equal(records.get(items+backup),raw);
});

test('Подмена сервера в памяти: добавления синхронизируются один раз, повреждённые данные не затирают дом',async()=>{
    const {ctx,records}=sandbox();
    const a={id:'GreenChair_01',x:1,y:1,z:0,rot:0};
    const b={...a,id:'future',custom:'kept'};
    const orchard="riverside.walk.orchard.v1",trees=[{x:3,z:4}];records.set(orchard,JSON.stringify(trees));
    records.set(items,JSON.stringify([a,b]));
    let room={landscape:[],walls:[],furniture:[a,a]},subscribe;
    const uploads=[],channel={on(){},track(){},send(){},subscribe(fn){subscribe=fn;}};
    const client={channel:()=>channel,from(name){
        assert.equal(name,'world_state');
        let update;
        return {select(){return this;},eq(){return this;},update(row){update=row;return this;},
            async maybeSingle(){
                if(update){uploads.push(update.data);return {data:update};}
                return {data:{data:room,updated_at:'2026-01-01T00:00:00Z',author:'seed'}};
            }};
    }};
    ctx.location.search='';ctx.supabase={createClient:()=>client};
    const earth={landscape:new Map(),walls:new Map(),touch(){}};
    ctx.createNet(THREE,{}, {earth,cottage:{refreshWalls(){}},furniture:{storage:items,async reload(){}}});
    await subscribe('SUBSCRIBED');
    assert.equal(uploads.length,1);
    assert.deepEqual(JSON.parse(records.get(items)),[a,a,b]);
    assert.deepEqual(JSON.parse(records.get(items+backup)),[a,b]);
    assert.deepEqual(JSON.parse(records.get(orchard)),trees);
    room={landscape:{},walls:[],furniture:[]};
    await subscribe('SUBSCRIBED');
    assert.deepEqual(JSON.parse(records.get(items)),[a,a,b]);
    room={landscape:[],walls:[],furniture:{unexpected:true}};
    await subscribe('SUBSCRIBED');
    assert.equal(uploads.length,1);
    assert.deepEqual(JSON.parse(records.get(items)),[a,a,b]);
    for(const fields of [{walls:[null]},{landscape:[{x:1}]},{orchard:[{x:null,z:1}]}]){
        room={landscape:[],walls:[],furniture:[],...fields};
        await subscribe('SUBSCRIBED');
        assert.deepEqual(JSON.parse(records.get(items)),[a,a,b]);
    }
    records.set(items,'broken');
    room={landscape:[],walls:[],furniture:[]};
    await subscribe('SUBSCRIBED');
    assert.equal(records.get(items),'broken');
    assert.equal(uploads.length,1);
});

// Two independent clients. Delay broadcasts until both timers have fired.
function roomFixture(initial=[]){
    let row=initial===null?null:{id:'riverside',author:'seed',updated_at:'2026-01-01T00:00:00Z',
        data:{landscape:[],walls:[],orchard:[],furniture:initial}};
    let collisions=0;
    function player(){
        const {ctx,records,warnings}=sandbox();
        let tick,save,connect,receive,badge;
        ctx.document.body.append=node=>{if(node.id==='home-conflict')badge=node;};
        ctx.setInterval=f=>tick=f;
        ctx.setTimeout=f=>save=f;
        const channel={on(_,opts,f){if(opts.event==='house')receive=f;},subscribe(f){connect=f;},send(){},track(){}};
        // Use the bundled PostgREST builder. Replace its transport so no
        // request or realtime connection can reach the live project.
        const sdk=vm.runInThisContext('(function(){'+read('supabase.js')+';return supabase;})()');
        async function transport(url,options){
            const q=new URL(url).searchParams;
            if(options.method==='GET')return Response.json(row?[row]:[]);
            const body=JSON.parse(options.body);
            if(options.method==='POST'){
                if(row){collisions++;return Response.json({code:'23505'},{status:409});}
                row=body;
            }else{
                assert.equal(options.method,'PATCH');
                if(['id','author','updated_at'].some(k=>q.get(k)!=='eq.'+row[k])){
                    collisions++;return Response.json([]);
                }
                row={...row,...body};
            }
            return Response.json([{author:row.author,updated_at:row.updated_at}]);
        }
        const rest=sdk.createClient('http://127.0.0.1','fixture',{
            auth:{persistSession:false,autoRefreshToken:false},global:{fetch:transport}});
        const client={channel:()=>channel,from:name=>rest.from(name)};
        ctx.location.search='';ctx.supabase={createClient:()=>client};
        const earth={landscape:new Map(),walls:new Map(),touch(){}};
        ctx.createNet(THREE,{}, {earth,cottage:{refreshWalls(){}},furniture:{storage:items,async reload(){}}});
        return {earth,warnings,records,get choosing(){return !badge.hidden;},resolve:accept=>{ctx.confirm=()=>accept;return badge.onclick();},join:()=>connect('SUBSCRIBED'),notify:async()=>{receive();await new Promise(setImmediate);},
            edit:data=>records.set(items,JSON.stringify(data)),read:()=>JSON.parse(records.get(items)),
            async flush(){tick();const f=save;save=null;f?.();await new Promise(setImmediate);}};
    }
    return {player,server:()=>row.data,collisions:()=>collisions};
}
const chair=x=>({id:'GreenChair_01',x,y:1,z:0,rot:0});
test('Два игрока ставят разные стулья до прихода уведомлений',async()=>{
    const db=roomFixture(),a=db.player(),b=db.player();
    await Promise.all([a.join(),b.join()]);
    a.edit([chair(1)]);b.edit([chair(2)]);
    await Promise.all([a.flush(),b.flush()]);
    await Promise.all([a.notify(),b.notify()]);
    assert.deepEqual(db.server().furniture,[chair(1),chair(2)]);
    assert.deepEqual(a.read(),b.read());
    assert.equal(db.collisions(),1);
});
test('Уведомление до таймера сохраняет местную стройку и удаление мебели соседом',async()=>{
    const db=roomFixture([chair(1)]),a=db.player(),b=db.player();
    await a.join();await b.join();
    a.edit([]);b.earth.landscape.set('3,4',{x:3,z:4});
    await a.flush();await b.notify();await b.flush();
    assert.deepEqual(db.server().landscape,[{x:3,z:4}]);
    assert.deepEqual(db.server().furniture,[]);
});
test('Одновременный перенос одного стула не создаёт дубликат и сохраняет местную копию',async()=>{
    const db=roomFixture([chair(0)]),a=db.player(),b=db.player();
    await a.join();await b.join();
    a.edit([chair(1)]);b.edit([chair(2)]);
    await a.flush();await b.flush();await b.notify();await b.flush();
    assert.deepEqual(db.server().furniture,[chair(1)]);
    assert.deepEqual(b.read(),[chair(2)]);
    const key='riverside.walk.house.conflict.riverside';
    assert.deepEqual(JSON.parse(b.records.get(key)).furniture,b.read());
    assert.equal(b.choosing,true);
    await b.resolve(false);
    assert.equal(b.choosing,true);
    assert.deepEqual(b.read(),[chair(2)]);
    await b.resolve(true);
    assert.equal(b.choosing,false);
    assert.deepEqual(b.read(),[chair(1)]);
    assert.deepEqual(JSON.parse(b.records.get(key+'.backup')).furniture,[chair(2)]);
    assert.ok(!b.records.has(key));
});

test('Одновременное создание комнаты не затирает первую запись',async()=>{
    const db=roomFixture(null),a=db.player(),b=db.player();
    a.edit([chair(1)]);b.edit([chair(2)]);
    await Promise.all([a.join(),b.join()]);
    assert.equal(db.collisions(),1);
    assert.deepEqual(db.server().furniture,[chair(1),chair(2)]);
    assert.deepEqual([...a.warnings,...b.warnings],[]);
});

test('Длительная сессия двух игроков — 100 пар одновременных правок и повторный вход',async()=>{
    const db=roomFixture(),a=db.player(),b=db.player();
    await Promise.all([a.join(),b.join()]);
    for(let n=1;n<=100;n++){
        a.earth.landscape.set('1,0',{x:1,z:0,n});
        b.earth.walls.set('x:2,0',{x:2,z:0,axis:'x',n});
        const pair=n%2?[a,b]:[b,a];
        await Promise.all(pair.map(p=>p.flush()));
        await Promise.all(pair.map(p=>p.notify()));
        for(const p of pair){
            assert.equal(p.earth.landscape.get('1,0')?.n,n);
            assert.equal(p.earth.walls.get('x:2,0')?.n,n);
        }
    }
    const c=db.player();await c.join();
    assert.equal(c.earth.walls.get('x:2,0').n,100);
    assert.equal(c.earth.landscape.get('1,0').n,100);
    assert.equal(db.collisions(),100);
    assert.deepEqual([...a.warnings,...b.warnings,...c.warnings],[]);
});
