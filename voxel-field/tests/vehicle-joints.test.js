'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {THREE,noop}=require('../tools/actor-harness');

async function fleet(ground,profile,earth,keys={},extras={}){
    const node=()=>({style:{},classList:{add:noop,toggle:noop,remove:noop},
        getContext:()=>({fillRect:noop,strokeRect:noop,fillText:noop,createRadialGradient:()=>({addColorStop:noop})}),
        setAttribute:noop,addEventListener:noop,append:noop,remove:noop,querySelector:node,querySelectorAll:()=>[]});
    const document={...node(),createElement:node,head:node(),body:node()};
    const pins=new Set();
    document.body.append=b=>{
        if(b.className==='tractor-pin'){pins.add(b);b.remove=()=>pins.delete(b);}
    };
    keys.pin=title=>[...pins].find(b=>b.title===title&&!b.hidden);
    const buttons=['gas','reverse'].map((k,i)=>{
        const events={};
        keys[k]=on=>events[on?'pointerdown':'pointerup']({pointerId:i+1,preventDefault:noop,stopPropagation:noop});
        return {...node(),dataset:{k},setPointerCapture:noop,addEventListener:(name,fn)=>events[name]=fn};
    });
    document.createElement=()=>({...node(),querySelectorAll:sel=>sel==='button[data-k]'?buttons:[]});
    const ctx=vm.createContext({THREE,fitLimb:vm.runInContext('fitLimb',require('../tools/actor-harness').context),window:{addEventListener:noop},document,addEventListener:(event,handler)=>{keys[event]=handler;},
        clearTimeout:noop,setTimeout:noop,performance,matchMedia:()=>({matches:false}),localStorage:{getItem:()=>JSON.stringify(profile),setItem:noop}});
    const pending=[];
    // Match Three's typed-array realm so quantized positions can be decoded.
    const context=vm.createContext({THREE:{...THREE},console,URL,Blob,TextDecoder,
        Uint8Array,Uint16Array,Int16Array,Int8Array,Uint32Array,Float32Array,ArrayBuffer,
        Image:class {set src(v){this.height=1;queueMicrotask(()=>this.onload())}}});
    context.self=context;
    vm.runInContext(fs.readFileSync(path.join(__dirname,'../walk/gltf-loader.js'),'utf8'),context);
    class Loader extends context.THREE.GLTFLoader {
        load(url,ready){
            const b=fs.readFileSync(path.join(__dirname,'../walk',url));
            pending.push(this.parseAsync(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength),'').then(ready));
        }
    }
    for(const file of ['tyre-tracks','tipper','haul','soil-trailer','backhoe-rig','backhoe','backhoe-controls','tractor'])vm.runInContext(
        fs.readFileSync(path.join(__dirname,'../walk',file+'.js'),'utf8'),ctx,{filename:file});
    const machine=ctx.createTractor({...THREE,GLTFLoader:Loader},new THREE.Scene(),{ground,earth,limit:300,message:noop,...extras});
    await Promise.all(pending);
    machine.state.tractor.owned=machine.state.jcb.owned=machine.state.trailer.owned=true;
    machine.update(.1,null,{forward:0,right:0});
    return machine;
}

test('Ладони водителей разного роста держат обод на повороте и склоне',async()=>{
    const {context}=require('../tools/actor-harness');
    const m=await fleet((x,z)=>12+.12*z-.08*x);
    const v=()=>new THREE.Vector3();
    for(const model of ['resident','mark','lina','ilya'])for(const height of [1.50,1.75,1.95]){
        const actor=await context.loadForestActor('resident',height,model);
        for(const kind of ['tractor','jcb']){
            const loader=kind==='jcb',body=m.objects[kind];
            m.select(kind);m.put(0,0,.8);m.enter(kind);
            for(const right of [-1,0,1]){
                for(let i=0;i<8;i++)m.update(.1,null,{forward:0,right});
                m.poseDriver(actor,.1);
                for(const side of ['l','r']){
                    const hand=body.worldToLocal(actor.grip[side].point(v()));
                    const centre=loader?v().set(0,1.59,-.123):v().set(-.065,1.69,-.28);
                    assert.ok(Math.abs(hand.distanceTo(centre)-(loader?.16:.225))<.005,kind+' '+model+' '+height);
                    assert.equal(hand.x>centre.x,side==='l');
                }
            }
            m.exit();
        }
    }
});

test('Полуоси и ступицы остаются соединены при повороте и ходе подвески',async()=>{
    const m=await fleet((x,z)=>10+.16*Math.sin(x+z*.82));
    for(const name of ['tractor','jcb']){
        m.select(name);m.put(0,0,0);m.enter(name);
        const body=m.objects[name],links=body.getObjectByName('axleLinks');
        assert.equal(links.count,9);
        const matrix=new THREE.Matrix4(),end=new THREE.Vector3();
        for(let i=0;i<40;i++){
            m.update(.05,null,{forward:.8,right:i>19?-1:1});
            body.userData.wheels.forEach((w,k)=>{
                links.getMatrixAt(k,matrix);
                end.set(0,1,0).applyMatrix4(matrix);
                assert.ok(end.distanceTo(w.o.position)<1e-5);
                links.getMatrixAt(4+k,matrix);
                const axis=end.set(0,1,0).transformDirection(matrix);
                const normal=new THREE.Vector3(Math.sign(w.x),0,0).applyQuaternion(w.o.quaternion);
                assert.ok(axis.dot(normal)>.99999);
            });
        }
        m.exit();
    }
});

test('Ведущие колёса буксуют по отдельности, шины очищаются на сухом участке',async()=>{
    let wet=true;
    const soil={wheelSoftness:x=>wet&&x>0?1:.18,rutAt:()=>.14,rut:()=>.14,
        rutCommit:()=>false,landscapeAt:noop,bedAt:noop,save:noop};
    const m=await fleet(()=>10,{},soil);
    m.put(0,0,0);m.enter();
    const wheels=m.objects.tractor.userData.wheels;
    const step=(forward,frames)=>{for(let i=0;i<frames;i++)m.update(.05,null,{forward,right:0});};
    step(1,25);
    const dry=wheels.find(w=>w.x<0&&!w.front),mud=wheels.find(w=>w.x>0&&!w.front);
    assert.ok(mud.o.rotation.x* mud.r>dry.o.rotation.x*dry.r+1);
    assert.ok(mud.scrub>1&&dry.scrub===0);
    assert.ok(wheels.every(w=>!w.front||!w.scrub));
    const buildup=mud.coating.value;
    assert.ok(buildup>.5&&dry.coating.value===0);
    step(0,20);
    const stopped=mud.o.rotation.x;
    step(0,10);
    assert.equal(mud.o.rotation.x,stopped);
    assert.equal(mud.scrub,0);
    step(-1,8);
    assert.ok(mud.scrub<0&&mud.o.rotation.x<stopped);
    wet=false;
    step(1,90);
    assert.equal(mud.scrub,0);
    assert.ok(mud.coating.value<buildup*.75);
});

test('Глубокая колея замедляет разгон, можно плавно выехать задним ходом',async()=>{
    let depth=0;
    const soil={wheelSoftness:()=>1,rutAt:()=>depth,rut:()=>.01,
        rutCommit:()=>false,landscapeAt:noop,bedAt:noop,save:noop};
    const keys={};
    const m=await fleet(()=>10,{},soil,keys);
    function drive(power,low=false){
        m.put(0,0,0);m.enter();
        if(low)keys.keydown({code:'KeyL',preventDefault:noop});
        for(let i=0;i<32;i++)m.update(.05,null,{forward:power,right:0});
        const travel=m.box.z;
        m.exit();
        return travel;
    }
    const meadow=drive(1);
    depth=.18;
    const trench=drive(1);
    assert.ok(trench>0&&trench<meadow*.8);
    assert.ok(drive(-.38)<-.3);
    const crawl=drive(1,true);
    assert.ok(crawl>trench&&crawl<1.85*1.6);
    // Leaving the cab returns the gearbox to normal.
    assert.ok(Math.abs(drive(1)-trench)<.001);
});

test('При повороте к стреле руки отпускают руль, в самосвале водитель сидит у своего руля',async()=>{
    const {context}=require('../tools/actor-harness');
    const m=await fleet(()=>10,{tipper:{owned:true,x:20,z:12,yaw:.3,soil:.25}});
    const actor=await context.loadForestActor('resident',1.76,'mark');
    m.enter('jcb');
    const initial=m.seat(actor.height);
    for(const turn of [0,.5,1]){
        m.poseDriver(actor,1/30,turn);
        assert.ok(Math.abs(actor.body.rotation.y-initial.yaw-(1-turn)*Math.PI)<1e-6);
    }
    for(const side of ['l','r']){
        const hand=m.objects.jcb.worldToLocal(actor.grip[side].point(new THREE.Vector3()));
        assert.ok(hand.z<initial.seatZ);
    }
    m.exit();m.enter('tipper');
    m.update(.1,null,{forward:0,right:1});
    m.poseDriver(actor,.1);
    const truck=m.objects.tipper;
    const seat=truck.worldToLocal(actor.body.position.clone());
    assert.ok(seat.distanceTo(new THREE.Vector3(.44,1.4,1.37))<1e-5);
    for(const side of ['l','r']){
        const hand=truck.worldToLocal(actor.grip[side].point(new THREE.Vector3()));
        assert.ok(Math.abs(hand.distanceTo(truck.userData.rim.position)-.19)<.005);
    }
    assert.equal(m.haul.volume,.25);
});

test('Кузов гасит удар на кочке одинаково при 15, 30 и 60 Гц',async()=>{
    const samples=[];
    for(const hz of [15,30,60]){
        const m=await fleet((x,z)=>6+.18*Math.exp(-(((z-4)/.36)**2)),{});
        m.enter();m.put(0,0,0);
        const y=[];
        for(let i=0;i<hz*3;i++){
            m.update(1/hz,null,{forward:1,right:0});
            if((i+1)%(hz/15)===0)y.push(m.objects.tractor.position.y-6);
        }
        assert.ok(Math.max(...y)>.04&&Math.max(...y)<.1&&Math.min(...y)>-.02);
        assert.ok(Math.abs(y.at(-1))<.004);
        samples.push(y);
    }
    for(const y of samples)assert.ok(y.every((h,i)=>Math.abs(h-samples[0][i])<.001));
});

test('На ровной опоре нет пробуксовки, у животного трактор тормозит и может отъехать',async()=>{
    const earth={wheelSoftness:()=>.72,rutAt:()=>0,rut:()=>0,rutCommit:()=>false,
        landscapeAt:noop,bedAt:noop,save:noop};
    for(const hz of [15,30,60]){
        const horse={x:0,z:8,spec:{body:1.05}};
        const m=await fleet(()=>6,{},earth,{},{animals:[horse]});
        m.put(0,0,0);m.enter();
        for(let i=0;i<hz*5;i++){
            m.update(1/hz,null,{forward:1,right:0});
            assert.ok(m.objects.tractor.userData.wheels.every(w=>!w.scrub));
            assert.ok(m.box.z+m.box.len/2+horse.spec.body<horse.z);
        }
        assert.equal(m.speed,0);
        const end=m.box.z;
        assert.ok(end>4);
        for(let i=0;i<hz;i++)m.update(1/hz,null,{forward:-1,right:0});
        assert.ok(m.box.z<end-.5);
    }
});

test('Прицеп останавливается перед курицей на заднем ходу',async()=>{
    const trailer={owned:true,hitched:true,x:0,z:-4,yaw:0},hen={x:0,z:-11};
    const m=await fleet(()=>6,{tractor:{x:0,z:0,yaw:0,owned:true},trailer},null,{},{hens:()=>[hen]});
    m.put(0,0,0);m.enter();
    for(let i=0;i<180;i++)m.update(1/30,null,{forward:-1,right:0});
    assert.equal(m.speed,0);
    assert.ok(m.box.z< -1&&m.state.trailer.z-1.82>hen.z+.28);
});

test('Ручная лошадь отходит поперёк пути, сохраняя доверие и команду ждать',async()=>{
    for(const hz of [15,30,60]){
        const ctx=vm.createContext({setInterval:noop,addEventListener:noop,surveyHeight:()=>6,clamp:(v,a,b)=>Math.min(b,Math.max(a,v))});
        vm.runInContext(fs.readFileSync(path.join(__dirname,'../walk/wildlife.js'),'utf8'),ctx);
        const wild=ctx.createWildlife({plants:[],x:-80,z:-80,width:160,depth:160});
        const horse=wild.animals.find(a=>a.type==='horse');
        const dog=wild.animals.find(a=>a.type==='husky');
        wild.animals.splice(0,wild.animals.length,horse);
        if(hz===30){
            // Reproduce the starting lawn with two neighbours already close
            // together, with the dog between the horse and its easier exit.
            Object.assign(dog,{x:1,z:9,wait:10});
            wild.animals.push(dog);
        }
        Object.assign(horse,{x:0,z:8,yaw:Math.PI/2,tamed:true,trust:100,stay:{x:0,z:8},wait:10});
        const m=await fleet(()=>6,{},null,{},{animals:wild.animals});
        m.put(0,0,0);m.enter();
        wild.setObstacles({blocked:()=>false,cross:()=>false,traffic:m.animalHazard});
        for(let i=0;i<hz*7;i++){
            const x=horse.x,z=horse.z;
            m.update(1/hz,null,{forward:1,right:0});
            wild.update(1/hz,m.box);
            assert.ok(Math.hypot(horse.x-x,horse.z-z)<=horse.spec.run/hz+.001);
            const side=Math.max(0,Math.abs(horse.x)-m.box.width/2);
            const along=Math.max(0,Math.abs(horse.z-m.box.z)-m.box.len/2);
            assert.ok(Math.hypot(side,along)>horse.spec.body);
            if(horse.intent==='yield'&&horse.goal&&horse.velocity===0)assert.equal(horse.anim,'walk');
        }
        assert.ok(m.box.z>10&&Math.abs(horse.x)>2.2);
        assert.equal(horse.trust,100);
        assert.equal(horse.stay.z,8);
    }
});

test('Удар по секции происходит у бампера, медленное касание и соседний пролёт безопасны',async()=>{
    for(const speed of [1,.08]){
        const broken=new Set();
        let at=0;
        function smash(x,z,r,dx,dz,v,contact){
            let fences=0;
            for(const cx of [-2,-1,0,1,2]){
                if(broken.has(cx))continue;
                if(contact?!contact(cx,6,.55,.07,.75):Math.hypot(Math.max(0,Math.abs(cx-x)-.55),6-z)>r+.08)continue;
                broken.add(cx);at=m.box.z;fences++;
            }
            return {fences};
        }
        const m=await fleet(()=>6,{},null,{},{smash});
        m.put(0,0,0);m.enter();
        for(let i=0;i<12*30;i++)m.update(1/30,null,{forward:speed,right:0});
        if(speed===1){
            assert.deepEqual([...broken],[-1,0,1]);
            assert.ok(at>=6-.07-m.box.len/2-.1&&at<4);
            assert.ok(m.box.z>8);
        }else{
            assert.equal(broken.size,0);
            assert.ok(m.box.z>3.8&&m.box.z<=6-.07-m.box.len/2);
        }
    }
});

test('При боковом пересечении пути трактор не проходит сквозь зверя на скорости',async()=>{
    const animals=[];
    const m=await fleet(()=>6,{},null,{},{animals});
    m.put(0,0,0);m.enter();
    const gas={forward:1,right:0};
    for(let i=0;i<90;i++)m.update(1/30,null,gas);
    assert.ok(m.speed>5);
    const crossing={x:0,z:m.box.z+m.box.len/2+.85,spec:{body:.45}};
    animals.push(crossing);
    for(let i=0;i<15;i++){
        m.update(1/15,null,gas);
        assert.ok(m.box.z+m.box.len/2+crossing.spec.body<crossing.z);
    }
    assert.equal(m.speed,0);
    crossing.x=3;
    for(let i=0;i<30;i++)m.update(1/30,null,gas);
    assert.ok(m.speed>1);
});

test('Тяга соединяет раму с петлёй прицепа на переломе склона, в повороте и на стоянке',async()=>{
    const ground=(x,z)=>12+.15*x-.4*Math.abs(z+2.1);
    const profile={tractor:{x:0,z:0,yaw:0,owned:true},trailer:{x:0,z:-3.9125,yaw:0,owned:true,hitched:true}};
    const m=await fleet(ground,profile);
    const {tractor,trailer}=m.objects,bar=tractor.parent.getObjectByName('drawbar');
    function check(){
        assert.ok(bar?.visible);
        const frame=tractor.localToWorld(new THREE.Vector3(0,.38,-1.30));
        const eye=trailer.localToWorld(new THREE.Vector3(0,.37,1.62));
        assert.ok(bar.localToWorld(new THREE.Vector3()).distanceTo(frame)<1e-5);
        assert.ok(bar.localToWorld(new THREE.Vector3(0,1,0)).distanceTo(eye)<1e-5);
    }
    check();
    m.enter();
    for(let i=0;i<70;i++){
        m.update(1/30,null,{forward:.5,right:.7});
        check();
    }
    m.exit();m.enter('jcb');m.update(.1,null,{forward:0,right:0});
    check();
    profile.trailer.hitched=false;
    const detached=await fleet(ground,profile);
    assert.ok(!detached.objects.tractor.parent.getObjectByName('drawbar')?.visible);
});

test('Каждое колесо прицепа катится по своей дуге через ±π и по длине склона',async()=>{
    for(const hz of [15,30,60])for(const slope of [0,.4]){
        const yaw=slope?0:-2.7;
        const trailer={x:-3.9125*Math.sin(yaw),z:-3.9125*Math.cos(yaw),yaw,owned:true,hitched:true};
        const m=await fleet((x,z)=>10+z*slope,{tractor:{x:0,z:0,yaw,owned:true},trailer});
        m.enter();
        const body=m.objects.trailer,wheels=body.userData.wheels;
        const hubs=()=>wheels.map(w=>w.o.getWorldPosition(new THREE.Vector3()));
        const forward=()=>body.getWorldDirection(new THREE.Vector3());
        let pos=hubs(),heading=forward();
        const distances=wheels.map(()=>0),step=new THREE.Vector3();
        for(let i=0;i<3*hz;i++){
            m.update(1/hz,null,{forward:.55,right:slope?0:1});
            const next=hubs(),direction=forward(),mid=heading.add(direction).normalize();
            // Проекция пути реальной ступицы на направление качения колеса.
            for(let j=0;j<wheels.length;j++)distances[j]+=step.subVectors(next[j],pos[j]).dot(mid);
            pos=next;heading=direction;
        }
        if(slope)assert.ok(distances[0]>4);
        else{
            assert.ok(m.state.trailer.yaw>0);
            assert.ok(Math.abs(distances[0]-distances[1])>.8);
        }
        wheels.forEach((w,i)=>assert.ok(Math.abs(w.r*w.o.rotation.x-distances[i])<.01,
            hz+' Гц, колесо '+i+', путь '+distances[i]+', прокручено '+w.r*w.o.rotation.x));
    }
});

test('Две педали тормозят, смена направления требует остановки и удержания',async()=>{
    for(const kind of ['tractor','jcb','tipper']){
        const keys={},m=await fleet(()=>10,{tipper:{owned:true,x:50,z:40,yaw:0,soil:.25}},null,keys);
        m.enter(kind);
        for(const hz of [15,30,60]){
            const run=(seconds,forward=0,brakeOnly=false)=>{
                for(let i=0;i<Math.round(seconds*hz);i++)m.update(1/hz,null,{forward,right:0,brakeOnly});
            };
            keys.blur();m.put(0,0,0);
            keys.gas(true);run(2);
            const z=m.box.z;
            assert.ok(m.speed>4);
            keys.reverse(true);run(.6);
            assert.equal(m.speed,0,kind+' '+hz);
            assert.ok(m.box.z-z<1.5);
            run(1);assert.equal(m.speed,0);
            keys.gas(false);run(1/hz);
            assert.ok(m.speed<0,'из покоя можно сразу сдать назад');
            keys.reverse(false);run(1);
            run(2,1);
            run(.8,-1);assert.equal(m.speed,0,'пауза до заднего хода');
            run(.4,-1);assert.ok(m.speed<0);
            run(.6,0,true);assert.equal(m.speed,0,'W и S одновременно');
        }
    }
});

function obstacles(){
    const ctx=vm.createContext();
    vm.runInContext(fs.readFileSync(path.join(__dirname,'../walk/collision.js'),'utf8'),ctx);
    return ctx.createCollision();
}
const rigAtOrigin={tractor:{owned:true,x:0,z:0,yaw:0},trailer:{owned:true,hitched:true,x:0,z:-3.9125,yaw:0}};

test('На пониженной передаче после отпускания газа техника останавливается в пределах полуметра',async()=>{
    for(const grade of [0,-.25]){
        const keys={},m=await fleet((x,z)=>30+z*grade,{tipper:{owned:true,x:20,z:12,yaw:0,soil:.25}},null,keys);
        for(const kind of ['tractor','jcb','tipper'])for(const hz of [15,30,60]){
            m.enter(kind);m.put(0,0,0);
            keys.keydown({code:'KeyL',preventDefault:noop});
            const run=forward=>m.update(1/hz,null,{forward,right:0});
            for(let i=0;i<2*hz;i++)run(1);
            assert.ok(m.speed>1.8);
            const start=m.box.z;
            for(let i=0;i<2*hz;i++)run(0);
            assert.equal(m.speed,0);
            const roll=m.box.z-start;
            assert.ok(roll>.2&&roll<(grade?.5:.35),[kind,grade,hz,roll].join(' '));
            m.exit();
        }
    }
});

test('Помощник на пониженной останавливает у дышла, сцепка требует команды и сбрасывает педаль',async()=>{
    const keys={},actor={position:new THREE.Vector3()};
    const m=await fleet(()=>10,{...rigAtOrigin,trailer:{...rigAtOrigin.trailer,hitched:false,z:-5.5}},null,keys);
    const key=code=>keys.keydown({code,preventDefault:noop});
    for(const hz of [15,30,60]){
        m.enter('tractor');m.put(0,0,0);
        Object.assign(m.state.trailer,{x:0,z:-5.5,yaw:0});
        const tick=()=>m.update(1/hz,actor,{forward:0,right:0});
        key('KeyL');keys.reverse(true);tick();
        assert.ok(m.speed<0);
        key('KeyT');
        assert.ok(!m.hitched);
        for(let i=0;i<3*hz;i++)tick();
        assert.ok(!m.hitched&&keys.pin('Прицепить прицеп'));
        assert.equal(m.speed,0);
        assert.equal(m.state.trailer.z,-5.5);
        const gap=m.box.z+5.5-3.9125;
        assert.ok(gap>.2&&gap<=.52,String(gap));
        key('KeyT');tick();
        assert.ok(m.hitched);
        assert.equal(m.speed,0);
        key('KeyT');tick();
        assert.ok(!m.hitched);
        keys.reverse(false);
        m.exit();
    }
    for(const [low,x] of [[false,0],[true,.95]]){
        m.enter('tractor');m.put(0,0,0);
        Object.assign(m.state.trailer,{x,z:-4.4,yaw:0});
        if(low)key('KeyL');
        m.update(1/30,actor,{forward:-1,right:0});
        assert.ok(m.speed<0,'Свободный ход на обычной передаче и при боковом смещении');
        keys.blur();m.exit();
    }
});

test('Выход между стенами не ставит водителя в прицеп, при закрытом выходе он остаётся в кабине',async()=>{
    const collision=obstacles();
    let blocked=true;
    collision.add((a,b,c,d,out)=>{
        for(const x of [-1.6,1.6])out.push({x,z:0,r:.2});
        if(blocked)out.push({x:0,z:2.9,r:.2});
    });
    const m=await fleet(()=>10,rigAtOrigin,null,{},{collision});
    m.enter();
    assert.equal(m.exit(),undefined);
    assert.ok(m.driving);
    blocked=false;
    const spot=m.exit();
    assert.ok(spot.z>0&&collision.free(spot.x,spot.z,.3));
    assert.ok(!m.driving);
});

test('Сцепка только рядом и на стоянке, без протягивания прицепа сквозь препятствие',async()=>{
    const collision=obstacles(),keys={},actor={position:new THREE.Vector3()};
    let barrier=true;
    collision.add((a,b,c,d,out)=>{if(barrier)out.push({x:0,z:-2.2,r:.12});});
    const m=await fleet(()=>10,{...rigAtOrigin,trailer:{...rigAtOrigin.trailer,z:-5.9,hitched:false}},null,keys,{collision});
    m.enter();
    const tick=(forward=0)=>m.update(1/30,actor,{forward,right:0});
    tick();
    assert.ok(!keys.pin('Прицепить прицеп'));
    assert.equal(m.state.trailer.z,-5.9);
    m.state.trailer.z=-4.55;
    tick();keys.pin('Прицепить прицеп').onclick();tick();
    assert.ok(!m.hitched);
    assert.equal(m.state.trailer.z,-4.55);
    assert.ok(!collision.free(0,-4.55,.3));
    barrier=false;
    keys.pin('Прицепить прицеп').onclick();tick();
    assert.ok(m.hitched&&m.state.trailer.hitched);
    assert.ok(Math.abs(m.state.trailer.z+3.9125)<1e-5);
    assert.ok(keys.pin('Отцепить прицеп'));
    tick(1);
    assert.ok(m.speed>0&&!keys.pin('Отцепить прицеп'));
    keys.blur();tick();
    keys.pin('Отцепить прицеп').onclick();tick();
    assert.ok(!m.hitched&&!m.state.trailer.hitched);
});

test('Руль, газ и тормоз работают независимо при скольжении, отмене и потере захвата',()=>{
    const windowEvents={},ctx=vm.createContext({addEventListener:(type,f)=>{windowEvents[type]=f;}});
    vm.runInContext(fs.readFileSync(path.join(__dirname,'../walk/tractor.js'),'utf8'),ctx);
    const pedals={},buttons={};
    for(const k of ['gas','reverse','left','right']){
        buttons[k]={
            dataset:{k},classList:{toggle:noop},setPointerCapture:noop,
            addEventListener(type,fn){this[type]=fn;},
            getBoundingClientRect:()=>({left:k==='gas'?280:210,right:k==='gas'?350:270,top:100,bottom:160})
        };
    }
    const wheel={getBoundingClientRect:()=>({left:10,width:140})};
    const pad={querySelectorAll:()=>Object.values(buttons),querySelector:s=>s==='.steering'?wheel:null};
    let blocked=false;
    const reset=ctx.bindDrivePad(pad,pedals,()=>blocked);
    function point(pointerId,clientX,clientY=120){
        return {pointerId,clientX,clientY,buttons:1,stopPropagation:noop,preventDefault:noop};
    }
    buttons.gas.pointerdown(point(1,310));
    buttons.left.pointerdown(point(2,20));
    assert.ok(pedals.gas&&pedals.steer===-1);
    buttons.left.pointermove(point(2,80));
    assert.equal(pedals.steer,0);
    buttons.left.pointermove(point(2,108));
    assert.ok(pedals.steer>0&&pedals.steer<1);
    buttons.left.pointermove(point(2,140));
    assert.equal(pedals.steer,1);
    buttons.gas.pointermove(point(1,242));
    assert.ok(pedals.reverse&&!pedals.gas&&pedals.steer===1);
    buttons.gas.pointermove(point(1,310));
    assert.ok(pedals.gas&&!pedals.reverse,'можно вернуться на газ');
    buttons.left.lostpointercapture(point(2,140));
    assert.ok(!pedals.steer&&pedals.gas);
    windowEvents.pointercancel(point(1,240));
    assert.ok(!pedals.gas&&!pedals.reverse);
    buttons.reverse.pointerdown(point(3,242,42));
    buttons.reverse.pointerdown(point(4,242,42));
    buttons.reverse.pointerup(point(3,242,42));
    assert.ok(pedals.reverse);
    reset();
    assert.ok(!pedals.reverse);
    buttons.reverse.pointermove(point(4,242));
    assert.ok(!pedals.gas&&!pedals.reverse);
    blocked=true;
    buttons.gas.pointerdown(point(5,310));
    assert.ok(!pedals.gas);
});

test('Меню, системное сочетание и удержание клавиши после выхода не управляют машиной',async()=>{
    const keys={};
    let blocked=false;
    const m=await fleet(()=>10,{},null,keys,{blocked:()=>blocked});
    m.enter();
    let exits=0;
    m.onExit=()=>exits++;
    const e={code:'KeyE',target:{},preventDefault:noop};
    for(const modifier of ['metaKey','ctrlKey','altKey','defaultPrevented','repeat']){
        keys.keydown({...e,[modifier]:true});
    }
    assert.ok(m.driving);
    keys.gas(true);m.update(.1,null,{forward:0,right:0});assert.ok(m.speed>0);
    blocked=true;
    keys.keydown(e);
    m.update(.1,null,{forward:1,right:0});
    assert.ok(m.driving&&exits===0&&m.speed===0);
    blocked=false;
    m.update(.1,null,{forward:0,right:0});
    assert.equal(m.speed,0);
    keys.keydown(e);
    assert.ok(!m.driving&&exits===1);
});

function roll(m,forward,seconds,hz=60){
    for(let i=0;i<Math.round(seconds*hz);i++)m.update(1/hz,null,{forward,right:0});
    return m.speed;
}
function barrier(...shapes){
    const ctx={};
    vm.runInNewContext(fs.readFileSync(require.resolve('../walk/collision.js'),'utf8'),ctx);
    const collision=ctx.createCollision();
    collision.add((a,b,c,d,out)=>out.push(...shapes));
    return collision;
}

test('Накат на спуске, трогание в гору и стояночный тормоз при разной частоте кадров',async()=>{
    let slope=0;
    const keys={},m=await fleet((x,z)=>30+slope*z,{},null,keys);
    const trial=(grade,hz)=>{
        slope=grade;m.put(0,0,0);m.enter();
        assert.equal(roll(m,0,.5,hz),0);
        const start=roll(m,1,1.5,hz),coast=roll(m,0,1,hz);
        keys.keydown({code:'Space',preventDefault:noop});
        assert.equal(roll(m,0,2,hz),0);
        keys.keyup({code:'Space'});m.exit();
        return {start,coast};
    };
    const flat=trial(0,60),down=trial(-.3,60),up=trial(.3,60);
    assert.ok(up.start<flat.start&&up.coast<flat.coast);
    assert.ok(down.coast>down.start&&flat.coast<flat.start);
    assert.ok(Math.abs(trial(-.3,30).coast-down.coast)<.02);
    slope=.3;m.put(0,0,0);m.enter();
    const back=roll(m,-1,.7);
    assert.ok(back<0&&roll(m,0,.5)<back);
});

test('На подъёме гружёный самосвал медленнее пустого, пониженная помогает погрузчику',async()=>{
    const keys={},m=await fleet((x,z)=>24+z*.32,{tipper:{owned:true,x:20,z:12,yaw:0,soil:0}},null,keys);
    function run(id,low=false){
        m.select(id);m.put(0,0,0);m.enter(id);
        if(low)keys.keydown({code:'KeyL',preventDefault:noop});
        const v=roll(m,1,.6);
        m.exit();return v;
    }
    const empty=run('tipper');
    m.state.tipper.soil=4;
    const full=run('tipper');
    assert.ok(full>0&&full<empty*.8);
    assert.ok(run('jcb',true)>run('jcb'));
});

test('Косой удар оставляет касательное движение, лобовой останавливает, задний ход свободен',async()=>{
    const wall={x:0,z:7,hw:18,hd:.1,rot:1.15};
    const m=await fleet(()=>8,{},null,{},{collision:barrier(wall)});
    m.put(0,0,0);m.enter();
    for(let i=0;i<180;i++){
        roll(m,1,1/60);
        const {x,z,yaw,len,width}=m.box;
        const gap=-(x*Math.sin(wall.rot)+(z-wall.z)*Math.cos(wall.rot))-wall.hd;
        assert.ok(gap+.00001>=Math.abs(Math.cos(yaw-wall.rot))*len/2+Math.abs(Math.sin(yaw-wall.rot))*width/2);
    }
    assert.ok(m.box.x< -1&&m.speed>1);
    m.exit();wall.rot=0;delete wall.c;delete wall.s;
    m.put(0,0,0);m.enter();roll(m,1,4);
    const stop=m.box.z;
    assert.ok(stop>4.5&&stop+m.box.len/2<=6.9);
    assert.ok(roll(m,-1,1)<0&&m.box.z<stop-.5);
});

test('Передний угол кузова не проходит сквозь узкий столб',async()=>{
    const m=await fleet(()=>9,{},null,{},{collision:barrier({x:.99,z:7,r:.065})});
    m.put(0,0,0);m.enter();roll(m,1,4);
    // Столб у самого угла: либо упёрлись до него, либо угол соскользнул вбок
    // мимо столба (так теперь задумано) — но сквозь столб не прошли.
    const {x,z,len,width}=m.box;
    assert.ok(z>4.5&&(z+len/2<=7-.065||x+width/2<=.99-.065+1e-3),'x '+x.toFixed(3)+' z '+z.toFixed(3));
});

test('Задев дерево краем, трактор соскальзывает по нему и едет дальше',async()=>{
    for(const off of [.3,.7]){
        const m=await fleet(()=>8,{},null,{},{collision:barrier({x:-off,z:7,r:.46})});
        m.put(0,0,0);m.enter();roll(m,1,4);
        assert.ok(m.box.z>9&&m.speed>1,'z '+m.box.z.toFixed(2));
    }
});

test('Прицеп при движении задним ходом может сбить секцию, за сплошной стеной секция цела',async()=>{
    const trailer={owned:true,hitched:true,x:0,z:-4,yaw:0};
    let broken=0;
    const smash=(x,z,r,dx,dz,v,contact)=>{
        if(!broken&&contact(0,-10,.55,.07,1.5)){broken++;return {fences:1};}
    };
    for(const blocked of [true,false]){
        const collision=blocked?barrier({x:0,z:-9.95,hw:4,hd:.13}):barrier();
        const m=await fleet(()=>8,{tractor:{x:0,z:0,yaw:0,owned:true},trailer},null,{},{collision,smash});
        m.put(0,0,0);m.enter();roll(m,-1,3.1);
        // Задний ход 3,6 м/с (было 2,4): за 3,1 с после пролома уходит дальше.
        assert.ok(m.box.z> -8.5);
        assert.equal(broken,blocked?0:1);
    }
});

test('Прямой удар передаёт стене скорость сближения, скользящее касание не рушит кладку',async()=>{
    for(const rot of [0,1.15]){
        const wall={x:0,z:7,hw:15,hd:.08,rot,wall:'x:0,7'};
        const hits=[];
        const m=await fleet(()=>8,{},null,{},{
            collision:barrier(wall),
            hitWall(contacts,y,mass,dx,dz,speed){
                hits.push({contacts,y,mass,dx,dz,speed});return 1;
            }
        });
        m.put(0,0,0);m.enter();roll(m,1,3);
        if(rot){assert.equal(hits.length,0);continue;}
        assert.equal(hits.length,1);
        const h=hits[0];
        assert.equal(h.contacts[0].key,wall.wall);
        assert.ok(h.contacts[0].speed>4&&h.contacts[0].speed<=h.speed);
        assert.equal(h.mass,1);assert.equal(h.dz,1);
    }
});

test('На узком бугре высотой 34 см ограничен скачок кузова за кадр',async()=>{
    for(const hz of [15,30,60]){
        const m=await fleet((x,z)=>6+.34*Math.exp(-(((z-4)/.18)**2)),{});
        m.enter();m.put(0,0,0);
        let last=6,jump=0,peak=0;
        for(let i=0;i<3*hz;i++){
            m.update(1/hz,null,{forward:1,right:0});
            const y=m.objects.tractor.position.y;
            jump=Math.max(jump,Math.abs(y-last));
            peak=Math.max(peak,y-6);last=y;
        }
        assert.ok(peak>.1&&peak<.18);
        assert.ok(jump<({15:.07,30:.05,60:.035})[hz],hz+' Гц, скачок '+jump);
        assert.ok(Math.abs(last-6)<.005);
    }
});

// Clicks exercise the actual inventory and save path, not a restored seated pose.
async function seatedFixture(model='mark',height=1.76,support=()=>0,shop=null){
    const {context,loaded}=require('../tools/actor-harness');
    const person=await context.loadForestActor('resident',height,model),body=person.body;
    body.rotation.order='YXZ';body.position.y=support(0,0);
    const document=context.document,storage=context.localStorage;
    const buttons={},saved={owned:shop?{}:{bike:true,scooter:true},riding:null};
    let click,ride;
    try{
        context.localStorage={getItem:()=>JSON.stringify(saved),setItem:(k,v)=>Object.assign(saved,JSON.parse(v))};
        context.document={...document,querySelectorAll:()=>[],addEventListener:(event,listener)=>{if(event==='click')click=listener;},
            createElement:()=>({querySelector:id=>buttons[id]??={classList:{remove:noop}}})};
        ride=context.createRide(THREE,{resident:body,person,earth:shop,stop:noop,message:noop});
    }finally{context.document=document;}
    const gait=context.createResidentGait(person,{support,falling:false});
    function tick(dt,busy=false,pace=0){
        body.rotation.x=body.rotation.z=0;
        if(ride.riding){person.play(ride.pose(),24,dt,undefined,true);gait.reset();}
        else gait.update(dt,pace);
        ride.update(dt,{support,pace,busy});
    }
    for(let i=0;i<6;i++)tick(1/30);
    return {person,ride,saved,tick,close:()=>{context.localStorage=storage;},
        async mount(id){
            const doc=context.document;
            try{
                context.document={...doc,querySelectorAll:()=>[]};
                click({target:{closest:()=>({dataset:{ride:id}})}});
                await loaded();
            }finally{context.document=doc;}
        },leave:()=>buttons['#ride-exit'].onclick()};
}

for(const [model,hz] of [['mark',60],['resident',30],['elina',15]]){
    test('Boarding and stepping off the bike and scooter, '+model+' at '+hz+' Hz',async t=>{
        const f=await seatedFixture(model),{body,joints}=f.person;
        t.after(f.close);
        const point=bone=>bone.getWorldPosition(new THREE.Vector3());
        const frame=()=>[point(joints.hips),point(joints.footl),point(joints.footr)];
        const dt=1/hz;
        for(const id of ['bike','scooter']){
            const start=body.position.clone(),standing=frame();
            await f.mount(id);
            const vehicle=body.children.find(o=>o.userData.ride&&o.visible);
            assert.equal(f.saved.riding,id);
            let prev=standing,peak=0;
            for(let i=0;i<hz;i++){
                f.tick(dt);
                const pts=frame();
                peak=Math.max(peak,...pts.map((p,k)=>p.distanceTo(prev[k])));
                prev=pts;
                assert.ok(body.position.equals(start));
            }
            const seated=prev;
            const hands=['l','r'].map(s=>vehicle.worldToLocal(f.person.grip[s].point(new THREE.Vector3())));
            for(const [i,sign] of [[0,-1],[1,1]]){
                const goal=id==='bike'?new THREE.Vector3(.249*sign,.845,-.754):new THREE.Vector3(.172*sign,1.129,-.380);
                assert.ok(hands[i].distanceTo(goal)<.005);
            }
            f.leave();
            assert.equal(f.saved.riding,null);
            for(let i=0;i<hz;i++){
                f.tick(dt);
                const pts=frame();
                peak=Math.max(peak,...pts.map((p,k)=>p.distanceTo(prev[k])));
                prev=pts;
            }
            t.diagnostic(id+' max joint step '+peak.toFixed(3)+' m');
            assert.ok(peak<Math.min(.24,5/hz),id+' snapped '+peak+' m');
            assert.ok(prev[0].distanceTo(standing[0])<.03);
            assert.ok(seated[1].distanceTo(standing[1])>.04);
            assert.ok(!vehicle.visible);
        }
        await f.mount('bike');f.tick(dt);f.tick(dt,true);
        assert.equal(f.ride.riding,null);
        assert.ok(body.children.every(o=>!o.userData.ride||!o.visible),'forced exit leaves no vehicle');
    });
}

test('Boarding the tractor needs a clear step and stops when the walking target changes',async t=>{
    const f=await seatedFixture('mark',1.76,()=>10);t.after(f.close);
    const wall={x:0,z:-.65,hw:.06,hd:2,rot:0};
    const collision=barrier(wall),ground=()=>10,body=f.person.body;
    const m=await fleet(ground,rigAtOrigin,null,{},{collision,boarding:f.ride.boarding});
    let target;
    m.walkTo=(x,z)=>{const point=target={x,z};return ()=>point===target;};
    const tick=()=>m.update(1/30,body,{forward:0,right:0});
    body.position.set(-1.6,10,-.7);tick();m.enter();
    assert.equal(m.driving,false,'cannot mount through a wall');
    wall.x=10;body.position.set(-3,10,-.7);tick();m.enter();
    assert.ok(!m.driving&&target);
    const {x,z}=target;target=null;tick();
    body.position.set(x,10,z);tick();
    assert.ok(!m.driving,'no stale automatic boarding');
    body.position.set(-3,10,-.7);tick();m.enter();
    body.position.set(target.x,10,target.z);tick();assert.ok(m.driving);
    const hip=()=>f.person.joints.hips.getWorldPosition(new THREE.Vector3());
    let prev=hip(),peak=0;
    for(let i=0;i<45;i++){
        tick();m.poseDriver(f.person,1/30);
        const next=hip();
        peak=Math.max(peak,next.distanceTo(prev));prev=next;
    }
    const seat=m.seat(f.person.height);
    assert.ok(Math.hypot(prev.x-seat.x,prev.z-seat.z)<.16);
    // Hide a thin wall between a free door point and the seat on the left.
    // A point-only exit check would put the actor through that wall.
    wall.x=.88;
    const spot=m.exit();assert.ok(spot&&spot.x<0);
    body.position.set(spot.x,10,spot.z);
    for(let i=0;i<40;i++){
        tick();f.tick(1/30);
        const next=hip();
        peak=Math.max(peak,next.distanceTo(prev));prev=next;
    }
    t.diagnostic('tractor max hip step '+peak.toFixed(3)+' m');
    assert.ok(peak<.17);
    assert.ok(Math.hypot(prev.x-spot.x,prev.z-spot.z)<.05);
    assert.ok(Math.abs(f.person.joints.footl.getWorldPosition(new THREE.Vector3()).y-10)<.10);
    assert.equal(f.ride.boarding.state,null);
    assert.ok(!collision.free(0,0),'the parked vehicle stays solid after reach queries');
});

test('Выход из кабины с зажатым джойстиком не обрывает спуск на первом шаге',async t=>{
    const ground=()=>10,f=await seatedFixture('mark',1.76,ground);
    t.after(f.close);
    const body=f.person.body,m=await fleet(ground,rigAtOrigin,null,{},{boarding:f.ride.boarding});
    const hip=()=>f.person.joints.hips.getWorldPosition(new THREE.Vector3());
    for(const hz of [15,30,60]){
        const dt=1/hz,tick=()=>m.update(dt,body,{forward:0,right:0});
        body.position.set(-1.6,10,-.7);
        tick();m.enter();
        assert.ok(m.driving);
        for(let i=0;i<1.1*hz;i++){tick();m.poseDriver(f.person,dt);}
        let last=hip(),largest=0;
        const spot=m.exit();
        assert.ok(spot);
        body.position.set(spot.x,10,spot.z);
        for(let i=0;i<hz;i++){
            const pace=Math.min(1.6,8*(i+1)*dt);
            body.position.z+=pace*dt;
            tick();f.tick(dt,false,pace);
            const next=hip();
            largest=Math.max(largest,last.distanceTo(next));last=next;
        }
        t.diagnostic(hz+' Hz, max hip step '+largest.toFixed(3)+' m');
        assert.ok(largest<7/hz,'hip jump '+largest+' m');
        assert.equal(f.ride.boarding.state,null);
        assert.ok(Math.hypot(last.x-body.position.x,last.z-body.position.z)<.14);
    }
});

test('Предпросмотр велосипеда не сажает героя, повторное нажатие в каталоге завершает поездку плавно',async t=>{
    const {context}=require('../tools/actor-harness');
    const shop={family:{coins:300},pay(n){this.family.coins-=n;return true;}};
    const f=await seatedFixture('mark',1.76,()=>0,shop);
    t.after(f.close);
    const original=context.confirmItem;
    t.after(()=>{if(original)context.confirmItem=original;else delete context.confirmItem;});
    let popup;
    context.confirmItem=options=>{popup=options;};
    await f.mount('bike');
    const preview=await popup.model();
    assert.equal(preview.parent,null);
    assert.equal(shop.family.coins,300);
    assert.equal(f.ride.riding,null);
    assert.equal(f.ride.boarding.state,null);
    popup.run();
    await Promise.resolve();
    assert.equal(shop.family.coins,180);
    assert.equal(f.ride.riding,'bike');
    assert.equal(f.ride.boarding.state.kind,'bike');
    for(let i=0;i<30;i++)f.tick(1/30);
    const bike=f.person.body.children.find(o=>o.userData.ride);
    assert.ok(bike.visible&&bike.userData.parts);
    assert.notEqual(preview,bike.children[0]);
    await f.mount('bike');
    assert.equal(f.ride.riding,null);
    assert.equal(f.ride.boarding.state.leaving,true);
    assert.ok(bike.visible);
    for(let i=0;i<30;i++)f.tick(1/30);
    assert.equal(f.ride.boarding.state,null);
    assert.ok(!bike.visible);
    assert.equal(shop.family.coins,180);
});

test('До загрузки модели при нажатом джойстике житель не скользит стоя',async t=>{
    const f=await seatedFixture();t.after(f.close);
    const js=fs.readFileSync(require.resolve('../walk/walk.js'),'utf8');
    const motion=vm.runInNewContext(js.slice(js.indexOf('function residentMotion()'),js.indexOf('function bindWalkStick'))+'residentMotion()',{
        walkRide:f.ride,clamp:(x,a,b)=>Math.max(a,Math.min(b,x))
    });
    const load=f.mount('bike'),pose=f.ride.pose();
    const accelerate=()=>motion.update(0,1,null,0,1/30,()=>0).speed;
    let speed;
    for(let i=0;i<15;i++){speed=accelerate();f.tick(1/30);}
    await load;
    assert.equal(pose,'idle');
    assert.equal(speed,0);
    assert.equal(f.ride.pose(),'sit');
    assert.ok(accelerate()>0);
});

test('На пониженной JCB удерживает медленный спуск и буксует на отвесном уступе',async()=>{
    for(const hz of [15,30,60]){
        const keys={},m=await fleet((x,z)=>30+.95*z,{},undefined,keys);
        m.select('jcb');m.put(0,0,0);m.enter('jcb');
        keys.keydown({code:'KeyL',preventDefault:noop});
        for(let i=0;i<3*hz;i++)m.update(1/hz,null,{forward:-1,right:0});
        assert.ok(m.speed<-.35&&m.speed>-1.25,'скорость спуска '+m.speed);
        assert.ok(m.objects.jcb.userData.wheels.filter(w=>w.grounded).length>=3);
        for(let i=0;i<5*hz;i++)m.update(1/hz,null,{forward:1,right:0});
        assert.ok(m.speed>.15,'тяга пониженной на сухом подъёме '+m.speed);
    }
    const keys={},m=await fleet((x,z)=>30+1.6*z,{},null,keys);
    m.select('jcb');m.put(0,0,0);m.enter('jcb');
    keys.keydown({code:'KeyL',preventDefault:noop});
    for(let i=0;i<120;i++)m.update(1/60,null,{forward:1,right:0});
    assert.ok(m.box.z<.4&&m.speed===0);
    assert.ok(m.objects.jcb.userData.wheels.some(w=>w.grounded&&w.scrub>.1));
});

test('Вперёд в выемку и задним ходом на бровку без отрыва обеих осей',async()=>{
    const results=[];
    for(const hz of [15,30,60]){
        const keys={},m=await fleet((x,z)=>18-.65*Math.max(0,Math.min(5,z)),{},null,keys);
        m.select('jcb');m.put(0,-1.2,0);m.enter('jcb');
        keys.keydown({code:'KeyL',preventDefault:noop});
        function drive(sec,forward){
            for(let i=0;i<sec*hz;i++){
                m.update(1/hz,null,{forward,right:0});
                assert.ok(m.objects.jcb.userData.wheels.filter(w=>w.grounded).length>=2);
                assert.ok(Number.isFinite(m.box.y)&&Math.abs(m.speed)<2);
            }
        }
        drive(6,1);drive(1,0);
        assert.ok(m.box.z>5);
        const bottom=m.box.z;
        drive(11,-1);drive(1,0);
        assert.ok(m.box.z<0);
        results.push([bottom,m.box.z]);
    }
    for(const pair of results)for(let j=0;j<2;j++)assert.ok(Math.abs(pair[j]-results[0][j])<.16);
});

test('При равном объёме щебень замедляет разгон гружёного самосвала сильнее песка',async()=>{
    async function climb(density){
        const tipper={owned:true,x:0,z:0,yaw:0,soil:4,density};
        const m=await fleet((x,z)=>25+.32*z,{tipper});
        m.enter('tipper');
        for(let i=0;i<30;i++)m.update(1/30,null,{forward:1,right:0});
        return m.speed;
    }
    const sand=await climb(1550),stone=await climb(2050);
    assert.ok(stone>0&&sand>stone+.05,[sand,stone].join('/'));
});

test('При старте в вязкой колее вращение нарастает плавно и прекращается при сбросе газа',async()=>{
    const soil={wheelSoftness:()=>1,rutAt:()=>.18,rut:()=>.18,rutCommit:()=>false,
        landscapeAt:noop,bedAt:noop,save:noop};
    const m=await fleet(()=>10,{},soil);
    m.put(0,0,0);m.enter();
    const tyre=m.objects.tractor.userData.wheels.find(w=>!w.front);
    const step=forward=>{m.update(1/60,null,{forward,right:0});return tyre.scrub;};
    step(0);
    const first=step(1);
    assert.ok(first>0&&first<1,first);
    for(let i=0;i<10;i++)step(1);
    assert.ok(tyre.scrub>first*2);
    assert.equal(step(0),0);
});

const loaded={tractor:{owned:true,x:0,z:0,yaw:0},trailer:{owned:true,hitched:true,x:0,z:-3.9,yaw:0}};
const bend=m=>{const a=m.box.yaw-m.box.trailer.yaw;return Math.abs(Math.atan2(Math.sin(a),Math.cos(a)));};
test('Задний ход с прицепом: с повёрнутым рулём и сразу после поворота прицеп не складывается',async()=>{
    for(const right of [-1,1]){
        const m=await fleet(()=>10,loaded);
        m.put(0,0,0);m.enter();assert.ok(m.hitched);
        const step=(forward,right,sec)=>{for(let i=0;i<sec*20;i++)m.update(.05,null,{forward,right});};
        step(-1,right,6);
        assert.ok(m.speed<-1,'едет, а не упёрся: '+m.speed);
        assert.ok(bend(m)>.2&&bend(m)<1.1,'угол сцепки '+bend(m));
        // Руль вправо — прицеп уходит вправо по ходу взгляда вперёд (−X при курсе 0).
        assert.equal(Math.sign(m.box.trailer.x),-right);
        // Поехал вперёд с поворотом, потом просто назад: прицеп сам выравнивается.
        step(1,right,3);step(0,0,2);step(-1,0,6);
        assert.ok(m.speed<-1);assert.ok(bend(m)<.12,'после поворота '+bend(m));
    }
});
test('Застрял на рыхлой земле: пониженная включается сама, на ровном выключается',async()=>{
    let mud=true;
    const soil={wheelSoftness:()=>mud?1:.1,rutAt:()=>mud?.3:0,rut:()=>mud?.3:0,rutCommit:()=>false,landscapeAt:noop,bedAt:noop,save:noop};
    const m=await fleet(()=>10,{},soil);
    m.put(0,0,0);m.enter();
    const step=(forward,sec)=>{for(let i=0;i<sec*20;i++)m.update(.05,null,{forward,right:0});};
    step(1,3);assert.equal(m.grip.lowGear,true);
    mud=false;step(1,5);assert.equal(m.grip.lowGear,false);
    assert.ok(m.speed>3);
});
test('Прицепить на ходу: трактор сам тормозит и сцепляется',async()=>{
    const keys={},m=await fleet(()=>10,{},undefined,keys);
    m.put(0,0,0);m.enter();
    Object.assign(m.state.trailer,{x:0,z:-2.1-1.8125-.45,yaw:0});
    for(let i=0;i<4;i++)m.update(.05,null,{forward:1,right:0});
    assert.ok(m.speed>0&&!m.hitched);
    keys.keydown({code:'KeyT',target:{},preventDefault:noop,stopImmediatePropagation:noop});
    for(let i=0;i<30;i++)m.update(.05,null,{forward:0,right:0});
    assert.ok(m.hitched);
});
test('Груз лежит внутри бортов прицепа',async()=>{
    const m=await fleet(()=>10,{trailer:{owned:true},load:Array.from({length:20},()=>0)},undefined,{},
        {litter:{model:(k,done)=>done(Object.assign(new THREE.Object3D(),{name:'bag'}))}});
    const bags=[];m.objects.trailer.traverse(o=>{if(o.name==='bag')bags.push(o.parent.position);});
    assert.equal(bags.length,20);
    // Мешок шириной до 0,5 м, кузов 1,28 × 2,17 м с серединой z −0,504.
    for(const p of bags)assert.ok(Math.abs(p.x)<=.45&&Math.abs(p.z+.504)<=.85,p.x+' '+p.z);
    assert.ok(Math.abs(bags[0].x)<.1);
});
