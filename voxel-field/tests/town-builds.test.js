'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {townLevels,townPick}=require('../walk/town-grow.js');
const {TOWN_TREE:T,treeFloors,treeObstacles,treeSlideY}=require('../walk/town-tree.js');
const {TOWN_SKY:S,SkyView,SKY_CELL,skyFloor,skyObstacles}=require('../walk/town-sky.js');
const {TOWN_ROPE:R,ropeObstacles,ropeAt,ropeHeight,townRopeLoop}=require('../walk/town-rope.js');
const {TOWN_STAGES,townSteps}=require('../walk/town-build.js');
const {load}=require('../tools/harness');
const BODY=.3,hit=(o,x,z)=>{
    if(o.r)return Math.hypot(x-o.x,z-o.z)<o.r+BODY;
    const c=Math.cos(o.rot||0),s=Math.sin(o.rot||0),dx=x-o.x,dz=z-o.z;
    return Math.hypot(Math.max(0,Math.abs(dx*c-dz*s)-o.hw),Math.max(0,Math.abs(dx*s+dz*c)-o.hd))<BODY;
};
// Все места, куда можно дойти от точки start: выше .42 м человек не шагает.
function reach(B,start,floors,all,size=8){
    const levels=new Map(),q=.1,seen=new Map(),queue=[[...start,0]];
    const solid=y=>{const k=Math.round(y*10);if(!levels.has(k))levels.set(k,townLevels(all,y));return levels.get(k);};
    while(queue.length){
        const [x,z,y0]=queue.pop();if(Math.abs(x-B.x)>size||Math.abs(z-B.z)>size)continue;
        const y=townPick(floors(x,z),y0)??0,k=Math.round(x/q)+','+Math.round(z/q)+','+Math.round(y*4);
        if(seen.has(k)||y-y0>.42||solid(y).some(o=>hit(o,x,z)))continue;
        seen.set(k,[x-B.x,z-B.z,y]);queue.push([x+q,z,y],[x-q,z,y],[x,z+q,y],[x,z-q,y]);
    }
    return [...seen.values()];
}
test('Все шесть общих строек нарисованы, шаги сходятся с ценой',()=>{
    assert.ok(TOWN_STAGES.every(s=>s.id));
    for(const [i,B] of [[2,T],[3,S],[4,R]])assert.equal(B.plan.total,townSteps(TOWN_STAGES[i].goal,TOWN_STAGES[i].goal),TOWN_STAGES[i].id);
});
test('Домик на дереве: по лестнице — в домик, по мостику — на вышку к горке',()=>{
    const all=reach(T,[142.2,.6],(x,z)=>treeFloors(x,z,80),treeObstacles(80)),up=f=>all.some(([x,z,y])=>y>2.2&&f(x,z));
    const {cabin:C,look:L,slide:G,swing:Q}=T;
    assert.ok(up((x,z)=>x>C.x0+.5&&x<C.x1-.5&&z>C.z0+.4&&z<C.z1-.5),'домик');
    assert.ok(up((x,z)=>x>L.x0&&Math.abs(x-G.x)<.2&&Math.abs(z+.12)<.2),'начало горки');
    assert.ok(all.some(([x,z,y])=>y<.1&&Math.hypot(x-Q.x,z-Q.z-.95)<.25),'качели');
    assert.ok(all.some(([x,z,y])=>y<.1&&Math.hypot(x-G.x,z-G.z1-.75)<.2),'конец горки');
    for(const step of [T.plan.posts[1],T.plan.deck[1]])assert.ok(!reach(T,[142.2,.6],(x,z)=>treeFloors(x,z,step),treeObstacles(step)).some(p=>p[2]>.5),'шаг '+step);
    // Горка всё время ведёт вниз.
    for(let z=G.z0;z<G.z1;z+=.1)assert.ok(treeSlideY(z+.1)<=treeSlideY(z)+1e-9);
});
test('Обсерватория: через дверь к телескопу, сквозь стену не пройти',()=>{
    const go=()=>reach(S,[S.x+.3,S.z+5.5],(x,z)=>[skyFloor(x,z,120)],skyObstacles(120)),all=go();
    assert.ok(all.some(([x,z])=>Math.hypot(x,z+1.2)<.4),'у окуляра');
    for(const [x,z] of all){const d=Math.hypot(x,z);assert.ok(!(Math.abs(d-S.r+.1)<.2&&Math.abs(Math.atan2(x,z))>S.door+.2),'сквозь стену '+[x,z]);}
    for(const [name] of SkyView.list)assert.ok(SKY_CELL[name]!==undefined,name);
});
test('Канатная дорога: кабинка едет по кругу без рывков',()=>{
    const loop=townRopeLoop();let was=ropeAt(0);
    for(let t=.1;t<=loop.time;t+=.1){const s=ropeAt(t%loop.time);assert.ok(Math.hypot(s.x-was.x,s.y-was.y,s.z-was.z)<.6,'рывок '+t);was=s;}
    assert.ok(ropeHeight(R.length)>ropeHeight(0)+25);
});
test('Новые стройки стоят на ровном месте, не задевают дороги, деревья и вещи города',()=>{
    const {plan,field}=load();
    for(const [B,w,d,id] of [[T,4,3,'tree'],[S,3,3,'sky']])
        for(let x=-w;x<=w;x+=1)for(let z=-d;z<=d;z+=1)assert.ok(Math.abs(field.mapHeight(B.x+x,B.z+z)-plan.level)<.6,'неровно '+id+' '+[x,z]);
    const low=ropeObstacles(R.plan.total).filter(o=>Math.hypot(o.x-R.a.x,o.z-R.a.z)<8);
    for(const [list,id] of [[treeObstacles(80),'tree'],[skyObstacles(120),'sky'],[low,'rope']])for(const o of list){
        const size=o.r||Math.min(o.hw,o.hd);
        for(const l of plan.live.roads)if(l.item.id!=='east-'+id)assert.ok(plan.lineGap(l.samples,o.x,o.z)>l.half+.2,id+' на дороге '+l.item.id);
        for(const i of plan.layout.items)if(i.x!=null&&!['area','road','building','model'].includes(i.t))assert.ok(Math.hypot(i.x-o.x,i.z-o.z)>size+.3,id+' '+i.id);
        for(const [k,x,z] of plan.layout.plants)if(['oak','birch','bush'].includes(k))assert.ok(Math.hypot(x-o.x,z-o.z)>size+.5,id+' '+[k,x,z]);
    }
    // Тропинки к стройкам ничем не заставлены.
    for(const id of ['east-tree','east-sky','east-rope','east-castle']){
        const r=plan.live.roads.find(q=>q.item.id===id);assert.ok(r,id);
        for(const [k,x,z] of plan.layout.plants)if(k==='oak'||k==='birch'||k==='bush')assert.ok(plan.lineGap(r.samples,x,z)>r.half+.2,id+' '+[k,x,z]);
    }
});
