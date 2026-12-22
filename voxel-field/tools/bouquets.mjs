// Букеты из цветочного магазина (walk/biz-crew.js) как вещи для дома: цветы из city/inside/biz-goods.glb
// в вазе из furniture/ceramic_vase_04 → furniture/<id>/<id>.glb. Одна сетка, одна картинка 512.
// Запуск из voxel-field: node tools/bouquets.mjs <папка для работы>   (нужны ktx, sharp, @gltf-transform/*)
// Потом: tools/ktx2-compress.sh и node tools/meshopt-compress.mjs для каждого файла.
import {NodeIO,Document} from '@gltf-transform/core';import {ALL_EXTENSIONS} from '@gltf-transform/extensions';
import {MeshoptDecoder} from 'meshoptimizer';import sharp from 'sharp';import fs from 'node:fs';import {execFileSync} from 'node:child_process';
const tmp=process.argv[2];fs.mkdirSync(tmp,{recursive:true});
const bouquets={bouquet_tulips:['tulipRed'],bouquet_spring:['tulipYellow','tulipPink','tulip'],bouquet_field:['narcissus','anemone2']};
await MeshoptDecoder.ready;
const io=new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({'meshopt.decoder':MeshoptDecoder});
async function source(file){
    const d=await io.read(file),r=d.getRoot(),t=r.listMaterials()[0].getBaseColorTexture(),k=`${tmp}/t.ktx2`,p=`${tmp}/t.png`;
    fs.writeFileSync(k,t.getImage());execFileSync('ktx',['extract','--transcode','rgba8',k,p]);
    const parts={};
    for(const n of r.listNodes())if(n.getMesh()){
        const q=n.getMesh().listPrimitives()[0],get=(s,m)=>{const a=q.getAttribute(s);return Array.from({length:a.getCount()},(_,i)=>a.getElement(i,[]));};
        parts[n.getName()]={pos:get('POSITION'),nor:get('NORMAL'),uv:get('TEXCOORD_0'),index:[...q.getIndices().getArray()]};
    }
    return {parts,png:fs.readFileSync(p)};
}
const goods=await source('walk/city/inside/biz-goods.glb'),vase=(await source('walk/furniture/ceramic_vase_04/ceramic_vase_04.glb'));
const bounds=(list,k)=>[Math.min(...list.map(v=>v[k])),Math.max(...list.map(v=>v[k]))];
// Поворот как в игре: rotation.set(x,y,z,'XZY') — сначала вокруг стебля, потом наклон.
const turn=([x,y,z],[ax,ay,az])=>{
    let c=Math.cos(ay),s=Math.sin(ay);[x,z]=[x*c+z*s,-x*s+z*c];c=Math.cos(az);s=Math.sin(az);[x,y]=[x*c-y*s,x*s+y*c];
    c=Math.cos(ax);s=Math.sin(ax);return [x,y*c-z*s,y*s+z*c];};
for(const [id,mix] of Object.entries(bouquets)){
    const layers=[],pos=[],nor=[],uv=[],index=[];
    async function tile(src,part,x,y,size){
        // Свой кусочек общей картинки с запасом в пиксель переносим в новую картинку.
        const m=await sharp(src.png).metadata(),[u0,u1]=bounds(part.uv,0),[v0,v1]=bounds(part.uv,1);
        const l=Math.max(0,Math.floor(u0*m.width)-1),t=Math.max(0,Math.floor(v0*m.height)-1),w=Math.min(m.width,Math.ceil(u1*m.width)+1)-l,h=Math.min(m.height,Math.ceil(v1*m.height)+1)-t;
        layers.push({input:await sharp(src.png).extract({left:l,top:t,width:w,height:h}).resize(size,size,{fit:'fill'}).png().toBuffer(),left:x,top:y});
        return ([u,v])=>[(x+(u*m.width-l)/w*size)/512,(y+(v*m.height-t)/h*size)/512];
    }
    const add=(part,map,put,rot)=>{const base=pos.length;part.pos.forEach((p,i)=>{pos.push(put(p));nor.push(rot(part.nor[i]));uv.push(map(part.uv[i]));});index.push(...part.index.map(i=>i+base));};
    const V=Object.values(vase.parts)[0],top=bounds(V.pos,1)[1],k=.2/top;
    add(V,await tile(vase,V,0,0,256),p=>p.map(c=>c*k),n=>n);
    const maps=[];for(const [i,name] of mix.entries())maps.push(await tile(goods,goods.parts[name],256*(i%2?0:1),i?256:0,256));
    for(let i=0;i<9;i++){
        const which=i%mix.length,part=goods.parts[mix[which]],a=i*2.4,lean=.13*Math.sqrt(i),[lo,hi]=bounds(part.pos,1),s=.33*(1-.05*(i%3))/(hi-lo);
        const r=[Math.sin(a)*lean,a,-Math.cos(a)*lean];
        // Низ стебля в вазе, наклон наружу от горлышка.
        add(part,maps[which],p=>{const q=turn([p[0]*s,(p[1]-lo)*s,p[2]*s],r);return [q[0],q[1]+.09,q[2]];},n=>turn(n,r));
    }
    const d=new Document(),b=d.createBuffer(),acc=(list,type)=>d.createAccessor().setType(type).setArray(new Float32Array(list.flat())).setBuffer(b);
    const image=await sharp({create:{width:512,height:512,channels:4,background:{r:90,g:110,b:60,alpha:0}}}).composite(layers).png().toBuffer();
    const mat=d.createMaterial(id).setBaseColorTexture(d.createTexture(id).setImage(image).setMimeType('image/png')).setAlphaMode('MASK').setAlphaCutoff(.5).setDoubleSided(true).setRoughnessFactor(.85).setMetallicFactor(0);
    const prim=d.createPrimitive().setMaterial(mat).setIndices(d.createAccessor().setType('SCALAR').setArray(new Uint16Array(index)).setBuffer(b))
        .setAttribute('POSITION',acc(pos,'VEC3')).setAttribute('NORMAL',acc(nor,'VEC3')).setAttribute('TEXCOORD_0',acc(uv,'VEC2'));
    d.createScene().addChild(d.createNode(id).setMesh(d.createMesh(id).addPrimitive(prim)));
    fs.mkdirSync(`walk/furniture/${id}`,{recursive:true});await io.write(`walk/furniture/${id}/${id}.glb`,d);
    console.log(id,index.length/3,'треуг.',[0,1,2].map(i=>bounds(pos,i).map(v=>v.toFixed(2)).join('…')).join(' '));
}
