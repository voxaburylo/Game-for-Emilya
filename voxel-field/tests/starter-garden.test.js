'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {load,WALK}=require('../tools/harness');
const {ctx,world}=load();
const source=file=>fs.readFileSync(path.join(WALK,file),'utf8');
for(const file of ['turned-soil.js','earth.js'])vm.runInContext(source(file),ctx,{filename:file});
const storage='riverside.walk.earth.v1';
function profile(landscape=[]){
    const store=new Map([[storage,JSON.stringify({family:{coins:1000},landscape})]]);
    const localStorage={getItem:key=>store.get(key)??null,setItem:(key,v)=>store.set(key,v)};
    ctx.localStorage=localStorage;
    return {localStorage,reload:()=>ctx.forestEarth(world)};
}

// The actual records produced by initialGarden in 03a1496, including the
// original unlabelled stone edging. Coordinates alone don't identify a demo.
function demo(){
    const cells=[];
    function place(x,z,type,flowers=null,edged=false){cells.push({x,z,type,flowers,edged});}
    for(const [x,z] of [[-7,35],[-8,35],[-9,35],[-10,35],[-10,36],[-11,36],[-12,36],
        [-13,36],[-13,37],[-13,38],[-12,38],[-11,38],[-10,38],[-9,38]])place(x,z,'path');
    for(let x=-12;x<=-11;x++)for(let z=33;z<=34;z++)place(x,z,'flowers','lavender',true);
    for(let x=-9;x<=-8;x++)for(let z=36;z<=37;z++)place(x,z,'flowers','rose',true);
    for(let x=-12;x<=-11;x++)place(x,37,'flowers','meadow',true);
    place(-14,40,'willow');
    return cells;
}

test('Покупки у старой тропы переживают отмену, повтор и две загрузки без повторной оплаты',()=>{
    const {reload}=profile(),earth=reload();
    for(const [x,z,tool] of [[-7,35,'brickPath'],[-12,33,'lavender'],[-12,33,'logEdge'],[-9,36,'rose'],[-14,40,'willow']]){
        assert.equal(earth.decorate([{x,z}],tool).count,1);
    }
    assert.equal(earth.replayBuild().refund,75);
    assert.equal(earth.replayBuild(true).refund,-75);
    const bought=JSON.stringify([...earth.landscape.values()]);
    for(let i=0;i<2;i++){
        const next=reload();
        assert.equal(next.family.coins,867);
        assert.equal(JSON.stringify([...next.landscape.values()]),bought);
    }
});

test('Исчезает только полный неизменённый демосад. Одиночные объекты и правки старых игроков остаются',()=>{
    const elsewhere={x:-17,z:31,type:'path',material:'dirtPath'};
    const old=profile([...demo(),elsewhere]);
    assert.equal(old.reload().landscape.size,1);
    assert.equal(old.reload().landscapeAt(-17,31).material,'dirtPath');
    const lists=[[demo()[0]],demo().slice(1)];
    for(const [i,change] of [[0,{material:'path'}],[14,{border:'logEdge'}],[14,{edged:false}],[24,{paid:true}]]){
        const cells=demo();Object.assign(cells[i],change);lists.push(cells);
    }
    for(const cells of lists){
        const {reload}=profile(cells);
        assert.equal(JSON.stringify([...reload().landscape.values()]),JSON.stringify(cells));
    }
});

test('Купленная ива на месте недостающей старой ивы не превращает участок в демосад',()=>{
    const {reload}=profile(demo().slice(0,-1)),earth=reload();
    assert.equal(earth.decorate([{x:-14,z:40}],'willow').cost,75);
    const copy=reload();
    assert.equal(copy.family.coins,925);
    assert.equal(copy.landscape.size,25);
});

test('При входе и повторном подключении к комнате работает та же проверка без удаления покупок',async()=>{
    // Real net.js, isolated VM with an in-memory room and no network or timers.
    const {localStorage,reload}=profile(),earth=reload();
    const outside={x:-17,z:31,type:'path',material:'brickPath',paid:true},writes=[];
    let connect,remote=[...demo(),outside];
    const channel={on(){},send(){},track(){},subscribe(cb){connect=cb;}};
    const client={channel:()=>channel,from:()=>({
        select:()=>({eq:()=>({maybeSingle:()=>({data:{data:{landscape:remote}}})})}),
        upsert:({data})=>{writes.push(data.landscape);return {};},
    })};
    const sink={append(){}};
    const net=vm.createContext({URLSearchParams,location:{search:''},localStorage,
        document:{createElement:()=>({}),head:sink,body:sink},window:{},setInterval(){},addEventListener(){},
        Account:{client},supabase:{},console:{warn(_,error){throw error;}}});
    vm.runInContext(source('net.js'),net);
    net.createNet(null,null,{earth,cottage:{refreshWalls(){}},furniture:{storage:'items',reload(){}}});
    await connect('SUBSCRIBED');
    assert.equal(earth.landscape.size,1);
    assert.equal(JSON.stringify(writes),JSON.stringify([[outside]]));
    remote=[...demo(),outside];
    remote[14].border='boardEdge';
    await connect('SUBSCRIBED');
    assert.equal(writes.length,1);
    assert.equal(JSON.stringify([...reload().landscape.values()]),JSON.stringify(remote));
});
