// Реалистичный волк для игры из модели «Gray Wolf (Northwestern Wolf) Rigged, Animated»
// (Animal Animator, CC BY 4.0, ссылка в walk/models/CREDITS.md): 271 тыс. треугольников,
// 11 кусочков и 117 костей превращаются в 2 кусочка (тело и шерсть) и около 60 костей.
//
// Нужны: npm i @gltf-transform/core@4 @gltf-transform/extensions@4 @gltf-transform/functions@4 meshoptimizer sharp
// Запуск: node tools/real-wolf.mjs gray_wolf_1k.glb walk/models/wolf-real.glb
// После: tools/ktx2-compress.sh walk/models/wolf-real.glb && node tools/meshopt-compress.mjs walk/models/wolf-real.glb
import {NodeIO} from '@gltf-transform/core';
import {ALL_EXTENSIONS} from '@gltf-transform/extensions';
import {weldPrimitive,simplifyPrimitive,joinPrimitives,prune,dedup,quantize,resample} from '@gltf-transform/functions';
import {MeshoptSimplifier} from 'meshoptimizer';
import sharp from 'sharp';
await MeshoptSimplifier.ready;

const [,,inp,out]=process.argv;
const io=new NodeIO().registerExtensions(ALL_EXTENSIONS);
const doc=await io.read(inp),root=doc.getRoot(),buffer=root.listBuffers()[0];
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const prims={eye:[],mouth:[],skin:[],head:[],fur:[]};
const holders=root.listNodes().filter(n=>n.getMesh());
for(const n of holders)for(const p of n.getMesh().listPrimitives())prims[p.getMaterial().getName().replace('Wolf_','').toLowerCase()].push(p);

// 1. Кости. Мелкие кости мордочки, холки и помощники суставов сливаем с родителями.
// Имена остальных — как у лошади (BN_L_Foot_…): по ним игра ставит лапы на землю.
const skin=root.listSkins()[0],bones=skin.listJoints(),ibm=skin.getInverseBindMatrices();
const drop=/^(tongue|lip_upper|chin|brow_|whisker|cheek|nose|nostril|snout|masseter|fold_|throat|hackle|carpus_|elbow_|shoulder_|hock_|knee_|hip_)/;
const legs={scapula:'Clavicle',upperarm:'UpperArm',forearm:'Forearm',hand:'Hand',fingers:'Toe_end',thigh:'Thing',shin:'Calf',foot:'Foot',toes:'Toe_2_end',
    ear_01:'Ear_00',ear_02:'Ear_01',eye:'Eye',eyelid_upper:'UP_Eyelid',eyelid_lower:'BT_Eyelid',
    lip_lower:'BT_Lip',lip_lower_front:'BT_Lip_front',lip_lower_back:'BT_Lip_back',lip_corner:'Lip_corner'};
const names={neck_01:'BN_Neck_00_',neck_02:'BN_Neck_01_',neck_03:'BN_Neck_02_',head:'BN_Head_00_',jaw:'BN_Jaw_',pelvis:'BN_Pelvis_',chest:'BN_Chest_',belly:'BN_Stomach_'};
const kept=bones.filter(b=>!drop.test(b.getName())&&root.listNodes().includes(b));
const slot=bones.map(b=>{while(!kept.includes(b))b=b.getParentNode();return kept.indexOf(b);});
const matrices=new Float32Array(kept.length*16);
kept.forEach((b,i)=>matrices.set(ibm.getElement(bones.indexOf(b),[]),i*16));
for(const b of bones)skin.removeJoint(b);
for(const b of kept)skin.addJoint(b);
skin.setInverseBindMatrices(doc.createAccessor().setType('MAT4').setArray(matrices).setBuffer(buffer));
for(const b of bones)if(!kept.includes(b)){for(const a of root.listAnimations())for(const c of a.listChannels())if(c.getTargetNode()===b)c.dispose();b.dispose();}
for(const b of kept){
    const raw=b.getName().replace(/_\d+$/,''),m=/^(.*)_([LR])$/.exec(raw),tail=/^tail_0(\d)$/.exec(raw);
    b.setName(tail?'Tail'+tail[1]:m?'BN_'+m[2]+'_'+legs[m[1]]+'_':names[raw]||'BN_'+raw+'_');
}

// 2. Клипы игры: стойка, «нюхает», один цикл шага (26 кадров) и галопа (14 кадров).
const clips={'01_Idle':['Idle'],'05_Sniff':['Eating'],'02_Walk':['Walk',26],'04_Gallop':['Gallop',14]};
for(const a of root.listAnimations()){
    const clip=clips[a.getName()];
    if(!clip){for(const s of a.listSamplers())s.dispose();a.dispose();continue;}
    a.setName(clip[0]);
    if(!clip[1])continue;
    const n=clip[1];
    for(const s of a.listSamplers()){
        const t=s.getInput().getArray(),src=s.getOutput(),size=src.getElementSize(),v=new Float32Array((n+1)*size),A=[],B=[];
        for(let i=0;i<=n;i++){
            const x=i%n/30;let k=0;while(k<t.length-2&&t[k+1]<x)k++;
            const f=t.length<2?0:clamp((x-t[k])/(t[k+1]-t[k]),0,1);
            src.getElement(k,A);src.getElement(Math.min(k+1,t.length-1),B);
            const flip=size===4&&A.reduce((q,y,j)=>q+y*B[j],0)<0?-1:1,e=A.map((y,j)=>y*(1-f)+B[j]*f*flip);
            if(size===4){const l=Math.hypot(...e);for(let j=0;j<4;j++)e[j]/=l;}
            v.set(e,i*size);
        }
        s.setInput(doc.createAccessor().setType('SCALAR').setArray(Float32Array.from({length:n+1},(_,i)=>i/30)).setBuffer(buffer))
            .setOutput(doc.createAccessor().setType(src.getType()).setArray(v).setBuffer(buffer)).setInterpolation('LINEAR');
    }
}

// 3. Гладкий живот: игра детская, лишние анатомические подробности убираем.
const belly=[[-.52,.60],[-.46,.55],[-.40,.525],[-.33,.507],[-.27,.512],[-.23,.512],[-.18,.50],[-.13,.472],[-.10,.40]];
const line=z=>{for(let i=1;i<belly.length;i++)if(z<belly[i][0]&&z>=belly[i-1][0]){const [a,b]=[belly[i-1],belly[i]];return b[1]+(a[1]-b[1])*(b[0]-z)/(b[0]-a[0]);}return -1;};
const below=(x,y,z)=>Math.abs(x)<(z<-.33?.042:.065)&&y>.38&&y<line(z);
{
    const position=prims.skin[0].getAttribute('POSITION'),normal=prims.skin[0].getAttribute('NORMAL'),e=[];
    for(let i=0;i<position.getCount();i++){
        position.getElement(i,e);
        if(below(...e)){position.setElement(i,[e[0],line(e[2])+(e[1]-line(e[2]))*.05+5*e[0]*e[0],e[2]]);normal.setElement(i,[0,-1,0]);}
    }
}

// 4. Шерсть: вместо 31 тыс. прядок оставляем около двух тысяч, пошире, ровно по всему телу.
const cards=[];
for(const p of prims.fur){
    const index=p.getIndices().getArray(),n=p.getAttribute('POSITION').getCount(),up=Array.from({length:n},(_,i)=>i);
    const find=x=>{while(up[x]!==x)x=up[x]=up[up[x]];return x;};
    for(let i=0;i<index.length;i+=3){up[find(index[i])]=find(index[i+1]);up[find(index[i+1])]=find(index[i+2]);}
    const groups=new Map();
    for(let i=0;i<n;i++){const k=find(i);groups.has(k)?groups.get(k).push(i):groups.set(k,[i]);}
    const get=k=>i=>p.getAttribute(k).getElement(i,[]);
    const [P,N,U,C,J,W]=['POSITION','NORMAL','TEXCOORD_0','COLOR_0','JOINTS_0','WEIGHTS_0'].map(get);
    for(const g of groups.values()){
        if(g.length!==6&&g.length!==8)continue;
        // Ряды от корня (низ картинки) к кончику, в ряду две вершины.
        const rows=new Map();for(const i of g){const v=U(i)[1].toFixed(3);rows.has(v)?rows.get(v).push(i):rows.set(v,[i]);}
        const order=[...rows].sort((a,b)=>b[0]-a[0]).map(r=>r[1].sort((a,b)=>U(a)[0]-U(b)[0]));
        if(order.some(r=>r.length!==2))continue;
        const mid=r=>P(r[0]).map((x,k)=>(x+P(r[1])[k])/2),rootAt=mid(order[0]),tip=mid(order.at(-1));
        cards.push({order,P,N,U,C,J:i=>J(i).map(j=>slot[j]),W,rootAt,length:Math.hypot(...tip.map((x,k)=>x-rootAt[k]))});
    }
}
const grid=new Map(),cell=.03,key=p=>p.map(v=>Math.floor(v/cell)).join();
for(const c of cards){const k=key(c.rootAt);grid.has(k)?grid.get(k).push(c):grid.set(k,[c]);}
// Средний цвет прядок вокруг точки (и сколько их там).
function coat(at){
    const sum=[0,0,0],g=at.map(v=>Math.floor(v/cell));let weight=0;
    for(let x=-1;x<2;x++)for(let y=-1;y<2;y++)for(let z=-1;z<2;z++)for(const c of grid.get([g[0]+x,g[1]+y,g[2]+z].join())||[]){
        const d=Math.hypot(...c.rootAt.map((v,k)=>v-at[k]));if(d>cell)continue;
        const w=(1-d/cell)**2,q=c.C(c.order[1][0]);for(let k=0;k<3;k++)sum[k]+=w*q[k];weight+=w;
    }
    return {weight,color:sum.map(v=>v/(weight||1))};
}
const boneOf=c=>kept[c.J(c.order[0][0])[0]].getName();
const spacing=c=>{
    const [x,y,z]=c.rootAt,b=boneOf(c);
    if(below(x,y-.02,z)||/Eye|Ear|Jaw|Toe|Hand/.test(b)||b==='BN_L_Foot_'||b==='BN_R_Foot_')return 0;
    if(/Head|Lip/.test(b))return z>.40?0:.02;
    if(/Tail/.test(b))return .0115;
    if(/Forearm|Calf/.test(b))return y<.42?0:.03;
    return y>.72||y<.55?.0215:.026;   // спина, грудь и живот видны на фоне неба и травы
};
let seed=7;const random=()=>(seed=seed*16807%2147483647)/2147483647;
const chosen=[];
for(const c of cards.map(c=>[c,-c.length*(.6+.4*random())]).sort((a,b)=>a[1]-b[1]).map(x=>x[0])){
    const r=c.gap=spacing(c);
    if(r&&!chosen.some(o=>Math.hypot(...o.rootAt.map((v,k)=>v-c.rootAt[k]))<Math.min(r,o.gap)))chosen.push(c);
}
const fur={POSITION:[],NORMAL:[],TEXCOORD_0:[],COLOR_0:[],JOINTS_0:[],WEIGHTS_0:[]},furIndex=[];
for(const c of chosen){
    const rows=c.order.length>3&&c.length>.05?[0,2,3]:[0,c.order.length-1],from=fur.POSITION.length/3;
    const near=coat(c.rootAt).color,shade=.85+.3*random();   // соседние прядки одного тона, без пятен
    const wide=/Tail/.test(boneOf(c))?2.3:2.1,long=1.12;
    rows.forEach((k,j)=>{
        const r=c.order[k],pos=r.map(c.P),middle=pos[0].map((x,q)=>(x+pos[1][q])/2);
        r.forEach((i,s)=>{
            fur.POSITION.push(...pos[s].map((x,q)=>{const m=middle[q];return c.rootAt[q]+(m-c.rootAt[q])*long+(x-m)*wide;}));
            fur.NORMAL.push(...c.N(i));fur.TEXCOORD_0.push(...c.U(i));fur.COLOR_0.push(...c.C(i).slice(0,3).map((v,q)=>clamp((.25*v+.75*near[q])*shade,0,1)),1);
            fur.JOINTS_0.push(...c.J(i));fur.WEIGHTS_0.push(...c.W(i));
        });
        if(!j)return;
        // Лицевая сторона прядки смотрит туда же, куда её нормаль: иначе свет ложится пятнами.
        const at=i=>fur.POSITION.slice(3*i,3*i+3),[A,B,D]=[from+2*j-2,from+2*j-1,from+2*j].map(at);
        const u=B.map((v,q)=>v-A[q]),w=D.map((v,q)=>v-A[q]),face=[u[1]*w[2]-u[2]*w[1],u[2]*w[0]-u[0]*w[2],u[0]*w[1]-u[1]*w[0]];
        const out=face.reduce((q,v,k)=>q+v*fur.NORMAL[3*(from+2*j-2)+k],0)>0;
        const [a,b,d,e]=[from+2*j-2,from+2*j-1,from+2*j,from+2*j+1];
        furIndex.push(...out?[a,b,d,d,b,e]:[a,d,b,d,e,b]);
    });
}

// 5. Тело. Под поредевшей шерстью кожа светлее прядок, поэтому подкрашиваем её их цветом.
const map=async p=>{const {data,info}=await sharp(p.getMaterial().getBaseColorTexture().getImage()).blur(6).removeAlpha().raw().toBuffer({resolveWithObject:true});return {data,w:info.width,h:info.height};};
const linear=v=>{v/=255;return v<=.04045?v/12.92:((v+.055)/1.055)**2.4;};
async function tint(p){
    const image=await map(p),n=p.getAttribute('POSITION').getCount(),color=new Float32Array(n*4).fill(1);
    for(let i=0;i<n;i++){
        const at=p.getAttribute('POSITION').getElement(i,[]),uv=p.getAttribute('TEXCOORD_0').getElement(i,[]);
        const {weight,color:near}=coat(at);
        if(!weight)continue;
        const o=3*(Math.min(image.h-1,Math.floor(uv[1]*image.h))*image.w+Math.min(image.w-1,Math.floor(uv[0]*image.w))),share=Math.min(1,weight/2);
        for(let k=0;k<3;k++)color[4*i+k]=1+share*(clamp(.8*near[k]/Math.max(.01,linear(image.data[o+k])),.12,1)-1);
    }
    p.setAttribute('COLOR_0',doc.createAccessor().setType('VEC4').setArray(color).setBuffer(buffer));
}
const cells={skin:[0,0,1024],head:[1024,0,1024],mouth:[0,1024,256],eye:[256,1024,256]},W=2048,H=1280;
const color=[],normal=[];
for(const [name,[left,top,size]] of Object.entries(cells)){
    const m=prims[name][0].getMaterial(),pad=size>256?6:2;
    const fit=image=>sharp(image).removeAlpha().resize(size-2*pad,size-2*pad,{fit:'fill'}).extend({top:pad,bottom:pad,left:pad,right:pad,extendWith:'copy'}).png().toBuffer();
    color.push({left,top,input:await fit(m.getBaseColorTexture().getImage())});normal.push({left,top,input:await fit(m.getNormalTexture().getImage())});
}
const sheet=layers=>sharp({create:{width:W,height:H,channels:3,background:{r:128,g:128,b:255}}}).composite(layers).png().toBuffer();
const material=(name,image)=>doc.createMaterial(name).setMetallicFactor(0).setRoughnessFactor(.86).setBaseColorTexture(doc.createTexture(name).setImage(image).setMimeType('image/png'));
const bodyMaterial=material('Wolf',await sheet(color)).setNormalTexture(doc.createTexture('Wolf-normal').setImage(await sheet(normal)).setMimeType('image/png'));
const furMaterial=material('WolfFur',await sharp(prims.fur[0].getMaterial().getBaseColorTexture().getImage()).resize(512,512).png().toBuffer())
    .setAlphaMode('MASK').setAlphaCutoff(.35).setDoubleSided(true);

const budget={skin:[.3,.004],head:[.075,.006],mouth:[.045,.05],eye:[.05,.05]},parts=[];
for(const [name,[left,top,size]] of Object.entries(cells))for(const p of prims[name]){
    for(const k of p.listSemantics())if(!['POSITION','NORMAL','TEXCOORD_0','JOINTS_0','WEIGHTS_0'].includes(k))p.setAttribute(k,null);
    await tint(p);
    if(name==='eye'||name==='mouth')p.getAttribute('COLOR_0').getArray().fill(1);
    const uv=p.getAttribute('TEXCOORD_0'),joint=p.getAttribute('JOINTS_0'),e=[],pad=size>256?6:2;
    for(let i=0;i<uv.getCount();i++){
        uv.getElement(i,e);uv.setElement(i,[(left+pad+e[0]*(size-2*pad))/W,(top+pad+e[1]*(size-2*pad))/H]);
        joint.setElement(i,joint.getElement(i,[]).map(j=>slot[j]));
    }
    weldPrimitive(p);
    const [ratio,error]=budget[name];
    simplifyPrimitive(p,{simplifier:MeshoptSimplifier,ratio,error});
    p.setMaterial(bodyMaterial);parts.push(p);
    console.log(name,p.getIndices().getCount()/3);
}
const furPrim=doc.createPrimitive().setMaterial(furMaterial).setIndices(doc.createAccessor().setType('SCALAR').setArray(new Uint16Array(furIndex)).setBuffer(buffer));
for(const [k,v] of Object.entries(fur))furPrim.setAttribute(k,doc.createAccessor().setType(k==='TEXCOORD_0'?'VEC2':k==='POSITION'||k==='NORMAL'?'VEC3':'VEC4')
    .setArray(k==='JOINTS_0'?new Uint8Array(v):new Float32Array(v)).setBuffer(buffer));
console.log('прядок',chosen.length,'треугольников',furIndex.length/3,'костей',kept.length);
holders[0].setMesh(doc.createMesh('Wolf').addPrimitive(joinPrimitives(parts)).addPrimitive(furPrim)).setSkin(skin);
for(const n of holders.slice(1))n.dispose();
for(const e of root.listExtensionsUsed())if(/materials/.test(e.extensionName))e.dispose();
await doc.transform(prune({keepLeaves:true}),dedup(),resample({tolerance:1e-4}),quantize({quantizeColor:8,quantizeWeight:8}));
await io.write(out,doc);
