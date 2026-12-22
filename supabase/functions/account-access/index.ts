import { createClient, type User } from 'npm:@supabase/supabase-js@2.80.0';
import { AccessError, createAccess, endpoint } from './access.mjs';

const env = (key: string) => Deno.env.get(key)?.trim() || '';
const list = (key: string) => new Set(env(key).split(',').map(s => s.trim()).filter(Boolean));
const url = env('SUPABASE_URL');
const options = {auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}};
const service = createClient(url, env('SUPABASE_SERVICE_ROLE_KEY'), options);

async function db(op: string, args: Record<string,unknown>) {
    const {data,error} = await service.rpc('game_account_access',{op,args});
    if (error) throw error;
    return data;
}
const auth = {
    async user(token: string) {
        const {data,error} = await service.auth.getUser(token);
        // Transient Auth outages must not sign players out of the game.
        if (error && ![400,401,403,404].includes(error.status || 0)) throw error;
        return error ? null : data.user;
    },
    async profile(nick: string) {
        const {data,error} = await service.from('profiles').select('id,nick').eq('nick_key',nick).maybeSingle();
        if (error) throw error;
        return data;
    },
    async byId(id: string) {
        const {data,error} = await service.auth.admin.getUserById(id);
        if (error) throw error;
        return data.user;
    },
    async verifyPassword(user: User, password: string) {
        if (!user.email) return false;
        // Never sign the shared service client into a player's session.
        const check = createClient(url,env('SUPABASE_ANON_KEY'),options);
        const {data,error} = await check.auth.signInWithPassword({email:user.email,password});
        // Supabase Auth counts this function's own address, so other players can use up its limit.
        // That is not a wrong password.
        if (error?.status === 429) throw new AccessError('wait',429);
        if (error && (error.status || 0) >= 500) throw error;
        if (error || !data.session) return false;
        const result = data.user.id === user.id;
        await check.auth.signOut({scope:'local'});
        return result;
    },
    async change(id: string, patch: {password:string}|{ban_duration:string}) {
        const {error} = await service.auth.admin.updateUserById(id,patch);
        if (error?.code === 'weak_password' || error?.code === 'same_password') throw new AccessError('password');
        if (error) throw error;
    },
};

async function sendCode(to: string, code: string, kind: string, minutes: number) {
    const purpose = kind === 'link' ? 'привязки почты' : 'смены пароля';
    const res = await fetch('https://api.resend.com/emails',{
        method:'POST',
        headers:{Authorization:'Bearer '+env('RESEND_API_KEY'),'Content-Type':'application/json'},
        body:JSON.stringify({from:env('ACCOUNT_MAIL_FROM'),to:[to],
            subject:'Прибрежный район · Код для '+purpose,
            text:'Код для '+purpose+' в игре «Прибрежный район» — '+code+'.\n'+
                'Он действует '+minutes+' минут. Введи его только в игре. Никому не сообщай код. '+
                'Если ты ничего не запрашивал, просто удали это письмо.'}),
        signal:AbortSignal.timeout(8000),
    });
    await res.body?.cancel();
    if (!res.ok) throw Error('Delivery failed');
}
const ready = env('RESEND_API_KEY') && env('ACCOUNT_MAIL_FROM');
const access = createAccess({db,auth,admins:list('ACCOUNT_ADMIN_IDS'),deliver:ready?sendCode:null});
Deno.serve(endpoint(access,list('ACCOUNT_ORIGINS')));
