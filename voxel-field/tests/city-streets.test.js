'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {load}=require('../tools/harness');
const urban=o=>o.id.startsWith('urban-');
const copy=o=>JSON.parse(JSON.stringify(o));
test('Парковки, машины и знаки оставляют свободными дороги и входы',()=>{
    const {plan:p}=load(),added=p.layout.items.filter(urban);
    const signs=added.filter(o=>o.t==='sign');
    assert.equal(signs.filter(o=>o.k==='parking').length,2);
    const lots=added.filter(o=>p.parking(o).length);
    assert.equal(lots.length,2);
    const slots=lots.flatMap(p.parking);
    assert.equal(slots.length,6);
    assert.equal(slots.filter(o=>o.occupied).length,4);
    for(const sign of signs)assert.ok(!p.liveAt(sign.x,sign.z,.3).road,sign.id);
    for(const car of slots){
        for(const side of [-1,1])for(const end of [-1,1]){
            const [dx,dz]=p.rot(side*car.hw,end*car.hd,car.rot);
            const at=p.liveAt(car.x+dx,car.z+dz,.05);
            assert.ok(!at.house&&!at.road);
        }
        for(const sign of signs)assert.ok(p.rectGap({x:car.x,z:car.z,r:car.rot},2*car.hw,2*car.hd,sign.x,sign.z)>.16);
    }
    const walks=added.filter(o=>o.k==='pavers');
    assert.ok(walks.reduce((sum,o)=>sum+o.w,0)>70);
    for(const o of walks)for(let i=-.5;i<=.5;i+=.025){
        const [dx,dz]=p.rot(i*o.w,0,o.r);
        assert.ok(!p.liveAt(o.x+dx,o.z+dz,.77).road,o.id);
    }
});
test('Старый город обновляется один раз, изменения улиц и занятые участки сохраняются',()=>{
    const {plan:p}=load(),old=copy(p.layout);
    old.items=old.items.filter(o=>!urban(o));delete old.streets;
    const updated=copy(p.setLayout(old));
    assert.equal(updated.streets,1);
    assert.deepEqual(copy(p.setLayout(updated)),updated);
    updated.items=updated.items.filter(o=>o.id!=='urban-east');
    assert.deepEqual(copy(p.setLayout(updated)),updated);
    old.items.push({id:'owner',t:'bench',x:112,z:20});
    assert.ok(!p.setLayout(old).items.some(urban));
});
test('Each parked car matches a textured GLB at street scale and rests on the asphalt',()=>{
    const {plan:p}=load(),models=new Set();
    for(const slot of p.layout.items.flatMap(p.parking).filter(s=>s.occupied)){
        assert.ok(slot.model);
        models.add(slot.model);
        const bytes=require('node:fs').readFileSync(__dirname+'/../walk/city/cars/'+slot.model+'.glb');
        const doc=JSON.parse(bytes.subarray(20,20+bytes.readUInt32LE(12)));
        assert.ok(doc.images.length>=2);
        const parts=doc.meshes[0].primitives.map(m=>doc.accessors[m.attributes.POSITION]);
        assert.ok(Math.abs(Math.min(...parts.map(a=>a.min[1])))<.001);
        for(const [axis,half] of [[0,slot.hw],[2,slot.hd]]){
            assert.ok(Math.abs(Math.max(...parts.map(a=>a.max[axis]))-half)<.01);
            assert.ok(Math.abs(Math.min(...parts.map(a=>a.min[axis]))+half)<.01);
        }
    }
    assert.equal(models.size,3);
});
