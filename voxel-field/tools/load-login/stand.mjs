// Стенд входа и сохранений: настоящая игра и библиотека supabase, а сервер подменён здесь же.
// В сеть не уходит ничего: адрес базы отвечает подмена, остальные внешние адреса закрыты.
// Запуск: node voxel-field/tools/load-login/stand.mjs <сценарий> [секунд]
//   traffic — что клиент просит при входе и по таймерам (число запросов и байт); HTTPS=1 — вместе с чёрным ящиком;
//   checks  — вход при 429, протухший вход при 429, обрыв связи, закрытие игры.
import {createRequire} from 'node:module';import http from 'node:http';import https from 'node:https';import {execFileSync} from 'node:child_process';import fs from 'node:fs';import path from 'node:path';
const require=createRequire('/opt/node22/lib/node_modules/');
const {chromium}=require('playwright');
const ROOT=process.env.STAND_ROOT||path.resolve(import.meta.dirname,'../..'),PORT=+process.env.STAND_PORT||8133;
const TYPE={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.gltf':'model/gltf+json','.wasm':'application/wasm','.webp':'image/webp','.png':'image/png','.jpg':'image/jpeg','.svg':'image/svg+xml'};
const DB='wvbqkedzsijveyhuldqp.supabase.co',UID='00000000-0000-4000-8000-00000000000a';
export const serve=()=>new Promise(done=>{const s=http.createServer((q,r)=>{
    let p=decodeURIComponent(q.url.split('?')[0]);if(p.endsWith('/'))p+='index.html';
    const f=path.join(ROOT,p);
    if(!f.startsWith(ROOT)||!fs.existsSync(f)||fs.statSync(f).isDirectory()){r.writeHead(404);return r.end();}
    r.writeHead(200,{'content-type':TYPE[path.extname(f)]||'application/octet-stream','cache-control':'max-age=3600'});r.end(fs.readFileSync(f));
}).listen(PORT,()=>done(s));});
const b64=o=>Buffer.from(JSON.stringify(o)).toString('base64url');
export const session=(life=3600)=>{const now=Math.floor(Date.now()/1000);return {token_type:'bearer',expires_in:life,expires_at:now+life,refresh_token:'r'+Math.random().toString(36).slice(2),
    access_token:b64({alg:'HS256'})+'.'+b64({sub:UID,role:'authenticated',exp:now+life})+'.x',
    user:{id:UID,aud:'authenticated',role:'authenticated',email:'p@players.riverside-game.app',created_at:'2026-01-01T00:00:00Z',app_metadata:{},user_metadata:{nick:'Лисичка',hero:'mark'}}};};
// Сервер в памяти: те же ответы, что у supabase/*.sql. fail(url) → код ошибки, 'drop' (обрыв) или 'lost' (выполнил, ответ пропал).
export function backend(){
    const db={coins:1000,piggy:0,progress:{},rev:0,session:null,world:null,log:[],perf:[],fail:()=>0,layout:null,layoutAt:'2026-12-01T00:00:00.123456+00:00',calls:{}};
    const rpc={
        progress_open(a){db.session=a.p_session;return {rev:db.rev,data:db.rev&&db.rev!==a.p_known?db.progress:null};},
        progress_save(a){if(db.session!==a.p_session)return {taken:true};for(const k of a.p_del||[])delete db.progress[k];Object.assign(db.progress,a.p_set);return {rev:++db.rev};},
        wallet_open(){return {coins:db.coins,created:false};},
        wallet_sync(a){db.coins=Math.max(0,db.coins+a.p_coins-a.p_base);return {coins:db.coins,cut:0};},
        wallet_piggy(a){db.coins-=a.p_move;db.piggy+=a.p_move;return {coins:db.coins,piggy:db.piggy,grew:0};},
        home_plot_list:()=>Array.from({length:44},(_,i)=>i<12?'home-'+(i%4)+'-'+(i/4|0):'d'+(((i-12)/4|0)+1)+'-'+(i%2)+'-'+((i/2|0)%2)).map((plot,i)=>({plot,owner:i?UID.slice(0,-3)+String(100+i):UID,nick:i?'Игрок'+i:'Лисичка'})),
        biz_shop_list:()=>Array.from({length:20},(_,i)=>({lot:'biz-x'+i,owner:UID.slice(0,-3)+String(100+i),nick:'Игрок'+i,kind:'veg',level:0,stock:{carrot:20,tomato:10,corn:5},prices:{carrot:4,tomato:6,corn:7},till:0,sold:0})),
        town_state:()=>({builds:[1500,2500,4000,6000,8000,10000].map((goal,i)=>({stage:i+1,goal,paid:0,mine:0,people:0}))}),
        game_load:()=>db.load??{perfFull:true,saveEvery:20},city_dev_me:()=>false,admin_me:()=>false,nick_hint:()=>({exists:true,similar:null}),set_family_me:()=>null
    };
    const tables={profiles:()=>[{id:UID,nick:'Лисичка'}],friendships:()=>[],blocks:()=>[],family_members:()=>[],family_invites:()=>[],families:()=>[],
        city_layout:()=>db.layout?[{data:db.layout,updated_at:db.layoutAt}]:[],world_state:()=>db.world?[{data:db.world}]:[]};
    db.answer=(method,url,body,headers={})=>{
        const u=new URL(url),name=u.pathname.replace(/^\/(rest|auth|functions)\/v1\/(rpc\/)?/,'')+(u.searchParams.get('grant_type')?':'+u.searchParams.get('grant_type'):'');
        let out={status:200,body:null};
        const bad=db.fail(name,method);
        if(bad==='drop')return db.log.push({t:Date.now(),name,method,up:body?.length||0,down:0,status:0}),null;
        if(bad&&bad!=='lost')out={status:bad,body:{code:bad,msg:'Request rate limit reached',error_code:'over_request_rate_limit'}};
        else{
            const a=body?JSON.parse(body):{};db.calls[name]=(db.calls[name]||0)+1;
            if(u.pathname.startsWith('/auth/'))out.body=/^token/.test(name)?(name==='token:password'&&a.password!=='secret1'?(out.status=400,{code:'invalid_credentials',error_code:'invalid_credentials',msg:'Invalid login credentials'}):session()):name==='user'?session().user:{};
            else if(rpc[name])out.body=rpc[name](a);
            else if(name==='perf_log'){db.perf.push(a);out.status=201;}
            else if(name==='signup')out.body={ok:true};
            else if(tables[name]&&method==='GET'){
                const rows=tables[name](),cols=(u.searchParams.get('select')||'').split(','),one=/vnd\.pgrst\.object/.test(headers.accept||'');
                const cut=rows.map(r=>Object.fromEntries(cols.filter(c=>c in r).map(c=>[c,r[c]])));
                out.body=one?cut[0]:cut;if(one&&!cut[0]){out.status=406;out.body={code:'PGRST116',details:'The result contains 0 rows',message:'0 rows'};}
            }else if(name==='world_state'&&method==='POST'){db.world=a.data;out.status=201;}
            else{out.status=404;out.body={code:'PGRST202',message:'schema cache '+name};}
        }
        const text=out.body===null||out.body===undefined?'null':JSON.stringify(out.body);
        db.log.push({t:Date.now(),name,method,up:body?.length||0,down:text.length,status:bad==='lost'?0:out.status,size:text});
        return bad==='lost'?null:{status:out.status,text};
    };
    return db;
}
// Настоящий сетевой сервер вместо перехвата: только так видно, что доходит после закрытия вкладки.
// Адрес базы браузер находит на этом компьютере, остальные имена не находит вовсе.
function localDb(db){
    const dir=fs.mkdtempSync('/tmp/stand-');
    execFileSync('openssl',['req','-x509','-newkey','rsa:2048','-nodes','-keyout',dir+'/k','-out',dir+'/c','-days','2','-subj','/CN='+DB],{stdio:'ignore'});
    // Ответ через 150 мс, как по мобильной сети: без задержки закрытая вкладка успевает отправить всё.
    const s=https.createServer({key:fs.readFileSync(dir+'/k'),cert:fs.readFileSync(dir+'/c')},(q,r)=>setTimeout(()=>{
        const cors={'access-control-allow-origin':'*','access-control-allow-headers':q.headers['access-control-request-headers']||'*','access-control-allow-methods':'*','access-control-max-age':'3600','access-control-expose-headers':'*'};
        if(q.method==='OPTIONS'){db.pre=(db.pre||[]).concat(q.url.split('/').pop());r.writeHead(204,cors);return r.end();}
        let body='';q.setEncoding('utf8');q.on('data',x=>body+=x).on('end',()=>{
            const a=db.answer(q.method,'https://'+DB+q.url,body,q.headers);
            if(!a)return q.socket.destroy();
            r.writeHead(a.status,{...cors,'content-type':'application/json'});r.end(a.text);
        });
    },150)).listen(PORT+1000);
    return ()=>{s.close();s.closeAllConnections();fs.rmSync(dir,{recursive:true});};
}
export async function game(db,{https:secure=false,phone=true,store={},real=false}={}){
    const closeDb=real?localDb(db):()=>{};
    const browser=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--no-sandbox',
        ...(real?['--no-proxy-server','--ignore-certificate-errors',`--host-resolver-rules=MAP ${DB}:443 127.0.0.1:${PORT+1000}, MAP * ~NOTFOUND , EXCLUDE localhost, EXCLUDE 127.0.0.1`]:[])]});
    const ctx=await browser.newContext(phone?{viewport:{width:800,height:390},isMobile:true,hasTouch:true,serviceWorkers:'block'}:{serviceWorkers:'block',viewport:{width:1920,height:1080}});
    const origin=secure?'https://game.test':'http://localhost:'+PORT,cors={'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'*','access-control-expose-headers':'*'};
    if(!real)await ctx.route(()=>true,async r=>{
        const q=r.request(),u=new URL(q.url());
        if(u.hostname==='localhost')return r.continue();
        if(u.hostname==='game.test'){
            const res=await fetch('http://localhost:'+PORT+u.pathname+u.search);
            return r.fulfill({status:res.status,headers:{'content-type':res.headers.get('content-type')||''},body:Buffer.from(await res.arrayBuffer())}).catch(()=>{});
        }
        if(u.hostname!==DB)return r.abort();
        if(q.method()==='OPTIONS')return r.fulfill({status:204,headers:{...cors,'access-control-allow-headers':q.headers()['access-control-request-headers']||'*'}});
        const a=db.answer(q.method(),q.url(),q.postData(),q.headers());
        if(!a)return r.abort('failed').catch(()=>{});
        return r.fulfill({status:a.status,headers:{...cors,'content-type':'application/json'},body:a.text}).catch(()=>{});
    });
    await ctx.routeWebSocket(/supabase\.co/,ws=>ws.onMessage(m=>{
        if(typeof m!=='string')return;
        const x=JSON.parse(m),[jr,ref,topic,event]=Array.isArray(x)?x:[x.join_ref,x.ref,x.topic,x.event];
        db.ws?.push({t:Date.now(),topic,event});
        const reply={status:'ok',response:{postgres_changes:[]}};
        ws.send(JSON.stringify(Array.isArray(x)?[jr,ref,topic,'phx_reply',reply]:{topic,event:'phx_reply',ref,join_ref:jr,payload:reply}));
        if(event==='phx_join')db.join?.(topic,ws);
    }));
    await ctx.addInitScript(s=>{for(const [k,v] of Object.entries(s))if(localStorage.getItem(k)===null)localStorage.setItem(k,v);},store);
    // Участок с монетами наружу: __earth.family.coins.
    await ctx.addInitScript(()=>{let w;Object.defineProperty(window,'Wallet',{configurable:true,get:()=>w,set(v){const a=v.attach;v.attach=function(e){window.__earth=e;return a.call(this,e);};w=v;}});});
    const page=await ctx.newPage();page.errors=[];page.on('pageerror',e=>page.errors.push(e.message.slice(0,160)));
    await page.goto(origin+'/walk/');
    browser.on('disconnected',closeDb);
    return {browser,ctx,page,origin};
}
export const signed=(life=3600)=>({'riverside.account':JSON.stringify(session(life)),'riverside.nick':'Лисичка'});
export async function play(page){
    // Герой известен — игра начинается сама, иначе нажимаем «Начать игру».
    page.locator('text=/Начать игру|Почати гру/i').first().click({timeout:20000}).catch(()=>{});
    await page.waitForFunction(()=>globalThis.Wallet?.inner?.ready,null,{timeout:90000}).catch(()=>{});
}
const wait=ms=>new Promise(r=>setTimeout(r,ms));
export function table(log,from=0,to=Infinity){
    const by=new Map();for(const x of log)if(x.t>=from&&x.t<to){const k=x.method+' '+x.name,o=by.get(k)||{запрос:k,раз:0,вверх:0,вниз:0};o.раз++;o.вверх+=x.up;o.вниз+=x.down;by.set(k,o);}
    return [...by.values()].sort((a,b)=>b.раз-a.раз);
}
if(process.argv[1]===import.meta.filename){
    const [,,what='traffic',secs='150']=process.argv,server=await serve();
    if(what==='traffic'){
        const db=backend();db.ws=[];const t0=Date.now(),{browser,page}=await game(db,{store:{...signed(),...(process.env.HTTPS==='1'?{'walk.perf.send.v1':'yes'}:{})},https:process.env.HTTPS==='1'});
        await play(page);console.log('в игре через',Math.round((Date.now()-t0)/1000),'с');const t1=Date.now()+8000;await wait(8000);
        console.log('ВХОД');console.table(table(db.log,0,t1));
        await wait(+secs*1000);console.log('ЗА',secs,'с ИГРЫ');console.table(table(db.log,t1));
        console.log('каналы',[...new Set(db.ws.filter(x=>x.event==='phx_join').map(x=>x.topic))]);
        console.log('прогресс на сервере, байт',JSON.stringify(db.progress).length,'отправки',db.log.filter(x=>x.name==='progress_save').map(x=>x.up).join(' '));
        if(db.perf.length){console.log('чёрный ящик, байт',db.perf.map(x=>JSON.stringify(x.data).length).join(' '));fs.writeFileSync('/tmp/load-login-perf.json',JSON.stringify(db.perf));}
        console.log('ошибки страницы',page.errors);await browser.close();
    }else await (await import('./checks.mjs')).run({backend,game,play,signed,session,wait},process.argv[3]);
    server.close();process.exit(0);
}
