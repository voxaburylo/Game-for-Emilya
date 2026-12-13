'use strict';

const graphicsKey='riverside.graphics.v1';
function graphicsMode(){
    const select=document.getElementById('graphics-mode');
    if(select&&!select.closest('label').hidden)return select.value;
    try{return localStorage.getItem(graphicsKey)||'auto';}catch{return 'auto';}
}

function limitedGraphicsDevice(){
    return navigator.deviceMemory<=3||navigator.hardwareConcurrency<=4;
}

function mobileViewport(){
    return Math.min(screen.width,screen.height)<760||/iPad|iPhone|iPod/.test(navigator.userAgent)||
        (navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
}

// Three r159 reads skeletons with texelFetch even in its WebGL 1 renderer.
// On older devices sample the centres of the same four texels instead. Use
// the real skeleton texture width, including for shared and shadow materials.
function enableLegacySkinning(THREE,renderer){
    if(renderer.capabilities.isWebGL2)return;
    const chunks=THREE.ShaderChunk;
    if(!chunks.skinning_pars_vertex.includes('BONE_MAP_WIDTH')){
        chunks.skinning_pars_vertex=`
            #if defined(USE_SKINNING) && defined(BONE_MAP_WIDTH) && __VERSION__ < 300
                uniform mat4 bindMatrix;
                uniform mat4 bindMatrixInverse;
                uniform highp sampler2D boneTexture;
                mat4 getBoneMatrix(const in float i){
                    float size=float(BONE_MAP_WIDTH);
                    float first=i*4.;
                    vec2 uv=(vec2(mod(first,size),floor(first/size))+.5)/size;
                    vec2 dx=vec2(1./size,0.);
                    return mat4(texture2D(boneTexture,uv),texture2D(boneTexture,uv+dx),
                        texture2D(boneTexture,uv+2.*dx),texture2D(boneTexture,uv+3.*dx));
                }
            #else
                ${chunks.skinning_pars_vertex}
            #endif
        `;
    }
    const render=renderer.renderBufferDirect;
    renderer.renderBufferDirect=function(camera,scene,geometry,material,object,group){
        if(object?.isSkinnedMesh){
            const skeleton=object.skeleton;
            if(!skeleton.boneTexture)skeleton.computeBoneTexture();
            const width=skeleton.boneTexture.image.width;
            if(material.defines?.BONE_MAP_WIDTH!==width){
                material.defines={...material.defines,BONE_MAP_WIDTH:width};
                material.needsUpdate=true;
            }
        }
        return render.call(this,camera,scene,geometry,material,object,group);
    };
}

// Scale the drawing buffer independently of the HUD. A pixel budget matters on
// tablets and rotated phone screens, where a fixed 2x can cost several MP/frame.
function renderQuality(deviceRatio,mobile,limited=false){
    const dpr=Math.max(.5,Number(deviceRatio)||1);
    let constrained=false,mode=null,scale=1,ceiling=1,floor=1;
    let seconds=0,frames=0,fast=0,slow=0,warmup=0,worst=0;
    function reset(){seconds=frames=fast=slow=worst=0;warmup=1.5;}
    function configure(value,width,height){
        const previous=mode;
        mode=['eco','high','ultra'].includes(value)?value:'auto';
        if(limited && mode==='ultra') mode='high';
        if(mode!==previous)constrained=false;
        if(mode==='ultra'){
            const longSide = Math.max(width, height) || 1;
            const shortSide = Math.min(width, height) || 1;
            ceiling = Math.min(dpr, 3840 / longSide, 2160 / shortSide);
            floor = ceiling;
            scale = ceiling;
            reset();
            return mode;
        }
        const cap=mobile?{eco:420000,auto:930000,high:1650000}:{eco:1150000,auto:2600000,high:4400000};
        const light=limited&&mode==='auto';
        const limit=Math.sqrt((light?Math.min(cap.auto,680000):cap[mode])/Math.max(1,width*height));
        ceiling=Math.min(dpr,light?1.25:{eco:1,auto:1.5,high:2}[mode],limit);
        floor=Math.min(ceiling,mode==='eco'?.7:mode==='high'?ceiling:light?.8:.9);
        // A rotating phone or a retracting URL bar can fire several resizes.
        // Keep the adaptation already earned, clamped to the new pixel budget.
        if(mode===previous)scale=Math.max(floor,Math.min(scale,ceiling));
        else scale=light?Math.min(1,ceiling):mode==='auto'&&mobile?Math.min(1.25,ceiling):ceiling;
        reset();
        return mode;
    }
    function sample(dt){
        if(mode==='high'||mode==='ultra'||!(dt>0))return;
        if(warmup>0){warmup-=dt;return;}
        const elapsed=Math.min(dt,.5);
        seconds+=elapsed;frames++;worst=Math.max(worst,elapsed);
        if(seconds<1.5)return;
        const average=seconds/frames;
        // Isolated tile loads or a shader compilation should not blur the view.
        // Reject one outlier per window only when deciding to downscale.
        // Upscaling still needs headroom including every loading stall.
        slow=(seconds-worst)/(frames-1)>1/25?slow+1:0;
        fast=average<1/37?fast+1:0;
        if(slow>=2){constrained=true;scale=Math.max(floor,scale-.125);slow=0;}
        else if(fast>=3){constrained=false;scale=Math.min(ceiling,scale+.125);fast=0;}
        frames=seconds=worst=0;
    }
    function economyReason(){
        if(mode==='eco')return 'manual';
        if(mode!=='auto')return null;
        return limited?'device':constrained?'load':null;
    }
    return {configure,sample,reset,get economy(){return !!economyReason();},
        get reason(){return economyReason();},get ratio(){return scale;}};
}

// Count world frames using real elapsed time, independent of the physics cap.
function createFrameStats(canvas,toggle,panel){
    let start=null,frames=0;
    function reset(){
        start=null;frames=0;
        if(!panel.hidden)panel.hidden=true;
    }
    toggle.addEventListener('change',reset);
    return {reset,sample(now){
        if(!toggle.checked)return;
        if(start===null){
            start=now;panel.textContent='Замер FPS…';panel.hidden=false;
            return;
        }
        frames++;
        const ms=now-start;
        if(ms<1000)return;
        const fps=frames*1000/ms;
        panel.textContent=fps.toFixed(fps<10?1:0)+' FPS · '+canvas.width+'×'+canvas.height;
        start=now;frames=0;
    }};
}

// One bounded histogram for the active session. Pauses break the frame pair,
// without discarding earlier measurements. No player data or error text.
function worldMeasurements(){
    const bins=new Uint32Array(60001);
    let last,count,total,long50,long100,worst;
    function reset(){
        last=null;count=total=long50=long100=worst=0;bins.fill(0);
    }
    reset();
    function frame(now){
        const ms=last===null?0:now-last;last=now;
        if(!(ms>0))return;
        count++;total+=ms;
        if(ms>50)long50++;
        if(ms>100)long100++;
        worst=Math.max(worst,ms);
        bins[Math.min(60000,Math.round(ms))]++;
    }
    function report(){
        let remaining=Math.ceil(count*.95),p95=0;
        while(remaining>bins[p95])remaining-=bins[p95++];
        const round=n=>Math.round(n*100)/100;
        return {intervals:count,activeMs:round(total),fps:total?round(count*1000/total):null,
            meanMs:count?round(total/count):null,p95Ms:count?p95:null,p95CapMs:60000,
            maxMs:count?round(worst):null,over50:long50,over100:long100};
    }
    return {frame,report,reset,pause(){last=null;}};
}

// End-to-end world intervals. Time between callbacks can include vsync,
// other tasks or waiting for the GPU. Draw is wall time, not GPU timing.
function worldProfile(){
    const labels={gap:'Между кадрами',motion:'Управление и движение',actors:'Город и персонажи',
        environment:'Окружение',stream:'Подгрузка мира',canopy:'Тени деревьев',grass:'Трава',
        camera:'Камера и эффекты',draw:'Отрисовка'};
    const keys=Object.keys(labels),parts={},sum={},peak={},slowest=[],resources=[];
    const round=n=>Math.round(n*100)/100;
    const values=fn=>Object.fromEntries(keys.map(k=>[k,round(fn(k))]));
    let last,stamp,count,elapsed,nextSample,peakTextures,peakGeometries;
    function reset(){
        last=null;count=elapsed=nextSample=peakTextures=peakGeometries=0;
        slowest.length=resources.length=0;
        for(const key of keys)sum[key]=peak[key]=0;
    }
    reset();
    function begin(now=performance.now()){
        stamp=now;parts.gap=last===null?0:now-last;
        for(const key of keys)if(key!=='gap')parts[key]=0;
    }
    function mark(key,now=performance.now()){
        parts[key]=now-stamp;stamp=now;
    }
    function finish(now,info){
        mark('draw',now);
        const ms=last===null?0:now-last;last=now;
        if(ms<=0)return;
        count++;elapsed+=ms;
        for(const key of keys){
            sum[key]+=parts[key];peak[key]=Math.max(peak[key],parts[key]);
        }
        const {textures,geometries}=info.memory;
        peakTextures=Math.max(peakTextures,textures);
        peakGeometries=Math.max(peakGeometries,geometries);
        if(elapsed>=nextSample){
            if(resources.length===60)resources.shift();
            resources.push({atMs:round(elapsed),textures,geometries});
            nextSample=elapsed+5000;
        }
        if(ms>50&&(slowest.length<10||ms>slowest[9].ms)){
            const {calls,triangles}=info.render;
            slowest.push({atMs:round(elapsed),ms:round(ms),partsMs:values(k=>parts[k]),calls,triangles,textures,geometries});
            slowest.sort((a,b)=>b.ms-a.ms);
            if(slowest.length>10)slowest.pop();
        }
    }
    function report(){
        const largest=count?keys.reduce((a,b)=>sum[b]>sum[a]?b:a):null;
        return {intervals:count,meanMs:values(k=>count?sum[k]/count:0),peakMs:values(k=>peak[k]),
            largest,largestLabel:labels[largest]??null,peakTextures,peakGeometries,
            slowest:slowest.slice(),resources:resources.slice()};
    }
    return {begin,mark,finish,reset,report,pause(){last=null;}};
}

function attachDiagnostics(renderer,select,quality){
    const panel=document.getElementById('world-diagnostics');
    if(!panel||new URLSearchParams(location.search).get('diag')!=='1')return null;
    const meter=worldMeasurements(),profile=worldProfile(),canvas=renderer.domElement;
    const summary=panel.querySelector('summary'),details=panel.querySelector('output');
    let errors=0,losses=0,lastPaint=-Infinity;
    const fishingEntries=[],qualityChanges=[],gl=renderer.getContext();
    const reasons={manual:'ручной режим',device:'ограничения устройства',load:'нагрузка'};
    function recordQuality(){
        const last=qualityChanges[qualityChanges.length-1];
        if(last&&last.mode===select.value&&last.reason===quality.reason&&
            last.width===gl.drawingBufferWidth&&last.height===gl.drawingBufferHeight)return;
        if(qualityChanges.length===30)qualityChanges.shift();
        qualityChanges.push({atMs:meter.report().activeMs,mode:select.value,reason:quality.reason,
            width:gl.drawingBufferWidth,height:gl.drawingBufferHeight,ratio:quality.ratio});
    }
    window.addEventListener('fishing-entry',({detail})=>{
        if(fishingEntries.length>=20)fishingEntries.shift();
        fishingEntries.push(detail);
    });
    const snapshot=()=>({
        fishingEntries:fishingEntries.slice(),
        economyReason:quality.reason,qualityChanges:qualityChanges.slice(),
        version:'20.0-rc3',mode:select.value,webgl:renderer.capabilities.isWebGL2?2:1,
        viewport:[innerWidth,innerHeight],dpr:devicePixelRatio,
        buffer:[gl.drawingBufferWidth,gl.drawingBufferHeight],...meter.report(),profile:profile.report(),
        lastFrame:{calls:renderer.info.render.calls,triangles:renderer.info.render.triangles,
            textures:renderer.info.memory.textures,geometries:renderer.info.memory.geometries},
        errors,contextLosses:losses
    });
    function paint(){
        const r=snapshot(),f=r.lastFrame;
        summary.textContent=r.fps===null?'Диагностика…':r.fps+' FPS · '+Math.round(r.activeMs/1000)+' с';
        details.textContent=[
            r.mode.toUpperCase()+' · '+r.buffer.join('×')+' · WebGL '+r.webgl,
            r.economyReason?'Экономия · '+reasons[r.economyReason]:'Полная детализация',
            'Средний кадр '+(r.meanMs??'—')+' мс · P95 '+(r.p95Ms??'—')+' мс',
            'Дольше 50 мс — '+r.over50+' · 100 мс — '+r.over100,
            r.profile.largest?'Больше всего времени · '+r.profile.largestLabel+' ('+r.profile.meanMs[r.profile.largest]+' мс)':'Идёт замер…',
            'Вызовы '+f.calls+' · Треугольники '+f.triangles,
            'Текстуры '+f.textures+' · Ошибки '+errors
        ].join('\n');
    }
    function reset(){
        fishingEntries.length=qualityChanges.length=0;
        meter.reset();profile.reset();errors=losses=0;lastPaint=-Infinity;
        recordQuality();paint();
    }
    function pause(){meter.pause();profile.pause();}
    function error(){errors++;paint();}
    window.addEventListener('error',error);
    window.addEventListener('unhandledrejection',error);
    canvas.addEventListener('webglcontextlost',()=>{losses++;pause();paint();});
    panel.querySelector('#diag-reset').onclick=reset;
    panel.querySelector('#diag-save').onclick=()=>{
        const link=document.createElement('a');
        link.href=URL.createObjectURL(new Blob([JSON.stringify(snapshot(),null,2)],{type:'application/json'}));
        link.download='riverside-20.0-rc3-'+Date.now()+'.json';
        document.body.append(link);link.click();link.remove();
        setTimeout(()=>URL.revokeObjectURL(link.href),30000);
    };
    panel.hidden=false;
    return {pause,reset,snapshot,begin:profile.begin,mark:profile.mark,frame(){
        if(document.hidden){pause();return;}
        const now=performance.now();
        meter.frame(now);profile.finish(now,renderer.info);recordQuality();
        if(now-lastPaint>=1000){lastPaint=now;paint();}
    }};
}

function attachRenderQuality(renderer,host,mobile){
    const toggle=document.getElementById('show-fps');
    if(toggle&&new URLSearchParams(location.search).get('fps')==='1')toggle.checked=true;
    const stats=toggle?createFrameStats(renderer.domElement,toggle,document.getElementById('frame-stats')):null;
    const select=document.getElementById('graphics-mode');
    const limited=limitedGraphicsDevice()||!renderer.capabilities.isWebGL2||renderer.capabilities.maxTextureSize<4096;
    const quality=renderQuality(window.devicePixelRatio,mobile,limited);
    const diagnostics=attachDiagnostics(renderer,select,quality);
    const ultra=select.querySelector('option[value="ultra"]');
    if(ultra)ultra.disabled=limited;
    let mode=graphicsMode(),lastFrame=null;
    function apply(){
        if(renderer.getPixelRatio()!==quality.ratio)renderer.setPixelRatio(quality.ratio);
    }
    function resize(){
        lastFrame=null;stats?.reset();diagnostics?.pause();
        mode=quality.configure(mode,host.clientWidth,host.clientHeight);
        select.value=mode;apply();
    }
    select.closest('label').hidden=false;
    select.addEventListener('change',()=>{
        mode=select.value;resize();diagnostics?.reset();
        try{localStorage.setItem(graphicsKey,mode);}catch{}
    });
    function resetTiming(){lastFrame=null;quality.reset();stats?.reset();diagnostics?.pause();}
    document.addEventListener('visibilitychange',resetTiming);
    resize();
    return {resize,diagnostics,get economy(){return quality.economy;},pace(dt,paused){
        if(paused||document.hidden){resetTiming();return;}
        // Physics clamps long frames to 150 ms. Use elapsed time for persistent
        // stalls, but require at least three samples per slowdown window.
        const now=performance.now();
        if(lastFrame!==null&&dt>=.15)dt=Math.min(.5,(now-lastFrame)/1000);
        lastFrame=now;
        quality.sample(dt);apply();stats?.sample(now);
    }};
}

// Three culls an InstancedMesh as one object. A forest, a street or a whole
// mountain of mushrooms can straddle the view even if no instance is visible.
// Only opt in batches with matrix-only transforms and no per-instance colours.
function createWorldRenderer(THREE,renderer,scene,camera,sun){
    const view=new THREE.Frustum(),projection=new THREE.Matrix4(),matrix=new THREE.Matrix4();
    const records=new WeakMap(),active=[],box=new THREE.Box3();
    let shadows=null,far=Infinity;
    function prepare(mesh){
        if(!mesh.isInstancedMesh||!mesh.count||mesh.userData.viewMargin===undefined||mesh.instanceColor)return;
        const g=mesh.geometry,attr=mesh.instanceMatrix;
        if(!g.boundingSphere)g.computeBoundingSphere();
        mesh.updateWorldMatrix(true,false);
        let row=records.get(mesh);
        if(!row||row.source!==attr.array||row.geometry!==g){
            row={mesh,source:attr.array,geometry:g,packed:new Float32Array(attr.array.length),
                world:new THREE.Matrix4(),bounds:new THREE.Box3(),spheres:[],ids:new Int32Array(attr.count)};
            records.set(mesh,row);
        }
        const refresh=row.version!==attr.version||row.total!==mesh.count||row.margin!==mesh.userData.viewMargin||!row.world.equals(mesh.matrixWorld);
        if(refresh){
            row.world.copy(mesh.matrixWorld);
            row.total=mesh.count;
            mesh.computeBoundingSphere();
            row.margin=mesh.userData.viewMargin;
            row.bounds.makeEmpty();
            for(let i=0;i<mesh.count;i++){
                mesh.getMatrixAt(i,matrix);
                const s=row.spheres[i]??=new THREE.Sphere();
                s.copy(g.boundingSphere).applyMatrix4(matrix.premultiply(row.world));
                if(s.radius>0){
                    s.radius+=row.margin; // wind and contact deformation
                    row.bounds.union(s.getBoundingBox(box));
                }
            }
        }
        // Only reject the entire batch when it misses both passes. The bounds
        // enclose the inflated spheres, including wind on the edge of a tile.
        const coarse=mesh.count>=8&&!row.bounds.isEmpty();
        const inView=!coarse||view.intersectsBox(row.bounds);
        const inShadow=mesh.castShadow&&shadows&&(!coarse||shadows.intersectsBox(row.bounds));
        let n=0,changed=refresh;
        const e=camera.matrixWorldInverse.elements;
        const count=inView||inShadow?mesh.count:0;
        for(let i=0;i<count;i++){
            const s=row.spheres[i],p=s.center;
            if(!s.radius)continue; // felled or collected
            const depth=-(e[2]*p.x+e[6]*p.y+e[10]*p.z+e[14]);
            if((!inView||depth>far+s.radius||!view.intersectsSphere(s))&&
                !(inShadow&&shadows.intersectsSphere(s)))continue;
            if(n>=row.drawn||row.ids[n]!==i||refresh){
                row.ids[n]=i;
                for(let k=0;k<16;k++)row.packed[n*16+k]=row.source[i*16+k];
                changed=true;
            }
            n++;
        }
        // The instance count controls the draw. An unchanged shorter prefix
        // needs no upload. Keep a pending upload until Three consumes it.
        if(changed&&n){
            attr.clearUpdateRanges();
            attr.addUpdateRange(0,n*attr.itemSize);
            attr.needsUpdate=true;
        }
        row.version=attr.version;row.drawn=n;
        row.culled=mesh.frustumCulled;
        active.push(row);
        mesh.frustumCulled=false;mesh.visible=n>0;
        attr.array=row.packed;mesh.count=n;
    }
    return function drawWorld(){
        camera.updateMatrixWorld();
        view.setFromProjectionMatrix(projection.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
        far=scene.fog?.far??Infinity;
        if(renderer.shadowMap.enabled&&sun.castShadow){
            sun.updateWorldMatrix(true,false);sun.target.updateWorldMatrix(true,false);
            sun.shadow.updateMatrices(sun);
            shadows=sun.shadow.getFrustum();
        }else shadows=null;
        try{
            scene.traverseVisible(prepare);
            renderer.render(scene,camera);
        }finally{
            // Picking, cutting trees and plant regrowth use permanent instance IDs.
            for(const row of active){
                const mesh=row.mesh;
                mesh.instanceMatrix.array=row.source;mesh.count=row.total;
                mesh.frustumCulled=row.culled;mesh.visible=true;
            }
            active.length=0;
        }
    };
}
