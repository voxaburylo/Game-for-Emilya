'use strict';

// Много игроков на одном экране (22.12.2026). Чужой игрок — такой же полный житель, как герой:
// своё лицо, одежда, скелет, тень. Пока людей немного, всё как раньше. Когда их больше, чем
// тянет телефон, этот файл решает:
//  - кто рядом и у кого есть тело: ближние, друзья и собеседник первыми, дальние — только точка на карте;
//  - кто полный, а кто лёгкий (готовые дальние сетки resident-lod.js, круглая тень вместо солнечной);
//  - кого собирать следующим: немногими за раз и по шагам, чтобы толпа не замораживала игру;
//  - что освободить, когда игрок ушёл (actor.dispose в actors.js).
// Здесь же плавность чужих людей при редких сообщениях (раз в 0,5–1 с) и плашки ников.
function createNetCrowd(T,{scene,load,viewer,friend=()=>false,hidden=()=>false,shade=null,mobile=false,now=()=>performance.now(),limits}={}){
    // full — сколько полных жителей, bodies — сколько всего с телом, reach — дальше без тела (м),
    // cars — чужих машин. Пока игроков не больше full, пределы не действуют.
    const max={...(mobile?{full:12,bodies:20,reach:45,cars:6}:{full:16,bodies:32,reach:70,cars:12}),...limits};
    const CLOSE=5;               // вплотную житель полный при любой толпе
    const people=new Map();      // pid → o (та же запись, что в net.js)
    const jobs=new Set();        // кого сейчас собираем: {at, built}; built — осталось дождаться видеокарты
    let check=0,busy=false,carsAllowed=null;

    // ---------- плашки ников ----------
    // 21.12 (T8): ник крупнее и с тёмной обводкой (виден на светлой траве); у друга — зелёная плашка с 💚.
    // Картинка ника одна, сколько бы раз игрок ни уходил и ни возвращался; ненужные старые забываем.
    const names=new Map(),SPARE=24;
    function picture(text,friend){
        const key=(friend?'+':'-')+text;
        let p=names.get(key);
        if(p){names.delete(key);names.set(key,p);p.users++;return p;}   // свежие в конце списка
        const c=document.createElement('canvas');c.width=256;c.height=64;const g=c.getContext('2d');
        if(friend)text='💚 '+text;
        g.font='700 30px system-ui';const w=Math.min(250,g.measureText(text).width+28);
        g.fillStyle=friend?'rgba(47,143,78,.95)':'rgba(251,250,245,.95)';g.beginPath();g.roundRect((256-w)/2,10,w,44,22);g.fill();
        if(g.stroke){g.lineWidth=3;g.strokeStyle=friend?'#1c5a31':'rgba(25,62,51,.55)';g.stroke();}
        g.fillStyle=friend?'#fff':'#193e33';g.textAlign='center';g.textBaseline='middle';g.fillText(text,128,32,w-20);
        p={users:1,material:new T.SpriteMaterial({map:new T.CanvasTexture(c),depthTest:false,transparent:true})};
        names.set(key,p);
        let spare=0;for(const q of names.values())if(!q.users)spare++;
        for(const [k,q] of names){
            if(spare<=SPARE)break;
            if(!q.users){q.material.map.dispose();q.material.dispose();names.delete(k);spare--;}
        }
        return p;
    }
    function releaseTag(o){
        if(!o.tag)return;
        scene.remove(o.tag);o.tag.picture.users--;o.tag=null;
    }
    // Ставит плашку жителю с телом; без смены ника и дружбы ничего не делает.
    function tag(o){
        const mine=friend(o.uid);
        if(!o.actor&&!(o.inCar&&o.carShown)){releaseTag(o);return;}
        if(o.tag&&o.tag.text===o.name&&o.tag.friendTag===mine)return;
        releaseTag(o);
        const p=picture(o.name,mine),s=new T.Sprite(p.material);
        s.scale.set(1.5,.375,1);s.renderOrder=10;
        Object.assign(s,{picture:p,text:o.name,friendTag:mine});
        o.tag=s;scene.add(s);
    }

    // ---------- тело: собрать, облегчить, освободить ----------
    function strip(o){
        o.unshade?.();o.unshade=null;
        o.rider?.dispose();o.rider=null;o.pose=null;o.rideTime=0;
        if(o.skating){o.skating=false;globalThis.SeasonPark?.barefoot(o.actor);}
        o.wear?.('');o.wear=null;
        const actor=o.actor;
        o.actor=o.gait=o.winded=null;o.stepping=false;o.bend=0;o.light=false;o.casters=null;o.wait=o.path=0;
        if(actor){scene.remove(actor.body);actor.dispose?.();}
    }
    function retire(o){strip(o);releaseTag(o);o.lookKey=null;}
    function lighten(o,light){
        if(!o.actor||!!o.light===light)return;
        o.light=light;
        const body=o.actor.body,anchor=o.actor.joints?.hips;
        if(anchor){
            // У моделей без готового списка (Аделина) дальней сетки ещё нет.
            if(light&&!anchor.userData.lodView&&typeof ResidentLOD!=='undefined')ResidentLOD.attach(body,anchor,o.actor.height,null);
            anchor.userData.lodLight=light;
        }
        if(light){
            o.casters=[];body.traverse(m=>{if(m.isMesh&&m.castShadow){m.castShadow=false;o.casters.push(m);}});
            o.unshade=shade?.(body)||null;
        }else{
            for(const m of o.casters||[])m.castShadow=true;
            o.casters=null;o.unshade?.();o.unshade=null;
        }
    }
    function build(o){
        const {model,look,key}=o.want;
        const job={at:now(),built:false};
        jobs.add(job);o.lookKey=key;
        load(model,look,()=>{job.built=true;pump();}).then(actor=>{
            jobs.delete(job);
            if(people.get(o.pid)!==o||!o.body||o.want.key!==key){scene.remove(actor.body);actor.dispose?.();return;}
            // Измерить ноги в исходной стойке, до первого кадра плавания или работы.
            const gait=typeof createResidentGait==='function'?createResidentGait(actor,{support:api.floor,falling:false}):null;
            strip(o);
            o.lookKey=key;
            o.wear=typeof careerUniform==='function'?careerUniform(T,actor):null;
            o.actor=actor;o.gait=gait;tag(o);
            lighten(o,!o.full);
        }).catch(e=>{jobs.delete(job);o.lookKey=null;o.retry=now()+15000;console.warn('net resident',e);}).then(pump);
    }
    // Собираем двоих-троих за раз, а не всю толпу сразу: пока один ждёт файл, другой одевается. Сама работа
    // идёт шагами по 8 мс (personBreathe в person.js), поэтому игра не замирает.
    const BUILD=3,WAIT=6;
    const missing=o=>!!(o.body&&o.want&&o.lookKey!==o.want.key);
    function pump(){
        const t=now();
        let building=0,waiting=0;
        for(const j of jobs)if(t-j.at<25000){waiting++;if(!j.built)building++;}   // зависшая загрузка не держит остальных
        if(building>=BUILD||waiting>=WAIT)return;
        let best=null;
        for(const o of people.values())if(missing(o)&&!(o.retry>t)&&(!o.guess||people.size<3||t-o.guess>3500)&&(!best||o.rank<best.rank))best=o;
        if(best){build(best);pump();}
    }

    // ---------- кто важнее ----------
    const TALK=60000;
    function score(o,p){
        if(hidden(o.pid))return Infinity;
        let d=Math.hypot(o.x-p.x,o.z-p.z);
        o.far=d;
        // Запас против мигания: чтобы вытеснить того, кто уже на экране, надо быть заметно ближе.
        if(o.actor)d*=o.light?.8:.7;
        if(friend(o.uid)||o.met>now()-TALK)d=Math.min(d*.2,CLOSE);
        else if(o.inCar)d+=max.reach;   // водителя не видно, ему тело нужно в последнюю очередь
        return d;
    }
    function arrange(){
        const p=viewer();if(!p)return;
        const list=[...people.values()];
        for(const o of list)o.rank=score(o,p);
        list.sort((a,b)=>a.rank-b.rank);
        busy=list.length>max.full;
        list.forEach((o,i)=>{
            const near=o.far*(o.actor?.88:1)<max.reach||o.rank<=CLOSE;
            const body=o.rank<Infinity&&(!busy||i<max.bodies&&near);
            o.full=!busy||i<max.full||o.far<CLOSE*(o.full?1.3:1);
            if(o.body&&!body)strip(o),o.lookKey=null;
            o.body=body;
            lighten(o,!o.full);
        });
        carsAllowed=null;
        const driving=list.filter(o=>o.inCar);
        if(driving.length>max.cars){
            const at=o=>o.race>now()-3000||friend(o.uid)?-1:o.far*(o.carShown?.8:1);
            carsAllowed=new Set(driving.sort((a,b)=>at(a)-at(b)).slice(0,max.cars).map(o=>o.pid));
        }
        for(const o of driving)o.carShown=!carsAllowed||carsAllowed.has(o.pid);
        for(const o of list){
            tag(o);
            // Плашки дальних в толпе сливаются в кашу; друга видно всегда.
            if(o.tag)o.tag.visible=!hidden(o.pid)&&(!busy||o.far<28||o.tag.friendTag);
        }
        pump();
    }

    // ---------- движение между сообщениями ----------
    // Обычно сообщения идут 8 раз в секунду. В полной копии города сеть может слать их раз в 0,5–1 с:
    // тогда отрезок между двумя местами проходим за всё это время, а не рывком за 0,13 с.
    const going=anim=>!['idle','winded'].includes(anim);
    function arrive(o,msg,interval,trip){
        const moving=going(o.anim)||!!o.trip;       // чем игрок был занят до этого сообщения
        // msg.p — отправитель сам говорит, через сколько мс придёт следующая позиция (net-live.js).
        const told=Number.isFinite(msg.p)&&msg.p>250&&msg.p<=7000?msg.p/1000:0,longest=Math.max(1.8,told*1.4);
        if(told){o.slow=true;o.period=told;o.rare=2;o.quick=0;}
        else if(interval<=.3)o.rare=0;
        else if(moving&&interval<1.8)o.rare=(o.rare||0)+1;
        // Одно позднее сообщение — просто задержка сети, два подряд — новый ритм.
        if(!told)if(o.rare>=2){
            if(!o.slow){o.slow=true;o.period=interval;}
            else o.period+=.35*(interval-o.period);
            o.quick=0;
        }else if(interval<=.3&&o.slow&&++o.quick>=3)o.slow=false;
        if(!o.slow){
            // После паузы не тянем первый шаг.
            if(!o.period||interval>.3||o.period>.3)o.period=.13;
            else o.period+=.2*(interval-o.period);
        }
        const speed=trip?14:8;
        // При переносе по карте не проигрываем бег через весь район. За секунду бега человек
        // честно проходит больше трёх метров: это не перенос.
        const jump=Math.hypot(msg.x-o.tx,msg.z-o.tz)>Math.max(3,moving?speed*1.3*Math.min(interval,longest):0);
        // Небольшой запас на разброс времени, у редких сообщений разброс больше.
        o.remaining=Math.max(.12,o.period+(told?.08:o.slow?.05+.12*o.period:.024),Math.hypot(msg.x-(jump?msg.x:o.x),msg.z-(jump?msg.z:o.z))/speed);
        return jump;
    }
    // Какая доля оставшегося отрезка проходится за этот кадр.
    function share(o,dt){
        if(!(o.grounded||o.trip||o.slow))return 1-Math.exp(-dt*10);
        const k=o.remaining>0?Math.min(1,dt/o.remaining):1;
        o.remaining=Math.max(0,o.remaining-dt);
        return k;
    }
    // При редких сообщениях игрок ещё идёт по отрезку, когда уже пришло «стою» (и наоборот):
    // ноги слушаются видимой скорости, а не последнего слова.
    function clip(o,speed){
        if(!o.slow||!(o.grounded||o.trip)||!['idle','walk','run','sprint'].includes(o.anim))return o.anim;
        if(speed<.15)return 'idle';
        return going(o.anim)?o.anim:speed>2.4?'run':'walk';
    }

    // ---------- как часто двигать суставы ----------
    // Как у горожан (town-actors.js): за кадром 4 раза в секунду (видна только тень),
    // в толпе ещё и реже дальние. Возвращает накопленное время или 0 — в этом кадре позу не трогаем.
    function beat(o,dt){
        o.wait=(o.wait||0)+dt;
        const view=o.actor.joints?.hips?.userData.lodView;
        const every=view?.hidden?.25:!busy||o.far<=12?0:o.far>22?.1:.05;
        if(o.wait<every)return 0;
        const t=o.wait;o.wait=0;return t;
    }

    const api={
        floor:()=>0,
        add(pid,o){o.pid=pid;o.rank=Infinity;o.far=Infinity;people.set(pid,o);check=0;},
        // Внешность из сообщения. Она приходит время от времени; та же самая ничего не меняет.
        // known — внешность действительно была в сообщении. Если ещё нет, она придёт в ближайшие 3 с:
        // в толпе ждём её, чтобы не собирать каждого дважды (сначала чужое лицо, потом своё).
        dress(o,model,look,known=true){
            o.guess=known?0:now();
            const key=look&&look.base===model?JSON.stringify(look):'plain:'+model;
            if(o.want?.key===key)return;
            o.want={model,look:key.startsWith('plain:')?null:look,key};o.retry=0;
            // Пока людей мало, житель собирается сразу, не дожидаясь очередного разбора мест.
            if(people.size<=max.full){o.body=o.full=true;const p=viewer();if(p)o.rank=score(o,p);pump();}
        },
        remove(o){people.delete(o.pid);retire(o);o.want=null;},
        meet(o){if(o)o.met=now();},
        racing(o){if(o)o.race=now();},
        car:pid=>!carsAllowed||carsAllowed.has(pid),
        // Где ноги согласуются с землёй и скоростью; дальше играют готовые клипы.
        near:(o,p)=>(p.x-o.x)**2+(p.z-o.z)**2<(o.light?7:busy?12:26)**2,
        update(dt){if((check-=dt)<=0){check=.3;arrange();}},
        tag,releaseTag,arrive,share,clip,beat,
        get busy(){return busy;},limits:max,
        stats(){
            const s={people:people.size,bodies:0,full:0,light:0,waiting:0,loading:jobs.size>0,names:names.size};
            for(const o of people.values()){
                if(o.actor){s.bodies++;o.light?s.light++:s.full++;}
                if(missing(o))s.waiting++;
            }
            return s;
        }
    };
    return api;
}
globalThis.createNetCrowd=createNetCrowd;
