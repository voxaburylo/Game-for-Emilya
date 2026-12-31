'use strict';
// «Ультра» на компьютере: мягкие тени в углах, под мебелью и у стен (как в Симс).
// Это готовая открытая библиотека N8AO (лицензия CC0/ISC, github.com/N8python/n8ao):
// она смотрит на глубину кадра и затемняет щели и стыки. Собрана вместе с
// EffectComposer/OutputPass из three.js r160 в vendor/hd-post.min.js.
// На планшете (17.12): та же библиотека в половинном разрешении и с меньшим
// числом выборок. Если кадры становятся долгими, тени выключаются сами до конца
// игры, а картинка остаётся чёткой. На телефонах не включается и не скачивается.
function createHdRender(THREE,renderer,scene,camera,{mobile,sun}){
    let lib=null,loading=null,composer=null,ao=null,glow=null,out=null,want=false,last=null;
    const tablet=mobile&&typeof screen!=='undefined'&&Math.min(screen.width,screen.height)>=600;
    // Сторож кадров для планшета: 3 с прогрева, потом 3 окна подряд по 1 с медленнее 30 кадров/с.
    let tooSlow=false,lastFrame=0,warm=0,windowTime=0,windowFrames=0,slowWindows=0;
    const size=new THREE.Vector2();let w=0,h=0;
    function load(){
        if(lib||loading)return loading;
        const script=src=>new Promise((resolve,reject)=>{
            const s=document.createElement('script');s.src=src;
            s.onload=resolve;s.onerror=reject;document.head.append(s);
        });
        // На компьютере ещё лёгкое свечение ярких мест (UnrealBloomPass из three.js r160, MIT).
        // Если файл свечения не скачался, мягкие тени всё равно работают.
        const bloom=tablet?null:script('vendor/hd-bloom.min.js?v=1').catch(()=>{});
        loading=script('vendor/hd-post.min.js?v=1').then(()=>bloom).then(()=>{lib=globalThis.HDPost;return lib;})
            .catch(()=>{want=false;});
        return loading;
    }
    // «Ультра» на компьютере может рисовать кадр крупнее экрана, до 4K (render-quality.js).
    // Мягкие тени и свечение тогда считаются в прежнем размере: вид тот же, а видеокарта
    // не делает вчетверо больше работы. Края и так ровные, поэтому и выборок меньше.
    let dense=false;
    function fit(){
        const over=tablet?1:renderer.getPixelRatio()/Math.max(.5,globalThis.devicePixelRatio||1);
        const next=over>1.4;
        if(next!==dense){
            dense=next;
            ao.configuration.halfRes=dense;
            ao.beautyRenderTarget.samples=dense?2:4;ao.beautyRenderTarget.dispose();
        }
        if(glow&&over>1)glow.setSize(Math.round(w/over),Math.round(h/over));
    }
    // N8AO рисует прозрачное (вода, стёкла, вывески) ещё дважды, чтобы тени из углов не
    // ложились поверх стекла. Библиотека для этого пять раз обходила всю сцену (9500 вещей)
    // и дважды рисовала её целиком вместе с тенями солнца: 9 мс из 18 на ПК с GTX 1080 Ti
    // (31.12). Здесь те же два слоя, но в сцене на это время только видимое прозрачное —
    // его список three.js уже составил в основном кадре.
    const lights=[];let lightScan=0;
    const seen=o=>{for(let p=o;p;p=p.parent)if(!p.visible)return false;return true;};
    function drawTransparent(r){
        if((lightScan++%120)===0){lights.length=0;scene.traverse(o=>{if(o.isLight)lights.push(o);});}
        const thin=new Set(),solid=new Set();
        api.onTransparent?.(r.renderLists.get(scene,0).transparent);
        for(const {object:o} of r.renderLists.get(scene,0).transparent){
            const m=o.material;
            // Плоский цвет без света одинаков с обеих сторон: второй проход three.js ничего не меняет.
            if(m?.isMeshBasicMaterial&&m.transparent)m.forceSinglePass=true;
            if(m?.transparent&&!o.userData.treatAsOpaque)(m.depthWrite?solid:thin).add(o);
        }
        // Число источников света входит в ключ программ: оно должно быть как в основном кадре.
        const lit=lights.filter(seen),saved={children:scene.children,background:scene.background,
            before:scene.onBeforeRender,after:scene.onAfterRender,matrix:scene.matrixWorldAutoUpdate,
            depth:r.autoClearDepth,shadow:r.shadowMap.autoUpdate,color:r.getClearColor(new THREE.Color()),alpha:r.getClearAlpha()};
        const nested=[];
        for(const o of [...thin,...solid,...lit]){
            nested.push([o,o.children,o.visible]);o.children=[];o.visible=true;
        }
        try{
            scene.background=null;scene.matrixWorldAutoUpdate=false;
            scene.onBeforeRender=scene.onAfterRender=()=>{};
            r.shadowMap.autoUpdate=false;r.autoClearDepth=false;r.setClearColor(0,0);
            const copy=ao.depthCopyPass.material.uniforms;
            copy.depthTexture.value=ao.beautyRenderTarget.depthTexture;copy.reverseDepthBuffer.value=false;
            for(const [target,layer] of [[ao.transparencyRenderTargetDWFalse,thin],[ao.transparencyRenderTargetDWTrue,solid]]){
                r.setRenderTarget(target);r.clear(true,true,true);ao.depthCopyPass.render(r);
                if(!layer.size)continue;
                scene.children=[...lit,...layer];r.render(scene,camera);
            }
        }finally{
            for(const [o,children,visible] of nested){o.children=children;o.visible=visible;}
            scene.children=saved.children;scene.background=saved.background;scene.matrixWorldAutoUpdate=saved.matrix;
            scene.onBeforeRender=saved.before;scene.onAfterRender=saved.after;
            r.shadowMap.autoUpdate=saved.shadow;r.autoClearDepth=saved.depth;r.setClearColor(saved.color,saved.alpha);
        }
    }
    function build(){
        renderer.getDrawingBufferSize(size);w=size.x;h=size.y;
        const target=new THREE.WebGLRenderTarget(w,h,{type:THREE.HalfFloatType});
        composer=new lib.EffectComposer(renderer,target);
        composer.setPixelRatio(1);composer.setSize(w,h);
        ao=new lib.N8AOPass(scene,camera,w,h);
        // Метры игры: тень от стыка пола и стены видна примерно на 1,5 м.
        Object.assign(ao.configuration,{aoRadius:1.6,distanceFalloff:1,intensity:5,aoSamples:16,denoiseSamples:8,denoiseRadius:10,gammaCorrection:false});
        // Планшет (19.12): облегчённые тени — половина разрешения, 4 выборки, простое
        // сглаживание и без отдельного прохода уточнения краёв. Примерно вчетверо дешевле.
        if(tablet)Object.assign(ao.configuration,{halfRes:true,depthAwareUpsampling:false,aoSamples:4,denoiseSamples:2,denoiseRadius:6,intensity:3.2});
        ao.configuration.transparencyAware=true;   // без поиска прозрачного по всей сцене каждый кадр
        ao.renderTransparency=drawTransparent;
        ao.beautyRenderTarget.samples=tablet?0:4;   // сглаживание краёв, как без эффекта
        composer.addPass(ao);
        // Свечение: только то, что ярче белого (облака у солнца, освещённые белые стены),
        // чуть-чуть, как в объективе камеры. Картинка не становится мутной.
        const Bloom=globalThis.HDBloom?.UnrealBloomPass;
        if(Bloom&&!tablet){glow=new Bloom(new THREE.Vector2(w,h),.22,.55,.92);composer.addPass(glow);}
        out=new lib.OutputPass();
        // Игра пользуется своей тональной кривой (sky-light.js: CustomToneMapping).
        out.material.fragmentShader=out.material.fragmentShader.replace(/#endif(\s*\/\/ color space)/,
            '#elif defined( CUSTOM_TONE_MAPPING )\n gl_FragColor.rgb = CustomToneMapping( gl_FragColor.rgb );\n#endif$1');
        const update=out.render.bind(out);
        out.render=function(r,...rest){
            const fresh=this._toneMapping!==r.toneMapping;update(r,...rest);
            if(fresh&&r.toneMapping===THREE.CustomToneMapping){this.material.defines.CUSTOM_TONE_MAPPING='';this.material.needsUpdate=true;update(r,...rest);}
        };
        composer.addPass(out);
        fit();
    }
    function watch(){
        const now=performance.now(),dt=lastFrame?(now-lastFrame)/1000:0;lastFrame=now;
        if(!dt||dt>.5||document.hidden)return false;
        if((warm+=dt)<3)return false;
        windowTime+=dt;windowFrames++;
        if(windowTime<1)return false;
        slowWindows=windowTime/windowFrames>1/30?slowWindows+1:0;
        windowTime=windowFrames=0;
        if(slowWindows>=3){tooSlow=true;want=false;globalThis.walkBlackbox?.event('ao-off',windowFrames);return true;}
        return false;
    }
    const api={
        // Включаем только на компьютере в режиме «Ультра».
        set(mode){
            if(mode===last)return;last=mode;
            want=(!mobile||tablet)&&!tooSlow&&mode==='ultra'&&renderer.capabilities.isWebGL2;
            lastFrame=0;warm=0;windowTime=windowFrames=slowWindows=0;
            if(want)load();
            // Тени от солнца вдвое подробнее (края мебели и листвы не «лесенкой»).
            const side=want&&!tablet?4096:2048;
            if(sun&&!sun.userData?.phoneShadow&&sun.shadow.mapSize.x!==side){sun.shadow.mapSize.set(side,side);sun.shadow.map?.dispose();sun.shadow.map=null;}
        },
        // Перед первым кадром, за экраном загрузки: собрать программы видеокарты
        // для мягких теней. Иначе планшет замирает на 4–7 с в начале игры.
        async warm(mode){
            this.set(mode);
            if(!want)return;
            await load();
            if(!want||!lib)return;
            try{if(!composer)build();composer.render();}catch{}
        },
        get active(){return want&&!!lib;},
        // Куда рисуется сцена при мягких тенях. Программы видеокарты для такого кадра
        // другие (без тональной кривой), их надо готовить заранее отдельно.
        get target(){return want&&lib&&ao?ao.beautyRenderTarget:null;},get tooSlow(){return tooSlow;},get pass(){return ao;},get glow(){return glow;},
        render(){
            if(tablet&&watch())return renderer.render(scene,camera);
            if(!composer)build();
            renderer.getDrawingBufferSize(size);
            if(size.x!==w||size.y!==h){w=size.x;h=size.y;composer.setSize(w,h);ao.setSize(w,h);fit();}
            composer.render();
        },
    };
    return api;
}
