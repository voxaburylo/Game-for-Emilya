'use strict';
// Программы видеокарты с прошлого запуска (31.12.2026).
// Чёрный ящик планшета: из 13 с входа 5,5 с видеокарта собирала ~150 программ одним куском,
// и всё это время игра стояла. До этого 3–4 с, пока процессор строит мир, видеокарта отдыхала.
// Здесь игра запоминает тексты программ удачного запуска, а в следующий раз отдаёт их
// видеокарте сразу, как открылась страница: программы собираются, пока читаются файлы и строится мир. Когда
// three.js просит программу с точно таким же текстом, он получает готовую (правка в
// three.min.js рядом с createProgram). Не совпала хоть буква — собирается обычная, как раньше,
// поэтому картинка всегда та же. После обновления игры запас начинается заново.
// Только Android: на айфоне программы собираются быстро и иначе, на ПК — параллельно.
// localStorage 'program-bank' = 'off' выключает.
const ProgramBank=globalThis.ProgramBank=(()=>{
    const DB='riverside-programs',STORE='last',LIMIT=400;
    let gl=null,recording=false,taken=[],asked=new Set(),ready=new Map(),stats={offered:0,hits:0,total:0};
    const off=()=>{try{return localStorage.getItem('program-bank')==='off';}catch{return true;}};
    // Какая сейчас версия игры: сама страница, в ней версии всех файлов. После обновления старые
    // тексты только заняли бы видеокарту. Берём ту же копию, которую браузер только что открыл.
    async function version(){
        const text=await (await fetch(location.href.split('#')[0],{cache:'force-cache'})).text();
        let h=2166136261;for(let i=0;i<text.length;i++)h=Math.imul(h^text.charCodeAt(i),16777619);
        return text.length+'-'+(h>>>0).toString(36);
    }
    function open(){
        return new Promise((ok,no)=>{
            const r=indexedDB.open(DB,1);
            r.onupgradeneeded=()=>r.result.createObjectStore(STORE);
            r.onsuccess=()=>ok(r.result);r.onerror=r.onblocked=()=>no(r.error||Error('blocked'));
        });
    }
    async function store(mode,act){
        const db=await open();
        try{
            return await new Promise((ok,no)=>{
                const tx=db.transaction(STORE,mode),r=act(tx.objectStore(STORE));
                tx.oncomplete=()=>ok(r.result);tx.onerror=tx.onabort=()=>no(tx.error);
            });
        }finally{db.close();}
    }
    // Тексты программ почти одинаковые (по 60 КБ каждый): храним разные строки по одному разу.
    function pack(list){
        const lines=[],at=new Map();
        const code=text=>Uint16Array.from(text.split('\n'),l=>{
            let i=at.get(l);if(i===undefined){i=lines.length;at.set(l,i);lines.push(l);}return i;
        });
        const programs=list.map(p=>({vs:code(p.vs),fs:code(p.fs),first:p.first}));
        return lines.length>65535?null:{lines,programs};
    }
    function unpack({lines,programs}){
        const text=ids=>{const out=new Array(ids.length);for(let i=0;i<out.length;i++)out[i]=lines[ids[i]];return out.join('\n');};
        return programs.map(p=>({vs:text(p.vs),fs:text(p.fs),first:p.first}));
    }
    const key=(vs,fs,first)=>first+'\n'+vs+'\n'+fs;
    let game='',card='',early=null;
    const cardOf=c=>{const e=c.getExtension('WEBGL_debug_renderer_info');return String(c.getParameter(e?e.UNMASKED_RENDERER_WEBGL:c.RENDERER));};
    function shader(type,text){const s=gl.createShader(type);gl.shaderSource(s,text);gl.compileShader(s);return s;}
    // Файлы игры ещё читаются, а видеокарта уже работает: холст создаём здесь, walk.js возьмёт его себе.
    async function begin(){
        if(off()||typeof indexedDB==='undefined'||!/Android/.test(navigator.userAgent)||location.hash==='#map')return;
        const [saved,now]=await Promise.all([store('readonly',s=>s.get('programs')).catch(()=>null),version()]);
        game=now;
        // Пока читали, игра уже сделала свой холст: догонять поздно.
        if(!saved||saved.game!==game||gl)return;
        const canvas=document.createElement('canvas');canvas.style.display='block';
        const context=canvas.getContext('webgl2',attributes());
        if(!context||cardOf(context)!==saved.card)return;
        early={canvas,context};gl=context;recording=true;
        const list=unpack(saved);
        // Понемногу: между порциями страница читает остальные файлы игры.
        for(let i=0;i<list.length&&recording;i++){
            const p=list[i],k=key(p.vs,p.fs,p.first);
            if(asked.has(k))continue;               // игра успела собрать сама
            const vs=shader(gl.VERTEX_SHADER,p.vs),fs=shader(gl.FRAGMENT_SHADER,p.fs),program=gl.createProgram();
            gl.attachShader(program,vs);gl.attachShader(program,fs);
            if(p.first)gl.bindAttribLocation(program,0,p.first);
            gl.linkProgram(program);
            ready.set(k,{program,vs,fs});stats.offered++;
            if(i%12===11){gl.flush();await new Promise(r=>setTimeout(r,0));}
        }
        gl.flush();
    }
    // Те же настройки холста, что three.js просит в walk.js для планшета.
    function attributes(){
        let eco=false;try{eco=localStorage.getItem('riverside.graphics.v1')==='eco';}catch{}
        return {alpha:true,depth:true,stencil:true,antialias:false,premultipliedAlpha:true,preserveDrawingBuffer:false,
            powerPreference:eco?'low-power':'default',failIfMajorPerformanceCaveat:false};
    }
    // Холст, на котором уже идёт сборка (или ничего: тогда игра делает свой).
    function context(){return early&&!early.context.isContextLost()?early:{};}
    // Игра создала рисовальщика: с этого места запоминаем, какие программы ей нужны.
    function attach(own){
        if(off()||!/Android/.test(navigator.userAgent))return false;
        if(own!==gl){ready=new Map();stats.offered=0;}
        gl=own;recording=true;card=cardOf(own);
        return true;
    }
    // Вызывает three.js: готовая программа или null — тогда он соберёт свою.
    function take(context,vs,fs,first){
        if(!recording||context!==gl)return null;
        stats.total++;
        if(taken.length<LIMIT)taken.push({vs,fs,first});
        const k=key(vs,fs,first),made=ready.get(k);
        asked.add(k);
        if(!made)return null;
        ready.delete(k);stats.hits++;
        return made;
    }
    // Вход закончен: лишнее отдать, а набор этого запуска запомнить на следующий раз.
    function finish(){
        if(!recording)return stats;
        recording=false;
        const extra=ready.size,list=taken;
        for(const p of ready.values()){gl.deleteShader(p.vs);gl.deleteShader(p.fs);gl.deleteProgram(p.program);}
        ready=new Map();taken=[];asked=new Set();
        if(game&&!off()&&typeof indexedDB!=='undefined'&&(extra||stats.hits!==stats.total))setTimeout(()=>{
            const seen=new Set(),unique=list.filter(p=>{const k=key(p.vs,p.fs,p.first);return !seen.has(k)&&seen.add(k);});
            const data=pack(unique);
            if(data)store('readwrite',s=>s.put({game,card,...data},'programs')).catch(()=>{});
        },20000);
        return {...stats,extra};
    }
    if(typeof document!=='undefined')begin().catch(()=>{});
    return {context,attach,take,finish,pack,unpack,stats:()=>({...stats})};
})();
if(typeof module!=='undefined')module.exports=ProgramBank;
