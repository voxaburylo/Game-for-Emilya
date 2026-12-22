// Мелочи для помещений города: фрукты, выпечка, коробки, техника, растения (Poly Haven, CC0)
// → walk/city/inside/goods.glb. Все вещи делят одну картинку-атлас 2048×2048,
// поэтому комната рисует их одним вызовом (walk/venue-goods.js).
// Запуск: node tools/venue-goods.mjs <папка с моделями Poly Haven 1k gltf> <выходной .glb>
// Третьим можно дать свой список вещей (.json, как tools/biz-goods.json для улицы заведений):
// {src, dir, alpha, jobs:[[имя, модель, треугольников, клетка, номера сеток, {stem — один стебель из кустика, hue — сдвиг цвета лепестков, light — их яркость, tint — общий цвет, grow — крупнее}]]}.
// Модель — glTF Poly Haven, папка со сканом Google (model.obj + texture.png) или цветок игры (flower:<имя>).
// Нужны: @gltf-transform/core, extensions, functions, meshoptimizer, sharp.
// Потом: tools/ktx2-compress.sh goods.glb && node tools/meshopt-compress.mjs goods.glb
import {NodeIO,Logger,Document} from '@gltf-transform/core';import {ALL_EXTENSIONS} from '@gltf-transform/extensions';
import {flatten,weld,simplify,prune,dedup,join} from '@gltf-transform/functions';
import {MeshoptSimplifier} from 'meshoptimizer';import sharp from 'sharp';
import {readFileSync} from 'node:fs';
const [src,out,list]=process.argv.slice(2);
const lite=list==='market-lite',own=list&&!/^market(-lite)?$/.test(list)?JSON.parse(readFileSync(list,'utf8')):{};
const quiet=new Logger(Logger.Verbosity.ERROR);
const io=new NodeIO().setLogger(quiet).registerExtensions(ALL_EXTENSIONS);await MeshoptSimplifier.ready;
// [имя, модель, треугольников, размер клетки, какие сетки взять (номера) или все]
const goods=[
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
];
// Готовые наборы словом вместо файла: market — городской рынок (walk/market/fair.glb), market-lite — он же лёгким файлом для телефона.
const sets={market:[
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
 ['carrotcake','carrot_cake',240,256],['chococake','strawberry_chocolate_cake',320,256],['teaset','tea_set_01',900,256],['kettle','vintage_electric_kettle',900,256,null,{error:.06}],
 ['cheesebox','CheeseBox_01',100,256],['tray','wooden_crate_01',240,256],['cask','wine_barrel_01',420,256],['basket','wicker_basket_01',420,256],
 ['basketTall','wicker_basket_02',420,256],['bucket','wooden_bucket_01',300,256],['lantern','wooden_lantern_01',420,256],
 ['vaseA','ceramic_vase_01',220,256],['vaseB','ceramic_vase_02',220,256],['vaseC','ceramic_vase_03',220,256],['vaseD','ceramic_vase_04',220,256],
 ['vaseE','antique_ceramic_vase_01',240,256],['brassA','brass_vase_02',240,256],['brassB','brass_vase_03',160,128],['brassPot','brass_pot_01',220,256],
 ['goblets','brass_goblets',300,128],['bowl','wooden_bowl_01',160,256],['spoon','wooden_spoon',90,128],['succulent','potted_plant_04',1000,256,null,{error:.06}],
 ['planter','planter_box_01',300,256],['clayPot','planter_pot_clay',140,256],['claySet','ceramic_pot',220,256],['jug','jug_01',180,128]
]};
// Другой набор вещей: третий параметр, JSON {size, jobs} (Дом культуры: tools/culture-props.json).
const jobs=own.jobs||sets[list]||goods,SIZE=own.size||2048,ROW=SIZE/256,GUTTER=6,layers=[];
// Клетки: сначала 256, потом по четыре 128 в одной.
let big=0,small=0,quad=null,huge=false;
function cell(s){
    const next=()=>{const i=big++;if(i>=ROW*ROW-(huge?10:0))throw Error('Атлас полон');return [i%ROW*256,Math.floor(i/ROW)*256];};
    // Одна крупная вещь на атлас, в нижнем правом углу.
    if(s===512){if(huge||ROW!==8)throw Error('Клетка 512 уже занята');huge=true;return [1536,1536];}
    if(s===256)return next();
    if(small%4===0)quad=next();
    const k=small++%4;return [quad[0]+k%2*128,quad[1]+(k>>1)*128];
}
// Скан Google (obj, ось Z вверх) и цветок игры (лист и лепесток, walk/models/flowers) — в glTF.
function made(parts){
    const d=new Document(),b=d.createBuffer(),scene=d.createScene();
    for(const {p,n,u,i,image,cut} of parts){
        const acc=(a,t,T)=>d.createAccessor().setType(t).setArray(new T(a)).setBuffer(b);
        const m=d.createMaterial().setBaseColorTexture(d.createTexture().setImage(image).setMimeType('image/png'));
        if(cut)m.setAlphaMode('MASK');
        scene.addChild(d.createNode().setMesh(d.createMesh().addPrimitive(d.createPrimitive().setMaterial(m).setIndices(acc(i,'SCALAR',Uint32Array))
            .setAttribute('POSITION',acc(p,'VEC3',Float32Array)).setAttribute('NORMAL',acc(n,'VEC3',Float32Array)).setAttribute('TEXCOORD_0',acc(u,'VEC2',Float32Array)))));
    }
    return d;
}
function scan(dir){
    const V=[],T=[],N=[],p=[],n=[],u=[],i=[],seen=new Map();
    for(const l of readFileSync(dir+'/model.obj','utf8').split('\n')){
        const a=l.trim().split(/\s+/);
        if(a[0]==='v')V.push(a.slice(1,4).map(Number));else if(a[0]==='vt')T.push(a.slice(1,3).map(Number));else if(a[0]==='vn')N.push(a.slice(1,4).map(Number));
        else if(a[0]==='f')for(let k=2;k<a.length-1;k++)for(const q of [a[1],a[k],a[k+1]]){
            if(!seen.has(q)){
                const [x,y,z]=q.split('/').map(v=>v-1),P=V[x],M=N[z]||[0,0,1];
                seen.set(q,p.length/3);p.push(P[0],P[2],-P[1]);n.push(M[0],M[2],-M[1]);u.push(T[y][0],1-T[y][1]);
            }
            i.push(seen.get(q));
        }
    }
    return made([{p,n,u,i,image:readFileSync(dir+'/texture.png')}]);
}
async function flower(path,stem,hue,light){
    const parts=[];
    let middle=null;
    for(const part of ['leaf','petal']){
        const f=readFileSync(path+'-'+part+'.mesh'),B=f.buffer.slice(f.byteOffset,f.byteOffset+f.length),[count,indices]=new Uint32Array(B,0,2);
        const a=new Float32Array(B,8,count*8),i=[...new Uint16Array(B,8+count*32,indices)],p=[],n=[],u=[];
        for(let k=0;k<count;k++){p.push(...a.subarray(k*8,k*8+3));n.push(...a.subarray(k*8+3,k*8+6));u.push(a[k*8+6],1-a[k*8+7]);}
        // Кустик — четыре стебля врозь: середины находим по листьям, лишние стебли отбрасываем.
        if(!middle){
            middle=[[p[0],p[2]]];
            const far=(x,z)=>Math.min(...middle.map(([a,b])=>Math.hypot(x-a,z-b)));
            while(middle.length<4){let best=0,at;for(let k=0;k<count;k++){const d=far(p[k*3],p[k*3+2]);if(d>best){best=d;at=[p[k*3],p[k*3+2]];}}middle.push(at);}
            for(let step=0;step<12;step++){const sum=middle.map(()=>[0,0,0]);for(let k=0;k<count;k++){const q=nearest(p[k*3],p[k*3+2]);sum[q][0]+=p[k*3];sum[q][1]+=p[k*3+2];sum[q][2]++;}middle=sum.map(([a,b,c],q)=>c?[a/c,b/c]:middle[q]);}
        }
        function nearest(x,z){let best=9,q=0;middle.forEach(([a,b],k)=>{const d=Math.hypot(x-a,z-b);if(d<best){best=d;q=k;}});return q;}
        const keep=[];
        for(let t=0;t<i.length;t+=3)if(stem==null||nearest(p[i[t]*3],p[i[t]*3+2])===stem)keep.push(i[t],i[t+1],i[t+2]);
        const file=path+'-'+part+'.webp';let picture=sharp(file);
        // Перекрасить только лепестки: зелёное на картинке остаётся зелёным.
        if(hue&&part==='petal'){
            const raw=f=>f.ensureAlpha().raw().toBuffer({resolveWithObject:true}),{data,info}=await raw(sharp(file)),{data:next}=await raw(sharp(file).modulate({hue,brightness:light}));
            for(let k=0;k<data.length;k+=4)if(data[k+1]<=Math.max(data[k],data[k+2]))for(let c=0;c<3;c++)data[k+c]=next[k+c];
            picture=sharp(data,{raw:{width:info.width,height:info.height,channels:4}});
        }
        parts.push({p,n,u,i:keep,image:await picture.png().toBuffer(),cut:true});
    }
    return made(parts);
}
const target=new (await import('@gltf-transform/core')).Document(),buffer=target.createBuffer(),scene=target.createScene();
const image=target.createTexture('goods').setMimeType('image/png');
const material=target.createMaterial('goods').setBaseColorTexture(image).setMetallicFactor(0).setRoughnessFactor(.8);
if(own.alpha)material.setAlphaMode('MASK').setAlphaCutoff(.45);
for(const [name,asset,budget,size,pick,{stem,hue=0,light=1,grow=1,tint,error=lite?.25:.06}={}] of jobs){
    const d=(asset.startsWith('flower:')?await flower(own.flowers+'/'+asset.slice(7),stem,hue,light):asset.startsWith('scan:')?scan(own.scans+'/'+asset.slice(5)):await io.read(`${src}/${asset}/${asset}.gltf`)).setLogger(quiet),r=d.getRoot();
    if(pick){const nodes=r.listNodes().filter(n=>n.getMesh());nodes.forEach((n,i)=>{if(!pick.includes(i))n.dispose();});}
    const mats=r.listMaterials();
    const cut=mats.map(m=>m.getAlphaMode()!=='OPAQUE');
    for(const m of mats)m.setMetallicRoughnessTexture(null).setOcclusionTexture(null).setNormalTexture(null);
    await d.transform(flatten(),dedup(),join(),weld(),prune());
    const tris=()=>r.listMeshes().reduce((s,m)=>s+m.listPrimitives().reduce((t,p)=>t+p.getIndices().getCount()/3,0),0);
    const before=tris();
    if(before>budget)await d.transform(simplify({simplifier:MeshoptSimplifier,ratio:budget/before,error}));
    // Плюш и ткань в сканах порваны на сотни кусков: обычное упрощение останавливается на швах.
    if(own.jobs&&tris()>budget*1.4)for(const m of r.listMeshes())for(const p of m.listPrimitives()){
        const P=p.getAttribute('POSITION'),U=p.getAttribute('TEXCOORD_0'),N=p.getAttribute('NORMAL'),n=P.getCount(),a=new Float32Array(n*5);
        for(let i=0;i<n;i++){const u=U.getElement(i,[]),v=N.getElement(i,[]);a.set([...u,...v],i*5);}
        const I=new Uint32Array(p.getIndices().getArray()),want=Math.round(I.length*budget/tris()/3)*3;
        const [out]=MeshoptSimplifier.simplifyWithAttributes(I,new Float32Array(P.getArray()),3,a,5,[1,1,.2,.2,.2],null,want,.2,['Permissive']);
        p.setIndices(d.createAccessor().setType('SCALAR').setArray(new Uint32Array(out)).setBuffer(r.listBuffers()[0]));
    }
    if(own.jobs)await d.transform(prune());
    const pos=[],nor=[],uv=[],idx=[],cells=new Map(),warn=[];
    for(const n of r.listNodes().filter(n=>n.getMesh())){
        const M=n.getWorldMatrix();
        for(const p of n.getMesh().listPrimitives()){
            const m=p.getMaterial(),P=p.getAttribute('POSITION'),N=p.getAttribute('NORMAL'),U=p.getAttribute('TEXCOORD_0'),UV=i=>U?U.getElement(i,[]):[.5,.5];
            if(!cells.has(m)){
                const at=cell(size),inner=size-2*GUTTER,t=m.getBaseColorTexture();
                let png;
                if(t)png=await sharp(Buffer.from(t.getImage()))[own.alpha&&m.getAlphaMode()!=='OPAQUE'?'ensureAlpha':'removeAlpha']().resize(inner,inner)[tint?'tint':'clone'](tint).extend({top:GUTTER,bottom:GUTTER,left:GUTTER,right:GUTTER,extendWith:'copy'}).png().toBuffer();
                else{const c=m.getBaseColorFactor().map(v=>Math.round(255*v**(1/2.2)));png=await sharp({create:{width:size,height:size,channels:3,background:{r:c[0],g:c[1],b:c[2]}}}).png().toBuffer();}
                layers.push({input:png,left:at[0],top:at[1]});cells.set(m,at);
            }
            const [cx,cy]=cells.get(m),base=pos.length/3,inner=size-2*GUTTER;
            let lo=[9,9],hi=[-9,-9];
            for(let i=0;i<P.getCount();i++){const u=UV(i);for(const k of [0,1]){lo[k]=Math.min(lo[k],u[k]);hi[k]=Math.max(hi[k],u[k]);}}
            const shift=lo.map((v,k)=>Math.floor((v+hi[k])/2));
            // Развёртка из нескольких плиток: каждый кусок вернуть в свою.
            const I=p.getIndices().getArray(),tile=hi.some((v,k)=>v-lo[k]>1.05)&&own.jobs?new Map():null;
            if(tile)for(let t=0;t<I.length;t+=3){const q=[0,1,2].map(k=>UV(I[t+k]));const s=[0,1].map(k=>Math.floor((q[0][k]+q[1][k]+q[2][k])/3));for(let k=0;k<3;k++)tile.set(I[t+k],s);}
            if(!tile&&hi[0]-shift[0]>1.02||lo[0]-shift[0]<-.02||hi[1]-shift[1]>1.02||lo[1]-shift[1]<-.02)warn.push([lo,hi].flat().map(v=>+v.toFixed(2)));
            for(let i=0;i<P.getCount();i++){
                const [x,y,z]=P.getElement(i,[]),[a,b,c]=N.getElement(i,[]),u=UV(i);
                pos.push(M[0]*x+M[4]*y+M[8]*z+M[12],M[1]*x+M[5]*y+M[9]*z+M[13],M[2]*x+M[6]*y+M[10]*z+M[14]);
                const q=[M[0]*a+M[4]*b+M[8]*c,M[1]*a+M[5]*b+M[9]*c,M[2]*a+M[6]*b+M[10]*c],l=Math.hypot(...q)||1;nor.push(...q.map(v=>v/l));
                const f=(v,k,c0)=>(c0+GUTTER+Math.min(1,Math.max(0,v-(tile?.get(i)||shift)[k]))*inner)/SIZE;
                uv.push(f(u[0],0,cx),f(u[1],1,cy));
            }
            for(const i of p.getIndices().getArray())idx.push(base+i);
        }
    }
    // Опора вещи — середина дна.
    const lo=[9e9,9e9,9e9],hi=[-9e9,-9e9,-9e9];
    for(let i=0;i<pos.length;i++){lo[i%3]=Math.min(lo[i%3],pos[i]);hi[i%3]=Math.max(hi[i%3],pos[i]);}
    const c=[(lo[0]+hi[0])/2,lo[1],(lo[2]+hi[2])/2];
    for(let i=0;i<pos.length;i++)pos[i]=(pos[i]-c[i%3])*grow;
    const acc=(a,t,T)=>target.createAccessor().setType(t).setArray(new T(a)).setBuffer(buffer);
    const prim=target.createPrimitive().setAttribute('POSITION',acc(pos,'VEC3',Float32Array)).setAttribute('NORMAL',acc(nor,'VEC3',Float32Array))
        .setAttribute('TEXCOORD_0',acc(uv,'VEC2',Float32Array)).setIndices(acc(idx,'SCALAR',pos.length/3>65535?Uint32Array:Uint16Array)).setMaterial(material);
    scene.addChild(target.createNode(name).setMesh(target.createMesh(name).addPrimitive(prim)));
    console.log(name,before,'→',idx.length/3,hi.map((v,k)=>+(v-lo[k]).toFixed(2)).join('×'),cut.some(Boolean)?'ALPHA':'',warn.length?'UV '+JSON.stringify(warn):'');
}
image.setImage(await sharp({create:{width:SIZE,height:SIZE,channels:own.alpha?4:3,background:own.alpha?{r:136,g:136,b:136,alpha:0}:'#888'}}).composite(layers)[own.alpha?'ensureAlpha':'removeAlpha']().png().toBuffer());
await io.write(out,target);console.log('клеток',big);
