'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {load}=require('../tools/harness');
test('Калюжі тільки між двома вищими краями, міст і схил залишаються сухими',()=>{
    const {plan}=load();let pools=0,drained=0;
    for(const r of plan.dirt)for(const [i,p] of r.samples.entries()){
        assert.ok(p.pool>=0&&p.pool<=1);
        if(p.pool>0){
            const s=r.samples;
            assert.ok(!p.bridge&&s.slice(i-4,i).some(a=>a.y>p.y)&&s.slice(i+1,i+5).some(a=>a.y>p.y));
            assert.ok(Math.abs(s[i+1].y-s[i-1].y)<.078*Math.hypot(s[i+1].x-s[i-1].x,s[i+1].z-s[i-1].z));
            if(p.pool>.8)pools++;
        }else if(p.wet>.5)drained++;
    }
    assert.ok(pools>2&&drained>10);
});
