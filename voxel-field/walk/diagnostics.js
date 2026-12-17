'use strict';
// One sample measures the previous frame's CPU work and the gap to the next rAF.
// "wait" includes scheduling, other tasks and GPU stalls. It is not GPU time.
(function(){
    const phases=['simulation','vehicle','city','animation','terrain','grass','camera','people','render','wait'];
    const names=['Мир и физика','Техника','Город','Персонаж и действия','Загрузка мира','Свет и трава','Камера и сцена','Горожане','Отрисовка','Между кадрами'];
    const modes=['Обычная игра','Строительство','Транспорт','Рыбалка','В помещении'];
    const causes=['Кадры','Потеря WebGL','Ошибка скрипта','Ошибка задачи','Загрузка ресурса'];
    const scripts=['unknown','walk','city','earth','tractor','furniture','roof','town','city-venues','render-quality','three.min','diagnostics'];
    const storage='walk.perf.v1',permission='walk.perf.send.v1';
    const get=k=>{try{return localStorage.getItem(k);}catch{return null;}};
    const put=(k,v)=>{try{localStorage.setItem(k,v);return true;}catch{return false;}};
    const num=n=>Number.isFinite(n)?Math.max(0,Math.min(99999999,Math.round(n))):0;
    let disabledHere=false;
    function sharing(){
        if(disabledHere)return false;
        try{
            const choice=localStorage.getItem(permission);
            return choice==null||choice==='yes';
        }catch{return false;}
    }
    const history=[],times=new Float64Array(10),hist=new Uint32Array(501);
    let count=0,elapsed=0,slow=0,worst=0,peak=null,start=0,mark=0,previous=0,valid=false;
    let mode=0,quality='auto',renderer=null,lastSent=-Infinity,lastError=-Infinity,lastWrite=-Infinity;
    let pending=false,dirty=false,reportStatus='';
    try{
        const saved=JSON.parse(get(storage));
        if(Array.isArray(saved))history.push(...saved.filter(s=>s&&Array.isArray(s.ms)&&s.ms.length===10&&s.ms.every(Number.isFinite)).slice(-16));
    }catch{}
    const reset=()=>{hist.fill(0);count=elapsed=slow=worst=0;peak=null;};
    function snapshot(gap){
        const info=renderer?.info;
        return {gap:num(gap),ms:Array.from(times,num),mode,quality,
            calls:num(info?.render.calls),triangles:num(info?.render.triangles),
            textures:num(info?.memory.textures),geometry:num(info?.memory.geometries),
            pixels:num(renderer?.domElement.width*renderer?.domElement.height/10000)};
    }
    function record(event,line=0,script=0){
        const now=performance.now();
        if(event>1&&now-lastError<5000)return;
        if(event)lastError=now;
        let n=0,p95=0;
        for(;p95<500;p95++)if((n+=hist[p95])>=count*.95)break;
        const item={v:42,event,script,line:num(line),fps:num(count*1000/elapsed),p95,slow,count,
            touch:Number(navigator.maxTouchPoints>0),cores:[2,4,8,16].find(x=>navigator.hardwareConcurrency<=x)||0,
            ...(event?snapshot(0):peak)};
        history.push(item);
        // Retain older stalls when a minute of smooth play follows them.
        if(history.length>16){
            const ordinary=history.findIndex(s=>!s.event&&s.gap<200);
            history.splice(ordinary>=0&&ordinary<5?ordinary:0,1);
        }
        dirty=true;
        if(event||(item.gap>=200&&now-lastWrite>=5000)||now-lastWrite>30000)schedule();
        // Never send prior sessions. One small report at most every two minutes.
        if((event||slow||p95>=50||now>60000)&&now-lastSent>=120000&&sharing()&&
            location.protocol==='https:'&&new URLSearchParams(location.search).get('online')!=='0'){
            lastSent=now;
            if(typeof fetch!=='function')return;
            fetch('/api/performance',{method:'POST',headers:{'Content-Type':'application/json'},
                credentials:'omit',referrerPolicy:'no-referrer',redirect:'error',body:JSON.stringify(item)})
                .then(r=>{reportStatus=r.ok?'Сводка отправлена':'Сервер не принял сводку';})
                .catch(()=>{reportStatus='Нет связи с сервером';});
        }
    }
    function flush(){
        pending=false;
        if(!dirty)return;
        lastWrite=performance.now();dirty=false;
        if(!put(storage,JSON.stringify(history)))reportStatus='История доступна до закрытия игры';
    }
    function schedule(){
        if(pending)return;
        pending=true;
        if(window.requestIdleCallback)window.requestIdleCallback(flush,{timeout:2000});
        else setTimeout(flush,100);
    }
    const api={
        begin(now){
            if(valid&&!document.hidden&&now>previous){
                const gap=now-previous;
                count++;elapsed+=gap;hist[Math.min(500,Math.round(gap))]++;
                if(gap>=100)slow++;
                if(gap>worst){
                    worst=gap;times[9]=Math.max(0,gap-(mark-start));peak=snapshot(gap);
                }
                if(elapsed>=5000||gap>=500){record(0);reset();}
            }
            valid=false;previous=now;start=mark=performance.now();
        },
        part(index){const t=performance.now();times[index]=t-mark;mark=t;},
        end(view,level,activity,paused){
            renderer=view;quality=level;mode=activity;valid=!paused&&!document.hidden;
        },
        loss(){record(1);}
    };
    window.walkDiagnostics=api;
    document.addEventListener('visibilitychange',()=>{valid=false;reset();if(document.hidden)flush();});
    window.addEventListener('pagehide',()=>{valid=false;flush();});
    window.addEventListener('error',e=>{
        const name=(e.filename||e.target?.src||'').split('?')[0].split('/').pop().replace(/\.js$/,'');
        record(e.target===window?2:4,e.lineno,Math.max(0,scripts.indexOf(name)));
    },true);
    window.addEventListener('unhandledrejection',()=>record(3));

    const byId=id=>document.getElementById(id);
    const dialog=byId('perf-dialog'),consent=byId('perf-share');
    function display(){
        consent.checked=sharing();
        const host=byId('perf-list');
        host.replaceChildren();
        const list=history.slice().reverse();
        if(!list.length)host.textContent='Первые данные появятся через 5 секунд игры.';
        for(const s of list){
            const el=document.createElement('p');
            const dominant=s.ms.indexOf(Math.max(...s.ms));
            el.textContent=s.event?causes[s.event]+(scripts[s.script]?' · '+scripts[s.script]:'')+(s.line?' · строка '+s.line:''):
                modes[s.mode]+' · '+(s.fps||'<1')+' FPS · p95 '+(s.p95===500?"500+":s.p95)+' мс · пауз ≥100 мс: '+s.slow+
                '\nХудший кадр '+s.gap+' мс · '+names[dominant]+' '+s.ms[dominant]+' мс'+
                '\n'+s.quality+' · отрисовок '+s.calls+' · треугольников '+s.triangles;
            host.append(el);
        }
        byId('perf-status').textContent=reportStatus;
    }
    byId('perf-open').onclick=()=>{display();dialog.showModal();};
    byId('perf-close').onclick=()=>dialog.close();
    byId('perf-refresh').onclick=display;
    consent.onchange=()=>{
        const ok=put(permission,consent.checked?'yes':'no');
        disabledHere=!ok&&!consent.checked;
        reportStatus=ok?(consent.checked?'Отправка включена':'Отправка выключена'):'Не удалось сохранить выбор';
        display();
    };
    byId('perf-delete').onclick=()=>{
        history.length=0;reset();dirty=false;
        reportStatus=put(storage,'[]')?'История очищена':'Не удалось очистить хранилище';
        display();
    };
    byId('perf-export').onclick=()=>{
        const a=document.createElement('a');
        a.href=URL.createObjectURL(new Blob([JSON.stringify({phases,modes,causes,scripts,history},null,2)],{type:'application/json'}));
        a.download='walk-performance.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),10000);
    };
})();
