'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const WALK=path.join(__dirname,'..','walk');
const THREE=require('../walk/three.min.js');
const el=()=>({dataset:{},style:{},children:[],append(...nodes){this.children.push(...nodes);},
    querySelector(key){return this[key]??=el();},addEventListener(){},removeEventListener(){},after(){},remove(){this.removed=true;},
    offsetWidth:100,offsetHeight:100,getBoundingClientRect:()=>({width:100,height:100})});
const storage='riverside.walk.furniture.v1';
function setup(){
    const records=new Map();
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
    const world={x:-6,z:-6,width:14,depth:14,plants:[],heights:Array.from({length:196},(_,i)=>8+.16*Math.floor(i/14))};
    const earth=ctx.forestEarth(world);
    const ground=(x,z)=>ctx.surveyHeight(world,x,z);
    return {ctx,records,earth,ground};
}

test('Двери пропускают с обеих сторон, створки не тянут косяк и ждут освобождения прохода',async()=>{
    const {ctx,records,earth,ground}=setup();
    const ids=vm.runInContext("Object.keys(furnitureOpenings).filter(id=>id.startsWith('door_'))",ctx);
    const data=Array.from(ids).map((id,i)=>{
        const keys=['z:'+i+',0'];
        if(vm.runInContext('furnitureOpenings',ctx)[id].span===2)keys.push('z:'+i+',1');
        for(const key of keys)earth.walls.set(key,{deck:6});
        return {id,x:9*i,z:0,y:6,rot:Math.PI/2,wall:keys,paid:true};
    });
    records.set(storage,JSON.stringify(data));
    const three={...THREE,GLTFLoader:class{},TextureLoader:class{load(){return new THREE.Texture();}}};
    const f=ctx.createFurniture(three,new THREE.Scene(),{menu:el(),earth,cottage:{},floorAt:ground});
    await f.ready;
    assert.equal(f.items.length,data.length);
    for(const item of f.items){
        const model=item.obj.children[0],frame=model.children.find(m=>m.userData.fixed);
        const leaves=model.children.filter(m=>m.name==='door-leaf');
        assert.equal(leaves.length,item.wall.length,item.id);
        ctx.loweredWalls=new Set(item.wall);
        f.update(.02);
        assert.ok(item.obj.visible&&!frame.visible);
        for(const leaf of leaves)assert.ok(leaf.getObjectByName('door-cutaway').visible);
        ctx.loweredWalls.clear();f.update(.02);
        assert.ok(frame.visible);
        const origin=frame.getWorldPosition(new THREE.Vector3());
        const motion=f.door(item);
        function approach(d,n){
            for(let i=0;i<n;i++)f.update(.025,{x:item.x+d,y:6,z:item.z});
        }
        for(const dir of [-1,1]){
            approach(dir*1.45,5);
            assert.ok(motion.open);
            assert.ok(leaves.every(m=>Math.abs(m.rotation.y)<1.5&&Math.abs(m.position.z)<.17));
            approach(dir*.25,15);
            assert.ok(frame.getWorldPosition(new THREE.Vector3()).distanceTo(origin)<1e-6);
            const open=()=>leaves.every(m=>item.id==='door_barn'||item.id==='door_sliding_glass'?
                Math.abs(m.position.x)>.84:Math.abs(m.rotation.y+dir*m.userData.side*Math.PI/2)<.001);
            assert.ok(open(),item.id);
            motion.toggle({x:item.x,y:6,z:0});
            approach(0,50);
            assert.ok(open());
            approach(-dir*2,6);
            assert.ok(open());
            approach(-dir*2,40);
            assert.ok(leaves.every(m=>m.rotation.y===0&&m.position.z===0));
        }
        const far={x:item.x+4,y:6,z:0};
        motion.toggle(far);approach(4,60);
        assert.ok(motion.open);
        motion.toggle(far);approach(4,30);
        assert.ok(!motion.open);
    }
    assert.deepEqual(JSON.parse(records.get(storage)),data);
});

async function splitRoom(data=[]){
    const {ctx,records,earth,ground}=setup();
    const lower={x:0,z:0,type:'foundation',deck:9},upper={x:0,z:-1,type:'foundation',deck:12};
    const upperRight={...upper,x:1};
    earth.landscape.set('0,0',lower);earth.landscape.set('0,-1',upper);
    earth.landscape.set('1,0',{...lower,x:1});earth.landscape.set('1,-1',upperRight);
    earth.walls.set('x:0,0',{x:0,z:0,axis:'x',deck:12});
    earth.walls.set('x:1,0',{x:1,z:0,axis:'x',deck:12});
    const level={walls:new Set(earth.walls.keys()),hidden:new Set([upper,upperRight])};
    records.set(storage,JSON.stringify(data));
    const three={...THREE,GLTFLoader:class{},TextureLoader:class{load(){return new THREE.Texture();}}};
    const f=ctx.createFurniture(three,new THREE.Scene(),{menu:el(),earth,cottage:{},message(){},closeCatalog(){},
        floorAt:(x,z)=>earth.foundationAt(x,z)?.deck??ground(x,z)});
    await f.ready;
    const bar=ctx.document.body.children.find(o=>o.id==='furn-bar');
    const press=f=>bar.onclick({target:{closest:()=>({dataset:{f}})}});
    return {ctx,records,earth,level,f,bar,press};
}

test('Скрытый этаж убирает проёмы и шторы с внешней стороны стены, защищает от выбора и открытия',async()=>{
    const data=[
        {id:'door_oak_panel',x:0,z:-.5,y:12,rot:0,wall:['x:0,0']},
        {id:'win_classic_white',x:1,z:-.5,y:12,rot:0,wall:['x:1,0']},
        {id:'curtain_linen',x:1,z:-.37,y:12.02,rot:0},
        {id:'railing_wood',x:0,z:-1,y:12,rot:0},
    ];
    const {f,level,records,press}=await splitRoom(data);
    assert.equal(f.items.length,data.length);
    const [door]=f.items,motion=f.door(door);
    f.select(door);assert.ok(f.active);
    f.update(.02,null,level);
    for(const item of f.items){
        assert.equal(item.obj.visible,false,item.id);
        const ray={intersectObject:()=>[{object:item.obj.children[0]}]};
        assert.equal(f.pick(ray),null);assert.equal(f.tap(ray),false);
        f.select(item);assert.equal(f.active,false);
    }
    motion.toggle();assert.equal(motion.open,false);
    press('remove');
    assert.deepEqual(JSON.parse(records.get(storage)),data);
    f.update(.02);assert.ok(f.items.every(item=>item.obj.visible));
    f.select(door);press('move');
    assert.ok(!f.items.includes(door));
    f.update(.02,null,level);
    assert.ok(f.items.includes(door)&&!door.obj.visible&&!f.active);
    assert.deepEqual(JSON.parse(records.get(storage)),data);
    await f.reload();f.update(.02,null,level);assert.ok(f.items.every(item=>!item.obj.visible));
});

test('Предпросмотр не прорезает скрытую стену и не соединяет разные этажи двойной дверью',async()=>{
    const {ctx,earth,level,f,bar,press}=await splitRoom();
    const show=async id=>{ctx.furnitureShop.pick(id);await new Promise(resolve=>setImmediate(resolve));};
    const disabled=()=>bar.querySelector('[data-f=place]').disabled;
    f.setFocus(()=>({x:.1,z:-.5}));
    f.update(.02,null,level);await show('door_oak_panel');
    assert.ok(disabled());assert.equal(ctx.wallOpenings.size,0);
    level.walls.delete('x:0,0');earth.walls.get('x:0,0').deck=9;
    await show('door_double_oak');assert.ok(disabled());
    f.update(.02);await show('door_double_oak');assert.ok(disabled());
    earth.walls.get('x:0,0').deck=12;
    await show('door_double_oak');assert.ok(!disabled());assert.equal(ctx.wallOpenings.size,2);
    level.walls.add('x:0,0');f.update(.02,null,level);press('place');
    assert.equal(ctx.wallOpenings.size,0);assert.equal(f.items.length,0);
});

test('Старая дверь и окно следуют за высотой стены без перезаписи сохранения',async()=>{
    const data=[
        {id:'door_oak_panel',x:0,z:-.5,y:9,rot:0,wall:['x:0,0']},
        {id:'win_classic_white',x:1,z:-.5,y:9,rot:0,wall:['x:1,0']},
    ];
    const {ctx,earth,f,records}=await splitRoom(data);
    for(const item of f.items)assert.equal(item.obj.position.y,12);
    for(const wall of earth.walls.values())wall.deck=9;
    f.update(.02);
    for(const item of f.items)assert.equal(item.obj.position.y,9);
    assert.equal(ctx.wallOpenings.get('x:1,0').bottom,.85);
    assert.deepEqual(JSON.parse(records.get(storage)),data);
});

test('Меню дивана не предлагает телевизор скрытого этажа и закрывается со своим предметом',()=>{
    const {ctx}=setup();
    vm.runInContext(fs.readFileSync(path.join(WALK,'life-hud.js'),'utf8'),ctx);
    vm.runInContext(fs.readFileSync(path.join(WALK,'object-acts.js'),'utf8'),ctx);
    const sofa={id:'Sofa_01',x:0,z:0,obj:new THREE.Group()},tv={id:'Television_01',x:0,z:-1,obj:new THREE.Group()};
    tv.obj.visible=false;
    const furniture={items:[sofa,tv],pick:()=>sofa};
    const acts=ctx.createObjectActs(THREE,{furniture});
    acts.tap();
    const menu=ctx.document.body.children.at(-1);
    assert.ok(!menu.children.some(b=>b.children.includes('Смотреть телевизор')));
    sofa.obj.visible=false;acts.update(.02);assert.ok(menu.removed);
});

