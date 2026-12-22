'use strict';
// C3 (20.12.2026): примерка мебели до покупки. Новая вещь полупрозрачная, над ней значки
// «повернуть / купить / отказаться». Отказ не списывает монеты, покупка возвращает настоящий вид.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const WALK=path.join(__dirname,'..','walk');
const THREE=require('../walk/three.min.js');
const el=()=>({dataset:{},style:{},children:[],append(...nodes){this.children.push(...nodes);},
    querySelectorAll(){return [];},querySelector(key){return this[key]??=el();},addEventListener(){},removeEventListener(){},after(){},remove(){this.removed=true;},
    offsetWidth:100,offsetHeight:100,getBoundingClientRect:()=>({width:100,height:100})});
const storage='riverside.walk.furniture.v1';
const sizes={WoodenTable_03:[1.221,.764,.529],GothicBed_01:[1,1.5,1.4],Television_01:[.6,.46,.47],CoffeeTable_01:[1.1,.52,.6],Chandelier_01:[.75,.8,.8]};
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


const meshes=obj=>{const L=[];obj.traverse(o=>{if(o.isMesh)L.push(o);});return L;};
const pad=ctx=>ctx.document.body.children.find(o=>o.id==='furn-bar');
const btn=(ctx,k)=>pad(ctx).querySelector(`[data-f=${k}]`);

test('Примерка полупрозрачная, отказ крестиком не берёт монеты',async()=>{
    const {ctx,f,earth,press}=setup();
    earth.family.coins=500;
    const g=await ghostOf(ctx,f,'CoffeeTable_01');
    f.tap(down(4,4),{x:4,y:8,z:4});
    const parts=meshes(g.obj);
    assert.ok(parts.length&&parts.every(m=>m.material.transparent&&m.material.opacity<=.6),'вещь-примерка полупрозрачная');
    assert.equal(pad(ctx).hidden,false,'значки видны');
    press('rotate');
    assert.equal(earth.family.coins,500);
    press('close');
    assert.equal(f.ghost,null);
    assert.equal(f.items.length,0,'вещь не появилась');
    assert.equal(earth.family.coins,500,'монеты не списались');
});

test('Галочка покупает вещь, она становится настоящей; у купленной — «переставить» и «продать»',async()=>{
    const {ctx,f,earth,press}=setup();
    earth.family.coins=500;
    const g=await ghostOf(ctx,f,'CoffeeTable_01');
    f.tap(down(4,4),{x:4,y:8,z:4});
    assert.equal(btn(ctx,'place').disabled,false);
    press('place');
    assert.equal(f.items.length,1);
    assert.ok(earth.family.coins<500,'монеты списались при покупке');
    for(const m of meshes(f.items[0].obj))assert.ok(!m.material.transparent,'после покупки вещь не прозрачная');
    // Такая же вещь из запаса моделей не стала прозрачной (материалы копировались).
    await ghostOf(ctx,f,'CoffeeTable_01');
    for(const m of meshes(f.items[0].obj))assert.ok(!m.material.transparent);
    press('close');
    f.select(f.items[0]);
    assert.equal(btn(ctx,'move').hidden,false);
    assert.equal(btn(ctx,'remove').hidden,false);
    assert.equal(btn(ctx,'place').hidden,true);
    assert.equal(btn(ctx,'remove').querySelector('s').textContent,'+'+Math.floor(ctx.furnitureShop.priceOf('CoffeeTable_01')/2),'на монетках видно, сколько вернётся');
    assert.equal(btn(ctx,'close').querySelector('small').textContent,'Готово');
});

test('Не хватает монет — галочка серая с замком, купить нельзя',async()=>{
    const {ctx,f,earth}=setup();
    earth.family.coins=3;
    await ghostOf(ctx,f,'CoffeeTable_01');
    f.tap(down(4,4),{x:4,y:8,z:4});
    assert.equal(btn(ctx,'place').disabled,true);
    assert.equal(btn(ctx,'close').querySelector('small').textContent,'Отказаться');
});

async function furnishedPlot(){
    const fixture=setup(),{earth,f}=fixture;
    await f.ready;
    earth.family.coins=1000;
    for(let x=-5;x<=5;x++)for(let z=-5;z<=5;z++)
        earth.landscape.set(x+','+z,{x,z,type:'foundation',deck:9,floor:'laminate-3'});
    return {...fixture,shop:fixture.ctx.furnitureShop};
}
test('Room sets have unique pieces, pictures, clearance and a single discounted charge',async()=>{
    const seen=new Set();
    for(const key of ['kids','kitchen','bath','living','study','garden']){
        const {shop,f,earth}=await furnishedPlot();
        const set=shop.roomSets.find(s=>s.id===key);
        assert.ok(set.parts.length>=5&&set.parts.length<=8);
        assert.ok(fs.existsSync(path.join(WALK,'icons/sets',key+'.webp')));
        earth.walls.get('x:0,0').gate=true;
        const cost=set.parts.reduce((sum,[id])=>{
            assert.ok(!seen.has(id));seen.add(id);
            assert.ok(fs.existsSync(path.join(WALK,'icons/furniture',id+'.webp')),id);
            return sum+shop.priceOf(id);
        },0);
        assert.equal(await shop.buySet(key),true,key);
        assert.equal(earth.family.coins,1000-cost*9/10);
        assert.equal(f.items.length,set.parts.length);
        for(const o of f.items)assert.ok(Math.abs(o.x)>1.05||Math.abs(o.z+.5)>1.05,o.id);
    }
});
test('Room purchases reject invalid, cancelled, unaffordable and concurrent orders',async()=>{
    const {shop,f,earth,ctx}=await furnishedPlot();
    assert.equal(await shop.buySet('kids','bath_tub'),false);
    assert.equal(await shop.buySet('kids',null,()=>false),false);
    ctx.landFurnitureOk=()=>false;
    assert.equal(await shop.buySet('kids'),false);
    assert.equal(earth.family.coins,1000);
    ctx.landFurnitureOk=()=>true;
    earth.family.coins=150;
    assert.equal(await shop.buySet('kids'),false);
    assert.equal(f.items.length,0);
    assert.deepEqual(await Promise.all([shop.buySet('kids','toy_box'),shop.buySet('kids','toy_box')]),[true,false]);
    assert.equal(earth.family.coins,150-shop.priceOf('toy_box'));
    assert.equal(f.items.length,1);
});

test('A cramped floor or a low ceiling cannot leave a partial room',async()=>{
    const {shop,f,earth,records}=await furnishedPlot();
    const before=records.get(storage);
    for(const cell of earth.landscape.values())cell.ceiling=.35;
    assert.equal(await shop.buySet('kids'),false);
    earth.landscape.clear();
    earth.landscape.set('2,2',{x:2,z:2,type:'foundation',deck:9,floor:'laminate-3'});
    assert.equal(await shop.buySet('living'),false);
    assert.equal(f.items.length,0);
    assert.equal(records.get(storage),before);
    assert.equal(earth.family.coins,1000);
});

test('У великій кімнаті набір стає спинкою до стіни, а не посередині',async()=>{
    const {shop,f,earth}=await furnishedPlot();
    earth.walls.clear();
    for(let i=-5;i<=5;i++){
        earth.walls.set('x:'+i+',-5',{x:i,z:-5,axis:'x',material:'white-brick',deck:9});
        earth.walls.set('x:'+i+',6',{x:i,z:6,axis:'x',material:'white-brick',deck:9});
        earth.walls.set('z:-5,'+i,{x:-5,z:i,axis:'z',material:'white-brick',deck:9});
        earth.walls.set('z:6,'+i,{x:6,z:i,axis:'z',material:'white-brick',deck:9});
    }
    assert.equal(await shop.buySet('kitchen'),true);
    const edge=o=>Math.min(o.x+5.5,5.5-o.x,o.z+5.5,5.5-o.z);
    for(const id of ['fridge_retro','kitchen_sink','electric_stove','painted_wooden_cabinet_02'])
        assert.ok(edge(f.items.find(o=>o.id===id))<=.75,id+' біля стіни');
});
