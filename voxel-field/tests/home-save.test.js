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
        localStorage:{getItem:k=>records.get(k)??null,setItem:(k,v)=>records.set(k,v)},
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
    records.set(items,JSON.stringify([a,b]));
    let room={landscape:[],walls:[],furniture:[a,a]},subscribe;
    const uploads=[],channel={on(){},track(){},send(){},subscribe(fn){subscribe=fn;}};
    const client={channel:()=>channel,from(name){
        assert.equal(name,'world_state');
        return {select(){return this;},eq(){return this;},maybeSingle:async()=>({data:{data:room}}),
            async upsert({data}){uploads.push(data);return {};}};
    }};
    ctx.location.search='';ctx.supabase={createClient:()=>client};
    const earth={landscape:new Map(),walls:new Map(),touch(){}};
    ctx.createNet(THREE,{}, {earth,cottage:{refreshWalls(){}},furniture:{storage:items,async reload(){}}});
    await subscribe('SUBSCRIBED');
    assert.equal(uploads.length,1);
    assert.deepEqual(JSON.parse(records.get(items)),[a,a,b]);
    assert.deepEqual(JSON.parse(records.get(items+backup)),[a,b]);
    room={landscape:{},walls:[],furniture:[]};
    await subscribe('SUBSCRIBED');
    assert.deepEqual(JSON.parse(records.get(items)),[a,a,b]);
    room={landscape:[],walls:[],furniture:{unexpected:true}};
    await subscribe('SUBSCRIBED');
    assert.equal(uploads.length,1);
    assert.deepEqual(JSON.parse(records.get(items)),[a,a,b]);
    records.set(items,'broken');
    room={landscape:[],walls:[],furniture:[]};
    await subscribe('SUBSCRIBED');
    assert.equal(records.get(items),'broken');
    assert.equal(uploads.length,1);
});
