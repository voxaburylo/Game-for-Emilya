// Вещи общей стройки (Poly Haven, CC0) → walk/city/town-park.glb. Запуск: node tools/town-park.mjs <папка с gltf 1k> <out.glb>
import {NodeIO,Document} from '@gltf-transform/core';import {ALL_EXTENSIONS} from '@gltf-transform/extensions';
import {weld,simplify,prune,dedup,mergeDocuments,flatten,join,unpartition,textureCompress} from '@gltf-transform/functions';
import {MeshoptSimplifier} from 'meshoptimizer';import sharp from 'sharp';
await MeshoptSimplifier.ready;const [src,out]=process.argv.slice(2);
const io=new NodeIO().registerExtensions(ALL_EXTENSIONS),doc=new Document(),scene=doc.createScene();
// [имя, модель, доля треугольников, размер картинки, одна сетка из набора]
for(const [name,m,ratio,size,only] of [['horse','horse_statue_01',.3,512],['table','wooden_picnic_table',.4,512],['cement','cement_bag',1,256],
    ['lantern','wooden_lantern_01',.12,256],['stone','rock_moss_set_01',.06,512,'rock03']]){
    const d=await io.read(`${src}/${m}/${m}.gltf`);
    // Игра рисует без карты шероховатости: берём только цвет и рельеф.
    for(const x of d.getRoot().listMaterials()){x.setMetallicRoughnessTexture(null).setOcclusionTexture(null).setMetallicFactor(0).setRoughnessFactor(.9);}
    // У коня внутри есть лишние формы (morph targets): игре не нужны, а рисование пачкой ломают.
    for(const x of d.getRoot().listMeshes())for(const q of x.listPrimitives())for(const t of q.listTargets())q.removeTarget(t);
    for(const a of d.getRoot().listAnimations())a.dispose();
    if(only)for(const n of d.getRoot().listNodes())if(n.getMesh()&&!n.getName().endsWith(only))n.dispose();else if(n.getMesh())n.setTranslation([0,0,0]);
    await d.transform(flatten(),join(),weld(),simplify({simplifier:MeshoptSimplifier,ratio,error:only?.05:.004}),prune(),textureCompress({encoder:sharp,resize:[size,size],targetFormat:'png'}));
    const map=mergeDocuments(doc,d),holder=doc.createNode(name);scene.addChild(holder);
    for(const s of d.getRoot().listScenes()){const t=map.get(s);for(const n of t.listChildren()){t.removeChild(n);holder.addChild(n);}t.dispose();}
}
await doc.transform(dedup(),prune({keepLeaves:true}),unpartition());
for(const n of scene.listChildren()){let t=0;n.traverse(o=>{for(const p of o.getMesh()?.listPrimitives()||[])t+=p.getIndices().getCount()/3;});console.log(n.getName(),t,'треуг.');}
await io.write(out,doc);
