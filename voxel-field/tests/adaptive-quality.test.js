'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {WALK}=require('../tools/harness');
function load(env={}){
    const ctx=vm.createContext(env);
    vm.runInContext(fs.readFileSync(path.join(WALK,'render-quality.js'),'utf8'),ctx);
    return ctx;
}
const {renderQuality}=load();
const capable={maxSide:8192,enhanced:true};
const feed=(q,fps,seconds)=>{for(let i=0;i<fps*seconds;i++)q.sample(1/fps);};
const buffer=(q,w,h)=>[Math.floor(w*q.ratio),Math.floor(h*q.ratio)];

test('Телефон 3× сохраняет детализацию, поднимается до 1080 пикселей по ширине и обрабатывает поворот',()=>{
    const q=renderQuality(3,true,capable);
    q.configure('auto',393,740);
    assert.ok(q.ratio>=2);
    feed(q,60,30);
    const sharp=buffer(q,393,740);
    assert.equal(sharp[0],1080);
    q.configure('auto',740,393);
    assert.deepEqual(buffer(q,740,393),sharp.reverse());
    feed(q,19,30);
    assert.ok(q.ratio>=1.7&&q.ratio<2);
    const learned=q.ratio;
    for(let i=0;i<30;i++)q.configure('auto',740+i,393);
    assert.equal(q.ratio,learned);
    feed(q,30,12);assert.equal(q.ratio,learned);
    q.configure('high',393,852);
    feed(q,15,30);assert.equal(buffer(q,393,852)[0],1080);
    q.configure('ultra',393,852);feed(q,60,40);
    assert.deepEqual(buffer(q,393,852),[1179,2556]);
});

test('Авто на 4K действительно меняет буфер, Ультра укладывается в экран и предел текстуры',()=>{
    for(const [w,h] of [[3840,2160],[2160,3840],[2560,1440]]){
        const q=renderQuality(1,false,capable);
        q.configure('auto',w,h);
        const first=q.ratio;
        feed(q,20,30);
        assert.ok(q.ratio<first);
        feed(q,60,30);assert.ok(q.ratio>=first);
        assert.equal(q.configure('ultra',w,h),'ultra');
        feed(q,60,45);
        assert.deepEqual(buffer(q,w,h),[w,h]);
        feed(q,19,30);
        assert.ok(q.ratio>=Math.min(1,Math.sqrt(4400000/(w*h))));
    }
    const q=renderQuality(2,false,{maxSide:2048,enhanced:false});
    assert.equal(q.configure('ultra',2560,720),'high');
    assert.deepEqual(buffer(q,2560,720),[2048,576]);
});

test('Одиночные задержки загрузки и краткие паузы не снижают качество',()=>{
    const q=renderQuality(3,true,capable);
    q.configure('auto',393,740);
    const before=q.ratio;
    feed(q,30,2);
    for(let n=0;n<8;n++){
        q.sample(.45);feed(q,30,1.25);
        q.sample(NaN);q.sample(-1);
    }
    assert.equal(q.ratio,before);
    feed(q,10,2);q.reset();feed(q,30,10);
    assert.equal(q.ratio,before);
});

test('Переезд окна на другой монитор учитывает новую плотность пикселей',()=>{
    const q=renderQuality(1,false,capable);
    q.configure('high',1280,720,1);assert.equal(q.ratio,1);
    q.configure('high',1280,720,2);assert.equal(q.ratio,2);
    q.configure('auto',1280,720,1);assert.equal(q.ratio,1);
    q.configure('auto',1280,720,2);assert.ok(q.ratio>1);
});

test('При длительном падении ниже 18 FPS Авто снижает нагрузку и восстанавливается после выхода из тяжёлой сцены',()=>{
    for(const [w,h,mobile,dpr] of [[393,852,true,3],[3840,2160,false,1]]){
        const q=renderQuality(dpr,mobile,capable);
        q.configure('auto',w,h);
        const initial=q.ratio;
        feed(q,19,30);
        const normal=q.ratio;
        feed(q,12,30);
        assert.ok(q.ratio<normal);
        assert.ok(q.ratio>=(mobile?1.25:.5));
        const low=q.ratio;
        q.configure('auto',h,w);
        assert.equal(q.ratio,low);
        feed(q,20,6);
        assert.equal(q.ratio,low);
        feed(q,60,50);
        assert.ok(q.ratio>=initial);
    }
});

test('На широком дисплее Ультра сохраняет как минимум чёткость Высокой',()=>{
    for(const [w,h] of [[5120,1440],[1440,5120],[2880,2880]]){
        const q=renderQuality(1,false,capable);
        q.configure('high',w,h);
        const high=q.ratio;
        q.configure('ultra',w,h);
        assert.ok(q.ratio>=high);
        feed(q,60,45);
        assert.ok(q.ratio*Math.max(w,h)<=3840&&q.ratio*Math.min(w,h)<=2160);
    }
});

test('Рыбалка использует выбранный режим и при заблокированном хранилище',()=>{
    const select={value:'eco',closest:()=>({hidden:false})};
    const context=load({document:{getElementById:()=>select},localStorage:{getItem(){throw new Error('denied');}}});
    assert.equal(context.savedGraphicsMode(),'eco');
});

test('Одно изменение размеров вызывает только одно обновление буфера',()=>{
    const gl={MAX_RENDERBUFFER_SIZE:1,MAX_VIEWPORT_DIMS:2,getParameter:key=>key===1?8192:[4096,8192]};
    const host={clientWidth:393,clientHeight:740};
    const window={devicePixelRatio:3};
    const {sceneResolution}=load({window,navigator:{}});
    let updates=0,scale=1;
    const renderer={getContext:()=>gl,capabilities:{isWebGL2:true,maxTextureSize:8192},
        getPixelRatio:()=>scale,setDrawingBufferSize(w,h,r){updates++;scale=r;}};
    const scene=sceneResolution(renderer,host,true,'auto');
    assert.equal(updates,1);
    for(let i=0;i<500;i++){scene.resize();scene.pace(1/30);}
    assert.equal(updates,1);
    host.clientWidth=740;host.clientHeight=393;
    scene.resize();scene.resize();
    assert.equal(updates,2);
    window.devicePixelRatio=1;scene.resize();
    assert.equal(updates,3);
    assert.equal(scale,1);
    renderer.capabilities.isWebGL2=false;
    assert.equal(sceneResolution(renderer,host,true,'ultra').mode,'high');
});

test('Экран 390×844 с DPR 2 не получает лишних пикселей, в том числе после поворота',()=>{
    const q=renderQuality(2,true,capable);
    q.configure('auto',390,844);
    assert.deepEqual(buffer(q,390,844),[682,1477]);
    feed(q,60,45);
    assert.deepEqual(buffer(q,390,844),[780,1688]);
    q.configure('ultra',844,390);
    feed(q,60,30);
    assert.deepEqual(buffer(q,844,390),[1688,780]);
});

test('После сильной просадки на телефоне с ограничением 30 Гц Авто возвращается к обычной чёткости',()=>{
    const q=renderQuality(3,true,capable);
    q.configure('auto',393,740);
    feed(q,12,24);
    assert.ok(q.ratio<1.75);
    feed(q,30,36);
    assert.equal(q.ratio,1.75);
    feed(q,30,60);
    assert.equal(q.ratio,1.75);
});

test('Авто выходит из аварийного разрешения при 30 Гц с редкими задержками подгрузки',()=>{
    function recover(fps,period){
        const q=renderQuality(3,true,capable);
        q.configure('auto',393,740);
        feed(q,12,18);
        assert.equal(q.ratio,1.25);
        for(let i=1;i<=fps*60;i++)q.sample(i%period===0?.1:1/fps);
        return q.ratio;
    }
    assert.equal(recover(30,120),1.75);
    assert.equal(recover(26,120),1.25);
    assert.equal(recover(30,30),1.25);
});

test('Переход к рыбалке сохраняет кадр мира и останавливает фоновую подготовку до возврата',async()=>{
    let dialog='',compiles=0,visits=0;
    const fishing={open_:true,active:false};
    const ctx=load({FishingGame:fishing,document:{querySelector:s=>dialog&&s.includes(dialog)},
        performance,setTimeout:()=>0});
    vm.runInContext(fs.readFileSync(path.join(WALK,'gpu-warm.js'),'utf8'),ctx);
    // One surface without a program yet, so a free moment has something to build.
    const fresh={material:{}};
    const renderer={getContext:()=>({isContextLost:()=>false}),compileAsync:async()=>{compiles++;},
        properties:{get:()=>({})}};
    const warm=ctx.createGpuWarm({},renderer,{traverse(f){visits++;f(fresh);}},{},ctx.worldOverlay);
    async function tick(){
        warm.background();
        await new Promise(resolve=>setImmediate(resolve));
        return [compiles,visits];
    }
    assert.deepEqual(await tick(),[0,0]);
    assert.equal(ctx.worldOverlay(),'loading');
    fishing.active=true;
    assert.equal(ctx.worldOverlay(),'covered');
    assert.deepEqual(await tick(),[0,0]);
    fishing.active=fishing.open_=false;
    for(dialog of ['#school[open]','#district-map[open]']){
        assert.equal(ctx.worldOverlay(),'covered');
        assert.deepEqual(await tick(),[0,0]);
    }
    dialog='';
    assert.equal(ctx.worldOverlay(),null);
    assert.deepEqual(await tick(),[1,2]);
});

test('Фоновая подготовка не перебирает весь мир, когда новых поверхностей нет',async()=>{
    let compiles=0;
    const ctx=load({document:{hidden:false,querySelector:()=>null},performance,setTimeout:()=>0});
    vm.runInContext(fs.readFileSync(path.join(WALK,'gpu-warm.js'),'utf8'),ctx);
    const ready={},programs=new Map([[ready,{currentProgram:{}}]]);
    const objects=[{material:ready},{material:[ready,ready]}];
    const renderer={getContext:()=>({isContextLost:()=>false}),compileAsync:async()=>{compiles++;},
        properties:{get:m=>programs.get(m)||{}}};
    const warm=ctx.createGpuWarm({},renderer,{traverse(f){objects.forEach(f);}},{},()=>false);
    const tick=async()=>{warm.background();await new Promise(resolve=>setImmediate(resolve));return compiles;};
    assert.equal(await tick(),0);
    // A newly loaded thing brings a surface the video card has not seen.
    objects.push({material:{}});
    assert.equal(await tick(),1);
});

test('WebGL 1 сохраняет матрицы анимации при переходе через границу строки текстуры',()=>{
    const T=require('../walk/three.min.js');
    // Patch a private copy so this test can never change the WebGL 2 renderer.
    const legacy={...T,ShaderChunk:{...T.ShaderChunk},Skeleton:class extends T.Skeleton{}};
    const {legacyBoneTextures}=load();
    legacyBoneTextures(legacy);
    assert.doesNotMatch(legacy.ShaderChunk.skinning_pars_vertex,/texelFetch|textureSize/);
    assert.match(T.ShaderChunk.skinning_pars_vertex,/texelFetch/);
    for(const n of [1,4,12,63,64,65,137,257]){
        const skeleton=new legacy.Skeleton(Array.from({length:n},()=>new T.Bone()));
        skeleton.update();
        const original=skeleton.boneMatrices.slice();
        skeleton.computeBoneTexture();
        const {data,width}=skeleton.boneTexture.image;
        assert.equal(width%4,0);
        assert.deepEqual(Array.from(skeleton.boneMatrices),Array.from(original));
        for(const direction of [1,-1]){
            skeleton.bones.forEach((b,i)=>b.matrixWorld.makeTranslation(i+1,direction,3));
            skeleton.update();
            assert.equal(data[0],width);
            for(let i=0;i<n;i++){
                const first=4*(i+1),x=first%width,y=Math.floor(first/width);
                assert.ok(x+3<width&&y<width);
                const lastColumn=4*(y*width+x+3);
                assert.deepEqual(Array.from(data.subarray(lastColumn,lastColumn+4)),[i+1,direction,3,1]);
            }
        }
        skeleton.dispose();
    }
});

test('На старом телефоне после просадки Авто возвращает исходную чёткость при ограничении 30 Гц',()=>{
    const q=renderQuality(2,true,{maxSide:4096,enhanced:false});
    q.configure('auto',390,844);
    const initial=buffer(q,390,844);
    feed(q,12,18);
    assert.deepEqual(buffer(q,390,844),[351,759]);
    for(let i=1;i<=1800;i++)q.sample(i%120===0?.1:1/30);
    assert.deepEqual(buffer(q,390,844),initial);
    feed(q,30,60);
    assert.deepEqual(buffer(q,390,844),initial);
});

test('Авто запоминает неудачную попытку повышения при 30 Гц и не зацикливается',()=>{
    const q=renderQuality(2,true);
    q.configure('auto',390,844);feed(q,12,18);
    const low=q.ratio;
    feed(q,30,8);
    assert.ok(q.ratio>low);
    feed(q,21,5);
    assert.equal(q.ratio,low);
    feed(q,30,60);
    assert.equal(q.ratio,low);
    feed(q,60,20);
    assert.ok(q.ratio>low);
});

test('Планшет пережидает серию изменений высоты Chrome, сразу принимает поворот и смену DPR',()=>{
    let callback=null,count=0;
    const env=load({window:{devicePixelRatio:2},setTimeout:fn=>(callback=fn,1),clearTimeout:()=>{callback=null;}});
    const host={clientWidth:1024,clientHeight:768};
    const resize=env.tabletResize(host,()=>count++);
    for(let i=0;i<20;i++){host.clientHeight++;resize();}
    assert.equal(count,0);
    callback();assert.equal(count,1);
    host.clientHeight++;resize();
    host.clientWidth=768;host.clientHeight=1024;resize();
    assert.equal(callback,null);assert.equal(count,2);
    env.window.devicePixelRatio=1;resize();assert.equal(count,3);
    host.clientHeight=0;resize();assert.equal(count,3);
    host.clientHeight=1024;resize();assert.equal(count,4);
});
