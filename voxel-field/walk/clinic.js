'use strict';
// Самочувствие героя, больница и скорая.
// Иногда герою становится немножко нехорошо: насморк, усталость или ссадина на коленке
// (споткнулся в лесу). Это не страшно и не опасно: над кнопкой героя появляется значок,
// а вылечиться можно у врача в больнице (₵ 10, бесплатно, если денег мало) или вызвав скорую.
// window.Wellbeing читает «Характер» (mood.js): {state:'well'|'cold'|'tired'|'scrape', label}.
// Питомцев лечат тоже — если в игре есть window.Pets (pets.js).

const clinicPrice=10;          // приём у врача
const clinicKeepCoins=30;      // последние 30 ₵ не трогаем (правило экономики)
const ailments={
    cold:{label:'Нежить',emoji:'🤧',say:'Апчхи! Схоже, у мене нежить.',
        doctor:'Лікар послухав, як ти дихаєш, і дав теплого чаю. Тобі вже краще!',tip:'Одягайся за погодою та мий руки після прогулянки.'},
    tired:{label:'Втома',emoji:'🥱',say:'Час відпочити.',
        doctor:'Ти відпочив у тихій кімнаті та попив води.',tip:'Лягай спати вчасно й роби перерви під час гри.'},
    scrape:{label:'Подряпина',emoji:'🩹',say:'Треба подбати про коліно.',
        doctor:'Медсестра промила подряпину й наклеїла пластир.',tip:'У лісі дивись під ноги й ходи стежками.'},
    bite:{label:'Потрібна допомога',emoji:'🩹',say:'Поклич дорослого й лікаря.',
        doctor:'Лікар обробив ранку й наклав пов’язку. Ти в безпеці.',tip:'Тримайся подалі від води, де є крокодил.'},
};

const Wellbeing=(()=>{
    const KEY='riverside.walk.health.v1';
    let s={state:'well',since:0,play:0,nextRoll:6*60,guard:0};
    try{Object.assign(s,JSON.parse(localStorage.getItem(KEY)||'{}'));}catch{}
    if(!ailments[s.state])s.state='well';
    const subs=new Set();
    const save=()=>{try{localStorage.setItem(KEY,JSON.stringify(s));}catch{}};
    const emit=()=>{for(const f of subs)try{f(api);}catch{}};
    const api={
        get state(){return s.state;},
        get label(){return ailments[s.state]?.label||'';},
        get emoji(){return ailments[s.state]?.emoji||'';},
        get unwell(){return s.state!=='well';},
        get play(){return s.play;},
        // kind: 'cold' | 'tired' | 'scrape' | 'bite'. Does nothing if already unwell or right after a check-up.
        sick(kind,force){
            // Укус крокодила важнее насморка: заменяет лёгкую болезнь.
            if(!ailments[kind]||(s.state!=='well'&&!(kind==='bite'&&s.state!=='bite')))return false;
            if(!force&&s.play<s.guard)return false;
            s.state=kind;s.since=Date.now();save();emit();return true;
        },
        // how: 'doctor' | 'ambulance' | 'rest'. A doctor's check-up keeps colds away for a while.
        cure(how='doctor'){
            const was=s.state;s.state='well';s.guard=s.play+(how==='doctor'?25*60:12*60);save();emit();
            if(was!=='well')try{window.dispatchEvent(new CustomEvent('riverside:joy',{detail:{text:'Я здоров!'}}));}catch{}
            return was;
        },
        checkup(){s.guard=s.play+25*60;save();},
        tick(seconds){
            const before=Math.floor(s.play/15);
            s.play+=seconds;
            if(Math.floor(s.play/15)>before)save();
        },
        roll(){if(s.play<s.nextRoll)return false;s.nextRoll=s.play+(8+Math.random()*7)*60;save();return true;},
        on(f){subs.add(f);return()=>subs.delete(f);},
        info:ailments,
    };
    return api;
})();
globalThis.Wellbeing=Wellbeing;

const shiftPay=globalThis.GameBalance?.jobs?.clinicShift??36;
const shiftWrong=globalThis.GameBalance?.jobs?.clinicWrong??0;
// Сколько заплатят за смену сегодня: верные ответы дороже, после пяти смен в день меньше.
const shiftOffer=(earth,wrong=0)=>{const full=shiftPay-wrong*shiftWrong;return earth.dailyPay?.('clinic',full)??full;};
// A visit in the walkable clinic is transient. Only the final examination
// changes persistent health or coins. Never reuse a stale dialog or target.
function clinicVisits({services,city,earth,health,pets,shift,react,message,player,move,free}){
    let visit=null,release=null;
    const near=(a,b,r)=>Math.hypot(a.x-b.x,a.z-b.z)<r;
    const dispatched=()=>services.trip&&services.trip.phase!=='back';
    const ownsPanel=v=>(services.panel??null)===(v.panel??null);
    const valid=v=>visit===v&&city.room===v.room&&player.id()===v.id&&!dispatched()&&ownsPanel(v);
    function cancel(){
        const v=visit;
        if(!v)return;
        visit=null;
        if(v.view?.k>0)release=v.view;
        v.route?.stop();
        if(v.dialog&&ownsPanel(v))services.close();
    }
    function go(v,station){
        const local=v.room.plan.clinic[station];
        v.goal=v.room.plan.point(local.x,local.z);
        v.station=station;
        v.route=move(v.goal);
    }
    function show(v,title,text,actions){
        const dialog=v.dialog={};
        const box=services.show(title,text,actions.map(([label,action,primary])=>[label,()=>{
            if(!valid(v)||v.dialog!==dialog)return;
            v.dialog=v.panel=null;
            services.close();
            action();
        },primary]));
        v.panel=services.panel;
        // Все кнопки с картинкой — показываем плитками, как в пожарной.
        box?.querySelector('.svc-acts')?.classList.toggle('svc-tiles',actions.every(a=>a[3]));
        box?.querySelectorAll('.svc-acts button').forEach((button,i)=>{
            const art=actions[i][3];
            if(!art)return;
            if(art==='door'){
                button.insertAdjacentHTML('afterbegin','<svg viewBox="0 0 40 40" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 34H8V6h10"/><path d="M17 20h18M29 13l7 7-7 7"/></svg>');
                return;
            }
            const picture=document.createElement('img');
            picture.alt='';
            picture.src=art==='hero'?ResidentChoice.card.portrait:'../ui/toys/'+art+'.webp';
            picture.className='clinic-patient';
            button.prepend(picture);
        });
    }
    function receive(v){
        const fee=health.unwell&&!free()?clinicPrice:0,kind=health.state;
        const others=pets();
        const actions=[];
        function start(station,kind,pet){
            if(visit!==v)return;
            Object.assign(v,{kind,pet,fee:kind==='pet'?0:fee});
            go(v,station);
        }
        if(v.station!=='vet'){
            const label=health.unwell?'Мне к врачу':'Пройти осмотр';
            actions.push([label+(fee?' · ₵ '+fee:' · бесплатно'),()=>start('exam',kind),true,'hero']);
        }
        for(const pet of others){
            actions.push(['Помочь питомцу · '+pet.name,()=>start('vet','pet',pet.id),v.station==='vet',pet.kind==='cat'?'cat':'dog']);
        }
        if(v.station==='counter'){
            actions.push(['Смена помощника врача · ₵ '+shiftOffer(earth),()=>{
                visit=null;shift();
            },false,'ambulance']);
        }
        actions.push(['Закрыть',cancel,false,'door']);
        const title={counter:'Регистратура',exam:'Кабинет врача',vet:'Ветеринар'}[v.station];
        const complaint=health.unwell?health.label+'.':'Можно пройти профилактический осмотр.';
        const text=v.station==='vet'?(others.length?'Кому нужна помощь?':'Больных питомцев нет.'):
            complaint+(fee?' Оплата после осмотра.':'');
        show(v,title,text,actions);
    }
    function complete(v){
        let title='Осмотр завершён',text;
        if(v.kind==='pet'){
            if(!pets().some(p=>p.id===v.pet)||!window.Pets.cure(v.pet))return cancel();
            text='Питомец снова здоров!';
        }else if(v.kind==='well'){
            health.checkup();
            text='Всё отлично! Доктор послушал сердце и пожелал хорошей прогулки.';
        }else{
            const amount=free()?0:v.fee;
            if(amount&&!earth.pay(amount)){
                cancel();message('Не удалось оплатить приём. Попробуй ещё раз.');return;
            }
            const a=ailments[v.kind];
            health.cure('doctor');
            title='Ты здоров!';
            text=a.doctor+(amount?' Сплачено ₵ '+amount+'.':' Прийом безкоштовний.');
        }
        react?.('smile');
        show(v,title,text,[['Спасибо!',cancel,true,'heart'],['Выйти на улицу',()=>{cancel();move(v.room.plan.exit);},false,'door']]);
    }
    function action(room,station='counter'){
        if(visit){cancel();return;}
        if(!room?.plan.clinic||room!==city.room)return;
        if(services.panel)return;
        if(dispatched()){
            message(services.trip.kind==='ambulance'?'Скорая уже вызвана. Дождись врача.':'Дождись вызванной службы.');
            return;
        }
        visit={room,id:player.id()};
        go(visit,station);
    }
    function update(dt,p){
        if(release){
            release.k*=Math.exp(-dt*9);
            if(release.k<.001)release=null;
        }
        const v=visit;
        if(!v)return;
        if(!valid(v)||player.busy())return cancel();
        if(v.dialog){
            if(!near(p,v.goal,.25))cancel();
            return;
        }
        if(v.kind&&v.kind!=='pet'&&v.kind!==health.state)return cancel();
        if(v.route){
            if(!near(p,v.goal,.055)){
                if(!v.route.active())cancel();
                return;
            }
            v.route.stop();v.route=null;
            if(!v.kind)return receive(v);
            v.progress=0;
        }
        if(player.walking()||!near(p,v.goal,.12))return cancel();
        const {plan}=v.room;
        const focus=v.kind==='pet'?plan.clinic.table:plan.clinic.doctor;
        const dest=plan.point(focus.x,focus.z);
        player.face(dest,dt);
        v.progress=Math.min(1,v.progress+dt/3.6);
        if(v.progress>=1)complete(v);
    }
    function view(yaw,pitch){
        const v=visit;
        if(v?.progress==null||v.dialog)return release;
        if(!v.view){
            const {plan,item}=v.room;
            const focus=v.kind==='pet'?plan.clinic.table:plan.clinic.doctor;
            const dest=plan.point(focus.x,focus.z);
            const turn=item.r+Math.PI-(v.kind==='pet'?1.04:.68)-yaw;
            v.view={x:(dest.x-v.goal.x)*.5,z:(dest.z-v.goal.z)*.5,
                yaw:Math.atan2(Math.sin(turn),Math.cos(turn)),pitch:.18-pitch};
        }
        const k=Math.min(1,v.progress*5,(1-v.progress)*5);
        v.view.k=k*k*(3-2*k);
        return v.view;
    }
    return {action,cancel,update,view,
        label:()=>!visit?'Регистратура':visit.progress==null?'Отменить':'Осмотр · отменить',
        get treatment(){return visit?.progress!=null?visit:null;},
        get active(){return !!visit;}};
}

function createClinic(services,{city,earth,message,react,player,move}){
    const W=Wellbeing;
    const coins=()=>earth.family?.coins??0;
    const free=()=>coins()-clinicPrice<clinicKeepCoins;

    // ---------- the badge on screen ----------
    const css=document.createElement('style');css.textContent=`
.svc-acts.svc-tiles{grid-auto-rows:1fr;grid-template-columns:repeat(auto-fit,minmax(120px,1fr))}
.svc-tiles button{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px;min-height:140px;padding:10px 6px;text-align:center}
.svc-tiles button .clinic-patient{width:78px;height:78px;margin:0}
.svc-tiles button img[src*="toys/"]{border-radius:0;object-fit:contain}
.svc-tiles button svg{width:56px;height:56px}
.svc-acts .clinic-patient{width:34px;height:34px;object-fit:cover;border-radius:50%;vertical-align:middle;margin:-5px 9px -5px 0}
#health-badge{position:fixed;z-index:3;left:var(--inset-l,max(10px,env(safe-area-inset-left)));top:calc(var(--top,max(10px,env(safe-area-inset-top))) + 58px);
 display:flex;align-items:center;gap:6px;border:0;border-radius:999px;padding:7px 13px 7px 9px;min-height:40px;background:#fff4d6;color:#5a3d12;
 font:800 14px var(--ui-font,system-ui);box-shadow:0 3px 12px #0002;animation:hb-pulse 2.4s ease-in-out infinite}
#health-badge b{font-size:30px;line-height:1}
@keyframes hb-pulse{50%{transform:scale(1.05)}}
@media (max-width:700px){#health-badge{top:calc(var(--top,max(10px,env(safe-area-inset-top))) + 96px)}}
#health-badge[hidden],body:has(#build-bar:not([hidden])) #health-badge,body.city-dev #health-badge{display:none}`;
    document.head.append(css);
    const badge=document.createElement('button');badge.type='button';badge.id='health-badge';badge.hidden=true;document.body.append(badge);
    function paint(){
        badge.hidden=!W.unwell;
        if(W.unwell){
            badge.innerHTML=`<b aria-hidden="true">${W.emoji}</b>${W.label} · 🩺`;
            badge.setAttribute('aria-label',W.label+'. Як отримати допомогу');
        }
    }
    W.on(paint);paint();
    badge.onclick=()=>ask();

    function hospitals(){return (city.doors||[]).filter(d=>d.b.s==='hospital');}
    function ask(){
        if(!W.unwell||services.panel)return;
        if(city.room?.plan.clinic){
            if(!visits.active)visits.action(city.room);
            return;
        }
        const A=ailments[W.state];
        services.show(A.emoji+' '+A.label,'Ничего страшного! Врачи помогут. Что сделаем?',[
            ['До лікарні',()=>{services.close();
                message(hospitals().length?'Больница в городе: белое здание с красным крестом. Подойди к двери и нажми «Войти».':'В городе пока нет больницы. Вызови скорую через телефон.');},true,'🏥'],
            ['Швидка · 103',()=>{services.close();callAmbulance();},false,'ambulance'],
            ...(W.state==='tired'?[['Відпочити вдома',()=>{services.close();message('Иди домой и поспи — отдых лучше всего помогает от усталости. Можно и к врачу.');},false,'sleep']]:[]),
            ['Пізніше',()=>services.close(),false,'🕓'],
        ]);
    }

    // ---------- the ambulance ----------
    let hero=null;
    function callAmbulance(){
        if(!hero)return;
        if(visits.active){message('Сейчас идёт приём в больнице.');return;}
        services.call('ambulance',hero,done=>{
            if(!W.unwell){
                const pets=sickPets();
                if(pets.length){treatPets(pets,'Врач скорой осмотрел','ambulance',done);return;}
                services.show('🚑 Скорая приехала','Врач осмотрел тебя: ты здоров! Это хорошо. Скорую зовут, только когда кому-то нехорошо, — тогда она успеет к тем, кому нужна помощь.',[['Понятно',()=>{services.close();done();},true]]);
                return;
            }
            const A=ailments[W.state];
            services.progress('🚑 Скорая приехала','Врач скорой помощи осматривает тебя…',2.5,()=>{
                W.cure('ambulance');react?.('smile');
                services.show('💚 Тобі краще!',A.doctor,[['Спасибо, доктор! 👋',()=>{
                    services.close();
                    const pets=sickPets();   // скорая уже здесь: заодно лечит и питомца
                    if(pets.length)treatPets(pets,'Врач скорой осмотрел','ambulance',done);else done();
                },true]],`<p class="svc-tip">${A.tip}</p>`);
            });
        });
    }
    services.onCall('ambulance',callAmbulance);

    // ---------- pets (pets.js) ----------
    function sickPets(){try{return window.Pets?.list?.().filter(p=>p.sick)||[];}catch{return [];}}
    function treatPets(list,who,how,done){
        services.progress('🐾 '+who,'Ветеринар осматривает: '+list.map(p=>p.name).join(', ')+'…',2.5,()=>{
            for(const p of list)try{window.Pets.cure(p.id);}catch{}
            services.show('🐾 Готово!',(list.length>1?'Питомцы здоровы':'Питомец здоров')+'! Корми и гладь его каждый день — тогда он не будет болеть.',[['Ура!',()=>{services.close();done?.();},true]]);
        });
    }

    // ---------- work: a shift as the doctor's helper (3 patients, ₵ 36) ----------

    // Зображення і дія завжди перемішуються разом.
    const patients=[
        ['🤧 У Ані нежить. Що їй дати?', [['Теплий чай','🍵'],['Морозиво','🍦'],['Пластир','🩹']], '🍵 Тепле пиття допомагає при застуді.'],
        ['🚲 Хлопчик подряпав коліно.', [['Промити й наклеїти пластир','🩹'],['Змастити варенням','🍓'],['Нічого не робити','🤷']], '🩹 Ранку промивають і закривають пластирем.'],
        ['🥱 Дідусь утомився на городі.', [['Відпочити та попити води','water'],['Побігати','🏃'],['Випити газованого','🥤']], '💧 Відпочинок і вода допомагають від утоми.'],
        ['🐈 Кошеня чхає і мало їсть.', [['До ветеринара','🩺'],['Дати цукерку','🍬'],['Скупати','🛁']], '🐾 Тварин лікує ветеринар.'],
        ['♨️ Дівчинка обпекла руку об гарячу чашку.', [['Під прохолодну воду','🚰'],['Змастити олією','🧈'],['Подмухати','💨']], '🚰 Поклич дорослого. Опік охолоджують прохолодною проточною водою.'],
        ['😴 Через шум важко заснути.', [['Спокій і відпочинок','sleep'],['Гучна музика','music'],['Ще кави','☕']], '💤 Для сну потрібна тиша.'],
    ];
    function shift(finish=()=>services.close()){
        const order=[...patients].sort(()=>Math.random()-.5).slice(0,3);let i=0,good=0,paid=false;
        const next=()=>{
            if(i>=order.length){
                if(paid)return;
                const full=shiftPay-(order.length-good)*shiftWrong;
                const earned=earth.earnDaily?earth.earnDaily('clinic',full):earth.pay(-full)?full:-1;
                if(earned<0){
                    services.show('Оплата не сохранена','Проверь свободное место и повтори получение зарплаты.',[['Получить зарплату',next,true],['Закрыть',finish]]);
                    return;
                }
                paid=true;react?.('smile');
                try{window.dispatchEvent(new CustomEvent('riverside:joy',{detail:{text:'Я помог доктору!'}}));}catch{}
                services.show('👩‍⚕️ Смена окончена!',`Ты помог ${order.length} пациентам${good===order.length?' и ни разу не ошибся':''}! Доктор говорит спасибо. Заработано ₵ ${earned}.`,[['Ура! 🎉',finish,true]]);return;
            }
            const patient=i,[q,opts,why]=order[i];const right=opts[0];
            const shuffled=[...opts].sort(()=>Math.random()-.5);
            services.show(`🩺 ${i+1} / ${order.length}`,q,shuffled.map(o=>[o[0],()=>{
                if(patient!==i)return;
                i++;if(o===right){good++;services.show('✅ Правильно!',why,[['Далі',next,true,'➡️']]);}
                else services.show('🙂 Почти!',why,[['Далі',next,true,'➡️']]);
            },false,o[1]]));
        };
        next();
    }
    services.boardRow('👩‍⚕️','Помощник врача','больница · помоги 3 пациентам · ₵ '+shiftPay,'Как?',()=>message('Зайди в больницу (белое здание с красным крестом) и выбери «Смена помощника врача».'));

    // ---------- inside the hospital (city.js asks globalThis.cityInside) ----------
    const inside=globalThis.cityInside=globalThis.cityInside||{};
    inside.hospital=(box,leave)=>{
        const A=ailments[W.state],pets=sickPets();
        // Keep the city visit active until the final acknowledgement. Only
        // change the foreground dialog while the resident is being examined.
        const finish=()=>{services.close();leave();};
        // Картинками (дети не читают): к доктору / осмотр, смена помощника врача, питомцы, выйти.
        const tiles=[];
        if(W.unwell)tiles.push({img:'../ui/toys/heart.webp',label:'К доктору',price:free()?0:clinicPrice,coins:free()?null:earth.family?.coins,go:true,onClick:()=>{
            if(!free()&&!earth.pay(clinicPrice)){message('Не получилось оплатить приём.');return;}
            box.close();
            services.progress('🩺 У доктора','Доктор осматривает тебя…',3,()=>{
                W.cure('doctor');react?.('smile');
                services.show('🩺 Ты здоров!',A.doctor,[['Спасибо, доктор! 👋',finish,true]],`<p class="svc-tip">${A.tip}</p>`);
            });
        }});
        else tiles.push({img:'../ui/toys/heart.webp',label:'Осмотр',go:true,onClick:()=>{
            box.close();
            services.progress('🩺 Осмотр','Доктор слушает сердце и смотрит горло…',3,()=>{
                W.checkup();
                services.show('🩺 Всё отлично!','Ты здоров и полон сил. Доктор дал витаминку — теперь простуда тебе какое-то время не страшна.',[['Спасибо! 👋',finish,true]]);
            });
        }});
        tiles.push({img:'../ui/toys/ambulance.webp',label:'Помощник врача',earn:shiftOffer(earth),onClick:()=>{box.close();shift(finish);}});
        if(pets.length)tiles.push({img:'../ui/toys/paw.webp',label:'Полечить питомца: '+pets.map(p=>p.name).join(', '),onClick:()=>{box.close();treatPets(pets,'Ветеринар','doctor',leave);}});
        if(typeof cityInsideTiles==='function')return cityInsideTiles(box,{img:'../ui/toys/ambulance.webp',title:'Больница',note:W.unwell?A.label:'',leave,tiles});
        box.innerHTML='<h2>🏥 Больница</h2><div class="svc-acts" style="display:grid;gap:8px"></div>';
        for(const t of [...tiles,{label:'🚪 Выйти на улицу',onClick:leave}]){
            const b=document.createElement('button');b.type='button';b.textContent=t.label;b.onclick=t.onClick;box.querySelector('.svc-acts').append(b);
        }
        return true;
    };

    const visits=clinicVisits({services,city,earth,health:W,pets:sickPets,shift,react,message,player,move,free});

    // ---------- helping a patient (clinic-life.js) ----------
    // Нажал на пациента: житель подходит и даёт ему стакан воды. Пациент
    // улыбается, над ним сердечко. Монетка — не больше 8 за игровой день.
    const aidKey='riverside.clinic.aid.v1',aidCap=8;
    let aid=null;
    function aidAction(hit){
        if(visits.active)visits.cancel();
        aid?.route?.stop();
        if(!hit?.valid?.())return;
        aid={hit,route:move(hit.spot)};
    }
    function aidReward(){
        let day=0,n=0;
        const today=Math.floor(Date.now()/864e5);
        try{({day,n}=JSON.parse(localStorage.getItem(aidKey))||{});}catch{}
        if(day!==today)n=0;
        if(n>=aidCap)return 0;
        try{localStorage.setItem(aidKey,JSON.stringify({day:today,n:n+1}));}catch{}
        earth.pay?.(-1);
        return 1;
    }
    function aidUpdate(dt,p){
        const a=aid;
        if(!a)return;
        if(!a.hit.valid()||player.busy()){a.route?.stop();aid=null;return;}
        if(a.route){
            if(Math.hypot(p.x-a.hit.spot.x,p.z-a.hit.spot.z)>.3){
                if(!a.route.active())aid=null;
                return;
            }
            a.route.stop();a.route=null;a.t=0;
        }
        if(player.walking()){aid=null;return;}
        player.face(a.hit.face,dt);
        if((a.t+=dt)<.45)return;
        aid=null;
        if(!a.hit.help())return;
        player.gesture?.('pick');
        react?.('smile');
        const coin=aidReward();
        globalThis.Skills?.addXp?.('social',3);
        try{window.dispatchEvent(new CustomEvent('riverside:joy',{detail:{text:coin?'❤️ +₵ 1':'❤️'}}));}catch{}
    }

    // ---------- getting a little unwell ----------
    let lastSay=0,lastHint=0,forestTime=0,lastStep=null;
    // Споткнуться можно только в диком лесу и только идя пешком: не в городе (вместе с новыми
    // кварталами, парком, катком и рынком), не стоя на месте и не на велосипеде, тракторе или в машине.
    const inTown=(x,z)=>Math.hypot(x-60,z-5)<=55||(typeof cityPlan!=='undefined'&&!!cityPlan.inBound?.(x,z));
    const riding=()=>!!(globalThis.walkRide?.riding||globalThis.walkTractor?.driving||globalThis.walkAutos?.active);
    function walking(dt,p){
        const was=lastStep;lastStep={x:p.x,z:p.z};
        return !!was&&dt>0&&!riding()&&Math.hypot(p.x-was.x,p.z-was.z)/dt>.6;
    }
    function update(dt,p){
        hero=p;
        if(document.hidden)return;
        aidUpdate(dt,p);
        visits.update(dt,p);
        W.tick(dt);
        if(visits.active)return;
        const inWild=Math.hypot(p.x+4,p.z-36)>45&&!inTown(p.x,p.z)&&!globalThis.walkAutos?.active&&!globalThis.walkTractor?.driving&&!globalThis.walkRide?.riding&&
            !(typeof raceTrackClear==='function'&&raceTrackClear(p.x,p.z,6));   // на автодроме о корень не споткнёшься
        const onFoot=walking(dt,p);
        if(!inWild)forestTime=0;else if(onFoot)forestTime+=dt;
        if(!W.unwell&&W.roll()){
            // Every 8–15 minutes of play there is a small chance of a cold; tiredness comes from mood.js energy.
            const energy=globalThis.Mood?.energy;
            if(Number.isFinite(energy)&&energy<15&&Math.random()<.5)W.sick('tired');
            else if(Math.random()<.25)W.sick('cold');
        }
        // In the forest one can trip over a root (rarely, and only after walking there a while).
        if(!W.unwell&&forestTime>40&&Math.random()<dt/240){W.sick('scrape');forestTime=0;}
        if(W.unwell&&!city.room?.plan.clinic){
            const now=performance.now()/1000;
            if(now-lastSay>(lastSay?75:2)){lastSay=now;
                message(ailments[W.state].say+(now-lastHint>200?' Натисни на портрет героя, потім на '+W.emoji+'.':''));if(now-lastHint>200)lastHint=now;
                react?.('sad');
            }
        }
    }
    // For checks and for other parts of the game.
    return {update,ask,callAmbulance,shift,aid:aidAction,action:visits.action,cancel:visits.cancel,label:visits.label,view:visits.view,
        get treatment(){return visits.treatment;},get active(){return visits.active;},get height(){return player?.height();}};
}
