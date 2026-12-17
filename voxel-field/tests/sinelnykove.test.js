'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {load}=require('../tools/harness');
const isNew=o=>o.id.startsWith('sin-');
const copy=x=>JSON.parse(JSON.stringify(x));
test('Синельникове — улицы связаны с проспектом, дома не выступают на проезжую часть',()=>{
    const {plan:p,field}=load();
    const roads=p.live.roads.filter(r=>isNew(r.item));
    assert.equal(roads.length,9);
    const connected=[p.samples];
    const remaining=new Set(roads);
    while(remaining.size){
        const next=[...remaining].find(r=>r.samples.some(q=>connected.some(l=>p.lineGap(l,q.x,q.z)<.6)));
        assert.ok(next,'разрыв уличной сети');
        remaining.delete(next);connected.push(next.samples);
    }
    for(const r of roads)for(const q of r.samples){
        assert.ok(p.clear(q.x,q.z));
        assert.ok(!p.liveAt(q.x,q.z,r.half).house);
    }
    const houses=p.buildings.filter(b=>isNew(b.item));
    assert.equal(houses.length,13);
    for(const {item:o} of houses){
        for(const u of [-.5,0,.5])for(const v of [-.5,0,.5]){
            const [dx,dz]=p.rot(u*o.w,v*o.d,o.r),x=o.x+dx,z=o.z+dz;
            assert.ok(Math.abs(field.mapHeight(x,z)-p.level)<.02,o.id);
            for(const {item:a} of houses)if(a!==o)assert.ok(p.rectGap(a,a.w,a.d,x,z)>.1,o.id);
        }
    }
    for(const [x,z,name] of [[119,42,'Музична'],[139,12,'Кримська'],[111,25,'Південна'],[105,44,'Садова'],[143,36,'Виконкомівська']])
        assert.equal(p.streetAt(x,z),name);
    assert.equal(p.streetAt(64,7),'');
});
test('Стандартный район добавляется один раз, собственный город сохраняется',()=>{
    const {plan:p}=load(),old=copy(p.layout);
    old.items=old.items.filter(o=>!isNew(o)&&!o.id.startsWith('park-'));old.plants=old.plants.filter(([,x])=>x<98);
    delete old.sin;delete old.park;
    delete old.streets;old.items=old.items.filter(o=>!o.id.startsWith('urban-'));
    const updated=copy(p.setLayout(old));
    assert.equal(updated.sin,1);
    assert.deepEqual(copy(p.setLayout(updated)),updated);
    updated.items=updated.items.filter(o=>o.id!=='sin-atb');
    assert.deepEqual(copy(p.setLayout(updated)),updated);
    old.items.push({t:'bench',id:'custom',x:139,z:53});
    assert.ok(!p.setLayout(old).items.some(isNew));
    assert.equal(p.streetAt(119,42),'');
});
