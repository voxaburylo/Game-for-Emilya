'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {load,WALK}=require('../tools/harness');
const {ctx,world}=load();
// Здесь проверяется засыпка, а не лимит грядок (economy-balance.test.js): места хватает.
ctx.GameBalance={beds:{start:1000,perLot:0}};
for(const f of ['turned-soil.js','earth.js'])
    vm.runInContext(fs.readFileSync(path.join(WALK,f),'utf8'),ctx,{filename:f});
const storage='riverside.walk.earth.v1';

function game(old={}){
    const store=new Map([[storage,JSON.stringify(old)]]);
    let writes=0,fail=false;
    ctx.localStorage={
        getItem:k=>store.get(k)??null,
        setItem(k,v){if(fail)throw Error('full');writes++;store.set(k,v);}
    };
    const reload=()=>ctx.forestEarth(world);
    const earth=reload();earth.family.tools.spade=true;
    return {earth,reload,read:()=>store.get(storage),set fail(f){fail=f;},get writes(){return writes;}};
}
function dig(e,x,z,pile={x:-15,z:29}){
    assert.ok(e.scoop(x,z,pile)>0);
    e.deposit();e.settleTurn(1);
    return e.bedAt(x,z);
}
function sample(e,x,z){
    return Math.fround(e.offset(x,z));
}

test('Общий край учитывает только оставшуюся грядку, дубли не считаются дважды, бросок возвращается после загрузки',()=>{
    const g=game(),a=dig(g.earth,-18,30);
    const edge=sample(g.earth,-17.5,30);
    dig(g.earth,-17,30);
    const e=g.reload(),b=e.bedAt(-17,30);
    assert.ok(e.openHole(-17,30));assert.ok(e.sowSeed(-17,30,'tomato'));e.closeHole();
    assert.ok(e.water(-17,30));
    const old=JSON.stringify(b),writes=g.writes;
    assert.equal(e.fillBeds([a,{x:-18,z:30},{x:-18,z:29}]),1);
    assert.equal(g.writes,writes+1);
    assert.equal(JSON.stringify(b),old);
    assert.ok(Math.abs(sample(e,-17.5,30)-edge)<1e-6);
    assert.ok(Math.abs(sample(e,-15,29)-.04)<1e-6);
    const last=g.reload();
    assert.equal(JSON.stringify(last.bedAt(-17,30)),old);
    assert.equal(last.fillBeds([b]),1);
    assert.equal(last.changed.size,0);
    assert.equal(g.reload().changed.size,0);
});

test('Засыпка 3×3 одним сохранением восстанавливает рельеф, сохраняет след техники и не прячет чужую землю',()=>{
    const g=game(),e=g.earth,q=[];
    const index=(x,z)=>2*((z-world.z+.5)*e.cols+x-world.x+.5);
    const prior=index(-17,30);
    e.delta[prior]=.024;e.changed.add(prior);
    for(let z=29;z<=31;z++)for(let x=-18;x<=-16;x++)q.push(dig(e,x,z,{x:-14,z:29}));
    const soil=index(-14,29);
    e.grades[soil]=.18;e.graded.add(soil);
    const n=g.writes;
    assert.equal(e.fillBeds(q),9);assert.equal(g.writes,n+1);
    assert.equal(e.fillBeds(q),0);assert.equal(g.writes,n+1);
    assert.equal(e.changed.size,1);
    assert.ok(Math.abs(e.delta[prior]-.024)<1e-6);
    assert.equal(e.delta[soil],0);
    const again=g.reload();
    assert.ok(Math.abs(again.grades[soil]-.18)<1e-6);
    assert.ok(Math.abs(again.delta[prior]-.024)<1e-6);
    assert.equal(again.beds.size,0);
});

test('Нет места для записи — копка не начисляет опыт, засыпка откатывается целиком',()=>{
    const g=game(),e=g.earth;
    const a=dig(e,-18,30);dig(e,-17,30);
    const f=JSON.stringify(e.family),heights=[...e.changed].map(k=>[k,e.delta[k]]);
    const before=[...e.beds.values()],r=e.terrainRevision;
    g.fail=true;
    assert.equal(e.scoop(-16,30,{x:-15,z:29}),0);
    assert.equal(e.fillBeds([a]),0);
    assert.equal(e.terrainRevision,r);
    assert.equal(JSON.stringify(e.family),f);
    assert.deepEqual([...e.beds.values()],before);
    assert.deepEqual([...e.changed].map(k=>[k,e.delta[k]]),heights);
    g.fail=false;
    assert.equal(e.fillBeds([a]),1);
    assert.equal(g.reload().beds.size,1);
});

test('Лунку и летящую землю нельзя засыпать. После перезагрузки незаконченный бросок учитывается ровно один раз',()=>{
    const g=game(),e=g.earth;
    assert.ok(e.scoop(-17,30,{x:-15,z:29})>0);e.settleTurn(1);
    const b=e.bedAt(-17,30);
    assert.equal(e.fillBeds([b]),0);
    const again=g.reload();
    assert.ok(Math.abs(sample(again,-15,29)-.04)<1e-6);
    assert.ok(again.openHole(-17,30));assert.equal(again.fillBeds([b]),0);again.closeHole();
    assert.equal(again.fillBeds([b]),1);
    assert.equal(again.changed.size,0);
});

test('Старое сохранение без привязки грунта читается после битых записей и сохраняет соседнюю грядку',()=>{
    const a={x:-17,z:30},b={x:-18,z:30,crop:'tomato',planted:10000};
    const {earth:e,reload}=game({cells:[null],beds:[a,null,b]});
    assert.equal(e.beds.size,2);
    assert.equal(e.fillBeds([null,{x:-18.2,z:30},a]),1);
    assert.equal(reload().bedAt(-18,30).crop,'tomato');
});

test('Если запись броска прервана, повтор не создаёт вторую кучу и не теряет грядку',()=>{
    const g=game(),e=g.earth;
    assert.ok(e.scoop(-17,30,{x:-15,z:29})>0);e.settleTurn(1);
    const saved=g.read(),r=e.terrainRevision;
    g.fail=true;
    assert.equal(e.deposit(),false);
    assert.equal(e.terrainRevision,r);
    assert.equal(g.read(),saved);
    assert.equal(sample(e,-15,29),0);
    g.fail=false;
    assert.equal(e.deposit(),true);
    assert.ok(Math.abs(sample(e,-15,29)-.04)<1e-6);
    assert.equal(e.deposit(),false);
    const copy=g.reload();
    assert.ok(Math.abs(sample(copy,-15,29)-.04)<1e-6);
    assert.equal(copy.fillBeds([{x:-17,z:30}]),1);
    assert.equal(copy.changed.size,0);
});

test('Одинаковое место выброса на склоне не оставляет микроскопических насыпей после засыпки',()=>{
    const g=game(),e=g.earth,q=[];
    for(let z=29;z<=31;z++)for(let x=-18;x<=-16;x++)q.push(dig(e,x,z,{x:-14,z:31}));
    const restored=g.reload(),n=g.writes;
    assert.equal(restored.fillBeds(q),9);
    assert.equal(g.writes,n+1);
    assert.equal(restored.changed.size,0);
    assert.equal(g.reload().changed.size,0);
});

test('При смещении сетки мира грядка и осыпавшаяся земля остаются привязаны к координатам',()=>{
    const g=game(),a=dig(g.earth,-18,30);
    const data=JSON.parse(g.read());
    const [left,top,stride]=data.grid;
    // Represent the same points in a district extending two metres west and one north.
    data.grid=[left-2,top-1,stride+4];
    for(const pairs of [data.cells,data.beds[0].spade||[]])for(const p of pairs){
        const k=p[0];p[0]=(Math.floor(k/stride)+2)*(stride+4)+k%stride+4;
    }
    const e=game(data).earth;
    assert.ok(Math.abs(sample(e,-15,29)-.04)<1e-6);
    assert.equal(e.fillBeds([a]),1);
    assert.equal(e.changed.size,0);
});

for(const order of ['новая первая','обе сразу','старая первая'])test('Смешанное сохранение — общая кромка, '+order,()=>{
    const a={x:-18,z:30},b={x:-17,z:30};
    const control=game().earth;
    dig(control,b.x,b.z);
    const edge=2*((30-world.z+.5)*control.cols-17.5-world.x+.5);
    const modern=control.delta[edge],old=.018;
    assert.ok(modern>0);
    const g=game({beds:[a],cells:[[edge,old]]});
    dig(g.earth,b.x,b.z);
    let e=g.reload();
    assert.ok(Math.abs(e.delta[edge]-(old+modern))<1e-6);
    const batches=order==='обе сразу'?[[a,b]]:order==='старая первая'?[[a],[b]]:[[b],[a]];
    for(const batch of batches){
        const writes=g.writes;
        assert.equal(e.fillBeds(batch),batch.length);
        assert.equal(g.writes,writes+1);
        e=g.reload();
        const expected=e.bedAt(a.x,a.z)?old:e.bedAt(b.x,b.z)?modern:0;
        assert.ok(Math.abs(e.delta[edge]-expected)<1e-6,'кромка '+e.delta[edge]+' вместо '+expected);
    }
    assert.equal(e.changed.size,0);
    assert.equal(e.beds.size,0);
});

test('Общий угол двух старых и двух новых грядок сохраняет обе известные доли',()=>{
    const a={x:-18,z:30},b={x:-17,z:30},cols=2*(world.width-1)+1;
    const corner=2*((30.5-world.z+.5)*cols-17.5-world.x+.5);
    const g=game({beds:[a,b],cells:[[corner,.011]]});
    const c=dig(g.earth,-18,31),d=dig(g.earth,-17,31);
    const share=[...c.spade,...d.spade].reduce((n,[k,v])=>k===corner?n+v:n,0)/1e6;
    assert.ok(share);
    assert.equal(g.earth.fillBeds([a]),1);
    const e=g.reload();
    assert.ok(Math.abs(e.delta[corner]-(.011+share))<1e-6);
    assert.equal(e.fillBeds([b]),1);
    const next=g.reload();
    assert.ok(Math.abs(next.delta[corner]-share)<1e-6);
    assert.equal(next.fillBeds([c,d]),2);
    assert.equal(g.reload().changed.size,0);
});
