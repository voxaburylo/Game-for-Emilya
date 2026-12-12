// Велосипед и самокат: купить в «Инструментах», сесть и ездить быстрее, чем пешком.
// Модели: «City commute transport pack» (assetfactory, Sketchfab), облегчены (models/ride/).
const rideKinds={
    bike:{name:'Велосипед',price:120,url:'models/ride/bike.glb',drag:1.9,acceleration:3.1,turnRate:3.5,scale:.72,walk:3.4,run:7.2,pose:'sit',seat:.97,lean:.18,shift:-.4},
    scooter:{name:'Самокат',price:80,url:'models/ride/scooter.glb',drag:2.8,acceleration:3.8,turnRate:4.5,scale:.86,walk:2.8,run:5.6,pose:'idle',deck:.13,lean:.12,shift:-.12}
};
// Дорога под колёсами: по асфальту, плитке и доскам быстрее всего, по грунтовке и тропе тяжелее,
// по траве ещё медленнее, в лесной чаще совсем трудно.
const rideSurface={stone:1,wood:1,gravel:.85,dirt:.72,carpet:.9,trail:.75,grass:.58,thicket:.42};
function createRide(THREE,{resident,person,earth,field,message,closeCatalog}){
    const key='riverside.walk.ride.v1';
    const state={owned:{},riding:null};
    try{const s=JSON.parse(localStorage.getItem(key)||'{}');Object.assign(state.owned,s.owned||{});if(rideKinds[s.riding]&&state.owned[s.riding])state.riding=s.riding;}catch{}
    const save=()=>{try{localStorage.setItem(key,JSON.stringify({owned:state.owned,riding:state.riding}));}catch{}};
    const loader=new THREE.GLTFLoader(),models={};
    let lift=0,lean=0,lastYaw=resident.rotation.y,uiTimer=0;
    let road=1,roadTimer=0,roadName='grass',distance=0,lastX=resident.position.x,lastZ=resident.position.z;
    // Какая дорога под колёсами (звуки шагов уже умеют это определять: ambience.js).
    function surfaceAt(x,z){
        let kind=globalThis.walkAmbience?.surfaceAt?.(x,z)||'grass';
        if(kind==='grass'){
            if(field?.trailDistance&&field.trailDistance(x,z)<1.3)kind='trail';
            else if(field?.groveMask&&field.groveMask(x,z)>.35)kind='thicket';
        }
        return kind;
    }
    // Мышцы: чем выше навык «Спорт», тем рельефнее житель (если у него настроенная внешность).
    function muscles(){
        if(!person.morph||typeof Skills==='undefined')return;
        const base=+(typeof PersonLook!=='undefined'&&PersonLook.mine()?.shape?.muscle)||0;
        person.morph('muscle',Math.min(1,base+.06*(Skills.level('sport')-1)));
    }
    muscles();
    addEventListener('skill-levelup',e=>{if(e.detail?.id==='sport'){muscles();message('💪 Мышцы окрепли! «Спорт» — уровень '+e.detail.level+'.');}});
    function model(id){
        if(models[id])return models[id];
        const kind=rideKinds[id],g=new THREE.Group();g.visible=false;g.userData.ride=true;resident.add(g);models[id]=g;
        loader.loadAsync(kind.url).then(gltf=>{
            const o=gltf.scene;o.scale.setScalar(kind.scale);
            o.rotation.y=Math.PI;o.position.z=kind.shift||0;   // у модели перёд в +Z, а житель смотрит в −Z; седло — под таз
            o.traverse(m=>{
                if(!m.isMesh)return;m.castShadow=true;m.frustumCulled=false;
                for(const mat of [].concat(m.material)){
                    // без карты отражений металл выглядит чёрным: делаем его «крашеным»
                    if(mat.metalness>.4)mat.metalness=.4;
                    if(mat.roughness<.25)mat.roughness=.25;
                }
            });
            g.add(o);
        }).catch(()=>{
            delete models[id];resident.remove(g);
            if(state.riding===id)dismount('Модель транспорта не загрузилась. Выбери её снова в инструментах.');
        });
        return g;
    }
    // Детали жителя (всё, кроме транспорта) поднимаем на сиденье.
    function setLift(y){
        lift=y;
        for(const c of resident.children){
            if(c.userData.ride)continue;
            c.userData.rideBase??=c.position.y;
            c.position.y=c.userData.rideBase+y;
        }
    }
    function mount(id){
        if(!state.owned[id])return;
        if(state.riding)models[state.riding]&&(models[state.riding].visible=false);
        state.riding=id;model(id).visible=true;save();refresh();
        message(rideKinds[id].name+': держи джойстик дальше от центра, чтобы ехать быстрее.');
    }
    function dismount(text){
        if(!state.riding)return;
        const m=models[state.riding];if(m){m.visible=false;m.rotation.z=0;}
        state.riding=null;setLift(0);lean=0;save();refresh();
        if(text)message(text);
    }
    function buy(id){
        const kind=rideKinds[id];
        if(state.owned[id])return true;
        if(earth.family.coins<kind.price){message('Не хватает ₵ '+(kind.price-earth.family.coins)+' на '+kind.name.toLowerCase()+'.');return false;}
        if(!earth.pay(kind.price)){message('Покупка не сохранилась.');return false;}
        state.owned[id]=true;save();return true;
    }
    // Кнопки в «Инструментах» и кнопка «Слезть» над джойстиком.
    const bar=document.createElement('div');bar.id='ride-bar';bar.hidden=true;
    bar.innerHTML='<span></span><button type="button">Слезть</button>';
    document.body.append(bar);
    bar.querySelector('button').onclick=()=>dismount();
    const css=document.createElement('style');
    css.textContent=`#ride-bar{position:fixed;z-index:11;left:50%;bottom:calc(92px + env(safe-area-inset-bottom));transform:translateX(-50%);display:flex;align-items:center;gap:10px;
      padding:6px 8px 6px 14px;border-radius:999px;background:var(--ui-paper,#fbf7ee);border:1px solid var(--ui-line,#ddd3bd);box-shadow:0 3px 10px #0003;
      font:700 14px var(--ui-font,system-ui);color:var(--ui-ink,#2a2a22)}
    #ride-bar[hidden]{display:none}
    #ride-bar button{border:0;border-radius:999px;padding:6px 12px;background:#efe7d4;font:inherit;cursor:pointer}`;
    document.head.append(css);
    document.addEventListener('click',e=>{
        const b=e.target.closest?.('[data-ride]');if(!b)return;
        const id=b.dataset.ride;if(!rideKinds[id])return;
        if(state.riding===id){dismount();refresh();return;}
        if(!buy(id)){refresh();return;}
        closeCatalog?.();mount(id);
    });
    function refresh(){
        for(const b of document.querySelectorAll('[data-ride]')){
            const id=b.dataset.ride,kind=rideKinds[id],small=b.querySelector('small');
            if(small)small.textContent=state.riding===id?'Слезть':state.owned[id]?'Сесть и поехать':'Купить · ₵ '+kind.price;
        }
        bar.hidden=!state.riding;
        if(state.riding)bar.querySelector('span').textContent=(state.riding==='bike'?'🚲 ':'🛴 ')+rideKinds[state.riding].name;
    }
    refresh();
    if(state.riding)model(state.riding).visible=true;
    return {
        get riding(){return state.riding;},
        kinds:rideKinds,
        // скорость шага и бега, когда едем (residentMotion в walk.js)
        gait(){
            const k=rideKinds[state.riding];if(!k)return null;
            const fit=typeof Skills!=='undefined'?Skills.bonus('sport'):1,f=road*fit;
            return {drag:k.drag,acceleration:k.acceleration,turnRate:k.turnRate,walk:k.walk*Math.max(.75,f),run:Math.max(2.2,k.run*f)};
        },
        get road(){return roadName;},
        pose(){return rideKinds[state.riding]?.pose||'idle';},
        dismount,
        // Вызывается каждый кадр после выбора анимации.
        update(dt,{busy,pace}){
            if((uiTimer-=dt)<=0){uiTimer=.5;refresh();}
            if(!state.riding){lastX=resident.position.x;lastZ=resident.position.z;return;}
            if(busy){dismount(busy===true?'':busy);return;}
            const kind=rideKinds[state.riding],m=models[state.riding],p=resident.position;
            if((roadTimer-=dt)<=0){roadTimer=.25;roadName=surfaceAt(p.x,p.z);}
            road+=((rideSurface[roadName]??.6)-road)*Math.min(1,dt*3);
            // Опыт «Спорта»: каждые 60 м езды (на велосипеде больше, чем на самокате).
            const moved=Math.hypot(p.x-lastX,p.z-lastZ);lastX=p.x;lastZ=p.z;
            if(moved<3){distance+=moved;if(distance>=60){distance-=60;globalThis.Skills?.addXp?.('sport',state.riding==='bike'?3:2);}}
            let want=kind.deck||0;
            if(kind.seat){
                // таз жителя — на седло (сидячая поза у всех жителей разная по росту)
                resident.updateMatrixWorld(true);
                const thigh=person.joints?.thighl,s=resident.scale.y||1;
                if(thigh){const v=new THREE.Vector3();thigh.getWorldPosition(v);want=(kind.seat+.04-(v.y-resident.position.y-lift*s))/s;}
                else want=(kind.seat-.45)/s;
            }
            setLift(want);
            // наклон в повороте и лёгкая тряска на ходу
            let turn=resident.rotation.y-lastYaw;turn=Math.atan2(Math.sin(turn),Math.cos(turn));lastYaw=resident.rotation.y;
            const target=Math.max(-kind.lean,Math.min(kind.lean,-turn/Math.max(dt,1e-3)*.06*Math.min(1,pace/3)));
            lean+=(target-lean)*Math.min(1,dt*6);
            if(m){m.rotation.z=lean;m.scale.setScalar(1/(resident.scale.x||1));}
        }
    };
}
