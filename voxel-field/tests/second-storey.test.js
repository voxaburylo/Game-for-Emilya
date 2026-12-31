'use strict';
// 31.12.2026: «Второй этаж» — высокая комната рядом с домом, сразу с лестницей.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const WALK=path.join(__dirname,'..','walk');
const THREE=require('../walk/three.min.js');
const el=()=>({dataset:{},style:{},children:[],append(...n){this.children.push(...n);},querySelectorAll(){return [];},setAttribute(){},
    querySelector(k){return this[k]??=el();},addEventListener(){},after(){},remove(){},offsetWidth:100,offsetHeight:100,getBoundingClientRect:()=>({width:100,height:100})});
const storage='riverside.walk.furniture.v1',settle=()=>new Promise(r=>setTimeout(r,40));
// Комната w × d с углом (-6,-4) на ровном дворе.
async function house({w=5,d=5,items=[]}={}){
    const records=new Map([[storage,JSON.stringify(items)]]);
    const ctx=vm.createContext({console,clamp:(x,a,b)=>Math.min(b,Math.max(a,x)),soilHeight:()=>0,
        localStorage:{getItem:k=>records.get(k)??null,setItem:(k,v)=>records.set(k,v)},
        document:{head:el(),body:el(),createElement:el,addEventListener(){},dispatchEvent(){}},
        CustomEvent:class{},innerWidth:390,innerHeight:844,performance,addEventListener(){},setTimeout,
        fetch:async url=>({json:()=>JSON.parse(fs.readFileSync(path.join(WALK,url),'utf8'))})});
    ctx.window=ctx;
    for(const f of ['river','turned-soil','earth','furniture','physics'])vm.runInContext(fs.readFileSync(path.join(WALK,f+'.js'),'utf8'),ctx,{filename:f});
    const earth=ctx.forestEarth({x:-12,z:-12,width:25,depth:25,plants:[],heights:Array.from({length:625},()=>12)});
    earth.family.coins=5000;
    const a={x:-6,z:-4},b={x:a.x+w-1,z:a.z+d-1},ok=r=>assert.equal(r.reason,undefined);
    ok(earth.buildRoom(a,b,undefined,'foundation'));ok(earth.buildRoom(a,b));
    const f=ctx.createFurniture({...THREE,GLTFLoader:class{},TextureLoader:class{load(){return new THREE.Texture();}}},new THREE.Scene(),
        {menu:el(),earth,cottage:{},floorAt:(x,z)=>earth.foundationAt(x,z)?.deck??6.5,message(){},closeCatalog(){}});
    await f.ready;await settle();
    const state=()=>JSON.stringify([[...earth.landscape].sort(),[...earth.walls].sort(),[...f.items].map(o=>o.id+o.x+','+o.z).sort()]);
    return {ctx,earth,f,state,deck:earth.foundationAt(-6,-4).deck,stairs:()=>[...f.items].filter(o=>o.id.startsWith('stair'))};
}

test('Второй этаж встаёт с той стороны, где палец, и лестница ведёт ровно на него',async()=>{
    for(const [px,pz,dx,dz] of [[-4,5,0,1],[3,-2,1,0],[-4,-6,0,-1]]){
        const {earth,deck,stairs,f}=await house();
        const r=earth.buildUpstairs(px,pz);assert.equal(r.reason,undefined,px+','+pz);await settle();
        const [s]=stairs();assert.equal(stairs().length,1);assert.equal(s.y,deck);assert.ok(s.paid);
        const head=earth.foundationAt(s.x+dx*(s.run/2+.4),s.z+dz*(s.run/2+.4));
        assert.ok(Math.abs(head.deck-deck-2.6)<.01,'наверху пол');
        assert.ok(Math.abs(s.rise-2.6)<.01);
        const foot=earth.foundationAt(s.x-dx*(s.run/2+.4),s.z-dz*(s.run/2+.4));assert.equal(foot.deck,deck,'внизу есть куда встать');
        // вокруг верхней комнаты стены, открыт только проём лестницы
        const cells=[...earth.landscape.values()].filter(c=>c.deck>deck+1),has=new Set(cells.map(c=>c.x+','+c.z));let gaps=0;
        for(const c of cells)for(const [k,i,j] of [['x:'+c.x+','+c.z,c.x,c.z-1],['x:'+c.x+','+(c.z+1),c.x,c.z+1],['z:'+c.x+','+c.z,c.x-1,c.z],['z:'+(c.x+1)+','+c.z,c.x+1,c.z]])
            if(!has.has(i+','+j)&&!earth.walls.has(k))gaps++;
        assert.equal(gaps,1);assert.equal(cells.length,20);
        // Третьего этажа не бывает: следующий встаёт снова у нижней комнаты.
        const next=earth.planUpstairs(px+dx*4,pz+dz*4);
        if(!next.reason)assert.ok(Math.abs(next.base-deck)<.01);
        void f;
    }
});
test('«Отменить» и «Повторить» возвращают дом, лестницу и монеты',async()=>{
    const {earth,state}=await house(),before=state(),coins=earth.family.coins;
    const r=earth.buildUpstairs(-4,5);await settle();const after=state();
    assert.equal(coins-earth.family.coins,r.cost);
    assert.equal(earth.replayBuild().reason,undefined);await settle();
    assert.equal(state(),before);assert.equal(earth.family.coins,coins);
    assert.equal(earth.replayBuild(true).reason,undefined);await settle();
    assert.equal(state(),after);
});
test('Снос второго этажа убирает лестницу и возвращает нижней комнате стену, но не приносит выгоды',async()=>{
    const {earth,state,stairs}=await house(),walls=earth.walls.size,coins=earth.family.coins;
    earth.buildUpstairs(-4,5);await settle();const built=state();
    assert.match(earth.planRemoveRoom(-6,-4).reason,/второй этаж/,'нижнюю комнату раньше верхней не снести');
    const r=earth.removeRoom(-4,3);assert.equal(r.reason,undefined);await settle();
    assert.equal(stairs().length,0);assert.equal(earth.walls.size,walls);
    const deck=earth.foundationAt(-6,-4).deck;assert.ok([...earth.walls.values()].every(w=>w.deck===deck));
    assert.ok(earth.family.coins<coins);
    earth.replayBuild();await settle();assert.equal(state(),built);
});
test('Маленькая комната, дверь, вещь у стены и пустой двор',async()=>{
    const small=await house({w:3,d:3});assert.match(small.earth.planUpstairs(-5,-3).reason,/4 × 4/);
    // дверь на ближней стене: этаж встаёт с другой стороны
    const {earth,ctx}=await house();
    for(let x=-6;x<-1;x++)ctx.wallOpenings.set('x:'+x+',1',{bottom:0,top:2});
    const plan=earth.planUpstairs(-4,3);assert.equal(plan.reason,undefined);assert.ok(plan.z0<1,'не через дверь');
    // земля ещё не застроена
    for(const k of [...earth.landscape.keys()])earth.landscape.delete(k);
    assert.match(earth.planUpstairs(0,0).reason,/^Сначала построй/);
});
test('Лестница в четыре клетки короче, и к ней можно подойти',async()=>{
    const {earth,stairs}=await house({w:4,d:4});
    assert.equal(earth.buildUpstairs(-4,4).reason,undefined);await settle();
    const [s]=stairs();assert.ok(s.steep&&s.run<=2.8);
});
test('Пока наверху стоит вещь, этаж не отменить',async()=>{
    const {earth}=await house();earth.buildUpstairs(-4,5);await settle();
    earth.buildingChecks.onCells=()=>true;
    assert.match(earth.replayBuild().reason,/прибери/);
});
