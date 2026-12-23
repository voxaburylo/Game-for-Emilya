'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const {load,WALK}=require('../tools/harness');
const {survey}=require('../tools/landscape-audit');
const before=load({drives:false}),after=load();
const get=name=>vm.runInContext(name,after.ctx);
const moved=(x,z)=>Math.abs(before.field.height(x,z)-after.field.height(x,z));

test('Земля под домами детей, площадками и участками в районах не сдвинулась',()=>{
    const same=(x0,z0,x1,z1,what)=>{
        for(let z=z0;z<=z1;z+=.5)for(let x=x0;x<=x1;x+=.5)assert.ok(moved(x,z)<1e-9,what+' '+x+','+z);
    };
    for(const b of get('builtHomes'))same(...b,'дом');
    for(const [id,p] of Object.entries(before.world.homePads))same(p.x-6,p.z-6,p.x+6,p.z+6,id);
    for(const e of get('homeEstates'))same(e.x0-.5,e.z0-.5,e.x1+.5,e.z1+.5,e.id);
    // Места для домов остались там же.
    assert.equal(JSON.stringify(after.world.homePads),JSON.stringify(before.world.homePads));
});

test('Земля одинаковая, где бы игрок ни жил, и не зависит от сохранения',()=>{
    for(const name of ['homestead.js','walk.js','city.js','earth.js'])
        assert.doesNotMatch(fs.readFileSync(path.join(WALK,name),'utf8'),/accessTerrain|freshTerrain|prepareAccess/);
    const lanes=after.plan.drives.flatMap(r=>r.samples);
    for(const e of get('homeEstates')){
        const w=structuredClone(after.world);after.ctx.expandHomeWorld(w,e);after.ctx.shapeEstatePads(w);
        const f=after.ctx.createFrontier(w);
        for(const p of lanes)assert.ok(Math.abs(f.height(p.x,p.z)-after.field.height(p.x,p.z))<1e-3,e.id+' '+p.x+','+p.z);
    }
});

test('К участкам подходит дорога, по которой проедет машина',()=>{
    const {plan,world,ctx}=after,streets=plan.live.roads.filter(r=>/asphalt|lane|dirt/.test(r.kind));
    const far=[];
    for(const l of ctx.allHomeLots(world)){
        const gap=p=>Math.hypot(Math.max(l.x0-.5-p.x,0,p.x-l.x1-.5),Math.max(l.z0-.5-p.z,0,p.z-l.z1-.5));
        if(![...plan.roads,...streets].some(r=>r.samples.some(p=>gap(p)<=r.half+7.5)))far.push(l.id);
    }
    // d7-0-1 — отвесный склон «Грибной горы»: туда только пешком.
    assert.deepEqual(far,['d7-0-1']);
    for(const r of survey(after,plan.drives)){
        assert.ok(r.max<20,r.id+' уклон '+r.max);
        assert.ok(r.cross<17,r.id+' крен '+r.cross);
        const bad=r.issues.filter(i=>i.flags.some(f=>!/^(grade|cross|above)$/.test(f)));
        assert.deepEqual(bad,[],r.id);
    }
});

test('Заезд начинается на дороге, не мокнет и не лезет в дома и дворы',()=>{
    const {plan,riverLevel}=after,built=get('builtHomes');
    for(const r of plan.drives){
        const s=r.samples,start=plan.near(s[0].x,s[0].z).filter(q=>q.road!==r).map(q=>q.d-q.road.half);
        const street=plan.live.roads.some(q=>q.samples.some(p=>Math.hypot(p.x-s[0].x,p.z-s[0].z)<q.half));
        assert.ok(street||start.some(d=>d<=0),r.to+' начинается не с дороги');
        for(const p of s){
            assert.ok(after.field.height(p.x,p.z)>riverLevel+.3,r.to+' вода');
            assert.ok(!plan.liveAt(p.x,p.z,1)?.house,r.to+' дом');
            for(const b of built)assert.ok(p.x<b[0]-1||p.x>b[2]+1||p.z<b[1]-1||p.z>b[3]+1,r.to+' двор');
        }
        for(const [x,z,type] of after.world.plants)
            if(/^(forest_|wild_rock)/.test(type))assert.ok(!s.some(p=>Math.hypot(p.x-x,p.z-z)<r.half+.9),r.to+' дерево');
    }
});

test('Главные дороги остались прежними',()=>{
    for(const r of before.plan.roads)for(const p of r.samples)assert.ok(moved(p.x,p.z)<.03,r.to+' '+p.x+','+p.z);
});

test('На заездах нет колышков и верёвки',()=>{
    vm.runInContext(fs.readFileSync(WALK+'/land.js','utf8'),after.ctx);
    for(const lane of after.plan.drives)for(const {x,z} of lane.samples)assert.ok(after.ctx.plotRoadGap(x,z),lane.to);
    assert.ok(!after.ctx.plotRoadGap(-70,-130));
});
