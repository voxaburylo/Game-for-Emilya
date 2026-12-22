'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const T=require('../walk/three.min.js');
const {load,WALK}=require('../tools/harness');
const {ctx,plan:P}=load();
for(const name of ['city-details','city-homes','property','property-sites','world-map','collision']){
    const file=path.join(WALK,name+'.js');
    if(fs.existsSync(file))vm.runInContext(fs.readFileSync(file,'utf8'),ctx);
}
const rules=vm.runInContext('PropertyBook',ctx);
const homes=rules.keys.filter(k=>rules.catalog[k].model||rules.catalog[k].addressId);

test('Крыши магазинов и служб обычные для украинского городка: плоские с парапетом или скатные, собраны в один буфер',()=>{
    for(const mobile of [false,true]){
        const kit=ctx.createCityDetails(T,{mobile,sky:null,shared:new Set()});
        const tops=new Set();
        for(const o of P.layout.items.filter(i=>i.t==='building'&&!['house','fire','school'].includes(i.s))){
            const batch=kit.batch(),group=new T.Group();
            kit.skyline(o,batch);
            const roof=batch.finish(group).geometry;
            roof.computeBoundingBox();
            assert.equal(group.children.length,1);
            for(const attr of Object.values(roof.attributes))assert.ok(attr.array.every(Number.isFinite));
            assert.ok(roof.boundingBox.min.y>2.5,o.s);
            // Без башен и куполов: не выше четырёх метров над стеной, но парапет или конёк виден.
            assert.ok(roof.boundingBox.max.y>o.h+.7,o.s);
            assert.ok(roof.boundingBox.max.y<o.h+4.2,o.s);
            assert.ok(roof.index.count/3<5000,o.s);
            tops.add(Math.round(roof.boundingBox.max.y));
        }
        assert.ok(tops.size>=5);
    }
});
test('Все здания имеют назначение на карте. Переоборудование в редакторе сохраняет имя и меняет назначение',()=>{
    const places=ctx.worldMapData({plan:P}).places.filter(p=>p.kind==='building');
    assert.equal(places.length,P.buildings.length);
    for(const p of places)assert.ok(p.address?.icon&&p.address.kind&&p.name,p.id);
    const vets=places.filter(p=>p.address.vet);
    assert.equal(vets.length,2);
    assert.ok(vets.every(p=>p.address.kind==='help'));
    assert.equal(places.filter(p=>p.address.home).length,7);
    const custom=P.address({t:'model',m:'flowers',use:'cafe',name:'Зоря'});
    assert.equal(custom.kind,'trade');assert.equal(custom.title,'Зоря');assert.ok(!custom.vet);
});
test('Семь квартир имеют отдельные входы, кухню и санузел. Двери свободны после ремонта',()=>{
    assert.equal(homes.length,7);
    const ids=new Set();
    for(const id of homes){
        const spec=rules.catalog[id],o=ctx.apartmentItem(spec,P),door=ctx.propertyEntrance(spec,{},P);
        ids.add(o.id);
        for(const repair of [0,1,2]){
            const plan=ctx.apartmentPlan(P,o,repair),c=ctx.createCollision();
            c.add((x,z,a,b,out)=>out.push(...plan.obstacles));
            assert.ok(c.free(door.x,door.z),id);
            for(let z=0;z<plan.Z+1.8;z+=.1){
                const p=plan.point(0,z);assert.ok(c.free(p.x,p.z),id+' door '+z);
            }
            for(const key of ['bath_basin','shower_cabin','bath_toilet','kitchen_sink','fridge_retro','GothicBed_01'])
                assert.ok(plan.things.some(t=>t.id===key),id+' '+key);
            for(const t of plan.things){
                assert.ok(!c.free(t.obstacle.x,t.obstacle.z));
                const [x,z]=plan.local(t.obstacle.x,t.obstacle.z);
                assert.ok(Math.abs(x-t.x)+Math.abs(z-t.z)<1e-6);
            }
            const bath=plan.point(plan.bx-.1,plan.bz+1.23);
            assert.ok(c.free(bath.x,bath.z),id+' bathroom');
        }
    }
    assert.equal(ids.size,7);
});
test('Старая квартира, новая студия и договор аренды независимо переживают загрузку',()=>{
    const family={coins:1800},earth={family,pay(n){family.coins-=n;return true;}};
    const open=()=>rules.create(earth,()=>123456789);
    const before=open();
    assert.ok(before.act('flat','buy').ok);
    const old=JSON.stringify(family.properties);
    family.properties=rules.restore(JSON.parse(old));
    assert.ok(open().read('flat'));
    assert.ok(open().act('studio2','buy').ok);
    assert.ok(open().act('studio2','rent',true).ok);
    const amount=family.coins;
    family.properties=rules.restore(JSON.parse(JSON.stringify(family.properties)));
    assert.equal(open().read('flat').letOut,false);
    assert.equal(open().read('studio2').letOut,true);
    assert.equal(open().act('studio2','buy').ok,false);
    assert.equal(amount,family.coins);
    assert.ok(open().act('studio2','rent',false).ok);
    assert.equal(open().read('studio2').letOut,false);
});
