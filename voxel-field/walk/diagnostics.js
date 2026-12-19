'use strict';
// One sample measures the previous frame's CPU work and the gap to the next rAF.
// "wait" includes scheduling, other tasks and GPU stalls. It is not GPU time.
(function(){
    const phases=['simulation','vehicle','city','animation','terrain','grass','camera','people','render','wait'];
    const names=['Мир и физика','Техника','Город','Персонаж и действия','Загрузка мира','Свет и трава','Камера и сцена','Горожане','Отрисовка','Между кадрами'];
    const modes=['Обычная игра','Строительство','Транспорт','Рыбалка','В помещении','Кар’єр · лопата','Кар’єр · JCB','Доставка'];
    const causes=['Кадры','Потеря WebGL','Ошибка скрипта','Ошибка задачи','Загрузка ресурса'];
    const scripts=['unknown','walk','city','earth','tractor','furniture','roof','town','city-venues','render-quality','three.min','diagnostics','quarry-yard','quarry-route'];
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
    const marks=[0,0];
    // v44: каждый рывок ≥50 мс отдельно (секунда игры, длительность, чем занята игра,
    // новые программы/картинки), мелкие рывки 34–99 мс и долгие задачи вне кадра
    // (загрузка, подготовка в фоне). Всё копится до отправки отчёта.
    const hitches=[];let gameStart=0,jank=0,longTasks=0,longMs=0;
    // v45: после кадра ≥250 мс следующий кадр «просвечивается»: сколько раз рисовалась
    // сцена и какие группы (город, природа, жители…) дали больше всего команд видеокарте.
    // [секунда игры, проходов render, всего команд, [[группа, команд]×до 5]], до 3 штук.
    const heavy=[];let probe=0,probeEnd=null;
    const label=(o,m)=>{
        let name='';for(let q=o;q&&q.parent;q=q.parent)if(q.name)name=q.name;
        return (name||'~'+(m?.type||o.type||'?').replace(/Mesh|Material/g,'')).replace(/[^\w\-.~]/g,'').slice(0,20)||'?';
    };
    function sample(view){
        const draw=view.renderBufferDirect,render=view.render,counts=new Map();let calls=0,passes=0;
        view.renderBufferDirect=function(c,s,g,m,o){calls++;const k=label(o,m);counts.set(k,(counts.get(k)||0)+1);return draw.apply(this,arguments);};
        view.render=function(){passes++;return render.apply(this,arguments);};
        const at=num((performance.now()-gameStart)/1000);
        probeEnd=()=>{
            view.renderBufferDirect=draw;view.render=render;probeEnd=null;
            const top=[...counts].sort((a,b)=>b[1]-a[1]).slice(0,5).map(([k,v])=>[k,num(v)]);
            heavy.push([at,num(passes),num(calls),top]);
        };
    }
    // Загрузка по шагам (мс): участок → персонаж → мягкие тени → программы и картинки →
    // пробный кадр → первый кадр игры → второй кадр (первое замирание). Шлётся один раз.
    const boot=new Array(8).fill(-1);let bootSent=false;
    const bootReport=()=>{
        if(bootSent||boot[7]<0)return [];
        bootSent=true;
        const out=[];for(let i=1;i<8;i++)out.push(boot[i]>=0&&boot[i-1]>=0?num(boot[i]-boot[i-1]):0);
        return out;
    };
    try{
        new PerformanceObserver(list=>{for(const e of list.getEntries()){longTasks++;longMs+=e.duration;}})
            .observe({type:'longtask',buffered:false});
    }catch{}
    function hitch(now,gap){
        const w=Math.max(0,gap-(mark-start));let top=9,best=w;
        for(let i=0;i<9;i++)if(times[i]>best){best=times[i];top=i;}
        const info=renderer?.info;
        hitches.push([num((now-gameStart)/1000),num(gap),top,
            num((info?.programs?.length||0)-marks[0]),num((info?.memory.textures||0)-marks[1])]);
        if(gap>=250&&!probe&&heavy.length<3)probe=1;
        if(hitches.length>24){
            let k=0;for(let i=1;i<hitches.length;i++)if(hitches[i][1]<hitches[k][1])k=i;
            hitches.splice(k,1);
        }
    }
    let mode=0,quality='auto',renderer=null,lastSent=-Infinity,lastError=-Infinity,lastWrite=-Infinity;
    let pending=false,dirty=false,reportStatus='';
    let queued=null,inFlight=false,retryAt=0,backoff=15000,generation=0;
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
            pixels:num(renderer?.domElement.width*renderer?.domElement.height/10000),
            // Сколько программ видеокарты и картинок появилось за этот кадр: так видно,
            // что вызвало рывок — сборка программ или загрузка картинок.
            programs:num(info?.programs?.length),built:num((info?.programs?.length||0)-marks[0]),loaded:num((info?.memory.textures||0)-marks[1])};
    }
    function record(event,line=0,script=0){
        const now=performance.now();
        if(event>1&&now-lastError<5000)return;
        if(event)lastError=now;
        let n=0,p95=0;
        for(;p95<500;p95++)if((n+=hist[p95])>=count*.95)break;
        const item={v:43,event,script,line:num(line),fps:num(count*1000/elapsed),p95,slow,count,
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
        offer(item,now);
    }
    const remote=()=>location.protocol==='https:'&&new URLSearchParams(location.search).get('online')!=='0';
    // One current-session candidate. Never enqueue history loaded from storage.
    function prefer(item){
        if(!queued||item.event&&!queued.event||!queued.event&&item.gap>queued.gap){
            // Уже собранный список рывков не теряем при замене кандидата.
            const kept=queued?.hitches;queued=kept&&!item.hitches?{...item,hitches:kept}:item;
        }
    }
    function discard(){
        queued=null;retryAt=0;backoff=15000;generation++;
    }
    function offer(item,now){
        if(!remote()||!sharing()){discard();return;}
        prefer(item);
        if(inFlight||now<retryAt||now-lastSent<60000||document.hidden)return;
        const report={...queued,v:45,heavy:heavy.splice(0),up:num((now-gameStart)/1000),jank:num(jank),lt:num(longTasks),ltms:num(longMs),
            hitches:queued.hitches||hitches.splice(0),boot:queued.boot||bootReport()};
        if(!gameStart)report.up=0;
        jank=longTasks=longMs=0;
        queued=null;
        post(report,generation);
    }
    async function post(report,version){
        inFlight=true;
        status('Надсилаємо звіт…');
        try{
            const response=await fetch('/api/performance',{method:'POST',headers:{'Content-Type':'application/json'},
                credentials:'omit',referrerPolicy:'no-referrer',redirect:'error',keepalive:true,
                signal:globalThis.AbortSignal?.timeout?.(12000),body:JSON.stringify(report)});
            if(version!==generation)return;
            const receipt=response.headers?.get?.('X-Walk-Report');
            if(response.status!==204||!/^[a-f0-9]{8}$/.test(receipt))throw Error();
            lastSent=performance.now();backoff=15000;
            status('Сервер прийняв звіт № '+receipt+' · '+new Date().toLocaleTimeString('uk-UA'));
        }catch{
            if(version!==generation||!sharing())return;
            prefer(report);
            retryAt=performance.now()+backoff;
            backoff=Math.min(120000,backoff*2);
            status('Немає підтвердження. Повторимо автоматично під час гри.');
        }finally{inFlight=false;}
    }
    function flush(){
        pending=false;
        if(!dirty)return;
        lastWrite=performance.now();dirty=false;
        put(storage,JSON.stringify(history));
    }
    function schedule(){
        if(pending)return;
        pending=true;
        if(window.requestIdleCallback)window.requestIdleCallback(flush,{timeout:2000});
        else setTimeout(flush,100);
    }
    const api={
        mark(i){if(i>=0&&i<6&&boot[i]<0)boot[i]=performance.now();},
        begin(now){
            if(boot[5]>=0&&boot[6]<0)boot[6]=performance.now();
            else if(boot[6]>=0&&boot[7]<0)boot[7]=performance.now();
            if(valid&&!document.hidden&&now>previous){
                const gap=now-previous;
                if(!gameStart)gameStart=previous;
                count++;elapsed+=gap;hist[Math.min(500,Math.round(gap))]++;
                if(gap>=100)slow++;
                if(gap>=34&&gap<100)jank++;
                if(gap>=50)hitch(now,gap);
                if(gap>worst){
                    worst=gap;times[9]=Math.max(0,gap-(mark-start));peak=snapshot(gap);
                }
                if(elapsed>=5000||gap>=500){record(0);reset();}
            }
            if(probeEnd){try{probeEnd();}catch{}probe=0;}
            else if(probe===1&&renderer){probe=2;try{sample(renderer);}catch{probe=0;}}
            if(renderer){marks[0]=renderer.info.programs?.length||0;marks[1]=renderer.info.memory.textures||0;}
            times.fill(0);valid=false;previous=now;start=mark=performance.now();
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
    const dialog=byId('perf-dialog');
    dialog.innerHTML=`
        <header><h2 id="perf-title">Діагностика гри</h2><button type="button" id="perf-close" aria-label="Закрити">×</button></header>
        <label><input id="perf-share" type="checkbox">Автоматичне надсилання</label>
        <output id="perf-status" role="status"></output>
        <p>Гра надсилає на сервер технічні дані про кадри, затримки, помилки й події гри (удари, завантаження файлів) разом із місцем у світі гри, без імен і чату. Сервер бачить IP під час з’єднання.</p>
        <footer><button id="perf-refresh">Оновити</button><button id="perf-export">Зберегти JSON</button><button id="perf-delete">Очистити</button></footer>
        <div id="perf-list"></div>`;
    const consent=byId('perf-share');
    function status(message=reportStatus){
        reportStatus=message;
        consent.checked=sharing();
        byId('perf-auto').textContent=!consent.checked?'Вимкнено':!remote()?'Локально':'Авто увімкнено';
        byId('perf-status').textContent=!consent.checked?'Надсилання вимкнено.':
            !remote()?'Локальний режим. Звіти залишаються на пристрої.':
            message||'Збираємо дані. Перший звіт надішлемо після 5 секунд гри.';
    }
    status();
    window.addEventListener('storage',e=>{
        if(e.key===permission||e.key===null){disabledHere=false;discard();status('');}
    });
    function display(){
        status();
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
                '\n'+s.quality+' · отрисовок '+s.calls+' · треугольников '+s.triangles+(s.built!==undefined?' · новых программ '+s.built+' · новых картинок '+s.loaded:'')+
                (s.hitches?.length?'\nРывки (секунда, мс): '+s.hitches.map(h=>h[0]+'с '+h[1]).join(', '):'');
            host.append(el);
        }
    }
    byId('perf-open').onclick=()=>{display();dialog.showModal();dialog.scrollTop=0;};
    byId('perf-close').onclick=()=>dialog.close();
    byId('perf-refresh').onclick=display;
    consent.onchange=()=>{
        const ok=put(permission,consent.checked?'yes':'no');
        disabledHere=!ok&&!consent.checked;
        discard();reportStatus=ok?'':'Не вдалося зберегти налаштування.';
        display();
    };
    byId('perf-delete').onclick=()=>{
        history.length=0;reset();dirty=false;
        discard();reportStatus=put(storage,'[]')?'Локальну історію очищено.':'Не вдалося очистити історію.';
        display();
    };
    byId('perf-export').onclick=()=>{
        const a=document.createElement('a');
        a.href=URL.createObjectURL(new Blob([JSON.stringify({phases,modes,causes,scripts,history},null,2)],{type:'application/json'}));
        a.download='walk-performance.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),10000);
    };
})();
