'use strict';
// Prepare the video card before it is needed.
// The first time a new kind of surface is drawn, the browser has to build a small
// program for the video card (a "shader"), and the first time a picture is drawn it
// has to be copied to the video card. On Windows building one shader can take
// 50–120 ms, and the world has about 50 of them: the game froze for 1–2 seconds
// right after loading and hitched again when new things came into view.
// Here this work is done during the loading screen, and later in the background,
// using the browser's parallel shader building where it exists.
// Models from Sketchfab often carry their own lamps (the crow has three, a city
// house has a sun). Each time such a model appeared or disappeared, the number of
// lights changed and the video card rebuilt every one of ~95 surface programs:
// a freeze of a second or more, again and again as birds came and went.
// The game lights its world itself, so lamps inside model files are dropped.
if(typeof THREE!=='undefined'&&THREE.GLTFLoader&&!THREE.GLTFLoader.prototype.parse.__noLights){
    const parse=THREE.GLTFLoader.prototype.parse;
    THREE.GLTFLoader.prototype.parse=function(data,path,onLoad,onError){
        return parse.call(this,data,path,gltf=>{
            for(const root of gltf.scenes||[gltf.scene]){
                const lights=[];root?.traverse(o=>{if(o.isLight)lights.push(o);});
                for(const l of lights)l.parent?.remove(l);
            }
            // После входа в игру любая новая модель (машина, трактор, дом, зверь,
            // мусор) сначала готовится для видеокарты и только потом отдаётся игре.
            // Иначе планшет собирал её программы и копировал картинки прямо в кадре,
            // где она впервые видна: рывок до 1 с (чёрный ящик 19.12: 15 программ и
            // 14 картинок за один кадр).
            // Заготовку жителя (person.js) не готовим: её картинки не показывают, а место
            // в видеокарте они занимали бы до конца игры (21 МБ на каждое тело).
            const prepare=this.partsOnly?null:globalThis.prepareForScreen,root=gltf.scene||gltf.scenes?.[0];
            const give=()=>{try{onLoad(gltf);}catch(e){if(onError)onError(e);else throw e;}};
            if(typeof prepare!=='function'||!root){give();return;}
            Promise.resolve().then(()=>globalThis.farMemory?.restore(root)).then(()=>prepare(root)).catch(()=>{}).then(give);
        },onError);
    };
    THREE.GLTFLoader.prototype.parse.__noLights=true;
}

// «Пачки» одинаковых вещей (InstancedMesh: фонари, урны, трава, мусор) часто пустые:
// count 0, когда рядом таких нет. three.js всё равно отправляет видеокарте команду
// рисования с настройкой программы и всех её параметров. Дома таких пустых пачек
// ~25 из ~135 команд на кадр. Здесь каждая пачка запоминается при создании, а на
// время кадра пустые прячутся (и сразу возвращаются после) — картинка та же.
const emptyInstances=(function(){
    if(typeof THREE==='undefined'||!THREE.InstancedMesh||THREE.InstancedMesh.__tracked)return null;
    const all=new Set(),Base=THREE.InstancedMesh;
    class Tracked extends Base{
        constructor(...a){super(...a);this.userData.__orphan=0;all.add(this);}
        dispose(){all.delete(this);return super.dispose();}
    }
    Tracked.__tracked=true;THREE.InstancedMesh=Tracked;
    const hidden=[];let frames=0;
    return {
        all,
        watch(scene){
            const before=scene.onBeforeRender,after=scene.onAfterRender;
            scene.onBeforeRender=function(...a){
                before.apply(this,a);
                // Снятые со сцены забываем (иначе память копится); вернувшиеся просто рисуются как раньше.
                // Смотрим до самого верха: у кудрей ушедшего продавца родитель — его же
                // голова, и весь человек оставался в памяти после каждого визита в магазин.
                const check=++frames%60===0;
                for(const m of all){
                    if(check){
                        let top=m;while(top.parent)top=top.parent;
                        if(top===scene)m.userData.__orphan=0;
                        else if(++m.userData.__orphan>=10){all.delete(m);continue;}
                    }
                    if(!m.parent)continue;
                    if(m.count===0&&m.visible){m.visible=false;hidden.push(m);}
                }
            };
            scene.onAfterRender=function(...a){
                for(const m of hidden)m.visible=true;hidden.length=0;
                after.apply(this,a);
            };
        },
    };
})();

// Build the programs of one new thing (a townsperson who just loaded) before it is
// shown. With parallel building the game keeps running meanwhile; otherwise the
// work at least happens outside the frame that would show the new thing.
// r160's own compileAsync can throw from its timer if a material is disposed, so
// poll here with a guard and a time limit. Always resolves.
// Кадр «Ультра» с мягкими тенями рисуется в отдельную картинку, а не прямо на экран,
// и программы для него другие. walk.js задаёт prepareObject.targets: тогда вещь
// готовится для обоих видов кадра (на планшете мягкие тени могут выключиться сами).
function compileFor(renderer,scene,camera,object){
    const pending=renderer.compile(object,camera,scene);
    const extra=typeof prepareObject.targets==='function'?prepareObject.targets()||[]:[];
    if(!extra.length||!renderer.setRenderTarget)return pending;
    const before=renderer.getRenderTarget();
    try{
        for(const t of extra){
            renderer.setRenderTarget(t);
            for(const m of renderer.compile(object,camera,scene))pending.add(m);
        }
    }finally{renderer.setRenderTarget(before);}
    return pending;
}
function prepareObject(renderer,scene,camera,object,timeoutMs=4000){
    return new Promise(resolve=>{
        let pending;
        try{pending=compileFor(renderer,scene,camera,object);}catch{resolve();return;}
        // Картинки новой вещи копируются в видеокарту по одной за раз между
        // кадрами, пока собираются программы, а не все сразу в первом кадре.
        const pictures=[],seen=new Set();
        try{
            object.traverse(o=>{
                const m=o.material;if(!m)return;
                for(const mat of Array.isArray(m)?m:[m]){
                    if(!mat)continue;
                    for(const key in mat){
                        const t=mat[key];
                        if(t&&t.isTexture&&!seen.has(t)&&!t.isRenderTargetTexture&&!t.isVideoTexture){seen.add(t);pictures.push(t);}
                    }
                }
            });
        }catch{}
        const end=performance.now()+timeoutMs;
        (function poll(){
            const t=pictures.shift();
            if(t){
                const img=t.image;
                const ok=img&&(img.data!==undefined?!!img.data:Array.isArray(img)?img.length>0:(img.width||0)>0);
                if(ok)try{renderer.initTexture(t);}catch{}
            }
            try{
                for(const mat of pending){
                    const program=renderer.properties.get(mat)?.currentProgram;
                    if(!program||program.isReady())pending.delete(mat);
                }
            }catch{pending.clear();}
            const lost=renderer.getContext().isContextLost();
            if(lost||performance.now()>end||(!pending.size&&!pictures.length))resolve();
            else setTimeout(poll,16);
        })();
    });
}

function createGpuWarm(THREE,renderer,scene,camera,suspended=()=>false){
    const seenTex=new WeakSet(),seenMat=new WeakSet();
    function texturesOf(material,out){
        for(const key in material){
            const v=material[key];
            if(v&&v.isTexture&&!seenTex.has(v))out.push(v);
        }
        const u=material.uniforms;
        if(u)for(const key in u){const v=u[key]&&u[key].value;if(v&&v.isTexture&&!seenTex.has(v))out.push(v);}
    }
    function freshTextures(){
        const out=[];
        scene.traverse(o=>{
            const m=o.material;if(!m)return;
            for(const mat of Array.isArray(m)?m:[m]){
                if(!mat)continue;
                // Materials already seen keep their textures; only check them again rarely.
                if(seenMat.has(mat)&&Math.random()>.1)continue;
                seenMat.add(mat);texturesOf(mat,out);
            }
        });
        return out;
    }
    const ready=t=>{const img=t.image;
        if(!img)return false;
        if(img.data!==undefined)return !!img.data;          // DataTexture
        if(Array.isArray(img))return img.length>0&&img.every(i=>i&&(i.width||i.image));
        return (img.width||img.videoWidth||0)>0&&(img.complete!==false);
    };
    function upload(list,budgetMs,maxPixels){
        const t0=performance.now();
        for(const t of list){
            if(seenTex.has(t))continue;
            if(!ready(t)||t.isRenderTargetTexture||t.isVideoTexture)continue;
            const img=t.image,px=(img.width||0)*(img.height||0);
            if(maxPixels&&px>maxPixels)continue;              // big pictures only on the loading screen
            seenTex.add(t);
            try{renderer.initTexture(t);}catch{}
            if(performance.now()-t0>budgetMs)break;
        }
    }
    async function compile(timeoutMs){
        if(typeof renderer.compileAsync!=='function')return;
        try{
            // r160's compileAsync timer dereferences currentProgram even after
            // dispose(). A loading prop can vanish between polls. Poll only
            // live programs and stop scheduling work once the budget expires.
            if(THREE.REVISION==='160'&&renderer.compile&&renderer.properties){
                const end=performance.now()+timeoutMs;
                const pending=compileFor(renderer,scene,camera,scene);
                while(pending.size&&performance.now()<end&&!renderer.getContext().isContextLost()){
                    for(const mat of pending){
                        const program=renderer.properties.get(mat)?.currentProgram;
                        if(!program||program.isReady())pending.delete(mat);
                    }
                    if(pending.size)await new Promise(resolve=>setTimeout(resolve,10));
                }
            }else{
                await Promise.race([renderer.compileAsync(scene,camera),new Promise(r=>setTimeout(r,timeoutMs))]);
            }
        }catch{}
    }
    // During loading: everything, but never hold the loading screen for long.
    async function now(){
        // Планшет (18.12): за 1,5 с и 5 с не успевал, и остаток доделывался в первом
        // кадре игры: замирание на 5–7 с. Пусть лучше подольше покажется экран загрузки.
        await uploadInSteps(freshTextures(),6000);
        await compile(15000);
    }
    // Чёрный ящик 20.12 (планшет Adreno, 5 входов из 5): страница стояла 4–9 с одним
    // куском в draw(). Видеокарта планшета делает свою работу (копирует картинки,
    // собирает программы) не тогда, когда игра её попросила, а при первом настоящем
    // рисовании, и всё накопленное разом. Теперь эта работа идёт по шагам: пачка картинок,
    // пачка программ; после каждого шага ждём видеокарту (чтение одной точки) и отдаём
    // ход браузеру. Экран загрузки живой, полоска движется, а
    // самые долгие шаги записываются в чёрный ящик: видно, что именно тяжело.
    const pixel=new Uint8Array(4);
    const TEX_PACK=24,PROG_PACK=12;
    function sync(){
        const gl=renderer.getContext();
        try{gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel);}catch{}
    }
    const yieldNow=()=>new Promise(r=>setTimeout(r,0));
    const slowest=[];let warmTotals={tex:0,texN:0,prog:0,progN:0};
    function note(kind,ms,label){
        slowest.push([ms,kind,label]);slowest.sort((a,b)=>b[0]-a[0]);if(slowest.length>8)slowest.length=8;
    }
    const nameOf=t=>{const src=t.image?.src||t.image?.currentSrc||t.userData?.src||'';
        return (t.name||String(src).split('?')[0].split('/').slice(-2).join('/')||t.constructor?.name||'tex')+' '+((t.image?.width||0)+'x'+(t.image?.height||0));};
    async function uploadInSteps(list,budgetMs,progress){
        const t0=performance.now();let pack=[],packPx=0,packStart=performance.now();
        const flush=()=>{
            if(!pack.length)return;
            sync();
            const ms=performance.now()-packStart;
            warmTotals.tex+=ms;warmTotals.texN+=pack.length;
            note('t',ms,pack.slice(0,2).map(nameOf).join(' '));
            pack=[];packPx=0;packStart=performance.now();
        };
        for(let i=0;i<list.length;i++){
            const t=list[i];
            if(seenTex.has(t)||!ready(t)||t.isRenderTargetTexture||t.isVideoTexture)continue;
            if(renderer.getContext().isContextLost())return;
            seenTex.add(t);
            try{renderer.initTexture(t);}catch{}
            pack.push(t);
            const px=(t.image?.width||0)*(t.image?.height||0);packPx+=px;
            if(pack.length>=TEX_PACK||packPx>=1.5e6){flush();progress?.(i/list.length);await yieldNow();}
            if(performance.now()-t0>budgetMs)break;
        }
        flush();
    }
    // Программы рисуем пачками: на время шага их вещи и все лампы получают
    // слой 31, камера смотрит только на него. Остальной мир на месте и не меняется,
    // поэтому программы те же, что в игре (число ламп входит в программу).
    async function drawInSteps(progress,budgetMs=20000){
        if(!renderer.properties||!camera.layers)return;
        const groups=new Map();
        const lights=[];
        scene.traverse(o=>{
            if(o.isLight){lights.push(o);return;}
            if(!(o.isMesh||o.isPoints||o.isLine||o.isSprite)||!o.material)return;
            for(const mat of Array.isArray(o.material)?o.material:[o.material]){
                if(!mat)continue;
                const program=renderer.properties.get(mat)?.currentProgram;
                const key=program||mat;
                let g=groups.get(key);if(!g)groups.set(key,g={objects:new Set(),mat});
                g.objects.add(o);
            }
        });
        const layer=31,cameraMask=camera.layers.mask;
        const lightHad=lights.map(l=>l.layers.isEnabled(layer));
        const shadow=renderer.shadowMap,shadowAuto=shadow?.autoUpdate,shadowNeeds=shadow?.needsUpdate;
        if(shadow){shadow.autoUpdate=false;shadow.needsUpdate=false;}
        for(const l of lights)l.layers.enable(layer);
        camera.layers.set(layer);
        // Рисуем в одну точку экрана: программы и картинки видеокарта готовит те же,
        // а закрашивать весь экран на каждом шаге не нужно.
        const scissorOn=renderer.getScissorTest?.(),scissor=renderer.getScissor?.(new (globalThis.THREE?.Vector4||Object)());
        renderer.setScissor?.(0,0,1,1);renderer.setScissorTest?.(true);
        // По нескольку программ за шаг: видеокарта может собирать их параллельно,
        // а экран загрузки всё равно оживает между шагами.
        const t0=performance.now(),list=[...groups.values()],batch=PROG_PACK;let slice=t0,done=0;
        sync();
        try{
            for(let i=0;i<list.length;i+=batch){
                if(renderer.getContext().isContextLost()||performance.now()-t0>budgetMs)break;
                const part=list.slice(i,i+batch),touched=[];
                for(const g of part)for(const o of g.objects){
                    if(o.layers.isEnabled(layer))continue;
                    o.layers.enable(layer);touched.push([o,o.frustumCulled]);o.frustumCulled=false;
                }
                const a=performance.now();
                try{renderer.render(scene,camera);}catch{}
                sync();
                const ms=performance.now()-a;
                for(const [o,culled] of touched){o.layers.disable(layer);o.frustumCulled=culled;}
                warmTotals.prog+=ms;warmTotals.progN+=part.length;done+=part.length;
                const label=part.slice(0,2).map(g=>{const f=g.objects.values().next().value;
                    return (g.mat.name||g.mat.type)+'@'+(f?.name||f?.parent?.name||'');}).join(' ');
                note('p',ms,label);
                if(performance.now()-slice>40){progress?.(done/list.length);await yieldNow();slice=performance.now();}
            }
        }finally{
            camera.layers.mask=cameraMask;
            if(renderer.setScissorTest){renderer.setScissorTest(!!scissorOn);if(scissor?.isVector4)renderer.setScissor(scissor);}
            lights.forEach((l,i)=>{if(!lightHad[i])l.layers.disable(layer);});
            if(shadow){shadow.autoUpdate=shadowAuto;shadow.needsUpdate=shadowNeeds;}
        }
    }
    // Итог разогрева в чёрный ящик: сколько ушло на картинки и программы и 8 самых долгих шагов.
    function report(extraMs){
        const box=globalThis.walkBlackbox;
        const r=n=>Math.round(n);
        box?.event?.('warm',r(warmTotals.tex),r(warmTotals.prog),warmTotals.texN+'t '+warmTotals.progN+'p '+r(extraMs||0)+'ms');
        for(const [ms,kind,label] of slowest)box?.event?.('warm-'+kind,r(ms),0,label);
        return {...warmTotals,slowest:slowest.slice()};
    }
    // While playing: new shaders are built in parallel in the background; small new
    // pictures are copied a few at a time.
    // renderer.compile() works out the program of every surface in the world. On a
    // tablet that alone took 60–100 ms, every 2 seconds, even when nothing was new:
    // a steady small stutter. Now it runs only when a surface without a program
    // has appeared since the last check (looking is cheap).
    // A surface needs building only if it has no program yet. New meshes that reuse
    // a material (ground pieces, grass) need nothing.
    const built=new WeakSet();
    function changed(){
        let fresh=false;
        scene.traverse(o=>{
            const m=o.material;if(!m||fresh)return;
            for(const mat of Array.isArray(m)?m:[m]){
                if(!mat||built.has(mat))continue;
                if(renderer.properties.get(mat).currentProgram)built.add(mat);
                else{fresh=true;return;}
            }
        });
        return fresh;
    }
    let busy=false;
    function background(){
        if(busy||document.hidden||suspended()||renderer.getContext().isContextLost())return;
        if(changed()){
            busy=true;
            compile(3000).finally(()=>{busy=false;});
        }
        upload(freshTextures(),3,512*512);
    }
    let timer=0;
    function start(){
        if(timer)return;
        timer=setInterval(background,2000);
        renderer.domElement.addEventListener('webglcontextlost',()=>{
            clearInterval(timer);timer=0;
        },{once:true});
    }
    // Нарисовать кадр и дождаться видеокарты (чтение одной точки ждёт конца работы).
    // Отсечение за кадром на время выключаем: видеокарта планшета доделывает
    // программы и картинки только при настоящем рисовании, а то, что сейчас за
    // спиной у камеры, иначе дорисуется уже в игре (замирание 6 с после входа).
    function draw(){
        const culled=[];
        scene.traverse(o=>{if(o.frustumCulled&&(o.isMesh||o.isPoints||o.isLine)){o.frustumCulled=false;culled.push(o);}});
        try{
            renderer.render(scene,camera);
            const gl=renderer.getContext();
            gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array(4));
        }catch{}
        for(const o of culled)o.frustumCulled=true;
    }
    return {now,start,background,draw,drawInSteps,report};
}
