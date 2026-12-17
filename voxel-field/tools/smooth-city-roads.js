'use strict';
// Makes the dirt roads in walk/city-roads.js comfortable for a car: no hairpin bends,
// straight run-ups to the wooden bridges, a smooth rise and fall without bumps.
// Run after build-city-roads.js: node voxel-field/tools/smooth-city-roads.js
const fs=require('fs'),path=require('path'),vm=require('vm');
const {load,WALK}=require('./harness');
const {field,riverLevel}=load({roads:false});
const file=path.join(WALK,'city-roads.js');
const ctx={};vm.createContext(ctx);
vm.runInContext(fs.readFileSync(file,'utf8')+';this.R=cityDirtRoads;',ctx);
const roads=JSON.parse(JSON.stringify(ctx.R));
const MAX_SHIFT=5,GRADE=.15,JOIN=6.5,dist=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
const dry=(x,z)=>field.mapHeight(x,z)>=riverLevel+.6&&!field.home(x,z);
function closest(line,p){
    let best=null;
    for(let i=0;i<line.length-1;i++){
        const a=line[i],b=line[i+1],dx=b[0]-a[0],dz=b[1]-a[1],l2=dx*dx+dz*dz||1;
        const t=Math.max(0,Math.min(1,((p[0]-a[0])*dx+(p[1]-a[1])*dz)/l2));
        const q=[a[0]+dx*t,a[1]+dz*t,a[2]+(b[2]-a[2])*t],d=dist(q,p);
        if(!best||d<best.d)best={d,q};
    }
    return best;
}
const done=new Map();
for(const r of roads){
    const P=r.pts.map(p=>p.slice()),n=P.length,lock=new Uint8Array(n);
    // The start stays on the road it leaves (already smoothed), the end at the district.
    const parent=done.get(r.from);
    if(parent){const c=closest(parent,P[0]);P[0]=[c.q[0],c.q[1],c.q[2],0];}
    lock[0]=lock[n-1]=1;
    // Bridges are straight: the road runs onto them along their axis for a few metres.
    for(let i=0;i<n;i++){
        if(!P[i][3]||P[i-1]?.[3])continue;
        let e=i;while(P[e+1]?.[3])e++;
        const a=P[i],b=P[e],dx=b[0]-a[0],dz=b[1]-a[1],l=Math.hypot(dx,dz)||1;
        for(let k=i;k<=e;k++){const t=e>i?(k-i)/(e-i):0;P[k][0]=a[0]+dx*t;P[k][1]=a[1]+dz*t;lock[k]=1;}
        i=e;
    }
    // Ease the bends: a soft average of the track (Gaussian, ~7 m), faded in away from the
    // fixed points (start, end, bridges) and held back wherever it would lead into water.
    const orig=P.map(p=>p.slice()),SIGMA=4.5,REACH=Math.ceil(SIGMA*3);
    const blur=(v,s,fixed)=>v.map((_,i)=>{
        let a=0,c=0;
        for(let k=-REACH;k<=REACH;k++){const j=i+k;if(j<0||j>=n)continue;const g=Math.exp(-k*k/(2*s*s));a+=v[j]*g;c+=g;}
        return a/c;
    });
    let G=orig;
    for(let pass=0;pass<2;pass++){const x=blur(G.map(p=>p[0]),SIGMA),z=blur(G.map(p=>p[1]),SIGMA);G=G.map((p,i)=>[x[i],z[i]]);}
    // Full effect a few metres away from a fixed point, none on it.
    let w=new Float64Array(n);
    for(let i=0;i<n;i++){let d=Infinity;for(let j=0;j<n;j++)if(lock[j])d=Math.min(d,Math.abs(i-j));const t=Math.min(1,d/4);w[i]=t*t*(3-2*t);}
    for(let i=0;i<n;i++){
        const o=Math.hypot(G[i][0]-orig[i][0],G[i][1]-orig[i][1]);
        if(o>MAX_SHIFT)w[i]=Math.min(w[i],MAX_SHIFT/o);
    }
    for(let round=0;round<6;round++){
        let bad=false;
        for(let i=0;i<n;i++){
            const x=orig[i][0]+(G[i][0]-orig[i][0])*w[i],z=orig[i][1]+(G[i][1]-orig[i][1])*w[i];
            if(!dry(x,z)&&dry(orig[i][0],orig[i][1])){bad=true;for(let k=-3;k<=3;k++)if(w[i+k]!==undefined)w[i+k]*=.5;}
        }
        if(!bad)break;
    }
    for(let i=0;i<n;i++)if(!lock[i]){P[i][0]=orig[i][0]+(G[i][0]-orig[i][0])*w[i];P[i][1]=orig[i][1]+(G[i][1]-orig[i][1])*w[i];}
    // The last metres before a bridge line up with it: the car drives straight onto the deck.
    for(let i=0;i<n;i++){
        if(!P[i][3]||P[i-1]?.[3])continue;
        let e=i;while(P[e+1]?.[3])e++;
        const a=P[i],b=P[e],dx=b[0]-a[0],dz=b[1]-a[1],l=Math.hypot(dx,dz)||1,ux=dx/l,uz=dz/l;
        for(const [end,dir] of [[i,-1],[e,1]])for(let k=1;k<=4;k++){
            const j=end+dir*k;if(j<=0||j>=n-1||P[j][3])break;
            const o=P[end],t=(P[j][0]-o[0])*ux+(P[j][1]-o[1])*uz,f=1-k/5;
            P[j][0]+=(o[0]+ux*t-P[j][0])*f;P[j][1]+=(o[1]+uz*t-P[j][1])*f;
        }
        i=e;
    }
    // Even spacing again (1.5 m) between the fixed points; bridges keep their own points.
    {
        const out=[];let run=[];
        const flush=()=>{
            if(run.length<2){out.push(...run);run=[];return;}
            const L=[0];for(let i=1;i<run.length;i++)L.push(L[i-1]+dist(run[i],run[i-1]));
            const total=L[L.length-1],m=Math.max(1,Math.round(total/1.5));
            for(let k=0;k<m;k++){
                const t=total*k/m;let i=1;while(i<run.length-1&&L[i]<t)i++;
                const f=(t-L[i-1])/((L[i]-L[i-1])||1),a=run[i-1],b=run[i];
                out.push([a[0]+(b[0]-a[0])*f,a[1]+(b[1]-a[1])*f,a[2],0]);
            }
            run=[];
        };
        for(let i=0;i<n;i++){
            if(P[i][3]){if(run.length){run.push(P[i]);flush();}out.push(P[i]);continue;}
            run.push(P[i]);
        }
        if(run.length){const last=run[run.length-1];flush();out.push(last);}
        // A run that ended on a bridge pushed the bridge point twice: drop repeats.
        const clean=out.filter((p,i)=>!i||dist(p,out[i-1])>.2||p[3]!==out[i-1][3]);
        P.length=0;P.push(...clean);
    }
    const N=P.length;
    // Height: the ground, averaged along the road, eased onto the bridges, no steep stretch.
    const raw=P.map((p,i)=>P[i][3]||i===0?p[2]:field.mapHeight(p[0],p[1]));
    let y=raw.slice();
    for(let pass=0;pass<3;pass++)y=y.map((v,i)=>{
        if(P[i][3]||i===0||i===N-1)return v;
        let s=0,c=0;for(let k=Math.max(0,i-5);k<=Math.min(N-1,i+5);k++){s+=y[k];c++;}return s/c;
    });
    for(let i=0;i<N;i++){
        if(!P[i][3]||P[i-1]?.[3])continue;
        let e=i;while(P[e+1]?.[3])e++;
        const deck=P[i][2];
        for(let k=1;k<=7;k++){
            if(i-k>0&&!P[i-k][3])y[i-k]+=(deck-y[i-k])*(1-k/8);
            if(e+k<N-1&&!P[e+k][3])y[e+k]+=(deck-y[e+k])*(1-k/8);
        }
        i=e;
    }
    // Where a road branches off another, both lie level side by side for the first metres:
    // the car turns off without tipping, then the branch climbs or falls gently.
    const level=new Uint8Array(N);
    if(parent)for(let i=0;i<N;i++){const c=closest(parent,P[i]);if(c.d>JOIN)break;y[i]=c.q[2];level[i]=1;}
    for(let pass=0;pass<6;pass++)for(const dir of [1,-1])for(let m=1;m<N;m++){
        const i=dir>0?m:N-1-m,j=i-dir;if(j<0||j>=N||i===0||P[i][3]||level[i])continue;
        const lim=GRADE*dist(P[i],P[j]);
        y[i]=Math.max(y[j]-lim,Math.min(y[j]+lim,y[i]));
    }
    r.pts=P.map((p,i)=>[+p[0].toFixed(1),+p[1].toFixed(1),+(p[3]?p[2]:Math.max(y[i],riverLevel+.5)).toFixed(2),p[3]]);
    done.set(r.to,r.pts);
}
const out=`'use strict';
// Grunt roads from the town and from the home road to every district. Generated by
// voxel-field/tools/build-city-roads.js, then smoothed for cars by tools/smooth-city-roads.js:
// [x, z, height, on a bridge (1) or not (0)] every 1.5 m.
const cityDirtRoads=${JSON.stringify(roads).replace(/\],\[/g,'],\n[')};
`;
fs.writeFileSync(file,out);
console.log('written',out.length,'bytes');
