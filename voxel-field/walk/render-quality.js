'use strict';

// Scale the drawing buffer independently of the HUD. A pixel budget matters on
// tablets and rotated phone screens, where a fixed 2x can cost several MP/frame.
function renderQuality(deviceRatio,mobile){
    const dpr=Math.max(.5,Number(deviceRatio)||1);
    let mode='auto',scale=1,ceiling=1,floor=1;
    let seconds=0,frames=0,fast=0,slow=0,warmup=0;
    function reset(){seconds=frames=fast=slow=0;warmup=1.5;}
    function configure(value,width,height){
        mode=['eco','high'].includes(value)?value:'auto';
        const cap=mobile?{eco:420000,auto:930000,high:1650000}:{eco:1150000,auto:2600000,high:4400000};
        const limit=Math.sqrt(cap[mode]/Math.max(1,width*height));
        ceiling=Math.min(dpr,{eco:1,auto:1.5,high:2}[mode],limit);
        floor=Math.min(ceiling,mode==='eco'?.7:mode==='high'?ceiling:.9);
        scale=mode==='auto'&&mobile?Math.min(1.25,ceiling):ceiling;
        // Телефон с плотным экраном (iPhone, 3x): не растягивать картинку в 2–3 раза — было мыльно.
        if(mobile&&dpr>=2.5&&mode==='auto'&&Math.min(width,height)<560){
            ceiling=Math.min(dpr,2,Math.sqrt(1150000/Math.max(1,width*height)));
            floor=Math.min(ceiling*.85,1.25);
            scale=Math.min(ceiling,1.625);
        }
        reset();
        return mode;
    }
    function sample(dt){
        if(mode==='high'||!(dt>0))return;
        if(warmup>0){warmup-=dt;return;}
        seconds+=Math.min(dt,.15);frames++;
        if(seconds<1.5)return;
        const average=seconds/frames;
        // Isolated tile loads or a shader compilation should not blur the view.
        slow=average>1/25?slow+1:0;
        fast=average<1/37?fast+1:0;
        if(slow>=2){scale=Math.max(floor,scale-.125);slow=0;}
        else if(fast>=3){scale=Math.min(ceiling,scale+.125);fast=0;}
        frames=seconds=0;
    }
    return {configure,sample,reset,get ratio(){return scale;}};
}

function attachRenderQuality(renderer,host,mobile){
    const key='riverside.graphics.v1',select=document.getElementById('graphics-mode');
    const quality=renderQuality(window.devicePixelRatio,mobile);
    let mode='auto';
    try{mode=localStorage.getItem(key)||mode;}catch{}
    function apply(){
        if(renderer.getPixelRatio()!==quality.ratio)renderer.setPixelRatio(quality.ratio);
    }
    function resize(){
        mode=quality.configure(mode,host.clientWidth,host.clientHeight);
        select.value=mode;apply();
    }
    select.closest('label').hidden=false;
    select.addEventListener('change',()=>{
        mode=select.value;resize();
        try{localStorage.setItem(key,mode);}catch{}
    });
    document.addEventListener('visibilitychange',quality.reset);
    resize();
    return {resize,pace(dt,paused){
        if(paused||document.hidden){quality.reset();return;}
        quality.sample(dt);apply();
    }};
}
