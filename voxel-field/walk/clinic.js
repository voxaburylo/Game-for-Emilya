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
    cold:{label:'Насморк',emoji:'🤧',say:'Апчхи! Кажется, я простудился.',
        doctor:'Доктор послушал, как ты дышишь, и дал тёплый чай с мёдом и витамины.',tip:'Совет врача: одевайся по погоде и мой руки после улицы.'},
    tired:{label:'Усталость',emoji:'🥱',say:'Что-то я совсем устал…',
        doctor:'Доктор посмотрел и сказал: ничего страшного, просто нужен отдых. Ты посидел в тихой комнате и выпил воды.',tip:'Совет врача: ложись спать вовремя и делай перерывы.'},
    scrape:{label:'Ссадина',emoji:'🩹',say:'Ой! Споткнулся и поцарапал коленку.',
        doctor:'Медсестра аккуратно промыла царапину и наклеила пластырь. Уже не больно!',tip:'Совет врача: в лесу смотри под ноги и ходи по тропинкам.'},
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
        // kind: 'cold' | 'tired' | 'scrape'. Does nothing if already unwell or right after a check-up.
        sick(kind,force){
            if(!ailments[kind]||s.state!=='well')return false;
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
        tick(seconds){s.play+=seconds;if(Math.floor(s.play)%15===0)save();},
        roll(){if(s.play<s.nextRoll)return false;s.nextRoll=s.play+(8+Math.random()*7)*60;save();return true;},
        on(f){subs.add(f);return()=>subs.delete(f);},
        info:ailments,
    };
    return api;
})();
globalThis.Wellbeing=Wellbeing;

function createClinic(services,{city,earth,message,react}){
    const W=Wellbeing,find=id=>document.getElementById(id);
    const coins=()=>earth.family?.coins??0;
    const free=()=>coins()-clinicPrice<clinicKeepCoins;

    // ---------- the badge on screen ----------
    const css=document.createElement('style');css.textContent=`
#health-badge{position:fixed;z-index:3;left:var(--inset-l,max(10px,env(safe-area-inset-left)));top:calc(var(--top,max(10px,env(safe-area-inset-top))) + 58px);
 display:flex;align-items:center;gap:6px;border:0;border-radius:999px;padding:7px 13px 7px 9px;min-height:40px;background:#fff4d6;color:#5a3d12;
 font:800 14px var(--ui-font,system-ui);box-shadow:0 3px 12px #0002;animation:hb-pulse 2.4s ease-in-out infinite}
#health-badge b{font-size:20px;line-height:1}
@keyframes hb-pulse{50%{transform:scale(1.05)}}
@media (max-width:700px){#health-badge{top:calc(var(--top,max(10px,env(safe-area-inset-top))) + 96px)}}
#health-badge[hidden],body:has(#build-bar:not([hidden])) #health-badge,body.city-dev #health-badge{display:none}`;
    document.head.append(css);
    const badge=document.createElement('button');badge.type='button';badge.id='health-badge';badge.hidden=true;document.body.append(badge);
    function paint(){
        badge.hidden=!W.unwell;
        if(W.unwell)badge.innerHTML=`<b>${W.emoji}</b>${W.label}`;
    }
    W.on(paint);paint();
    badge.onclick=()=>ask();

    function hospitals(){return (city.doors||[]).filter(d=>d.b.s==='hospital');}
    function ask(){
        if(!W.unwell)return;
        const A=ailments[W.state];
        services.show(A.emoji+' '+A.label,'Ничего страшного! Врачи помогут. Что сделаем?',[
            ['🏥 Пойти в больницу',()=>{services.close();
                message(hospitals().length?'Больница в городе: белое здание с красным крестом. Подойди к двери и нажми «Войти».':'В городе пока нет больницы. Вызови скорую через телефон.');},true],
            ['🚑 Вызвать скорую (бесплатно)',()=>{services.close();callAmbulance();}],
            ...(W.state==='tired'?[['😴 Отдохнуть дома',()=>{services.close();message('Иди домой и поспи — отдых лучше всего помогает от усталости. Можно и к врачу.');}]]:[]),
            ['Позже',()=>services.close()],
        ]);
    }

    // ---------- the ambulance ----------
    let hero=null;
    function callAmbulance(){
        if(!hero)return;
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
                services.show('🚑 Готово!',A.doctor.replace('Доктор','Врач скорой'),[['Спасибо, доктор! 👋',()=>{services.close();done();},true]],`<p class="svc-tip">${A.tip}</p>`);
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

    // ---------- work: a shift as the doctor's helper (3 patients, ₵ 18) ----------
    const shiftPay=18;
    const patients=[
        ['У Ани насморк и она чихает. Что ей дать?',['Тёплый чай с мёдом','Мороженое','Пластырь'],'Тёплое питьё помогает при простуде.'],
        ['Мальчик упал с велосипеда и поцарапал коленку.',['Промыть и наклеить пластырь','Намазать вареньем','Ничего не делать'],'Ранку промывают и закрывают пластырем.'],
        ['Дедушка очень устал после огорода.',['Отдохнуть и попить воды','Бегать по лестнице','Пить газировку'],'Усталость лечат отдыхом и водой.'],
        ['Котёнок чихает и плохо ест.',['Показать ветеринару','Дать конфету','Искупать в холодной воде'],'Зверей лечит ветеринар.'],
        ['Девочка обожглась о горячую кружку, чуть-чуть покраснело.',['Подержать под прохладной водой','Помазать маслом','Подуть и забыть'],'Небольшой ожог охлаждают прохладной водой.'],
        ['Тётя не может уснуть, болит голова от шума.',['Тихая комната и отдых','Громкая музыка','Ещё кофе'],'Голове нужен покой и тишина.'],
    ];
    function shift(finish=()=>services.close()){
        const order=[...patients].sort(()=>Math.random()-.5).slice(0,3);let i=0,good=0;
        const next=()=>{
            if(i>=order.length){
                earth.pay(-shiftPay);react?.('smile');
                try{window.dispatchEvent(new CustomEvent('riverside:joy',{detail:{text:'Я помог доктору!'}}));}catch{}
                services.show('👩‍⚕️ Смена окончена!',`Ты помог ${order.length} пациентам${good===order.length?' и ни разу не ошибся':''}! Доктор говорит спасибо. Заработано ₵ ${shiftPay}.`,[['Ура! 🎉',finish,true]]);return;
            }
            const [q,opts,why]=order[i];const right=opts[0];
            const shuffled=[...opts].sort(()=>Math.random()-.5);
            services.show(`👩‍⚕️ Пациент ${i+1} из ${order.length}`,q,shuffled.map(o=>[o,()=>{
                i++;if(o===right){good++;services.show('✅ Правильно!',why,[['Следующий пациент',next,true]]);}
                else services.show('🙂 Почти!','Доктор мягко поправляет: «'+right+'». '+why,[['Понятно, дальше',next,true]]);
            }]));
        };
        next();
    }
    services.boardRow('👩‍⚕️','Помощник врача','больница · помоги 3 пациентам · ₵ '+shiftPay,'Как?',()=>message('Зайди в больницу (белое здание с красным крестом) и выбери «Смена помощника врача».'));

    // ---------- inside the hospital (city.js asks globalThis.cityInside) ----------
    const inside=globalThis.cityInside=globalThis.cityInside||{};
    inside.hospital=(box,leave)=>{
        const A=ailments[W.state],pets=sickPets();
        const price=free()?'бесплатно':'₵ '+clinicPrice;
        // Keep the city visit active until the final acknowledgement. Only
        // change the foreground dialog while the resident is being examined.
        const finish=()=>{services.close();leave();};
        box.innerHTML=`<h2>🏥 Больница</h2><p>${W.unwell?`Добрый день! Регистратура записала тебя к доктору. У тебя: <b>${A.label}</b>.`:'Чистый светлый холл и стойка регистрации. Здесь лечат жителей города и их питомцев.'}</p><div class="svc-acts" style="display:grid;gap:8px"></div>`;
        const acts=box.querySelector('.svc-acts');
        const btn=(label,fn,go)=>{const b=document.createElement('button');b.type='button';b.textContent=label;if(!go){b.style.background='var(--ui-paper-2,#f3efe2)';b.style.color='var(--ui-ink,#22362b)';}b.onclick=fn;acts.append(b);};
        if(W.unwell)btn('🩺 К доктору · '+price,()=>{
            if(!free()&&!earth.pay(clinicPrice)){message('Не получилось оплатить приём.');return;}
            box.close();
            services.progress('🩺 У доктора','Доктор осматривает тебя…',3,()=>{
                W.cure('doctor');react?.('smile');
                services.show('🩺 Ты здоров!',A.doctor,[['Спасибо, доктор! 👋',finish,true]],`<p class="svc-tip">${A.tip}</p>`);
            });
        },true);
        else btn('🩺 Пройти осмотр (бесплатно)',()=>{
            box.close();
            services.progress('🩺 Осмотр','Доктор слушает сердце и смотрит горло…',3,()=>{
                W.checkup();
                services.show('🩺 Всё отлично!','Ты здоров и полон сил. Доктор дал витаминку — теперь простуда тебе какое-то время не страшна.',[['Спасибо! 👋',finish,true]]);
            });
        },true);
        btn('👩‍⚕️ Смена помощника врача · ₵ '+shiftPay,()=>{box.close();shift(finish);});
        if(pets.length)btn('🐾 Полечить питомца ('+pets.map(p=>p.name).join(', ')+')',()=>{box.close();treatPets(pets,'Ветеринар','doctor',leave);});
        btn('🚪 Выйти на улицу',leave);
        return true;
    };

    // ---------- getting a little unwell ----------
    let lastSay=0,lastHint=0,forestTime=0;
    function update(dt,p){
        hero=p;
        if(document.hidden)return;
        W.tick(dt);
        const home=Math.hypot(p.x+4,p.z-36),town=Math.hypot(p.x-60,p.z-5);
        const inWild=home>45&&town>55;
        forestTime=inWild?forestTime+dt:0;
        if(!W.unwell&&W.roll()){
            // Every 8–15 minutes of play there is a small chance of a cold; tiredness comes from mood.js energy.
            const energy=globalThis.Mood?.energy;
            if(Number.isFinite(energy)&&energy<15&&Math.random()<.5)W.sick('tired');
            else if(Math.random()<.25)W.sick('cold');
        }
        // In the forest one can trip over a root (rarely, and only after walking there a while).
        if(!W.unwell&&forestTime>40&&Math.random()<dt/240){W.sick('scrape');forestTime=0;}
        if(W.unwell){
            const now=performance.now()/1000;
            if(now-lastSay>(lastSay?75:2)){lastSay=now;
                message(ailments[W.state].say+(now-lastHint>200?' Нажми на значок '+W.emoji+' слева вверху.':''));if(now-lastHint>200)lastHint=now;
                react?.('sad');
            }
        }
    }
    // For checks and for other parts of the game.
    return {update,ask,callAmbulance,shift};
}
