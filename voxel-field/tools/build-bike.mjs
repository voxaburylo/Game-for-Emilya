// Городской велосипед из облегчённой чёрной модели (models/ride/bike.glb из build-ride-rig.py).
// Рама, седло, руль, спицы и педали остаются от автора; крашеные детали, резина и металл получают
// свои цвета (цвет в вершинах, без картинок). Шины, обода, крылья, тросы, фонари и цепь строит three.js.
// Нужно: npm i @gltf-transform/core@4 @gltf-transform/extensions@4 @gltf-transform/functions@4 meshoptimizer three@0.160
// Из корня: git show 34ad55e:voxel-field/walk/models/ride/bike.glb > /tmp/bike-black.glb
//           node voxel-field/tools/build-bike.mjs /tmp/bike-black.glb voxel-field/walk/models/ride/bike.glb
import {NodeIO} from '@gltf-transform/core';
import {ALL_EXTENSIONS,EXTMeshoptCompression} from '@gltf-transform/extensions';
import {quantize,prune,weld} from '@gltf-transform/functions';
import {MeshoptDecoder,MeshoptEncoder} from 'meshoptimizer';
import * as T from 'three';

const [source,target]=process.argv.slice(2);
await MeshoptDecoder.ready;await MeshoptEncoder.ready;
const io=new NodeIO().registerExtensions(ALL_EXTENSIONS)
    .registerDependencies({'meshopt.decoder':MeshoptDecoder,'meshopt.encoder':MeshoptEncoder});
const doc=await io.read(source),root=doc.getRoot(),buffer=root.listBuffers()[0];
const pivot=name=>root.listNodes().find(n=>n.getName()===name);
if(pivot('chain'))throw new Error('Нужна исходная чёрная модель, а не уже собранная');

// Все размеры ниже — в единицах модели (×0,72 = метры), нос в +Z, левая сторона в +X.
const PAINT='BikePaint',METAL='BikeMetal',MATTE='BikeMatte',CHAIN='BikeChain';
const teal='#17697a',cream='#e9dfc6',steel='#c3c7ca',dark='#55595c',black='#232425',rubber='#2b2a29',
    tan='#a98a63',leather='#5f3a24',red='#c01812',amber='#e8820f',glass='#f4f1e2';
const front=[.4635,.684],rear=[.4635,-.684],bottom=[.389,-.122];
const v=(...a)=>new T.Vector3(...a);

// Куда складываем готовые куски: деталь → материал → список геометрий.
const parts={};
function put(node,material,geometry,color){
    let g=geometry.index?geometry.toNonIndexed():geometry;
    const n=g.attributes.position.count,given=g.attributes.color;
    if(!given){
        const c=new T.Color(color),data=new Float32Array(n*3);
        for(let i=0;i<n;i++)c.toArray(data,i*3);
        g.setAttribute('color',new T.BufferAttribute(data,3));
    }
    ((parts[node]??={})[material]??=[]).push(g);
}

// --- Исходные детали: каждый отдельный кусок сетки сортируем по месту. ---
function* pieces(node){
    const mesh=node.getMesh(),M=new T.Matrix4().fromArray(node.getWorldMatrix());
    for(const prim of mesh.listPrimitives()){
        const pos=prim.getAttribute('POSITION'),nor=prim.getAttribute('NORMAL'),ix=prim.getIndices().getArray();
        const up=new Map(),key=i=>pos.getElement(i,[]).map(x=>Math.round(x*3e4)).join();
        const find=k=>{while(up.get(k)!==k)k=up.get(k);return k;};
        const keys=new Map();
        for(const i of ix)if(!keys.has(i)){const k=key(i);keys.set(i,k);if(!up.has(k))up.set(k,k);}
        for(let i=0;i<ix.length;i+=3)for(const j of [1,2]){
            const a=find(keys.get(ix[i])),b=find(keys.get(ix[i+j]));if(a!==b)up.set(b,a);
        }
        const groups=new Map();
        for(let i=0;i<ix.length;i+=3){
            const k=find(keys.get(ix[i]));
            if(!groups.has(k))groups.set(k,[]);
            groups.get(k).push(ix[i],ix[i+1],ix[i+2]);
        }
        for(const list of groups.values()){
            const p=[],q=[];
            for(const i of list){p.push(...pos.getElement(i,[]));q.push(...nor.getElement(i,[]));}
            const g=new T.BufferGeometry();
            g.setAttribute('position',new T.Float32BufferAttribute(p,3));
            g.setAttribute('normal',new T.Float32BufferAttribute(q,3));
            g.applyMatrix4(M);g.computeBoundingBox();
            yield {g,lo:g.boundingBox.min,hi:g.boundingBox.max,from:prim.getMaterial().getName(),n:list.length/3};
        }
    }
}
const meshNodes=Object.fromEntries(root.listNodes().filter(n=>n.getMesh()).map(n=>[n.getMesh().getName().slice(5),n]));

for(const {g,lo,hi,from,n} of pieces(meshNodes.frame)){
    if(from==='GreyPlastic'){put('frame',MATTE,g,leather);continue;}
    const right=hi.x<-.05,thin=hi.x-lo.x<.0045;
    if(right&&thin){
        // Вторая звезда стояла неподвижно внутри вращающейся — убираем. Задняя едет с колесом.
        if(hi.z<-.6)put('rearWheel',METAL,g,dark);
        continue;
    }
    if(right&&hi.x-lo.x<.012&&lo.y>.26&&hi.y<.52)continue;    // старая неподвижная цепь
    if(lo.y>1.15&&lo.z>.3)put('steering',METAL,g,steel);     // вынос поворачивается вместе с рулём
    else if(lo.y>.9&&lo.z>.3)put('frame',PAINT,g,cream);     // рулевая колонка
    else if(lo.y>1.2)put('frame',METAL,g,steel);              // рамки седла
    else if(hi.y>1.25){
        // Труба седла и зажим у автора — один кусок: зажим сверху делаем стальным.
        const head=[],tubes=[],p=g.attributes.position;
        for(let i=0;i<p.count;i+=3)(Math.min(p.getY(i),p.getY(i+1),p.getY(i+2))>1.2?head:tubes).push(i,i+1,i+2);
        const part=list=>{const h=g.clone();h.setIndex(list);return h;};
        put('frame',METAL,part(head),steel);put('frame',PAINT,part(tubes),teal);
    }
    else if(hi.y-lo.y>.07&&hi.z-lo.z>.3)put('frame',PAINT,g,teal);
    else put('frame',METAL,g,dark);
}
for(const {g,lo,hi,from,n} of pieces(meshNodes.steering)){
    if(n<5)continue;                                          // обрывки тросов
    if(from==='GreyPlastic')put('steering',MATTE,g,leather);
    else if(from==='BlackRough')put('steering',METAL,g,hi.z>.58||Math.min(Math.abs(lo.x),Math.abs(hi.x))>.24?steel:dark);
    else if(hi.y>1.1)put('steering',METAL,g,steel);
    else if(hi.y>.9)put('steering',PAINT,g,teal);
    else put('steering',METAL,g,steel);
}
for(const name of ['frontWheel','rearWheel'])for(const {g,from,n} of pieces(meshNodes[name])){
    if(from!=='MetalWhite'||n>200)continue;                   // от колеса берём спицы, обод и шина новые
    put(name,METAL,g,steel);
}
for(const {g,lo,hi} of pieces(meshNodes.crank))put('crank',METAL,g,hi.x-lo.x>.02?steel:'#9a9ea1');
for(const side of ['pedalL','pedalR'])for(const {g} of pieces(meshNodes[side]))put(side,MATTE,g,black);

// --- Новые детали. ---
// Тело вращения вокруг оси колеса. Профиль: [радиус, вбок, цвет]; угол от носа вверх.
function revolve(profile,segments,[y,z],start=0,length=2*Math.PI){
    let area=0;
    for(let i=0;i<profile.length;i++){const a=profile[i],b=profile[(i+1)%profile.length];area+=a[0]*b[1]-b[0]*a[1];}
    const ring=area>0?profile:[...profile].reverse(),loop=[...ring,ring[0]];
    const g=new T.LatheGeometry(loop.map(p=>new T.Vector2(p[0],p[1])),segments,start,length);
    const data=[];
    for(let i=0;i<=segments;i++)for(const p of loop)data.push(...new T.Color(p[2]||'#fff').toArray());
    g.setAttribute('color',new T.Float32BufferAttribute(data,3));
    return g.rotateZ(Math.PI/2).translate(0,y,z);
}
function tube(points,radius,node,material,color,{sides=6,steps=(points.length-1)*5}={}){
    const curve=points.length===2?new T.LineCurve3(...points):new T.CatmullRomCurve3(points);
    put(node,material,new T.TubeGeometry(curve,points.length===2?1:steps,radius,sides),color);
}
function box(node,material,color,size,at,turn=0){
    put(node,material,new T.BoxGeometry(...size).rotateX(turn).translate(...at),color);
}
const at=([y,z],r,a,x=0)=>v(x,y+r*Math.sin(a),z+r*Math.cos(a));
const deg=Math.PI/180;

for(const [name,hub] of [['frontWheel',front],['rearWheel',rear]]){
    // Чёрный протектор и светлая боковина. Наружный радиус прежний: на нём держится подвеска в ride.js.
    const half=[[.463,0,rubber],[.4605,.0095,rubber],[.447,.0198,rubber],[.446,.02,tan],[.443,.0205,tan],[.4315,.0168,tan]];
    put(name,MATTE,revolve([...half,...half.slice(1).reverse().map(([r,x,c])=>[r,-x,c])],48,hub));
    put(name,METAL,revolve([[.434,.0152,steel],[.4,.0145,steel],[.387,.007,steel],[.387,-.007,steel],[.4,-.0145,steel],[.434,-.0152,steel]],48,hub));
    // Оранжевые отражатели на спицах: видно, как крутится колесо.
    for(const a of [35,215])box(name,MATTE,amber,[.01,.024,.07],at(hub,.29,a*deg).toArray(),-(a+90)*deg);
}

// Крылья с загнутыми краями, подпорки к осям.
function fender(node,hub,from,to,stays){
    const outer=[[.472,.034],[.482,.028],[.488,.014],[.4895,0],[.488,-.014],[.482,-.028],[.472,-.034]];
    const inner=outer.map(([r,x])=>[r-.0035,x*.93]).reverse();
    const profile=[...outer,...inner].map(p=>[...p,teal]);
    put(node,PAINT,revolve(profile,20,hub,from*deg,(to-from)*deg));
    for(const a of stays)for(const x of [-1,1])
        tube([at(hub,.476,a*deg,x*.032),at(hub,.02,a*deg,x*.062)],.0032,node,METAL,steel,{sides:5});
}
fender('steering',front,38,200,[186]);
fender('frame',rear,30,176,[128,166]);


// Выдвинутый стальной штырь седла и хомут — поверх трубы рамы.
const seatTube=y=>v(0,y,-.3553-.334*(y-1.1));
tube([seatTube(1.10),seatTube(1.235)],.0262,'frame',METAL,steel,{sides:12});
tube([seatTube(1.085),seatTube(1.108)],.030,'frame',METAL,dark,{sides:12});

// Передний тормоз и тросы: оба идут от ручек и поворачиваются с рулём.
box('steering',METAL,steel,[.062,.03,.022],[0,.963,.497],-.3);
for(const x of [-1,1])box('steering',MATTE,black,[.012,.02,.05],[x*.03,.925,.485],-1);
tube([v(.215,1.16,.555),v(.13,1.135,.615),v(.045,1.05,.585),v(.012,.975,.51)],.0042,'steering',MATTE,black,{sides:5});
tube([v(-.215,1.16,.555),v(-.12,1.13,.605),v(-.04,1.055,.54),v(-.02,1.0,.455)],.0042,'steering',MATTE,black,{sides:5});

// Фара на рулевой колонке, звонок, красный фонарь на заднем крыле.
const lampAt=(g,z)=>g.rotateX(Math.PI/2).translate(0,1.075,z);
put('steering',METAL,lampAt(new T.CylinderGeometry(.036,.024,.062,14),.505),steel);
put('steering',MATTE,lampAt(new T.SphereGeometry(.033,14,4,0,2*Math.PI,0,Math.PI/2).scale(1,.35,1),.535),glass);
box('steering',METAL,dark,[.014,.016,.07],[0,1.075,.45]);
put('steering',METAL,new T.SphereGeometry(.027,12,5,0,2*Math.PI,0,Math.PI/2).translate(-.13,1.197,.5),steel);
put('steering',METAL,new T.CylinderGeometry(.027,.02,.006,12).translate(-.13,1.195,.5),dark);
const tail=at(rear,.502,158*deg);
put('frame',MATTE,new T.SphereGeometry(.024,10,6).scale(1,1.1,.75).translate(...tail.toArray()),red);

// Отражатели на педалях: спереди и сзади площадки.
for(const [node,x,z] of [['pedalL',.198,-.348],['pedalR',-.198,.104]])
    for(const s of [-1,1])box(node,MATTE,amber,[.055,.012,.004],[x,.389,z+s*.0645]);

// Подножка слева у задней оси. Опущена; ride.js складывает её назад на ходу.
const standAt=[.06,.40,-.56];
tube([v(...standAt),v(.09,.33,-.55),v(.2,.034,-.53)],.0085,'stand',METAL,steel,{steps:4});
put('stand',MATTE,new T.CylinderGeometry(.013,.016,.022,8).translate(.202,.031,-.53),black);
box('frame',METAL,dark,[.02,.035,.035],[.05,.405,-.56]);

// --- Цепь: обходит обе звезды, одна форма сдвигает её ровно на одно звено. ---
const big=.1135,small=.0445,X=-.0585;
const dy=rear[0]-bottom[0],dz=rear[1]-bottom[1],gap=Math.hypot(dy,dz),base=Math.atan2(dy,dz);
const open=Math.acos((big-small)/gap),line=gap*Math.sin(open);
const arcBig=(2*Math.PI-2*open)*big,arcSmall=2*open*small,total=arcBig+arcSmall+2*line;
const links=Math.round(total/.0445);
const spot=(c,r,a)=>({y:c[0]+r*Math.sin(a),z:c[1]+r*Math.cos(a)});
// Точка на расстоянии s по ходу цепи. Верхняя ветвь бежит вперёд, к педалям, как при езде.
function along(s){
    s=((s%total)+total)%total;
    if(s<arcBig)return spot(bottom,big,base-open-s/big);
    s-=arcBig;
    const a=spot(bottom,big,base+open),b=spot(rear,small,base+open);
    if(s<line)return {y:a.y+(b.y-a.y)*s/line,z:a.z+(b.z-a.z)*s/line};
    s-=line;
    if(s<arcSmall)return spot(rear,small,base+open-s/small);
    s-=arcSmall;
    const c=spot(rear,small,base-open),d=spot(bottom,big,base-open);
    return {y:c.y+(d.y-c.y)*s/line,z:c.z+(d.z-c.z)*s/line};
}
function chainAt(shift){
    const list=[],period=total/links;
    for(let i=0;i<links;i++)for(const [offset,width,height,color] of [[0,.0095,.0135,'#8c8f91'],[.5,.0055,.0115,'#6b6e70']]){
        const a=along((i+offset+shift)*period),b=along((i+offset+shift+.56)*period);
        const angle=-Math.atan2(b.y-a.y,b.z-a.z),size=Math.hypot(b.y-a.y,b.z-a.z);
        const g=new T.BoxGeometry(width,height,size).rotateX(angle).translate(X,(a.y+b.y)/2,(a.z+b.z)/2);
        const c=new T.Color(color).toArray(),n=g.attributes.position.count;
        g.setAttribute('color',new T.Float32BufferAttribute(Array.from({length:n},()=>c).flat(),3));
        list.push(g.toNonIndexed());
    }
    return list;
}
parts.chain={[CHAIN]:chainAt(0)};
const chainNext=chainAt(1);

// --- Сборка файла. ---
const materials={
    [PAINT]:doc.createMaterial(PAINT).setRoughnessFactor(.3).setMetallicFactor(.12),
    [METAL]:doc.createMaterial(METAL).setRoughnessFactor(.32).setMetallicFactor(.38),
    [CHAIN]:doc.createMaterial(CHAIN).setRoughnessFactor(.4).setMetallicFactor(.38),   // свой: у цепи есть вторая форма
    [MATTE]:doc.createMaterial(MATTE).setRoughnessFactor(.72).setMetallicFactor(0)
};
const frame=pivot('frame'),origin=n=>n.getWorldTranslation();
for(const [name,place] of [['chain',null],['stand',standAt]]){
    const n=doc.createNode(name),o=origin(frame);
    if(place)n.setTranslation(place.map((x,i)=>x-o[i]));
    frame.addChild(n);
}
// Доля звена на радиан педалей: ride.js двигает цепь вместе со звездой.
pivot('chain').setExtras({linksPerRadian:big*links/total});
const join=(list,key,size)=>{
    const out=new Float32Array(list.reduce((n,g)=>n+g.attributes[key].count,0)*size);let i=0;
    for(const g of list){out.set(g.attributes[key].array,i);i+=g.attributes[key].array.length;}
    return out;
};
const accessor=(array,type)=>doc.createAccessor().setType(type).setArray(array).setBuffer(buffer);
const holder={frame:meshNodes.frame,rearWheel:meshNodes.rearWheel,frontWheel:meshNodes.frontWheel,crank:meshNodes.crank,
    pedalL:meshNodes.pedalL,pedalR:meshNodes.pedalR,steering:pivot('forkAndBars')};
let triangles=0;
for(const [name,byMaterial] of Object.entries(parts)){
    const node=pivot(name),mesh=doc.createMesh('bike_'+name),o=origin(node);
    const move=a=>{for(let i=0;i<a.length;i++)a[i]-=o[i%3];return a;};
    for(const [material,list] of Object.entries(byMaterial)){
        const position=move(join(list,'position',3));triangles+=position.length/9;
        const rgb=join(list,'color',3),rgba=new Uint8Array(rgb.length/3*4);
        for(let i=0;i<rgb.length/3;i++){
            for(let k=0;k<3;k++)rgba[i*4+k]=Math.round(rgb[i*3+k]*255);
            rgba[i*4+3]=255;
        }
        const prim=doc.createPrimitive().setMaterial(materials[material])
            .setAttribute('POSITION',accessor(position,'VEC3'))
            .setAttribute('NORMAL',accessor(join(list,'normal',3),'VEC3'))
            .setAttribute('COLOR_0',accessor(rgba,'VEC4').setNormalized(true));
        if(name==='chain'){
            const next=move(join(chainNext,'position',3));
            prim.addTarget(doc.createPrimitiveTarget('next').setAttribute('POSITION',accessor(next.map((x,i)=>x-position[i]),'VEC3')));
        }
        mesh.addPrimitive(prim);
    }
    if(name==='chain')mesh.setWeights([0]);
    // Узел с сеткой — отдельный лист: сжатие ставит на него свой масштаб.
    const leaf=holder[name]||doc.createNode(name+'Mesh');
    leaf.setMesh(mesh).setTranslation([0,0,0]).setScale([1,1,1]);
    if(!holder[name])node.addChild(leaf);
}
await doc.transform(weld(),prune({keepExtras:true,keepLeaves:true}),
    quantize({quantizePosition:16,quantizeNormal:8,quantizeColor:8}));
doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({method:EXTMeshoptCompression.EncoderMethod.QUANTIZE});
await io.write(target,doc);
console.log('треугольников',triangles,'звеньев',links);
