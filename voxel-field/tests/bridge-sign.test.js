'use strict';
// 23.12.2026: знак «Центр» у кирпичного моста стоял посреди дороги.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {plan}=require('../tools/harness').load();

test('Знак «Центр» у моста стоит на обочине, а не на проезжей части',()=>{
    const [x,z]=plan.gateSign;
    for(const r of [...plan.roads,...plan.dirt,...plan.drives]){
        const gap=plan.lineGap(r.samples,x,z)-r.half;
        assert.ok(gap>.8,`${r.kind||r.to}: до края дороги ${gap.toFixed(2)} м`);
    }
    assert.equal(plan.deck(x,z),null);
});
