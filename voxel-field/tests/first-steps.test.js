'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const run=(ctx,file)=>vm.runInContext(fs.readFileSync(path.join(__dirname,'../walk',file),'utf8'),ctx,{filename:file});
function profile(){
    const saved=new Map(),session=new Map();
    const storage=m=>({getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,String(v)),removeItem:k=>m.delete(k)});
    function el(tag){
        return {tag,children:[],append(...a){this.children.push(...a);},classList:{add(){}},
            setAttribute(){},addEventListener(k,f){const prev=this[k];this[k]=e=>{prev?.(e);f(e);};},showModal(){},close(){},remove(){}};
    }
    const ctx=vm.createContext({URL,localStorage:storage(saved),sessionStorage:storage(session),
        window:el(),document:{currentScript:{src:'https://game.invalid/walk/residents.js'},body:el(),head:el(),
            querySelector:()=>null,getElementById:()=>null,createElement:el},
        setTimeout(){},setInterval(){},clamp:(x,a,b)=>Math.min(b,Math.max(a,x))});
    return {ctx,saved,session};
}

test('Портрет дає ім’я без клавіатури, введений нік зберігається при зміні героя',async()=>{
    for(const typed of [false,true]){
        const {ctx,saved}=profile();ctx.ukTr=n=>n==='Марк'?'Марко':n;run(ctx,'residents.js');
        const chosen=ctx.ResidentChoice.choose(),form=ctx.document.body.children[0].children[0];
        const nick=form.children.find(b=>b.className==='nick-field').children[0];
        assert.ok(!nick.required);
        if(typed){nick.value='  Сонце ';nick.oninput();}
        form.elements={resident:{value:'mark'}};
        form.children.find(b=>b.tag==='fieldset').change({target:form.elements.resident});
        form.onsubmit({preventDefault(){}});
        assert.equal(await chosen,'mark');
        assert.equal(saved.get('riverside.nick'),typed?'Сонце':'Марко');
        assert.ok(ctx.ResidentChoice.remembered());
    }
});

function game(){
    const env=profile(),{ctx}=env;
    for(const name of ['river','turned-soil','earth','kid-guide'])run(ctx,name+'.js');
    const earth=ctx.walkEarth=ctx.forestEarth({x:-8,z:-8,width:17,depth:17,plants:[],heights:Array(289).fill(12)});
    const shop=ctx.furnitureShop={priceOf:id=>({door_oak_panel:25,old_bed_frame:120,SchoolChair_01:15})[id]};
    ctx.Homestead={loaded:true,mine:new Set(['a'])};
    return {...env,earth,shop,goal:()=>ctx.firstHomeGoal(earth,shop)};
}
test('Перша кімната з дверима та ліжком лишає гроші на інструменти після нагороди за дах',()=>{
    const {ctx,earth,shop,goal}=game();
    ctx.kidGuide.claimed('a');assert.equal(ctx.kidGuide.goal,'roomFoundation');
    const a={x:0,z:0},b={x:2,z:2};
    assert.equal(goal(),'roomFoundation');
    assert.ok(earth.buildRoom(a,b,undefined,'foundation').count);
    assert.equal(goal(),'room');assert.equal(ctx.kidGuide.goal,'room');
    assert.ok(earth.buildRoom(a,b).count);assert.equal(goal(),'door_oak_panel');
    assert.ok(earth.payBuild(shop.priceOf(goal())));shop.hasDoor=true;
    earth.family.coins+=20; // Перша нагорода «Свій дім» за дах у quests.js.
    assert.equal(goal(),'old_bed_frame');assert.ok(earth.payBuild(shop.priceOf(goal())));
    shop.furnished=true;assert.equal(goal(),'done');assert.ok(earth.family.coins>=30);
});
test('Після скасування повертається попередня підказка, при нестачі грошей є доступний стілець',()=>{
    const {earth,shop,goal}=game(),a={x:0,z:0},b={x:2,z:2};
    earth.buildRoom(a,b,undefined,'foundation');earth.buildRoom(a,b);
    earth.replayBuild();assert.equal(goal(),'room');
    earth.replayBuild();assert.equal(goal(),'roomFoundation');
    earth.replayBuild(true);earth.replayBuild(true);shop.hasDoor=true;
    earth.family.coins=45;assert.equal(goal(),'SchoolChair_01');
    earth.family.coins=30;assert.equal(goal(),undefined);
});
test('Підказки не змінюють збереження і не переходять на іншу ділянку чи інший профіль',()=>{
    const {ctx,earth,saved,session}=game();
    earth.family.xp=65;earth.save();saved.set('riverside.walk.quests.v1','{"story":{"step":5}}');
    const before=[...saved];
    ctx.kidGuide.claimed('a');assert.equal(session.size,0);assert.deepEqual([...saved],before);
    earth.family.xp=0;ctx.kidGuide.claimed('a');assert.equal(ctx.kidGuide.goal,'roomFoundation');
    ctx.Homestead.visiting=true;assert.equal(ctx.kidGuide.goal,null);ctx.Homestead.visiting=false;
    ctx.Homestead.mine=new Set(['b']);assert.equal(ctx.kidGuide.goal,null);
    ctx.Homestead.mine=new Set(['a']);ctx.Account={id:'other'};assert.equal(ctx.kidGuide.goal,null);
    assert.deepEqual([...saved],before);
});

test('Після перезавантаження маршрут триває до закінчення десяти хвилин',()=>{
    const {ctx,earth,session}=game();
    let now=1000;
    ctx.Date={now:()=>now};
    ctx.kidGuide.claimed('a');
    earth.buildRoom({x:0,z:0},{x:2,z:2},undefined,'foundation');
    now+=599999;
    run(ctx,'kid-guide.js');
    assert.equal(ctx.kidGuide.goal,'room');
    now++;
    assert.equal(ctx.kidGuide.goal,null);
    assert.ok(session.size<=1);
});
