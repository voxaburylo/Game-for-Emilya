// Стенд сохранений: настоящая игра и настоящая библиотека supabase, а сервер — PostgreSQL в памяти (PGlite)
// с настоящими файлами supabase/*.sql и простым Realtime. Наружу не уходит ни одного запроса.
// Нужен @electric-sql/pglite: PGLITE=<папка, где есть node_modules> node voxel-field/tools/save-stand/play.mjs
import {createRequire} from 'node:module';import http from 'node:http';import fs from 'node:fs';import path from 'node:path';
const {chromium}=createRequire('/opt/node22/lib/node_modules/')('playwright');
const need=createRequire(path.resolve(process.env.PGLITE||'.','x.js'));
const {PGlite}=need('@electric-sql/pglite'),{pgcrypto}=need('@electric-sql/pglite/contrib/pgcrypto'),{fuzzystrmatch}=need('@electric-sql/pglite/contrib/fuzzystrmatch');
const HERE=path.resolve(import.meta.dirname,'../..'),HOST='wvbqkedzsijveyhuldqp.supabase.co';
const TYPE={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.gltf':'model/gltf+json','.wasm':'application/wasm','.webp':'image/webp','.png':'image/png','.jpg':'image/jpeg','.svg':'image/svg+xml'};
export const wait=ms=>new Promise(r=>setTimeout(r,ms));
export const uid=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');

// ---------- файлы игры ----------
// site.root можно сменить на ходу: то же устройство открывает другую версию игры.
export const serve=(site,port)=>new Promise(done=>{const s=http.createServer((q,r)=>{
    const root=site.root;let p=decodeURIComponent(q.url.split('?')[0]);if(p.endsWith('/'))p+='index.html';
    const f=path.join(root,p);
    if(!f.startsWith(root)||!fs.existsSync(f)||fs.statSync(f).isDirectory()){r.writeHead(404);return r.end();}
    r.writeHead(200,{'content-type':TYPE[path.extname(f)]||'application/octet-stream','cache-control':'no-store'});r.end(fs.readFileSync(f));
}).listen(port,()=>done(s));});

// ---------- база ----------
export async function database(nicks){
    const pg=new PGlite({extensions:{pgcrypto,fuzzystrmatch}}),sql=f=>fs.readFileSync(path.join(HERE,'..','supabase',f),'utf8');
    await pg.exec(`create role anon; create role authenticated;
create schema auth; create schema extensions; create schema realtime; create extension pgcrypto with schema extensions;
create table auth.users(id uuid primary key, last_sign_in_at timestamptz, banned_until timestamptz, encrypted_password text);
create table auth.sessions(user_id uuid, updated_at timestamptz);
create publication supabase_realtime;
create table realtime.messages(topic text, extension text);
create function realtime.topic() returns text language sql as $$ select ''::text $$;
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true),'')::uuid $$;
grant usage on schema auth, public to authenticated, anon;
alter default privileges in schema public grant all on tables to anon, authenticated;
alter default privileges in schema public grant all on sequences to anon, authenticated;
set check_function_bodies = off;
create function public.find_player(p_nick text) returns void language sql as $$ select $$;
create function public.send_friend_request(target uuid) returns void language sql as $$ select $$;
create function public.friendship_notice() returns trigger language plpgsql as $$ begin return null; end $$;
create table public.world_state(id text primary key, data jsonb not null default '{}', author text, updated_at timestamptz default now());
alter table public.world_state enable row level security;
create policy "world" on public.world_state for all to anon, authenticated using (true) with check (true);`);
    for(const f of ['accounts-part1.sql','accounts-part2.sql','city-layout.sql','home-plots.sql','home-plots-districts.sql','family.sql','admin-players.sql','login-help.sql','wallet.sql','progress.sql','town-build.sql','safety.sql','hoods.sql','../voxel-field/supabase/perf_log.sql','load.sql'])
        try{await pg.exec(sql(f));}catch(e){throw new Error(f+': '+e.message);}
    for(const [i,nick] of nicks.entries())await pg.query("with u as (insert into auth.users(id) values($1) returning id) insert into public.profiles(id,nick) select id,$2 from u",[uid(i+1),nick]).catch(async()=>{
        await pg.query('insert into auth.users(id) values($1)',[uid(i+1)]);await pg.query('insert into public.profiles(id,nick) values($1,$2)',[uid(i+1),nick]);});
    // Один запрос за раз: роль и игрок — настройки соединения.
    let line=Promise.resolve();
    const as=(who,text,args=[])=>line=line.catch(()=>{}).then(async()=>{
        await pg.exec(`reset role; select set_config('test.uid','${who||''}',false); set role ${who?'authenticated':'anon'};`);
        try{return (await pg.query(text,args)).rows;}finally{await pg.exec('reset role');}
    });
    const admin=(text,args=[])=>line=line.catch(()=>{}).then(async()=>(await pg.query(text,args)).rows);
    const funcs=new Map((await pg.query(`select p.proname n, p.proretset s, p.proargnames a, (select array_agg(format_type(t,null)) from unnest(p.proargtypes) t) t, p.prorettype::regtype::text r
        from pg_proc p join pg_namespace s on s.oid=p.pronamespace where s.nspname='public'`)).rows.map(r=>[r.n,r]));
    return {pg,as,admin,funcs,log:[],nicks};
}
const b64=o=>Buffer.from(JSON.stringify(o)).toString('base64url');
export function session(db,n){
    const now=Math.floor(Date.now()/1000);
    return {token_type:'bearer',expires_in:36000,expires_at:now+36000,refresh_token:'r'+n,access_token:b64({alg:'HS256'})+'.'+b64({sub:uid(n),role:'authenticated',exp:now+36000})+'.x',
        user:{id:uid(n),aud:'authenticated',role:'authenticated',email:n+'@x',created_at:'2026-01-01T00:00:00Z',app_metadata:{},user_metadata:{nick:db.nicks[n-1],hero:'mark'}}};
}
async function answer(db,q){
    const u=new URL(q.url()),h=q.headers(),body=q.postData(),method=q.method();
    const token=(h.authorization||'').replace(/^Bearer /,'').split('.')[1];
    let who=null;try{who=JSON.parse(Buffer.from(token,'base64url')).sub||null;}catch{}
    const name=u.pathname.replace(/^\/(rest|auth|functions)\/v1\/(rpc\/)?/,'');db.log.push(name);
    if(u.pathname.startsWith('/auth/')){
        if(name==='token'){
            const a=JSON.parse(body||'{}');
            if(u.searchParams.get('grant_type')==='password'){
                // Почта — отпечаток ника (account.js), пароль у всех на стенде secret1.
                const mail=await Promise.all(db.nicks.map(async n=>'p'+[...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(n.toLowerCase())))].map(b=>b.toString(16).padStart(2,'0')).join('').slice(0,32)));
                const n=mail.indexOf(a.email.split('@')[0])+1;
                if(!n||a.password!=='secret1')return {status:400,body:{code:'invalid_credentials',error_code:'invalid_credentials',msg:'Invalid login credentials'}};
                return {status:200,body:session(db,n)};
            }
            return {status:200,body:session(db,+a.refresh_token.slice(1))};
        }
        return {status:200,body:name==='user'?session(db,+who.slice(-12)).user:{}};
    }
    const bad=e=>({status:e.code==='42P01'||e.code==='42883'?404:400,body:{code:e.code||'XX000',message:e.message}});
    if(/\/rpc\//.test(u.pathname)){
        const f=db.funcs.get(name);if(!f)return {status:404,body:{code:'PGRST202',message:'schema cache '+name}};
        const a=JSON.parse(body||'{}'),keys=Object.keys(a),types=Object.fromEntries((f.t||[]).map((t,i)=>[f.a?.[i],t]));
        const args=keys.map(k=>a[k]===null?null:/json/.test(types[k])?JSON.stringify(a[k]):a[k]);
        const text=keys.map((k,i)=>`${k}=>$${i+1}::${types[k]||'text'}`).join();
        try{const rows=await db.as(who,f.s?`select to_jsonb(x) r from public.${name}(${text}) x`:f.r==='void'?`select null r from public.${name}(${text})`:`select to_jsonb(public.${name}(${text})) r`,args);
            return {status:200,body:f.s?rows.map(r=>r.r):rows[0]?.r??null};}
        catch(e){return bad(e);}
    }
    if(!/^[a-z_]+$/.test(name))return {status:404,body:{code:'PGRST202',message:'schema cache'}};
    try{
        if(method==='GET'){
            const on=[],args=[];
            for(const [k,v] of u.searchParams)if(/^[a-z_]+$/.test(k)&&v.startsWith('eq.')){args.push(v.slice(3));on.push(`${k}::text=$${args.length}`);}
            const rows=(await db.as(who,`select to_jsonb(t) r from public.${name} t${on.length?' where '+on.join(' and '):''}`,args)).map(r=>r.r);
            if(/vnd\.pgrst\.object/.test(h.accept||''))return rows[0]?{status:200,body:rows[0]}:{status:406,body:{code:'PGRST116',details:'The result contains 0 rows',message:'0 rows'}};
            return {status:200,body:rows};
        }
        if(name==='world_state'&&method==='POST'){
            const a=JSON.parse(body);
            await db.as(who,'insert into public.world_state(id,data,author,updated_at) values($1,$2::jsonb,$3,now()) on conflict(id) do update set data=excluded.data,author=excluded.author,updated_at=now()',[a.id,JSON.stringify(a.data),a.author]);
            return {status:201,body:null};
        }
    }catch(e){return bad(e);}
    return {status:404,body:{code:'PGRST202',message:'schema cache '+name}};
}

// ---------- Realtime: broadcast и presence ----------
export function realtime(){
    const rooms=new Map(),got=new Map();let ref=0;
    const shape=(s,topic,event,payload,r=null)=>s.v2?JSON.stringify([s.join.get(topic)||null,r,topic,event,payload]):JSON.stringify({topic,event,payload,ref:r,join_ref:s.join.get(topic)||null});
    const push=(s,...a)=>{if(s.net.up)s.ws.send(shape(s,...a));};
    const leave=(s,topic)=>{
        const r=rooms.get(topic);if(!r?.has(s))return;
        const p=r.get(s);r.delete(s);
        if(p.meta)for(const o of r.keys())push(o,topic,'presence_diff',{joins:{},leaves:{[p.key]:{metas:[p.meta]}}});
    };
    function open(ws,url,net){
        const s={ws,net,v2:/vsn=2/.test(url),join:new Map()};net.sockets.add(s);
        s.cut=()=>{for(const t of [...rooms.keys()])leave(s,t);net.sockets.delete(s);ws.close({code:1001}).catch?.(()=>{});};
        ws.onClose(()=>{for(const t of [...rooms.keys()])leave(s,t);net.sockets.delete(s);});
        ws.onMessage(m=>{
            if(!net.up)return;
            let jr,r,topic,event,payload;
            if(typeof m!=='string'){   // broadcast двоичным кадром: [3, длины…, join_ref, ref, topic, событие, мета, тело]
                const b=Buffer.from(m);if(b[0]!==3)return;
                const len=[b[1],b[2],b[3],b[4],b[5]],kind=b[6];let at=7;const cut=len.map(n=>b.subarray(at,at+=n).toString());
                topic=cut[2];event='broadcast';payload={type:'broadcast',event:cut[3],payload:kind===1?JSON.parse(b.subarray(at)):null};r=cut[1];
            }else{const x=JSON.parse(m);[jr,r,topic,event,payload]=Array.isArray(x)?x:[x.join_ref,x.ref,x.topic,x.event,x.payload];}
            const ok=()=>push(s,topic,'phx_reply',{status:'ok',response:{postgres_changes:[]}},r);
            if(event==='heartbeat')return ok();
            if(event==='phx_join'){
                s.join.set(topic,jr);if(!rooms.has(topic))rooms.set(topic,new Map());
                const all=rooms.get(topic);all.set(s,{key:payload?.config?.presence?.key||Math.random().toString(36).slice(2),meta:null});ok();
                const state={};for(const p of all.values())if(p.meta)(state[p.key]||={metas:[]}).metas.push(p.meta);
                return push(s,topic,'presence_state',state);
            }
            const all=rooms.get(topic),mine=all?.get(s);if(!mine)return;
            if(event==='phx_leave'){leave(s,topic);return ok();}
            if(event==='broadcast'){
                const k=topic.replace('realtime:','').replace(/:.*/,'')+':'+payload.event;got.set(k,(got.get(k)||0)+1);
                for(const o of all.keys())if(o!==s)push(o,topic,'broadcast',payload);
                return;
            }
            if(event==='presence'){
                const was=mine.meta,next=payload.event==='track'?{phx_ref:'p'+ ++ref,...payload.payload}:null;mine.meta=next;ok();
                const d={joins:next?{[mine.key]:{metas:[next]}}:{},leaves:was?{[mine.key]:{metas:[was]}}:{}};
                for(const o of all.keys())push(o,topic,'presence_diff',d);
            }
        });
    }
    return {open,rooms,got};
}

// ---------- устройство ----------
// net.up=false — связи нет совсем (и запросы, и сокет). shared — та же память браузера.
export const browser=()=>chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-proxy-server','--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE localhost','--use-angle=swiftshader','--enable-unsafe-swiftshader','--no-sandbox','--disable-background-timer-throttling','--disable-renderer-backgrounding','--disable-backgrounding-occluded-windows']});
export async function device(b,db,rt,{port,store={},name='',w=480,h=270}){
    const net={up:true,sockets:new Set()},leaks=[],errors=[];
    const ctx=await b.newContext({viewport:{width:w,height:h},serviceWorkers:'block'});
    const cors={'access-control-allow-origin':'*','access-control-allow-methods':'*','access-control-expose-headers':'*'};
    await ctx.route(u=>u.hostname!=='localhost',async r=>{
        const q=r.request(),u=new URL(q.url());
        if(u.hostname!==HOST){leaks.push(u.hostname);return r.abort();}
        if(!net.up)return r.abort('internetdisconnected');
        if(q.method()==='OPTIONS')return r.fulfill({status:204,headers:{...cors,'access-control-allow-headers':q.headers()['access-control-request-headers']||'*'}});
        const a=await answer(db,q);
        if(a.status>=400&&a.body?.code!=='PGRST202'&&a.body?.code!=='PGRST116')errors.push(name+' сервер '+u.pathname+': '+a.body?.message);
        return r.fulfill({status:a.status,headers:{...cors,'content-type':'application/json'},body:JSON.stringify(a.body)}).catch(()=>{});
    });
    await ctx.routeWebSocket(/supabase\.co/,ws=>{if(!net.up)return ws.close({code:1001});rt.open(ws,ws.url(),net);});
    await ctx.addInitScript(s=>{if(localStorage.getItem('stand'))return;localStorage.setItem('stand','1');for(const [k,v] of Object.entries(s))localStorage.setItem(k,v);},store);
    await ctx.addInitScript(()=>{   // видеокарты нет: ничего не рисуем, картинка здесь не нужна
        const raf=requestAnimationFrame.bind(window);globalThis.requestAnimationFrame=f=>setTimeout(()=>raf(f),40);const G=WebGL2RenderingContext.prototype;
        for(const k of ['clear','blitFramebuffer','generateMipmap','drawElements','drawArrays','drawElementsInstanced','drawArraysInstanced','drawRangeElements','texImage2D','texSubImage2D','texImage3D','texSubImage3D','compressedTexImage2D','compressedTexSubImage2D','compressedTexSubImage3D'])G[k]=()=>{};
    });
    const page=await ctx.newPage();
    page.on('pageerror',e=>errors.push(name+': '+e.message.slice(0,200)));
    page.on('console',m=>{if(['error','warning'].includes(m.type())&&/^(net|progress|hood|homestead|wallet)\b/i.test(m.text()))errors.push(name+' консоль: '+m.text().slice(0,200));});
    const d={ctx,page,net,errors,leaks,name,
        async open(p=port){await page.goto('http://localhost:'+p+'/walk/');},
        async ready(){
            page.locator('text=/Начать игру|Почати гру/i').first().click({timeout:15000}).catch(()=>{});
            await page.waitForFunction(()=>globalThis.walkEarth&&globalThis.walkResident&&globalThis.Homestead?.loaded,null,{timeout:240000});
        },
        // Дом сведён с базой и отправлен.
        async settled(){for(let i=0;i<120;i++){if(await page.evaluate(()=>walkSaveHouse()))return;await wait(500);}throw new Error(name+': дом не сошёлся с базой');},
        off(){net.up=false;for(const s of [...net.sockets])s.cut();},on(){net.up=true;},
        house:()=>page.evaluate(()=>{
            const e=walkEarth,f=JSON.parse(localStorage.getItem('riverside.walk.furniture.v1')||'[]'),n=l=>l.map(o=>[o.id,o.x,o.z,o.axis].filter(v=>v!==undefined).join()).sort();
            return {пол:n([...e.landscape.values()]),стены:n([...e.walls.values()]),мебель:n(f),монеты:e.family.coins,участки:[...(Homestead?.mine||[])]};})};
    return d;
}
