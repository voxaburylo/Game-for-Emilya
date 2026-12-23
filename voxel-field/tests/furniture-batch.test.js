'use strict';
// 22.12.2026: мебель дома рисуется пачками (furniture-batch.js). Проверяем, что
// пачки рисуют ровно те же куски в тех же местах, исходники на время кадра убраны
// из слоя камеры и сразу после кадра возвращены (выбор касанием их видит), а
// прозрачное, скрытое, двигающееся и «примерка» обрабатываются правильно.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const THREE=require('../walk/three.min.js');
const {createFurnitureBatch}=require('../walk/furniture-batch.js');

const camera=new THREE.PerspectiveCamera(60,1,.1,100);camera.position.set(0,5,8);camera.lookAt(0,0,0);camera.updateMatrixWorld();
const chairGeo=new THREE.BoxGeometry(.4,.9,.4),wood=new THREE.MeshStandardMaterial({color:0x885533});
const legGeo=new THREE.BoxGeometry(.05,.4,.05),seatGeo=new THREE.BoxGeometry(.5,.05,.5);
function chair(x,z){const g=new THREE.Group();g.add(new THREE.Mesh(chairGeo,wood));g.position.set(x,0,z);return g;}
// стол: четыре ножки и крышка одного материала, как у моделей с десятком кусков
function table(x,z,rot=0){
    const g=new THREE.Group(),inner=new THREE.Group();inner.position.y=.2;g.add(inner);
    for(const [a,b] of [[-.2,-.2],[.2,-.2],[-.2,.2],[.2,.2]]){const l=new THREE.Mesh(legGeo,wood);l.position.set(a,0,b);inner.add(l);}
    const top=new THREE.Mesh(seatGeo,wood);top.position.y=.22;inner.add(top);
    g.position.set(x,0,z);g.rotation.y=rot;return g;
}
function setup(prepare=null){
    const scene=new THREE.Scene(),root=new THREE.Group();root.name='furniture';scene.add(root);
    const batch=createFurnitureBatch(THREE,scene,root,{prepare});
    const frame=()=>{scene.updateMatrixWorld();scene.onBeforeRender(null,scene,camera,null);};
    const end=()=>scene.onAfterRender(null,scene,camera);
    const out=scene.getObjectByName('furniture-batch');
    const drawn=()=>out.children.filter(m=>m.visible&&m.count>0);
    return {scene,root,batch,frame,end,out,drawn};
}
const r4=x=>(Math.round(x*1e4)/1e4+0).toFixed(4);
const meshes=o=>{const a=[];o.traverse(m=>{if(m.isMesh)a.push(m);});return a;};
// Мировые положения вершин всего, что рисует пачка.
function batchVerts(drawn){
    const pts=[],m=new THREE.Matrix4(),v=new THREE.Vector3();
    for(const im of drawn){const p=im.geometry.attributes.position;
        for(let i=0;i<im.count;i++){im.getMatrixAt(i,m);for(let k=0;k<p.count;k++)pts.push(v.fromBufferAttribute(p,k).applyMatrix4(m).toArray().map(r4).join());}}
    return pts.sort();
}
function sourceVerts(list){
    const pts=[],v=new THREE.Vector3();
    for(const o of list){const p=o.geometry.attributes.position;for(let k=0;k<p.count;k++)pts.push(v.fromBufferAttribute(p,k).applyMatrix4(o.matrixWorld).toArray().map(r4).join());}
    return pts.sort();
}

test('identical chairs become one instanced draw; originals hidden only during the frame',()=>{
    const {root,frame,end,drawn}=setup();
    const items=[chair(0,0),chair(1,0),chair(2,0),chair(0,1)];for(const c of items)root.add(c);
    frame();
    assert.equal(drawn().length,1);assert.equal(drawn()[0].count,4);
    for(const m of meshes(root))assert.equal(m.layers.mask,0,'hidden from the camera while drawing');
    end();
    for(const m of meshes(root))assert.equal(m.layers.mask,1,'back right after the frame');
    // picking sees the real chairs and never the proxies
    const rc=new THREE.Raycaster(new THREE.Vector3(1,5,0),new THREE.Vector3(0,-1,0));
    frame();end();
    const hit=rc.intersectObject(root.parent,true)[0];
    assert.ok(hit&&hit.object.parent===items[1],'the ray hits the real chair');
});

test('the batch draws exactly the same triangles in the same places',()=>{
    const {root,frame,end,drawn}=setup();
    root.add(chair(0,0),chair(1,2),table(-1,1,.7),table(2,-1,1.3));
    for(let i=0;i<25;i++){frame();end();}   // tables become steady and are glued into one shape each
    frame();
    const real=meshes(root);
    assert.deepEqual(batchVerts(drawn()),sourceVerts(real));
    assert.ok(drawn().length<=2,'chairs + one glued table shape: '+drawn().length);
    end();
});

test('moved, hidden, removed and see-through items follow at once',()=>{
    const {root,frame,end,drawn}=setup();
    const a=chair(0,0),b=chair(1,0),t=table(3,3);root.add(a,b,t);
    for(let i=0;i<25;i++){frame();end();}
    a.position.x=-2;frame();
    assert.deepEqual(batchVerts(drawn()),sourceVerts(meshes(root)));end();
    // a door / drawer moves inside the table: the glued shape is dropped in the same frame
    t.children[0].children[4].position.y+=.3;frame();
    assert.deepEqual(batchVerts(drawn()),sourceVerts(meshes(root)));end();
    // hidden storey
    b.visible=false;frame();
    assert.deepEqual(batchVerts(drawn()),sourceVerts([...meshes(a),...meshes(t)]));
    assert.equal(b.children[0].layers.mask,1,'hidden item is not touched');end();
    b.visible=true;
    // removed
    root.remove(t);frame();
    assert.deepEqual(batchVerts(drawn()),sourceVerts([...meshes(a),...meshes(b)]));end();
    // ghost / fade: a transparent copy of the material is drawn by the original itself
    const m=a.children[0];m.material=wood.clone();m.material.transparent=true;m.material.opacity=.6;frame();
    assert.equal(m.layers.mask,1);
    assert.deepEqual(batchVerts(drawn()),sourceVerts(meshes(b)));end();
});

test('nothing is hidden until the program of the batch is ready',async()=>{
    let release;const gate=new Promise(r=>{release=r;});
    const {root,frame,end,drawn}=setup(()=>gate);
    root.add(chair(0,0),chair(1,0));
    frame();
    assert.equal(drawn().length,0);
    for(const m of meshes(root))assert.equal(m.layers.mask,1,'originals draw while the batch is being prepared');
    end();release();await gate;await new Promise(r=>setTimeout(r,0));
    frame();assert.equal(drawn().length,1);end();
});

test('things that cannot be drawn the same way stay as they are',()=>{
    const {root,frame,end,drawn}=setup();
    const glass=new THREE.Mesh(chairGeo,new THREE.MeshStandardMaterial({transparent:true,opacity:.4}));
    const mirrored=chair(0,0);mirrored.scale.x=-1;
    const hooked=chair(1,1);hooked.children[0].onBeforeRender=()=>{};
    const custom=new THREE.Mesh(chairGeo,wood.clone());custom.material.onBeforeCompile=()=>{};
    const g=new THREE.Group();g.add(glass);root.add(g,mirrored,hooked,custom);
    frame();
    assert.equal(drawn().length,0);
    for(const m of meshes(root))assert.equal(m.layers.mask,1);
    end();
});

test('a camera that does not look at layer 0 draws the originals',()=>{
    const {scene,root,out}=setup();
    root.add(chair(0,0),chair(1,0));
    const other=camera.clone();other.layers.set(31);
    scene.updateMatrixWorld();scene.onBeforeRender(null,scene,other,null);
    assert.ok(out.children.every(m=>!m.visible));
    for(const m of meshes(root))assert.equal(m.layers.mask,1);
    scene.onAfterRender(null,scene,other);
});

test('contact shade under furniture is one instanced draw',()=>{
    const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
    const ctx=vm.createContext({THREE,console,globalThis:{}});
    vm.runInContext(fs.readFileSync(path.join(__dirname,'..','walk','contact-shade.js'),'utf8'),ctx);
    const scene=new THREE.Scene(),root=new THREE.Group();root.name='furniture';scene.add(root);
    for(let i=0;i<20;i++)root.add(chair(i%5,Math.floor(i/5)));
    const earth={revision:0,walls:new Map(),landscape:new Map()};
    const shade=ctx.createContactShade(THREE,scene,null,{earth,sun:null,mobile:true});
    scene.updateMatrixWorld();shade.update(1);
    const blobs=scene.getObjectByName('furniture-contact');
    const draws=[];blobs.traverse(o=>{if(o.isMesh&&o.visible)draws.push(o);});
    assert.equal(draws.length,1);assert.ok(draws[0].isInstancedMesh);assert.equal(draws[0].count,20);
    root.remove(root.children[0]);shade.update(1);
    assert.equal(draws[0].count,19);
});
