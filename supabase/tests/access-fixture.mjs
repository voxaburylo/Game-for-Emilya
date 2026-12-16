// Offline stdin fixture for tools/graphics-check/account-access.py, with test identities only.
import {createRequire} from 'node:module';
import {createInterface} from 'node:readline';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {createAccess,endpoint} from '../functions/account-access/access.mjs';
const {PGlite}=createRequire(import.meta.url)('@electric-sql/pglite');
const pg=new PGlite();
await pg.exec('create role anon;create role authenticated;create role service_role;create schema auth;create table auth.users(id uuid primary key);');
await pg.exec(readFileSync('supabase/account-access.sql','utf8'));
const hash=s=>createHash('sha256').update(s).digest('hex');
const users={};
for(const [name,nick,last] of [['player','Роса',1],['admin','Админ',2]]){
    const id='00000000-0000-4000-8000-00000000000'+last;
    users[name]={id,nick,email:'p'+hash(nick.toLowerCase()).slice(0,32)+'@players.riverside-game.app',
        created_at:'2026-03-06',last_sign_in_at:'2026-06-01',secret:hash('fixture-'+name)};
    await pg.query('insert into auth.users values($1)',[id]);
}
await pg.exec('set role service_role');
const list=Object.values(users);
const user=id=>list.find(x=>x.id===id);
const mail=[];
const run=endpoint(createAccess({
    admins:new Set([users.admin.id]),
    db:async(op,args)=>(await pg.query('select public.game_account_access($1,$2::jsonb) as result',[op,JSON.stringify(args)])).rows[0].result,
    deliver:(to,code)=>mail.push(code),
    auth:{
        user:key=>users[key],
        profile:key=>list.find(u=>u.nick.toLowerCase()===key),
        byId:user,
        verifyPassword:(u,value)=>u.secret===hash(value),
        change(id,patch){
            const u=user(id);
            if(patch.password)u.secret=hash(patch.password);
            if(patch.ban_duration)u.banned_until=patch.ban_duration==='none'?null:'2126-01-01';
        }
    }
}),new Set(['https://local.invalid']));
for await(const line of createInterface({input:process.stdin})){
    const {actor,body,op}=JSON.parse(line);
    if(op==='letter'){console.log(JSON.stringify(mail.pop()));continue;}
    if(op==='login'){
        const ok=list.find(u=>body.email===u.email&&hash(body.password)===u.secret&&!u.banned_until);
        console.log(JSON.stringify(ok?{id:ok.id,nick:ok.nick}:null));continue;
    }
    const res=await run(new Request('https://local.invalid',{method:'POST',headers:{origin:'https://local.invalid',
        'content-type':'application/json',authorization:'Bearer '+actor},body:JSON.stringify(body)}));
    console.log(JSON.stringify({status:res.status,data:await res.json()}));
}
await pg.close();
