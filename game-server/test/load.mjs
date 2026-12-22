// Нагрузка: node test/load.mjs [игроков=100] [секунд=15]. Каждый идёт и шлёт позицию 8 раз/с.
import {readFileSync,readdirSync} from 'node:fs';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {startServer,join} from './dev.mjs';
const require=createRequire(createRequire(import.meta.url).resolve('miniflare'));
const Socket=require('ws');   // легче встроенного WebSocket
const n=+process.argv[2]||100,seconds=+process.argv[3]||15,wait=ms=>new Promise(ok=>setTimeout(ok,ms));
const server=await startServer(8798);
// Процессор: сам workerd этого запуска (по рабочей папке и порту).
const root=fileURLToPath(new URL('..',import.meta.url)).replace(/\/$/,'');
const workers=readdirSync('/proc').filter(p=>/^\d+$/.test(p)).filter(p=>{try{const c=readFileSync('/proc/'+p+'/cmdline','utf8');return c.includes(root)&&/workerd\0serve/.test(c);}catch{return false;}});
const stat=()=>workers.reduce((a,p)=>{try{const s=readFileSync('/proc/'+p+'/stat','utf8').split(') ')[1].split(' ');return a+(+s[11]+ +s[12])*10;}catch{return a;}},0);
const rss=()=>workers.reduce((a,p)=>{try{return a+ +readFileSync('/proc/'+p+'/status','utf8').match(/VmRSS:\s+(\d+)/)[1]/1024;}catch{return a;}},0);
let inn=0,inBytes=0,out=0,outBytes=0,lag=[],lost=0,on=false;
const start=performance.now(),list=[],failed=[];
for(let i=0;i<n;i++){
    const c=join(server.ws,{id:'p'+i,Socket});list.push(c);
    c.on=(m,data)=>{if(!on)return;out++;outBytes+=data.length;if(m.e==='tick')for(const p of m.d)if(p.id!==c.id&&Math.random()<.02)lag.push(performance.now()-p.t);};
    c.ready.catch(e=>failed.push(e.message));
    if(i%20===19)await wait(50);
}
await Promise.allSettled(list.map(c=>c.ready));
const entry=performance.now()-start,sizes={};for(const c of list)sizes[c.copy]=(sizes[c.copy]||0)+1;
const body=i=>({x:+(i*.37%300).toFixed(2),y:9.3,z:4.51,yaw:1.57,anim:'walk',rate:24,model:'mark',social:1,name:'Игрок '+i,t:performance.now()});
const timers=list.map((c,i)=>setInterval(()=>{if(c.closed)return;const s=JSON.stringify({e:'pos',d:body(i)});c.ws.send(s);if(on){inn++;inBytes+=s.length;}},120+i%7));
await wait(3000);
const cpu=stat(),t=performance.now(),own=process.cpuUsage();on=true;await wait(seconds*1000);on=false;
const real=(performance.now()-t)/1000,mine=process.cpuUsage(own);lost=list.filter(c=>c.closed).length;
lag.sort((a,b)=>a-b);const q=k=>Math.round(lag[Math.floor(lag.length*k)]);
console.log(JSON.stringify({игроков:n,копий:Object.keys(sizes).length,вКопии:Math.max(...Object.values(sizes)),не_вошли:failed.length,отключены:lost,вход_с:+(entry/1000).toFixed(1),
    сервер_ядер:+((stat()-cpu)/1000/real).toFixed(2),память_МБ:Math.round(rss()),клиенты_ядер:+((mine.user+mine.system)/1e6/real).toFixed(2),
    входящих_с:Math.round(inn/real),исходящих_с:Math.round(out/real),входящий_КБс:Math.round(inBytes/real/1024),исходящий_КБс:Math.round(outBytes/real/1024),
    на_игрока_КБс:+(outBytes/real/1024/n).toFixed(1),задержка_мс:{p50:q(.5),p95:q(.95),p99:q(.99)}}));
timers.forEach(clearInterval);server.stop();setTimeout(()=>process.exit(),500);
