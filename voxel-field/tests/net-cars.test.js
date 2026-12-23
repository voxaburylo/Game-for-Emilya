'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {THREE,context,noop}=require('../tools/actor-harness');
const read=f=>fs.readFileSync(path.join(__dirname,'../walk',f),'utf8');

// Часы под контролем теста: и библиотека снимков, и net.js видят одно время.
let clock=1_000_000;
class FakeDate extends Date{static now(){return clock;}}
context.Date=FakeDate;
Object.assign(context,{furnitureKinds:{wallBack:[],tabletop:[],ceiling:[]},furnitureSpecial:{}});
for(const f of ['vendor/snapshot-interpolation.min.js','car-physics.js','street-cars.js','garage.js','net-cars.js'])
    vm.runInContext(read(f)+(f.includes('snapshot')?';this.Snap=Snap;':''),context,{filename:f});
context.performance={now:()=>clock};

// Настоящая модель машины из игры, без сети и без GPU.
function loadCar(model){
    const b=fs.readFileSync(path.join(__dirname,'../walk/city/cars/'+model+'.glb'));
    return new THREE.GLTFLoader().parseAsync(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength),'').then(a=>a.scene);
}

test('Своя машина упаковывается коротко и читается обратно; мусор из сети отбрасывается',()=>{
    const s={model:'niva',x:12.345,y:1.2,z:-40.5,q:{x:0,y:.7071,z:0,w:.7071},steer:.3,v:11.2,brake:true,lights:false,blink:-1};
    const p=context.packNetCar(s);
    assert.ok(JSON.stringify(p).length<64,'слишком длинное сообщение');
    const u=context.unpackNetCar(p);
    assert.equal(u.model,'niva');
    assert.ok(Math.abs(u.x-12.35)<.01&&Math.abs(u.z+40.5)<.01);
    assert.ok(Math.abs(u.q.y-.7071)<.002);
    assert.equal(u.brake,true);assert.equal(u.blink,-1);
    for(const bad of [null,'x',[1,2,3],[99,0,0,0,0,0,0,1000,0,0,0],[0,0,0,0,0,0,0,1000,0,0,99],[0,1.5,0,0,0,0,0,1000,0,0,0],
        [0,0,0,0,0,0,0,1000,5000,0,0],[0,'1',0,0,0,0,0,1000,0,0,0]])
        assert.equal(context.unpackNetCar(bad),null,JSON.stringify(bad));
    assert.equal(context.packNetCar({...s,model:'../../evil'}),undefined);
});

test('Тюнинг из сети: только известные поля и честные значения',()=>{
    const t=context.cleanNetTune({paint:0xc0221d,rim:-5,neon:0x2fa4ff,wing:true,tyre:2,lift:7,brake:1,bull:'yes',hp:250,src:'http://x',engine:3});
    assert.deepEqual({...t},{tyre:2,brake:1,engine:3,wing:true,paint:0xc0221d,neon:0x2fa4ff,hp:100});
});

test('Чужая машина видна с цветом и спойлером, едет плавно между снимками и пропадает при выходе',async()=>{
    const scene=new THREE.Scene();
    const garage=context.createCarGarage(THREE,{scene,earth:{family:{}},furniture:{},collision:{},ground:()=>0});
    let loaded;
    const cars=context.createNetCars(THREE,scene,{load:model=>(loaded=loadCar(model)),dress:c=>garage.dress(c)});
    const send=(x,tune)=>{
        cars.receive('p1',context.packNetCar({model:'hatchback',x,y:0,z:5,q:{x:0,y:0,z:0,w:1},steer:0,v:8.3}),tune,clock);
    };
    send(0,{paint:0xc0221d,wing:true});
    await loaded; // Дожидаемся разбора GLB, независимо от загрузки процессора.
    for(let i=1;i<=6;i++){clock+=125;send(i,undefined);cars.update(.016);}
    const c=cars.car('p1');
    assert.ok(c.mesh,'машина не появилась');
    assert.ok(scene.children.includes(c.mesh));
    // Позиция — между снимками, позади последнего (буфер), а не рывком на последнем.
    const x=c.mesh.position.x;
    assert.ok(x>0&&x<6,'x='+x);
    clock+=40;cars.update(.04);
    assert.ok(c.mesh.position.x>x,'машина не двигается между пакетами');
    // Цвет кузова — от игрока, а не заводской; спойлер на месте.
    const body=c.look.body[0];
    assert.equal(body.on.value,1);
    assert.equal(body.color.value.getHex(),0xc0221d);
    assert.ok(c.look.wing?.visible,'нет спойлера');
    cars.receive('p1',null);
    assert.equal(cars.car('p1'),undefined);
    assert.ok(!scene.children.includes(c.mesh),'машина осталась после выхода');
});

// net.js целиком, канал в памяти (как в remote-ride.test.js): ни сокетов, ни базы.
function room(drive){
    const events={},sent=[],scene=new THREE.Scene(),received=[],dropped=[];
    const player={x:0,y:0,z:0,yaw:0,anim:'idle',rate:24,model:'mark'};
    const channel={track:noop,subscribe:cb=>cb('SUBSCRIBED'),on:(kind,{event},cb)=>{events[event]=cb;},
        send:({event,payload})=>{if(event==='pos')sent.push(payload);}};
    const client={channel:()=>channel,from:()=>({select:()=>({eq:()=>({maybeSingle:()=>new Promise(()=>{})})})})};
    const pen={measureText:()=>({width:80}),beginPath:noop,roundRect:noop,fill:noop,fillText:noop};
    const body=new THREE.Group();
    const fakeCars=()=>({receive:(pid,car,tune)=>{received.push({car,tune});return context.unpackNetCar(car);},
        update:noop,drop:pid=>dropped.push(pid),car:()=>({mesh:{position:new THREE.Vector3(3,0,4)}})});
    const ctx=vm.createContext({URLSearchParams,location:{search:''},performance:{now:()=>clock},Date:FakeDate,
        document:{createElement:()=>({getContext:()=>pen}),head:{append:noop},body:{append:noop}},
        window:{},setInterval:noop,addEventListener:noop,Account:{client},supabase:{},console,
        createNetCars:fakeCars,packNetCar:context.packNetCar});
    for(const f of ['net-crowd.js','net.js'])vm.runInContext(read(f),ctx);
    const net=ctx.createNet(THREE,scene,{earth:{},furniture:{},floor:()=>0,self:()=>player,names:{mark:'Марк'},
        loadResident:async()=>({body,play:noop,height:1.7})});
    net.useCar(()=>drive.state);
    return {sent,received,dropped,body,step(dt=.13){clock+=dt*1000;net.update(dt);},
        receive(msg){events.pos({payload:{...player,id:'other',...msg}});}};
}

test('В сообщение pos уходит своя машина и её тюнинг; пешком — как раньше',()=>{
    const drive={state:null},g=room(drive);
    g.step();
    assert.equal('car' in g.sent[0],false);
    drive.state={model:'niva',x:1,y:0,z:2,q:{x:0,y:0,z:0,w:1},steer:0,v:5,tune:{paint:0x2c5fb5,tyre:2}};
    g.step();
    const m=g.sent.at(-1);
    assert.ok(Array.isArray(m.car)&&m.car.length===11);
    assert.deepEqual({...m.tune},{paint:0x2c5fb5,tyre:2});
    assert.ok(Number.isFinite(m.t));
    drive.state={...drive.state,x:2};
    g.step();
    assert.equal('tune' in g.sent.at(-1),false,'тюнинг уходит в каждом сообщении');
    // Больше трафика не стало: по-прежнему не чаще ~8 раз в секунду.
    const before=g.sent.length;
    for(let i=0;i<10;i++){drive.state={...drive.state,x:3+i};g.step(.05);}
    assert.ok(g.sent.length-before<=5,'слишком часто: '+(g.sent.length-before));
    drive.state=null;g.step();
    assert.equal('car' in g.sent.at(-1),false);
});

test('Житель в чужой машине спрятан, вышел — снова виден, машина убрана',async()=>{
    const g=room({state:null});
    g.receive({});await new Promise(r=>setTimeout(r,10));
    g.receive({car:context.packNetCar({model:'suv',x:3,y:0,z:4,q:{x:0,y:0,z:0,w:1},steer:0,v:3}),tune:{rim:0xd4a636}});
    g.step();
    assert.equal(g.body.visible,false);
    assert.equal(g.received.at(-1).tune.rim,0xd4a636);
    g.receive({});g.step();
    assert.equal(g.body.visible,true);
    assert.deepEqual(g.dropped,['other']);
});

test('Чужая машина оставляет колею всеми колёсами; в прыжке и после выезда — нет',async()=>{
    const scene=new THREE.Scene(),calls=[],lifts=[];let commits=0;
    const tyres={wheel:(id,x,z,yaw,w,load,sign)=>calls.push({id,x,z,sign}),lift:id=>lifts.push(id),commit:()=>commits++};
    let air=0;
    let loaded;
    const cars=context.createNetCars(THREE,scene,{load:model=>(loaded=loadCar(model)),dress:noop,tyres:()=>tyres,ground:()=>-air});
    const send=x=>cars.receive('p2',context.packNetCar({model:'niva',x,y:0,z:0,q:{x:0,y:0,z:0,w:1},steer:0,v:6}),undefined,clock);
    send(0);await loaded; // Дожидаемся разбора GLB, независимо от загрузки процессора.
    for(let i=1;i<=8;i++){clock+=125;send(i*.75);cars.update(.125);}
    const ids=new Set(calls.map(c=>c.id));
    assert.equal(ids.size,4,'колёс со следом: '+ids.size);
    assert.ok(commits>0,'колея не сохранена в землю');
    // Колёса едут вперёд — их точки сдвигаются по x.
    const one=calls.filter(c=>c.id===[...ids][0]);
    assert.ok(one.at(-1).x>one[0].x);
    // Машина высоко над землёй (трамплин): следа нет.
    const before=calls.length;air=3;
    clock+=125;send(7);cars.update(.125);
    assert.equal(calls.length,before);
    cars.receive('p2',null);
    assert.ok(lifts.length>=4);
});
