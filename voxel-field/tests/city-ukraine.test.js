'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {load}=require('../tools/harness');

test('Украинская улица: почта, поштоматы, остановка, киоск и контейнеры стоят на ровной земле и не в домах',()=>{
    const {plan:P,field}=load();
    const ua=P.layout.items.filter(o=>o.id.startsWith('ua-'));
    for(const t of ['locker','busstop','kiosk','container','flagpole'])assert.ok(ua.some(o=>o.t===t),t);
    assert.ok(P.buildings.some(b=>b.item.s==='post'&&b.name==='Пошта'),'Пошта');
    for(const o of ua){
        assert.ok(Math.abs(field.mapHeight(o.x,o.z)-P.level)<.05,o.t+' '+o.id);
        const here=P.liveAt(o.x,o.z,0);
        if(o.t!=='building'&&o.t!=='model')assert.ok(!here?.house,o.t+' в доме '+o.id);
        assert.ok(!here?.road||o.t==='area',o.t+' на дороге '+o.id);
    }
    // Две вещи не стоят друг в друге.
    const small=P.layout.items.filter(o=>o.x!=null&&!['area','road','building','model','crossing'].includes(o.t));
    for(const a of ua)for(const b of small)if(a!==b&&a.t!=='area')assert.ok(Math.hypot(a.x-b.x,a.z-b.z)>.9,a.t+' / '+b.t);
});
