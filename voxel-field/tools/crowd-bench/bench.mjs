// Стенд «много игроков на одном экране». Настоящая сеть не нужна: supabase подменён,
// канал pos получает сообщения от поддельных игроков прямо на странице.
// node bench.mjs [root=voxel-field] [port=8134] [device=phone|pc] [place=city|valley]
//   [counts=1,8,16,40,100] [every=120] [shots=папка] [out=файл.json] [draw=1]
// Без draw команды рисования видеокарте не отправляются: измеряем только JS.
import {createRequire} from 'module';import http from 'http';import fs from 'fs';import path from 'path';import {fileURLToPath} from 'url';
const require=createRequire('/opt/node22/lib/node_modules/'),{chromium}=require('playwright');
const here=path.dirname(fileURLToPath(import.meta.url));
const arg=Object.fromEntries(process.argv.slice(2).map(a=>a.split(/=(.*)/s).slice(0,2)));
const root=path.resolve(arg.root||path.join(here,'../..')),port=+(arg.port||8134),device=arg.device||'pc',place=arg.place||'city';
const counts=(arg.counts||'1,8,16,40,100').split(',').map(Number),every=+(arg.every||120),shots=arg.shots;
const T={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.wasm':'application/wasm','.webp':'image/webp','.png':'image/png','.jpg':'image/jpeg','.svg':'image/svg+xml'};
const server=http.createServer((q,r)=>{
    let p=decodeURIComponent(q.url.split('?')[0]);if(p.endsWith('/'))p+='index.html';
    const f=path.join(root,p);
    if(q.method!=='GET'||!f.startsWith(root)||!fs.existsSync(f)||fs.statSync(f).isDirectory()){r.writeHead(404);return r.end();}
    let b=fs.readFileSync(f);
    if(p.endsWith('/walk/supabase.js'))b=fs.readFileSync(path.join(here,'fake-supabase.js'));
    // Сцена и рисовальщик закрыты внутри walk.js: стенду их нужно видеть.
    if(p.endsWith('/walk/walk.js'))b=b.toString().replace('const net=createNet(THREE,','globalThis.__r=renderer;globalThis.__s=scene;globalThis.__c=camera;globalThis.walkGround=floor;const net=globalThis.__net=createNet(THREE,');
    if(p.endsWith('/walk/net-cars.js'))b=b+'\n{const f=createNetCars;createNetCars=(...a)=>globalThis.__fleet=f(...a);}';
    r.writeHead(200,{'content-type':T[path.extname(f)]||'application/octet-stream','cache-control':'max-age=3600'});r.end(b);
}).listen(port);
const browser=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--no-sandbox','--js-flags=--expose-gc']});
const context=await browser.newContext(device==='phone'?{viewport:{width:390,height:800},screen:{width:390,height:800},deviceScaleFactor:1,isMobile:true,hasTouch:true,
    userAgent:'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 Chrome/140 Mobile Safari/537.36'}:{viewport:{width:1920,height:1080},screen:{width:1920,height:1080}});
await context.route(u=>u.hostname!=='localhost',r=>r.abort());
const page=await context.newPage();
page.on('pageerror',e=>console.log('ОШИБКА',e.message.slice(0,300)));
page.on('console',m=>{const t=m.text();if(/net resident|net car/.test(t))console.log(t.slice(0,300));});
await page.addInitScript({path:path.join(here,'page.js')});
await page.addInitScript({content:`__crowd.draw=${arg.draw==='1'};`});
const cdp=await context.newCDPSession(page);
// Время процессора самого потока страницы: соседние программы на компьютере его не портят.
await cdp.send('Performance.enable',{timeDomain:'threadTicks'});
const script=async()=>(await cdp.send('Performance.getMetrics')).metrics.find(m=>m.name==='ScriptDuration').value*1000;
const t0=Date.now();
const say=(...a)=>console.log(((Date.now()-t0)/1000).toFixed(0)+'с',...a);
await page.goto('http://localhost:'+port+'/walk/',{waitUntil:'domcontentloaded'});
await page.waitForTimeout(3000);
if(shots){fs.mkdirSync(shots,{recursive:true});await page.screenshot({path:path.join(shots,'вход.png')});}
await page.locator('text=/Грати без акаунта|Играть без аккаунта/').first().click({timeout:8000}).catch(()=>{});
await page.waitForTimeout(1000);
await page.locator('input:visible').first().fill('Тест',{timeout:8000}).catch(()=>{});
await page.locator('text=/Начать игру|Почати гру/i').first().click({timeout:15000}).catch(()=>say('нет кнопки входа'));
await page.waitForFunction(()=>globalThis.__net&&globalThis.walkBody&&globalThis.__crowd.frames>20,null,{timeout:120000}).catch(async e=>{await page.screenshot({path:'/tmp/crowd/fail.png'});throw e;});
// Выбор участка закрываем: нужна обычная камера за спиной героя.
await page.locator('.hp-later').first().click({timeout:90000}).catch(()=>say('нет выбора участка'));
say('в игре');
await page.evaluate(p=>__crowd.place(p),place);
await page.waitForTimeout(+(arg.settle||25000));
async function memory(){
    await cdp.send('HeapProfiler.collectGarbage');await page.waitForTimeout(100);await cdp.send('HeapProfiler.collectGarbage');
    const u=await cdp.send('Runtime.getHeapUsage');
    const m=await page.evaluate(()=>__crowd.memory());
    return {js:Math.round((u.usedSize+(u.backingStorageSize||0))/1e6),...m};
}
// profile=1: какие функции стоят за самыми длинными остановками при появлении людей.
async function profile(n){
    await cdp.send('Profiler.enable');await cdp.send('Profiler.setSamplingInterval',{interval:1000});
    await cdp.send('Profiler.start');
    await page.evaluate(([n,every])=>__crowd.join(n,every),[n,every]);
    await page.waitForFunction(()=>__crowd.settled(),null,{timeout:120000,polling:300}).catch(()=>{});
    const {profile:p}=await cdp.send('Profiler.stop'),by=new Map(p.nodes.map(x=>[x.id,x])),up=new Map();
    for(const x of p.nodes)for(const c of x.children||[])up.set(c,x.id);
    const runs=[];let run=null;
    p.samples.forEach((id,i)=>{
        const f=by.get(id).callFrame.functionName,ms=p.timeDeltas[i]/1000;
        if(f==='(idle)'||f==='(program)'){run=null;return;}
        if(!run)runs.push(run={ms:0,f:new Map()});
        run.ms+=ms;const seen=new Set();
        for(let k=id;k;k=up.get(k)){const c=by.get(k).callFrame,name=c.functionName+' '+c.url.split('/').pop().split('?')[0]+':'+c.lineNumber;if(!seen.has(name)){seen.add(name);run.f.set(name,(run.f.get(name)||0)+ms);}}
    });
    for(const r of runs.sort((a,b)=>b.ms-a.ms).slice(0,+(arg.top||12)))
        console.log(r.ms.toFixed(0)+' мс:',[...r.f].sort((a,b)=>b[1]-a[1]).filter(x=>!x[0].startsWith('(root)')).slice(0,9).map(x=>x[0]+' '+x[1].toFixed(0)).join(' | '));
    await page.evaluate(()=>__crowd.leave());
}
if(arg.profile)await profile(+arg.profile);
const rows=[];
async function measure(n,label,extra={}){
    const cpu0=await script(),f0=await page.evaluate(()=>__crowd.frames);
    const stat=await page.evaluate(ms=>__crowd.sample(ms),+(arg.sample||4000));
    stat.cpu=+((await script()-cpu0)/Math.max(1,await page.evaluate(()=>__crowd.frames)-f0)).toFixed(1);
    const row={label,n,...extra,...stat,...await memory()};rows.push(row);say(JSON.stringify(row));return row;
}
// Кто ест процессор, когда все уже собрались: собственное время функций на кадр.
async function self(top){
    await cdp.send('Profiler.enable');await cdp.send('Profiler.start');const f0=await page.evaluate(()=>__crowd.frames);
    await page.waitForTimeout(5000);const f=await page.evaluate(()=>__crowd.frames)-f0;
    const {profile:p}=await cdp.send('Profiler.stop'),by=new Map(p.nodes.map(x=>[x.id,x.callFrame])),sum=new Map();
    p.samples.forEach((id,i)=>{const c=by.get(id),k=c.functionName+' '+c.url.split('/').pop().split('?')[0]+':'+c.lineNumber;sum.set(k,(sum.get(k)||0)+p.timeDeltas[i]/1000);});
    say('кадров '+f+': '+[...sum].filter(x=>!/^\((idle|program)/.test(x[0])).sort((a,b)=>b[1]-a[1]).slice(0,top).map(x=>x[0]+' '+(x[1]/f).toFixed(2)).join(' | '));
}
async function shot(name,n){
    if(!shots||arg.at&&!arg.at.split(',').includes(String(n)))return;fs.mkdirSync(shots,{recursive:true});
    await page.evaluate(()=>__crowd.freeze(true));await page.waitForTimeout(+(arg.wait||2500));
    say('на снимке '+name+': машин '+await page.evaluate(()=>__crowd.cars()));
    await page.screenshot({path:path.join(shots,name+'.png'),timeout:120000});await page.evaluate(()=>__crowd.freeze(false));
}
await measure(0,'пусто');
for(const n of arg.profile?[]:counts){
    await page.evaluate(()=>__crowd.sampleStart());
    const at=Date.now();
    await page.evaluate(([n,every])=>__crowd.join(n,every),[n,every]);
    const done=await page.waitForFunction(()=>__crowd.settled(),null,{timeout:180000,polling:200}).then(()=>true,()=>false);
    const took=(Date.now()-at)/1000,arrive=await page.evaluate(()=>__crowd.sampleEnd());
    await page.waitForTimeout(+(arg.rest||1500));
    if(arg.self)await self(+arg.self);
    await measure(n,'игроков '+n,{seconds:+took.toFixed(1),done,arriveMax:arrive.max,arriveLong:arrive.long});
    await shot(`${arg.name||'crowd'}-${device}-${place}-${n}`,n);
    await page.evaluate(()=>__crowd.sampleStart());
    await page.evaluate(()=>__crowd.leave());await page.waitForTimeout(3500);
    const gone=await page.evaluate(()=>__crowd.sampleEnd());
    await measure(n,'все ушли после '+n,{leaveMax:gone.max});
}
if(arg.out){fs.mkdirSync(path.dirname(path.resolve(arg.out)),{recursive:true});fs.writeFileSync(arg.out,JSON.stringify({device,place,every,root,rows},null,1));}
await browser.close();server.close();process.exit();
