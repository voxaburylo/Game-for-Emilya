'use strict';
// Знаки, вывески и таблички участков не стоят на проезжей части; знак — справа по ходу, лицом к водителю.
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const {load,WALK}=require('../tools/harness');
const {ctx,plan:P,world,field}=load();
const roads=[...P.roads,...P.live.roads];
const gap=(x,z)=>Math.min(...roads.filter(r=>r.kind!=='path').map(r=>P.lineGap(r.samples,x,z)-r.half));

test('Дорожные знаки стоят за краем дороги справа и смотрят на водителя',()=>{
    const signs=P.layout.items.filter(o=>o.t==='sign');
    assert.ok(signs.length>15);
    for(const o of signs){
        const name=o.k+' '+o.x+','+o.z;
        assert.ok(gap(o.x,o.z)>.4,name);
        assert.ok(!P.liveAt(o.x,o.z,.1)?.house,name);
        if(o.id==='urban-s0'||o.id==='urban-s1')continue;   // «P» у стоянки смотрит на стоянку
        // Водитель едет навстречу лицу знака; ближайшая такая улица должна быть слева от знака.
        const hx=-Math.sin(o.r),hz=-Math.cos(o.r);let best=null;
        for(const r of P.live.roads){
            if(r.kind==='path')continue;
            for(let i=1;i<r.samples.length;i++){
                const a=r.samples[i-1],b=r.samples[i],dx=b.x-a.x,dz=b.z-a.z,l=Math.hypot(dx,dz)||1;
                if(Math.abs(dx*hx+dz*hz)/l<.8)continue;
                const t=Math.max(0,Math.min(l,((o.x-a.x)*dx+(o.z-a.z)*dz)/l)),px=a.x+dx/l*t,pz=a.z+dz/l*t,d=Math.hypot(o.x-px,o.z-pz)-r.half;
                if(!best||d<best.d)best={d,px,pz};
            }
        }
        assert.ok(best.d<2,name);
        assert.ok(-(o.x-best.px)*hz+(o.z-best.pz)*hx>0,name+' стоит слева по ходу');
    }
});
test('Вывески районов и указатели не стоят на дороге',()=>{
    for(const e of P.ends){const s=P.endSign(e);assert.ok(gap(s.x,s.z)>1,e.name);}
    const src=fs.readFileSync(WALK+'/city.js','utf8'),at=/signpost\((-?[\d.]+),(-?[\d.]+),[^;]*ЦЕНТР  →/.exec(src);
    assert.ok(gap(+at[1],+at[2])>.9);
    vm.runInContext('globalThis.CityParts={add(){}}',ctx);
    vm.runInContext(fs.readFileSync(WALK+'/city-ways.js','utf8'),ctx);
    for(const [x,z] of vm.runInContext('cityWays.posts',ctx))assert.ok(gap(x,z)>.9,x+','+z);
});
test('Участки под бизнес, их колышки и ограды участков оставляют дорогу свободной',()=>{
    vm.runInContext(fs.readFileSync(WALK+'/land.js','utf8'),ctx);
    world.frontier=field;
    const lots=ctx.businessLots(world,field.height);
    assert.ok(lots.some(l=>l.id==='biz-city-2'));
    for(const l of lots.filter(l=>l.city)){
        const c=Math.cos(l.yaw),s=Math.sin(l.yaw);
        for(const [px,pz] of [[-2.2,-1.6],[2.2,-1.6],[-2.2,2],[2.2,2],[0,1.6]]){
            const x=l.x+px*c+pz*s,z=l.z-px*s+pz*c;
            assert.ok(gap(x,z)>.3,l.id);assert.ok(!P.liveAt(x,z,.05)?.house,l.id);
        }
    }
    assert.ok(ctx.plotRoadGap(56.5,-48.5));   // раньше тут стояла табличка «Продаётся»
});
