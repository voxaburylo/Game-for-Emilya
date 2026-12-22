'use strict';
// Measures a car GLB and writes its entry of the `fit` table in walk/car-style.js: where the spoiler
// stands, the outline of both bumpers, the hood, the rear edge, lamps, belt line and seats.
//
//   node voxel-field/tools/car-fit.cjs coupe            print the entry
//   node voxel-field/tools/car-fit.cjs coupe --write    put it into walk/car-style.js (keeps hand-set fields)
//   node voxel-field/tools/car-fit.cjs --write          all cars
//
// The car needs its row in carSpecs (car-physics.js) and the usual node names: wheel*F / wheel*B, door*.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const walk=path.join(__dirname,'../walk');
const {THREE:T,context:c}=require('./actor-harness');
Object.assign(c,{furnitureKinds:{wallBack:[],tabletop:[],ceiling:[]},furnitureSpecial:{},performance});
if(!c.carSpec)for(const f of ['car-physics','street-cars'])vm.runInContext(fs.readFileSync(path.join(walk,f+'.js'),'utf8'),c,{filename:f});
const mm=v=>Math.round(v*1000)/1000;

async function open(model){
    const b=fs.readFileSync(path.join(walk,'city/cars',model+'.glb'));
    return (await new T.GLTFLoader().parseAsync(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength),'')).scene;
}
// Triangles of the body (and optionally the wheels) with "forward = +z" even for a car modelled backwards.
function triangles(mesh,f,pick=()=>true,kit=false){
    mesh.updateMatrixWorld(true);
    const inv=mesh.matrixWorld.clone().invert(),m=new T.Matrix4(),v=new T.Vector3(),out=[],mats=[];
    mesh.traverse(o=>{
        if(!o.isMesh||!o.visible||(o.userData.kit&&!kit)||!pick(o))return;
        const a=o.geometry.attributes.position,ix=o.geometry.index;m.multiplyMatrices(inv,o.matrixWorld);
        for(let i=0,n=ix?ix.count:a.count;i<n;i++){v.fromBufferAttribute(a,ix?ix.getX(i):i).applyMatrix4(m);out.push(v.x*f,v.y,v.z*f);if(i%3===0)mats.push(o.material.name);}
    });
    return {p:Float32Array.from(out),mats};
}
// factoryAirfoil, factoryHood, factoryPipes: parts a car comes with. Ours replace them (car-style.js), so they are not the body.
const extraOf=o=>{for(let q=o;q;q=q.parent)if(q.name.startsWith('factory'))return true;return false;};
const wheelOf=o=>{for(let q=o;q;q=q.parent)if(q.name.startsWith('wheel'))return true;return false;};
// Nearest hit of a ray. Bounds along two axes are checked first, which is enough at this size.
function caster({p,mats}){
    const n=p.length/9,B=new Float32Array(n*6);
    for(let i=0;i<n;i++)for(let k=0;k<3;k++){const a=p[i*9+k],b=p[i*9+3+k],d=p[i*9+6+k];B[i*6+k]=Math.min(a,b,d);B[i*6+3+k]=Math.max(a,b,d);}
    return (o,d,far=9)=>{
        const lo=[0,1,2].map(k=>Math.min(o[k],o[k]+d[k]*far)-1e-6),hi=[0,1,2].map(k=>Math.max(o[k],o[k]+d[k]*far)+1e-6);
        let best=far,at=-1;
        for(let i=0;i<n;i++){
            const q=i*6;if(B[q]>hi[0]||B[q+3]<lo[0]||B[q+1]>hi[1]||B[q+4]<lo[1]||B[q+2]>hi[2]||B[q+5]<lo[2])continue;
            const j=i*9,ax=p[j],ay=p[j+1],az=p[j+2],ex=p[j+3]-ax,ey=p[j+4]-ay,ez=p[j+5]-az,fx=p[j+6]-ax,fy=p[j+7]-ay,fz=p[j+8]-az;
            const px=d[1]*fz-d[2]*fy,py=d[2]*fx-d[0]*fz,pz=d[0]*fy-d[1]*fx,det=ex*px+ey*py+ez*pz;if(Math.abs(det)<1e-12)continue;
            const tx=o[0]-ax,ty=o[1]-ay,tz=o[2]-az,u=(tx*px+ty*py+tz*pz)/det;if(u<-1e-6||u>1+1e-6)continue;
            const qx=ty*ez-tz*ey,qy=tz*ex-tx*ez,qz=tx*ey-ty*ex,v=(d[0]*qx+d[1]*qy+d[2]*qz)/det;if(v<-1e-6||u+v>1+1e-6)continue;
            const t=(fx*qx+fy*qy+fz*qz)/det;if(t>1e-6&&t<best){best=t;at=i;}
        }
        if(at<0)return null;
        const j=at*9,e=[0,1,2].map(k=>p[j+3+k]-p[j+k]),g=[0,1,2].map(k=>p[j+6+k]-p[j+k]);
        const N=[e[1]*g[2]-e[2]*g[1],e[2]*g[0]-e[0]*g[2],e[0]*g[1]-e[1]*g[0]],l=Math.hypot(...N)||1;
        return {t:best,x:o[0]+d[0]*best,y:o[1]+d[1]*best,z:o[2]+d[2]*best,n:N.map(v=>v/l),mat:mats[at]};
    };
}
function hull(pts){   // upper hull in (x,z): the outline a bumper can follow without entering the body
    const s=[...pts].sort((a,b)=>a[0]-b[0]||b[1]-a[1]).filter((q,i,l)=>!i||q[0]-l[0][0]>.004),h=[];
    for(const q of s){while(h.length>1){const [a,b]=h.slice(-2);if((b[0]-a[0])*(q[1]-a[1])-(b[1]-a[1])*(q[0]-a[0])>=0)h.pop();else break;}h.push(q);}
    return h;
}
const STEPS=12,ROWS=[0,.06,.12,.18];   // samples of a bumper outline: along the car's edge / up from its lower edge

async function measure(model,old={}){
    const mesh=await open(model),spec=c.carSpec({model}),f=spec.flip?-1:1;
    const all=triangles(mesh,f,o=>!wheelOf(o)&&!extraOf(o)),ray=caster(all),box=[9,9,9,-9,-9,-9];
    for(let i=0;i<all.p.length;i++){box[i%3]=Math.min(box[i%3],all.p[i]);box[3+i%3]=Math.max(box[3+i%3],all.p[i]);}
    const wheels=mesh.children.filter(m=>m.name.startsWith('wheel')).map(m=>{const b=new T.Box3().setFromObject(m),q=b.getCenter(new T.Vector3());
        return {x:Math.abs(q.x),z:q.z*f,r:(b.max.y-b.min.y)/2,half:(b.max.x-b.min.x)/2,front:m.name.includes('F')};});
    const down=(x,z)=>{const h=ray([x,4,z],[0,-1,0]);return h&&{...h,up:Math.abs(h.n[1])};};
    const roof=down(0,-.1)?.y??box[4];
    // ---- both bumpers ----
    function bumper(s){          // s: 1 front, -1 rear
        const axle=wheels.filter(w=>w.front===(s>0)).map(w=>w.z*s).reduce((a,b)=>a+b)/2,R=wheels[0].r,half=wheels[0].half;
        const ahead=(x,y)=>{const h=ray([x,y,s*5],[0,0,-s]);return h?h.z*s:-9;};
        let far=-9;for(let y=.12;y<roof*.55;y+=.04)for(const x of [0,.25,.5])far=Math.max(far,ahead(x,y));
        // Lower edge: the first height where the middle of the bumper is near its foremost point.
        let y0=.1;while(y0<1&&Math.max(ahead(0,y0),ahead(.3,y0),ahead(.5,y0))<far-.17)y0+=.01;
        // Skid plates and tow hooks are narrower than the bumper: go up to where it spans the car.
        const track=Math.max(...wheels.map(w=>w.x+w.half)),low=y0;
        while(y0<low+.3&&Math.min(ahead(track*.62,y0+.02),ahead(-track*.62,y0+.02))<far-.33)y0+=.01;
        if(y0>=low+.3)y0=low;
        // The skirt of a sports car almost touches the road. A part there would drag, an exhaust too.
        y0=Math.max(y0,s>0?.18:.27);
        // Where the body side starts again in front of the wheel.
        let end=axle+R*.8;for(;end<far-.05;end+=.01){const h=ray([2.2,y0+.08,s*end],[-1,0,0]);if(h&&Math.abs(h.x)>track-.22)break;}
        end=Math.max(end>=far-.05?0:end+.015,axle+R*1.13+.03);if(process.env.DEBUG)console.log({s,axle,R,track,y0,far,end});
        const rows=ROWS.map(dy=>{
            const pts=[];
            for(const e of [-.02,0,.02])for(let a=0;a<=90;a+=3){
                const r=a*Math.PI/180,q=[Math.sin(r),Math.cos(r)];
                for(const side of [-1,1]){
                    const h=ray([side*q[0]*4,y0+dy+e+.005,s*(end+q[1]*4)],[-side*q[0],0,-s*q[1]],3.7);
                    if(h&&h.z*s>=end-.001)pts.push([Math.abs(h.x),h.z*s]);
                }
            }
            if(!pts.some(q=>q[0]<.45&&q[1]>end+.06))return null;
            const wide=Math.max(...pts.filter(q=>q[1]<end+.12).map(q=>q[0]),.4*track);
            const front=Math.max(...pts.filter(q=>q[0]<.4).map(q=>q[1]));
            const line=hull([[0,front],...pts.filter(q=>q[0]<=wide+.02),[wide,end]].filter(q=>q[1]>=end-.001));
            const tail=line.findIndex(q=>q[0]>=wide-1e-6);line.length=tail<0?line.length:tail+1;if(line.length<2||line.at(-1)[1]>end+.005)line.push([line.at(-1)[0]+.001,end]);
            const L=[0];for(let i=1;i<line.length;i++)L.push(L[i-1]+Math.hypot(line[i][0]-line[i-1][0],line[i][1]-line[i-1][1]));
            return Array.from({length:STEPS+1},(_,i)=>{const d=L.at(-1)*i/STEPS;let k=1;while(k<L.length-1&&L[k]<d)k++;const t=(d-L[k-1])/(L[k]-L[k-1]||1);
                return [mm(line[k-1][0]+(line[k][0]-line[k-1][0])*t),mm(line[k-1][1]+(line[k][1]-line[k-1][1])*t)];});
        });
        for(let i=0;i<rows.length;i++)rows[i]??=rows.slice(0,i).reverse().find(Boolean)||rows.find(Boolean);
        for(let i=rows.length-2;i>=0;i--)if(rows[i].at(-1)[0]<rows[i+1].at(-1)[0]*.93)rows[i]=rows[i+1];   // the edge itself may be a narrow skid plate
        // A number plate on the bumper: the part hangs below it. (No material of that name: set `plate` by hand.)
        let plate=0;for(let y=y0;y<y0+.4&&!plate;y+=.005){const h=ray([0,y,s*5],[0,0,-s]);if(h&&/^plate/i.test(h.mat))plate=mm(y);}
        return {y:mm(y0),...(plate?{plate}:{}),rows:rows.map(r=>r.flat())};
    }
    const front=bumper(1),back=bumper(-1);
    // ---- the rear deck: roof edge, boot lid or tailgate ----
    const zr=-box[2];let dz=zr;
    for(;dz>.4;dz-=.01){const h=down(.42,-dz);if(h&&h.y>roof*.6&&h.up>.93){const k=down(.42,-dz+.05);if(k&&Math.abs(k.y-h.y)<.03)break;}}
    const top=down(.42,-dz).y,bed=(()=>{const h=down(0,-dz+.35);return !h||h.y<top-.15;})();
    let deck;
    if(bed){
        // Pickup: feet on the rails of the bed, just ahead of the tailgate.
        const z=dz-.2;let x=.5,best=0;for(let q=.5;q<box[3];q+=.02){const h=down(q,-z);if(h&&h.y>top-.12&&h.up>.8){best=Math.max(best,q);x=x===.5?q:x;}}
        const y=(x+best)/2;deck={z,x:y};let flat=9;for(let q=y-.1;q<=y+.1;q+=.01){const a=down(q-.03,-z),b=down(q+.03,-z),e=a&&b&&a.y>top-.12&&b.y>top-.12?Math.abs(a.y-b.y):9;if(e<flat-.002){flat=e;deck.x=q;}}
    }else{
        // The rearmost flat spot where a mounting shoe 24 cm long still lies on the panel.
        let z=dz-.10;for(;z>.3;z-=.01){const h=[-.1,0,.1].map(e=>down(.42,-z+e));if(h.every(q=>q&&q.up>.977)&&Math.abs(h[0].y+h[2].y-2*h[1].y)<.012)break;}
        let x=.36;for(let q=.36;q<.60;q+=.02){const a=down(q-.05,-z),b=down(q+.05,-z);if(!a||!b||Math.abs(a.y-b.y)>.016)break;x=q;}
        deck={z,x:Math.min(x,.50)};
    }
    if(old.feet)deck={z:old.feet[0],x:old.feet[1]};   // hand-set place of the spoiler
    const at=(x,z)=>{const h=[down(x,z),down(-x,z)].filter(Boolean).map(q=>q.y);return h.length?h.reduce((a,b)=>a+b)/h.length:top;};
    const sx=bed?.03:.06,sz=.08,y=at(deck.x,-deck.z);
    const slope=[(at(deck.x,-deck.z+sz)-at(deck.x,-deck.z-sz))/(2*sz),(at(deck.x+sx,-deck.z)-at(deck.x-sx,-deck.z))/(2*sx)];
    // Free panel ahead of the feet, up to the rear window.
    let room=.05;for(;room<.30;room+=.01)if([deck.x-.04,deck.x,-deck.x,deck.x+.04].some(x=>{const h=down(x,-deck.z+room+.03);return !h||/glass|window|steklo|stecl/i.test(h.mat);}))break;
    // Trailing edge for the low lip: from the deck go back until the panel turns down.
    let half=0;const edge=[];
    for(let x=0;x<box[3];x+=.02){const h=down(x,-dz+.03);if(h&&h.y>top-.1)half=x;}
    half=Math.min(half,box[3]-.06);
    for(let i=0;i<=8;i++){
        const x=half*i/8*.985;let z=dz-.1,last=at(x,-z);
        for(let q=z;q<zr+.02;q+=.005){const h=down(x,-q);if(!h||h.up<(bed?.62:.93)||Math.abs(h.y-last)>.03)break;last=h.y;z=q;}
        edge.push([mm(x),mm(z),mm(at(x,-z+.004)),mm(at(x,-z+.16))]);
    }
    if(bed){
        // A tailgate has handles, seams and a hump, so the lip follows a smooth curve through its highest points.
        const pts=edge.map(([x])=>{let y=0,z=0;for(let q=dz-.12;q<zr;q+=.005){const h=Math.max(...[x,-x].map(X=>down(X,-q)?.y??0));if(h>y+.004)y=h;if(h>y-.03)z=q;}return [x,z,y];});
        const curve=k=>{let a=0,b=0,c=0,d=0;for(const q of pts){const u=q[0]*q[0];a+=u;b+=u*u;c+=q[k];d+=q[k]*u;}const n=pts.length,m=(n*d-a*c)/(n*b-a*a);return x=>(c-m*a)/n+m*x*x;};
        const Z=curve(1),Y=curve(2);for(const e of edge){e[1]=mm(Z(e[0]));e[2]=e[3]=mm(Y(e[0]));}
    }
    for(let i=1;i<8;i++){const a=edge[i-1],b=edge[i],d=edge[i+1];for(const k of [1,2,3])if(Math.abs(b[k]-(a[k]+d[k])/2)>.02)b[k]=mm((a[k]+d[k])/2);}
    // ---- hood ----
    const nose=Math.max(...front.rows[0].filter((_,i)=>i%2));
    if(process.env.DEBUG)setTimeout(()=>console.log({cowl,lip,bz,size}));let cowl=nose-.5;for(;cowl>.2;cowl-=.01){const a=at(0,cowl),b=at(0,cowl-.06);if((b-a)/.06>.42)break;}
    let lip=nose;for(;lip>cowl+.3;lip-=.01){const h=down(0,lip);if(h&&h.up>.9&&h.y>roof*.45)break;}
    const bz=Math.min((cowl+lip)/2,cowl+.42),hood=[];
    const size=Math.min(1,(lip-cowl-.02)/.60),peak=(x,z)=>Math.max(...[-.03,0,.03].flatMap(d=>[down(x+d,z),down(-x-d,z)]).filter(Boolean).map(q=>q.y));
    for(let i=0;i<5;i++)for(let j=0;j<4;j++)hood.push(mm(peak(j*.09*size,bz+(i-2)*.15*size)));
    // ---- glass, lamps, seats: first guesses, look at the pictures and correct by hand ----
    const glass=/glass|window|steklo|stecl/i,side=[];
    for(let y=.6;y<roof;y+=.01)for(const z of [.2,-.2]){const h=ray([2.2,y,z],[-1,0,0]);if(h&&glass.test(h.mat))side.push(y);}
    // The ring around a headlight lies in the plane of its glass, pushed out until nothing pokes through.
    const lamp=old.lamp?.slice(0,4)||[spec.lampX||.69,spec.lampY||.65,.05,.045];
    {
        const [x,y,w,h]=lamp,q=[];
        for(let i=0;i<16;i++)for(const k of [.8,1,1.15]){const X=Math.cos(i*Math.PI/8)*w*k,Y=Math.sin(i*Math.PI/8)*h*k,t=ray([x+X,y+Y,5],[0,0,-1]);if(t)q.push([X,Y,t.z]);}
        const top=Math.max(...q.map(p=>p[2])),near=q.filter(p=>p[2]>top-.14),sum=f=>near.reduce((a,p)=>a+f(p),0),n=near.length,mz=sum(p=>p[2])/n;
        const zx=sum(p=>p[0]*(p[2]-mz))/(sum(p=>p[0]*p[0])||1),zy=sum(p=>p[1]*(p[2]-mz))/(sum(p=>p[1]*p[1])||1);
        lamp.push(...[Math.max(...near.map(p=>p[2]-zx*p[0]-zy*p[1])),zx,zy].map(mm));
    }
    const stock=(()=>{let v;mesh.traverse(o=>{if(o.isMesh&&!o.material.map&&/kuzov|paint|body/i.test(o.material.name))v??=o.material.color.getHex();});return v;})();
    return {...(bed?{bed:1}:{}),...(stock?{stock}:{}),deck:[deck.z,y,deck.x,...slope,room].map(mm),edge,bonnet:[mm(bz),mm(at(0,bz)),mm(-(at(0,bz+.15*size)-at(0,bz-.15*size))/(.3*size)),mm(size)],hood,
        belt:mm(side.length?Math.min(...side):roof*.68),front,back,lamp,seat:[.38,mm(roof-.96),mm(-.02),mm(Math.max(.2,roof-1.18))]};
}
const flat=JSON.stringify;
const row=(m,e)=>`    ${m}:{`+Object.entries(e).map(([k,v])=>k+':'+(k==='stock'?'0x'+v.toString(16).padStart(6,'0'):flat(v).replace(/"(\w+)":/g,'$1:').replace(/([[,:-])0\./g,'$1.'))).join(',\n        ')+'}';
const START='/* car-fit:start */',END='/* car-fit:end */';
function read(){
    const src=fs.readFileSync(path.join(walk,'car-style.js'),'utf8'),a=src.indexOf(START),b=src.indexOf(END);
    return {src,a,b,table:a<0?{}:vm.runInNewContext('({'+src.slice(a+START.length,b)+'})')};
}
module.exports={extraOf,open,triangles,caster,measure,wheelOf,row,read,STEPS,ROWS,T,c};
if(require.main===module)(async()=>{
    const write=process.argv.includes('--write'),names=process.argv.slice(2).filter(s=>!s.startsWith('--'));
    const models=names.length?names:Object.keys(c.carSpecs),{src,a,b,table}=read();
    for(const m of models){
        const old=table[m]||{},now=await measure(m,old);
        // Values that only an eye can judge stay as they are; a new car gets the guess.
        const keep=Object.fromEntries(['belt','seat','stock','shell','feet'].filter(k=>old[k]!==undefined).map(k=>[k,old[k]]));
        for(const k of ['front','back'])if(old[k]?.plate)now[k]={y:now[k].y,plate:old[k].plate,rows:now[k].rows};
        table[m]={...now,...keep};
        if(!write)console.log(row(m,table[m]));else console.log(m,'measured');
    }
    if(write)fs.writeFileSync(path.join(walk,'car-style.js'),src.slice(0,a+START.length)+'\n'+Object.entries(table).map(([m,e])=>row(m,e)).join(',\n')+'\n'+src.slice(b));
})();
