// Время круга легковой машины на трассах автодрома: расчётный водитель тормозит перед поворотом по кривизне.
// node voxel-field/tools/race-laps.cjs 60 '{"race":1,"light":2,"boost":1.5}' hatchback ring ridge
// Аргументы: шагов в секунду, тюнинг (JSON), модель, трассы. A=8,10 в окружении — смелость в поворотах, м/с². WET=1 или SNOW=.9 — дождь или снег (road-grip.js); в конце — круг соперника.
const hz=+process.argv[2]||60,tune=JSON.parse(process.argv[3]||'{}'),model=process.argv[4]||'hatchback',ids=process.argv.slice(5);
const vm=require('vm'),fs=require('fs');const {load,WALK}=require('./harness');const {createCarPhysics,carSpecs}=require(WALK+'/car-physics.js');
const {field,world,ctx}=load();world.frontier=field;const st=new Map();ctx.localStorage={getItem:k=>st.get(k)??null,setItem:(k,v)=>st.set(k,v)};
for(const f of ['turned-soil.js','earth.js','prices.js'])if(fs.existsSync(WALK+'/'+f))vm.runInContext(fs.readFileSync(WALK+'/'+f,'utf8'),ctx);
const wet=+process.env.WET||0,snow=+process.env.SNOW||0;ctx.raceTraction=vm.runInNewContext(fs.readFileSync(WALK+'/car-physics.js','utf8')+';raceTraction',{Math});
vm.runInContext(fs.readFileSync(WALK+'/road-grip.js','utf8'),ctx);ctx.WorldWeather={uniforms:{wxWet:{value:wet},wxSnow:{value:snow}}};
const earth=ctx.forestEarth(world,{district:true}),tracks=vm.runInContext('raceTracks',ctx),ground=(x,z)=>field.height(x,z);
(async()=>{const C=await import(WALK+'/vendor/cannon-es.min.js');
for(const id of ids)for(const A of (process.env.A||"8,10,12").split(",").map(Number)){const t=tracks[id],L=t.line,n=L.length,s=t.grid[0];
 const k=L.map((p,i)=>{const a=L[(i-5+n)%n],b=L[(i+5)%n];let d=Math.atan2(b.tx,b.tz)-Math.atan2(a.tx,a.tz);d=Math.atan2(Math.sin(d),Math.cos(d));return Math.abs(d)/10});
 const lim=k.map(c=>Math.min(40,Math.sqrt(A/Math.max(c,1e-3))));for(let q=0;q<2;q++)for(let i=n-1;i>=0;i--)lim[i]=Math.min(lim[i],Math.sqrt(lim[(i+1)%n]**2+2*5));
 const P=createCarPhysics(C,{traction:ctx.createRoadGrip({weather:()=>({wet,snow})}),rally:ctx.raceMudAt,verge:ctx.raceVerge,ground,collision:{gather:()=>[]},ok:(x,z)=>ground(x,z)>=4.34,depth:(x,z)=>4.38-ground(x,z),soft:(x,z)=>earth.wheelSoftness(x,z),sink:(x,z)=>ctx.bogDepth(x,z,ground(x,z))});
 const flip=carSpecs[model].flip?-1:1,back=flip<0?Math.PI:0;   // модель suv смотрит назад
 const car={model,x:s.x,z:s.z,rot:s.yaw+back,hw:.91,hd:1.93,v:0,steer:0,slip:0,tune,boost:tune.boost||1};
 const wheels=[[.75,1.3,true],[-.75,1.3,true],[.75,-1.25,false],[-.75,-1.25,false]].map(([x,z,front])=>({pivot:{position:{x:x*flip,y:.31,z:z*flip}},hub:.31,radius:.31,front}));P.attach(car,wheels);
 let prog=0,li=null,off=0,vm_=0,out=0,T0=null,T1=null,db=0,tms=[];const t0=process.hrtime.bigint();let i;
 for(i=0;i<hz*150;i++){const nr=ctx.raceNear(car.x,car.z,id);if(!nr||nr.dist>9){out=1;break}
  if(li!==null){let d=nr.i-li;if(d>n/2)d-=n;if(d<-n/2)d+=n;prog+=d;}li=nr.i;if(prog>25){off=Math.max(off,nr.dist);db=Math.max(db,car.drift||0)}
  if(T0===null&&prog>=n)T0=i/hz;if(prog>=2*n){T1=i/hz;break}
  const p=L[(nr.i+Math.floor(4+Math.abs(car.v)*.35))%n];let y=Math.atan2(p.x-car.x,p.z-car.z)-car.rot-back;y=Math.atan2(Math.sin(y),Math.cos(y));
  const want=lim[(nr.i+3)%n];const br=car.v>want+1.5;vm_=Math.max(vm_,car.v);
  P.step(1/hz,car.v<want?1:0,Math.max(-1,Math.min(1,-y*2.6)),br);}
 const bot=ctx.raceOpponent(t,0);bot.advance(Infinity);console.log(id,'A',A,'соперник',(bot.ms/1000/t.laps).toFixed(1),out?'OUT@'+prog:'lap '+(T1?(T1-T0).toFixed(1):'-'),'first',T0?.toFixed(1),'vmax',(vm_*3.6).toFixed(0),'off',off.toFixed(1),'drift',(db*57.3).toFixed(0),'resc',car.rescued||0,'ms/frame',(Number(process.hrtime.bigint()-t0)/1e6/i).toFixed(2));}
})();
