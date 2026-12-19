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
            const prepare=globalThis.prepareForScreen,root=gltf.scene||gltf.scenes?.[0];
            const give=()=>{try{onLoad(gltf);}catch(e){if(onError)onError(e);else throw e;}};
            if(typeof prepare!=='function'||!root){give();return;}
            Promise.resolve().then(()=>prepare(root)).catch(()=>{}).then(give);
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
    const hidden=[];
    return {
        all,
        watch(scene){
            const before=scene.onBeforeRender,after=scene.onAfterRender;
            scene.onBeforeRender=function(...a){
                before.apply(this,a);
                for(const m of all){
                    // Снятые со сцены забываем (иначе память копится); вернувшиеся просто рисуются как раньше.
                    if(!m.parent){if(++m.userData.__orphan>600)all.delete(m);continue;}
                    m.userData.__orphan=0;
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
        upload(freshTextures(),4000,0);
        await compile(15000);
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
    return {now,start,background,draw};
}
