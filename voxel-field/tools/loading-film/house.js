// Домик с цветами для сцены home: строится игровыми же командами в памяти стенда.
async()=>{const g=__g,e=g.earth;if(!window.__built){window.__built=1;
// Стена между камерой и героем в игре опускается; в ролике дом стоит целиком.
const whole=new Set();whole.add=()=>whole;Object.defineProperty(globalThis,'loweredWalls',{get:()=>whole,set(){}});
Object.defineProperty(e.family,'coins',{value:999999,writable:true,configurable:true});const log=[];
const st={foundation:'foundation',wall:'whiteWall',floor:'laminate-3'};
for(const part of ['foundation','walls'])for(const [a,b] of [[[-21,25],[-14,30]]]){const r=e.buildRoom({x:a[0],z:a[1]},{x:b[0],z:b[1]},st,part);log.push(part,r.reason||r.count);}
const keys=[...e.walls.entries()].map(([k,w])=>[k,w.x,w.z,w.axis,w.deck]);
const front=keys.filter(k=>k[3]==='x').sort((a,b)=>b[2]-a[2]||a[1]-b[1]);const zf=front[0][2];const f=front.filter(k=>k[2]===zf);
const side=keys.filter(k=>k[3]==='z').sort((a,b)=>b[1]-a[1]||a[2]-b[2]);const xs=side[0][1],sd=side.filter(k=>k[1]===xs);
const it=[];const put=(id,ks)=>{const c=ks[0];const m=ks.reduce((s,k)=>s+(c[3]==='x'?k[1]:k[2]),0)/ks.length;
 it.push({id,x:c[3]==='x'?m:c[1]-.5,y:c[4],z:c[3]==='x'?c[2]-.5:m,rot:c[3]==='x'?0:Math.PI/2,wall:ks.map(k=>k[0])});};
put('win_shutters_blue',[f[1]]);put('door_blue_cottage',[f[3]]);put('win_wide_white',[f[5],f[6]]);
put('win_shutters_blue',[sd[1]]);put('win_shutters_blue',[sd[4]]);
localStorage.setItem('riverside.walk.furniture.v1',JSON.stringify(it));await g.furniture.reload();
const cells=(x0,x1,z0,z1)=>{const c=[];for(let x=x0;x<=x1;x++)for(let z=z0;z<=z1;z++)c.push({x,z});return c;};
const D=(c,t)=>{const r=e.decorate(c,t);log.push(t,r.reason||r.count);};
D(cells(-18,-18,31,39),'brickPath');D(cells(-21,-19,31,31),'lavender');D(cells(-17,-14,31,31),'rose');
D(cells(-19,-19,32,39),'tulip');D(cells(-17,-17,32,39),'ranunculus');D(cells(-20,-20,34,39),'lavender');D(cells(-16,-16,32,36),'rose');D(cells(-13,-13,25,30),'meadow');
D(cells(-22,-22,25,30),'lavender');
walkRoofs.pick({style:'gable',color:'flatClay'});const ru=walkRoofs.update.bind(walkRoofs);walkRoofs.update=()=>ru(null);window.__log=log.concat(JSON.stringify(f.slice(0,2)));
}}
