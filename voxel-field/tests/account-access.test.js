'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const {createHash}=require('node:crypto');
const implementation=import('../../supabase/functions/account-access/access.mjs');
const digest=s=>createHash('sha256').update(s).digest('hex');

async function setup(){
    const {createAccess,endpoint}=await implementation;
    const users=new Map(),rows=new Map(),tickets=new Map(),audit=[],letters=[],limits=new Map();
    for(const id of ['player','friend','owner','second']){
        users.set(id,{id,nick:id,email:id+'@example.invalid',secret:digest('fixture-'+id),
            created_at:'2024-05-01',last_sign_in_at:'2025-01-12',user_metadata:{admin:true,hero:'lina',extra:'private'}});
        rows.set(id,{id,generation:0,recovery:null,seen_at:null});
    }
    const auth={
        user:key=>users.get(key),
        profile:key=>users.get(key),
        byId:id=>users.get(id),
        verifyPassword:(u,p)=>u.secret===digest(p),
        change(id,patch){
            const u=users.get(id);
            if(patch.password)u.secret=digest(patch.password);
            if(patch.ban_duration)u.banned_until=patch.ban_duration==='none'?null:'2099-01-01';
        }
    };
    // Local contract double. The actual SQL locks, grants and expiry are tested separately.
    const db=(op,a)=>{
        const r=rows.get(a.id);
        if(op==='limit'){
            const n=1+(limits.get(a.bucket)||0);limits.set(a.bucket,n);return n<=a.max;
        }
        if(op==='audit'){audit.push(a);return true;}
        if(op==='seen'){r.seen_at='2026-01-02';return true;}
        if(op==='read')return {...r};
        if(op==='issue'){
            if(r.generation!==a.generation)return false;
            tickets.set(a.digest,a);return true;
        }
        if(op==='discard')return tickets.delete(a.digest);
        if(op==='consume'){
            const t=tickets.get(a.digest);
            if(!t||t.id!==a.id||(a.kind==='link')!==(t.kind==='link'))return false;
            if(a.kind==='link')r.recovery=t.destination;
        }else if(op==='unlink')r.recovery=null;
        else assert.equal(op,'invalidate');
        r.generation++;
        for(const [d,t] of tickets)if(t.id===a.id)tickets.delete(d);
        return true;
    };
    const deps={db,auth,admins:new Set(['owner','second']),deliver:(email,code,kind)=>letters.push({email,code,kind})};
    const invoke=createAccess(deps);
    const call=(action,actor='player',body={})=>invoke({...body,action},actor,'local');
    const admin=(action,patch={})=>call(action,'owner',{nick:'Player',target:'player',confirmed:true,current:'fixture-owner',...patch});
    return {call,admin,deps,rows,users,tickets,audit,letters,web:endpoint(invoke,new Set(['https://game.invalid']))};
}
const bad=reason=>e=>e.message===reason;
test('Права выдаёт сервер. Смена ника или метаданных не даёт доступа к панели',async()=>{
    const g=await setup();
    for(const op of ['inspect','support','suspend','restore']){
        await assert.rejects(g.call(op,'player',{actor:'owner',nick:'friend',admin:true}),bad('denied'));
        await assert.rejects(g.call(op,null,{actor:'owner'}),bad('session'));
    }
    assert.equal((await g.call('me')).admin,false);
    assert.equal((await g.call('me','owner')).admin,true);
    assert.equal(g.audit.length,0);
});
test('Профиль показывает посещение без почты, паролей и произвольных метаданных',async()=>{
    const g=await setup();
    g.rows.get('player').recovery='test@example.invalid';
    await g.call('seen');
    const profile=await g.admin('inspect');
    assert.equal(profile.lastVisit,'2026-01-02');assert.equal(profile.hasEmail,true);
    assert.ok(!('hero' in profile));
    assert.doesNotMatch(JSON.stringify(profile),/private|email@|example.invalid|secret|fixture/);
    assert.equal(g.audit[0].actor,'owner');
    await assert.rejects(g.admin('support'),bad('denied'));
    await assert.rejects(g.admin('inspect',{nick:'wrong'}),bad('missing'));
});
test('Повторная проверка пароля, цели и подтверждения перед выдачей кода или блокировкой',async()=>{
    const g=await setup();
    for(const data of [{confirmed:false},{target:'friend'},{nick:'owner',target:'owner'},{nick:'second',target:'second'}])
        await assert.rejects(g.admin('suspend',data),bad('denied'));
    await assert.rejects(g.admin('support',{current:'invalid'}),bad('current'));
    assert.equal(g.tickets.size,0);assert.equal(g.audit.length,0);
});
test('Код поддержки связан с одним игроком, расходуется один раз и не хранится открыто',async()=>{
    const g=await setup();
    const {code,minutes}=await g.admin('support');
    assert.equal(minutes,10);assert.match(code,/^[A-Z2-9]{4}(-[A-Z2-9]{4}){3}$/);
    assert.ok(!JSON.stringify([...g.tickets.values(),...g.audit]).includes(code.replaceAll('-','')));
    const v={nick:'player',code,password:'fixture-changed'};
    await assert.rejects(g.call('reset',null,{...v,nick:'friend'}),bad('expired'));
    await assert.rejects(g.call('reset',null,{...v,password:'123'}),bad('password'));
    await assert.rejects(g.call('verify','player',v),bad('expired'));
    const attempts=await Promise.allSettled([g.call('reset',null,v),g.call('reset',null,v)]);
    assert.equal(attempts.filter(x=>x.status==='fulfilled').length,1);
    assert.equal(g.users.get('player').secret,digest(v.password));
    assert.equal(g.users.get('friend').secret,digest('fixture-friend'));
    assert.equal(g.users.get('player').user_metadata.hero,'lina');
});
test('Почта доступна для сброса только после подтверждения, ответы не выдают наличие аккаунта',async()=>{
    const g=await setup(),nick='player',current='fixture-player',email='owner@example.test';
    const request=nick=>g.call('request',null,{nick});
    await assert.rejects(g.call('link',nick,{email,current:'wrong'}),bad('current'));
    await g.call('link',nick,{email,current});
    const code=g.letters[0].code;
    assert.deepEqual(await request(nick),await request('unknown'));
    assert.equal(g.letters.length,1);
    await assert.rejects(g.call('reset',null,{nick,code,password:'new-password'}),bad('expired'));
    await g.call('verify',nick,{code});
    assert.equal((await g.call('me')).email,'o•••@example.test');
    assert.deepEqual(await request(nick),await request('unknown'));
    assert.equal(g.letters[1].email,email);
    await g.call('reset',null,{nick,code:g.letters[1].code,password:'new-password'});
    await request(nick);
    await g.call('unlink',nick,{current:'new-password'});
    assert.equal((await g.call('me')).email,null);
    assert.equal(g.tickets.size,0);
});
test('Изменение пароля требует старый и отменяет выданные коды',async()=>{
    const g=await setup();
    await g.admin('support');
    await assert.rejects(g.call('change','player',{current:'wrong',password:'new-password'}),bad('current'));
    await g.call('change','player',{current:'fixture-player',password:'new-password',target:'friend'});
    assert.equal(g.tickets.size,0);
    assert.equal(g.users.get('player').secret,digest('new-password'));
});
test('Блокировка не удаляет аккаунт, запрещает выдачу кодов и отменяет старые',async()=>{
    const g=await setup();
    await g.admin('support');
    assert.ok((await g.admin('suspend')).blocked);
    assert.equal(g.tickets.size,0);
    await assert.rejects(g.call('me'),bad('session'));
    await assert.rejects(g.admin('support'),bad('denied'));
    assert.equal((await g.admin('restore')).blocked,false);
    assert.equal(g.users.get('player').secret,digest('fixture-player'));
});
test('Сбой доставки не оставляет активного кода. Частые запросы ограничены',async()=>{
    const g=await setup(),{createAccess}=await implementation;
    const broken=createAccess({...g.deps,deliver:()=>{throw new Error('mail provider');}});
    await assert.rejects(broken({action:'link',email:'user@example.com',current:'fixture-player'},'player'),bad('mail'));
    assert.equal(g.tickets.size,0);
    for(let i=0;i<10;i++)await assert.rejects(g.call('reset',null,{nick:'player',password:'new-password',code:'x'}),bad('expired'));
    await assert.rejects(g.call('reset',null,{nick:'player',password:'new-password',code:'x'}),bad('wait'));
});
test('Межсайтовые запросы отклоняются, ошибки и коды не кэшируются',async()=>{
    const g=await setup();
    const post=origin=>g.web(new Request('https://function.invalid/',{method:'POST',headers:{origin,'content-type':'application/json'},body:'{"action":"inspect"}'}));
    assert.equal((await post('https://example.invalid')).status,403);
    const r=await post('https://game.invalid');
    assert.equal(r.status,401);assert.equal(r.headers.get('cache-control'),'no-store');
    assert.equal(r.headers.get('access-control-allow-origin'),'https://game.invalid');
    assert.deepEqual(await r.json(),{error:'session'});
});
test('SDK администратора и почтовый секрет не входят в файлы браузера',()=>{
    for(const file of ['account-access.js','account.js','index.html']){
        const src=readFileSync(join(__dirname,'../walk',file),'utf8');
        assert.doesNotMatch(src,/service_role|RESEND_API_KEY|ACCOUNT_ADMIN_IDS|auth\.admin/i);
    }
});

test('Все миниатюры аккаунта доступны в игре',()=>{
    const src=readFileSync(join(__dirname,'../walk/account-access.js'),'utf8');
    const icons=[...src.matchAll(/(?:art\(|choice\('[^']+',)'([^']+)'/g)].map(m=>m[1]);
    assert.ok(icons.length>0);
    for(const name of new Set(icons)){
        const file=readFileSync(join(__dirname,'../ui/toys',name+'.webp'));
        assert.equal(file.toString('ascii',8,12),'WEBP',name);
    }
});
