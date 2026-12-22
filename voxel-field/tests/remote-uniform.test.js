'use strict';
// Форма профессии у другого игрока (22.12.2026: врача на чужом экране видели в обычном платье).
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {THREE}=require('../tools/actor-harness');
const read=f=>fs.readFileSync(path.join(__dirname,'../walk',f),'utf8');

function client(uniform){
    let now=10000,pos;
    const sent=[],worn=[],actors=[];
    const channel={send:m=>sent.push(m),track(){},presenceState:()=>({}),
        subscribe(fn){this.ready=fn;},on(kind,opts,fn){if(opts.event==='pos')pos=fn;return this;}};
    const sink={append(){}},tags={measureText:()=>({width:10}),beginPath(){},roundRect(){},fill(){},fillText(){}};
    const ctx=vm.createContext({URLSearchParams,location:{search:''},performance:{now:()=>now},
        document:{createElement:()=>({getContext:()=>tags}),head:sink,body:sink},window:{},setInterval(){},addEventListener(){},
        Account:{client:{channel:()=>channel}},supabase:{},console,PersonLook:{clean:l=>l},
        careerUniform(T,actor){return id=>worn.push([actors.indexOf(actor),id,actor.body.visible]);}});
    for(const f of ['net-crowd.js','net.js'])vm.runInContext(read(f),ctx);
    let pending;
    const net=ctx.createNet(THREE,new THREE.Scene(),{earth:{},furniture:{},floor:()=>0,uniform,names:{mark:'Марк'},
        self:()=>({x:0,y:0,z:0,yaw:0,anim:'idle',rate:24,model:'mark'}),
        loadResident(){const a={body:new THREE.Group(),play(){}};actors.push(a);return pending=Promise.resolve(a);}});
    return {sent,worn,net,channel,step(dt=.2){now+=dt*1000;net.update(dt);},
        async receive(patch){pos({payload:{id:'friend',x:0,y:0,z:0,yaw:0,model:'mark',anim:'idle',...patch}});await pending;await null;}};
}
const last=c=>c.worn.at(-1);

test('Чужой игрок надевает, меняет и снимает форму профессии',async()=>{
    const c=client();
    await c.receive({job:'doctor'});c.step();
    assert.deepEqual(last(c),[0,'doctor',true]);
    await c.receive({job:'cook'});c.step();
    assert.equal(last(c)[1],'cook');
    await c.receive({});c.step();
    assert.equal(last(c)[1],'');
});

test('После смены внешности форма остаётся на новом жителе',async()=>{
    const c=client();
    await c.receive({job:'doctor'});c.step();
    await c.receive({job:'doctor',look:{base:'mark',cloth:'#112233'}});c.step();
    assert.deepEqual(last(c),[1,'doctor',true]);
});

test('Неизвестная форма из сети не надевается',async()=>{
    const c=client();
    for(const job of ['constructor','__proto__',{},7,'pilot']){
        await c.receive({job});c.step();
        assert.equal(last(c)[1],'');
    }
});

test('Игра отправляет форму сразу после переодевания и передаёт её из меню профессий',()=>{
    const walk=read('walk.js');
    assert.match(walk,/uniform:\(\)=>careers\.uniform/);
    assert.match(read('profession-panel.js'),/get uniform\(\)\{return game\.uniform;\}/);
});
