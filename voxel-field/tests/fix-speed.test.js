'use strict';
// 21.12 «Ускорить игру и убрать зависания»:
// 1) подготовка видеокарты при входе идёт по шагам, а не одним куском (планшет стоял 4–9 с);
// 2) одна и та же модель разбирается один раз, копии получают свои узлы и скелет.
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const {THREE:T,context:harness}=require('../tools/actor-harness');

function warmContext(){
    const jobs=[],events=[];
    const ctx=vm.createContext({performance,document:{},THREE:T,
        setTimeout:(fn,delay)=>{jobs.push(fn);return jobs.length;},
        walkBlackbox:{event:(...a)=>events.push(a)}});
    ctx.globalThis=ctx;
    vm.runInContext(fs.readFileSync(path.join(__dirname,'../walk/gpu-warm.js'),'utf8'),ctx);
    return {ctx,jobs,events};
}

test('Подготовка к первому кадру идёт пачками с передышками, мир и камера после неё как были',async()=>{
    const {ctx,jobs,events}=warmContext();
    const scene=new T.Scene(),camera=new T.PerspectiveCamera();
    const light=new T.DirectionalLight();scene.add(light);
    const meshes=[];
    for(let i=0;i<40;i++){
        const m=new T.Mesh(new T.BoxGeometry(),new T.MeshLambertMaterial());
        if(i===3)m.frustumCulled=false;
        scene.add(m);meshes.push(m);
    }
    const programs=new Map(meshes.map((m,i)=>[m.material,{id:i}]));
    let scissorTest=false,scissor=new T.Vector4(0,0,800,600),syncs=0;
    const drawn=[];
    const renderer={
        properties:{get:mat=>({currentProgram:programs.get(mat)})},
        getContext:()=>({isContextLost:()=>false,readPixels:()=>{syncs++;}}),
        shadowMap:{autoUpdate:true,needsUpdate:false},
        getScissorTest:()=>scissorTest,setScissorTest:v=>{scissorTest=v;},
        getScissor:v=>v.copy(scissor),setScissor:(x,y,w,h)=>{scissor=x.isVector4?x.clone():new T.Vector4(x,y,w,h);},
        render(s,c){
            // как three.js: рисуется только то, что на слое камеры; лампы тоже по слою
            assert.ok(light.layers.test(c.layers),'лампы остаются в кадре — программы те же, что в игре');
            assert.equal(scissorTest,true);assert.equal(scissor.z,1);
            drawn.push(meshes.filter(m=>m.layers.test(c.layers)).length);
        }
    };
    const warm=ctx.createGpuWarm(T,renderer,scene,camera);
    const progress=[];
    const done=warm.drawInSteps(p=>progress.push(p));
    // передышки: каждая пачка ждёт видеокарту, а между пачками ход отдаётся браузеру
    for(let i=0;i<100;i++){await new Promise(r=>setImmediate(r));if(jobs.length)jobs.shift()();}
    await done;
    assert.ok(drawn.length>=3,'не одним куском: '+drawn.length+' пачек');
    assert.equal(drawn.reduce((a,b)=>a+b,0),40,'каждая вещь нарисована ровно один раз');
    assert.ok(Math.max(...drawn)<=12);
    assert.ok(syncs>=drawn.length,'после каждой пачки ждём видеокарту');
    // всё вернулось
    assert.ok(camera.layers.isEnabled(0)&&!camera.layers.isEnabled(31));
    assert.ok(!light.layers.isEnabled(31));
    assert.ok(meshes.every(m=>!m.layers.isEnabled(31)&&m.layers.isEnabled(0)));
    assert.equal(meshes[3].frustumCulled,false);assert.ok(meshes.filter((m,i)=>i!==3).every(m=>m.frustumCulled));
    assert.equal(scissorTest,false);assert.equal(scissor.z,800);
    assert.equal(renderer.shadowMap.autoUpdate,true);
    // итог в чёрный ящик: сколько и что самое долгое
    warm.report(5);
    const sum=events.find(e=>e[0]==='warm');
    assert.ok(sum&&/40p/.test(sum[3]),JSON.stringify(sum));
    assert.ok(events.some(e=>e[0]==='warm-p'));
});

test('Картинки при входе копируются пачками, большие — отдельно, с ожиданием видеокарты',async()=>{
    const {ctx,jobs}=warmContext();
    const scene=new T.Scene();
    const pics=[];
    for(let i=0;i<30;i++){
        const t=new T.Texture({width:i<2?2048:256,height:i<2?2048:256});
        pics.push(t);scene.add(new T.Mesh(new T.BoxGeometry(),new T.MeshBasicMaterial({map:t})));
    }
    const uploaded=[];let syncs=0;
    const renderer={
        properties:{get:()=>({})},compile:()=>new Set(),
        getContext:()=>({isContextLost:()=>false,readPixels:()=>{syncs++;}}),
        initTexture:t=>uploaded.push(t),
    };
    const warm=ctx.createGpuWarm({REVISION:'160'},renderer,scene,new T.PerspectiveCamera());
    const done=warm.now();
    for(let i=0;i<100;i++){await new Promise(r=>setImmediate(r));if(jobs.length)jobs.shift()();}
    await done;
    assert.equal(uploaded.length,30);
    assert.ok(syncs>=3,'картинки не одним куском: '+syncs);
});

test('Машина или зверь одного вида разбирается один раз, у копий свои узлы и свой скелет',async()=>{
    const G=harness.THREE.GLTFLoader;
    assert.equal(typeof G.shared,'function');
    let parses=0;
    const load=G.prototype.loadAsync;
    G.prototype.loadAsync=function(file){parses++;return load.call(this,file);};
    try{
        const [a,b]=await Promise.all([G.shared('models/fox.glb'),G.shared('models/fox.glb')]);
        assert.equal(parses,1);assert.equal(a,b);
        const one=G.cloneScene(a.scene),two=G.cloneScene(a.scene);
        let skinnedOne=null,skinnedTwo=null;
        one.traverse(o=>{if(o.isSkinnedMesh&&!skinnedOne)skinnedOne=o;});
        two.traverse(o=>{if(o.isSkinnedMesh&&!skinnedTwo)skinnedTwo=o;});
        assert.ok(skinnedOne&&skinnedTwo,'у лисы есть скелет');
        assert.equal(skinnedOne.geometry,skinnedTwo.geometry,'сетка общая');
        assert.notEqual(skinnedOne.skeleton,skinnedTwo.skeleton);
        const inOne=new Set();one.traverse(o=>inOne.add(o));
        assert.ok(skinnedOne.skeleton.bones.every(b=>inOne.has(b)),'кости копии — в самой копии');
        assert.ok(!skinnedTwo.skeleton.bones.some(b=>inOne.has(b)));
        // поворот кости одной копии не двигает другую и исходник
        skinnedOne.skeleton.bones[0].rotation.x=1;
        assert.equal(skinnedTwo.skeleton.bones[0].rotation.x===1,false);
    }finally{G.prototype.loadAsync=load;}
});

test('Звери в игре берут общую модель, жители — свою (их сетки меняются на месте)',()=>{
    const src=fs.readFileSync(path.join(__dirname,'../walk/actors.js'),'utf8');
    assert.match(src,/type!=='resident'&&THREE\.GLTFLoader\.shared/);
    for(const file of ['city.js','street-cars.js','town-traffic.js','race-life.js','race-events.js','net-cars.js'])
        assert.match(fs.readFileSync(path.join(__dirname,'../walk/'+file),'utf8'),/GLTFLoader\.shared/,file);
});
