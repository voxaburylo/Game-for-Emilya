'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const THREE=require('../walk/three.min.js');

function fixture({fail=false}={}){
    const scene=new THREE.Scene(),frames=[],timers=[],tones=[];
    const draw=new Proxy({},{get:()=>()=>({addColorStop(){}})});
    function element(){
        return {style:{},append(){},addEventListener(){},getContext:()=>draw,
            showModal(){this.open=true;},close(){this.open=false;},
            set innerHTML(v){this.firstElementChild={};this.bar=element();},
            querySelector(){return this.bar||element();}};
    }
    const road=Array.from({length:61},(_,i)=>({x:i,z:0}));
    const cityPlan={street:{x1:0,z:0},roads:[{samples:road}],revision:0};
    const ctx=vm.createContext({THREE,cityPlan,console:{warn(){}},performance,
        requestAnimationFrame:f=>frames.push(f),setTimeout:f=>timers.push(f),clearTimeout(){},setInterval(){},clearInterval(){},
        document:{createElement:element,getElementById(){},body:element(),head:element()},
        loadForestActor:async()=>{
            if(fail){fail=false;throw Error('offline');}
            const body=new THREE.Group(),head=new THREE.Group();body.add(head);
            return {body,joints:{head},play(){},gesture(){}};
        }});
    for(const file of ['collision','road-way','services-crew','services','appliances'])
        vm.runInContext(fs.readFileSync(require.resolve('../walk/'+file+'.js'),'utf8'),ctx);
    const collision=ctx.createCollision(),heightAt=()=>0;
    const services=ctx.createServices(THREE,scene,{ground:heightAt,city:{doors:[]},collision,message(){}});
    const tick=(n=1)=>{for(let i=0;i<n;i++)services.update(.05);};
    async function park(){
        for(let i=0;i<1000&&services.trip?.phase==='go';i++)tick();
        await new Promise(resolve=>setImmediate(resolve));
    }
    return {ctx,scene,collision,services,tick,park,frames,timers,tones};
}

test('101, 102, 103 зупиняються на дорозі та повертаються. Обидві текстури й матеріали звільняються',async()=>{
    const {services:s,park,tick,scene}=fixture();
    for(const kind of ['fire','police','ambulance']){
        let calls=0;
        s.call(kind,{x:46,y:0,z:32},done=>{calls++;done();});
        const group=s.trip.v.group,resources=new Set(),released=new Set();
        group.traverse(o=>{for(const v of [o.geometry,o.material,o.material?.map])if(v)resources.add(v);});
        for(const v of resources)v.addEventListener('dispose',()=>released.add(v));
        await park();
        assert.ok(s.trip.path.every(p=>p.z===0));
        tick(2400);
        assert.equal(calls,1);assert.equal(s.busy,false);assert.equal(group.parent,null);
        assert.equal(scene.getObjectByName('service-crew-'+kind).visible,false);
        assert.equal(released.size,resources.size);
    }
});
test('Повтор під час підходу не видаляє машину. Після довгої допомоги працівник повертається пішки',async()=>{
    const {services:s,park,tick,scene}=fixture();
    let done;const p={x:32,y:0,z:25};
    s.call('police',p,d=>{done=d;s.show('Допомога','');});const t=s.trip;await park();tick(43);
    assert.equal(s.call('fire',p,()=>{}),false);assert.equal(s.trip,t);
    tick(170);assert.equal(done,undefined);
    tick(240);assert.ok(done);tick(300);s.close();done();tick();
    assert.equal(scene.getObjectByName('service-crew-police').visible,true);
    tick(1500);assert.ok(!s.busy);
});
test('Вихід з ближніх дверей, обхід стіни, нове положення героя й повернення до дверей',async()=>{
    const {scene,ctx,collision}=fixture();
    collision.add((a,b,c,d,out)=>out.push({x:5,z:0,hw:.2,hd:2}));
    const crew=ctx.createServiceCrew(THREE,scene,{heightAt:()=>0,collision});
    const car=new THREE.Group();scene.add(car);
    const p={x:12,z:0,y:0},c=await crew.arrive('ambulance',car,p);
    assert.ok(c.x>1);
    const step=()=>{crew.update(.05,p);assert.ok(collision.free(c.x,c.z,.18));assert.ok(Math.abs(c.x)>1||Math.abs(c.z)>2.5);};
    for(let i=0;i<50;i++)step();
    p.x=34;
    for(let i=0;i<900&&!crew.ready;i++)step();
    assert.ok(crew.ready&&Math.hypot(c.x-p.x,c.z-p.z)<1.5);
    crew.leave();for(let i=0;i<900&&!crew.away;i++)step();
    assert.ok(crew.away);assert.ok(Math.hypot(c.x-c.door.x,c.z-c.door.z)<.1);
});
test('Невдале завантаження моделі не псує наступний виклик',async()=>{
    const {scene,ctx}=fixture({fail:true});
    const crew=ctx.createServiceCrew(THREE,scene,{heightAt:()=>0});
    assert.equal(await crew.load('fire'),null);assert.ok(await crew.load('fire'));
});
test('Скасований огляд не закриває наступне вікно',()=>{
    const {services:s,frames}=fixture();
    let calls=0;s.progress('','',0,()=>calls++);s.close();s.show('Наступне','');
    frames.shift()();assert.equal(calls,0);
});
test('Збережену пожежу загасили до запуску сигналу. Відкладений звук не вмикається',()=>{
    const {ctx,scene,services,timers,tones}=fixture();
    ctx.GameAudio={burst:()=>tones.push(1)};
    ctx.localStorage={getItem:()=>JSON.stringify({fire:{id:'bin',x:1,z:2,ground:0}}),setItem(){}};
    const a=ctx.createAppliances(services,{scene,earth:{},message(){}});
    a.putOut('self');for(const fn of timers)fn();assert.equal(tones.length,0);
});
