'use strict';
// Скольжение на твёрдой дороге (26.12.2026). Мокрый асфальт, лужи, укатанный снег и грязь на шинах.
// Лужа и снежное пятно, которые видит игрок, — ровно то место, где машина скользит: узор считается одной
// формулой здесь (для колёс) и в шейдере дороги (roadPatchGLSL — город city.js и автодром race-track.js).
// Числа в roadHash целые и небольшие, поэтому видеокарта и процессор получают одно и то же
// (roadMod: обычный mod видеокарты на точном кратном числе может ошибиться на целый шаг).
function roadHash(x,z){
    x=((x%61)+61)%61;z=((z%61)+61)%61;
    return (x*37+z*17+(x*z%61)*13)%101/101;
}
function roadNoise(x,z){
    const i=Math.floor(x),j=Math.floor(z);let u=x-i,v=z-j;u=u*u*(3-2*u);v=v*v*(3-2*v);
    const a=roadHash(i,j),b=roadHash(i+1,j),c=roadHash(i,j+1),d=roadHash(i+1,j+1);
    return a+(b-a)*u+(c+(d-c)*u-a-(b-a)*u)*v;
}
const roadEase=(a,b,x)=>{const t=Math.max(0,Math.min(1,(x-a)/(b-a)));return t*t*(3-2*t);};
// 0…1: puddle — лужа, drift — пятно укатанного снега. Мировые метры.
function roadPatch(x,z){
    const n=roadNoise(x*.21,z*.21)*.7+roadNoise(x*.73,z*.73)*.3;
    return {puddle:roadEase(.62,.69,n),drift:roadEase(.46,.58,1-n)};
}
const roadPatchGLSL=`
float roadMod(float x,float m){return x-m*floor((x+.5)/m);}
float roadHash(vec2 p){p=vec2(roadMod(p.x,61.),roadMod(p.y,61.));return roadMod(p.x*37.+p.y*17.+roadMod(p.x*p.y,61.)*13.,101.)/101.;}
float roadNoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
    return mix(mix(roadHash(i),roadHash(i+vec2(1,0)),f.x),mix(roadHash(i+vec2(0,1)),roadHash(i+vec2(1,1)),f.x),f.y);}
vec2 roadPatch(vec2 p){float n=roadNoise(p*.21)*.7+roadNoise(p*.73)*.3;return vec2(smoothstep(.62,.69,n),smoothstep(.46,.58,1.-n));}
`;
// Что под колесом на твёрдом: film — вода, 0…1; pool — глубокая вода (лужа); snowy — снег.
function roadSurface(x,z,wet,snow){
    const out={film:0,pool:0,snowy:0};
    if(!(wet>.01||snow>.01))return out;
    const p=roadPatch(x,z);
    out.film=Math.min(1,wet*(.6+.4*p.puddle))*(1-.8*Math.min(1,snow));
    out.pool=Math.max(0,wet-.35)/.65*p.puddle*(1-Math.min(1,snow));
    out.snowy=Math.min(1,snow)*(.3+.7*p.drift);   // дорогу чистят: между пятнами только тонкая каша
    return out;
}
// Насколько хуже держит шина, 1 — как на сухом чистом асфальте.
// caked — грязь на протекторе, spilt — грязь на самом асфальте (обе 0…1, mud-wheels.js).
function roadGrip(t,s,speed,caked=0,spilt=0){
    let k=raceTraction(t,s.film,s.snowy,speed);
    // Лужа на скорости: шина всплывает. Рисунок протектора отводит воду, у сликов его нет.
    k*=1-s.pool*roadEase(9,20,Math.abs(speed))*(t.race===1?.6:t.race===2?.5:t.tyre?.3:.42);
    const dirt=1-(1-.18*Math.min(1,caked))*(1-.24*Math.min(1,spilt));
    k*=1-dirt*(1+.7*s.film);
    return Math.max(.26,k);
}
// Скорость соперника в гонке на той же дороге: в повороте решает сцепление, на прямой почти нет.
// Подобрано по кругу игрока (tools/race-laps.cjs, WET=1 и SNOW=.9): в дождь около −6%, в снег около −14%.
function roadPace(wet,snow,bend){
    const q=Math.sqrt(1-Math.max(.15*Math.min(1,wet),.32*Math.min(1,snow)));
    return 1-(1-q)*(.3+.7*Math.min(1,Math.abs(bend)*2.5));
}
// Сцепление колеса для createCarPhysics: пишет в колесо film, pool, snowy и отдаёт множитель.
// roofed(x,z) — под крышей сухо, weather() — {wet,snow}.
function createRoadGrip({weather,roofed=()=>false}){
    return (x,z,t,speed,w)=>{
        const hard=!(w.soft>.02);
        let s=null,k=1;
        if(hard){
            const now=weather(),dry=(now.wet>.01||now.snow>.01)&&roofed(x,z);
            s=roadSurface(x,z,dry?0:now.wet,dry?0:now.snow);
            k=roadGrip(t,s,speed,w.caked||0,globalThis.roadMudAt?.(x,z)||0);
        }
        w.film=s?s.film:0;w.pool=s?s.pool:0;w.snowy=s?s.snowy:0;
        return k;
    };
}
if(typeof module!=='undefined')module.exports={roadPatch,roadPatchGLSL,roadSurface,roadPace,createRoadGrip};
