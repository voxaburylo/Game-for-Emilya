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
