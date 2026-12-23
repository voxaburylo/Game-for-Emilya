'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const THREE=require('../walk/three.min.js');
const read=name=>fs.readFileSync(require.resolve('../walk/'+name+'.js'),'utf8');
const Talk=vm.runInNewContext(read('social')+'\nSocialTalk');

test('Гости и выбор персонажа используют один список имён, старый ключ elina сохраняется',()=>{
    const names=Object.freeze({elina:'Эмилия',mark:'Марк'});
    const live=vm.runInNewContext(read('social')+'\nSocialTalk',{ResidentChoice:{names}});
    assert.equal(live.residents,names);
    assert.equal(Talk.residents.elina,names.elina);
});

test('Луч выбирает конкретного собеседника, учитывает рост, заслон и видимость',()=>{
    const target=(x,z,height)=>({height,body:{visible:true,position:new THREE.Vector3(x,0,z)}});
    const far=target(0,4,1.76),near=target(0,2,1.2),side=target(.65,1,1.76);
    const ray=new THREE.Ray(new THREE.Vector3(0,.85,0),new THREE.Vector3(0,0,1));
    assert.equal(Talk.pick(THREE,ray,[side,far,near]),near);
    assert.equal(Talk.pick(THREE,ray,[near,far,side]),near);
    assert.equal(Talk.pick(THREE,ray,[near,far],1),null);
    ray.origin.y=1.56;
    assert.equal(Talk.pick(THREE,ray,[near,side,far]),far);
    far.body.visible=false;
    assert.equal(Talk.pick(THREE,ray,[near,side,far]),null);
});

test('Радость относится к гостю и переживает перезапуск. Повтор и верхняя граница',()=>{
    let now=1000000;
    const data=new Map(),open=()=>Talk.guestMood({getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v)},()=>now);
    const a=open();
    assert.equal(a.act('mark','joke'),12);
    const b=open();
    assert.equal(b.joy('mark'),67);
    assert.equal(b.joy('lina'),55);
    assert.equal(b.act('mark','joke'),0);
    assert.equal(b.act('mark','cheer'),10);
    for(const kind of ['wave','praise','thanks','talk','riddle'])b.act('mark',kind);
    assert.equal(b.joy('mark'),100);
    assert.equal(b.act('mark','joke'),0);
    assert.equal(open().joy('lina'),55);
    now+=7200000;
    assert.ok(b.joy('mark')>55&&b.joy('mark')<100);
    assert.equal(b.act('mark','joke'),12);
    assert.equal(data.size,1);
});

test('При закрытом хранилище игра остаётся доступной',()=>{
    const fail=()=>{throw Error('no storage');};
    const moods=Talk.guestMood({getItem:fail,setItem:fail});
    assert.equal(moods.act('elina','praise'),8);
    assert.equal(moods.joy('elina'),63);
});

test('Подтверждение привязано к игроку и реплике, отмена, просрочка и повторы безопасны',()=>{
    const packets=[],received=[],replies=[];
    let now=10000,near=true;
    const link=Talk.connect({now:()=>now,send:(id,p)=>packets.push(p),find:id=>near&&id,
        receive:(...args)=>{received.push(args);return 6;},confirm:(...args)=>replies.push(args)});
    link.say('a','wave',0);
    const msg={ack:true,seq:packets[0].seq,delta:6};
    link.incoming('b',msg);
    link.incoming('a',{...msg,delta:101});
    assert.equal(replies.length,0);
    link.incoming('a',msg);link.incoming('a',msg);
    assert.deepEqual(replies,[['a','wave',6]]);
    link.say('a','joke',1);link.cancel();
    link.incoming('a',{...msg,seq:2});
    link.say('a','joke',0);now+=7000;link.incoming('a',{...msg,seq:3});
    assert.equal(replies.length,1);
    const joke={kind:'joke',variant:0,seq:20};
    near=false;link.incoming('b',joke);near=true;
    for(const bad of [{kind:'__proto__'},{kind:'custom'},{variant:-1},{seq:NaN}])link.incoming('b',{...joke,...bad});
    assert.equal(received.length,0);
    link.incoming('b',joke);link.incoming('b',{...joke,seq:21});now+=3000;link.incoming('b',joke);
    assert.deepEqual(received,[['b','joke',Talk.actions.joke.lines[0][0]]]);
});

// Три изолированных экземпляра net.js и mood.js. Канал в памяти рассылает
// каждый пакет всем остальным, как broadcast. Нет сервера, БД и таймеров.
test('Шутка меняет Mood адресата, третий игрок не получает эффект или реплику',async()=>{
    const room=[],traffic=[];
    function player(model,x){
        const events={},out=[],inbox=[];
        const channel={track(){},subscribe:cb=>cb('SUBSCRIBED'),on:(kind,{event},cb)=>{events[event]=cb;},
            send({event,payload}){
                if(event==='social')traffic.push(payload);
                for(const peer of room)if(peer!==events)peer[event]?.({payload:{...payload}});
            }};
        room.push(events);
        const pen={measureText:()=>({width:80}),beginPath(){},roundRect(){},fill(){},fillText(){}};
        const el=()=>({append(){},setAttribute(){},replaceChildren(){},getContext:()=>pen});
        const ctx=vm.createContext({URLSearchParams,location:{search:''},window:{},setInterval(){},addEventListener(){},
            document:{createElement:el,head:el(),body:el()},performance:{now:()=>2000},supabase:{},MutationObserver:class{observe(){}},
            Account:{client:{channel:()=>channel,from:()=>({select:()=>({eq:()=>({maybeSingle:()=>new Promise(()=>{})})})})}}});
        vm.runInContext(read('net-crowd')+'\n'+read('net')+'\n'+read('mood'),ctx);
        const net=ctx.createNet(THREE,new THREE.Scene(),{earth:{},furniture:{},floor:()=>0,names:Talk.residents,
            loadResident:async()=>({body:new THREE.Group(),height:1.76,play(){}}),
            self:()=>({x,y:0,z:0,yaw:0,anim:'idle',rate:24,model})});
        const joy=()=>Math.round(ctx.Mood.joy);
        const link=Talk.connect({send:net.sendSocial,find:id=>net.socialTargets().find(t=>t.pid===id),
            receive(t,kind,line){
                inbox.push(line);
                const before=joy();ctx.Mood.happen('social');return joy()-before;
            },confirm:(t,kind,gain)=>out.push([t.model,kind,gain])});
        net.onSocial(link.incoming);
        return {net,link,joy,out,inbox};
    }
    const a=player('resident',0),b=player('mark',1),c=player('lina',2);
    for(const p of [a,b,c])p.net.update(.1);
    await new Promise(resolve=>setImmediate(resolve));
    const mark=a.net.socialTargets().find(t=>t.model==='mark');
    a.link.say(mark.pid,'joke',1);
    assert.equal(b.joy(),66);assert.equal(c.joy(),60);
    assert.deepEqual(b.inbox,[Talk.actions.joke.lines[1][0]]);
    assert.deepEqual(c.inbox,[]);
    assert.deepEqual(a.out,[['mark','joke',6]]);
    assert.equal(traffic.length,2);
    assert.deepEqual(Object.keys(traffic[0]).sort(),['from','kind','seq','to','variant']);
    assert.deepEqual(Object.keys(traffic[1]).sort(),['ack','delta','from','seq','to']);
});
