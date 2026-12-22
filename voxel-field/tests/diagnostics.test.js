'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const code=fs.readFileSync(__dirname+'/../walk/diagnostics.js','utf8');
// Отчёты уходят только после согласия (Google Play, детская игра): в тестах отправки оно дано заранее.
function run(consent='yes'){
    const nodes={},listeners={},data=new Map(consent?[['walk.perf.send.v1',consent]]:[]),sent=[];
    let t=0;
    const addEventListener=(type,fn)=>listeners[type]=fn;
    const document={getElementById:k=>nodes[k]??={replaceChildren(){},append(){}},createElement:()=>({}),addEventListener};
    const ctx={window:{addEventListener},document,performance:{now:()=>t},navigator:{maxTouchPoints:5,hardwareConcurrency:7},
        location:{protocol:'https:',search:'?password=private'},URLSearchParams,
        localStorage:{getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v)},setTimeout:f=>f(),
        fetch:async(url,opts)=>{sent.push({url,opts});return {ok:true};}};
    vm.runInNewContext(code,ctx);
    const perf=ctx.window.walkDiagnostics;
    function frame(dt,work=1){
        t+=dt;perf.begin(t);
        for(let i=0;i<9;i++){t+=i===4?work:1;perf.part(i);}
        perf.end(null,'high',1,false);t-=work+8;
    }
    const read=()=>{listeners.pagehide();return JSON.parse(data.get('walk.perf.v1')||'[]');};
    return {frame,read,nodes,sent,ctx,listeners,data,perf};
}
test('Долгий кадр связан с предыдущей загрузкой мира. С согласием отчёт уходит',()=>{
    const {frame,read,sent}=run();
    frame(16,550);frame(600);
    const [s]=read();
    assert.equal(s.ms[4],550);assert.equal(s.ms[9],42);assert.equal(s.slow,1);assert.equal(s.gap,600);
    assert.equal(sent.length,1);
});
test('Фоновая пауза, ограничение истории и удаление',()=>{
    const {frame,read,nodes,listeners,ctx}=run();
    frame(16);ctx.document.hidden=true;listeners.visibilitychange();ctx.document.hidden=false;listeners.visibilitychange();
    frame(10000);assert.equal(read().length,0);
    for(let i=0;i<25;i++)frame(700);
    assert.equal(read().length,16);
    nodes['perf-delete'].onclick();assert.equal(read().length,0);
});
test('Настройка отправки. Без текста, адресов, cookies и повтора старых записей',()=>{
    const {frame,sent,ctx,listeners,perf,data}=run();
    data.set('walk.perf.send.v1','no');frame(10);frame(600);assert.equal(sent.length,0);
    data.set('walk.perf.send.v1','yes');
    listeners.error({target:ctx.window,filename:'https://private/earth.js?token=abc',message:'private',lineno:119});
    frame(700);
    assert.equal(sent.length,1);
    const {opts}=sent[0];assert.equal(opts.credentials,'omit');assert.equal(opts.referrerPolicy,'no-referrer');
    assert.doesNotMatch(opts.body,/private|token|abc/);assert.equal(JSON.parse(opts.body).script,3);
    ctx.location.search='?online=0';frame(130000);perf.loss();assert.equal(sent.length,1);
    ctx.location.search='';data.set('walk.perf.send.v1','no');frame(130000);assert.equal(sent.length,1);
});
test('Сервер принимает только техническую схему того же сайта',()=>{
    const {frame,read}=run();frame(1);frame(600);
    const [s]=read(),handler=require('../api/performance');
    const headers={host:'game.test',origin:'https://game.test','content-type':'application/json'};
    const send=(body,h=headers)=>handler({method:'POST',headers:h,body},{setHeader(){},status:n=>({end:()=>n})});
    assert.equal(send(s),204);
    assert.equal(send({...s,user:'name'}),400);
    assert.equal(send({...s,quality:'arbitrary message'}),400);
    assert.equal(send({...s,ms:[null]}),400);
    assert.equal(send(s,{...headers,origin:'https://other.test'}),403);
});
test('Новый профиль ничего не отправляет, пока отправку не включили; отключение действует после перезапуска',()=>{
    const {ctx,frame,nodes,data,sent}=run(null);
    nodes['perf-dialog'].showModal=()=>{};
    frame(16,550);frame(600);
    assert.equal(sent.length,0);
    nodes['perf-open'].onclick();
    assert.equal(nodes['perf-share'].checked,false);
    nodes['perf-share'].checked=true;
    nodes['perf-share'].onchange();
    assert.equal(data.get('walk.perf.send.v1'),'yes');
    nodes['perf-share'].checked=false;
    nodes['perf-share'].onchange();
    assert.equal(data.get('walk.perf.send.v1'),'no');
    vm.runInNewContext(code,ctx);
    nodes['perf-open'].onclick();
    assert.equal(nodes['perf-share'].checked,false);
    ctx.window.walkDiagnostics.loss();
    frame(16);frame(800);
    assert.equal(sent.length,0);
});
const settle=()=>new Promise(resolve=>setImmediate(resolve));
test('Автоматическая отправка первого окна без открытия меню, подтверждение и худшая пауза за минуту',async()=>{
    const {frame,nodes,ctx,sent}=run();
    ctx.fetch=async(url,opts)=>{sent.push(opts);return {ok:true,status:204,headers:{get:()=> '1234abcd'}};};
    for(let i=0;i<320;i++)frame(16);
    assert.equal(sent.length,1);
    assert.equal(sent[0].keepalive,true);
    await settle();
    assert.match(nodes['perf-status'].textContent,/прийняв.*1234abcd/);
    frame(900);frame(600);
    for(let i=0;i<3200;i++)frame(16);
    assert.equal(sent.length,1);
    for(let i=0;i<600;i++)frame(16);
    assert.equal(sent.length,2);
    assert.equal(JSON.parse(sent[1].body).gap,900);
});
test('Сбой сети повторяется с задержкой, отключение отменяет повторы',async()=>{
    const {frame,ctx,nodes}=run(),attempts=[];
    ctx.fetch=async(url,opts)=>{attempts.push(JSON.parse(opts.body));throw Error('offline');};
    frame(10);frame(850);await settle();
    assert.match(nodes['perf-status'].textContent,/повтор/i);
    for(let i=0;i<10;i++)frame(600);
    assert.equal(attempts.length,1);
    for(let i=0;i<20;i++)frame(600);
    await settle();assert.equal(attempts.length,2);
    assert.equal(attempts[1].gap,850);
    nodes['perf-share'].checked=false;nodes['perf-share'].onchange();
    frame(130000);assert.equal(attempts.length,2);
});
test('Карьер и доставка пишут собственные режимы, пропущенные этапы не наследуют прошлый кадр',()=>{
    for(const mode of [5,6,7]){
        const {perf,frame,read,ctx}=run();
        ctx.location.search='?online=0';
        frame(10,70);perf.begin(100);perf.end(null,'fixed',mode,false);perf.begin(800);
        const [s]=read();assert.equal(s.mode,mode);assert.equal(s.ms[4],0);
        const handler=require('../api/performance');
        const headers={host:'game.test',origin:'https://game.test','content-type':'application/json'};
        const send=body=>handler({method:'POST',headers,body},{setHeader(){},status:n=>({end:()=>n})});
        assert.equal(send(s),204);assert.equal(send({...s,mode:8}),400);
    }
});

test('v43: худший кадр помнит, сколько программ и картинок появилось, сервер это принимает',()=>{
    const {frame,read,perf}=run();
    const renderer={info:{programs:new Array(10),memory:{textures:50,geometries:3},render:{calls:5,triangles:9}},domElement:{width:100,height:100}};
    frame(16);perf.end(renderer,'auto',0,false);
    // кадр, во время которого собрались 3 программы и добавились 7 картинок
    frame(16);perf.end(renderer,'auto',0,false);
    renderer.info.programs.length=13;renderer.info.memory.textures=57;
    frame(700);
    const s=read().at(-1);
    assert.equal(s.v,43);assert.equal(s.programs,13);assert.equal(s.built,3);assert.equal(s.loaded,7);
    const api=require('../api/performance.js');let code=0,logged='';
    const log=console.log;console.log=(...a)=>{logged=a.join(' ');};
    const res={setHeader(){},status(c){code=c;return {end(){}};}};
    try{api({method:'POST',headers:{origin:'https://x',host:'x','content-type':'application/json','content-length':'500'},body:s},res);}finally{console.log=log;}
    assert.equal(code,204);assert.match(logged,/"built":3/);
});

test('v44: отчёт несёт список всех рывков ≥50 мс и мелкие рывки, сервер его принимает',async()=>{
    const {frame,ctx,sent}=run();
    ctx.fetch=async(url,opts)=>{sent.push(JSON.parse(opts.body));return {ok:true,status:204,headers:{get:()=> '1234abcd'}};};
    for(let i=0;i<5;i++)frame(16);
    frame(40);frame(60);frame(16);frame(120);
    for(let i=0;i<320;i++)frame(16);
    assert.equal(sent.length,1);
    const s=sent[0];
    assert.equal(s.v,45);assert.deepEqual(s.heavy,[]);
    assert.deepEqual(s.hitches.map(h=>h[1]),[60,120]);
    assert.ok(s.jank>=2);assert.ok(s.up>=0);
    const api=require('../api/performance.js');let code=0,logged='';
    const log=console.log;console.log=(...a)=>{logged=a.join(' ');};
    const res={setHeader(){},status(c){code=c;return {end(){}};}};
    const post=body=>{code=0;api({method:'POST',headers:{origin:'https://x',host:'x','content-type':'application/json','content-length':'900'},body},res);return code;};
    try{
        assert.equal(post(s),204);assert.match(logged,/"hitches":\[\[/);
        assert.equal(post({...s,hitches:[[1,2,3]]}),400);
        assert.equal(post({...s,hitches:[[1,2,10,0,0]]}),400);
        const {hitches,...noList}=s;assert.equal(post(noList),400);
    }finally{console.log=log;}
});

test('v44: шаги загрузки засекаются и уходят на сервер один раз',async()=>{
    const {frame,ctx,sent,perf}=run();
    ctx.fetch=async(url,opts)=>{sent.push(JSON.parse(opts.body));return {ok:true,status:204,headers:{get:()=> '1234abcd'}};};
    for(let i=0;i<6;i++)perf.mark(i);
    for(let i=0;i<320;i++)frame(16);
    assert.equal(sent.length,1);
    assert.equal(sent[0].boot.length,7);assert.ok(sent[0].boot.every(n=>Number.isInteger(n)&&n>=0));
    const api=require('../api/performance.js');let code=0;
    const log=console.log;console.log=()=>{};
    try{api({method:'POST',headers:{origin:'https://x',host:'x','content-type':'application/json','content-length':'900'},body:sent[0]},{setHeader(){},status(c){code=c;return {end(){}};}});}finally{console.log=log;}
    assert.equal(code,204);
    await new Promise(r=>setImmediate(r));
    for(let i=0;i<4500;i++)frame(16);
    assert.ok(sent.length>=2);assert.deepEqual(sent[1].boot,[]);
});

test('v45: после тяжёлого кадра следующий кадр показывает, какие группы рисовались',async()=>{
    const {ctx,sent,perf}=run();
    ctx.fetch=async(url,opts)=>{sent.push(JSON.parse(opts.body));return {ok:true,status:204,headers:{get:()=> '1234abcd'}};};
    const scene={name:'',parent:null};
    const city={name:'city',parent:scene},house={name:'house 1',parent:city},tree={name:'',parent:scene,type:'Mesh'};
    const renderer={info:{programs:[],memory:{textures:1,geometries:1},render:{calls:1,triangles:1}},domElement:{width:10,height:10},
        renderBufferDirect(){},render(){for(let i=0;i<3;i++)this.renderBufferDirect(0,0,0,{type:'MeshLambertMaterial'},house);this.renderBufferDirect(0,0,0,{type:'MeshStandardMaterial'},tree);}};
    const orig=renderer.render;let t=0;
    const step=(dt)=>{t+=dt;perf.begin(t);renderer.render();perf.end(renderer,'ultra',0,false);};
    for(let i=0;i<5;i++)step(16);
    step(400);step(16);step(16);
    assert.equal(renderer.render,orig);
    for(let i=0;i<320;i++)step(16);
    assert.equal(sent.length,1);
    const s=sent[0];assert.equal(s.v,45);assert.equal(s.heavy.length,1);
    const [at,passes,calls,top]=s.heavy[0];
    assert.equal(passes,1);assert.equal(calls,4);assert.deepEqual(top,[['city',3],['~Standard',1]]);
    const api=require('../api/performance.js');let code=0;
    const log=console.log;console.log=()=>{};
    const post=body=>{code=0;api({method:'POST',headers:{origin:'https://x',host:'x','content-type':'application/json','content-length':'1500'},body},{setHeader(){},status(c){code=c;return {end(){}};}});return code;};
    try{
        assert.equal(post(s),204);
        assert.equal(post({...s,heavy:[[1,1,1,[['<script>',1]]]]}),400);
        assert.equal(post({...s,heavy:[[1,1,1,[]],[1,1,1,[]],[1,1,1,[]],[1,1,1,[]]]}),400);
        const {heavy,...none}=s;assert.equal(post(none),400);
    }finally{console.log=log;}
});
