'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {load,WALK}=require('../tools/harness');
const THREE=require('../walk/three.min.js');
const {ctx}=load();
for(const file of ['city-details','venue-goods','school-decor'])vm.runInContext(fs.readFileSync(path.join(WALK,file+'.js'),'utf8'),ctx);
const prints=vm.runInContext('VENUE_PRINTS',ctx);

// Имена моделей в файле с мелочами.
const glb=fs.readFileSync(path.join(WALK,'city/inside/goods.glb'));
const json=JSON.parse(glb.subarray(20,20+glb.readUInt32LE(12)).toString());
const models=new Set(json.nodes.filter(n=>n.mesh!==undefined).map(n=>n.name));

// Настоящий набор, который запоминает, что и куда поставили.
const createGoods=ctx.createVenueGoods;
function recorder(log){
    const real=createGoods(THREE,{tex:()=>new THREE.Texture(),shared:new Set(),mobile:false});
    return {...real,stock(){
        const st=real.stock(),out={};
        for(const key of Object.keys(st))out[key]=(...a)=>{log.push([key,...a]);const r=st[key](...a);return r===st?out:r;};
        return out;
    }};
}

test('Каждая мелочь из кода есть в файле моделей или на листе картинок',()=>{
    assert.ok(models.size>=36);
    for(const file of ['city-interiors.js','school-decor.js']){
        const text=fs.readFileSync(path.join(WALK,file),'utf8');
        for(const [,name] of text.matchAll(/st\.put\('([^']+)'/g))assert.ok(models.has(name),file+': '+name);
        for(const [,name] of text.matchAll(/st\.(?:print|pack|bottle)\('([^']+)'/g))assert.ok(prints[name],file+': '+name);
    }
    for(const [name,[u,v,w,h]] of Object.entries(prints))assert.ok(u>=0&&v>=0&&w>0&&h>0&&u+w<=1&&v+h<=1,name);
});

test('Пачки и бутылки стоят на полке, лицо смотрит в зал',()=>{
    const st=ctx.createVenueGoods(THREE,{tex:()=>new THREE.Texture(),shared:new Set(),mobile:false}).stock(),root=new THREE.Group();
    st.pack('milk',1,2,3,.1,.2,.06);st.bottle('water',2,2,3,.04,.3);st.finish(root);
    const g=root.children[0].geometry;g.computeBoundingBox();
    const {min,max}=g.boundingBox,near=(a,b)=>assert.ok(Math.abs(a-b)<1e-5,a+' '+b);
    near(min.y,2);near(max.y,2.3);near(min.x,.95);
    near(g.attributes.normal.getZ(0),1);near(g.attributes.position.getZ(0),3.03);
});

test('Мелочи класса остаются в комнате и не мешают проходу к доске',()=>{
    const log=[];
    ctx.createVenueGoods=()=>recorder(log);
    const W=9.4,D=7.6,H=3.3,scene=new THREE.Group();
    ctx.dressClassroom(THREE,scene,{W,D,H,rows:[-.6,1.05,2.7],cols:[-2.6,0,2.6],mobile:false,tex:()=>new THREE.Texture()});
    ctx.createVenueGoods=createGoods;
    assert.ok(scene.children.length>=2);
    const box=new THREE.Box3().setFromObject(scene);
    assert.ok(box.min.x>-W/2-.1&&box.max.x<W/2+.1&&box.min.z>-D/2-.1&&box.max.z<D/2+.1&&box.min.y>-.01&&box.max.y<H);
    for(const [kind,name,x,y,z] of log)if(kind==='put'&&y<.5)assert.ok(Math.abs(x)>3||z>-1,name+' на проходе');
    assert.ok(log.some(a=>a[1]==='ukraine')&&log.some(a=>a[1]==='football'));
});

test('Вечером лампа горит в здании, где стоит герой, и гаснет, когда он вышел',()=>{
    const src=fs.readFileSync(path.join(WALK,'sky-light.js'),'utf8'),box={THREE,Math,console};box.globalThis=box;
    vm.createContext(box);vm.runInContext(src+';globalThis.createSkyLight=createSkyLight;',box);
    const light=box.createSkyLight(THREE,new THREE.Scene(),{},{}),room={x:5,z:7,deck:2,high:3,size:6},p={x:5,z:7};
    const wait=r=>{for(let i=0;i<200;i++)light.update(.05,p,r);return light.lamp.intensity;};
    assert.equal(wait(null),0);
    assert.ok(wait(room)>5);
    assert.deepEqual(light.lamp.position.toArray(),[5,5,7]);
    assert.equal(wait(null),0);
});
