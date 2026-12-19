'use strict';
// Тень солнца без лишней работы.
// Раньше видеокарта каждый кадр заново рисовала в карту тени ВСЁ, что рядом с жителем:
// дома, деревья, заборы, мебель. Теперь неподвижное рисуется один раз и хранится
// в запасной карте, а каждый кадр копируется обратно (одна быстрая копия) и поверх
// дорисовываются только живые вещи: житель, звери, машины, птицы.
// Что живое, понятно само: вещь, которая сдвинулась, повернулась, поменяла форму,
// появилась или пропала, на 1,5 с становится «живой». Если неподвижная вещь
// изменилась, запас перерисовывается. Худший случай — как раньше, каждый кадр.
// Нужен WebGL2 (blitFramebuffer). Без него — старое поведение.
function createSunShadowCache(THREE,renderer,scene,sun,{still=1500,stillFrames=45,now=()=>performance.now()}={}){
    const off={frame(){},dirty(){},active:false,stats:{}};
    if(!renderer.capabilities?.isWebGL2||!sun?.shadow)return off;
    const gl=renderer.getContext(),props=renderer.properties,shadow=sun.shadow;
    shadow.autoUpdate=false;
    const stats={rebuilds:0,frames:0,live:0,still:0};
    const root=new THREE.Object3D();
    const live=[],hide=[],resting=[],cached=new Set();
    const lightPos=new THREE.Vector3(),targetPos=new THREE.Vector3(),lastPos=new THREE.Vector3(NaN),lastTarget=new THREE.Vector3();
    let pending=false,dirty=true,store=null,storeFor=null,fresh=false,frameNo=0,camera=null,time=0,frustum=null;

    // Вещь всегда живая: кости, морфы, свой материал тени (машущие крылья птиц).
    const alwaysLive=o=>o.isSkinnedMesh||o.customDepthMaterial||o.userData.liveShadow||
        (o.morphTargetInfluences&&o.morphTargetInfluences.length);
    function changed(o,s){
        const e=o.matrixWorld.elements,m=s.m,g=o.geometry,p=g?.attributes?.position;
        let moved=s.g!==g||s.pv!==(p?p.version:-1)||s.iv!==(o.instanceMatrix?o.instanceMatrix.version:-1)||
            s.c!==(o.count??-1)||s.ds!==(g?.drawRange.start??0)||s.dc!==(g?.drawRange.count??0)||s.mat!==o.material;
        if(moved&&globalThis.__sunWhy)s.why='attr';
        for(let i=0;i<16;i++)if(m[i]!==e[i]){if(!moved&&globalThis.__sunWhy)s.why='matrix'+i+':'+m[i]+'>'+e[i];moved=true;m[i]=e[i];}
        if(moved){s.g=g;s.pv=p?p.version:-1;s.iv=o.instanceMatrix?o.instanceMatrix.version:-1;s.c=o.count??-1;
            s.ds=g?.drawRange.start??0;s.dc=g?.drawRange.count??0;s.mat=o.material;}
        return moved;
    }
    function inView(o){return !frustum||!o.frustumCulled||frustum.intersectsObject(o);}
    // Тот же обход, что у three.js для карты тени: невидимое — вместе с детьми мимо.
    function visit(o,underLive){
        if(o.visible===false)return;
        let isLive=underLive;
        if((o.isMesh||o.isLine||o.isPoints)&&o.castShadow&&o.layers.test(camera.layers)){
            let s=o.__sunShade;
            if(!s){s=o.__sunShade={m:new Float64Array(16).fill(NaN),last:-Infinity,lastFrame:-Infinity,inStore:false,seen:0};}
            if(changed(o,s)){s.last=time;s.lastFrame=frameNo;}
            s.seen=frameNo;
            if(underLive||alwaysLive(o)||time-s.last<still||frameNo-s.lastFrame<stillFrames){
                isLive=true;hide.push(o);
                if(!underLive)live.push(o);
                if(s.inStore)dirty=true;           // в запасе осталась старая тень этой вещи
            }else{
                resting.push(o);
                if(!s.inStore&&inView(o))dirty=true; // новая неподвижная вещь рядом
            }
        }
        const c=o.children;
        for(let i=0;i<c.length;i++)visit(c[i],isLive);
    }
    function framebuffer(rt){return props.get(rt).__webglFramebuffer;}
    function blit(from,to){
        const w=to.width,h=to.height;
        gl.bindFramebuffer(gl.READ_FRAMEBUFFER,framebuffer(from));
        gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER,framebuffer(to));
        gl.blitFramebuffer(0,0,w,h,0,0,w,h,gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT,gl.NEAREST);
    }
    // Вместо очистки карты тени: взять из запаса неподвижное.
    const clear=renderer.clear;
    function fromStore(){
        const map=shadow.map;
        if(!store||storeFor!==map){
            store?.dispose();
            store=new THREE.WebGLRenderTarget(map.width,map.height,{minFilter:map.texture.minFilter,magFilter:map.texture.magFilter});
            store.texture.generateMipmaps=false;
            renderer.setRenderTarget(store);renderer.setRenderTarget(map);
            storeFor=map;
        }
        if(fresh)blit(map,store);else blit(store,map);
        gl.bindFramebuffer(gl.FRAMEBUFFER,framebuffer(map));
        fresh=false;
    }
    function update(cam,draw){
        camera=cam;time=now();frameNo++;
        live.length=hide.length=resting.length=0;
        sun.getWorldPosition(lightPos);sun.target.getWorldPosition(targetPos);
        if(!lightPos.equals(lastPos)||!targetPos.equals(lastTarget)){dirty=true;lastPos.copy(lightPos);lastTarget.copy(targetPos);}
        if(!shadow.map||shadow.map!==storeFor)dirty=true;
        visit(scene,false);
        for(const o of cached)if(o.__sunShade.seen!==frameNo){dirty=true;break;}
        const lights=[sun];
        if(dirty){
            // 1) неподвижное — в карту тени, обычным способом
            for(const o of hide)o.castShadow=false;
            shadow.needsUpdate=true;
            try{draw(lights,scene,cam);}
            finally{for(const o of hide)o.castShadow=true;}
            frustum=shadow.getFrustum();
            for(const o of cached)o.__sunShade.inStore=false;
            cached.clear();
            for(const o of resting)if(inView(o)){o.__sunShade.inStore=true;cached.add(o);}
            dirty=false;fresh=true;stats.rebuilds++;
        }
        // 2) запас → карта тени, поверх живое
        root.children=live;
        shadow.needsUpdate=true;
        renderer.clear=fromStore;
        try{draw(lights,root,cam);}
        finally{renderer.clear=clear;root.children=[];}
        stats.frames++;stats.live=live.length;stats.still=cached.size;
    }
    // Один раз за кадр игры: three.js сам зовёт shadowMap.render внутри renderer.render,
    // когда положения уже пересчитаны и всё готово к отрисовке. Туда и встаём.
    const draw=renderer.shadowMap.render.bind(renderer.shadowMap);
    renderer.shadowMap.render=function(lights,s,cam){
        if(pending&&s===scene&&sun.castShadow&&lights.includes(sun)){
            pending=false;
            update(cam,draw);
        }
        return draw(lights,s,cam);
    };
    return {active:true,stats,get live(){return live.slice();},get frameNo(){return frameNo;},
        frame(){pending=true;},
        dirty(){dirty=true;},
    };
}
globalThis.createSunShadowCache=createSunShadowCache;
