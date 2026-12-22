// Вещи с рынка для дома (walk/market.js): модель Poly Haven (CC0) → furniture/<id>/<id>.glb нужного
// размера и лёгкая для телефона. Запуск из voxel-field:
//   node tools/market-items.mjs <папка с моделями Poly Haven 1k gltf> walk/furniture
// Нужны: @gltf-transform/core, extensions, functions, meshoptimizer, sharp.
// Потом: tools/ktx2-compress.sh и node tools/meshopt-compress.mjs для каждого файла.
import {NodeIO,Logger} from '@gltf-transform/core';import {ALL_EXTENSIONS} from '@gltf-transform/extensions';
import {flatten,weld,simplify,prune,dedup,join,textureCompress,quantize} from '@gltf-transform/functions';
import {MeshoptSimplifier} from 'meshoptimizer';import sharp from 'sharp';import fs from 'node:fs';
const [src,out,...only]=process.argv.slice(2);
// [модель, самая длинная сторона в метрах, сколько треугольников]
const items=[
 ['garden_gnome',.62,5000],['concrete_cat_statue',.42,3500],['bronze_whale_statue',.5,3500],['bronze_shark_statue',.5,4000],
 ['carved_wooden_elephant',.3,2700],['horse_statue_01',.4,5000],['dutch_ship_medium',.62,11000],['treasure_chest',.62,7000],
 ['Ukulele_01',.56,4500],['lambis_shell',.26,3500],['chess_set',.5,12000],['mantel_clock_01',.36,5000],
 ['ceramic_vase_02',.34,2600],['ceramic_vase_04',.36,2600],['brass_vase_02',.5,3000],['wooden_lantern_01',.5,4000],
 ['potted_plant_04',.32,4500],['wicker_basket_02',.32,5000],['tea_set_01',.36,8000],['jug_01',.28,2500]
];
// Сервиз в исходнике разложен рядами на метр: собираем его тесно, чашки на блюдца, лишние тарелки убираем.
const tea={teapot_01:[-.1,0,-.05],teapot_01_lid:[-.1,.0015,-.05],sugar_cup_01:[.1,0,-.08],sugar_cup_01_lid:[.1,.0003,-.08],
    saucer_circular_03:[-.09,0,.19],cup_small_01:[-.09,.012,.19],saucer_circular_04:[.1,0,.09],cup_small_02:[.1,.012,.09]};
await MeshoptSimplifier.ready;
const io=new NodeIO().setLogger(new Logger(Logger.Verbosity.ERROR)).registerExtensions(ALL_EXTENSIONS);
for(const [id,size,budget] of items.filter(i=>!only.length||only.includes(i[0]))){
    const d=await io.read(`${src}/${id}/${id}.gltf`),r=d.getRoot();
    d.setLogger(new Logger(Logger.Verbosity.ERROR));
    if(id==='tea_set_01')for(const n of r.listNodes()){const at=tea[n.getName().replace('tea_set_01_','')];if(at)n.setTranslation(at);else n.dispose();}
    const count=()=>r.listMeshes().reduce((s,m)=>s+m.listPrimitives().reduce((t,p)=>t+p.getIndices().getCount()/3,0),0);
    await d.transform(flatten(),dedup(),join(),weld(),prune());
    const before=count();
    if(before>budget)await d.transform(simplify({simplifier:MeshoptSimplifier,ratio:budget/before,error:.02}));
    // Размер и опора: середина дна в нуле.
    const lo=[9e9,9e9,9e9],hi=[-9e9,-9e9,-9e9];
    const nodes=r.listNodes().filter(n=>n.getMesh());
    for(const n of nodes){const M=n.getWorldMatrix();for(const p of n.getMesh().listPrimitives()){const P=p.getAttribute('POSITION');
        for(let i=0;i<P.getCount();i++){const [x,y,z]=P.getElement(i,[]);for(let k=0;k<3;k++){const v=M[k]*x+M[4+k]*y+M[8+k]*z+M[12+k];lo[k]=Math.min(lo[k],v);hi[k]=Math.max(hi[k],v);}}}}
    const k=size/Math.max(...hi.map((v,i)=>v-lo[i]));
    const holder=d.createNode(id).setScale([k,k,k]).setTranslation([-(lo[0]+hi[0])/2*k,-lo[1]*k,-(lo[2]+hi[2])/2*k]);
    for(const s of r.listScenes()){for(const c of s.listChildren()){s.removeChild(c);holder.addChild(c);}s.addChild(holder);}
    await d.transform(textureCompress({encoder:sharp,targetFormat:'png',resize:[512,512]}),prune());
    fs.mkdirSync(`${out}/${id}`,{recursive:true});
    await io.write(`${out}/${id}/${id}.glb`,d);
    console.log(id,before,'→',count(),hi.map((v,i)=>((v-lo[i])*k).toFixed(2)).join('×'));
}
