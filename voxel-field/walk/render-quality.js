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
    return function(){
        clearTimeout(timer);
        const w=host.clientWidth,h=host.clientHeight;
        const settle=w===width&&dpr===window.devicePixelRatio&&
            (w<h)===(width<height)&&Math.abs(h-height)<height*.2;
        width=w;height=h;dpr=window.devicePixelRatio;
        if(!w||!h)return;
        if(settle)timer=setTimeout(resize,120);
        else resize();
    };
}

function graphicsLimits(renderer){
    const gl=renderer.getContext();
    const maxSide=Math.min(renderer.capabilities.maxTextureSize,
        gl.getParameter(gl.MAX_RENDERBUFFER_SIZE),...gl.getParameter(gl.MAX_VIEWPORT_DIMS));
    // No deviceMemory on Safari. Missing hints alone are not evidence of a slow GPU.
    const enhanced=renderer.capabilities.isWebGL2&&maxSide>=4096&&
        !(navigator.deviceMemory<=3)&&!(navigator.hardwareConcurrency<=2);
    return {maxSide,enhanced};
}

// All ratios refer to 3D pixels per CSS pixel. Actual canvas dimensions are
// bounded by both axes of the GPU, panel density and a total pixel budget.
function renderQuality(deviceRatio,mobile,{maxSide=Infinity,enhanced=false}={}){
    let mode,scale=1,ceiling=1,floor=1,previousDpr,previousPixels,portrait;
    let seconds,frames,fast,slow,overloaded,recovered,warmup,worst,minimum;
    let restoreTo,trialFrom,stableLimit;
    function clearWindow(){seconds=frames=worst=0;}
    function reset(){clearWindow();fast=slow=overloaded=recovered=0;warmup=1.5;trialFrom=null;stableLimit=Infinity;}
    function configure(value,width,height,pixelRatio=deviceRatio){
        const dpr=Math.max(.5,Number(pixelRatio)||1);
        const oldMode=mode;
        const belowFloor=scale<floor;
        mode=['eco','high','ultra'].includes(value)?value:'auto';
        if(mode==='ultra'&&!enhanced)mode='high';
        const pixels=Math.max(1,width*height);
        const long=Math.max(1,width,height),short=Math.max(1,Math.min(width,height));
        const native=Math.min(dpr,maxSide/long,3840/long,2160/short);
        const budget=n=>Math.min(native,Math.sqrt(n/pixels));
        const phone=mobile&&short<560;
        const dense=phone&&dpr>=2.5;
        const high=enhanced&&dense?Math.min(budget(2600000),1080/short):
            Math.min(budget(mobile?1650000:4400000),2);
        let initial;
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
        }
        // On older 2x phones the safety floor can be below one physical
        // pixel per CSS pixel. A 30 Hz cap should not lock us there forever.
        restoreTo=mode==='auto'&&!enhanced&&phone&&dpr>=2?Math.max(floor,Math.min(initial,1.25)):floor;
        // Only sustained severe slowdown can cross the normal sharpness floor.
        minimum=mode==='auto'&&enhanced?Math.min(floor,dense?1.25:.9,budget(mobile?930000:2600000)):floor;
        if(mode!==oldMode||previousDpr!==dpr){
            scale=initial;reset();
        }else{
            // Retain learned quality through browser toolbar changes and rotation.
            // A large jump to fullscreen must not multiply the old pixel workload.
            if(pixels>previousPixels*1.25)scale*=Math.sqrt(previousPixels/pixels);
            scale=Math.min(ceiling,Math.max(belowFloor?minimum:floor,scale));
            if(portrait!==(height>width)||pixels>previousPixels*1.25||pixels<previousPixels*.8)reset();
        }
        previousPixels=pixels;previousDpr=dpr;portrait=height>width;
        return mode;
    }
    function sample(dt){
        if(mode==='high'||!Number.isFinite(dt)||dt<=0)return;
        if(warmup>0){warmup-=dt;return;}
        const elapsed=Math.min(dt,.5);
        seconds+=elapsed;frames++;worst=Math.max(worst,elapsed);
        if(seconds<1.5)return;
        // Drop one hitch when detecting overload. Include it when checking
        // headroom. A steady 30 Hz display should not oscillate between scales.
        const ultra=mode==='ultra';
        const typical=(seconds-worst)/(frames-1);
        slow=typical>1/(ultra?32:26)?slow+1:0;
        overloaded=typical>1/18?overloaded+1:0;
        fast=seconds/frames<1/(ultra?50:40)?fast+1:0;
        // Battery-saving modes can cap the display at 30 Hz. Restore the
        // normal sharpness cautiously, one step per six stable seconds.
        // One streaming hitch must not restart recovery every few seconds.
        // Keep a limit on total elapsed time too, including the worst frame.
        const target=Math.min(restoreTo,stableLimit);
        recovered=scale<target&&typical<1/29&&seconds/frames<1/28?recovered+1:0;
        const step=Math.min(.125,ceiling*.09);
        if(overloaded>=2&&minimum<floor){
            scale=Math.max(minimum,scale-2*step);
            overloaded=slow=0;
        }else if(slow>=2){
            // A failed probe must not cause repeated resizes. Stay at the
            // last stable scale until real headroom returns or a reset.
            if(trialFrom!==null){stableLimit=trialFrom;trialFrom=null;}
            scale=Math.max(Math.min(scale,floor),scale-step);slow=0;
        }else if(fast>=3){
            stableLimit=Infinity;trialFrom=null;
            scale=Math.min(ceiling,scale+step);fast=1;
        }else if(recovered>=4){
            if(target>floor)trialFrom=scale;
            scale=Math.min(target,scale+step);recovered=0;
        }
        clearWindow();
    }
    return {configure,sample,reset,get ratio(){return scale;},get mode(){return mode;}};
}

// The main world and fishing share preferences, but sample their own frames.
// No window listeners here: a closed fishing scene must be collectible.
function sceneResolution(renderer,host,mobile,mode){
    const limits=graphicsLimits(renderer);
    const quality=renderQuality(window.devicePixelRatio,mobile,limits);
    let width=0,height=0;
    function apply(resized=false){
        if(!resized&&renderer.getPixelRatio()===quality.ratio)return false;
        renderer.setDrawingBufferSize(width,height,quality.ratio);
        return true;
    }
    function resize(value=mode){
        const w=Math.max(1,host.clientWidth),h=Math.max(1,host.clientHeight);
        const changed=w!==width||h!==height;
        width=w;height=h;
        mode=quality.configure(value,w,h,window.devicePixelRatio);
        return apply(changed);
    }
    resize();
    return {resize,reset:quality.reset,get mode(){return mode;},ultra:limits.enhanced,
        pace(dt){quality.sample(dt);return apply();}};
}

// During the fishing zoom the world is still visible. Its resolution should
// ignore both the resource loading and the frames of the other scene.
function worldOverlay(){
    if(globalThis.FishingGame?.active||document.querySelector('#district-map[open], #school[open]'))return 'covered';
    return globalThis.FishingGame?.open_?'loading':null;
}

function attachRenderQuality(renderer,host,mobile){
    const select=document.getElementById('graphics-mode'),menu=document.getElementById('life-menu');
    const info=document.getElementById('graphics-size');
    const display=sceneResolution(renderer,host,mobile,savedGraphicsMode());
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
    return {resize,get mode(){return display.mode;},pace(dt,paused){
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
