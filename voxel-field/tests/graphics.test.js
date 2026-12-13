'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const {WALK}=require('../tools/harness');
const THREE=require('../walk/three.min.js');
const ctx=vm.createContext({THREE,Math,performance});
for(const file of ['render-quality.js','garden-light.js','grass-blades.js']){
    vm.runInContext(fs.readFileSync(path.join(WALK,file),'utf8'),ctx,{filename:file});
}

test('Авто пропускает загрузку, реагирует на устойчивое замедление и возвращает чёткость',()=>{
    const q=ctx.renderQuality(3,true);
    assert.equal(q.configure('bad',390,720),'auto');
    const frames=(n,dt)=>{while(n-->0)q.sample(dt);};
    const initial=q.ratio;
    frames(55,.05);
    assert.equal(q.ratio,initial);
    frames(120,.05);
    assert.ok(q.ratio<initial&&q.ratio>=.9);
    const reduced=q.ratio;
    frames(60,1/60);
    assert.equal(q.ratio,reduced);
    frames(540,1/60);
    assert.ok(q.ratio>reduced&&q.ratio<=1.5);
    frames(1200,1/60);
    assert.equal(q.ratio,1.5);
    q.configure('high',390,720);
    frames(200,.07);
    assert.equal(q.ratio,2);
    q.configure('eco',390,720);
    assert.equal(q.ratio,1);
    q.configure('auto',2048,1536);
    assert.ok(q.ratio*q.ratio*2048*1536<=930001);
});

test('High при повороте экрана держит лимит пикселей и стабильный ratio при просадке',()=>{
    const q=ctx.renderQuality(3,true);
    assert.equal(q.configure('high',390,720),'high');
    const before=q.ratio;
    assert.ok(before*before*390*720<=1650001);
    q.configure('high',720,390);
    assert.ok(q.ratio*q.ratio*720*390<=1650001);
    const r=q.ratio;
    const frames=(n,dt)=>{while(n-->0)q.sample(dt);};
    frames(600,.1);
    assert.equal(q.ratio,r);
    q.configure('high',2048,1536);
    assert.ok(q.ratio*q.ratio*2048*1536<=1650001);
});

test('Тень переходит через край участка, остаётся на месте при движении и исчезает после рубки',()=>{
    const world={x:-50,z:10,plants:[],frontier:{size:32}};
    const felled=new Set();
    const light=ctx.createGardenLight(THREE,new THREE.Scene(),world,()=>0,new THREE.DirectionalLight(),
        {exclude:(x,z)=>felled.has(x+','+z)});
    const chunk={x:95.5,z:-.5,near:true,heights:new Float32Array(33*33),
        props:[{x:127,z:14,type:'forest_oak',turn:0,scale:1,kind:0}]};
    const chunks=new Map([['3,0',chunk]]);
    const mat=new THREE.MeshLambertMaterial();
    light.applyTerrain(mat);
    const shader={vertexShader:'',fragmentShader:'',uniforms:{}};
    mat.onBeforeCompile(shader);
    const {gardenBounds:{value:box},gardenShade:{value:map}}=shader.uniforms;
    const shade=(x,z)=>map.image.data[4*((z-box.y)*4*512+(x-box.x)*4)];
    light.focus(118,14,chunks);
    const otherSide=shade(129,14);
    assert.ok(otherSide>0);
    const version=map.version;
    chunk.near=false;
    light.focus(119,14,chunks);
    assert.equal(map.version,version);
    chunk.near=true;
    light.focus(119,14,chunks);
    assert.equal(map.version,version);
    light.focus(135,14,chunks);
    assert.equal(shade(129,14),otherSide);
    light.focus(-409,260,new Map());
    assert.ok(!map.image.data.some(Boolean));
    light.focus(135,14,chunks);
    assert.equal(shade(129,14),otherSide);
    felled.add('127,14');light.refreshForest();
    light.focus(135,14,chunks);
    assert.ok(!map.image.data.some(Boolean));
});

test('При смене сетки травы не пропадают видимые пучки',()=>{
    const {mesh,update,keepAt}=ctx.createGrassBlades(THREE,{scene:new THREE.Scene(),mobile:true,
        ground:()=>0,allow:()=>1,walker:{value:new THREE.Vector3()},budgetMs:Infinity});
    function visible(x){
        update(x,.9);
        const points=[];
        for(let i=0;i<mesh.count;i++){
            const m=new THREE.Matrix4();
            mesh.getMatrixAt(i,m);
            const [px,,pz]=m.elements.slice(12);
            const reach=mesh.geometry.attributes.grassReach.getX(i),rank=mesh.geometry.attributes.grassReach.getY(i);
            const d=Math.hypot(px-1,pz-.9);
            // the shader shrinks a tuft away where its rank is above keep(d)
            if(d<reach&&rank<keepAt(d)-.12)points.push(px+','+pz);
        }
        return points.sort();
    }
    const before=visible(.999);
    assert.ok(before.length>100);
    assert.deepEqual(visible(1.001),before);
});

test('Одновременные награды не перекрываются и не теряются между сообщениями',()=>{
    const timers=[],cards=[];
    const document={
        createElement:()=>({append(first,last){this.firstChild=first;this.lastChild=last;},setAttribute(){}}),
        body:{append:card=>cards.push(card)}
    };
    const hud=vm.createContext({document,setTimeout:fn=>timers.push(fn)});
    const show=vm.runInContext(fs.readFileSync(path.join(WALK,'life-hud.js'),'utf8')+'\nwalkNotice',hud);
    show('Задача','+15');
    show('Желание','+10');
    assert.equal(cards[0].firstChild.textContent,'Задача');
    timers.shift()();
    assert.equal(cards[0].hidden,true);
    show('Копилка','+5');
    timers.shift()();
    assert.equal(cards[0].firstChild.textContent,'Желание');
    timers.shift()();
    timers.shift()();
    assert.equal(cards[0].lastChild.textContent,'+5');
    timers.shift()();
    assert.equal(cards.length,1);
    assert.equal(cards[0].hidden,true);
    assert.equal(timers.length,0);
});

test('эко-режим учитывает бюджет пикселей и плотность экрана',()=>{
    for(const [mobile,w,h,dpr] of [[true,900,1200,2],[false,1920,1080,2],[false,640,480,.75]]){
        const q=ctx.renderQuality(dpr,mobile);
        q.configure('eco',w,h);
        const budget=mobile?420000:1150000;
        assert.ok(Math.abs(q.ratio-Math.min(1,dpr,Math.sqrt(budget/(w*h))))<1e-9);
    }
});

test('Слабое устройство начинает с 1x, режим высокого качества остаётся доступным',()=>{
    const quality=ctx.renderQuality(3,true,true);
    quality.configure('auto',390,720);
    assert.equal(quality.ratio,1);
    for(let i=0;i<1000;i++)quality.sample(1/60);
    assert.equal(quality.ratio,1.25);
    for(let i=0;i<200;i++)quality.sample(.08);
    assert.equal(quality.ratio,.8);
    quality.configure('high',390,720);
    assert.equal(quality.ratio,2);
});

test('Отбор для камеры, тени и тумана сохраняет номера деревьев и собранных грибов',()=>{
    const scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera(65,1,.1,200);
    scene.fog=new THREE.Fog(0,10,30);
    const sun=new THREE.DirectionalLight();
    sun.position.set(0,10,0);sun.castShadow=true;
    const mesh=new THREE.InstancedMesh(new THREE.BoxGeometry(),new THREE.MeshBasicMaterial(),4);
    mesh.userData.viewMargin=.2;mesh.castShadow=true;
    scene.add(mesh,sun,sun.target);
    const move=(i,z)=>{
        mesh.setMatrixAt(i,z?new THREE.Matrix4().makeTranslation(0,0,z):new THREE.Matrix4().makeScale(0,0,0));
        mesh.instanceMatrix.needsUpdate=true;
    };
    move(0,3);move(1,-4);move(2,-60);move(3,-7);
    const source=mesh.instanceMatrix.array;
    let visible;
    const renderer={shadowMap:{enabled:false},render(){
        visible=Array.from({length:mesh.count},(_,i)=>mesh.instanceMatrix.array[i*16+14]);
    }};
    const draw=ctx.createWorldRenderer(THREE,renderer,scene,camera,sun);
    draw();
    assert.deepEqual(visible,[-4,-7]);
    const version=mesh.instanceMatrix.version;
    draw();assert.equal(mesh.instanceMatrix.version,version);
    assert.equal(mesh.instanceMatrix.array,source);
    assert.equal(mesh.count,4);
    assert.deepEqual(new THREE.Raycaster(new THREE.Vector3(),new THREE.Vector3(0,0,-1))
        .intersectObject(mesh).map(hit=>hit.instanceId).filter((v,i,a)=>a.indexOf(v)===i),[1,3,2]);
    move(1,0);draw();
    assert.deepEqual(visible,[-7]);
    move(1,-6);draw();
    assert.deepEqual(visible,[-6,-7]);
    camera.rotation.y=Math.PI;draw();assert.deepEqual(visible,[3]);
    camera.rotation.y=0;renderer.shadowMap.enabled=true;draw();
    assert.deepEqual(visible,[3,-6,-7]);
    renderer.render=()=>{throw new Error('test');};
    assert.throws(draw,/test/);
    assert.equal(mesh.instanceMatrix.array,source);
    assert.equal(mesh.count,4);
    assert.equal(mesh.frustumCulled,true);
    assert.equal(mesh.visible,true);
});

test('WebGL 1 использует размер текстуры текущего скелета для модели и тени',()=>{
    const lib={ShaderChunk:{skinning_pars_vertex:THREE.ShaderChunk.skinning_pars_vertex}};
    const widths=[];
    const render=(camera,scene,geometry,material)=>widths.push(material.defines.BONE_MAP_WIDTH);
    const modern={capabilities:{isWebGL2:true},renderBufferDirect:render};
    ctx.enableLegacySkinning(lib,modern);
    assert.equal(modern.renderBufferDirect,render);
    const legacy={capabilities:{isWebGL2:false},renderBufferDirect:render};
    ctx.enableLegacySkinning(lib,legacy);
    const body=new THREE.SkinnedMesh(),shared=new THREE.MeshStandardMaterial();
    for(const count of [3,70,42]){
        body.bind(new THREE.Skeleton(Array.from({length:count},()=>new THREE.Bone())));
        for(const mat of [shared,new THREE.MeshDepthMaterial()]){
            legacy.renderBufferDirect(null,null,body.geometry,mat,body,null);
            assert.equal(widths.at(-1),body.skeleton.boneTexture.image.width);
        }
    }
    assert.deepEqual(widths,[4,4,20,20,16,16]);
});

test('Буферы травы охватывают все активные пучки после смены участка и расчистки',()=>{
    for(const mobile of [true,false]){
        let density=1;
        const g=ctx.createGrassBlades(THREE,{scene:new THREE.Scene(),mobile,
            ground:()=>0,allow:()=>density,walker:{value:new THREE.Vector3()},budgetMs:Infinity});
        const m=g.mesh;
        for(const d of [1,.4,0,1]){
            density=d;g.forget();g.update(-5.01,6.999);
            assert.equal(m.count>0,d>0);
            for(const attr of [m.instanceMatrix,m.instanceColor,m.geometry.attributes.grassReach]){
                assert.ok(m.count<attr.count);
                assert.deepEqual(attr.updateRanges,d?[{start:0,count:m.count*attr.itemSize}]:[]);
            }
        }
    }
});

for(const economy of [true,false])test('Рыбалка освобождает все ресурсы один раз даже при поздней загрузке неба, Eco='+economy,()=>{
    const pending=[],textures=[],materials=[],created=[];
    const T={...THREE,TextureLoader:class{
        load(url,done){
            const tex=new THREE.Texture();created.push(tex);
            tex.addEventListener('dispose',()=>textures.push(tex));
            if(done)pending.push(()=>done(tex));
            return tex;
        }
    }};
    const context=vm.createContext({THREE:T});
    vm.runInContext(fs.readFileSync(path.join(WALK,'fishing-water.js'),'utf8'),context);
    const weather=vm.runInContext('FishingWeather.sunny',context);
    for(let i=0;i<3;i++){
        const scene=new T.Scene(),renderer={capabilities:{isWebGL2:true,maxTextureSize:4096},
            extensions:{has:()=>false},getDrawingBufferSize:s=>s.set(390,844)};
        const world=context.createFishingWorld(T,{scene,renderer,weather,camera:new T.PerspectiveCamera(),economy});
        assert.equal(world.sun.castShadow,!economy);
        assert.equal(!!world.bed.material.normalMap,!economy);
        for(const m of [world.sky,world.water,world.bed])m.material.addEventListener('dispose',()=>materials.push(m.material));
        world.dispose();world.dispose();
    }
    pending.forEach(f=>f());
    assert.equal(created.length,economy?9:12);
    assert.equal(textures.length,created.length);
    assert.deepEqual(new Set(textures),new Set(created));
    assert.equal(materials.length,9);assert.equal(new Set(materials).size,9);
});

test('Счётчик FPS учитывает длинные кадры, смену буфера и паузу',()=>{
    const canvas={width:780,height:1688},panel={hidden:true};
    let change;
    const toggle={checked:false,addEventListener(_,fn){change=fn;}};
    const stats=ctx.createFrameStats(canvas,toggle,panel);
    stats.sample(0);assert.ok(panel.hidden);
    toggle.checked=true;change();stats.sample(200);
    for(let i=1;i<=60;i++)stats.sample(200+i*1000/60);
    assert.equal(panel.textContent,'60 FPS · 780×1688');
    stats.reset();assert.ok(panel.hidden);
    canvas.width=390;canvas.height=844;
    stats.sample(9000);stats.sample(11000);
    assert.equal(panel.textContent,'0.5 FPS · 390×844');
    toggle.checked=false;change();stats.sample(13000);assert.ok(panel.hidden);
});

test('Целиком скрытая группа сохраняет тени, после поворота загружаются только нужные матрицы',()=>{
    const scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera(60,1,.1,200);
    const sun=new THREE.DirectionalLight();
    sun.position.set(0,10,0);sun.castShadow=true;
    const mesh=new THREE.InstancedMesh(new THREE.BoxGeometry(),new THREE.MeshBasicMaterial(),16);
    mesh.userData.viewMargin=.5;mesh.castShadow=true;
    for(let i=0;i<16;i++)mesh.setMatrixAt(i,new THREE.Matrix4().makeTranslation(0,0,i+2));
    const source=mesh.instanceMatrix.array;
    scene.add(mesh,sun,sun.target);
    const gpu=new Float32Array(source.length);
    let zs=[],sent;
    const renderer={shadowMap:{enabled:false},render(){
        zs=[];sent=0;
        if(!mesh.visible)return;
        const attr=mesh.instanceMatrix;
        for(const {start,count} of attr.updateRanges){
            gpu.set(attr.array.subarray(start,start+count),start);sent+=count;
        }
        attr.clearUpdateRanges();
        for(let i=0;i<mesh.count;i++)zs.push(gpu[i*16+14]);
    }};
    const draw=ctx.createWorldRenderer(THREE,renderer,scene,camera,sun);
    draw();assert.deepEqual(zs,[]);
    renderer.shadowMap.enabled=true;
    draw();assert.ok(zs.includes(2)&&!zs.includes(17));
    assert.equal(sent,zs.length*16);
    renderer.shadowMap.enabled=false;
    camera.rotation.y=Math.PI;
    draw();assert.deepEqual(zs,Array.from({length:16},(_,i)=>i+2));
    scene.fog=new THREE.Fog(0,2,7);
    draw();assert.ok(zs.length>0&&zs.length<16);assert.equal(sent,0);
    mesh.position.x=100;draw();assert.deepEqual(zs,[]);
    mesh.position.x=0;
    mesh.setMatrixAt(0,new THREE.Matrix4().makeScale(0,0,0));
    mesh.instanceMatrix.needsUpdate=true;
    draw();assert.equal(zs[0],3);assert.equal(sent,zs.length*16);
    assert.equal(mesh.count,16);assert.equal(mesh.instanceMatrix.array,source);
});

test('Трава завершает отложенную загрузку и просыпается после расчистки',()=>{
    let now=0,density=1;
    const zone=vm.createContext({performance:{now:()=>++now},Math});
    vm.runInContext(fs.readFileSync(path.join(WALK,'grass-blades.js'),'utf8'),zone);
    const grass=zone.createGrassBlades(THREE,{scene:new THREE.Scene(),mobile:true,
        ground:()=>0,allow:()=>density,walker:{value:new THREE.Vector3()},budgetMs:2});
    const settle=()=>{for(let i=0;i<100;i++)grass.update(0,0);};
    grass.update(0,0);
    const partial=grass.mesh.count;
    settle();assert.ok(grass.mesh.count>partial);
    const done=now;
    grass.update(.2,.1);assert.equal(now,done);
    density=0;grass.forget();settle();
    assert.equal(grass.mesh.count,0);
    assert.ok(now>done);
});

test('Диагностика считает интервалы мира без пауз и не обрезает длительные задержки',()=>{
    const m=ctx.worldMeasurements();
    m.frame(0);
    assert.equal(m.report().fps,null);
    for(let i=1;i<=17;i++)m.frame(10*i);
    m.frame(220);
    m.frame(320);
    m.pause();m.pause();
    m.frame(90320);m.frame(90520);
    const r=m.report();
    assert.equal(r.intervals,20);
    assert.equal(r.activeMs,520);
    assert.equal(r.meanMs,26);
    assert.equal(r.fps,38.46);
    assert.equal(r.p95Ms,100);
    assert.equal(r.over50,2);
    assert.equal(r.over100,1);
    assert.equal(r.maxMs,200);
    m.reset();m.frame(91000);m.frame(91016.7);
    assert.equal(m.report().p95Ms,17);
    assert.equal(m.report().over50,0);
    m.reset();m.frame(0);m.frame(70000);
    assert.equal(m.report().p95Ms,60000);
    assert.equal(m.report().maxMs,70000);
});

test('Профиль кадра отделяет ожидание, подгрузку и отрисовку, пропускает паузы',()=>{
    const p=ctx.worldProfile();
    const info={memory:{textures:5,geometries:7},render:{calls:20,triangles:100}};
    p.begin(2);p.finish(10,info);
    p.begin(15);p.mark('motion',17);p.mark('stream',60);p.finish(70,info);
    const r=p.report();
    assert.equal(r.intervals,1);
    assert.equal(r.meanMs.gap,5);
    assert.equal(r.meanMs.motion,2);
    assert.equal(r.meanMs.stream,43);
    assert.equal(r.meanMs.draw,10);
    assert.equal(r.largest,'stream');
    assert.equal(r.slowest[0].ms,60);
    assert.equal(r.slowest[0].triangles,100);
    p.pause();p.begin(10000);p.finish(10010,info);
    assert.equal(p.report().intervals,1);
    p.begin(10015);p.finish(10020,info);
    assert.equal(p.report().meanMs.stream,21.5);
    p.reset();
    assert.equal(p.report().largest,null);
    assert.equal(p.report().resources.length,0);
    assert.equal(p.report().slowest.length,0);
});

test('Час игры не увеличивает отчёт сверх 60 замеров ресурсов и 10 самых долгих кадров',()=>{
    const p=ctx.worldProfile();
    const info={memory:{textures:5,geometries:7},render:{calls:20,triangles:100}};
    for(let i=0;i<=216000;i++){
        const now=i*1000/60;
        p.begin(now);p.mark('motion',now+1);p.finish(now+2,info);
    }
    const r=p.report();
    assert.equal(r.intervals,216000);
    assert.equal(r.resources.length,60);
    assert.equal(r.slowest.length,0);
    let now=3600002;
    for(let i=1;i<=20;i++){
        p.begin(now+1);info.memory.textures=i;
        now+=50+i;p.finish(now,info);
    }
    const end=p.report();
    assert.equal(end.slowest.length,10);
    assert.equal(end.slowest[0].ms,70);
    assert.equal(end.slowest[9].ms,61);
    assert.equal(end.peakTextures,20);
    assert.equal(end.peakGeometries,7);
});

test('Авто включает лёгкую сцену только после длительной просадки и возвращает детали при запасе FPS',()=>{
    const q=ctx.renderQuality(2,true);
    q.configure('auto',390,844);
    const feed=(n,dt)=>{for(let i=0;i<n;i++)q.sample(dt);};
    feed(35,.05);q.sample(.45);assert.equal(q.economy,false);
    feed(70,.05);assert.equal(q.economy,true);
    q.reset();assert.equal(q.economy,true);
    feed(420,1/60);assert.equal(q.economy,false);
    q.configure('eco',390,844);feed(420,1/60);assert.equal(q.economy,true);
    q.configure('high',390,844);feed(420,.1);assert.equal(q.economy,false);
});

test('При временном отказе WebGL запуск 3D повторяется один раз без сглаживания',async()=>{
    const attempts=[],options={antialias:true,powerPreference:'high-performance'};
    let pauses=0;
    const renderer=await ctx.startWorldRenderer({WebGLRenderer:class{
        constructor(opts){
            attempts.push(opts);
            if(attempts.length===1)throw Error('temporary');
            this.capabilities={isWebGL2:true};
        }
        getContext(){return {isContextLost:()=>false};}
    }},options,()=>pauses++);
    assert.ok(renderer);
    assert.equal(attempts.length,2);
    assert.equal(pauses,1);
    assert.equal(options.antialias,true);
    assert.equal(attempts[1].antialias,false);
    assert.equal(attempts[1].powerPreference,'default');
});

test('Непригодный WebGL освобождается, после двух попыток запуск останавливается',async()=>{
    let disposed=0,lost=0;
    const renderer=await ctx.startWorldRenderer({WebGLRenderer:class{
        constructor(){this.capabilities={isWebGL2:false,floatVertexTextures:false};}
        getContext(){return {isContextLost:()=>false};}
        dispose(){disposed++;}
        forceContextLoss(){lost++;}
    }},{},async()=>{});
    assert.equal(renderer,null);
    assert.equal(disposed,2);
    assert.equal(lost,2);
});
