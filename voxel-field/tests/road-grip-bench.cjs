'use strict';
// Общий стенд для tests/road-grip.test.js и tools/road-grip.cjs: ровная твёрдая площадка и одна машина.
const path=require('node:path'),fs=require('node:fs'),vm=require('node:vm');
const WALK=path.join(__dirname,'../walk');
const ctx=vm.createContext({console,Math});
for(const f of ['mud-wheels.js','car-physics.js','road-grip.js'])vm.runInContext(fs.readFileSync(path.join(WALK,f),'utf8'),ctx);
// pool — вся площадка одна лужа, pack — вся в укатанном снегу; иначе узор луж и снега настоящий, и путь зависит от того, на что попали колёса.
async function make(model,{wet=0,snow=0,pool=false,pack=false,caked=0,tune={},hz=30}={}){
    const C=await import(path.join(WALK,'vendor/cannon-es.min.js'));
    const flat=pool?{film:1,pool:1,snowy:0}:pack?{film:0,pool:0,snowy:.9}:null;
    const grip=flat?(x,z,t,v,w)=>{Object.assign(w,flat);return ctx.roadGrip(t,flat,v);}:ctx.createRoadGrip({weather:()=>({wet,snow})});
    const traction=(x,z,t,v,w)=>{w.caked=caked;return grip(x,z,t,v,w);};
    const P=ctx.createCarPhysics(C,{ground:()=>5,soft:()=>0,collision:{gather:()=>[]},traction});
    const wheels=[[.75,1.3,true],[-.75,1.3,true],[.75,-1.25,false],[-.75,-1.25,false]].map(([x,z,front])=>({pivot:{position:{x,y:.31,z:ctx.carSpec({model}).flip?-z:z}},hub:.31,radius:.31,front}));
    const c={model,x:0,z:0,rot:0,hw:.9,hd:2.1,v:0,steer:0,slip:0,tune};
    P.attach(c,wheels);
    const step=(gas,turn=0,brake=false)=>P.step(1/hz,gas,turn,brake);
    return {c,P,step,hz,flat:()=>Math.hypot(P.body.velocity.x,P.body.velocity.z)};
}
async function bench(model,o){
    let m=await make(model,o),launch=0;
    while(m.c.v<13.9&&launch<40){m.step(1);launch+=1/m.hz;}
    while(m.c.v<16.7&&launch<80){m.step(1);launch+=1e-9;if(m.c.z>900)break;}
    const x=m.c.x,z=m.c.z;let n=0;
    while(m.flat()>.3&&n++<900)m.step(0,0,true);
    const stop=Math.hypot(m.c.x-x,m.c.z-z);
    // Полный руль на 12 м/с: какой радиус держит машина и не крутится ли волчком.
    m=await make(model,o);for(let i=0;i<900&&m.c.v<12;i++)m.step(1);
    let drift=0,turned=0,way=0,rot=m.c.rot,last=null;
    for(let i=0;i<m.hz*2;i++){
        m.step(m.c.v<12?1:0,1);drift=Math.max(drift,m.c.drift);
        const v=m.P.body.velocity,a=Math.atan2(v.x,v.z);
        if(last!==null&&i>m.hz*.5){turned+=Math.abs(Math.atan2(Math.sin(a-last),Math.cos(a-last)));way+=m.flat()/m.hz;}
        last=a;
    }
    return {stop,launch,radius:way/Math.max(turned,1e-3),drift:drift*57.3,spun:drift>1.1};
}
module.exports={make,bench,ctx};
