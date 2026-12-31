'use strict';
// Охота на подвисания, 22.12 (hitch3): работа не меняется, только делится на кусочки.
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const WALK=path.join(__dirname,'../walk');

test('Фоновая сборка программ идёт кусочками, но собирает тот же набор, что и весь мир',async()=>{
    const ctx=vm.createContext({performance,document:{hidden:false},setTimeout,console});
    vm.runInContext(fs.readFileSync(path.join(WALK,'gpu-warm.js'),'utf8'),ctx);
    const scene={children:[],parent:null};
    const objects=[];
    for(let i=0;i<700;i++){
        const group={parent:scene};
        const o={parent:group,material:{id:i}};objects.push(o);
    }
    const lost={parent:null};objects.push({parent:lost,material:{id:'gone'}});   // уже убрали из мира
    scene.traverse=cb=>{cb(scene);for(const o of objects)cb(o);};
    const props=new Map();
    for(const o of objects)props.set(o.material,{currentProgram:o.material.id%5?{isReady:()=>true}:null});
    const calls=[],seen=[];
    const renderer={
        getContext:()=>({isContextLost:()=>false}),
        properties:{get:m=>props.get(m)||{}},
        compile(object,camera,target){
            let lights=0;object.traverseVisible(()=>lights++);
            const out=new Set(),list=[];
            object.traverse(o=>{if(o.material){out.add(o.material);list.push(o);}});
            calls.push({target,lights,count:list.length,at:performance.now()});seen.push(...list);
            return out;
        },
        compileAsync(){return Promise.resolve();},
    };
    const warm=ctx.createGpuWarm({REVISION:'160'},renderer,scene,{});
    await warm.compileInSlices(3000);
    assert.ok(calls.length>1,'кусками');
    for(const c of calls){assert.equal(c.target,scene,'свет и ключ программы — от настоящей сцены');assert.equal(c.lights,0);}
    const inScene=objects.filter(o=>o.parent.parent===scene);
    assert.equal(seen.length,inScene.length);
    assert.deepEqual(new Set(seen),new Set(inScene));
    // сначала те, у кого программы ещё нет
    const firstFresh=seen.slice(0,inScene.filter(o=>o.material.id%5===0).length);
    assert.ok(firstFresh.every(o=>o.material.id%5===0));
});

test('Collision.route с корзинами подключён в goal-trail и walkTo без изменения API',()=>{
    const src=fs.readFileSync(path.join(WALK,'collision.js'),'utf8');
    assert.match(src,/shapeBins\(shapes/);
    assert.match(src,/return \{add,gather,move,slip,free,clearReach,clearInteraction,noWall,route,tuning,/);
});

test('Рамка тела в позе «Idle» считается один раз на тело',()=>{
    const src=fs.readFileSync(path.join(WALK,'person.js'),'utf8');
    assert.match(src,/poseBoxes=new Map\(\)/);
    assert.match(src,/let box=poseBoxes\.get\(id\)\?\.clone\(\);\s*if\(!box\)\{box=new THREE\.Box3\(\)\.setFromObject\(scene,true\);poseBoxes\.set\(id,box\.clone\(\)\);\}/);
});

test('Поиск ближайших вершин тела отдаёт кадр (не один кусок 130–250 мс)',()=>{
    const src=fs.readFileSync(path.join(WALK,'person.js'),'utf8');
    assert.match(src,/async function nearestIndex\(points,dressPieces\)/);
    assert.match(src,/const found=await nearestIndex\(B,dressPieces\);/);
    assert.match(src,/clock\.now\(\)-slice>8\)\{await new Promise\(r=>setTimeout\(r,0\)\)/);
});

test('Стекло с transmission из моделей рисуется прозрачным, без второго прохода сцены',async()=>{
    const THREE=require('../walk/three.min.js');
    const ctx=vm.createContext({THREE,console,URL,Blob,TextDecoder,ArrayBuffer,Uint8Array,Int16Array,Uint16Array,Uint32Array,Float32Array,
        setTimeout,clearTimeout,queueMicrotask,WebAssembly,performance});
    ctx.self=ctx;ctx.globalThis=ctx;
    vm.runInContext(fs.readFileSync(path.join(WALK,'gltf-loader.js'),'utf8'),ctx,{filename:'gltf-loader.js'});
    const load=THREE.TextureLoader.prototype.load;
    THREE.TextureLoader.prototype.load=function(url,ready){const t=new THREE.Texture();queueMicrotask(()=>ready?.(t));return t;};
    try{
        for(const [file,name] of [['furniture/wall_clock/wall_clock.glb','wall_clock_glass'],['furniture/hanging_industrial_lamp/hanging_industrial_lamp.glb','hanging_industrial_lamp_glass']]){
            const bytes=fs.readFileSync(path.join(WALK,file));
            const {scene}=await new THREE.GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'');
            const glass=[];scene.traverse(o=>{for(const m of [o.material].flat())if(m?.name===name)glass.push(m);});
            assert.ok(glass.length,file);
            for(const m of glass){
                assert.equal(m.transmission,0,'нет второго прохода сцены');
                assert.equal(m.transparent,true);assert.equal(m.depthWrite,false);
                assert.ok(m.opacity>0&&m.opacity<=.25+1e-9,'видно как стекло');
            }
            let any=false;scene.traverse(o=>{for(const m of [o.material].flat())if(m?.transmission>0)any=true;});
            assert.equal(any,false);
        }
    }finally{THREE.TextureLoader.prototype.load=load;}
});

test('Кольцо автодрома показывается после подготовки программ видеокарты',()=>{
    const src=fs.readFileSync(path.join(WALK,'race-track.js'),'utf8');
    assert.match(src,/zone\.waiting=true;group\.visible=false;/);
    assert.match(src,/then\(\(\)=>zone\.mesh===group&&prepare\(group\)\)\.catch\(\(\)=>\{\}\)\.then\(\(\)=>\{if\(zone\.mesh===group\)zone\.waiting=false;\}\)/);
    assert.match(src,/zone\.mesh\.visible=!zone\.waiting&&dx<90&&dz<90/);
});

test('Person.create отдаёт кадр после refineResident',()=>{
    const src=fs.readFileSync(path.join(WALK,'person.js'),'utf8');
    assert.match(src,/refineResident\(scene,id\);\s*\/\/[^\n]*\n[^\n]*\n\s*if\(typeof setTimeout==='function'\)await new Promise\(r=>setTimeout\(r,0\)\);/);
});
