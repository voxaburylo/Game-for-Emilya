'use strict';
// Двор у дома (yard-ground.js, 31.12.2026): вещи не висят над склоном, трава не растёт сквозь
// столы, фонарик ночью светит, в ящике для цветов не пусто.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const WALK=path.join(__dirname,'..','walk');
const THREE=require('../walk/three.min.js');
const Yard=require('../walk/yard-ground.js');
const el=()=>({dataset:{},style:{},children:[],append(...n){this.children.push(...n);},querySelectorAll(){return [];},querySelector(k){return this[k]??=el();},
    addEventListener(){},removeEventListener(){},after(){},remove(){},offsetWidth:100,offsetHeight:100,getBoundingClientRect:()=>({width:100,height:100})});
const storage='riverside.walk.furniture.v1';
const sizes={small_wooden_table_01:[1.04,.61,.5],painted_wooden_bench:[1.2,.8,.45],Television_01:[.5,.4,.3],planter_box_01:[.91,.42,.41],CoffeeTable_01:[1,.5,.6]};
class Loader{async loadAsync(url){
    const [w,h,d]=sizes[url.split('/')[1]]||[.3,.5,.3];
    return {scene:new THREE.Mesh(new THREE.BoxGeometry(w,h,d).translate(0,h/2,0),new THREE.MeshStandardMaterial())};
}}
function setup(items,ground){
    const records=new Map([[storage,JSON.stringify(items)]]);
    const ctx=vm.createContext({console,clamp:(x,a,b)=>Math.min(b,Math.max(a,x)),soilHeight:()=>0,YardGround:Yard,
        localStorage:{getItem:k=>records.get(k)??null,setItem:(k,v)=>records.set(k,v)},
        document:{head:el(),body:el(),createElement:el,addEventListener(){},dispatchEvent(){}},
        CustomEvent:class{},innerWidth:390,innerHeight:844,performance,addEventListener(){},
        fetch:async url=>({json:()=>JSON.parse(fs.readFileSync(path.join(WALK,url),'utf8'))})});
    ctx.window=ctx;
    for(const file of ['river','earth','furniture'])vm.runInContext(fs.readFileSync(path.join(WALK,file+'.js'),'utf8'),ctx,{filename:file});
    const earth=ctx.forestEarth({x:-12,z:-12,width:26,depth:26,plants:[],heights:Array.from({length:676},()=>8)});
    for(const [x,z] of [[0,0],[1,0],[0,1],[1,1]])earth.landscape.set(x+','+z,{x,z,type:'foundation',deck:9,floor:'oak'});
    const three={...THREE,GLTFLoader:Loader,TextureLoader:class{load(){return new THREE.Texture();}}};
    const f=ctx.createFurniture(three,new THREE.Scene(),{menu:el(),earth,cottage:{},floorAt:(x,z)=>earth.foundationAt(x,z)?.deck??ground(x,z),message(){},closeCatalog(){}});
    return {f,earth,records};
}
const slope=(x,z)=>8+.16*x-.08*z;
const legs=(o,ground)=>[[1,1],[1,-1],[-1,1],[-1,-1]].map(([a,b])=>{
    o.obj.updateMatrixWorld(true);
    const p=new THREE.Vector3(a*(o.size.x/2-.05),0,b*(o.size.z/2-.05)).applyMatrix4(o.obj.matrixWorld);
    return p.y-ground(p.x,p.z);
});

test('На склоне ни одна ножка не висит, запись о вещи не меняется',async()=>{
    for(const rot of [0,.8,2.4]){
        const saved=[{id:'painted_wooden_bench',x:-5,z:4,y:slope(-5,4),rot}],{f,records}=setup(saved,slope);
        await f.ready;
        const [bench]=f.items,gaps=legs(bench,slope);
        assert.ok(Math.max(...gaps)<.012,'висит: '+gaps);
        assert.ok(Math.min(...gaps)>-.16,'утонула: '+gaps);
        assert.equal(bench.y,saved[0].y);
        assert.equal(JSON.parse(records.get(storage))[0].y,saved[0].y);
        const up=new THREE.Vector3(0,1,0).applyQuaternion(bench.obj.quaternion);
        assert.ok(up.y>Math.cos(7.1*Math.PI/180),'не заваливается');
        // «Лицо» вещи смотрит туда же, куда и раньше
        const front=new THREE.Vector3(0,0,1).applyQuaternion(bench.obj.quaternion);
        assert.ok(Math.abs(Math.atan2(front.x,front.z)-rot)<.02);
    }
});
test('На полу дома вещь стоит ровно, как раньше',async()=>{
    const {f}=setup([{id:'CoffeeTable_01',x:.5,z:.5,y:9,rot:.5}],slope);await f.ready;
    const [o]=f.items;assert.equal(o.obj.position.y,9);assert.ok(Math.abs(o.obj.rotation.x)+Math.abs(o.obj.rotation.z)<1e-9);
    assert.equal(o.obj.userData.yard,null);
});
test('Телевизор на столе во дворе лежит на столешнице, а не над ней',async()=>{
    // Сохранён раньше стола: порядок загрузки не важен.
    const y=slope(-5,4),{f}=setup([{id:'Television_01',x:-4.75,z:4,y:y+.61,rot:0},{id:'small_wooden_table_01',x:-5,z:4,y,rot:0}],slope);await f.ready;
    const table=f.items.find(o=>o.id==='small_wooden_table_01'),tv=f.items.find(o=>o.id==='Television_01');
    table.obj.updateMatrixWorld(true);
    const p=table.obj.worldToLocal(tv.obj.position.clone());
    assert.ok(Math.abs(p.y-.61)<.01,'над столешницей '+(p.y-.61));
});
test('Под вещью двора травы нет, рядом — обычная; изменение отдаётся один раз',async()=>{
    Yard.setGrass([]);
    const {f}=setup([{id:'small_wooden_table_01',x:-5,z:4,y:slope(-5,4),rot:0},{id:'CoffeeTable_01',x:.5,z:.5,y:9,rot:0}],slope);await f.ready;
    assert.equal(Yard.cover(-5,4),0);assert.equal(Yard.cover(-5.45,4.2),0);
    const edge=Yard.cover(-5,4.45);assert.ok(edge>0&&edge<1);
    assert.equal(Yard.cover(-5,5),1);assert.equal(Yard.cover(.5,.5),1,'вещи в доме траву не трогают');
    const box=f.takeYardChange();assert.ok(box.x0<-5.4&&box.x1>-4.6);assert.equal(f.takeYardChange(),null);
    assert.equal(Yard.setGrass([{x:-5,z:4,rot:0,size:{x:1.04,z:.5}}]),null,'то же самое — трава не перестраивается');
    assert.ok(Yard.setGrass([]));assert.equal(Yard.cover(-5,4),1);
});
test('Фонарик светит во дворе и на террасе, но не сквозь стены дома',()=>{
    const cells=new Set(['0,0','1,0']),walls=new Map();
    const earth={walls,foundationAt:(x,z)=>cells.has(Math.round(x)+','+Math.round(z))?{deck:9}:null};
    assert.ok(Yard.openAir(earth,5,5));assert.ok(Yard.openAir(earth,0,0));
    for(const k of ['x:0,0','x:1,0','x:0,1','x:1,1','z:0,0','z:2,0'])walls.set(k,{});
    assert.equal(Yard.openAir(earth,0,0),false);
    walls.delete('z:2,0');assert.ok(Yard.openAir(earth,0,0));
    const obj=new THREE.Group();obj.position.set(5,8,5);
    const [lamp,...rest]=Yard.lights([{id:'wooden_lantern_01',x:5,z:5,obj},{id:'CoffeeTable_01',x:6,z:5,obj}],earth,()=>8);
    assert.equal(rest.length,0);assert.ok(lamp.small&&Math.abs(lamp.head.y-.2)<1e-6);
});
test('В ящике для цветов земля, а размер вещи для расстановки прежний',async()=>{
    const {f}=setup([{id:'planter_box_01',x:-5,z:4,y:slope(-5,4),rot:0}],slope);await f.ready;
    const [box]=f.items;assert.ok(box.obj.getObjectByName('planter-soil'));
    assert.ok(Math.abs(box.size.y-.42)<1e-6);
});
test('Модуль подключён до мебели',()=>{
    const html=fs.readFileSync(path.join(WALK,'index.html'),'utf8');
    assert.ok(html.indexOf('yard-ground.js')>0&&html.indexOf('yard-ground.js')<html.indexOf('"furniture.js'));
});
