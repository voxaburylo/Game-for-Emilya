// Модели общих строек 3–6 (Poly Haven, CC0) → walk/city/town-<имя>.glb.
// Запуск: node tools/town-models.mjs <castle|tree|sky> <папка с gltf 1k> <out.glb>, потом ktx2-compress.sh и meshopt-compress.mjs.
// Стены, башни и лестница — куски набора modular_fort_01: внутренний край стены стоит на x=0, середина куска на z=0.
import {NodeIO,Document,getBounds} from '@gltf-transform/core';import {ALL_EXTENSIONS} from '@gltf-transform/extensions';
import {weld,simplify,prune,dedup,mergeDocuments,flatten,join,unpartition,textureCompress} from '@gltf-transform/functions';
import {MeshoptSimplifier} from 'meshoptimizer';import sharp from 'sharp';
await MeshoptSimplifier.ready;const [set,src,out]=process.argv.slice(2);
const io=new NodeIO().registerExtensions(ALL_EXTENSIONS),doc=new Document(),scene=doc.createScene();
const fort=(name,part,ratio=1)=>[name,'modular_fort_01',ratio,1024,n=>n.endsWith(part),part.includes('tower')?'middle':'inner'];
// [имя, модель, доля треугольников, размер картинки, какие сетки, куда поставить начало, допуск упрощения]
const SETS={
    castle:[
        fort('tower','tower_round',.55),fort('thick','wall_thick_straight_02',.35),fort('walk','wall_walkway_straight_01',.6),fort('stairs','wall_stairs_straight_01'),
        fort('gate','wall_thin_gate_01',.8),fort('thin','wall_thin_straight_04'),fort('bastion','wall_thick_end_01'),fort('walkEnd','wall_walkway_end_01'),
        ['frame','large_castle_door',.5,512,n=>n.endsWith('frame')],['left','large_castle_door',.2,512,n=>n.endsWith('left')],['right','large_castle_door',.2,512,n=>n.endsWith('right')],
        ['cannon','cannon_01',.07,512,n=>/barrel|frame|wheel/.test(n)],['shield','kite_shield',.15,256],['statue','gothic_statue',.03,512,null,null,.05],
        ['throne','ArmChair_01',.25,512],['chest','treasure_chest',.02,512,null,null,.05],['lantern','wooden_lantern_01',.12,256],['barrel','wooden_barrels_01',.012,256,n=>n.endsWith('barrel01'),'middle',.06]],
    tree:[
        ['tyre','old_tyre',.1,512,null,'middle'],['lantern','wooden_lantern_01',.12,256],['barrel','wooden_barrels_01',.012,256,n=>n.endsWith('barrel01'),'middle',.06],
        ['crate','wooden_crate_02',.2,256],['basket','wicker_basket_01',.05,256,null,null,.05],['pillows','throw_pillows_01',.05,512,null,'middle',.05],['binoculars','binoculars',.05,256,null,'middle',.05]],
    sky:[
        ['rock','moon_rock_01',.1,512,null,'middle'],['rock2','moon_rock_03',.1,512,null,'middle'],['craft','vintage_spacecraft_instrument',.1,512,null,'middle'],
        ['clock','vintage_telephone_wall_clock',.1,256,null,'middle'],['lantern','wooden_lantern_01',.12,256],['binoculars','binoculars',.05,256,null,'middle',.05]]
};
for(const [name,m,ratio,size,only,origin,error=origin?.004:.03] of SETS[set]){
    const d=await io.read(`${src}/${m}/${m}.gltf`);
    for(const x of d.getRoot().listMaterials())x.setMetallicRoughnessTexture(null).setOcclusionTexture(null).setMetallicFactor(0).setRoughnessFactor(.9);
    for(const x of d.getRoot().listMeshes())for(const q of x.listPrimitives())for(const t of q.listTargets())q.removeTarget(t);
    for(const a of d.getRoot().listAnimations())a.dispose();for(const s of d.getRoot().listSkins())s.dispose();
    if(only)for(const n of d.getRoot().listNodes())if(n.getMesh()&&!only(n.getName()))n.dispose();
    if(origin)for(const n of d.getRoot().listNodes())if(n.getMesh()){const b=getBounds(n),t=n.getTranslation();n.setTranslation([t[0]-(origin==='inner'?b.max[0]:(b.min[0]+b.max[0])/2),t[1],t[2]-(b.min[2]+b.max[2])/2]);}
    await d.transform(flatten(),join(),weld(),simplify({simplifier:MeshoptSimplifier,ratio,error}),prune(),
        textureCompress({encoder:sharp,resize:[size,size],targetFormat:'png',slots:/baseColor/}),
        textureCompress({encoder:sharp,resize:[size/2,size/2],targetFormat:'png',slots:/normal/}));
    // Красные потёки на щите похожи на кровь: меняем красный с синим, получается синяя краска.
    if(name==='shield')for(const x of d.getRoot().listMaterials()){const t=x.getBaseColorTexture();t.setImage(await sharp(t.getImage()).removeAlpha().recomb([[0,0,1],[0,1,0],[1,0,0]]).png().toBuffer());}
    const map=mergeDocuments(doc,d),holder=doc.createNode(name);scene.addChild(holder);
    for(const s of d.getRoot().listScenes()){const t=map.get(s);for(const n of t.listChildren()){t.removeChild(n);holder.addChild(n);}t.dispose();}
}
await doc.transform(dedup(),prune({keepLeaves:true}),unpartition());
for(const n of scene.listChildren()){let t=0;n.traverse(o=>{for(const p of o.getMesh()?.listPrimitives()||[])t+=p.getIndices().getCount()/3;});const b=getBounds(n);console.log(n.getName(),t,'треуг.',b.min.map(v=>v.toFixed(2)).join(),b.max.map(v=>v.toFixed(2)).join());}
console.log('картинок',doc.getRoot().listTextures().map(t=>t.getName()+t.getSize()).join(' '));
await io.write(out,doc);
