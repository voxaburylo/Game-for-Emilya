'use strict';
// 31.12.2026: старые ошибки, которые оставались после больших проверок.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const WALK=path.join(__dirname,'..','walk');
const THREE=require('../walk/three.min.js');
const read=f=>fs.readFileSync(path.join(WALK,f),'utf8');
const pen=()=>new Proxy({},{get:(t,k)=>k in t?t[k]:()=>pen(),set:(t,k,v)=>(t[k]=v,true)});
const el=()=>({getContext:pen,toDataURL:()=>'',dataset:{},style:{},children:[],append(...n){this.children.push(...n);},querySelectorAll(){return [];},setAttribute(){},
    querySelector(k){return this[k]??=el();},addEventListener(){},after(){},remove(){},offsetWidth:100,offsetHeight:100,
    getBoundingClientRect:()=>({width:100,height:100})});
const storage='riverside.walk.furniture.v1';
const sizes={GothicBed_01:[1.4,1.2,2],wall_clock:[.4,.4,.05],fancy_picture_frame_01:[.6,.6,.015],hall_doormat:[.8,.02,.5],desk_lamp_arm_01:[.3,.5,.3],Chandelier_01:[.7,.7,.7]};
class BoxLoader{async loadAsync(url){const [w,h,d]=sizes[url.split('/')[1]]||[.5,.5,.5];
    return {scene:new THREE.Mesh(new THREE.BoxGeometry(w,h,d).translate(0,h/2,0),new THREE.MeshBasicMaterial())};}}
// Комната w × d на полу высотой 9, трава на 8.
async function room(w,d,items=[],land=()=>8){
    const steps={n:0},heard=[];
    const records=new Map([[storage,JSON.stringify(items)]]),said=[];let full=false;
    const ctx=vm.createContext({console,clamp:(x,a,b)=>Math.min(b,Math.max(a,x)),soilHeight:()=>0,
        localStorage:{getItem:k=>records.get(k)??null,setItem:(k,v)=>{if(full&&k===storage)throw Error('quota');records.set(k,v);}},
        document:{head:el(),body:el(),createElement:el,addEventListener(k,fn){if(k==='ui-mode')heard.push(fn);},dispatchEvent(){}},
        CustomEvent:class{},innerWidth:390,innerHeight:844,performance,addEventListener(){},setTimeout,
        fetch:async url=>({json:()=>JSON.parse(read(url))})});
    ctx.window=ctx;
    for(const f of ['river','earth','furniture','physics'])vm.runInContext(read(f+'.js'),ctx,{filename:f});
    const earth=ctx.forestEarth({x:-6,z:-6,width:24,depth:24,plants:[],heights:Array.from({length:576},()=>8)});
    for(let x=0;x<w;x++)for(let z=0;z<d;z++)earth.landscape.set(x+','+z,{x,z,type:'foundation',finish:'stone',deck:9,paid:true});
    const wall=(x,z,axis)=>earth.walls.set(axis+':'+x+','+z,{x,z,axis,material:'white-brick',deck:9,paid:true});
    for(let x=0;x<w;x++){wall(x,0,'x');wall(x,d,'x');}for(let z=0;z<d;z++){wall(0,z,'z');wall(w,z,'z');}
    earth.family.coins=5000;
    const f=ctx.createFurniture({...THREE,GLTFLoader:BoxLoader,TextureLoader:class{load(){return new THREE.Texture();}}},new THREE.Scene(),
        {menu:el(),earth,cottage:{},floorAt:(x,z)=>earth.foundationAt(x,z)?.deck??land(x,z),message:t=>said.push(t),stepAside(){steps.n++;},closeCatalog(){}});
    await f.ready;
    const press=k=>ctx.document.body.children.find(o=>o.id==='furn-bar').onclick({target:{closest:()=>({dataset:{f:k}})}});
    const buy=async(id,x,z)=>{ctx.furnitureShop.pick(id);for(let i=0;i<60&&!f.ghost?.obj;i++)await new Promise(r=>setTimeout(r,4));
        if(x!==undefined)f.tap(new THREE.Raycaster(new THREE.Vector3(x,30,z),new THREE.Vector3(0,-1,0)),new THREE.Vector3(x,9,z));return f.ghost;};
    return {opened:detail=>heard.forEach(fn=>fn({detail})),steps,ctx,earth,f,wall,press,buy,said,records,fill(v){full=v;}};
}
const bought=(id,x,z,y=9,rot=0)=>({id,x,z,y,rot,paid:true});
const settle=()=>new Promise(r=>setTimeout(r,30));


const CitySkyline=require('../walk/skyline.js');
test('Город издали: пока фото стен не скачалось, дом одноцветный, а не чёрный',()=>{
    globalThis.document={createElement:()=>({getContext:pen})};
    const photo=new THREE.Texture(),roofs={flat:new THREE.Texture(),tile:new THREE.Texture()};
    const city=CitySkyline.create(THREE,[{x:0,y:0,z:0,w:10,d:8,h:9}],()=>({key:'a',map:photo,color:0xffffff,size:2}),roofs);
    delete globalThis.document;
    const wall=city.children[0];
    for(const o of city.children)assert.ok(o.material.map.version>0,'карта без картинки рисуется чёрной');
    wall.onBeforeRender();assert.notEqual(wall.material.map,photo);
    photo.needsUpdate=true;wall.onBeforeRender();
    assert.equal(wall.material.map,photo,'фото пришло — стена с ним');
});
const picture=(x,z=.1,id='fancy_picture_frame_01')=>({id,x,z,y:10.2,rot:0,paid:true});
test('Широкая картина держится за оба метра стены: трактор их не ломает, снос продаёт её',async()=>{
    const {earth,f}=await room(5,5,[picture(1.45,-.4)]);
    const o=f.items[0];
    assert.equal(o.mount,'x:1,0');
    assert.ok(f.onWallKey('x:1,0')&&f.onWallKey('x:2,0'));
    assert.ok(!f.onWallKey('x:0,0')&&!f.onWallKey('x:3,0'));
    assert.deepEqual([...earth.buildingChecks.hungOn(['x:2,0']).ids],['fancy_picture_frame_01']);
    assert.equal(earth.buildingChecks.hungOn(['x:3,0']),null);
});
test('Старая картина без стены не висит в воздухе. Стена вернулась — картина на месте',async()=>{
    const {earth,f}=await room(5,5,[picture(1,-.4)]);
    const o=f.items[0],w=earth.walls.get('x:1,0');
    f.update(.1);assert.equal(o.obj.visible,true);
    earth.walls.delete('x:1,0');earth.touch();f.update(.1);
    assert.equal(o.obj.visible,false);assert.equal(f.items.length,1,'сразу не удаляем: стена могла не успеть загрузиться');
    earth.walls.set('x:1,0',w);earth.touch();f.update(.1);
    assert.equal(o.obj.visible,true);assert.equal(o.mount,'x:1,0');
});
test('Открыли стройку: за картину без стены вернулись монеты, остальные целы',async()=>{
    const {ctx,earth,f,opened}=await room(5,5,[picture(1,-.4),picture(3,-.4)]);
    earth.walls.delete('x:1,0');earth.touch();
    const coins=earth.family.coins;opened('catalog');
    assert.equal(f.items.map(o=>o.x).join(),'3');
    assert.equal(earth.family.coins-coins,Math.floor(ctx.furnitureShop.priceOf('fancy_picture_frame_01')/2));
    opened('catalog');assert.equal(f.items.length,1);
});
test('Старый балкон один раз получает бесплатные перила, убранные второй раз не возвращаются',async()=>{
    const {earth,f}=await room(3,3);
    for(const x of [3,4])for(const z of [0,1])earth.landscape.set(x+','+z,{x,z,type:'foundation',finish:'stone',deck:9,balcony:true,floor:'wood'});
    earth.touch();const coins=earth.family.coins;
    for(let i=0;i<60;i++)f.update(.1);await settle();
    const rails=()=>f.items.filter(o=>o.id.startsWith('railing')).length;
    assert.equal(rails(),6);assert.equal(earth.family.coins,coins);assert.ok(f.items.every(o=>!o.paid));
    assert.ok([...earth.landscape.values()].filter(c=>c.balcony).every(c=>c.railed));
    for(const o of [...f.items])f.items.splice(f.items.indexOf(o),1);
    earth.landscape.set('9,9',{x:9,z:9,type:'path'});earth.touch();
    for(let i=0;i<60;i++)f.update(.1);await settle();
    assert.equal(rails(),0);
});
test('У края долины строится до последнего полуметра, огород держится в 3 м',async()=>{
    const {ctx}=await room(2,2);
    const earth=ctx.forestEarth({x:-6,z:-6,width:24,depth:24,plants:[],heights:Array.from({length:576},()=>14)});
    const ask=(x,z)=>earth.planRoom({x,z},{x:x+1,z:z+1},{foundation:'foundation',wall:'whiteWall',floor:'laminate-3'},'foundation').reason;
    assert.equal(ask(-6,10),undefined);assert.equal(ask(8,-6),undefined);assert.equal(ask(15,10),undefined);assert.equal(ask(9,15),undefined);
    assert.ok(ask(-7,10));assert.ok(ask(16,16));
    assert.equal(earth.workable(-6,10),false);assert.equal(earth.workable(-3,10),true);
});
test('Дверь после перезахода: пока фото дерева не пришло, она светлая, а не чёрная',async()=>{
    const code=fs.readFileSync(path.join(__dirname,'../walk/furniture.js'),'utf8'),done=[];
    const from=code.indexOf('const texLoader='),to=code.indexOf('const paint=');
    const Three={...THREE,TextureLoader:class{manager={};load(url,ready){done.push(ready);return new THREE.Texture();}}};
    const m=new Function('THREE',code.slice(from,to)+';return wood;')(Three)('oak_veneer_01');
    assert.ok(m.emissive.r>.1);
    done.forEach(f=>f());await new Promise(setImmediate);
    assert.equal(m.emissive.r,0);
});
