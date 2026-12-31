'use strict';
// Большой карьер: логика без THREE (её проверяют tests/pit-work.test.js).
//   pitRoute()        — круг самосвала: погрузка → подъём → весы → задним ходом к куче → обратно вниз
//   pitLoaderPose(t)  — что делает погрузчик в секунду t одного черпка
//   pitExcavatorPose(t) — экскаватор Hitachi: копает у стены, поворачивает кабину, сыплет в кучу
//   pitJobs           — пять разных работ для игрока, картинки и цены
//   pitDriver(...)    — рейс игрока: погрузка, весы, выгрузка
// Числа мест — quarryPlan (quarry-ground.js), цены — GameBalance.pit (prices.js).
const pitJobs=Object.freeze([
    Object.freeze({id:'truck',img:'icons/quarry/truck.webp',label:'Возити камінь'}),
    Object.freeze({id:'dig',img:'icons/machines/jcb.webp',label:'Копати ковшем'}),
    Object.freeze({id:'blast',img:'icons/quarry/blast.webp',label:'Підірвати скелю'}),
    Object.freeze({id:'fix',img:'../ui/toys/tools.webp',label:'Полагодити стрічку'}),
    Object.freeze({id:'sort',img:'icons/quarry/stones.webp',label:'Сортувати камінці'})
]);
function pitPay(id,own){
    const P=globalThis.GameBalance?.pit||{truck:60,dig:36,blast:32,fix:16,sort:12,own:1.5};
    return Math.round(P[id]*(own?P.own:1));
}
// Ломаная с длинами. Углы сглажены (Чайкин): техника не поворачивает рывком.
function pitLine(points,rounds=2){
    let p=points;
    for(let k=0;k<rounds;k++){
        const q=[p[0]];
        for(let i=1;i<p.length;i++){
            const [a,b]=[p[i-1],p[i]];
            if(i>1)q.push([a[0]*.75+b[0]*.25,a[1]*.75+b[1]*.25]);
            if(i<p.length-1)q.push([a[0]*.25+b[0]*.75,a[1]*.25+b[1]*.75]);
        }
        q.push(p.at(-1));p=q;
    }
    const at=[0];
    for(let i=1;i<p.length;i++)at.push(at[i-1]+Math.hypot(p[i][0]-p[i-1][0],p[i][1]-p[i-1][1]));
    return {points:p,at,length:at.at(-1)};
}
function pitLineAt(line,s){
    const {points:p,at}=line;s=Math.max(0,Math.min(line.length,s));
    let i=1;while(i<p.length-1&&at[i]<s)i++;
    const k=(s-at[i-1])/(at[i]-at[i-1]||1),a=p[i-1],b=p[i];
    return {x:a[0]+(b[0]-a[0])*k,z:a[1]+(b[1]-a[1])*k,yaw:Math.atan2(b[0]-a[0],b[1]-a[1])};
}
// Ближайшая точка линии: на сколько метров по ней уже проехали.
function pitLineNear(line,x,z){
    let best=0,far=Infinity;
    for(let i=1;i<line.points.length;i++){
        const [ax,az]=line.points[i-1],[bx,bz]=line.points[i],dx=bx-ax,dz=bz-az,l2=dx*dx+dz*dz||1;
        const t=Math.max(0,Math.min(1,((x-ax)*dx+(z-az)*dz)/l2)),d=Math.hypot(x-ax-dx*t,z-az-dz*t);
        if(d<far){far=d;best=line.at[i-1]+t*Math.sqrt(l2);}
    }
    return {s:best,off:far};
}
function pitRamp(n=26){
    return Array.from({length:n+1},(_,i)=>{const p=quarryRampAt(i/n),q=quarryPoint(p.a,p.r);return [q.x,q.z];});
}
let pitRoads=null;
function pitRoute(crew=false){
    if(!crew&&pitRoads)return pitRoads;
    const down=pitRamp(),up=[...down].reverse(),Q=quarryPlan,L=Q.load;
    const {x,z}=Q.bay;
    const leave=crew?[[x,z],[407,65],[411,73],[429,73],[435,70]]:[[L.x,L.z],[L.x+.3,62],[428,61],[432,63],[436,68.5]];
    const enter=crew?[[431,80],[428,74],[397,74],[393,70],[395,65],[x,z]]:[[433,81],[427.5,75],[L.x,69],[L.x,L.z]];
    const roads=Object.freeze([
        {id:'up',dir:1,line:pitLine([...leave,[440.5,77],...up,[348,84.6],[340,84],[334.5,81],[Q.scale.x,76],[Q.scale.x,Q.scale.z]],1)},
        {id:'back',dir:-1,line:pitLine([[Q.scale.x,Q.scale.z],[Q.scale.x,83.4]],0)},
        {id:'down',dir:1,line:pitLine([[Q.scale.x,83.4],[333.6,79.5],[337,77.6],[343,79],[350,82.4],...down,[441,79],[438,82],...enter],1)}
    ]);
    if(!crew)pitRoads=roads;
    return roads;
}
// Один черпок погрузчика: 14 секунд. side 0 — носом к куче камня, 1 — к самосвалу.
const pitScoop=14;
function pitLoaderPose(t){
    const S=(a,b)=>{const k=Math.max(0,Math.min(1,(t-a)/(b-a)));return k*k*(3-2*k);};
    const fwd=S(0,2.6)-S(4,6.2)+S(8,9.6)-S(11,12.6);
    return {
        side:S(5.6,8)-S(12,14),
        drive:fwd,                                    // 1 — подъехал вплотную
        arm:S(4.2,8)-S(11.6,13.6),                    // 0 — ковш у земли, 1 — над кузовом
        bucket:-.55*(S(2.6,4)-S(9.6,10.4))+1.15*(S(9.6,10.4)-S(10.9,11.8)),   // <0 подобран, >0 высыпает
        full:t>3&&t<10.2,pour:t>9.9&&t<11
    };
}
// Экскаватор: 17 секунд на ковш. Точки суставов сняты с модели (excavator.glb), метры модели:
// вперёд от оси поворота и вверх от земли. Ноль всех углов — ковш стоит на земле.
const pitExcavator=Object.freeze({time:17,scale:.9,boom:Object.freeze([.66,2.663]),stick:Object.freeze([5.844,4.847]),bucket:Object.freeze([6.499,2.122]),
    edge:Object.freeze([5.31,.23]),heel:Object.freeze([6.98,.08])});
// Где окажется точка ковша при таких углах: [вперёд, вверх].
function pitBucketAt(boom,stick,bucket,point=pitExcavator.edge){
    let [d,h]=point;
    for(const [joint,a] of [['bucket',bucket],['stick',stick],['boom',boom]]){
        const [pd,ph]=pitExcavator[joint],c=Math.cos(a),s=Math.sin(a),x=d-pd,y=h-ph;
        d=pd+x*c+y*s;h=ph-x*s+y*c;
    }
    return [d,h];
}
function pitExcavatorPose(t){
    const S=(a,b)=>{const k=Math.max(0,Math.min(1,(t-a)/(b-a)));return k*k*(3-2*k);};
    const stick=-.42+.67*S(1.6,4.8)-.42*S(8.4,10.4)-.25*S(12.4,15.4);
    const bucket=-.35+.95*S(2.2,5.2)-1.55*S(9.8,11)+.6*S(12.6,14.6);
    // Во время копки стрела держит низ ковша у самой земли, потом поднимает его над кучей.
    let lo=-.6,hi=.6;
    for(let i=0;i<22;i++){
        const m=(lo+hi)/2,low=Math.min(pitBucketAt(m,stick,bucket)[1],pitBucketAt(m,stick,bucket,pitExcavator.heel)[1]);
        if(low>.04)lo=m;else hi=m;
    }
    const up=S(4.6,7.4)-S(13.2,16.6),ready=S(0,1.6)*(1-S(4.6,5));
    return {side:S(6.4,9.4)-S(11.8,15),boom:lo+(-.24-lo)*up-.05*(1-ready)*(1-up),stick,bucket,full:t>3.4&&t<10.6};
}
// Рейс игрока. rig: {x,z,speed,volume,driving}. Возвращает цель и что случилось.
// Большой самосвал не встаёт точно на метку: погрузчик дотянется и так.
const pitReach=7;
function pitDriver({capacity=4}={}){
    let stage='load',weigh=0;
    return {
        get stage(){return stage;},
        update(rig,dt){
            const Q=quarryPlan,near=(p,r)=>Math.hypot(rig.x-p.x,rig.z-p.z)<r,still=Math.abs(rig.speed)<.35;
            if(!rig.driving)return {event:'sit',x:rig.x,z:rig.z};
            if(stage!=='load'&&rig.volume<=0&&stage!=='tip')stage='load';
            if(stage==='load'){
                if(rig.volume>=capacity*.98){stage='weigh';weigh=0;}
                else return {...Q.load,road:'down',event:near(Q.load,pitReach)&&still?'fill':''};
            }
            if(stage==='weigh'){
                // Проехал по весам тихонько — тоже взвесили: точно на них встать трудно.
                weigh=near(Q.scale,5.5)&&Math.abs(rig.speed)<3?weigh+dt:0;
                if(weigh>.9){stage='tip';return {...Q.raw,event:'weighed'};}
                return {...Q.scale,road:'up',event:weigh?'weighing':''};
            }
            const tip=near(Q.raw,10.5)&&still;
            return {...Q.raw,event:tip?'tip':''};
        },
        done(){stage='load';}
    };
}
// Сколько ковшей земли перенёс игрок (передним или задним ковшом JCB): копнул и высыпал в кузов.
function pitDigger(need=.6){
    let last=null,volume=0,dug=0,loaded=0;   // что уже лежало в ковше до работы, не считаем
    return {
        need,
        update({carry,bed}){
            if(carry===null)last=null;else dug+=Math.max(0,carry-(last??carry));
            loaded+=Math.max(0,bed-volume);
            last=carry;volume=bed;
            return {dug:Math.min(1,dug/need),loaded:Math.min(1,loaded/need),done:loaded>=need};
        }
    };
}
// Закладка зарядов: четыре лунки у подошвы южной стены, потом укрытие и кнопка.
function pitHoles(){
    const B=quarryPlan.blast;
    return Array.from({length:B.holes},(_,i)=>quarryPoint(B.from+(B.to-B.from)*i/(B.holes-1),B.r));
}
// Камни для сортировки: размер 0…2, соседние не повторяются больше двух раз.
function pitStones(n=9,random=Math.random){
    const out=[];
    while(out.length<n){
        const k=Math.floor(random()*3)%3;
        if(out.at(-1)===k&&out.at(-2)===k)out.push((k+1)%3);else out.push(k);
    }
    return out;
}
if(typeof module!=='undefined')module.exports={pitJobs};

// Лише за тривалої невдалої спроби рушити. Не переривати роботу ковша,
// стоянку, завантаження або зупинку для огляду.
function pitRescue(){
    let last=null,elapsed=0;
    return (dt,p,intent,vehicle,free)=>{
        if(!intent||!quarryNear(p.x,p.z)||quarryPolar(p.x,p.z).r>56){
            last=null;return null;
        }
        if(!last||vehicle!==last.vehicle||Math.hypot(p.x-last.x,p.z-last.z)>.55){
            last={x:p.x,z:p.z,vehicle};elapsed=0;return null;
        }
        if((elapsed+=dt)<5)return null;
        elapsed=4;
        const road=pitRoute()[0].line;
        let best=null,d=Infinity;
        for(let s=42;s<road.length-36;s+=6){
            const q=pitLineAt(road,s),gap=Math.hypot(q.x-p.x,q.z-p.z);
            if(gap<5||gap>=d||!free(q))continue;
            d=gap;best=q;
        }
        if(best)last=null;
        return best;
    };
}
