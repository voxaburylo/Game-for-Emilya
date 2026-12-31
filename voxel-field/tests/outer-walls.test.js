'use strict';
// 31.12.2026: дом снаружи. Раньше стена висела на 8 см впереди своего фундамента, на углу
// оштукатуренного дома оставалась полоска голого кирпича, а за балконом не было стены.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const THREE=require('../walk/three.min.js');

const pen=new Proxy({},{get:(o,k)=>k in o?o[k]:k==='createImageData'||k==='getImageData'?(...a)=>({data:new Uint8ClampedArray(4*a.at(-1)*a.at(-2))}):()=>({addColorStop(){}}),set:(o,k,v)=>{o[k]=v;return true;}});
const document={createElement:()=>({width:0,height:0,getContext:()=>pen})};
function house(cells,{cover}={}){
    class Loader{load(){return new THREE.Texture();}}
    const fake={...THREE,TextureLoader:Loader};
    const ctx=vm.createContext({THREE:fake,console,document,setTimeout,clearTimeout,navigator:{userAgent:'node'},localStorage:{getItem:()=>null,setItem(){}},
        fetch:()=>new Promise(()=>{}),performance:{now:()=>0},fieldWind:{material:m=>m}});
    ctx.globalThis=ctx;
    for(const f of ['decor-data.js','interior-trim.js','roof.js','cottage-garden.js'])vm.runInContext(fs.readFileSync(path.join(__dirname,'../walk',f),'utf8'),ctx,{filename:f});
    // the head of earth.js: sizes, materials and wall addresses, without the game around them
    const src=fs.readFileSync(path.join(__dirname,'../walk/earth.js'),'utf8'),grab=re=>src.match(re)[0];
    vm.runInContext([grab(/const wallHeight=[^;]*;/),grab(/function wallKey[^\n]*/),grab(/function wallBounds[\s\S]*?\n}/),
        grab(/const foundationMaterials=[\s\S]*?\n}\);/),grab(/const floorMaterials=[\s\S]*?\n}\);/),grab(/function foundationFinish[\s\S]*?\n}/)].join('\n'),ctx);
    const landscape=new Map(cells.map(c=>[c.x+','+c.z,{type:'foundation',finish:'stone',floor:'laminate-3',deck:1,...c}])),walls=new Map();
    const at=(x,z)=>landscape.get(Math.round(x)+','+Math.round(z))||null,key=vm.runInContext('wallKey',ctx);
    const add=(x,z,axis,deck,out)=>walls.set(key(x,z,axis),{x,z,axis,deck,material:'white-brick',...(cover?{cover:{[out]:{id:cover}}}:{})});
    for(const c of landscape.values()){
        if(c.balcony)continue;
        const free=(x,z)=>{const n=at(x,z);return !n||n.balcony;};
        if(free(c.x,c.z-1))add(c.x,c.z,'x',c.deck,'-');if(free(c.x,c.z+1))add(c.x,c.z+1,'x',c.deck,'+');
        if(free(c.x-1,c.z))add(c.x,c.z,'z',c.deck,'-');if(free(c.x+1,c.z))add(c.x+1,c.z,'z',c.deck,'+');
    }
    const earth={landscape,walls,beds:new Map(),revision:1,foundationAt:at,landscapeAt:()=>null,bedAt:()=>null};
    const scene=new THREE.Scene(),cottage=ctx.createCottageGarden(fake,scene,{plants:[]},()=>.6,earth,null);
    cottage.setLevel(null,{alpha:1,lower:{hidden:new Set(),walls:new Set(),cells:new Set()}});cottage.setLevel(null,null);
    const quads=re=>scene.children.filter(m=>m.visible&&re.test(m.name)&&m.geometry.attributes.position).flatMap(m=>{
        const p=m.geometry.attributes.position,n=m.geometry.attributes.normal,uv=m.geometry.attributes.uv,out=[];
        for(let i=0;i<p.count;i+=4)out.push({name:m.name,n:[n.getX(i),n.getY(i),n.getZ(i)].map(v=>Math.round(v*100)/100),
            p:[0,1,2,3].map(j=>[p.getX(i+j),p.getY(i+j),p.getZ(i+j)]),uv:[0,1,2,3].map(j=>[uv.getX(i+j),uv.getY(i+j)])});
        return out;
    });
    return {quads,scene,cottage,earth};
}
const block=(x0,x1,z0,z1,more={})=>{const out=[];for(let x=x0;x<=x1;x++)for(let z=z0;z<=z1;z++)out.push({x,z,...more});return out;};
const most=(qs,i,sign)=>Math.max(...qs.flatMap(q=>q.p.map(p=>p[i]*sign)));

test('Цоколь выступает из-под стены со всех сторон, а не прячется под ней',()=>{
    const {quads}=house(block(0,3,0,2)),wall=quads(/^wall-/),stone=quads(/^foundation-stone/),ledge=quads(/^foundation-slab/);
    for(const [i,s] of [[0,1],[0,-1],[2,1],[2,-1]]){
        assert.ok(most(stone,i,s)>most(wall,i,s)+.01,'камень дальше стены');
        assert.ok(most(ledge,i,s)>most(stone,i,s)+.01,'полочка дальше камня');
    }
    assert.ok(Math.min(...stone.flatMap(q=>q.p.map(p=>p[1])))<.6,'камень уходит в землю');
    assert.ok(Math.max(...ledge.flatMap(q=>q.p.map(p=>p[1])))<=1,'полочка не выше пола');
    assert.equal(quads(/^foundation-sand/).length,0,'песочной каймы больше нет');
});
test('На углу дома штукатурка закрывает и торец стены',()=>{
    const {quads}=house(block(0,3,0,2),{cover:'white_stucco'}),plain=quads(/^wall-white-brick/);
    // all four outer planes of the house, 8 cm in front of the slab
    for(const [axis,at,n] of [[0,-.58,-1],[0,3.58,1],[2,-.58,-1],[2,2.58,1]])
        assert.equal(plain.filter(q=>q.n[axis]===n&&q.p.every(p=>Math.abs(p[axis]-at)<1e-4)).length,0,'голый кирпич снаружи');
});
test('Кирпич не обрывается на углах: рисунок продолжается за угол',()=>{
    const {quads}=house([...block(0,4,0,3),...block(0,1,4,5)]);
    const outer=quads(/^wall-white-brick/).filter(q=>Math.abs(q.n[1])<.01),frac=v=>((v%1)+1)%1;
    // at every outer corner edge the two faces have the same horizontal place in the picture
    for(const [x,z] of [[-.58,-.58],[4.58,-.58],[4.58,3.58],[1.58,5.58],[-.58,5.58]]){
        const us=outer.flatMap(q=>q.p.map((p,i)=>Math.hypot(p[0]-x,p[2]-z)<1e-4?frac(q.uv[i][0]):null)).filter(u=>u!==null);
        assert.ok(us.length>=4,'угол '+x+','+z);
        for(const u of us){const d=Math.abs(u-us[0]);assert.ok(Math.min(d,1-d)<1e-3,'угол '+x+','+z+': '+us);}
    }
});
test('За балконом у дома есть цоколь',()=>{
    const {quads}=house([...block(0,3,0,2),{x:4,z:1,balcony:true}]);
    const back=quads(/^foundation-stone/).filter(q=>q.n[0]===1&&q.p.every(p=>p[0]>3.5&&p[0]<3.7&&p[2]>.45&&p[2]<1.55));
    assert.ok(back.length>=2,'под балконом дыра');
});
test('Касание цоколя выбирает клетку дома, а не траву рядом',()=>{
    const {cottage,scene,earth}=house(block(0,3,0,2));scene.updateMatrixWorld(true);
    for(const [from,dir] of [[[1,.8,8],[0,0,-1]],[[-8,.8,1],[1,0,0]],[[1,5,2.6],[0,-1,0]]]){
        const p=cottage.pickFoundation(new THREE.Raycaster(new THREE.Vector3(...from),new THREE.Vector3(...dir)),Infinity);
        assert.ok(p&&earth.foundationAt(p.x,p.z),'мимо дома: '+from);
    }
});
test('Обломки стены не чёрные: у них есть цвет вершин',()=>{
    const src=fs.readFileSync(path.join(__dirname,'../walk/debris.js'),'utf8');
    assert.match(src.match(/function fragment[\s\S]*?\n    }\n/)[0],/setAttribute\('color'/);
});
