// Вещи сезонного парка: кофейная тележка и печка-бочка (Poly Haven, CC0) → walk/park/goods.glb.
// Запуск: node tools/season-park-goods.mjs <папка с моделями Poly Haven 1k gltf> <выходной .glb>
// Потом: tools/ktx2-compress.sh goods.glb && node tools/meshopt-compress.mjs goods.glb
import {NodeIO,Document} from '@gltf-transform/core';import {ALL_EXTENSIONS} from '@gltf-transform/extensions';
import {mergeDocuments,weld,simplify,prune,dedup,textureCompress,unpartition} from '@gltf-transform/functions';
import {MeshoptSimplifier} from 'meshoptimizer';import sharp from 'sharp';
const [src,out]=process.argv.slice(2);
const io=new NodeIO().registerExtensions(ALL_EXTENSIONS);await MeshoptSimplifier.ready;
const all=new Document(),root=all.createScene('park');
for(const [name,asset,ratio] of [['cart','CoffeeCart_01',.38],['stove','barrel_stove',.3]]){
    const d=await io.read(`${src}/${asset}/${asset}.gltf`);
    await d.transform(dedup(),weld(),simplify({simplifier:MeshoptSimplifier,ratio,error:.004}),
        textureCompress({encoder:sharp,targetFormat:'jpeg',quality:92,slots:/normal|metallic|occlusion/i,resize:[512,512]}));
    mergeDocuments(all,d);
    const scene=all.getRoot().listScenes().at(-1),group=all.createNode(name);
    for(const n of scene.listChildren())group.addChild(n);
    root.addChild(group);scene.dispose();
}
all.getRoot().setDefaultScene(root);
await all.transform(dedup(),prune(),unpartition());
await io.write(out,all);
const tris=all.getRoot().listMeshes().reduce((s,m)=>s+m.listPrimitives().reduce((t,p)=>t+p.getIndices().getCount()/3,0),0);
console.log(out,Math.round(tris),'треугольников');
