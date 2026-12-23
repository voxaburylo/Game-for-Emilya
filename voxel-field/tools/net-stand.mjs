// Стенд: несколько игроков в настоящей игре без интернета. Вместо supabase.js подставляется маленькая
// замена, каналы идут через «брокер» на этом же компьютере; базы нет. Наружу — ни одного запроса.
// PORT=8131 node voxel-field/tools/net-stand.mjs [папка снимков] ; SERVER=ws://127.0.0.1:8798 — через игровой сервер.
import {createRequire} from 'node:module';
import http from 'node:http';import fs from 'node:fs';import path from 'node:path';import {fileURLToPath} from 'node:url';
const {chromium}=createRequire('/opt/node22/lib/node_modules/')('playwright');
const root=fileURLToPath(new URL('..',import.meta.url)).replace(/\/$/,''),port=+process.env.PORT||8131,shots=process.argv[2]||'';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.wasm':'application/wasm','.webp':'image/webp','.png':'image/png','.jpg':'image/jpeg','.svg':'image/svg+xml'};
function mock(){
    // Замена supabase-js: только то, что нужно игре. Каналы — postMessage в страницу-брокер через EventSource/fetch.
    const me=Math.random().toString(36).slice(2),open=new Map();
    const say=m=>navigator.sendBeacon('/__bus',JSON.stringify({...m,me}));
    const query=()=>{const p=new Proxy(function(){},{get:(_,k)=>k==='then'?(ok=>ok({data:null,error:null})):k==='catch'||k==='finally'?undefined:()=>p,apply:()=>p});return p;};
    // Общий дом (world_state) хранит страница-брокер: иначе две игры без конца просят друг у друга дом.
    const table=name=>name!=='world_state'?query():{
        select:()=>({eq:(_,id)=>({maybeSingle:async()=>({data:await fetch('/__db?id='+id).then(r=>r.json()),error:null})})}),
        upsert:async row=>{await fetch('/__db?id='+row.id,{method:'POST',body:JSON.stringify({data:row.data})});return {error:null};}};
    let started;const start=()=>started??=new Promise(ok=>{const es=new EventSource('/__bus?me='+me);es.onopen=()=>ok();es.onmessage=e=>{const m=JSON.parse(e.data);open.get(m.name)?.take(m);};});
    globalThis.netLog={sent:0,looks:0,got:0,frames:0,names:()=>[...open.keys()]};
    const count=()=>{netLog.frames++;requestAnimationFrame(count);};count();
    globalThis.supabase={createClient:()=>({
        auth:{getSession:async()=>({data:{session:null}}),onAuthStateChange(){return {data:{subscription:{unsubscribe(){}}}};},signOut:async()=>({}),updateUser:async()=>({})},
        from:table,rpc:query,functions:{invoke:async()=>({error:{}})},
        channel(name,{config}={config:{}}){
            const hs=[];let state={};
            const fire=(k,ev,a)=>hs.forEach(h=>h.k===k&&h.ev===ev&&h.f(a));
            const ch={on(k,{event:ev},f){hs.push({k,ev,f});return ch;},
                subscribe(cb){open.set(name,ch);start().then(()=>{say({t:'join',name});ch.cb=cb;});return ch;},
                track(meta){say({t:'track',name,key:config.presence.key,meta});},untrack(){say({t:'untrack',name});},
                presenceState:()=>state,
                send(m){netLog.sent++;if(m.payload?.look!==undefined)netLog.looks++;say({t:'msg',name,event:m.event,payload:m.payload});},
                async unsubscribe(){if(open.get(name)===ch)open.delete(name);say({t:'leave',name});return 'ok';},
                take(m){if(m.t==='ok')ch.cb?.('SUBSCRIBED');else if(m.t==='msg'){netLog.got++;fire('broadcast',m.event,{payload:m.payload});}
                    else{const old=state;state=m.state;for(const key in old)if(!state[key])fire('presence','leave',{key});fire('presence','sync');}}};
            return ch;
        },
        removeChannel:ch=>ch.unsubscribe(),async removeAllChannels(){for(const c of [...open.values()])c.unsubscribe();}
    })};
}
const houses=new Map(),streams=new Map(),rooms=new Map();let messages=0;
const push=(who,m)=>streams.get(who)?.write('data: '+JSON.stringify(m)+'\n\n');
const sync=name=>{const r=rooms.get(name),state={};for(const m of r.values())if(m)state[m.key]=[m.meta];for(const who of r.keys())push(who,{t:'state',name,state});};
function bus(m){
    if(!rooms.has(m.name))rooms.set(m.name,new Map());const r=rooms.get(m.name);
    if(m.t==='join'){r.set(m.me,null);push(m.me,{t:'ok',name:m.name});sync(m.name);}
    else if(m.t==='track'){r.set(m.me,{key:m.key,meta:m.meta});sync(m.name);}
    else if(m.t==='untrack'){r.set(m.me,null);sync(m.name);}
    else if(m.t==='leave'){r.delete(m.me);sync(m.name);}
    else if(m.t==='msg'&&r.has(m.me)){messages+=r.size;for(const who of r.keys())if(who!==m.me)push(who,m);}
}
const web=http.createServer((q,r)=>{
    if(q.url.startsWith('/__db')){
        const id=new URL(q.url,'http://x').searchParams.get('id');
        if(q.method!=='POST')return r.end(houses.get(id)||'null');
        let b='';q.on('data',d=>b+=d).on('end',()=>{houses.set(id,b);r.end();});return;
    }
    if(q.url.startsWith('/__bus')){
        if(q.method==='POST'){let b='';q.on('data',d=>b+=d).on('end',()=>{r.end();try{bus(JSON.parse(b));}catch(e){console.log('bus',e.message);}});return;}
        const who=new URL(q.url,'http://x').searchParams.get('me');r.writeHead(200,{'content-type':'text/event-stream'});r.write(':\n\n');streams.set(who,r);
        q.on('close',()=>{streams.delete(who);for(const [name,m] of rooms)if(m.delete(who))sync(name);});return;
    }
    let p=decodeURIComponent(q.url.split('?')[0]);if(p.endsWith('/'))p+='index.html';const f=path.join(root,p);
    if(!f.startsWith(root)||!fs.existsSync(f)||fs.statSync(f).isDirectory()){r.writeHead(404);return r.end();}
    r.writeHead(200,{'content-type':types[path.extname(f)]||'application/octet-stream','cache-control':'max-age=3600'});
    if(p.endsWith('/supabase.js'))return r.end('('+mock+')();');
    if(p.endsWith('/net-live.js')&&process.env.SERVER)return r.end(String(fs.readFileSync(f)).replace("NET_SERVER=''","NET_SERVER='"+process.env.SERVER+"'"));
    r.end(fs.readFileSync(f));
});
await new Promise(ok=>web.listen(port,ok));
const wait=ms=>new Promise(ok=>setTimeout(ok,ms));
const browser=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--no-sandbox','--disable-background-timer-throttling','--disable-renderer-backgrounding','--disable-backgrounding-occluded-windows']});
const errors=[],leaks=[];
async function player(nick){
    const c=await browser.newContext({viewport:{width:+process.env.W||480,height:Math.round((+process.env.W||480)*.5625)},screen:{width:1920,height:1080}});
    await c.route(u=>!['localhost','127.0.0.1'].includes(u.hostname),r=>{leaks.push(new URL(r.request().url()).hostname);r.abort();});
    await c.addInitScript(()=>{
        localStorage.setItem('riverside.account.guest','1');   // «играть без аккаунта»
        // Без видеокарты кадр длится секунды: рисуем только для снимка (draw=true).
        addEventListener('webglcontextlost',()=>{console.error('live: WebGL потерян, игра на паузе');},true);globalThis.draw=false;const raf=requestAnimationFrame.bind(window);globalThis.requestAnimationFrame=f=>globalThis.draw?raf(f):setTimeout(()=>raf(f),100);const G=WebGL2RenderingContext.prototype;
        for(const k of ['clear','blitFramebuffer','generateMipmap','drawElements','drawArrays','drawElementsInstanced','drawArraysInstanced','drawRangeElements']){const f=G[k];G[k]=function(...a){if(globalThis.draw)f.apply(this,a);};}
    });
    const p=await c.newPage();p.on('pageerror',e=>errors.push(nick+': '+e.message.slice(0,200)));
    p.on('console',m=>{if(['error','warning'].includes(m.type())&&/^net|friends|live/i.test(m.text()))errors.push(nick+' console: '+m.text().slice(0,200));});
    await p.goto('http://localhost:'+port+'/walk/');
    await p.locator('input:visible').first().fill(nick,{timeout:20000}).catch(()=>{});
    await p.locator('text=/Начать игру|Почати гру/i').first().click({timeout:8000}).catch(()=>{});
    await p.waitForFunction(()=>globalThis.walkResident&&globalThis.riversidePeople,null,{timeout:400000}).catch(async()=>{await p.screenshot({path:(shots||'/tmp')+'/stuck-'+nick+'.png'});throw new Error(nick+' не вошёл');});
    await p.locator('.hp-later').first().click({timeout:15000}).catch(()=>{});
    p.nick=nick;return p;
}
const put=(p,x,z)=>p.evaluate(([x,z])=>{walkResident.position.x=x;walkResident.position.z=z;walkResident.position.y=30;},[x,z]);
const see=p=>p.evaluate(()=>({вижу:riversidePeople().map(q=>q.name+' '+q.x.toFixed(1)+','+q.z.toFixed(1)),каналы:netLog.names(),я:[+walkResident.position.x.toFixed(1),+walkResident.position.z.toFixed(1)],значок:document.getElementById('net-badge')?.textContent,отправлено:netLog.sent,принято:netLog.got,кадров:netLog.frames,внешность:netLog.looks}));
export {player,put,see,wait,errors,leaks,browser,web};
if(process.argv[1]===fileURLToPath(import.meta.url)){
    const list=[];for(const nick of ['Оля','Петя','Ира'].slice(0,+process.env.PLAYERS||2))list.push(await player(nick));
    const shot=async n=>{if(!shots)return;const g=list[0];await g.evaluate(()=>{draw=true;});await wait(6000);await list[0].screenshot({path:shots+'/'+n+'.png',timeout:90000}).catch(e=>console.log('снимок не вышел'));await g.evaluate(()=>{draw=false;});await wait(3000);};
    list.forEach((p,i)=>p.at=i*1.2);
    // Ждём не секунды, а события: компьютер стенда бывает занят.
    const until=async(title,ok)=>{const t=Date.now();let v;while(Date.now()-t<240000){v=await Promise.all(list.map(see));if(ok(v))break;await wait(500);}
        console.log((ok(v)?'✓ ':'✗ НЕ ДОЖДАЛИСЬ: ')+title+' ('+((Date.now()-t)/1000).toFixed(0)+' с)');if(!ok(v))process.exitCode=1;for(const [i,p] of list.entries())console.log('   ',p.nick,JSON.stringify(v[i]));};
    const go=async(x,z)=>{for(const p of list)await put(p,x+p.at,z);};
    const near=(v,i,j)=>v[i].вижу.some(q=>q.startsWith(list[j].nick+' ')&&Math.hypot(...q.slice(list[j].nick.length+1).split(',').map((c,k)=>c-v[j].я[k]))<3);
    const everyone=place=>v=>v.every((a,i)=>a.каналы.filter(c=>c.startsWith('live:')).join()===place&&v.every((_,j)=>i===j||near(v,i,j)));
    await go(-6,36);await until('в долине все видят друг друга',everyone('live:home:riverside:1'));
    await go(60,7);await until('в городе все видят друг друга, канал один',everyone('live:city:1'));await shot('gorod');
    if(list[1]){
        await put(list[1],-6,36);
        await until(list[1].nick+' ушёл домой: его больше не видно, он никого не видит',v=>v[1].каналы.includes('live:home:riverside:1')&&!v[1].каналы.includes('live:city:1')&&!v[1].вижу.length&&v.every(a=>!a.вижу.some(q=>q.startsWith(list[1].nick))));
    }
    await go(-6,36);await until('снова в долине все вместе',everyone('live:home:riverside:1'));
    const n=messages;await wait(5000);console.log('сообщений/с у брокера, все стоят:',(messages-n)/5);
    console.log('ошибки:',errors,'запросы наружу (остановлены):',[...new Set(leaks)]);
    await browser.close();process.exit();
}
