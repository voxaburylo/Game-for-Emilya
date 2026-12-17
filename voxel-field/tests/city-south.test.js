'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {load}=require('../tools/harness');
const south=o=>o.id.startsWith('south-');
test('Южный маршрут соединён с проспектом, свободен и застроен на ровной земле',()=>{
    const {plan:p,field}=load();
    const houses=p.buildings.filter(b=>south(b.item));
    assert.ok(houses.length>=10);
    assert.ok(new Set(houses.map(b=>b.item.m)).size>=7);
    for(const b of houses){
        for(const x of [b.x0,b.x1])for(const z of [b.z0,b.z1])
            assert.ok(Math.abs(field.mapHeight(x,z)-p.level)<.02,[b.name,x,z,field.mapHeight(x,z)].join());
        for(const a of p.buildings)if(b!==a)
            assert.ok(a.x1<=b.x0||b.x1<=a.x0||a.z1<=b.z0||b.z1<=a.z0,b.name+' / '+a.name);
    }
    const lines=[p.samples];
    for(const r of p.live.roads.filter(r=>south(r.item))){
        const start=r.samples[0];
        assert.ok(lines.some(l=>p.lineGap(l,start.x,start.z)<1));
        for(const {x,z} of r.samples){
            assert.ok(p.clear(x,z)&&!p.liveAt(x,z,r.half).house);
            assert.ok(Math.abs(field.mapHeight(x,z)-p.level)<.02,[x,z].join());
        }
        lines.push(r.samples);
    }
    assert.ok(lines.length>=5);
});
test('Старый центр расширяется один раз, редактор сохраняет удаления и занятые места',()=>{
    const {plan:p}=load();
    const copy=v=>JSON.parse(JSON.stringify(v));
    const old=copy(p.layout);
    old.items=old.items.filter(o=>!south(o));
    old.plants=old.plants.filter(([,x,z])=>z<25);
    const edge=old.items.find(o=>o.x===48.9&&o.z===11.75);
    edge.x=64;edge.w=56;
    delete old.south;
    const upgraded=copy(p.setLayout(old));
    assert.equal(upgraded.south,1);
    assert.equal(upgraded.items.filter(o=>o.m==='hotel').length,1);
    assert.deepEqual(copy(p.setLayout(upgraded)),upgraded);
    upgraded.items=upgraded.items.filter(o=>o.m!=='hotel');
    assert.deepEqual(copy(p.setLayout(upgraded)),upgraded);
    for(const item of [{t:'bench',x:50,z:55},{t:'road',k:'lane',pts:[[10,40],[95,40]]}]){
        const custom=copy(old);
        custom.items.push({id:'custom',...item});
        assert.equal(p.setLayout(custom).south,0);
        assert.ok(!p.layout.items.some(south));
    }
});
test('Проезд с площади без бордюра поперёк дороги, петля возвращается на проспект',()=>{
    const {plan:p}=load();
    const roads=p.live.roads.filter(r=>south(r.item));
    const main=roads[0];
    for(const x of [62,64,66])assert.ok(!p.liveAt(x,11.75,0).area);
    for(const x of [60,68])assert.ok(p.liveAt(x,11.75,0).area);
    const last=roads.at(-1).samples.at(-1);
    assert.ok(p.lineGap(main.samples,last.x,last.z)<.1);
    for(const [,x,z] of p.layout.plants.filter(([,x,z])=>z>25)){
        assert.ok(!p.liveAt(x,z,0)?.house);
        for(const r of roads)assert.ok(p.lineGap(r.samples,x,z)>r.half);
    }
});
