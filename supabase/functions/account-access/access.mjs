// Only server adapters have access to Supabase Auth administration and the mailer.
const alphabet='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const ttlMinutes=10;
export function makeCode(){
    return Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>alphabet[b&31]).join('');
}
const format=code=>code.match(/.{4}/g).join('-');
async function hash(value){
    const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value));
    return Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('');
}
export class AccessError extends Error {
    constructor(reason,status=400){super(reason);this.status=status;}
}
const fail=(why,status=400)=>{throw new AccessError(why,status);};
const text=x=>typeof x==='string'?x:'';
const blocked=user=>Date.parse(user?.banned_until)>Date.now();
const mask=email=>email?email.slice(0,1)+'•••@'+email.split('@')[1]:null;
function password(body){
    const value=text(body.password);
    if(value.trim().length<8||new TextEncoder().encode(value).length>72)fail('password');
    return value;
}
function emailOf(s){
    const mail=text(s).trim().toLowerCase();
    if(mail.length>254||!/^[-a-z0-9._+]+@[a-z0-9.-]+\.[a-z]{2,}$/.test(mail)||
        mail.endsWith('@players.riverside-game.app'))fail('email');
    return mail;
}

export function createAccess({db,auth,admins,deliver}){
    const limit=async(key,max,seconds)=>db('limit',{bucket:await hash(key),max,seconds});
    async function guard(key,max=6,seconds=600){
        if(!await limit(key,max,seconds))fail('wait',429);
    }
    const checkCurrent=async(user,body)=>{
        await guard('check:'+user.id);
        if(!text(body.current)||!await auth.verifyPassword(user,body.current))fail('current',403);
    };
    async function issue(state,kind,destination=null){
        const code=makeCode(),digest=await hash(code),id=state.id;
        const ok=await db('issue',{id,kind,destination,digest,generation:state.generation});
        if(!ok)fail('expired');
        if(kind==='support')return {code:format(code),minutes:ttlMinutes};
        try{
            await deliver(destination||state.recovery,format(code),kind,ttlMinutes);
        }catch{
            await db('discard',{id,digest});
            fail('mail',503);
        }
        return {sent:true,minutes:ttlMinutes};
    }
    async function consume(id,kind,value){
        const code=text(value).replace(/[\s-]/g,'').toUpperCase();
        if(code.length!==16||![...code].every(c=>alphabet.includes(c))||
            !await db('consume',{id,kind,digest:await hash(code)}))fail('expired');
    }
    async function find(nick){
        const key=text(nick).trim().replace(/\s+/g,' ').toLowerCase();
        if(key.length<2||key.length>32)return null;
        const profile=await auth.profile(key);
        if(!profile)return null;
        const user=await auth.byId(profile.id);
        return user?{user,nick:profile.nick}:null;
    }
    async function inspect(target){
        const {user,nick}=target,id=user.id;
        const state=await db('read',{id});
        return {id,nick,created:user.created_at,lastLogin:user.last_sign_in_at||null,
            lastVisit:state.seen_at,blocked:blocked(user),protected:admins.has(id),
            hasEmail:!!state.recovery};
    }
    // Unknown accounts, missing mailboxes and suspended accounts give the same reply.
    async function recovery(body,ip){
        const asking=body.action==='request';
        await guard('public:'+ip,30);
        const target=await find(body.nick);
        if(asking){
            if(!deliver)fail('mail',503);
            const ok={accepted:true};
            if(!target||blocked(target.user)||admins.has(target.user.id))return ok;
            const id=target.user.id;
            if(!await limit('request:'+id,3,900))return ok;
            const state=await db('read',{id});
            if(state.recovery&&await limit('inbox:'+state.recovery,6,3600)){
                try{await issue(state,'email');}catch(e){if(!(e instanceof AccessError))throw e;}
            }
            return ok;
        }
        const next=password(body);
        if(!target||blocked(target.user)||admins.has(target.user.id))fail('expired');
        const id=target.user.id;
        await guard('reset:'+id,10);
        await consume(id,'reset',body.code);
        // Consume before updating Auth. On failure the player must get a fresh code.
        await auth.change(id,{password:next});
        return {changed:true};
    }
    return async function execute(body,token,ip){
        if(!body||typeof body!=='object')fail('invalid');
        const action=body.action;
        if(action==='request'||action==='reset')return recovery(body,ip);
        const actor=token&&await auth.user(token);
        if(!actor||blocked(actor))fail('session',401);
        const id=actor.id;
        if(action==='seen'){
            await db('seen',{id});
            return {ok:true};
        }
        if(action==='me'){
            const state=await db('read',{id});
            return {admin:admins.has(id),email:mask(state.recovery),mailEnabled:!!deliver};
        }
        if(action==='change'){
            const next=password(body);
            if(next===body.current)fail('same');
            await checkCurrent(actor,body);
            await db('invalidate',{id});
            await auth.change(id,{password:next});
            return {changed:true};
        }
        if(action==='link'||action==='unlink'||action==='verify'){
            if(admins.has(id))fail('denied',403);
            if(action==='verify'){
                await guard('verify:'+id,10);
                await consume(id,'link',body.code);
                return {verified:true};
            }
            await checkCurrent(actor,body);
            if(action==='unlink'){
                await db('unlink',{id});
                return {removed:true};
            }
            if(!deliver)fail('mail',503);
            const destination=emailOf(body.email);
            await guard('link:'+id,3,900);
            await guard('inbox:'+destination,6,3600);
            return issue(await db('read',{id}),'link',destination);
        }
        // Role membership is server configuration, never the supplied nickname or metadata.
        if(!admins.has(id))fail('denied',403);
        if(!['inspect','support','suspend','restore'].includes(action))fail('invalid');
        await guard('admin:'+id,40,600);
        const target=await find(body.nick);
        if(!target)fail('missing',404);
        const targetId=target.user.id;
        const audit=()=>db('audit',{actor:id,id:targetId,event:action});
        if(action==='inspect'){
            await audit();
            return inspect(target);
        }
        if(id===targetId||admins.has(targetId)||targetId!==body.target||body.confirmed!==true)fail('denied',403);
        await checkCurrent(actor,body);
        const state=await db('read',{id:targetId});
        await audit();
        if(action==='support'){
            if(blocked(target.user)||state.recovery)fail('denied',403);
            await guard('support:'+targetId,3,900);
            return issue(state,'support');
        }
        await db('invalidate',{id:targetId});
        await auth.change(targetId,{ban_duration:action==='suspend'?'876000h':'none'});
        return inspect({...target,user:await auth.byId(targetId)});
    };
}

export function endpoint(execute,origins){
    return async req=>{
        const origin=req.headers.get('origin');
        const headers={'Content-Type':'application/json','Cache-Control':'no-store','Vary':'Origin',
            'Access-Control-Allow-Headers':'authorization, x-client-info, apikey, content-type',
            'Access-Control-Allow-Methods':'POST, OPTIONS'};
        const answer=(status,data)=>new Response(JSON.stringify(data),{status,headers});
        if(origin&&!origins.has(origin))return answer(403,{error:'origin'});
        if(origin)headers['Access-Control-Allow-Origin']=origin;
        if(req.method==='OPTIONS')return new Response(null,{status:204,headers});
        if(req.method!=='POST')return answer(405,{error:'method'});
        if(req.headers.get('content-type')?.split(';')[0]!=='application/json')return answer(415,{error:'invalid'});
        let body;
        try{
            const raw=await req.text();
            if(raw.length>2048)return answer(413,{error:'invalid'});
            body=JSON.parse(raw);
        }catch{return answer(400,{error:'invalid'});}
        const token=/^Bearer (\S+)$/i.exec(req.headers.get('authorization')||'')?.[1];
        const ip=(req.headers.get('x-forwarded-for')||'unknown').split(',').at(-1).trim();
        try{return answer(200,await execute(body,token,ip));}
        catch(e){
            if(e instanceof AccessError)return answer(e.status,{error:e.message});
            return answer(503,{error:'unavailable'});
        }
    };
}
