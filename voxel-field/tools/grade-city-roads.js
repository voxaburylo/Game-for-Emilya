'use strict';
// Final pass AFTER tools/quarry-road.js. Work in metres on the rounded XZ samples.
// Keep every map coordinate, bridge and gate. Leave headroom for triangulation.
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const file=path.join(__dirname,'../walk/city-roads.js');
const src=fs.readFileSync(file,'utf8'),roads=vm.runInNewContext(src+';cityDirtRoads');
const dist=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
const locks=new Map(roads.map(r=>[r,new Map()]));
function lock(r,p,y,radius){
    for(const [i,q] of r.pts.entries())if(dist(p,q)<=radius)locks.get(r).set(i,y);
}
for(const r of roads){
    const s=r.pts,parent=roads.find(p=>p.to===r.from);
    for(const q of s)if(q[3])lock(r,q,q[2],4);
    // The two forks on the pine ridge are only 40 m apart. Share the cut and fill.
    // Retain the surveyed wet hollow and the dry climb above it.
    if(r.to==="Горный перевал")for(const i of [15,16,17,18])lock(r,s[i],s[i][2],0);
    if(r.from==="Горный перевал")s[0][2]=9.94;
    if(r.from==="Сосновый бор")s[0][2]=r.to==="Берег притока"?16.3:13.3;
    if(parent)lock(parent,s[0],s[0][2],6);
    lock(r,s[0],s[0][2],r.from==='asphalt-west'?11:6);
    // Shared driveways meet the network on a short level landing.
    for(const [x,z] of [[267.1,10],[52,242.3],[-23.4,-114.8]]){
        const q=s.find(v=>v[0]===x&&v[1]===z);
        if(q)lock(r,q,x===52?11.9:x<0?10.45:q[2],3);
    }
    // Two narrow city streets join the old dirt network.
    for(const p of [[94,43],[173,-1]])lock(r,p,9.3,11);
    if(r.to==='Карьер')lock(r,s.at(-1),15,12);
}
for(const r of roads){
    const s=r.pts,L=locks.get(r);
    // Feasible intervals from both directions. Never move a hard anchor.
    const lo=s.map((p,i)=>L.get(i)??-Infinity),hi=s.map((p,i)=>L.get(i)??Infinity);
    for(const dir of [1,-1])for(let m=1;m<s.length;m++){
        const i=dir>0?m:s.length-1-m,j=i-dir,budget=.116*dist(s[i],s[j]);
        lo[i]=Math.max(lo[i],lo[j]-budget);
        hi[i]=Math.min(hi[i],hi[j]+budget);
        if(lo[i]>hi[i]+1e-8)throw Error('Incompatible anchors '+r.to+' '+i);
    }
    let y=s.map((p,i)=>Math.max(lo[i],Math.min(hi[i],p[2])));
    for(let pass=0;pass<8;pass++){
        for(const dir of [1,-1])for(let m=1;m<s.length;m++){
            const i=dir>0?m:s.length-1-m,j=i-dir,budget=.116*dist(s[i],s[j]);
            y[i]=Math.max(y[j]-budget,Math.min(y[j]+budget,y[i]));
        }
        if(pass<7)y=y.map((v,i)=>i&&i<s.length-1&&!L.has(i)?(2*v+y[i-1]+y[i+1])/4:v);
    }
    s.forEach((p,i)=>{p[2]=+y[i].toFixed(3);});
}
fs.writeFileSync(file,src.slice(0,src.indexOf('const cityDirtRoads='))+'const cityDirtRoads='+JSON.stringify(roads).replace(/\],\[/g,'],\n[')+';\n');
