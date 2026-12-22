'use strict';
const test=require('node:test');const assert=require('node:assert');
const fs=require('node:fs');const vm=require('node:vm');const path=require('node:path');
const read=f=>fs.readFileSync(path.join(__dirname,'../walk',f),'utf8');

function run(){
    let now=0;const nodes={},listeners={},sent=[];
    const addEventListener=(k,f)=>{listeners[k]=f;};
    const ctx={console,Math,JSON,Number,Array,Map,Uint8Array,Uint32Array,Float64Array,String,Object,Error,
        performance:{now:()=>now},navigator:{maxTouchPoints:5,hardwareConcurrency:8,userAgent:'Mozilla/5.0 (Linux; Android 14; SM-X710) Chrome/131'},
        screen:{width:1280,height:800},innerWidth:1180,innerHeight:820,devicePixelRatio:2,
        crypto:{getRandomValues:a=>a.fill(7)},URLSearchParams,setInterval:()=>0,setTimeout:()=>0,
        location:{protocol:'https:',search:''},addEventListener,
        PerformanceObserver:class{observe(){}},
        document:{hidden:false,getElementById:k=>nodes[k]??={replaceChildren(){},append(){},addEventListener(){}},createElement:()=>({}),addEventListener},
        localStorage:{getItem:()=>null,setItem(){}},
        fetch:async(url,o)=>{sent.push({url,o});return {ok:true,status:201,headers:{get:()=>null}};},
        NET_URL:'https://db.test',NET_KEY:'key'};
    ctx.window=ctx;ctx.globalThis=ctx;
    vm.createContext(ctx);
    vm.runInContext(read('diagnostics.js'),ctx);
    vm.runInContext(read('blackbox.js'),ctx);
    const scene={name:'',parent:null},city={name:'city',parent:scene},house={name:'h',parent:city};
    const renderer={info:{programs:[1,2],memory:{textures:40,geometries:9},render:{calls:0,triangles:0}},
        domElement:{width:2360,height:1640,addEventListener(){}},getContext:()=>({getExtension:()=>null,getParameter:()=>'GPU'}),
        renderBufferDirect(){},
        render(){this.info.render.calls=0;for(let i=0;i<5;i++){this.renderBufferDirect(0,0,0,{type:'MeshLambertMaterial'},house);this.info.render.calls++;}this.info.render.triangles=9000;}};
    const perf=ctx.walkDiagnostics,bb=ctx.walkBlackbox;
    function frame(dt,work=2){
        now+=dt;perf.begin(now);
        for(let i=0;i<9;i++){now+=i===8?work:.1;perf.part(i);}
        renderer.render();renderer.render();
        bb.where(10,-20,1);
        perf.end(renderer,'ultra',0,false);
    }
    return {frame,bb,sent,ctx,renderer,listeners};
}

test('чёрный ящик: посекундная запись, медленный кадр целиком, просвет групп и события',async()=>{
    const {frame,bb}=run();
    for(let i=0;i<120;i++)frame(16);
    frame(400,350);frame(16);frame(16);
    bb.event('car-hit',3.456,0,'wall');
    const d=bb._chunk();
    assert.ok(d.sec.length>=2);
    const row=d.sec[0];
    assert.equal(d.secFields.length,row.length);
    const f=Object.fromEntries(d.secFields.map((k,i)=>[k,row[i]]));
    assert.equal(f.callsMax,10);assert.equal(f.passes,2);assert.equal(f.textures,40);assert.equal(f.x,10);assert.equal(f.flags,1);
    assert.equal(d.slow.length,2);
    assert.ok(d.slow[0][1]>=400&&d.slow[0][1]<405);assert.ok(d.slow[1][10]>=349,'отрисовка в медленном кадре');
    assert.equal(d.dissect.length,1);assert.deepEqual(d.dissect[0][2],[['city',10]]);
    assert.ok(d.events.some(e=>e[1]==='car-hit'&&e[2]===3.5&&e[4]==='wall'));
    assert.ok(d.events.some(e=>e[1]==='canvas'&&e[2]===2360));
    assert.equal(d.device.cores,8);assert.equal(d.device.gpu,'GPU');
    assert.ok(!/SM-X710.*SM-X710/.test(d.device.ua));
    const again=bb._chunk();assert.equal(again.slow.length,0);assert.equal(again.device,undefined);
});

test('чёрный ящик шлёт кусок в таблицу perf_log только с согласия и по https',async()=>{
    for(const [protocol,consent,expect] of [['https:','yes',1],['http:','yes',0],['https:','no',0],['https:',null,0]]){
        const {frame,sent,ctx,listeners}=run();
        ctx.location.protocol=protocol;ctx.localStorage.getItem=()=>consent;
        for(let i=0;i<60;i++)frame(16);
        listeners.pagehide();await new Promise(r=>setImmediate(r));
        const mine=sent.filter(x=>String(x.url).includes('/rest/v1/perf_log'));
        assert.equal(mine.length,expect,protocol+' '+consent);
        if(expect){
            const body=JSON.parse(mine[0].o.body);
            assert.equal(body.seq,0);assert.ok(body.session.length===12);assert.ok(body.data.sec.length>=1);
            assert.equal(mine[0].o.headers.apikey,'key');
        }
    }
});

test('чёрный ящик: частые касания кустов не забивают запись, пауза в фоне — не медленный кадр',()=>{
    const {frame,bb,listeners,ctx}=run();
    for(let i=0;i<30;i++){frame(16);bb.event('tree-walk',1);}
    assert.equal(bb._chunk().events.filter(e=>e[1]==='tree-walk').length,1);
    ctx.document.hidden=true;listeners.visibilitychange();ctx.document.hidden=false;listeners.visibilitychange();
    frame(8000);frame(16);
    const d=bb._chunk();
    assert.equal(d.slow.filter(s=>s[1]>=7000).length,0);
});
