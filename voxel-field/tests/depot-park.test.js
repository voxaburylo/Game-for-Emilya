'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {load}=require('../tools/harness');
const park=o=>o.id.startsWith('park-');
const copy=x=>JSON.parse(JSON.stringify(x));
test('Аллея связана с улицей, маршруты свободны от фонтанов, строений и деревьев',()=>{
    const {plan:p}=load();
    const paths=p.live.roads.filter(r=>park(r.item));
    assert.ok(paths.length>=4);
    const joined=[p.live.roads.find(r=>r.item.id==='sin-road5').samples];
    for(const r of paths){
        assert.ok(r.samples.some(a=>joined.some(l=>p.lineGap(l,a.x,a.z)<1)));
        joined.push(r.samples);
        for(const {x,z} of r.samples){
            assert.ok(!p.liveAt(x,z,r.half).house);
            for(const o of p.layout.items.filter(park)){
                if(['road','area','model'].includes(o.t))continue;
                assert.ok(Math.hypot(x-o.x,z-o.z)>r.half+(o.t==='fountain'?3.14:o.t==='bench'?.85:.35),r.item.id+' / '+o.id);
            }
            for(const [k,u,v] of p.layout.plants)if(['oak','birch'].includes(k))assert.ok(Math.hypot(x-u,z-v)>r.half+.4,[r.item.id,u,v].join());
        }
    }
    assert.equal(p.streetAt(175,59),'Алея вагонного депо');
});
test('Сохранение с кварталом получает парк один раз, занятая территория сохраняется',()=>{
    const {plan:p}=load(),old=copy(p.layout);
    delete old.park;
    delete old.streets;old.items=old.items.filter(o=>!o.id.startsWith('urban-'));
    old.items=old.items.filter(o=>!park(o));
    old.plants=old.plants.filter(([,x,z])=>x<141||z<42);
    const updated=copy(p.setLayout(old));
    assert.equal(updated.park,1);
    assert.deepEqual(copy(p.setLayout(updated)),updated);
    updated.items=updated.items.filter(o=>!park(o)||o.t!=='fountain');
    assert.deepEqual(copy(p.setLayout(updated)),updated);
    old.items.push({id:'custom',t:'bench',x:155,z:62});
    assert.ok(!p.setLayout(old).items.some(park));
});
