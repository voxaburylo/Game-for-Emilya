'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const WALK=path.join(__dirname,'..','walk');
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

