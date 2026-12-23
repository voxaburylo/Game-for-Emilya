import {test,before,after} from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {generateKeyPair,exportJWK,SignJWT} from 'jose';
import {startServer,join} from './dev.mjs';
const wait=ms=>new Promise(ok=>setTimeout(ok,ms));
const uid=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const pos=(x,more={})=>({x,z:0,y:0,yaw:0,anim:'walk',model:'mark',name:'Лис',...more});
let server,fake,token,forged,hits=0;
before(async()=>{
    // «Supabase» на этом же компьютере: только открытый ключ проверки.
    const {publicKey,privateKey}=await generateKeyPair('ES256'),jwk={...await exportJWK(publicKey),kid:'1',alg:'ES256'};
    fake=http.createServer((q,r)=>{hits++;r.setHeader('content-type','application/json');r.end(JSON.stringify({keys:[jwk]}));});
    await new Promise(ok=>fake.listen(0,'127.0.0.1',ok));
    const url='http://127.0.0.1:'+fake.address().port,other=await generateKeyPair('ES256');
    const sign=(n,key=privateKey,exp='1h')=>new SignJWT({}).setProtectedHeader({alg:'ES256',kid:'1'}).setSubject(uid(n)).setIssuer(url+'/auth/v1').setAudience('authenticated').setIssuedAt().setExpirationTime(exp).sign(key);
    token=sign;forged=n=>sign(n,other.privateKey);
    server=await startServer(8797,{SUPABASE_URL:url});
});
after(()=>{server?.stop();fake?.close();});

test('16 человек в копии, 17-й — в следующую; ушёл один — место свободно',async()=>{
    const zone='home:full',list=[];
    for(let i=0;i<17;i++)list.push(await join(server.ws,{id:'f'+i,zone}).ready);
    assert.deepEqual([...new Set(list.slice(0,16).map(c=>c.copy))],[1]);
    assert.equal(list[16].copy,2);assert.equal(list[15].who.length,15);
    list[3].leave();await wait(300);
    assert.ok(list[0].got.some(m=>m.e==='out'&&m.id==='f3'));
    assert.equal((await join(server.ws,{id:'late',zone}).ready).copy,1);
    for(const c of list)c.leave();
});

test('Друзья вместе даже в полной копии; дружба — только взаимная и по настоящему токену',async()=>{
    const zone='home:pals',list=[];
    list.push(await join(server.ws,{id:'a',zone,token:await token(1),friends:[uid(2)]}).ready);
    for(let i=0;i<16;i++)list.push(await join(server.ws,{id:'g'+i,zone}).ready);
    const pal=await join(server.ws,{id:'b',zone,token:await token(2),friends:[uid(1)]}).ready;
    assert.equal(pal.copy,1);
    // Назвался другом сам, без взаимности.
    assert.equal((await join(server.ws,{id:'c',zone,token:await token(3),friends:[uid(1)]}).ready).copy,2);
    // Подделал токен второго игрока.
    assert.equal((await join(server.ws,{id:'d',zone,token:await forged(2),friends:[uid(1)]}).ready).copy,2);
});

test('Позиции — пачкой раз в 100 мс; чужим номером и аккаунтом не назваться; внешность помнит сервер',async()=>{
    const zone='home:pos',a=await join(server.ws,{id:'a',zone,token:await token(5)}).ready,b=await join(server.ws,{id:'b',zone}).ready;
    a.send('pos',{...pos(1),id:'b',uid:uid(9),look:{base:'mark'}});
    b.send('pos',{...pos(2),uid:uid(5)});
    await wait(400);
    const ticks=b.got.filter(m=>m.e==='tick'),all=ticks.flatMap(m=>m.d),mine=all.find(p=>p.x===1);
    a.send('pos',{...pos(1),name:'Лис',anim:'idle'});await wait(200);
    const last=b.got.filter(m=>m.e==='tick').at(-1).d[0];
    assert.deepEqual(last,{id:'a',anim:'idle'},'повторяет неизменное');
    assert.equal(mine.id,'a');assert.equal(mine.uid,uid(5));assert.equal(all.find(p=>p.x===2).uid,undefined);
    const c=await join(server.ws,{id:'c',zone}).ready;await wait(150);
    assert.deepEqual(c.got.find(m=>m.e==='tick').d.find(p=>p.id==='a').look,{base:'mark'});
    a.got.length=0;
    for(let i=0;i<10;i++){b.send('pos',pos(i));c.send('pos',pos(i));await wait(50);}
    await wait(200);
    const n=a.got.filter(m=>m.e==='tick').length;
    assert.ok(n>=4&&n<=8,'пачек за полсекунды: '+n);
    // Личное сообщение — только адресату.
    a.send('social',{to:'b',kind:'hi',from:'c'});await wait(150);
    assert.equal(b.got.find(m=>m.e==='social').d.from,'a');assert.ok(!c.got.some(m=>m.e==='social'));
    for(const bad of [{x:'1',z:0,yaw:0,model:'m'},{x:1e9,z:0,yaw:0,model:'m'},null,[1]])b.send('pos',bad);
    b.ws.send('не json');await wait(200);assert.equal(b.closed,0);
});

test('Слишком частого и слишком большого отключает, соседям не мешает',async()=>{
    const zone='home:rate',a=await join(server.ws,{id:'a',zone}).ready,b=await join(server.ws,{id:'b',zone}).ready;
    b.send('pos',{...pos(7),name:'x'.repeat(9000)});await wait(200);
    assert.ok(!a.got.some(m=>m.e==='tick'));
    for(let i=0;i<400;i++)b.send('pos',pos(i));
    await wait(600);
    assert.equal(b.closed,1008);assert.equal(a.closed,0);
});

test('Тот же игрок вернулся после обрыва — на своё место; чужой с его номером — нет',async()=>{
    const zone='home:back',a=await join(server.ws,{id:'a',zone}).ready,w=await join(server.ws,{id:'w',zone}).ready;
    const again=await join(server.ws,{id:'a',zone}).ready;await wait(200);
    assert.equal(again.copy,1);assert.ok(!w.got.some(m=>m.e==='out'),'сосед моргнул');
    const thief=join(server.ws,{id:'a',zone,key:'another-key'});thief.ready.catch(()=>{});await wait(300);
    assert.equal(again.closed,0);
    assert.equal((await fetch(server.url+'/live?zone=city&id=a&key=12345678')).status,426);
    assert.ok(hits<=2,'ключ Supabase запрошен '+hits+' раз');
});
