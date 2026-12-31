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
        // При запасе скорости «Ультра» рисует крупнее экрана, но не больше 3840×2160 (31.12).
        assert.deepEqual(buffer(q,w,h),w>h?[3840,2160]:[2160,3840]);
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
    assert.equal(sceneResolution(renderer,host,true,'ultra').mode,'auto');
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
    const warm=ctx.createGpuWarm({},renderer,{traverse(f){visits++;f(fresh);},get children(){visits++;return [fresh];}},{},ctx.worldOverlay);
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

test('Auto отличает две задержки подгрузки подряд от постоянно тяжёлых кадров',()=>{
    for(const [w,h,dpr,mobile] of [[390,844,2,true],[393,852,3,true],[1024,768,2,true],[1920,1080,1,false]]){
        const q=renderQuality(dpr,mobile,capable);
        q.configure('auto',w,h);
        const initial=q.ratio;
        feed(q,30,3);
        for(let i=0;i<900;i++)q.sample(i%36<2?.24:1/30);
        assert.equal(q.ratio,initial,'лишнее снижение на '+w);
        for(let i=0;i<100;i++)q.sample(i%4<2?.24:1/30);
        assert.ok(q.ratio<initial,'реальная перегрузка на '+w);
    }
});

test('После длительной нагрузки при 30 Гц Auto возвращает исходный буфер планшета, телефона 2× и ПК',()=>{
    for(const [w,h,dpr,mobile,enhanced] of [[390,844,2,true,true],[1024,768,1.5,true,true],
        [1024,768,2,true,false],[820,1180,2,true,true],[1920,1080,1,false,true],[3840,2160,1,false,true]]){
        const q=renderQuality(dpr,mobile,{maxSide:8192,enhanced});
        q.configure('auto',w,h);
        const initial=buffer(q,w,h);
        feed(q,12,22);
        assert.ok(buffer(q,w,h)[0]<initial[0]);
        for(let i=1;i<=1800;i++)q.sample(i%120===0?.1:1/30);
        assert.deepEqual(buffer(q,w,h),initial);
    }
});

test('При 30 Гц неудачное повышение на планшете, в том числе короткий последний шаг, отменяется ровно один раз',()=>{
    for(const hz of [12,21]){
        const q=renderQuality(2,true,capable);
        q.configure('auto',1024,768);
        const initial=q.ratio;
        feed(q,12,22);
        let stable=q.ratio;
        for(let i=0;i<1800&&q.ratio<initial;i++){
            stable=q.ratio;q.sample(1/30);
        }
        assert.equal(q.ratio,initial);
        feed(q,hz,4);
        assert.equal(q.ratio,stable);
        feed(q,30,60);
        assert.equal(q.ratio,stable);
        feed(q,60,30);
        assert.equal(q.ratio,initial);
    }
});

test('Скрытый холст не превращается в 1×1 и не сбрасывает резкость при возврате',()=>{
    const gl={MAX_RENDERBUFFER_SIZE:1,MAX_VIEWPORT_DIMS:2,getParameter:key=>key===1?8192:[8192,8192]};
    const host={clientWidth:390,clientHeight:844},sizes=[];
    const {sceneResolution}=load({window:{devicePixelRatio:2},navigator:{}});
    const renderer={getContext:()=>gl,capabilities:{isWebGL2:true,maxTextureSize:8192},
        getPixelRatio:()=>sizes.at(-1)?.[2],setDrawingBufferSize:(...args)=>sizes.push(args)};
    const scene=sceneResolution(renderer,host,true,'auto');
    host.clientHeight=0;
    scene.resize();
    for(let i=0;i<160;i++)scene.pace(.1);
    host.clientHeight=844;
    scene.resize();
    assert.deepEqual(sizes,[[390,844,1.75]]);
});

test('Телефон 3× после стабильной игры возвращает проверенную чёткость и при 30 Гц',()=>{
    const q=renderQuality(3,true,capable);
    q.configure('auto',393,852);
    const initial=q.ratio;
    feed(q,30,10);feed(q,12,22);
    assert.equal(q.ratio,1.25);
    feed(q,30,60);
    assert.equal(q.ratio,initial);
});

test('Отложенная подстройка не меняет размер после закрытия рыбалки',()=>{
    let task=null;
    const env=load({window:{devicePixelRatio:2},setTimeout:fn=>(task=fn,2),clearTimeout:()=>{task=null;}});
    const host={clientWidth:390,clientHeight:800};
    const resize=env.tabletResize(host,()=>assert.fail('Закрытая сцена получила resize'));
    host.clientHeight=830;resize();
    assert.ok(task);
    resize.cancel();
    assert.equal(task,null);
});

test('Фиксированная чёткость редактора и карьера меняет буфер один раз за серию, учитывает DPR и предел GPU',()=>{
    let timer=null;
    const window={devicePixelRatio:2};
    const {fixedSceneResize}=load({window,navigator:{userAgent:'iPhone'},setTimeout:f=>(timer=f,1),clearTimeout:()=>timer=null});
    const host={clientWidth:390,clientHeight:800},updates=[];
    const renderer={capabilities:{maxTextureSize:4096},getContext:()=>({
        MAX_RENDERBUFFER_SIZE:1,MAX_VIEWPORT_DIMS:2,getParameter:key=>key===1?4096:[2048,4096]}),
        setDrawingBufferSize:(w,h,r)=>updates.push([w,h,r])};
    const camera={updateProjectionMatrix(){}};
    const resize=fixedSceneResize(renderer,camera,host,2100000);
    assert.deepEqual(updates,[[390,800,2]]);
    for(let i=0;i<18;i++){host.clientHeight++;resize();}
    assert.equal(updates.length,1);timer();
    assert.deepEqual(updates[1],[390,818,2]);
    resize();timer();assert.equal(updates.length,2);
    host.clientWidth=1280;host.clientHeight=720;resize();
    assert.equal(updates.length,3);
    assert.ok(Math.abs(updates.at(-1)[2]**2*1280*720-2100000)<.001);
    assert.equal(camera.aspect,1280/720);
    window.devicePixelRatio=1;resize();assert.deepEqual(updates.at(-1),[1280,720,1]);
    window.devicePixelRatio=2;host.clientWidth=1500;
    fixedSceneResize(renderer,camera,host);
    assert.equal(updates.at(-1)[2]*1500,2048);
});

test('Если панель браузера исчезла во время пробы, откат не превышает новый лимит пикселей',()=>{
    const q=renderQuality(2,true,capable);
    q.configure('auto',1024,768);
    const initial=q.ratio;
    feed(q,12,22);
    for(let i=0;i<1800&&q.ratio<initial;i++)q.sample(1/30);
    assert.equal(q.ratio,initial);
    q.configure('auto',1024,896);
    const limit=q.ratio;
    feed(q,21,4);
    assert.ok(q.ratio<=limit);
    assert.ok(q.ratio**2*1024*896<=1650000.01);
});

test('Слабый планшет (4 ГБ) с сохранённой «Ультра» играет в «Авто» и снижает пиксели при тормозах',()=>{
    const gl={MAX_RENDERBUFFER_SIZE:1,MAX_VIEWPORT_DIMS:2,getParameter:k=>k===2?[8192,8192]:8192};
    const renderer={getContext:()=>gl,capabilities:{isWebGL2:true,maxTextureSize:8192}};
    const weak=load({navigator:{deviceMemory:4,hardwareConcurrency:8}});
    assert.equal(weak.graphicsLimits(renderer).enhanced,false);
    const strong=load({navigator:{deviceMemory:8,hardwareConcurrency:8}});
    assert.equal(strong.graphicsLimits(renderer).enhanced,true);
    // Тот самый планшет из чёрного ящика 21.12: окно 1143×508, DPR 1.8.
    const q=renderQuality(1.8,true,{maxSide:8192,enhanced:false});
    assert.equal(q.configure('ultra',1143,508),'auto');
    const start=buffer(q,1143,508);
    assert.ok(start[0]*start[1]<1000000,'не больше миллиона пикселей: '+start);
    feed(q,12,20);
    const after=buffer(q,1143,508);
    assert.ok(after[0]*after[1]<start[0]*start[1],'при 12 кадрах/с картинка мельче');
    // На компьютере без запаса «Ультра» по-прежнему «Высокое».
    assert.equal(renderQuality(1,false,{maxSide:2048,enhanced:false}).configure('ultra',1920,1080),'high');
});

test('Телефон 60 Гц: шаг резкости, после которого кадров вдвое меньше, откатывается и не повторяется каждые полминуты',()=>{
    const q=renderQuality(3,true,capable);
    q.configure('auto',430,751);
    const limit=2.3;let changes=0,last=q.ratio,low=0;
    // 60 кадров, пока картинка не резче limit, иначе ровно 30 (как айфон по vsync).
    for(let s=0;s<180;s++){
        const fps=q.ratio<=limit?60:30;
        for(let i=0;i<fps;i++)q.sample(1/fps);
        if(q.ratio!==last){changes++;last=q.ratio;}
        if(q.ratio>limit)low++;
    }
    assert.ok(q.ratio<=limit,'ends at a sharpness that keeps 60 fps: '+q.ratio);
    assert.ok(q.ratio>=2,'keeps sharpness: '+q.ratio);
    assert.ok(low<=8,'at most a few seconds at 30 fps, got '+low);
    assert.ok(changes<=8,'no endless up/down, got '+changes);
});

test('Телефон 60 Гц: 26–28 кадров (кадры то 33, то 50 мс) снижают резкость, ровные 30 Гц — нет', () => {
    const q=renderQuality(3,true,capable);
    q.configure('auto',430,751);
    const start=q.ratio;
    // Тяжёлая сцена: 37 мс на кадр, пока резкость выше start-0.2.
    for(let s=0;s<40;s++){const dt=q.ratio>start-.2?.037:.016;for(let t=0;t<1;t+=dt)q.sample(dt);}
    assert.ok(q.ratio<start,'steps down from '+start+' to '+q.ratio);
    const p=renderQuality(3,true,capable);
    p.configure('auto',430,751);
    const before=p.ratio;
    for(let s=0;s<40;s++)for(let i=0;i<30;i++)p.sample(1/30);
    assert.ok(p.ratio>=before,'30 Hz cap keeps sharpness: '+before+' → '+p.ratio);
});
