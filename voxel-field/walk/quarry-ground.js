'use strict';
// Большой карьер за городом (22.12.2026): только форма земли и места, без THREE.
// Эти же числа читают земля (frontier.js), трава и деревья (walk.js), машины и тесты.
// Сам карьер — здания, техника, рабочие и задания — в quarry-world.js.
//
// Яма не круглая: outline(a) чуть вытягивает её, а все радиусы ниже — «приведённые»
// (как будто яма ровно круглая). Внизу большая рабочая площадка, вокруг уступы,
// по стене на пол-оборота спускается дорога. Восточный холм срезан ступенями.
const quarryPlan=Object.freeze({
    pit:Object.freeze({x:412,z:84}),
    floor:5,level:15,
    faces:Object.freeze([[38,8.4],[45,11.7],[52,15]]),   // подошва уступа (радиус) и его верх
    face:1.7,                                            // уступ поднимается за столько метров
    ramp:Object.freeze({from:55,to:33,turn:Math.PI*1.08,half:4.6}),
    yard:Object.freeze({x0:304,x1:346,z0:56,z1:112}),
    road:Object.freeze([[219.6,-20.4],[219.2,-10],[220.2,1],[224,9],[232,12.3],[242,12],[256,10],[284,10],[306,10.5],[322,15],[331,26],[334,38],[334,48],[333,57.5]]),
    path:Object.freeze([[265.4,69.8],[273,67.6],[284,68.5],[294,73],[305,79]]),   // пешком от аллеи города
    dig:Object.freeze({x:410,z:84,r:13}),                // тут игрок копает по-настоящему
    pond:Object.freeze({x:428,z:103,r:6.5}),
    // Двор: весы на въезде, дробилка с бункером, куча под погрузку, доска с работами.
    works:Object.freeze({x:333,z:62.5}),                 // начало координат quarryWorks, повёрнуто на 180°
    scale:Object.freeze({x:333,z:72}),
    raw:Object.freeze({x:333,z:91,r:4.2}),               // сюда самосвалы высыпают камень
    hopper:Object.freeze({x:322,z:71}),
    ready:Object.freeze([[312,86,3.3],[310,95,2.6]]),    // готовый щебень
    board:Object.freeze({x:326,z:99}),
    parking:Object.freeze({x:343,z:95,yaw:Math.PI*.62}), // самосвал для игрока
    jcb:Object.freeze({x:403,z:84,yaw:0}),       // погрузчик для игрока
    bucket:Object.freeze({x:405.47,z:82.08,yaw:0}),      // самосвал под его задним ковшом
    excavator:Object.freeze({x:404,z:57.6,yaw:1.9}),               // Hitachi роет стену и сыплет в ту же кучу
    loader:Object.freeze({x:419,z:66,pile:Object.freeze([412.5,59])}),
    load:Object.freeze({x:425.4,z:65}),                  // тут самосвал встаёт под погрузку
    blast:Object.freeze({box:Object.freeze([400,101]),r:36,from:.42*Math.PI,to:.60*Math.PI,holes:4})
});
const quarrySmooth=t=>{t=Math.max(0,Math.min(1,t));return t*t*(3-2*t);};
// Все точки карьера лежат в этом прямоугольнике: остальному миру проверка ничего не стоит.
const quarryNear=(x,z)=>x>262&&x<512&&z>-18&&z<186;
const quarryOutline=a=>1+.07*Math.sin(2*a+.6)+.045*Math.sin(3*a+2)+.02*Math.sin(5*a);
function quarryPolar(x,z){
    const dx=x-quarryPlan.pit.x,dz=z-quarryPlan.pit.z,a=Math.atan2(dz,dx);
    return {a,r:Math.hypot(dx,dz)/quarryOutline(a)};
}
const quarryPoint=(a,r)=>{const k=r*quarryOutline(a);return {x:quarryPlan.pit.x+Math.cos(a)*k,z:quarryPlan.pit.z+Math.sin(a)*k};};
// Дорога вниз: начинается у двора (запад, угол π) и идёт по северной стене на восток.
function quarryRampAt(t){
    const R=quarryPlan.ramp,a=Math.PI+R.turn*t;
    return {a,r:R.from+(R.to-R.from)*t,y:quarryPlan.level+(quarryPlan.floor-quarryPlan.level)*quarrySmooth(t*.9+.05)};
}
function quarryRampNear(a,r){
    const turn=((a-Math.PI)%(2*Math.PI)+2*Math.PI)%(2*Math.PI);
    // Небольшой заход до начала, чтобы дорога плавно выходила на двор.
    const t=turn>quarryPlan.ramp.turn+.25&&turn>5?(turn-2*Math.PI)/quarryPlan.ramp.turn:turn/quarryPlan.ramp.turn;
    if(t<-.09||t>1.06)return null;
    const p=quarryRampAt(Math.max(0,Math.min(1,t)));
    return {t,d:Math.abs(r-p.r),side:r-p.r,y:p.y};
}
const quarryYardGap=(x,z)=>{const Y=quarryPlan.yard;return Math.hypot(Math.max(Y.x0-x,0,x-Y.x1),Math.max(Y.z0-z,0,z-Y.z1));};
function quarryPathGap(x,z){
    let best=Infinity;const P=quarryPlan.path;
    for(let i=1;i<P.length;i++){
        const [ax,az]=P[i-1],[bx,bz]=P[i],dx=bx-ax,dz=bz-az,t=Math.max(0,Math.min(1,((x-ax)*dx+(z-az)*dz)/(dx*dx+dz*dz)));
        best=Math.min(best,Math.hypot(x-ax-dx*t,z-az-dz*t));
    }
    return best;
}
// Яма и двор: тут не растут деревья, кусты и трава.
function pitClear(x,z,pad=0){
    if(!quarryNear(x,z))return false;
    return quarryYardGap(x,z)<=pad||quarryBrink(x,z)||quarryPolar(x,z).r<60+pad||quarryPathGap(x,z)<1.3+pad;
}
// Полоса между двором и ямой: по ней ездят самосвалы.
const quarryBrink=(x,z)=>x>340&&x<364&&z>58&&z<112;
// Можно ли копать и оставлять кучи.
const quarryDiggable=(x,z)=>quarryNear(x,z)&&Math.hypot(x-quarryPlan.dig.x,z-quarryPlan.dig.z)<quarryPlan.dig.r;
function pitElevation(x,z,y){
    if(!quarryNear(x,z))return y;
    const F=quarryPlan,S=quarrySmooth,{a,r}=quarryPolar(x,z),gap=quarryYardGap(x,z);
    if(r>98&&gap>16&&quarryPathGap(x,z)>5)return y;
    // Дорожка от города сглаживает склон под собой.
    // Кромка: низкие места подняты до двора, холм срезан ступенями по 5 м.
    let h=y;
    const lift=1-S((r-62)/16);
    if(h<F.level)h+=(F.level-h)*lift;
    const step=Math.max(0,(r-57)/9),n=Math.floor(step);
    const terrace=F.level+5.2*(n+S((step-n)*4.2-3.2));
    if(r>56&&r<98){const over=Math.max(0,h-terrace);h-=over*(1-S((r-88)/10));}
    if(gap<16)h+=(F.level-h)*(1-S(gap/16));
    if(r<57){
        h=F.floor;let low=F.floor;
        for(const [edge,top] of F.faces){h+=(top-low)*S((r-edge)/F.face);low=top;}
        // Бровка уступа: мелкие осыпи у подошвы, чтобы стена не была чертёжной.
        const rough=Math.sin(a*23+r)*.5+Math.sin(a*41-1.3*r)*.3;
        for(const [edge] of F.faces){const d=edge-r;if(d>-.4&&d<2.4)h+=Math.max(0,.55+.35*rough)*(1-d/2.4)*S((d+.4)/.5);}
    }
    if(r<62){
        const p=quarryRampNear(a,r);
        if(p){
            const w=1-S((p.d-F.ramp.half)/1.8),ends=S((p.t+.09)/.09)*S((1.06-p.t)/.06);
            h+=(p.y-h)*w*ends;
            // Предохранительный вал вдоль обрыва, как в настоящих карьерах.
            const b=p.side+F.ramp.half+.5;
            if(p.t>.04&&p.t<.86)h+=.75*Math.max(0,1-Math.abs(b)/1.1);
        }
    }
    const P=F.pond,pd=Math.hypot(x-P.x,z-P.z);
    if(pd<P.r+3)h-=1.35*S((P.r+3-pd)/3.5);
    return h;
}
// Что лежит на земле: до 1 — утоптанная земля, 2 — голый камень (шейдер земли в walk.js).
function quarrySoil(x,z){
    const {a,r}=quarryPolar(x,z);
    if(r>57)return quarryYardGap(x,z)<8||r<62||quarryBrink(x,z)||quarryPathGap(x,z)<1.4?1:2;
    if(r<36)return 1;
    const p=quarryRampNear(a,r);
    return p&&p.d<quarryPlan.ramp.half?1:2;
}
