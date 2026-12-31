'use strict';
// 31.12.2026: лестницы и перила склеены в 1–2 предмета, балкон и терраса сразу с перилами.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const WALK=path.join(__dirname,'..','walk');
const THREE=require('../walk/three.min.js');
const el=()=>({dataset:{},style:{},children:[],append(...n){this.children.push(...n);},querySelectorAll(){return [];},setAttribute(){},
    querySelector(k){return this[k]??=el();},addEventListener(){},after(){},remove(){},offsetWidth:100,offsetHeight:100,getBoundingClientRect:()=>({width:100,height:100})});
const storage='riverside.walk.furniture.v1';
// Дом 4 × 3 на полу 6,85 посреди ровного двора; items — уже купленные вещи.
async function yard(items=[]){
    const records=new Map([[storage,JSON.stringify(items)]]);
    const ctx=vm.createContext({console,clamp:(x,a,b)=>Math.min(b,Math.max(a,x)),soilHeight:()=>0,
        localStorage:{getItem:k=>records.get(k)??null,setItem:(k,v)=>records.set(k,v)},
        document:{head:el(),body:el(),createElement:el,addEventListener(){},dispatchEvent(){}},
        CustomEvent:class{},innerWidth:390,innerHeight:844,performance,addEventListener(){},setTimeout,
        fetch:async url=>({json:()=>JSON.parse(fs.readFileSync(path.join(WALK,url),'utf8'))})});
    ctx.window=ctx;
    for(const f of ['river','turned-soil','earth','furniture','physics'])vm.runInContext(fs.readFileSync(path.join(WALK,f+'.js'),'utf8'),ctx,{filename:f});
    const earth=ctx.forestEarth({x:-12,z:-12,width:25,depth:25,plants:[],heights:Array.from({length:625},()=>12)});
    for(let x=-6;x<-2;x++)for(let z=-4;z<-1;z++)earth.landscape.set(x+','+z,{x,z,type:'foundation',finish:'stone',deck:6.85,paid:true});
    earth.family.coins=5000;earth.family.logs=50;
    const f=ctx.createFurniture({...THREE,GLTFLoader:class{},TextureLoader:class{load(){return new THREE.Texture();}}},new THREE.Scene(),
        {menu:el(),earth,cottage:{},floorAt:(x,z)=>earth.foundationAt(x,z)?.deck??6.5,message(){},closeCatalog(){}});
    await f.ready;
    const project=async(a,b,kind)=>{
        const key=Math.min(a.x,b.x)+','+Math.min(a.z,b.z),ok=r=>assert.equal(r.reason,undefined);
        ok(earth.buildRoom(a,b,undefined,kind));
        const build=()=>ok(earth.projectAction(key,'build',ctx.buildQuoteKey(earth.estimate(earth.projects.get(key)))));
        build();earth.projectAction(key,'deliver');build();await settle();
    };
    const rails=()=>[...f.items].filter(o=>o.id.startsWith('railing')).map(o=>o.x+','+o.z).sort();
    return {ctx,earth,f,project,rails,records};
}
const settle=()=>new Promise(r=>setTimeout(r,40));

test('Терраса у дома получает перила по бокам, выход во двор открыт. Отмена убирает их',async()=>{
    const {earth,project,rails}=await yard();
    await project({x:-6,z:-1},{x:-3,z:0},'terrace');
    assert.deepEqual(rails(),['-2.5,-1','-2.5,0','-6.5,-1','-6.5,0']);
    assert.equal(earth.replayBuild().reason,undefined);await settle();
    assert.deepEqual(rails(),[]);
    assert.equal(earth.replayBuild(true).reason,undefined);await settle();
    assert.equal(rails().length,4);
});
test('Терраса сносится вместе со своими перилами, бесплатные перила не приносят монет',async()=>{
    const {earth,f,project,rails}=await yard();
    await project({x:1,z:-1},{x:3,z:1},'terrace');
    assert.equal(rails().length,9);
    assert.ok(f.items.every(o=>!o.paid));
    const plan=earth.planRemoveRoom(2,0);
    assert.equal(plan.reason,undefined);
    const coins=earth.family.coins;earth.removeRoom(2,0);await settle();
    assert.deepEqual(rails(),[]);
    const cells=9*Math.floor((3+3)/2)+9;assert.ok(earth.family.coins-coins<=cells,'возврат '+(earth.family.coins-coins));
    assert.equal(earth.replayBuild().reason,undefined);await settle();
    assert.equal(rails().length,9);assert.equal(earth.family.coins,coins);
});
test('Купленные перила при сносе пола продаются за полцены, другая мебель снос не пропускает',async()=>{
    const rail={id:'railing_wood',x:-2.5,z:-3,y:6.85,rot:Math.PI/2};
    const free=await yard([rail]),paid=await yard([{...rail,paid:true}]);
    assert.equal(free.earth.planRemoveRoom(-5,-3).cost-paid.earth.planRemoveRoom(-5,-3).cost,6);
    const busy=await yard([{id:'stair_wood',x:-4,z:-3,y:6.85,rot:0,paid:true}]);
    assert.match(busy.earth.planRemoveRoom(-5,-3).reason,/мебель/);
});
test('Второй кусок террасы убирает бесплатные перила на стыке',async()=>{
    const {project,rails}=await yard();
    await project({x:1,z:-1},{x:2,z:0},'terrace');
    assert.ok(rails().includes('2.5,-1'));
    await project({x:3,z:-1},{x:4,z:0},'terrace');
    assert.ok(!rails().some(k=>k.startsWith('2.5,')),rails().join(' '));
});
test('Балкон: перила по всем краям, кроме дома',async()=>{
    const {f,earth,rails}=await yard();
    const cells=[];for(let x=4;x<6;x++)for(let z=0;z<2;z++){const c={x:x-6,z:z-4,type:'foundation',finish:'stone',deck:6.85,balcony:true};cells.push(c);earth.landscape.set(c.x+','+c.z,c);}
    const hook=earth.buildingChecks.rimRails(cells,6.85,'balcony');hook(true);await settle();
    assert.deepEqual(rails(),['-0.5,-3','-0.5,-4','-1,-2.5','-1,-4.5','-2,-2.5','-2,-4.5']);
    const out=[];f.solids(-3,-6,1,-1,out);assert.equal(out.length,6,'сквозь перила не пройти');
});
test('Лестницы и перила рисуются одним-двумя предметами и не выходят за своё место',async()=>{
    for(const id of ['stair_wood','stair_white','stair_open','railing_wood','railing_white','railing_metal']){
        const {f}=await yard([{id,x:-4.5,z:-3,y:6.85,rot:0,paid:true}]),o=f.items[0];
        let meshes=0;o.obj.traverse(m=>{if(m.isMesh){meshes++;assert.ok(m.geometry.index.count<9000,id+' '+m.geometry.index.count);
            for(const v of m.geometry.attributes.position.array)assert.ok(Number.isFinite(v));}});
        assert.ok(meshes<=2,id+': '+meshes);
        o.obj.updateMatrixWorld(true);
        const b=new THREE.Box3().setFromObject(o.obj);
        assert.ok(Math.abs(b.min.y-6.85)<.001,id+' стоит на полу: '+b.min.y);
        assert.ok(b.max.x-b.min.x<o.size.x+.09&&b.max.z-b.min.z<o.size.z+.09,id);
    }
});
