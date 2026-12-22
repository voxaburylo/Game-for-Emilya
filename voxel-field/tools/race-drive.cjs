'use strict';
// node voxel-field/tools/race-drive.cjs [30] [ring dirt ridge gravel]
// Ввод водителя по осевой линии. Реальная физика машины, препятствия автодрома
// и сохранение на копии данных. Отрисовки, сети и измерений FPS здесь нет.
const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const {load,WALK}=require('./harness');
const {createCarPhysics}=require(WALK+'/car-physics.js');
const T=require(WALK+'/three.min.js');
const {field,world,ctx}=load(),storage=new Map();
world.frontier=field;
ctx.localStorage={getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v)};
for(const f of ['turned-soil.js','earth.js','prices.js'])vm.runInContext(fs.readFileSync(WALK+'/'+f,'utf8'),ctx);
const earth=ctx.forestEarth(world,{district:true}),tracks=vm.runInContext('raceTracks',ctx);
let clock=0;
const canvas=new Proxy({},{get:(o,k)=>o[k]||(()=>{})});
const hud={children:[{},{},{},{}],style:{},querySelector(){return this;},getContext:()=>canvas};
Object.assign(ctx,{performance:{now:()=>clock},document:{body:{append(){}},createElement:()=>hud},addEventListener(){},dispatchEvent(){},CustomEvent:class{}});
const ground=(x,z)=>field.height(x,z);
async function run(id,hz){
    const before=earth.family.coins,scene=new T.Scene();
    const collision={add(fn){this.g=fn;},gather(...args){const out=[];this.g(...args,out);return out;}};
    const t=tracks[id],s=t.grid[0],dirt=t.kind==='dirt';
    const physics=createCarPhysics(await import(WALK+'/vendor/cannon-es.min.js'),{
        ground,collision,ok:(x,z)=>ground(x,z)>=4.34,depth:(x,z)=>4.38-ground(x,z),
        soft:(x,z)=>earth.wheelSoftness(x,z),sink:(x,z)=>ctx.bogDepth(x,z,ground(x,z))
    });
    const car={model:dirt?'niva':'hatchback',x:s.x,z:s.z,rot:s.yaw,hw:.91,hd:1.93,v:0,steer:0,slip:0,
        tune:dirt?{tyre:2,drive:2,lift:1,snork:true,spring:-1}:{race:1,light:2,lift:-1,wing:true,spring:1}};
    const wheels=[[.75,1.3,true],[-.75,1.3,true],[.75,-1.25,false],[-.75,-1.25,false]]
        .map(([x,z,front])=>({pivot:{position:{x,y:.31,z}},hub:.31,radius:.31,front}));
    car.mesh=new T.Group();car.mesh.position.set(s.x,ground(s.x,s.z),s.z);
    const rt=ctx.createRaceTrack(T,scene,{ground,texture:async()=>new T.Texture(),collision,autos:{car},earth});
    rt.update(.01);physics.attach(car,wheels);rt.begin(id,'npc');
    for(let i=0;i<3*hz;i++){clock+=1000/hz;rt.update(1/hz);}
    assert.ok(!rt.hold,'старт через три секунды');
    let maxOffset=0,air=0;
    for(let i=0;i<220*hz&&!rt.result;i++){
        const n=ctx.raceNear(car.x,car.z,id);
        assert.ok(n&&rt.active,id+' выехал за границу трассы');
        const p=t.line[(n.i+Math.floor(5+Math.abs(car.v)*.28))%t.line.length];
        const yaw=Math.atan2(p.x-car.x,p.z-car.z)-car.rot,turn=Math.atan2(Math.sin(yaw),Math.cos(yaw));
        const gas=car.v>(dirt?9:11)-Math.abs(turn)*5?0:1;
        physics.step(1/hz,gas,Math.max(-1,Math.min(1,-turn*1.8)));
        const pose=physics.pose();
        maxOffset=Math.max(maxOffset,n.dist);
        if(pose.wheels.every(w=>!w.contact))air++;
        clock+=1000/hz;car.mesh.position.set(pose.x,pose.y,pose.z);car.mesh.quaternion.copy(pose.q);
        rt.update(1/hz);
    }
    assert.ok(rt.result,id+' не финишировал');
    const {places,coins}=rt.result,me=places.find(p=>p.me);
    assert.equal(places.length,4);
    assert.equal(coins,[90,60,40,25][me.place-1]);
    for(let i=0;i<5;i++)rt.update(.01);
    assert.equal(earth.family.coins,before+coins);
    assert.equal(car.rescued||0,0);
    console.log(JSON.stringify({hz,id,laps:t.laps,ms:Math.round(me.ms),maxOffset,air,place:me.place,coins}));
    rt.stop();
}
(async()=>{
    const hz=Number(process.argv[2]||30),selected=process.argv.slice(3);
    assert.ok([15,30,60].includes(hz));
    for(const id of selected.length?selected:tracks.loops.map(t=>t.id))await run(id,hz);
})();
