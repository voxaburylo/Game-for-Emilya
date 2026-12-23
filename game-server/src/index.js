// Игровой сервер «кто рядом»: Cloudflare Worker + Durable Objects (готовый PartyServer, ISC).
//  - Worker: проверяет вход (токен Supabase) и ведёт игрока в его копию;
//  - Lobby (один на место: город или район): кому в какую копию, друзей — вместе;
//  - Copy (одна на 16 человек): собирает позиции и раз в 100 мс шлёт всем одной пачкой.
// Клиент — walk/net-live.js (serverRooms). Записей на диск нет: всё живёт, пока люди в игре.
import {Server,getServerByName} from 'partyserver';
import {createRemoteJWKSet,jwtVerify,decodeProtectedHeader} from 'jose';

export const LIMITS={seats:16,extra:3,tick:100,bytes:8192,perSecond:20,burst:40,strikes:200};
const UUID=/^[0-9a-f]{8}-[0-9a-f-]{27}$/;

export class Lobby extends Server{
    copies=new Map();   // номер -> Map(id -> {uid,friends:Set,until}); until — место занято, но ещё не вошёл
    roster(n){if(!this.copies.has(n))this.copies.set(n,new Map());return this.copies.get(n);}
    size(n,id){
        const list=this.copies.get(n);if(!list)return 0;
        for(const [k,p] of list)if(p.until&&p.until<Date.now())list.delete(k);
        return list.size-(list.has(id)?1:0);
    }
    // Копия друга (дружба взаимная: оба назвали друг друга) → где был только что → первая свободная.
    seat({id,uid,friends,want,avoid=[]}){
        const {seats,extra}=LIMITS,mine=new Set(friends),pals=new Map();
        if(uid)for(const [n,list] of this.copies)for(const p of list.values())
            if(p.uid&&p.uid!==uid&&mine.has(p.uid)&&p.friends.has(uid))pals.set(n,(pals.get(n)||0)+1);
        const ok=(n,limit)=>!avoid.includes(n)&&this.size(n,id)<limit;
        let copy=[...pals].sort((a,b)=>b[1]-a[1]).map(e=>e[0]).find(n=>ok(n,seats+extra));
        if(!copy&&want>0&&this.copies.get(want)?.size&&ok(want,seats))copy=want;
        if(!copy)for(copy=1;!ok(copy,seats);)copy++;
        for(const list of this.copies.values())if(list.get(id)?.until)list.delete(id);
        this.roster(copy).set(id,{uid,friends:mine,until:Date.now()+15000});
        return copy;
    }
    // Копия сообщает, кто в ней на самом деле: при входе, выходе и раз в 20 с.
    sync(n,players){
        const old=this.roster(n),next=new Map(players.map(p=>[p.id,{uid:p.uid,friends:new Set(p.friends)}]));
        for(const [k,p] of old)if(p.until>Date.now()&&!next.has(k))next.set(k,p);
        if(next.size)this.copies.set(n,next);else this.copies.delete(n);
    }
}

// Только то, что изменилось с прошлой пачки (имя, модель и прочее не повторяем); null — поля больше нет.
export function changes(old,now){
    const d={id:now.id};
    for(const k in now)if(!old||old[k]!==now[k]&&JSON.stringify(old[k])!==JSON.stringify(now[k]))d[k]=now[k];
    for(const k in old)if(!(k in now))d[k]=null;
    return d;
}
const finite=(v,max)=>typeof v==='number'&&Number.isFinite(v)&&Math.abs(v)<=max;

export class Copy extends Server{
    players=new Map();   // id -> {conn,key,uid,friends,last,look,tokens,at,strikes}
    fresh=new Set();timer=null;beat=null;
    get spot(){const i=this.name.lastIndexOf('#');return {zone:this.name.slice(0,i),n:+this.name.slice(i+1)};}
    async report(){
        const {zone,n}=this.spot;
        try{await (await getServerByName(this.env.Lobby,zone)).sync(n,[...this.players].map(([id,p])=>({id,uid:p.uid,friends:p.friends})));}
        catch(e){console.warn('lobby',e?.message);}
    }
    async onRequest(){return Response.json({players:this.players.size});}
    // Лобби могло перезапуститься и забыть, что копия полна: последнее слово здесь.
    full(id){return !this.players.has(id)&&this.players.size>=LIMITS.seats+LIMITS.extra;}
    onConnect(conn,{request}){
        const info=JSON.parse(decodeURIComponent(request.headers.get('x-live')||'{}')),{id,key,uid,friends}=info;
        const old=this.players.get(id);
        if(!id||old&&old.key!==key||this.full(id))return conn.close(4001,'busy');
        if(old){old.replaced=true;old.conn.close(4002,'again');}
        const p={conn,id,key,uid,friends,look:old?.look,sent:old?.sent,tokens:LIMITS.burst,at:Date.now(),strikes:0};
        conn.live=p;this.players.set(id,p);
        conn.send(JSON.stringify({e:'seat',copy:this.spot.n,who:[...this.players.keys()].filter(k=>k!==id)}));
        // Новичку — всё целиком, как его уже знают остальные: дальше пойдут только изменения.
        const seen=[...this.players.values()].filter(q=>q!==p&&q.sent).map(q=>({...q.sent,look:q.look??null}));
        if(seen.length)conn.send(JSON.stringify({e:'tick',d:seen}));
        if(!old)this.tell({e:'in',id},id);
        this.report();
        this.beat??=setInterval(()=>this.report(),20000);
    }
    tell(m,except){const s=JSON.stringify(m);for(const [id,p] of this.players)if(id!==except)try{p.conn.send(s);}catch{}}
    onMessage(conn,raw){
        const p=conn.live;if(!p)return;
        // Предел частоты и размера: лишнее не читаем, упорного отключаем.
        const t=Date.now();p.tokens=Math.min(LIMITS.burst,p.tokens+(t-p.at)*LIMITS.perSecond/1000);p.at=t;
        if(typeof raw!=='string'||raw.length>LIMITS.bytes||p.tokens<1){if(++p.strikes>LIMITS.strikes)conn.close(1008,'too much');return;}
        p.tokens--;
        let m;try{m=JSON.parse(raw);}catch{return;}
        const d=m?.d;if(!d||typeof d!=='object'||Array.isArray(d))return;
        if(m.e==='pos'){
            if(!finite(d.x,5000)||!finite(d.z,5000)||!finite(d.yaw,1000)||d.y!==undefined&&!finite(d.y,5000)||typeof d.model!=='string'||d.model.length>20)return;
            // Кто прислал, решает сервер: чужим номером или чужим аккаунтом не назваться.
            const {look,...pos}=d;pos.id=p.id;delete pos.uid;if(p.uid)pos.uid=p.uid;
            if(look!==undefined){p.look=look;p.newLook=true;}
            p.last=pos;this.fresh.add(p);
            this.timer??=setTimeout(()=>this.tick(),LIMITS.tick);
        }else if(m.e==='social'||m.e==='shun'){
            const to=this.players.get(d.to);
            if(to&&to!==p)to.conn.send(JSON.stringify({e:m.e,d:{...d,from:p.id}}));
        }
    }
    tick(){
        this.timer=null;
        const d=[];
        for(const p of this.fresh)if(this.players.get(p.id)===p){
            const c=changes(p.sent,p.last);if(p.newLook)c.look=p.look;
            d.push(c);p.sent=p.last;p.newLook=false;
        }
        this.fresh.clear();
        if(d.length)this.tell({e:'tick',d});
    }
    onClose(conn){
        const p=conn.live;if(!p||p.replaced||this.players.get(p.id)!==p)return;
        this.players.delete(p.id);this.fresh.delete(p);
        this.tell({e:'out',id:p.id});this.report();
        if(!this.players.size){clearInterval(this.beat);clearTimeout(this.timer);this.beat=this.timer=null;}
    }
    onError(conn){this.onClose(conn);}
}

// ---------- вход ----------
let keys=null;
const known=new Map();   // токен -> {uid,until}: не проверяем один и тот же много раз подряд
export async function whoIs(token,env,fetcher=fetch){
    if(!token||!env.SUPABASE_URL)return null;
    const had=known.get(token);if(had&&had.until>Date.now())return had.uid;
    let uid=null;
    try{
        if(decodeProtectedHeader(token).alg==='HS256'){
            // Старый способ подписи: спрашиваем сам Supabase, секрет серверу не нужен.
            const r=await fetcher(env.SUPABASE_URL+'/auth/v1/user',{headers:{apikey:env.SUPABASE_KEY,authorization:'Bearer '+token}});
            if(r.ok)uid=(await r.json()).id;
        }else{
            keys??=createRemoteJWKSet(new URL(env.SUPABASE_URL+'/auth/v1/.well-known/jwks.json'));
            uid=(await jwtVerify(token,keys,{issuer:env.SUPABASE_URL+'/auth/v1',audience:'authenticated'})).payload.sub;
        }
    }catch(e){console.warn('token',e?.code||e?.message);}
    if(!UUID.test(uid||''))uid=null;
    if(known.size>2000)known.clear();
    if(uid)known.set(token,{uid,until:Date.now()+300000});
    return uid;
}

export default {
    async fetch(request,env){
        const url=new URL(request.url);
        if(url.pathname==='/')return new Response('ok');
        if(url.pathname!=='/live')return new Response('нет такого',{status:404});
        if(request.headers.get('upgrade')?.toLowerCase()!=='websocket')return new Response('нужен WebSocket',{status:426});
        const allow=(env.ORIGINS||'').split(',').map(s=>s.trim()).filter(Boolean);
        if(allow.length&&!allow.includes(request.headers.get('origin')))return new Response('чужой сайт',{status:403});
        const q=url.searchParams,zone=q.get('zone')||'',id=q.get('id')||'',key=q.get('key')||'';
        if(!/^(city|home:[a-z0-9-]{1,40})$/.test(zone)||!/^[a-z0-9]{1,16}$/.test(id)||!/^[a-z0-9]{8,40}$/.test(key))return new Response('плохой запрос',{status:400});
        const token=(request.headers.get('sec-websocket-protocol')||'').split(',').map(s=>s.trim()).find(s=>s.startsWith('jwt.'))?.slice(4);
        const uid=await whoIs(token,env);   // без токена или с просроченным — гость, как и в игре
        const friends=uid?(q.get('friends')||'').split(',').filter(f=>UUID.test(f)).slice(0,60):[];
        const lobby=await getServerByName(env.Lobby,zone),avoid=[];
        for(let i=0;i<4;i++){
            const copy=await lobby.seat({id,uid,friends,want:Number(q.get('want'))|0,avoid});
            const room=await getServerByName(env.Copy,zone+'#'+copy);
            if(await room.full(id)){avoid.push(copy);continue;}
            const headers=new Headers(request.headers);
            headers.set('x-live',encodeURIComponent(JSON.stringify({id,key,uid,friends})));headers.delete('sec-websocket-protocol');
            const res=await room.fetch(new Request(url.origin+'/live',{headers}));
            if(res.status!==101)return res;
            // Браузер ждёт в ответ один из названных им протоколов.
            const back=new Headers(res.headers);
            if(request.headers.has('sec-websocket-protocol'))back.set('sec-websocket-protocol','riverside');
            return new Response(null,{status:101,webSocket:res.webSocket,headers:back});
        }
        return new Response('мест нет',{status:503});
    }
};
