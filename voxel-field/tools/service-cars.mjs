// Скорая и пожарная из Gazebo Models (Nate Koenig, CC BY 3.0) → walk/city/services/{ambulance,firetruck}.glb.
// Запуск: node tools/service-cars.mjs <папка с .obj и .png> <куда писать>
// Потом: gltf-transform etc1s <файл> <файл> --quality 230
// Нужны: @gltf-transform/core, @gltf-transform/functions, sharp.
import {readFileSync} from 'node:fs';
import {Document,NodeIO} from '@gltf-transform/core';
import {weld,prune,dedup} from '@gltf-transform/functions';
import sharp from 'sharp';
const [src,out]=process.argv.slice(2);
// scale — метры игры на единицу файла (вбок, вверх, вдоль); front — куда в файле смотрит нос по y.
const cars={
    ambulance:{file:'ambulance',front:-1,scale:[.0214,.0235,.0225],wheel:.0225,},
    firetruck:{file:'fire_truck',front:1,scale:[.072,.08,.07],wheel:.08},
};
function read(file){
    const v=[],vt=[],vn=[],faces=[];let group='',mat='';
    for(const line of readFileSync(file,'utf8').split('\n')){
        const p=line.trim().split(/\s+/);
        if(p[0]==='v')v.push(p.slice(1,4).map(Number));
        else if(p[0]==='vt')vt.push(p.slice(1,3).map(Number));
        else if(p[0]==='vn')vn.push(p.slice(1,4).map(Number));
        else if(p[0]==='g')group=p[1];
        else if(p[0]==='usemtl')mat=p[1];
        else if(p[0]==='f'){
            const c=p.slice(1).map(s=>s.split('/').map(n=>+n-1));
            for(let i=1;i<c.length-1;i++)faces.push({group,mat,c:[c[0],c[i],c[i+1]]});
        }
    }
    return {v,vt,vn,faces};
}
// Картинка скорой в файле недокрашена: кузов серый, стёкла белые. Осветляем кузов, рисуем тёмные стёкла.
// У пожарной убираем значок завода с решётки.
async function atlas(name,file){
    const img=sharp(file).removeAlpha();
    if(name!=='ambulance'){
        const grille=await sharp(file).removeAlpha().extract({left:556,top:934,width:58,height:32}).toBuffer();
        return img.composite([{input:grille,left:556,top:966}]).png().toBuffer();
    }
    const {data,info}=await img.raw().toBuffer({resolveWithObject:true}),W=info.width;
    for(const [x0,y0,x1,y1,gain] of [[0,484,660,830,1.6],[566,60,925,278,2.5],[662,278,1024,480,1.9]])
        for(let y=y0;y<y1;y++)for(let i=(y*W+x0)*3;i<(y*W+x1)*3;i++)data[i]=Math.min(226,data[i]*gain);
    const glass=`<svg width="${W}" height="${W}" xmlns="http://www.w3.org/2000/svg"><defs>
        <linearGradient id="a" x1="1" x2="0"><stop stop-color="#0e161b"/><stop offset="1" stop-color="#3b4d58"/></linearGradient>
        <linearGradient id="b" x2="0" y2="1"><stop stop-color="#0e161b"/><stop offset="1" stop-color="#3b4d58"/></linearGradient></defs>
        <path d="M284 280V124L292 119L436 146L441 154L430 280Z" fill="url(#a)" stroke="#0a0d0f" stroke-width="4"/>
        <path d="M688 768H744L842 832V857H688Z" fill="url(#b)" stroke="#0a0d0f" stroke-width="3"/></svg>`;
    return sharp(data,{raw:info}).composite([{input:Buffer.from(glass)}]).png().toBuffer();
}
const io=new NodeIO();
for(const [name,K] of Object.entries(cars)){
    const {v,vt,vn,faces}=read(`${src}/${K.file}.obj`),[sx,sy,sz]=K.scale,f=K.front;
    // Файл: x вбок, y вдоль, z вверх. Игра: x вбок, y вверх, +z вперёд. Поворот, а не зеркало.
    const place=([x,y,z])=>[-f*x*sx,z*sy,f*y*sz];
    const doc=new Document(),buffer=doc.createBuffer(),scene=doc.createScene(name);
    const material=async(mat,file,size,rough)=>doc.createMaterial(mat).setRoughnessFactor(rough).setMetallicFactor(0)
        .setBaseColorTexture(doc.createTexture(mat).setMimeType('image/png').setImage(await sharp(file).resize(size,size).png().toBuffer()));
    const body=await material('ServiceBody',await atlas(name,`${src}/${K.file}.png`),1024,.36);
    const tyre=await material('ServiceWheel',`${src}/wheels_01.png`,512,.72);
    const add=(part,list,mat,at=[0,0,0],point=place,normal=([x,y,z])=>[-f*x/sx,z/sy,f*y/sz])=>{
        const pos=[],nor=[],uv=[];
        for(const t of list)for(const [a,b,c] of t.c){
            const p=point(v[a]),n=normal(vn[c]),l=Math.hypot(...n)||1;
            pos.push(p[0]-at[0],p[1]-at[1],p[2]-at[2]);nor.push(...n.map(k=>k/l));uv.push(vt[b][0],1-vt[b][1]);
        }
        const acc=(type,a)=>doc.createAccessor().setType(type).setArray(new Float32Array(a)).setBuffer(buffer);
        const prim=doc.createPrimitive().setMaterial(mat).setAttribute('POSITION',acc('VEC3',pos)).setAttribute('NORMAL',acc('VEC3',nor)).setAttribute('TEXCOORD_0',acc('VEC2',uv));
        scene.addChild(doc.createNode(part).setTranslation(at).setMesh(doc.createMesh(part).addPrimitive(prim)));
    };
    const wheels=new Map(),shell=[];
    for(const t of faces){
        if(!t.group.startsWith('Wheel')){if(t.mat!=='Firetruck_Axle')shell.push(t);continue;}
        const x=(v[t.c[0][0]][0]+v[t.c[1][0]][0]+v[t.c[2][0]][0])*-f;
        const key=t.group.replace(/_(Left|Right)$/,'')+(x>0?'L':'R');
        (wheels.get(key)||wheels.set(key,[]).get(key)).push(t);
    }
    add('body',shell,body);
    // Колёса круглые: одинаковый масштаб во все стороны, низ шины ровно на земле.
    const w=K.wheel;
    for(const [key,list] of wheels){
        const pts=list.flatMap(t=>t.c.map(c=>v[c[0]])),mid=i=>(Math.min(...pts.map(p=>p[i]))+Math.max(...pts.map(p=>p[i])))/2;
        const cx=mid(0),cy=mid(1),cz=mid(2),r=(Math.max(...pts.map(p=>p[2]))-Math.min(...pts.map(p=>p[2])))/2*w;
        const at=[-f*cx*sx,r,f*cy*sz],front=/Front/.test(key);
        add('wheel'+(front?'F':key.includes('02')?'R2':'R')+key.slice(-1),list,tyre,at,
            ([x,y,z])=>[at[0]-f*(x-cx)*w,at[1]+(z-cz)*w,at[2]+f*(y-cy)*w],([x,y,z])=>[-f*x,z,f*y]);
    }
    await doc.transform(weld(),dedup(),prune());
    await io.write(`${out}/${name}.glb`,doc);
    console.log(name,faces.length,'треугольников',[...wheels.keys()].join(' '));
}
