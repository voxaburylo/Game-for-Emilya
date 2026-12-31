// Сценарии стенда сохранений: PGLITE=<папка с node_modules> node voxel-field/tools/save-stand/play.mjs <сценарий> [порт] [папка другой версии игры]
//   old   — дом построен старой версией (папка), открыт этой: на том же и на новом устройстве;
//   guest — гость на двух устройствах, телефон без связи;  account — то же под одним ником;
//   duo   — двое с аккаунтами строят одновременно и видят друг друга;  race — гонка по сети вдвоём.
import * as S from './stand.mjs';import path from 'node:path';import {setTimeout as pause} from 'node:timers/promises';
const HERE=path.resolve(import.meta.dirname,'../..'),[,,what='account',port='8150',other='']=process.argv,J=JSON.stringify,T0=Date.now();
const site={root:process.env.GAME||HERE},srv=await S.serve(site,+port),db=await S.database(['Лисичка','Котик']),rt=S.realtime();
let bad=0;const say=(...a)=>console.log(((Date.now()-T0)/1000|0)+'с',...a);
const check=(title,ok,more='')=>{if(!ok)bad++;say(ok?'✓':'✗',title,ok?'':more);};
const signed=n=>({'riverside.account':J(S.session(db,n)),'riverside.nick':db.nicks[n-1]});
const plot=(n,id)=>db.admin('insert into public.home_plots(room,plot,owner) values($1,$2,$3)',['riverside',id,S.uid(n)]);
const join=async(name,store)=>{const d=await S.device(await S.browser(),db,rt,{port:+port,name,store});await d.open();if(process.env.DEBUG)(async()=>{for(;;){await pause(4000);say(name,await d.page.evaluate(()=>[document.readyState,!!globalThis.walkEarth,!!globalThis.walkResident,globalThis.Homestead?.loaded,document.getElementById('net-badge')?.textContent,document.querySelector('dialog[open]')?.className||'']).catch(e=>e.message.slice(0,80)),db.log.slice(-5).join());}})();await d.ready();await d.settled();say(name,'в игре');return d;};
const again=async d=>{await d.open();await d.ready();await d.settled();};
const until=async(title,ok,ms=60000)=>{const t=Date.now();let v;while(Date.now()-t<ms){v=await ok();if(v===true)break;await pause(700);}check(title,v===true,J(v));};
// Комната настоящим инструментом стройки; вещи — в сохранение мебели, как их пишет игра.
const room=(d,dx=0,w=5)=>d.page.evaluate(([dx,w])=>{const e=walkEarth,s=Homestead.spawn(),A={x:s.x-3+dx,z:s.z-3},B={x:s.x-3+dx+w,z:s.z+2};
    e.family.coins=Math.max(e.family.coins,5000);return ['foundation','walls'].map(p=>e.buildRoom(A,B,undefined,p).reason||'ok').join();},[dx,w]);
const things=(d,f)=>d.page.evaluate(f=>{const key='riverside.walk.furniture.v1',s=Homestead.spawn(),list=JSON.parse(localStorage.getItem(key)||'[]');
    localStorage.setItem(key,JSON.stringify([...list.filter(i=>!f.drop?.includes(i.id)),...(f.add||[]).map(([id,x,z])=>({id,x:s.x+x,z:s.z+z,rot:0,paid:1}))]));},f);
const names=h=>h.мебель.map(k=>k.split(',')[0]).sort().join(' '),same=(a,b)=>['пол','стены','мебель'].every(k=>J(a[k])===J(b[k])),brief=h=>J({пол:h.пол.length,стены:h.стены.length,мебель:h.мебель,монеты:h.монеты});
const BED='GothicBed_01',SOFA='painted_wooden_sofa',CHAIR='WoodenChair_01';

const plays={
    async old(){
        await plot(1,'home-1-0');site.root=path.join(other,'voxel-field');
        const d=await join('старая версия',signed(1));say(await room(d));
        await d.page.evaluate(()=>{const k=[...walkEarth.walls.keys()].find(k=>k.startsWith('x:')),[x,z]=k.slice(2).split(',').map(Number);localStorage.setItem('riverside.walk.furniture.v1',JSON.stringify([{id:'door_oak_panel',x,z:z-.5,rot:0,wall:[k],paid:1}]));});
        await things(d,{add:[[BED,-1.5,0],[SOFA,1,1]]});await d.settled();await again(d);
        const a=await d.house();say(brief(a));site.root=HERE;await again(d);const c=await d.house();
        check('то же устройство: дом тот же',a.пол.length===36&&a.мебель.length===3&&same(a,c),brief(c));check('монеты на месте',Math.abs(a.монеты-c.монеты)<100,a.монеты+' → '+c.монеты);
        await d.ctx.close();
        const n=await S.device(await S.browser(),db,rt,{port:+port,name:'новое устройство'});await n.open();await n.page.waitForSelector('.account-box input');
        await n.page.fill('.account-box input[name=nick]','лисичка');await n.page.fill('.account-box input[name=password]','secret1');await n.page.click('.account-box button[type=submit]');
        // После входа игра может один раз перезагрузиться с прогрессом с сервера.
        await n.page.waitForFunction(()=>localStorage.getItem('riverside.account'),null,{timeout:30000});await pause(3000);await n.ready();await n.settled();
        const e=await n.house();check('новое устройство, вход по нику и паролю: дом тот же',same(a,e),brief(e));check('и монеты',Math.abs(c.монеты-e.монеты)<100,c.монеты+' → '+e.монеты);
        return [d,n];
    },
    async guest(){return two({'riverside.account.guest':'1','riverside.nick':'Гость','riverside.walk.homeplot.v1':J({mine:['home-1-0'],home:'home-1-0'})},false);},
    async account(){await plot(1,'home-1-0');return two(signed(1),true);},
    async race(){
        await plot(1,'home-1-0');await plot(2,'home-2-0');
        const both=[await join('Лисичка',signed(1)),await join('Котик',signed(2))],all=f=>Promise.all(both.map(f));
        await all(d=>d.page.evaluate(()=>{globalThis.log=[];for(const k of ['countdown','go','end'])addEventListener('riverside:race-'+k,e=>log.push([k,(e.detail.places||[]).map(p=>[p.place,p.name,p.ms,p.me])]));walkTravel(raceGate.back.x,raceGate.back.z);}));
        await until('оба на автодроме',async()=>(await all(d=>d.page.evaluate(()=>!RaceTrack.away&&RaceTrack.ready))).every(Boolean));
        await all(d=>d.page.evaluate(()=>RaceTrack.begin('ring','online')));
        const state=()=>all(d=>d.page.evaluate(()=>[RaceNet.state,RaceNet.racers.length,RaceNet.cars.length,log.length,walkAutos.car?.model||'пешком']));
        await until('старт дан обоим, каждый видит машину соперника',async()=>{const v=await state();return v.every(a=>a[0]==='racing'&&a[1]===2&&a[2]===1)||v;});
        // Один трогается: второй видит, что его машина уехала.
        const rival=()=>both[1].page.evaluate(()=>{const c=RaceNet.cars[0];return c&&[c.x,c.z];}),from=await rival();
        await both[0].page.keyboard.down('ArrowUp');await until('соперник видит, как машина едет',async()=>{const v=await rival();return v&&Math.hypot(v[0]-from[0],v[1]-from[1])>5||[from,v];},30000);await both[0].page.keyboard.up('ArrowUp');
        await both[0].page.evaluate(()=>RaceNet.finish(61000));await both[1].page.evaluate(()=>RaceNet.finish(64000));
        await until('финиш: места у обоих одинаковые',async()=>{const v=await all(d=>d.page.evaluate(()=>log.find(e=>e[0]==='end')?.[1].map(p=>p.slice(0,3))));return !!v[0]&&v[0].length===2&&v[0][0][1].startsWith('Лисичка')&&J(v[0])===J(v[1])||v;});
        say('сообщений через сервер',Object.fromEntries(rt.got));
        return both;
    },
    async duo(){
        await plot(1,'home-1-0');await plot(2,'home-2-0');
        const a=await join('Лисичка',signed(1)),c=await join('Котик',signed(2));
        say(await Promise.all([room(a),room(c)]));await Promise.all([things(a,{add:[[BED,-1,0]]}),things(c,{add:[[SOFA,-1,0]]})]);await Promise.all([a.settled(),c.settled()]);
        const full=async d=>{const h=await d.house();return h.пол.length===72&&names(h)===[BED,SOFA].sort().join(' ')||brief(h);};
        await until('Лисичка видит оба дома',()=>full(a));await until('Котик видит оба дома',()=>full(c));
        await Promise.all([a,c].map((d,i)=>d.page.evaluate(i=>{walkResident.position.x=-24+i*2;walkResident.position.z=40;},i)));
        const sees=(d,n)=>d.page.evaluate(n=>riversidePeople().some(p=>p.name.startsWith(n))||riversidePeople().map(p=>p.name),n);
        await until('Лисичка видит Котика',()=>sees(a,'Котик'));await until('Котик видит Лисичку',()=>sees(c,'Лисичка'));
        await again(c);check('после перезахода Котика всё на месте',await full(c)===true);
        return [a,c];
    }
};
async function two(store,parks){
    const phone=await join('телефон',store);say(await room(phone));await things(phone,{add:[[BED,-1,0],[SOFA,1,1]]});await phone.settled();
    if(parks)await phone.page.evaluate(()=>Progress.saveAll());
    phone.off();await things(phone,{add:[[CHAIR,0,2]]});say('телефон без связи: купил стул');await pause(3000);
    const tablet=await join('планшет',store),h=await tablet.house();check('планшет: дом пришёл',h.пол.length===36&&h.мебель.length===2,brief(h));
    await things(tablet,{drop:[SOFA],add:[[SOFA,2,-2]]});say('планшет: переставил диван, пристроил комнату',await room(tablet,6,3));await tablet.settled();
    phone.on();say('связь вернулась');
    const want=[BED,CHAIR,SOFA].sort().join(' '),good=async d=>{const h=await d.house();return h.пол.length===60&&names(h)===want||brief(h);};
    await until('планшет: дом с правками обоих',()=>good(tablet),90000);
    if(parks)await until('телефон остановлен: играют на планшете',async()=>await phone.page.locator('#game-parked').count()===1||'играет',90000);
    else await until('телефон: дом с правками обоих',()=>good(phone));
    await tablet.ctx.close();await again(phone);await until('телефон после перезахода: всё на месте',()=>good(phone));
    return [phone,tablet];
}
const used=await plays[what]();
say('ошибки:',used.flatMap(d=>d.errors),'запросы наружу (остановлены):',[...new Set(used.flatMap(d=>d.leaks))]);
for(const d of used)await d.ctx.browser().close();srv.close();say(bad?'ПЛОХО: '+bad:'ВСЁ ХОРОШО');process.exit(bad?1:0);
