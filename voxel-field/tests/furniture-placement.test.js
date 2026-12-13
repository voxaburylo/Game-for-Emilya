'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {WALK}=require('../tools/harness');
const THREE=require('../walk/three.min.js');
const tick=()=>new Promise(r=>setImmediate(r));

async function setup(coins=300){
    const records=new Map(),nodes=new Map();
    const el=()=>({dataset:{},append(){},after(){},addEventListener(){},setAttribute(){},
        classList:{toggle(){}},querySelectorAll:()=>[],querySelector(key){
            if(!nodes.has(key))nodes.set(key,el());
            return nodes.get(key);
        }});
    const body=el();let bar;
    body.append=node=>{if(node.id==='furn-bar')bar=node;};
    const ctx=vm.createContext({
        console,CustomEvent:class{},addEventListener(){},
        document:{body,head:el(),createElement:el,addEventListener(){},dispatchEvent(){}},
        localStorage:{getItem:k=>records.get(k)??null,setItem:(k,v)=>records.set(k,v)},
        fetch:async url=>({json:()=>JSON.parse(fs.readFileSync(path.join(WALK,url),'utf8'))})
    });
    ctx.window=ctx;
    for(const file of ['home-save','earth','furniture'])
        vm.runInContext(fs.readFileSync(path.join(WALK,file+'.js'),'utf8'),ctx,{filename:file});
    const earth={walls:new Map(),family:{coins},pay(n){if(n>this.family.coins)return false;this.family.coins-=n;return true;}};
    const three={...THREE,GLTFLoader:class{
        async loadAsync(){return {scene:new THREE.Mesh(new THREE.BoxGeometry(1.5,1,2.1))};}
    }};
    const f=ctx.createFurniture(three,new THREE.Scene(),{earth,menu:el(),cottage:{},floorAt:()=>5,closeCatalog(){},message(){}});
    await f.ready;
    const click=k=>bar.onclick({target:{closest:()=>({dataset:{f:k}})}});
    const pick=()=>ctx.furnitureShop.pick('GothicBed_01');
    return {pick,f,click,earth,records,place:bar.querySelector('[data-f=place]')};
}

test('Кровать появляется у камеры, перемещение при загрузке не теряется, отмена бесплатна',async()=>{
    const {pick,f,click,earth,place}=await setup();
    f.setFocus(()=>({x:12,z:-18}));
    pick();await tick();
    assert.deepEqual([f.placing.x,f.placing.z],[12,-18]);
    click('close');pick();
    f.aim({x:3,z:4});await tick();
    assert.deepEqual([f.placing.x,f.placing.z],[3,4]);
    assert.equal(place.disabled,false);
    click('rotate');assert.equal(f.placing.rot,Math.PI/2);
    click('close');assert.equal(earth.family.coins,300);assert.equal(f.items.length,0);
});

test('Боковая стена учитывает глубину кровати. Повторная установка не списывает монеты',async()=>{
    const {pick,f,click,earth,records,place}=await setup();
    earth.walls.set('z:1,2',{axis:'z',x:1,z:2,deck:5});
    pick();await tick();f.aim({x:.7,z:2});
    assert.equal(place.disabled,false);
    assert.ok(Math.abs(f.placing.x-(.5+.08+1.05+.01))<1e-6);
    click('rotate');
    assert.equal(place.disabled,false);
    assert.ok(f.placing.x>=.5+.08+.75);
    click('place');
    assert.equal(earth.family.coins,160);
    assert.equal(JSON.parse(records.get(f.storage)).length,1);
    f.select(f.items[0]);click('move');await tick();
    f.aim({x:8,z:4});click('place');
    assert.equal(earth.family.coins,160);
    assert.equal(JSON.parse(records.get(f.storage))[0].x,8);
    pick();await tick();f.aim({x:8,z:4});
    assert.equal(place.disabled,true);click('place');
    assert.equal(f.items.length,1);assert.equal(earth.family.coins,160);
});

test('Продажа требует подтверждения. Отмена сохраняет предмет, возврат начисляется один раз',async()=>{
    const {pick,f,earth,click,records}=await setup();
    pick();await tick();click('place');
    const bed=f.items[0];
    f.select(bed);click('remove');
    assert.equal(earth.family.coins,160);
    assert.equal(f.items[0],bed);
    click('close');click('confirm');
    assert.equal(f.items[0],bed);
    assert.equal(JSON.parse(records.get(f.storage)).length,1);
    click('remove');click('confirm');click('confirm');
    assert.equal(f.items.length,0);
    assert.equal(JSON.parse(records.get(f.storage)).length,0);
    assert.equal(earth.family.coins,230);
});

test('Если возврат не сохранился, кровать остаётся в комнате',async()=>{
    const {pick,f,earth,click,records}=await setup();
    pick();await tick();click('place');
    const bed=f.items[0];
    f.select(bed);click('remove');
    earth.pay=()=>false;
    click('confirm');
    assert.equal(earth.family.coins,160);
    assert.equal(f.items[0],bed);
    assert.equal(JSON.parse(records.get(f.storage))[0].id,bed.id);
});
