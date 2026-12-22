'use strict';
// Рисует жителей общего мозга TownBrain с show:true (20.12.2026): дворники, садовница, бегунья,
// почтальон, продавщица киоска, механик… Модели — те же жители игры (loadForestActor) с одеждой
// и шапкой профессии, в руках — вещи Poly Haven (метла, ключ, лейка), рядом — ящик с инструментами.
// Как town-actors.js: вдали — только расписание и координаты, модели грузятся по одной у игрока,
// на телефоне одновременно видно не больше 2 работников (на ПК 4).
// С каждым можно поговорить и «Помочь» (картинка в окне разговора): монетки и радость.
function createTownCrowd(THREE,{scene,player,collision,mobile,shadow,prepare,surface,city,pay,notice,onHelp}){
    if(typeof TownBrain==='undefined')return null;
    const limit=mobile?2:4,reach=mobile?30:36;
    const slots=new Map();
    let active=[],check=0,loading=false;
    const loader=THREE.GLTFLoader?new THREE.GLTFLoader():null;
    const models=new Map();
    function model(url,fix){
        if(!models.has(url))models.set(url,loader?loader.loadAsync(url).then(({scene:m})=>{
            m.traverse(o=>{if(o.isMesh){o.castShadow=true;o.receiveShadow=true;}});
            fix?.(m);return m;
        }):Promise.reject(new Error('no loader')));
        return models.get(url);
    }
    // Метла: щётка вниз от рук (как полотно лопаты в placeGardenSpade, ось +Y от нижней руки).
    const props={
        broom:()=>model('city/crowd/broom.glb').then(m=>{const g=new THREE.Group(),c=m.clone();c.rotation.x=Math.PI;c.position.y=.62;g.add(c);return g;}),
        wrench:()=>model('city/crowd/wrench.glb').then(m=>{const g=new THREE.Group(),c=m.clone();c.scale.setScalar(1.15);g.add(c);return g;}),
        // Ручка лейки — в ладони (те же координаты ручки, что в object-acts.js).
        can:()=>model('market/watering-can.glb').then(m=>{const g=new THREE.Group(),c=m.clone();c.position.set(0,-.082,.173);g.scale.setScalar(1.35);g.add(c);return g;}),
        toolbox:()=>model('city/crowd/toolbox.glb').then(m=>m.clone())
    };
    function lookOf(r){
        const L=typeof PersonLook!=='undefined'?PersonLook.presets:[];
        const base=L[r.look?.from??0]||L[0];
        if(!base)return null;
        const {from,...over}=r.look||{};
        return PersonLook.citizen({...base,...over,name:r.name},'street-'+r.id);
    }
    const v=new THREE.Vector3(),hand=new THREE.Vector3();
    function load(r){
        const slot={role:r,delay:0,stamp:0,goodwill:0,last:0,elapsed:0,said:0,props:{}};
        slots.set(r.id,slot);
        const look=lookOf(r);
        if(!look||typeof loadForestActor!=='function'){slot.broken=true;return;}
        loading=true;
        loadForestActor('resident',PersonLook.BASES[look.base],look.base,look).then(actor=>{
            const body=actor.body;
            slot.gait=typeof createResidentGait==='function'?createResidentGait(actor,{support:surface}):null;
            body.name='crowd-'+r.id;body.visible=false;scene.add(body);slot.unshade=shadow?.(body);
            slot.uniform=typeof careerUniform==='function'?careerUniform(THREE,actor):null;
            slot.target={body,actor,height:actor.height,id:'crowd-'+r.id,name:r.name,model:look.base,citizen:true,
                portrait:'models/look-'+(r.look?.from??0)+'.jpg?v=people6',
                joy:()=>Math.min(100,60+slot.goodwill),
                greeting:()=>{const s=slot.sample;return (s?.label?s.label+'. ':'')+(r.lines?.[0]||'Привет!');},
                reply:i=>r.lines?.[(i+1)%r.lines.length]||'Хорошего дня!',
                act(kind){
                    const t=Date.now();
                    if(t-slot.last<20000)return 0;
                    slot.last=t;const old=slot.goodwill;
                    slot.goodwill=Math.min(40,old+(kind==='joke'?8:4));return slot.goodwill-old;
                },
                // «Помочь»: работает только когда житель занят делом, где нужна помощь.
                get help(){const j=TownBrain.jobs[slot.sample?.job];return j?.help?{icon:j.icon,gesture:j.help}:null;},
                helpOut(){
                    const t=Date.now(),j=TownBrain.jobs[slot.sample?.job];
                    actor.gesture('happy');actor.react('smile');
                    if(t-(slot.helped||0)<180000)return {gain:0,line:'Спасибо! Ты уже очень помог.'};
                    slot.helped=t;slot.goodwill=Math.min(40,slot.goodwill+10);
                    const gain=pay?.(3)?3:0;
                    if(gain)notice?.('🪙 +3','Спасибо за помощь!');
                    globalThis.Mood?.happen?.('social');globalThis.Skills?.addXp?.('social',1);
                    return {gain,line:({sweep:'Вместе подмели — так чисто!',repair:'Спасибо за ключ! Мотор урчит.',water:'Спасибо! Цветы рады воде.',deliver:'Спасибо, вместе быстрее!',sell:'Спасибо, приходи ещё!',farm:'Спасибо за помощь в огороде!'})[slot.sample?.job]||'Спасибо!'};
                }};
            // Вещи для всех дел дня грузим сразу, чтобы метла не «появлялась» посреди работы.
            for(const [,,kind] of r.agenda){const j=TownBrain.jobs[kind];if(j?.prop)prop(slot,j.prop);if(j?.ground)prop(slot,j.ground);}
            return Promise.resolve(prepare?.(body)).then(()=>{slot.actor=actor;});
        }).catch(err=>{slot.retry=Date.now()+60000;console.warn('[crowd]',r.name,err);}).finally(()=>{loading=false;});
    }
    function prop(slot,name){
        if(!name)return null;
        const have=slot.props[name];
        if(have)return have.obj||null;
        slot.props[name]={};
        props[name]?.().then(o=>{o.visible=false;scene.add(o);slot.props[name].obj=o;}).catch(e=>console.warn('[crowd] prop',name,e));
        return null;
    }
    // Механик стоит у капота ближайшей машины на стоянке (если её не угнал игрок).
    function carSpot(s){
        const cars=city?.cars||[];
        let best=null,bd=14;
        for(const c of cars){
            if(c.driven||!c.mesh?.visible)continue;
            const d=Math.hypot(c.x-s.x,c.z-s.z);
            if(d<bd){bd=d;best=c;}
        }
        if(!best||typeof carPoint!=='function')return null;
        const spec=typeof carSpec==='function'?carSpec(best):{},heading=best.rot+(spec.flip?Math.PI:0);
        const front=carPoint(best,0,best.hd+.62,heading);
        return {x:front.x,z:front.z,yaw:Math.atan2(front.x-best.x,front.z-best.z)};
    }
    // Твёрдыми не делаем (как горожане town-actors.js): иначе луч «подойти поговорить» упирается в самого жителя.
    function select(talking){
        const p=player.position,total=TownBrain.now(),near=[];
        for(const r of TownBrain.roles(r=>r.show)){
            const slot=slots.get(r.id),held=talking&&talking===slot?.target;
            const s=TownBrain.sample(r,total-(slot?.delay||0));
            if(!s)continue;
            const d=Math.hypot(p.x-s.x,p.z-s.z);
            if(held||(!s.indoor&&d<reach))near.push({r,d:held?-1:d});
        }
        near.sort((a,b)=>a.d-b.d);
        const keep=near.slice(0,limit);
        for(const [id,slot] of slots)if(slot.actor&&!keep.some(k=>k.r.id===id))hide(slot);
        active=[];
        for(const {r,d} of keep){
            let slot=slots.get(r.id);
            if(!slot||(slot.retry&&slot.retry<Date.now()&&!slot.actor)){if(!loading)load(r);slot=slots.get(r.id);}
            // Место работы могли поменять (двор своего бизнеса расширили): берём свежее расписание.
            if(slot){slot.role=r;active.push({slot,d});}
        }
    }
    function hide(slot){
        if(slot.actor)slot.actor.body.visible=false;
        for(const p of Object.values(slot.props))if(p.obj)p.obj.visible=false;
    }
    // Значок «Помочь жителю» над ближним занятым работником — тот же, что на хуторе
    // (ui/world-pins.js WorldPins.help): картинка дела и ладошка. Нажал — сразу помог.
    const pin=typeof document!=='undefined'?document.createElement('button'):null;
    if(pin){pin.type='button';pin.className='crowd-help-pin';pin.hidden=true;document.body.append(pin);}
    let pinFor=null;
    if(pin)pin.onclick=()=>{const t=pinFor;if(t&&onHelp){pin.hidden=true;onHelp(t);}};
    function helpPin(talking){
        if(!pin)return;
        let best=null,bd=4.2;
        for(const a of active){
            const slot=a.slot,t=slot.target,s=slot.sample;
            if(!slot.actor?.body.visible||!t||!s||s.walk||talking===t||!t.help)continue;
            if(Date.now()-(slot.helped||0)<180000)continue;
            if(a.d<bd){bd=a.d;best=slot;}
        }
        pinFor=best?.target||null;
        if(!best||!globalThis.WorldPins||!onHelp){pin.hidden=true;return;}
        const b=best.actor.body;
        WorldPins.help(pin,{img:'../ui/toys/'+best.target.help.icon+'.webp',label:'Помочь: '+best.role.name,
            at:{x:b.position.x,y:b.position.y+best.actor.height+.45,z:b.position.z}});
        pin.hidden=false;
    }
    const placeTool=typeof placeGardenSpade==='function'?placeGardenSpade:null;
    function update(dt,talking){
        if((check-=dt)<=0){select(talking);check=.4;}
        helpPin(talking);
        const total=TownBrain.now(),p=player.position;
        for(const a of active){
            const slot=a.slot,actor=slot.actor;
            if(!actor)continue;
            const r=slot.role,body=actor.body,held=talking===slot.target;
            // Пока с ним говорят, его часы стоят; потом он понемногу наверстывает.
            if(held)slot.delay=Math.max(0,total-slot.stamp);
            else slot.delay=Math.max(0,slot.delay-dt*.25);
            const s=held&&slot.sample?slot.sample:TownBrain.sample(r,total-slot.delay);
            slot.stamp=total-slot.delay;slot.sample=s;
            if(s.indoor){hide(slot);continue;}
            let x=s.x,z=s.z,yaw=s.yaw??0;
            if(r.car&&!s.walk){const c=carSpot(s);if(c){x=c.x;z=c.z;yaw=c.yaw;}}
            const d=Math.hypot(p.x-x,p.z-z);a.d=d;
            const wasVisible=body.visible,moved=Math.hypot(body.position.x-x,body.position.z-z),first=!wasVisible||moved>2.5;
            body.visible=true;
            body.position.set(x,surface(x,z),z);
            const face=held?Math.atan2(x-p.x,z-p.z):yaw;
            const turn=face-body.rotation.y,ang=Math.atan2(Math.sin(turn),Math.cos(turn));
            body.rotation.y+=first?ang:THREE.MathUtils.clamp(ang*(1-Math.exp(-dt*9)),-6*dt,6*dt);
            slot.uniform?.(r.uniform||'');
            const job=TownBrain.jobs[s.job]||{};
            // Инструмент в руках всё время дела (и в пути между точками обхода).
            const tool=job.prop&&!held?prop(slot,job.prop):null;
            for(const [name,pp] of Object.entries(slot.props))if(pp.obj&&name!==job.prop&&name!=='toolbox')pp.obj.visible=false;
            const box=job.ground&&!s.walk?prop(slot,job.ground):null;
            if(slot.props.toolbox?.obj&&!box)slot.props.toolbox.obj.visible=false;
            slot.elapsed+=dt;
            const every=d<=12?0:d>22?.12:.06;
            if(!first&&every&&slot.elapsed<every){if(tool)placeProp(actor,tool,job.prop,s);continue;}
            const anim=held?'idle':s.anim;
            const near=d<(mobile?6:10);
            if(s.walk&&!held&&near&&slot.gait){
                slot.gait.update(slot.elapsed,(s.run?r.run||2.8:r.speed||1.35));
                slot.grounded=true;
            }else{
                if(slot.grounded){slot.gait?.reset();slot.grounded=false;}
                const rate=anim==='walk'?24*(r.speed||1.35)/1.4:anim==='run'?24*(r.run||2.8)/3:24*(job.rate||1);
                actor.play(anim,rate,slot.elapsed);
            }
            slot.elapsed=0;
            if(held&&!slot.waved){actor.gesture('wave');actor.react('smile');}
            slot.waved=held;
            // Почтальон опускает письмо в ящик, механик наклоняется к мотору — короткий жест в начале остановки.
            const stop=s.working&&s.job==='deliver'?Math.round(x*10)+','+Math.round(z*10):null;
            if(!held&&stop&&stop!==slot.stop&&actor.has?.('pick'))actor.gesture('pick');
            slot.stop=stop;
            if(tool){tool.visible=true;placeProp(actor,tool,job.prop,s);}
            if(box){
                box.visible=true;
                v.set(.62,0,.2).applyQuaternion(body.quaternion).add(body.position);
                box.position.set(v.x,surface(v.x,v.z),v.z);box.rotation.y=body.rotation.y+.4;
            }
        }
    }
    function placeProp(actor,tool,name,s){
        const j=actor.joints;
        actor.body.updateMatrixWorld(true);
        if((name==='broom'||name==='wrench')&&placeTool&&j.rodgripr&&j.rodguider&&j.toolright){placeTool(tool,j);return;}
        if(!j.handr)return;
        j.handr.getWorldPosition(hand);
        tool.position.copy(hand);
        tool.quaternion.copy(actor.body.quaternion);
        // Лейка наклоняется носиком вниз, пока житель поливает.
        if(name==='can'&&s.working)tool.rotateX(.55);
    }
    return {update,slots,targets:()=>active.filter(a=>a.slot.actor?.body.visible).map(a=>a.slot.target),
        get visible(){return active.filter(a=>a.slot.actor?.body.visible).length;}};
}
globalThis.createTownCrowd=createTownCrowd;
