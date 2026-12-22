'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {TOWN_SHIP:S,SHIP_STAIRS,shipFloor,shipLocal,shipWorld,townShipClear,townShipObstacles}=require('../walk/town-ship.js');
const {TOWN_STAGES,townSteps}=require('../walk/town-build.js');
const {load}=require('../tools/harness');
const BODY=.3,hit=(o,x,z)=>{
    if(o.r)return Math.hypot(x-o.x,z-o.z)<o.r+BODY;
    const c=Math.cos(o.rot||0),s=Math.sin(o.rot||0),dx=x-o.x,dz=z-o.z;
    return Math.hypot(Math.max(0,Math.abs(dx*c-dz*s)-o.hw),Math.max(0,Math.abs(dx*s+dz*c)-o.hd))<BODY;
};
// Все места, куда можно дойти от щита. Выше .42 м человек не шагает (physics.js).
function reach(step){
    const solid=townShipObstacles(step),seen=new Map(),queue=[[165,90,0]],q=.05;
    while(queue.length){
        const [x,z,y0]=queue.pop(),k=Math.round(x/q)+','+Math.round(z/q);
        if(seen.has(k)||x<164||x>178||z<81||z>99||solid.some(o=>hit(o,x,z)))continue;
        const y=shipFloor(x,z,step)??0;if(Math.abs(y-y0)>.42)continue;
        seen.set(k,[x,z,y]);queue.push([x+q,z,y],[x-q,z,y],[x,z+q,y],[x,z-q,y]);
    }
    return [...seen.values()];
}
test('Корабль строится пятьюдесятью шагами',()=>{
    assert.equal(TOWN_STAGES[1].id,'ship');assert.equal(townSteps(2500,2500),S.done);
});
test('По трапу можно подняться на палубу, корму и нос, а сквозь борт пройти нельзя',()=>{
    const at=(list,f)=>list.some(([x,z,y])=>{const l=shipLocal(x,z);return y>1&&f(l);});
    const all=reach(S.done);
    assert.ok(at(all,l=>l.mx<-1&&l.mx>-4),'палуба');assert.ok(at(all,l=>l.mz<-.9&&l.mx>0&&l.mx<2),'другой борт');
    assert.ok(at(all,l=>l.mx<-5.9),'корма');assert.ok(at(all,l=>l.mx>4.4),'нос');
    // Внутри корпуса на уровне земли никого нет.
    for(const step of [6,20,S.ramp,S.done])for(const [x,z,y] of reach(step)){
        const l=shipLocal(x,z);if(l.mx>-8&&l.mx<6.4&&Math.abs(l.mz)<1.2)assert.ok(y>1,'шаг '+step+' внутри корпуса '+x.toFixed(1)+','+z.toFixed(1));
    }
    assert.ok(!reach(S.ramp-1).some(p=>p[2]>.5),'без трапа наверх не попасть');
});
test('Лесенки ниже шага человека',()=>{
    for(const q of SHIP_STAIRS){let last=null;const d=Math.sign(q.to-q.from);
        for(let mx=q.from-d*.3;d*(q.to+d*.3-mx)>0;mx+=d*.05){const p=shipWorld(mx,q.z),y=shipFloor(p.x,p.z,S.done);if(last!==null)assert.ok(Math.abs(y-last)<.3,mx+' '+y+' '+last);last=y;}}
});
test('Корабль помещается на своём участке и не задевает дороги, деревья и вещи города',()=>{
    const {plan}=load(),lot={x0:165,x1:177,z0:83,z1:97};
    for(const o of townShipObstacles(S.done)){
        const r=o.r||Math.max(o.hw,o.hd);
        assert.ok(o.x>lot.x0&&o.x<lot.x1&&o.z-Math.min(r,.7)>lot.z0-.5&&o.z+Math.min(r,.7)<lot.z1+.5,JSON.stringify(o));
        for(const l of plan.live.roads)assert.ok(plan.lineGap(l.samples,o.x,o.z)>l.half+.2,l.item.id);
        for(const i of plan.layout.items)if(i.x!=null&&!['area','road'].includes(i.t))assert.ok(Math.hypot(i.x-o.x,i.z-o.z)>.6,i.id);
        for(const [kind,x,z] of plan.layout.plants)if(plan.plantKinds[kind].solid)assert.ok(Math.hypot(x-o.x,z-o.z)>1,kind+' '+x+','+z);
    }
    assert.ok(townShipClear(S.x,S.z)&&!townShipClear(160,90));
});
