'use strict';
// Рывки на ПК (19.12): программы тени, картинки из файлов и лишние скелеты птиц.
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const THREE=require('../walk/three.min.js');

function loadWarm(extra={}){
    function GLTFLoader(){}
    GLTFLoader.prototype.parse=function(d,p,onLoad){onLoad({scene:{traverse(){}},scenes:[]});};
    const ctx=vm.createContext({performance,document:{},setTimeout,THREE:{...THREE,GLTFLoader},globalThis:null,...extra});
    ctx.globalThis=ctx;
    vm.runInContext(fs.readFileSync(path.join(__dirname,'../walk/gpu-warm.js'),'utf8'),ctx);
    return ctx;
}
function fakeRenderer(onCompile){
    let current=null;
    return {
        shadowMap:{enabled:true,type:THREE.PCFSoftShadowMap},
        getRenderTarget:()=>current,setRenderTarget:t=>{current=t;},
        compile(object,camera,scene){onCompile?.(object,scene,current);return new Set();},
        properties:{get:()=>({})},getContext:()=>({isContextLost:()=>false}),initTexture(){},
        get target(){return current;},
    };
}

test('Программы тени горожанина собираются заранее, а не в кадре',async()=>{
    const ctx=loadWarm();
    const scene=new THREE.Scene();scene.fog=new THREE.Fog(0xffffff,1,100);
    const bone=new THREE.Bone(),geo=new THREE.BoxGeometry();
    const skin=new THREE.SkinnedMesh(geo,new THREE.MeshStandardMaterial({side:THREE.FrontSide}));
    skin.add(bone);skin.bind(new THREE.Skeleton([bone]));skin.castShadow=true;
    const hat=new THREE.Mesh(geo,new THREE.MeshStandardMaterial());hat.castShadow=true;  // обычная вещь
    const glass=new THREE.Mesh(geo,new THREE.MeshStandardMaterial());                    // без тени
    const body=new THREE.Group();body.add(skin,hat,glass);
    const passes=[];
    const renderer=fakeRenderer((object,sc,target)=>{
        const seen=[];object.traverse(o=>{if(o.material)seen.push(o.material);});
        passes.push({seen,fog:sc.fog,target});
    });
    await ctx.prepareObject(renderer,scene,new THREE.PerspectiveCamera(),body);
    const shadow=passes.find(p=>p.seen.some(m=>m.isMeshDepthMaterial));
    assert.ok(shadow,'проход тени не готовился');
    assert.equal(shadow.seen.length,1,'готовится только вещь с костями');
    const depth=shadow.seen[0];
    assert.equal(depth.depthPacking,THREE.RGBADepthPacking);
    assert.equal(depth.side,THREE.BackSide,'как в WebGLShadowMap: сторона наоборот');
    assert.equal(shadow.fog,null,'проход тени — без тумана');
    assert.ok(shadow.target,'проход тени рисует в картинку');
    // Всё вернулось как было.
    assert.ok(scene.fog);assert.ok(skin.material.isMeshStandardMaterial);
    assert.ok(hat.material.isMeshStandardMaterial);assert.ok(glass.material.isMeshStandardMaterial);
    assert.equal(renderer.target,null);
});

test('Большая картинка из файла копируется готовой (ImageBitmap), а texture.image не меняется',async()=>{
    class Img{constructor(){this.complete=true;this.naturalWidth=this.width=2048;this.height=2048;}}
    const made=[];
    const ctx=loadWarm({HTMLImageElement:Img,navigator:{userAgent:'Mozilla/5.0 Chrome/131.0'},
        createImageBitmap:async(img,opts)=>{const b={width:img.width,height:img.height,opts,closed:false,close(){this.closed=true;}};made.push(b);return b;}});
    const img=new Img(),tex=new THREE.Texture(img);tex.needsUpdate=true;
    const uploaded=[];const renderer=fakeRenderer();
    renderer.initTexture=t=>{uploaded.push(t.image);};
    const thing=new THREE.Mesh(new THREE.BoxGeometry(),new THREE.MeshStandardMaterial({map:tex}));
    await ctx.prepareObject(renderer,new THREE.Scene(),new THREE.PerspectiveCamera(),thing);
    assert.equal(made.length,1);
    assert.equal(made[0].opts.imageOrientation,'flipY','переворот делается при распаковке');
    assert.deepEqual(uploaded,[made[0]],'в видеокарту ушла уже распакованная картинка');
    assert.equal(tex.image,img,'игра видит прежнюю картинку');
    assert.equal(made[0].closed,true);
});

test('Части одной птицы считают один скелет, вершины на месте',()=>{
    const ctx=vm.createContext({THREE});
    vm.runInContext(fs.readFileSync(path.join(__dirname,'../walk/creature-models.js'),'utf8'),ctx);
    const root=new THREE.Group();
    const bones=[new THREE.Bone(),new THREE.Bone()];bones[0].add(bones[1]);bones[1].position.set(0,1,0);root.add(bones[0]);
    root.updateMatrixWorld(true);
    const X=new THREE.Matrix4().compose(new THREE.Vector3(.1,-.3,.2),new THREE.Quaternion(),new THREE.Vector3(.54,.54,.54));
    const A=bones.map(b=>b.matrixWorld.clone().invert());
    function part(inverses){
        const g=new THREE.BoxGeometry(1,2,1,1,2,1),n=g.attributes.position.count;
        const idx=new Uint16Array(n*4),w=new Float32Array(n*4);
        for(let i=0;i<n;i++){idx[i*4]=0;idx[i*4+1]=1;w[i*4]=.5;w[i*4+1]=.5;}
        g.setAttribute('skinIndex',new THREE.Uint16BufferAttribute(idx,4));g.setAttribute('skinWeight',new THREE.Float32BufferAttribute(w,4));
        const m=new THREE.SkinnedMesh(g,new THREE.MeshBasicMaterial());root.add(m);
        m.bind(new THREE.Skeleton(bones,inverses),new THREE.Matrix4());return m;
    }
    const a=part(A.map(m=>m.clone())),b=part(A.map(m=>m.clone().multiply(X)));
    bones[1].rotation.z=.7;bones[0].position.x=.3;root.updateMatrixWorld(true);
    const where=m=>Array.from({length:m.geometry.attributes.position.count},(_,i)=>m.getVertexPosition(i,new THREE.Vector3()));
    const before=[where(a),where(b)];
    ctx.shareSkeletons(THREE,root);
    assert.equal(b.skeleton,a.skeleton,'один скелет на птицу');
    root.updateMatrixWorld(true);
    const after=[where(a),where(b)];
    for(let k=0;k<2;k++)for(let i=0;i<before[k].length;i++)assert.ok(before[k][i].distanceTo(after[k][i])<1e-6);
});

test('Житель отдаётся игре только после подготовки для видеокарты; сотрудник больницы — уже в халате',async()=>{
    const {THREE:T,context:c}=require('../tools/actor-harness');
    vm.runInContext(fs.readFileSync(path.join(__dirname,'../walk/city-details.js'),'utf8'),c);
    vm.runInContext(fs.readFileSync(path.join(__dirname,'../walk/clinic-room.js'),'utf8'),c);
    vm.runInContext(fs.readFileSync(path.join(__dirname,'../walk/clinic-staff.js'),'utf8'),c);
    const prepared=[];let release;
    c.prepareForScreen=body=>{prepared.push({body,names:[]});body.traverse(o=>prepared.at(-1).names.push(o.name));return new Promise(r=>release=r);};
    try{
        let got=false;
        const loading=c.loadForestActor('resident',1.76,'mark').then(a=>{got=true;return a;});
        for(let i=0;i<200&&!prepared.length;i++)await new Promise(r=>setImmediate(r));
        assert.equal(prepared.length,1);
        await new Promise(r=>setImmediate(r));
        assert.equal(got,false,'пока не готов — игра его не получает');
        release();const actor=await loading;
        assert.equal(prepared[0].body,actor.body);
        // Больница: подготовка после халата, до того как сотрудник попал в комнату.
        prepared.length=0;
        const inside=new T.Group(),shared=new Set();
        const details=c.createCityDetails(T,{shared,sky:null});
        const clinic=c.clinicRoomPlan({w:16,d:10},{solid(){},place(){}});
        c.prepareForScreen=body=>{prepared.push({body,name:body.name,inRoom:body.parent===inside,names:[]});body.traverse(o=>prepared.at(-1).names.push(o.name));};
        c.createClinicStaff(T,{inside,plan:{clinic},shared,details});
        for(let i=0;i<400&&inside.children.length<2;i++)await new Promise(r=>setImmediate(r));
        assert.equal(inside.children.length,2);
        const staff=prepared.filter(p=>/^clinic-/.test(p.name));
        assert.equal(staff.length,2);
        assert.ok(staff.every(p=>!p.inRoom),'готовится до показа');
        assert.ok(staff.some(p=>p.names.includes('clinic-chestpiece')),'вместе с вещами врача');
    }finally{delete c.prepareForScreen;}
});

test('Рабочая шапка и жилет показываются, когда готовы для видеокарты',async()=>{
    const {THREE:T,context:c}=require('../tools/actor-harness');
    vm.runInContext(fs.readFileSync(path.join(__dirname,'../walk/profession-panel.js'),'utf8'),c);
    const actor=await c.loadForestActor('resident',1.76,'mark');
    let release,prepared=null;
    c.prepareForScreen=body=>{prepared=body;return new Promise(r=>release=r);};
    const create=c.document.createElement;
    const ctx2d=new Proxy({},{get:(t,k)=>k in t?t[k]:()=>{},set:(t,k,v)=>{t[k]=v;return true;}});
    c.document.createElement=tag=>tag==='canvas'?{width:0,height:0,getContext:()=>ctx2d}:create(tag);
    try{
        const wear=c.careerUniform(T,actor);
        const before=new Set();actor.body.traverse(o=>before.add(o));
        wear('builder');
        const fresh=[];actor.body.traverse(o=>{if(!before.has(o))fresh.push(o);});
        assert.ok(fresh.length>0);
        assert.equal(prepared,actor.body);
        assert.ok(fresh.every(o=>!o.visible||fresh.some(p=>p!==o&&!p.visible&&o.parent===p)),'пока готовится — не видно');
        release();await new Promise(r=>setImmediate(r));
        assert.ok(fresh.every(o=>o.visible),'готово — видно');
    }finally{delete c.prepareForScreen;c.document.createElement=create;}
});
