// Поднимает сервер на этом компьютере (wrangler dev) и простого клиента. Сети наружу нет.
import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('..',import.meta.url));
export async function startServer(port,vars={}){
    const args=['wrangler','dev','--port',String(port),'--inspector-port','0','--show-interactive-dev-session=false','--log-level','warn'];
    for(const [k,v] of Object.entries({SUPABASE_URL:'',...vars}))args.push('--var',k+':'+v);
    const child=spawn('npx',args,{cwd:root,detached:true,stdio:'ignore',env:{...process.env,WRANGLER_SEND_METRICS:'false',WRANGLER_REGISTRY_PATH:'/tmp/wrangler-registry-'+port}});
    const url='http://127.0.0.1:'+port;
    for(let i=0;i<120;i++){
        try{if((await fetch(url)).ok)return {url,ws:url.replace('http','ws'),pid:child.pid,stop(){try{process.kill(-child.pid,'SIGTERM');}catch{}}};}catch{}
        await new Promise(ok=>setTimeout(ok,250));
    }
    try{process.kill(-child.pid,'SIGKILL');}catch{}
    throw new Error('сервер не поднялся');
}
export function join(ws,{id,key='k'.repeat(10)+id,zone='city',friends=[],want='',token,Socket=WebSocket}={}){
    const q=new URLSearchParams({zone,id,key,want,friends:friends.join()});
    const s=new Socket(ws+'/live?'+q,token?['riverside','jwt.'+token]:['riverside']);
    const c={id,ws:s,got:[],copy:0,who:[],closed:0,send:(e,d)=>s.send(JSON.stringify({e,d})),leave:()=>s.close()};
    c.ready=new Promise((ok,no)=>{
        s.onmessage=({data})=>{const m=JSON.parse(data);if(m.e==='seat'){c.copy=m.copy;c.who=m.who;ok(c);}c.on?c.on(m,data):c.got.push(m);};
        s.onclose=e=>{c.closed=e.code||1006;no(new Error('закрыто '+c.closed));};s.onerror=()=>no(new Error('не подключился'));
    });
    c.ready.catch(()=>{});
    return c;
}
