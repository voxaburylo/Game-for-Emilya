// Склеить зверушку из нескольких кусочков (бабочка: 8 кусочков, 7 скелетов, 6 материалов)
// в один кусочек с одним скелетом и одним материалом: видеокарта рисует её за 1 раз, а не за 8.
// Разные картинки собираются в одну («атлас»), координаты картинки на модели пересчитываются.
// Потом модель упрощается (meshoptimizer) с малой допустимой ошибкой.
//
// Нужны: npm i @gltf-transform/core@4 @gltf-transform/extensions@4 @gltf-transform/functions@4
//        meshoptimizer sharp gl-matrix; ktx из KTX-Software 4.4 в PATH (распаковка KTX2).
// Запуск: node tools/merge-creature.mjs in.glb out.glb [доля_треугольников=.35] [ошибка=.002]
// После: tools/ktx2-compress.sh out.glb (картинки снова в KTX2).
import {NodeIO} from '@gltf-transform/core';
import {ALL_EXTENSIONS} from '@gltf-transform/extensions';
import {palette,dequantize,joinPrimitives,transformPrimitive,weld,simplify,prune,dedup,quantize} from '@gltf-transform/functions';
import {MeshoptSimplifier} from 'meshoptimizer';
import sharp from 'sharp';
import {mat4} from 'gl-matrix';
import {execFileSync} from 'node:child_process';
import fs from 'node:fs';import os from 'node:os';import path from 'node:path';

const [,, inp, out, ratioArg, errorArg]=process.argv;
const io=new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({'meshopt.encoder':null});
const doc=await io.read(inp);const root=doc.getRoot();
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'merge-'));

// 1. Картинки KTX2 -> PNG (иначе их не сложить в атлас).
for(const [i,t] of root.listTextures().entries()){
    if(t.getMimeType()!=='image/ktx2')continue;
    const a=path.join(tmp,i+'.ktx2'),b=path.join(tmp,i+'.png');
    fs.writeFileSync(a,t.getImage());execFileSync('ktx',['extract','--transcode','rgba8',a,b]);
    t.setImage(fs.readFileSync(b)).setMimeType('image/png');
}
for(const e of root.listExtensionsUsed())if(e.extensionName==='KHR_texture_basisu')e.dispose();
await doc.transform(dequantize());
// Общие для нескольких кусочков данные вершин — разделить, чтобы не пересчитать дважды.
const seen=new Set();
for(const m of root.listMeshes())for(const p of m.listPrimitives())for(const k of p.listSemantics()){
    const a=p.getAttribute(k);if(seen.has(a))p.setAttribute(k,a.clone());else seen.add(a);
}

// 2. Один скелет: у кусочков одни и те же кости, а «позы привязки» отличаются
// постоянной матрицей M. Переносим вершины в позу первого скелета: v' = M v.
const nodes=root.listNodes().filter(n=>n.getMesh()&&n.getSkin());
const skin=nodes[0].getSkin(),ibm0=skin.getInverseBindMatrices();
const joints=skin.listJoints(),parent=nodes[0].getParentNode();
const prims=[];
for(const n of nodes){
    const s=n.getSkin(),ibm=s.getInverseBindMatrices();
    if(s.listJoints().some((j,i)=>j!==joints[i])||n.getParentNode()!==parent)throw new Error('разные кости у '+n.getName());
    let M=null;
    for(let j=0;j<joints.length;j++){
        const m=mat4.multiply([],mat4.invert([],ibm0.getElement(j,[])),ibm.getElement(j,[]));
        if(!M)M=m;else if(m.some((v,k)=>Math.abs(v-M[k])>1e-4))throw new Error('поза привязки не сводится к одной матрице: '+n.getName());
    }
    for(const p of n.getMesh().listPrimitives()){if(s!==skin)transformPrimitive(p,M);prims.push(p);}
}

// 3. Один материал. Если картинка у всех одна — просто общий материал. Если картинок нет
// совсем (звери Quaternius: только цвета) — готовая функция palette() делает из цветов картинку.
// Иначе атлас: каждая картинка в свою клетку (с полями, чтобы цвета не смешивались),
// материал без картинки — клетка его цвета; карты нормалей — так же, пустые клетки ровные.
const verts=p=>p.getAttribute('POSITION').getCount();
if(!prims.some(p=>p.getMaterial().getBaseColorTexture()))await doc.transform(palette({min:2}));
const mats=[...new Set(prims.map(p=>p.getMaterial()))];
const main=mats.map(m=>[m,prims.filter(p=>p.getMaterial()===m).reduce((s,p)=>s+verts(p),0)]).filter(([m])=>m.getBaseColorTexture()).sort((a,b)=>b[1]-a[1])[0][0];
const textures=[...new Set(mats.map(m=>m.getBaseColorTexture()).filter(Boolean))];
if(textures.length>1){
    if(mats.some(m=>m.getMetallicRoughnessTexture()||m.getOcclusionTexture()||m.getEmissiveTexture()))throw new Error('атлас этих картинок не сделан');
    // Клетки: картинка материала (своего размера) или 64 px цвета. Раскладка полками.
    const cells=[...textures.map(t=>({t,w:t.getSize()[0],h:t.getSize()[1]})),...mats.filter(m=>!m.getBaseColorTexture()).map(m=>({m,w:64,h:64}))];
    cells.sort((a,b)=>b.h-a.h||b.w-a.w);
    const W=cells.length>1?cells[0].w+cells[1].w:cells[0].w;
    let x=0,y=0,row=0;
    for(const c of cells){if(x+c.w>W){x=0;y+=row;row=0;}c.left=x;c.top=y;x+=c.w;row=Math.max(row,c.h);}
    const H=Math.ceil((y+row)/4)*4;
    const srgb=v=>Math.round(255*(v<=.0031308?12.92*v:1.055*v**(1/2.4)-.055));
    const normalOf=new Map(mats.map(m=>[m.getBaseColorTexture()||m,m.getNormalTexture()]));
    const hasNormals=[...normalOf.values()].some(Boolean);
    const fit=async(img,c,pad)=>sharp(img).resize(c.w-2*pad,c.h-2*pad,{fit:'fill'}).extend({top:pad,bottom:pad,left:pad,right:pad,extendWith:'copy'}).png().toBuffer();
    const solid=(w,h,[r,g,b])=>sharp({create:{width:w,height:h,channels:4,background:{r,g,b,alpha:1}}}).png().toBuffer();
    const color=[],normal=[];
    for(const c of cells){
        c.pad=c.w>256?8:4;
        color.push({left:c.left,top:c.top,input:c.t?await fit(c.t.getImage(),c,c.pad):await solid(c.w,c.h,c.m.getBaseColorFactor().slice(0,3).map(srgb))});
        const n=normalOf.get(c.t||c.m);
        if(hasNormals)normal.push({left:c.left,top:c.top,input:n?await fit(n.getImage(),c,c.pad):await solid(c.w,c.h,[128,128,255])});
        (c.t||c.m).cell=c;
    }
    const sheet=async layers=>sharp({create:{width:W,height:H,channels:4,background:{r:128,g:128,b:255,alpha:1}}}).composite(layers).png().toBuffer();
    for(const p of prims){
        const m=p.getMaterial(),t=m.getBaseColorTexture(),c=(t||m).cell;
        if(!t||!p.getAttribute('TEXCOORD_0')){
            const a=new Float32Array(verts(p)*2);
            for(let i=0;i<a.length;i+=2){a[i]=(c.left+c.w/2)/W;a[i+1]=(c.top+c.h/2)/H;}
            p.setAttribute('TEXCOORD_0',doc.createAccessor().setType('VEC2').setArray(a).setBuffer(root.listBuffers()[0]));continue;
        }
        const uv=p.getAttribute('TEXCOORD_0'),e=[];
        for(let i=0;i<uv.getCount();i++){
            uv.getElement(i,e);
            if(e[0]<-.002||e[0]>1.002||e[1]<-.002||e[1]>1.002)throw new Error('картинка повторяется (uv вне 0..1): '+m.getName());
            uv.setElement(i,[(c.left+c.pad+e[0]*(c.w-2*c.pad))/W,(c.top+c.pad+e[1]*(c.h-2*c.pad))/H]);
        }
    }
    main.setBaseColorTexture(doc.createTexture('atlas').setImage(await sheet(color)).setMimeType('image/png')).setBaseColorFactor([1,1,1,1]);
    if(hasNormals)main.setNormalTexture(doc.createTexture('atlas-normal').setImage(await sheet(normal)).setMimeType('image/png')).setNormalScale(1);
}
for(const p of prims)p.setMaterial(main);

// 4. Склеить в один кусочек на первом узле, остальные узлы убрать.
const keys=p=>p.listSemantics().sort().join();
// Данные, которых нет у части кусочков (например, TANGENT), убираем у всех:
// three.js сам считает наклон карты нормалей.
const common=prims[0].listSemantics().filter(k=>prims.every(p=>p.getAttribute(k)));
for(const p of prims)for(const k of p.listSemantics())if(!common.includes(k)){console.log('убрано',k);p.setAttribute(k,null);}
if(prims.some(p=>keys(p)!==keys(prims[0])))throw new Error('разные наборы данных у вершин');
const joined=joinPrimitives(prims);
const mesh=doc.createMesh(nodes[0].getMesh().getName()).addPrimitive(joined);
nodes[0].setMesh(mesh).setSkin(skin);
for(const n of nodes.slice(1))n.dispose();

// 5. Упростить: сварить одинаковые вершины и убрать лишние треугольники.
const before=joined.getIndices().getCount()/3;
await doc.transform(
    weld(),
    simplify({simplifier:MeshoptSimplifier,ratio:+ratioArg||.35,error:+errorArg||.002}),
    prune(),dedup(),quantize());
const after=root.listMeshes()[0].listPrimitives()[0].getIndices().getCount()/3;
await io.write(out,doc);
fs.rmSync(tmp,{recursive:true});
console.log(`${path.basename(inp)}: кусочков ${prims.length} -> 1, треугольников ${before} -> ${after}`);
