'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {load,WALK}=require('../tools/harness');
const {ctx,world,field}=load();
world.frontier=field;
for(const file of ['turned-soil','earth'])vm.runInContext(fs.readFileSync(path.join(WALK,file+'.js'),'utf8'),ctx);
const lots=ctx.allHomeLots(world),key='riverside.walk.earth.v1';
function setup(coins=300){
    // Копия старого сохранения без разрешений и правок удалённых участков.
    const store=new Map([[key,JSON.stringify({family:{coins,starterBudget:true,buildBudget:true}})]]);
    let notify;
    const taken=new Set();
    const h={room:'test',lots,mine:new Set(['home-1-1']),loaded:true,onChange(f){notify=f;},
        ownerOf(id){return taken.has(id)?{uid:'other'}:null;}};
    function reload(){
        ctx.localStorage={getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v)};
        const earth=ctx.forestEarth(world);earth.bindPlots(h);return earth;
    }
    return {h,earth:reload(),reload,claim(id){taken.add(id);notify();}};
}
function cut(earth,x,z){
    const o={x,z,edge:ctx.surveyHeight(world,x,z)-.24,travel:.12,width:.64,yaw:0,capacity:.25,carry:0};
    return earth.backhoeCut(o).cut;
}
test('Участки — свой, свободный, занятый. Разрешение не меняет права на землю',async()=>{
    const {h,earth,reload,claim}=setup();
    const x=-11,z=61,id='home-2-1';
    assert.equal(earth.offer(-43,72).status,'ok');
    assert.ok(cut(earth,-43,72)>0);
    assert.equal(earth.offer(x,z).status,'permit');
    assert.equal(cut(earth,x,z),0);
    assert.equal(earth.dumpBlade(x,z,.1,1),0);
    assert.equal(earth.bladePass({x,z,yaw:0,width:2,edge:0,capacity:1,carry:0}).cut,0);
    assert.ok(earth.rut(x,z,.02)>0,'Колёса по-прежнему оставляют след');
    assert.ok(await earth.buyPermit(x,z,id));
    assert.equal(await earth.buyPermit(x,z,id),false);
    assert.equal(h.mine.size,1);
    const after=reload();
    assert.equal(after.family.coins,250);
    assert.ok(cut(after,x,z)>0);
    assert.equal(after.offer(-8,89).status,'permit');
    claim(id);
    assert.equal(after.offer(x,z).status,'taken');
    assert.equal(cut(after,x,z),0);
    assert.equal(after.dumpBlade(x,z,.1,1),0);
    assert.equal(after.offer(1200,20).status,'outside');
});
test('Без списания при нехватке денег, ошибке записи и смене владельца до покупки',async()=>{
    const {earth,claim,h,reload}=setup(49),buy=()=>earth.buyPermit(-11,61,'home-2-1');
    assert.equal(await buy(),false);assert.equal(earth.family.coins,49);
    earth.family.coins=120;ctx.localStorage.setItem=()=>{throw Error('quota');};
    assert.equal(await buy(),false);assert.equal(earth.family.coins,120);
    assert.equal(earth.offer(-11,61).status,'permit');
    const live=reload();live.family.coins=120;
    h.server=true;h.load=async()=>claim('home-2-1');
    assert.equal(await live.buyPermit(-11,61,'home-2-1'),false);
    assert.equal(live.family.coins,120);
});
test('За пределами долины ковш меняет высоту в чанке, и грунт переживает загрузку',async()=>{
    const {earth,reload}=setup();
    const {id,pad:{x,z}}=lots.find(l=>l.id==='d3-0-0');
    const y=field.height(x,z);
    assert.equal(cut(earth,x,z),0);
    assert.ok(await earth.buyPermit(x,z,id));
    const volume=cut(earth,x,z);assert.ok(volume>0);
    earth.bladeCommit(true);
    assert.ok(field.ruts.changed.length);
    const dug=field.height(x,z);assert.ok(dug<y);
    const after=reload();
    assert.ok(Math.abs(dug-field.height(x,z))<1e-6);
    assert.ok(Math.abs(after.dumpBlade(x,z,volume,.64)-volume)<1e-6);
    assert.ok(field.height(x,z)>dug);
    assert.equal(after.offer(x+31,z).status,'permit');
});

test('Разрешение доступно во всех 44 жилых участках, в том числе без переезда',()=>{
    const {h,earth}=setup();h.mine.clear();
    assert.equal(lots.length,44);
    for(const l of lots){
        let found=false;
        for(let x=l.x0+2;x<l.x1-1&&!found;x+=2)
            for(let z=l.z0+2;z<l.z1-1&&!found;z+=2)
                found=earth.offer(x,z).status==='permit';
        assert.ok(found,l.place+' · '+l.name);
    }
});
