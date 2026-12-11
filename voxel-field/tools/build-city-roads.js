'use strict';
// Lays the dirt roads from the town «Центр» and from the end of the home road to every
// district, and writes them to walk/city-roads.js. Run: node voxel-field/tools/build-city-roads.js
// Roads follow the easiest ground (gentle slopes, few river crossings) and branch off
// roads that already exist, so the network is one tree without dead ends.
const fs=require('fs'),path=require('path');
const {load,WALK}=require('./harness');
const {field,plan,riverLevel,D}=load({roads:false});
const CELL=2,X0=-290,X1=300,Z0=-300,Z1=300,NX=Math.round((X1-X0)/CELL)+1,NZ=Math.round((Z1-Z0)/CELL)+1;
const idx=(i,j)=>j*NX+i,wx=i=>X0+i*CELL,wz=j=>Z0+j*CELL;
const H=new Float32Array(NX*NZ),blocked=new Uint8Array(NX*NZ);
const pad=plan.pad;
for(let j=0;j<NZ;j++)for(let i=0;i<NX;i++){
    const x=wx(i),z=wz(j),k=idx(i,j);H[k]=field.mapHeight(x,z);
    if(field.home(x,z)||!field.within(x,z))blocked[k]=1;
    if(x>pad.x0-4&&x<pad.x1-1&&z>pad.z0-4&&z<pad.z1+4)blocked[k]=1;   // keep out of the town itself
    if(H[k]>34)blocked[k]=1;
    // Not along the asphalt road: dirt roads only leave from its two ends.
    const A=plan.samples;
    for(let n=8;n<A.length-6;n+=2)if(Math.hypot(A[n].x-x,A[n].z-z)<5.5){blocked[k]=1;break;}
}
const wet=k=>H[k]<riverLevel+.4;
const cellOf=(x,z)=>[Math.round((x-X0)/CELL),Math.round((z-Z0)/CELL)];
// The network: cell -> exact point on an existing road.
const net=new Map();
function addNet(x,z,y,road){const [i,j]=cellOf(x,z);for(let a=-1;a<=1;a++)for(let b=-1;b<=1;b++){const k=idx(i+a,j+b);if(!net.has(k)||!a&&!b)net.set(k,{x,z,y,road});}}
const S=plan.street,K0=plan.key[0];
const seeds=[{x:S.x1,z:S.z,y:plan.level,road:'asphalt-east'},{x:K0[0],z:K0[1],y:K0[2],road:'asphalt-west'}];
for(const s of seeds){const [i,j]=cellOf(s.x,s.z);net.set(idx(i,j),s);blocked[idx(i,j)]=0;}
// Binary heap Dijkstra from every network cell to one target.
function route(tx,tz){
    const [ti,tj]=cellOf(tx,tz),target=idx(ti,tj);
    const dist=new Float64Array(NX*NZ).fill(Infinity),prev=new Int32Array(NX*NZ).fill(-1);
    const heap=[];const push=(k,d)=>{heap.push([d,k]);let n=heap.length-1;while(n){const p=(n-1)>>1;if(heap[p][0]<=heap[n][0])break;[heap[p],heap[n]]=[heap[n],heap[p]];n=p;}};
    const pop=()=>{const top=heap[0],last=heap.pop();if(heap.length){heap[0]=last;let n=0;for(;;){const l=2*n+1,r=l+1;let m=n;if(l<heap.length&&heap[l][0]<heap[m][0])m=l;if(r<heap.length&&heap[r][0]<heap[m][0])m=r;if(m===n)break;[heap[m],heap[n]]=[heap[n],heap[m]];n=m;}}return top;};
    for(const k of net.keys()){dist[k]=0;push(k,0);}
    const steps=[[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1],[2,1],[1,2],[-2,1],[-1,2],[2,-1],[1,-2],[-2,-1],[-1,-2]];
    while(heap.length){
        const [d,k]=pop();if(d>dist[k])continue;if(k===target)break;
        const i=k%NX,j=(k-i)/NX;
        for(const [a,b] of steps){
            const ni=i+a,nj=j+b;if(ni<0||nj<0||ni>=NX||nj>=NZ)continue;
            const n=idx(ni,nj);if(blocked[n]&&n!==target)continue;
            const len=Math.hypot(a,b)*CELL,grade=Math.abs(H[n]-H[k])/len;
            let c=len*(1+45*grade*grade+(grade>.3?40:0));
            if(wet(n))c+=wet(k)?25:45;               // a crossing costs a bridge
            if(d+c<dist[n]){dist[n]=d+c;prev[n]=k;push(n,d+c);}
        }
    }
    if(prev[target]<0&&!net.has(target))throw new Error('no route to '+tx+','+tz);
    const cells=[];for(let k=target;k>=0&&!net.has(k);k=prev[k])cells.push(k);
    const start=net.get(cells.length?prev[cells[cells.length-1]]:target);
    return {start,cells:cells.reverse()};
}
function simplify(pts,eps){
    if(pts.length<3)return pts;
    const [a,b]=[pts[0],pts[pts.length-1]];let best=0,bi=0;
    for(let i=1;i<pts.length-1;i++){
        const p=pts[i],dx=b[0]-a[0],dz=b[1]-a[1],l=Math.hypot(dx,dz)||1;
        const d=Math.abs((p[0]-a[0])*dz-(p[1]-a[1])*dx)/l;if(d>best){best=d;bi=i;}
    }
    if(best<eps)return [a,b];
    return simplify(pts.slice(0,bi+1),eps).slice(0,-1).concat(simplify(pts.slice(bi),eps));
}
function chaikin(pts,n){
    for(let r=0;r<n;r++){const o=[pts[0]];for(let i=0;i<pts.length-1;i++){const [a,b]=[pts[i],pts[i+1]];o.push([a[0]*.75+b[0]*.25,a[1]*.75+b[1]*.25],[a[0]*.25+b[0]*.75,a[1]*.25+b[1]*.75]);}o.push(pts[pts.length-1]);pts=o;}
    return pts;
}
function resample(pts,step){
    const o=[pts[0]];let carry=0;
    for(let i=0;i<pts.length-1;i++){
        const [a,b]=[pts[i],pts[i+1]],l=Math.hypot(b[0]-a[0],b[1]-a[1]);let t=step-carry;
        while(t<=l){o.push([a[0]+(b[0]-a[0])*t/l,a[1]+(b[1]-a[1])*t/l]);t+=step;}
        carry=l-(t-step);
    }
    const last=pts[pts.length-1],end=o[o.length-1];
    if(Math.hypot(last[0]-end[0],last[1]-end[1])>step*.4)o.push(last);else o[o.length-1]=last;
    return o;
}
const roads=[];
const targets=D.filter(d=>!d.home&&!d.city).map(d=>({...d,dist:Math.min(...seeds.map(s=>Math.hypot(d.x-s.x,d.z-s.z)))})).sort((a,b)=>a.dist-b.dist);
for(const d of targets){
    const {start,cells}=route(d.x,d.z);
    let pts=[[start.x,start.z],...cells.map(k=>[wx(k%NX),wz((k-k%NX)/NX)])];
    pts[pts.length-1]=[d.x,d.z];
    // Smooth out the grid's zigzags: resample finely, relax, then resample every 1.5 m.
    pts=resample(simplify(pts,1.0),1);
    for(let it=0;it<60;it++){const o=pts.map(p=>p.slice());for(let i=1;i<pts.length-1;i++){o[i][0]=pts[i][0]*.5+(pts[i-1][0]+pts[i+1][0])*.25;o[i][1]=pts[i][1]*.5+(pts[i-1][1]+pts[i+1][1])*.25;}pts=o;}
    pts=resample(pts,1.5);
    const raw=pts.map(([x,z])=>field.mapHeight(x,z));
    // Gentle profile: average the ground along the road.
    let y=raw.map((_,i)=>{let s=0,n=0;for(let k=Math.max(0,i-5);k<=Math.min(raw.length-1,i+5);k++){s+=raw[k];n++;}return s/n;});
    y[0]=start.y;
    // Bridges over every stretch of water, from dry bank to dry bank.
    const bridge=new Uint8Array(pts.length);
    for(let i=0;i<pts.length;i++){
        if(raw[i]>=riverLevel+.4||bridge[i])continue;
        let a=i,b=i;
        while(a>0&&raw[a]<riverLevel+1.1)a--;
        while(b<pts.length-1&&raw[b]<riverLevel+1.1)b++;
        const deck=Math.max(riverLevel+1.3,Math.min(raw[a],raw[b]));
        for(let k=a;k<=b;k++){bridge[k]=1;y[k]=deck;}
        // Ease the road onto the deck.
        for(let k=1;k<=6;k++){if(a-k>=0&&!bridge[a-k])y[a-k]+= (deck-y[a-k])*(1-k/7);if(b+k<pts.length&&!bridge[b+k])y[b+k]+=(deck-y[b+k])*(1-k/7);}
        i=b;
    }
    // No stretch steeper than 20%: the road cuts into hills and rides over hollows.
    for(let pass=0;pass<4;pass++)for(const dir of [1,-1]){
        for(let n=1;n<pts.length;n++){
            const i=dir>0?n:pts.length-1-n,j=i-dir;if(j<0||j>=pts.length||i===0||bridge[i])continue;
            const lim=.2*Math.hypot(pts[i][0]-pts[j][0],pts[i][1]-pts[j][1]);
            y[i]=Math.max(y[j]-lim,Math.min(y[j]+lim,y[i]));
        }
    }
    const road={to:d.name,from:start.road,pts:pts.map(([x,z],i)=>[+x.toFixed(1),+z.toFixed(1),+y[i].toFixed(2),bridge[i]])};
    roads.push(road);
    pts.forEach(([x,z],i)=>{if(i>2)addNet(x,z,y[i],d.name);});
    const runs=[];for(let i=0;i<bridge.length;i++)if(bridge[i]&&!bridge[i-1])runs.push(i);console.log('  bridge runs',runs.map(r=>{let e=r;while(bridge[e+1])e++;return (e-r+1)*1.5+'m@'+pts[r].map(v=>v.toFixed(0))}).join(' '));console.log(d.name,'from',start.road,'length',(pts.length*1.5).toFixed(0),'m','bridges',bridge.reduce((a,b)=>a+b,0));
}
const out=`'use strict';
// Grunt roads from the town and from the home road to every district. Generated by
// voxel-field/tools/build-city-roads.js: [x, z, height, on a bridge (1) or not (0)] every 1.5 m.
const cityDirtRoads=${JSON.stringify(roads).replace(/\],\[/g,'],\n[')};
`;
fs.writeFileSync(path.join(WALK,'city-roads.js'),out);
console.log('written',out.length,'bytes');
