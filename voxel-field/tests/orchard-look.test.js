'use strict';
// Вид фруктовых деревьев: плоды снаружи кроны, ветки не лежат на земле, модель не тяжелее прежней.
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const THREE=require('../walk/three.min.js');
const read=f=>fs.readFileSync(path.join(__dirname,'../walk',f),'utf8');
const HOUR=3600e3;

function garden(trees,weather){
    const scene=new THREE.Scene(),store={'riverside.walk.orchard.v1':JSON.stringify(trees)},files=[],bag=[];
    class TextureLoader{load(url){files.push(url);const t=new THREE.Texture();t.name=url;return t;}}
    class GLTFLoader{load(url,done){const s=new THREE.Scene();s.add(new THREE.Mesh(new THREE.SphereGeometry(1,8,6),new THREE.MeshBasicMaterial()));done({scene:s});}}
    const T={...THREE,TextureLoader,GLTFLoader};
    const c=vm.createContext({THREE:T,console,performance,structuredClone,WorldWeather:weather,
        localStorage:{getItem:k=>store[k]??null,setItem:(k,v)=>{store[k]=v;}}});
    vm.runInContext(read('vendor/ez-tree.min.js')+';globalThis.EzTree=EzTree;',c);
    vm.runInContext(read('plant-life.js')+';globalThis.createOrchard=createOrchard;',c);
    const orchard=c.createOrchard(T,{scene,ground:()=>0,earth:{landscape:new Map(),gather:(k,n)=>{bag.push([k,n]);return true;}},
        acts:{perform:(name,o)=>{for(let n=0;n<3;n++)o.onShake?.(n);o.done();}},bump(){},message(){},react(){},openMenu(){},
        sightTarget:{value:new THREE.Vector3()},sightRoom:{value:0}});
    const tick=async()=>{await new Promise(r=>setTimeout(r,5));orchard.update(.05);};
    return {orchard,scene,files,bag,tick,
        crowns:()=>scene.children.filter(o=>o.isGroup),
        fruit:()=>scene.children.filter(o=>o.isInstancedMesh&&o.instanceMatrix.count===1440).reduce((n,m)=>n+m.count,0)};
}
const old=(kind,x=0,shaken=HOUR)=>({x,z:0,kind,planted:Date.now()-30*HOUR,shaken:Date.now()-shaken});

test('Взрослые яблоня и груша: плоды висят снаружи кроны, под ветками можно пройти, треугольников меньше прежнего',async()=>{
    for(const kind of ['apple','pear']){
        const g=garden([old(kind)]);await g.tick();
        const [tree]=g.crowns();assert.ok(tree);
        const [wood,leaves]=tree.children,count=m=>(m.geometry.index?.count||m.geometry.attributes.position.count)/3;
        assert.ok(count(wood)+count(leaves)<9000,kind+' '+(count(wood)+count(leaves)));   // было 11 500
        const s=tree.scale.y,p=wood.geometry.attributes.position;let high=0;
        for(let i=0;i<p.count;i++){
            high=Math.max(high,p.getY(i)*s);
            if(Math.hypot(p.getX(i),p.getZ(i))*s>1.6)assert.ok(p.getY(i)*s>1.4,kind+': ветка лежит на земле');
        }
        assert.ok(high>6,kind+' '+high);
        assert.equal(g.fruit(),36);
        // Плод дальше от ствола, чем почти вся листва в ту же сторону.
        const mesh=g.scene.children.find(o=>o.isInstancedMesh&&o.count===36),m=new THREE.Matrix4(),v=new THREE.Vector3();
        const q=leaves.geometry.attributes.position,cards=[];
        for(let k=0;k<q.count;k+=4){const a=new THREE.Vector3();for(let j=0;j<4;j++)a.add(v.fromBufferAttribute(q,k+j));cards.push(tree.localToWorld(a.multiplyScalar(.25)));}
        const mid=new THREE.Vector3(0,cards.reduce((n,a)=>n+a.y,0)/cards.length,0);let hidden=0;
        for(let i=0;i<36;i++){
            mesh.getMatrixAt(i,m);const f=new THREE.Vector3().setFromMatrixPosition(m).sub(mid),l=f.length(),d=f.clone().divideScalar(l);
            const before=cards.filter(a=>{const r=a.clone().sub(mid),along=r.dot(d);return along>l+.15&&r.addScaledVector(d,-along).length()<.3;}).length;
            if(before>2)hidden++;
        }
        assert.ok(hidden<=4,kind+': спрятано '+hidden+' из 36');
    }
});
test('Цветение и осень меняют только картинку листвы, зимой листьев нет',async()=>{
    const map=async(shaken,weather)=>{const g=garden([old('apple',0,shaken)],weather);await g.tick();return g.crowns()[0].children[1]?.material;};
    assert.match((await map(3*60e3)).map.name,/leaf-apple-bloom/);
    assert.match((await map(HOUR)).map.name,/leaf-apple\.webp/);
    const autumn=await map(HOUR,{autumn:true});assert.ok(autumn.color.r>1.4*autumn.color.g);
    assert.equal(await map(HOUR,{winter:true}),undefined);
});
test('Саженец растёт плавно, без скачков высоты больше 25 см',async()=>{
    let last=0;
    for(let k=0;k<=30;k++){
        const g=garden([{x:0,z:0,kind:'apple',planted:Date.now()-k/30*15*60e3,shaken:0}]);await g.tick();
        const [tree]=g.crowns();tree.updateWorldMatrix(true,true);
        const h=new THREE.Box3().setFromObject(tree.children[0]).max.y;
        assert.ok(h>=last-.12&&h-last<(k?.25:1),k+': '+last.toFixed(2)+' → '+h.toFixed(2));last=h;
    }
});
test('Тряска: падают все плоды, в рюкзак прежние 14 яблок, картинка листьев одна на все деревья',async()=>{
    const g=garden([old('apple'),old('apple',9),old('apple',18)]);await g.tick();
    assert.equal(g.fruit(),108);
    g.orchard.marks().find(m=>m.need==='shake').run();await g.tick();
    assert.deepEqual(g.bag,[['apple',14]]);
    assert.equal(g.fruit(),72);
    const loose=g.scene.children.filter(o=>o.isInstancedMesh&&o.instanceMatrix.count===72);
    assert.equal(loose.reduce((n,m)=>n+m.count,0),36);
    assert.ok(g.files.filter(f=>/leaf-apple\.webp/.test(f)).length<=1);
    for(let i=0;i<120;i++)g.orchard.update(.05);
    assert.equal(loose.reduce((n,m)=>n+m.count,0),0);
});
