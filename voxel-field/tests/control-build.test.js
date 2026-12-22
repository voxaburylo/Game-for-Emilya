'use strict';
// 22.12.2026, управление стройкой: стены прилипают к фундаменту, лестница влезает в маленькую комнату,
// «почему нельзя» показано картинкой, стену ведут за то место, где её взяли.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const WALK=path.join(__dirname,'..','walk');
const THREE=require('../walk/three.min.js');
const read=f=>fs.readFileSync(path.join(WALK,f),'utf8');
const el=()=>({dataset:{},style:{},children:[],append(...n){this.children.push(...n);},querySelectorAll(){return [];},
    querySelector(k){return this[k]??=el();},addEventListener(){},after(){},remove(){},offsetWidth:100,offsetHeight:100,
    getBoundingClientRect:()=>({width:100,height:100})});
const storage='riverside.walk.furniture.v1';
class BoxLoader{async loadAsync(){return {scene:new THREE.Mesh(new THREE.BoxGeometry(.5,.5,.5).translate(0,.25,0),new THREE.MeshBasicMaterial())};}}
function setup(w,d,items=[]){
    const records=new Map([[storage,JSON.stringify(items)]]);
    const ctx=vm.createContext({console,clamp:(x,a,b)=>Math.min(b,Math.max(a,x)),soilHeight:()=>0,
        localStorage:{getItem:k=>records.get(k)??null,setItem:(k,v)=>records.set(k,v)},
        document:{head:el(),body:el(),createElement:el,addEventListener(){},dispatchEvent(){}},
        CustomEvent:class{},innerWidth:390,innerHeight:844,performance,addEventListener(){},
        fetch:async url=>({json:()=>JSON.parse(read(url))})});
    ctx.window=ctx;
    for(const f of ['river','earth','furniture','physics'])vm.runInContext(read(f+'.js'),ctx,{filename:f});
    const earth=ctx.forestEarth({x:-6,z:-6,width:24,depth:24,plants:[],heights:Array.from({length:576},()=>8)});
    const slab=(x,z,deck=9)=>earth.landscape.set(x+','+z,{x,z,type:'foundation',deck});
    for(let x=0;x<w;x++)for(let z=0;z<d;z++)slab(x,z);
    const wall=(x,z,axis)=>earth.walls.set(axis+':'+x+','+z,{x,z,axis,material:'white-brick',deck:9});
    const enclose=()=>{for(let x=0;x<w;x++){wall(x,0,'x');wall(x,d,'x');}for(let z=0;z<d;z++){wall(0,z,'z');wall(w,z,'z');}};
    const f=ctx.createFurniture({...THREE,GLTFLoader:BoxLoader,TextureLoader:class{load(){return new THREE.Texture();}}},new THREE.Scene(),
        {menu:el(),earth,cottage:{},floorAt:(x,z)=>earth.foundationAt(x,z)?.deck??8,message(){},closeCatalog(){}});
    const press=k=>ctx.document.body.children.find(o=>o.id==='furn-bar').onclick({target:{closest:()=>({dataset:{f:k}})}});
    return {ctx,earth,f,slab,enclose,records,press};
}
const down=(x,z)=>new THREE.Raycaster(new THREE.Vector3(x,30,z),new THREE.Vector3(0,-1,0));
const plain=o=>JSON.parse(JSON.stringify(o));

test('Касание фундамента берёт всю площадку, протяжка мимо края — только то, что на фундаменте',()=>{
    const {earth}=setup(5,4);
    assert.deepEqual(plain(earth.snapRoom({x:2,z:2},{x:2,z:2})),{a:{x:0,z:0},b:{x:4,z:3}});
    // начали на траве за углом и вели справа налево: углы остаются на своих сторонах
    assert.deepEqual(plain(earth.snapRoom({x:7,z:-2},{x:1,z:2})),{a:{x:4,z:0},b:{x:1,z:2}});
    assert.deepEqual(plain(earth.snapRoom({x:9,z:9},{x:12,z:12})),{a:{x:9,z:9},b:{x:12,z:12}},'фундамента нет — рамка как есть');
});
test('Площадка буквой «Г» и две высоты: берётся ровный прямоугольник одной высоты',()=>{
    const {earth,slab}=setup(4,2);slab(0,2);slab(0,3);
    const {a,b}=earth.snapRoom({x:3,z:1},{x:3,z:1});
    assert.deepEqual(plain({a,b}),{a:{x:0,z:0},b:{x:3,z:1}});
    for(let x=5;x<8;x++)slab(x,0,11.6);
    const two=plain(earth.snapRoom({x:0,z:0},{x:6,z:1}));
    assert.deepEqual(two,{a:{x:0,z:0},b:{x:3,z:1}},'второй этаж рядом не попадает в рамку');
});
test('Лестница влезает в комнату 3 × 3 и 2 × 3, сохраняется короткой, а в 2 × 2 просит комнату больше',async()=>{
    for(const [w,d] of [[3,3],[2,3],[3,2]]){
        const {ctx,f,enclose,records,press}=setup(w,d);enclose();
        await f.ready;ctx.furnitureShop.pick('stair_wood');
        for(let i=0;i<50&&!f.ghost?.obj;i++)await new Promise(r=>setTimeout(r,5));
        const g=f.ghost;f.tap(down(1,1),{x:1,y:9,z:1});
        assert.equal(g.valid,true,w+'×'+d);assert.equal(g.run,2.8);
        press('place');
        const saved=JSON.parse(records.get(storage));assert.equal(saved[0].run,2.8);
        const again=setup(w,d,saved);again.enclose();await again.f.ready;
        assert.equal(again.f.items[0].run,2.8,'после перезахода не вылезает за стену');
        // подъём: каждая ступень держит ногу на своей высоте, от пола до 2,6 м
        const o=again.f.items[0],body=again.ctx.createBodyPhysics({floor:(x,z)=>again.earth.foundationAt(x,z)?.deck??8,steps:again.f.steps});
        for(let k=0;k<13;k++){
            const along=-1.4+2.8/13*(k+.5);
            const y=body.support(o.x+Math.sin(o.rot)*along,o.z+Math.cos(o.rot)*along);
            assert.ok(Math.abs(y-(9+.2*(k+1)))<1e-6,'ступень '+k);
        }
    }
    const {ctx,f,enclose}=setup(2,2);enclose();await f.ready;ctx.furnitureShop.pick('stair_wood');
    for(let i=0;i<50&&!f.ghost?.obj;i++)await new Promise(r=>setTimeout(r,5));
    f.tap(down(.5,.5),{x:.5,y:9,z:.5});
    assert.equal(f.ghost.valid,false);assert.match(f.ghost.reason,/хотя бы 2 × 3/);
    assert.deepEqual(plain(f.ghost.room),{w:2,d:2});
});
test('В обычной комнате лестница остаётся пологой, 3,2 м',async()=>{
    const {ctx,f,enclose}=setup(5,5);enclose();await f.ready;ctx.furnitureShop.pick('stair_wood');
    for(let i=0;i<50&&!f.ghost?.obj;i++)await new Promise(r=>setTimeout(r,5));
    f.tap(down(2,2),{x:2,y:9,z:2});
    assert.equal(f.ghost.valid,true);assert.ok(Math.abs(f.ghost.run-3.2)<1e-9);
});
test('Что мешает сносу, видно картинкой: диван или дверь с перечёркнутым кружком',()=>{
    const ctx=vm.createContext({document:{currentScript:{src:'http://x/walk/plot-badge.js'}},URL});
    vm.runInContext(read('plot-badge.js'),ctx);
    assert.match(ctx.plotBadge.view({bad:true,reason:'Сначала убери мебель из этой комнаты.'}).html,/Sofa_01[\s\S]*pb-no/);
    assert.match(ctx.plotBadge.view({bad:true,reason:'Сначала убери двери и окна этой комнаты.'}).html,/door_oak_panel[\s\S]*pb-no/);
});
test('Стена едет от места, где её взяли: палец у дальней стены не сдвигает её сам',()=>{
    const src=read('earth.js');
    const body=/const \{run\}=roomMove,q=p\.grip\|\|p;[\s\S]*?const n=(Math\.round\([^;]+)\;/.exec(src);
    assert.ok(body);
    const n=(p,roomMove)=>{const {run}=roomMove,q=p.grip||p;return eval(body[1]);};
    const run={axis:'z',line:-16};
    assert.equal(Math.abs(n({x:-18.4,z:0,grip:{x:-16.3,z:0}},{run,from:-16.3})),0,'касание стрелки — сдвига нет');
    assert.equal(n({x:-14.2,z:0},{run,from:-16.3}),2);
    assert.equal(n({x:-14.5,z:0},{run,from:undefined}),2,'без стрелки (2D-карта) — как раньше');
});
test('«Прибери меблі» — картинка дивана, а не удочка из-за «риб» внутри слова',()=>{
    const rows=/const PICS=\[([\s\S]*?)\n    \];/.exec(read('../ui/kid-hints.js'));
    assert.ok(rows);
    const pics=eval('['+rows[1]+']'),art=t=>pics.find(([re])=>re.test(t))?.[1];
    assert.equal(art('Спершу прибери меблі з цієї кімнати.'),'furnishings-sofa');
    assert.equal(art('Сначала убери мебель из этой комнаты.'),'furnishings-sofa');
    assert.equal(art('Ой, риба втекла'),'fishing-rod');assert.equal(art('Рибалка'),'fishing-rod');
});
