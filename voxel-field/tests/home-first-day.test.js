'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {WALK}=require('../tools/harness');
const THREE=require('../walk/three.min.js');
const box='riverside.walk.furniture.v1';
const el=()=>({dataset:{},append(){},querySelector:el,addEventListener(){}});
function setup(x=-10,z=-10){
    const records=new Map();
    const ctx=vm.createContext({
        console,clamp:(v,a,b)=>Math.min(b,Math.max(a,v)),ResidentChoice:{selected:'resident',portrait:()=>''},
        localStorage:{getItem:k=>records.get(k)??null,setItem:(k,v)=>records.set(k,v),
            get length(){return records.size;},key:i=>[...records.keys()][i]},
        document:{head:el(),body:el(),createElement:el,addEventListener(){}},
        addEventListener(){},fetch:async url=>({json:()=>JSON.parse(fs.readFileSync(path.join(WALK,url),'utf8'))})
    });
    ctx.window=ctx;
    for(const file of ['river','home-save','turned-soil','earth','furniture'])
        vm.runInContext(fs.readFileSync(path.join(WALK,file+'.js'),'utf8'),ctx,{filename:file});
    const world={x,z,width:22,depth:22,plants:[[6,6,'forest_birch']],heights:Array(484).fill(15)};
    const reload=()=>ctx.forestEarth(world);
    return {ctx,records,e:reload(),reload,world};
}

const a={x:-2,z:-2},b={x:2,z:2};
const cells=Array.from({length:25},(_,i)=>({x:i%5-2,z:Math.floor(i/5)-2}));
test('Смета 5×5 учитывает скидку. Кисть ограничена участком. Снос, отмена и загрузка не меняют цену',()=>{
    const {ctx,e,reload}=setup();
    ctx.landOwns=(x,z)=>x<=3;
    assert.equal(e.levelStroke([{x:0,z:0},{x:6,z:0}],2,8.1),'level');
    assert.ok(e.gradeOffset(1,0)>0);
    assert.equal(e.gradeOffset(4,0),0);
    ctx.Skills={bonus:()=>.8,addXp(){}};
    const preview=e.decorate(cells,'foundation',true);
    assert.equal(preview.cost,60);
    assert.equal(e.landscape.size,0);
    assert.equal(e.family.coins,300);
    assert.equal(e.decorate(cells,'foundation').cost,preview.cost);
    assert.ok(cells.every(({x,z})=>e.foundationAt(x,z).deck===preview.deck));
    const room=e.planRoom(b,a);
    assert.equal(e.buildRoom(b,a).cost,room.cost);
    const balance=300-preview.cost-room.cost;
    assert.equal(e.family.coins,balance);
    assert.equal(e.walls.size,20);
    assert.equal(e.closedRooms().length,1);
    const quote=e.planRemoveRoom(0,0);
    assert.equal(e.removeRoom(0,0).cost,quote.cost);
    assert.equal(e.family.coins,balance-quote.cost);
    assert.equal(e.landscape.size,0);
    assert.equal(e.replayBuild().tool,'removeRoom');
    assert.equal(e.replayBuild(true).tool,'removeRoom');
    assert.equal(e.replayBuild().tool,'removeRoom');
    const loaded=reload();
    assert.equal(loaded.family.coins,balance);
    assert.equal(loaded.walls.size,20);
    assert.ok(cells.every(({x,z})=>loaded.foundationAt(x,z)?.floor==='laminate-3'));
});

test('Глубокая кровать у стены движется с ней. Ошибка записи мебели отменяет перенос целиком',async()=>{
    const {ctx,e,records,reload}=setup();
    assert.equal(e.decorate(cells,'foundation').count,25);
    assert.equal(e.buildRoom(a,b).count,45);
    const deck=e.foundationAt(0,0).deck,z=-2.5+.09+1.05;
    records.set(box,JSON.stringify([{id:'GothicBed_01',x:0,y:deck,z,rot:0,paid:true}]));
    const three={...THREE,GLTFLoader:class{
        async loadAsync(){return {scene:new THREE.Mesh(new THREE.BoxGeometry(1.5,1,2.1))};}
    }};
    const f=ctx.createFurniture(three,new THREE.Scene(),{menu:el(),earth:e,cottage:{},floorAt:()=>deck});
    await f.ready;
    assert.equal(f.items.length,1);
    const run=e.wallRun('x:0,-2'),coins=e.family.coins;
    const write=ctx.localStorage.setItem;
    ctx.console={warn(){}};
    ctx.localStorage.setItem=(k,v)=>{if(k===box)throw Error('storage full');write(k,v);};
    assert.match(e.moveWall(run,1).reason,/сохранить/);
    assert.equal(e.family.coins,coins);
    assert.ok(e.walls.has('x:0,-2'));
    assert.equal(f.items[0].z,z);
    ctx.localStorage.setItem=write;
    const quote=e.planMove(run,1);
    assert.equal(e.moveWall(run,1).cost,quote.cost);
    assert.equal(f.items[0].z,z+1);
    assert.equal(JSON.parse(records.get(box))[0].z,z+1);
    assert.equal(e.replayBuild().tool,'moveWall');
    assert.equal(f.items[0].obj.position.z,z);
    assert.equal(e.family.coins,coins);
    assert.equal(e.replayBuild(true).tool,'moveWall');
    assert.equal(reload().family.coins,coins-quote.cost);
    assert.equal(JSON.parse(records.get(box))[0].z,z+1);
});

test('Собственная дорожка у стартовой точки переживает вход и синхронизацию',()=>{
    const {e,reload}=setup(-20,25);
    const path=[{x:-7,z:35},{x:-8,z:35}];
    assert.equal(e.decorate(path,'boardPath').count,2);
    assert.equal(e.dropStarterGarden(),0);
    assert.equal(reload().landscapeAt(-8,35).material,'boardPath');
});

test('Первый день без пополнений. Сбор, улов и брёвна переживают загрузку и продаются один раз',()=>{
    const {e,reload,ctx}=setup();
    assert.equal(e.family.coins,300);
    assert.equal(e.buyTool('spade'),true);
    assert.equal(e.buyTool('spade'),false);
    assert.ok(e.scoop(0,0,{x:1,z:0})>0);
    e.deposit();
    assert.ok(e.openHole(0,0));
    assert.ok(e.sowSeed(0,0,'lettuce'));
    e.closeHole();
    e.bedAt(0,0).planted-=26000;
    assert.ok(e.harvest(0,0));
    assert.ok(e.buyTool('rod'));
    assert.ok(e.recordCatch('perch'));
    assert.ok(e.buyTool('axe'));
    assert.ok(e.fellTree(6,6,'forest_birch'));
    assert.equal(e.quantity('log'),0);
    assert.equal(e.collectLogs(6,6),false);
    e.settleLogs(1);
    assert.ok(e.pileAt(6,6));
    const next=reload();
    assert.equal(next.family.coins,300-12-4-16-18);
    assert.ok(next.collectLogs(6,6));
    assert.equal(next.collectLogs(6,6),false);
    assert.equal(next.quantity('log'),3);
    for(const id of ['lettuce','perch','log']){
        const count=next.quantity(id),coins=next.family.coins;
        assert.ok(count>0);
        for(let i=0;i<count;i++)assert.ok(next.useFood(id,'sell','resident'));
        assert.equal(next.useFood(id,'sell','resident'),false);
        assert.equal(next.family.coins,coins+count*ctx.salePrice(id));
    }
    const saved=reload();
    assert.equal(saved.family.coins,next.family.coins);
    assert.equal(saved.piles.size,0);
    for(const tool of ['axe','rod','spade'])assert.equal(saved.quantity(tool),1);
});

test('Покупка отдельно от использования, отмена выделения бесплатна, из рюкзака можно заработать на лопату',()=>{
    const {e,ctx,world}=setup();
    const element=()=>({
        dataset:{},hidden:true,children:[],style:{setProperty(){}},
        focus(){},setAttribute(){},append(...items){this.children.push(...items);},
        replaceChildren(...items){this.children=items;},
        querySelector:()=>null,querySelectorAll:()=>[]
    });
    const nodes=new Map();
    const find=id=>{
        if(!nodes.has(id))nodes.set(id,element());
        return nodes.get(id);
    };
    const menu=find('landscape-menu'),page=find('tools'),spade=find('spade'),label=element();
    page.dataset.page='tools';
    spade.dataset.handTool='spade';
    menu.querySelectorAll=q=>q==='[data-page]'?[page]:[];
    page.querySelectorAll=q=>q==='[data-hand-tool]'?[spade]:[];
    spade.querySelector=()=>label;
    ctx.CustomEvent=class{};
    ctx.gardenSoundEnabled=false;
    Object.assign(ctx.document,{createElement:element,getElementById:find,dispatchEvent(){},querySelector:s=>find(s.slice(1))});
    vm.runInContext(fs.readFileSync(path.join(WALK,'life-hud.js'),'utf8'),ctx);
    const overlay={previewWall(){},begin(){},drag(){},cancel(){},previewFoundation(){}};
    const garden=ctx.gardenWork(world,e,{},()=>a,()=>{},()=>{},overlay);
    const click=button=>menu.onclick({target:{closest:()=>button}});
    ctx.lifeHud(e,garden,()=>{});
    click({dataset:{tool:'foundation'}});
    garden.begin(a);garden.drag(b);
    assert.equal(garden.cells().length,25);
    garden.cancel();
    assert.equal(e.family.coins,300);
    assert.equal(e.landscape.size,0);
    // Simulate an empty wallet after construction. No free tool or top-up.
    assert.ok(e.pay(300));
    garden.showPage('tools');click(spade);
    assert.match(find('tool-shop-note').textContent,/чернику/);
    assert.equal(e.quantity('spade'),0);
    e.gather('bilberry',3);
    find('hero-toggle').onclick();
    find('produce').children[0].onclick();
    find('produce').children[0].children[0].onclick();
    for(let i=0;i<3;i++)find('food-actions').children.find(b=>b.textContent.startsWith('Продать')).onclick();
    assert.equal(e.quantity('bilberry'),0);
    assert.equal(e.family.coins,15);
    find('pantry-close').onclick();
    garden.showPage('tools');
    assert.match(label.textContent,/Купить/);
    click(spade);
    assert.equal(e.family.coins,3);
    assert.equal(e.quantity('spade'),1);
    assert.equal(menu.hidden,false);
    assert.equal(garden.digging,false);
    assert.match(label.textContent,/Вскопать/);
    click(spade);
    assert.equal(e.family.coins,3);
    assert.equal(menu.hidden,true);
    assert.equal(garden.digging,true);
});
