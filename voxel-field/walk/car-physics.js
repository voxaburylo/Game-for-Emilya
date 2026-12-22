'use strict';
// Настоящая физика легковой машины (17.12.2026). Готовый движок cannon-es (MIT, vendor/),
// его RaycastVehicle: у каждого колеса своя пружина-подвеска и своё сцепление с землёй.
// Поэтому машина плавно разгоняется, на камне колесо подпрыгивает, кузов качается,
// а в слишком крутую или мягкую горку колёса буксуют и машина сползает назад.
//
// createCarPhysics(C,{ground,collision,soft}) — C: модуль cannon-es.
//   attach(car,wheels)   — машина из street-cars (x,z,rot,model,hw,hd), колёса из carRig
//   step(dt,gas,turn)    — шаг; пишет car.x/z/rot/v/steer/brake/slip
//   pose()               — {x,y,z,quaternion} начала модели (низ колёс) и положение колёс
//   detach()
// Модели машин: масса, высота кузова, глаза водителя, полный привод, тяга, жёсткость подвески.
// flip — модель смотрит назад (suv из Gazebo повёрнута на 180°).
var carSpecs={
    hatchback:{mass:1100,top:1.35,eye:1.19},
    Hybrid:{mass:1350,top:1.35,eye:1.19},
    suv:{mass:1900,top:1.6,eye:1.52,flip:1,awd:1,pull:1.4,stiff:28,load:.75},
    niva:{mass:1250,top:1.62,eye:1.42,awd:1,pull:1.35,stiff:30,load:.7,lampX:.6,lampY:.72},
    // Легковые 22.12.2026: седан семьи, маслкар, спорткупе, суперкар.
    // lamps — место левой фары и левого фонаря (x, y, z) и размер огня по осям, по стеклу фары: у скошенного носа огонь не висит перед бампером.
    zhiguli:{tight:1,mass:1030,top:1.41,eye:1.12,pull:.88,stiff:30,lamps:[[.515,.67,1.735,1.55,.62,.35],[.5,.69,-2.2,1.6,.7,.35]]},
    muscle:{tight:1,mass:1750,top:1.37,eye:1.02,pull:1.22,stiff:34,load:.6,lamps:[[.685,.715,2.275,.72,.72,.45],[.5,.825,-2.45,2.3,.5,.4]]},
    coupe:{tight:1,mass:1420,top:1.26,eye:.96,pull:1.28,stiff:38,lamps:[[.645,.665,1.765,.75,.62,.6],[.62,.745,-2.06,1.6,.42,.7]]},
    supercar:{tight:1,mass:1380,top:1.16,eye:.88,awd:1,pull:1.36,stiff:40,lamps:[[.645,.555,1.76,.6,.42,.55],[.6,.71,-2.1,2.2,.4,.4]]}};
function carSpec(c){return carSpecs[c?.model]||carSpecs.hatchback;}
// Гоночные настройки (22.12.2026). Меняются здесь, проверка — tools/race-laps.cjs и tests/car-control.test.js.
//   grip — сцепление шин с асфальтом; power — Вт на кг; top — потолок без тюнинга, м/с; pull — тяга с места, м/с²
//   loose — насколько зад отпускает в крутом повороте; stop — тормоза
const RACE=globalThis.RACE_TUNE||{grip:1.12,power:92,top:20.5,pull:5.4,first:1.8,loose:.45,stop:.034};
// Коробка передач. Схема (передачи по скорости, пауза тяги при переключении) — из Sketchbook,
// https://github.com/swift502/Sketchbook, Car.ts, MIT © 2020 swift502. Границы те же, что у звука мотора (engine-sound.js).
const GEARS=[5.35,8.65,12.45,16.9,21.6,27.5,99];
function shiftGear(c,v,dt){
    c.gear=Math.max(1,c.gear||1);c.shift=Math.max(0,(c.shift||0)-dt);
    if(c.shift<=0){
        if(v>GEARS[c.gear-1]*.96&&c.gear<6){c.gear++;c.shift=.11;}
        else if(c.gear>1&&v<GEARS[c.gear-2]*.66)c.gear--;
    }
    return c.shift>0?.35:1;
}
// Насколько грязь тормозит, м/с². deep 0…1 — глубина, v — скорость, tyre — шины (1 дорожные, .48 грязевые).
// Одна формула для игрока и для соперников (race-events.js): все буксуют одинаково.
function raceMud(deep,v,tyre=1){return deep*tyre*(.4+.42*Math.max(0,v-1));}
const STEER=1.2;   // запас руля сверх сцепления: 1 — без заноса, больше — легче пустить боком
const carMass=Object.fromEntries(Object.entries(carSpecs).map(([k,v])=>[k,v.mass]));
// Тюнинг машины в числа для физики. c.tune заполняет garage.js (dress).
// Гонки (race-garage.js, 19.12.2026): race 1 — слики, 2 — дрифт-шины вместе с блокировкой
// заднего привода; light 0–2 — облегчение (сняты сиденья, запаска, шумоизоляция).
function tuneOf(c){
    const t=c.tune||{},race=t.race||0,tyre=race?0:t.tyre||0,rwd=race===2,drive=rwd?2:t.drive??(carSpec(c).awd?1:0),lift=t.lift||0;
    // Каждая деталь даёт плюс и минус (garage.js показывает это полосками):
    // большие грязевые шины — проходимость, но машину сильнее качает и она медленнее на дороге;
    // лифт — выше над камнями, но центр тяжести выше: больше кренится и легче опрокинуть;
    // низкая подвеска — устойчивая и быстрая на асфальте, но цепляет днищем;
    // железо (кенгурятник, лебёдка, бампер, пороги, багажник) — защищает от поломок, но утяжеляет.
    const extra=(t.bull?60:0)+(t.winch?40:0)+(t.rear?55:0)+(t.sliders?35:0)+(t.rack?45:0);
    // Регулировка пружин отдельно от клиренса. Демпфирование растёт с корнем жёсткости.
    const spring=t.spring===1?1.32:t.spring===-1?.76:1;
    return {tyre,drive,race,rwd,lift,spring,rise:t.rise||0,extra,
        // на асфальте грязевые шины держат чуть хуже, слики — лучше всех
        grip:race===1?1.14:race===2?.98:[1,.97,.93][tyre],
        // на мягкой земле, песке, в грязи грязевые намного лучше (с расширителями шина шире); слики там скользят
        soft:race===1?.85:race===2?.62:[.5,.3,.14][tyre]*(t.flares&&tyre?.85:1),
        mud:race===1?1.5:race===2?1.15:[1,.72,.48][tyre],   // как сильно вязнут в трясине
        rearGrip:rwd?.86:1,              // дрифт-шины: зад держит слабее — машину легко сорвать в занос
        slide:rwd?.62:.26,               // до какого угла заноса зад ещё «отпускает» (у обычных ~15°)
        // насколько зад уводит в резком повороте: слики держат, спойлер прижимает
        loose:(race===1?.3:race===2?.65:RACE.loose)*(t.wing?.6:1),
        mass:[1,.9,.82][t.light||0],     // облегчение: машина легче, а мотор тот же — разгон быстрее
        brakes:[1,1.4,1.85][t.brakes||0],
        roll:.05+[0,.012,.025][tyre]+(lift>0?.035:lift<0?-.02:0)+(t.rack?.012:0),   // крен в повороте
        bounce:[2.4,2.1,1.75][tyre]*(lift>0?.92:1)*Math.sqrt(spring),                                   // меньше — дольше качается
        top:[1,.97,.9][tyre]*(lift<0?1.05:lift>0?.96:1)*(t.rack?.96:1)*(t.wing?1.03:1),
        pull:drive>=1&&!carSpec(c).awd&&!rwd?1.15:1};
}
// Вода и снег меняют сцепление на твёрдом покрытии, но не превращают его в грязь.
function raceTraction(t,wet,snow,speed){
    const film=Math.min(1,Math.max(0,wet))*(.65+.35*Math.min(1,Math.abs(speed)/18));
    const loss=film*(t.race===1?.48:t.race===2?.35:t.tyre===2?.33:.24);
    return 1-Math.max(loss,Math.min(1,Math.max(0,snow))*(t.tyre?.39:t.race===1?.68:.55));
}
function createCarPhysics(C,{ground,collision,traction=null,soft=()=>0,sink=()=>0,ok=()=>true,depth=()=>1,smash=null,home=null,rivals=null,rally=null,verge=null}){
    const world=new C.World({gravity:new C.Vec3(0,-9.82,0)});
    world.broadphase=new C.SAPBroadphase(world);
    world.solver.iterations=10;
    // cannon-es ограничивает трение импульсом, а не силой, поэтому коэффициент делим на частоту шага.
    // Без этого трение было в 60 раз сильнее: машина, чиркнув стену под 10°, прилипала намертво.
    const slick=new C.Material('wall'),metal=new C.Material('car');
    world.defaultContactMaterial.friction=.35/60;
    world.addContactMaterial(new C.ContactMaterial(slick,metal,{friction:.06/60,restitution:.05}));
    world.defaultContactMaterial.restitution=.05;
    let stuck=0,pushing=0,anchor=null,field=null,walls=[],wallKey='',wallClock=0,car=null,vehicle=null,chassis=null,info=null,last=null;
    const tmp=new C.Vec3(),fw=new C.Vec3(),LAND=2;   // LAND — слой земли в столкновениях

    // Земля — кусок карты высот 32 × 32 м с шагом 0,5 м вокруг машины, переносится следом.
    function makeField(x,z){
        if(field)world.removeBody(field.body);
        // Привязка к мировой сетке сохраняет один профиль под колёсами при переносе поля.
        x=Math.round(x*2)*.5;z=Math.round(z*2)*.5;
        const es=.5,N=65,L=es*(N-1),x0=x-L/2,z0=z-L/2,data=[];
        // Сдвиг на 7 м: старые высоты берём готовыми, заново считаем новую полосу и место вокруг машины
        // (там могла появиться колея). Иначе на скорости каждые полсекунды был заметный рывок.
        const old=field&&Math.abs(field.x-x)<L&&Math.abs(field.z-z)<L?field:null,di=old?Math.round((x-old.x)/es):0,dj=old?Math.round((old.z-z)/es):0;
        for(let i=0;i<N;i++){
            const row=[];
            for(let j=0;j<N;j++){
                const near=Math.abs(i-32)<9&&Math.abs(j-32)<9,h=old&&!near?old.data[i+di]?.[j+dj]:undefined;
                row.push(h??ground(x0+i*es,z0+L-j*es));
            }
            data.push(row);
        }
        const body=new C.Body({mass:0,collisionFilterGroup:LAND});
        body.addShape(new C.Heightfield(data,{elementSize:es}));
        body.quaternion.setFromEuler(-Math.PI/2,0,0);
        body.position.set(x0,0,z0+L);
        world.addBody(body);
        field={x,z,body,data,half:L/2};
        wallKey='';
    }
    // Деревья, стены, дома, заборы — те же фигуры, что у жителя (collision.js).
    // Невысокий камень — полушар в земле: на него можно наехать, колесо подпрыгнет.
    function refreshWalls(){
        const r=14,x=chassis?chassis.position.x:car.x,z=chassis?chassis.position.z:car.z;
        // Другие машины на стоянке — не стены: их можно толкнуть (см. pushCars).
        // Берём их с запасом, чтобы толкнутая машина упёрлась в соседнюю, а не въехала в неё.
        const shapes=collision.gather(x-r,z-r,x+r,z+r).filter(s=>!(s.mesh&&s.model));
        const R=20;
        for(const s of collision.gather(x-R,z-R,x+R,z+R))if(s.mesh&&s.model&&!s.driven&&s!==car&&!parked.has(s))addParked(s);
        const key=shapes.map(s=>s.r!==undefined?[s.x,s.z,s.r]:[s.x,s.z,s.hw,s.hd,s.rot||0]).map(a=>a.map(v=>(+v).toFixed(2)).join(',')).join(';');
        if(key===wallKey)return;
        wallKey=key;
        for(const w of walls)world.removeBody(w);
        walls=[];
        for(const s of shapes){
            const y=ground(s.x,s.z),b=new C.Body({mass:0,material:slick});
            if(s.rock&&s.r<.8){
                b.addShape(new C.Sphere(s.r));
                b.position.set(s.x,y-s.r*.55,s.z);
            }else if(s.r!==undefined){
                b.addShape(new C.Cylinder(s.r,s.r,4,10));
                b.position.set(s.x,y+1.6,s.z);
                b.tag=s.tag;   // дерево: от удара качается крона
            }else{
                b.addShape(new C.Box(new C.Vec3(s.hw,2,s.hd)));
                b.quaternion.setFromAxisAngle(new C.Vec3(0,1,0),s.rot||0);
                b.position.set(s.x,y+1.6,s.z);
            }
            world.addBody(b);walls.push(b);
        }
    }

    // Стоящая машина: тяжёлый ящик на ручнике. Сдвинуть можно, но она быстро встаёт.
    const parked=new Map();
    function addParked(s){
        // Земли не касается: высоту ставит pushCars, а на склоне ящик сам сползал вниз на десяток метров.
        const b=new C.Body({mass:carMass[s.model]||1200,linearDamping:.9,angularDamping:.9,collisionFilterMask:~LAND});
        b.addShape(new C.Box(new C.Vec3(s.hw,.55,s.hd)));
        b.linearFactor.set(1,0,1);b.angularFactor.set(0,1,0);
        b.position.set(s.x,ground(s.x,s.z)+.85,s.z);
        b.quaternion.setFromAxisAngle(new C.Vec3(0,1,0),s.rot||0);
        b.allowSleep=true;b.sleepSpeedLimit=.15;
        world.addBody(b);parked.set(s,{body:b,x:s.x,z:s.z,rot:s.rot||0});
    }
    function pushCars(){
        for(const [s,p] of parked){
            const b=p.body,far=Math.hypot(b.position.x-chassis.position.x,b.position.z-chassis.position.z)>26;
            if(far||s.driven){world.removeBody(b);parked.delete(s);continue;}
            const dx=b.position.x-p.x,dz=b.position.z-p.z;
            const yaw=2*Math.atan2(b.quaternion.y,b.quaternion.w);
            if(Math.abs(dx)+Math.abs(dz)<1e-4&&Math.abs(yaw-p.rot)<1e-4)continue;
            p.x=s.x=b.position.x;p.z=s.z=b.position.z;p.rot=s.rot=yaw;
            b.position.y=ground(s.x,s.z)+.85;
            s.moved=true;
            if(s.mesh){s.mesh.position.x+=dx;s.mesh.position.z+=dz;s.mesh.position.y+=ground(s.x,s.z)-ground(s.x-dx,s.z-dz);s.mesh.rotation.y=yaw;}
        }
    }
    // Соперники в гонке (race-events.js — машины игры, net-cars.js — живые игроки). У каждого своё
    // движение, а движок считает только удар: перед шагом ставим ящик на место соперника с его скоростью,
    // после шага смотрим, как удар её изменил, и отдаём обратно (bump). Земли и стен этот ящик не касается.
    const racers=new Map();
    let rubbed=false;
    // Насколько ящики машин зашли друг в друга, м (меньше нуля — зазор). Разделяющие оси.
    function overlap(a,yaw){
        const dx=a.x-chassis.position.x,dz=a.z-chassis.position.z,f=forward(),l=Math.hypot(f.x,f.z)||1;
        const axes=[[f.x/l,f.z/l],[f.z/l,-f.x/l],[Math.sin(yaw),Math.cos(yaw)],[Math.cos(yaw),-Math.sin(yaw)]];
        const reach=(x,z,fx,fz,hw,hd)=>hd*Math.abs(x*fx+z*fz)+hw*Math.abs(x*fz-z*fx);
        let least=Infinity;
        for(const [x,z] of axes)least=Math.min(least,reach(x,z,axes[0][0],axes[0][1],car.hw*.95,car.hd)+
            reach(x,z,axes[2][0],axes[2][1],a.hw*.95,a.hd)-Math.abs(dx*x+dz*z));
        return least;
    }
    function placeRacers(dt){
        const live=new Set();
        for(const r of rivals?.()||[]){
            if(Math.abs(r.x-chassis.position.x)+Math.abs(r.z-chassis.position.z)>16)continue;
            live.add(r.key);
            let b=racers.get(r.key);
            if(!b){
                b=new C.Body({mass:r.mass||1100,material:metal,linearDamping:0,angularDamping:0,collisionFilterGroup:2,collisionFilterMask:4});
                b.addShape(new C.Box(new C.Vec3(r.hw*.95,.5,r.hd)));
                b.linearFactor.set(1,0,1);b.angularFactor.set(0,1,0);b.tag='car';
                world.addBody(b);racers.set(r.key,b);
            }
            b.position.set(r.x,(r.y??ground(r.x,r.z))+.85,r.z);
            b.quaternion.setFromAxisAngle(new C.Vec3(0,1,0),r.yaw);
            b.velocity.set(r.vx,0,r.vz);b.angularVelocity.set(0,0,0);b.aabbNeedsUpdate=true;
            // Поставили машину прямо внутрь другой (возврат на трассу, рывок сети): движок выстрелил бы
            // ею, поэтому плавно раздвигаем, а удары включаем, когда разъедутся.
            const deep=overlap(r,r.yaw);
            if(deep>.55)b.apart=true;else if(deep<.02)b.apart=false;
            b.collisionResponse=!b.apart;
            if(b.apart&&Math.abs(chassis.position.y-info.hub-b.position.y+.85)<1.2){
                const dx=chassis.position.x-r.x,dz=chassis.position.z-r.z,s=Math.sin(r.yaw),k=Math.cos(r.yaw);
                const side=dx*k-dz*s>=0?1:-1,push=Math.min(1,dt*6)*1.6*side;
                chassis.velocity.x+=k*push;chassis.velocity.z-=s*push;
                r.bump?.(-k*push,s*push,0);
            }
            b.rival=r;b.sent={x:b.velocity.x,z:b.velocity.z};
        }
        for(const [key,b] of racers)if(!live.has(key)){world.removeBody(b);racers.delete(key);}
    }
    function readRacers(){
        for(const b of racers.values()){
            const dx=b.velocity.x-b.sent.x,dz=b.velocity.z-b.sent.z;
            if(Math.abs(dx)+Math.abs(dz)<1e-3)continue;
            rubbed=true;b.rival.bump?.(dx,dz,b.angularVelocity.y);
        }
    }
    function attach(c,wheels){
        detach();
        car=c;
        const t=tuneOf(c),base=carMass[c.model]||1200,mass=base*t.mass,sign=carSpec(c).flip?-1:1;
        const hub=wheels.reduce((a,w)=>a+w.hub,0)/wheels.length;
        const radius=wheels.reduce((a,w)=>a+w.radius,0)/wheels.length;
        // Кузов: от 25 см над землёй до ~1,35 м. Начало тела — на высоте осей колёс.
        // Тюнинг (garage.js → c.tune): шины 0 дорожные/1 вездеходные/2 грязевые, тормоза 0–2,
        // подвеска -1 ниже/0/1 лифт, привод 0 обычный/1 полный/2 полный с блокировкой, обвес (масса).
        const rise=t.rise;
        // Обвес утяжеляет кузов, а мотор и тормоза те же — разгон и торможение чуть хуже.
        chassis=new C.Body({material:metal,mass:mass+t.extra,linearDamping:.02,angularDamping:.25});
        chassis.collisionFilterGroup=1|4;
        const low=.3+rise,top=carSpec(c).top+rise;
        chassis.addShape(new C.Box(new C.Vec3(c.hw*.95,(top-low)/2,c.hd*.9)),new C.Vec3(0,(top+low)/2-hub,0));
        // Бамперы до самого края модели (18.12.2026: раньше бампер на 20 см уходил в стену).
        // Они выше днища, чтобы не цепляться за порожек гаража или бордюр.
        const bump=.5,roof=top-.25;
        for(const end of [-1,1])chassis.addShape(new C.Box(new C.Vec3(c.hw*.95,(roof-bump)/2,c.hd*.06+.03)),
            new C.Vec3(0,(roof+bump)/2-hub,end*(c.hd*.94+.01)));
        // Центр тяжести пониже, чтобы на склоне не опрокидывалась от любого кочки.
        const yaw=c.rot+(sign<0?Math.PI:0);
        makeField(c.x,c.z);
        vehicle=new C.RaycastVehicle({chassisBody:chassis,indexRightAxis:0,indexUpAxis:1,indexForwardAxis:2});
        // Лифт: ход подвески длиннее и мягче — колёса дольше держат землю на кочках.
        const rest=.32,stiff=(carSpec(c).stiff||34)*(t.lift>0?.82:t.lift<0?1.2:1)*t.spring,sag=9.82/(4*stiff);
        const drive=[],axis=f=>{const a=wheels.filter(w=>w.front===f);return a.reduce((n,w)=>n+w.pivot.position.z*sign,0)/a.length;};
        for(const w of wheels){
            const x=w.pivot.position.x*sign,z=w.pivot.position.z*sign;
            const i=vehicle.addWheel({radius:w.radius||radius,directionLocal:new C.Vec3(0,-1,0),axleLocal:new C.Vec3(-1,0,0),
                chassisConnectionPointLocal:new C.Vec3(x,w.hub-hub+rest-sag,z),suspensionRestLength:rest,
                suspensionStiffness:stiff,dampingRelaxation:t.bounce,dampingCompression:3.6*t.bounce/2.4,maxSuspensionForce:1e6,
                maxSuspensionTravel:t.lift>0?.32:t.lift<0?.16:.22,rollInfluence:t.roll,frictionSlip:1.1,isFrontWheel:w.front,
                useCustomSlidingRotationalSpeed:true,customSlidingRotationalSpeed:-30});
            if(t.rwd?!w.front:t.drive>=1||carSpec(c).awd||w.front)drive.push(i);   // дрифт — только задние
        }
        vehicle.addToWorld(world);
        // Удар: сила столкновения для тряски камеры и звука.
        chassis.addEventListener('collide',e=>{
            const hit=Math.abs(e.contact.getImpactVelocityAlongNormal());
            if(hit>1.2&&car){car.hit=Math.max(car.hit||0,hit);if(e.body?.tag)car.hitTag=e.body.tag;globalThis.walkBlackbox?.event('car-hit',hit,0,e.body?.tag||'');}
        });
        info={mass,base,sign,hub,drive,wheels,rest,sag,rev:c.tuneRev||0,length:Math.abs(axis(true)-axis(false))||2.5};
        stand(c.x,c.z,yaw,.02);
        refreshWalls();
        last=null;
    }
    function detach(){
        for(const p of parked.values())world.removeBody(p.body);
        parked.clear();
        for(const b of racers.values())world.removeBody(b);
        racers.clear();
        if(vehicle)vehicle.removeFromWorld(world);
        vehicle=chassis=car=info=null;
    }
    const flatSpeed=()=>Math.hypot(chassis.velocity.x,chassis.velocity.z);
    function forward(){
        chassis.vectorToWorldFrame(tmp.set(0,0,1),fw);
        return fw;
    }
    function step(dt,gas,turn,braking=false,hand=false){
        if(!vehicle)return 0;
        // Ручник: на ходу держит только задние колёса — зад срывается, машина разворачивается; почти стоя — обычный тормоз.
        hand=hand&&Math.abs(chassis.velocity.dot(forward()))>3;
        if(braking||hand)gas=0;
        const c=car,{base:mass,drive}=info,t=tuneOf(c);   // мотор и тормоза — по массе без облегчения
        if(Math.hypot(chassis.position.x-field.x,chassis.position.z-field.z)>7)makeField(chassis.position.x,chassis.position.z);
        if((wallClock-=dt*Math.max(1,flatSpeed()/6))<=0||!wallKey){wallClock=.5;refreshWalls();}   // быстрее едем — чаще смотрим вперёд
        const f=forward(),v=chassis.velocity.dot(f);
        // Руль: плавно. На скорости колёса поворачиваются не сильнее, чем шины могут удержать
        // (с небольшим запасом на занос): полный руль — крутой вираж, а не срыв и разворот.
        const max=Math.min(.55,Math.atan(info.length*9.7*RACE.grip*t.grip*STEER/Math.max(1,v*v)));
        c.steerMax=max;
        const rate=!turn||turn*c.steer<0?13:9;
        c.steer+=(turn*max-c.steer)*(1-Math.exp(-rate*dt));
        // Угол заноса: насколько скорость смотрит мимо носа машины.
        const vel=chassis.velocity,flat=Math.hypot(vel.x,vel.z);
        const raw=flat>2?Math.abs(Math.atan2(vel.x*f.z-vel.z*f.x,vel.x*f.x+vel.z*f.z)):0;
        const beta=raw>Math.PI/2?Math.PI-raw:raw;   // задним ходом угол считается от хвоста
        c.drift=beta;
        // Сцепление: мягкая земля, песок, трясина держат хуже.
        let mud=0,touching=0,mire=0,offroad=0;
        // Городская машина с одним ведущим мостом круче ~35° не лезет: колёса буксуют,
        // она сползает. Полный привод (внедорожники, тюнинг привода) держит дальше.
        const tilt=Math.acos(Math.min(1,chassis.quaternion.vmult(tmp.set(0,1,0)).y));
        const steep=carSpec(c).awd||t.drive>=1&&!t.rwd?1:1-.45*Math.min(1,Math.max(0,tilt-.55)/.2);
        // Обычная машина трогается и на травяном склоне до ~27°: на малом ходу ведущие колёса цепляются крепче.
        // Круче — как раньше: буксует, нужны полный привод или разгон.
        const climb=gas&&f.y*gas>.1&&Math.abs(v)<5?1+.5*Math.min(1,(f.y*gas-.1)/.25)*Math.max(0,Math.min(1,(.55-tilt)/.08)):1;
        for(const [i,w] of vehicle.wheelInfos.entries()){
            const p=w.raycastResult.hitPointWorld;
            // Грунт автодрома (rally, race-track.js): грязь по дорожным правилам — см. raceMud ниже.
            const wade=w.isInContact&&rally?rally(p.x,p.z):null,raced=wade!==null;
            const s=!w.isInContact?0:raced?Math.min(.62,.24+.4*wade):soft(p.x,p.z);
            // В трясине колесо проседает в грязь (кузов ниже), грязь держит колёса.
            const deep=w.isInContact?(raced?.09*wade:sink(p.x,p.z)):0;
            w.suspensionRestLength+=(info.rest+deep-w.suspensionRestLength)*(1-Math.exp(-(raced?8:3)*dt));
            if(w.isInContact){touching++;if(raced){offroad++;mire+=wade;}else mud+=(s*s+deep*3)*t.mud;}
            // Лёгкий занос: в резком повороте на скорости задние колёса держат слабее.
            // Как только машину повело сильнее ~15°, сцепление возвращается (не крутит волчком).
            const loose=w.isFrontWheel?1:t.rearGrip*(1-t.loose*Math.min(1,Math.abs(c.steer)/(t.rwd?Math.min(.3,max*.9):.3))*Math.min(1,Math.max(0,Math.abs(v)-(t.rwd?3:5))/6)*Math.max(0,1-beta/t.slide));
            // Дрифт: если занос глубже ~35°, зад снова цепляется — машину не крутит волчком.
            const caught=!w.isFrontWheel&&t.rwd&&beta>t.slide?1/t.rearGrip+2.5*(beta-t.slide):1;
            const surface=w.isInContact&&traction?traction(p.x,p.z,t,flat):1;
            w.frictionSlip=(hand&&!w.isFrontWheel?.42:1)*RACE.grip*t.grip*(1-t.soft*s)*loose*caught*steep*surface*(drive.includes(i)?climb:1);
            if(w.isFrontWheel)vehicle.setSteeringValue(-c.steer,i);
        }
        offroad=touching?offroad/touching:0;mire=touching?mire/touching:0;
        // В полёте с трамплина выравниваем кузов по земле под ним: садится на колёса, а не на нос.
        if(!touching&&rally&&rally(chassis.position.x,chassis.position.z)!==null){
            const w=chassis.angularVelocity,keep=Math.exp(-4*dt),x=chassis.position.x,z=chassis.position.z;
            const n=new C.Vec3(ground(x-1.2,z)-ground(x+1.2,z),2.4,ground(x,z-1.2)-ground(x,z+1.2));n.normalize();
            const up=chassis.quaternion.vmult(new C.Vec3(0,1,0)),turn=up.cross(n);
            w.x=w.x*keep+turn.x*9*dt;w.z=w.z*keep+turn.z*9*dt;w.y*=Math.exp(-1.5*dt);
        }
        // Стабилизация: кузов вращается быстрее, чем повёрнут руль (занос после виляния) — мягко гасим
        // лишнее вращение. Дрифт-машине помогаем слабо, чтобы её можно было пустить боком.
        if(touching>2&&flat>3&&!hand){
            const w=chassis.angularVelocity,want=-v*Math.tan(c.steer)/info.length,extra=w.y-want;
            if(extra*w.y>0)w.y-=Math.sign(extra)*Math.min(Math.abs(extra),Math.abs(w.y))*(1-Math.exp(-(t.rwd?.6:turn?1.2:5)*dt));
        }
        // У края грунтовой трассы накатанный бортик доворачивает машину вдоль дороги: ребёнок не бьётся лбом в отбойник.
        const side=touching>1&&offroad&&v>3&&!hand?verge?.(chassis.position.x,chassis.position.z):null;
        if(side?.edge>0){
            const along=f.x*side.tx+f.z*side.tz,to=Math.sign(along),out=-(vel.x*side.ix+vel.z*side.iz);
            const ax=side.tx*to+side.ix*.2,az=side.tz*to+side.iz*.2,turnBack=Math.atan2(f.z*ax-f.x*az,f.x*ax+f.z*az);
            if(Math.abs(along)>.25&&(out>0||f.x*side.ix+f.z*side.iz<0)){
                const w=chassis.angularVelocity,ease=1-Math.exp(-8*side.edge*dt);
                w.y+=(Math.max(-2.2,Math.min(2.2,turnBack*3.5))-w.y)*ease;
                if(out>0){const k=out*(1-Math.exp(-5*side.edge*dt));chassis.velocity.x+=side.ix*k;chassis.velocity.z+=side.iz*k;}
            }
        }
        // Помощь на подъёме: чуть скатилась назад под газом — не отпускаем тягу, а держим тормозом,
        // пока мотор не потянет. Раньше на −1 км/ч газ сбрасывался, и в горку было не тронуться.
        const rollback=gas*v<0&&gas*v>-1.2;
        c.brake=(braking&&!hand)||gas*v<=-1.2;
        // Мотор: тянет сильно с места, на скорости слабее (мощность ограничена).
        // Педаль газа нажимается плавно (~0,4 с), а не рывком.
        c.throttle=(c.throttle||0)+(gas-(c.throttle||0))*(1-Math.exp(-(gas?4.2:9)*dt));
        if(c.brake||Math.abs(c.throttle)<.02)c.throttle=0;
        // Первая передача тянет сильно (до 0,6 g), дальше мощность ограничена.
        // c.boost: мотор после тюнинга (до ×1,5) или сломанная машина (меньше 1), garage.js.
        const boost=c.boost||1;
        const power=mass*RACE.power*boost,pull=mass*(RACE.pull+RACE.first*Math.max(0,1-Math.abs(v)/6))*(carSpec(c).pull||1)*t.pull*Math.min(1.25,boost),top=gas>0?Math.min(38,RACE.top*boost*t.top):6;
        let engine=0;
        if(gas&&!c.brake){
            engine=Math.min(pull,power/Math.max(1,Math.abs(v)));
            if(Math.abs(v)>top&&Math.sign(v)===Math.sign(gas))engine=0;
            engine*=1-.4*mire*Math.min(.75,t.mud);
            engine*=c.throttle*(gas>0?shiftGear(c,Math.abs(v),dt):1);
            // Противобуксовочная система: в повороте мотор тянет слабее, чтобы передние колёса рулили, а не скользили.
            // У дрифт-машины её нет.
            if(!t.rwd&&flat>4)engine*=1-(offroad?.18:.45)*Math.min(1,Math.abs(c.steer)/max);
        }
        // Без газа на малой скорости — стоим на тормозе (на горке не катится).
        const hold=!gas&&Math.abs(v)<2.5;
        // Отпустил газ на ходу — машина тормозит мотором (~2 м/с²) и сама останавливается,
        // под горку тоже: добавляем столько, сколько разгоняет склон.
        const slope=Math.max(0,-f.y*Math.sign(v))*9.82;
        const brake=c.brake?mass*RACE.stop*t.brakes*(t.rwd?1:1-.4*Math.min(1,Math.abs(c.steer)/max)):hold||rollback?mass*.03*t.brakes:gas?0:chassis.mass*(1.1+slope)/240;
        // Открытый дифференциал: колесо в воздухе или буксующее забирает тягу себе — машина почти стоит.
        // Блокировка (t.drive 2): тяга делится только между колёсами, которые держат землю.
        const grip=drive.filter(i=>vehicle.wheelInfos[i].isInContact);
        const share=t.drive>=2?(grip.length?drive.length/grip.length:1):grip.length<drive.length?.65:1;
        for(let i=0;i<vehicle.wheelInfos.length;i++){
            const w=vehicle.wheelInfos[i],on=drive.includes(i)&&(t.drive<2||grip.includes(i)||!grip.length);
            vehicle.applyEngineForce(on?-engine/drive.length*share:0,i);
            vehicle.setBrake(hand?(w.isFrontWheel?0:mass*.05):brake,i);
        }
        // Грязь на трассе: мотор крутит колёса вхолостую (пробуксовка), а грязь держит тем сильнее, чем быстрее
        // едешь. С разгона её пролетаешь, медленно — ползёшь под газом, но не застреваешь.
        if(mire>.02&&flat>.3){
            const hold=raceMud(mire,flat,Math.min(.75,t.mud))*info.mass/flat*Math.min(6,dt*60);
            chassis.applyForce(new C.Vec3(-vel.x*hold,0,-vel.z*hold));
        }
        c.mire=mire;c.offroad=offroad;
        // Вязкая грязь тормозит машину целиком (как будто тянет назад за колёса).
        if(touching&&flat>.05){
            // С разгона лужу и рыхлый грунт проскакивает, а медленно — вязнет.
            const k=Math.min(1.4,mud/touching)*info.mass*7*Math.min(1,flat/1.5)/(1+Math.max(0,flat-3)*.16)/flat;
            // Сила действует один подшаг мира (1/60 с), а кадр может быть длиннее — умножаем на число подшагов.
            // На экранах 90–120 Гц подшаг бывает не в каждом кадре: силы складываются до него.
            const sub=Math.min(6,dt*60);
            chassis.applyForce(new C.Vec3(-vel.x*k*sub,0,-vel.z*k*sub));   // точка — от центра машины (по умолчанию центр), не мировая
        }
        c.mud=touching?Math.max(mud/touching,mire):0;
        // Забор на скорости ломается (как у трактора): доски разлетаются, машина теряет ход.
        if(smash&&Math.abs(v)>2.5){
            const dir=Math.sign(v),bx=chassis.position.x+f.x*car.hd*dir,bz=chassis.position.z+f.z*car.hd*dir;
            const broken=smash(bx,bz,car.hw+.15,f.x*dir,f.z*dir,Math.abs(v));
            if(broken){
                wallKey=null;refreshWalls();
                chassis.velocity.scale(.78,chassis.velocity);
                car.hit=Math.max(car.hit||0,Math.abs(v)*.7);globalThis.walkBlackbox?.event('car-smash',Math.abs(v),broken);
            }
        }
        const before={x:chassis.position.x,y:chassis.position.y,z:chassis.position.z,q:chassis.quaternion.clone()};
        const vx=chassis.velocity.x,vz=chassis.velocity.z;
        rubbed=false;
        if(rivals)placeRacers(dt);
        world.step(1/60,dt,6);
        if(rivals)readRacers();
        // Удар: скорость резко упала за один кадр (тормоза так не могут) — для поломок в garage.js.
        const jolt=Math.hypot(chassis.velocity.x-vx,chassis.velocity.z-vz)-dt*12;
        // Толкнулись в гонке — это игра, машину потом не чинить.
        if(jolt>1.8&&!rubbed)c.impact=Math.max(c.impact||0,jolt);
        pushCars();
        // Река и край карты — дальше не пускаем.
        const p=chassis.position,nose=forward();
        const front={x:p.x+nose.x*c.hd*Math.sign(v||1),z:p.z+nose.z*c.hd*Math.sign(v||1)};
        // Уже в воде (съехала с берега): пускаем туда, где мельче, — машина выезжает сама.
        // Со шноркелем можно переезжать брод до 0,55 м.
        const ford=c.tune?.snork?.55:0;
        const wet=(x,z)=>{if(ok(x,z))return 0;const d=depth(x,z);return d<=ford?0:Math.max(.01,d);};
        const wasWet=wet(before.x,before.z)+wet(before.x+nose.x*c.hd*Math.sign(v||1),before.z+nose.z*c.hd*Math.sign(v||1));
        const nowWet=wet(front.x,front.z)+wet(p.x,p.z);
        // Уже в воде: можно ехать не глубже, чем стоит сейчас, — так она развернётся к берегу.
        if(nowWet&&!(wasWet&&nowWet<=wasWet+.02)){
            p.set(before.x,before.y,before.z);chassis.quaternion.copy(before.q);
            chassis.velocity.set(0,Math.min(0,chassis.velocity.y),0);chassis.angularVelocity.set(0,0,0);settled();
        }
        // Застряла (на брюхе на бугре, в воде, колёса в земле) или перевернулась:
        // газ давят, а машина стоит ~2,5 с — сама выбирается на ровное сухое место рядом.
        const up=chassis.quaternion.vmult(tmp.set(0,1,0)).y;
        // Не по скорости, а по пути: машина может трястись и дёргаться на месте (колёса
        // буксуют, кузов качается), а с места не сдвигается. Газ давят 3 с, а машина
        // не отъехала и на 1,2 м — значит застряла.
        if(!anchor||Math.hypot(p.x-anchor.x,p.z-anchor.z)>1.2||Math.abs(gas)<.15){anchor={x:p.x,z:p.z};pushing=0;}
        else pushing+=dt;
        if(up<.4)stuck+=dt;else stuck=0;
        if(stuck>1.5||pushing>(offroad?1.6:3)){stuck=pushing=0;anchor=null;rescue(Math.sign(gas)||1);}
        // Если всё же провалилась под землю — поставить обратно на колёса.
        if(p.y<ground(p.x,p.z)-.4){p.y=ground(p.x,p.z)+info.hub+.1;chassis.velocity.set(0,0,0);settled();}
        const g=forward(),moved=Math.hypot(p.x-c.x,p.z-c.z)*Math.sign(chassis.velocity.dot(g)||1);
        c.x=p.x;c.z=p.z;
        c.rot=Math.atan2(g.x,g.z)+(info.sign<0?Math.PI:0);
        c.v=chassis.velocity.dot(g);
        // Буксование: колесо крутится, а машина почти стоит или сползает.
        let spin=0;
        // Буксование: колесо под газом проскальзывает вперёд (не боковой занос).
        for(const w of vehicle.wheelInfos)if(w.sliding&&w.isInContact&&w.engineForce)
            spin=Math.max(spin,(1-w.skidInfo)*(Math.abs(c.v)<4?1:.25));
        // В грязи колёса под газом всегда проворачиваются: сильно на малом ходу, меньше на разгоне.
        if(gas&&mire>.05)spin=Math.max(spin,mire*Math.abs(c.throttle||0)*(.35+.65*Math.max(0,1-Math.abs(c.v)/14)));
        c.slip=spin;
        return moved;
    }
    // Ровное сухое свободное место рядом: сначала туда, куда хотели ехать.
    function spotOk(x,z,yaw,room=.2){
        const c=car,s=Math.sin(yaw),k=Math.cos(yaw),g=ground(x,z);
        if(!ok(x,z)||(collision.free&&!collision.free(x,z,Math.max(c.hw,1)+room)))return false;
        for(const [u,w] of [[c.hw,c.hd],[-c.hw,c.hd],[c.hw,-c.hd],[-c.hw,-c.hd],[0,c.hd],[0,-c.hd]]){
            const px=x+u*k+w*s,pz=z-u*s+w*k;
            if(!ok(px,pz)||Math.abs(ground(px,pz)-g)>.4)return false;
            if(collision.free&&!collision.free(px,pz,.5))return false;
        }
        return true;
    }
    function rescue(dir){
        const p=chassis.position,f=forward(),yaw=Math.atan2(f.x,f.z),head=dir>0?yaw:yaw+Math.PI;
        // На гоночной трассе — назад на дорогу носом по ходу. Иначе «вперёд» от отбойника — это за него.
        for(const h of home?.(p.x,p.z,yaw)||[])if(spotOk(h.x,h.z,h.yaw)){place(h.x,h.z,h.yaw);car.rescued=(car.rescued||0)+1;return true;}
        // Машина в яме или канаве (вокруг выше, чем под ней): ставим только наверх,
        // иначе её переставит по дну той же канавы и она снова застрянет.
        const here=ground(p.x,p.z);let around=0;
        for(let i=0;i<8;i++)around+=ground(p.x+Math.sin(i*Math.PI/4)*5,p.z+Math.cos(i*Math.PI/4)*5)/8;
        const hole=here<around-.3;
        // Сначала просторное место, потом — потеснее (в городе между домами), но дальше.
        for(const [room,up] of hole?[[.2,1],[0,1],[.2,0],[0,0]]:[[.2,0],[0,0]])
        // Сначала вперёд (куда жали газ, до 90° в стороны) на любое расстояние —
        // чтобы перескочить препятствие, а не вернуться к нему; потом назад.
        for(const half of [0,1])for(const r of [2.5,3.5,5,6.5,8,10,13,16,20,25])for(let i=0;i<16;i++){
            if((i>8)!==!!half)continue;
            const a=head+(i%2?1:-1)*Math.ceil(i/2)*Math.PI/8;
            const x=p.x+Math.sin(a)*r,z=p.z+Math.cos(a)*r;
            if(up&&ground(x,z)<here+.3)continue;
            if(!spotOk(x,z,yaw,room))continue;
            // Не перепрыгивать через реку или брод: по пути к месту не должно быть воды.
            let wet=false;
            for(let k=1;k<r*2&&!wet;k++){const u=k/(r*2);if(!ok(p.x+(x-p.x)*u,p.z+(z-p.z)*u))wet=true;}
            if(wet&&ok(p.x,p.z))continue;
            place(x,z,yaw);car.rescued=(car.rescued||0)+1;return true;
        }
        place(p.x,p.z,yaw);   // места нет — хотя бы поставить на колёса
        return false;
    }
    // Поставить машину по наклону земли под колёсами. Раньше её ставили ровно, и на склоне
    // передок оказывался внутри горки: машину подбрасывало на несколько метров.
    function stand(x,z,yaw,lift){
        const s=Math.sin(yaw),k=Math.cos(yaw),h=(u,w)=>ground(x+u*k+w*s,z-u*s+w*k);
        const a=car.hw*.85,b=info.length/2,fl=h(a,b),fr=h(-a,b),bl=h(a,-b),br=h(-a,-b);
        const tilt=new C.Vec3(0,Math.atan2(fl+fr-bl-br,4*b),Math.atan2(fl+bl-fr-br,4*a));
        const turn=new C.Quaternion().setFromAxisAngle(new C.Vec3(0,1,0),yaw);
        const pitch=new C.Quaternion().setFromAxisAngle(new C.Vec3(1,0,0),-tilt.y);
        const roll=new C.Quaternion().setFromAxisAngle(new C.Vec3(0,0,1),tilt.z);
        turn.mult(pitch,turn);turn.mult(roll,turn);
        chassis.quaternion.copy(turn);
        const up=turn.vmult(new C.Vec3(0,1,0)),base=Math.max((fl+fr+bl+br)/4,h(0,0)-.1),r=info.hub+lift;
        chassis.position.set(x+up.x*r,base+up.y*r,z+up.z*r);
        settled();
    }
    // Для показа: положение между двумя шагами физики. Начинаем с того места, где стоим.
    function settled(){
        chassis.previousPosition.copy(chassis.position);chassis.interpolatedPosition.copy(chassis.position);
        chassis.previousQuaternion.copy(chassis.quaternion);chassis.interpolatedQuaternion.copy(chassis.quaternion);
    }
    function place(x,z,yaw){
        if(Math.hypot(x-field.x,z-field.z)>7)makeField(x,z);
        stand(x,z,yaw,.25);
        chassis.velocity.set(0,0,0);chassis.angularVelocity.set(0,0,0);
        for(const w of vehicle.wheelInfos)w.suspensionRestLength=info.rest;
        wallKey=null;
    }
    // Начало модели — под кузовом, на уровне низа колёс.
    function pose(){
        // Физика идёт ровно 60 раз в секунду, а кадры — как получится. Берём положение между шагами,
        // иначе на 90/120 Гц и при неровных кадрах машина мелко дёргается.
        const at=chassis.interpolatedPosition,q=chassis.interpolatedQuaternion.clone();
        const base=q.vmult(new C.Vec3(0,-info.hub,0)).vadd(at);
        if(info.sign<0)q.mult(new C.Quaternion().setFromAxisAngle(new C.Vec3(0,1,0),Math.PI),q);
        return {x:base.x,y:base.y,z:base.z,q,
            wheels:vehicle.wheelInfos.map(w=>({lift:w.isInContact?info.rest-info.sag-w.suspensionLength:-info.sag,contact:w.isInContact,
                x:w.raycastResult.hitPointWorld.x,z:w.raycastResult.hitPointWorld.z,sliding:w.sliding,spin:w.deltaRotation}))};
    }
    // Тюнинг поменял шины или подвеску — собрать машину заново (garage.js увеличивает c.tuneRev).
    const stale=()=>!!info&&(car?.tuneRev||0)!==info.rev;
    return {get body(){return chassis;},get stale(){return stale();},attach,detach,step,pose,get active(){return !!vehicle;},world};
}
if(typeof module!=='undefined')module.exports={createCarPhysics,raceMud};
