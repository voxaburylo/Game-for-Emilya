// Модели парка аттракционов (Poly Haven, CC0) → walk/city/fun/models.glb: конь карусели (и он же полегче для телефона), тележка с угощением, стол.
// Запуск: node tools/fun-park-models.mjs <папка с моделями Poly Haven 1k gltf> <выходной .glb> <папка с росписью коня из tools/carousel/art.py>
// Нужны: @gltf-transform/core, extensions, functions, meshoptimizer, sharp.
// Потом: tools/ktx2-compress.sh models.glb && node tools/meshopt-compress.mjs models.glb
import {NodeIO,Document,Logger} from '@gltf-transform/core';import {ALL_EXTENSIONS} from '@gltf-transform/extensions';
import {flatten,weld,simplify,prune,dedup,join} from '@gltf-transform/functions';
import {MeshoptSimplifier} from 'meshoptimizer';import sharp from 'sharp';
const [src,out,art]=process.argv.slice(2),quiet=new Logger(Logger.Verbosity.ERROR);
const io=new NodeIO().setLogger(quiet).registerExtensions(ALL_EXTENSIONS);await MeshoptSimplifier.ready;
// [имя, модель, материал, треугольников, масштаб, размер картинки, карта нормалей]
const jobs=[
    ['horse','horse_statue_01','horse_statue_01',3000,6.6,1024,true],
    ['horseLite','horse_statue_01','horse_statue_01',1180,6.6,1024,true],
    ['cart','CoffeeCart_01','CoffeeCart_01_cart',2600,1.35,512,false],
    ['goods','CoffeeCart_01','CoffeeCart_01_props',3000,1.35,512,false],
    ['tableLegs','wooden_picnic_table','wooden_picnic_table_bottom',420,.8,512,false],
    ['tableTop','wooden_picnic_table','wooden_picnic_table_table',360,.8,512,false]
];
// Седло и поводья коня. Точки — в пространстве скачущего коня (морда к +z, вверх y); цвет — по
// пустым кускам развёртки: кожа, золото, цвет попоны (их рисует tools/carousel/art.py).
const patch={cloth:[660,100],gold:[660,300],leather:[730,680]};
function tack(pos,nor,uv,idx,fine){
    const c=Math.cos(.62),s=Math.sin(.62),raw=(x,y,z)=>[-(z*c-y*s),y*c+z*s,x];   // обратный наклон
    function sheet(rows,color){
        const base=pos.length/3,n=rows[0].length,at=(i,j)=>rows[Math.max(0,Math.min(rows.length-1,i))][Math.max(0,Math.min(n-1,j))];
        rows.forEach((row,i)=>row.forEach((q,j)=>{
            const a=at(i-1,j),b=at(i+1,j),d=at(i,j-1),e=at(i,j+1),u=b.map((v,k)=>v-a[k]),w=e.map((v,k)=>v-d[k]);
            const N=[u[1]*w[2]-u[2]*w[1],u[2]*w[0]-u[0]*w[2],u[0]*w[1]-u[1]*w[0]],l=Math.hypot(...N)||1,t=patch[color(i,j)];
            pos.push(...raw(...q));nor.push(...raw(...N.map(v=>v/l)));uv.push((t[0]+j*4)/1024,(t[1]+i*4)/1024);
            if(i&&j){const k=base+i*n+j;idx.push(k-n-1,k-n,k,k-n-1,k,k-1);}
        }));
    }
    // Седло: высокая задняя лука, впадина, передняя лука у шеста.
    const seat=[[.085,.885,.075],[.115,.842,.095],[.165,.806,.125],[.235,.793,.142],[.30,.800,.13],[.345,.835,.085],[.362,.862,.055]];
    const across=fine?[-1,-.93,-.6,-.3,0,.3,.6,.93,1]:[-1,-.55,0,.55,1],last=across.length-1;
    sheet(seat.map(([z,y,w],i)=>across.map(k=>[k*w,y-(i<2||i>4?.06:.135)*Math.pow(Math.abs(k),2.2),z])),(i,j)=>i===0||i===seat.length-1||fine&&(j===0||j===last)?'gold':'leather');
    // Поводья от удил к шесту вдоль шеи.
    for(const side of [-1,1]){
        const line=[[.045*side+.075,.765,.925],[.066*side+.03,.79,.80],[.088*side,.835,.66],[.05*side,.86,.52],[.012*side,.86,.42]];
        const rows=line.map(([x,y,z])=>[[x,y-.009,z],[x,y+.009,z]]);
        sheet(side>0?rows:rows.map(r=>r.slice().reverse()),()=>'cloth');
    }
}
const target=new Document().setLogger(quiet),buffer=target.createBuffer(),scene=target.createScene();
for(const [name,asset,matName,budget,scale,size,relief] of jobs){
    const d=(await io.read(`${src}/${asset}/${asset}.gltf`)).setLogger(quiet),r=d.getRoot();
    for(const m of r.listMeshes())for(const p of m.listPrimitives())if(p.getMaterial().getName()!==matName)p.dispose();
    await d.transform(flatten(),dedup(),join(),weld(),prune());
    const p=r.listMeshes()[0].listPrimitives()[0],before=p.getIndices().getCount()/3;
    // У статуэтки коня под ногами неровная подставка — для карусели она не нужна.
    // Ниже 16 см оставляем только оба копыта и конец хвоста, потом убираем отдельные осколки.
    if(name.startsWith('horse')){
        const P=p.getAttribute('POSITION'),I=p.getIndices().getArray(),W=r.listNodes().find(n=>n.getMesh()).getWorldMatrix();
        const at=i=>{const v=P.getElement(i,[]);return [0,1,2].map(k=>(W[k]*v[0]+W[4+k]*v[1]+W[8+k]*v[2]+W[12+k])*scale);};
        const near=(x,z,X,Z)=>Math.hypot(x-X,z-Z)<.06;
        let keep=[];
        for(let i=0;i<I.length;i+=3){
            const t=[at(I[i]),at(I[i+1]),at(I[i+2])],[x,y,z]=[0,1,2].map(k=>(t[0][k]+t[1][k]+t[2][k])/3);
            if(y>.16||y>.13&&near(x,z,.06,.125)||y>.146&&near(x,z,-.042,-.095)||y>.14&&x>.075&&z>.03)keep.push(I[i],I[i+1],I[i+2]);
        }
        const up=new Map(),key=i=>at(i).map(v=>v.toFixed(4)).join(),find=k=>{while(up.get(k)!==k)k=up.get(k);return k;},size=new Map();
        for(const i of keep)up.set(key(i),key(i));
        for(let i=0;i<keep.length;i+=3)for(const j of [1,2])up.set(find(key(keep[i])),find(key(keep[i+j])));
        for(const i of keep){const k=find(key(i));size.set(k,(size.get(k)||0)+1);}
        const main=Math.max(...size.values());keep=keep.filter(i=>size.get(find(key(i)))===main);
        p.getIndices().setArray(new Uint32Array(keep));
    }
    if(before>budget)await d.transform(simplify({simplifier:MeshoptSimplifier,ratio:budget/before,error:.06}));
    const q=r.listMeshes()[0].listPrimitives()[0],m=q.getMaterial(),M=r.listNodes().find(n=>n.getMesh()).getWorldMatrix();
    const P=q.getAttribute('POSITION'),N=q.getAttribute('NORMAL'),U=q.getAttribute('TEXCOORD_0');
    const pos=[],nor=[],uv=[];
    for(let i=0;i<P.getCount();i++){
        const v=P.getElement(i,[]),n=N.getElement(i,[]);
        for(let k=0;k<3;k++){pos.push((M[k]*v[0]+M[4+k]*v[1]+M[8+k]*v[2]+M[12+k])*scale);nor.push(M[k]*n[0]+M[4+k]*n[1]+M[8+k]*n[2]);}
        uv.push(...U.getElement(i,[]));
    }
    const index=[...q.getIndices().getArray()],horse=name.startsWith('horse');
    if(horse){for(let i=2;i<pos.length;i+=3)pos[i]+=.025;tack(pos,nor,uv,index,name==='horse');}   // хребет ровно на шесте
    const img=async t=>target.createTexture(name).setMimeType('image/png').setImage(await sharp(Buffer.from(t.getImage())).resize(size,size).removeAlpha().png().toBuffer());
    const file=async(f)=>target.createTexture(f).setMimeType('image/png').setImage(await sharp(`${art}/${f}`).png().toBuffer());
    const twin=target.getRoot().listMaterials().find(q=>name.startsWith(q.getName()));
    const mat=twin||target.createMaterial(name).setDoubleSided(name.startsWith('horse')).setBaseColorTexture(horse?await file('horse-color.png'):await img(m.getBaseColorTexture())).setMetallicFactor(0).setRoughnessFactor(.62);
    if(horse)mat.setAlphaMode('MASK').setAlphaCutoff(0);   // в прозрачности — маска росписи, иначе сжатие её выбросит
    if(!twin&&relief&&m.getNormalTexture())mat.setNormalTexture(horse?await file('horse-normal.png'):await img(m.getNormalTexture()));
    const acc=(a,t,T)=>target.createAccessor().setType(t).setArray(new T(a)).setBuffer(buffer);
    const prim=target.createPrimitive().setAttribute('POSITION',acc(pos,'VEC3',Float32Array)).setAttribute('NORMAL',acc(nor,'VEC3',Float32Array))
        .setAttribute('TEXCOORD_0',acc(uv,'VEC2',Float32Array)).setIndices(acc(index,'SCALAR',pos.length/3>65535?Uint32Array:Uint16Array)).setMaterial(mat);
    scene.addChild(target.createNode(name).setMesh(target.createMesh(name).addPrimitive(prim)));
    const lo=[9e9,9e9,9e9],hi=[-9e9,-9e9,-9e9];pos.forEach((v,i)=>{lo[i%3]=Math.min(lo[i%3],v);hi[i%3]=Math.max(hi[i%3],v);});
    console.log(name,before,'→',index.length/3,lo.map(v=>v.toFixed(2)).join(),hi.map(v=>v.toFixed(2)).join());
}
await io.write(out,target);
