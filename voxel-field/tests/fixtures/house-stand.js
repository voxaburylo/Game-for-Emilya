'use strict';
// Настоящий net.js и сервер участков в памяти: несколько устройств, обрывы связи, закрытие игры.
// NET_JS=<файл> — проверить другую версию net.js.
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const copy=v=>v&&JSON.parse(JSON.stringify(v)),tick=()=>new Promise(r=>setImmediate(r));
const SOFA='riverside.walk.furniture.v1';
// ---------- дом по участкам: настоящий net.js и сервер в памяти ----------
const source=fs.readFileSync(process.env.NET_JS||path.join(__dirname,'../../walk/net.js'),'utf8'),lots=[{id:'m',x0:0,x1:50,z0:0,z1:50},{id:'o',x0:100,x1:150,z0:0,z1:50}];
const cell=(x,z)=>({x,z,type:'foundation'}),kinds=['landscape','walls','furniture','orchard','beds'];
function server(functions=true){
    const s={rooms:{},row:{},saves:[],rowWrites:0,rev:0,functions,wire:[]};
    s.parts=room=>s.rooms[room]||={};
    s.rpc=(who,plots)=>async(name,a)=>{
        if(!s.functions)return {error:{code:'PGRST202',message:'schema cache'}};
        const p=s.parts(a.p_room);
        if(name==='house_read')return {data:copy(Object.fromEntries(Object.entries(p).filter(([k,v])=>v.rev>(a.p_known[k]||0)&&(!a.p_only||a.p_only.includes(k)))))};
        s.saves.push({who,room:a.p_room,ids:Object.keys(a.p_parts),land:!!a.p_land});
        const out={revs:{},refused:[],land:null};
        for(const [k,data] of Object.entries(a.p_parts))if(!plots.includes(k))out.refused.push(k);
            else{p[k]={rev:++s.rev,data:copy(data)};out.revs[k]=s.rev;}
        if(a.p_land){if((p.land?.rev||0)!==a.p_land_rev)out.land=copy(p.land);else{p.land={rev:++s.rev,data:copy(a.p_land)};out.revs.land=s.rev;}}
        return {data:out};
    };
    return s;
}
function game(db,{who='a',plots=['m'],room='riverside',home=room,values=new Map(),known=true}={}){
    const store={getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,String(v)),removeItem:k=>values.delete(k)};
    const saved=JSON.parse(values.get('test.earth')||'{"l":[],"w":[]}'),visiting=home!==room;
    const at=o=>o.x+','+o.z+(o.axis?','+o.axis:'');
    const earth={unfit:new Set(),landscape:new Map((visiting?[]:saved.l).map(b=>[at(b),b])),walls:new Map((visiting?[]:saved.w).map(b=>[at(b),b])),
        touch(){if(!visiting)values.set('test.earth',JSON.stringify({l:[...earth.landscape.values()],w:[...earth.walls.values()]}));}};
    let now=1e6,seq=0,connect;const jobs=new Map(),on={};
    const link={up:true,loseReply:false},events={},doc={hidden:false,visibilityState:'visible'};
    const channel={on(k,o,f){on[o.event]=f;},track(){},subscribe(f){connect=f;},send(m){if(m.event==='house'&&link.up)for(const g of db.wire)if(g!==self&&g.link.up)g.on.house({payload:copy(m.payload)});}};
    const client={channel:()=>channel,rpc:async(name,a)=>{
        if(!link.up)return {error:{message:'Failed to fetch'}};
        const out=await db.rpc(who,plots)(name,a);
        if(link.loseReply&&name==='house_save'){link.loseReply=false;return {error:{message:'Failed to fetch'}};}
        return out;},from:()=>({select:()=>({eq:(k,id)=>({maybeSingle:async()=>({data:db.row[id]&&{data:copy(db.row[id])}})})}),
        upsert:async r=>{db.row[r.id]=copy(r.data);db.rowWrites++;return {};}})};
    const el=()=>({style:{},setAttribute(){},append(){},remove(){}});
    const ctx=vm.createContext({window:{},URLSearchParams,location:{search:''},localStorage:store,Math,JSON,console:{warn(){}},Date:class extends Date{static now(){return now;}},
        document:{createElement:el,head:{append(){}},body:{append(){}},addEventListener(k,f){(events[k]||=[]).push(f);},get hidden(){return doc.hidden;},get visibilityState(){return doc.hidden?'hidden':'visible';}},addEventListener:(k,f)=>{(events[k]||=[]).push(f);},wallKey:(x,z,a)=>x+','+z+','+a,
        setInterval:(f,ms)=>jobs.set(++seq,{f,ms,at:now+ms}),setTimeout:(f,ms)=>{jobs.set(++seq,{f,at:now+ms});return seq;},clearTimeout:n=>jobs.delete(n),
        HomeHood:known?{room,home,visiting}:undefined,Account:{client,signedIn:true,id:who},supabase:{},
        Homestead:{server:true,loaded:true,load:async()=>{},mine:new Set(visiting?[]:plots),lots}});
    vm.runInContext(source,ctx);
    const furniture={storage:visiting?'guest.furniture':SOFA,reload:async()=>{}};
    ctx.createNet(null,null,{earth,cottage:{refreshWalls(){}},furniture});
    const fire=k=>{for(const f of events[k]||[])f();};
    const self={on,link,fire,hide(v){doc.hidden=v;fire('visibilitychange');},connect:s=>connect(s),save:last=>ctx.walkSaveHouse(last),drop(b){earth.landscape.delete(at(b));earth.touch();},earth,values,put(b){earth.landscape.set(at(b),b);earth.touch();},items:()=>JSON.parse(values.get(furniture.storage)||'[]'),setItems:l=>values.set(furniture.storage,JSON.stringify(l)),
        async run(ms){for(const end=now+ms;;){
            const next=[...jobs].filter(([,j])=>j.at<=end).sort((a,b)=>a[1].at-b[1].at)[0];
            if(!next){now=end;return;}
            now=next[1].at;if(next[1].ms)next[1].at+=next[1].ms;else jobs.delete(next[0]);
            next[1].f();for(let i=0;i<12;i++)await tick();
        }}};
    db.wire.push(self);
    return (async()=>{await connect('SUBSCRIBED');await self.run(8000);return self;})();
}
const built=db=>Object.values(db.parts('riverside')).flatMap(p=>(p.data.landscape||[]).map(b=>b.x)).sort((a,b)=>a-b);
module.exports={server,game,cell,kinds,built};
