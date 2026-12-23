'use strict';
// Электроприборы в доме и пожарная безопасность.
// Плита, телевизор, микроволновка и настольная лампа со временем изнашиваются: каждое
// включение немного стирает шнур и розетку. Изношенный прибор предупреждает («шнур потёрся»),
// сломанный — искрит. Если всё равно включить сломанный прибор, может загореться маленький
// огонёк. Его тушат огнетушителем (продаётся в пожарной части) или вызывают пожарных (101).
// После пожара остаётся только копоть; прибор надо починить. Никто не получает травм:
// игра учит правилам безопасности. window.Appliances.{wear(id),repair(id)} — для экономики.

const applianceInfo={
    electric_stove:{name:'Плита',use:'Выбрать рецепт',done:'Вкусно пахнет! Еда готова.',wear:.09},
    Television_01:{name:'Телевизор',use:'Посмотреть мультики',done:'Отличный мультик!',wear:.07},
    vintage_microwave:{name:'Микроволновка',use:'Выбрать рецепт',done:'Еда тёплая.',wear:.08},
    desk_lamp_arm_01:{name:'Настольная лампа',use:'Включить свет',done:'Стало светло и уютно.',wear:.05},
};
const repairPrice=8,extinguisherPrice=25,keepCoins=30;
const fireTips=[
    'Сломанным прибором пользоваться нельзя: сначала почини его.',
    'Не включай много приборов в одну розетку.',
    'Уходя из дома, выключай плиту и утюг.',
    'Если что-то горит, сразу скажи взрослым и звони 101. Не прячься — выходи на улицу.',
    'Огнетушитель держи на кухне, на видном месте.',
];

function createAppliances(services,{scene,furniture,earth,message,react}){
    const KEY='riverside.walk.appliances.v1';
    let st={wear:{},fire:null,ext:0,soot:[],tip:0};
    try{Object.assign(st,JSON.parse(localStorage.getItem(KEY)||'{}'));}catch{}
    const save=()=>{try{localStorage.setItem(KEY,JSON.stringify(st));}catch{}};
    const keyOf=o=>o.id+'@'+Math.round(o.x*4)+','+Math.round(o.z*4);
    let list=[],lastRead=-9,hero=null,near=null;
    function read(now){
        if(now-lastRead<1.5)return;lastRead=now;
        let data=[];try{data=JSON.parse(localStorage.getItem(furniture?.storage||'riverside.walk.furniture.v1')||'[]');}catch{}
        list=data.filter(o=>applianceInfo[o.id]).map(o=>({...o,key:keyOf(o)}));
    }
    const cooks=o=>o.id==='electric_stove'||o.id==='vintage_microwave';
    const wear=k=>st.wear[k]||0;
    const stateOf=k=>{const w=wear(k);return w>=.85?'broken':w>=.6?'worn':'ok';};

    // ---------- the flames: soft sprites, additive, with smoke ----------
    function glowTexture(inner,outer){
        const c=document.createElement('canvas');c.width=c.height=64;const g=c.getContext('2d');
        const r=g.createRadialGradient(32,36,2,32,32,30);r.addColorStop(0,inner);r.addColorStop(.45,outer);r.addColorStop(1,'rgba(0,0,0,0)');
        g.fillStyle=r;g.fillRect(0,0,64,64);const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;return t;
    }
    const flameMat=new THREE.SpriteMaterial({map:glowTexture('rgba(255,240,180,1)','rgba(255,120,20,.75)'),blending:THREE.AdditiveBlending,depthWrite:false,transparent:true});
    const smokeMat=new THREE.SpriteMaterial({map:glowTexture('rgba(70,70,70,.55)','rgba(90,90,90,.25)'),depthWrite:false,transparent:true});
    const sprayMat=new THREE.SpriteMaterial({map:glowTexture('rgba(255,255,255,.9)','rgba(220,235,255,.45)'),depthWrite:false,transparent:true});
    const fireGroup=new THREE.Group();fireGroup.visible=false;scene.add(fireGroup);
    const flames=[...Array(14)].map((_,i)=>{const s=new THREE.Sprite(flameMat);s.userData.seed=i*1.7;fireGroup.add(s);return s;});
    const smoke=[...Array(8)].map((_,i)=>{const s=new THREE.Sprite(smokeMat);s.userData.seed=i*2.3;fireGroup.add(s);return s;});
    // The fire light stays in the scene (dark until a fire): adding a light rebuilds every shader.
    const light=new THREE.PointLight(0xff7a2a,0,7);scene.add(light);
    const spray=[...Array(22)].map(()=>{const s=new THREE.Sprite(sprayMat);s.visible=false;scene.add(s);return s;});
    let spraying=null;   // {from:{x,y,z}, t, done}
    const sootGroup=new THREE.Group();scene.add(sootGroup);
    const sootMat=new THREE.MeshBasicMaterial({map:glowTexture('rgba(20,18,16,.7)','rgba(30,28,25,.35)'),transparent:true,depthWrite:false});
    function drawSoot(){
        sootGroup.clear();
        for(const s of st.soot){const m=new THREE.Mesh(new THREE.PlaneGeometry(1.6,1.6),sootMat);m.rotation.x=-Math.PI/2;m.position.set(s.x,s.y+.02,s.z);sootGroup.add(m);}
    }
    drawSoot();

    // ---------- the button near an appliance ----------
    const css=document.createElement('style');css.textContent=`
#appl-act{position:fixed;left:50%;transform:translateX(-50%);top:calc(max(10px,env(safe-area-inset-top)) + 84px);z-index:6;
 border:0;border-radius:999px;padding:10px 18px;min-height:44px;background:#fbfaf3;color:#24302a;font:800 15px var(--ui-font,system-ui);box-shadow:0 3px 12px #0004}
#appl-act:has(img){display:flex;align-items:center;gap:6px;padding:4px 14px 4px 6px;font-size:18px}#appl-act[hidden]{display:none}
#appl-act img{width:48px;height:48px;object-fit:contain;border-radius:12px}#appl-act b{font-size:24px;margin-left:-14px}
#appl-act.warn{background:#fff4d6}#appl-act.bad{background:#ffe2d8}
#fire-act{position:fixed;left:50%;transform:translateX(-50%);top:calc(max(10px,env(safe-area-inset-top)) + 84px);z-index:7;
 border:0;border-radius:999px;padding:12px 20px;min-height:48px;background:#c0392b;color:#fff;font:900 16px var(--ui-font,system-ui);box-shadow:0 3px 14px #0005;animation:fire-pulse 2.5s ease-in-out 2}
@keyframes fire-pulse{50%{transform:translateX(-50%) scale(1.06)}}
body:has(#build-bar:not([hidden])) #appl-act,body.city-dev #appl-act{display:none}`;
    document.head.append(css);
    const act=document.createElement('button');act.type='button';act.id='appl-act';act.hidden=true;document.body.append(act);
    const fireBtn=document.createElement('button');fireBtn.type='button';fireBtn.id='fire-act';fireBtn.hidden=true;fireBtn.textContent='🚒 101';fireBtn.ariaLabel='Пожежники · 101';document.body.append(fireBtn);
    // Сломанный прибор и потёртая плита чинятся прямо отсюда; остальное у прибора — в его окне.
    act.onclick=()=>{if(!near)return;if(stateOf(near.key)==='broken'||cooks(near))repair(near);else menu(near);};
    fireBtn.onclick=()=>fireMenu();

    const coins=()=>earth.family?.coins??0;
    function payFor(price){
        // Обязательные траты не трогают последние 30 ₵: тогда мастер чинит бесплатно.
        if(coins()-price<keepCoins)return 'free';
        return earth.pay(price)?'paid':'fail';
    }
    // Меню может оставаться открытым при перемещении игрока или мебели.
    function withinReach(item){
        if(!globalThis.objectActs?.canReach||globalThis.objectActs.canReach(item))return true;
        message('Подойди к прибору поближе.');return false;
    }
    function repair(item,quiet,there=false){
        if(!quiet&&!there&&!withinReach(item))return false;
        const r=payFor(repairPrice);if(r==='fail')return false;
        st.wear[item.key]=0;save();
        if(!quiet)globalThis.GameAudio?.cue?.('success');
        // Без слов: прибор крупно на весь экран и улыбка жителя.
        if(!quiet){react?.('smile');globalThis.festCheer?.('icons/furniture/'+item.id+'.webp');}
        return true;
    }
    const repairCost=()=>coins()-repairPrice<keepCoins?0:repairPrice;
    function use(item){
        if(!withinReach(item))return;
        if(cooks(item)){
            const target=furniture.items.find(o=>keyOf(o)===item.key&&o.obj.visible);
            if(target)globalThis.objectActs.kitchen(target);
            else message('Подойди к прибору на своём этаже.');
            return;
        }
        const A=applianceInfo[item.id];
        st.wear[item.key]=Math.min(1,wear(item.key)+A.wear*(.7+Math.random()*.6));save();
        globalThis.GameAudio?.cue?.('light');
        message('✨ '+A.done+(stateOf(item.key)==='worn'?' Но шнур уже потёрся — лучше починить.':''));
        try{window.dispatchEvent(new CustomEvent('riverside:joy',{detail:{text:A.done}}));}catch{}
    }
    function menu(item){
        if(!withinReach(item))return;
        const A=applianceInfo[item.id],s=stateOf(item.key);
        const pct=Math.round((1-wear(item.key))*100);
        const status={ok:'Работает хорошо ('+pct+'%).',worn:'⚠️ Шнур потёрся, вилка шатается ('+pct+'%). Пора починить.',broken:'⚡ Сломалась и искрит! Пользоваться опасно.'}[s];
        const fix=['🔧 Починить · '+(repairCost()?'₵ '+repairPrice:'бесплатно'),()=>{services.close();repair(item);},s!=='ok'];
        const acts=[];
        if(s==='broken')acts.push(fix);
        else{
            acts.push(['▶️ '+A.use,()=>{services.close();use(item);},true]);
            if(s==='worn')acts.push(fix);
        }
        acts.push(['Закрыть',()=>services.close()]);
        services.show('🔌 '+A.name,status,acts);
    }

    // ---------- fire ----------
    function ignite(item){
        const y=(item.y??0)+(item.id==='electric_stove'?.85:item.id==='Television_01'||item.id==='vintage_microwave'?.75:item.id==='bin'?.7:.6);
        st.fire={key:item.key,id:item.id,x:item.x,y,z:item.z,ground:item.y??0,t:0,size:item.id==='bin'?1:.35};save();
        alarm.start();
        message('🚒 Відійди від вогню, поклич дорослого та набери 101.');
        const incident=st.fire;
        setTimeout(()=>{if(st.fire===incident&&!services.panel)fireMenu();},600);
    }
    function fireMenu(){
        if(!st.fire||spraying||services.trip?.kind==='fire')return;
        const acts=[];
        if(st.ext>0)acts.push(['🧯 Потушить огнетушителем',()=>{services.close();extinguish('ext');},false,'extinguisher']);
        acts.unshift(['Викликати пожежників · 101',()=>{services.close();callFire();},true,'firetruck']);
        acts.push(['👣 Відійти далі',()=>{services.close();message('Правильно: от огня нужно отойти. Теперь позвони 101.');}]);
        const bin=st.fire.id==='bin';
        services.show('🚒 Допомога · 101',bin?'Димить урна. Відійди, поклич дорослого та набери 101.':'Вийди з кімнати, поклич дорослого та набери 101. Не лий воду на прилад.',acts);
    }
    function extinguish(how,from,finish){
        const f=st.fire;if(!f||spraying||(how==='ext'&&st.ext<=0))return;
        const src=from||(hero?{x:hero.x,y:hero.y+1.1,z:hero.z}:{x:f.x+1.5,y:f.y,z:f.z});
        alarm.stop();spraying={from:src,t:0,how,finish};
        if(how==='ext'){st.ext--;save();}
    }
    function putOut(how){
        const f=st.fire;if(!f)return;st.fire=null;
        st.soot.push({x:f.x,y:f.ground,z:f.z});if(st.soot.length>6)st.soot.shift();
        if(f.id!=='bin')st.wear[f.key]=1;
        save();drawSoot();alarm.stop();
        fireGroup.visible=false;light.intensity=0;
        return f;
    }
    function callFire(){
        if(!hero)return;
        const f0=st.fire;
        services.call('fire',hero,done=>{
            if(!st.fire||st.fire!==f0){
                services.show('🚒 Пожарные приехали','Огня нет — всё в порядке! Пожарные проверили дом и рассказали правило: '+fireTips[st.tip++%fireTips.length]+' Звони 101, только когда правда что-то горит.',[['Понятно! 👋',()=>{services.close();done();},true]]);save();return;
            }
            // Пену льёт пожарный из рук (services-crew.js), иначе — с крыши машины.
            const bin=st.fire.id==='bin';
            const v=services.trip?.v?.group,hand=services.crewHand?.();
            const from=hand||(v?{x:v.position.x,y:v.position.y+2.4,z:v.position.z}:null);
            extinguish('truck',from,()=>{
                services.show('🚒 Огонь потушен!','Пожарные потушили огонь пеной. Никто не пострадал!'+(bin?'':' Осталась только копоть, а прибор надо починить.'),[['Спасибо, пожарные! 👋',()=>{services.close();done();},true]],`<p class="svc-tip">${fireTips[st.tip++%fireTips.length]}</p>`);save();
            });
        },f0?{x:f0.x,y:f0.y,z:f0.z}:undefined);
    }
    services.onCall('fire',callFire);

    // A quiet beeping smoke alarm (WebAudio).
    const alarm=(()=>{
        let timer;
        function warn(){
            const bus=globalThis.GameAudio;
            bus?.burst(740,755,.18,.019,{attack:.045});
            bus?.burst(885,900,.17,.017,{attack:.045,delay:.22});
        }
        return {start(){clearInterval(timer);warn();timer=setInterval(warn,3200);},
            stop(){clearInterval(timer);}};
    })();

    // ---------- the fire station: extinguisher and safety lesson ----------
    const inside=globalThis.cityInside=globalThis.cityInside||{};
    inside.fire=(box,leave)=>{
        // Картинками (дети не читают): огнетушитель, работа инспектора, урок безопасности, копоть, выйти.
        const tiles=[
            {img:'../ui/toys/extinguisher.webp',label:'Огнетушитель',price:extinguisherPrice,coins:coins(),count:st.ext||0,go:true,onClick:()=>{
                if(!earth.pay(extinguisherPrice)){message('Не хватает монет на огнетушитель.');return;}
                st.ext++;save();leave();
                services.show('🧯 Огнетушитель','Теперь у тебя есть огнетушитель. Если что-то загорится, нажми красную кнопку «Пожар» и выбери огнетушитель.',[['Понятно!',()=>services.close(),true]]);
            }},
            {img:'../ui/toys/smoke_alarm.webp',label:'Инспектор',earn:inspectPay,onClick:()=>{leave();if(!inspect)startInspect();}},
            {img:'../ui/toys/book.webp',label:'Урок',onClick:()=>{leave();services.show('📖 Пожарный рассказывает',fireTips[st.tip++%fireTips.length],[['Запомню!',()=>services.close(),true]]);save();}}
        ];
        if(st.soot.length)tiles.push({img:'../ui/toys/soap.webp',label:'Копоть',onClick:()=>{st.soot=[];save();drawSoot();leave();message('Пожарные дали губку и средство. Копоть отмыта — дома снова чисто!');}});
        if(typeof cityInsideTiles==='function')return cityInsideTiles(box,{img:'../ui/toys/firetruck.webp',title:'Пожарная часть',leave,tiles});
        box.innerHTML='<h2>🚒 Пожарная часть</h2><div class="svc-acts" style="display:grid;gap:8px"></div>';
        for(const t of [...tiles,{label:'🚪 Выйти на улицу',onClick:leave}]){
            const b=document.createElement('button');b.type='button';b.textContent=t.label;b.onclick=t.onClick;box.querySelector('.svc-acts').append(b);
        }
        return true;
    };

    // ---------- work: fire inspector (check the smoke alarms in 4 buildings, ₵ 36) ----------
    const inspectPay=globalThis.GameBalance?.jobs?.fireInspect??36;
    let inspect=null;   // {left:[door ids]}
    const ring=new THREE.Mesh(new THREE.RingGeometry(.55,.72,40),new THREE.MeshBasicMaterial({color:0xff8a5c,side:THREE.DoubleSide,transparent:true,opacity:.85,depthWrite:false}));
    ring.rotation.x=-Math.PI/2;ring.renderOrder=3;ring.visible=false;
    const arrow=new THREE.Mesh(new THREE.ConeGeometry(.28,.6,4),new THREE.MeshBasicMaterial({color:0xff6a3d}));arrow.rotation.x=Math.PI;arrow.visible=false;
    scene.add(ring,arrow);
    const cityDoors=()=>services.city?.doors||[];
    function startInspect(){
        const doors=cityDoors().filter(d=>d.b.s!=='fire');
        if(!doors.length){message('В городе пока нет зданий для проверки.');return;}
        inspect={left:[...doors].sort(()=>Math.random()-.5).slice(0,4).map(d=>d.id)};
        message('🧯 Проверь датчики дыма: первое здание — '+doorById(inspect.left[0])?.b.name+'. Оно отмечено оранжевой стрелкой.');
    }
    const doorById=id=>cityDoors().find(d=>d.id===id);
    function inspectUpdate(p){
        if(!inspect){ring.visible=arrow.visible=false;return;}
        const d=doorById(inspect.left[0]);
        if(!d){inspect.left.shift();if(!inspect.left.length)inspect=null;return;}
        const x=d.x+d.ox*1.6,z=d.z+d.oz*1.6,y=(typeof cityPlan!=='undefined'?cityPlan.level:p.y)+.2;
        ring.visible=arrow.visible=true;ring.position.set(x,y,z);arrow.position.set(x,y+1.8+.2*Math.sin(time*5),z);arrow.rotation.y+=.03;
        if(Math.hypot(p.x-x,p.z-z)>1.6){inspect.retryOutside=false;return;}
        if(inspect.retryOutside)return;
        if(inspect.left.length===1&&!earth.pay(-inspectPay)){
            inspect.retryOutside=true;message('Не удалось сохранить оплату. Проверь свободное место и подойди к двери ещё раз.');return;
        }
        inspect.left.shift();
        const ok=Math.random()<.75;
        if(inspect.left.length){message((ok?'✅ ':'🔋 ')+d.b.name+(ok?': датчик дыма пищит, всё работает!':': в датчике села батарейка — ты её заменил!')+' Дальше: '+doorById(inspect.left[0])?.b.name+'.');return;}
        inspect=null;ring.visible=arrow.visible=false;react?.('smile');
        services.show('🧯 Проверка окончена!','Все датчики дыма в порядке. Пожарные благодарят тебя! Заработано ₵ '+inspectPay+'.',[['Ура! 🎉',()=>services.close(),true]],`<p class="svc-tip">${fireTips[st.tip++%fireTips.length]}</p>`);save();
    }
    services.boardRow('🧯','Пожарный инспектор','проверь датчики дыма в 4 зданиях · ₵ '+inspectPay,'Взять',()=>{if(inspect)message('Проверка уже идёт: '+doorById(inspect.left[0])?.b.name+'.');else startInspect();});

    // ---------- every frame ----------
    let time=0;
    // ---------- fires happen by themselves ----------
    // Сломанный прибор рядом с героем иногда загорается сам, а в городе
    // время от времени дымится урна у дороги. Огонь маленький; без героя
    // урна догорает сама. Тушат огнетушителем или звонком 101.
    let townClock=0,townNext=240+Math.random()*180,quiet=0;
    function binsNear(p){
        const items=typeof cityPlan!=='undefined'&&cityPlan.layout?cityPlan.layout.items:[];
        return items.filter(o=>o.t==='bin'&&Math.hypot(o.x-p.x,o.z-p.z)>7&&Math.hypot(o.x-p.x,o.z-p.z)<28);
    }
    function igniteBin(o){
        const g=typeof cityPlan!=='undefined'?cityPlan.level:0;
        ignite({key:'bin@'+Math.round(o.x)+','+Math.round(o.z),id:'bin',name:'Урна',x:o.x,y:g,z:o.z});
    }
    function spontaneous(dt,p){
        if(st.fire||spraying||services.trip||document.hidden)return;
        for(const o of list){
            if(stateOf(o.key)!=='broken'||Math.hypot(o.x-p.x,o.z-p.z)>6||Math.abs((o.y??0)-p.y)>2)continue;
            if(Math.random()<dt/150){ignite(o);return;}
        }
        const inTown=typeof cityPlan!=='undefined'&&Math.hypot(p.x-60,p.z-5)<60;
        if(!inTown)return;
        townClock+=dt;
        if(townClock<townNext)return;
        const near=binsNear(p);
        if(!near.length)return;
        townClock=0;townNext=480+Math.random()*360;
        igniteBin(near[Math.floor(Math.random()*near.length)]);
    }

    function update(dt,p){
        hero=p;time+=dt;read(time);inspectUpdate(p);
        spontaneous(dt,p);
        // Урна без присмотра догорает сама.
        if(st.fire?.id==='bin'&&!spraying&&services.trip?.kind!=='fire'){
            quiet=Math.hypot(st.fire.x-p.x,st.fire.z-p.z)>60?quiet+dt:0;
            if(quiet>90||st.fire.t>420){putOut('self');fireBtn.hidden=true;}
        }
        // The nearest appliance within reach (only while no fire).
        near=null;
        if(!st.fire){let bd=1.6;for(const o of list){const d=Math.hypot(o.x-p.x,o.z-p.z);if(d<bd&&Math.abs((o.y??0)-p.y)<2&&globalThis.objectActs?.canReach?.(o)!==false){bd=d;near=o;}}}
        if(near){
            const s=stateOf(near.key),label={ok:'🔌 '+applianceInfo[near.id].name,worn:'⚠️ '+applianceInfo[near.id].name+': шнур потёрся',broken:'⚡ '+applianceInfo[near.id].name+' искрит!'}[s];
            // Прибор картинкой и гаечный ключ с ценой: понятно, что его надо починить.
            const price=repairCost(),face=s==='ok'||s==='worn'&&!cooks(near)?label:near.id+s+price;
            if(act.dataset.face!==face){
                act.dataset.face=face;act.setAttribute('aria-label',label);
                if(face===label)act.textContent=label;
                else{
                    const pic=src=>Object.assign(document.createElement('img'),{src,alt:''}),spark=document.createElement('b');
                    spark.textContent=s==='broken'?'⚡':'⚠️';
                    act.replaceChildren(pic('icons/furniture/'+near.id+'.webp'),spark,pic('../ui/toys/tools.webp'),...(price?['₵ '+price]:[]));
                }
            }
            act.className=s==='ok'?'':s==='worn'?'warn':'bad';
        }
        const cityBtn=document.getElementById('city-act');
        // Целая плита открывается касанием самой плиты: второй вход в рецепты не нужен.
        act.hidden=!near||cooks(near)&&stateOf(near.key)==='ok'||(cityBtn&&!cityBtn.hidden);
        const showFire=!!st.fire&&!spraying&&services.trip?.kind!=='fire';
        if(fireBtn.hidden===showFire){
            fireBtn.hidden=!showFire;
            if(showFire&&fireBtn.parentElement?.id==='top-chips')fireBtn.parentElement.scrollLeft=0;
        }
        const f=st.fire;
        if(f){
            f.t+=dt;f.size=Math.min(1,f.size+dt/90);   // grows slowly, never beyond a small fire
            fireGroup.visible=true;fireGroup.position.set(f.x,f.y,f.z);light.position.set(f.x,f.y+.8,f.z);
            const k=spraying?Math.max(.05,1-spraying.t/3):1;
            flames.forEach((s,i)=>{const ph=(time*1.6+s.userData.seed)%1;const r=.25*f.size;
                s.position.set(Math.sin(s.userData.seed*3)*r,ph*.9*f.size*k,Math.cos(s.userData.seed*5)*r);
                const sc=(.55-.35*ph)*(.6+f.size)*k;s.scale.set(sc,sc*1.4,1);s.material.opacity=1-ph;});
            smoke.forEach(s=>{const ph=(time*.35+s.userData.seed)%1;s.position.set(Math.sin(s.userData.seed)*.3,.6+ph*2.2,Math.cos(s.userData.seed)*.3);const sc=.5+ph*1.4;s.scale.set(sc,sc,1);});
            light.intensity=(1.4+.5*Math.sin(time*23)+.3*Math.sin(time*7))*f.size*k;
        }
        if(spraying&&f){
            spraying.t+=dt;
            const a=spraying.from,b={x:f.x,y:f.y+.3,z:f.z};
            spray.forEach((s,i)=>{const ph=((time*2.2+i/spray.length)%1);s.visible=true;
                s.position.set(a.x+(b.x-a.x)*ph+(Math.random()-.5)*.12,a.y+(b.y-a.y)*ph+Math.sin(ph*Math.PI)*.35,a.z+(b.z-a.z)*ph+(Math.random()-.5)*.12);
                const sc=.15+ph*.45;s.scale.set(sc,sc,1);});
            if(spraying.t>3){
                const {how,finish}=spraying;spraying=null;spray.forEach(s=>s.visible=false);putOut(how);finish?.();
                if(how==='ext'){react?.('smile');
                    services.show('🧯 Потушил!','Молодец! Ты не растерялся и потушил огонь огнетушителем.'+(f.id==='bin'?'':' Осталась только копоть. Прибор теперь нужно починить.'),[['Ура!',()=>services.close(),true]],`<p class="svc-tip">${fireTips[st.tip++%fireTips.length]}</p>`);save();}
            }
        }else if(spraying&&!f){spraying=null;spray.forEach(s=>s.visible=false);}
    }
    const api={update,ignite,igniteBin,binsNear,menu,putOut,
        get fire(){return st.fire;},get extinguishers(){return st.ext;},
        broken:item=>stateOf(keyOf(item))==='broken',worn:item=>stateOf(keyOf(item))==='worn',repairCost,
        fix:item=>repair({...item,key:keyOf(item)},false,true),   // житель уже подошёл (object-acts.js)
        canCook(item){return stateOf(keyOf(item))!=='broken'&&!st.fire;},
        cooked(item){
            const key=keyOf(item);
            st.wear[key]=Math.min(1,wear(key)+applianceInfo[item.id].wear*(.7+Math.random()*.6));save();
        },
        wear(id){const o=list.find(x=>x.key===id||x.id===id);return o?wear(o.key):0;},
        repair(id){const o=list.find(x=>x.key===id||x.id===id);return o?repair(o,true):false;},
        list(){return list.map(o=>({key:o.key,id:o.id,name:applianceInfo[o.id].name,wear:wear(o.key),state:stateOf(o.key)}));},
        setWear(key,w){st.wear[key]=w;save();},giveExtinguisher(){st.ext++;save();}};
    globalThis.Appliances=api;
    if(st.fire){const saved=st.fire;setTimeout(()=>{if(saved===st.fire&&!spraying)alarm.start();},1000);}
    return api;
}
