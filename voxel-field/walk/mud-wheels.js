'use strict';
// Грязь под каждым колесом отдельно (26.12.2026). Раньше грязь тормозила машину целиком, и Нива пролетала
// болотце, не заметив его. Теперь у колеса своя память:
//   w.sunk   — насколько оно сейчас ушло в грязь, м: на ходу не успевает утонуть, медленно — тонет;
//   w.dig    — насколько закопалось само, м: растёт от пробуксовки, пропадает, когда колесо выкатилось из ямки;
//   w.firm   — докопалось до твёрдого, 0…1: сцепление возвращается, поэтому насмерть машина не вязнет;
//   w.caked  — грязь в протекторе, 0…1: забитая шина скользит, быстрое вращение её сбрасывает;
//   w.drag   — сопротивление грязи, м/с² (доля колеса): держит в tyres() (car-physics.js).
// Модель упрощена из «колеса по мягкому грунту» Беккера, как в SCMTerrain из Project Chrono
// (BSD-3, https://github.com/projectchrono/chrono): сопротивление растёт быстрее, чем глубина следа.
// Готовый SCM не взят: он на C++ и считает сетку грунта, для телефона это тяжело.
const MUD={
    deep:.25,      // куда тонет стоящее колесо в болотце, м (в луже на трассе — race)
    race:.09,
    dig:.14,raceDig:.05,   // сколько ещё может вырыть само
    settle:.4,     // за сколько секунд тонет
    float:9,       // на какой скорости, м/с, колесо тонет вдвое меньше
    hold:11,       // сопротивление на полной глубине, м/с²
    drag:.38,      // добавка за скорость (густая жижа), 1/с
    plough:2.6,    // сопротивление вырытой ямки на трассе, м/с²
    clean:20};     // путь по чистой дороге, на котором грязь на шине убывает в e раз, м
// w — колесо cannon-es (slipV, load, omega, radius заполняет tyres()).
// wade — лужа на гоночной грунтовке 0…1 или null; deep — глубина болотца bogDepth, м; soft — мягкость земли 0…1.
// t — tuneOf(car). Возвращает {drop,grip}: на сколько опустить пружину и множитель сцепления.
function mudWheel(w,{wade=null,deep=0,soft=0,v=0,t={},dt,help=0,raceDrag=()=>0}){
    const raced=wade!==null,air=!w.isInContact,m=air?0:raced?wade:Math.min(1,Math.sqrt(Math.max(0,deep)/.3));
    const way=Math.abs(v)*dt,slide=Math.abs(w.slipV||0),rim=Math.abs((w.omega||0)*w.radius),tyre=t.mud??1;
    const most=raced?MUD.raceDig:MUD.dig,ease=(from,to,k)=>from+(to-from)*(1-Math.exp(-k));
    let sunk=w.sunk||0,dig=w.dig||0,firm=w.firm||0,caked=w.caked||0;
    // Широкая зубастая шина стоит на грязи лучше: тонет и роет меньше.
    const wide=.6+.4*Math.min(1.2,tyre),load=Math.max(.3,Math.min(1.8,w.load||1));
    if(!air){
        const rest=(raced?MUD.race:MUD.deep*wide)*m*Math.pow(load,.6)/(raced?1:1+Math.abs(v)/MUD.float);
        sunk=ease(sunk,rest,dt/(rest>sunk?MUD.settle:.18));
        dig+=m*wide*Math.max(0,Math.min(12,slide)-1)*.011*dt;
        dig=Math.min(most*m,dig)*Math.exp(-way/.7);
        // На дне ямки под жижей плотная земля: колесо цепляется за неё.
        const bottom=m>.05&&dig>most*m*.55&&slide>1;
        firm=bottom?Math.min(1,firm+dt/1.8):firm*Math.exp(-way/4-dt*.1);
        const wet=Math.max(m,Math.min(.6,Math.max(0,soft-.36)*1.4));
        if(wet>.05){
            caked=ease(caked,wet,(Math.abs(v)+slide*.5)*dt*.4);
            caked*=Math.exp(-Math.max(0,rim-9)*dt*.05);    // раскрутил колесо — комья слетели
        }else caked*=Math.exp(-Math.max(way,rim*dt)/MUD.clean);
        if(caked<.004)caked=0;
    }
    const full=MUD.deep+MUD.dig,depth=(sunk+dig)/full;
    const base=Math.min(1.4,soft*soft)*7/(1+Math.max(0,Math.abs(v)-3)*.16);   // рыхлая земля и песок, как раньше
    let drag=0;
    if(raced)drag=raceDrag(m,Math.abs(v),Math.min(.75,tyre))+MUD.plough*tyre*m*dig/most;
    else if(m>0)drag=m*tyre*(MUD.hold*Math.pow(depth,1.25)*(1-.8*firm)*(1-.85*help)+MUD.drag*Math.abs(v));
    if(!raced)drag=Math.max(drag,base*tyre*(1-.8*m)*Math.min(1,Math.abs(v)/1.5));
    Object.assign(w,{mud:m,boggy:raced?0:m,sunk,dig,firm,caked,drag:air?0:drag*Math.max(.25,Math.min(2,w.load||1))});
    // Забитый протектор: дорожная шина превращается в гладкую, грязевая сама чистится.
    const slick=1-.3*caked*Math.min(1,tyre)*Math.min(1,m*2);
    // Ниже 16 см брюхо скребёт по кочкам; засевшую машину утоптанная земля приподнимает.
    const drop=Math.min(raced?.13:.16,sunk+dig)*(1-.6*help);
    w.bury=raced?0:Math.max(0,Math.min(.3,(sunk+dig)*(1-.6*help))-drop);   // на сколько ещё погрузить машину на картинке
    return {drop,grip:slick*(1+.8*firm*m)*(1+.6*help*m)};
}
// Засела: газ давят, а машина стоит. Под колёсами понемногу утаптывается (0…1), и она выползает сама, без переноса.
// Раскачка «вперёд — назад» утаптывает намного быстрее, как в жизни.
function mudHelp(car,gas,v,mud,dt){
    const s=car.bogged??={help:0,dir:0};
    if(mud>.2&&Math.abs(gas)>.3&&Math.abs(v)<1.2){
        const dir=Math.sign(gas);
        s.help=Math.min(1,s.help+dt/4.5+(s.dir&&s.dir!==dir?.3:0));s.dir=dir;
    }else if(mud<=.05){s.help=0;s.dir=0;}
    else s.help*=Math.exp(-.12*Math.max(0,Math.abs(v)-1)*dt);
    return s.help;
}
if(typeof module!=='undefined')module.exports={mudWheel,mudHelp,MUD};
