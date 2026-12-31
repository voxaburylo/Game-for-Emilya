'use strict';

const graphicsKey='riverside.graphics.v1';
function savedGraphicsMode(){
    // Keep the current session's choice even if Safari refuses storage.
    const select=document.getElementById('graphics-mode');
    if(select&&!select.closest('label').hidden)return select.value;
    try{return localStorage.getItem(graphicsKey)||'auto';}catch{return 'auto';}
}
function mobileGraphics(){
    // A narrow window on a desktop monitor is still a desktop.
    return /Android|iPad|iPhone|iPod|Mobile/.test(navigator.userAgent)||
        (navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1)||
        (Math.min(screen.width,screen.height)<760&&matchMedia('(pointer: coarse)').matches);
}

// Chrome can animate its toolbar over many resize events. Keep the CSS
// canvas fluid but allocate the final GL buffers once the height settles.
function tabletResize(host,resize){
    let width=host.clientWidth,height=host.clientHeight,dpr=window.devicePixelRatio,timer;
    function schedule(){
        clearTimeout(timer);
        const w=host.clientWidth,h=host.clientHeight;
        const settle=w===width&&dpr===window.devicePixelRatio&&
            (w<h)===(width<height)&&Math.abs(h-height)<height*.2;
        width=w;height=h;dpr=window.devicePixelRatio;
        if(!w||!h)return;
        if(settle)timer=setTimeout(resize,120);
        else resize();
    }
    schedule.cancel=()=>clearTimeout(timer);
    return schedule;
}

function graphicsLimits(renderer){
    const gl=renderer.getContext();
    const maxSide=Math.min(renderer.capabilities.maxTextureSize,
        gl.getParameter(gl.MAX_RENDERBUFFER_SIZE),...gl.getParameter(gl.MAX_VIEWPORT_DIMS));
    // No deviceMemory on Safari. Missing hints alone are not evidence of a slow GPU.
    // 21.12: a 4 GB Android tablet on «Ультра» ran at 10–18 fps, the GPU waited
    // 50–300 ms per frame and the context was lost after 4 minutes. Devices with
    // 4 GB or less get the adaptive mode instead (Chrome rounds deviceMemory).
    const enhanced=renderer.capabilities.isWebGL2&&maxSide>=4096&&
        !(navigator.deviceMemory<=4)&&!(navigator.hardwareConcurrency<=2);
    // Планшет с 8 ГБ и 8 ядрами: после разделения игры на территории (31.12) у него бывает
    // запас, и «Авто» может тратить его на чёткость (renderQuality soft).
    return {maxSide,enhanced,roomy:enhanced&&navigator.deviceMemory>=8&&navigator.hardwareConcurrency>=8};
}

// Scenes with fixed quality (editor and quarry) use the original density
// and pixel budgets. In Three r160 setPixelRatio() already calls setSize(),
// so setting both separately reallocates the old and then the new surface.
function fixedSceneResize(renderer,camera,host,maxPixels=Infinity){
    const {maxSide}=graphicsLimits(renderer);
    let lastW,lastH,lastRatio;
    function resize(){
        const w=host.clientWidth,h=host.clientHeight;
        if(!w||!h)return;
        const ratio=Math.min(window.devicePixelRatio||1,2,Math.sqrt(maxPixels/(w*h)),maxSide/Math.max(w,h));
        if(w===lastW&&h===lastH&&ratio===lastRatio)return;
        renderer.setDrawingBufferSize(w,h,ratio);
        lastW=w;lastH=h;lastRatio=ratio;
        camera.aspect=w/h;
        camera.updateProjectionMatrix();
    }
    resize();
    return mobileGraphics()?tabletResize(host,resize):resize;
}

// All ratios refer to 3D pixels per CSS pixel. Actual canvas dimensions are
// bounded by both axes of the GPU, panel density and a total pixel budget.
function renderQuality(deviceRatio,mobile,{maxSide=Infinity,enhanced=false,roomy=false}={},memory=null){
    let mode,scale=1,ceiling=1,floor=1,previousDpr,previousPixels,portrait;
    let seconds,frames,fast,slow,overloaded,recovered,warmup,worst,second,minimum;
    let restoreTo,trialFrom,stableLimit,trialAge,startup,proven=0,stable;
    // A 60 Hz phone shows either 60 or 30 frames: one step too sharp halves the speed
    // and the 30 Hz rules above then hold it there (iPhone black box 23.12: 55–60 fps,
    // a step up, then 26–28 fps for half a minute, again and again). A step up is
    // therefore a trial: if the fast windows stop right after it, step back and do
    // not try that sharpness again for a while.
    let upFrom=null,upAge=0,upMiss=0,fastCap=Infinity,capAge=0;
    // Каждый шаг резкости пересоздаёт буфер кадра; на iPhone за ним кадр ждёт видеокарту
    // 345–588 мс (чёрный ящик 23.12: 865→913→967→1021 точек за первые секунды игры).
    // Резкость, которая продержалась 12 с, запоминаем, и в следующий раз игра начинает
    // с неё, а не взбирается по ступенькам заново. Ниже обычного старта не начинаем.
    let held=0,heldScale=null,written=null;
    // «Ультра» на компьютере: ступени резкости выше точек экрана, до 3840×2160. Кадр 4K
    // браузер ужимает под экран: края и листва ровнее, мелкий рисунок чётче. Ступеней
    // не больше трёх, потому что каждая пересоздаёт буферы кадра.
    // Чёткость планшета выше soft — только пока кадров почти 60: не вышло, сразу назад.
    let soft=Infinity,overSoft=0;
    let rungs=null,rungFast=0,rungSlow=0,rungAge=0,rungCap=Infinity;
    function superSteps(native,long,short){
        const top=Math.min(floor*2,maxSide/long,3840/long,2160/short);
        if(mobile||mode!=='ultra'||floor<native||top<floor*1.2)return null;
        return top>floor*1.6?[floor,(floor+top)/2,top]:[floor,top];
    }
    // Лишняя резкость нужна только при запасе: шаг вверх после 4,5 с ровных 50+ кадров,
    // шаг вниз после 3 с медленнее 48. Ступень, которую видеокарта не тянет, до конца
    // игры не повторяем: иначе раз в несколько минут были бы рывки ради пробы.
    function climb(typical,average){
        const at=rungs.findIndex(v=>v>=scale-1e-6);
        rungAge++;
        rungSlow=typical>1/48?rungSlow+1:0;
        rungFast=average<1/50?rungFast+1:0;
        if(rungSlow>=2&&at>0){
            // Долго державшаяся ступень могла не вытянуть одно тяжёлое место: её можно
            // попробовать снова. Не вытянула сразу после шага — больше не пробуем.
            if(rungAge<=8)rungCap=at-1;
            scale=rungs[at-1];rungFast=rungAge<=8?0:-37;rungSlow=rungAge=0;
        }else if(rungFast>=3&&at<Math.min(rungs.length-1,rungCap)){
            scale=rungs[at+1];rungFast=rungSlow=rungAge=0;
        }
        slow=rungSlow;
        remember();
    }
    function clearWindow(){seconds=frames=worst=second=0;}
    function recall(dpr,pixels,tall){
        let m=null;try{m=memory?.read();}catch{}
        if(!m||(m.mode||'auto')!==mode||m.dpr!==dpr||m.tall!==tall||!(m.pixels>0)||!Number.isFinite(m.scale))return null;
        return pixels>m.pixels*1.25||pixels<m.pixels*.8?null:m.scale;
    }
    function remember(){
        if(scale!==heldScale){heldScale=scale;held=0;return;}
        if(slow||!(mode==='auto'||rungs)||!memory||++held<8||written===scale)return;
        written=scale;
        try{memory.write({scale,dpr:previousDpr,pixels:previousPixels,tall:portrait,...(rungs?{mode}:{})});}catch{}
    }
    function reset(){clearWindow();fast=slow=overloaded=recovered=stable=0;warmup=1.5;trialFrom=null;stableLimit=Infinity;upFrom=null;upMiss=0;}
    function configure(value,width,height,pixelRatio=deviceRatio){
        const dpr=Math.max(.5,Number(pixelRatio)||1);
        const oldMode=mode;
        const belowFloor=scale<floor;
        mode=['eco','high','ultra'].includes(value)?value:'auto';
        // A weak tablet or phone with a saved «Ультра» must still be able to lower
        // its pixel count when the GPU falls behind; «Высокое» never adapts.
        if(mode==='ultra'&&!enhanced)mode=mobile?'auto':'high';
        const pixels=Math.max(1,width*height);
        const long=Math.max(1,width,height),short=Math.max(1,Math.min(width,height));
        const native=Math.min(dpr,maxSide/long,3840/long,2160/short);
        const budget=n=>Math.min(native,Math.sqrt(n/pixels));
        const phone=mobile&&short<560;
        const dense=phone&&dpr>=2.5;
        const high=enhanced&&dense?Math.min(budget(2600000),1080/short):
            Math.min(budget(mobile?1650000:4400000),2);
        let initial;soft=Infinity;
        if(mode==='ultra'){
            ceiling=mobile?budget(3300000):native;
            initial=floor=Math.min(high,ceiling);
        }else if(mode==='high'){
            initial=floor=ceiling=high;
        }else if(mode==='eco'){
            initial=ceiling=Math.min(1,budget(mobile?420000:1150000));
            floor=Math.min(.7,ceiling*.85);
        }else if(dense){
            // Keep edges readable on 3x phones even when outdoor scenes are busy.
            ceiling=enhanced?high:Math.min(2,budget(1150000));
            floor=Math.min(ceiling*.85,enhanced?1.75:1.25);
            initial=Math.min(ceiling,enhanced?2.125:1.625);
        }else{
            const cap=mobile?(enhanced?1650000:930000):(enhanced?4400000:2600000);
            ceiling=Math.min(budget(cap),enhanced?2:1.5);
            floor=Math.min(ceiling*.85,phone&&enhanced&&dpr>=2?1.25:.9);
            initial=Math.min(ceiling,mobile?(enhanced?1.75:1.25):budget(3686400));
            if(mobile&&roomy&&!phone){soft=ceiling;ceiling=Math.min(budget(2600000),2);}
        }
        // On a 30 Hz display the fast path (>40 Hz) may never run. Probe
        // back to the startup budget, not all the way to the maximum.
        // Dense phones already have their own higher readability floor.
        // A different viewport has a different workload. Keep the current
        // scale through rotation, but qualify a higher target in the new view.
        if(mode!==oldMode||previousDpr!==dpr||portrait!==(height>width)||
            pixels>previousPixels*1.25||pixels<previousPixels*.8){proven=0;fastCap=Infinity;}
        startup=initial;
        restoreTo=mode!=='auto'?floor:dense?Math.max(floor,Math.min(initial,proven)):initial;
        // Only sustained severe slowdown can cross the normal sharpness floor.
        minimum=mode==='auto'&&enhanced?Math.min(floor,dense?1.25:.9,budget(mobile?930000:2600000)):floor;
        rungs=superSteps(native,long,short);
        if(rungs)ceiling=rungs[rungs.length-1];
        if(mode!==oldMode||previousDpr!==dpr){
            scale=initial;reset();
            rungFast=rungSlow=rungAge=0;rungCap=Infinity;
            const learned=mode==='auto'||rungs?recall(dpr,pixels,height>width):null;
            if(learned!==null)scale=Math.min(ceiling,Math.max(initial,learned));
        }else{
            // Retain learned quality through browser toolbar changes and rotation.
            // A large jump to fullscreen must not multiply the old pixel workload.
            if(pixels>previousPixels*1.25)scale*=Math.sqrt(previousPixels/pixels);
            scale=Math.min(ceiling,Math.max(belowFloor?minimum:floor,scale));
            // The viewport itself can remove the entire trial increment.
            if(trialFrom!==null&&scale<=trialFrom)trialFrom=null;
            if(portrait!==(height>width)||pixels>previousPixels*1.25||pixels<previousPixels*.8)reset();
        }
        if(rungs)scale=rungs.reduce((a,v)=>v<=scale+1e-6?v:a,floor);
        previousPixels=pixels;previousDpr=dpr;portrait=height>width;
        return mode;
    }
    function sample(dt){
        if(mode==='high'||!Number.isFinite(dt)||dt<=0)return;
        if(warmup>0){warmup-=dt;return;}
        const elapsed=Math.min(dt,.5);
        seconds+=elapsed;frames++;
        if(elapsed>=worst){second=worst;worst=elapsed;}
        else if(elapsed>second)second=elapsed;
        if(seconds<1.5)return;
        // Model load and upload can stall two adjacent frames. Trim at most
        // two outliers for overload only, never when estimating headroom.
        // In a sparse window those frames might be the normal workload.
        const pair=mode==='auto'&&frames>=20&&second>=.1;
        const ultra=mode==='ultra';
        const typical=pair?(seconds-worst-second)/(frames-2):(seconds-worst)/(frames-1);
        if(rungs){climb(typical,seconds/frames);clearWindow();return;}
        // 26–28 fps on a 60 Hz phone is the worst case to the eye: frames alternate
        // between 33 and 50 ms and the camera turns in jerks (iPhone black box 23.12
        // 23:02–23:05: two minutes at the wheel at 36–38 ms per frame, and the
        // sharpness never dropped because 1/26 s was the line). A display capped at
        // 30 Hz (battery saving) stays at 33.3 ms, under this line.
        slow=typical>1/(ultra?32:28)?slow+1:0;
        overloaded=typical>1/18?overloaded+1:0;
        fast=seconds/frames<1/(ultra?50:40)?fast+1:0;
        // Battery-saving modes can cap the display at 30 Hz. Restore the
        // normal sharpness cautiously, one step per six stable seconds.
        // One streaming hitch must not restart recovery every few seconds.
        // Keep a limit on total elapsed time too, including the worst frame.
        const steady=typical<1/29&&seconds/frames<1/28;
        stable=steady?stable+1:0;
        if(scale>=soft-1e-6){
            fast=seconds/frames<1/54?fast:0;
            if(scale>soft+1e-6&&typical>1/48){
                if(++overSoft>=2){scale=fastCap=soft;capAge=0;upFrom=null;upMiss=overSoft=fast=slow=0;clearWindow();return;}
            }else overSoft=0;
        }
        // On dense phones only retry a higher 30 Hz target after it has
        // actually held for several windows in this session.
        if(mode==='auto'&&stable>=4&&scale>restoreTo){
            proven=Math.max(proven,Math.min(startup,scale));
            restoreTo=Math.min(startup,Math.max(restoreTo,proven));
        }
        const target=Math.min(restoreTo,stableLimit);
        recovered=scale<target&&steady?recovered+1:0;
        const step=Math.min(.125,ceiling*.09);
        if(fastCap<Infinity&&++capAge>=120){fastCap=Infinity;}   // ~3 minutes later the scene may be lighter
        if(upFrom!==null){
            upAge++;
            upMiss=fast?0:upMiss+1;
            if(upMiss>=2){
                scale=upFrom;fastCap=upFrom;capAge=0;upFrom=null;upMiss=0;fast=0;
                clearWindow();return;
            }
            if(upAge>=4)upFrom=null;
        }
        if(slow>=2&&trialFrom!==null){
            // The last increment may have been smaller than a full step.
            // Roll back exactly, even when it triggered the emergency path.
            scale=stableLimit=trialFrom;trialFrom=null;
            overloaded=slow=0;
        }else if(overloaded>=2&&minimum<floor){
            scale=Math.max(minimum,scale-2*step);
            overloaded=slow=0;
        }else if(slow>=2){
            scale=Math.max(Math.min(scale,floor),scale-step);slow=0;
        }else if(fast>=3&&scale<Math.min(ceiling,fastCap)){
            stableLimit=Infinity;trialFrom=null;
            if(mode==='auto'){upFrom=scale;upAge=upMiss=0;}
            scale=Math.min(ceiling,fastCap,scale+step);fast=1;
        }else if(recovered>=4){
            // Do not penalise later unrelated slowdowns after a stable trial.
            if(scale>=floor){trialFrom=scale;trialAge=0;}
            scale=Math.min(scale<floor?floor:target,scale+step);recovered=0;
        }else if(trialFrom!==null&&!slow&&++trialAge>=2)trialFrom=null;
        remember();
        clearWindow();
    }
    return {configure,sample,reset,get ratio(){return scale;},get mode(){return mode;}};
}

// The main world and fishing share preferences, but sample their own frames.
// No window listeners here: a closed fishing scene must be collectible.
function sceneResolution(renderer,host,mobile,mode,memory=null){
    const limits=graphicsLimits(renderer);
    const quality=renderQuality(window.devicePixelRatio,mobile,limits,memory);
    let width=0,height=0,suspended=false;
    function apply(resized=false){
        if(!resized&&renderer.getPixelRatio()===quality.ratio)return false;
        renderer.setDrawingBufferSize(width,height,quality.ratio);
        return true;
    }
    function resize(value=mode){
        const w=host.clientWidth,h=host.clientHeight;
        if(!w||!h){
            suspended=true;
            // A menu may change the mode while its scene has no layout.
            mode=value;
            return false;
        }
        if(suspended){quality.reset();suspended=false;}
        const changed=w!==width||h!==height;
        width=w;height=h;
        mode=quality.configure(value,w,h,window.devicePixelRatio);
        return apply(changed);
    }
    resize();
    return {resize,reset:quality.reset,get mode(){return mode;},ultra:limits.enhanced,
        pace(dt){if(suspended)return false;quality.sample(dt);return apply();}};
}

// During the fishing zoom the world is still visible. Its resolution should
// ignore both the resource loading and the frames of the other scene.
function worldOverlay(){
    if(globalThis.FishingGame?.active||document.querySelector('#district-map[open], #school[open]'))return 'covered';
    return globalThis.FishingGame?.open_||globalThis.walkZones?.busy?'loading':null;
}

// The same mobile limits and preference as the main renderer. Select a variant
// on startup or explicit preference change, never on a distance transition.
function riverQuality(graphics,mobile){
    if(graphics.mode==='eco')return 0;
    if(graphics.mode==='ultra'||graphics.mode==='high')return 2;
    if(!graphics.enhanced)return 0;
    return mobile&&!graphics.fastMobile?1:2;
}
// Запомненная резкость основного мира (renderQuality memory). Рыбалка не пишет сюда.
function learnedResolution(key='riverside.graphics.learned.v1'){
    return {
        read(){try{return JSON.parse(localStorage.getItem(key)||'null');}catch{return null;}},
        write(v){try{localStorage.setItem(key,JSON.stringify(v));}catch{}}
    };
}

function attachRenderQuality(renderer,host,mobile){
    const select=document.getElementById('graphics-mode'),menu=document.getElementById('life-menu');
    const info=document.getElementById('graphics-size');
    const display=sceneResolution(renderer,host,mobile,savedGraphicsMode(),learnedResolution());
    const gl=renderer.getContext();
    function describe(){
        if(menu.open)info.textContent=gl.drawingBufferWidth+' × '+gl.drawingBufferHeight;
    }
    function resize(){
        display.resize();
        select.value=display.mode;
        describe();
    }
    select.querySelector('[value="ultra"]').disabled=!display.ultra;
    select.value=display.mode;
    select.closest('label').hidden=false;
    select.addEventListener('change',()=>{
        display.resize(select.value);
        select.value=display.mode;
        describe();
        try{localStorage.setItem(graphicsKey,display.mode);}catch{}
    });
    menu.addEventListener('toggle',describe);
    document.addEventListener('visibilitychange',display.reset);
    const fastMobile=mobile&&navigator.deviceMemory>=8&&navigator.hardwareConcurrency>=8;
    return {resize,enhanced:display.ultra,fastMobile,get mode(){return display.mode;},pace(dt,paused){
        if(paused||document.hidden){display.reset();return;}
        if(display.pace(dt))describe();
    }};
}

// The r160 shader normally reads bones with textureSize/texelFetch (GLSL ES 3).
// WebGL 1 with float vertex textures can read the same four columns at texel
// centres. Reserve the first four texels for width so different residents
// keep their own atlas dimensions, without adding a per-draw uniform.
function legacyBoneTextures(three){
    if(!three.ShaderChunk.skinning_pars_vertex.includes('texelFetch'))return;
    three.ShaderChunk.skinning_pars_vertex=`
#ifdef USE_SKINNING
    uniform mat4 bindMatrix;
    uniform mat4 bindMatrixInverse;
    uniform highp sampler2D boneTexture;
    mat4 getBoneMatrix(const in float i){
        float size=texture2D(boneTexture,vec2(0.)).x;
        float first=(i+1.)*4.;
        float x=mod(first,size);
        float y=floor(first/size)+0.5;
        return mat4(
            texture2D(boneTexture,vec2(x+0.5,y)/size),
            texture2D(boneTexture,vec2(x+1.5,y)/size),
            texture2D(boneTexture,vec2(x+2.5,y)/size),
            texture2D(boneTexture,vec2(x+3.5,y)/size)
        );
    }
#endif`;
    three.Skeleton.prototype.computeBoneTexture=function(){
        const count=this.bones.length;
        const width=4*Math.ceil(Math.sqrt(4*(count+1))/4);
        const pixels=new Float32Array(4*width*width);
        pixels[0]=width;
        const matrices=pixels.subarray(16,16+16*count);
        matrices.set(this.boneMatrices.subarray(0,matrices.length));
        this.boneMatrices=matrices;
        this.boneTexture=new three.DataTexture(pixels,width,width,three.RGBAFormat,three.FloatType);
        this.boneTexture.needsUpdate=true;
        return this;
    };
}

// Все сцены используют общий формат матриц скелета, включая редактор
// персонажа, где нет начальной настройки основного игрового рендера.
function enableLegacySkinning(three,renderer){
    if(!renderer.capabilities.isWebGL2)legacyBoneTextures(three);
}
