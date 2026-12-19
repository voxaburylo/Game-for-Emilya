'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {load,WALK}=require('../tools/harness');

function setup(){
    const {ctx,world,plan}=load();
    const key='riverside.walk.earth.v1',data=new Map([[key,JSON.stringify({family:{coins:30,starterBudget:true,buildBudget:true,satiety:{mark:40},harvest:{egg:3}}})]]);
    let blocked=false,active=true,hero='mark';
    ctx.localStorage={getItem:k=>data.get(k)??null,setItem(k,v){
        if(k===key&&blocked)throw Error('quota');
        data.set(k,v);
    }};
    for(const f of ['turned-soil','earth','collision','city-venues'])
        vm.runInContext(fs.readFileSync(path.join(WALK,f+'.js'),'utf8'),ctx);
    const reload=()=>ctx.forestEarth(world);
    const earth=reload(),order=()=>ctx.tableOrder(earth,()=>hero,0,()=>active);
    return {ctx,plan,earth,order,reload,block:v=>blocked=v,leave:()=>active=false,switchHero:()=>hero='lina'};
}
const stats=e=>[e.family.coins,e.satiety('mark'),e.quantity('egg')];

test('Старое сохранение, два нажатия и первый кусочек. Заказ не переживает перезапуск',()=>{
    const {order,earth,reload}=setup();
    const first=order();
    assert.deepEqual(stats(earth),[30,40,3]);
    first.cancel();
    assert.equal(first.bite(),false);
    assert.deepEqual(stats(reload()),[30,40,3]);
    const second=order();
    assert.equal(second.reason(),'');
    assert.equal(second.bite(),true);
    assert.equal(second.bite(),false);
    second.cancel();assert.equal(second.paid,true);
    assert.deepEqual(stats(earth),[18,65,3]);
    assert.deepEqual(stats(reload()),[18,65,3]);
});

test('При сбое записи нет еды или расхода. Нужен новый подтверждённый заказ',()=>{
    const {order,earth,reload,block}=setup();
    const old=order();block(true);
    assert.equal(old.bite(),false);assert.equal(old.paid,false);
    assert.deepEqual(stats(earth),[30,40,3]);
    assert.equal(earth.family.mealTime.mark,0);
    block(false);assert.equal(old.bite(),false);
    assert.deepEqual(stats(reload()),[30,40,3]);
    assert.equal(order().bite(),true);assert.deepEqual(stats(reload()),[18,65,3]);
});

test('Уход, смена героя, сытость и остаток денег перепроверяются перед едой',()=>{
    const r=setup();
    const low=r.order();r.earth.family.coins=11;
    assert.match(low.reason(),/₵ 1/);assert.equal(low.bite(),false);
    r.earth.family.coins=30;
    const full=r.order();r.earth.family.satiety.mark=100;
    assert.match(full.reason(),/сыт/);assert.equal(full.bite(),false);
    r.earth.family.satiety.mark=40;
    const changed=r.order();r.switchHero();assert.equal(changed.bite(),false);
    const left=r.order();r.leave();assert.equal(left.bite(),false);
    assert.deepEqual(stats(r.earth),[30,40,3]);
});

test('Обе пары стульев доступны сбоку при любом повороте кафе. Остальная мебель сохраняет столкновения',()=>{
    const {ctx,plan}=setup(),cafe=plan.layout.items.find(o=>o.t==='building'&&o.s==='cafe');
    for(const r of [0,Math.PI/2,Math.PI,-Math.PI/2,.73]){
        const room=ctx.cityVenuePlan({...cafe,r,x:-7,z:18},plan);
        const c=ctx.createCollision();c.add((x,z,X,Z,out)=>out.push(...room.obstacles));
        const seats=room.props.filter(o=>o.model==='WoodenChair_01');
        assert.equal(new Set(seats.map(s=>s.obstacle)).size,4);
        for(const seat of seats){
            const p=room.point(seat.x,seat.z),side=room.point(seat.x-Math.sign(seat.x)*.59,seat.z);
            assert.equal(c.free(p.x,p.z),false);
            assert.equal(c.free(side.x,side.z),true);
            assert.equal(c.clearInteraction(side.x,side.z,p.x,p.z,[seats.find(s=>s!==seat)]),false);
            assert.equal(c.clearInteraction(side.x,side.z,p.x,p.z,[seat]),true);
            const table=room.point(seat.x,.85);
            assert.equal(c.clearInteraction(p.x,p.z,table.x,table.z,[seat]),false);
        }
    }
});
