'use strict';
// 22.12.2026, третья проверка: стройка, перестановка и удаление.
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
    const steps={n:0};
    const records=new Map([[storage,JSON.stringify(items)]]),said=[];let full=false;
    const ctx=vm.createContext({console,clamp:(x,a,b)=>Math.min(b,Math.max(a,x)),soilHeight:()=>0,
        localStorage:{getItem:k=>records.get(k)??null,setItem:(k,v)=>{if(full&&k===storage)throw Error('quota');records.set(k,v);}},
        document:{head:el(),body:el(),createElement:el,addEventListener(){},dispatchEvent(){}},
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
    return {steps,ctx,earth,f,wall,press,buy,said,records,fill(v){full=v;}};
}
const bought=(id,x,z,y=9,rot=0)=>({id,x,z,y,rot,paid:true});
const settle=()=>new Promise(r=>setTimeout(r,30));

test('Сдвиг стены внутрь: кровать остаётся в комнате, «Отменить» ставит её ровно на место',async()=>{
    const {earth,f}=await room(5,5,[bought('GothicBed_01',2,2)]);
    const run=earth.wallRun('x:2,5'),result=earth.moveWall(run,-2);
    assert.equal(result.reason,undefined);
    const bed=f.items[0];
    assert.ok(bed.z-1>-.5&&bed.z+1<2.5,'кровать между стенами, z='+bed.z);
    assert.equal(earth.replayBuild().reason,undefined);
    assert.deepEqual([bed.x,bed.z],[2,2]);
    assert.equal(earth.replayBuild(true).reason,undefined);
    assert.ok(bed.z+1<2.5);
});
test('Кровать не помещается — стена не сдвигается, монеты целы',async()=>{
    const {earth,f}=await room(5,5,[bought('GothicBed_01',2,2)]);
    const plan=earth.moveWall(earth.wallRun('x:2,5'),-4);
    assert.match(plan.reason,/мебель/);assert.equal(earth.family.coins,5000);assert.equal(f.items[0].z,2);assert.ok(earth.walls.has('x:2,5'));
});
test('Покупка мебели не выпадает из истории после сдвига стены',async()=>{
    const {earth,f,buy,press}=await room(5,5);
    await buy('GothicBed_01',2,2);press('place');await settle();
    const paid=5000-earth.family.coins;assert.ok(paid>0);
    earth.moveWall(earth.wallRun('x:2,5'),-2);
    earth.replayBuild();assert.equal(earth.replayBuild().refund,paid);
    assert.equal(f.items.length,0);assert.equal(earth.family.coins,5000);
});
test('Стену нельзя протащить сквозь другую',async()=>{
    const {earth,wall}=await room(6,4);for(let z=0;z<4;z++)wall(3,z,'z');
    assert.match(earth.planMove(earth.wallRun('z:3,1'),5).reason,/мешает другая стена/);
    assert.equal(earth.planMove(earth.wallRun('z:3,1'),1).reason,undefined);
});
test('Картина продаётся вместе со снесённой стеной и возвращается при отмене',async()=>{
    const {earth,f,buy,press}=await room(4,4);
    await buy('fancy_picture_frame_01',2,.1);assert.equal(f.ghost.valid,true);press('place');await settle();
    const item=f.items[0],coins=earth.family.coins;assert.ok(item.mount);
    const {x,z,axis}=earth.walls.get(item.mount);
    const cut=earth.editWalls({x,z,axis,deck:9},axis==='x'?x:z,'removeWall');
    assert.equal(cut.reason,undefined);assert.equal(f.items.length,0);assert.ok(earth.family.coins>coins);
    earth.replayBuild();await settle();
    assert.equal(f.items.length,1);assert.equal(earth.family.coins,coins);assert.equal(f.items[0].x,item.x);
    const gone=earth.removeRoom(2,2);assert.equal(gone.reason,undefined);assert.equal(f.items.length,0);
    earth.replayBuild();await settle();assert.equal(f.items.length,1);assert.equal(earth.family.coins,coins);
});
test('Стена с дверью сносится сразу: дверь продаётся вместе с ней, отмена возвращает обе',async()=>{
    const {ctx,earth,f,buy,press}=await room(4,4);
    await buy('door_oak_panel');assert.equal(f.ghost.valid,true,f.ghost.reason);press('place');await settle();
    const [key]=f.items[0].wall,coins=earth.family.coins,{x,z,axis}=earth.walls.get(key);
    const at=axis==='x'?x:z,plan=earth.editWalls({x,z,axis,deck:9},at,'removeWall','review');
    assert.equal(plan.reason,undefined);assert.deepEqual([...plan.sold],['door_oak_panel']);
    const cut=earth.editWalls({x,z,axis,deck:9},at,'removeWall');
    assert.equal(cut.reason,undefined);assert.equal(f.items.length,0);assert.equal(ctx.wallOpenings.has(key),false);
    assert.equal(earth.family.coins,coins-plan.cost);assert.ok(-plan.cost>=12);
    earth.replayBuild();await settle();
    assert.equal(f.items.length,1);assert.equal(ctx.wallOpenings.has(key),true);assert.equal(earth.family.coins,coins);
    const gone=earth.removeRoom(2,2);assert.equal(gone.reason,undefined);assert.equal(f.items.length,0);assert.equal(earth.walls.size,0);
    earth.replayBuild();await settle();assert.equal(f.items.length,1);assert.equal(earth.walls.size,16);assert.equal(earth.family.coins,coins);
});
test('Вторая картина не встаёт на первую',async()=>{
    const {f,buy,press}=await room(4,4);
    await buy('fancy_picture_frame_01');press('place');await settle();
    await buy('fancy_picture_frame_01');press('place');await settle();
    const [a,b]=f.items;assert.equal(f.items.length,2);
    assert.ok(Math.hypot(a.x-b.x,a.z-b.z)>.5);
    assert.ok(f.items.every(o=>o.x>-.5&&o.x<3.5&&o.z>-.5&&o.z<3.5),'висят внутри дома');
});
test('Кровать не накрывает лампу на полу, но встаёт на коврик; люстра — только в доме',async()=>{
    const {f,buy}=await room(8,5,[bought('desk_lamp_arm_01',1.5,2),bought('hall_doormat',5,2)]);
    assert.equal((await buy('GothicBed_01',1.5,2)).valid,false);
    assert.equal((await buy('GothicBed_01',5,2)).valid,true);
    assert.equal((await buy('Chandelier_01',3,2)).valid,true);
    assert.equal((await buy('Chandelier_01',12,12)).valid,false);f.exit();
});
test('Кровать не висит за краем фундамента',async()=>{
    const {earth,buy,f}=await room(5,5);earth.walls.clear();
    assert.equal((await buy('GothicBed_01',4.25,2)).valid,false);
    assert.equal((await buy('GothicBed_01',2,2)).valid,true);f.exit();
});
test('Память устройства полна: вещь не продаётся, монеты на месте',async()=>{
    const {earth,f,buy,press,fill}=await room(5,5);
    await buy('GothicBed_01',2,2);fill(true);press('place');fill(false);
    assert.equal(f.items.length,0);assert.equal(earth.family.coins,5000);assert.equal(earth.canUndo,false);
});
test('Построить и отменить: опыт «Стройки» даётся один раз',async()=>{
    const {ctx,earth}=await room(4,4);let xp=0;ctx.Skills={bonus:()=>1,addXp:(k,n)=>{xp+=n;}};
    const lay=()=>earth.editWalls({x:0,z:2,axis:'x',deck:9},3,'brickWall');
    assert.equal(lay().reason,undefined);const once=xp;assert.ok(once>0);
    for(let i=0;i<4;i++){earth.replayBuild();assert.equal(lay().reason,undefined);}
    assert.equal(xp,once);
});
test('Обои: второй раз за то же не платим, «Отменить» снимает обои, а не стены',async()=>{
    const {ctx,earth}=await room(3,3);
    ctx.document.querySelector=()=>el();ctx.document.documentElement=el();
    const file=['decor-data','decor-textures','decor-floors'].filter(f=>fs.existsSync(path.join(WALK,f+'.js')));
    ctx.Path2D=class{};
    for(const f of file)vm.runInContext(read(f+'.js'),ctx);
    vm.runInContext(read('decor.js'),ctx);
    vm.runInContext('globalThis.wallIds=Object.keys(decorWalls)',ctx);
    let click;const menu=el();menu.addEventListener=(k,fn)=>{click=fn;};
    const decor=ctx.createDecor(THREE,{earth,cottage:{refreshWalls(){},pickWallRecord:()=>({wall:earth.walls.get('x:1,0')})},menu,closeCatalog(){},message(){}});
    const pick=id=>click({target:{closest:()=>({dataset:{decorWall:id}})},stopPropagation(){}});
    const ray={ray:{origin:{x:1,y:12,z:5}}},cover=()=>earth.walls.get('x:1,0').cover?.['+']?.id;
    pick(ctx.wallIds[0]);decor.tap(ray);
    const spent=5000-earth.family.coins;assert.ok(spent>0);assert.equal(cover(),ctx.wallIds[0]);
    decor.tap(ray);assert.equal(5000-earth.family.coins,spent,'та же стена — бесплатно');
    const back=earth.replayBuild();
    assert.equal(back.refund,spent);assert.equal(cover(),undefined);assert.equal(earth.walls.size,12);assert.equal(earth.family.coins,5000);
    earth.replayBuild(true);assert.equal(cover(),ctx.wallIds[0]);
});
// Склон: ровно до x=0, дальше земля уходит вниз на 0,5 м за метр.
function slope(drop){
    const saved=new Map([['riverside.walk.earth.v1',JSON.stringify({family:{coins:5000,tools:{spade:true}}})]]);
    const ctx=vm.createContext({clamp:(v,a,b)=>Math.min(b,Math.max(a,v)),localStorage:{getItem:k=>saved.get(k)??null,setItem:(k,v)=>saved.set(k,v)}});
    for(const f of ['river','turned-soil','earth'])vm.runInContext(read(f+'.js'),ctx,{filename:f});
    return ctx.forestEarth({x:-12,z:-12,width:25,depth:25,plants:[],heights:Array.from({length:625},(_,i)=>14-drop*Math.max(0,i%25-12))});
}
test('Балкон встаёт у обычного дома над склоном, а на ровном месте картинка закрыта',()=>{
    for(const [drop,can] of [[.5,true],[0,false]]){
        const e=slope(drop);assert.equal(e.balconyFits(),false,'без дома балкона нет');
        assert.equal(e.buildRoom({x:-4,z:-2},{x:0,z:2},undefined,'foundation').reason,undefined);
        assert.equal(e.balconyFits(),can,'уклон '+drop);
        const plan=e.planRoom({x:1,z:-1},{x:2,z:0},{foundation:'foundation',floor:'laminate-3',wall:'whiteWall',kind:'balcony'},'foundation');
        assert.equal(!plan.reason,can,plan.reason);
        if(can){assert.equal(plan.deck,e.foundationAt(0,0).deck);assert.equal(plan.parts.length,1,'землю под балконом не поднимаем');}
    }
});
test('Диван поставили на жителя — он отходит; рядом с жителем — стоит на месте',async()=>{
    const {f,buy,press,steps}=await room(6,6);
    f.setFocus(()=>({x:1,z:1}));
    await buy('GothicBed_01',4,4);press('place');await settle();assert.equal(steps.n,0);
    await buy('GothicBed_01',1,1.5);f.setFocus(()=>({x:1,z:1.5}));press('place');await settle();assert.equal(steps.n,1);
});
test('Парковка ложится по земле, не встаёт на дом и предлагается сразу на улице',async()=>{
    const {earth,f,buy}=await room(3,3,[],(x,z)=>8+.1*x);earth.workable=()=>true;
    f.setFocus(()=>({x:1,z:1}));
    const g=await buy('parking_pad');assert.equal(g.valid,true,'первое место подходит');
    const pad=g.obj.children[0].children[0],at=pad.geometry.attributes.position,root=g.obj.children[0];
    for(let i=0;i<at.count;i++){
        const x=g.x+Math.cos(g.rot)*(root.position.x+at.getX(i))+Math.sin(g.rot)*(root.position.z+at.getZ(i));
        const above=g.y+root.position.y+pad.position.y+at.getY(i)-(8+.1*x);
        assert.ok(above>-.3&&above<.35,'асфальт у земли: '+above);
    }
    const on=await buy('parking_pad',1,1);assert.equal(on.valid,false,'на доме нельзя');
});
