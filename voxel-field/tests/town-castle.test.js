'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {townPlan,townLevels,townPick}=require('../walk/town-grow.js');
const {TOWN_CASTLE:C,castleFloors,castleObstacles}=require('../walk/town-castle.js');
const {TOWN_STAGES,townSteps}=require('../walk/town-build.js');
const {load}=require('../tools/harness');
const BODY=.3,hit=(o,x,z)=>{
    if(o.r)return Math.hypot(x-o.x,z-o.z)<o.r+BODY;
    const c=Math.cos(o.rot||0),s=Math.sin(o.rot||0),dx=x-o.x,dz=z-o.z;
    return Math.hypot(Math.max(0,Math.abs(dx*c-dz*s)-o.hw),Math.max(0,Math.abs(dx*s+dz*c)-o.hd))<BODY;
};
// Все места, куда можно дойти от щита: выше .42 м человек не шагает, вниз спрыгнуть может.
function reach(step){
    const all=castleObstacles(step),levels=new Map(),q=.1,seen=new Map(),queue=[[C.x,C.z-15.5,0]];
    const solid=y=>{const k=Math.round(y*10);if(!levels.has(k))levels.set(k,townLevels(all,y));return levels.get(k);};
    while(queue.length){
        const [x,z,y0]=queue.pop();if(Math.abs(x-C.x)>16||Math.abs(z-C.z)>17)continue;
        const y=townPick(castleFloors(x,z,step),y0)??0,k=Math.round(x/q)+','+Math.round(z/q)+','+Math.round(y*4);
        if(seen.has(k)||y-y0>.42||solid(y).some(o=>hit(o,x,z)))continue;
        seen.set(k,[C.x-x,C.z-z,y]);queue.push([x+q,z,y],[x-q,z,y],[x,z+q,y],[x,z-q,y]);
    }
    return [...seen.values()];
}
test('Замок строится двумястами шагами',()=>{
    assert.equal(TOWN_STAGES[5].id,'castle');assert.equal(C.plan.total,200);assert.equal(townSteps(10000,10000),200);
    assert.deepEqual(townPlan([['a',2],['b',3]]),{a:[1,2],b:[3,5],total:5});
});
test('В готовом замке можно войти во двор, обойти стены кругом и взойти на башню',()=>{
    const all=reach(C.plan.total),at=f=>all.some(([x,z,y])=>f(x,z,y));
    assert.ok(at((x,z,y)=>y<.1&&Math.abs(x)<1&&z<6&&z>2),'двор');
    assert.ok(at((x,z,y)=>y<.1&&Math.hypot(x-C.throne.x,z-C.throne.z-1.15)<.3),'трон');
    for(const [n,f] of [['запад',(x,z)=>x<-7.8&&Math.abs(z)<2],['север',(x,z)=>z<-7.8&&Math.abs(x)<2],['восток',(x,z)=>x>7.8&&Math.abs(z)<2],['над воротами',(x,z)=>z>7.9&&Math.abs(x)<.5]])
        assert.ok(at((x,z,y)=>y>3.4&&y<4&&f(x,z)),n);
    assert.ok(at((x,z,y)=>y>5.7&&y<5.8&&Math.hypot(x+C.tower,z-C.tower)<2),'башня');
    for(const [x,z,y] of all){
        if(y<3)assert.ok(!(Math.abs(x)>7.7&&Math.abs(x)<10.6&&Math.abs(z)<6),'сквозь стену '+[x,z,y]);
        if(y>3.4&&y<4)assert.ok(Math.max(Math.abs(x),Math.abs(z))<9.3,'за зубцами '+[x,z,y]);
    }
});
test('Пока замок строится, герой не попадает внутрь стен, а на недостроенное не забраться',()=>{
    for(const step of [C.plan.towers[1],C.plan.west[1],C.plan.south[1],C.plan.stairs[0]])assert.ok(!reach(step).some(p=>p[2]>.5),'шаг '+step);
});
test('Замок стоит на своём ровном месте и не задевает дороги, деревья и вещи города',()=>{
    const {plan,field}=load();
    for(let x=-14;x<=14;x+=2)for(let z=-14;z<=14;z+=2)assert.ok(Math.abs(field.mapHeight(C.x+x,C.z+z)-C.y)<.35,'неровно '+[x,z,field.mapHeight(C.x+x,C.z+z)]);
    for(const o of castleObstacles(200)){
        for(const l of plan.live.roads)if(l.item.id!=='east-castle')assert.ok(plan.lineGap(l.samples,o.x,o.z)>l.half+1,l.item.id);
        for(const i of plan.layout.items)if(i.x!=null&&!['area','road'].includes(i.t))assert.ok(Math.hypot(i.x-o.x,i.z-o.z)>(o.r||.4)+.4,i.id);
    }
});
