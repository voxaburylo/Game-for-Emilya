// carSpec из car-physics.js (в браузере он загружен раньше); в тестах без него — запасной вариант.
var carSpec=globalThis.carSpec||(c=>c?.model==='suv'?{flip:1,awd:1,eye:1.52,load:.75}:{eye:1.19});
// Vehicle heading uses local +Z. The SUV was exported facing -Z.
const streetSpecs={hatchback:['Хэтчбек',220],Hybrid:['Гибрид',360],suv:['Внедорожник',490],niva:['Вездеход',420],
    zhiguli:['Семёрка',260],muscle:['Маслкар',680],coupe:['Спорткупе',840],supercar:['Суперкар',990]};
// Площадка внедорожников рядом с «Сельхозтехникой» (tractor.js, x -25).
// 22.12.2026: два пикапа убраны из игры — лицензия их моделей не разрешала коммерческое использование.
// Места offroad-1 и offroad-2 больше не продаются (retired). У тех, кто пикап уже купил, на этом месте
// стоит замена из оставшихся моделей; покраска и тюнинг из сохранения остаются.
const offroadSpecs=()=>[{key:'offroad-0',model:'niva',x:-25,z:-3,rot:Math.PI/2,hw:.86,hd:1.86},
    {key:'offroad-1',model:'suv',retired:true,x:-25,z:-10.5,rot:Math.PI/2,hw:1.12,hd:2.16},
    {key:'offroad-2',model:'niva',retired:true,x:-27,z:-17.8,rot:Math.PI/2,hw:.86,hd:1.86},
    // Второй ряд (x -35) — Маслкар и Спорткупе, за дорогой (x -40) — Семёрка и Суперкар.
    {key:'offroad-3',model:'zhiguli',x:-40,z:3.4,rot:Math.PI/2,hw:.82,hd:2.07},
    {key:'offroad-4',model:'muscle',x:-35,z:-7.4,rot:Math.PI/2,hw:.98,hd:2.43},
    {key:'offroad-5',model:'coupe',x:-35,z:-11.8,rot:Math.PI/2,hw:1,hd:2.17},
    {key:'offroad-6',model:'supercar',x:-40,z:7.6,rot:Math.PI/2,hw:1,hd:2.22}];
const offroadLive=(s,cars)=>!s.retired||!!cars?.[s.key];
function carPoint(c,x,z,yaw=c.rot+(carSpec(c).flip?Math.PI:0)){
    return {x:c.x+x*Math.cos(yaw)+z*Math.sin(yaw),z:c.z-x*Math.sin(yaw)+z*Math.cos(yaw)};
}
// free(next) — true/false или число «сколько точек машины упирается» (0 — свободно).
// 17.12.2026: машина не залипает. В препятствие по касательной — соскальзывает вбок и едет
// дальше; упёрлась — назад (или в сторону от препятствия) выезжает всегда.
function carStep(c,dt,gas,turn,grade,free,braking=false){
    const old=c.v;
    const score=n=>{const r=free(n);return r===true?0:r===false?1:+r||0;};
    c.steer+=(turn*.52-c.steer)*(1-Math.exp(-7*dt));
    c.brake=braking||gas*old<0;
    if(braking)gas=-Math.sign(old);
    const boost=c.boost||1;   // мотор после тюнинга или поломка (garage.js)
    const drive=c.brake?10:(gas<0?4.5:5)*boost;
    const v=old+(gas*drive-grade*5-old*.12)*dt;
    c.v=c.brake&&old*v<=0?0:Math.sign(v)*Math.max(0,Math.min(v<0?6:14*boost,Math.abs(v))-dt*(gas?.25:2.5));
    const distance=c.v*dt,rot=c.rot-distance*Math.tan(c.steer)/(c.hd*1.32);
    c.slip+=((Math.max(0,Math.abs(c.v)-7)*c.steer*.09)-c.slip)*(1-Math.exp(-4*dt));
    const head=rot+c.slip+(carSpec(c).flip?Math.PI:0);
    const next={...c,rot,...carPoint(c,0,distance,head)};
    let hit=score(next);
    if(hit){
        const here=score(c),dir=Math.sign(distance);
        // Уже упёрлась: выпускаем в обратную сторону и туда, где теснее не становится.
        if(here&&(hit<here||dir&&c.stuck&&dir!==c.stuck))hit=0;
        // В воде (дробная оценка — глубина): можно ехать не глубже, чтобы развернуться к берегу.
        else if(here%1&&hit<=here+.02)hit=0;
    }
    if(hit&&distance){
        // Скольжение вдоль ствола, камня или стены: сдвиг вбок и лёгкий доворот.
        const prefer=Math.sign(turn||c.steer)||1,len=Math.abs(distance);
        search:for(const k of [.45,.8,1.2])for(const side of [prefer,-prefer]){
            const n={...next,rot:rot+side*Math.sign(distance)*.012*k,...carPoint(next,side*k*len,0,head)};
            if(!score(n)){Object.assign(next,{x:n.x,z:n.z,rot:n.rot});hit=0;c.v*=.985;break search;}
        }
    }
    if(hit){if(Math.abs(old)>2)c.impact=Math.max(c.impact||0,Math.abs(old));c.stuck=Math.sign(distance)||c.stuck;c.v=0;c.brake=true;return 0;}
    if(distance)c.stuck=0;
    c.x=next.x;c.z=next.z;c.rot=next.rot;
    return distance;
}
// Рамка части машины в её собственных координатах: одна сетка или группа сеток (новые модели).
function partBox(T,m){
    if(m.isMesh){m.geometry.computeBoundingBox();return m.geometry.boundingBox.clone();}
    const box=new T.Box3();
    m.updateMatrix();
    for(const o of m.children)if(o.isMesh){o.geometry.computeBoundingBox();o.updateMatrix();box.union(o.geometry.boundingBox.clone().applyMatrix4(o.matrix));}
    return box;
}
// Factory lenses on curved bumpers are well behind the extreme tip of the bonnet.
const stockLenses={
    Hybrid:[[.68,.67,1.974,1.35,.59,.65],[.7,.82,-2.12,1.1,.72,.59]],
    hatchback:[[.68,.70,1.69,1.32,.58,.62],[.74,.89,-1.7,1.12,.66,.5]],
    suv:[[.69,.86,-2.124,1.5,.88,.48],[.76,.88,2.024,.68,1.2,.54]],
    niva:[[.59,.72,1.588,1,1,.45],[.64,.74,-1.843,1.16,.6,.43]]
};
function carRig(T,c){
    const mesh=c.mesh,spec=carSpec(c),sign=spec.flip?-1:1;
    globalThis.VehicleFinish?.apply(mesh,c.model);
    const door=new T.Group(),wheels=[],lamps=[];
    door.position.set(sign*.84,.5,sign*(sign<0?.87:.81));
    // У новых моделей петля двери — по её рамке: передний край, ближе к наружной стороне.
    const doorPart=mesh.children.find(m=>m.name.startsWith('door'));
    if(doorPart&&!doorPart.isMesh){const b=partBox(T,doorPart);door.position.set(b.max.x-.12,b.min.y,b.max.z-.04);}
    for(const m of [...mesh.children]){
        if(m.name.startsWith('door')){
            m.position.sub(door.position);door.add(m);
        }else if(m.name.startsWith('wheel')){
            const pivot=new T.Group(),box=partBox(T,m);
            box.getCenter(pivot.position);m.position.sub(pivot.position);
            pivot.add(m);mesh.add(pivot);
            wheels.push({pivot,m,hub:pivot.position.y,front:m.name.includes('F'),radius:(box.max.y-box.min.y)/2});
        }
    }
    mesh.add(door);
    for(const side of [-1,1])for(const end of [-1,1]){
        const bulb=new T.Mesh(new T.SphereGeometry(.085,10,6),new T.MeshStandardMaterial({color:0x050505,emissive:end<0?0xff1710:0xfff6d2,roughness:.2}));
        bulb.position.set(side*(spec.lampX||.69)*sign,spec.lampY||(sign<0?.86:.65),sign*end*(c.hd-.08));
        bulb.scale.set(1.6,.7,1.5);
        const own=(spec.lamps||stockLenses[c.model])?.[end>0?0:1];
        if(own){bulb.position.set(side*own[0],own[1],own[2]);bulb.scale.set(own[3]||1,own[4]||.5,own[5]||.6);}
        mesh.add(bulb);bulb.visible=false;
        lamps.push({side,end,bulb});
    }
    // Garage colour swatch only. Switching the lenses never changes the light count.
    const beam={color:new T.Color(0xffefcb)};
    return {wheels,door,beam,lamps};
}
globalThis.carPoint=carPoint;
const wrapAngle=a=>Math.atan2(Math.sin(a),Math.cos(a));
// Клавиша S/↓ на компьютере, как во всех гоночных играх и как у нашего трактора:
// на ходу — тормоз; нажал на стоящей машине или подержал после остановки — задний ход.
function createBackKey(){
    let held=0,rolled=false,on=false;
    const reset=()=>{held=0;rolled=on=false;};
    return {reset,get active(){return on;},update(down,v,dt){
        if(!down)reset();
        else if(!on){
            if(v>.4){rolled=true;held=0;}else held+=dt;
            on=v<-.4||held>(rolled?.18:.05);
        }
        return on;
    }};
}
// Машины на площадке у «Сельхозтехники»: все сразу — лишние мегабайты и треугольники для планшета с 4 ГБ.
// Непроданная грузится ближе 35 м (за рулём — раньше, на 3 с пути) и не рисуется дальше 55; своя видна за 90 м.
function lotCarNeed(dist,owned,v=0){
    const load=owned?90:35+Math.min(25,Math.abs(v)*3);
    return {load:dist<load,show:dist<(owned?90:Math.max(55,load))};
}
// Место на площадке, занятое чужим кузовом (игрок поставил туда свою машину): стоим рядом в том же ряду.
// Размеры другой машины — в осях этой, с запасом 0,35 м. Свободного места нет — null, машины пока нет.
function lotSpot(s,others,ok=()=>true){
    const f=Math.sin(s.rot),g=Math.cos(s.rot);
    for(const d of [0,-5.8,5.8,-11.6,11.6]){
        const x=s.x+f*d,z=s.z+g*d;
        if(others.some(o=>{
            const dx=o.x-x,dz=o.z-z,c=Math.abs(Math.cos(o.rot-s.rot)),n=Math.abs(Math.sin(o.rot-s.rot)),hw=o.hw||1,hd=o.hd||2.5;
            return Math.abs(dx*f+dz*g)<s.hd+hd*c+hw*n+.35&&Math.abs(dx*g-dz*f)<s.hw+hw*c+hd*n+.35;
        })||!ok(x,z))continue;
        return {x,z};
    }
    return null;
}
// Тень на траве складывается из кузова и колёс. Салон, болты и значки её не меняют, а рисуются ещё раз каждый кадр.
function lotCarShadow(o){
    if(o.material.transparent||/cabin|doorcard|interior|leather|seat|stitch|speaker|screen|badge|logo|engine|floor|kovr/i.test(o.material.name))return false;
    if(!o.geometry.boundingSphere)o.geometry.computeBoundingSphere();
    return o.geometry.boundingSphere.radius>.24;
}
// Use the same cushion and floor as the workshop covers. Keep the navigation
// point at the car centre: the skeleton alone moves to the driver's seat.
function streetDriver(T){
    const grip=farmDriverGrip(T),frame=new T.Group(),rim=new T.Group();
    const wheel={r:.163,up:.88};
    frame.add(rim);frame.userData={rim,carWheel:wheel};
    const axis=new T.Vector3(0,-Math.sqrt(1-wheel.up**2),wheel.up);
    const seat=new T.Vector3(),angles=new T.Euler();
    const roof=salonRoof;
    let body;
    const savedScale=new T.Vector3();
    function reset(detach=true){
        if(body){body.scale.copy(savedScale);body=null;}
        if(detach)frame.removeFromParent();
    }
    const leather=new T.MeshStandardMaterial({color:0x171819,roughness:.62});
    const ring=new T.Mesh(new T.TorusGeometry(wheel.r,.016,6,24),leather);
    ring.rotation.x=Math.acos(wheel.up);rim.add(ring);
    const pose=(person,c,dt)=>{
        reset(false);
        const fit=globalThis.CarStyle?.fit[c.model];
        if(!fit||fit.shell||!person.grip)return false;
        const [x,y,z,floor]=fit.seat,rise=c.look?.rise||0;
        if(frame.parent!==c.mesh)c.mesh.add(frame);
        const child=person.height<1.45;
        const clearance=roof[c.model]-y;
        // Recessed cushions on low sports seats. Fit only the seated visual
        // to the available space. Restore the walking scale before simulation.
        const base=y+rise+(child?Math.min(.065,clearance-.72):-Math.min(.12,Math.max(0,1-clearance)*.56));
        const size=Math.min(1,(roof[c.model]+rise-base)/(person.height*(child?.64:.61)));
        body=person.body;savedScale.copy(body.scale);body.scale.multiplyScalar(size);
        const slide=T.MathUtils.clamp((1.76-person.height*size)*.29,-.05,.18);
        rim.position.set(x,base+Math.min(.345,clearance*.44),z+.418);
        rim.quaternion.setFromAxisAngle(axis,-c.steer*.85);
        seat.set(x,base,z+slide);frame.localToWorld(seat);
        const a=angles.setFromQuaternion(c.mesh.quaternion,'YXZ');
        const s={x:seat.x,y:seat.y,z:seat.z,pitch:a.x,yaw:a.y,roll:a.z,seatY:base,carFloor:floor+rise,
            size,frame};
        poseTractorDriver(person,s,{pitch:0,roll:0,compression:0},dt,()=>grip(person,frame));
        return true;
    };
    return {pose,frame,rim,wheel,reset};
}
function createStreetCars(T,{night=null,tyres,smash,bumpTree,city,earth,resident,collision,ground,floor,riverLevel,keys,camera,limit,blocked,reset}){
    // Пол гаража/дома (фундамент) выше земли: колёса должны стоять на нём, а не на земле под ним.
    const terrain=ground;
    ground=(x,z)=>Math.max(terrain(x,z),earth.foundationAt?.(x,z)?.deck??-Infinity);
    let spray=null,driftFx=null,mudCarry=null,mudPuffs=null,car=null,near=null,phase=0,exit=null,inside=false,lights=false,dark=false,time=0,clock=0,info='',until=0;
    // Настоящая физика (car-physics.js на cannon-es). Пока движок грузится — простая езда carStep.
    let audioThrottle=0;
    let physics=null,physicsLoading=null,rutClock=0,shake=0,bang=0,bangId=0;
    function loadPhysics(){
        if(physics||physicsLoading||typeof createCarPhysics!=='function')return;
        physicsLoading=import('./vendor/cannon-es.min.js').then(C=>{
            physics=createCarPhysics(C,{ground,collision,
                soft:(x,z)=>earth.wheelSoftness?.(x,z)||0,
                // Мокрая и снежная дорога, лужи, грязь на шинах — на любом твёрдом покрытии (road-grip.js). В гараже сухо.
                traction:createRoadGrip({roofed:(x,z)=>!!earth.foundationAt?.(x,z),weather:()=>{
                    const wx=globalThis.WorldWeather?.uniforms;
                    return {wet:wx?.wxWet.value||0,snow:wx?.wxSnow.value||0};
                }}),
                smash,
                rally:(x,z)=>typeof raceMudAt==='function'?raceMudAt(x,z):null,
                verge:(x,z)=>typeof raceVerge==='function'?raceVerge(x,z):null,
                rail:(x,z)=>typeof raceRail==='function'?raceRail(x,z,globalThis.RaceTrack?.active):null,
                rivals:()=>globalThis.RaceTrack?.rivals||[],
                home:(x,z,yaw)=>{const id=globalThis.RaceTrack?.active;return typeof raceHome==='function'?raceHome(x,z,yaw,raceTracks[id]?.line?id:null):[];},
                sink:(x,z)=>typeof bogDepth==='function'?bogDepth(x,z,ground(x,z)):0,
                ok:(x,z)=>Math.max(Math.abs(x),Math.abs(z))<limit-1&&terrain(x,z)>=riverLevel-.04,
                depth:(x,z)=>Math.max(Math.max(Math.abs(x),Math.abs(z))<limit-1?0:5,riverLevel-terrain(x,z))});
        }).catch(e=>console.warn('машина: физика не загрузилась',e));
    }
    const p=resident.position,ui=document.createElement('div');
    document.body.append(ui);
    ui.innerHTML=`<style>
    #autoOffer,#autoDash{position:fixed;z-index:90;left:50%;transform:translateX(-50%);bottom:calc(105px + env(safe-area-inset-bottom));white-space:nowrap}
    #autoDash{bottom:calc(14px + env(safe-area-inset-bottom));width:min(96vw,680px);pointer-events:none;color:white;text-align:center;
      transform:none;left:0;right:0;margin:0 auto}
    #autoDash button.car-exit,#autoOffer{font:bold 15px system-ui;touch-action:none;background:#174733f2;color:white;border:1px solid #fff8;border-radius:17px;padding:12px;pointer-events:auto;user-select:none}
    /* T5: «выйти» и скорость там же и такие же, как у трактора (tractor.js .tractor-pin.loader-exit, #drive-meter):
       круглая кнопка-дверь со стрелкой справа вверху, скорость — плашка слева от меню. */
    #autoDash .car-view{all:unset;position:static;pointer-events:auto;cursor:pointer;touch-action:manipulation;-webkit-tap-highlight-color:transparent}
    #autoDash output::after{content:'';display:block;height:4px;margin-top:4px;border-radius:2px;background:linear-gradient(90deg,#62d98a 65%,#ffc83a 65% 88%,#ff4b3a 88%);clip-path:inset(0 calc(100% - var(--rpm,0)*100%) 0 0 round 2px)}
    #autoDash .car-view:active output{background:#295745}
    #autoDash output{position:fixed;top:var(--hud-top,10px);right:calc(var(--hud-right,10px) + 52px);left:auto;bottom:auto;margin:0;
      min-width:86px;box-sizing:border-box;text-align:center;font:800 15px/1.2 var(--ui-font,system-ui)!important;font-variant-numeric:tabular-nums}
    #autoDash button.car-exit{position:fixed;right:max(10px,env(safe-area-inset-right));top:calc(max(10px,env(safe-area-inset-top)) + 60px);
      width:46px;height:46px;padding:0;border-radius:50%;border:3px solid #2f7a52;background:#fbfaf3;color:#24302a;display:grid;place-items:center;box-shadow:0 4px 14px #0005}
    #autoDash button.car-exit svg{width:28px;height:28px}
    #car-drive{z-index:90}
    #car-drive .pedal{overflow:hidden;isolation:isolate}
    #car-drive .pedal::before{content:'';position:absolute;inset:0;z-index:-1;background:#89df9b;transform-origin:bottom;transform:scaleY(var(--press,0))}
    #car-drive .reverse::before{background:#ffda84}
    #car-drive .gas.on{background:#145339ec}#car-drive .pedal.down svg,#car-drive .pedal.down kbd{color:#123623}#car-drive .reverse.on{background:#483b25ee}
    #car-drive .steering{height:calc(var(--k) + 18px)}
    @media(max-width:330px){#car-drive{--left:6px;--right:6px;--wheel:128px}}
    body.in-car:has(#race-hud:not([hidden])) :is(#autoDash .car-exit,#garage-key){display:none}
    #autoDash .car-exit:active{background:#ffda85}
    #autoDash output{display:inline-block;background:#14271ddb;border-radius:12px;padding:7px 13px;margin:4px;font:bold 14px system-ui}
    body.in-car :is(#pad,#goals-toggle,#hero-toggle,#life-menu,#design,#town-open,#world-atlas,#center,#next-actions,#land-act,#hint,#gardening){display:none!important}
    </style><button hidden id="autoOffer"></button><div hidden id="autoDash"><button type="button" class="car-view" aria-label="Змінити вигляд (C)" title="Змінити вигляд (C)"><output></output></button>
    <button type="button" class="car-exit" aria-label="Вийти (E)" title="Вийти (E)"><svg viewBox="0 0 40 40" fill="none" stroke="currentColor" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17 6h14v28H17"/><path d="M17 6l-7 3v22l7 3z" fill="currentColor"/><path d="M24 20h13M32 15l5 5-5 5"/></svg></button>
</div>`;
    const offer=ui.querySelector('#autoOffer'),dash=ui.querySelector('#autoDash'),speed=dash.querySelector('output');
    const leave=dash.querySelector('.car-exit');
    const note=t=>{info=t;until=time+2;};
    // Прокатные машины автодрома (race-track.js raceRentals) — бесплатные, ничьи, не сохраняются.
    const owned=c=>c.rent||earth.family.cars?.[c.key];
    const garage=()=>globalThis.carGarage;   // ремонт и тюнинг (garage.js)
    const pose=c=>({x:c.x,z:c.z,rot:c.rot});
    function save(){
        if(!car||car.rent)return;
        earth.family.cars[car.key]={...earth.family.cars[car.key],...pose(car)};
        // Свою машину, которую подвинули бампером, запоминаем на новом месте: иначе после загрузки обе стоят друг в друге.
        for(const c of city.cars)if(c!==car&&c.moved&&!c.rent&&earth.family.cars[c.key])Object.assign(earth.family.cars[c.key],pose(c));
        if(!earth.save())note('Не удалось сохранить парковку');
    }
    // Кнопки «Фары» и «Салон» убраны с экрана (просьба 19.12): вид из салона — клавиша C.
    function toggle(){inside=!inside;}
    dash.querySelector('.car-view').onclick=()=>{if(car&&!exit)toggle();};
    const pad=document.getElementById('tractor-drive').cloneNode(true);
    pad.id='car-drive';
    pad.querySelector('.horn')?.remove();
    // Педали те же, что у трактора (tractor.js drivePad): газ и «назад», картинками. «Назад» на ходу тормозит,
    // а когда машина встала — едет назад. Так же S/↓ и R; пробел на клавиатуре — ручник.
    document.body.append(pad);
    const pedals={},rim=pad.querySelector('.rim'),gasPedal={el:pad.querySelector('.gas')},backPedal={el:pad.querySelector('.reverse')};
    // Разрешаем держать газ на красный. Сама тяга включится только после старта.
    const locked=()=>!car||!!exit||garage()?.open||blocked(true);
    const clearPad=bindDrivePad(pad,pedals,locked);
    const input=createCarInput(),rumble=createCarRumble();
    let gamepad=null,viewHeld=false;
    let reversing=false,stopping=false,braked=false,leaving=false;
    const backKey=createBackKey();
    let tapped=0,yank=0;   // короткое касание «назад» в повороте — срыв в занос
    function release(){clearPad();input.reset();reversing=braked=false;backKey.reset();}
    function interrupt(){
        release();
        if(!car)return;
        keys.clear();stopping=true;
    }
    window.addEventListener('blur',interrupt);
    window.addEventListener('resize',release);
    document.addEventListener('visibilitychange',()=>{if(document.hidden)interrupt();});
    window.addEventListener('keyup',e=>{if(e.code==='KeyR')reversing=false;if(e.code==='Space')braked=false;});
    window.addEventListener('keydown',e=>{
        if(!car||e.repeat||e.defaultPrevented||e.altKey||e.ctrlKey||e.metaKey||locked())return;
        if(e.code==='KeyR')reversing=true;
        if(e.code==='Space'){braked=true;e.preventDefault();}
    });
    window.addEventListener('pagehide',save);
    window.addEventListener('keydown',e=>{
        if(!car||e.repeat||blocked())return;
        if(e.code==='KeyC')toggle();
        if(e.code==='KeyL')lights=!lights;
        if(e.code==='KeyE')leave.click();
    });
    offer.onclick=()=>{
        if(!near||car||blocked())return;
        const c=near,[name,price]=streetSpecs[c.model];
        if(owned(c))return drive(c);
        // G2: покупка — окно с фото машины, ✕ и ✓ (ui/play.js confirmItem), а не системное окно со словами.
        // Не хватает монет — галочка серая, на ней монетка с минусом и сколько не хватает.
        const short=Math.max(0,price-earth.family.coins),img='garage-thumbs/'+c.model+'/base.webp?v=1';
        const buy=()=>{
            if(earth.family.coins<price)return note('Не хватает ₵ '+(price-earth.family.coins));
            earth.family.cars??={};earth.family.cars[c.key]=pose(c);
            if(!earth.pay(price)){delete earth.family.cars[c.key];return note('Покупка не сохранена');}
            drive(c);
        };
        if(!globalThis.confirmItem){if(short)return note('Не хватает ₵ '+short);if(confirm('Купить '+name+' за ₵ '+price+'?'))buy();return;}
        confirmItem({label:name,image:img,action:short?'− ₵ '+short:'Купить · ₵ '+price,detail:short?'Не хватает ₵ '+short:'',run:buy});
        const ok=document.querySelector('#item-view .accept');
        if(ok){ok.disabled=!!short;ok.classList.toggle('short',!!short);}
    };
    // Город прячется целиком дальше 240 м от центра, а автодром тянется дальше. Машина, на которой едем,
    // поэтому висит прямо в сцене; на стоянке в городе возвращается к своему кварталу.
    function wheelOut(c){c.berth??=c.mesh.parent;(city.root.parent||city.root).add(c.mesh);}
    function wheelIn(c){if(c.berth?.parent&&city.root.visible)c.berth.add(c.mesh);}
    function drive(c){
        if(car||blocked())return;
        globalThis.VehicleFinish?.detail(c.mesh,0);
        release();reset();car=c;exit=null;leaving=false;chase=null;phase=0;until=0;
        c.rig??=carRig(T,c);wheelOut(c);
        garage()?.dress(c);
        Object.assign(c,{driven:true,v:0,slip:0,steer:0,brake:false,throttle:0});
        loadPhysics();if(physics)physics.attach(c,c.rig.wheels);
        document.body.classList.add('in-car');offer.hidden=true;
    }
    leave.onclick=()=>{
        if(!car||phase<1||exit||globalThis.RaceTrack?.active)return;
        // На ходу дверь не ругается словами: машина сама тормозит, и житель выходит.
        if(Math.abs(car.v)>.3){leaving=stopping=true;return;}
        leaving=false;garage()?.close();
        for(const side of [1,-1])for(const z of [0,-.7,.7]){
            const q=carPoint(car,side*(car.hw+.36),z);
            if(terrain(q.x,q.z)>riverLevel&&collision.free(q.x,q.z,.28)){
                exit=q;phase=0;car.v=0;release();save();reset();return;
            }
        }
        // Машина в воде: житель выходит на ближайший сухой берег (до 8 м).
        for(let r=1;r<=8;r+=.5)for(let k=0;k<16;k++){
            const a=k/16*Math.PI*2,q={x:car.x+Math.cos(a)*(car.hw+r),z:car.z+Math.sin(a)*(car.hw+r)};
            if(terrain(q.x,q.z)>riverLevel+.05&&collision.free(q.x,q.z,.28)){
                exit=q;phase=0;car.v=0;release();save();reset();return;
            }
        }
        note('Нет места для выхода');
    };
    function free(c){
        // Сколько из трёх точек вдоль машины упирается. Обрыв — только если перепад круче ~40°,
        // обычная горка не держит машину (раньше хватало 65 см, и на склоне она застревала).
        // Вода считается по глубине: из ручья можно выехать туда, где мельче.
        let n=0;
        const step=(c.hd-c.hw)*.82;
        for(const z of [-1,0,1]){
            const a=carPoint(c,0,z*(c.hd-c.hw)),t=terrain(a.x,a.z);
            if(t<riverLevel-.04)n+=1+Math.min(3,riverLevel-t);
            else if(Math.max(Math.abs(a.x),Math.abs(a.z))>limit-c.hw||
                Math.abs(ground(a.x,a.z)-ground(c.x,c.z))>step||!collision.free(a.x,a.z,c.hw-.12))n++;
        }
        return n;
    }
    // Колея и протектор от колёс машины — те же, что у трактора (tyre-tracks.js).
    // Из physics.pose(): slipV — насколько протектор обгоняет землю, м/с; load — нагрузка на колесо
    // (1 — стоит ровно), driven — ведущее. Пока физика их не даёт, хватает sliding и c.slip.
    const slipOf=(s,gas)=>s.slipV??(s.sliding?Math.sign(gas)*car.slip*5:0);
    const drivenOf=(w,s)=>s.driven??(car.tune?.race===2?!w.front:carSpec(car).awd||w.front||(car.tune?.drive||0)>=1);
    function tracks(q,dt,gas,distance){
        if(!tyres||!earth.wheelSoftness)return;
        const c=car,yaw=c.rot+(carSpec(c).flip?Math.PI:0),load=carSpec(c).load||.55;
        const half=c.tune?.race?.12:[.1,.125,.15][c.tune?.tyre||0];
        let soil=0,scrubbing=0;
        for(const [i,s] of q.wheels.entries()){
            const id='car'+i,w=c.rig.wheels[i];
            if(!s.contact){tyres.lift(id);continue;}
            const side=w.pivot.position.x>0?1:-1;
            const yawW=yaw-(w.front?c.steer:0),scrub=slipOf(s,gas),press=load*Math.max(.3,Math.min(2,s.load??1));
            tyres.wheel(id,s.x,s.z,yawW,half,press,c.v<0?-1:1,side,c.v,Math.min(1,Math.abs(scrub)/5));
            if(drivenOf(w,s)&&Math.abs(scrub)>.3)tyres.churn(id,s.x,s.z,yawW,half,press,side,Math.max(-7,Math.min(7,scrub)),dt,c.v);
            soil=Math.max(soil,earth.wheelSoftness(s.x,s.z));scrubbing=Math.max(scrubbing,Math.abs(scrub));
        }
        if(typeof carMudCoat==='function'){
            // Одна копия материалов на машину; тюнинг мог собрать её заново.
            if(c.mudCoat?.mesh!==c.mesh)c.mudCoat={mesh:c.mesh,...carMudCoat(T,c)};
            c.mudCoat.drive(soil,scrubbing*dt*50,distance,terrain(c.x,c.z)<riverLevel+.05,
                q.wheels.some(w=>w.caked!==undefined)?Math.max(...q.wheels.map(w=>w.caked||0)):null);
        }
        rutClock+=dt;
        if(rutClock>.4){rutClock=0;tyres.commit();}
        if(!distance&&!gas&&Math.abs(c.v)<.05&&rutClock===0)tyres.save();
    }
    // Комья из-под буксующего колеса: песок светлый, земля и грязь тёмные. m — корень машины.
    const rootOf=m=>{while(m.parent)m=m.parent;return m;};
    function mudFx(w,s,spin,loose,dt,m){
        sludge(w,s,dt,m);
        const slip=s.slipV??spin*w.radius*.6;
        if(!s.contact||Math.abs(slip)<.9||loose<.06||typeof tyreSpray!=='function')return;
        // В сырой земле летит гуще, сухая только пылит мелкими комьями.
        w.throw=(w.throw||0)+dt*Math.min(16,Math.abs(slip))*(1.6+5*loose);
        if(w.throw<1)return;
        w.throw%=1;
        spray??=tyreSpray(T,rootOf(m),ground);
        const sand=earth.sandAt?.(s.x,s.z)>.3;
        spray.emit(s.x,ground(s.x,s.z)+.06,s.z,car.rot+(carSpec(car).flip?Math.PI:0)-(w.front?car.steer:0),w.pivot.position.x>0?1:-1,
            slip,Math.min(1,.2+loose*1.4),sand?[.42,.34,.2]:null);
    }
    // Жижа под колесом (mud-wheels.js): влетел в грязь — волна в стороны, буксует — фонтан назад, едет — летит с шины.
    function sludge(w,s,dt,m){
        const deep=s.contact?s.mud||0:0,was=w.wasMud||0,v=car.v,yaw=car.rot+(carSpec(car).flip?Math.PI:0),out=w.pivot.position.x>0?1:-1;
        w.wasMud=deep>was?deep:was+(deep-was)*(1-Math.exp(-6*dt));
        if(deep<.12||typeof createRacePuffs!=='function')return;
        const coarse=matchMedia?.('(pointer:coarse)').matches,way=Math.abs(v),throwing=Math.abs(s.slipV||0),f=Math.sin(yaw),k=Math.cos(yaw);
        const side=out*(carSpec(car).flip?-1:1);
        const drop=(sideways,back,up,size,alpha)=>{
            mudPuffs??=createRacePuffs(T,rootOf(m),ground,coarse?150:340,{splat:true});
            const tone=.75+Math.random()*.6;
            mudPuffs.emit(s.x+k*side*.15,ground(s.x,s.z)+.1,s.z-f*side*.15,{vx:k*side*sideways+f*back,vz:-f*side*sideways+k*back,vy:up,fall:9,
                size,grow:.5,life:.6+Math.random()*.4,alpha,tone:[.088*tone,.058*tone,.036*tone]});
        };
        if(deep>.25&&was<.12&&way>3.5){   // удар о лужу: чем быстрее, тем выше волна
            const n=coarse?9:18,p=Math.min(1,way/14);
            for(let i=0;i<n;i++)drop((1+3.6*Math.random())*(.5+p),v*(.3+.45*Math.random()),1+4.2*p*Math.random(),.3+.45*p*Math.random(),2.2);
        }
        w.sludge=(w.sludge||0)+dt*deep*(Math.min(12,throwing)*2.4+Math.min(14,way)*1.5)*(coarse?.55:1);
        while(w.sludge>=1){
            w.sludge--;
            // Протектор уносит жижу назад, ход машины выдавливает её вбок.
            const p=Math.min(1,throwing/7);
            drop(.3+Math.random()*(.5+way*.16),way*Math.sign(v)*.5-Math.sign(s.slipV||1)*p*(2+4*Math.random()),.8+Math.random()*(1+2.8*p+way*.12),.18+.3*Math.random(),2);
        }
    }
    // Площадка внедорожников (offroadSpecs выше). Модель грузится, когда житель подходит (lotCarNeed);
    // потом машины — обычные машины города. Убранное место грузится, только если машина уже куплена.
    const offroad=offroadSpecs();
    const live=s=>offroadLive(s,earth.family?.cars);
    let rentLoading=false;
    // T5: купить внедорожник из «Предметы → Транспорт» (раньше — только подойдя к машине на площадке).
    // Машина остаётся стоять на площадке у «Сельхозтехники»; окно то же — фото, цена, ✕/✓.
    // Кузова, мимо которых ставим новую машину: загруженные и свои, ещё не загруженные.
    function lotTaken(s){
        const cars=city.cars.filter(c=>c!==s&&c.mesh),known=new Set(cars.map(c=>c.key));
        for(const [k,c] of Object.entries(earth.family?.cars||{}))if(k!==s.key&&!known.has(k)){const o=offroad.find(o=>o.key===k);cars.push({...c,hw:o?.hw||1.1,hd:o?.hd||2.3});}
        return cars;
    }
    const lotPlace=s=>lotSpot(s,lotTaken(s),(x,z)=>ground(x,z)>riverLevel+.1&&collision.free(x,z,1));
    function shopBuy(key){
        const s=offroad.find(o=>o.key===key);if(!s||s.retired||earth.family.cars?.[key])return;
        const [name,price]=streetSpecs[s.model],short=Math.max(0,price-earth.family.coins);
        const buy=()=>{
            if(earth.family.coins<price)return;
            const at=s.mesh?s:lotPlace(s)||s;
            earth.family.cars??={};earth.family.cars[key]={x:at.x,z:at.z,rot:s.rot};
            if(!earth.pay(price)){delete earth.family.cars[key];return;}
        };
        confirmItem({label:name,image:'garage-thumbs/'+s.model+'/base.webp?v=1',action:short?'− ₵ '+short:'Купить · ₵ '+price,detail:short?'Не хватает ₵ '+short:'',run:buy});
        const ok=document.querySelector('#item-view .accept');
        if(ok){ok.disabled=!!short;ok.classList.toggle('short',!!short);}
    }
    globalThis.carShop={buy:shopBuy,list:()=>offroad.filter(s=>!s.retired).map(s=>({key:s.key,name:streetSpecs[s.model][0],price:streetSpecs[s.model][1],owned:!!earth.family.cars?.[s.key]}))};
    // Прокат у автодрома: две машины у арки въезда, грузятся, когда житель ближе 90 м.
    const rentals=typeof raceRentals==='function'?raceRentals().map(s=>({...s,lot:{x:s.x,z:s.z,rot:s.rot}})):[];
    // Машины разбираются один раз на всю игру (gltf-loader.js GLTFLoader.shared), здесь — своя копия.
    function carModel(loader,model,ok,fail){
        const url='city/cars/'+model+'.glb';
        if(THREE.GLTFLoader.shared)THREE.GLTFLoader.shared(url).then(a=>ok({...a,scene:a.scene.clone(true)}),fail);
        else loader.load(url,ok,undefined,fail);
    }
    function rentLot(){
        if(rentLoading||!rentals.length||!city.addCar||typeof THREE==='undefined'||!THREE.GLTFLoader)return;
        if(rentals.every(s=>Math.hypot(p.x-s.x,p.z-s.z)>90))return;
        rentLoading=true;
        const loader=new THREE.GLTFLoader();
        for(const s of rentals)carModel(loader,s.model,asset=>{
            const m=asset.scene;
            m.traverse(o=>{if(o.isMesh){o.castShadow=!o.material.transparent;o.receiveShadow=true;}});
            m.position.set(s.x,ground(s.x,s.z)+.02,s.z);m.rotation.y=s.rot;
            // Не в city.root: город прячется целиком дальше 240 м от центра, а автодром дальше.
            s.mesh=m;(city.root.parent||city.root).add(m);city.addCar(s);
            garage()?.dress(s);
        },e=>console.warn('прокат: машина не загрузилась',s.model,e));
    }
    // Площадка на пригорке: машина стоит по склону, иначе передние колёса висят над травой.
    function settle(m,s){
        const h=(x,z)=>{const a=carPoint(s,x,z);return ground(a.x,a.z);},z=s.hd*.6,x=s.hw*.8;
        const front=(h(x,z)+h(-x,z))/2,rear=(h(x,-z)+h(-x,-z))/2,left=(h(x,z)+h(x,-z))/2,right=(h(-x,z)+h(-x,-z))/2;
        m.position.set(s.x,(front+rear)/2+.02,s.z);
        m.rotation.order='YXZ';m.rotation.set(Math.atan2(rear-front,2*z),s.rot,Math.atan2(left-right,2*x));
    }
    function offroadLot(key){
        if(!city.addCar||typeof THREE==='undefined'||!THREE.GLTFLoader)return;
        for(const s of offroad.filter(live)){
            const saved=earth.family?.cars?.[s.key],at=s.mesh?s:saved||s,need=lotCarNeed(Math.hypot(p.x-at.x,p.z-at.z),!!saved,car?.v);
            if(s.mesh){if(!s.driven)s.mesh.visible=need.show;continue;}
            if(s.loading||s.retry>time)continue;   // нет сети — попробуем ещё раз через 20 с
            if(s.key!==key&&!need.load)continue;
            if(!saved&&!lotPlace(s)){s.retry=time+5;continue;}
            s.loading=true;
            carModel(new THREE.GLTFLoader(),s.model,asset=>{
                const m=asset.scene,saved=earth.family?.cars?.[s.key];
                if(saved)Object.assign(s,{x:saved.x,z:saved.z,rot:saved.rot});
                else Object.assign(s,lotPlace(s));
                m.traverse(o=>{if(o.isMesh){o.castShadow=lotCarShadow(o);o.receiveShadow=true;}});
                settle(m,s);
                s.mesh=m;(city.root.parent||city.root).add(m);   // не в city.root: он гаснет в 240 м от города
                city.addCar(s);
                garage()?.dress(s);
            },e=>{s.loading=false;s.retry=time+20;console.warn('машина не загрузилась',s.model,e);});
        }
    }
    // Выбор машины в гараже (race-garage.js, 19.12.2026): другая своя машина встаёт на место этой,
    // житель сразу за её рулём, а эта уезжает на стоянку той. Внедорожник подгружается, если ещё не виден.
    let wanted=null;
    function park(c,at){
        Object.assign(c,{x:at.x,z:at.z,rot:at.rot,v:0,driven:false,moved:true});
        const m=c.mesh;m.visible=true;wheelIn(c);
        m.position.set(at.x,ground(at.x,at.z)+.02,at.z);m.rotation.set(0,at.rot,0);
        for(const w of c.rig?.wheels||[]){w.pivot.position.y=w.hub;w.pivot.rotation.set(0,0,0);}
        if(c.rig){c.rig.lamps.forEach(l=>l.bulb.visible=false);c.rig.door.rotation.y=0;}
        if(!c.rent)earth.family.cars[c.key]={...earth.family.cars[c.key],...pose(c)};
    }
    function swap(key){
        if(!car||exit||phase<1||Math.abs(car.v)>.4)return false;
        if(key===car.key)return true;
        if(!earth.family.cars?.[key])return false;
        const b=city.cars.find(o=>o.key===key);
        if(!b){
            // Ещё не загружена: внедорожники грузим сразу, городскую машину — когда город рядом.
            if(offroad.some(s=>s.key===key)){wanted=key;offroadLot(key);return 'wait';}
            return false;
        }
        wanted=null;
        const a=car,here={x:a.x,z:a.z,rot:a.rot},there={x:b.x,z:b.z,rot:b.rot};
        physics?.detach();tyres?.save();
        park(a,there);park(b,here);
        car=b;b.rig??=carRig(T,b);wheelOut(b);
        garage()?.dress(b);
        for(const w of b.rig.wheels)w.pivot.position.y=w.hub;
        Object.assign(b,{driven:true,v:0,slip:0,steer:0,brake:false,throttle:0});
        if(physics)physics.attach(b,b.rig.wheels);
        earth.save();
        return true;
    }
    globalThis.carSwap=swap;
    let nextDetail=0,driver;
    function poseDriver(person,dt){
        if(!car||inside||phase<1||exit||!globalThis.CarStyle?.fit[car.model]||CarStyle.fit[car.model].shell)return false;
        driver??=streetDriver(T);
        resident.visible=driver.pose(person,car,dt);
        return resident.visible;
    }
    function update(dt){
        driver?.reset(!car||inside||phase<1||!!exit);
        globalThis.carHeadlight=null;
        time+=dt;
        if(wanted&&car&&city.cars.some(o=>o.key===wanted))swap(wanted);
        spray?.update(dt);
        if(mudPuffs){mudPuffs.light=night?.()?.25:1;mudPuffs.update(dt);}
        mudCarry?.update(dt);
        driftFx?.update(dt);if(!car)driftFx?.lift();
        offroadLot();
        if(!car)rentLot();
        if(time>=nextDetail){
            nextDetail=time+.25;
            for(const c of city.cars)if(c.mesh?.visible){
                globalThis.VehicleFinish?.apply(c.mesh,c.model);
                globalThis.VehicleFinish?.detail(c.mesh,c===car?0:(c.x-p.x)**2+(c.z-p.z)**2);
            }
        }
        if(!car){
            near=null;let best=3.65;
            if(!blocked())for(const c of city.cars){
                const d=Math.hypot(p.x-c.x,p.z-c.z);
                if(d<best){near=c;best=d;}
            }
            offer.hidden=!near;
            if(near){
                const [name,price]=streetSpecs[near.model];
                const label=time<until?info:owned(near)?'Сесть · '+name:'Купить '+name+' · ₵ '+price;
                // E3: руль у самой машины (как у трактора); купить — тележка с ценой. Сообщение — словами, как раньше.
                if(globalThis.WorldPins&&!(time<until))WorldPins.set(offer,{icon:owned(near)?'wheel':'shop',label,badge:owned(near)?'':'₵ '+price,
                    soft:!owned(near),at:{x:near.x,y:p.y+1.9,z:near.z}});
                else{globalThis.WorldPins?.clear(offer);if(offer.textContent!==label)offer.textContent=label;}
            }
            return;
        }
        const c=car,r=c.rig,sign=carSpec(c).flip?-1:1;
        const key=(a,b)=>keys.has(a)||keys.has(b);
        const frozen=locked();
        if(frozen)release();
        const go=phase===1&&!frozen&&!globalThis.RaceTrack?.hold;
        // Геймпад, палец или клавиши — чем водитель рулит прямо сейчас (car-controls.js).
        const stick=readCarPad(navigator.getGamepads?.());
        gamepad=stick?.used?stick.pad:pedals.gas||pedals.reverse||pedals.steer||keys.size?null:gamepad;
        if(!!stick?.view!==viewHeld){viewHeld=!!stick?.view;if(viewHeld&&!frozen)toggle();}
        const arrows=Number(key('KeyD','ArrowRight'))-Number(key('KeyA','ArrowLeft'));
        const wish=go?pedals.steer||arrows||stick?.turn||0:0,kind=pedals.steer?'touch':arrows?'keys':stick?.turn||gamepad?'pad':matchMedia?.('(pointer:coarse)').matches?'touch':'keys';
        const pressed=Math.max(key('KeyW','ArrowUp')?1:0,pedals.gas?pedals.press||1:0,stick?.gas||0);
        const held=Math.max(key('KeyS','ArrowDown')||reversing?1:0,pedals.reverse?pedals.press||1:0,stick?.back||0);
        const drive=input.update(dt,{turn:wish,gas:pressed,back:held,kind},c),turn=drive.steer;
        const forward=pressed>0,slow=held>0;
        const back=backKey.update(go&&slow,c.v,dt);
        if(forward||slow)leaving=false;   // передумал выходить — едем дальше
        if(leaving&&go&&Math.abs(c.v)<=.3)leave.click();
        if(go&&(forward||back||Math.abs(c.v)<.15))stopping=false;
        // Срыв в занос без отдельной кнопки: руль в сторону и коротко тронуть «назад» — как дёрнуть ручник.
        // Держит «назад» дольше — это обычное торможение, оно зад не срывает.
        if(go&&slow&&!back)tapped+=dt;
        else{if(tapped>0&&tapped<.3&&go&&!back&&Math.abs(wish)>.3&&c.v>4.5)yank=.45;tapped=0;}
        yank=go&&wish&&!slow?Math.max(0,yank-dt):0;
        const hand=braked||!!stick?.hand,soft=slow&&!backKey.active;
        // Тормозит настолько, насколько нажали «назад»; дверь, ручник и пауза — полный тормоз.
        const braking=!go||stopping||hand||yank>0||(forward&&back)?true:soft?drive.brake||.01:false;
        const gas=braking?0:forward?drive.gas:back?-Math.max(.2,drive.brake):0;
        const height=(x,z)=>{const a=carPoint(c,x,z);return ground(a.x,a.z);};
        const grade=(height(0,1.3)-height(0,-1.3))/2.6;
        let distance=0;
        if(physics&&!physics.active&&go&&Math.abs(c.v)<.3)physics.attach(c,r.wheels);
        else if(physics?.active&&physics.stale&&Math.abs(c.v)<.3)physics.attach(c,r.wheels);
        const real=physics?.active;
        if(real){
            // Машина стоит, пока житель садится/выходит, но физика идёт (подвеска, горка).
            distance=physics.step(dt,gas,turn,braking,go&&(hand||yank>0)&&!stopping&&!(slow&&!backKey.active));
            if((clock+=dt)>4&&distance){save();clock=0;}
        }else if(go){
            const steps=Math.ceil(dt/.016);
            for(let i=0;i<steps;i++)distance+=carStep(c,dt/steps,gas,turn,grade,free,!!braking);
            if((clock+=dt)>4&&distance){save();clock=0;}
        }else c.v=0;
        audioThrottle=go?(real?c.throttle:gas):0;
        const m=c.mesh;
        if(real){
            const q=physics.pose();
            m.position.set(q.x,q.y+.02,q.z);
            m.quaternion.set(q.q.x,q.q.y,q.q.z,q.q.w);
            for(const [i,w] of r.wheels.entries()){
                const s=q.wheels[i];
                // Сжатие следует за пятном контакта, на отбое колесо плавно опускается.
                const travel=c.tune?.lift>0?.26:c.tune?.lift<0?.14:.19;
                const dy=w.hub+Math.max(-travel,Math.min(travel,s.lift))-w.pivot.position.y;
                w.pivot.position.y+=dy*(1-Math.exp(-(dy>0?76:42)*dt));
                w.pivot.rotation.order='YXZ';
                w.pivot.rotation.y=w.front?-c.steer:0;
                // Скорость колеса считает физика: сорвалось — крутится быстрее машины, заблокировано — стоит.
                const loose=s.contact?earth.wheelSoftness?.(s.x,s.z)||0:0;
                const spin=s.driven&&gas&&s.contact?s.slipV/w.radius:0;
                w.pivot.rotation.x+=sign*s.omega*dt;
                mudFx(w,s,spin,loose,dt,m);
            }
            tracks(q,dt,gas,distance);
            // Выехал из грязи на асфальт — колёса тянут за собой грязный след, с шин летят комья.
            if(typeof createMudCarry==='function'&&q.wheels.some(w=>w.caked>.05)){
                mudCarry??=createMudCarry(T,rootOf(m),ground,{coarse:matchMedia?.('(pointer:coarse)').matches,light:()=>night?.()?.25:1,
                    hard:(x,z)=>!(earth.wheelSoftness?.(x,z)>0),clod:(x,z,yaw,side,speed,much)=>{spray??=tyreSpray(T,rootOf(m),ground);spray.emit(x,ground(x,z)+.1,z,yaw,side,speed,much);}});
                mudCarry.drive(c,q.wheels,c.rot+(carSpec(c).flip?Math.PI:0),c.tune?.race?.12:[.1,.125,.15][c.tune?.tyre||0],dt);
            }
            if((c.skid>.15||q.wheels.some(w=>w.film>.2||w.snowy>.2))&&!driftFx&&globalThis.createDriftFx)driftFx=createDriftFx(T,city.root.parent||city.root,ground,
                {coarse:matchMedia?.('(pointer:coarse)').matches,light:()=>night?.()?.25:1});
            driftFx?.drive(c,q.wheels,c.rot+(carSpec(c).flip?Math.PI:0),c.tune?.race?.12:[.09,.11,.13][c.tune?.tyre||0],dt);
            // Удар: камера вздрагивает, телефон коротко вибрирует, слышен стук.
            if(c.hit){
                shake=Math.max(shake,Math.min(1,(c.hit-1)/6));bang=c.hit;bangId++;
                try{navigator.vibrate?.(c.hit>4?70:30);}catch{}
                if(Array.isArray(c.hitTag))bumpTree?.(c.hitTag[0],c.hitTag[1],Math.min(.7,c.hit*.1));
                c.hitTag=null;   // у отбойника метка — слово, качать нечего
                c.hit=0;
            }
        }else{
            m.position.set(c.x,ground(c.x,c.z)+.025,c.z);
            const bank=(height(.8,0)-height(-.8,0))/1.6;
            const roll=c.steer*c.v*.008;
            m.rotation.set(-sign*Math.atan(grade),c.rot,sign*Math.atan(bank)+roll,'YXZ');
            for(const w of r.wheels){
                const {x,z}=w.pivot.position;
                const travel=height(sign*x,sign*z)-ground(c.x,c.z)-sign*(grade*z+bank*x)-roll*x;
                w.pivot.position.y+=(w.hub+Math.max(-.13,Math.min(.13,travel))-w.pivot.position.y)*(1-Math.exp(-18*dt));
                w.pivot.rotation.order='YXZ';
                w.pivot.rotation.y=w.front?-c.steer:0;
                w.pivot.rotation.x+=sign*distance/w.radius;
            }
        }
        garage()?.drive(c,dt,phase===1&&!exit);
        phase=Math.min(1,phase+dt/.92);
        r.door.rotation.y=-1.02*Math.sin(phase*Math.PI);
        const side=exit||carPoint(c,c.hw+.36,0);
        const t=exit?phase:1-phase;
        p.set(c.x+(side.x-c.x)*t,floor(c.x,c.z),c.z+(side.z-c.z)*t);
        resident.visible=t>.76;resident.rotation.y=c.rot+sign*Math.PI/2;
        // Стемнело — фары включаются сами (на телефоне клавиши L нет), рассвело — гаснут.
        if(!!night?.()!==dark){dark=!dark;lights=dark;}
        c.lightsOn=lights;c.blink=-Math.sign(wish);   // для других игроков (net-cars.js)
        // Круг света на дороге перед машиной рисует night-lamps.js.
        if(lights&&!exit){const q=carPoint(c,0,c.hd+5.5);globalThis.carHeadlight={x:q.x,y:ground(q.x,q.z)+3.2,z:q.z};}
        for(const {side,end,bulb} of r.lamps){
            const blink=wish*-side>.35&&time%.8<.4;
            bulb.visible=blink||lights||end<0&&c.brake;
            bulb.material.emissive.setHex(blink?0xff9900:end>0?(c.look?.headlight??0xfff6d2):c.brake?0xff1710:0x801008);
        }
        rumble(dt,c,gamepad);
        pad.hidden=dash.hidden=false;
        // Полоска в педали — насколько она нажата.
        for(const [b,n] of [[gasPedal,drive.gas],[backPedal,drive.brake]]){const s=n.toFixed(2);if(b.press!==s){b.press=s;b.el?.style.setProperty('--press',s);b.el?.classList.toggle('down',n>.45);}}
        rim.style.transform='rotate('+(c.steer/(c.steerMax||.52)*95)+'deg)';
        const revs=Math.min(1,(c.rpm||0)/(globalThis.engineSpecs?.[c.model]?.limit||6700)).toFixed(2);
        if(speed.revs!==revs){speed.revs=revs;speed.style.setProperty('--rpm',revs);}
        const label=time<until?info:(c.v<-.15?'R  ':'')+Math.round(Math.abs(c.v)*3.6)+' км/ч';
        if(speed.textContent!==label)speed.textContent=label;
        if(exit&&phase===1){
            physics?.detach();tyres?.save();
            m.visible=true;r.lamps.forEach(l=>l.bulb.visible=false);
            c.driven=false;delete c.c;delete c.s;wheelIn(c);
            car=null;pad.hidden=dash.hidden=true;document.body.classList.remove('in-car');
            resident.visible=true;reset();p.set(exit.x,floor(exit.x,exit.z),exit.z);
            exit=null;inside=false;
        }
    }
    let chase=null,baseFov=0;
    function wideView(extra){
        baseFov||=camera.fov;
        const fov=baseFov+extra;
        if(Math.abs(camera.fov-fov)>.05){camera.fov=fov;camera.updateProjectionMatrix();}
        if(!extra)baseFov=0;
    }
    function noseOf(c){
        const q=c.mesh.quaternion,s=carSpec(c).flip?-1:1;   // куда смотрит нос модели (+z, у suv −z)
        return {x:2*(q.x*q.z+q.w*q.y)*s,y:2*(q.y*q.z-q.w*q.x)*s,z:(1-2*(q.x*q.x+q.y*q.y))*s};
    }
    // Доля расстояния до камеры, свободная от больших домов (1 — всё свободно).
    // Столбы, заборы, отбойник и деревья не считаем: из-за них камера бы прыгала.
    function roomBehind(point,back){
        const end=point(0,-back),at=car.mesh.position,x0=Math.min(at.x,end.x)-1,x1=Math.max(at.x,end.x)+1,z0=Math.min(at.z,end.z)-1,z1=Math.max(at.z,end.z)+1;
        const big=(collision.gather?.(x0,z0,x1,z1)||[]).filter(s=>s.r===undefined&&!s.mesh&&!s.breakable&&Math.min(s.hw,s.hd)>1.2);
        if(!big.length)return 1;
        for(let d=2.4;d<=back;d+=.4){
            const q=point(0,-d);
            for(const s of big){
                const r=s.rot||0,dx=q.x-s.x,dz=q.z-s.z,k=Math.cos(r),n=Math.sin(r);
                if(Math.abs(dx*k-dz*n)<s.hw+.4&&Math.abs(dx*n+dz*k)<s.hd+.4)return Math.max(.42,(d-.4)/back);
            }
        }
        return 1;
    }
    function follow(){
        if(!car||!inside||phase<1)glassOn();
        if(!car){if(baseFov)wideView(0);return;}
        const show=garage()?.view(car,camera.fov);
        if(show){
            if(baseFov)wideView(0);
            car.mesh.visible=true;
            camera.position.set(show.eye.x,show.eye.y,show.eye.z);
            camera.lookAt(show.aim.x,show.aim.y,show.aim.z);
            return;
        }
        // Камера едет за машиной мягко: в повороте чуть отстаёт, кочки не трясут картинку,
        // на подъёме и спуске наклоняется вместе с дорогой — машина не прячется за педалями.
        const cab=inside&&phase===1,at=car.mesh.position,yaw=car.rot+(carSpec(car).flip?Math.PI:0);
        const step=chase?Math.max(0,Math.min(.15,time-chase.time)):0;
        const nose=noseOf(car),slope=Math.max(-.6,Math.min(.6,nose.y/Math.max(.3,Math.hypot(nose.x,nose.z))));
        if(!chase||chase.car!==car||Math.hypot(at.x-chase.x,at.z-chase.z)>4)chase={car,yaw,y:at.y,slope,rev:0,pull:1,look:0,speed:0,side:0};
        const ease=k=>1-Math.exp(-k*step);
        // В заносе камера смотрит туда, куда машина едет, а не куда повёрнут нос: видно, что идём боком, и видно дорогу.
        chase.side+=((car.sliding&&physics?.active?car.slideAngle||0:0)*.7-chase.side)*ease(5);
        // В повороте водитель смотрит туда, куда едет, а не в капот: взгляд уходит внутрь дуги.
        const bend=physics?.active&&car.v>3&&!car.sliding?-physics.body.angularVelocity.y:0;
        chase.look2=(chase.look2||0)+(Math.max(-.3,Math.min(.3,-bend*.3))-(chase.look2||0))*ease(4);
        // Разгон отодвигает машину от камеры, тормоз приближает — чувствуется вес.
        const pushing=step>0?(car.v-(chase.v??car.v))/Math.max(step,.008):0;chase.v=car.v;
        chase.g=(chase.g||0)+(Math.max(-1,Math.min(1,pushing/8))-(chase.g||0))*ease(3.5);
        const turn=wrapAngle(yaw+chase.side-chase.yaw);
        chase.time=time;chase.x=at.x;chase.z=at.z;
        chase.yaw=yaw+chase.side-Math.max(-.6,Math.min(.6,turn*(1-ease(6))));
        chase.y+=(at.y-chase.y)*ease(9);chase.slope+=(slope-chase.slope)*ease(4);
        chase.rev+=((car.v<-.8?1:0)-chase.rev)*ease(2.5);
        // В узком окне оставляем место по бокам автомобиля. На скорости
        // смотрим дальше по дороге, назад — выше и шире, чтобы видеть, куда сдаём.
        const portrait=Math.max(0,Math.min(1,(1-camera.aspect)*2));
        chase.speed+=(Math.min(1,Math.abs(car.v)/20)*(1-chase.rev)-chase.speed)*ease(3);
        const speed=chase.speed;
        // На скорости камера опускается к дороге, а обзор чуть шире — скорость чувствуется.
        wideView(speed*(cab?9:11));
        if(cab)return cabin(step);
        const facing=chase.yaw,point=(x,z)=>({x:at.x+x*Math.cos(facing)+z*Math.sin(facing),z:at.z-x*Math.sin(facing)+z*Math.cos(facing)});
        const back=6.8+portrait*1.5-speed*.9+chase.rev*1.6+chase.g*.55;
        // Большой дом между камерой и машиной: подъезжаем ближе и смотрим сверху.
        if((chase.look-=step)<=0){chase.look=.12;chase.room=roomBehind(point,back);}
        chase.pull+=((chase.room??1)-chase.pull)*ease(chase.room<chase.pull?9:2.5);
        const far=back*chase.pull,ahead=1.4+speed*3.6-chase.rev*2.2;
        // На узком экране (телефон стоя) взгляд внутрь поворота уводил свою машину за край кадра: оставляем ей место.
        const half=Math.atan(Math.tan(camera.fov*Math.PI/360)*camera.aspect),turnMax=Math.max(.03,half-Math.atan((car.hw+.35)/far));
        const eye=point(0,-far),side=Math.tan(Math.max(-turnMax,Math.min(turnMax,chase.look2)))*(ahead+far),aim=point(side,ahead);
        car.mesh.visible=true;
        const high=3.9+portrait*.65-speed*(1.15-portrait*.45)+chase.rev*1.3+(1-chase.pull)*2.2;
        camera.position.set(eye.x,Math.max(ground(eye.x,eye.z)+.9,chase.y+high-chase.slope*far*.8),eye.z);
        if(typeof raceLifeEye==='function')chase.shed=raceLifeEye(at,camera.position,at.y);
        if(shake>.01){
            const k=shake*.18;
            camera.position.x+=(Math.random()-.5)*k;camera.position.y+=(Math.random()-.5)*k;camera.position.z+=(Math.random()-.5)*k;
            shake*=Math.exp(-9*step);
        }
        camera.lookAt(aim.x,chase.y+.65+chase.slope*ahead*.8,aim.z);
    }
    // Вид водителя: из салона, а у машин без салона внутри (непрозрачные стёкла) — над капотом, как в гоночных играх.
    const eye3=new T.Vector3(),aim3=new T.Vector3(),up3=new T.Vector3();
    function cabin(step){
        const c=car,m=c.mesh,fit=globalThis.CarStyle?.fit?.[c.model],s=carSpec(c).flip?-1:1,rise=c.look?.rise||0,open=!fit||fit.shell;
        m.visible=true;m.updateMatrixWorld(true);
        const roof=salonRoof[c.model]||9;
        const [x,y,z]=open?[0,(fit?.bonnet[1]??1)+.42,(fit?.bonnet[0]??1.4)-.45]:
            [fit.seat[0],Math.min(carSpec(c).eye,roof-.17),fit.seat[2]];
        glassOff(c);
        eye3.set(x*s,y+rise,z*s);
        // Голова: в повороте смотрит внутрь дуги, при ударе и на кочках чуть кивает.
        const yaw=chase.look2*1.2,jolt=shake*.05*(Math.random()-.5);
        aim3.set((x+Math.sin(yaw)*10)*s,y+rise-(open?1.1:.9)-chase.g*.12+jolt,(z+Math.cos(yaw)*10)*s);
        m.localToWorld(eye3);m.localToWorld(aim3);
        // Крен кузова голова повторяет наполовину: видно, что машину валит, но горизонт не качается.
        up3.set(0,1,0).transformDirection(m.matrixWorld).lerp(camera.up,.5).normalize();
        camera.position.copy(eye3);
        camera.matrix.lookAt(eye3,aim3,up3);camera.quaternion.setFromRotationMatrix(camera.matrix);
        shake*=Math.exp(-9*step);
        if(open)return;
        (c.salon?.mesh===m?c.salon:c.salon=carSalon(T,c,fit)).drive(c,step);
    }
    // Стёкла затемняют всю дорогу, поэтому из салона их не рисуем.
    let glazed=null;
    function glassOff(c){
        if(glazed?.mesh===c.mesh)return;
        glassOn();glazed={mesh:c.mesh,panes:[]};
        c.mesh.traverse(o=>{if(o.isMesh&&o.visible&&/^(Windows|steklo|stecloTon|Glass)$/.test(o.material?.name)){o.visible=false;glazed.panes.push(o);}});
    }
    function glassOn(){for(const o of glazed?.panes||[])o.visible=true;glazed=null;}
    return {update,poseDriver,view:follow,get sound(){if(!car)return null;return {v:car.v,model:car.model,cab:inside,throttle:audioThrottle,brake:car.brake,hit:bang,hitId:bangId,drift:car.drift||0,mud:car.mud||0,slip:car.slip||0,
        rpm:physics?.active?car.rpm:undefined,gear:car.gear,load:car.load,skid:car.skid||0,soft:car.soft||0};},get active(){return !!car;},swap,interrupt,note,
        // Своя машина для сети (net.js → net-cars.js): пока сидим в ней.
        get net(){return car&&phase===1&&!exit&&typeof netCarState==='function'?netCarState(car,owned(car)):null;},
        get car(){return car;},   // машина, за рулём которой житель (автодром race-track.js)
        // Сесть в прокатную машину автодрома нужной модели (race-track.js). В своей машине остаёмся.
        // false — прокатная ещё не загрузилась или садиться сейчас нельзя.
        board(model){
            if(car&&(!car.rent||car.model===model))return true;
            const next=city.cars.find(c=>c.rent&&c.model===model);
            if(!next||exit||blocked())return false;
            if(car){
                physics?.detach();tyres?.save();
                park(car,car.lot);
                car.driven=false;delete car.c;delete car.s;car=null;
            }
            drive(next);
            return car===next;
        },
        // Поставить свою машину на место (старт заезда, место на старте живой гонки).
        // hold — возврат на дорогу посреди гонки: палец с педали не снимали, поэтому она продолжает работать.
        place(x,z,rot,hold=false){
            if(!car)return false;
            if(!hold)interrupt();
            physics?.detach();
            Object.assign(car,{x,z,rot,v:0,slip:0,steer:0,throttle:0});
            car.mesh?.position.set(x,ground(x,z)+.02,z);
            if(physics)physics.attach(car,car.rig.wheels);
            chase=null;leaving=false;
            return true;
        },
        // Ящик машины для обломков забора и игрушек (debris.js, toys.js), как tractor.box.
        get box(){
            if(!car)return null;
            // y на 0,4 м ниже: ящик (толкатель) у самой земли, чтобы мяч не проскакивал под бампером.
            return {x:car.x,z:car.z,y:car.mesh.position.y-.4,yaw:car.rot+(car.model==='suv'?Math.PI:0),len:car.hd*2,width:car.hw*2};
        },get physics(){return !!physics?.active;}};
}
// Высота потолка над водителем — по моделям с настоящим салоном.
const salonRoof={Hybrid:1.365,niva:1.49,zhiguli:1.35,muscle:1.31,coupe:1.205,supercar:1.09};
// Живой салон: руль модели крутится, стрелки на щитке показывают скорость и обороты.
// Руль вшит в сетку салона, поэтому один раз отделяем его куски: самое большое кольцо перед водителем и всё, что внутри него.
function carSalon(T,c,fit){
    const m=c.mesh,seat=fit.seat,rise=c.look?.rise||0,spin=new T.Group(),v=new T.Vector3(),inv=m.matrixWorld.clone().invert(),found=[];
    m.traverse(o=>{
        if(!o.isMesh||!o.geometry.index||/Paint|Glass|Rim|Tyre|Window|steklo|stecloTon/.test(o.material?.name))return;
        const P=o.geometry.attributes.position,I=o.geometry.index,n=P.count,local=inv.clone().multiply(o.matrixWorld),par=Int32Array.from({length:n},(_,i)=>i);
        const top=i=>{while(par[i]!==i)i=par[i]=par[par[i]];return i;},same=new Map(),at=new Float32Array(n*3);
        for(let i=0;i<n;i++){
            v.fromBufferAttribute(P,i).applyMatrix4(local);v.toArray(at,i*3);
            const k=Math.round(v.x*2e3)+','+Math.round(v.y*2e3)+','+Math.round(v.z*2e3);
            if(same.has(k))par[top(i)]=top(same.get(k));else same.set(k,i);
        }
        for(let i=0;i<I.count;i+=3){const a=top(I.getX(i));par[top(I.getX(i+1))]=a;par[top(I.getX(i+2))]=a;}
        const boxes=new Map();
        for(let i=0;i<n;i++){const r=top(i);let b=boxes.get(r);if(!b)boxes.set(r,b=new T.Box3());b.expandByPoint(v.fromArray(at,i*3));}
        found.push({o,I,top,boxes,local});
    });
    // Кольцо: по ширине 32–44 см, стоит прямо перед сиденьем.
    let ring=null;const size=new T.Vector3(),mid=new T.Vector3();
    for(const f of found)for(const b of f.boxes.values()){
        b.getSize(size);b.getCenter(mid);
        if(size.x>.31&&size.x<.45&&size.y>.24&&size.y<.42&&size.z<.3&&Math.abs(mid.x-seat[0])<.06&&mid.z>seat[2]+.1&&mid.z<seat[2]+.6&&(!ring||size.x>ring.w))
            ring={w:size.x,box:b.clone(),mid:mid.clone(),tilt:Math.atan2(size.z,size.y)};
    }
    if(ring){
        const hold=new T.Group(),zone=ring.box.clone().expandByScalar(.025);
        hold.position.copy(ring.mid);hold.rotation.x=ring.tilt;hold.add(spin);hold.updateMatrix();
        const back=hold.matrix.clone().invert();
        for(const {o,I,top,boxes,local} of found){
            const mine=new Set([...boxes].filter(([,b])=>zone.containsBox(b)).map(([k])=>k));
            if(!mine.size)continue;
            const wheel=[],rest=[];
            for(let i=0;i<I.count;i+=3)(mine.has(top(I.getX(i)))?wheel:rest).push(I.getX(i),I.getX(i+1),I.getX(i+2));
            if(!wheel.length)continue;
            // Вершины общие, отдельными становятся только списки треугольников.
            const cut=list=>{const g=new T.BufferGeometry();for(const [k,a] of Object.entries(o.geometry.attributes))g.setAttribute(k,a);g.setIndex(list);g.boundingSphere=o.geometry.boundingSphere;g.boundingBox=o.geometry.boundingBox;return g;};
            const part=new T.Mesh(cut(wheel),o.material);
            o.geometry=cut(rest);part.matrixAutoUpdate=false;part.matrix.multiplyMatrices(back,local);spin.add(part);
        }
        m.add(hold);
    }
    // Щиток приборов: живые стрелки поверх нарисованных.
    let dial=null,clock=0;
    const screen=found.filter(f=>f.o.material.name==='Screens').flatMap(f=>[...f.boxes.values()]).find(b=>Math.abs((b.min.x+b.max.x)/2-seat[0])<.05);
    if(screen){
        const canvas=document.createElement('canvas');canvas.width=384;canvas.height=136;
        const map=new T.CanvasTexture(canvas),mesh=new T.Mesh(new T.PlaneGeometry(screen.max.x-screen.min.x,screen.max.y-screen.min.y),new T.MeshBasicMaterial({map,toneMapped:false}));
        if('colorSpace' in map)map.colorSpace=T.SRGBColorSpace;
        screen.getCenter(mesh.position);mesh.position.z=screen.min.z-.003;mesh.rotation.y=Math.PI;m.add(mesh);
        dial={g:canvas.getContext('2d'),map,mesh};
    }
    function paint(c){
        const g=dial.g;g.fillStyle='#05080a';g.fillRect(0,0,384,136);
        const limit=globalThis.engineSpecs?.[c.model]?.limit||6700;
        for(const [x,part,red] of [[78,Math.abs(c.v)*3.6/160,2],[306,(c.rpm||0)/(limit*1.08),.86]]){
            const a=k=>Math.PI*(.78+1.44*Math.min(1,k));
            g.lineWidth=9;g.strokeStyle='#39464d';g.beginPath();g.arc(x,74,54,a(0),a(1));g.stroke();
            if(red<1){g.strokeStyle='#e53a2c';g.beginPath();g.arc(x,74,54,a(red),a(1));g.stroke();}
            g.strokeStyle=part>red?'#ff5a48':'#f4f7f2';g.beginPath();g.arc(x,74,54,a(0),a(Math.max(.01,part)));g.stroke();
            g.strokeStyle='#ff9a2b';g.lineWidth=5;g.beginPath();g.moveTo(x,74);g.lineTo(x+44*Math.cos(a(part)),74+44*Math.sin(a(part)));g.stroke();
        }
        g.fillStyle='#fff';g.textAlign='center';g.font='bold 46px system-ui';g.fillText(Math.round(Math.abs(c.v)*3.6),192,84);
        g.fillStyle='#ffc83a';g.font='bold 26px system-ui';g.fillText(c.gear<0?'R':c.gear||1,192,122);
        dial.map.needsUpdate=true;
    }
    let shown=0;
    return {mesh:m,ring,drive(c,dt){
        shown+=(c.steer*5-shown)*(1-Math.exp(-20*dt));spin.rotation.z=shown;
        if(dial&&(clock-=dt)<=0){clock=.07;paint(c);}
    }};
}
