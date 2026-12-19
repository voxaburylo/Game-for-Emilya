// Собирает walk/models/nature-props.glb из моделей Poly Haven (CC0).
// Нужны: npm i @gltf-transform/core@4 @gltf-transform/functions@4 @gltf-transform/extensions@4 meshoptimizer sharp@0.33
// Исходники (glTF 1k) качаются с api.polyhaven.com/files/<id>. Запуск: node nature-props.mjs <папка> <выход.glb>,
// потом tools/ktx2-compress.sh <выход.glb>.
// Каждый вариант: один узел исходника, опора внизу по центру, упрощённая сетка,
// картинки уменьшены; у мелких растений без карты нормалей.
import {NodeIO} from '@gltf-transform/core';
import {ALL_EXTENSIONS} from '@gltf-transform/extensions';
import {center,flatten,weld,simplify,prune,dedup,textureCompress,join} from '@gltf-transform/functions';
import {MeshoptSimplifier} from 'meshoptimizer';
import sharp from 'sharp';
import fs from 'node:fs';

const [src,out]=process.argv.slice(2);
// name, source asset, node, triangle budget, texture size, keep normal map
export const VARIANTS=[
  ['moss_rock_a','rock_moss_set_01','rock_moss_set_01_rock03',1400,512,true],
  ['moss_rock_b','rock_moss_set_01','rock_moss_set_01_rock06',1600,512,true],
  ['moss_rock_c','rock_moss_set_02','rock_moss_set_02_rock08',900,512,true],
  ['moss_rock_d','rock_moss_set_02','rock_moss_set_02_rock12',900,512,true],
  ['stump_a','tree_stump_01','tree_stump_01',1600,512,true],
  ['stump_b','tree_stump_02','tree_stump_02',1600,512,true],
  ['log','dead_tree_trunk','dead_tree_trunk',1800,512,true],
  ['branches','dry_branches_medium_01','dry_branches_medium_01_a',500,256,false],
  ['fern_a','fern_02','fern_02_b',1000,512,false],
  ['fern_b','fern_02','fern_02_c',1000,512,false],
  ['nettle','nettle_plant','nettle_plant_tall_a_LOD0',700,512,false],
  ['periwinkle','periwinkle_plant','periwinkle_plant_04_LOD0',2000,512,false],
  ['dandelion_a','dandelion_01','dandelion_01_c_LOD0',600,512,false],
  ['celandine_a','celandine_01','celandine_01_a_LOD0',622,512,false],
  ['celandine_b','celandine_01','celandine_01_c_LOD0',700,512,false],
  ['weed','weed_plant_02','weed_plant_02_a_LOD0',600,256,false],
];
const io=new NodeIO().registerExtensions(ALL_EXTENSIONS);
await MeshoptSimplifier.ready;
const docs=[];
for(const [name,asset,nodeName,budget,size,normals] of VARIANTS){
  const doc=await io.read(`${src}/${asset}/${asset}.gltf`);
  const root=doc.getRoot();
  await doc.transform(flatten());
  for(const n of root.listNodes()){
    if(n.getName()===nodeName){n.setTranslation([0,0,0]);n.setName(name);n.getMesh().setName(name);}
    else n.dispose();
  }
  if(!root.listNodes().length)throw new Error('no node '+nodeName);
  for(const m of root.listMaterials()){
    m.setMetallicRoughnessTexture(null).setOcclusionTexture(null);
    if(!normals)m.setNormalTexture(null);
    m.setName(name);
  }
  await doc.transform(prune(),center({pivot:'below'}),weld());
  const tris=()=>root.listMeshes().reduce((s,m)=>s+m.listPrimitives().reduce((t,p)=>t+p.getIndices().getCount()/3,0),0);
  const before=tris();
  if(before>budget)await doc.transform(simplify({simplifier:MeshoptSimplifier,ratio:budget/before,error:.02,lockBorder:false}));
  await doc.transform(textureCompress({encoder:sharp,resize:[size,size]}),prune());
  console.log(name,before,'->',tris());
  docs.push(doc);
}
// Merge into one document, one scene, one node per variant.
const target=docs[0];
const {mergeDocuments}=await import('@gltf-transform/functions');
for(const d of docs.slice(1))mergeDocuments(target,d);
const scenes=target.getRoot().listScenes();
for(const s of scenes.slice(1)){for(const n of s.listChildren())scenes[0].addChild(n);s.dispose();}
target.getRoot().setDefaultScene(scenes[0]);
const buf=target.getRoot().listBuffers()[0];for(const a of target.getRoot().listAccessors())a.setBuffer(buf);for(const b of target.getRoot().listBuffers().slice(1))b.dispose();
await target.transform(dedup(),prune());
fs.writeFileSync(out,await io.writeBinary(target));
console.log('written',out,fs.statSync(out).size);
