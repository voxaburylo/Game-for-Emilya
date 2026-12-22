// Вещи карьера (Poly Haven, CC0) → walk/city/quarry/props.glb: валуны, бетонные блоки, бочки, шины,
// генератор, ящик, мешок цемента, столб сетчатого забора.
// Запуск: node tools/quarry-props.mjs <папка с моделями Poly Haven 1k gltf: <имя>/m.gltf> <выходной .glb>
// Потом: tools/ktx2-compress.sh props.glb && node tools/meshopt-compress.mjs props.glb
import {NodeIO,Document} from '@gltf-transform/core';import {ALL_EXTENSIONS} from '@gltf-transform/extensions';
import {mergeDocuments,weld,simplify,prune,dedup,textureCompress,unpartition} from '@gltf-transform/functions';
import {MeshoptSimplifier} from 'meshoptimizer';import sharp from 'sharp';
const [src,out]=process.argv.slice(2);
const io=new NodeIO().registerExtensions(ALL_EXTENSIONS);await MeshoptSimplifier.ready;
const all=new Document(),root=all.createScene('quarry');
// имя, модель, сколько треугольников оставить, какие узлы взять (по умолчанию все)
const list=[['boulder','namaqualand_boulder_05',700],['block','concrete_road_barrier_02',420],
    ['barrel','Barrel_01',500],['barrel2','Barrel_02',500],['tyre','old_tyre',420],['generator','portable_generator',2200],
    ['cement','cement_bag',400],['crate','wooden_crate_02',500],
    ['post','modular_chainlink_fence',90,/^modular_chainlink_post_middle$/]];
const count=d=>d.getRoot().listMeshes().reduce((s,m)=>s+m.listPrimitives().reduce((t,p)=>t+(p.getIndices()||p.getAttribute('POSITION')).getCount()/3,0),0);
for(const [name,asset,target,only] of list){
    const d=await io.read(`${src}/${asset}/m.gltf`);
    if(only)for(const n of d.getRoot().listNodes()){if(only.test(n.getName()))n.setTranslation([0,0,0]);else n.dispose();}
    await d.transform(prune(),dedup(),weld());
    const full=count(d);
    await d.transform(simplify({simplifier:MeshoptSimplifier,ratio:Math.min(1,target/full),error:.03}),
        textureCompress({encoder:sharp,targetFormat:'jpeg',quality:92,resize:[512,512]}),
        // Рельеф мелочей с двух шагов не виден: хватает 256.
        textureCompress({encoder:sharp,targetFormat:'jpeg',quality:92,slots:/normal|metallic|occlusion|specular/i,resize:/boulder|block/.test(name)?[512,512]:[256,256]}));
    mergeDocuments(all,d);
    const scene=all.getRoot().listScenes().at(-1),group=all.createNode(name);
    for(const n of scene.listChildren())group.addChild(n);
    root.addChild(group);scene.dispose();
    console.log(name,Math.round(full),'→',Math.round(count(d)));
}
all.getRoot().setDefaultScene(root);
await all.transform(dedup(),prune(),unpartition());
await io.write(out,all);
