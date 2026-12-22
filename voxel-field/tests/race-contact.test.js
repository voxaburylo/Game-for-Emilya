'use strict';
// Гонки (22.12.2026): соперники — твёрдые машины, а не призраки; звери не выходят на восточные
// трассы; пол бокса ровный; на развилке у арки край дороги не зеленеет.
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const {load,WALK}=require('../tools/harness');
const {createCarPhysics}=require(WALK+'/car-physics.js');
const {field,ctx}=load(),run=s=>vm.runInContext(s,ctx),tracks=run('raceTracks');

// На сколько метров перекрылись два повёрнутых прямоугольника (меньше нуля — между ними зазор).
function overlap(a,b){
    const axes=q=>[[Math.sin(q.yaw),Math.cos(q.yaw)],[Math.cos(q.yaw),-Math.sin(q.yaw)]];
    const reach=(q,x,z)=>q.hd*Math.abs(x*Math.sin(q.yaw)+z*Math.cos(q.yaw))+q.hw*Math.abs(x*Math.cos(q.yaw)-z*Math.sin(q.yaw));
    return Math.min(...[...axes(a),...axes(b)].map(([x,z])=>reach(a,x,z)+reach(b,x,z)-Math.abs((a.x-b.x)*x+(a.z-b.z)*z)));
}
async function drive(id,vmax,seconds=20){
    const C=await import(WALK+'/vendor/cannon-es.min.js'),t=tracks[id],s=t.grid[0],hz=60;
    const car={model:'hatchback',x:s.x,z:s.z,rot:s.yaw,hw:1.025,hd:1.915,v:0,steer:0,slip:0,tune:{}};
    const bots=[0,1,2].map(i=>ctx.raceOpponent(t,i));let solid=[],deep=-9,pair=-9;
    const physics=createCarPhysics(C,{ground:(x,z)=>field.height(x,z),collision:{gather:()=>[]},rivals:()=>solid});
    physics.attach(car,[[.75,1.3,true],[-.75,1.3,true],[.75,-1.25,false],[-.75,-1.25,false]]
        .map(([x,z,front])=>({pivot:{position:{x,y:.31,z}},hub:.31,radius:.31,front})));
    for(let k=0;k<seconds*hz;k++){
        const near=ctx.raceNear(car.x,car.z,id),p=t.line[(near.i+Math.floor(5+Math.abs(car.v)*.35))%t.line.length];
        let turn=Math.atan2(p.x-car.x,p.z-car.z)-car.rot;turn=Math.atan2(Math.sin(turn),Math.cos(turn));
        physics.step(1/hz,vmax&&car.v<vmax-Math.abs(turn)*vmax*.7?1:0,Math.max(-1,Math.min(1,-turn*2.4)),!vmax);
        const now=ctx.raceNear(car.x,car.z,id);
        for(const b of bots){
            b.around=[];const q=b.locate?.(car.x,car.z,now);if(q)b.around.push({...q,v:car.v,at:b.s});
            for(const o of bots)if(o!==b&&b.locate){const at=o.pose();b.around.push({...b.locate(at.x,at.z,{s:o.s,offset:o.u}),v:o.v,at:b.s});}
        }
        solid=bots.map((b,i)=>{
            b.advance(k/hz);const p=b.pose(),x=Math.sin(p.dir??p.yaw),z=Math.cos(p.dir??p.yaw),side=b.offV||0;
            return {key:i,x:p.x,z:p.z,yaw:p.yaw,vx:x*b.v-z*side,vz:z*b.v+x*side,hw:1.025,hd:1.915,mass:1100,bump:(...a)=>b.bump?.(...a)};
        });
        const me={x:car.x,z:car.z,yaw:car.rot,hw:.98,hd:1.915};
        solid.forEach((r,i)=>{deep=Math.max(deep,overlap(me,r));for(let j=0;j<i;j++)pair=Math.max(pair,overlap(r,solid[j]));});
    }
    return {deep,pair};
}
test('Соперник не проезжает сквозь машину игрока и сквозь другого соперника',async()=>{
    for(const [id,vmax] of [['ring',0],['ring',7],['ridge',12],['dirt',6]]){
        const r=await drive(id,vmax);
        assert.ok(r.deep<.5,id+' '+vmax+': соперник вошёл в машину игрока на '+r.deep.toFixed(2)+' м');
        assert.ok(r.pair<.5,id+' '+vmax+': соперники вошли друг в друга на '+r.pair.toFixed(2)+' м');
    }
});

test('Дикие звери не заходят ни на одну трассу, прокат и подъезд',()=>{
    for(const id of ['ring','dirt','ridge','gravel'])
        for(const p of tracks[id].line)assert.ok(ctx.raceWildFree(p.x,p.z),id+' '+p.x.toFixed()+','+p.z.toFixed());
    assert.ok(ctx.raceWildFree(run('raceGate').x,run('raceGate').z));
    assert.equal(ctx.raceWildFree(0,0),false);
    assert.match(fs.readFileSync(WALK+'/walk.js','utf8'),/raceWildFree/);
});

test('Герой не спотыкается о корень за рулём, а пузырь желаний не закрывает дорогу в гонке',()=>{
    const clinic=fs.readFileSync(WALK+'/clinic.js','utf8'),mood=fs.readFileSync(WALK+'/mood.js','utf8');
    assert.match(clinic,/const inWild=[^;]*!globalThis\.walkAutos\?\.active[^;]*raceTrackClear/);
    assert.match(mood,/const show=!globalThis\.RaceTrack\?\.active&&/);
});
