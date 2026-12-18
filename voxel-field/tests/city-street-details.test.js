'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {load}=require('../tools/harness');

test('Мелочи на улицах: урны, люки, электрощитки стоят на ровной земле, не в домах и не друг в друге',()=>{
    const {plan:P,field}=load();
    const dt=P.layout.items.filter(o=>o.id.startsWith('dt-'));
    for(const t of ['bin','manhole','utilitybox','busstop','locker'])assert.ok(dt.some(o=>o.t.startsWith(t)),t);
    assert.ok(dt.filter(o=>o.t==='bin').length>=20);
    const small=P.layout.items.filter(o=>o.x!=null&&!['area','road','building','model','crossing'].includes(o.t));
    for(const o of dt){
        assert.ok(Math.abs(field.mapHeight(o.x,o.z)-P.level)<.3,o.t+' '+o.id);
        assert.ok(!P.liveAt(o.x,o.z,o.t==='manhole'?.4:.3)?.house,o.t+' в доме '+o.id);
        if(o.t!=='manhole')assert.ok(!P.liveAt(o.x,o.z,.3)?.road,o.t+' на дороге '+o.id);
        for(const b of small)if(b!==o)assert.ok(Math.hypot(o.x-b.x,o.z-b.z)>.8,o.t+' / '+b.t);
    }
    // Added once: a saved town keeps its edits, a removed bin does not come back.
    const copy=JSON.parse(JSON.stringify(P.layout));
    copy.items=copy.items.filter(o=>o.id!==dt[0].id);
    assert.ok(!P.setLayout(copy).items.some(o=>o.id===dt[0].id));
});
