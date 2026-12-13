'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {WALK}=require('../tools/harness');
const THREE=require('../walk/three.min.js');
const tick=()=>new Promise(r=>setImmediate(r));
const storage='riverside.walk.furniture.v1';
const a={x:-2,z:-2},b={x:2,z:2};
async function session(records=new Map()){
    const nodes=new Map(),el=()=>({dataset:{},hidden:true,style:{setProperty(){}},classList:{toggle(){},add(){},remove(){}},
        append(){},after(){},addEventListener(){},setAttribute(){},querySelectorAll:()=>[],querySelector:get});
    function get(k){
        if(k==='[data-page="roofs"]')return null;
        if(!nodes.has(k))nodes.set(k,el());
        return nodes.get(k);
    }
    const body=el();body.append=n=>nodes.set('#'+n.id,n);
    const ctx=vm.createContext({console,clamp:(v,l,h)=>Math.min(h,Math.max(l,v)),CustomEvent:class{},addEventListener(){},
        document:{body,head:el(),createElement:el,addEventListener(){},dispatchEvent(){},querySelector:get,getElementById:k=>get('#'+k)},
        localStorage:{getItem:k=>records.get(k)??null,setItem:(k,v)=>records.set(k,v)},
        fetch:async url=>({json:()=>JSON.parse(fs.readFileSync(path.join(WALK,url),'utf8'))})});
    ctx.window=ctx;
    for(const file of ['river','home-save','turned-soil','earth','plot-selection','furniture'])
        vm.runInContext(fs.readFileSync(path.join(WALK,file+'.js'),'utf8'),ctx,{filename:file});
    const world={x:-10,z:-10,width:22,depth:22,plants:[],heights:Array.from({length:484},(_,i)=>15+.04*Math.floor(i/22))};
    const e=ctx.forestEarth(world);
    const overlay=ctx.createPlotSelection();
    const garden=ctx.gardenWork(world,e,{},()=>({x:0,z:0}),()=>{},()=>{},overlay);
    const three={...THREE,GLTFLoader:class{async loadAsync(){return {scene:new THREE.Mesh(new THREE.BoxGeometry(1.5,1,2.1))};}},
        TextureLoader:class{load(){return new THREE.Texture();}}};
    const f=ctx.createFurniture(three,new THREE.Scene(),{earth:e,cottage:{},menu:el(),closeCatalog(){},message(){},
        floorAt:(x,z)=>e.foundationAt(x,z)?.deck??ctx.surveyHeight(world,x,z)});
    await f.ready;
    const click=k=>get('#furn-bar').onclick({target:{closest:()=>({dataset:{f:k}})}});
    const pick=async(x=0,z=0,id='GothicBed_01')=>{ctx.furnitureShop.pick(id);f.aim({x,z});await tick();};
    function draw(tool,from=a,to=b){
        get('#landscape-menu').onclick({target:{closest:()=>({dataset:{tool}})}});
        assert.ok(garden.begin(from),get('#hint').textContent);
        garden.drag(to);garden.finish(to);
    }
    return {ctx,e,f,records,get,garden,click,pick,draw};
}

test('Кисть, прямоугольник 5×5, смета и отказ, снос с отменой, перенос кровати и повторный вход',async()=>{
    const {e,f,records,get,draw,click,pick}=await session();
    assert.ok(e.pay(-500)); // established family with enough savings to furnish the house
    const start=e.family.coins;
    draw('level-land',a,b);
    assert.ok(e.graded.size>0);
    const confirm=()=>get('#build-apply').onclick();
    const cancel=()=>get('#build-discard').onclick();
    const quote=()=>get('#build-quote').textContent;
    const base=e.planRoom(a,b,undefined,'foundation');
    draw('roomFoundation',b,a);
    assert.ok(quote().includes(String(base.cost)),quote());
    cancel();confirm();
    assert.equal(e.landscape.size,0);assert.equal(e.family.coins,start);
    draw('roomFoundation');confirm();
    assert.equal(e.landscape.size,25);assert.equal(e.family.coins,start-base.cost);
    const room=e.planRoom(a,b);
    draw('room');assert.ok(quote().includes(String(room.cost)));confirm();
    const balance=start-base.cost-room.cost;
    assert.equal(e.walls.size,20);assert.equal(e.family.coins,balance);
    const removal=e.planRemoveRoom(0,0);
    draw('removeRoom',{x:0,z:0},{x:0,z:0});confirm();
    assert.equal(e.walls.size,0);assert.equal(e.family.coins,balance-removal.cost);
    for(const redo of [false,true,false]){
        assert.equal(e.replayBuild(redo).tool,'removeRoom');
        assert.equal(e.walls.size,redo?0:20);assert.equal(e.family.coins,redo?balance-removal.cost:balance);
    }
    await pick(.5,-2);click('rotate');click('close');assert.equal(e.family.coins,balance);
    await pick(.5,-2);
    const preview=f.placing.obj.position.clone();
    click('place');click('place');assert.equal(f.items.length,1);
    assert.ok(f.items[0].obj.position.equals(preview));assert.equal(e.family.coins,balance-140);
    f.select(f.items[0]);click('move');await tick();f.aim({x:2,z:0});
    const moved=f.placing.obj.position.clone();
    assert.ok(!preview.equals(moved));click('place');
    const next=await session(records);
    assert.equal(next.e.family.coins,balance-140);assert.equal(next.f.items.length,1);
    assert.ok(next.f.items[0].obj.position.equals(moved));
    assert.equal(next.e.walls.size,20);assert.equal(next.e.closedRooms().length,1);
    assert.equal([...next.e.landscape.values()].filter(c=>c.floor==='laminate-3').length,25);
    next.f.select(next.f.items[0]);next.click('remove');next.click('close');next.click('confirm');
    assert.equal(next.f.items.length,1);assert.equal(next.e.family.coins,balance-140);
    next.click('remove');next.click('confirm');next.click('confirm');
    const last=await session(records);assert.equal(last.f.items.length,0);assert.equal(last.e.family.coins,balance-70);
});

test('Отмена переноса и неудачная продажа не меняют порядок мебели и не блокируют отмену сноса',async()=>{
    const {e,f,click,pick,records}=await session();
    assert.ok(e.pay(-500));
    e.buildRoom(a,b,undefined,'foundation');e.buildRoom(a,b);
    await pick(-6,0);click('place');await pick(6,0);click('place');
    const [first,second]=f.items,original=records.get(storage);
    const balance=e.family.coins;
    assert.ok(!e.removeRoom(0,0).reason);
    f.select(first);click('move');await tick();click('close');
    assert.equal(f.items[0]===first,true);assert.equal(f.items[1]===second,true);
    const pay=e.pay;e.pay=()=>false;
    f.select(first);click('remove');click('confirm');click('close');
    e.pay=pay;
    assert.equal(records.get(storage),original);
    assert.equal(e.replayBuild().tool,'removeRoom');
    assert.equal(e.family.coins,balance);assert.equal(e.walls.size,20);
});

test('При отказе хранилища поворот откатывается и не записывается при следующей покупке',async()=>{
    const {ctx,e,f,click,pick,records}=await session();
    await pick();click('place');
    const bed=f.items[0],original=records.get(storage);
    const write=ctx.localStorage.setItem;
    ctx.localStorage.setItem=(k,v)=>{if(k===storage)throw Error('quota');write(k,v);};
    ctx.console={warn(){}};
    f.select(bed);click('rotate');click('close');
    assert.equal(bed.rot,0);assert.equal(bed.obj.rotation.y,0);
    assert.equal(records.get(storage),original);
    ctx.localStorage.setItem=write;
    await pick(5,5);click('place');
    assert.equal(e.family.coins,20);assert.equal(JSON.parse(records.get(storage))[0].rot,0);
});

test('После ошибки записи перенесённую кровать можно вернуть на исходную позицию',async()=>{
    const {ctx,e,f,click,pick,records}=await session();
    await pick();click('place');
    const bed=f.items[0],original=records.get(storage);
    ctx.localStorage.setItem=()=>{throw Error('quota');};ctx.console={warn(){}};
    f.select(bed);click('move');await tick();f.aim({x:5,z:2});click('place');
    assert.ok(f.placing);assert.equal(f.placing.from===bed,true);
    click('close');assert.equal(f.items[0]===bed,true);
    assert.equal(records.get(storage),original);assert.equal(e.family.coins,160);
});

test('Сдвиг стены не втискивает кровать в противоположную кровать',async()=>{
    const {e,f,click,pick,records}=await session();
    e.pay(-500);e.buildRoom(a,b,undefined,'foundation');e.buildRoom(a,b);
    await pick(0,-2);click('place');await pick(0,2);click('place');
    assert.equal(f.items.length,2);
    const balance=e.family.coins,before=records.get(storage),run=e.wallRun('x:0,-2');
    const preview=e.planMove(run,1);
    assert.match(preview.reason??'',/мебел/);
    assert.equal(e.moveWall(run,1).reason,preview.reason);
    assert.equal(e.family.coins,balance);assert.equal(records.get(storage),before);
    assert.ok(e.walls.has('x:0,-2'));
});

test('Нельзя снять опору кровати ни сносом блока, ни отменой постройки',async()=>{
    const {e,f,click,pick}=await session();
    e.buildRoom(a,b,undefined,'foundation');
    await pick(0,0);click('place');
    const balance=e.family.coins;
    assert.equal(f.items.length,1);
    for(const preview of [true,false])assert.match(e.decorate([{x:0,z:0}],'clear',preview).reason??'',/мебел/);
    assert.match(e.replayBuild().reason??'',/мебел/);
    assert.equal(e.family.coins,balance);assert.equal(e.landscape.size,25);
    f.select(f.items[0]);click('move');await tick();f.aim({x:6,z:0});click('place');
    assert.equal(e.replayBuild().tool,'roomFoundation');assert.equal(e.landscape.size,0);
});

test('Комната не сужается до размера, при котором кровать проходит сквозь противоположную стену',async()=>{
    const {e,f,click,pick}=await session();
    e.pay(-500);e.buildRoom(a,b,undefined,'foundation');e.buildRoom(a,b);
    await pick(0,-2);click('place');
    const z=f.items[0].z,balance=e.family.coins,run=e.wallRun('x:0,-2');
    assert.match(e.planMove(run,3).reason??'',/мебел/);
    assert.match(e.moveWall(run,3).reason??'',/мебел/);
    assert.equal(e.family.coins,balance);assert.equal(f.items[0].z,z);
    assert.equal(e.walls.size,20);assert.equal(e.landscape.size,25);
    const plan=e.planMove(run,1);
    assert.equal(e.moveWall(run,1).cost,plan.cost);
    assert.equal(f.items[0].z,z+1);
    assert.equal(e.replayBuild().tool,'moveWall');
    assert.equal(f.items[0].z,z);assert.equal(e.family.coins,balance);
});

test('Неудачные покупка и продажа возвращают баланс и предметы после входа',async()=>{
    const {ctx,f,e,records,click,pick}=await session();
    const write=ctx.localStorage.setItem;
    const denied=(k,v)=>{if(k===storage)throw Error('quota');write(k,v);};
    ctx.console={warn(){}};
    await pick();ctx.localStorage.setItem=denied;click('place');
    assert.equal(e.family.coins,300);assert.equal(f.items.length,0);
    assert.equal((await session(records)).e.family.coins,300);
    ctx.localStorage.setItem=write;click('place');
    f.select(f.items[0]);click('remove');
    ctx.localStorage.setItem=denied;click('confirm');
    assert.equal(f.items.length,1);assert.equal(e.family.coins,160);
    const next=await session(records);
    assert.equal(next.f.items.length,1);assert.equal(next.e.family.coins,160);
});
