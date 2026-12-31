// Хаски из реалистичного волка и косуля из реалистичного оленя: те же кости и движения,
// другая шерсть (перекрашивается по месту на теле), у косули нет рогов и тоньше шея.
//
// Исходники уже лежат в игре: walk/models/wolf-real.glb (Animal Animator, CC BY 4.0) и
// walk/models/elk.glb (WildMesh 3D, CC BY 4.0).
// Нужны: npm i @gltf-transform/core@4 @gltf-transform/extensions@4 @gltf-transform/functions@4 meshoptimizer sharp
// и программа ktx из KTX-Software 4.4.
// Запуск: KTX=путь/к/ktx node tools/animal-coats.mjs husky|deer выход.glb
// После: tools/ktx2-compress.sh выход.glb && node tools/meshopt-compress.mjs выход.glb
import {NodeIO} from '@gltf-transform/core';
import {ALL_EXTENSIONS,EXTMeshoptCompression,KHRTextureBasisu} from '@gltf-transform/extensions';
import {prune,resample,simplifyPrimitive} from '@gltf-transform/functions';
import {MeshoptDecoder,MeshoptSimplifier} from 'meshoptimizer';
import sharp from 'sharp';
import {execFileSync} from 'node:child_process';
import {mkdtempSync,writeFileSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
await MeshoptDecoder.ready;await MeshoptSimplifier.ready;
const [,,kind,out,models=new URL('../walk/models/',import.meta.url).pathname]=process.argv;
const io=new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({'meshopt.decoder':MeshoptDecoder});
const doc=await io.read(models+(kind==='husky'?'wolf-real':'elk')+'.glb'),root=doc.getRoot();
const smooth=(a,b,v)=>{const t=Math.max(0,Math.min(1,(v-a)/(b-a)));return t*t*(3-2*t);},mix=(a,b,t)=>a.map((v,i)=>v+(b[i]-v)*t);
// Неровный край пятен: шерсть не бывает подстрижена по линейке.
const wave=(x,y,z)=>.5*Math.sin(x*31+z*47)+.3*Math.sin(y*59-z*23)+.2*Math.sin(z*97+y*71);

// Картинки KTX2 снова в обычные точки.
async function pixels(t,width){
    const dir=mkdtempSync(join(tmpdir(),'coat-'));
    writeFileSync(dir+'/a.ktx2',t.getImage());
    execFileSync(process.env.KTX||'ktx',['extract','--transcode','rgba8',dir+'/a.ktx2',dir+'/a.png']);
    let s=sharp(readFileSync(dir+'/a.png'));if(width)s=s.resize({width});
    const {data,info}=await s.ensureAlpha().raw().toBuffer({resolveWithObject:true});rmSync(dir,{recursive:true});
    return {data,w:info.width,h:info.height};
}
const png=p=>sharp(p.data,{raw:{width:p.w,height:p.h,channels:4}}).png().toBuffer();
async function store(t,p){t.setImage(await png(p)).setMimeType('image/png');}
// Место на теле для каждой точки картинки (рисуем треугольники в развёртке).
function places(prim,w,h){
    const P=prim.getAttribute('POSITION'),U=prim.getAttribute('TEXCOORD_0'),I=prim.getIndices().getArray(),map=new Float32Array(w*h*3).fill(NaN),a=[],b=[],c=[],p=[],q=[],r=[];
    for(let i=0;i<I.length;i+=3){
        U.getElement(I[i],a);U.getElement(I[i+1],b);U.getElement(I[i+2],c);P.getElement(I[i],p);P.getElement(I[i+1],q);P.getElement(I[i+2],r);
        const [ax,ay,bx,by,cx,cy]=[a[0]*w,a[1]*h,b[0]*w,b[1]*h,c[0]*w,c[1]*h],area=(bx-ax)*(cy-ay)-(cx-ax)*(by-ay);if(!area)continue;
        for(let y=Math.max(0,Math.floor(Math.min(ay,by,cy)-1));y<=Math.min(h-1,Math.max(ay,by,cy)+1);y++)for(let x=Math.max(0,Math.floor(Math.min(ax,bx,cx)-1));x<=Math.min(w-1,Math.max(ax,bx,cx)+1);x++){
            const s=((bx-x-.5)*(cy-y-.5)-(cx-x-.5)*(by-y-.5))/area,t=((cx-x-.5)*(ay-y-.5)-(ax-x-.5)*(cy-y-.5))/area,k=1-s-t,o=(y*w+x)*3;
            const edge=Math.min(s,t,k);if(edge<-.35||edge<0&&!Number.isNaN(map[o]))continue;
            for(let j=0;j<3;j++)map[o+j]=p[j]*s+q[j]*t+r[j]*k;
        }
    }
    return map;
}
const lum=(d,o)=>(.3*d[o]+.59*d[o+1]+.11*d[o+2])/255;
// Средний цвет вокруг точки (без чёрных полей между кусками развёртки): по нему видно отдельные волоски.
async function around(p,at,sigma){
    const a=Buffer.from(p.data),m=Buffer.alloc(p.w*p.h*3);
    for(let i=0;i<p.w*p.h;i++){const inside=!Number.isNaN(at[i*3]);for(let j=0;j<3;j++){m[i*3+j]=inside?255:0;if(!inside)a[i*4+j]=0;}a[i*4+3]=255;}
    const blur=(d,channels)=>sharp(d,{raw:{width:p.w,height:p.h,channels}}).blur(sigma).removeAlpha().raw().toBuffer();
    const [c,k]=await Promise.all([blur(a,4),blur(m,3)]);
    return i=>[0,1,2].map(j=>Math.min(255,c[i*3+j]*255/Math.max(20,k[i*3])));
}
async function repaint(prim,width,paint,wide=170){
    const t=prim.getMaterial().getBaseColorTexture(),p=await pixels(t,width),at=places(prim,p.w,p.h),near=await around(p,at,p.w/wide);
    for(let i=0;i<p.w*p.h;i++){
        const o=i*4;if(Number.isNaN(at[i*3]))continue;
        const soft=near(i),hair=Math.max(.6,Math.min(1.55,(lum(p.data,o)+.03)/(lum(soft,0)+.03)));
        const c=paint([at[i*3],at[i*3+1],at[i*3+2]],hair,[p.data[o],p.data[o+1],p.data[o+2]],(i%p.w)/p.w,Math.floor(i/p.w)/p.h,soft);
        if(c)for(let j=0;j<3;j++)p.data[o+j]=Math.max(0,Math.min(255,Math.round(c[j])));
    }
    await store(t,p);
}

if(kind==='husky'){
    const [body,fur]=root.listMeshes().flatMap(m=>m.listPrimitives());
    const dark=[52,54,60],mid=[104,106,112],white=[242,241,238];
    // Чёрно-белый хаски: тёмные спина, бока и верх хвоста, белые живот, грудь и лапы.
    const coat=([x,y,z])=>{
        const n=wave(x,y,z)*.05;
        let line=z>.42?.17+(z-.42)*.55:z<-.52?-.02:.07;           // выше линии — тёмное
        if(z<-.62)line=-.12;
        const up=smooth(line-.045,line+.045,y+n);
        const c=mix(white,mid,smooth(0,.55,up));return mix(c,dark,smooth(.45,1,up));
    };
    await repaint(body,1024,(p,hair,c,u,v)=>{
        const l=(.3*c[0]+.59*c[1]+.11*c[2]);
        if(v>.8){                                                    // пасть не трогаем, глаза — голубые
            if(u<.125)return null;
            const s=Math.max(...c)-Math.min(...c);return s>60&&c[0]>c[2]?[c[2]*.6+l*.35,l*.95,Math.min(255,l*1.45+30)]:null;
        }
        if(u>.5&&p[2]>.5){                                           // морда: белая маска уже есть, рыжину убираем
            const g=l<95?l*.62:l<165?mix([l*.62,0,0],[l*1.02,0,0],smooth(95,165,l))[0]:Math.min(240,l*1.1);
            return [g,g*1.005,g*1.02];
        }
        return coat(p).map(v=>v*hair);
    });
    const P=fur.getAttribute('POSITION'),C=fur.getAttribute('COLOR_0'),n=P.getCount(),col=new Uint8Array(n*4),e=[],q=[];
    const linear=v=>{v/=255;return v<=.04045?v/12.92:((v+.055)/1.055)**2.4;};
    for(let i=0;i<n;i++){
        P.getElement(i,e);C.getElement(i,q);
        const c=coat(e),shade=c[0]>180?1.1:.9+.2*Math.sin(i*.7)**2;
        for(let j=0;j<3;j++)col[i*4+j]=Math.max(0,Math.min(255,Math.round(255*linear(c[j])*shade)));col[i*4+3]=255;
    }
    C.setArray(col).setNormalized(true);
    fur.getMaterial().setName('HuskyFur');body.getMaterial().setName('Husky');
    // Хвост колечком: каждое звено чуть подвёрнуто вверх, во всех движениях одинаково.
    const curl=Number(process.env.CURL||.42),axis=(process.env.AXIS||'1,0,0').split(',').map(Number);
    const turn=(r,a)=>{const s=Math.sin(a/2),[bx,by,bz]=axis.map(v=>v*s),bw=Math.cos(a/2),[x,y,z,w]=r;
        return [w*bx+x*bw+y*bz-z*by,w*by-x*bz+y*bw+z*bx,w*bz+x*by-y*bx+z*bw,w*bw-x*bx-y*by-z*bz];};
    const tail=root.listNodes().filter(n=>/^Tail\d$/.test(n.getName())),amount=n=>curl*({Tail1:1.7,Tail2:1.4}[n.getName()]||1);
    for(const n of tail)n.setRotation(turn(n.getRotation(),amount(n)));
    for(const a of root.listAnimations())for(const c of a.listChannels()){
        const n=c.getTargetNode();if(!tail.includes(n)||c.getTargetPath()!=='rotation')continue;
        const o=c.getSampler().getOutput(),v=[],k=new Float32Array(o.getCount()*4);
        for(let i=0;i<o.getCount();i++)k.set(turn(o.getElement(i,v),amount(n)),i*4);
        c.getSampler().setOutput(doc.createAccessor().setType('VEC4').setArray(k).setBuffer(root.listBuffers()[0]));
    }
}else{
    for(const n of root.listNodes())if(n.getName()==='Chifre_Chifre_0')n.setMesh(null);
    const body=root.listMeshes().flatMap(m=>m.listPrimitives()).find(p=>p.getMaterial().getName()==='Body');
    // Рыжевато-бурая летняя шерсть вместо тёмной гривы; светлые горло, живот и «зеркальце» под хвостом.
    const back=[132,84,50],side=[168,112,68],light=[214,186,150],leg=[146,98,62];
    await repaint(body,1024,(p,hair,c,u,v,soft)=>{
        const [x,y,z]=p;
        if(v>.885||c[0]>c[1]*1.55&&c[2]>c[1]*.8)return null;          // пасть
        if(z<-.8&&soft[0]>185)return null;                          // белое под хвостом остаётся
        const n=wave(x,y,z)*.04;
        let to=mix(side,back,smooth(.12,.36,y+n));
        to=mix(to,leg,smooth(-.05,-.25,y+n));
        if(z<.72)to=mix(to,light,.8*smooth(.10,.0,Math.abs(x)+n*.3)*smooth(.02,-.06,y-(z>.4?(z-.4)*.9:0)+n));
        const head=z>.72,strong=head?.8:.95,l=lum(c,0)/(lum(soft,0)+.02),tone=Math.max(head?.12:.5,Math.min(1.5,l));
        if(y<-.7)to=[46,36,30];                                     // копытца
        return c.map((q,j)=>q*(1-strong)+to[j]*tone*strong);
    },28);
    // Шея без гривы тоньше, уши больше.
    const skin=root.listSkins()[0],joints=skin.listJoints(),ibm=skin.getInverseBindMatrices();
    const place=name=>{   // сустав в координатах вершин: где его матрица даёт ноль
        const i=joints.findIndex(j=>j.getName().startsWith(name)),m=ibm.getElement(i,[]);
        const [a,b,c,,d,e,f,,g,h,k,,tx,ty,tz]=m,det=a*(e*k-f*h)-d*(b*k-c*h)+g*(b*f-c*e);
        const I=[(e*k-f*h),-(b*k-c*h),(b*f-c*e),-(d*k-f*g),(a*k-c*g),-(a*f-c*d),(d*h-e*g),-(a*h-b*g),(a*e-b*d)].map(v=>v/det);
        return [-(I[0]*tx+I[3]*ty+I[6]*tz),-(I[1]*tx+I[4]*ty+I[7]*tz),-(I[2]*tx+I[5]*ty+I[8]*tz)];
    };
    const from=place('RigNeck1'),to=place('RigHead'),d=to.map((v,i)=>v-from[i]),dd=d.reduce((s,v)=>s+v*v,0);
    const ears={RigLEar:place('RigLEar1'),RigREar:place('RigREar1')};
    const P=body.getAttribute('POSITION'),J=body.getAttribute('JOINTS_0'),K=body.getAttribute('WEIGHTS_0'),p=[],j=[],w=[],moved=new Float32Array(P.getCount()*3);
    for(let i=0;i<P.getCount();i++){
        P.getElement(i,p);J.getElement(i,j);K.getElement(i,w);let head=0,ear=0,which='';
        for(let q=0;q<4;q++){const name=joints[j[q]].getName();if(/^Rig(Head|Jaw|LEar|REar)/.test(name))head+=w[q];for(const k in ears)if(name.startsWith(k)){ear+=w[q];which=k;}}
        const t=Math.max(0,Math.min(1,p.reduce((a,v,q)=>a+(v-from[q])*d[q],0)/dd)),c=from.map((v,q)=>v+d[q]*t);
        // Утончаем по месту вдоль шеи, а не по костям: верх ноги и грудь — отдельные куски сетки,
        // и если сдвинуть только один из них, на плече выступает ступенька.
        const s=.34*smooth(.12,.6,t)*(1-head),low=p[1]<c[1]?1.25:.7;
        let r=p.map((v,q)=>v+(c[q]-v)*s*low);
        if(ear){const o=ears[which];r=r.map((v,q)=>v+(v-o[q])*.55*ear);}
        moved.set(r,i*3);
    }
    if(process.env.LOG)console.log(from,to,ears);
    let most=0;for(const v of moved)most=Math.max(most,Math.abs(v));
    if(most>1)throw new Error('вершины вышли за пределы '+most);
    P.setArray(Int16Array.from(moved,v=>Math.round(v*32767))).setNormalized(true);
}
// Остальные картинки (рельеф) — тоже в обычные точки, чтобы сжать всё заново.
for(const t of root.listTextures())if(t.getMimeType()==='image/ktx2')await store(t,await pixels(t,Math.min(t.getSize()[0],kind==='deer'?1024:512)));
for(const e of root.listExtensionsUsed())if(['EXT_meshopt_compression','KHR_texture_basisu'].includes(e.extensionName))e.dispose();
await doc.transform(prune());
await io.write(out,doc);
