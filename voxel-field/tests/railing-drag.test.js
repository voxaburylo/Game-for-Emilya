'use strict';
// 17.12.2026: перила ставятся на край клетки (как стена), не залезают в стену;
// мебель можно тянуть пальцем, а неподходящее место возвращает её назад.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const WALK=path.join(__dirname,'..','walk');
const THREE=require('../walk/three.min.js');
const el=()=>({dataset:{},style:{},children:[],append(...nodes){this.children.push(...nodes);},
    querySelector(key){return this[key]??=el();},addEventListener(){},removeEventListener(){},after(){},remove(){this.removed=true;},
    offsetWidth:100,offsetHeight:100,getBoundingClientRect:()=>({width:100,height:100})});
const storage='riverside.walk.furniture.v1';
function setup(items=[]){
    const records=new Map([[storage,JSON.stringify(items)]]);
    const ctx=vm.createContext({
        console,clamp:(x,a,b)=>Math.min(b,Math.max(a,x)),soilHeight:()=>0,
        localStorage:{getItem:k=>records.get(k)??null,setItem:(k,v)=>records.set(k,v)},
        document:{head:el(),body:el(),createElement:el,addEventListener(){},dispatchEvent(){}},
        CustomEvent:class{},innerWidth:390,innerHeight:844,performance,
        addEventListener(){},fetch:async url=>({json:()=>JSON.parse(fs.readFileSync(path.join(WALK,url),'utf8'))})
    });
    ctx.window=ctx;
    for(const file of ['river','earth','furniture'])
        vm.runInContext(fs.readFileSync(path.join(WALK,file+'.js'),'utf8'),ctx,{filename:file});
    const world={x:-6,z:-6,width:14,depth:14,plants:[],heights:Array.from({length:196},()=>8)};
    const earth=ctx.forestEarth(world);
    // a 2×2 floor at deck 9 with one wall on its north edge (z=-.5) over x=0
    for(const [x,z] of [[0,0],[1,0],[0,1],[1,1]])earth.landscape.set(x+','+z,{x,z,type:'foundation',deck:9});
    earth.walls.set('x:0,0',{x:0,z:0,axis:'x',material:'white-brick',deck:9});
    const three={...THREE,GLTFLoader:class{},TextureLoader:class{load(){return new THREE.Texture();}}};
    const f=ctx.createFurniture(three,new THREE.Scene(),{menu:el(),earth,cottage:{},floorAt:()=>8,message(){},closeCatalog(){}});
    return {ctx,f,earth,records};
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
