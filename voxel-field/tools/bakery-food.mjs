// Собирает walk/models/bakery-food.glb (пекарня и кафе, venue-kitchen.js) из моделей Poly Haven (CC0).
// Нужны: npm i @gltf-transform/core@4 @gltf-transform/functions@4 @gltf-transform/extensions@4 meshoptimizer sharp@0.33
// Исходники (glTF 1k) качаются с api.polyhaven.com/files/<id>. Запуск: node bakery-food.mjs <папка> <выход.glb>.
// Каждый вариант: один узел, опора внизу по центру, упрощённая сетка, картинки 256–512.
import {NodeIO} from '@gltf-transform/core';
import {ALL_EXTENSIONS} from '@gltf-transform/extensions';
import {center,flatten,weld,simplify,prune,dedup,textureCompress,join} from '@gltf-transform/functions';
import {MeshoptSimplifier} from 'meshoptimizer';
import sharp from 'sharp';
import fs from 'node:fs';

const [src,out]=process.argv.slice(2);
// name, source asset, node, triangle budget, texture size, keep normal map
export const VARIANTS=[
  ['croissant','croissant','croissant',1400,256,false],
  ['bun','hamburger_buns','hamburger_buns_01',1200,256,false],
  ['carrot_cake','carrot_cake','carrot_cake',2400,512,false],
  ['berry_cake','strawberry_chocolate_cake','strawberry_chocolate_cake',3000,512,false],
  ['board','wooden_cutting_board','wooden_cutting_board',600,256,false],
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
