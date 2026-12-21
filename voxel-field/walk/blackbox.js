'use strict';
// Подробный чёрный ящик (v50). Пишет игру посекундно и каждый медленный кадр целиком,
// плюс события (удары, разрушения, тряска, деревья, погода, загрузки, ошибки, потеря
// видеокарты) и раз в 30 секунд кладёт кусок в таблицу perf_log базы игры.
// Имён, ников и чата нет: только числа, названия файлов игры и координаты в мире игры.
// Подключается после diagnostics.js и оборачивает его begin/part/end.
(function(){
    const diag=globalThis.walkDiagnostics;
    if(!diag||globalThis.walkBlackbox)return;
    const permission='walk.perf.send.v1';
    const sharing=()=>{try{const c=localStorage.getItem(permission);return c==null||c==='yes';}catch{return false;}};
    const remote=()=>location.protocol==='https:'&&new URLSearchParams(location.search).get('online')!=='0';
    const r1=n=>Number.isFinite(n)?Math.round(n*10)/10:0;   // 0,1 мс
    const r0=n=>Number.isFinite(n)?Math.round(n):0;
    const clip=(s,n=40)=>String(s||'').replace(/[^\w\-.~:/ ]/g,'').slice(0,n);
    const t0=performance.now();
    const at=()=>r1(performance.now()-t0);
    const session=Array.from(crypto.getRandomValues(new Uint8Array(6)),b=>b.toString(16).padStart(2,'0')).join('');
    let seq=0,deviceSent=false;

    // --- кадр ---
    const parts=new Float64Array(9);let partMark=0,frameStart=0,previous=0;
    let renderer=null,calls=0,passes=0,tris=0,mode=0,quality='',paused=false;
    let x=0,z=0,lastX=NaN,lastZ=NaN,size='',flags=0;
    // --- секунда ---
    // flags: 1 дождь, 2 снег, 4 ночь, 8 мягкие тени, 16 в помещении города
    const SEC_FIELDS=['t','frames','avg','max','j34','j50','j100','callsAvg','callsMax','trisMax','passes','programs','textures','geometries','heapMB','x','z','mode','quality','flags'];
    let sec=null;const secs=[];
    const slow=[],events=[],loads=[],longFrames=[],dissect=[];
    let lastDissect=-1e9;

    function newSec(now){sec={start:now,frames:0,sum:0,max:0,j34:0,j50:0,j100:0,calls:0,callsMax:0,tris:0,passes:0};}
    function closeSec(){
        if(!sec||!sec.frames)return;
        const info=renderer?.info,mem=performance.memory;
        secs.push([r0((sec.start-t0)/1000),sec.frames,r1(sec.sum/sec.frames),r1(sec.max),sec.j34,sec.j50,sec.j100,
            r0(sec.calls/sec.frames),sec.callsMax,r0(sec.tris/1000),r1(sec.passes/sec.frames),
            r0(info?.programs?.length),r0(info?.memory.textures),r0(info?.memory.geometries),
            mem?r0(mem.usedJSHeapSize/1048576):0,r0(x),r0(z),mode,quality,flags]);
    }
    // Частые события (житель задевает куст каждый кадр) пишем не чаще раза в 2 с.
    // И не больше 20 таких в одном куске: место остаётся для ошибок и других важных событий
    // (раньше кусок забивался «задел куст» до предела 400).
    const often={'tree-walk':2000,'car-hit':300,'tractor-hit':300},lastOf={},OFTEN_MAX=20;
    let oftenCount={};
    function event(code,a=0,b=0,c){
        if(events.length>=400)return;
        const gapMs=often[code];
        if(gapMs){
            const now=performance.now();if(now-(lastOf[code]||-1e9)<gapMs)return;
            if((oftenCount[code]|0)>=OFTEN_MAX)return;
            lastOf[code]=now;oftenCount[code]=(oftenCount[code]|0)+1;
        }
        const e=[at(),clip(code,16),r1(a),r1(b)];if(c!==undefined)e.push(clip(c,60));
        events.push(e);
    }
    function wrapRenderer(view){
        if(view.__bb)return;view.__bb=true;
        const render=view.render;
        view.render=function(){
            const out=render.apply(this,arguments);
            passes++;calls+=this.info.render.calls;tris=Math.max(tris,this.info.render.triangles);
            return out;
        };
        const canvas=view.domElement;
        canvas.addEventListener('webglcontextlost',()=>event('gl-lost'));
        canvas.addEventListener('webglcontextrestored',()=>event('gl-back'));
        try{
            const gl=view.getContext(),ext=gl.getExtension('WEBGL_debug_renderer_info');
            device.gpu=clip(ext?gl.getParameter(ext.UNMASKED_RENDERER_WEBGL):gl.getParameter(gl.RENDERER),80);
            device.maxTex=gl.getParameter(gl.MAX_TEXTURE_SIZE);
        }catch{}
    }
    // Разбор одного медленного кадра: какие группы сцены дали команды видеокарте.
    function dissectNext(view){
        const draw=view.renderBufferDirect,counts=new Map();let n=0;
        view.renderBufferDirect=function(c,s,g,m,o){
            n++;let name='';for(let q=o;q&&q.parent;q=q.parent)if(q.name)name=q.name;
            const k=(name||'~'+(m?.type||o.type||'?').replace(/Mesh|Material/g,'')).slice(0,20);
            counts.set(k,(counts.get(k)||0)+1);return draw.apply(this,arguments);
        };
        const started=at();
        return ()=>{
            view.renderBufferDirect=draw;
            dissect.push([started,n,[...counts].sort((a,b)=>b[1]-a[1]).slice(0,8)]);
            if(dissect.length>20)dissect.shift();
        };
    }
    let finishDissect=null,wantDissect=false;

    const begin=diag.begin,part=diag.part,end=diag.end,loss=diag.loss,mark=diag.mark;
    diag.mark=function(i){event('boot',i);return mark?.apply(this,arguments);};
    diag.begin=function(now){
        if(finishDissect){try{finishDissect();}catch{}finishDissect=null;}
        if(previous&&!paused&&!document.hidden){
            const gap=now-previous;
            if(!sec||now-sec.start>=1000){closeSec();newSec(now);}
            sec.frames++;sec.sum+=gap;sec.max=Math.max(sec.max,gap);
            if(gap>=34)sec.j34++;if(gap>=50)sec.j50++;if(gap>=100)sec.j100++;
            sec.calls+=calls;sec.callsMax=Math.max(sec.callsMax,calls);sec.tris+=tris;sec.passes+=passes;
            if(gap>=50&&slow.length<300){
                const work=parts.reduce((a,b)=>a+b,0);
                slow.push([r1(previous-t0),r1(gap),...Array.from(parts,r1),r1(Math.max(0,gap-work)),calls,passes,r0(tris/1000),
                    r0(renderer?.info?.programs?.length),r0(renderer?.info?.memory.textures)]);
            }
            if(gap>=100&&now-lastDissect>3000)wantDissect=true;
        }
        if(wantDissect&&renderer){wantDissect=false;lastDissect=now;try{finishDissect=dissectNext(renderer);}catch{}}
        previous=now;calls=passes=tris=0;parts.fill(0);frameStart=partMark=performance.now();
        return begin.apply(this,arguments);
    };
    diag.part=function(i){const t=performance.now();if(i>=0&&i<9)parts[i]+=t-partMark;partMark=t;return part.apply(this,arguments);};
    diag.end=function(view,level,activity,isPaused){
        if(view&&view!==renderer){renderer=view;wrapRenderer(view);}
        if(level!==quality&&quality)event('quality',0,0,level);
        if(activity!==mode)event('mode',activity,mode);
        quality=level;mode=activity;paused=isPaused;
        const c=view?.domElement;
        if(c){const s=c.width+'x'+c.height;if(s!==size){event('canvas',c.width,c.height);size=s;}}
        return end.apply(this,arguments);
    };
    diag.loss=function(){event('gl-loss');return loss.apply(this,arguments);};

    // --- загрузки файлов, долгие задачи, долгие кадры со скриптами ---
    try{new PerformanceObserver(list=>{for(const e of list.getEntries()){
        if(loads.length>=400)break;
        const file=e.name.split('?')[0].split('/').slice(-2).join('/');
        if(!/\.(glb|gltf|bin|ktx2|jpe?g|png|webp|hdr|js|json|mp3|ogg|wav)$/i.test(file))continue;
        loads.push([r1(e.startTime-t0),clip(file,50),r1(e.duration),r0((e.transferSize||0)/1024),r0((e.decodedBodySize||0)/1024)]);
    }}).observe({type:'resource',buffered:true});}catch{}
    try{new PerformanceObserver(list=>{for(const e of list.getEntries()){
        if(e.duration<100||longFrames.length>=200)continue;
        const scripts=(e.scripts||[]).slice().sort((a,b)=>b.duration-a.duration).slice(0,4).map(s=>[
            clip((s.sourceURL||'').split('?')[0].split('/').pop(),30)+':'+clip(s.sourceFunctionName||s.invoker||'',30),r1(s.duration)]);
        longFrames.push([r1(e.startTime-t0),r1(e.duration),r1(e.blockingDuration||0),
            r1(e.renderStart?e.renderStart-e.startTime:0),r1(e.styleAndLayoutStart?e.styleAndLayoutStart-e.startTime:0),scripts]);
    }}).observe({type:'long-animation-frame',buffered:false});}catch{
        try{new PerformanceObserver(list=>{for(const e of list.getEntries())
            if(longFrames.length<200)longFrames.push([r1(e.startTime-t0),r1(e.duration),0,0,0,[]]);
        }).observe({type:'longtask',buffered:false});}catch{}
    }
    addEventListener('error',e=>event('error',e.lineno||0,e.colno||0,
        ((e.filename||e.target?.src||'').split('?')[0].split('/').pop()||'')+' '+(e.message||'')),true);
    addEventListener('unhandledrejection',e=>event('reject',0,0,e.reason?.message||''));
    // Пауза в фоне (iPhone сворачивает вкладку) — это не зависание: следующий кадр не считаем.
    document.addEventListener('visibilitychange',()=>{event(document.hidden?'hidden':'visible');previous=0;if(document.hidden)send(true);});
    addEventListener('pageshow',()=>{previous=0;});addEventListener('focus',()=>{previous=0;});
    addEventListener('resize',()=>event('resize',innerWidth,innerHeight));
    addEventListener('pagehide',()=>send(true));

    const device={v:50,ua:clip(navigator.userAgent.replace(/\(([^)]*)\)/,(m,g)=>'('+g.split(';').slice(0,3).join(';')+')'),120),
        cores:navigator.hardwareConcurrency||0,memGB:navigator.deviceMemory||0,touch:navigator.maxTouchPoints||0,
        dpr:r1(devicePixelRatio),screen:screen.width+'x'+screen.height,view:innerWidth+'x'+innerHeight};

    function chunk(){
        closeSec();sec=null;oftenCount={};
        const first=!deviceSent;deviceSent=true;
        const data={seq,up:r0((performance.now()-t0)/1000),
            secFields:first?SEC_FIELDS:undefined,device:first?device:undefined,
            sec:secs.splice(0),slow:slow.splice(0),events:events.splice(0),loads:loads.splice(0),
            longFrames:longFrames.splice(0),dissect:dissect.splice(0),};
        return data;
    }
    let lastSend=performance.now(),sending=false;
    async function send(final=false){
        if(!remote()||!sharing()||typeof NET_URL==='undefined'||typeof NET_KEY==='undefined'){chunk();return;}
        if(sending&&!final)return;
        const data=chunk();
        if(!data.sec.length&&!data.events.length&&!data.slow.length)return;
        let body=JSON.stringify({session,seq:seq++,data});
        if(body.length>60000){data.loads.length=Math.min(data.loads.length,40);data.slow.length=Math.min(data.slow.length,80);
            data.events.length=Math.min(data.events.length,120);body=JSON.stringify({session,seq:seq-1,data});}
        if(body.length>60000)return;
        sending=true;lastSend=performance.now();
        try{
            await fetch(NET_URL+'/rest/v1/perf_log',{method:'POST',keepalive:true,credentials:'omit',referrerPolicy:'no-referrer',
                headers:{'Content-Type':'application/json',apikey:NET_KEY,Authorization:'Bearer '+NET_KEY,Prefer:'return=minimal'},body});
        }catch{}finally{sending=false;}
    }
    setInterval(()=>{if(!document.hidden&&performance.now()-lastSend>=30000)send();},5000);

    globalThis.walkBlackbox={
        session,event,
        where(px,pz,f=0){
            if(f!==flags){event('flags',f,flags);flags=f;}
            if(Number.isFinite(lastX)&&Math.hypot(px-lastX,pz-lastZ)>25)event('jump',px,pz);
            x=px;z=pz;lastX=px;lastZ=pz;
        },
        // для проверки
        _chunk:chunk,
    };
})();
