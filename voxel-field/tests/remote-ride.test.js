'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {THREE,context,noop,loaded}=require('../tools/actor-harness');

// Memory-only channel. The test does not open a socket, start timers or join a game.
function room(ride){
    let now=1000,pending;
    const events={},sent=[],actors=[],scene=new THREE.Scene();
    const player={x:0,y:0,z:0,yaw:0,anim:'idle',rate:24,model:'mark'};
    const channel={track:noop,subscribe:cb=>cb('SUBSCRIBED'),
        on:(kind,{event},cb)=>{events[event]=cb;},
        send:({event,payload})=>{assert.equal(event,'pos');sent.push(payload);}};
    const client={channel:()=>channel,from:()=>({select:()=>({eq:()=>({maybeSingle:()=>new Promise(()=>{})})})})};
    const pen={measureText:()=>({width:80}),beginPath:noop,roundRect:noop,fill:noop,fillText:noop};
    const ctx=vm.createContext({URLSearchParams,location:{search:''},performance:{now:()=>now},
        document:{createElement:()=>({getContext:()=>pen}),head:{append:noop},body:{append:noop}},
        window:{},setInterval:noop,addEventListener:noop,Account:{client},supabase:{},console});
    vm.runInContext(['net-crowd.js','net.js'].map(f=>fs.readFileSync(path.join(__dirname,'../walk',f),'utf8')).join('\n'),ctx);
    const net=ctx.createNet(THREE,scene,{earth:{},furniture:{},floor:()=>0,ride,self:()=>player,
        names:{mark:'Марк',lina:'Лина'},
        loadResident(model){
            return pending=context.loadForestActor('resident',1.76,model).then(a=>{
                scene.add(a.body);actors.push(a);return a;
            });
        }});
    return {sent,player,net,step(dt=.13){now+=dt*1000;net.update(dt);},
        async receive(msg){
            events.pos({payload:{...player,id:'other',...msg}});
            await pending;
            return actors.at(-1);
        },
        leave(){events.leave({key:'other'});}};
}

test('Сообщение о поездке уходит даже при неизменных позиции и анимации, старый формат сохраняется пешком',()=>{
    let state=null;
    const g=room({snapshot:()=>state});
    g.step();
    assert.equal('ride' in g.sent[0],false);
    state={kind:'scooter',steer:.2,phase:0,pedaling:true};
    g.step();
    assert.equal(g.sent.length,2);
    assert.equal(g.sent[1].anim,'idle');
    assert.ok(JSON.stringify(g.sent[1].ride).length<24);
    g.step();
    assert.equal(g.sent.length,2);
    state={kind:'bike',steer:-.32,phase:1.25,braking:true};
    g.step();
    assert.equal(g.sent.length,3);
    state=null;
    g.step();
    assert.equal(g.sent.length,4);
    assert.equal('ride' in g.sent[3],false);
});

test('Гость едет на своём велосипеде и самокате без интерфейса, покупок и опыта наблюдателя',async()=>{
    const me=await context.loadForestActor('resident',1.76,'mark');
    context.localStorage={getItem:()=>JSON.stringify({owned:{bike:true},riding:'bike'})};
    const local=context.createRide(THREE,{resident:me.body,person:me,stop:noop,message:noop});
    await loaded();
    const frame=a=>a.body.children.find(c=>c.userData.ride&&c.visible);
    const own=frame(me),original=own.userData.parts.crank.rotation.x;
    const saved={localStorage:context.localStorage,document:context.document,addEventListener:context.addEventListener,Skills:context.Skills};
    const sideEffects=[];
    const record=key=>()=>sideEffects.push(key);
    context.document={createElement:record('DOM')};
    context.addEventListener=record('listeners');
    context.Skills={addXp:record('xp')};
    context.localStorage={getItem:record('read'),setItem:record('write')};
    try{
        const g=room(local),bike={ride:[1,1,200,1008],anim:'sit'};
        const a=await g.receive(bike);
        g.step();await loaded();g.step();
        const other=frame(a);
        assert.ok(other,'У гостя нет видимого велосипеда');
        const parts=other.userData.parts;
        assert.notEqual(parts.crank,own.userData.parts.crank);
        assert.equal(parts.front.geometry,own.userData.parts.front.geometry);
        const phase=()=>parts.crank.rotation.x;
        const start=phase();
        assert.ok(Math.abs(Math.sin(start)+.098)<.01);
        await g.receive({...bike,z:-.9,ride:[1,1,-200,32]});
        g.step(.07);
        assert.ok(Math.cos(phase())>.99,'Шатуны пошли назад на оборот на границе цикла');
        g.step(.11);
        assert.ok(Math.abs(Math.sin(phase())-.195)<.01);
        const coast=phase(),wheel=parts.front.rotation.x;
        for(let i=2;i<=75;i++){
            await g.receive({...bike,z:-.9*i,ride:[1,0,-200,32]});
            g.step();
        }
        assert.ok(parts.front.rotation.x>wheel);
        assert.ok(Math.abs(phase()-coast)<.01);
        assert.ok(Math.abs(a.body.position.z+67.5)<1,'Велосипед отстаёт от позиции водителя');
        assert.equal(own.userData.parts.crank.rotation.x,original);
        await g.receive({ride:[2,1,50,0]});g.step();await loaded();g.step();
        assert.equal(other.parent,null);
        assert.ok(frame(a)?.userData.parts.front);
        assert.equal(frame(a).userData.parts.crank,undefined);
        await g.receive({});g.step();
        assert.equal(frame(a),undefined,'Старый клиент оставил призрачный транспорт');
        assert.equal(a.body.rotation.x,0);assert.equal(a.body.rotation.z,0);
        for(const value of ['bike',{},[3,0,0,1],[1,1,Infinity,0],[1,1,0,-1],[1,{},0,0]]){
            await g.receive({ride:value});g.step();
            assert.equal(frame(a),undefined);
        }
        await g.receive(bike);g.step();await loaded();g.step();
        const replacement=await g.receive({...bike,model:'lina'});g.step();
        assert.equal(frame(a),undefined);
        assert.ok(frame(replacement));
        g.leave();
        assert.equal(frame(replacement),undefined);
        assert.equal(g.net.people.length,0);
        assert.equal(local.riding,'bike');
        assert.deepEqual(sideEffects,[]);
    }finally{Object.assign(context,saved);}
});
