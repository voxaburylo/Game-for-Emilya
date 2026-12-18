'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {load,WALK}=require('../tools/harness');
const {ctx,plan}=load();
for(const file of ['clinic-room','city-venues','collision'])vm.runInContext(fs.readFileSync(path.join(WALK,file+'.js'),'utf8'),ctx);
const buildings=plan.layout.items.filter(o=>o.t==='building');
const venues=buildings.filter(o=>ctx.cityVenuePlan(o,plan));

test('Десять открытых дверей выходят на тротуар, по пути нет столиков и фонарей',()=>{
    assert.deepEqual(Array.from(venues,o=>o.s).sort(),['bakery','cafe','hospital','office','police','post','shop','shop','shop','shop']);
    assert.equal(plan.layout.items.filter(o=>o.t==='crossing').length,4);
    for(const item of venues){
        const {exit}=ctx.cityVenuePlan(item,plan);
        assert.equal(plan.liveAt(exit.x,exit.z,0).area.item.k,'pavers');
        for(const o of plan.layout.items){
            if(!['table','lamp','sign','planter','bench','bin','board'].includes(o.t))continue;
            assert.ok(Math.hypot(o.x-exit.x,o.z-exit.z)>1.1,item.name+' / '+o.t);
        }
    }
    assert.equal(ctx.cityVenuePlan(buildings.find(o=>o.s==='school'),plan),null);
});

test('При повороте здания открытый проход, коллизии и прилавок поворачиваются вместе',()=>{
    for(const item of venues)for(const r of [0,.82,Math.PI/2,Math.PI,-1.6]){
        const o={...item,r},room=ctx.cityVenuePlan(o,plan),collision=ctx.createCollision();
        collision.add((x,z,x1,z1,out)=>out.push(...room.obstacles));
        const free=({x,z})=>collision.free(x,z);
        assert.equal(free(o),true);
        assert.equal(free(room.threshold),true);
        assert.equal(room.contains(room.exit.x,room.exit.z),false);
        assert.equal(room.contains(room.counter.x,room.counter.z),true);
        for(const {x,z} of [...room.props,...room.walls])assert.equal(free(room.point(x,z)),false);
        for(const [a,b] of [[room.exit,room.counter],[room.counter,room.exit]]){
            const route=collision.route(a.x,a.z,b.x,b.z);
            assert.equal(route.length,1);
            for(let i=0;i<=70;i++)assert.ok(free({x:a.x+(b.x-a.x)*i/70,z:a.z+(b.z-a.z)*i/70}));
        }
    }
});

test('Сохранённая планировка получает интерьер без переноса дома и изменения соседей',()=>{
    const data=plan.sanitize({items:[{...venues[0],x:138,z:-12,r:1.4,w:4,d:4,h:3},{id:'old',t:'bench',x:42,z:6,r:2}]});
    const before=JSON.stringify(data);
    plan.setLayout(data);
    try{
        const room=ctx.cityVenuePlan(plan.layout.items[0],plan);
        assert.equal(JSON.stringify(plan.layout),before);
        const collision=ctx.createCollision();
        collision.add((x,z,x1,z1,out)=>out.push(...room.obstacles));
        assert.ok(collision.free(room.counter.x,room.counter.z));
        assert.ok(collision.free(room.threshold.x,room.threshold.z));
    }finally{plan.setLayout(plan.defaultLayout());}
});
