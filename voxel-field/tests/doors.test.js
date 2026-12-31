'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const WALK=path.join(__dirname,'..','walk');
const THREE=require('../walk/three.min.js');
const el=()=>({dataset:{},style:{},children:[],append(...nodes){this.children.push(...nodes);},
    querySelector(key){return this[key]??=el();},querySelectorAll(){return [];},setAttribute(){},addEventListener(){},removeEventListener(){},after(){},remove(){this.removed=true;},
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
        if(leaves.length===2){
            const pieces=leaves.map(leaf=>leaf.children.filter(m=>m.name!=='door-cutaway').length);
            assert.ok(pieces[0]>0&&pieces[0]===pieces[1],item.id+' leaf parts '+pieces);
        }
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
        // The target must follow the actual metal hardware on both faces,
        // including the second leaf of double and sliding doors.
        function checkHandles(dir){
            for(const leaf of leaves){
                const at=motion.handle(new THREE.Vector3(),{x:item.x+dir,z:item.z-.2*leaf.userData.side},dir);
                const handles=leaf.children.filter(o=>o.name==='door-handle');
                const gap=Math.min(...handles.map(o=>{
                    if(!o.geometry.boundingBox)o.geometry.computeBoundingBox();
                    return o.geometry.boundingBox.distanceToPoint(o.worldToLocal(at.clone()));
                }));
                assert.ok(gap<.001,item.id+' handle offset '+gap);
            }
        }
        for(const dir of [-1,1]){
            checkHandles(dir);
            approach(dir*1.45,5);
            assert.ok(motion.open);
            assert.ok(leaves.every(m=>Math.abs(m.rotation.y)<1.5&&Math.abs(m.position.z)<.17));
            approach(dir*.25,15);
            assert.ok(frame.getWorldPosition(new THREE.Vector3()).distanceTo(origin)<1e-6);
            const open=()=>leaves.every(m=>item.id==='door_barn'||item.id==='door_sliding_glass'?
                Math.abs(m.position.x)>.84:Math.abs(m.rotation.y+dir*m.userData.side*Math.PI/2)<.001);
            assert.ok(open(),item.id);
            checkHandles(dir);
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
        const pet={x:item.x+.22,y:6,z:0,doing:'walk'};
        f.update(.03,far,null,null,null,[pet]);
        assert.equal(motion.progress,1);
        pet.x+=3;approach(4,60);
        assert.equal(motion.progress,0);
    }
    assert.deepEqual(JSON.parse(records.get(storage)),data);
});

test('Рама закрывает проём от края до края, стекло не бросает тень, шторы не задевают подоконник',async()=>{
    const {ctx,earth,ground}=setup();
    const three={...THREE,GLTFLoader:class{},TextureLoader:class{load(){return new THREE.Texture();}}};
    const f=ctx.createFurniture(three,new THREE.Scene(),{menu:el(),earth,cottage:{},floorAt:ground});
    await f.ready;
    const openings=vm.runInContext('furnitureOpenings',ctx),ray=new THREE.Raycaster();
    for(const [id,o] of Object.entries(openings)){
        const model=await ctx.furnitureShop.preview(id);model.updateMatrixWorld(true);
        // Сквозь щель у края проёма, где раньше была видна улица, больше ничего не видно.
        for(const x of [-o.span/2+.01,-o.span/2+.05,o.span/2-.05,o.span/2-.01])for(let y=o.bottom+.03;y<o.top;y+=.1){
            ray.set(new THREE.Vector3(x,y,2),new THREE.Vector3(0,0,-1));
            assert.ok(ray.intersectObject(model,true).length,id+' '+x.toFixed(2)+' '+y.toFixed(2));
        }
        for(const x of [-o.span/2+.13,o.span/2-.13]){
            ray.set(new THREE.Vector3(x,o.top-.02,2),new THREE.Vector3(0,0,-1));
            assert.ok(ray.intersectObject(model,true).length,id+' сверху');
        }
        let draws=0;
        model.traverse(m=>{if(!m.isMesh)return;draws++;if(m.material.opacity<1)assert.equal(m.castShadow,false,id);});
        assert.ok(draws<=20,id+' сеток '+draws);
        if(!id.startsWith('win_')||id.startsWith('win_shutters'))continue;
        // Подоконник кончается раньше складок ткани.
        assert.ok(new THREE.Box3().setFromObject(model).max.z<.0801+.068,id);
    }
    for(const id of ['curtain_linen','curtain_red']){
        const model=await ctx.furnitureShop.preview(id),box=new THREE.Box3().setFromObject(model);
        let near=Infinity;
        model.traverse(m=>{if(m.isMesh&&m.material.side===THREE.DoubleSide){const b=new THREE.Box3().setFromObject(m);near=Math.min(near,b.min.z-box.min.z);}});
        assert.ok(near>.055,id+' '+near);
    }
});

test('Ставни встают на улицу, даже если окно выбирают из комнаты',async()=>{
    const {f,ctx,earth}=await splitRoom();
    earth.landscape.delete('0,0');earth.landscape.delete('1,0');   // пол только с северной стороны стены
    f.setFocus(()=>({x:0,z:-1}));
    for(const [id,rot] of [['win_shutters_blue',0],['win_classic_white',Math.PI]]){
        ctx.furnitureShop.pick(id);await new Promise(r=>setImmediate(r));
        assert.equal(f.ghost.wall?.length,1,id);
        assert.ok(Math.abs(Math.cos(f.ghost.rot)-Math.cos(rot))<1e-6,id+' '+f.ghost.rot);
        f.exit();
    }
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


test('Длинная лестница поддерживает шаг по всем 13 ступеням. По бокам остаются перила',async()=>{
    const {ctx,records,earth}=setup();
    const data=[{id:'stair_white',x:0,z:0,y:8,rot:Math.PI/2,paid:true}];
    records.set(storage,JSON.stringify(data));
    const three={...THREE,GLTFLoader:class{},TextureLoader:class{load(){return new THREE.Texture();}}};
    const f=ctx.createFurniture(three,new THREE.Scene(),{menu:el(),earth,cottage:{},floorAt:()=>8});
    await f.ready;
    const stairs=f.steps(),out=[];
    f.solids(-4,-4,4,4,out);
    const body=ctx.createBodyPhysics({floor:()=>8,steps:f.steps});
    const heights=Array.from({length:13},(_,i)=>body.support(-1.6+(i+.5)*3.2/13,0));
    console.log('stair supports',heights,'obstacles',out.length);
    assert.equal(stairs.length,1);
    for(let i=0;i<13;i++)assert.ok(Math.abs(heights[i]-8-(i+1)*.2)<.006);
    vm.runInContext(fs.readFileSync(path.join(WALK,'collision.js'),'utf8'),ctx);
    const collision=ctx.createCollision();
    collision.add(f.solids);
    for(let x=-1.7;x<1.8;x+=.1)assert.ok(collision.free(x,0),'free centre '+x);
    assert.ok(!collision.free(.35,.47));
    assert.ok(collision.free(0,1.3));
    assert.deepEqual(JSON.parse(records.get(storage)),data);
});

test('Дверная ручка следует за створкой, ладонь касается её перед проходом и отпускает',async()=>{
    const {ctx,records,earth}=setup();
    const data=[{id:'door_white_panel',x:0,z:0,y:0,rot:0,wall:['x:0,0'],paid:true}];
    records.set(storage,JSON.stringify(data));
    earth.walls.set('x:0,0',{deck:0});
    const three={...THREE,GLTFLoader:class{},TextureLoader:class{load(){return new THREE.Texture();}}};
    const f=ctx.createFurniture(three,new THREE.Scene(),{menu:el(),earth,cottage:{},floorAt:()=>0});
    await f.ready;
    const file=path.join(WALK,'interaction-motion.js');
    if(fs.existsSync(file))vm.runInContext(fs.readFileSync(file,'utf8'),ctx);
    const {context:c}=require('../tools/actor-harness');
    for(const model of ['mark','elina']){
        const a=await c.loadForestActor('resident',1.76,model),p=a.body.position;
        const door=f.door(f.items[0]);
        const gait=c.createResidentGait(a,{support:()=>0});
        const hand=ctx.createDoorContact?.(THREE,a,{clearInteraction:()=>true});
        for(const sign of [1,-1]){
            a.body.rotation.y=sign>0?0:Math.PI;
            let best=Infinity,touch=-1;
            for(let i=0;i<=105;i++){
                p.set(0,0,(1.42-.021*i)*sign);
                gait.update(1/60,1.26);
                hand?.begin(true);
                f.update(1/60,p,null,null,hand);
                hand?.finish();
                if(door.progress>.52)continue;
                const at=new THREE.Vector3(.304,1,.075*sign);
                if(door.handle)door.handle(at,p,sign);
                const gap=Math.min(...[a.grip.l,a.grip.r].map(g=>g.point(new THREE.Vector3()).distanceTo(at)));
                if(gap<best){best=gap;touch=i;}
            }
            console.log(model,sign,'door contact',best,'frame',touch);
            assert.ok(best<.047,'palm to handle '+best);
            assert.ok(door.progress>.98);
            assert.ok(!hand.holding);
            for(let i=0;i<40;i++)f.update(.04,{x:0,y:0,z:-sign*4});
            assert.equal(door.progress,0);
        }
    }
});

test('При переходе между этажами рука тянется к ручке только у видимой двери',async()=>{
    const {ctx,f,level}=await splitRoom([{id:'door_white_panel',x:0,z:-.5,y:12,rot:0,wall:['x:0,0']}]);
    vm.runInContext(fs.readFileSync(path.join(WALK,'roof.js'),'utf8'),ctx);
    const item=f.items[0],leaf=item.obj.getObjectByName('door-leaf'),panel=leaf.children[0];
    const original=panel.material,upper={walls:new Set(),hidden:new Set()};
    const transition={lower:level,upper,alpha:.4};
    let reached=0;
    const hand={aim(){reached++;return .5;}},p={x:0,y:12,z:-.1};
    f.update(.03,p,level,null,hand);
    assert.equal(reached,0);
    f.update(.03,p,upper,transition,hand);
    assert.equal(reached,1);
    assert.ok(f.door(item).open);
    assert.notEqual(panel.material,original);
    assert.equal(panel.material.opacity,.4);
    f.update(.03,p,level,null,hand);
    assert.equal(reached,1);
    assert.equal(panel.material,original);
    assert.equal(item.obj.visible,false);
});

test('B5: окно сразу стоит в ближайшей стене полупрозрачным, крестик убирает без покупки',async()=>{
    const {ctx,earth,f,bar,press}=await splitRoom();
    earth.family.coins=500;
    f.setFocus(()=>({x:4,z:3}));          // житель в нескольких метрах от стены — раньше окно висело в воздухе
    ctx.furnitureShop.pick('win_classic_white');await new Promise(r=>setImmediate(r));
    const g=f.ghost;
    assert.ok(g.wall?.length===1,'окно уже в стене');
    assert.equal(ctx.wallOpenings.size,1,'в стене видна дыра под окно');
    assert.ok(!bar.querySelector('[data-f=place]').disabled,'можно сразу купить');
    const looks=[];g.obj.traverse(o=>{if(o.isMesh)looks.push(...[].concat(o.material));});
    assert.ok(looks.length&&looks.every(m=>m.transparent&&m.opacity<=.6),'примерка полупрозрачная');
    assert.equal(earth.family.coins,500,'до покупки монеты не тронуты');
    press('close');
    assert.equal(ctx.wallOpenings.size,0);assert.equal(f.items.length,0);assert.equal(earth.family.coins,500);
    ctx.furnitureShop.pick('door_double_oak');await new Promise(r=>setImmediate(r));
    press('place');
    const door=f.items[0];
    assert.equal(door.wall.length,2,'двустворчатая заняла две секции');
    door.obj.traverse(o=>{if(o.isMesh)for(const m of [].concat(o.material))assert.ok(!m.transparent||m.opacity>.6,'после покупки обычная');});
});

test('B5: двери и окна в меню — группы картинками, узкие сначала',async()=>{
    const {ctx}=await splitRoom();
    const doors=ctx.furnitureShop.openingGroups('Двери'),wins=ctx.furnitureShop.openingGroups('Окна');
    assert.deepEqual(Array.from(doors,g=>g.k),['single','double','glass']);
    assert.deepEqual(Array.from(wins,g=>g.k),['narrow','wide']);
    const open=vm.runInContext('furnitureOpenings',ctx),cat=ctx.furnitureShop.catalog;
    for(const c of ['Двери','Окна']){
        const listed=ctx.furnitureShop.openingGroups(c).flatMap(g=>Array.from(g.items,i=>i.id));
        assert.deepEqual([...listed].sort(),cat.filter(i=>i.cat===c).map(i=>i.id).sort(),c+': каждая вещь в одной группе');
        for(const g of ctx.furnitureShop.openingGroups(c)){
            assert.ok(fs.existsSync(path.join(WALK,g.img)),'картинка группы '+g.img);
            const spans=Array.from(g.items,i=>open[i.id].span);
            assert.deepEqual(spans,[...spans].sort((a,b)=>a-b),g.k+': узкие сначала');
        }
    }
    assert.ok(Array.from(doors[1].items).every(i=>open[i.id].span===2),'две створки — двойная ширина');
    assert.ok(Array.from(wins[1].items).every(i=>open[i.id].span===2),'широкие окна — двойная ширина');
});
