'use strict';
// Клумбы 31.12.2026: растения из models/flowers (tools/flower-beds) и объёмные бордюры.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const WALK=path.join(__dirname,'../walk'),THREE=require(path.join(WALK,'three.min.js'));
const names=['rose','lavender','meadow','tulip','narcissus','anemone','ranunculus'];
const read=file=>{
    const b=fs.readFileSync(path.join(WALK,'models/flowers',file+'.mesh')),n=b.readUInt32LE(0),k=b.readUInt32LE(4);
    assert.ok(b.length>=8+n*32+k*2,file+': файл обрезан');
    const v=new Float32Array(b.buffer.slice(b.byteOffset+8,b.byteOffset+8+n*32)),ix=[];
    for(let i=0;i<k;i++)ix.push(b.readUInt16LE(8+n*32+i*2));
    return {n,v,ix};
};
globalThis.document={createElementNS:()=>({addEventListener(){},removeEventListener(){}})};
async function garden({winter=false,cells}){
    const ctx=vm.createContext({console,navigator:{},Math,Object,Map,Set,Uint32Array,Float32Array,Uint16Array,
        fieldWind:{material:m=>{m.onBeforeCompile=()=>{};m.customProgramCacheKey=()=>'wind';return m;}},tiltGardenBase(){},foundationMaterials:{},decorReliefFile:()=>null,decorDetail:()=>({mobile:true,anisotropy:4}),floorMaterials:{},interiorTrimMaterial:T=>new T.MeshLambertMaterial(),layInteriorTrim(){},
        borderMaterials:['logEdge','boardEdge','wovenEdge','edge','cutEdge'],pathMaterials:[],floorFade:()=>({add(){},clear(){},update(){}}),
        WorldWeather:{winter,autumn:false,patchSnow:m=>m},
        document:{createElement:()=>({getContext:()=>new Proxy({},{get:(t,k)=>k==='createLinearGradient'?()=>({addColorStop(){}}):k==='createImageData'?(w,h)=>({data:new Uint8ClampedArray(w*h*4)}):()=>{},set:()=>true})}),
            createElementNS:()=>({addEventListener(){},removeEventListener(){}})},
        fetch:async url=>{const b=fs.readFileSync(path.join(WALK,url));return {arrayBuffer:async()=>b.buffer.slice(b.byteOffset,b.byteOffset+b.length)};}});
    vm.runInContext(fs.readFileSync(path.join(WALK,'cottage-garden.js'),'utf8')+';this.create=createCottageGarden;',ctx);
    const scene=new THREE.Scene(),earth={revision:1,landscape:new Map(cells.map(c=>[c.x+','+c.z,c])),walls:new Map(),landscapeAt:()=>null,bedAt:()=>null,scraped:new Set()};
    const g=ctx.create(THREE,scene,{},(x,z)=>5+.3*x,earth,null);
    await new Promise(r=>setTimeout(r,60));
    g.update(0,0);return scene;
}
const cell=(x,z,flowers,border)=>({x,z,type:'flowers',flowers,edged:true,border,paid:true});

test('У каждого цветка есть своя модель, и клетка не тяжелее прежней',()=>{
    for(const name of names){
        const parts=fs.readdirSync(path.join(WALK,'models/flowers')).filter(f=>f.startsWith(name+'-')&&f.endsWith('.mesh')).map(f=>f.slice(0,-5));
        assert.ok(parts.includes(name+'-leaf')&&parts.includes(name+'-petal'),name);
        let tris=0;
        for(const part of parts){
            const {n,v,ix}=read(part);tris+=ix.length/3;
            assert.ok(ix.every(i=>i<n),part);
            for(let i=0;i<n;i++){
                assert.ok([...v.subarray(i*8,i*8+8)].every(Number.isFinite),part);
                assert.ok(Math.abs(Math.hypot(v[i*8+3],v[i*8+4],v[i*8+5])-1)<.01,part+': нормаль');
                assert.ok(Math.hypot(v[i*8],v[i*8+2])<.86&&v[i*8+1]>-.1&&v[i*8+1]<.75,part+': вылезает из клетки');
            }
        }
        assert.ok(tris>400&&tris<=2800,name+': '+tris+' треугольников');   // самая тяжёлая клетка раньше: 2772
    }
    for(const f of ['beds.webp','beds.ktx2'])assert.ok(fs.statSync(path.join(WALK,'models/flowers',f)).size<5e5,f);
});

test('Клетка каждого вида рисует зелень и лепестки',async()=>{
    const scene=await garden({cells:names.map((n,i)=>cell(i*2-6,0,n))});
    for(const n of names)for(const part of ['leaf','petal']){
        const m=scene.getObjectByName('bed-'+n+'-'+part);
        assert.ok(m.visible&&m.count===1&&m.geometry.index.count>0,n+'-'+part);
    }
});

test('Зимой цветов нет, а кусты роз и лаванды остаются',async()=>{
    const scene=await garden({winter:true,cells:names.map((n,i)=>cell(i*2-6,0,n))}),seen=[];
    scene.traverse(o=>{if(o.isInstancedMesh&&o.visible&&o.count)seen.push(o.name);});
    assert.deepEqual(seen.sort(),['bed-lavender-leaf','bed-rose-leaf']);
});

test('Все бордюры объёмные, лежат на склоне и окружают клумбу',async()=>{
    for(const kind of ['logEdge','boardEdge','wovenEdge','edge','cutEdge',undefined]){
        const scene=await garden({cells:[cell(0,0,'rose',kind),cell(1,0,'rose',kind)]});
        const timber=['logEdge','boardEdge','wovenEdge'].includes(kind),m=scene.getObjectByName('bed-edge-'+(timber?'path-planks':'rock')),p=m.geometry.attributes.position;
        assert.ok(m.visible,kind);
        assert.equal(scene.getObjectByName('bed-edge-'+(timber?'rock':'path-planks')).visible,false);
        const box=new THREE.Box3().setFromBufferAttribute(p);
        assert.ok(box.min.x<-.4&&box.max.x>1.4&&box.min.z<-.4&&box.max.z>.4,kind);
        for(let i=0;i<p.count;i++){const h=p.getY(i)-(5+.3*p.getX(i));assert.ok(h>=-.04&&h<.26,kind+' '+h);}
        assert.ok(m.geometry.index.count/3/6<340,kind+': '+m.geometry.index.count/18+' треугольников на край');
        // грани смотрят наружу: у южного края нормали в сумме направлены на юг
        const n=m.geometry.attributes.normal;let up=0;
        for(let i=0;i<p.count;i++)if(p.getY(i)-(5+.3*p.getX(i))>.1)up+=n.getY(i);
        assert.ok(up>0,kind+': крышка вывернута');
    }
});
