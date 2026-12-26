// Пересборка walk/models/tractor.glb из фотоскана David Brown 25D (CC BY, Lassi Kaukonen).
// Скан отлично держит капот и двигатель, но шины, сиденье и руль у него гранёные и рваные,
// а картинка светилась сама (emissive) — ночью трактор горел. Здесь:
//  - капот, двигатель, крылья и диски остаются от скана, нормали сглажены;
//  - шины, сиденье и руль собраны заново в тех же размерах (посадка и колея не меняются);
//  - цвет в UASTC без квадратиков, карта нормалей (почти пустая) убрана.
// Исходник: tractor.glb из коммита d3c0e32 (WebP внутри).
// npm i @gltf-transform/core@4 @gltf-transform/extensions@4 @gltf-transform/functions@4 meshoptimizer sharp
// node tools/tractor-model.mjs исходник.glb walk/models/tractor.glb /путь/к/toktx
import {Document,NodeIO} from '@gltf-transform/core';
import {ALL_EXTENSIONS,KHRTextureBasisu,EXTMeshoptCompression} from '@gltf-transform/extensions';
import {quantize,reorder} from '@gltf-transform/functions';
import {MeshoptDecoder,MeshoptEncoder} from 'meshoptimizer';
import sharp from 'sharp';
import {execFileSync} from 'node:child_process';
import fs from 'node:fs';import os from 'node:os';import path from 'node:path';

const [input,output,toktx='toktx']=process.argv.slice(2);
await MeshoptDecoder.ready;await MeshoptEncoder.ready;
const io=new NodeIO().registerExtensions(ALL_EXTENSIONS)
    .registerDependencies({'meshopt.decoder':MeshoptDecoder,'meshopt.encoder':MeshoptEncoder});
const source=await io.read(input);

// ---------- скан в метрах игры (так же ставит модель holder() в tractor.js) ----------
const scale=.136*1.4,pos=[],uv=[],tris=[];
for(const node of source.getRoot().listNodes()){
    const w=node.getWorldMatrix();
    for(const p of node.getMesh()?.listPrimitives()||[]){
        const a=p.getAttribute('POSITION'),t=p.getAttribute('TEXCOORD_0'),base=pos.length;
        for(let i=0;i<a.getCount();i++){
            const [x,y,z]=a.getElement(i,[]);
            pos.push([0,1,2].map(k=>(w[k]*x+w[4+k]*y+w[8+k]*z+w[12+k])*scale));
            uv.push(t.getElement(i,[]));
        }
        const ix=p.getIndices().getArray();
        for(let i=0;i<ix.length;i+=3)tris.push([base+ix[i],base+ix[i+1],base+ix[i+2]]);
    }
}
const lo=[0,1,2].map(k=>pos.reduce((m,p)=>Math.min(m,p[k]),9)),hi=[0,1,2].map(k=>pos.reduce((m,p)=>Math.max(m,p[k]),-9));
const shift=[(lo[0]+hi[0])/2,lo[1],(lo[2]+hi[2])/2];
for(const p of pos)for(let k=0;k<3;k++)p[k]-=shift[k];
const corner=[lo,hi].map(p=>p.map((v,k)=>v-shift[k]));   // рамка скана: по ней игра центрирует модель

// ---------- что от скана убираем ----------
const axles={rear:{x:.813,y:.78,z:-.915,r:.76,cut:.60,in:.6},front:{x:.795,y:.523,z:1.465,r:.512,cut:.63,in:.635}};
const rim={x:-.065,y:1.69,z:-.28,r:.225,up:.418},tilt=Math.sqrt(1-rim.up**2);
const middle=t=>[0,1,2].map(k=>(pos[t[0]][k]+pos[t[1]][k]+pos[t[2]][k])/3);
const seatZone=([x,y,z])=>x>-.335&&x<.375&&z>-1.26&&z<-.5&&y>1.27&&!(x<-.24&&y>1.47&&z>-.98);
function dropped(t){
    const c=middle(t),[x,y,z]=c;
    for(const a of Object.values(axles))
        if(Math.abs(x)>a.in&&Math.hypot(y-a.y,z-a.z)<a.r+.05&&Math.max(...t.map(i=>Math.hypot(pos[i][1]-a.y,pos[i][2]-a.z)))>a.cut*a.r)return true;
    const dy=y-rim.y,dz=z-rim.z,depth=dy*tilt-dz*rim.up,d=Math.hypot(x-rim.x,dy*rim.up+dz*tilt);
    if(Math.abs(depth)<.045&&d<rim.r+.05)return true;
    return seatZone(c);
}
const keep=tris.filter(t=>!dropped(t));
const key=new Map(),weld=pos.map(p=>{const k=p.map(v=>Math.round(v*4000)).join();if(!key.has(k))key.set(k,key.size);return key.get(k);});

// Гладкие нормали через швы развёртки; ребро острее 50° остаётся ребром.
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const sub=(a,b)=>a.map((v,k)=>v-b[k]),dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const unit=a=>{const l=Math.hypot(...a)||1;return a.map(v=>v/l);};
const faceN=keep.map(t=>cross(sub(pos[t[1]],pos[t[0]]),sub(pos[t[2]],pos[t[0]])));
const around=new Map();
keep.forEach((t,f)=>t.forEach(i=>{const w=weld[i];if(!around.has(w))around.set(w,[]);around.get(w).push(f);}));
const body={p:[],n:[],uv:[],i:[]},made=new Map();
keep.forEach((t,f)=>{
    const own=unit(faceN[f]);
    for(const i of t){
        const sum=[0,0,0];
        for(const g of around.get(weld[i])){const n=faceN[g];if(dot(unit(n),own)>.5)for(let k=0;k<3;k++)sum[k]+=n[k];}
        const n=unit(sum),id=i+'/'+n.map(v=>Math.round(v*24)).join();
        if(!made.has(id)){made.set(id,body.p.length/3);body.p.push(...pos[i]);body.n.push(...n);body.uv.push(...uv[i]);}
        body.i.push(made.get(id));
    }
});

// ---------- новые детали: цвет в вершинах, без картинок ----------
const extra={p:[],n:[],c:[],i:[]};
const vert=(p,n,c)=>{extra.p.push(...p);extra.n.push(...unit(n));extra.c.push(...c,1);return extra.p.length/3-1;};
const quad=(a,b,c,d)=>extra.i.push(a,b,c,a,c,d);
const mix=(a,b,t)=>a.map((v,k)=>v+(b[k]-v)*t),hash=n=>{const s=Math.sin(n*127.1)*43758.5453;return s-Math.floor(s);};
const rubber=[.026,.026,.027],worn=[.052,.051,.050],dust=[.115,.092,.066],paint=[.32,.020,.020],steel=[.075,.07,.068];
// Тело вращения вокруг оси X. rows: [x, радиус, цвет]; острый перелом — повтор точки.
function turned(a,side,rows,seg){
    const line=[];
    rows.forEach(([x,r,c],j)=>{
        const before=rows[j-1],after=rows[j+1],n=[0,0];
        for(const [u,v] of [[before,rows[j]],[rows[j],after]]){
            if(!u||!v)continue;const dx=v[0]-u[0],dr=v[1]-u[1],l=Math.hypot(dx,dr);if(l<1e-5)continue;
            n[0]+=dr/l;n[1]+=-dx/l;
        }
        const ring=[];
        for(let i=0;i<=seg;i++){
            const t=i/seg*Math.PI*2,cy=Math.cos(t),cz=Math.sin(t),shade=.88+.24*hash(i%seg+j*31.7);
            ring.push(vert([side*(a.x+x),a.y+r*cy,a.z+r*cz],[side*n[0],n[1]*cy,n[1]*cz],c.map(v=>v*shade)));
        }
        if(line.length)for(let i=0;i<seg;i++){
            const [p,q,r2,s]=[line.at(-1)[i],ring[i],ring[i+1],line.at(-1)[i+1]];
            side>0?quad(p,q,r2,s):quad(p,s,r2,q);
        }
        line.push(ring);
    });
}
// Профиль идёт от наружного борта к внутреннему, поэтому внешняя нормаль = (dr,−dx).
function rearTyre(side){
    const a={...axles.rear},R=a.r+.008,W=.205;
    const half=[[.150,.63,steel],[.168,.655,dust],[.196,.72,mix(rubber,dust,.5)],[W,.80,rubber],[.200,.87,rubber],[.176,.915,mix(rubber,dust,.35)],[.10,.937,mix(rubber,dust,.6)],[0,.944,mix(rubber,dust,.6)]];
    const rows=[...half,...half.slice(0,-1).reverse().map(([x,r,c])=>[-x,r,c])].map(([x,r,c])=>[x,r*R,c]);
    turned(a,side,rows,40);
    // Грунтозацепы ёлочкой: вершина ёлки входит в землю первой.
    const skin=x=>{x=Math.abs(x);for(let j=half.length-1;j>3;j--){const [x0,r0]=half[j],[x1,r1]=half[j-1];if(x<=x1)return r0+(r1-r0)*(x-x0)/(x1-x0);}return .87;};
    const lugs=21,step=Math.PI*2/lugs,path=[-.012,.07,.150,.193,.209];
    for(const hand of [-1,1])for(let k=0;k<lugs;k++){
        const start=(k+(hand>0?.5:0))*step,tint=.85+.3*hash(k*7+hand),rowsOf=[];
        path.forEach((d,j)=>{
            const t=Math.max(0,d)/.209,x=hand*d,at=start-.30*t+.05*t*t;
            const base=(j===4?.80:j===3?.862:skin(x)-.012)*R,top=(j===4?.868:j===3?.957:1-.012*t*t)*R;
            const wide=(.027+.007*t)/a.r,narrow=(.019+.005*t)/a.r;
            const point=(r,o)=>[side*(a.x+x),a.y+r*Math.cos(at+o),a.z+r*Math.sin(at+o)];
            const out=j>=3?[side*hand*(j===4?1:.55),0,0]:[0,0,0];
            const dir=(o,k2)=>[out[0],Math.cos(at)*k2-Math.sin(at)*o,Math.sin(at)*k2+Math.cos(at)*o];
            const crown=mix(rubber,worn,1).map(v=>v*tint),foot=mix(rubber,dust,.55);
            rowsOf.push([vert(point(base,-wide),dir(-1,.25),foot),vert(point(top,-narrow),dir(-1,.25),rubber),
                vert(point(top,-narrow),dir(-.12,1),crown),vert(point(top,narrow),dir(.12,1),crown),
                vert(point(top,narrow),dir(1,.25),rubber),vert(point(base,wide),dir(1,.25),foot)]);
        });
        const flip=side*hand<0;
        for(let j=1;j<rowsOf.length;j++)for(const [u,v] of [[0,1],[2,3],[4,5]]){
            const p=rowsOf[j-1],q=rowsOf[j];
            flip?quad(p[u],q[u],q[v],p[v]):quad(p[u],p[v],q[v],q[u]);
        }
        for(const [row,turn] of [[rowsOf[0],1],[rowsOf.at(-1),0]])
            (flip?!turn:turn)?quad(row[0],row[5],row[3],row[2]):quad(row[0],row[2],row[3],row[5]);
    }
}
function frontTyre(side){
    const a={...axles.front},R=a.r+.006,W=.128,d=mix(rubber,dust,.7);
    const half=[[.088,.665,steel],[.100,.69,dust],[.121,.76,mix(rubber,dust,.45)],[W,.84,rubber],[.122,.91,rubber],[.106,.952,rubber],
        [.096,.967,worn],[.066,.978,worn],[.058,.95,d],[.046,.985,worn],[.022,.994,worn],[.015,.958,d],[.008,1,worn]];
    const rows=[...half,...half.slice().reverse().map(([x,r,c])=>[-x,r,c])].map(([x,r,c])=>[x,r*R,c]);
    turned(a,side,rows,36);
}
// Обод диска: ровное корыто между бортами шины. Внутри остаётся диск с болтами от скана.
function barrel(a,side,edge,bed,rows){
    const half=[[edge+.012,rows[0]],[edge+.010,rows[0]-.035],[edge-.012,rows[1]],[bed,rows[2]]];
    const line=[...half,...half.slice().reverse().map(([x,r])=>[-x,r])];
    const grime=j=>mix(paint,dust,[.10,.30,.45,.40][j<4?j:7-j]).map(v=>v*.85);
    // Видна внутренняя сторона, поэтому профиль идёт в обратную сторону.
    turned(a,side,line.map(([x,r],j)=>[x,r*a.r,grime(j)]).reverse(),32);
}
for(const side of [-1,1]){
    rearTyre(side);frontTyre(side);
    barrel(axles.rear,side,.152,.085,[.668,.61,.575]);barrel(axles.front,side,.088,.045,[.705,.645,.615]);
}

// Труба по точкам; кольцо, если closed.
function tube(points,r,color,seg=7,closed=false){
    const n=points.length,rings=[];let ref=[0,1,0];
    for(let i=0;i<n;i++){
        const a=points[closed?(i+n-1)%n:Math.max(0,i-1)],b=points[closed?(i+1)%n:Math.min(n-1,i+1)],dir=unit(sub(b,a));
        if(Math.abs(dot(ref,dir))>.95)ref=[1,0,0];
        const u=unit(cross(dir,ref)),v=cross(dir,u);ref=cross(u,dir);
        rings.push(Array.from({length:seg+1},(_,k)=>{const t=k/seg*Math.PI*2,q=[0,1,2].map(j=>u[j]*Math.cos(t)+v[j]*Math.sin(t));
            return vert(points[i].map((c,j)=>c+q[j]*r),q,color);}));
    }
    for(let i=0;i<(closed?n:n-1);i++)for(let k=0;k<seg;k++){const p=rings[i],q=rings[(i+1)%n];quad(p[k],p[k+1],q[k+1],q[k]);}
}
// Руль: ровный обод, три спицы, ступица. Всё в плоскости rim, чтобы игра нашла и крутила его.
{
    const black=[.018,.018,.019],grey=[.16,.16,.165];
    const axis=[0,tilt,-rim.up],e1=[1,0,0],e2=[0,rim.up,tilt];
    const at=(r,t,h=0)=>[0,1,2].map(k=>[rim.x,rim.y,rim.z][k]+r*(Math.cos(t)*e1[k]+Math.sin(t)*e2[k])+h*axis[k]);
    tube(Array.from({length:32},(_,i)=>at(rim.r,i/32*Math.PI*2)),.0125,black,6,true);
    for(let i=0;i<3;i++){const t=Math.PI/2+i*Math.PI*2/3;tube([at(.02,t,-.02),at(.10,t,-.013),at(rim.r-.004,t)],.0075,grey,6);}
    tube([at(0,0,-.034),at(0,0,.004)],.033,black,14);
    const c=vert(at(0,0,.010),axis,grey),ring=Array.from({length:15},(_,i)=>vert(at(.033,-i/14*Math.PI*2,.004),axis,black));
    for(let i=0;i<14;i++)extra.i.push(c,ring[i+1],ring[i]);
}
// Сиденье: стальной ковш с бортиком и тёмная подушка внутри.
{
    const smooth=(a,b,v)=>{v=Math.min(1,Math.max(0,(v-a)/(b-a)));return v*v*(3-2*v);};
    const shape=(s,t,lift)=>{   // s — от центра к краю, t — угол; 0 = нос (+Z)
        const cs=Math.sin(t),cc=Math.cos(t),q=(Math.abs(cs)**3.2+Math.abs(cc)**3.2)**(-1/3.2);
        const x=.292*s*q*cs*(1-.10*Math.max(0,cc)),z=-.865+.315*s*q*cc;
        const back=smooth(-.92,-1.16,z),edge=smooth(.6,1,s);
        return [x,1.372+lift+.16*back*(.35+.65*edge)+.05*edge*(1-Math.max(0,cc)**2)-.035*edge*Math.max(0,cc)**3,z-.05*back*edge];
    };
    function sheet(from,to,steps,lift,color,up,seg=32){
        const rings=[];
        for(let j=0;j<=steps;j++){
            const s=from+(to-from)*j/steps;
            rings.push(Array.from({length:seg+1},(_,k)=>{
                const t=k/seg*Math.PI*2,e=.004,l=v=>typeof lift==='function'?lift(v):lift,f=(a,b)=>shape(a,b,l(a));
                const S=Math.max(s,.02),du=sub(f(S+e,t),f(S-e,t)),dv=sub(f(S,t+e),f(S,t-e));
                let n=unit(cross(dv,du));if((n[1]>0)!==up)n=n.map(v=>-v);
                return vert(f(s,t),n,typeof color==='function'?color(s,t):color);
            }));
        }
        for(let j=1;j<=steps;j++)for(let k=0;k<seg;k++){const p=rings[j-1],q=rings[j];up?quad(p[k],q[k],q[k+1],p[k+1]):quad(p[k],p[k+1],q[k+1],q[k]);}
        return rings.at(-1);
    }
    const vinyl=(s,t)=>mix([.030,.027,.026],[.085,.074,.064],.55*(1-s)+.2*hash(Math.round(t*40)+s*9));
    sheet(0,.9,5,s=>.030*Math.sqrt(Math.max(0,1-(s/.905)**6)),vinyl,true);
    const top=sheet(.86,1,2,.002,paint,true),low=sheet(0,1,3,-.016,paint.map(v=>v*.55),false);
    for(let k=0;k<32;k++)quad(top[k],low[k],low[k+1],top[k+1]);
    // Стойка до коробки: раньше сиденье держалось на складках скана.
    tube([[-.10,1.10,-.72],[-.10,1.22,-.76],[-.09,1.362,-.80]],.022,steel,7);
    tube([[.10,1.10,-.72],[.10,1.22,-.76],[.09,1.362,-.80]],.022,steel,7);
}
// Рамка прежняя: по ней игра ставит модель, а размеры сидений и руля меряны от неё.
{const [a,b]=corner,i=vert(a,[0,1,0],rubber),j=vert(b,[0,1,0],rubber);extra.i.push(i,j,j);}

// ---------- картинки ----------
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'tractor-'));
const [color,,packed]=(()=>{const m=source.getRoot().listMaterials()[0];return [m.getBaseColorTexture(),0,m.getOcclusionTexture()];})();
const {data,info}=await sharp(color.getImage()).removeAlpha().raw().toBuffer({resolveWithObject:true});
const ao=await sharp(packed.getImage()).removeAlpha().raw().toBuffer();
const N=info.width*info.height,albedo=Buffer.alloc(N*3),orm=Buffer.alloc(N*3);
for(let i=0;i<N;i++){
    const c=[data[i*3],data[i*3+1],data[i*3+2]],hiC=Math.max(...c),loC=Math.min(...c),sat=(hiC-loC)/Math.max(hiC,1);
    const red=c[0]===hiC&&hiC>60?Math.min(1,Math.max(0,(sat-.09)/.14)):0;
    // Выгоревший розовый блик от вспышки — обратно в красную краску.
    const l=.3*c[0]+.59*c[1]+.11*c[2],pale=red*Math.min(1,Math.max(0,(l-55)/110)),boost=1+.75*pale;
    for(let k=0;k<3;k++)albedo[i*3+k]=Math.max(0,Math.min(255,l+(c[k]-l)*boost-(k?pale*l*.26:pale*l*.06)));
    // Сканер снял краску малиновой: синего не больше, чем зелёного, и чуть светлее.
    const [r,g,b]=albedo.subarray(i*3,i*3+3),warm=Math.min(b,g*1.02);
    albedo[i*3]=Math.min(255,r*(1+.14*red));albedo[i*3+1]=Math.min(255,g*(1-.04*red));albedo[i*3+2]=b+(warm-b)*red;
    orm[i*3]=ao[i*3];
    orm[i*3+1]=Math.round(255*(.93-.42*red-.10*(1-red)*Math.min(1,hiC/200)));   // краска блестит, грязь и чугун — нет
    orm[i*3+2]=Math.round(255*.22*(1-red));
}
const raw={raw:{width:info.width,height:info.height,channels:3}};
await sharp(albedo,raw).png().toFile(tmp+'/c.png');
await sharp(orm,raw).resize(512,512).png().toFile(tmp+'/o.png');
execFileSync(toktx,['--t2','--genmipmap','--encode','uastc','--uastc_quality','2','--uastc_rdo_l','1.5','--zcmp','18','--assign_oetf','srgb',tmp+'/c.ktx2',tmp+'/c.png']);
execFileSync(toktx,['--t2','--genmipmap','--encode','etc1s','--clevel','2','--qlevel','230','--assign_oetf','linear',tmp+'/o.ktx2',tmp+'/o.png']);

// ---------- сборка ----------
const doc=new Document(),buffer=doc.createBuffer();
doc.createExtension(KHRTextureBasisu).setRequired(true);
const tex=(name,file)=>doc.createTexture(name).setImage(new Uint8Array(fs.readFileSync(file))).setMimeType('image/ktx2');
const orms=tex('orm',tmp+'/o.ktx2');
const scan=doc.createMaterial('David_Brown_25D_tractor').setDoubleSided(true).setBaseColorTexture(tex('color',tmp+'/c.ktx2'))
    .setMetallicRoughnessTexture(orms).setOcclusionTexture(orms).setOcclusionStrength(.7).setMetallicFactor(1).setRoughnessFactor(1);
const plain=doc.createMaterial('TyreParts').setDoubleSided(true).setMetallicFactor(0).setRoughnessFactor(.8);
const attr=(type,array)=>doc.createAccessor().setType(type).setArray(new Float32Array(array)).setBuffer(buffer);
function part(name,g,material){
    const prim=doc.createPrimitive().setMaterial(material).setIndices(doc.createAccessor().setType('SCALAR').setArray(new Uint16Array(g.i)).setBuffer(buffer))
        .setAttribute('POSITION',attr('VEC3',g.p)).setAttribute('NORMAL',attr('VEC3',g.n));
    if(g.p.length/3>65535)throw Error('слишком много вершин: '+name);
    if(g.uv)prim.setAttribute('TEXCOORD_0',attr('VEC2',g.uv));
    if(g.c)prim.setAttribute('COLOR_0',attr('VEC4',g.c));
    console.log(name,'треугольников',g.i.length/3,'вершин',g.p.length/3);
    return doc.createNode(name).setMesh(doc.createMesh(name).addPrimitive(prim));
}
const root=doc.createNode('tractor').setScale([1/scale,1/scale,1/scale]).setTranslation(shift.map(v=>v/scale))
    .addChild(part('scan',body,scan)).addChild(part('parts',extra,plain));
doc.getRoot().setDefaultScene(doc.createScene('tractor').addChild(root));
await doc.transform(reorder({encoder:MeshoptEncoder,target:'size'}),quantize({quantizePosition:16,quantizeNormal:10,quantizeTexcoord:14,quantizeColor:8}));
doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({method:EXTMeshoptCompression.EncoderMethod.FILTER});
await io.write(output,doc);
fs.rmSync(tmp,{recursive:true});
console.log(output,fs.statSync(output).size);
