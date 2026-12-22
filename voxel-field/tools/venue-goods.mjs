// Мелочи для помещений города: фрукты, выпечка, коробки, техника, растения (Poly Haven, CC0)
// → walk/city/inside/goods.glb. Все вещи делят одну картинку-атлас 2048×2048,
// поэтому комната рисует их одним вызовом (walk/venue-goods.js).
// Запуск: node tools/venue-goods.mjs <папка с моделями Poly Haven 1k gltf> <выходной .glb> [market]
// С третьим словом market собирает товары городского рынка → walk/market/fair.glb (walk/market.js).
// Слово market-lite — те же товары рынка одним лёгким файлом для телефона → walk/market/fair-lite.glb.
// Нужны: @gltf-transform/core, extensions, functions, meshoptimizer, sharp.
// Потом: tools/ktx2-compress.sh goods.glb && node tools/meshopt-compress.mjs goods.glb
import {NodeIO,Logger} from '@gltf-transform/core';import {ALL_EXTENSIONS} from '@gltf-transform/extensions';
import {flatten,weld,simplify,prune,dedup,join} from '@gltf-transform/functions';
import {MeshoptSimplifier} from 'meshoptimizer';import sharp from 'sharp';
const [src,out,set='rooms']=process.argv.slice(2);
const quiet=new Logger(Logger.Verbosity.ERROR);
const io=new NodeIO().setLogger(quiet).registerExtensions(ALL_EXTENSIONS);await MeshoptSimplifier.ready;
// [имя, модель, треугольников, размер клетки, какие сетки взять (номера) или все, допустимое искажение формы]
const jobs={rooms:[
 ['apple','food_apple_01',200,128],['pear','food_pears_asian_01',180,128,[0]],['lime','food_lime_01',140,128],
 ['kiwi','food_kiwi_01',140,128],['lemon','lemon',140,128],['onion','yellow_onion',180,128],
 ['pomegranate','food_pomegranate_01',200,128],
 ['banana','bananas',320,256,[1]],
 ['longlife','long_life_food',900,256],
 ['gallon','plastic_bottle_gallon',420,128],['spray','all_purpose_cleaner',420,256],['bleach','bleach_bottle',260,256],
 ['cleaner','multi_cleaner_bottle',420,256,[0]],['canister','multi_cleaner_5_litre',360,256],
 ['carton','cardboard_box_01',420,256],['crate','plastic_crate_02',900,256],
 ['jug','jug_01',420,128],['pot','pot_enamel_01',700,128],['bowl','wooden_bowl_02',300,128],
 ['binder','binder_notebook',420,256,[0]],['clipboard','clipboard',300,256],['stationery','stationery_supplies',1300,256],
 ['notepads','office_notepads',666,256],['stapler','vintage_stapler',500,128],
 ['kettle','vintage_electric_kettle',1000,256],['extinguisher','korean_fire_extinguisher_01',1100,256],
 ['camera','security_camera_01',900,128],['wetfloor','WetFloorSign_01',228,256],['medkit','medical_box',1300,256],
 ['wheelchair','wheelchair_01',5200,256],
 ['succulent','potted_plant_04',1500,256],['plant','potted_plant_02',7000,256],
 ['football','football',500,128,[1]],['duck','rubber_duck_toy',360,128],['container','plastic_container',500,256],
 ['pillows','throw_pillows_01',900,256],
 ['croissant','croissant',300,128],['bun','hamburger_buns',260,128,[0]],
 ['carrotcake','carrot_cake',700,256],['chococake','strawberry_chocolate_cake',1100,256],['teaset','tea_set_01',3000,256]
],market:[
 ['avocado','food_avocado_01',160,128],['lychee','food_lychee_01',90,128],['ginger','food_ginger_01',300,128],['batat','sweet_potato',160,128],
 ['cheesebox','CheeseBox_01',420,256],['tray','wooden_crate_01',900,256],['cask','wine_barrel_01',1600,256],
 ['basket','wicker_basket_01',1800,256],['basketTall','wicker_basket_02',1600,256],['bucket','wooden_bucket_01',900,256],
 ['lantern','wooden_lantern_01',1500,256],['vaseA','ceramic_vase_01',500,256],['vaseB','ceramic_vase_02',500,256],['vaseC','ceramic_vase_03',500,256],
 ['vaseD','ceramic_vase_04',500,256],['vaseE','antique_ceramic_vase_01',600,256],['brassA','brass_vase_02',600,256],['brassB','brass_vase_03',300,128],
 ['brassPot','brass_pot_01',500,256],['goblets','brass_goblets',900,128],['bowl','wooden_bowl_01',400,256],['spoon','wooden_spoon',260,128],
 ['succulent','potted_plant_04',1500,256],['planter','planter_box_01',900,256],['clayPot','planter_pot_clay',300,256],['claySet','ceramic_pot',500,256],
 ['duck','rubber_duck_toy',400,128],['ball','football',500,128,[1]],['jug','jug_01',420,128],['tea','tea_set_01',3000,256],['hat','fishermans_hat',700,256]
],'market-lite':[
 ['apple','food_apple_01',70,128],['pear','food_pears_asian_01',70,128,[0]],['lemon','lemon',60,128],['pomegranate','food_pomegranate_01',80,128],
 ['lime','food_lime_01',50,128],['kiwi','food_kiwi_01',50,128],['onion','yellow_onion',70,128],['batat','sweet_potato',60,128],['ginger','food_ginger_01',120,128],
 ['banana','bananas',140,256,[1]],['croissant','croissant',110,128],['bun','hamburger_buns',80,128,[0]],
 ['carrotcake','carrot_cake',240,256],['chococake','strawberry_chocolate_cake',320,256],['teaset','tea_set_01',900,256],['kettle','vintage_electric_kettle',900,256,null,.06],
 ['cheesebox','CheeseBox_01',100,256],['tray','wooden_crate_01',240,256],['cask','wine_barrel_01',420,256],['basket','wicker_basket_01',420,256],
 ['basketTall','wicker_basket_02',420,256],['bucket','wooden_bucket_01',300,256],['lantern','wooden_lantern_01',420,256],
 ['vaseA','ceramic_vase_01',220,256],['vaseB','ceramic_vase_02',220,256],['vaseC','ceramic_vase_03',220,256],['vaseD','ceramic_vase_04',220,256],
 ['vaseE','antique_ceramic_vase_01',240,256],['brassA','brass_vase_02',240,256],['brassB','brass_vase_03',160,128],['brassPot','brass_pot_01',220,256],
 ['goblets','brass_goblets',300,128],['bowl','wooden_bowl_01',160,256],['spoon','wooden_spoon',90,128],['succulent','potted_plant_04',1000,256,null,.06],
 ['planter','planter_box_01',300,256],['clayPot','planter_pot_clay',140,256],['claySet','ceramic_pot',220,256],['jug','jug_01',180,128]
]}[set];
const SIZE=2048,GUTTER=6,layers=[];
// Клетки: сначала 256, потом по четыре 128 в одной.
let big=0,small=0,quad=null;
function cell(s){
    const next=()=>{const i=big++;if(i>=64)throw Error('Атлас полон');return [i%8*256,Math.floor(i/8)*256];};
    if(s===256)return next();
    if(small%4===0)quad=next();
    const k=small++%4;return [quad[0]+k%2*128,quad[1]+(k>>1)*128];
}
const target=new (await import('@gltf-transform/core')).Document(),buffer=target.createBuffer(),scene=target.createScene();
const image=target.createTexture('goods').setMimeType('image/png');
const material=target.createMaterial('goods').setBaseColorTexture(image).setMetallicFactor(0).setRoughnessFactor(.8);
for(const [name,asset,budget,size,pick,error=set==='market-lite'?.25:.06] of jobs){
    const d=(await io.read(`${src}/${asset}/${asset}.gltf`)).setLogger(quiet),r=d.getRoot();
    if(pick){const nodes=r.listNodes().filter(n=>n.getMesh());nodes.forEach((n,i)=>{if(!pick.includes(i))n.dispose();});}
    const mats=r.listMaterials();
    const cut=mats.map(m=>m.getAlphaMode()!=='OPAQUE');
    for(const m of mats)m.setMetallicRoughnessTexture(null).setOcclusionTexture(null).setNormalTexture(null);
    await d.transform(flatten(),dedup(),join(),weld(),prune());
    const tris=()=>r.listMeshes().reduce((s,m)=>s+m.listPrimitives().reduce((t,p)=>t+p.getIndices().getCount()/3,0),0);
    const before=tris();
    if(before>budget)await d.transform(simplify({simplifier:MeshoptSimplifier,ratio:budget/before,error}));
    const pos=[],nor=[],uv=[],idx=[],cells=new Map(),warn=[];
    for(const n of r.listNodes().filter(n=>n.getMesh())){
        const M=n.getWorldMatrix();
        for(const p of n.getMesh().listPrimitives()){
            const m=p.getMaterial(),P=p.getAttribute('POSITION'),N=p.getAttribute('NORMAL'),U=p.getAttribute('TEXCOORD_0'),UV=i=>U?U.getElement(i,[]):[.5,.5];
            if(!cells.has(m)){
                const at=cell(size),inner=size-2*GUTTER,t=m.getBaseColorTexture();
                let png;
                if(t)png=await sharp(Buffer.from(t.getImage())).removeAlpha().resize(inner,inner).extend({top:GUTTER,bottom:GUTTER,left:GUTTER,right:GUTTER,extendWith:'copy'}).png().toBuffer();
                else{const c=m.getBaseColorFactor().map(v=>Math.round(255*v**(1/2.2)));png=await sharp({create:{width:size,height:size,channels:3,background:{r:c[0],g:c[1],b:c[2]}}}).png().toBuffer();}
                layers.push({input:png,left:at[0],top:at[1]});cells.set(m,at);
            }
            const [cx,cy]=cells.get(m),base=pos.length/3,inner=size-2*GUTTER;
            let lo=[9,9],hi=[-9,-9];
            for(let i=0;i<P.getCount();i++){const u=UV(i);for(const k of [0,1]){lo[k]=Math.min(lo[k],u[k]);hi[k]=Math.max(hi[k],u[k]);}}
            const shift=lo.map((v,k)=>Math.floor((v+hi[k])/2));
            if(hi[0]-shift[0]>1.02||lo[0]-shift[0]<-.02||hi[1]-shift[1]>1.02||lo[1]-shift[1]<-.02)warn.push([lo,hi].flat().map(v=>+v.toFixed(2)));
            for(let i=0;i<P.getCount();i++){
                const [x,y,z]=P.getElement(i,[]),[a,b,c]=N.getElement(i,[]),u=UV(i);
                pos.push(M[0]*x+M[4]*y+M[8]*z+M[12],M[1]*x+M[5]*y+M[9]*z+M[13],M[2]*x+M[6]*y+M[10]*z+M[14]);
                const q=[M[0]*a+M[4]*b+M[8]*c,M[1]*a+M[5]*b+M[9]*c,M[2]*a+M[6]*b+M[10]*c],l=Math.hypot(...q)||1;nor.push(...q.map(v=>v/l));
                const f=(v,k,c0)=>(c0+GUTTER+Math.min(1,Math.max(0,v-shift[k]))*inner)/SIZE;
                uv.push(f(u[0],0,cx),f(u[1],1,cy));
            }
            for(const i of p.getIndices().getArray())idx.push(base+i);
        }
    }
    // Опора вещи — середина дна.
    const lo=[9e9,9e9,9e9],hi=[-9e9,-9e9,-9e9];
    for(let i=0;i<pos.length;i++){lo[i%3]=Math.min(lo[i%3],pos[i]);hi[i%3]=Math.max(hi[i%3],pos[i]);}
    const c=[(lo[0]+hi[0])/2,lo[1],(lo[2]+hi[2])/2];
    for(let i=0;i<pos.length;i++)pos[i]-=c[i%3];
    const acc=(a,t,T)=>target.createAccessor().setType(t).setArray(new T(a)).setBuffer(buffer);
    const prim=target.createPrimitive().setAttribute('POSITION',acc(pos,'VEC3',Float32Array)).setAttribute('NORMAL',acc(nor,'VEC3',Float32Array))
        .setAttribute('TEXCOORD_0',acc(uv,'VEC2',Float32Array)).setIndices(acc(idx,'SCALAR',pos.length/3>65535?Uint32Array:Uint16Array)).setMaterial(material);
    scene.addChild(target.createNode(name).setMesh(target.createMesh(name).addPrimitive(prim)));
    console.log(name,before,'→',idx.length/3,hi.map((v,k)=>+(v-lo[k]).toFixed(2)).join('×'),cut.some(Boolean)?'ALPHA':'',warn.length?'UV '+JSON.stringify(warn):'');
}
image.setImage(await sharp({create:{width:SIZE,height:SIZE,channels:3,background:'#888'}}).composite(layers).png().toBuffer());
await io.write(out,target);console.log('клеток',big);
