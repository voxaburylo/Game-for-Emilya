// Корабль общей стройки (Poly Haven, CC0) → walk/city/town-ship.glb. Запуск: node tools/town-ship.mjs <папка с gltf 1k> <out.glb>
// Треугольники разложены по порядку постройки: игра показывает первые N, и корабль растёт от киля к парусам.
import {NodeIO,Document} from '@gltf-transform/core';import {ALL_EXTENSIONS} from '@gltf-transform/extensions';
import {weld,simplify,prune,dedup,mergeDocuments,flatten,join,unpartition,textureCompress} from '@gltf-transform/functions';
import {MeshoptSimplifier} from 'meshoptimizer';import sharp from 'sharp';
await MeshoptSimplifier.ready;const [src,out]=process.argv.slice(2);
const io=new NodeIO().registerExtensions(ALL_EXTENSIONS),doc=new Document(),scene=doc.createScene();
// [имя, модель, доля треугольников, размер картинки, одна сетка из набора]
for(const [name,m,ratio,size,only] of [['hull','dutch_ship_medium',.67,1024,'hull'],['rigging','dutch_ship_medium',.5,512,'rigging'],['sails','dutch_ship_medium',.7,512,'sails'],
    ['barrel','wooden_barrels_01',.05,256,'barrel01'],['chest','treasure_chest',.03,512],['lantern','wooden_lantern_01',.12,256]]){
    const d=await io.read(`${src}/${m}/${m}.gltf`);
    for(const x of d.getRoot().listMaterials())x.setMetallicRoughnessTexture(null).setOcclusionTexture(null).setMetallicFactor(0).setRoughnessFactor(.9);
    for(const x of d.getRoot().listMeshes())for(const q of x.listPrimitives())for(const t of q.listTargets())q.removeTarget(t);
    for(const a of d.getRoot().listAnimations())a.dispose();
    if(only)for(const n of d.getRoot().listNodes())if(n.getMesh()&&!n.getName().endsWith(only))n.dispose();else if(n.getMesh()&&m!=='dutch_ship_medium')n.setTranslation([0,0,0]);
    await d.transform(flatten(),join(),weld(),simplify({simplifier:MeshoptSimplifier,ratio,error:m==='dutch_ship_medium'?.002:.03}),prune(),textureCompress({encoder:sharp,resize:[size,size],targetFormat:'png'}));
    if(m==='dutch_ship_medium')for(const mesh of d.getRoot().listMeshes())for(const q of mesh.listPrimitives())order(q,name==='sails');
    const map=mergeDocuments(doc,d),holder=doc.createNode(name);scene.addChild(holder);
    for(const s of d.getRoot().listScenes()){const t=map.get(s);for(const n of t.listChildren()){t.removeChild(n);holder.addChild(n);}t.dispose();}
}
function order(q,whole){
    const P=q.getAttribute('POSITION'),I=q.getIndices(),n=I.getCount()/3,root=Array.from({length:P.getCount()},(_,i)=>i),el=i=>P.getElement(i,[]);
    const find=i=>{while(root[i]!==i)i=root[i]=root[root[i]];return i;};
    if(whole){  // паруса — целиком, один за другим; половинки шва с одной точкой — тот же парус
        const same=new Map();for(let i=0;i<root.length;i++){const k=el(i).map(v=>v.toFixed(2)).join();if(same.has(k))root[find(i)]=find(same.get(k));else same.set(k,i);}
        for(let t=0;t<n;t++)for(const k of [1,2])root[find(I.getScalar(t*3+k))]=find(I.getScalar(t*3));
    }
    const tris=Array.from({length:n},(_,t)=>{const v=[0,1,2].map(k=>I.getScalar(t*3+k)),p=v.map(el);return {v,x:(p[0][0]+p[1][0]+p[2][0])/3,y:(p[0][1]+p[1][1]+p[2][1])/3,c:whole?find(v[0]):0};});
    if(whole){
        const box=new Map();for(const t of tris){const b=box.get(t.c)||{x:0,y:0,n:0};b.x+=t.x;b.y+=t.y;b.n++;box.set(t.c,b);}
        const big=[...box].filter(([,b])=>b.n>=60).map(([c,b])=>({c,n:b.n,x:b.x/b.n,y:b.y/b.n}));
        for(const t of tris)if(box.get(t.c).n<60)t.c=big.reduce((a,b)=>Math.hypot(b.x-t.x,b.y-t.y)<Math.hypot(a.x-t.x,a.y-t.y)?b:a).c;
        big.sort((a,b)=>a.y-b.y);tris.sort((a,b)=>big.findIndex(s=>s.c===a.c)-big.findIndex(s=>s.c===b.c));
        let end=0;q.setExtras({ends:big.map(s=>end+=tris.filter(t=>t.c===s.c).length*3)});console.log('паруса',big.map(s=>[s.x.toFixed(1),s.y.toFixed(1),s.n].join()).join(' | '),q.getExtras());
    }else{
        tris.sort((a,b)=>a.y-b.y);
        // Сколько треугольников ниже каждой высоты (через 0,5 м): шаги растут по высоте, а не по числу.
        const low=Math.floor(tris[0].y*2)/2,ends=[];for(let h=low+.5;;h+=.5){let i=tris.findIndex(t=>t.y>h);ends.push((i<0?n:i)*3);if(i<0)break;}
        q.setExtras({low,ends});
    }
    tris.forEach((t,i)=>t.v.forEach((v,k)=>I.setScalar(i*3+k,v)));
}
await doc.transform(dedup(),prune({keepLeaves:true,keepExtras:true}),unpartition());
for(const n of scene.listChildren()){let t=0;n.traverse(o=>{for(const p of o.getMesh()?.listPrimitives()||[])t+=p.getIndices().getCount()/3;});console.log(n.getName(),t,'треуг.');}
await io.write(out,doc);
