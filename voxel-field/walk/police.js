'use strict';
// Полиция: добрые полицейские помогают жителям.
//  - «Потерялся малыш»: в полиции можно взять задание найти малыша, который отстал от мамы.
//    Над местом, где он ждёт, летает красный шарик. Найди его и отведи в полицию к маме (+₵ 35, prices.js).
//  - Потерялся питомец (если в игре есть window.Pets): полицейский со служебной собакой находит его.
//  - Звонок 102: машина приезжает к тебе; полицейский помогает или рассказывает правило безопасности.
// Никаких преступников и погонь: только помощь и порядок.

const policeReward=globalThis.GameBalance?.jobs?.police??15;
const policeTips=[
    'Переходи дорогу только по зебре и сначала посмотри налево и направо.',
    'Если потерялся — стой на месте, где тебя видно, и попроси помощи у полицейского или продавца.',
    'Выучи свой адрес и телефон родителей. Это очень помогает, если потеряешься.',
    'Не уходи с незнакомыми, даже если они зовут посмотреть щенка или дают конфету.',
    'Вечером гуляй там, где горят фонари, и говори взрослым, куда идёшь.',
];
const lostKids=['Петя','Маша','Ваня','Соня','Миша','Аня'];

function createPolice(services,{city,earth,message,react}){
    const KEY='riverside.walk.police.v1';
    let quest=null;   // {name, stage:'find'|'bring', x, z, at}
    try{quest=JSON.parse(localStorage.getItem(KEY)||'null');}catch{}
    // Отметка о выплате хранится вместе с монетами, даже если старое задание
    // не удалось удалить из его отдельной записи.
    if(quest&&earth.family.policePaidAt!=null&&earth.family.policePaidAt===(quest.at??0))quest=null;
    const save=()=>{try{localStorage.setItem(KEY,JSON.stringify(quest));}catch{}};
    let tip=0,hero=null,retryOutside=false;

    // A red balloon over the place where the child waits (and a soft ring on the ground).
    const group=new THREE.Group();group.visible=false;
    const balloon=new THREE.Mesh(new THREE.SphereGeometry(.32,20,14),new THREE.MeshLambertMaterial({color:0xd8342b,emissive:0x330000}));
    balloon.scale.y=1.18;balloon.position.y=2.6;
    const knot=new THREE.Mesh(new THREE.ConeGeometry(.06,.1,8),balloon.material);knot.position.y=2.18;knot.rotation.x=Math.PI;
    const string=new THREE.Mesh(new THREE.CylinderGeometry(.006,.006,1.4,4),new THREE.MeshBasicMaterial({color:0xeeeeee}));string.position.y=1.45;
    const ring=new THREE.Mesh(new THREE.RingGeometry(.7,.88,40),new THREE.MeshBasicMaterial({color:0xffe08a,side:THREE.DoubleSide,transparent:true,opacity:.8,depthWrite:false}));
    ring.rotation.x=-Math.PI/2;ring.position.y=.12;ring.renderOrder=3;
    group.add(balloon,knot,string,ring);
    city.root?.parent?.add(group);

    const stations=()=>(city.doors||[]).filter(d=>d.b.s==='police');
    function station(p){let best=null,bd=Infinity;for(const d of stations()){const dd=Math.hypot(d.x-p.x,d.z-p.z);if(dd<bd){bd=dd;best=d;}}return best;}
    // Where a lost child might wait: by a bench, the fountain or a lamp in town.
    function hidingPlace(){
        const items=(typeof cityPlan!=='undefined'&&cityPlan.layout?.items)||[];
        const spots=items.filter(o=>['bench','fountain','planter','table'].includes(o.t));
        const o=spots[Math.floor(Math.random()*spots.length)];
        if(!o)return {x:cityPlan.fountain.x+4,z:cityPlan.fountain.z,place:'у фонтана'};
        const away=o.t==='fountain'?4.2:1.4,x=o.x+Math.sin(o.r||0)*away,z=o.z+Math.cos(o.r||0)*away;
        return {x,z,place:{bench:'у лавочки',fountain:'у фонтана',planter:'у клумбы',table:'у столиков кафе'}[o.t]};
    }
    function start(){
        if(quest)return;
        const h=hidingPlace();
        quest={name:lostKids[Math.floor(Math.random()*lostKids.length)],stage:'find',x:h.x,z:h.z,place:h.place,at:Date.now()};save();
        message('🎈 Ищи красный шарик: '+quest.name+' ждёт '+h.place+' в городе.');
    }
    function lostPets(){try{return window.Pets?.list?.().filter(p=>p.lost)||[];}catch{return [];}}
    function findPets(list,done){
        services.progress('🐕 Служебная собака ищет…','Полицейский и его собака Рекс идут по следу: '+list.map(p=>p.name).join(', ')+'…',3,()=>{
            for(const p of list)try{window.Pets.bringHome(p.id);}catch{}
            services.show('🐾 Нашёлся!',(list.length>1?'Питомцы дома':list[0].name+' уже дома')+'! Рекс нашёл по следу. Не оставляй питомца одного на улице надолго.',[['Спасибо! 👮',()=>{services.close();done?.();},true]]);
        });
    }

    // ---------- inside the police station ----------
    const inside=globalThis.cityInside=globalThis.cityInside||{};
    inside.police=(box,leave)=>{
        const pets=lostPets();
        const tiles=[];
        const lost=()=>services.show('🧒 Потерялся малыш','Малыш отстал от мамы в городе. Мама ждёт здесь, в полиции. Найди малыша — над ним красный шарик — и приведи сюда.',[['Иду искать! 🎈',()=>{services.close();start();},true]]);
        if(pets.length)tiles.push({img:'../ui/toys/paw.webp',label:'Потерялся питомец: '+pets.map(p=>p.name).join(', '),go:true,onClick:()=>{leave();findPets(pets);}});
        if(!quest)tiles.push({img:'../ui/toys/map_pin.webp',label:'Найти малыша',earn:policeReward,go:!pets.length,onClick:()=>{leave();lost();}});
        else if(quest.stage==='find')tiles.push({img:'../ui/toys/map_pin.webp',label:quest.name+' ждёт '+quest.place,go:true,onClick:()=>{leave();message('Ищи красный шарик '+quest.place+'.');}});
        tiles.push({img:'../ui/toys/book.webp',label:'Правило',onClick:()=>{leave();services.show('🚦 Полицейский советует',policeTips[tip++%policeTips.length],[['Запомню!',()=>services.close(),true]]);}});
        if(typeof cityInsideTiles==='function')return cityInsideTiles(box,{img:'../ui/toys/police.webp',title:'Полиция',leave,tiles});
        box.innerHTML='<h2>🚓 Полиция</h2><div class="svc-acts" style="display:grid;gap:8px"></div>';
        for(const t of [...tiles,{label:'🚪 Выйти на улицу',onClick:leave}]){
            const b=document.createElement('button');b.type='button';b.textContent=t.label;b.onclick=t.onClick;box.querySelector('.svc-acts').append(b);
        }
        return true;
    };

    // ---------- the 102 call ----------
    function call(){
        if(!hero)return;
        services.call('police',hero,done=>{
            const pets=lostPets();
            if(pets.length){findPets(pets,done);return;}
            if(quest?.stage==='find'){
                services.show('👮 Полиция приехала','Полицейский говорит: «'+quest.name+' ждёт '+quest.place+'. Видишь красный шарик? Иди туда, а мы подождём в участке».',[['Спасибо!',()=>{services.close();done();},true]]);return;
            }
            services.show('👮 Полиция приехала','Всё спокойно! Полицейский рад, что ты заботишься о порядке, и рассказал правило: '+policeTips[tip++%policeTips.length],[['Дякую!',()=>{services.close();done();},true,'wave']]);
        });
    }
    services.onCall('police',call);
    services.boardRow('👮','Помощник полиции','найди потерявшегося малыша · ₵ '+policeReward,'Взять',()=>{
        if(quest){message('🎈 '+quest.name+' уже ждёт '+quest.place+'.');return;}
        services.show('🧒 Потерялся малыш','Малыш отстал от мамы в городе. Мама ждёт в полиции у въезда в город. Найди малыша — над ним красный шарик — и приведи туда.',[['Иду искать! 🎈',()=>{services.close();start();},true]]);
    });

    function update(dt,p){
        hero=p;
        if(!quest){group.visible=false;return;}
        const now=performance.now()/1000;
        let tx=quest.x,tz=quest.z;
        if(quest.stage==='bring'){const d=station(p);if(!d){quest.stage='find';save();return;}tx=d.x+d.ox*1.6;tz=d.z+d.oz*1.6;}
        group.visible=true;
        // In 'bring' the balloon follows the hero: the child holds your hand.
        if(quest.stage==='bring'){group.position.set(p.x+.6,p.y-0.2,p.z);ring.visible=false;}
        else{group.position.set(tx,(typeof cityPlan!=='undefined'?cityPlan.level:p.y)+.05,tz);ring.visible=true;}
        balloon.position.y=2.6+.08*Math.sin(now*2);ring.material.opacity=.55+.3*Math.sin(now*4);
        const d=Math.hypot(p.x-tx,p.z-tz);
        if(retryOutside&&d>=1.8)retryOutside=false;
        if(services.panel)return;
        if(quest.stage==='find'&&d<2){
            quest.stage='bring';save();react?.('smile');
            services.show('🧒 Нашёлся!',quest.name+' сидел '+quest.place+' и ждал. «Я потерял маму…» Не бойся — пойдём в полицию, мама там!',[['Взяти за руку',()=>{services.close();message('Отведи '+quest.name+' в полицию — она у въезда в город, у моста.');},true,'🤝']]);
        }else if(quest.stage==='bring'&&d<1.8&&!retryOutside){
            const previous=earth.family.policePaidAt;
            earth.family.policePaidAt=quest.at??0;
            if(!earth.pay(-policeReward)){
                earth.family.policePaidAt=previous;
                retryOutside=true;message('Не удалось сохранить оплату. Проверь свободное место и подойди к отделению ещё раз.');return;
            }
            const name=quest.name;quest=null;save();group.visible=false;
            react?.('smile');
            try{window.dispatchEvent(new CustomEvent('riverside:joy',{detail:{text:'Я помог найти малыша!'}}));}catch{}
            services.show('💛 Мама нашлась!','Мама крепко обнимает '+name+'. «Спасибо тебе огромное!» Полицейский даёт тебе ₵ '+policeReward+' и значок «Помощник полиции».',[['Ура! 🎉',()=>services.close(),true]]);
        }
    }
    return {update,call,get quest(){return quest;},start};
}
