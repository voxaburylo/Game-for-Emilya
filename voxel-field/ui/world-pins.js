'use strict';
// Один вид значков над вещами в мире (E3): дверь, машина, грядка, доска, трактор.
// Все — круглые, одного размера (58 px, как .tractor-pin), с картинкой действия, без слов.
// Слово остаётся только в подсказке (title / aria-label) для взрослого и для голоса.
// Рядом показываются не больше трёх ближайших к жителю значков; остальные и те,
// что налезли бы на соседний, прячутся до следующего кадра (класс pin-crowd).
const WorldPins=(()=>{
    const MAX=3,GAP=60;
    // Тот же набор картинок, что у трактора (tractor.js pinIcons), чтобы «сесть» везде выглядело одинаково.
    const ICONS={
        wheel:'<svg viewBox="0 0 40 40" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round"><circle cx="20" cy="20" r="15"/><circle cx="20" cy="20" r="3.5" fill="currentColor"/><path d="M5.5 17h11M23.5 17h11M20 23.5v11"/></svg>',
        door:'<svg viewBox="0 0 40 40" fill="none" stroke="currentColor" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round"><path d="M10 34V6h16v28"/><path d="M4 34h32"/><circle cx="21.5" cy="21" r="1.8" fill="currentColor"/></svg>',
        flag:'<svg viewBox="0 0 48 48"><path d="M12 6v38" stroke="#fff" stroke-width="3.6" stroke-linecap="round"/>'+
            [0,1,2,3].map(r=>[0,1,2,3].map(c=>'<rect x="'+(13.5+c*6.5)+'" y="'+(7+r*5.5)+'" width="6.5" height="5.5" fill="'+((r+c)%2?'#fff':'#1d1d1d')+'"/>').join('')).join('')+'</svg>',
        shop:'<svg viewBox="0 0 40 40" fill="none" stroke="currentColor" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h6l4 19h19l4-14H11"/><circle cx="15" cy="32" r="2.6" fill="currentColor"/><circle cx="29" cy="32" r="2.6" fill="currentColor"/></svg>',
    };
    // Картинка с вывески здания (ui/signs.js) — та же корзинка, крест или тетрадь, что над дверью.
    const pictures=new Map();
    function signPicture(kind,color='#2f6f4f'){
        const key=kind+color;
        if(pictures.has(key))return pictures.get(key);
        let url='';
        try{
            const c=document.createElement('canvas');c.width=c.height=96;
            const g=c.getContext('2d');
            if(g&&globalThis.WalkSigns?.picture?.(g,kind,8,8,80,color))url=c.toDataURL();
        }catch{}
        pictures.set(key,url);return url;
    }
    function inject(){
        if(typeof document==='undefined'||document.getElementById('world-pins-css'))return;
        const css=document.createElement('style');css.id='world-pins-css';css.textContent=`
.world-pin{position:fixed!important;left:0;top:0;z-index:6;width:58px!important;height:58px!important;min-height:0!important;margin:-29px 0 0 -29px!important;
  padding:0!important;border-radius:50%!important;border:3px solid #fff!important;background:#2f7a52!important;color:#fff!important;
  display:grid;place-items:center;box-shadow:0 4px 14px #0005!important;cursor:pointer;touch-action:manipulation;transform:none!important;
  font-size:0!important;white-space:nowrap;bottom:auto!important;right:auto!important}
.world-pin[hidden]{display:none!important}
.world-pin.soft{background:#fbfaf3!important;color:#24302a!important;border-color:#2f7a52!important}
.world-pin svg{width:34px;height:34px}
.world-pin img{width:40px;height:40px;object-fit:contain;pointer-events:none}
.world-pin .pin-badge{position:absolute;left:50%;top:100%;transform:translate(-50%,-6px);background:#fff;color:#24302a;border-radius:999px;
  padding:1px 7px;font:800 12px/16px var(--ui-font,system-ui);box-shadow:0 2px 6px #0003}
.world-pin:active{transform:scale(.9)!important}
/* «Помочь жителю» — один вид везде (город, хутор, заведения): картинка дела и ладошка в уголке. */
.world-pin.help{background:#fbfaf3!important;border-color:#2f7a52!important}
.world-pin.help::after{content:'';position:absolute;right:-6px;bottom:-6px;width:26px;height:26px;border-radius:50%;
  background:#fff url("../ui/toys/cheer.webp") center/20px no-repeat;border:2px solid #2f7a52;box-sizing:border-box}
.world-pin.race{background:#e5553b!important}
body.driving .world-pin.help{display:none!important}
/* Сбор урожая — тот же круг, внутри плод. */
.harvest-pin{width:58px!important;height:58px!important;min-width:58px!important;border-radius:50%!important;border:3px solid #fff!important;
  background:#fbfaf3!important;box-shadow:0 4px 14px #0005!important;padding:6px!important}
.harvest-pin img{width:38px;height:38px;object-fit:contain}
.pin-crowd{visibility:hidden!important;pointer-events:none!important}
body:has(#landscape-menu:not([hidden]),#life-menu[open],#hero-panel:not([hidden]),#goals-panel:not([hidden]),dialog[open],#object-acts) .world-pin{display:none!important}`;
        document.head.append(css);
    }
    const tracked=new Set();
    // el: кнопка; opts: {icon (ключ ICONS) | img (адрес картинки), label, badge, soft, help, race, at:{x,y,z} | null}
    // help:true — значок «Помочь жителю» (картинка дела + ладошка), один на всю игру.
    function set(el,{icon='',img='',label='',badge='',soft=false,help=false,race=false,room=false,at=null}={}){
        inject();
        const key=icon+'|'+img+'|'+badge;
        if(el._pinKey!==key){
            el._pinKey=key;
            el.innerHTML=(ICONS[icon]||(img?'<img alt="" src="'+img+'">':''))+(badge?'<span class="pin-badge">'+badge+'</span>':'');
        }
        el.classList.add('world-pin');el.classList.toggle('soft',!!soft);el.classList.toggle('help',!!help);el.classList.toggle('race',!!race);
        el.classList.toggle('room',!!room);   // комната: дверей и дел мало, видны все, а не три ближних
        if(label&&el.getAttribute('aria-label')!==label){el.setAttribute('aria-label',label);el.title=label;}
        el._pinAt=at;tracked.add(el);
    }
    // Вернуть кнопке обычный вид (например, для короткого сообщения словами).
    function clear(el){
        if(!el.classList.contains('world-pin'))return;
        el.classList.remove('world-pin','soft','help','race','room','pin-crowd');el._pinKey=null;el._pinAt=null;el._pinX=el._pinY=null;el.style.left=el.style.top='';
        tracked.delete(el);
    }
    // Кого оставить: ближние к жителю на экране, не больше MAX, без наложений. Чистая функция для тестов.
    function choose(items,hero,max=MAX,gap=GAP){
        const order=items.map((p,i)=>({...p,i,dist:Math.hypot(p.x-hero.x,p.y-hero.y)-(p.main?1e4:0)})).sort((a,b)=>a.dist-b.dist);
        const keep=[];let n=0;
        for(const p of order){
            if(!p.room&&n>=max)continue;
            if(keep.some(k=>Math.hypot(k.x-p.x,k.y-p.y)<gap))continue;
            keep.push(p);if(!p.room)n++;
        }
        return new Set(keep.map(p=>p.i));
    }
    // Кнопки экрана главнее значков мира: значок не должен лечь под палец на джойстик,
    // прыжок или задания. Места кнопок меняются редко, перечитываем раз в полсекунды.
    const HUD='#pad,#joystick,#jump,#goals-toggle,#hero-toggle,#design,#life-menu summary,#life-menu>summary,#family-bar,#landscape-toggle,#top-chips>*:not(.world-pin),#way-badge,#venue-bar>button';
    let hud=[],hudAt=-1;
    function hudBoxes(now=performance.now()){
        if(hudAt>=0&&now-hudAt<500)return hud;
        hudAt=now;hud=[];
        for(const el of document.querySelectorAll(HUD)){
            const r=el.getBoundingClientRect();
            if(!r.width||!r.height||getComputedStyle(el).visibility==='hidden')continue;
            hud.push(el.id==='pad'?padZone(r,innerHeight):r);
        }
        return hud;
    }
    // Под джойстиком до края экрана пусто: туда сползает большой палец, значкам там не место.
    function padZone(r,H){return {left:r.left,top:r.top,right:r.right,bottom:Math.max(r.bottom,H)};}
    // Круг радиуса r задевает прямоугольник кнопки. Чистая функция для тестов.
    const covers=(boxes,x,y,r=24)=>boxes.some(b=>x>b.left-r&&x<b.right+r&&y>b.top-r&&y<b.bottom+r);
    // Место под верхней кнопкой, которую задел значок; внизу экрана не двигаем. Чистая функция для тестов.
    function below(boxes,x,y,H){
        const b=boxes.filter(q=>covers([q],x,y,31));if(!b.length)return y;
        const bottom=Math.max(...b.map(q=>q.bottom));
        return bottom<H*.4?bottom+33:y;
    }
    // Номера значков, которые не задевают прямоугольники кнопок. Чистая функция для тестов.
    function clearOf(items,boxes,r=24){
        return items.map((_,i)=>i).filter(i=>!covers(boxes,items[i].x,items[i].y,r));
    }
    // Читать места кнопок с экрана дорого: браузер каждый раз пересчитывает страницу (в центре города
    // 3–4 мс на кадр). Значки двигаем каждый кадр, а кого спрятать, решаем раз в PASS мс
    // или сразу, если значок появился, исчез или вышел за край экрана.
    const PASS=120;
    let v=null,passAt=-1e9,passKey='';
    function place(el,x,y){
        x=Math.round(x*10)/10;y=Math.round(y*10)/10;
        if(el._pinX!==x){el._pinX=x;el.style.left=x+'px';}
        if(el._pinY!==y){el._pinY=y;el.style.top=y+'px';}
    }
    function update(camera,hero,size){
        if(typeof document==='undefined')return;
        const W=size?.w??innerWidth,H=size?.h??innerHeight;
        if(!v&&globalThis.THREE)v=new THREE.Vector3();
        const now=performance.now();let key='',each=false,index=0;
        for(const el of tracked){
            if(!el.isConnected){tracked.delete(el);continue;}
            const at=el._pinAt,lead=el.classList.contains('main')||el.classList.contains('room');index++;
            if(at&&el.hidden)continue;
            if(!at&&lead)each=true;                    // такой значок ставит сам хозяин: проверяем каждый кадр
            key+=index+(at?'':'-')+(el.hidden?'h':'');
            if(!at||!v)continue;
            v.set(at.x,at.y,at.z).project(camera);
            const off=v.z<-1||v.z>1||Math.abs(v.x)>1.05||Math.abs(v.y)>1.05;
            const x=Math.max(32,Math.min(W-32,(1+v.x)*W/2)),y=Math.max(40,Math.min(H-32,(1-v.y)*H/2));
            // Главные значки и значки комнаты сразу ставим под верхнюю кнопку, чтобы они не прыгали между проверками.
            place(el,x,lead&&!off?below(hud,x,y,H):y);
            if(off){key+='o';el.classList.add('pin-crowd');}
            el._pinOff=off;
        }
        // Не больше трёх значков рядом: и наши, и значки трактора, и плоды над грядками.
        if(!each&&key===passKey&&now-passAt<PASS)return;
        passAt=now;passKey=key;
        const all=[...document.querySelectorAll('.world-pin,.tractor-pin:not(.loader-exit),.harvest-pin')];
        if(!all.length)return;
        const items=[],els=[],boxes=hudBoxes();
        for(const el of all){
            if(el.hidden||el.closest('[hidden]'))continue;
            const r=el.getBoundingClientRect();
            if(!r.width||!r.height)continue;
            if(el.classList.contains('world-pin')&&el._pinOff)continue;   // вещь за краем экрана: значок спрятан
            const main=el.classList.contains('main'),room=el.classList.contains('room'),x=r.left+r.width/2;let y=r.top+r.height/2;
            // Главный значок (гонки) и значки комнаты не прячем, а опускаем под верхнюю кнопку, на которую они налезли.
            if(main||room){
                const under=below(boxes,x,y,H);
                if(under!==y){y=under;el._pinY=null;el.style.top=y+'px';}
            }
            if(!main&&covers(boxes,x,y)){el.classList.add('pin-crowd');continue;}
            items.push({x,y,main,room});els.push(el);
        }
        let h={x:W/2,y:H/2};
        if(hero&&v){v.set(hero.x,hero.y+1,hero.z).project(camera);h={x:(1+v.x)*W/2,y:(1-v.y)*H/2};}
        // Значок вещи не ложится на кнопки экрана (черника закрывала «Завдання»): такие уже отсеяны выше через covers.
        const keep=choose(items,h);
        els.forEach((el,i)=>el.classList.toggle('pin-crowd',!keep.has(i)));
    }
        // Значок «Помочь жителю»: img — картинка дела (../ui/toys/<имя>.webp), at — над головой.
    const help=(el,{img,label,at})=>set(el,{img,label,at,help:true});
    return {set,help,clear,update,choose,covers,below,clearOf,padZone,signPicture,icons:ICONS,MAX};
})();
globalThis.WorldPins=WorldPins;
