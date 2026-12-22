'use strict';
// 17.12.2026: перила ставятся на край клетки (как стена), не залезают в стену;
// мебель можно тянуть пальцем, а неподходящее место возвращает её назад.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const WALK=path.join(__dirname,'..','walk');
const THREE=require('../walk/three.min.js');
const el=()=>({dataset:{},style:{},children:[],append(...nodes){this.children.push(...nodes);},
    querySelectorAll(){return [];},querySelector(key){return this[key]??=el();},addEventListener(){},removeEventListener(){},after(){},remove(){this.removed=true;},
    offsetWidth:100,offsetHeight:100,getBoundingClientRect:()=>({width:100,height:100})});
const storage='riverside.walk.furniture.v1';
const sizes={GothicBed_01:[1,1.5,1.4],Television_01:[.6,.46,.47],CoffeeTable_01:[1.1,.52,.6],Chandelier_01:[.75,.8,.8]};
class BoxLoader{async loadAsync(url){
    const id=url.split('/')[1],[w,h,d]=sizes[id]||[.5,.5,.5];
    return {scene:new THREE.Mesh(new THREE.BoxGeometry(w,h,d).translate(0,h/2,0),new THREE.MeshBasicMaterial())};
}}
function setup(items=[],ground=()=>8){
    const records=new Map([[storage,JSON.stringify(items)]]);
    const ctx=vm.createContext({
        console,clamp:(x,a,b)=>Math.min(b,Math.max(a,x)),soilHeight:()=>0,
        localStorage:{getItem:k=>records.get(k)??null,setItem:(k,v)=>records.set(k,v)},
        document:{head:el(),body:el(),createElement:el,addEventListener(){},dispatchEvent(){}},
        CustomEvent:class{},innerWidth:390,innerHeight:844,performance,
        addEventListener(){},fetch:async url=>({json:()=>JSON.parse(fs.readFileSync(path.join(WALK,url),'utf8'))})
    });
    ctx.window=ctx;
    for(const file of ['river','earth','furniture','physics'])
        vm.runInContext(fs.readFileSync(path.join(WALK,file+'.js'),'utf8'),ctx,{filename:file});
    const world={x:-6,z:-6,width:14,depth:14,plants:[],heights:Array.from({length:196},()=>8)};
    const earth=ctx.forestEarth(world);
    // a 2×2 floor at deck 9 with one wall on its north edge (z=-.5) over x=0
    for(const [x,z] of [[0,0],[1,0],[0,1],[1,1]])earth.landscape.set(x+','+z,{x,z,type:'foundation',deck:9});
    earth.walls.set('x:0,0',{x:0,z:0,axis:'x',material:'white-brick',deck:9});
    const three={...THREE,GLTFLoader:BoxLoader,TextureLoader:class{load(){return new THREE.Texture();}}};
    const floor=(x,z)=>earth.foundationAt(x,z)?.deck??ground(x,z);
    const f=ctx.createFurniture(three,new THREE.Scene(),{menu:el(),earth,cottage:{},floorAt:floor,message(){},closeCatalog(){}});
    const press=k=>ctx.document.body.children.find(o=>o.id==='furn-bar').onclick({target:{closest:()=>({dataset:{f:k}})}});
    const body=ctx.createBodyPhysics({floor,steps:f.steps});
    return {ctx,f,earth,records,body,press};
}
const down=(x,z)=>{const r=new THREE.Raycaster(new THREE.Vector3(x,30,z),new THREE.Vector3(0,-1,0));return r;};
async function ghostOf(ctx,f,id){
    await f.ready;ctx.furnitureShop.pick(id);
    for(let i=0;i<50&&!f.ghost?.obj;i++)await new Promise(r=>setTimeout(r,5));
    return f.ghost;
}

test('Перила встают на край клетки вдоль стены-сетки и не заходят в стену',async()=>{
    const {ctx,f}=setup();
    const g=await ghostOf(ctx,f,'railing_wood');
    // finger near the east rim of the floor (x≈1.5)
    f.tap(down(1.42,.1),{x:1.42,y:8,z:.1});
    assert.equal(g.x,1.5);assert.equal(g.z,0);assert.equal(g.y,9);
    assert.ok(Math.abs(Math.cos(g.rot))<1e-9,'вдоль края по z');
    assert.equal(g.valid,true);
    // on the edge that has a wall: not allowed
    f.tap(down(0,-.45),{x:0,y:8,z:-.45});
    assert.equal(g.x,0);assert.equal(g.z,-.5);
    assert.equal(g.valid,false);
    // the next edge along the north rim has no wall
    f.tap(down(1,-.45),{x:1,y:8,z:-.45});
    assert.equal(g.valid,true);
});

test('Мебель тянется пальцем, а с неподходящего места возвращается',async()=>{
    const {ctx,f,records}=setup([{id:'railing_wood',x:1.5,z:0,y:9,rot:Math.PI/2,paid:true},{id:'railing_wood',x:1.5,z:1,y:9,rot:Math.PI/2,paid:true}]);
    await f.ready;
    const [a]=f.items;
    f.select(a);
    assert.equal(f.grab(down(1.5,0)),true);
    f.dragTo(down(.3,1.45),{x:.3,y:8,z:1.45});
    assert.equal(a.x,0);assert.equal(a.z,1.5);assert.equal(a.valid,true);
    f.drop();
    assert.equal(JSON.parse(records.get(storage))[0].z,1.5);
    // dragged onto the other railing's edge: back to where it stood
    f.select(a);
    assert.equal(f.grab(down(0,1.5)),true);
    f.dragTo(down(1.45,1),{x:1.45,y:8,z:1});
    assert.equal(a.valid,false);
    f.drop();
    assert.equal(a.x,0);assert.equal(a.z,1.5);
    assert.equal(f.dragging,false);
});

const oldPorch={id:'steps_wood',x:0,z:-1.1,y:7.88,sy:2.52,rot:0,paid:true};
const slope=(x,z)=>8+.08*(z+.5);
const close=(a,b)=>assert.ok(Math.abs(a-b)<.0001,a+' ≠ '+b);
function highDeck(state){
    state.earth.walls.clear();
    for(const c of state.earth.landscape.values())c.deck=10.4;
    return state;
}
function checkTreads(o,body){
    o.obj.updateMatrixWorld(true);
    for(let i=0;i<o.treads;i++){
        const d=o.run*((i+.5)/o.treads-.5);
        const x=o.x+Math.sin(o.rot)*d,z=o.z+Math.cos(o.rot)*d;
        const top=o.y+o.rise*(i+1)/o.treads;
        const hits=down(x,z).intersectObject(o.obj,true);
        assert.ok(hits.length,'нет геометрии ступени '+i);
        close(hits[0].point.y,top);
        close(body.support(x,z),top);
        assert.equal(body.tread(x,z).index,i);
    }
}
test('Три вида крыльца растут вниз по склону, положение верхнего края сохраняется',async()=>{
    for(const id of ['steps_wood','steps_brick','steps_stone']){
        const {ctx,f,body,press,records}=highDeck(setup([],slope));
        const g=await ghostOf(ctx,f,id);
        f.tap(down(0,-.8),{x:0,z:-.8});
        assert.equal(g.valid,true);
        assert.equal(g.treads,15);
        assert.ok(g.rise/g.treads<=.19);
        close(g.run,4.2);close(g.y+g.rise,10.4);
        close(g.z+g.run/2,-.5);close(g.y,slope(0,g.z-g.run/2));
        press('place');
        assert.equal(f.steps()[0],g);
        checkTreads(g,body);
        const saved=JSON.parse(records.get(storage))[0];
        close(saved.run,4.2);
        await f.reload();
        const o=f.steps()[0];
        close(o.z+o.run/2,-.5);assert.equal(o.treads,15);
        checkTreads(o,body);
    }
});
test('Старое крыльцо после загрузки проходимо в обе стороны на 15, 30 и 60 Гц',async()=>{
    const {f,body}=highDeck(setup([oldPorch],slope));
    await f.ready;
    const [o]=f.steps();
    close(o.z+o.run/2,-.5);
    assert.equal(o.paid,true);
    for(const hz of [15,30,60]){
        const p={x:0,z:o.z-o.run/2-.1,y:0};
        body.reset();body.update(p,1/hz,0);
        for(const dir of [1,-1]){
            const seen=new Set();
            for(let i=0;i<10*hz;i++){
                const next=p.z+dir*.44/hz;
                assert.equal(body.reach(0,p.z,0,next,p.y),'walk');
                p.z=next;
                assert.equal(body.update(p,1/hz,.44).falling,false);
                const t=body.tread(0,p.z);
                if(t)seen.add(t.index);
            }
            assert.equal(seen.size,15);
        }
    }
});
test('Выравнивание земли и отмена меняют длину на месте. Срыв переноса восстанавливает весь марш',async()=>{
    let offset=0;
    const {f,body,earth}=highDeck(setup([oldPorch],(x,z)=>slope(x,z)+offset));
    await f.ready;
    let revision=0;
    Object.defineProperty(earth,'terrainRevision',{get:()=>revision});
    const [o]=f.steps();
    offset=1;revision++;f.update();
    assert.equal(o.treads,9);close(o.z+o.run/2,-.5);checkTreads(o,body);
    offset=0;revision++;
    assert.equal(f.steps()[0].treads,15);
    f.select(o);assert.equal(f.grab(down(o.x,o.z)),true);
    f.dragTo(down(5,5),{x:5,z:5});assert.equal(o.valid,false);
    f.drop();
    close(o.z+o.run/2,-.5);assert.equal(o.treads,15);checkTreads(o,body);
    f.select(o);assert.equal(f.grab(down(o.x,o.z)),true);
    f.dragTo(down(1.6,0),{x:1.6,z:0});assert.equal(o.valid,true);f.drop();
    close(o.x-o.run/2,1.5);checkTreads(o,body);
});
test('Нельзя застроить вход, снести опору или перекрыть марш перилами',async()=>{
    const {f,earth,ctx,press}=highDeck(setup([oldPorch],slope));
    await f.ready;
    const coins=earth.family.coins;
    assert.ok(earth.decorate([{x:0,z:0}],'clear').reason);
    assert.match(earth.decorate([{x:0,z:-2}],'foundation').reason,/сходи/);
    assert.ok(earth.editWalls({x:0,z:0,axis:'x'},0,'stoneWall').reason);
    const g=await ghostOf(ctx,f,'railing_white');
    f.tap(down(0,-.45),{x:0,z:-.45});assert.equal(g.valid,false);press('place');
    assert.equal(f.items.length,1);
    assert.equal(earth.family.coins,coins);
    assert.ok(earth.foundationAt(0,0));assert.equal(earth.walls.size,0);
});
test('Перила на внешнем краю не теряют опору и не зарастают стеной',async()=>{
    const {earth,f}=setup([{id:'railing_wood',x:1.5,z:1,y:9,rot:Math.PI/2}]);
    await f.ready;
    assert.ok(earth.decorate([{x:1,z:1}],'clear').reason);
    assert.ok(earth.editWalls({x:2,z:1,axis:'z'},1,'brickWall').reason);
    assert.match(earth.planRoom({x:0,z:0},{x:1,z:1}).reason,/поручні/);
    assert.equal(earth.decorate([{x:0,z:1}],'clear',true).count,1);
});
test('У стены без двери, на грядке и на чужой земле крыльцо не покупается',async()=>{
    const {earth,ctx,f,press}=setup();
    const g=await ghostOf(ctx,f,'steps_stone');
    const aim=()=>{f.tap(down(0,-.8),{x:0,z:-.8});return g.valid;};
    assert.equal(aim(),false);
    ctx.wallOpenings.set('x:0,0',{bottom:0});
    assert.equal(aim(),true);
    ctx.landOwns=(x,z)=>z>-2;assert.equal(aim(),false);
    delete ctx.landOwns;
    earth.beds.set('0,-1',{x:0,z:-1});assert.equal(aim(),false);
    press('place');assert.equal(f.items.length,0);
});
test('Высокий потолок добавляет ступени без растяжения стоек. Опора и боковые границы следуют модели',async()=>{
    for(const [id,h,n] of [['stair_white',2.6,13],['stair_wood',3.2,16],['stair_open',3.6,18]]){
        const {earth,f,body}=setup([{id,x:0,z:0,y:9,rot:Math.PI/4}]);
        earth.walls.clear();
        for(const c of earth.landscape.values())c.ceiling=h;
        await f.ready;
        const [o]=f.steps(),sides=[];
        close(o.rise,h);close(o.obj.scale.y,1);
        assert.equal(o.treads,n);assert.ok(o.rise/n<=.200001);
        checkTreads(o,body);
        f.solids(-1,-1,1,1,sides);
        assert.equal(sides.length,2);close(sides[0].hd,o.run/2);
    }
});

test('На низком цоколе достаточно одной ступени, при большом перепаде нужен свободный подход',async()=>{
    const {f,ctx,earth,press}=setup();
    earth.walls.clear();
    const slab=earth.foundationAt(0,0),coins=earth.family.coins;
    const g=await ghostOf(ctx,f,'steps_brick');
    const aim=()=>f.tap(down(0,-.8),{x:0,z:-.8});
    slab.deck=8.16;aim();
    assert.ok(g.valid);assert.equal(g.treads,1);close(g.run,.28);
    slab.deck=9.4;
    ctx.landOwns=(x,z)=>z>=-2;
    aim();assert.ok(g.valid);close(g.run,1.96);assert.equal(g.treads,8);
    ctx.landOwns=(x,z)=>z>=-1;
    aim();assert.equal(g.valid,false);press('place');
    delete ctx.landOwns;
    slab.deck=13;aim();assert.equal(g.valid,false);press('place');
    assert.equal(earth.family.coins,coins);assert.equal(f.items.length,0);
    close(g.size.y,.72);
});
test('Тесный старый двор сохраняет занимаемое место и оплату крыльца',async()=>{
    const obstruction={id:'railing_wood',x:0,z:-2.5,y:8,rot:0,paid:true};
    const {f,records,body}=highDeck(setup([oldPorch,obstruction],slope));
    const original=records.get(storage);await f.ready;
    const [o]=f.steps();
    close(o.run,1.2);close(o.z,-1.1);assert.ok(o.rise/o.treads<=.19);
    checkTreads(o,body);
    assert.equal(f.items.length,2);assert.equal(o.paid,true);
    assert.equal(records.get(storage),original);
});
test('Отмена идёт по порядку: сначала покупка перил, потом снос стены',async()=>{
    const {earth,f,ctx,press}=setup();
    assert.equal(earth.editWalls({x:0,z:0,axis:'x'},0,'removeWall').count,1);
    const coins=earth.family.coins;
    await ghostOf(ctx,f,'railing_metal');
    f.tap(down(0,-.45),{x:0,z:-.45});press('place');
    assert.equal(f.items.length,1);assert.ok(earth.family.coins<coins);
    assert.ok(!earth.replayBuild().reason);
    assert.equal(f.items.length,0);assert.equal(earth.family.coins,coins);assert.equal(earth.walls.size,0);
    assert.equal(earth.replayBuild().count,1);assert.equal(earth.walls.size,1);
});

test('Отмена сноса стены не прячет перила, которых нет в истории, и не меняет деньги',async()=>{
    const {earth,f,ctx,press}=setup();
    earth.rememberParts=null;   // перила поставили с другого устройства
    assert.equal(earth.editWalls({x:0,z:0,axis:'x'},0,'removeWall').count,1);
    const g=await ghostOf(ctx,f,'railing_metal');
    f.tap(down(0,-.45),{x:0,z:-.45});
    assert.ok(g.valid);press('place');
    const coins=earth.family.coins;
    assert.match(earth.replayBuild().reason,/поручні/);
    assert.equal(earth.family.coins,coins);assert.equal(earth.walls.size,0);
    f.select(g);press('remove');
    assert.equal(earth.replayBuild().count,1);assert.equal(earth.walls.size,1);
});

test('Телевизор не встаёт на кровать и в неё, но встаёт на стол; люстры не висят одна в другой',async()=>{
    const {ctx,f}=setup([{id:'GothicBed_01',x:0,z:0,y:9,rot:0,paid:true},{id:'CoffeeTable_01',x:1,z:1,y:9,rot:0,paid:true},
        {id:'Chandelier_01',x:1,z:0,y:10.8,rot:0,paid:true}]);
    await f.ready;
    const tv=await ghostOf(ctx,f,'Television_01');
    f.tap(down(0,0),{x:0,y:8,z:0});
    assert.equal(tv.valid,false,'на кровати');
    f.tap(down(1,1),{x:1,y:8,z:1});
    assert.equal(tv.valid,true,'на столе');
    assert.ok(Math.abs(tv.y-9.52)<.01);
    ctx.furnitureShop.close();
    const lamp=await ghostOf(ctx,f,'Chandelier_01');
    f.tap(down(1,0),{x:1,y:8,z:0});
    assert.equal(lamp.valid,false,'люстра в люстре');
    f.tap(down(0,1),{x:0,y:8,z:1});
    assert.equal(lamp.valid,true);
});
