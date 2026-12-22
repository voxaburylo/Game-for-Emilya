'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const THREE=require('../walk/three.min.js');

function fixture({fail=false}={}){
    const scene=new THREE.Scene(),frames=[],timers=[],tones=[];
    const draw=new Proxy({},{get:()=>()=>({addColorStop(){}})});
    function element(){
        return {style:{},setAttribute(){},append(){},addEventListener(){},getContext:()=>draw,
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

test('Кнопка дверей не перекриває сама себе в контейнері підказок',()=>{
    const source=fs.readFileSync(require.resolve('../ui/world-pins.js'),'utf8');
    assert.ok(source.includes('#top-chips>*:not(.world-pin)'));
});
test('Стан здоров’я не записується у сховище кожного кадру',()=>{
    const {ctx}=fixture();let writes=0;
    ctx.localStorage={getItem(){},setItem(){writes++;}};
    ctx.window=ctx;
    vm.runInContext(fs.readFileSync(require.resolve('../walk/clinic.js'),'utf8'),ctx);
    for(let i=0;i<901;i++)ctx.Wellbeing.tick(1/30);
    assert.equal(writes,2);
});
test('Пацієнт звільняє місце біля лікаря, коли починається огляд гравця',()=>{
    const {ctx}=fixture();
    for(const id of ['clinic-room','clinic-life'])vm.runInContext(fs.readFileSync(require.resolve('../walk/'+id+'.js'),'utf8'),ctx);
    const plan=ctx.clinicRoomPlan({w:16,d:10},{solid(){},place(){}});
    const rounds=ctx.clinicRounds(plan),p=rounds.patients[0];
    Object.assign(p,plan.exam,{state:'wait'});
    for(let i=0;i<60;i++)rounds.step(1/30,{hold:true});
    assert.ok(Math.hypot(p.x-plan.exam.x,p.z-plan.exam.z)>1);
    const q=rounds.patients[1];q.state='toExam';
    for(let i=0;i<220;i++){
        rounds.step(1/30,{hold:true});
        assert.ok(Math.hypot(q.x-plan.exam.x,q.z-plan.exam.z)>1);
    }
});
test('Поліція зберігає поточний пошук, підказка не перекриває допомогу',()=>{
    const {ctx,scene,services:s}=fixture();
    ctx.cityPlan.fountain={x:5,z:7};
    vm.runInContext(fs.readFileSync(require.resolve('../walk/police.js'),'utf8'),ctx);
    const police=ctx.createPolice(s,{city:{doors:[]},scene,earth:{family:{}},message(){}});
    police.start();const q=police.quest;police.start();
    assert.ok(q===police.quest);
    s.show('Допомога','');const panel=s.panel;police.update(.05,{x:q.x,z:q.z,y:0});
    assert.ok(s.panel===panel);assert.equal(q.stage,'find');
    s.close();police.update(.05,{x:q.x,z:q.z,y:0});assert.equal(q.stage,'bring');
});

test('Усі шість ситуацій на зміні лікаря мають ілюстровані відповіді',()=>{
    const {ctx,services}=fixture();
    ctx.window=ctx;
    vm.runInContext(fs.readFileSync(require.resolve('../walk/clinic.js'),'utf8'),ctx);
    const seen=new Set();
    services.show=(title,text,choices)=>{
        if(title.startsWith('🩺 ')){
            seen.add(text);
            assert.equal(new Set(choices.map(a=>a[3])).size,3);
            for(const [,action,,image] of choices){
                assert.ok(image&&typeof action==='function');
                if(/^[a-z_]+$/.test(image))assert.ok(require.resolve('../ui/toys/'+image+'.webp'));
            }
        }
        services.choices=choices;
    };
    const clinic=ctx.createClinic(services,{city:{},earth:{pay:()=>true},message(){}});
    let seed=12;
    ctx.Math=Object.create(Math);
    ctx.Math.random=()=>((seed=seed*16807%2147483647)/2147483647);
    for(let i=0;i<40;i++){
        clinic.shift();
        for(let j=0;j<6;j++)services.choices[0][1]();
    }
    assert.equal(seen.size,6);
});

test('Справжні плани лікарні та відділку. Працівники й місця прийому поза меблями',()=>{
    const {ctx,plan}=require('../tools/harness').load();
    for(const file of ['city-venues','police-crew','clinic-room','collision'])
        vm.runInContext(fs.readFileSync(require.resolve('../walk/'+file+'.js'),'utf8'),ctx);
    for(const service of ['police','hospital'])for(const r of [0,.82,Math.PI]){
        const item=plan.layout.items.find(o=>o.s===service);
        const room=ctx.cityVenuePlan({...item,r},plan),c=room.clinic,nav=ctx.createCollision();
        // У стійки й лікаря власне місце стояння також є перешкодою для героя.
        const furniture=room.obstacles.filter(o=>{
            if(c&&[c.doctor,c.receptionist].some(p=>Math.hypot(room.point(p.x,p.z).x-o.x,room.point(p.x,p.z).z-o.z)<.01))return false;
            return !room.props.some(p=>p.model==='office_chair'&&p.obstacle===o);
        });
        nav.add((a,b,d,e,out)=>out.push(...furniture));
        const spots=c?[c.counter,c.exam,c.vet,c.doctor,c.receptionist]:Object.values(ctx.policeCrewPlan(room));
        for(const p of spots){
            const w=room.point(p.x,p.z);
            assert.ok(nav.free(w.x,w.z,.23),service+' '+JSON.stringify(p));
        }
    }
});
test('Зачинена кімната не дає пройти крізь стіну до гравця',async()=>{
    const {scene,ctx,collision}=fixture();
    collision.add((a,b,c,d,out)=>out.push({x:5,z:0,hw:.22,hd:32}));
    const crew=ctx.createServiceCrew(THREE,scene,{heightAt:()=>0,collision});
    const car=new THREE.Group();scene.add(car);
    const p={x:9,z:0,y:0},c=await crew.arrive('ambulance',car,p);
    for(let i=0;i<350;i++){
        crew.update(.05,p);
        assert.ok(c.x<4.8);assert.ok(!crew.ready);
    }
    assert.ok(crew.away);
});

test('Запізніле завантаження не залишає людину після від’їзду',async()=>{
    const {ctx,services:s,scene,tick}=fixture();
    let release;
    ctx.loadForestActor=()=>new Promise(done=>release=done);
    let calls=0;s.call('ambulance',{x:20,y:0,z:7},()=>calls++);
    tick(1000);
    assert.equal(s.busy,false);
    release({body:new THREE.Group()});await new Promise(resolve=>setImmediate(resolve));
    assert.equal(scene.getObjectByName('service-crew-ambulance').visible,false);
    assert.equal(calls,0);
});
test('Подвійне натискання витрачає один вогнегасник і завершує гасіння один раз',()=>{
    const {ctx,scene,services:s,timers}=fixture();
    let actions;
    s.show=(title,text,buttons)=>{actions=buttons;};
    const a=ctx.createAppliances(s,{scene,earth:{},message(){}});
    a.giveExtinguisher();a.giveExtinguisher();a.ignite({key:'bin',id:'bin',x:0,y:0,z:0});
    timers[0]();
    assert.equal(actions[0][3],'firetruck');
    const use=actions.find(action=>action[3]==='extinguisher')[1];use();use();
    const hero={x:0,y:0,z:0};
    for(let i=0;i<65;i++)a.update(.05,hero);
    assert.equal(a.fire,null);assert.equal(a.extinguishers,1);
    assert.equal(a.putOut('self'),undefined);
});
