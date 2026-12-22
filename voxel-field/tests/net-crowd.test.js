'use strict';
// Толпа чужих игроков (net-crowd.js): очередь, пределы, освобождение, редкие сообщения сети.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {THREE,context}=require('../tools/actor-harness');
const read=f=>fs.readFileSync(path.join(__dirname,'../walk',f),'utf8');

function room({mobile=false,delay=null,friends=[],lods=null}={}){
    let now=1000;
    const events={},noop=()=>{},canvases=[],sent=[],channel={subscribe:fn=>{channel.start=fn;},track:noop,send:m=>{sent.push(m);},on:(k,{event},fn)=>{events[event]=fn;}};
    const pen={measureText:()=>({width:10}),beginPath:noop,roundRect:noop,fill:noop,fillText:noop};
    const scene=new THREE.Scene(),built=[],disposed=[],waiting=[];let together=0,most=0;
    const ctx=vm.createContext({URLSearchParams,location:{search:''},performance:{now:()=>now},Date:{now:()=>now},
        document:{createElement:tag=>{if(tag==='canvas')canvases.push(tag);return {getContext:()=>pen};},head:{append:noop},body:{append:noop}},
        window:{},setInterval:noop,addEventListener:noop,Account:{client:{channel:()=>channel}},supabase:{},console,
        PersonLook:{clean:l=>l},mobileGraphics:()=>mobile,
        createFriends:()=>({isFriend:uid=>friends.includes(uid),isBlocked:()=>false,friendIds:new Set(friends)}),
        createResidentGait:actor=>({update(dt,v){actor.paces.push(v);},reset(){}})});
    if(lods)ctx.ResidentLOD=lods;
    for(const f of ['net-crowd.js','net.js'])vm.runInContext(read(f),ctx);
    const player={x:0,y:0,z:0,yaw:0,anim:'idle',rate:24,model:'mark'};
    function loadResident(model,look){
        together++;most=Math.max(most,together);
        const mesh=new THREE.Mesh(new THREE.BufferGeometry(),new THREE.MeshBasicMaterial());mesh.castShadow=true;
        const body=new THREE.Group(),hips=new THREE.Bone();body.add(mesh,hips);
        const a={body,mesh,model,look,height:1.7,joints:{hips},paces:[],clips:[],play(n,r,dt){a.clips.push(n);},dispose(){disposed.push(a);}};
        const done=()=>{together--;scene.add(body);built.push(a);return a;};
        return delay?new Promise(ok=>waiting.push(()=>ok(done()))):Promise.resolve().then(done);
    }
    const shades=new Set();
    const net=ctx.createNet(THREE,scene,{earth:{},furniture:{},floor:()=>0,loadResident,self:()=>player,names:{mark:'М',lina:'Л'},
        shade:b=>{shades.add(b);return ()=>shades.delete(b);}});
    const tick=()=>new Promise(r=>setImmediate(r));
    return {net,scene,player,built,disposed,canvases,events,sent,channel,waiting,shades,crowd:net.crowd,get most(){return most;},
        send:(id,p={})=>events.pos({payload:{id,x:0,y:0,z:0,yaw:0,model:'mark',anim:'idle',rate:24,name:id,look:null,...p}}),
        leave:id=>events.leave({key:id}),
        async step(dt=.1,n=1){while(n--){now+=dt*1000;net.update(dt);await tick();}}};
}
// Толпа из n человек по прямой, i-й — в i метрах. Повторяем сообщения, чтобы никто не «ушёл».
async function crowd(r,n,rounds=8,extra=()=>({})){
    for(let k=0;k<rounds;k++){for(let i=1;i<=n;i++)r.send('p'+i,{x:i,...extra(i)});await r.step(.1,Math.max(4,Math.ceil(n/rounds)+1));}
}

test('Жителей собирают не больше трёх за раз, ближние и друзья первыми',async()=>{
    const uid='aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',r=room({delay:true,friends:[uid]});
    for(const [id,x] of [['far',30],['mid',12],['near',2]])r.send(id,{x,model:id==='near'?'lina':'mark'});
    r.send('other',{x:20});r.send('friend',{x:60,uid});
    await r.step(.4);
    while(r.waiting.length){assert.ok(r.waiting.length<=3);r.waiting.shift()();await r.step(.4);}
    await r.step(.1);
    assert.equal(r.most,3);assert.equal(r.built.length,5);
    // Первых троих начали собирать, как пришли; дальше друг издалека раньше остальных.
    assert.deepEqual(r.built.map(a=>a.body.position.x),[30,12,2,60,20]);
});

test('Мало людей — у всех полное тело на любом расстоянии, как раньше',async()=>{
    const r=room({mobile:true});
    await crowd(r,12,4,i=>({x:i*40}));
    const s=r.crowd.stats();
    assert.deepEqual([s.bodies,s.full,s.light],[12,12,0]);
    assert.ok(r.built.every(a=>a.mesh.castShadow&&a.joints.hips.userData.lodLight!==true));
});

test('Толпа из 100: пределы держатся, вблизи все полные, дальние — только на карте',async()=>{
    for(const mobile of [false,true]){
        const r=room({mobile});
        await crowd(r,100,10);
        const s=r.crowd.stats(),m=r.crowd.limits;
        assert.equal(s.bodies,m.bodies);assert.equal(s.full,m.full);assert.equal(s.light,m.bodies-m.full);
        assert.equal(r.net.people.length,100,'на карте видны все');
        assert.equal(r.built.length,m.bodies,'никого не собирали зря');
        for(const a of r.built){
            const light=a.body.position.x>m.full;
            assert.equal(a.mesh.castShadow,!light);assert.equal(!!a.joints.hips.userData.lodLight,light);
            assert.equal(r.shades.has(a.body),light);
        }
    }
});

test('На границе предела люди не мигают: шаг вперёд-назад не меняет состав',async()=>{
    const r=room({mobile:true});
    await crowd(r,40,8);
    const before=r.built.length;
    for(let k=0;k<20;k++){r.player.x=k%2?1.5:0;for(let i=1;i<=40;i++)r.send('p'+i,{x:i});await r.step(.4);}
    assert.equal(r.built.length,before);assert.equal(r.disposed.length,0);
    // А ушёл далеко — состав другой, старые освобождены.
    r.player.x=40;
    for(let k=0;k<20;k++){for(let i=1;i<=40;i++)r.send('p'+i,{x:i});await r.step(.4);}
    assert.ok(r.disposed.length>=12);
    assert.equal(r.crowd.stats().bodies,r.crowd.limits.bodies);
});

test('Собеседник и друг остаются с полным телом, даже если толпа стоит ближе',async()=>{
    const uid='aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',r=room({friends:[uid]});
    await crowd(r,60,8,i=>i===55?{uid}:i===50?{social:1}:{});
    assert.ok(r.built.some(a=>a.body.position.x===55),'друг виден');
    assert.ok(!r.built.some(a=>a.body.position.x===50));
    // Незнакомец из толпы заговорил со мной: у него сразу появляется полное тело.
    r.channel.start('SUBSCRIBED');await r.step(.2);
    r.events.social({payload:{to:r.sent.find(m=>m.event==='pos').payload.id,from:'p50'}});
    for(let k=0;k<4;k++){for(let i=1;i<=60;i++)r.send('p'+i,{x:i,social:1,...(i===55?{uid}:{})});await r.step(.4);}
    const guest=r.built.find(a=>a.body.position.x===50);
    assert.ok(guest?.body.parent&&guest.mesh.castShadow,'собеседник виден целиком');
    assert.equal(r.crowd.stats().bodies,r.crowd.limits.bodies);
});

test('Ушедшие освобождены целиком, плашка ника рисуется один раз',async()=>{
    const r=room();
    await crowd(r,16,4);
    assert.equal(r.canvases.length,16);
    for(let i=1;i<=16;i++)r.leave('p'+i);
    assert.equal(r.disposed.length,16);
    assert.equal(r.scene.children.length,0);
    await crowd(r,16,4);
    assert.equal(r.canvases.length,16,'те же ники — те же картинки');
    r.send('p1',{x:1,name:'Новый'});
    assert.equal(r.canvases.length,17);
    // Двести разных ников не копятся в памяти.
    for(let k=0;k<200;k++){r.send('n'+k,{x:1});await r.step(.05);await r.step(.05);r.leave('n'+k);}
    assert.ok(r.crowd.stats().names<=16+25,'картинок '+r.crowd.stats().names);
});

test('Ушёл, пока грузился: тело не остаётся на сцене и освобождено',async()=>{
    const r=room({delay:true});
    r.send('a',{x:2});r.leave('a');
    r.waiting.pop()();await r.step(.1);
    assert.equal(r.scene.children.length,0);assert.equal(r.disposed.length,1);
});

test('В толпе ждём внешность и не собираем человека дважды',async()=>{
    const r=room(),look={base:'mark',height:1.8};
    for(let i=1;i<=6;i++)r.send('p'+i,{x:i,look:undefined});
    await r.step(.1,6);
    const early=r.built.length;
    for(let i=1;i<=6;i++)r.send('p'+i,{x:i,look});
    await r.step(.1,20);
    assert.ok(early<=3,'раньше времени '+early);
    assert.ok(r.built.length<=6+early);
    assert.equal(r.crowd.stats().bodies,6);
});

// ---------- редкие сообщения ----------
async function run(every,{speed=5,fps=30,seconds=9,jitter=0,anim='run'}={}){
    const r=room();
    r.send('p',{anim});await r.step(1/fps);
    const a=r.built[0],speeds=[],back=[];
    let sent=0,next=every,at=0,last=a.body.position.x;
    for(let i=1;i<=seconds*fps;i++){
        const t=i/fps;
        if(t>=next){at=t;r.send('p',{anim,x:+(speed*t).toFixed(2)});sent++;next+=every+(sent%2?jitter:-jitter);}
        await r.step(1/fps);
        const x=a.body.position.x;
        if(t>seconds-every*3)speeds.push((x-last)*fps);
        back.push(x-last);last=x;
    }
    return {r,a,speeds,back,lag:speed*seconds-last};
}
for(const every of [.12,.5,1]){
    test('Бег чужого игрока ровный при сообщениях раз в '+every+' с',async t=>{
        const {speeds,back,lag,a}=await run(every);
        const lo=Math.min(...speeds),hi=Math.max(...speeds);
        t.diagnostic(`скорость ${lo.toFixed(2)}–${hi.toFixed(2)} м/с, отставание ${lag.toFixed(2)} м`);
        assert.ok(lo>4.2&&hi<5.8,`${lo}–${hi}`);
        assert.ok(Math.min(...back)>=-1e-6,'не едет назад');
        assert.ok(a.paces.slice(-10).every(v=>v>3.5),'ноги бегут, а не стоят');
    });
}
test('Разброс времени сообщений (±80 мс при 0,6 с) не останавливает бегущего',async()=>{
    const {speeds}=await run(.6,{jitter:.08});
    assert.ok(Math.min(...speeds)>3.2,'минимум '+Math.min(...speeds));
});
test('Перенос по карте и при редких сообщениях показан сразу, без пробежки через район',async()=>{
    const {r,a}=await run(1);
    r.send('p',{anim:'idle',x:-200});await r.step(.03);
    assert.equal(a.body.position.x,-200);
});
test('Остановился: доходит до места шагом и замирает, стойка не скользит',async()=>{
    const r=room();r.player.x=60;   // вдали играют готовые клипы
    r.send('p',{anim:'run'});await r.step(.05);
    const a=r.built[0];
    for(let k=1;k<=4;k++){r.send('p',{anim:'run',x:k*5});await r.step(.05,20);}
    r.send('p',{anim:'idle',x:23});
    let slides=0,last=a.body.position.x;
    for(let i=0;i<40;i++){await r.step(.05);const v=(a.body.position.x-last)/.05;last=a.body.position.x;if(v>.3&&a.clips.at(-1)==='idle')slides++;}
    assert.equal(slides,0);assert.equal(a.clips.at(-1),'idle');assert.ok(Math.abs(last-23)<.01);
});

test('Чужая машина едет ровно и при сообщениях раз в секунду',async t=>{
    vm.runInThisContext(read('vendor/snapshot-interpolation.min.js')+'\nglobalThis.Snap=Snap;');
    for(const every of [.12,.5,1]){
        let now=1e6;
        const ctx=vm.createContext({Math,Number,JSON,Object,Array,Date:{now:()=>now},performance:{now:()=>now},console,Snap:globalThis.Snap});
        vm.runInContext('globalThis.Snap=Snap;'+read('net-cars.js'),ctx);
        const DateNow=Date.now;Date.now=()=>now;
        try{
            const scene=new THREE.Scene(),cars=ctx.createNetCars(THREE,scene,{load:async()=>new THREE.Group(),dress(){},now:()=>now});
            const at=t=>ctx.packNetCar({model:'hatchback',x:10*t,y:0,z:0,q:{x:0,y:Math.SQRT1_2,z:0,w:Math.SQRT1_2},v:10});
            let next=0,last=null;const speeds=[];
            for(let i=0;i<30*20;i++){
                const s=i/30;now=1e6+s*1000;
                if(s>=next){cars.receive('a',JSON.parse(JSON.stringify(at(s))),null,now);next+=every;await null;await null;}
                cars.update(1/30);
                const x=cars.car('a').mesh?.position.x;
                if(s>13)speeds.push((x-last)*30);
                last=x;
            }
            const lo=Math.min(...speeds),hi=Math.max(...speeds);
            t.diagnostic(`раз в ${every} с: ${lo.toFixed(1)}–${hi.toFixed(1)} м/с`);
            assert.ok(lo>8.5&&hi<11.5,`раз в ${every} с: ${lo}–${hi}`);
        }finally{Date.now=DateNow;}
    }
});

test('Машин с моделью не больше предела, отъехавшая освобождается, а подъехавшая появляется',async()=>{
    const ctx=vm.createContext({Math,Number,JSON,Object,Array,Date,performance,console});
    vm.runInContext(read('net-cars.js'),ctx);
    const scene=new THREE.Scene();let allowed=new Set(['a']);
    const cars=ctx.createNetCars(THREE,scene,{load:async()=>new THREE.Group(),dress(){},allow:p=>allowed.has(p)});
    const raw=JSON.parse(JSON.stringify(ctx.packNetCar({model:'suv',x:1,y:0,z:0,v:0})));
    for(const p of ['a','b'])cars.receive(p,raw,null,Date.now());
    await new Promise(r=>setImmediate(r));cars.update(.1);
    assert.ok(cars.car('a').mesh);assert.equal(cars.car('b').mesh,null);
    allowed=new Set(['b']);cars.update(.1);await new Promise(r=>setImmediate(r));cars.update(.1);
    assert.equal(cars.car('a').mesh,null);assert.ok(cars.car('b').mesh);
    assert.equal(scene.children.length,1);
});

// ---------- освобождение настоящей модели ----------
test('actor.dispose освобождает сетки, кости и материалы жителя, но не общие картинки',async()=>{
    const a=await context.loadForestActor('resident',1.76,'mark'),b=await context.loadForestActor('resident',1.76,'mark');
    const parts=x=>{const g=new Set(),m=new Set();x.body.traverse(o=>{if(o.isMesh){g.add(o.geometry);m.add(o.material);}});return {g,m};};
    const mine=parts(a),other=parts(b),gone=new Set();
    for(const p of [mine,other])for(const s of [p.g,p.m])for(const x of s)x.addEventListener('dispose',()=>gone.add(x));
    a.dispose();
    for(const s of [mine.g,mine.m])for(const x of s)assert.ok(gone.has(x),'осталось '+x.type);
    for(const s of [other.g,other.m])for(const x of s)assert.ok(!gone.has(x),'задело соседа');
    b.play('idle',24,.1);
});
