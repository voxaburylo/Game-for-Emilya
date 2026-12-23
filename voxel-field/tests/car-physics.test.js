'use strict';
// Машина на cannon-es RaycastVehicle: разгон, горка, камень, стоянка на склоне.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path'),{pathToFileURL}=require('node:url');
const {createCarPhysics}=require('../walk/car-physics.js');
const cannon=import(pathToFileURL(path.join(__dirname,'../walk/vendor/cannon-es.min.js')).href);
const ramp=g=>(x,z)=>{const u=z-3;return u<=0?0:u<6?g*u*u/12:g*(u-3);};
async function make(ground,shapes=[],model='hatchback',extra={},tune){
    const P=createCarPhysics(await cannon,{ground,collision:{gather:()=>shapes},soft:()=>.18,...extra});
    const wheels=[[.75,1.3,true],[-.75,1.3,true],[.75,-1.25,false],[-.75,-1.25,false]]
        .map(([x,z,front])=>({pivot:{position:{x,y:.31,z}},hub:.31,radius:.31,front}));
    const car={model,x:0,z:0,rot:model==='suv'?Math.PI:0,hw:.85,hd:2.05,v:0,steer:0,slip:0,tune};
    P.attach(car,wheels);
    // Після 30 додавань 1/30 виходить трохи менше ніж 1, тому лічимо кадри.
    const run=(sec,gas,turn=0,each)=>{
        const frames=Math.round(sec*30);
        for(let i=0;i<frames;i++){P.step(1/30,gas,turn);each?.(car,P.pose());}
    };
    run(.5,0);
    return {P,car,run};
}
test('разгон плавный: за 1 с меньше 18 км/ч, за 5 с больше 40 км/ч',async()=>{
    const m=await make(()=>0);
    let frames=0;
    m.run(1,1,0,()=>frames++);
    assert.equal(frames,30,'Рівно одна секунда при 30 Гц');
    assert.ok(m.car.v>1&&m.car.v<5,'1 с: '+m.car.v.toFixed(2));
    m.run(4,1);assert.ok(m.car.v>11,'5 с: '+m.car.v.toFixed(2));
});
test('на очень крутой горе (45°) хэтчбек сильно буксует и еле ползёт, внедорожник едет',async()=>{
    const m=await make(ramp(1));let slip=0;
    m.run(10,1,0,c=>slip=Math.max(slip,c.slip));
    assert.ok(m.car.v<1.5&&slip>.4,'v '+m.car.v.toFixed(1)+' slip '+slip.toFixed(2));
    const s=await make(ramp(1),[],'suv');s.run(10,1);
    assert.ok(s.car.z>30,'suv z '+s.car.z.toFixed(1));
});
test('отпустил газ на склоне — машина стоит',async()=>{
    // После газа машина ещё катится вверх по инерции — меряем с момента, когда встала.
    const m=await make(ramp(.4));m.run(6,1);m.run(2.5,0);const z=m.car.z;m.run(4,0);
    assert.ok(Math.abs(m.car.z-z)<2.5&&Math.abs(m.car.v)<.1,'сдвиг '+(m.car.z-z).toFixed(2));
});
test('на камне колесо подскакивает, машина переезжает его',async()=>{
    const m=await make(()=>0,[{x:.75,z:10,r:.5,rock:true}]);let lift=0;
    m.run(5,.6,0,(c,p)=>lift=Math.max(lift,...p.wheels.map(w=>w.lift)));
    assert.ok(lift>.08&&m.car.z>14,'подъём '+lift.toFixed(3)+' z '+m.car.z.toFixed(1));
});
test('после удара в дерево назад выезжает сразу',async()=>{
    const m=await make(()=>0,[{x:0,z:14,r:.4,tag:1}]);m.run(4,1);const z=m.car.z;
    m.run(2,-1);assert.ok(m.car.z<z-3,'назад '+(z-m.car.z).toFixed(2));
});

test('полный руль на скорости: обычная машина держит дорогу, дрифт-машина идёт боком',async()=>{
    const slide=async tune=>{
        const m=await make(()=>0,[],'hatchback',{},tune);
        while(m.car.v<14)m.run(1/30,1);
        let beta=0;m.run(3,1,1,c=>beta=Math.max(beta,c.drift||0));
        return {deg:beta*57.3,v:m.car.v};
    };
    const road=await slide(),drift=await slide({race:2});
    assert.ok(road.deg<8&&road.v>5,'занос '+road.deg.toFixed(1)+'°');
    assert.ok(drift.deg>8&&drift.deg<50&&drift.v>5,'дрифт '+drift.deg.toFixed(1)+'°');
});
test('в жидкой грязи машина вязнет',async()=>{
    const m=await make(()=>0,[],'hatchback',{soft:()=>1});
    m.run(6,1);assert.ok(m.car.v<4.5,'v '+m.car.v.toFixed(2));
});
test('машина на стоянке у склона не сползает сама, пока её не толкнут',async()=>{
    // Площадка у «Сельхозтехники» на пригорке: тяжёлая машина за 10 с уезжала на 11 м, хотя к нему не подъезжали.
    const other={x:8,z:0,rot:Math.PI/2,hw:1,hd:2.43,model:'muscle',mesh:{position:{x:8,y:0,z:0},rotation:{y:Math.PI/2}}};
    const m=await make(x=>-x*.14,[other]);
    m.run(10,0);
    assert.ok(Math.hypot(other.x-8,other.z)<.02,'сползла на '+Math.hypot(other.x-8,other.z).toFixed(2)+' м');
});
test('стоящую машину можно толкнуть, удар заметен',async()=>{
    const other={x:0,z:14,rot:0,hw:.85,hd:2.05,model:'hatchback',mesh:{position:{x:0,y:0,z:14},rotation:{y:0}}};
    const m=await make(()=>0,[other]);let hit=0;
    m.run(4,1,0,c=>{if(c.hit){hit=Math.max(hit,c.hit);c.hit=0;}});
    assert.ok(other.z>15&&other.mesh.position.z===other.z&&hit>2,'z '+other.z.toFixed(2)+' удар '+hit.toFixed(1));
});
test('забор на скорости ломается, машина едет дальше',async()=>{
    const fence={x:0,z:15,hw:3,hd:.05,rot:0,breakable:true},shapes=[fence];let broke=0;
    const smash=(x,z,r)=>{if(shapes.length&&Math.abs(z-fence.z)<r+.1){shapes.length=0;broke++;return 1;}return 0;};
    const m=await make(()=>0,shapes,'hatchback',{smash});m.run(5,1);
    assert.ok(broke===1&&m.car.z>18,'z '+m.car.z.toFixed(1));
});
test('машина, попавшая в ручей, выезжает на берег сама (и вперёд, и назад)',async()=>{
    // Ручей вдоль оси z шириной 4 м: дно 0,4 м под водой, берега пологие (уклон 0,3).
    const L=0,ground=(x,z)=>Math.abs(x)<2?L-.4:L-.4+(Math.abs(x)-2)*.3;
    const ok=(x,z)=>ground(x,z)>=L-.04,depth=(x,z)=>L-ground(x,z);
    for(const gas of [1,-1]){
        const m=await make(ground,[],'suv',{ok,depth});
        // Поворачиваем к берегу и жмём газ.
        m.run(8,gas,gas);
        assert.ok(ok(m.car.x,m.car.z),'машина осталась в воде: x '+m.car.x.toFixed(2)+' газ '+gas);
    }
});
test('с сухого берега в реку машина не заезжает',async()=>{
    const ground=(x,z)=>z<12?0:-1,ok=(x,z)=>ground(x,z)>=-.04,depth=(x,z)=>-ground(x,z);
    const m=await make(ground,[],'hatchback',{ok,depth});m.run(8,1);
    assert.ok(m.car.z<12,'z '+m.car.z.toFixed(2));
});

test('застряла на брюхе на бугре — сама выбирается',async()=>{
    const hump=(x,z)=>Math.max(0,.55-Math.abs(z-8)*.55);
    const m=await make(hump);m.run(8,.6);
    // с новым мотором может и переехать бугор сама — главное, не осталась на нём
    assert.ok(Math.abs(m.car.z-8)>2,'z '+m.car.z.toFixed(2)+' rescued '+m.car.rescued);
});
test('перевернулась — встаёт на колёса',async()=>{
    const m=await make(()=>0);
    const C=await cannon;m.P.body.quaternion.setFromAxisAngle(new C.Vec3(0,0,1),Math.PI);m.P.body.position.y+=1;
    m.run(4,0);
    const up=m.P.body.quaternion.vmult(new C.Vec3(0,1,0)).y;
    assert.ok(up>.9,'up '+up.toFixed(2));
});
test('со шноркелем машина переезжает брод (до 0,55 м), без него — нет; глубже не едет',async()=>{
    // брод: от z 12 до 20 глубина 0,45 м, дальше снова берег
    const ford=(x,z)=>z<12||z>20?0:-.45,ok=(x,z)=>ford(x,z)>=-.04,depth=(x,z)=>-ford(x,z);
    const a=await make(ford,[],'hatchback',{ok,depth});a.car.tune={snork:true};a.run(10,1);
    assert.ok(a.car.z>20,'со шноркелем z '+a.car.z.toFixed(2));
    // без шноркеля в воду не въезжает (застрявшую машину самовыезд может переставить, но не в воду)
    const b=await make(ford,[],'hatchback',{ok,depth});let wet=0;b.run(8,1,0,car=>{if(car.z>12.3&&car.z<19.7)wet++;});
    assert.ok(wet<3,'без шноркеля кадров в воде '+wet);
    const deep=(x,z)=>z<12?0:-1;
    const c=await make(deep,[],'hatchback',{ok:(x,z)=>deep(x,z)>=-.04,depth:(x,z)=>-deep(x,z)});c.car.tune={snork:true};let deepWet=0;c.run(8,1,0,car=>{if(car.z>12.3)deepWet++;});
    assert.ok(deepWet<3,'глубоко, кадров в воде '+deepWet);
});
test('нос в канаве поперёк дороги — выбирается вперёд, за канаву',async()=>{
    const ditch=(x,z)=>{const u=Math.abs(z-6);return u<1.2?-.9+u*.2:u<2?-.66+(u-1.2)*.8:0;};
    const m=await make(ditch);m.run(12,1);
    assert.ok(m.car.z>10,'z '+m.car.z.toFixed(1)+' rescued '+(m.car.rescued||0));
});
test('в траншее — ставится наверх, а не по дну той же траншеи',async()=>{
    const trench=(x,z)=>Math.abs(z)<3?-1:Math.abs(z)<3.6?-1+(Math.abs(z)-3)*1.7:0;
    const m=await make(trench);m.run(10,1);
    assert.ok(trench(m.car.x,m.car.z)>-.2,'x '+m.car.x.toFixed(1)+' z '+m.car.z.toFixed(1));
});
// Тюнинг с плюсами и минусами (garage.js → c.tune → tuneOf).
async function tuned(tune,model='suv'){
    const P=createCarPhysics(await cannon,{ground:()=>0,collision:{gather:()=>[]},soft:()=>0});
    const wheels=[[.8,1.4,true],[-.8,1.4,true],[.8,-1.35,false],[-.8,-1.35,false]]
        .map(([x,z,front])=>({pivot:{position:{x,y:.36,z}},hub:.36,radius:.36,front}));
    const car={model,x:0,z:0,rot:model==='suv'?Math.PI:0,hw:.9,hd:2.2,v:0,steer:0,slip:0,tune};
    P.attach(car,wheels);
    let roll=0;
    const run=(sec,gas,turn=0)=>{for(let t=0;t<sec;t+=1/30){P.step(1/30,gas,turn);const q=P.pose().q;
        // крен: насколько «верх» машины отклонился вбок
        const up={x:2*(q.x*q.y-q.w*q.z),y:1-2*(q.x*q.x+q.z*q.z),z:2*(q.y*q.z+q.w*q.x)};roll=Math.max(roll,Math.acos(Math.min(1,up.y)));}};
    run(.5,0);
    return {car,run,get roll(){return roll;}};
}
test('тюнинг: тяжёлый обвес — разгон хуже, грязевые шины — медленнее на асфальте',async()=>{
    const base=await tuned({});base.run(3,1);
    const heavy=await tuned({bull:true,winch:true,rear:true,sliders:true,rack:true});heavy.run(3,1);
    assert.ok(heavy.car.v<base.car.v-.05,`обвес ${heavy.car.v.toFixed(2)} против ${base.car.v.toFixed(2)}`);
    const road=await tuned({});road.run(14,1);
    const mud=await tuned({tyre:2});mud.run(14,1);
    assert.ok(mud.car.v<road.car.v-.3,`грязевые ${mud.car.v.toFixed(2)} против ${road.car.v.toFixed(2)}`);
});
test('тюнинг: лифт и большие колёса кренятся в повороте сильнее, низкая подвеска — меньше',async()=>{
    const go=async tune=>{const m=await tuned(tune);m.run(4,1);m.run(2.5,.6,1);return m.roll;};
    const low=await go({lift:-1}),mid=await go({}),high=await go({lift:1,tyre:2});
    assert.ok(high>mid&&mid>low,`крен: низко ${low.toFixed(3)}, обычно ${mid.toFixed(3)}, лифт ${high.toFixed(3)}`);
});
test('в горку 30° хэтчбек заезжает, внедорожник — уверенно',async()=>{
    const m=await make(ramp(.58));m.run(10,1);
    assert.ok(m.car.z>25,'хэтчбек z '+m.car.z.toFixed(1));
    const s=await make(ramp(.58),[],'suv');s.run(10,1);
    assert.ok(s.car.z>45,'suv z '+s.car.z.toFixed(1));
});
test('упёрлась в брод — помощь не перебрасывает машину через воду',async()=>{
    const m=await make(()=>0,[],'hatchback',{ok:(x,z)=>!(z>7&&z<15),depth:(x,z)=>z>7&&z<15?.45:0});
    let far=0;m.run(10,1,0,c=>far=Math.max(far,c.z));
    assert.ok(far<15,'z '+far.toFixed(1));
});
