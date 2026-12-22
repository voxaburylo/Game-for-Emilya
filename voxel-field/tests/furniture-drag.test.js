'use strict';
// 22.12.2026: перетаскивание мебели. Вещь идёт ровно за пальцем, стена её держит, мелочи едут
// со столом, «Отменить» возвращает сдвиг, покупку и продажу.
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


const bought=(id,x,z,y=9)=>({id,x,z,y,rot:0,paid:true});
// Косой луч, как от камеры стройки: из точки над домом через заданную точку.
const slant=(x,y,z)=>{const o=new THREE.Vector3(x+3,y+8,z+6);return new THREE.Raycaster(o,new THREE.Vector3(x,y,z).sub(o).normalize());};
function hall(state,walls=[]){   // пол 9×9 на высоте 9
    state.earth.walls.clear();
    for(let x=-4;x<=4;x++)for(let z=-4;z<=4;z++)state.earth.landscape.set(x+','+z,{x,z,type:'foundation',deck:9});
    for(const [x,z,axis] of walls)state.earth.walls.set(axis+':'+x+','+z,{x,z,axis,material:'white-brick',deck:9});
    return state;
}

test('Высокая вещь, взятая за верх, сдвигается ровно на столько, на сколько повели палец',async()=>{
    const {f}=hall(setup([bought('GothicBed_01',0,0)]));await f.ready;
    const [o]=f.items;
    assert.equal(f.grab(slant(0,10.4,0)),true,'берётся сразу, без отдельного касания');
    f.dragTo(slant(1,10.4,-1),null);f.drop();
    assert.equal(o.x,1);assert.equal(o.z,-1);
});

test('Касание без движения ничего не сдвигает и не пишет в историю',async()=>{
    const {f,earth}=hall(setup([bought('CoffeeTable_01',.1,0)]));await f.ready;
    assert.equal(f.grab(slant(.1,9.5,0)),true);f.drop();
    assert.equal(f.items[0].x,.1);assert.equal(earth.canUndo,false);
    f.tap(slant(.1,9.5,0),null);
    assert.equal(f.active,true,'касание выбрало вещь');
});

test('Стена держит вещь: палец чуть за стеной — диван вплотную внутри',async()=>{
    const walls=[];for(let z=-4;z<=4;z++)walls.push([-3,z,'z']);
    const {f}=hall(setup([bought('CoffeeTable_01',0,0)]),walls);await f.ready;
    const [o]=f.items;
    f.grab(slant(0,9.5,0));f.dragTo(slant(-4,9.5,0),null);
    assert.equal(o.valid,true);
    assert.ok(o.x>-3.5&&Math.abs(o.x-(-3.5+.08+.55+.01))<.011,String(o.x));
    f.drop();assert.ok(o.x>-3.5);
});

test('Телевизор едет, крутится и возвращается вместе со столом; продали стол — стоит на полу',async()=>{
    const {f,press,earth}=hall(setup([bought('CoffeeTable_01',0,0),bought('Television_01',.25,0,9.52)]));await f.ready;
    const [table,tv]=f.items;
    f.grab(slant(-.4,9.52,.2));f.dragTo(slant(.6,9.52,1.2),null);f.drop();
    assert.deepEqual([table.x,table.z,tv.x,tv.z],[1,1,1.25,1]);
    f.select(table);press('rotate');
    assert.ok(Math.abs(Math.hypot(tv.x-table.x,tv.z-table.z)-.25)<1e-6);assert.ok(Math.abs(tv.y-9.52)<.01);
    earth.replayBuild();earth.replayBuild();
    assert.deepEqual([table.x,table.z,tv.x,tv.z,tv.y],[0,0,.25,0,9.52]);
    const coins=earth.family.coins;
    f.select(table);press('remove');
    assert.equal(tv.y,9);assert.ok(earth.family.coins>coins);
    earth.replayBuild();await new Promise(r=>setTimeout(r,5));
    assert.equal(f.items.length,2);assert.equal(tv.y,9.52);assert.equal(earth.family.coins,coins);
});

test('Отмена и повтор покупки меняют и вещь, и монеты',async()=>{
    const {ctx,f,press,earth}=hall(setup());earth.family.coins=500;
    await ghostOf(ctx,f,'CoffeeTable_01');f.tap(down(2,2),{x:2,y:8,z:2});press('place');
    const left=earth.family.coins;assert.ok(left<500);
    assert.equal(earth.replayBuild().reason,undefined);
    assert.equal(f.items.length,0);assert.equal(earth.family.coins,500);
    earth.replayBuild(true);await new Promise(r=>setTimeout(r,5));
    assert.equal(f.items.length,1);assert.equal(earth.family.coins,left);
});

test('Место заняли — отмена не ставит вещь в другую; пропавшую вещь история пропускает',async()=>{
    const {f,earth,records}=hall(setup([bought('CoffeeTable_01',0,0),bought('GothicBed_01',3,3)]));await f.ready;
    const [table,bed]=f.items;
    f.grab(slant(0,9.5,0));f.dragTo(slant(-3,9.5,-3),null);f.drop();
    Object.assign(bed,{x:0,z:0});
    assert.match(earth.replayBuild().reason,/другая вещь/);assert.equal(table.x,-3);
    records.set(storage,'[]');await f.reload();
    assert.match(earth.replayBuild().reason,/История пуста/);
});

test('Отпустили на занятом месте — вещь стоит там, где помещалась последний раз',async()=>{
    const {f}=hall(setup([bought('CoffeeTable_01',-3,0),bought('GothicBed_01',2,0)]));await f.ready;
    const [table]=f.items;
    f.grab(slant(-3,9.5,0));f.dragTo(slant(0,9.5,0),null);f.dragTo(slant(2,9.5,0),null);
    assert.equal(table.valid,false);f.drop();
    assert.equal(table.x,0);
});

test('Окно ведут по стене: дыра под ним не пропускает палец на улицу',async()=>{
    const walls=[];for(let x=-4;x<=4;x++)walls.push([x,-3,'x']);
    const {ctx,f}=hall(setup(),walls);
    const g=await ghostOf(ctx,f,'win_classic_white');
    for(const x of [-2,-1,0,1,2]){
        f.tap(slant(x,10.4,-3.42),null);
        assert.equal(g.x,x);assert.equal(g.z,-3.5);assert.equal(g.valid,true);
    }
});

test('Поворот считается от того, как вещь стоит: у стены она повернулась сама',async()=>{
    const walls=[];for(let z=-4;z<=4;z++)walls.push([-3,z,'z']);
    const {ctx,f,press}=hall(setup(),walls);
    const g=await ghostOf(ctx,f,'GothicBed_01');
    f.tap(down(-3,0),{x:-3,y:8,z:0});
    const rot=g.rot;assert.ok(Math.abs(rot-Math.PI/2)<1e-6);
    press('rotate');
    assert.ok(Math.abs(g.rot-rot-Math.PI/2)<1e-6,'вещь правда повернулась');
});

test('Новая вещь встаёт рядом с жителем, а не прямо на него',async()=>{
    const {ctx,f}=hall(setup());
    f.setFocus(()=>({x:0,z:0}));
    const g=await ghostOf(ctx,f,'GothicBed_01');
    assert.equal(g.valid,true);
    assert.ok(Math.abs(g.x)>g.size.x/2+.3||Math.abs(g.z)>g.size.z/2+.3,g.x+' '+g.z);
});

test('«Готово» после покупки выходит из стройки: свёрнутый режим выключается после нажатия, а не до него',()=>{
    const menu=fs.readFileSync(path.join(WALK,'build-menu.js'),'utf8');
    assert.match(menu,/\$\('#design'\)\?\.addEventListener\('click',\(\)=>requestAnimationFrame\(\(\)=>\{if\(globalThis\.buildDocked\)setDocked\(false\)/);
});
