'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const vm=require('node:vm'),fs=require('node:fs');
const {load,WALK}=require('../tools/harness');
test('Усі 44 майданчики нової долини і восьми садиб рівні та сухі',()=>{
    const {world,field,ctx,plan,riverLevel}=load({access:true});
    const ids=new Set();
    function verify(w,f){
        for(const [id,p] of Object.entries(w.homePads)){
            if(ids.has(id))continue;
            const y=f.height(p.x,p.z);
            assert.ok(y>riverLevel+.5,id);
            for(let j=-6;j<=6;j++)for(let i=-6;i<=6;i++)
                assert.ok(Math.abs(f.height(p.x+i,p.z+j)-y)<.005,id);
            ids.add(id);
        }
    }
    verify(world,field);
    for(const e of vm.runInContext('homeEstates',ctx)){
        const w=structuredClone(world);ctx.expandHomeWorld(w,e);ctx.shapeEstatePads(w);
        const f=ctx.createFrontier(w);
        verify(w,f);
        assert.ok(!w.plants.some(([x,z])=>x>=e.x0&&x<=e.x1&&z>=e.z0&&z<=e.z1),e.id);
        const drive=plan.drives.find(r=>r.to===e.id);
        const [route]=require('../tools/landscape-audit').survey({world:w,field:f},[drive]);
        assert.deepEqual(route.issues,[],e.id);
    }
    assert.equal(ids.size,44);
    for(const lot of ctx.allHomeLots(world)){
        const edge=p=>Math.hypot(Math.max(lot.x0-p.x,0,p.x-lot.x1),Math.max(lot.z0-p.z,0,p.z-lot.z1));
        assert.ok([...plan.drives,...plan.live.roads].some(r=>r.samples.some(p=>edge(p)<3)),lot.id);
    }
    for(const r of plan.drives)for(const p of r.samples)assert.ok(!plan.liveAt(p.x,p.z,1)?.house,r.to);
});
test('Стара кімната зберігає опору після завантаження. Новий профіль пам’ятає версію',()=>{
    const saves=new Map();
    for(const access of [false,true]){
        saves.clear();
        function open(){
            const game=load({access}),{ctx,world}=game;
            ctx.localStorage={getItem:k=>saves.get(k)??null,setItem:(k,v)=>saves.set(k,v)};
            for(const f of ['turned-soil','collision','earth'])
                vm.runInContext(fs.readFileSync(WALK+'/'+f+'.js','utf8'),ctx);
            return {...game,e:ctx.forestEarth(world)};
        }
        const {e,field,ctx}=open(),a={x:-18,z:26},b={x:-16,z:28};
        e.family.coins=2000;
        assert.ok(e.buildRoom(a,b,undefined,'foundation').count);
        assert.ok(e.buildRoom(a,b).count);
        e.save();assert.equal(ctx.freshTerrain(),access);
        const loaded=open();
        assert.equal(loaded.e.walls.size,e.walls.size);
        for(let x=-21;x<=-13;x++)for(let z=23;z<=31;z++)
            assert.equal(loaded.field.height(x,z),field.height(x,z));
    }
});
