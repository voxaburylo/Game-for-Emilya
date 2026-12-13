'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {WALK}=require('../tools/harness');
const THREE=require('../walk/three.min.js');
const el=()=>({dataset:{},append(){},querySelector:el,addEventListener(){}});
const storage='riverside.walk.furniture.v1';
function setup(){
    const records=new Map();
    const ctx=vm.createContext({
        console,clamp:(x,a,b)=>Math.min(b,Math.max(a,x)),soilHeight:()=>0,
        localStorage:{getItem:k=>records.get(k)??null,setItem:(k,v)=>records.set(k,v)},
        document:{head:el(),body:el(),createElement:el,addEventListener(){}},
        addEventListener(){},fetch:async url=>({json:()=>JSON.parse(fs.readFileSync(path.join(WALK,url),'utf8'))})
    });
    ctx.window=ctx;
    for(const file of ['river','home-save','earth','furniture','physics'])
        vm.runInContext(fs.readFileSync(path.join(WALK,file+'.js'),'utf8'),ctx,{filename:file});
    const world={x:-6,z:-6,width:14,depth:14,plants:[],heights:Array.from({length:196},(_,i)=>8+.16*Math.floor(i/14))};
    const earth=ctx.forestEarth(world);
    const ground=(x,z)=>ctx.surveyHeight(world,x,z);
    return {ctx,records,earth,ground};
}

test('Лестница с перилами и обычные ступени заканчиваются у двери на высоте пола с четырёх сторон',()=>{
    const {ctx,earth}=setup();
    for(const id of ['steps_brick','stair_wood'])for(const [dx,dz] of [[0,1],[1,0],[-1,0],[0,-1]]){
        const key=ctx.wallKey(Math.max(dx,0),Math.max(dz,0),dx?'z':'x');
        const door={id:'door_white_panel',wall:[key],x:dx*.5,z:dz*.5};
        earth.landscape.clear();earth.walls.clear();earth.walls.set(key,{});
        for(const deck of [.35,1.2,2.6]){
            earth.landscape.set(dx+','+dz,{x:dx,z:dz,type:'foundation',deck});
            const f=ctx.fitEntrance(earth,[door],{id},0,0,()=>0);
            assert.ok(f);
            assert.equal(f.sy+f.y,deck);
            assert.ok(Math.abs(f.x+dx*f.run/2-door.x)<1e-6);
            assert.ok(Math.abs(f.z+dz*f.run/2-door.z)<1e-6);
            assert.ok(f.run>=.9);
        }
    }
});

test('Снос, отмена и повтор сохраняют общую стену и восстанавливают дверь, окно, лестницу и рельеф',async()=>{
    const {ctx,records,earth,ground}=setup();
    for(const x of [0,1,2])earth.landscape.set(x+',0',{x,z:0,type:'foundation',deck:6});
    const walls=[['x:0,0',0,0,'x'],['x:1,0',1,0,'x'],['z:2,0',2,0,'z']];
    for(const [key,x,z,axis] of walls)earth.walls.set(key,{x,z,axis,deck:6});
    const data=walls.map(([key,x,z,axis],i)=>({id:i?'win_classic_white':'door_white_panel',x:axis==='x'?x:1.5,y:6,z:axis==='x'?-.5:0,rot:0,wall:[key],paid:true}));
    const plain=ground(0,-1);
    data.push({id:'stair_wood',x:0,z:-1.1,y:5,sy:1,run:1.2,rot:0,paid:true});
    records.set(storage,JSON.stringify(data));
    const three={...THREE,GLTFLoader:class{},TextureLoader:class{load(){return new THREE.Texture();}}};
    const f=ctx.createFurniture(three,new THREE.Scene(),{menu:el(),earth,cottage:{},floorAt:ground});
    await f.ready;
    assert.equal(f.items.length,4);
    assert.equal(ground(0,-1),5);
    const body=ctx.createBodyPhysics({floor:ground,steps:f.steps});
    assert.equal(body.support(0,-.51),6);
    const balance=earth.family.coins;
    const plan=earth.planRemoveRoom(0,0);
    assert.equal(plan.fittings.count,3);
    assert.equal(plan.cost,-82);
    const result=earth.removeRoom(0,0);
    assert.ok(!result.reason,result.reason);
    assert.equal(earth.family.coins,balance+82);
    assert.equal(ground(0,-1),plain);
    assert.equal(f.items.length,1);
    assert.equal(earth.walls.size,1);
    assert.ok(ctx.wallOpenings.has('z:2,0'));
    assert.equal(JSON.parse(records.get(storage)).length,1);
    assert.ok(!earth.replayBuild().reason);
    assert.equal(earth.family.coins,balance);
    assert.equal(earth.walls.size,3);
    assert.equal(f.items.length,4);
    assert.equal(ground(0,-1),5);
    assert.ok(!earth.replayBuild(true).reason);
    assert.equal(f.items.length,1);
    assert.equal(earth.family.coins,balance+82);
});

test('Крыша ставится на выбранную замкнутую комнату, снимается и восстанавливается',()=>{
    const {ctx,earth:e,records}=setup();
    for(const x of [0,1])e.landscape.set(x+',0',{x,z:0,type:'foundation',deck:6});
    const wall=(x,z,axis)=>e.walls.set(ctx.wallKey(x,z,axis),{x,z,axis,deck:6,material:'brick'});
    for(const x of [0,1]){wall(x,0,'x');wall(x,1,'x');wall(x,0,'z');}
    assert.ok(e.placeRoof(1,0,'roof:hip:red').reason);
    wall(2,0,'z');
    const scene=new THREE.Scene();
    vm.runInContext(fs.readFileSync(path.join(WALK,'roof.js'),'utf8'),ctx);
    const r=ctx.createRoofs({...THREE,TextureLoader:class{load(){return new THREE.Texture();}}},scene,e);
    const group=scene.getObjectByName('roofs');
    r.update(true);assert.equal(group.children.length,0);
    assert.equal(e.placeRoof(0,0,'roof:hip:red').count,1);
    r.update();assert.equal(group.visible,false);
    r.update(true);assert.equal(group.children.length,1);
    assert.equal(e.foundationAt(1,0).roof,undefined);
    assert.equal(e.placeRoof(1,0,'roof:gable:blue').count,1);
    r.update(true);assert.equal(group.children.length,2);
    assert.equal(e.placeRoof(1,0,'roof:flat:green').count,1);
    r.update(true);assert.equal(group.children.length,2);
    e.placeRoof(0,0,'roof:remove');r.update(true);assert.equal(group.children.length,1);
    e.replayBuild();r.update(true);assert.equal(group.children.length,2);
    e.replayBuild(true);r.update(true);assert.equal(group.children.length,1);
    const load=()=>ctx.forestEarth({x:-6,z:-6,width:14,depth:14,plants:[],heights:Array(196).fill(10)});
    const restored=load();
    assert.equal(restored.foundationAt(1,0).roof,'roof:flat:green');
    assert.equal(restored.foundationAt(0,0).roof,null);
    const key='riverside.walk.earth.v1',old=JSON.parse(records.get(key));
    delete old.roofVersion;for(const c of old.landscape)delete c.roof;
    records.set(key,JSON.stringify(old));
    records.set('riverside.walk.roofStyle',JSON.stringify({style:'gable',color:'sand'}));
    assert.equal(load().foundationAt(0,0).roof,'roof:gable:sand');
});

test('Кормление требует подхода, тратит одну порцию и отменяется движением',()=>{
    const ctx=vm.createContext({});
    vm.runInContext(fs.readFileSync(path.join(WALK,'animal-care.js'),'utf8'),ctx);
    const p={x:0,z:0},a={x:4,z:0};
    let food=3,target=null;
    const visit=ctx.createAnimalVisit({position:()=>p,current:()=>target,walk:(x,z)=>target={x,z},
        stop:()=>target=null,free:()=>true,message(){},prepare(){}});
    const start=()=>visit.start(a,1,()=>food--);
    start();visit.update(.1,false);assert.ok(target);assert.equal(food,3);
    visit.update(.1,true);assert.equal(target,null);assert.equal(food,3);
    start();visit.update(.1,false);Object.assign(p,target);
    for(let n=0;n<5;n++)visit.update(.1,false);
    assert.equal(food,3);
    for(let n=0;n<20;n++)visit.update(.1,false);
    assert.equal(food,2);
    start();visit.update(.1,false);a.x=8;
    for(let n=0;n<170;n++)visit.update(.1,false);
    assert.equal(food,2);assert.equal(target,null);
});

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

test('С улицы видны обе крыши, внутри открыт только свой дом, выход возвращает фасад',()=>{
    const {ctx,earth:e}=setup();
    for(const x of [0,1,4]){
        e.landscape.set(x+',0',{x,z:0,type:'foundation',deck:6,roof:'roof:flat:green'});
        for(const [i,j,axis] of [[x,0,'x'],[x,1,'x'],[x,0,'z'],[x+1,0,'z']])
            e.walls.set(ctx.wallKey(i,j,axis),{x:i,z:j,axis,deck:6,material:'brick'});
    }
    const scene=new THREE.Scene();
    vm.runInContext(fs.readFileSync(path.join(WALK,'roof.js'),'utf8'),ctx);
    const r=ctx.createRoofs({...THREE,TextureLoader:class{load(){return new THREE.Texture();}}},scene,e);
    const visible=()=>scene.getObjectByName('roofs').children.filter(o=>o.visible).length;
    assert.equal(r.update(true,{x:3,y:6,z:0}),null);
    assert.equal(visible(),2);
    const inside=r.update(true,{x:0,y:6,z:0});
    assert.ok(inside.has(e.foundationAt(1,0)));
    assert.ok(!inside.has(e.foundationAt(4,0)));
    assert.equal(visible(),1);
    r.update(true,{x:1,y:6,z:0});
    assert.equal(visible(),1);
    r.update(true,{x:1,y:6,z:1});
    assert.equal(visible(),2);
    r.update(false);
    assert.equal(scene.getObjectByName('roofs').visible,false);
    r.update(true);
    assert.equal(visible(),2);
});

test('Этажи меняют срез комнат, не трогая персонажа, сохранение и соседний дом',()=>{
    const {ctx,earth:e}=setup();
    vm.runInContext(fs.readFileSync(path.join(WALK,'roof.js'),'utf8'),ctx);
    const levels=ctx.cottageLevels(e),player={x:0,y:6,z:0};
    for(const [x,deck] of [[0,6],[2,8.65],[6,6]]){
        e.landscape.set(x+',0',{x,z:0,type:'foundation',deck,roof:'roof:flat:green'});
        for(const [i,j,axis] of [[x,0,'x'],[x,1,'x'],[x,0,'z'],[x+1,0,'z']])
            e.walls.set(ctx.wallKey(i,j,axis),{x:i,z:j,axis,deck,material:'brick'});
    }
    const snapshot=()=>JSON.stringify([player,...e.landscape,...e.walls]);
    const before=snapshot(),down=levels.update(player);
    assert.equal(levels.nearby.length,2);
    assert.equal(down.index,0);
    assert.ok(down.hidden.has(e.foundationAt(2,0)));
    assert.equal(down.walls.size,4);
    assert.ok(down.walls.has(ctx.wallKey(2,0,'x')));
    assert.ok(!down.hidden.has(e.foundationAt(6,0)));
    const up=levels.choose(1,player);
    assert.equal(levels.update(player),up);
    assert.equal(up.hidden.size+up.walls.size,0);
    assert.equal(snapshot(),before);
    assert.equal(levels.update({...player,x:.47}),down);
    assert.equal(levels.focus,null);
    assert.equal(levels.update({x:2,y:8.65,z:0}),up);
    assert.equal(levels.update({x:2,y:5,z:0}),null);
    assert.equal(levels.update(player,false,true),null);
    assert.equal(levels.nearby,null);
    assert.equal(levels.update({x:6,y:6,z:0}),null);
    assert.equal(levels.nearby,null);
    assert.equal(levels.update({...player,z:6},true),down);
    e.landscape.get('2,0').deck=6.3;e.touch();
    assert.equal(levels.update(player),null);
    assert.equal(levels.nearby,null);
});
