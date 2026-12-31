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
                // Тонкие стёкла машин: один проход вместо двух с новым подбором программы каждый кадр.
                root?.traverse(o=>{for(const m of [o.material||[]].flat())
                    if(m.transparent&&!m.depthWrite&&/^(Windows|Glass)$/.test(m.name))m.forceSinglePass=true;});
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
    if(!renderer.setRenderTarget)return pending;
    const before=renderer.getRenderTarget();
    try{
        for(const t of extra){
            renderer.setRenderTarget(t);
            for(const m of renderer.compile(object,camera,scene))pending.add(m);
        }
        compileShadows(renderer,scene,camera,object,pending);
    }finally{renderer.setRenderTarget(before);}
    return pending;
}
// Тень от солнца рисуется отдельным проходом своими программами («глубина»): для
// жителя, бабочки, голубя — своя, с костями. renderer.compile() их не собирает, и
// ПК пользователя (19.12) собирал их прямо в кадре: горожане в городе — 4 программы
// по 45–50 мс подряд, кадр 0,28 с. Здесь на время сборки каждой вещи, которая
// отбрасывает тень, даётся такой же материал глубины, какой ей даст three.js
// (WebGLShadowMap.getDepthMaterial в r160), и программа готова заранее.
const shadowDepth=new WeakMap();let shadowTarget=null;
function depthFor(renderer,o,m){
    if(o.customDepthMaterial)return o.customDepthMaterial;
    let d=shadowDepth.get(m);
    if(!d){d=new THREE.MeshDepthMaterial({depthPacking:THREE.RGBADepthPacking});shadowDepth.set(m,d);}
    const flip={[THREE.FrontSide]:THREE.BackSide,[THREE.BackSide]:THREE.FrontSide,[THREE.DoubleSide]:THREE.DoubleSide};
    d.side=m.shadowSide!=null?m.shadowSide:renderer.shadowMap.type===THREE.VSMShadowMap?m.side:flip[m.side];
    for(const k of ['visible','wireframe','alphaMap','alphaTest','map','clipShadows','clippingPlanes','clipIntersection',
        'displacementMap','displacementScale','displacementBias'])d[k]=m[k];
    return d;
}
function compileShadows(renderer,scene,camera,object,pending){
    if(!renderer.shadowMap?.enabled||typeof THREE==='undefined'||!THREE.MeshDepthMaterial)return;
    const swapped=[];let casters=0;
    object.traverse(o=>{
        if(!o.material)return;
        swapped.push([o,o.material]);
        // Вещи без тени на это время без материала: compile их пропустит.
        // Проход тени держит один общий материал глубины и меняет программу только
        // когда у вещи другие кости, морфы или «пачка» (InstancedMesh) — их и готовим.
        // Обычные вещи берут уже собранную программу, лишние сборки не нужны.
        // Прозрачные края (alphaTest/alphaMap) и двусторонние вещи тоже дают свою программу глубины:
        // на телефоне карта тени рисуется редко (phone-shadows.js), и новая вещь в ней иначе
        // собирала бы программу прямо в кадре перерисовки.
        const special=o.isSkinnedMesh||o.isInstancedMesh||!!o.geometry?.morphAttributes?.position||
            [].concat(o.material).some(m=>m&&(m.alphaTest>0||!!m.alphaMap||m.side===THREE.DoubleSide));
        if(!o.castShadow||!special||!(o.isMesh||o.isLine||o.isPoints)){o.material=null;return;}
        casters++;
        o.material=Array.isArray(o.material)?o.material.map(m=>m&&depthFor(renderer,o,m)):depthFor(renderer,o,o.material);
    });
    // Проход тени рисует в свою картинку (не на экран) и без тумана сцены: так же и здесь,
    // иначе ключ программы другой и она всё равно собирается в кадре.
    const fog=scene.fog;
    try{
        if(!casters)return;
        shadowTarget??=new THREE.WebGLRenderTarget(1,1);
        renderer.setRenderTarget(shadowTarget);
        scene.fog=null;
        for(const m of renderer.compile(object,camera,scene))pending.add(m);
    }finally{scene.fog=fog;for(const [o,m] of swapped)o.material=m;}
}
// Картинку из файла (jpg/webp) Chrome распаковывает прямо при копировании в
// видеокарту: 20–70 мс на картинку 1024–2048 px (замер на ПК пользователя 19.12,
// одежда горожан). createImageBitmap распаковывает её в другом потоке, а
// копирование готовой занимает 1–6 мс. Переворот делается при распаковке
// (для ImageBitmap WebGL его не делает); texture.image остаётся прежним,
// поэтому код, который рисует эти картинки на холсте, ничего не замечает.
const fastBitmaps=typeof createImageBitmap==='function'&&typeof navigator!=='undefined'&&/Chrome\//.test(navigator.userAgent||'');
function uploadPicture(renderer,t){
    const img=t.image,sync=()=>{try{renderer.initTexture(t);}catch{}};
    if(!fastBitmaps||typeof HTMLImageElement==='undefined'||!(img instanceof HTMLImageElement)||!img.complete||!img.naturalWidth){
        sync();return Promise.resolve();
    }
    const version=t.version;
    return createImageBitmap(img,{imageOrientation:t.flipY?'flipY':'from-image',
        premultiplyAlpha:t.premultiplyAlpha?'premultiply':'none',colorSpaceConversion:'none'}).then(bitmap=>{
        // Пока распаковывалась, картинку могли заменить или уже скопировать.
        if(t.image===img&&t.version===version&&renderer.properties.get(t).__version!==t.version){
            t.image=bitmap;
            try{renderer.initTexture(t);}catch{}finally{t.image=img;}
        }
        bitmap.close?.();
    },sync);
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
        let busy=null;
        (function poll(){
            const t=busy?null:pictures.shift();
            if(t){
                const img=t.image;
                const ok=img&&(img.data!==undefined?!!img.data:Array.isArray(img)?img.length>0:(img.width||0)>0);
                const release=globalThis.THREE?.TextureRelease;
                const empty=ok&&release?.blank?.(t,x=>renderer.properties.get(x).__webglTexture!==undefined);
                // Сначала распаковать, потом отправить: иначе видеокарта получит пустую картинку, а за ней настоящую.
                if(ok)busy=Promise.resolve(empty?release.ready(t):null).catch(()=>{})
                    .then(()=>uploadPicture(renderer,t)).finally(()=>{busy=null;});
            }
            try{
                for(const mat of pending){
                    const program=renderer.properties.get(mat)?.currentProgram;
                    if(!program||program.isReady())pending.delete(mat);
                }
            }catch{pending.clear();}
            const lost=renderer.getContext().isContextLost();
            if(lost||performance.now()>end||(!pending.size&&!pictures.length&&!busy))resolve();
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
    // Место на другой территории (zones.js) готовится на экране загрузки, когда туда идут.
    function here(cb,o=scene){
        if(o.userData?.zoneAway)return;
        cb(o);for(const c of o.children||[])here(cb,c);
    }
    function freshTextures(){
        const out=[];
        here(o=>{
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
    function upload(list,budgetMs,maxPixels,maxCount=Infinity){
        const t0=performance.now();let count=0;
        for(const t of list){
            if(seenTex.has(t))continue;
            if(!ready(t)||t.isRenderTargetTexture||t.isVideoTexture)continue;
            const img=t.image,px=(img.width||0)*(img.height||0);
            if(maxPixels&&px>maxPixels)continue;              // big pictures only on the loading screen
            // Холсты и данные копируются сразу целиком — во время игры только небольшие.
            if(maxPixels&&px>512*512&&!(typeof HTMLImageElement!=='undefined'&&img instanceof HTMLImageElement))continue;
            seenTex.add(t);
            // Во время игры — с распаковкой в другом потоке (uploadPicture).
            if(maxPixels)uploadPicture(renderer,t);
            else try{renderer.initTexture(t);}catch{}
            if(performance.now()-t0>budgetMs||++count>=maxCount)break;
        }
    }
    // Видеокарта доделала всё, что ей уже отдали? Ждём, не останавливая страницу: полоска движется.
    async function drained(timeoutMs=15000){
        const gl=renderer.getContext();
        if(typeof gl.fenceSync!=='function')return;
        const t0=performance.now(),fence=gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE,0);
        if(!fence)return;
        gl.flush();
        do await new Promise(r=>setTimeout(r,4));
        while(!gl.isContextLost()&&gl.getSyncParameter(fence,gl.SYNC_STATUS)!==gl.SIGNALED&&performance.now()-t0<timeoutMs);
        gl.deleteSync(fence);
        warmTotals.wait+=performance.now()-t0;
    }
    // Без параллельной сборки (игра внутри приложения Android) видеокарта собирает программы по очереди.
    // Одним куском это 5 с неподвижного экрана, поэтому отдаём и ждём частями.
    async function compileInTurn(timeoutMs,progress){
        const list=[];here(o=>{if(o.material)list.push(o);});
        const end=performance.now()+timeoutMs,known=()=>renderer.info.programs.length;
        let part=[],before=known();
        for(let i=0;i<list.length;i++){
            part.push(list[i]);
            if(part.length<24&&i<list.length-1)continue;
            if(renderer.getContext().isContextLost())return;
            compileFor(renderer,scene,camera,sliceOf(part));part=[];
            if(known()-before>=16){before=known();progress?.(i/list.length);await drained(Math.max(0,end-performance.now()));}
        }
        await drained(Math.max(0,end-performance.now()));
    }
    const parallel=()=>!!renderer.extensions?.has?.('KHR_parallel_shader_compile');
    async function compile(timeoutMs,progress){
        if(typeof renderer.compileAsync!=='function')return;
        try{
            // r160's compileAsync timer dereferences currentProgram even after
            // dispose(). A loading prop can vanish between polls. Poll only
            // live programs and stop scheduling work once the budget expires.
            if(THREE.REVISION==='160'&&renderer.compile&&renderer.properties&&renderer.extensions&&!parallel())await compileInTurn(timeoutMs,progress);
            else if(THREE.REVISION==='160'&&renderer.compile&&renderer.properties){
                const end=performance.now()+timeoutMs;
                const near=[];here(o=>near.push(o));
                const pending=compileFor(renderer,scene,camera,sliceOf(near));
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
    // Во время игры весь мир за один раз — это 100–190 мс одним куском (замер 22.12,
    // телефон: renderer.compile перебирает тысячу материалов). Тот же самый набор
    // вещей, тот же свет сцены, только по кусочкам между кадрами: кусок — «сцена»
    // из части списка (свет берётся у настоящей сцены, как и при compile(scene)).
    const SLICE_MS=8;
    function sliceOf(list){
        return {traverse(cb){for(const o of list)cb(o);},traverseVisible(){}};
    }
    async function compileInSlices(timeoutMs){
        if(THREE.REVISION!=='160'||!renderer.compile||!renderer.properties)return compile(timeoutMs);
        try{
            const end=performance.now()+timeoutMs,fresh=[],rest=[];
            // Сначала то, у чего ещё нет программы: ради него проверка и затевалась.
            const has=m=>!m||!!renderer.properties.get(m).currentProgram;
            scene.traverse(o=>{const m=o.material;if(!m)return;((Array.isArray(m)?m.every(has):has(m))?rest:fresh).push(o);});
            const all=fresh.concat(rest);
            const pending=new Set();let size=64;
            for(let i=0;i<all.length;){
                if(document.hidden||renderer.getContext().isContextLost())return;
                const part=all.slice(i,i+size).filter(o=>{let top=o;while(top.parent)top=top.parent;return top===scene;});
                const t0=performance.now();
                if(part.length)for(const m of compileFor(renderer,scene,camera,sliceOf(part)))pending.add(m);
                i+=size;
                const spent=performance.now()-t0;
                // подстраиваем кусок под ~8 мс
                size=Math.max(8,Math.min(512,Math.round(size*(spent>0?Math.min(2,SLICE_MS/spent):2))));
                await new Promise(r=>setTimeout(r,0));
            }
            while(pending.size&&performance.now()<end&&!renderer.getContext().isContextLost()){
                for(const mat of pending){
                    const program=renderer.properties.get(mat)?.currentProgram;
                    if(!program||program.isReady())pending.delete(mat);
                }
                if(pending.size)await new Promise(resolve=>setTimeout(resolve,10));
            }
        }catch{}
    }
    // During loading: everything, but never hold the loading screen for long.
    async function now(progress){
        // Планшет (18.12): за 1,5 с и 5 с не успевал, и остаток доделывался в первом
        // кадре игры: замирание на 5–7 с. Пусть лучше подольше покажется экран загрузки.
        await drained();
        await uploadInSteps(freshTextures(),6000,p=>progress?.(p*.3));
        await compile(15000,p=>progress?.(.3+p*.7));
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
    const slowest=[];let warmTotals={tex:0,texN:0,prog:0,progN:0,wait:0};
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
        here(o=>{
            if(o.isLight){lights.push(o);return;}
            if(!(o.isMesh||o.isPoints||o.isLine||o.isSprite)||!o.material)return;
            for(const mat of Array.isArray(o.material)?o.material:[o.material]){
                if(!mat)continue;
                const program=renderer.properties.get(mat)?.currentProgram;
                const key=program||mat;
                let g=groups.get(key);if(!g)groups.set(key,g={objects:new Set(),mat});
                // Программу и её картинки готовит первая же вещь; остальные рисует draw() одним кадром.
                if(g.objects.size<2)g.objects.add(o);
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
        box?.event?.('warm-wait',r(warmTotals.wait));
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
            compileInSlices(3000).finally(()=>{busy=false;});
        }
        // Большие картинки (крыши, одежда — 1024–2048 px) раньше ждали первого кадра,
        // где их видно: 12–70 мс каждая. С распаковкой в другом потоке (Chrome) их
        // можно готовить и во время игры, по 3 за раз.
        if(fastBitmaps)upload(freshTextures(),3,2048*2048,3);
        else upload(freshTextures(),3,512*512);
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
    return {now,start,background,draw,drawInSteps,report,compileInSlices};
}
