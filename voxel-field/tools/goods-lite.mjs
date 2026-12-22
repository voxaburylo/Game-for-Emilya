// Облегчённые вещи для телефона: та же картинка-атлас, примерно вдвое меньше треугольников.
// Запуск: node tools/goods-lite.mjs walk/city/inside/biz-goods.glb walk/city/inside/biz-goods-lite.glb
// Так же сделаны city/ua/aircon-lite.glb и manhole-lite.glb, третий параметр .33 и .2.
// Нужны: @gltf-transform/core@4, extensions@4, functions@4, meshoptimizer.
import {NodeIO} from '@gltf-transform/core';import {ALL_EXTENSIONS} from '@gltf-transform/extensions';
import {weld,prune} from '@gltf-transform/functions';
import {MeshoptEncoder,MeshoptDecoder,MeshoptSimplifier} from 'meshoptimizer';
const [from,to,share]=process.argv.slice(2);   // share — доля треугольников, если вещь не из списка ниже
await Promise.all([MeshoptEncoder.ready,MeshoptDecoder.ready,MeshoptSimplifier.ready]);
const io=new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({'meshopt.encoder':MeshoptEncoder,'meshopt.decoder':MeshoptDecoder});
// Сколько оставить: крупные и видные вещи — по своему числу, цветы — чуть меньше половины, остальное — треть.
// Числа подобраны глазами по снимкам «было — стало»: где вещь портилась, оставлено больше.
const keep={barberchair:1600,dog:1500,dolls:1500,castle:800,till:700,catStatue:320,elephant:500,berrycake:560,carrotcake:360,gnome:460,croissant:150,teaset:640,
    stackbear:420,firetruck:360,bunnycar:420,chickcar:360,babycar:400,helicopter:400,plane:420,sheep:320,rings:240,duck:220,wickerbox:420,vaseB:260,vaseC:320};
const whole=/^(bowl|urn|scissors|lemon|lime|towelBlue|planter|xylophone)/;   // и так простые
const budget=(name,n)=>Math.min(n,keep[name]??(whole.test(name)?n:/^(tulip|narcissus)/.test(name)?Math.round(n*.46):/^anemone/.test(name)?Math.round(n*.65):/^fish/.test(name)?200:Math.max(110,Math.round(n*(+share||.4)))));
const d=await io.read(from),r=d.getRoot(),buffer=r.listBuffers()[0];
await d.transform(weld());
let was=0,now=0;
for(const m of r.listMeshes())for(const p of m.listPrimitives()){
    const P=p.getAttribute('POSITION'),N=p.getAttribute('NORMAL'),U=p.getAttribute('TEXCOORD_0'),count=P.getCount(),a=new Float32Array(count*5),pos=new Float32Array(count*3);
    for(let i=0;i<count;i++){pos.set(P.getElement(i,[]),i*3);a.set([...U.getElement(i,[]),...N.getElement(i,[])],i*5);}
    const I=new Uint32Array(p.getIndices().getArray()),n=I.length/3,want=budget(m.getName(),n);
    // Развёртка вещи занимает 1/8 атласа, поэтому вес у неё большой: иначе картинка размажется на соседнюю.
    // Сначала без разрезания швов; если вещь вся из кусочков (сканы), швы разрешаем, но держим картинку крепче.
    const cut=(uv,flags)=>{for(let i=0;i<count;i++){a[i*5]=U.getElement(i,[])[0]*uv;a[i*5+1]=U.getElement(i,[])[1]*uv;}return MeshoptSimplifier.simplifyWithAttributes(I,pos,3,a,5,[1,1,.2,.2,.2],null,want*3,.12,flags);};
    if(want===n){was+=n;now+=n;continue;}
    let [out,error]=cut(8,[]),how='';
    if(out.length>want*3*1.3){[out,error]=cut(24,['Permissive']);how='швы';}
    p.setIndices(d.createAccessor().setType('SCALAR').setArray(count>65535?out:new Uint16Array(out)).setBuffer(buffer));
    was+=n;now+=out.length/3;console.log(m.getName(),n,'→',out.length/3,'ошибка',error.toFixed(3),how);
}
await d.transform(weld(),prune());
await io.write(to,d);console.log('всего',was,'→',now);
