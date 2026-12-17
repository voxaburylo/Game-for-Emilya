'use strict';
// «Ультра» на компьютере: мягкие тени в углах, под мебелью и у стен (как в Симс).
// Это готовая открытая библиотека N8AO (лицензия CC0/ISC, github.com/N8python/n8ao):
// она смотрит на глубину кадра и затемняет щели и стыки. Собрана вместе с
// EffectComposer/OutputPass из three.js r160 в vendor/hd-post.min.js.
// На телефонах и планшетах не включается и даже не скачивается.
function createHdRender(THREE,renderer,scene,camera,{mobile,sun}){
    let lib=null,loading=null,composer=null,ao=null,out=null,want=false,last=null;
    const size=new THREE.Vector2();let w=0,h=0;
    function load(){
        if(lib||loading)return loading;
        loading=new Promise((resolve,reject)=>{
            const s=document.createElement('script');s.src='vendor/hd-post.min.js?v=1';
            s.onload=()=>{lib=globalThis.HDPost;resolve(lib);};s.onerror=reject;document.head.append(s);
        }).catch(()=>{want=false;});
        return loading;
    }
    function build(){
        renderer.getDrawingBufferSize(size);w=size.x;h=size.y;
        const target=new THREE.WebGLRenderTarget(w,h,{type:THREE.HalfFloatType});
        composer=new lib.EffectComposer(renderer,target);
        composer.setPixelRatio(1);composer.setSize(w,h);
        ao=new lib.N8AOPass(scene,camera,w,h);
        // Метры игры: тень от стыка пола и стены видна примерно на 1,5 м.
        Object.assign(ao.configuration,{aoRadius:1.6,distanceFalloff:1,intensity:5,aoSamples:16,denoiseSamples:8,denoiseRadius:10,gammaCorrection:false});
        ao.beautyRenderTarget.samples=4;   // сглаживание краёв, как без эффекта
        composer.addPass(ao);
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
    }
    return {
        // Включаем только на компьютере в режиме «Ультра».
        set(mode){
            if(mode===last)return;last=mode;
            want=!mobile&&mode==='ultra'&&renderer.capabilities.isWebGL2;
            if(want)load();
            // Тени от солнца вдвое подробнее (края мебели и листвы не «лесенкой»).
            const side=want?4096:2048;
            if(sun&&sun.shadow.mapSize.x!==side){sun.shadow.mapSize.set(side,side);sun.shadow.map?.dispose();sun.shadow.map=null;}
        },
        get active(){return want&&!!lib;},get pass(){return ao;},
        render(){
            if(!composer)build();
            renderer.getDrawingBufferSize(size);
            if(size.x!==w||size.y!==h){w=size.x;h=size.y;composer.setSize(w,h);ao.setSize(w,h);}
            composer.render();
        },
    };
}
