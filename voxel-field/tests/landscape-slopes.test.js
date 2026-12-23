'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {load}=require('../tools/harness');
test('Стік води пом’якшує вершини, не змінюючи висот на дорогах і ділянках',()=>{
    const {field,plan,ctx,world}=load({access:true});
    const old=load({access:true,drainage:false}).field;
    for(const r of plan.roads)for(const p of r.samples)assert.equal(field.height(p.x,p.z),old.height(p.x,p.z));
    for(const l of ctx.allHomeLots(world))for(let x=l.x0;x<l.x1;x+=4)for(let z=l.z0;z<l.z1;z+=4)
        assert.equal(field.height(x,z),old.height(x,z));
    let changed=0;
    for(let x=-150.5;x<-60;x++)for(let z=-260.5;z<-176;z++){
        const delta=field.height(x,z)-old.height(x,z);
        assert.ok(Math.abs(delta)<=2);
        if(Math.abs(delta)>.05)changed++;
    }
    assert.ok(changed>25);
    const x=-105.5,z=-222.5,h=field.height(x,z);
    field.ruts.grade(x,z,-.34,0);
    assert.ok(Math.abs(field.mapHeight(x,z)-h+.34)<1e-6);
});
