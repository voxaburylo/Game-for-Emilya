'use strict';

// Чужие машины по сети (этап 4 гоночного трека, 19.12.2026).
// Пока игрок едет, к его сообщению pos (net.js, ~8 раз в секунду) добавляется короткий
// массив car: модель, место и наклон кузова, руль, скорость, фары. Раз в 3 секунды — тюнинг
// (цвет, диски, шины, спойлер, обвес, неон, износ) — те же поля, что в гараже (garage.js).
// У других игроков машина рисуется той же моделью и тем же «гардеробом» garage.dress,
// но без физики: она проезжает насквозь и никого не толкает. Плавность — готовая библиотека
// @geckos.io/snapshot-interpolation (BSD-3, vendor/snapshot-interpolation.min.js):
// у каждого гостя свой буфер снимков с его собственными часами.
// Номер модели в сообщении — место в этом списке, поэтому порядок менять нельзя. Места 4 и 5 были у двух
// пикапов, убранных из игры 22.12.2026: старая версия игры у друга ещё может прислать такой номер —
// тогда рисуем замену из оставшихся моделей (как на площадке, street-cars.js offroadSpecs).
const netCarModels=['hatchback','Hybrid','suv','niva','niva','suv','zhiguli','muscle','coupe','supercar'];   // новые — только в конец
// Полуширина и полудлина кузова — как у машин города (city.js) и площадки внедорожников (street-cars.js).
const netCarSize={hatchback:[1.025,1.915],Hybrid:[.972,2.23],suv:[1.12,2.16],niva:[.86,1.86],
    zhiguli:[.82,2.07],muscle:[.98,2.43],coupe:[1,2.17],supercar:[1,2.22]};
// Поля тюнинга и их допустимые значения. Всё, что не подходит, отбрасывается.
const netTuneInts={tyre:[0,2],brake:[0,2],lift:[-1,1],engine:[0,3],drive:[0,2],race:[0,2],light:[0,2],num:[0,99],
    spoke:[1,6],airfoil:[1,4],nose:[1,2],valance:[1,2],hood:[1,1],pipes:[1,2],tint:[1,2],lens:[1,4],mats:[1,3],covers:[1,3],finish:[1,2],second:[1,4],decal:[1,5]};   // race/light/num — гоночный гараж (race-garage.js)
const netTuneFlags=['wing','bull','rack','snork','winch','beacon','lamps','ballast','rear','sliders','flares'];
const netTuneColors=['paint','rim','neon'];

function packNetCar(s){
    if(!s||!netCarModels.includes(s.model))return;
    const q=s.q||{x:0,y:0,z:0,w:1};
    const r=v=>Math.round(v*100),k=v=>Math.round(Math.max(-1,Math.min(1,v))*1000);
    const flags=(s.brake?1:0)|(s.lights?2:0)|(s.blink<0?4:0)|(s.blink>0?8:0)|(s.reverse?16:0);
    // [модель, x, y, z (см), кватернион ×1000, руль (мрад), скорость (см/с), флаги]
    return [netCarModels.indexOf(s.model),r(s.x),r(s.y),r(s.z),k(q.x),k(q.y),k(q.z),k(q.w),
        Math.round(Math.max(-1.2,Math.min(1.2,s.steer||0))*1000),Math.round(Math.max(-60,Math.min(60,s.v||0))*100),flags];
}
function unpackNetCar(v){
    if(!Array.isArray(v)||v.length!==11||!v.every(Number.isInteger))return null;
    const [m,x,y,z,qx,qy,qz,qw,steer,speed,flags]=v;
    if(m<0||m>=netCarModels.length||Math.abs(x)>200000||Math.abs(z)>200000||Math.abs(y)>20000)return null;
    if([qx,qy,qz,qw].some(a=>Math.abs(a)>1000)||Math.abs(steer)>1200||Math.abs(speed)>6000||flags<0||flags>31)return null;
    const n=Math.hypot(qx,qy,qz,qw)||1;
    return {model:netCarModels[m],x:x/100,y:y/100,z:z/100,q:{x:qx/n,y:qy/n,z:qz/n,w:qw/n},steer:steer/1000,v:speed/100,
        brake:!!(flags&1),lights:!!(flags&2),blink:flags&4?-1:flags&8?1:0,reverse:!!(flags&16)};
}
function cleanNetTune(t){
    if(!t||typeof t!=='object')return null;
    const out={};
    for(const [key,[lo,hi]] of Object.entries(netTuneInts))
        if(Number.isInteger(t[key])&&t[key]>=lo&&t[key]<=hi&&t[key])out[key]=t[key];
    for(const key of netTuneFlags)if(t[key]===true||t[key]===1)out[key]=true;
    for(const key of netTuneColors)if(Number.isInteger(t[key])&&t[key]>=0&&t[key]<=0xffffff)out[key]=t[key];
    if(Number.isFinite(t.hp))out.hp=Math.max(0,Math.min(100,Math.round(t.hp)));
    return out;
}

function createNetCars(T,scene,{load,dress,ground,tyres,now=()=>Date.now(),allow=()=>true}={}){
    const Snap=globalThis.Snap?.SnapshotInterpolation;
    // Колея (tyre-tracks.js, те же следы, что у своей машины и трактора): чужие колёса продавливают
    // землю у меня на экране. tyres — объект или функция, которая его возвращает (появляется позже).
    const trail=()=>typeof tyres==='function'?tyres():tyres;
    let rutClock=0,rutDirty=false,pos=null;
    const assets=new Map(),cars=new Map();
    load??=model=>{
        if(!assets.has(model))assets.set(model,new Promise((ok,fail)=>{
            if(!T.GLTFLoader)return fail(new Error('нет GLTFLoader'));
            const got=a=>{
                const scene=a.scene.clone(true);
                scene.traverse(o=>{if(o.isMesh){o.castShadow=!o.material.transparent;o.receiveShadow=true;}});
                ok(scene);
            },miss=e=>{assets.delete(model);fail(e);};
            const url='city/cars/'+model+'.glb';
            if(T.GLTFLoader.shared)T.GLTFLoader.shared(url).then(got,miss);
            else new T.GLTFLoader().load(url,got,undefined,miss);
        }));
        return assets.get(model).then(src=>src.clone());
    };
    dress??=c=>globalThis.carGarage?.dress(c);
    function drop(pid){
        const c=cars.get(pid);if(!c)return;
        cars.delete(pid);undress(c);
    }
    function undress(c){
        if(c.mesh)scene.remove(c.mesh);
        // Only these buffers are unique to the remote car. The city GLB,
        // sticker maps and workshop materials are shared by other cars.
        globalThis.CarStyle?.release(c.look);
        for(let i=0;i<(c.rig?.wheels?.length||0);i++)trail()?.lift(c.key+i);
        c.mesh=c.rig=c.look=null;c.loading=false;
    }
    // В толпе машины видны только у ближних (net-crowd.js), остальные едут без модели: точкой на карте.
    function fill(pid,c){
        c.loading=true;
        load(c.model).then(mesh=>{
            if(cars.get(pid)!==c||!c.loading||c.mesh)return;
            c.loading=false;c.mesh=mesh;scene.add(mesh);
            if(typeof carRig==='function')c.rig=carRig(T,c);
            for(const w of c.rig?.wheels||[])w.pivot.rotation.order='YXZ';
            c.dressed=false;place(c,c.shown||c.last);
        }).catch(e=>{c.loading=false;console.warn('net car',c.model,e);c.failed=true;});
    }
    // Одно сообщение от игрока pid: car — массив из pos, tune — тюнинг (иногда), time — его часы.
    function receive(pid,raw,tune,time){
        const s=unpackNetCar(raw);
        if(!s){drop(pid);return null;}
        let c=cars.get(pid);
        if(c&&c.model!==s.model){drop(pid);c=null;}
        if(!c){
            const [hw,hd]=netCarSize[s.model];
            c={key:'net:'+pid,model:s.model,hw,hd,x:s.x,z:s.z,rot:0,steer:0,v:0,remote:true,netTune:{},
                si:Snap?new Snap(8,{autoCorrectTimeOffset:false}):null,last:null,mesh:null};
            cars.set(pid,c);
            if(allow(pid))fill(pid,c);
        }
        const clean=cleanNetTune(tune);
        const key=clean&&JSON.stringify(clean);
        if(clean&&key!==c.tuneKey){c.tuneKey=key;c.netTune=clean;c.dressed=false;}
        const t=Number.isFinite(time)?time:now();
        // Библиотека при задержке пакета больше 50 мс сразу переводит часы, и машина прыгает
        // вперёд-назад. Ведём часы сами: первые пакеты быстро, дальше понемногу.
        if(c.si){
            const lag=now()-t;
            c.packets=(c.packets||0)+1;
            if(!Number.isFinite(c.lag)||Math.abs(lag-c.lag)>1500){c.lag=lag;c.packets=1;}
            else c.lag+=(lag-c.lag)*Math.max(.04,1/c.packets);
            c.si._timeOffset=c.lag;
        }
        // Обычно машина шлёт место 8 раз в секунду, в полной копии города — раз в 0,5–1 с.
        const gap=c.newest?(t-c.newest.t)/1000:0;
        if(gap>.02&&gap<3&&Math.hypot(s.x-c.newest.x,s.z-c.newest.z)>.1)c.gap=c.gap?c.gap+.3*(gap-c.gap):Math.min(gap,.125);
        if(!c.newest||t>c.newest.t||c.newest.t-t>1500)c.newest={...s,t};
        c.si?.snapshot.add({id:String(t),time:t,state:[{id:'car',x:s.x,y:s.y,z:s.z,q:s.q,steer:s.steer,v:s.v}]});
        c.flags=s;c.last??=s;if(!c.si)c.last=s;
        return c;
    }
    // Показ отстаёт на 0,375 с: этого хватает частым сообщениям. Для редких запас должен быть больше
    // промежутка между ними, иначе машина едет рывками. Меняем запас понемногу, чтобы она не дёрнулась.
    function rhythm(c,dt){
        const buffer=c.si.interpolationBuffer,want=c.gap>.3?Math.min(2600,c.gap*1400):375,have=buffer.get();
        if(want!==have)buffer.set(have+Math.max(-250*dt,Math.min(250*dt,want-have)));
    }
    function place(c,s){
        if(!c.mesh||!s)return;
        c.mesh.position.set(s.x,s.y,s.z);
        c.mesh.quaternion.set(s.q.x,s.q.y,s.q.z,s.q.w);
        c.x=s.x;c.z=s.z;
        c.rot=new T.Euler().setFromQuaternion(c.mesh.quaternion,'YXZ').y-(globalThis.carSpec?.(c)?.flip?Math.PI:0);
    }
    // Убирает изломы на стыках снимков. Перенос на старт (больше 6 м) показываем сразу.
    function soften(c,s,dt){
        const a=c.shown,k=1-Math.exp(-dt*14);
        if(!a||Math.hypot(s.x-a.x,s.y-a.y,s.z-a.z)>6)return c.shown={...s,q:{...s.q}};
        for(const key of ['x','y','z'])a[key]+=(s[key]-a[key])*k;
        const sign=a.q.x*s.q.x+a.q.y*s.q.y+a.q.z*s.q.z+a.q.w*s.q.w<0?-1:1;
        for(const key of ['x','y','z','w'])a.q[key]+=(s.q[key]*sign-a.q[key])*k;
        const n=Math.hypot(a.q.x,a.q.y,a.q.z,a.q.w)||1;
        for(const key of ['x','y','z','w'])a.q[key]/=n;
        return a;
    }
    function update(dt){
        for(const [pid,c] of cars){
            const seen=allow(pid);
            if(!seen&&(c.mesh||c.loading))undress(c);
            else if(seen&&!c.mesh&&!c.loading&&!c.failed)fill(pid,c);
            if(c.si){
                rhythm(c,dt);
                const out=c.si.calcInterpolation('x y z steer v q(quat)');
                const e=out?.state?.[0];
                if(e)c.last={...c.flags,...e};
                else if(c.newest){
                    // Пакет опаздывает: до 0,35 с катимся дальше с той же скоростью, а не замираем.
                    const s=c.newest,late=now()-c.lag-c.si.interpolationBuffer.get()-s.t;
                    if(late>=0){
                        const go=s.v*Math.min(late,350)/1000,flip=globalThis.carSpec?.(c)?.flip?-1:1,{x,y,z,w}=s.q;
                        c.last={...c.flags,...s,x:s.x+2*(x*z+w*y)*go*flip,y:s.y+2*(y*z-w*x)*go*flip,z:s.z+(1-2*(x*x+y*y))*go*flip};
                    }
                }
            }
            const s=c.last;
            if(!c.mesh||!s)continue;
            if(!c.dressed){c.dressed=true;try{dress(c);}catch(e){console.warn('net car tune',e);}}
            place(c,soften(c,s,dt));
            c.steer=s.steer;c.v=s.v;
            const sign=globalThis.carSpec?.(c)?.flip?-1:1;
            for(const w of c.rig?.wheels||[]){
                w.pivot.rotation.y=w.front?-s.steer:0;
                w.pivot.rotation.x+=sign*s.v*dt/(w.radius||.33);
            }
            for(const {side,end,bulb} of c.rig?.lamps||[]){
                const blink=s.blink&&s.blink===side&&(performance.now()/1000)%.8<.4;
                bulb.visible=blink||s.lights||end<0&&s.brake;
                bulb.material.emissive.setHex(blink?0xff9900:end>0?(c.look?.headlight??0xfff6d2):s.brake?0xff1710:0x801008);
            }
            globalThis.VehicleFinish?.distance(c.mesh,globalThis.walkResident?.position);
            ruts(c,s);
        }
        rutClock+=dt;
        if(rutDirty&&rutClock>.4){rutClock=0;rutDirty=false;trail()?.commit();}
    }
    function ruts(c,s){
        const t=trail();if(!t||!c.rig?.wheels)return;
        pos??=new T.Vector3();
        const spec=globalThis.carSpec?.(c)||{},yaw=c.rot+(spec.flip?Math.PI:0),load=spec.load||.55;
        c.mesh.updateMatrixWorld(true);
        for(const [i,w] of c.rig.wheels.entries()){
            w.pivot.getWorldPosition(pos);
            // Колесо в воздухе (прыжок на трамплине) следа не оставляет.
            if(ground&&pos.y-(w.radius||.33)>ground(pos.x,pos.z)+.25){t.lift(c.key+i);continue;}
            t.wheel(c.key+i,pos.x,pos.z,yaw-(w.front?s.steer:0),.1,load,s.v<0?-1:1,w.pivot.position.x>0?1:-1,s.v);
            rutDirty=true;
        }
    }
    // Машина игрока pid для столкновений в гонке: как её сейчас видно на экране.
    function solid(pid){
        const c=cars.get(pid);
        if(!c?.mesh||!c.shown||c.mesh.visible===false)return null;
        const yaw=c.rot+(globalThis.carSpec?.(c)?.flip?Math.PI:0),v=c.v||0;
        return {key:'net:'+pid,x:c.x,y:c.mesh.position.y,z:c.z,yaw,vx:Math.sin(yaw)*v,vz:Math.cos(yaw)*v,hw:c.hw,hd:c.hd,
            mass:globalThis.carSpec?.(c)?.mass};
    }
    return {receive,update,drop,solid,get cars(){return cars;},car:pid=>cars.get(pid)};
}
// Своя машина → то, что уходит в сеть (вызывает net.js через street-cars.js).
function netCarState(c,record){
    if(!c?.mesh)return null;
    const p=c.mesh.position,q=c.mesh.quaternion;
    return {model:c.model,x:p.x,y:p.y,z:p.z,q:{x:q.x,y:q.y,z:q.z,w:q.w},steer:c.steer,v:c.v,brake:!!c.brake,
        lights:!!c.lightsOn,blink:c.blink||0,reverse:c.v<-.05,tune:cleanNetTune(globalThis.carGarage?.savedLook?.(c)??record)};
}
globalThis.createNetCars=createNetCars;
globalThis.packNetCar=packNetCar;
globalThis.unpackNetCar=unpackNetCar;
globalThis.cleanNetTune=cleanNetTune;
globalThis.netCarState=netCarState;
