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
// drive — ведущие колёса: 'front', 'rear' или 'all'. power и top — множители мощности и потолка скорости.
// stiff — жёсткость пружин (меньше — мягче и дольше качается), sway — плечо крена (выше кузов — сильнее валится),
// bar — стабилизатор: связывает левое и правое колесо, damp — амортизаторы, lsd — самоблокировка моста, spin — сколько шлифует с места, м/с.
// gears — до какой скорости тянет каждая передача, м/с; up — на какой доле шкалы переключается вверх (дизель рано, спорткар у отсечки).
// grip — сцепление шин с асфальтом, nose — доля веса на передних колёсах, bite — угол увода, на котором шина держит лучше всего, рад,
// down — прижим воздухом (м/с² на (м/с)²), peak — где на шкале оборотов мотор тянет сильнее всего (дизель низко, гоночный высоко).
var carSpecs={
    hatchback:{grip:.98,nose:.6,peak:.68,gears:[8.6,13.8,19.4,25.5,33],fast:1.16,drive:'front',mass:1100,top:1.35,eye:1.19,stiff:30,sway:.4,bar:.45},
    Hybrid:{grip:.96,nose:.59,peak:.5,gears:[10,16,22.5,30,38],up:.8,fast:1.2,drive:'front',mass:1350,top:1.35,eye:1.19,stiff:26,sway:.43,bar:.4,spin:.6},
    suv:{grip:.92,nose:.55,bite:.15,peak:.5,gears:[8,12.6,17.6,23.5,31,40],up:.7,fast:1.2,drive:'all',mass:1900,top:1.6,eye:1.52,flip:1,awd:1,pull:1.12,power:1.05,stiff:22,sway:.52,bar:.35,load:.75},
    niva:{power:1.1,grip:.88,nose:.57,bite:.16,peak:.62,gears:[7.6,12.6,18.2,24.5,32],up:.88,fast:1.08,drive:'all',mass:1250,top:1.62,eye:1.42,awd:1,pull:1.35,stiff:24,sway:.5,bar:.2,load:.7,lampX:.6,lampY:.72},
    // Легковые 22.12.2026: седан семьи, маслкар, спорткупе, суперкар.
    // lamps — место левой фары и левого фонаря (x, y, z) и размер огня по осям, по стеклу фары: у скошенного носа огонь не висит перед бампером.
    zhiguli:{grip:.88,nose:.54,bite:.15,peak:.66,gears:[8,13.2,19.4,29.5],up:.9,drive:'rear',tight:1,mass:1030,top:1.41,eye:1.12,pull:.88,power:.8,fast:1.06,stiff:21,sway:.5,bar:.2,damp:.8,lamps:[[.515,.67,1.735,1.55,.62,.35],[.5,.69,-2.2,1.6,.7,.35]]},
    muscle:{grip:.97,nose:.55,bite:.13,peak:.6,gears:[11.5,18,26.5,40],up:.9,drive:'rear',tight:1,mass:1750,top:1.37,eye:1.02,pull:1.6,power:1.2,fast:1.45,stiff:25,sway:.44,bar:.35,damp:.85,lsd:1,spin:3.2,load:.6,lamps:[[.685,.715,2.275,.72,.72,.45],[.5,.825,-2.45,2.3,.5,.4]]},
    coupe:{grip:1.05,nose:.53,bite:.11,down:.0006,peak:.76,gears:[9.6,14.6,20,26.5,34.5,45],up:.95,drive:'rear',tight:1,mass:1420,top:1.26,eye:.96,pull:1.28,power:1.2,fast:1.55,stiff:38,sway:.34,bar:.7,lsd:1,spin:1.8,lamps:[[.645,.665,1.765,.75,.62,.6],[.62,.745,-2.06,1.6,.42,.7]]},
    supercar:{grip:1.12,nose:.42,bite:.1,down:.002,peak:.8,gears:[11,16.6,22.6,29.6,38,50],up:.95,drive:'all',tight:1,mass:1380,top:1.16,eye:.88,awd:1,pull:1.7,power:1.45,fast:1.78,stiff:46,sway:.28,bar:.9,damp:1.1,lsd:1,lamps:[[.645,.555,1.76,.6,.42,.55],[.6,.71,-2.1,2.2,.4,.4]]}};
// Гоночный набор: 2 — дрифт. В дрифт-заезде (driftEvent, race-track.js) любая машина едет как дрифтовая: ведущие только задние.
const raceKit=c=>c.driftEvent?2:c.tune?.race||0;
// Ведущее ли колесо: завод + тюнинг (drive 1–2 — полный привод, race 2 — дрифт, только задние).
function carDriven(c,front){
    const kind=carSpec(c).drive||'front';
    return raceKit(c)===2?!front:kind==='all'||(c.tune?.drive||0)>=1||(kind==='rear'?!front:front);
}
function carSpec(c){return carSpecs[c?.model]||carSpecs.hatchback;}
// Гоночные настройки (22.12.2026). Меняются здесь, проверка — tools/race-laps.cjs и tests/car-control.test.js.
//   grip — сцепление шин с асфальтом; power — Вт на кг; top — потолок без тюнинга, м/с; pull — тяга с места, м/с²
//   loose — насколько зад отпускает в крутом повороте; stop — тормоза
const RACE=globalThis.RACE_TUNE||{grip:1.2,power:106,top:20.6,pull:5.4,first:1.8,loose:.2,stop:.038};
// Коробка передач. Схема (передачи по скорости, пауза тяги при переключении) — из Sketchbook,
// https://github.com/swift502/Sketchbook, Car.ts, MIT © 2020 swift502. Передачи у каждой машины свои (carSpecs.gears).
// ease 0…1 — мотор почти не нужен (ровный ход): переходим на высокую передачу, как спокойный водитель.
const gearsOf=c=>carSpec(c).gears||carSpecs.hatchback.gears;
function shiftGear(c,v,dt,ease=0){
    const G=gearsOf(c),up=(carSpec(c).up||.92)*(1-.32*ease);
    c.gear=Math.min(G.length,Math.max(1,c.gear||1));c.shift=Math.max(0,(c.shift||0)-dt);c.settled=(c.settled||0)+dt;
    if(c.shift<=0){
        if(c.gear<G.length&&v>G[c.gear-1]*up){c.gear++;c.shift=.13;c.settled=0;}
        else if(c.gear>1&&c.settled>.7&&v<G[c.gear-2]*up*.78)c.gear--;
    }
    return c.shift>0?.35:1;
}
// Насколько грязь тормозит, м/с². deep 0…1 — глубина, v — скорость, tyre — шины (1 дорожные, .48 грязевые).
// Одна формула для игрока и для соперников (race-events.js): все буксуют одинаково. У игрока сверх неё —
// грязь под каждым колесом отдельно (mud-wheels.js).
function raceMud(deep,v,tyre=1){return deep*tyre*(.4+.42*Math.max(0,v-1));}
const LONG=1.3;    // шина вдоль держит крепче, чем вбок
const carMass=Object.fromEntries(Object.entries(carSpecs).map(([k,v])=>[k,v.mass]));
// Тюнинг машины в числа для физики. c.tune заполняет garage.js (dress).
// Гонки (race-garage.js, 19.12.2026): race 1 — слики, 2 — дрифт-шины вместе с блокировкой
// заднего привода; light 0–2 — облегчение (сняты сиденья, запаска, шумоизоляция).
function tuneOf(c){
    const t=c.tune||{},race=raceKit(c),tyre=race?0:t.tyre||0,rwd=race===2,drive=rwd?2:t.drive??(carSpec(c).awd?1:0),lift=t.lift||0;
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
        rearGrip:rwd?.94:1.05,            // дрифт-шины держат чуть слабее; сам занос — drifting()
        slide:.26,                       // до какого угла заноса зад ещё «отпускает» (~15°)
        // насколько зад уводит в резком повороте: слики держат, спойлер прижимает
        loose:(race===1?.22:RACE.loose)*(t.wing?.6:1),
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
// Руль с помощью водителю (26.12.2026). Упрощённый перенос calcCorrectedSteering из Advanced Gamepad Assist
// для Assetto Corsa: https://github.com/adam10603/AC-Advanced-Gamepad-Assist, MIT © 2023 Adam D. (vendor/LICENSE-gamepad-assist.txt)
//   Полный руль ставит передние колёса под угол, при котором шина держит лучше всего (SLIP), а не выворачивает их до упора:
//   предел считается от того, куда на самом деле движется передняя ось, поэтому сам подходит к дождю, грязи и другим шинам.
//   Зад повело — колёса сами поворачиваются по ходу движения (контрруль), тем слабее, чем сильнее водитель рулит сам.
// turn −1…1, плюс — вправо. front, rear — куда движутся оси относительно носа, рад; yaw — вращение вправо, рад/с.
const SLIP=.21,SLIP_DIRT=.115;   // рад, асфальт ~12° и грунт ~6,5°; подобрано по кругам шести машин (tools/race-laps.cjs): на асфальте меньше — сносит к отбойнику, на грунте больше — разворачивает
function steerAssist(c,turn,{v,front,rear,yaw,lock=.55,help=1},dt){
    const amount=Math.abs(turn),sign=Math.sign(turn),fade=help*Math.min(1,Math.max(0,(v-3)/5));
    // В развороте назад и на месте помощи нет, руль ходит до упора.
    const best=(c.dirt?SLIP_DIRT:SLIP)*(.5+.5*(c.roadGrip??1)),inward=best+Math.max(-best*.7,sign*front);   // roadGrip — скользкая дорога, шина срывается раньше
    // Водитель сам ловит занос: даём повернуть колёса по ходу движения и ещё немного дальше.
    const catching=sign&&sign*rear>.08?Math.min(1,(sign*rear-.08)/.1):0;
    const want=Math.min(lock,Math.max(.03,inward+(Math.max(inward,sign*rear+best*.6)-inward)*catching));
    c.steerLimit=(c.steerLimit??lock)+(want-(c.steerLimit??lock))*(1-Math.exp(-14*dt));
    const max=lock+(c.steerLimit-lock)*fade;
    const self=Math.max(-.42,Math.min(.42,Math.sign(rear)*Math.max(0,Math.abs(rear)-.035)*.9-yaw*.035))*fade*(1-amount);
    c.steerMax=max;
    return Math.max(-lock,Math.min(lock,turn*max+self));
}
function createCarPhysics(C,{ground,collision,traction=null,soft=()=>0,sink=()=>0,ok=()=>true,depth=()=>1,smash=null,home=null,rivals=null,rally=null,verge=null,rail=null}){
    const mudCode=typeof mudWheel==='function'?{mudWheel,mudHelp}:require('./mud-wheels.js');
    const world=new C.World({gravity:new C.Vec3(0,-9.82,0)});
    world.broadphase=new C.SAPBroadphase(world);
    world.solver.iterations=10;
    // cannon-es ограничивает трение импульсом, а не силой, поэтому коэффициент делим на частоту шага.
    // Без этого трение было в 60 раз сильнее: машина, чиркнув стену под 10°, прилипала намертво.
    const slick=new C.Material('wall'),metal=new C.Material('car');
    world.defaultContactMaterial.friction=.35/60;
    world.addContactMaterial(new C.ContactMaterial(slick,metal,{friction:.02/60,restitution:.05}));
    world.defaultContactMaterial.restitution=.05;
    // Забор и отбойник собраны из кусков. На стыке движок упирал машину в торец следующего куска, и она вставала
    // как вкопанная. Торец, к которому вплотную примыкает сосед, не считаем: длинная стена толкает только поперёк себя.
    const narrow=world.narrowphase,touch=narrow.getContacts.bind(narrow),wallAxis=new C.Vec3();
    narrow.getContacts=(a,b,w,result,...rest)=>{
        touch(a,b,w,result,...rest);
        for(let i=result.length-1;i>=0;i--){
            const c=result[i],wall=c.bi.joined?c.bi:c.bj.joined?c.bj:null;
            if(!wall)continue;
            wall.vectorToWorldFrame(wallAxis.set(wall.joined.x,0,wall.joined.z),wallAxis);
            if(Math.abs(c.ni.dot(wallAxis))>.3)result.splice(i,1);
        }
    };
    let stuck=0,pushing=0,anchor=null,field=null,walls=[],wallKey='',wallClock=0,car=null,vehicle=null,chassis=null,info=null,last=null;
    const upright=new C.Quaternion(),tmp=new C.Vec3(),fw=new C.Vec3(),LAND=2;   // LAND — слой земли в столкновениях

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
            if(s.hw!==undefined&&Math.max(s.hw,s.hd)>Math.min(s.hw,s.hd)*3){
                // Концы куска; joined — с обоих концов стоит сосед.
                const wide=s.hw>s.hd,L=wide?s.hw:s.hd,k=Math.cos(s.rot||0),n=Math.sin(s.rot||0),ux=wide?k:n,uz=wide?-n:k;
                const meets=e=>shapes.some(o=>o!==s&&o.hw!==undefined&&Math.max(o.hw,o.hd)>Math.min(o.hw,o.hd)*3&&[-1,1].some(d=>{
                    const w=o.hw>o.hd,l=w?o.hw:o.hd,c=Math.cos(o.rot||0),t=Math.sin(o.rot||0);
                    return Math.hypot(s.x+ux*L*e-o.x-(w?c:t)*l*d,s.z+uz*L*e-o.z-(w?-t:c)*l*d)<.6;}));
                if(meets(1)&&meets(-1))b.joined={x:wide?1:0,z:wide?0:1};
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
        const rest=.32,stiff=(carSpec(c).stiff||30)*(t.lift>0?.82:t.lift<0?1.2:1)*t.spring,damp=t.bounce*1.35*(carSpec(c).damp||1),sag=9.82/(4*stiff);
        const drive=[],axis=f=>{const a=wheels.filter(w=>w.front===f);return a.reduce((n,w)=>n+w.pivot.position.z*sign,0)/a.length;};
        // Развесовка: у переднеприводной мотор впереди, у суперкара сзади. Центр тяжести сдвинут на cog от начала модели,
        // пружины и амортизаторы тяжёлой оси жёстче ровно на её долю веса: кузов стоит ровно, а на бугре его не кидает носом вниз.
        const nose=carSpec(c).nose||.55,za=axis(true),zb=axis(false),cog=zb+(za-zb)*nose;
        for(const w of wheels){
            const x=w.pivot.position.x*sign,z=w.pivot.position.z*sign;
            const i=vehicle.addWheel({radius:w.radius||radius,directionLocal:new C.Vec3(0,-1,0),axleLocal:new C.Vec3(-1,0,0),
                chassisConnectionPointLocal:new C.Vec3(x,w.hub-hub+rest-sag,z),suspensionRestLength:rest,
                suspensionStiffness:stiff*2*(w.front?nose:1-nose),dampingRelaxation:damp*2*(w.front?nose:1-nose),dampingCompression:.8*damp*2*(w.front?nose:1-nose),maxSuspensionForce:1e6,
                maxSuspensionTravel:t.lift>0?.32:t.lift<0?.16:.22,rollInfluence:t.roll,frictionSlip:1.1,isFrontWheel:w.front,
                useCustomSlidingRotationalSpeed:false});
            Object.assign(vehicle.wheelInfos[i],{omega:0,slipV:0,slipSide:0,load:0,soft:0,push:0,hold:0,caked:c.tyreMud?.[i]||0,side:Math.sign(x)});
            if(carDriven(c,w.front))drive.push(i);
        }
        vehicle.updateSuspension=springs;vehicle.updateFriction=tyres;
        vehicle.addToWorld(world);
        // Удар: сила столкновения для тряски камеры и звука.
        chassis.addEventListener('collide',e=>{
            const hit=Math.abs(e.contact.getImpactVelocityAlongNormal());
            if(hit>1.2&&car){car.hit=Math.max(car.hit||0,hit);if(e.body?.tag)car.hitTag=e.body.tag;globalThis.walkBlackbox?.event('car-hit',hit,0,e.body?.tag||'');}
        });
        info={cog,nose,track:Math.abs(wheels[0].pivot.position.x)*2||1.5,mass,base,tune:t,spec:carSpec(c),sign,hub,drive,wheels,rest,sag,rev:c.tuneRev||0,length:Math.abs(axis(true)-axis(false))||2.5};
        stand(c.x,c.z,yaw,.02);
        refreshWalls();
        last=null;
    }
    // Пружины: у каждой машины своя жёсткость, в конце хода — отбойник (жёстко, но без пробоя; удар гасит, а не отбрасывает кузов),
    // стабилизатор прижимает колёса одной оси друг к другу, поэтому кузов меньше валится набок.
    function springs(){
        const W=vehicle.wheelInfos,bar=info.spec.bar||.3,M=chassis.mass;
        for(const w of W)w.press=w.isInContact?w.suspensionRestLength-w.suspensionLength:0;
        for(const w of W){
            if(!w.isInContact){w.suspensionForce=0;continue;}
            const mate=W.find(o=>o!==w&&o.isFrontWheel===w.isFrontWheel)||w,v=w.suspensionRelativeVelocity,over=Math.max(0,w.press-.17);
            w.suspensionForce=Math.max(0,M*(w.suspensionStiffness*(w.press*w.clippedInvContactDotSuspension+over*over*(v<0?45:15)+bar*(w.press-mate.press))
                -(v<0?w.dampingCompression:w.dampingRelaxation)*v));
        }
        // Пружины толкают кузов относительно центра тяжести, а не середины модели.
        chassis.vectorToWorldFrame(arm.set(info.cog*W.reduce((n,w)=>n+w.suspensionForce,0),0,0),arm);
        chassis.torque.vadd(arm,chassis.torque);
    }
    // Шины. У колеса своя скорость вращения: мотор его раскручивает, тормоз держит, дорога тянет обратно.
    // Сила шины не больше нагрузка × сцепление, одна на разгон и поворот вместе: буксуешь — хуже рулишь.
    // Приём (связь протектора с дорогой, ограниченная трением, и спад трения после срыва) — как в WheeledVehicleController
    // из Jolt Physics, https://github.com/jrouwe/JoltPhysics, MIT © Jorrit Rouwe.
    const axle=new C.Vec3(),along=new C.Vec3(),arm=new C.Vec3(),at=new C.Vec3(),kick=new C.Vec3();
    function tyres(h){
        const W=vehicle.wheelInfos,M=chassis.mass,{drive,spec,tune:t}=info,flat=Math.hypot(chassis.velocity.x,chassis.velocity.z);
        const sideLoad=k=>W.reduce((n,w)=>n+(w.side===k?w.suspensionForce:0),0)/(M*9.82),
            // Борт почти оторвался от земли — дальше не валим: машина кренится, но в повороте не ложится на крышу.
            high=Math.min(.55,(spec.sway||.4)*t.roll/.05),safe=.05+.95*Math.min(1,Math.max(0,Math.min(sideLoad(1),sideLoad(-1))-.06)/.16),gear=Math.max(1,car.gear||1);
        for(const [i,w] of W.entries()){
            w.inertia=1.1+(drive.includes(i)?2.6/gear:0);
            w.omega+=w.push*w.radius/w.inertia*h;
        }
        // Дифференциал: открытый даёт колёсам крутиться врозь (вывешенное шлифует), самоблок сближает, блокировка равняет.
        const four=drive.length===4,lock=t.drive>=2?1:four?.35:spec.lsd?.2:.05;
        for(const front of four?[null]:[true,false]){
            const pair=W.filter((w,i)=>drive.includes(i)&&(front===null||w.isFrontWheel===front));
            const mean=pair.reduce((n,w)=>n+w.omega,0)/(pair.length||1);
            for(const w of pair)w.omega+=(mean-w.omega)*lock;
        }
        for(const w of W){
            const r=w.radius,I=w.inertia;w.sliding=false;w.load=w.suspensionForce/(M*9.82/4);
            let stop=w.hold*r/I;
            if(!w.isInContact||!w.suspensionForce){
                w.omega-=Math.sign(w.omega)*Math.min(Math.abs(w.omega),stop+Math.abs(w.omega)*.4*h);
                w.slipV=w.slipSide=0;continue;
            }
            const n=w.raycastResult.hitNormalWorld,p=w.raycastResult.hitPointWorld;
            chassis.vectorToWorldFrame(kick.set(Math.cos(w.steering),0,-Math.sin(w.steering)),axle);
            axle.vsub(n.scale(axle.dot(n),along),axle);axle.normalize();axle.cross(n,along);
            chassis.getVelocityAtWorldPoint(p,at);
            const v=at.dot(along),side=at.dot(axle),slipV=w.omega*r-v;
            const slip=Math.hypot(slipV,side)/Math.max(3,Math.abs(v),Math.abs(w.omega*r));
            // Сорвалась на твёрдом — держит хуже; на рыхлом срыва почти нет, колесо гребёт.
            // Вода под шиной (film) рвёт сцепление резче и раньше, на снегу (snowy) срыва почти нет — road-grip.js.
            const loose=Math.min(1,w.soft*2.5),hard=w.soft<.12?1:0,film=hard*(w.film||0),snowy=hard*(w.snowy||0);
            const drop=(.2+.14*film-.17*loose)*(1-snowy)+.06*snowy;
            const fall=1-drop*Math.min(1,Math.max(0,slip-.15*(1-.25*film+.5*snowy))/.45);
            const limit=w.frictionSlip*fall*w.suspensionForce*h*(1.1-.1*Math.min(2,w.load));
            const m=M*.24,LONG=w.long;
            let hold=w.hold;
            if(flat>1.5&&!w.locked)hold=Math.min(hold,limit*LONG*.9);   // ABS: тормоз не доводит колесо до юза
            stop=hold*r/I;
            let push,keep=false;
            const need=Math.max(-limit*LONG,Math.min(limit*LONG,-v*m));
            if(hold&&Math.abs(need*r-I*w.omega)<=hold*r){push=need;w.omega=0;keep=true;}   // колесо стоит на тормозе
            else{
                w.omega-=Math.sign(w.omega||v)*stop;
                push=(w.omega*r-v)/(1/m+r*r/I);
                if(stop&&(w.omega-push*r/I)*v<=0){push=need;w.omega=0;keep=true;}   // тормоз остановил колесо, но не раскрутил назад
            }
            // Боковая сила растёт с углом увода: шина сначала подкручивается, держит лучше всего у bite, дальше скользит.
            // Поэтому машина входит в поворот плавно, а перегруженная ось уезжает наружу первой. Почти стоя шина просто держит.
            const bite=(spec.bite||.12)*(t.race===1?.85:t.tyre?1+.07*t.tyre:1)*(1+.4*loose+.4*snowy),u=Math.min(1,Math.atan2(Math.abs(side),Math.abs(v))/bite);
            const roll=Math.min(1,Math.max(0,Math.abs(v)-2)/4),curve=1-roll*(1-u*(1.5-.5*u*u));
            let across=-Math.sign(side)*Math.min(Math.abs(side)*M*.2,limit*curve);
            const ask=Math.hypot(push/LONG,across);
            if(ask>limit){const k=limit/ask;push*=k;across*=k;w.sliding=true;}
            if(!keep)w.omega-=push*r/I;
            w.slipV=w.omega*r-v;w.slipSide=side;
            // Грязь держит колесо: не больше, чем нужно, чтобы его остановить, поэтому назад не толкает.
            if(w.drag){const go=v*M*.24+push;push-=Math.sign(go)*Math.min(Math.abs(go),w.drag*M*.25*h);}
            // Точка приложения — от центра тяжести машины: разгон приседает на корму, тормоз клюёт носом, поворот валит набок.
            p.vsub(chassis.position,arm);chassis.vectorToLocalFrame(arm,arm);arm.z-=info.cog;
            arm.y=-high*.9;chassis.vectorToWorldFrame(arm,at);
            along.scale(push,kick);chassis.applyImpulse(kick,at);
            arm.y=-high*safe;chassis.vectorToWorldFrame(arm,at);
            axle.scale(across,kick);chassis.applyImpulse(kick,at);
        }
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
    // Может ли машина дрифтовать: дрифт-шины или дрифт-заезд — всегда, заднеприводная с завода — после рывка ручником.
    const canDrift=c=>!!c&&(raceKit(c)===2||(carSpec(c).drive==='rear'&&!(c.tune?.drive>=1)&&raceKit(c)!==1));
    // Дрифт (23.12.2026). Возвращает null — едем обычно, или чего хочет водитель: angle — угол заноса, рад;
    // kick — срываем зад; path — с какой скоростью поворачивает сама дорога машины, рад/с вправо; power — тяга.
    // Срыв: на дрифт-шинах хватает газа и руля; ручник (на телефоне — «назад» вместе с рулём) срывает резче и на любой заднеприводной.
    function drifting(dt,gas,turn,hand,slide,way,t){
        const c=car,go=Math.atan2(chassis.velocity.x,chassis.velocity.z);
        const spin=way>2&&c.course!==undefined?-Math.atan2(Math.sin(go-c.course),Math.cos(go-c.course))/Math.max(dt,1e-3):0;
        c.course=way>2?go:undefined;
        c.bend=(c.bend||0)+(Math.max(-2.5,Math.min(2.5,spin))-(c.bend||0))*(1-Math.exp(-10*dt));
        c.slideAngle=slide;
        const ask=Math.abs(turn)>.3,able=canDrift(c)&&chassis.velocity.dot(forward())>0;
        if(!able||way<3)c.sliding=0;
        else if(!c.sliding){if(ask&&(hand&&way>4.5||t.rwd&&gas>0&&way>(c.driftEvent?4.5:6.5)))c.sliding=1;}
        else if(!ask&&Math.abs(slide)<.22)c.sliding=0;
        if(!c.sliding)return null;
        const most=t.rwd?.76:.58,angle=turn*most*(gas>0||hand?1:.55);
        // Чем круче руль, тем теснее круг: на полном руле машина крутит «пятаки», на половине идёт длинной дугой.
        const pace=8.6+(1-Math.abs(turn))*9,over=Math.max(0,Math.min(1,(pace-way)/2.5+.35));
        return {angle,pace,path:c.bend*(ask?1:.6),kick:Math.abs(angle)>.2&&slide*Math.sign(angle)<Math.abs(angle)*.5,pull:ask?3.4:4.2,power:1.25*over};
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
        // Угол заноса: плюс — нос смотрит правее, чем едет машина.
        const v2=chassis.velocity,way=Math.hypot(v2.x,v2.z),lat=v2.x*f.z-v2.z*f.x,fore=v2.x*f.x+v2.z*f.z;
        const slide=way>2&&fore>0?Math.atan2(lat,fore):0;
        const D=drifting(dt,gas,turn,hand,slide,way,t);
        if(D){
            // Дрифт: колёса сами смотрят туда, куда едет машина (контрруль, как руки дрифтера), а палец на руле задаёт угол заноса.
            const want=Math.max(-.72,Math.min(.72,-slide+turn*.24));
            c.steer+=(want-c.steer)*(1-Math.exp(-14*dt));
        }else{
            // Куда движутся передняя и задняя оси относительно носа (плюс — вправо).
            const spin=-chassis.angularVelocity.y,half=info.length/2,ahead=Math.max(2,Math.abs(fore));
            const want=steerAssist(c,turn,{v:hand?0:fore,front:Math.atan2(-lat+spin*half,ahead),rear:Math.atan2(-lat-spin*half,ahead),yaw:spin},dt);
            c.steer+=(want-c.steer)*(1-Math.exp(-18*dt));
        }
        const max=c.steerMax||.55;
        // Угол заноса: насколько скорость смотрит мимо носа машины.
        const vel=chassis.velocity,flat=Math.hypot(vel.x,vel.z);
        const raw=flat>2?Math.abs(Math.atan2(vel.x*f.z-vel.z*f.x,vel.x*f.x+vel.z*f.z)):0;
        const beta=raw>Math.PI/2?Math.PI-raw:raw;   // задним ходом угол считается от хвоста
        c.drift=beta;
        // Сцепление: мягкая земля, песок, трясина держат хуже.
        let mud=0,touching=0,mire=0,offroad=0,bogged=0;
        const help=mudCode.mudHelp(c,gas,v,Math.max(0,...vehicle.wheelInfos.map(w=>w.boggy||0)),dt);
        // Городская машина с одним ведущим мостом круче ~35° не лезет: колёса буксуют,
        // она сползает. Полный привод (внедорожники, тюнинг привода) держит дальше.
        const tilt=Math.acos(Math.min(1,chassis.quaternion.vmult(tmp.set(0,1,0)).y));
        const steep=carSpec(c).awd||t.drive>=1&&!t.rwd?1:1-.68*Math.min(1,Math.max(0,tilt-.55)/.2);
        // Обычная машина трогается и на травяном склоне до ~27°: на малом ходу ведущие колёса цепляются крепче.
        // Круче — как раньше: буксует, нужны полный привод или разгон.
        const climb=gas&&f.y*gas>.1&&Math.abs(v)<5?1+.9*Math.min(1,(f.y*gas-.1)/.25)*Math.max(0,Math.min(1,(.55-tilt)/.08)):1;
        let road=0,steered=0;
        for(const [i,w] of vehicle.wheelInfos.entries()){
            const p=w.raycastResult.hitPointWorld;
            // Грунт автодрома (rally, race-track.js): грязь по дорожным правилам — см. raceMud ниже.
            const track=w.isInContact&&rally?rally(p.x,p.z):null,raced=track!==null,wade=track||0;
            const s=!w.isInContact?0:raced?Math.min(.62,.24+.4*wade):soft(p.x,p.z);
            // Насколько колесо утонуло, закопалось и как его держит — mud-wheels.js.
            const deep=w.isInContact&&!raced?sink(p.x,p.z):0;
            const under=mudCode.mudWheel(w,{wade:track,deep,soft:raced?0:s,v,t,dt,help,raceDrag:raceMud});
            (c.tyreMud??=[])[i]=w.caked;   // вышел и снова сел — шины всё ещё в грязи
            w.suspensionRestLength+=(info.rest-under.drop-w.suspensionRestLength)*(1-Math.exp(-(raced?8:5)*dt));
            if(w.isInContact){touching++;if(raced){offroad++;mire+=wade;}else{mud+=(s*s+deep*3)*t.mud;bogged=Math.max(bogged,w.mud);}}
            // Лёгкий занос: в резком повороте на скорости задние колёса держат слабее.
            // Как только машину повело сильнее ~15°, сцепление возвращается (не крутит волчком).
            const loose=w.isFrontWheel?1:t.rearGrip*(1-t.loose*Math.min(1,Math.abs(c.steer)/.3)*Math.min(1,Math.max(0,Math.abs(v)-5)/6)*Math.max(0,1-beta/t.slide));
            // В дрифте зад скользит всё время, а перед держит дорогу и тянет машину в поворот.
            const caught=!D?1:w.isFrontWheel?1.12:D.kick?.55:.84;
            // Мокрый асфальт, лужа, снег, грязь на шинах (road-grip.js). Колесо переходит с пятна на пятно за ~0,07 с, а не мгновенно.
            w.soft=s;
            const firmGrip=w.isInContact&&traction?traction(p.x,p.z,t,flat,w):1;
            const surface=w.surface=(w.surface??firmGrip)+(firmGrip-(w.surface??firmGrip))*(1-Math.exp(-14*dt));
            if(w.isFrontWheel){road+=surface;steered++;}
            // Скользкая горка: трогаемся с места чуть цепче, иначе ребёнок застрянет на заснеженном подъёме.
            const slope=gas&&f.y*gas>.05&&Math.abs(v)<6?1+(1-surface)*.9:1;
            w.frictionSlip=(hand&&!w.isFrontWheel?.42:1)*RACE.grip*t.grip*(1+((carSpec(c).grip||1)-1)*Math.max(0,1-2.5*s))*(1-t.soft*s)*(D?1:loose)*caught*steep*surface*under.grip*(drive.includes(i)?climb*slope:1);
            w.long=LONG*(1.8-.8*t.mass)*(1-.55*wade)*(1-.55*s)*(1-.34*(w.film||0)-.42*(w.snowy||0));   // на мокром и снегу тормозной путь растёт сильнее, чем радиус поворота
            w.locked=hand&&!w.isFrontWheel;
            if(w.isFrontWheel)vehicle.setSteeringValue(-c.steer,i);
        }
        c.roadGrip=steered?road/steered:1;   // сцепление передних колёс с дорогой: 1 — сухой асфальт
        offroad=touching?offroad/touching:0;mire=touching?mire/touching:0;
        // Бугор не катапульта: у настоящей машины его съедают ход подвески, шины и вес колёс. Наверх кузов летит не быстрее,
        // чем поднималась дорога за последние метры, поэтому с длинного трамплина прыжок есть, а с кочки машина не взлетает.
        if(touching<3&&flat>1){
            const x=chassis.position.x,z=chassis.position.z,ux=vel.x/flat,uz=vel.z/flat,here=ground(x,z);
            const rise=Math.max(0,(here-ground(x-ux*5,z-uz*5))/5,(ground(x-ux*1.5,z-uz*1.5)-ground(x-ux*6.5,z-uz*6.5))/5)*flat;
            const most=.5+Math.min(3.4,rise*.85);
            if(vel.y>most)vel.y+=(most-vel.y)*(1-Math.exp(-30*dt));
            // В воздухе тянет к земле чуть сильнее: в модели нет прижима кузова, без него полёт выглядит «лунным».
            if(!touching)vel.y-=9.82*.5*dt;
        }
        // В полёте выравниваем кузов по земле под ним: садится на колёса, а не на нос.
        if(!touching){
            const w=chassis.angularVelocity,keep=Math.exp(-4*dt),x=chassis.position.x,z=chassis.position.z;
            const n=new C.Vec3(ground(x-1.2,z)-ground(x+1.2,z),2.4,ground(x,z-1.2)-ground(x,z+1.2));n.normalize();
            const up=chassis.quaternion.vmult(new C.Vec3(0,1,0)),turn=up.cross(n);
            w.x=w.x*keep+turn.x*9*dt;w.z=w.z*keep+turn.z*9*dt;w.y*=Math.exp(-1.5*dt);
        }
        // Приземлилась на одну ось: резину и рычаги не подбрасывает, как пружину, поэтому кувырок через нос или корму гасим
        // и выравниваем кузов вдоль земли — иначе нос втыкается в следующий бугор и машина встаёт как вкопанная.
        if(touching&&touching<3&&flat>4){
            const w=chassis.angularVelocity,l=Math.hypot(f.x,f.z)||1,ux=f.x/l,uz=f.z/l,x=chassis.position.x,z=chassis.position.z;
            const lean=Math.atan2(f.y,l)-Math.atan2(ground(x+ux*1.6,z+uz*1.6)-ground(x-ux*1.6,z-uz*1.6),3.2);
            const rate=w.x*uz-w.z*ux,add=(Math.max(-2.5,Math.min(2.5,lean*7))-rate)*(1-Math.exp(-(Math.abs(lean)>.12?12:5)*dt));   // плюс — нос вниз
            w.x+=uz*add;w.z-=ux*add;
        }
        // Стабилизация: кузов вращается быстрее, чем повёрнут руль (занос после виляния) — мягко гасим
        // лишнее вращение. Дрифт-машине помогаем слабо, чтобы её можно было пустить боком.
        if(touching>2&&flat>3&&!hand&&!D){
            const w=chassis.angularVelocity,want=-v*Math.tan(c.steer)/info.length,extra=w.y-want;
            if(extra*w.y>0)w.y-=Math.sign(extra)*Math.min(Math.abs(extra),Math.abs(w.y))*(1-Math.exp(-(turn?1.2:5)*dt));
        }
        // Держим угол заноса: кузов вращается вместе с дорогой и плавно идёт к углу, который просит руль.
        // Отпустил руль — угол уходит в ноль, повернул в другую сторону — машина перекладывается.
        if(D&&touching>1){
            const w=chassis.angularVelocity,right=D.path+Math.max(-2.6,Math.min(2.6,(D.angle-slide)*D.pull));
            w.y+=(-right-w.y)*(1-Math.exp(-9*dt));
            // Под газом занос не гаснет: буксующие колёса толкают машину по её дуге, иначе за три секунды она почти встаёт.
            const push=gas>0&&way>2?Math.max(0,Math.min(5.5,(D.pace-way)*2.2))*Math.max(0,c.throttle||0)*Math.min(1,touching/4)*(1-Math.min(1,mire))*chassis.mass*Math.min(6,dt*60)/way:0;
            if(push)chassis.applyForce(new C.Vec3(v2.x*push,0,v2.z*push));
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
        // В заезде уткнулась носом в отбойник и давит газ: разворачиваем вдоль дороги и отжимаем от ленты.
        // Раньше машина стояла три секунды, пока её не переставит rescue().
        const wall=gas>.3&&pushing>.3&&touching>1&&Math.abs(v)<3.5?rail?.(chassis.position.x,chassis.position.z):null;
        if(wall){
            const ax=wall.tx+wall.ix*.45,az=wall.tz+wall.iz*.45,turn=Math.atan2(f.z*ax-f.x*az,f.x*ax+f.z*az),ease=1-Math.exp(-9*dt);
            chassis.angularVelocity.y+=(Math.max(-1.9,Math.min(1.9,turn*4))-chassis.angularVelocity.y)*ease;
            const out=1.3-(vel.x*wall.ix+vel.z*wall.iz);
            if(out>0){chassis.velocity.x+=wall.ix*out*ease;chassis.velocity.z+=wall.iz*out*ease;}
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
        const spec=info.spec,power=mass*RACE.power*(spec.power||1)*boost,pull=mass*(RACE.pull+RACE.first*Math.max(0,1-Math.abs(v)/6))*(carSpec(c).pull||1)*t.pull*Math.min(1.25,boost),top=gas>0?RACE.top*(spec.fast||1)*t.top:6;
        // Обороты идут от ведущих колёс, а не от скорости машины: колёса сорвались — мотор взвыл.
        const spinning=drive.map(i=>vehicle.wheelInfos[i]),rim=spinning.reduce((n,w)=>n+Math.abs(w.omega*w.radius),0)/(spinning.length||1);
        const G=gearsOf(c),gate=gas>0?shiftGear(c,Math.max(Math.abs(v),Math.min(rim*.98,Math.abs(v)+2)),dt,c.cruise||0):1;
        let engine=0,want=0;
        if(gas&&!c.brake){
            engine=Math.min(pull,power/Math.max(1,Math.abs(v)));
            // Потолка скорости вперёд нет: дальше не пускает воздух (ниже). Назад — упор передачи.
            const spare=gas>0?1:Math.sign(v)===Math.sign(gas)?Math.max(0,Math.min(1,(top-Math.abs(v))/1.6+.12)):1;
            engine*=gas<0&&v<-top-.2?0:spare;
            want=.3+.7*Math.max(0,1-Math.max(0,v/top-.82)/.3);
            engine*=1-.4*mire*Math.min(.75,t.mud);
            engine*=c.throttle*gate;
            // Мотор тянет не везде одинаково: у каждого своя полка, у отсечки выдыхается, на высокой передаче внизу вялый.
            if(gas>0){const x=rim/G[Math.max(1,c.gear||1)-1],off=x-(spec.peak||.65);if(c.gear>1||off>0)engine*=1.04-(off>0?1.1:.8)*off*off;}
                // В повороте мотор тянет слабее, чтобы ведущие колёса держали дорогу. У дрифт-машины этого нет.
            if(D)engine*=D.power;
            else if(flat>4)engine*=1-(offroad?.18:.45)*Math.min(1,Math.abs(c.steer)/max);
            // На твёрдом колёса чуть шлифуют и ловят дорогу (spin у каждой машины свой); на рыхлом крутятся сколько хотят.
            const wheelspin=Math.max(0,...spinning.map(w=>w.soft<.12?w.slipV*Math.sign(gas):0));
            if(!t.rwd&&!D)engine*=Math.max(.15,1-Math.max(0,wheelspin-(spec.spin||1)*(1-.75*Math.min(1,Math.abs(c.steer)/max))-.06*Math.abs(v))/2);
        }
        c.cruise=(c.cruise||0)+((want?Math.max(0,1-(want-.3)/.45):0)-(c.cruise||0))*(1-Math.exp(-2.5*dt));
        const gear=Math.max(1,c.gear||1),peak=(gas<0?7:G[gear-1])*1.05,cut=rim>peak&&(gas<0||gear<G.length);
        if(cut)engine=0;
        // Воздух: сопротивление круто растёт со скоростью и на полном газу уравнивает мотор у top (потолок в игре ниже настоящего, трассы короткие); спойлер и низкий кузов прижимают к дороге.
        if(flat>1){
            const top=RACE.top*(spec.fast||1)*t.top*Math.sqrt(Math.max(1,boost)),cd=Math.max(0,RACE.power*(spec.power||1)/top-.02*top)/top**4,sub=Math.min(6,dt*60);
            const k=-mass*cd*flat**3*sub,down=((spec.down||0)+(c.tune?.wing?.0012:0))*flat*flat*mass*sub;
            chassis.applyForce(new C.Vec3(vel.x*k,-(touching>1?down:0),vel.z*k));
        }
        // Для звука и приборов: обороты, передача, нагрузка мотора.
        const rev=globalThis.engineSpecs?.[c.model]||{},idle=rev.idle||860,redline=rev.limit||6700;
        const clutch=Math.abs(c.throttle)*.3*Math.max(0,1-rim/4);
        const revs=idle+(redline-idle)*Math.min(1,rim/peak+clutch);
        c.rpm=(c.rpm||idle)+(revs-(c.rpm||idle))*(1-Math.exp(-(gate<1?22:14)*dt));
        if(v<-.3||gas<0&&v<.3)c.gear=-1;else if(c.gear===-1)c.gear=1;
        c.load=c.brake||cut?0:Math.min(1,Math.abs(c.throttle))*gate*want;
        // Без газа на малой скорости — стоим на тормозе (на горке не катится).
        const hold=!gas&&Math.abs(v)<2.5;
        // Отпустил газ на ходу — машина тормозит мотором (~2 м/с²) и сама останавливается,
        // под горку тоже: добавляем столько, сколько разгоняет склон.
        const slope=Math.max(0,-f.y*Math.sign(v))*9.82;
        const brake=c.brake?mass*RACE.stop*(spec.grip||1)*t.brakes*(braking>0&&braking<1?braking:1)*(t.rwd?1:1-.4*Math.min(1,Math.abs(c.steer)/max)):hold||rollback?mass*.03*t.brakes*(rollback?Math.max(0,1-1.4*Math.abs(c.throttle)):1):gas?0:chassis.mass*(.8+.6*Math.min(1,rim/gearsOf(c)[Math.max(1,c.gear||1)-1])+slope)/240;
        for(const [i,w] of vehicle.wheelInfos.entries()){
            w.push=drive.includes(i)?engine/drive.length:0;
            w.hold=hand?(w.isFrontWheel?0:mass*.05):brake*(c.brake?w.isFrontWheel?1.3:.7:1);   // при торможении вес уходит вперёд — и тормоза там сильнее
        }
        c.mire=mire;c.offroad=offroad;if(touching)c.dirt=offroad>0;   // в прыжке помним, с чего взлетели: руль для грунта и асфальта разный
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
        // Борта для столкновений остаются отвесными, когда кузов кренится: иначе машина цепляется нижней кромкой за стыки отбойника.
        const W=vehicle.wheelInfos,lean=W.reduce((n,w)=>n+w.side*(w.press||0),0)/2/info.track;
        upright.setFromAxisAngle(tmp.set(0,0,1),Math.max(-.14,Math.min(.14,lean)));
        for(const q of chassis.shapeOrientations)q.copy(upright);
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
        if(stuck>1.5||pushing>(offroad?1.6:bogged>.2?9:3)){stuck=pushing=0;anchor=null;rescue(Math.sign(gas)||1);}
        // Если всё же провалилась под землю — поставить обратно на колёса.
        if(p.y<ground(p.x,p.z)-.4){p.y=ground(p.x,p.z)+info.hub+.1;chassis.velocity.set(0,0,0);settled();}
        const g=forward(),moved=Math.hypot(p.x-c.x,p.z-c.z)*Math.sign(chassis.velocity.dot(g)||1);
        c.x=p.x;c.z=p.z;
        c.rot=Math.atan2(g.x,g.z)+(info.sign<0?Math.PI:0);
        c.v=chassis.velocity.dot(g);
        // Буксование — разница скорости протектора и дороги. skid — визг по твёрдому: пробуксовка, юз, занос.
        let spin=0,skid=0;
        for(const [i,w] of vehicle.wheelInfos.entries())if(w.isInContact){
            const slide=Math.abs(w.slipV);
            if(gas&&drive.includes(i))spin=Math.max(spin,Math.min(1,Math.max(0,slide-.25)/(2.5+.25*Math.abs(c.v))));
            // На воде и снегу шина не визжит, а шуршит.
            if(w.sliding&&w.soft<.12)skid=Math.max(skid,Math.min(1,Math.hypot(slide,w.slipSide)/6)*(1-.75*(w.film||0))*(1-.9*(w.snowy||0)));
        }
        c.slip=spin;c.skid=skid;c.soft=Math.max(...vehicle.wheelInfos.map(w=>w.soft));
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
        for(const w of vehicle.wheelInfos){w.suspensionRestLength=info.rest;w.omega=w.sunk=w.dig=w.firm=0;}
        wallKey=null;
    }
    // Начало модели — под кузовом, на уровне низа колёс.
    function pose(){
        // Физика идёт ровно 60 раз в секунду, а кадры — как получится. Берём положение между шагами,
        // иначе на 90/120 Гц и при неровных кадрах машина мелко дёргается.
        const at=chassis.interpolatedPosition,q=chassis.interpolatedQuaternion.clone();
        const base=q.vmult(new C.Vec3(0,-info.hub,0)).vadd(at);
        base.y-=vehicle.wheelInfos.reduce((n,w)=>n+(w.bury||0),0)/4;   // вязкое дно ниже, чем считает движок: иначе брюхо цепляется
        if(info.sign<0)q.mult(new C.Quaternion().setFromAxisAngle(new C.Vec3(0,1,0),Math.PI),q);
        return {x:base.x,y:base.y,z:base.z,q,
            wheels:vehicle.wheelInfos.map((w,i)=>({lift:w.isInContact?w.suspensionRestLength-info.sag-w.suspensionLength:-info.sag,contact:w.isInContact,
                x:w.raycastResult.hitPointWorld.x,z:w.raycastResult.hitPointWorld.z,sliding:w.sliding,
                // load 1 — обычный вес, slipV — протектор относительно дороги (плюс — буксует), omega — рад/с, press — сжатие 0…1
                load:w.load,slipV:w.slipV,slipSide:w.slipSide,omega:w.omega,soft:w.soft,film:w.film||0,pool:w.pool||0,snowy:w.snowy||0,
                // mud — грязь под колесом, caked — грязь на шине, 0…1; sink — утонуло вместе с вырытой ямкой, dig — только ямка, м
                mud:w.mud||0,caked:w.caked||0,sink:(w.sunk||0)+(w.dig||0),dig:w.dig||0,press:Math.min(1,(w.press||0)/.22),driven:info.drive.includes(i)}))};
    }
    // Тюнинг поменял шины или подвеску — собрать машину заново (garage.js увеличивает c.tuneRev).
    const stale=()=>!!info&&(car?.tuneRev||0)!==info.rev;
    return {canDrift,get body(){return chassis;},get stale(){return stale();},attach,detach,step,pose,get active(){return !!vehicle;},world};
}
if(typeof module!=='undefined')module.exports={createCarPhysics,steerAssist,raceMud,carDriven,carSpecs};
