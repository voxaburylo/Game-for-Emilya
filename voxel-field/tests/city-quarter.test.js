'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {load}=require('../tools/harness');
const copy=value=>JSON.parse(JSON.stringify(value));
const added=o=>o.id.startsWith('north-');

test('Северный квартал стоит на земле, улицы свободны и соединены с мостом',()=>{
    const {plan:P,field}=load();
    const houses=P.buildings.filter(b=>added(b.item));
    assert.equal(houses.length,12);
    for(const b of houses){
        assert.ok(P.dims(b.item).solid&&!b.item.use);
        for(const x of [b.x0,b.x1])for(const z of [b.z0,b.z1])
            assert.ok(Math.abs(field.mapHeight(x,z)-P.level)<.01,b.name);
        for(const a of P.buildings)if(a!==b)
            assert.ok(a.x1<=b.x0||b.x1<=a.x0||a.z1<=b.z0||b.z1<=a.z0,b.name+' / '+a.name);
    }
    const lanes=P.live.roads.filter(r=>added(r.item));
    assert.equal(lanes.length,4);
    const joined=[P.samples];
    for(const lane of lanes){
        for(const {x,z} of lane.samples){
            assert.ok(P.liveAt(x,z,0).road&&P.clear(x,z));
            assert.ok(!P.liveAt(x,z,lane.half).house);
        }
        const {x,z}=lane.samples[0];
        assert.ok(joined.some(line=>P.lineGap(line,x,z)<1));
        joined.push(lane.samples);
    }
});

test('Стандартный город расширяется один раз, пустой и занятый участки не перезаписываются',()=>{
    const {plan:P}=load();
    const old=copy(P.layout);
    old.items=old.items.filter(o=>!added(o)&&!o.id.startsWith('ua-'));   // the Ukrainian street comes with the upgrade too
    old.plants=old.plants.filter(([,x,z])=>z>=-15);
    delete old.north;
    const expected=P.layout.items.length;   // the default town with its street details (dt-)
    const upgraded=copy(P.setLayout(old));
    assert.equal(upgraded.items.length,expected);
    assert.equal(upgraded.north,1);
    assert.deepEqual(copy(P.setLayout(upgraded)),upgraded);
    upgraded.items=upgraded.items.filter(o=>o.m!=='townhall');
    assert.deepEqual(copy(P.setLayout(upgraded)),upgraded);
    old.items.push({id:'custom',t:'bench',x:24,z:-32});
    assert.equal(P.setLayout(old).items.length,old.items.length);
    assert.equal(P.setLayout({items:[]}).items.length,0);
});
