// Машина в грязи: расчётный проезд по болотцу и по лужам грунтовой трассы.
// node voxel-field/tools/mud-drive.cjs — по строке на случай: скорость до/в/после, буксование, сколько закопалась, спасения.
const vm=require('vm'),fs=require('fs');const {load,WALK}=require('./harness');
if(fs.existsSync(WALK+'/mud-wheels.js'))Object.assign(globalThis,require(WALK+'/mud-wheels.js'));
const {createCarPhysics}=require(WALK+'/car-physics.js');
const {field,world,ctx}=load();world.frontier=field;const st=new Map();ctx.localStorage={getItem:k=>st.get(k)??null,setItem:(k,v)=>st.set(k,v)};
for(const f of ['turned-soil.js','earth.js','prices.js'])vm.runInContext(fs.readFileSync(WALK+'/'+f,'utf8'),ctx);
const earth=ctx.forestEarth(world,{district:true}),tracks=vm.runInContext('raceTracks',ctx),ground=(x,z)=>field.height(x,z),hz=60;
performance.now=()=>0;
const mudTune={tyre:2,lift:1,drive:1};
(async()=>{const C=await import(WALK+'/vendor/cannon-es.min.js');
function make(model,tune,x,z,rot){
    const P=createCarPhysics(C,{rally:ctx.raceMudAt,verge:ctx.raceVerge,ground,collision:{gather:()=>[]},soft:(x,z)=>earth.wheelSoftness(x,z),sink:(x,z)=>ctx.bogDepth(x,z,ground(x,z))});
    const car={model,x,z,rot,hw:.86,hd:1.86,v:0,steer:0,slip:0,tune},r=model==='niva'?.37:.31;
    P.attach(car,[[.72,1.2,true],[-.72,1.2,true],[.72,-1.2,false],[-.72,-1.2,false]].map(([x,z,front])=>({pivot:{position:{x,y:r,z}},hub:r,radius:r,front})));
    return {P,car};
}
// from — где стоит вначале, м от середины болотца (меньше радиуса — уже в грязи).
function bog(name,model,tune,v0,drive=()=>1,from=11){
    const b=ctx.bogZones?.[0]||{x:78,z:172,r:7.5},{P,car}=make(model,tune,b.x,b.z-from,0);
    for(let i=0;i<40;i++)P.step(1/hz,0,0);
    P.body.velocity.z=v0;
    let min=99,spin=0,dig=0,t=null,edge=null,out=null;
    for(let i=0;i<hz*25;i++){
        const y=Math.atan2(b.x-car.x,(b.z+30)-car.z)-car.rot;
        P.step(1/hz,drive(i/hz,car),Math.max(-1,Math.min(1,-Math.atan2(Math.sin(y),Math.cos(y))*2)));
        const d=Math.hypot(car.x-b.x,car.z-b.z);
        if(d<b.r){t??=i/hz;edge??=car.v;min=Math.min(min,car.v);spin=Math.max(spin,...P.pose().wheels.map(w=>Math.abs(w.slipV)));}
        dig=Math.max(dig,...P.pose().wheels.map(w=>w.dig||0));
        if(t!==null&&car.z>b.z+b.r){out=i/hz-t;break;}
    }
    console.log('болотце',name,'въезд',edge?.toFixed(1),'мин',min.toFixed(1),'шлиф',spin.toFixed(1),'закоп',dig.toFixed(2),'проезд с',out?.toFixed(1)??'застряла','спасений',car.rescued||0,'z',(car.z-b.z).toFixed(1));
}
function puddle(id,i,v0,model='niva',tune=mudTune){
    const t=tracks[id],m=t.mud[i],s0=ctx.raceNear(m.x,m.z,id).s,p=ctx.racePoint(t,s0-(v0?14:0),0),{P,car}=make(model,tune,p.x,p.z,p.yaw);
    for(let k=0;k<40;k++)P.step(1/hz,0,0);
    P.body.velocity.set(Math.sin(p.yaw)*v0,0,Math.cos(p.yaw)*v0);
    let min=99,spin=0,mire=0,k=0;
    for(;k<hz*12;k++){
        const n=ctx.raceNear(car.x,car.z,id),q=t.line[(n.i+Math.floor(5+Math.abs(car.v)*.35))%t.line.length],a=Math.atan2(q.x-car.x,q.z-car.z)-car.rot;
        P.step(1/hz,1,Math.max(-1,Math.min(1,-Math.atan2(Math.sin(a),Math.cos(a))*2.4)));
        if(k>20||v0){min=Math.min(min,car.v);}spin=Math.max(spin,car.slip);mire=Math.max(mire,car.mire||0);
        if(((n.s-s0+t.length*1.5)%t.length)-t.length/2>12)break;
    }
    console.log('лужа',id,i,model,'въезд',v0,'мин',min.toFixed(1),'выезд',car.v.toFixed(1),'букс',spin.toFixed(2),'грязь',mire.toFixed(2),'с',(k/hz).toFixed(2),'спасений',car.rescued||0);
}
// Раскачка: немного газа, немного назад, снова вперёд — и дальше только вперёд.
const rock=t=>t<.8?1:t<1.6?-1:t<2.4?1:t<3.2?-1:1;
for(const v of [2,7,13]){bog('хэтчбек',"hatchback",{},v);bog('Нива',"niva",{},v);bog('Нива на грязевых',"niva",mudTune,v);}
for(const [n,m,u] of [['хэтчбек','hatchback',{}],['семёрка','zhiguli',{}],['внедорожник','suv',{}],['Нива','niva',{}],['Нива на грязевых','niva',mudTune]]){
    bog(n+' с места',m,u,0,()=>1,3);bog(n+' раскачка',m,u,0,rock,3);}
for(const id of ['dirt','gravel'])for(const v of [0,8,15]){puddle(id,0,v);puddle(id,1,v);}
puddle('dirt',1,12,'hatchback',{});
})();
