'use strict';
// Много игроков без сети: общие часы и «Supabase Realtime» в памяти. Считает сообщения так же,
// как Supabase: отправка + по одному на каждого получателя (presence — на каждого в канале).
// node voxel-field/tools/net-sim.js [игроков] — таблица «до и после» для net.js.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const WALK=path.join(__dirname,'../walk');
const read=f=>fs.readFileSync(path.join(WALK,f),'utf8');

function createSim({latency=60,deliver=true}={}){
    let clock=1000,order=0,seed=7;
    const random=()=>{seed=seed*16807%2147483647;return seed/2147483647;};
    const queue=[];   // двоичная куча по времени
    const less=(a,b)=>a.t<b.t||a.t===b.t&&a.n<b.n;
    function later(f,ms=0){
        const e={t:clock+Math.max(0,ms),n:order++,f};let i=queue.push(e)-1;
        while(i){const p=(i-1)>>1;if(!less(queue[i],queue[p]))break;[queue[i],queue[p]]=[queue[p],queue[i]];i=p;}
        return e;
    }
    function pop(){
        const top=queue[0],end=queue.pop();
        if(queue.length){queue[0]=end;let i=0;for(;;){let m=i;for(const c of [2*i+1,2*i+2])if(c<queue.length&&less(queue[c],queue[m]))m=c;if(m===i)break;[queue[i],queue[m]]=[queue[m],queue[i]];i=m;}}
        return top.f;
    }
    const channels=new Map(),count={broadcast:0,presence:0,joins:0,bytes:0},byChannel={},events={};
    function client(){
        const mine=new Map();
        const api={
            channel(name,{config:{presence={}}={}}={}){
                if(mine.has(name))return mine.get(name);
                const handlers=[],me={key:presence.key,meta:null,ch:null};
                let state={},joined=false,left=false,status;
                const list=()=>channels.get(name)||channels.set(name,new Set()).get(name);
                const metas=()=>{const o={};for(const c of list())if(c.meta)o[c.key]=[c.meta];return o;};
                const fire=(kind,event,arg)=>{for(const h of handlers)if(h.kind===kind&&h.event===event)h.cb(arg);};
                const watching=()=>handlers.some(h=>h.kind==='presence');
                me.fire=fire;me.receive=next=>{const old=state;state=next;for(const key in old)if(!next[key])fire('presence','leave',{key});fire('presence','sync');};
                me.watching=watching;
                const spread=()=>{const now=metas();for(const c of list())if(c.watching()){count.presence++;later(()=>list().has(c)&&c.receive(now),latency);}};
                const ch=me.ch={
                    on(kind,{event},cb){handlers.push({kind,event,cb});return ch;},
                    subscribe(cb=()=>{}){
                        if(status)throw new Error('второй subscribe: '+name);
                        status=cb;count.joins++;
                        later(()=>{if(left)return;joined=true;list().add(me);cb('SUBSCRIBED');if(watching()){count.presence++;later(()=>!left&&me.receive(metas()),latency);}},latency);
                        return ch;
                    },
                    track(meta){me.meta=meta;count.presence++;if(joined)spread();},
                    untrack(){me.meta=null;if(joined)spread();},
                    unsubscribe(){
                        left=true;if(mine.get(name)===ch)mine.delete(name);
                        if(list().delete(me)&&me.meta){me.meta=null;spread();}
                        return new Promise(ok=>later(()=>ok('ok'),latency));
                    },
                    presenceState:()=>state,
                    // обрыв связи и возвращение через back мс
                    cut(back){joined=false;const was=me.meta;list().delete(me);if(was)spread();status('CHANNEL_ERROR');
                        if(back!==undefined)later(()=>{if(left)return;joined=true;list().add(me);count.joins++;me.meta=null;status('SUBSCRIBED');},back);},
                    send({event,payload}){
                        if(!joined)throw new Error('отправка мимо канала '+name);
                        const n=list().size,size=JSON.stringify(payload).length;
                        count.broadcast+=n;count.bytes+=n*size;byChannel[name]=(byChannel[name]||0)+n;events[event]=(events[event]||0)+n;
                        if(deliver)for(const c of list())if(c!==me)later(()=>list().has(c)&&c.fire('broadcast',event,{payload}),latency);
                    }
                };
                mine.set(name,ch);return ch;
            },
            removeChannel:ch=>ch.unsubscribe(),
            removeAllChannels(){return Promise.all([...mine.values()].map(c=>c.unsubscribe()));},
            get list(){return [...mine.values()];},
            from:()=>({select:()=>({eq:()=>({maybeSingle:async()=>({data:null,error:new Error('стенд без базы')})})})})
        };
        return api;
    }
    // Настоящие часы не нужны: шагаем от события к событию, давая промисам закончиться.
    async function run(ms,every=0,tick=()=>{}){
        const end=clock+ms;let next=every?clock+every:Infinity;
        while(clock<end){
            const t=Math.min(end,next,queue[0]?.t??Infinity);clock=t;
            let some=false;
            while(queue[0]?.t<=t){pop()();some=true;}
            if(some)await new Promise(setImmediate);
            if(t===next){tick(clock);next+=every;await new Promise(setImmediate);}
        }
    }
    return {later,random,client,run,count,byChannel,events,channels,get clock(){return clock;}};
}

// Настоящий net.js каждого игрока (без графики и базы). live=false — как до 22.12.2026.
function createPlayers(sim,{live=true}={}){
    const el=()=>new Proxy({style:{},dataset:{},classList:{toggle(){}}},{get:(o,k)=>k in o?o[k]:()=>undefined,set:(o,k,v)=>(o[k]=v,true)});
    const sink={append(){},classList:{toggle(){}}};
    const ctx=vm.createContext({console:{...console,warn(){}},URLSearchParams,JSON,performance:{now:()=>sim.clock},setInterval(){},setTimeout:sim.later,
        location:{search:'',origin:'',pathname:''},document:{createElement:el,head:sink,body:sink,hidden:false},addEventListener(){},supabase:{},
        PersonLook:{clean:l=>l}});
    ctx.window=ctx;
    if(live)vm.runInContext(read('net-live.js'),ctx,{filename:'net-live.js'});
    if(live)vm.runInContext(read('net-crowd.js'),ctx,{filename:'net-crowd.js'});
    vm.runInContext(read('net.js'),ctx,{filename:'net.js'});
    const look={base:'mark',hair:'x'.repeat(900)},players=[];   // размер внешности из редактора
    function add(at={},opts={}){
        const p={x:0,y:0,z:0,yaw:0,anim:'idle',rate:24,model:'mark',...at};
        ctx.Account={client:sim.client(),signedIn:false};
        const loaded=[];
        const net=ctx.createNet({},{add(){},remove(){}},{earth:{},furniture:{},floor:()=>0,names:{mark:'Марк'},look:()=>look,self:()=>p,
            loadResident:async(m,l)=>{loaded.push(l);return new Promise(()=>{});},...opts});
        const q={self:p,net,client:ctx.Account.client,loaded};players.push(q);return q;
    }
    // Все идут по кругу; share — доля идущих.
    function step(dt,share=1){
        players.forEach((q,i)=>{
            if(i*37%100<share*100){const a=sim.clock/3000+i;q.self.x=(q.x0??=q.self.x)+4*Math.cos(a);q.self.z=(q.z0??=q.self.z)+4*Math.sin(a);q.self.yaw=a%6;q.self.anim='walk';}
            q.net.update(dt);
        });
    }
    return {ctx,add,step,players};
}

async function measure(n,{live=true,share=1,city=false,seconds=10,spread=5000}={}){
    const sim=createSim({deliver:live}),P=createPlayers(sim,{live});
    const at=city?{x:60,z:5}:{};
    for(let i=0;i<n;i++)sim.later(()=>P.add(at),live?sim.random()*spread:0);
    const tick=()=>P.step(1/60,share);
    await sim.run(live?spread+8000:500,1000/60,tick);
    const entry={...sim.count};
    const a={...sim.count};await sim.run(seconds*1000,1000/60,tick);
    const sizes=[...sim.channels].filter(([k,s])=>k.startsWith('live:')&&s.size).map(([,s])=>s.size);
    return {n,perSecond:Math.round((sim.count.broadcast-a.broadcast+sim.count.presence-a.presence)/seconds),
        kbPerPlayer:+((sim.count.bytes-a.bytes)/seconds/n/1024).toFixed(1),entryPresence:entry.presence,joins:entry.joins,copies:sizes.length,biggest:Math.max(0,...sizes)};
}
module.exports={createSim,createPlayers,measure};
if(require.main===module)(async()=>{
    for(const n of process.argv[2]?[+process.argv[2]]:[16,100,1000]){
        const seconds=n>=1000?3:10;
        for(const share of [1,.4]){
            console.log(n,'идут',share*100+'%','ДО   ',JSON.stringify(await measure(n,{live:false,share,seconds:n>=1000?1:5})));
            const t=Date.now();console.log(n,'идут',share*100+'%','ПОСЛЕ',JSON.stringify(await measure(n,{share,city:true,seconds})),Date.now()-t+' мс');
        }
    }
})();
