'use strict';
// Игра разделена на территории, как в «Симс Фриплей» (30.12.2026):
//   home   — свои участки. Сцена маленькая: дом и двор, город не рисуется и не занимает видеокарту;
//   world  — открытый мир: земля и лес подгружаются кусками вокруг героя (frontier.js);
//   city   — город и его кварталы;
//   race   — автодром;
//   quarry — большой карьер.
// Одновременно работает одна территория. Переход — экран загрузки: он закрывает картинку,
// пока уходит старое место и готовится новое. Со своего участка пешком выходят через карту
// (значок карты у края двора), на технике — просто выезжают.
const WorldZones=(()=>{
    const EDGE=6;       // сколько метров вокруг своего участка ещё «дом»
    const JUMP=60;      // перенос дальше этого — тоже через экран загрузки
    // enter — с какого расстояния место начинается, leave — где кончается. Разрыв нужен,
    // чтобы на границе экран загрузки не мигал туда-сюда.
    const reach={city:{enter:9,leave:26},race:{enter:45,leave:70},quarry:{enter:60,leave:80}};
    const rectGap=(r,x,z)=>Math.hypot(Math.max(r.x0-x,0,x-r.x1),Math.max(r.z0-z,0,z-r.z1));
    // lots() — свои участки; city(x,z,m), race(x,z,m), quarry(x,z,m) — «ближе m метров к месту».
    function rules({lots=()=>[],...places}){
        const homeGap=(x,z)=>lots().reduce((d,l)=>Math.min(d,rectGap(l,x,z)),Infinity);
        function at(x,z,now=null){
            const d=homeGap(x,z);
            if(d<=(now==='home'?EDGE:0))return 'home';
            // Пока не вышел из места, оно важнее соседнего.
            if(places[now]?.(x,z,reach[now].leave))return now;
            for(const id of Object.keys(reach))if(places[id]?.(x,z,reach[id].enter))return id;
            return 'world';
        }
        return {at,homeGap};
    }
    // Точка сразу за своим двором, куда герой выходит через карту: сухо, свободно, ближе к дороге.
    function exit({lots,at,free,trail=()=>0,from}){
        let best=null;
        for(const l of lots)for(const m of [EDGE+3,EDGE+7,EDGE+12]){
            const x0=l.x0-m,x1=l.x1+m,z0=l.z0-m,z1=l.z1+m;
            const add=(x,z)=>{
                if(at(x,z)!=='world'||!free(x,z))return;
                const score=Math.hypot(x-from.x,z-from.z)+2*Math.min(20,trail(x,z))+m;
                if(!best||score<best.score)best={x,z,score};
            };
            for(let x=x0;x<=x1;x+=2){add(x,z0);add(x,z1);}
            for(let z=z0;z<=z1;z+=2){add(x0,z);add(x1,z);}
        }
        return best&&{x:best.x,z:best.z};
    }
    return {EDGE,JUMP,reach,rectGap,rules,exit};
})();

// Экран загрузки между территориями: картинка места и бегущий щенок, без слов.
function createZoneCover(){
    const box=document.createElement('div');box.id='zone-cover';box.hidden=true;
    box.setAttribute('role','status');box.setAttribute('aria-label','Завантаження');
    box.innerHTML=`<div class="zone-place" aria-hidden="true"></div>
<div class="valley-load"><div class="valley-track" aria-hidden="true">
<div class="valley-path"><div class="valley-fill"></div></div>
<div class="valley-run"><span class="valley-dog"><i></i></span></div></div></div>`;
    document.body.append(box);
    const place=box.querySelector('.zone-place');
    const pictures={home:'🏡',world:'🌳',city:'🏙️',race:'🏁',quarry:'⛏️'};
    let fade=0;
    return {
        show(id){clearTimeout(fade);place.textContent=pictures[id]||'🌳';box.classList.remove('gone');box.hidden=false;this.step(6);},
        step(percent){box.style.setProperty('--loaded',percent+'%');},
        hide(){this.step(100);box.classList.add('gone');fade=setTimeout(()=>{box.hidden=true;},380);}
    };
}

// Кто сейчас где и переходы. apply(id) прячет и показывает места, prepare(id,step) — async, готовит
// видеокарту. calm() — вокруг героя всё построено.
function createWorldZones({rules,cover=createZoneCover(),apply,calm=()=>true,prepare=async()=>{},begin=()=>{},done=()=>{},
    wait=ms=>new Promise(r=>setTimeout(r,ms)),now=()=>performance.now(),least=900,most=9000}){
    const Z=WorldZones;
    let current=null,busy=false,frozen=false,last=null,edge=0;
    async function go(id){
        busy=true;cover.show(id);
        try{
            begin(id);
            await wait(60);              // экран загрузки должен успеть нарисоваться
            current=id;apply(id);
            const start=now();let quiet=0;
            while(now()-start<most&&(quiet<3||now()-start<least)){
                await wait(100);
                quiet=calm()?quiet+1:0;
                cover.step(Math.min(55,10+(now()-start)/most*90));
            }
            // Пока видеокарта готовит новое место, обычные кадры стоят.
            frozen=true;
            await prepare(id,k=>cover.step(55+Math.round(k*42)));
        }catch(e){console.error('zones',e);}
        finally{frozen=false;busy=false;last=null;cover.hide();done(id);}
    }
    return {
        get current(){return current;},get busy(){return busy;},get frozen(){return frozen;},
        // Первый вход: место уже за общим экраном загрузки игры.
        start(p){current=rules.at(p.x,p.z,'home');apply(current);last={x:p.x,z:p.z};return current;},
        // Вошли с аккаунтом, и сервер назвал дом рядом: игра только что загрузилась, второй экран не нужен.
        settle(p){
            if(busy||last&&Math.hypot(p.x-last.x,p.z-last.z)>Z.JUMP)return;
            const next=rules.at(p.x,p.z,'home');last={x:p.x,z:p.z};
            if(next!==current){current=next;apply(next);}
        },
        // Каждый кадр. Перенос (карта, «Додому», такси) и шаг через границу — одинаково.
        update(p,{hold=false}={}){
            if(busy)return;
            if(hold){last=null;return;}
            const next=rules.at(p.x,p.z,current),far=last&&Math.hypot(p.x-last.x,p.z-last.z)>Z.JUMP;
            // Участок под героем стал своим (ответил сервер, купили землю): он никуда не шёл, экран не нужен.
            const owned=last&&!far&&next==='home'&&next!==current&&rules.homeGap(last.x,last.z)<=0;
            last={x:p.x,z:p.z};
            if(owned){current=next;apply(next);return;}
            // Дом, автодром и карьер загружены целиком: внутри них перенос (на старт гонки) идёт сразу.
            if(next!==current||far&&(next==='world'||next==='city'))go(next);
        },
        // Пешком двор не кончается сам: шаг за край не проходит, скользим вдоль границы.
        fence(x0,z0,x,z){
            if(current!=='home'||busy||rules.homeGap(x,z)<=Z.EDGE||rules.homeGap(x0,z0)>Z.EDGE)return null;
            edge=now();
            if(rules.homeGap(x,z0)<=Z.EDGE)return {x,z:z0};
            if(rules.homeGap(x0,z)<=Z.EDGE)return {x:x0,z};
            return {x:x0,z:z0};
        },
        get atEdge(){return edge>0&&now()-edge<4000;},
        go
    };
}
if(typeof module!=='undefined')module.exports={WorldZones,createWorldZones};
