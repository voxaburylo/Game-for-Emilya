'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {THREE,noop}=require('../tools/actor-harness');

async function fleet(ground,profile,earth,keys={},extras={}){
    const node=()=>({style:{},classList:{add:noop,toggle:noop,remove:noop},
        getContext:()=>({fillRect:noop,strokeRect:noop,fillText:noop,createRadialGradient:()=>({addColorStop:noop})}),
        setAttribute:noop,addEventListener:noop,append:noop,querySelector:node,querySelectorAll:()=>[]});
    const document={...node(),createElement:node,head:node(),body:node()};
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
    assert.ok(m.box.z>4.5&&m.box.z+m.box.len/2<=7-.065);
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
        assert.ok(m.box.z> -7);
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
