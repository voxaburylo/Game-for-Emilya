// Мастерская у пенька (walk/wood-shop.js): пенёк, пила, молоток и топор Poly Haven (CC0) → один лёгкий .glb.
// Запуск из voxel-field:
//   node tools/woodshop.mjs <папка с моделями Poly Haven 1k gltf> walk/models/wood-shop.glb
// Нужны: @gltf-transform/core, extensions, functions, meshoptimizer, sharp.
// Потом: tools/ktx2-compress.sh и node tools/meshopt-compress.mjs для готового файла.
import {NodeIO} from '@gltf-transform/core';import {ALL_EXTENSIONS} from '@gltf-transform/extensions';
import {flatten,weld,simplify,prune,dedup,join,textureCompress,mergeDocuments,unpartition} from '@gltf-transform/functions';
import {MeshoptSimplifier} from 'meshoptimizer';import sharp from 'sharp';
const [src,out]=process.argv.slice(2);
// [модель, имя узла, самая длинная сторона в метрах, сколько треугольников, картинка]
const items=[['tree_stump_01','stump',.82,2600,512],['handsaw_wood','saw',.56,1300,256],
    ['wooden_hammer_01','hammer',.33,900,256],['wooden_axe_03','axe',.72,1300,256]];
await MeshoptSimplifier.ready;
const io=new NodeIO().registerExtensions(ALL_EXTENSIONS);
let all=null;
for(const [id,name,size,budget,px] of items){
    const d=await io.read(`${src}/${id}/${id}.gltf`),r=d.getRoot();
    for(const m of r.listMaterials())m.setMetallicRoughnessTexture(null).setOcclusionTexture(null).setMetallicFactor(0).setRoughnessFactor(.85);
    if(name!=='stump')for(const m of r.listMaterials())m.setNormalTexture(null);
    await d.transform(flatten(),dedup(),join(),weld(),prune());
    const count=()=>r.listMeshes().reduce((s,m)=>s+m.listPrimitives().reduce((t,p)=>t+p.getIndices().getCount()/3,0),0),before=count();
    for(let i=0;i<4&&count()>budget;i++)await d.transform(simplify({simplifier:MeshoptSimplifier,ratio:budget/count(),error:.03+.05*i}));
    const lo=[9e9,9e9,9e9],hi=[-9e9,-9e9,-9e9];
    for(const n of r.listNodes().filter(n=>n.getMesh())){const M=n.getWorldMatrix();for(const p of n.getMesh().listPrimitives()){const P=p.getAttribute('POSITION');
        for(let i=0;i<P.getCount();i++){const [x,y,z]=P.getElement(i,[]);for(let k=0;k<3;k++){const v=M[k]*x+M[4+k]*y+M[8+k]*z+M[12+k];lo[k]=Math.min(lo[k],v);hi[k]=Math.max(hi[k],v);}}}}
    // Середина дна в нуле.
    const k=size/Math.max(...hi.map((v,i)=>v-lo[i]));
    const holder=d.createNode(name).setScale([k,k,k]).setTranslation([-(lo[0]+hi[0])/2*k,-lo[1]*k,-(lo[2]+hi[2])/2*k]);
    for(const s of r.listScenes()){for(const c of s.listChildren()){s.removeChild(c);holder.addChild(c);}s.addChild(holder);}
    await d.transform(textureCompress({encoder:sharp,targetFormat:'png',resize:[px,px]}),prune());
    console.log(name,before,'→',count(),hi.map((v,i)=>((v-lo[i])*k).toFixed(2)).join('×'));
    if(!all)all=d;else mergeDocuments(all,d);
}
const [scene,...rest]=all.getRoot().listScenes();
for(const s of rest){for(const c of s.listChildren())scene.addChild(c);s.dispose();}
await all.transform(unpartition(),prune());
await io.write(out,all);
