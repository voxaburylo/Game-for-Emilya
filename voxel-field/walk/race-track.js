'use strict';
// Два асфальтовых кольца, два грунтовых и дрифт (площадка или горный асфальт).
// Одиночный заезд с призраком, три компьютерных соперника или до четырёх игроков в комнате.
// Часть без THREE (её читают frontier.js, тесты и build-скрипты):
//   raceTracks              — трассы: центр-линия, ширина, ворота, старт
//   raceTrackShape(x,z,y)   — рельеф автодрома: луг выровнен, кольцо профилировано, площадка плоская,
//                             у грунтовки своя «дорога» с горкой и трамплином; вызывает frontier.js
//   raceTrackClear(x,z,m)   — тут не растут деревья, кусты и трава (как litterDumpClear)
//   raceTrackAt(x,z)        — {id,half,dist,s} ближайшей трассы или null
// createRaceTrack(THREE,scene,opts) — сами трассы в мире, заезды, призрак, значки сверху.

// Где стоит: трассы нарисованы в своих «чертёжных» координатах и переносятся сюда.
// 20.12: перенесён внутрь карты мира (карта районов — до ±330 м) — к северу от «Дальних лугов»
// (homestead.js d3: x 241–300, z −59…0, их землю не трогаем), за ручьём. Чертёж зеркален по z.
// Ручей отсюда в 20 м южнее, поэтому брода нет (raceDirtDeck сделает его сам, если трасса пересечёт воду).
const racePlace={dx:-150,dz:-215,flip:true};
const racePut=([x,z])=>[x+racePlace.dx,racePlace.flip?racePlace.dz-z:z+racePlace.dz];
const raceArea=(()=>{
    const a=racePut([308,-94]),b=racePut([462,84]);
    return {x0:Math.min(a[0],b[0]),x1:Math.max(a[0],b[0]),z0:Math.min(a[1],b[1]),z1:Math.max(a[1],b[1]),edge:16,base:13};
})();

// Замкнутая кривая Катмулла-Рома через точки, шаг ~1 м. Возвращает точки с s (м от старта).
function raceLoop(points,step=1){
    const n=points.length,out=[];
    for(let i=0;i<n;i++){
        const p0=points[(i-1+n)%n],p1=points[i],p2=points[(i+1)%n],p3=points[(i+2)%n];
        const len=Math.hypot(p2[0]-p1[0],p2[1]-p1[1]),k=Math.max(2,Math.ceil(len/step));
        for(let j=0;j<k;j++){
            const t=j/k,t2=t*t,t3=t2*t;
            const f=(a,b,c,d)=>.5*(2*b+(-a+c)*t+(2*a-5*b+4*c-d)*t2+(-a+3*b-3*c+d)*t3);
            out.push({x:f(p0[0],p1[0],p2[0],p3[0]),z:f(p0[1],p1[1],p2[1],p3[1])});
        }
    }
    let s=0;
    for(let i=0;i<out.length;i++){
        if(i)s+=Math.hypot(out[i].x-out[i-1].x,out[i].z-out[i-1].z);
        out[i].s=s;
    }
    const last=out[out.length-1];
    out.length&&(out.total=s+Math.hypot(out[0].x-last.x,out[0].z-last.z));
    for(let i=0;i<out.length;i++){
        const a=out[(i-1+out.length)%out.length],b=out[(i+1)%out.length],l=Math.hypot(b.x-a.x,b.z-a.z)||1;
        out[i].tx=(b.x-a.x)/l;out[i].tz=(b.z-a.z)/l;
    }
    return out;
}

const raceTracks=(()=>{
    // Грунтовка: вокруг кольца, через горку и трамплин; брод сам появится, если трасса пересечёт ручей.
    const dirt={id:'dirt',kind:'dirt',half:4.2,laps:2,icon:'mud',
        points:[[326,20],[338,48],[360,62],[396,64],[432,52],[446,12],[440,-30],[426,-64],[404,-86],[372,-92],
                [346,-102],[330,-96],[324,-72],[330,-50],[324,-26]].map(racePut),
        // Лужи грязи — доли длины круга, радиус, м.
        puddles:[[.07,5.5],[.13,6.5],[.34,4.8],[.49,6.2],[.72,5],[.86,7]],
        hill:[.33,1.8,26],        // горка: доля круга, высота, полудлина
        rollers:[[84,.42,4],[93,.46,4],[102,.42,4],[446,.44,4],[455,.48,4],[464,.42,4]],
        jump:[.42,1,8],         // трамплин: доля круга, высота кромки, длина въезда
        gates:6};
    // Кольцо: шпилька на западе, длинная прямая на севере — там старт.
    const ring={id:'ring',kind:'asphalt',half:5.2,laps:3,icon:'ring',
        points:[[346,28],[372,32],[402,24],[414,0],[410,-28],[396,-46],[404,-62],[388,-76],[360,-74],[344,-60],
                [356,-40],[346,-24],[338,0]].map(racePut),
        gates:7};
    // Восточный склон: отдельные замкнутые маршруты над поймой, без пересечений.
    const ridge={id:'ridge',kind:'asphalt',half:5.2,laps:2,icon:'ring',gates:9,
        points:[[385,-259],[409,-258],[427,-245],[429,-220],[417,-199],[429,-170],[425,-146],
                [399,-137],[365,-140],[349,-159],[354,-179],[371,-199],[359,-224],[359,-249]]};
    const gravel={id:'gravel',kind:'dirt',half:4.6,laps:3,icon:'mud',gates:8,
        puddles:[[.38,5.5],[.8,5.5]],
        // Бугры во всю ширину: [метры от старта, высота, полдлины]. На скорости машина с них взлетает.
        rollers:[[166,.42,4],[175,.46,4],[184,.42,4],[203,.85,6]],
        points:[[504,-246],[532,-246],[553,-226],[545,-204],[532,-184],[542,-161],[535,-138],
                [501,-132],[469,-148],[476,-175],[462,-200],[470,-236]]};
    const loops=[dirt,ring,ridge,gravel];
    for(const t of loops){
        t.line=raceLoop(t.points);t.length=t.line.total;
        const at=f=>t.line[Math.min(t.line.length-1,Math.floor(f*t.line.length))];
        t.at=at;
        // Ворота поровну по кругу; нулевые — старт/финиш.
        t.gateList=Array.from({length:t.gates},(_,i)=>{const p=at(i/t.gates);return {x:p.x,z:p.z,tx:p.tx,tz:p.tz,s:p.s,i};});
        const s0=t.gateList[0];
        t.start={x:s0.x-s0.tx*9,z:s0.z-s0.tz*9,yaw:Math.atan2(s0.tx,s0.tz)};
        // Второй ряд на изгибе: отмеряем путь по оси дороги, иначе левый слот за поребриком.
        t.grid=[0,1,2,3].map(k=>{
            const target=t.length-(k<2?7:14),side=(k%2?-1:1)*t.half*.45;
            const p=t.line.reduce((a,b)=>Math.abs(b.s-target)<Math.abs(a.s-target)?b:a);
            return {x:p.x-p.tz*side,z:p.z+p.tx*side,yaw:Math.atan2(p.tx,p.tz)};
        });
    }
    for(const t of [dirt,gravel])t.mud=t.puddles.map(([f,r],i)=>{const p=t.at(f);return {x:+p.x.toFixed(1),z:+p.z.toFixed(1),r,seed:2.7+i*1.9};});
    // Дрифт-площадка внутри кольца: круглый асфальт с конусами.
    const [driftX,driftZ]=racePut([376,-8]);
    const drift={id:'drift',kind:'pad',x:driftX,z:driftZ,r:15,laps:0,icon:'drift',time:60};
    drift.start={x:drift.x,z:drift.z-6,yaw:0};   // из середины: в какую сторону ни крути, остаёшься на площадке
    drift.grid=[0,1,2,3].map(k=>({x:drift.x-drift.r+4+(k%2)*3.2,z:drift.z-4+Math.floor(k/2)*8,yaw:0}));
    const slide={...ridge,id:'slide',route:'ridge',laps:0,time:60,icon:'drift'};
    return {dirt,ring,drift,ridge,gravel,slide,loops,list:[...loops,drift]};
})();

// Сетка 8 м: какие точки трасс рядом (быстрый поиск ближайшей точки для рельефа и травы).
const raceGrid=(()=>{
    const C=8,R=20,map=new Map();
    for(const t of raceTracks.loops)t.line.forEach((p,i)=>{
        for(let gx=Math.floor((p.x-R)/C);gx<=Math.floor((p.x+R)/C);gx++)
            for(let gz=Math.floor((p.z-R)/C);gz<=Math.floor((p.z+R)/C);gz++){
                const k=gx+','+gz;let a=map.get(k);if(!a)map.set(k,a=[]);a.push(t.id,i);
            }
    });
    return {C,R,map};
})();
// Колесо спрашивает одну и ту же точку по нескольку раз за кадр (грязь, колея, край дороги) — последний ответ помним.
let raceLast={x:NaN,z:NaN,id:null,hit:null};
function raceNear(x,z,id){
    if(raceLast.x!==x||raceLast.z!==z||raceLast.id!==id)raceLast={x,z,id,hit:raceNearFind(x,z,id)};
    return raceLast.hit;
}
function raceNearFind(x,z,id){
    const a=raceGrid.map.get(Math.floor(x/raceGrid.C)+','+Math.floor(z/raceGrid.C));
    if(!a)return null;
    let best=null,bd=Infinity;
    for(let k=0;k<a.length;k+=2){
        if(id&&a[k]!==id)continue;
        const p=raceTracks[a[k]].line[a[k+1]],d=(x-p.x)**2+(z-p.z)**2;
        if(d<bd){bd=d;best={id:a[k],i:a[k+1]};}
    }
    if(!best)return null;
    // Расстояние до отрезка (а не до точки) — края ленты ровные.
    const L=raceTracks[best.id].line,p=L[best.i],q=L[(best.i+1)%L.length],r=L[(best.i-1+L.length)%L.length];
    const seg=(a,b)=>{const dx=b.x-a.x,dz=b.z-a.z,l2=dx*dx+dz*dz||1,t=Math.max(0,Math.min(1,((x-a.x)*dx+(z-a.z)*dz)/l2));
        return {d:Math.hypot(x-a.x-dx*t,z-a.z-dz*t),s:a.s+t*Math.sqrt(l2)};};
    const u=seg(p,q),v=seg(r,p),m=u.d<v.d?u:v;
    const offset=(z-p.z)*p.tx-(x-p.x)*p.tz;
    return {id:best.id,track:raceTracks[best.id],dist:m.d,offset,s:m.s,i:best.i};
}
function raceTrackAt(x,z){
    const d=raceTracks.drift,pd=Math.hypot(x-d.x,z-d.z);
    if(pd<d.r)return {id:'drift',track:d,dist:0,s:0};
    const n=raceNear(x,z);
    return n&&n.dist<=n.track.half?n:null;
}
// Куда вернуть застрявшую у трассы машину: на середину дороги носом по ходу, чуть впереди.
// Без заезда (id пуст) — туда, куда машина и смотрела.
function raceHome(x,z,yaw,id){
    const n=raceNear(x,z,id);
    if(!n||n.dist>n.track.half+(id?14:4))return [];
    const L=n.track.line;
    return [2,5,8,11,-3,-6].map(k=>{
        const p=L[(n.i+k+L.length)%L.length],back=!id&&Math.sin(yaw)*p.tx+Math.cos(yaw)*p.tz<0;
        return {x:p.x,z:p.z,yaw:Math.atan2(p.tx,p.tz)+(back?Math.PI:0)};
    });
}
// Подъезд: грунтовка от конца дороги «Горный перевал» (63,−120) до грунтовой трассы.
// Открытая линия, не трасса заезда: дойти или доехать без карты. Профиль — сглаженная земля.
const raceSpur=(()=>{
    const pts=[[63,-120],[92,-121],[122,-121],[150,-119],[172,-116],[187,-113]];
    const P=[pts[0],...pts,pts[pts.length-1]],line=[];
    for(let i=1;i<P.length-2;i++){
        const p0=P[i-1],p1=P[i],p2=P[i+1],p3=P[i+2],k=Math.max(2,Math.ceil(Math.hypot(p2[0]-p1[0],p2[1]-p1[1])));
        for(let j=0;j<k;j++){
            const t=j/k,t2=t*t,t3=t2*t,f=(a,b,c,d)=>.5*(2*b+(-a+c)*t+(2*a-5*b+4*c-d)*t2+(-a+3*b-3*c+d)*t3);
            line.push({x:f(p0[0],p1[0],p2[0],p3[0]),z:f(p0[1],p1[1],p2[1],p3[1])});
        }
    }
    const e=pts[pts.length-1];line.push({x:e[0],z:e[1]});
    let s=0;line.forEach((p,i)=>{if(i)s+=Math.hypot(p.x-line[i-1].x,p.z-line[i-1].z);p.s=s;});
    line.forEach((p,i)=>{const a=line[Math.max(0,i-1)],b=line[Math.min(line.length-1,i+1)],l=Math.hypot(b.x-a.x,b.z-a.z)||1;p.tx=(b.x-a.x)/l;p.tz=(b.z-a.z)/l;});
    line.total=s;
    return {id:'spur',kind:'dirt',half:3.4,line,length:s,box:{x0:50,x1:200,z0:-134,z1:-100}};
})();
function raceSpurNear(x,z){
    const S=raceSpur,b=S.box;
    if(x<b.x0||x>b.x1||z<b.z0||z>b.z1)return null;
    const L=S.line;let bi=0,bd=Infinity;
    for(let i=0;i<L.length;i+=3){const d=(x-L[i].x)**2+(z-L[i].z)**2;if(d<bd){bd=d;bi=i;}}
    for(let i=Math.max(0,bi-3);i<=Math.min(L.length-1,bi+3);i++){const d=(x-L[i].x)**2+(z-L[i].z)**2;if(d<bd){bd=d;bi=i;}}
    let best={d:Math.sqrt(bd),s:L[bi].s};
    for(const j of [bi-1,bi]){
        const a=L[j],q=L[j+1];if(!a||!q)continue;
        const dx=q.x-a.x,dz=q.z-a.z,l2=dx*dx+dz*dz||1,t=Math.max(0,Math.min(1,((x-a.x)*dx+(z-a.z)*dz)/l2));
        const d=Math.hypot(x-a.x-dx*t,z-a.z-dz*t);if(d<best.d)best={d,s:a.s+t*Math.sqrt(l2)};
    }
    return {id:'spur',track:S,dist:best.d,s:best.s};
}
// Высота подъезда вдоль линии: земля, сглаженная окном ±18 м, не ниже воды; в конце — высота трассы.
let raceSpurProfile=null;
function raceSpurDeck(s,raw){
    const S=raceSpur,L=S.line;
    if(!raceSpurProfile){
        const n=L.length,h=L.map(p=>raw(p.x,p.z)),out=new Float32Array(n),W=18;
        const water=typeof riverLevel==='number'?riverLevel:4.38;
        for(let i=0;i<n;i++){let a=0,c=0;for(let k=-W;k<=W;k++){const j=i+k;if(j<0||j>=n)continue;a+=h[j];c++;}out[i]=Math.max(water+.5,a/c);}
        // Концы совпадают: начало — с землёй у дороги города, конец — с полотном трассы.
        const nd=raceNear(L[n-1].x,L[n-1].z,'dirt');
        const end=nd?raceDirtDeck(nd.s,(px,pz)=>raceMeadow(raw(px,pz),raceAreaMask(px,pz),pz)):out[n-1];
        const y0=h[0];
        for(let i=0;i<n;i++){const t=L[i].s;out[i]+=(y0-out[i])*raceSmooth(25,0,t);out[i]+=(end-out[i])*raceSmooth(S.length-55,S.length,t);}
        raceSpurProfile=out;
    }
    const P=raceSpurProfile,i=Math.max(0,Math.min(L.length-2,Math.floor(s)));
    // Шаг линии ~1 м: ищем ближайшие точки по s.
    let j=i;while(j>0&&L[j].s>s)j--;while(j<L.length-2&&L[j+1].s<s)j++;
    const t=Math.max(0,Math.min(1,(s-L[j].s)/((L[j+1].s-L[j].s)||1)));
    return P[j]+(P[j+1]-P[j])*t;
}
const raceSmooth=(a,b,x)=>{const t=Math.max(0,Math.min(1,(x-a)/(b-a)));return t*t*(3-2*t);};
// Асфальт и бетон не продавливаются даже при пробуксовке.
function racePavedAt(x,z){
    if(x<raceArea.x0||x>570||z<raceArea.z0||z>-110)return false;
    const {drift}=raceTracks;
    if((x-drift.x)**2+(z-drift.z)**2<=drift.r**2)return true;
    const n=raceNear(x,z,x>330?'ridge':'ring');
    return !!n&&n.dist<=n.track.half+.75;
}
// Метры от линии старта, смещение поперёк, радиусы вдоль/поперёк и высота.
// Внешний край остаётся проезжим. На старте, у трамплина и в броде ям нет.
const raceRoughSpots=[
    [16,-1,2.5,1.6,.14],[21,1.4,2,1.4,-.15],
    [76,.9,2.5,1.55,-.2],[82,-1.1,2.8,1.55,-.17],[91,.7,3.3,2.1,.19],
    [99,-1.6,2,1.55,.12],[171,-1.4,2.5,1.6,-.14],[179,1.3,3.1,1.9,.16],
    [260,1.1,2.2,1.55,-.18],[266,-.8,3.6,2.2,.21],[283,1.4,2.2,1.5,-.13],
    [306,-1,2.4,1.6,.16],[397,.4,2.9,1.85,-.16],[438,1,2,1.55,-.14],
    [447,-1,3.6,2.5,.22],[455,.8,2.6,2.1,.14]
];
function raceRoughness(s,u,rollers=[]){
    let h=0;
    // Бугры-трамплины сходят на нет к самой обочине.
    for(const [at,high,half] of rollers){
        const d=Math.abs(s-at)/half;
        if(d<1)h+=high*(1-d*d)**2*raceSmooth(6,4.3,Math.abs(u));
    }
    for(const spot of raceRoughSpots){
        const ds=s-spot[0];
        if(Math.abs(ds)>=spot[2])continue;
        const r2=(ds/spot[2])**2+((u-spot[1])/spot[3])**2;
        if(r2<1)h+=spot[4]*(1-r2)**2;
    }
    // Поперечная гребёнка между двумя поворотами.
    return h+.04*Math.sin(s*1.86)*raceSmooth(38,30,Math.abs(s-285))*raceSmooth(4,2,Math.abs(u));
}
// Насколько точка внутри автодрома (0 снаружи, 1 глубже края на edge м).
function raceAreaMask(x,z){
    const A=raceArea,inside=Math.min(x-A.x0,A.x1-x,z-A.z0,A.z1-z);
    return raceSmooth(0,A.edge,inside);
}
// Высота дороги грунтовки вдоль круга: сглаженная земля + горка + трамплин + брод.
let raceDirtProfile=null;
function raceDirtDeck(s,natural){
    const t=raceTracks.dirt,L=t.length;
    if(!raceDirtProfile){
        const n=Math.ceil(L),raw=new Float32Array(n),out=new Float32Array(n);
        for(let i=0;i<n;i++){const p=t.at(i/n);raw[i]=natural(p.x,p.z);}
        const W=20;
        for(let i=0;i<n;i++){let a=0;for(let k=-W;k<=W;k++)a+=raw[(i+k+n)%n];out[i]=a/(2*W+1);}
        // Брод: где дорога пересекает ручей, она уходит под воду на ~35 см и плавно выходит.
        const water=typeof riverLevel==='number'?riverLevel:4.38,fords=[];
        for(let i=0;i<n;i++)if(raw[i]<water+.2&&!fords.some(f=>Math.abs(f-i)<12))fords.push(i);
        // Спуск к воде 16%, сколько нужно, пока не встретит дорогу (без ступеньки на конце).
        for(const lo of fords)for(const dir of [-1,1])for(let k=0;k<n/2;k++){
            const i=(lo+dir*k+n)%n,y=water-.35+.16*Math.max(0,k-4);
            if(y>=out[i]&&k>4)break;
            out[i]=Math.min(out[i],y);
        }
        raceDirtProfile={n,out,fords};
    }
    const P=raceDirtProfile,f=((s%L)+L)%L/L*P.n,i=Math.floor(f),a=P.out[i%P.n],b=P.out[(i+1)%P.n];
    let y=a+(b-a)*(f-i);
    const [hf,hh,hl]=t.hill,dh=Math.abs(s-hf*L);
    if(dh<hl)y+=hh*.5*(1+Math.cos(Math.PI*dh/hl));
    // Трамплин: подъём на длине въезда, за кромкой крутой спуск на 3,5 м. Отвесный обрыв сетка земли рвала клочьями.
    const [jf,jh,jl]=t.jump,dj=s-jf*L;
    if(dj>-jl&&dj<=0)y+=jh*raceSmooth(-jl,0,dj)**.8;
    else if(dj>0&&dj<3.5)y+=jh*raceSmooth(3.5,0,dj);
    return y;
}
// Рельеф: вызывается из frontier.js для каждой вершины земли вне долины.
// raw(x,z) — земля без автодрома (нужна, чтобы один раз снять профиль грунтовки).
// Луг вокруг трасс: холмы ниже (остаётся 20%), низины почти не трогаются.
function raceMeadow(y,m,z){
    // Ручей и его низина не засыпаются: вода течёт дальше, грунтовка пересекает её бродом.
    const water=typeof riverLevel==='number'?riverLevel:4.38;
    m*=raceSmooth(water+.8,water+6,y);
    if(!m)return y;
    // Холмы прижаты (остаётся доля k), низины почти не засыпаются (остаётся 80%).
    const k=y<raceArea.base?.8:.2;
    return y+(raceArea.base+(y-raceArea.base)*k-y)*m;
}
// Кольцо не плоское: длинные пологие подъёмы и спуски (до ±1 м, уклон до 5%). Поперёк ровно.
// У площадки дрифта кольцо на её высоте — иначе между ними ступенька.
function raceRingDeck(x,z){
    const d=raceTracks.drift,amp=raceSmooth(d.r+9,d.r+24,Math.hypot(x-d.x,z-d.z));
    return raceArea.base+amp*(.6*Math.sin(x/24+.5)+.5*Math.cos(z/21+1.3));
}
function raceTrackShape(x,z,y,raw){
    y=raceTrackShapeCore(x,z,y,raw);
    const sp=raw&&raceSpurNear(x,z);
    if(sp&&sp.dist<raceSpur.half+10){
        const deck=raceSpurDeck(sp.s,raw),h=raceSpur.half;
        // В начале плавно сходит на нет: там своя дорога города. В конце продолжает трасса.
        const w=raceSmooth(h+Math.max(5,Math.min(10,2.5*Math.abs(deck-y))),h+.6,sp.dist)*raceSmooth(0,8,sp.s)*raceEstateKeep(x,z);
        y+=(deck-y)*w;
    }
    // Бокс (race-life.js): земля под полом ровная, иначе герой и машина проваливались сквозь плиту.
    if(typeof raceLifePit!=='undefined'){
        const P=raceLifePit,dx=x-P.x,dz=z-P.z;
        if(Math.abs(dx)<22&&Math.abs(dz)<22){
            const c=Math.cos(P.yaw),s=Math.sin(P.yaw),u=Math.max(0,Math.abs(dx*c-dz*s)-P.w/2-.8),v=Math.max(0,Math.abs(dx*s+dz*c)-P.d/2-1.6);
            const ring=raceNear(x,z,'ring')?.dist??99;
            y+=(13.2-y)*raceSmooth(9,.4,Math.hypot(u,v))*raceSmooth(raceTracks.ring.half+3,raceTracks.ring.half+5,ring);
        }
    }
    return y;
}
function raceTrackShapeCore(x,z,y,raw){
    const A=raceArea;
    if(x>330&&x<575&&z>-284&&z<-110){
        const n=raceNear(x,z);
        if(!n||n.dist>=19)return y;
        const h=n.track.half,d=n.dist;
        // Вершины вдоль дороги сглажены. Между дорогой и природным рельефом остаётся откос.
        const asphalt=n.id==='ridge';
        const deck=asphalt?14+.056*(-z-152)+1.1*Math.cos(x/23)+.034*raceSmooth(h,0,d)+.047*raceSmooth(1.08,.12,Math.abs(d-h-.28)):
            21+3.1*Math.sin(x/21)+2.7*Math.cos(z/19)+raceRoughness(n.s,n.offset,n.track.rollers)+.07*Math.sin(n.s*1.4)*raceSmooth(24,10,Math.abs(n.s-120));
        return y+(deck-y)*raceSmooth(19,h+3.6,d)*raceEstateKeep(x,z);
    }
    if(x<A.x0-40||x>A.x1+40||z<A.z0-40||z>A.z1+40)return y;
    const keep=raceEstateKeep(x,z);
    if(!keep)return y;
    // Внутри — луг: холмы прижаты к земле, остаются пологие бугры.
    let out=raceMeadow(y,raceAreaMask(x,z),z);
    // Каждая трасса отдельно (не только ближайшая): иначе на границе между ними ступенька.
    const nd=raceNear(x,z,'dirt'),nr=raceNear(x,z,'ring');
    if(nr){
        const d=nr.dist,h=nr.track.half;
        const crown=.034*raceSmooth(h,0,d),kerb=.047*raceSmooth(1.08,.12,Math.abs(d-h-.28));
        out+=(raceRingDeck(x,z)+crown+kerb-out)*raceSmooth(h+9,h+3,d);
    }
    if(nd&&raw){
        const t=nd.track,deck=raceDirtDeck(nd.s,(px,pz)=>raceMeadow(raw(px,pz),raceAreaMask(px,pz),pz));
        // Ближе к кольцу главнее кольцо: склон грунтовки не заходит на асфальт.
        const ringCore=nr?raceSmooth(nr.track.half+3.85,nr.track.half+2.3,nr.dist):0;
        out+=(deck+raceRoughness(nd.s,nd.offset,t.rollers)-out)*raceSmooth(t.half+Math.max(8,Math.min(14,3*Math.abs(deck-out))),t.half+.8,nd.dist)*(1-ringCore);
    }
    const d=raceTracks.drift,dd=Math.hypot(x-d.x,z-d.z);
    if(dd<d.r+8)out+=(A.base-out)*raceSmooth(d.r+8,d.r+1,dd);
    // У самой воды землю не поднимаем: берег ручья остаётся пологим.
    // (Сами дороги — нет: на них свой профиль с бродом.)
    if(out>y){
        const water=typeof riverLevel==='number'?riverLevel:4.38;
        const core=Math.max(nr?raceSmooth(nr.track.half+3.85,nr.track.half+2.3,nr.dist):0,nd?raceSmooth(nd.track.half+3,nd.track.half+.5,nd.dist):0);
        out=y+(out-y)*(core+(1-core)*raceSmooth(water+.2,water+3.5,y));
    }
    return y+(out-y)*keep;
}
// Участки игроков в районах (homestead.js homeEstates) и 4 м вокруг не меняются, дальше — плавно.
function raceEstateKeep(x,z){
    if(typeof homeEstates==='undefined')return 1;
    let k=1;
    for(const e of homeEstates){
        const d=Math.max(e.x0-x,x-e.x1,e.z0-z,z-e.z1);
        if(d<16)k=Math.min(k,raceSmooth(5,16,d));
    }
    return k;
}
function raceTrackClear(x,z,m=0){
    const A=raceArea;
    const sp=raceSpurNear(x,z);
    if(sp&&sp.dist<raceSpur.half+(sp.s>88?4:.9)+m)return true;   // у арки въезда — место для машин проката
    if(x<A.x0-35||x>582||z<A.z0-35||z>A.z1+35)return false;
    const d=raceTracks.drift;
    if(Math.hypot(x-d.x,z-d.z)<d.r+3+m)return true;
    const n=raceNear(x,z);
    return !!n&&n.dist<n.track.half+(n.track.kind==='asphalt'?2.5:.9)+m;
}
if(typeof bogZones!=='undefined')bogZones.push(...raceTracks.dirt.mud,...raceTracks.gravel.mud);
// Глубина грязи на грунтовой трассе, 0…1; null — это не трасса. Одна и та же для игрока (car-physics.js,
// rally) и соперников (race-events.js): грязь держит всех одинаково.
function raceMudAt(x,z){
    return raceDirtAt(x,z)?(typeof bogZoneAt==='function'?bogZoneAt(x,z):0):null;
}
// Край грунтовой трассы для car-physics.js: направление дороги (tx,tz), к середине (ix,iz) и близость края 0…1.
function raceVerge(x,z){
    const n=raceNear(x,z);
    if(!n||n.track.kind!=='dirt'||n.dist>n.track.half+3)return null;
    const p=n.track.line[n.i],off=(z-p.z)*p.tx-(x-p.x)*p.tz,k=-Math.sign(off);
    return {tx:p.tx,tz:p.tz,ix:-p.tz*k,iz:p.tx*k,edge:raceSmooth(n.track.half*.3,n.track.half*.8,Math.abs(off))};
}
// Машина в заезде id прижалась к краю трассы: направление дороги (tx,tz) и к середине (ix,iz) — car-physics.js, rail.
function raceRail(x,z,id){
    const t=raceTracks[id],n=t?.line?raceNear(x,z,t.route||t.id):null;
    if(!n||n.dist<t.half-1.4||n.dist>t.half+4)return null;
    const p=t.line[n.i],k=n.offset>0?-1:1;
    return {tx:p.tx,tz:p.tz,ix:-p.tz*k,iz:p.tx*k};
}
// На сколько метров стойки ворот дальше края дороги. Отбойник: асфальт +1,9, грунт +1,3.
const raceGateSide=t=>t.id==='gate'?1.2:t.kind==='dirt'?1.95:2.5;
// Въезд на автодром: одна арка на подъезде и один значок 🏁 на все гонки (22.12.2026).
// Подъехал или подошёл — нажал — выбрал гонку картинкой; после заезда машина возвращается сюда же.
const raceGate=(()=>{
    const L=raceSpur.line,at=s=>L.reduce((a,b)=>Math.abs(b.s-s)<Math.abs(a.s-s)?b:a);
    const spot=(s,off=0)=>{const p=at(s);return {x:p.x-p.tz*off,z:p.z+p.tx*off,tx:p.tx,tz:p.tz,yaw:Math.atan2(p.tx,p.tz)};};
    return {...spot(108),near:24,spot,
        back:spot(90),      // сюда возвращается машина: перед аркой, носом к ней
        arrive:spot(92),   // сюда приходят с карты (districts.js)
        lot:[spot(101,-4.6),spot(101,4.6)]};
})();
// Прокат (street-cars.js): Нива для грязи и хэтчбек для асфальта. Бесплатно, для всех.
// Стоят перед аркой по обе стороны дороги; кто пришёл пешком, садится в них сам, выбрав гонку.
function raceRentals(){
    const [a,b]=raceGate.lot;
    return [{key:'race-rent-dirt',model:'niva',rent:true,x:a.x,z:a.z,rot:a.yaw,hw:.86,hd:1.86},
        {key:'race-rent-ring',model:'hatchback',rent:true,x:b.x,z:b.z,rot:b.yaw,hw:1.025,hd:1.915}];
}
// Прокатная Нива — на таких же грязевых шинах, как у соперников: шансы равные.
const raceRentalTune=model=>model==='niva'?{tyre:2,lift:1,drive:1}:{};
const raceRentalFor=t=>t.kind==='dirt'?'niva':'hatchback';
// Место людей и машин: сюда не заходят дикие звери (walk.js settled). Все пять трасс, прокат и подъезд.
function raceWildFree(x,z){
    const A=raceArea,e=A.edge;
    if(x>A.x0-e&&x<A.x1+e&&z>A.z0-e&&z<A.z1+e)return true;
    if((raceSpurNear(x,z)?.dist??99)<14)return true;
    return x>330&&(raceNear(x,z)?.dist??99)<18;
}
// Для earth.js: грунтовка автодрома — мягкая дорога (колея от колёс, как на грунтовках города).
// wet — сырость 0…1: в лужах-болотцах 1 (вязнет), между ними разная.
function raceDirtAt(x,z){
    const A=raceArea;
    const sp=raceSpurNear(x,z);
    if(sp&&sp.dist<=raceSpur.half+.45&&sp.s>4)return {wet:.22+.1*Math.sin(sp.s*.09),race:true};
    if(x<A.x0-30||x>582||z<A.z0-30||z>A.z1+30)return null;
    const n=raceNear(x,z,x>330?'gravel':'dirt');
    if(!n||n.dist>n.track.half+.45)return null;
    const bog=typeof bogZoneAt==='function'?bogZoneAt(x,z):0;
    if(n.id==='gravel')return {wet:Math.max(bog,.16+.1*Math.cos(n.s*.13)),race:true};
    return {wet:Math.max(bog,.38+.22*Math.sin(n.s*.06)+.1*Math.sin(n.s*.23+1)),race:true};
}

// ---------- в мире ----------
function createRaceTrack(T,scene,{ground,texture,collision,autos,earth,riverLevel:water=4.38,onFoot=null,tyres=null}){
    const root=new T.Group();root.name='race-track';scene.add(root);
    const {dirt,ring,drift,ridge,gravel}=raceTracks;
    const A=raceArea,near=p=>p.x>A.x0-60&&p.x<610&&p.z>A.z0-70&&p.z<A.z1+60;
    const dirtBands=[],mires=[];
    let layer=root,rutRevision=null;
    // Колея на грунтовке: как дороги города (city.js roadTerrainUpdater) — после каждого
    // сохранения колеи пересчитать высоту и цвет ленты в тронутом прямоугольнике.
    function followRuts(){
        if(!dirtBands.length||!earth)return;
        const rev=earth.wildRevision+'/'+earth.terrainRevision;
        if(rev===rutRevision)return;
        const first=rutRevision===null;rutRevision=rev;
        const box=first?null:earth.wildBounds;
        for(const dirtBand of dirtBands)refreshBand(dirtBand,box);
        for(const m of mires)refreshMire(m.geometry,box);
    }
    // Наклон только у тронутой вершины: пересчёт всей ленты на каждую колею давал рывки.
    function tilt(g,i,x,z){
        const nx=ground(x-.6,z)-ground(x+.6,z),nz=ground(x,z-.6)-ground(x,z+.6),l=Math.hypot(nx,1.2,nz);
        g.attributes.normal.setXYZ(i,nx/l,1.2/l,nz/l);
    }
    function refreshMire(g,box){
        const pos=g.attributes.position,col=g.attributes.color;let changed=false;
        for(let i=0;i<pos.count;i++){
            const x=pos.getX(i),z=pos.getZ(i);
            if(box&&(x<box.x0-1||x>box.x1+1||z<box.z0-1||z>box.z1+1))continue;
            const y=ground(x,z)+.07;
            // Продавленная колея темнее и ниже, поэтому видна и в жиже.
            const k=1-Math.min(.62,(earth.rutAt?.(x,z)||0)*7);
            if(Math.abs(pos.getY(i)-y)>.002||Math.abs(col.getX(i)-k)>.01){pos.setY(i,y);col.setXYZ(i,k,k,k);tilt(g,i,x,z);changed=true;}
        }
        if(changed)pos.needsUpdate=col.needsUpdate=g.attributes.normal.needsUpdate=true;
    }
    // У кромки трамплина земля ломается круто, между вершинами она выше ленты — там лента лежит с запасом.
    const lip=dirt.at(dirt.jump[0]),lipLift=(x,z)=>.09*raceSmooth(9,4,Math.hypot(x-lip.x,z-lip.z));
    function refreshBand(dirtBand,box){
        const g=dirtBand.geometry,pos=g.attributes.position,col=g.attributes.color,tone=g.userData.tone;
        let changed=false;
        for(let i=0;i<pos.count;i++){
            const x=pos.getX(i),z=pos.getZ(i);
            if(box&&(x<box.x0-1||x>box.x1+1||z<box.z0-1||z>box.z1+1))continue;
            const y=ground(x,z)+.04+lipLift(x,z),d=earth.rutAt?.(x,z)||0,k=1-Math.min(.55,d*11);
            if(Math.abs(pos.getY(i)-y)<.002&&Math.abs(col.getY(i)-tone[i*3+1]*k)<.004)continue;
            pos.setY(i,y);col.setXYZ(i,tone[i*3]*k,tone[i*3+1]*k,tone[i*3+2]*k*.95);tilt(g,i,x,z);changed=true;
        }
        if(changed)pos.needsUpdate=col.needsUpdate=g.attributes.normal.needsUpdate=true;
    }
    // Лента по земле (как дороги города): ряд вершин каждые ~0,6 м поперёк и 1 м вдоль.
    function band(line,from,to,lift,material,uv,closed=true,colors=null){
        const across=Math.max(1,Math.ceil((to-from)/.6)),row=across+1,pos=[],uvs=[],idx=[],col=[];
        const n=line.length+(closed?1:0);
        for(let i=0;i<n;i++){
            const p=line[i%line.length];
            for(let c=0;c<=across;c++){
                let s=from+(to-from)*c/across;
                // Неровная обочина грунтовки, без ступеней и разрыва на стыке круга.
                if(uv==='dirt'&&(c===0||c===across))
                    s+=(c?1:-1)*.3+.22*Math.sin(p.x*.92+p.z*.61+c)+.12*Math.cos(p.z*.83-p.x*.57);
                const x=p.x-p.tz*s,z=p.z+p.tx*s;
                pos.push(x,ground(x,z)+lift+(uv==='dirt'?lipLift(x,z):0),z);
                if(uv==='shoulder')uvs.push(x/2.7,z/2.7);else if(uv==='world')uvs.push(x/7,z/7);else if(uv==='dirt')uvs.push(s/4.5,(i<line.length?p.s:line.total)/4.5);else uvs.push(c/across,(i<line.length?p.s:line.total)/uv);
                if(colors){col.push(...colors(p,i,c,across));if(uv==='dirt')col.push(c===0||c===across?0:1);}   // край тает в траву
            }
            if(i)for(let c=0;c<across;c++){const k=i*row+c,q=k-row;idx.push(q,q+1,k,q+1,k+1,k);}
        }
        const g=new T.BufferGeometry();
        g.setAttribute('position',new T.Float32BufferAttribute(pos,3));g.setAttribute('uv',new T.Float32BufferAttribute(uvs,2));
        if(colors)g.setAttribute('color',new T.Float32BufferAttribute(col,uv==='dirt'?4:3));
        g.setIndex(idx);g.computeVertexNormals();
        const m=new T.Mesh(g,material);m.receiveShadow=true;if(uv==='dirt')m.renderOrder=-1;layer.add(m);return m;
    }
    // Снег (weather.js patchGround) поднимает землю до 7 см — ленты трасс поднимаются вместе с ним,
    // иначе снег проступает сквозь асфальт белыми пятнами. (Покрытия ниже делают то же в своей вставке.)
    const snowLift=m=>{m.onBeforeCompile=shader=>{
        const u=globalThis.WorldWeather?.uniforms?.wxSnow;if(!u)return;
        shader.uniforms.wxSnow=u;
        shader.vertexShader='uniform float wxSnow;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n\ttransformed.y+=wxSnow*.09;');
    };m.customProgramCacheKey=()=>'race-snow';return m;};
    const lambert=o=>snowLift(new T.MeshLambertMaterial({polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1,...o}));
    // Покрытия Poly Haven (CC0): асфальт гоночной трассы asphalt_track, грязь с колеями muddy_tracks,
    // старый асфальт road_damaged_clean на площадке дрифта; у всех карта неровностей (normalMap).
    // Пятна, накатанная тёмная колея и светлые сухие края — цветом вершин, чтобы не было однообразно.
    const dirtMat=lambert({vertexColors:true,transparent:true,depthWrite:false}),shoulderMat=lambert({vertexColors:true});
    const pavement=()=>new T.MeshStandardMaterial({roughness:.84,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2});
    const asphaltMat=pavement(),padMat=pavement();
    asphaltMat.vertexColors=true;
    // Цвет и отражение меняются одновременно со сцеплением. Материал не пересобирается.
    function wetRoad(){
        const wx=globalThis.WorldWeather?.uniforms,wet=wx?.wxWet.value||0,snow=wx?.wxSnow.value||0;
        for(const m of [asphaltMat,padMat]){
            m.roughness=.84-.36*wet;
            m.color.setScalar(1-.34*wet);   // лужи и снег пятнами — в шейдере ниже
        }
    }
    // Резкие стыки краски даже на длинных сегментах кривой.
    const curbMap=canvasTex(64,256,(g,w,h)=>{
        g.fillStyle='#e5ded0';g.fillRect(0,0,w,h);
        g.fillStyle='#bf382d';g.fillRect(0,0,w,h/2);
        g.fillStyle='#29252688';g.fillRect(0,0,w,3);g.fillRect(0,h/2,w,3);
        for(let i=0;i<200;i++){g.fillStyle=i%2?'#47372930':'#fff1';g.fillRect((i*97.13)%w,(i*13.57)%h,1,3);}
    });
    curbMap.wrapT=T.RepeatWrapping;
    const curbMat=lambert({map:curbMap,polygonOffsetFactor:-3,polygonOffsetUnits:-3});
    // Контакт кузова с дорогой без второй карты теней. В локальных осях машины,
    // так что тень повторяет профиль ленты и ослабевает при отрыве на трамплине.
    const carPos={value:new T.Vector3(0,0,0)},carAxes={value:new T.Vector4(1,0,1,2)};
    const opponents={value:Array.from({length:3},()=>new T.Vector4(0,0,0,0))};
    for(const mat of [asphaltMat,padMat,dirtMat,curbMat,shoulderMat]){
        mat.onBeforeCompile=sh=>{
            sh.uniforms.rivals=opponents;sh.uniforms.carPos=carPos;sh.uniforms.carAxes=carAxes;
            // Снег поднимает землю (weather.js patchGround, до 7 см) — лента поднимается вместе с ним.
            sh.uniforms.wxSnow=globalThis.WorldWeather?.uniforms?.wxSnow||{value:0};
            sh.uniforms.wxWet=globalThis.WorldWeather?.uniforms?.wxWet||{value:0};
            sh.uniforms.wxDay=globalThis.WorldWeather?.uniforms?.wxDay||{value:1};
            const paved=(mat===asphaltMat||mat===padMat)&&typeof roadPatchGLSL==='string';
            sh.vertexShader='uniform float wxSnow;varying vec2 roadPoint;uniform vec3 carPos;uniform vec4 carAxes;varying vec3 underCar;\n'+sh.vertexShader
                .replace('#include <begin_vertex>',`#include <begin_vertex>
                    transformed.y+=wxSnow*.09;
                    roadPoint=position.xz;vec3 roadDelta=position-carPos;
                    underCar=vec3(vec2(dot(roadDelta.xz,vec2(carAxes.x,-carAxes.y)),
                        dot(roadDelta.xz,carAxes.yx))/carAxes.zw,-roadDelta.y);`);
            sh.fragmentShader='uniform vec4 rivals[3];varying vec2 roadPoint;varying vec3 underCar;\n'+sh.fragmentShader
                .replace('#include <opaque_fragment>',`
                    vec2 edge=max(abs(underCar.xy)-vec2(.38,.58),0.)*vec2(1.,1.6);
                    float shade=(1.-smoothstep(.04,.84,dot(edge,edge)))*(1.-smoothstep(.15,1.35,underCar.z));
                    if(rivals[0].x+rivals[1].x+rivals[2].x>0.)for(int j=0;j<3;j++){
                        vec4 car=rivals[j];if(car.x==0.)continue;
                        vec2 dr=roadPoint-car.xy;
                        vec2 local=abs(vec2(dot(dr,vec2(car.z,-car.w)),dot(dr,car.wz)));
                        vec2 falloff=max(local-vec2(.38,1.16),0.);
                        shade=max(shade,1.-smoothstep(.04,.95,dot(falloff,falloff)));
                    }
                    outgoingLight*=1.-.76*shade;
                    #include <opaque_fragment>`);
            // Лужи блестят, снег лежит пятнами там же, где скользят колёса (road-grip.js).
            if(paved)sh.fragmentShader='uniform float wxSnow,wxWet,wxDay;\n'+roadPatchGLSL+sh.fragmentShader
                .replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
                    vec2 patches=wxWet+wxSnow>.01?roadPatch(roadPoint):vec2(0.);
                    float puddle=patches.x*wxWet*(1.-wxSnow),packed=wxSnow*(.12+.7*patches.y);
                    diffuseColor.rgb=mix(diffuseColor.rgb*(1.-.45*puddle),vec3(.5,.53,.58),packed);
                    roughnessFactor=mix(mix(roughnessFactor,.07,puddle),.9,packed);`)
                .replace('#include <opaque_fragment>',`float glance=pow(1.-clamp(dot(normalize(vViewPosition),normal),0.,1.),4.);
                    outgoingLight=mix(outgoingLight,vec3(.42,.49,.56)*wxDay,puddle*(.04+.7*glance));
                    #include <opaque_fragment>`);
            // Край грунтовки крошится по рисунку самой земли, а не обрезан зубцами по треугольникам.
            if(mat===dirtMat)sh.fragmentShader=sh.fragmentShader
                .replace('#include <opaque_fragment>',`
                    float crumb=dot(diffuseColor.rgb,vec3(1.6))+.22*sin(roadPoint.x*3.1+sin(roadPoint.y*2.3))*sin(roadPoint.y*2.7);
                    diffuseColor.a=smoothstep(.18,.5,vColor.a*(1.05+.5*crumb)-.12*crumb);
                    #include <opaque_fragment>`);
            // Одна шкала UV на всех дистанциях. Крупная неоднородность остаётся за
            // пределами первого mip, а мелкая крошка и блеск плавно затухают.
            if(mat===asphaltMat)sh.fragmentShader=sh.fragmentShader
                .replace('#include <map_fragment>',`#include <map_fragment>
                    float distantRoad=smoothstep(5.,42.,length(vViewPosition));
                    #ifdef USE_MAP
                        vec3 aggregate=texture2D(map,vec2(-vMapUv.y,vMapUv.x)*.193).rgb;
                        diffuseColor.rgb*=mix(vec3(1.),clamp(aggregate*7.4,vec3(.62),vec3(1.38)),.26+.17*distantRoad);
                    #endif`)
                .replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
                    normal=normalize(mix(normal,nonPerturbedNormal,max(.18+.57*distantRoad,puddle)));`);
        };
        mat.customProgramCacheKey=()=>mat===asphaltMat?'race-asphalt-v4':mat===padMat?'race-pad-wet':mat===dirtMat?'race-dirt-edge':'race-contact-snow';
    }
    function roadTexture(source,normal){
        const t=source.clone();
        if(normal)t.colorSpace=T.NoColorSpace;
        t.wrapS=t.wrapT=T.RepeatWrapping;
        t.minFilter=T.LinearMipmapLinearFilter;t.generateMipmaps=true;t.anisotropy=8;t.needsUpdate=true;
        return t;
    }
    function surface(mat,name){
        return Promise.all([false,true].map(normal=>
            texture('race/'+name+(normal?'-nor':'')+'.webp').then(source=>{
                const tex=roadTexture(source,normal);
                for(const m of name==='pad'?[padMat,shoulderMat]:[mat]){
                    if(normal){m.normalMap=tex;m.normalScale.setScalar(m===shoulderMat?1.18:name==='mud'?1.25:.68);}
                    else m.map=tex;
                    m.needsUpdate=true;
                }
            }).catch(e=>console.warn('Автодром',name,e))));
    }
    const mireMat=snowLift(new T.MeshStandardMaterial({color:0x9c8064,roughness:.4,metalness:0,vertexColors:true,transparent:true,depthWrite:false,
        polygonOffset:true,polygonOffsetFactor:-3,polygonOffsetUnits:-3}));
    // Картинки дорог берём, когда герой впервые приехал: дома они только занимали память.
    let pictured=null;
    function pictures(){
        return pictured||=Promise.all([surface(dirtMat,'mud'),surface(asphaltMat,'asphalt'),surface(padMat,'pad'),
            ...[['map','bog-mud'],['normalMap','bog-mud-nor']].map(([key,file])=>texture('models/bog/'+file+'.webp').then(source=>{
                mireMat[key]=roadTexture(source,key==='normalMap');mireMat.needsUpdate=true;}).catch(e=>console.warn('Автодром: грязь',e)))]);
    }
    // Фото асфальта и грязи заранее подогнаны по яркости и цвету под дороги и землю игры.

    // Плавный «шум» по миру: 0…1, пятна размером 5–20 м.
    const blot=(x,z)=>.5+.25*Math.sin(x*.21+z*.07+Math.sin(z*.13))*Math.sin(z*.17-x*.09)+.25*Math.sin(x*.047-z*.061+1.7);
    const asphaltTone=ring=>(p,i,c,across)=>{
        const x=p.x,z=p.z,u=c/across*2-1;
        const lane=.27*Math.sin(p.s*4*Math.PI/ring.length)+.08*Math.sin(p.s*10*Math.PI/ring.length);
        const rubber=Math.exp(-(((Math.abs(u-lane)-.15)*8)**2));
        const k=1.08-.34*blot(x+u*3,z)-.39*rubber+.09*(Math.abs(u)>.85);
        return [k,k,k*1.01];
    };
    const dirtTone=dirt=>(p,i,c,across)=>{
        const u=c/across*2-1,lane=.14*Math.sin(p.x*.17+p.z*.15);
        const rut=Math.exp(-(((Math.abs(u-lane)-.24)*7)**2)),b=blot(p.x+u*4,p.z);
        const h=raceRoughness(p.s,u*dirt.half);
        // Зелёный край в траву; на развилке, где край лежит на другой дороге, он был пятнами «травы».
        const s=u*dirt.half,x=p.x-p.tz*s,z=p.z+p.tx*s;
        const other=dirt===raceSpur?raceNear(x,z,'dirt'):dirt.id==='dirt'?raceSpurNear(x,z):null;
        const edge=other&&other.dist<3.6?0:Math.abs(u)**6;
        const k=1.19-.41*rut-.28*b+.37*edge+Math.min(.18,h*(h<0?2.8:1));
        if(dirt===gravel)return [k*1.24,k*1.58,k*1.77];
        return [k*(1.05-.17*edge),k*(1+.45*edge),k*.92];
    };

    // Препятствия: шины-отбойники и бетонные блоки — круги и прямоугольники для collision.js.
    const solids=[];
    collision?.add((x0,z0,x1,z1,out)=>{
        if(x1<A.x0-40||x0>595||z1<A.z0-40||z0>A.z1+40)return;
        for(const s of solids)if(s.x>x0-2&&s.x<x1+2&&s.z>z0-2&&s.z<z1+2)out.push(s);
    });
    // Отдельные группы и ленивое создание: у города не строим и не рисуем восточные кольца.
    function ensure(p){
        if(away)return;
        fresh=false;
        for(const zone of zones){
            const dx=Math.max(0,Math.abs(p.x-zone.x)-zone.w),dz=Math.max(0,Math.abs(p.z-zone.z)-zone.h);
            if(!zone.mesh&&dx<54&&dz<54){
                layer=zone.mesh=new T.Group();root.add(layer);
                build(zone);layer=root;pictures();
                // Как части города (city-parts.js): кольцо показываем, когда видеокарта уже
                // собрала его программы. Иначе первый кадр у автодрома замирал (телефон 22.12:
                // 10 программ прямо в кадре, 0,5–0,9 с). Строится за 54 м, видно с 90 м.
                const prepare=globalThis.prepareForScreen;
                if(typeof prepare==='function'){
                    const group=zone.mesh,ready=pictures();zone.waiting=true;group.visible=false;group.updateMatrixWorld(true);
                    ready.then(()=>zone.mesh===group&&prepare(group)).catch(()=>{}).then(()=>{if(zone.mesh===group)zone.waiting=false;});
                }
            }
            if(zone.mesh)zone.mesh.visible=!zone.waiting&&dx<90&&dz<90;
        }
    }
    const zones=[{x:235,z:-208,w:78,h:95,roads:[ring,dirt,drift]},
        {x:125,z:-117,w:64,h:12,roads:[],spur:true},
        {x:389,z:-198,w:52,h:72,roads:[ridge]},{x:508,z:-190,w:58,h:70,roads:[gravel]}];
    function looseRoad(dirt,closed=true){
        const dirtBand=band(dirt.line,-dirt.half,dirt.half,closed?.04:.05,dirtMat,'dirt',closed,dirtTone(dirt));
        dirtBands.push(dirtBand);
        const tint=dirtBand.geometry.attributes.color;
        dirtBand.geometry.userData.tone=Float32Array.from({length:tint.count*3},(_,i)=>tint.array[Math.floor(i/3)*4+i%3]);
        rutRevision=null;
        if(closed)mire(dirt);
    }
    // Грязевые ямы видны издалека: тёмная блестящая жижа (Poly Haven brown_mud_02, CC0) поверх дороги.
    function mire(t){
        if(typeof bogZoneAt!=='function'||!t.mud)return;
        const N=.5,pos=[],uv=[],col=[],idx=[],mapped=new Map();
        for(const m of t.mud){
            const R=m.r*1.45,vert=(x,z)=>{
                const key=x+','+z;if(mapped.has(key))return mapped.get(key);
                const a=Math.min(1,bogZoneAt(x,z)*1.8)*raceSmooth(t.half+.5,t.half-.5,raceNear(x,z,t.id)?.dist??99);
                pos.push(x,ground(x,z)+.07,z);uv.push(x/3.2,z/3.2);col.push(1,1,1,a*a*(3-2*a));
                const k=pos.length/3-1;mapped.set(key,k);return k;
            };
            const x0=Math.floor((m.x-R)/N)*N,z0=Math.floor((m.z-R)/N)*N;
            for(let x=x0;x<m.x+R;x+=N)for(let z=z0;z<m.z+R;z+=N){
                if(![[0,0],[N,0],[0,N],[N,N]].some(([a,b])=>bogZoneAt(x+a,z+b)>0&&(raceNear(x+a,z+b,t.id)?.dist??99)<t.half+.5))continue;
                const a=vert(x,z),b=vert(x+N,z),c=vert(x,z+N),d=vert(x+N,z+N);idx.push(a,c,b,b,c,d);
            }
        }
        const g=new T.BufferGeometry();
        g.setAttribute('position',new T.Float32BufferAttribute(pos,3));g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
        g.setAttribute('color',new T.Float32BufferAttribute(col,4));g.setIndex(idx);g.computeVertexNormals();
        const mesh=new T.Mesh(g,mireMat);mesh.receiveShadow=true;mesh.renderOrder=1;mesh.name='race-mire';layer.add(mesh);
        mires.push(mesh);
    }
    function pavedRoad(ring){
        band(ring.line,-ring.half,ring.half,.05,asphaltMat,'world',true,asphaltTone(ring));
        const white=lambert({color:0xeee9d9,polygonOffsetFactor:-3,polygonOffsetUnits:-3});
        for(const side of [-1,1]){
            const edge=side*(ring.half+.3),line=side*(ring.half-.4);
            const outer=side*(ring.half+1.36);
            band(ring.line,outer-.86,outer+.86,.042,shoulderMat,'shoulder',true,(p,i,c,n)=>{
                const u=side>0?c/n:1-c/n;
                const k=(.85+blot(p.x+u,p.z)*.52)*(.66+.48*Math.sin(u*Math.PI));
                return [k*1.44,k*1.19,k*.89];
            });
            band(ring.line,edge-.45,edge+.45,.073,curbMat,ring.length/74);
            band(ring.line,line-.075,line+.075,.057,white,1);
        }
        startPaint(ring);skids(ring);
    }
    function build({roads,spur}){
        if(spur){looseRoad(raceSpur,false);arch({id:'gate',half:raceSpur.half},{...raceGate,i:0},true);return;}
        for(const t of roads){
            if(t.kind==='dirt')looseRoad(t);
            if(t.kind==='asphalt')pavedRoad(t);
            if(t.line)for(const g of t.gateList)arch(t,g,g.i===0);
        }
        barriers(roads);
        if(!roads.includes(drift))return;
        {
            const N=48,R=drift.r,pos=[],uv=[],idx=[];
            for(let r=0;r<=Math.ceil(R/.8);r++)for(let k=0;k<=N;k++){
                const rr=Math.min(R,r*.8),a=k/N*Math.PI*2,x=drift.x+Math.cos(a)*rr,z=drift.z+Math.sin(a)*rr;
                pos.push(x,ground(x,z)+.05,z);uv.push(x/7,z/7);
                if(r&&k<N)idx.push((r-1)*(N+1)+k,(r-1)*(N+1)+k+1,r*(N+1)+k,(r-1)*(N+1)+k+1,r*(N+1)+k+1,r*(N+1)+k);
            }
            const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(pos,3));g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
            g.setIndex(idx);g.computeVertexNormals();const m=new T.Mesh(g,padMat);m.receiveShadow=true;layer.add(m);
        }
        cones();debris(layer);
    }
    // Конусы на площадке дрифта: круг-«бублик» в середине и ворота по краю. Простая форма.
    function cones(){
        const g=new T.ConeGeometry(.2,.62,14,1,true);g.translate(0,.31,0);
        const base=new T.BoxGeometry(.44,.04,.44);base.translate(0,.02,0);
        const orange=new T.MeshStandardMaterial({color:0xe2531d,roughness:.55}),white=new T.MeshStandardMaterial({color:0xf2f2ee,roughness:.5});
        const stripe=new T.CylinderGeometry(.118,.152,.12,14,1,true);stripe.translate(0,.4,0);
        const spots=[];
        for(let k=0;k<10;k++){const a=k/10*Math.PI*2;spots.push([drift.x+Math.cos(a)*4,drift.z+Math.sin(a)*4]);}
        for(let k=0;k<24;k++){const a=k/24*Math.PI*2;spots.push([drift.x+Math.cos(a)*(drift.r-.8),drift.z+Math.sin(a)*(drift.r-.8)]);}
        const parts=[[g,orange],[base,orange],[stripe,white]],d=new T.Object3D();
        const batches=parts.map(([geo,mat])=>{
            const m=new T.InstancedMesh(geo,mat,spots.length);m.castShadow=true;m.frustumCulled=false;layer.add(m);return m;
        });
        coneSet={batches,list:spots.map(([x,z])=>({x0:x,z0:z}))};
        resetCones();
    }
    // Конус лёгкий: машина его сбивает, он отлетает, кувыркается и лежит до следующего заезда.
    // Раньше он был твёрдым, как столб, и машина вставала намертво.
    let coneSet=null;
    const conePose=new T.Object3D();
    function drawCone(q,i){
        conePose.position.set(q.x,q.y,q.z);conePose.rotation.set(q.tilt,q.yaw,0,'YXZ');conePose.updateMatrix();
        for(const m of coneSet.batches){m.setMatrixAt(i,conePose.matrix);m.instanceMatrix.needsUpdate=true;}
    }
    function resetCones(){
        coneSet?.list.forEach((q,i)=>{Object.assign(q,{x:q.x0,z:q.z0,y:ground(q.x0,q.z0)+.05,vx:0,vy:0,vz:0,yaw:0,tilt:0,down:false,fly:false});drawCone(q,i);});
    }
    function moveCones(dt,car){
        if(!coneSet)return;
        const cars=[...api.rivals];
        if(car){const flip=typeof carSpec==='function'&&carSpec(car).flip?Math.PI:0,yaw=car.rot+flip;
            cars.push({x:car.x,z:car.z,yaw,vx:Math.sin(yaw)*(car.v||0),vz:Math.cos(yaw)*(car.v||0),hw:car.hw||.95,hd:car.hd||1.9});}
        coneSet.list.forEach((q,i)=>{
            for(const c of cars){
                const dx=q.x-c.x,dz=q.z-c.z,s=Math.sin(c.yaw),k=Math.cos(c.yaw),u=dx*k-dz*s,w=dx*s+dz*k,v=Math.hypot(c.vx,c.vz);
                if(v<.4||Math.abs(u)>c.hw+.16||Math.abs(w)>c.hd+.16)continue;
                const out=Math.sign(u)||1;
                q.vx=c.vx*1.12+k*out*(1+v*.12);q.vz=c.vz*1.12-s*out*(1+v*.12);
                if(!q.fly)q.vy=Math.min(3.6,.8+v*.22);
                q.yaw=Math.atan2(q.vx,q.vz);q.down=q.fly=true;
            }
            if(!q.fly)return;
            const floor=ground(q.x,q.z)+.05;
            q.x+=q.vx*dt;q.z+=q.vz*dt;q.y+=q.vy*dt;q.vy-=9.81*dt;
            const land=floor+.19;   // лежит на боку
            if(q.y<=land&&q.vy<=0){q.y=land;q.vy=q.vy<-1.5?-q.vy*.3:0;const slow=Math.exp(-3.2*dt);q.vx*=slow;q.vz*=slow;}
            const speed=Math.hypot(q.vx,q.vz);
            q.tilt+=speed*dt*2.4;
            if(speed<.35&&q.vy===0){q.fly=false;q.tilt=Math.PI/2*1.12;}
            drawCone(q,i);
        });
    }
    // Арки-ворота: две стойки и перекладина с полотном. На старте — клетчатое и светофор.
    const gateViews=new Map();
    function canvasTex(w,h,draw){
        const c=document.createElement('canvas');c.width=w;c.height=h;draw(c.getContext('2d'),w,h);
        const t=new T.CanvasTexture(c);t.colorSpace=T.SRGBColorSpace;t.anisotropy=4;return t;
    }
    const checker=canvasTex(256,32,(g,w,h)=>{for(let i=0;i<16;i++)for(let j=0;j<2;j++){g.fillStyle=(i+j)%2?'#111':'#f4f4f4';g.fillRect(i*16,j*16,16,16);}});
    const poleMat=new T.MeshStandardMaterial({color:0xd9d9d6,metalness:.4,roughness:.45});
    // Разметка лежит на профиле дороги. Общая сетка для финишной черты и четырёх боксов.
    function startPaint(ring){
        const pos=[],colors=[],idx=[];
        function stripe(p,x,z,w,d,color){
            const n=pos.length/3;
            for(const a of [-.5,.5])for(const b of [-.5,.5]){
                const u=x+a*w,v=z+b*d,px=p.x+Math.cos(p.yaw)*u+Math.sin(p.yaw)*v,pz=p.z-Math.sin(p.yaw)*u+Math.cos(p.yaw)*v;
                pos.push(px,ground(px,pz)+.062,pz);colors.push(color,color,color*.94);
            }
            idx.push(n,n+1,n+2,n+2,n+1,n+3);
        }
        const gate={...ring.gateList[0],yaw:ring.start.yaw};
        for(let i=0;i<24;i++)for(let j=0;j<2;j++)stripe(gate,(i-11.5)*.39,(j-.5)*.39,.39,.39,(i+j)%2?.85:.021);
        for(const p of ring.grid){
            for(let i=-2;i<=2;i++)stripe(p,i*.51,2.1,.51,.12,.81);
            for(const side of [-1,1])stripe(p,side*1.22,1.6,.11,1,.81);
        }
        const g=new T.BufferGeometry();
        g.setAttribute('position',new T.Float32BufferAttribute(pos,3));
        g.setAttribute('color',new T.Float32BufferAttribute(colors,3));g.setIndex(idx);g.computeVertexNormals();
        const m=new T.Mesh(g,lambert({vertexColors:true,polygonOffsetFactor:-4,polygonOffsetUnits:-4}));
        m.receiveShadow=true;layer.add(m);
    }
    // Полотно промежуточных ворот: стрелки «вперёд» между клетчатыми краями, без слов.
    const chevrons=canvasTex(1024,72,(g,w,h)=>{
        g.fillStyle='#1f5a34';g.fillRect(0,0,w,h);
        for(const x0 of [0,w-108])for(let i=0;i<6;i++)for(let j=0;j<4;j++){g.fillStyle=(i+j)%2?'#141414':'#f1eee4';g.fillRect(x0+i*18,j*18,18,18);}
        g.fillStyle='#f3efe2';
        for(let x=170;x<w-150;x+=114){g.beginPath();g.moveTo(x,54);g.lineTo(x+36,16);g.lineTo(x+72,54);g.lineTo(x+52,54);g.lineTo(x+36,37);g.lineTo(x+20,54);g.fill();}
    });
    // Ферма ворот, как у настоящих трасс: стойки и балка из четырёх труб с раскосами.
    // Все трубы одних ворот — одна отрисовка (один цилиндр, размноженный матрицами).
    const tube=new T.CylinderGeometry(1,1,1,7);
    function truss(width,h){
        const bars=[],b=.17,bar=(p,q,r)=>bars.push([p,q,r]);
        const run=(at,len,step)=>{   // at(k,i,j) — точка на расстоянии k, угол сечения i,j = ±1
            for(const i of [-1,1])for(const j of [-1,1])bar(at(0,i,j),at(len,i,j),.032);
            const n=Math.round(len/step);
            for(let k=0;k<n;k++){
                const a=k*len/n,c=(k+1)*len/n,f=k%2?1:-1;
                for(const s of [-1,1]){bar(at(a,f,s),at(c,-f,s),.017);bar(at(a,s,f),at(c,s,-f),.017);}
            }
        };
        for(const side of [-1,1])run((k,i,j)=>[side*width/2+i*b,k-.3,j*b],h+.3,.62);
        run((k,i,j)=>[-width/2-b+k,h+i*b,j*b],width+2*b,.7);
        const m=new T.InstancedMesh(tube,poleMat,bars.length),d=new T.Object3D(),up=new T.Vector3(0,1,0),v=new T.Vector3();
        bars.forEach(([p,q,r],i)=>{
            v.set(q[0]-p[0],q[1]-p[1],q[2]-p[2]);const len=v.length();
            d.position.set((p[0]+q[0])/2,(p[1]+q[1])/2,(p[2]+q[2])/2);d.quaternion.setFromUnitVectors(up,v.normalize());
            d.scale.set(r,len,r);d.updateMatrix();m.setMatrixAt(i,d.matrix);
        });
        m.castShadow=true;m.frustumCulled=false;return m;
    }
    // Чёрные следы шин: торможение перед поворотами и занос на выходе. Одна сетка на трассу.
    function skids(t){
        const L=t.line,N=L.length,pos=[],col=[],idx=[];
        const rnd=i=>{const v=Math.sin(i*91.7)*43758.5453;return v-Math.floor(v);};
        const bend=i=>{const a=L[(i-6+N)%N],b=L[(i+6)%N];return a.tx*b.tz-a.tz*b.tx;};
        function strip(from,len,off,slide,dark){
            for(const wheel of [-.72,.72]){
                const n0=pos.length/3;
                for(let k=0;k<=len;k++){
                    const p=L[(from+k+N)%N],f=k/len,c=off+wheel+slide*f*f;
                    for(const w of [-.1,.1]){const x=p.x-p.tz*(c+w),z=p.z+p.tx*(c+w);pos.push(x,ground(x,z)+.056,z);
                        col.push(.02,.02,.022,dark*Math.min(1,f*5)*Math.min(1,(1-f)*3));}
                    if(k){const q=n0+k*2;idx.push(q-2,q-1,q,q-1,q+1,q);}
                }
            }
        }
        let last=-99;
        for(let i=0;i<N;i++){
            const b=bend(i);
            if(Math.abs(b)<.36||i-last<26)continue;
            last=i;const out=b>0?-1:1;
            for(let k=0;k<3;k++){const r=rnd(i+k*13);
                strip(i-24+Math.floor(r*9),13+Math.floor(rnd(i*3+k)*14),(rnd(i*7+k)-.5)*(t.half*1.1),out*(.3+r*1.5),.2+.3*rnd(i*5+k));}
        }
        if(!idx.length)return;
        const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(pos,3));
        g.setAttribute('color',new T.Float32BufferAttribute(col,4));g.setIndex(idx);g.computeVertexNormals();
        const m=new T.Mesh(g,lambert({vertexColors:true,transparent:true,depthWrite:false,side:T.DoubleSide,polygonOffsetFactor:-4,polygonOffsetUnits:-4}));
        m.receiveShadow=true;layer.add(m);
    }
    function arch(t,gate,start){
        // Стойки стоят за отбойником: раньше они торчали перед ним, и машина, скользя вдоль ленты, билась в столб.
        const width=(t.half+raceGateSide(t))*2,group=new T.Group(),h=5.2;
        group.add(truss(width,h));
        const banner=new T.Mesh(new T.BoxGeometry(width-.3,.86,.05),new T.MeshStandardMaterial(start?{map:checker,roughness:.7}:
            {map:chevrons,emissive:0x1b7a2e,emissiveIntensity:0,roughness:.75}));
        banner.position.set(0,h-.78,0);banner.castShadow=true;group.add(banner);
        const yaw=Math.atan2(gate.tx,gate.tz);
        group.position.set(gate.x,ground(gate.x,gate.z),gate.z);group.rotation.y=yaw;
        layer.add(group);
        for(const side of [-1,1])solids.push({x:gate.x+Math.cos(yaw)*side*width/2,z:gate.z-Math.sin(yaw)*side*width/2,r:.27,tag:'gate'});
        let lamps=null;
        if(start){
            // Светофор: три красных и зелёный, на перекладине.
            lamps=[];const box=new T.Mesh(new T.BoxGeometry(1.9,.55,.3),new T.MeshStandardMaterial({color:0x1d1f22,roughness:.6}));
            box.position.set(0,h+.3,0);group.add(box);
            for(let k=0;k<4;k++){
                const on=k<3?0xff2a1a:0x2bff55,mat=new T.MeshStandardMaterial({color:0x2a2a2a,emissive:on,emissiveIntensity:0});
                const l=new T.Mesh(new T.SphereGeometry(.17,16,10),mat);l.scale.z=.36;l.position.set(-.69+k*.46,h+.3,.16);group.add(l);
                const back=l.clone();back.position.z=-.16;group.add(back);
                lamps.push({mat,on,back});
            }
        }
        gateViews.set(t.id+':'+gate.i,{banner,lamps});
        return {banner,lamps};
    }
    // Металлический отбойник (как вдоль украинских трасс): волнистая лента на стойках и знаки
    // «направление поворота» — белые стрелки на красном — снаружи поворотов. Процедурно: готовой
    // открытой модели отбойника нет (на Poly Haven её нет), а лента должна повторять изгиб трассы.
    // Кольцо огорожено с двух сторон (проёмы — въезд к старту и к площадке дрифта),
    // грунтовка — снаружи крутых поворотов.
    function barriers(roads){
        const railMat=new T.MeshStandardMaterial({color:0xc3c8cc,metalness:.45,roughness:.42,side:T.DoubleSide});
        const postMat=new T.MeshStandardMaterial({color:0x8d9296,metalness:.4,roughness:.55});
        // Профиль ленты: «W» высотой 31 см; d — выступ к трассе, h — высота над низом ленты.
        const prof=[[0,0],[.07,.04],[.07,.11],[.02,.155],[.07,.2],[.07,.27],[0,.31]];
        const posts=[],signs=[],reflectors=[];
        function rail(t,side,parts,off){
            const L=t.line,N=L.length;
            for(const [a,b] of parts){
                const pts=[];
                for(let k=a;k<=b;k++)pts.push(L[((k%N)+N)%N]);
                if(pts.length<3)continue;
                // Конец ленты отогнут наружу, как на настоящих дорогах: машина скользит вдоль, а не втыкается в торец.
                const ring=b-a>=N,flare=r=>ring?0:1.7*Math.max(0,1-Math.min(r,pts.length-1-r)/7)**2;
                const pos=[],idx=[],P=prof.length;
                pts.forEach((p,r)=>{
                    const nx=-p.tz*side,nz=p.tx*side,out=off+flare(r),bx=p.x+nx*out,bz=p.z+nz*out,y=ground(bx,bz)+.45;
                    for(const [d,h] of prof)pos.push(bx-nx*d,y+h,bz-nz*d);
                    if(r)for(let c=0;c<P-1;c++){const k=r*P+c,q=k-P;idx.push(q,q+1,k,q+1,k+1,k);}
                    if(r%2===0){
                        const yaw=Math.atan2(p.tx,p.tz);
                        posts.push({x:bx+nx*.09,z:bz+nz*.09,yaw});
                        if(r%8===0)reflectors.push({x:bx-nx*.085,z:bz-nz*.085,yaw});
                        if(r&&r<pts.length-1)solids.push({x:bx,z:bz,hw:1.1,hd:.14,rot:Math.atan2(p.tx,p.tz)+Math.PI/2,tag:'rail'});
                    }
                });
                const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(pos,3));g.setIndex(idx);g.computeVertexNormals();
                const m=new T.Mesh(g,railMat);m.castShadow=m.receiveShadow=true;layer.add(m);
            }
        }
        // Повороты: где и в какую сторону трасса поворачивает (по точкам через ±6 м).
        const turnAt=(L,i)=>{const n=L.length,a=L[(i-6+n)%n],b=L[(i+6)%n];return a.tx*b.tz-a.tz*b.tx;};
        // Непрерывные куски [от,до] (номера точек), где условие выполняется; с запасом по краям.
        function runs(N,ok,pad=0){
            const out=[];let k0=0;
            while(k0<N&&ok(k0))k0++;
            if(k0===N)return [[0,N]];
            for(let k=k0,start=-1;k<=k0+N;k++){
                const on=k<k0+N&&ok(k%N);
                if(on&&start<0)start=k;
                if(!on&&start>=0){out.push([start-pad,k-1+pad]);start=-1;}
            }
            return out;
        }
        // Кольцо: где внутренняя сторона (по направлению обхода).
        for(const ring of roads.filter(t=>t.kind==='asphalt')){
            const RL=ring.line,N=RL.length;
            let area=0;for(let i=0;i<N;i++){const a=RL[i],b=RL[(i+1)%N];area+=a.x*b.z-b.x*a.z;}
            const inner=area>0?1:-1;
            const startS=ring.length-9,dnear=RL.reduce((b,p,i)=>Math.hypot(p.x-drift.x,p.z-drift.z)<Math.hypot(RL[b].x-drift.x,RL[b].z-drift.z)?i:b,0);
            const ds=(a,b)=>{const d=Math.abs(a-b)%ring.length;return Math.min(d,ring.length-d);};
            // Проём у старта нужен только кольцу: туда заезжают с автодрома. На «Серпантині» в него на повороте улетали под откос.
            rail(ring,-inner,runs(N,i=>ring===ridge||RL[i].s<startS-34||RL[i].s>startS+3),ring.half+1.9);
            rail(ring,inner,runs(N,i=>ring===ridge||ds(RL[i].s,RL[dnear].s)>9),ring.half+1.9);
        }
        for(const dirt of roads.filter(t=>t.kind==='dirt')){
            const DL=dirt.line;
            // Проём там, где подходит подъезд от «Горного перевала».
            const open=(i,side)=>{const p=DL[i],o=dirt.half+1.3,x=p.x-p.tz*o*side,z=p.z+p.tx*o*side;
                return (raceSpurNear(x,z)?.dist??99)<raceSpur.half+9;};
            const dirtBends=side=>runs(DL.length,i=>turnAt(DL,i)*side>.16,6).flatMap(([a,b])=>{
                const rs=-side;
                const out=[];let k0=a;
                for(let k=a;k<=b+1;k++){const gap=k>b||open(((k%DL.length)+DL.length)%DL.length,rs);
                    if(gap){if(k-1>=k0)out.push([k0,k-1]);k0=k+1;}}
                return out;
            });
            // Снаружи поворота налево (turn>0) — правая сторона (side −1), и наоборот.
            rail(dirt,-1,dirtBends(1),dirt.half+1.3);
            rail(dirt,1,dirtBends(-1),dirt.half+1.3);
        }
        // Знак ставим только за лентой и не вплотную к стойке ворот: сам он не твёрдый, в него не врезаются.
        const guarded=(x,z)=>solids.some(s=>s.tag==='rail'&&(s.x-x)**2+(s.z-z)**2<1.9)&&!solids.some(s=>s.tag==='gate'&&(s.x-x)**2+(s.z-z)**2<1.7);
        // Знаки поворота: снаружи каждого крутого поворота, каждые ~7 м, лицом к машине.
        for(const t of roads){
            if(!t.line)continue;
            const off=t.half+(t.kind==='dirt'?1.65:2.3),min=t.kind==='dirt'?.16:.2;
            const L=t.line;let last=-1e9;
            for(let i=0;i<L.length;i++){
                const turn=turnAt(L,i);
                if(Math.abs(turn)<min||L[i].s-last<7)continue;
                last=L[i].s;
                const side=turn>0?-1:1,p=L[i],x=p.x-p.tz*off*side,z=p.z+p.tx*off*side;
                if((raceSpurNear(x,z)?.dist??99)<raceSpur.half+6||!guarded(x,z))continue;
                // Табличка смотрит навстречу едущему (назад по трассе, чуть к середине).
                signs.push({x,z,yaw:Math.atan2(-p.tx+p.tz*side*.35,-p.tz-p.tx*side*.35),flip:turn<0});
            }
        }
        const d=new T.Object3D();
        {
            const g=new T.BoxGeometry(.1,.85,.07);g.translate(0,.42,0);
            const m=new T.InstancedMesh(g,postMat,posts.length);
            posts.forEach((s,i)=>{d.position.set(s.x,ground(s.x,s.z)-.05,s.z);d.rotation.set(0,s.yaw,0);d.scale.setScalar(1);d.updateMatrix();m.setMatrixAt(i,d.matrix);});
            m.castShadow=m.receiveShadow=true;layer.add(m);
            function detail(items,w,h,l,dy,mat){
                const batch=new T.InstancedMesh(new T.BoxGeometry(w,h,l),mat,items.length);
                items.forEach((s,i)=>{
                    d.position.set(s.x,ground(s.x,s.z)+dy,s.z);d.rotation.set(0,s.yaw,0);
                    d.updateMatrix();batch.setMatrixAt(i,d.matrix);
                });
                batch.receiveShadow=true;layer.add(batch);
            }
            detail(posts,.23,.18,.19,.06,lambert({color:0x585758}));
            detail(reflectors,.12,.16,.26,.68,lambert({color:0x282827}));
            detail(reflectors,.128,.098,.27,.68,new T.MeshStandardMaterial({color:0xffcc65,emissive:0xad4510}));
        }
        // Дистанция до входа в поворот — по дуге трассы, на стороне внешнего отбойника.
        for(const t of roads.filter(t=>t.kind==='asphalt')){
            const L=t.line;
            let last=-100;
            for(let i=0;i<L.length;i++){
                const bend=turnAt(L,i);
                if(Math.abs(bend)<.61||L[i].s-last<64||Math.abs(turnAt(L,(i+L.length-1)%L.length))>=.61)continue;
                last=L[i].s;
                for(const metres of [30,15]){
                    const s=(L[i].s-metres+t.length)%t.length;
                    const p=L.reduce((a,b)=>Math.abs(a.s-s)<Math.abs(b.s-s)?a:b);
                    const off=(bend>0?-1:1)*(t.half+2.48),x=p.x-p.tz*off,z=p.z+p.tx*off;
                    if(signs.some(q=>(q.x-x)**2+(q.z-z)**2<5)||!guarded(x,z))continue;
                    signs.push({x,z,yaw:Math.atan2(-p.tx,-p.tz),metres});
                }
            }
        }
        if(!signs.length)return;
        const pole=new T.CylinderGeometry(.033,.042,1.56,8);pole.translate(0,.7,0);
        const poles=new T.InstancedMesh(pole,postMat,signs.length);
        const panel=new T.BoxGeometry(1.06,.72,.05);panel.translate(0,1.38,.065);
        const backs=new T.InstancedMesh(panel,postMat,signs.length);
        signs.forEach((s,i)=>{
            d.position.set(s.x,ground(s.x,s.z),s.z);d.rotation.set(0,s.yaw,0);d.updateMatrix();
            poles.setMatrixAt(i,d.matrix);backs.setMatrixAt(i,d.matrix);
        });
        backs.castShadow=poles.castShadow=true;layer.add(backs,poles);
        // Никаких отрицательных матриц инстансов: рисуем стрелки на лицевой стороне.
        const plate=new T.PlaneGeometry(1.03,.69);plate.translate(0,1.38,.098);
        for(const type of ['left','right',15,30]){
            const subset=signs.filter(s=>(s.metres||(s.flip?'left':'right'))===type);
            if(!subset.length)continue;
            const map=canvasTex(256,172,(x,w,h)=>{
                x.fillStyle='#fcf8ec';x.fillRect(0,0,w,h);
                if(typeof type==='number'){
                    x.fillStyle='#1c2429';x.font='900 144px sans-serif';x.textAlign='center';x.fillText(type,128,138);
                }else{
                    x.fillStyle='#b72321';x.fillRect(6,6,w-12,h-12);
                    if(type==='left'){x.translate(w,0);x.scale(-1,1);}
                    x.fillStyle='#fff9ed';
                    for(const o of [24,96,168]){
                        x.beginPath();x.moveTo(o,20);x.lineTo(o+41,86);x.lineTo(o,152);
                        x.lineTo(o+29,152);x.lineTo(o+70,86);x.lineTo(o+29,20);x.fill();
                    }
                }
            });
            const faces=new T.InstancedMesh(plate,lambert({map}),subset.length);
            subset.forEach((s,i)=>{
                d.position.set(s.x,ground(s.x,s.z),s.z);d.rotation.set(0,s.yaw,0);d.updateMatrix();faces.setMatrixAt(i,d.matrix);
            });
            layer.add(faces);
        }
    }

    // Офроуд: сухие ветки на грунтовке, камни и пни по краям, брёвна в траве. Те же модели
    // Poly Haven, что лежат в лесу (models/nature-props.glb, nature-props.js) — файл уже в кэше.
    function debris(layer){
        if(!T.GLTFLoader)return;
        const h=(i,k)=>{const v=Math.sin(i*127.1+k*311.7)*43758.5453;return v-Math.floor(v);};
        const want={branches:[],moss_rock_a:[],moss_rock_b:[],stump_a:[],log:[]};
        const L=dirt.line;
        for(let i=0;i<L.length;i+=3){
            const p=L[i],r=h(i,1),side=h(i,2)<.5?-1:1,put=(name,off,size,solid)=>{
                const x=p.x-p.tz*off*side,z=p.z+p.tx*off*side;
                want[name].push({x,z,size,yaw:h(i,5)*6.28});
                if(solid)solids.push({x,z,r:solid*size,tag:name,rock:name.startsWith('moss')});   // камень по щиколотку: колесо переезжает
            };
            if(r<.22)put('branches',h(i,3)*dirt.half*.9,1.3+h(i,4)*.7);              // ветки прямо на дороге
            else if(r<.42)put(h(i,6)<.5?'moss_rock_a':'moss_rock_b',dirt.half+.2+h(i,3)*1.2,.35+h(i,4)*.35,.7);
            else if(r<.47)put('stump_a',dirt.half+2.4+h(i,3)*2,.8+h(i,4)*.3,.42);
            else if(r<.52)put('log',dirt.half+2+h(i,3)*2.5,.9+h(i,4)*.3,0);
        }
        new T.GLTFLoader().load('models/nature-props.glb?v=1',gltf=>{
            if(!layer.parent)return;                     // уже уехали
            const d=new T.Object3D();
            gltf.scene.traverse(o=>{
                const list=o.isMesh&&want[o.name];
                if(!list?.length)return;
                const src=o.material,twig=o.name==='branches';
                const mat=new T.MeshLambertMaterial({map:src.map,normalMap:src.normalMap||null,side:twig?T.DoubleSide:T.FrontSide,
                    alphaTest:src.alphaTest||(src.transparent?.5:0)});
                if(o.name.startsWith('moss'))mat.color.setRGB(.86,.88,.86);
                const m=new T.InstancedMesh(o.geometry,mat,list.length);
                list.forEach((q,k)=>{d.position.set(q.x,ground(q.x,q.z)-(twig?0:.05*q.size),q.z);d.rotation.set(0,q.yaw,0);d.scale.setScalar(q.size);d.updateMatrix();m.setMatrixAt(k,d.matrix);});
                m.castShadow=!twig;m.receiveShadow=true;m.frustumCulled=false;layer.add(m);
            });
        },undefined,e=>console.warn('автодром: ветки и камни',e));
    }

    // ---------- заезд ----------
    const store='riverside.race.v2';
    let saved={};try{saved=JSON.parse(localStorage.getItem(store)||'{}')||{};}catch{}
    function keep(){try{localStorage.setItem(store,JSON.stringify(saved));}catch{}}
    const hud=document.createElement('div');hud.id='race-hud';hud.hidden=true;
    hud.innerHTML='<div class="rh-lights"><i></i><i></i><i></i><i></i></div><div class="rh-laps"></div><div class="rh-time"></div><div class="rh-best"></div><div class="rh-drift"><b></b><span></span></div><button type="button" aria-label="Скасувати заїзд" class="rh-cancel">×</button><div class="rh-back" hidden aria-hidden="true"><svg viewBox="0 0 48 48"><path d="M15 42V19a10 10 0 0 1 20 0v9" fill="none" stroke="#fff" stroke-width="6" stroke-linecap="round"/><path d="M25 26h20L35 39z" fill="#fff"/></svg></div>';
    document.body.append(hud);
    const $=c=>hud.querySelector('.rh-'+c);
    let race=null,ghost=null,hold=false,queued=null,wish=null,alone=0;
    const puffs=typeof createRacePuffs==='function'?createRacePuffs(T,root,ground,matchMedia?.('(pointer:coarse)').matches?90:200):null;
    const townTime=puffs&&typeof TownLife!=='undefined'&&globalThis.WorldWeather?.daylight?TownLife.clock(localStorage):null;
    const fleet=raceFleet(T,root,ground,opponents.value,puffs,tyres);
    const guide=typeof createRaceLine==='function'?createRaceLine(T,root,ground,raceNear):null;
    const fmt=ms=>{const s=ms/1000,m=Math.floor(s/60);return (m?m+':'+String(Math.floor(s%60)).padStart(2,'0'):Math.floor(s))+'.'+Math.floor(s*10%10);};
    const menu=document.createElement('dialog').showModal?raceMenu(start,stop,fmt):null;
    $('cancel').onclick=stop;
    // Единственный значок гонок: клетчатый флаг на арке въезда. Виден и из машины, и пешком.
    const pin=document.createElement('button');
    pin.id='race-gate-pin';pin.type='button';pin.hidden=true;pin.className='main';
    document.body.append(pin);
    pin.onclick=()=>{if(race||queued)return;pin.hidden=true;autos.interrupt?.();menu?.choose();};
    function offerGate(w){
        const on=!!menu&&!!w&&!menu.open&&!wish&&!globalThis.carGarage?.open&&Math.hypot(w.x-raceGate.x,w.z-raceGate.z)<raceGate.near;
        if(on)globalThis.WorldPins?.set(pin,{icon:'flag',race:true,label:'Гонки',at:{x:raceGate.x,y:ground(raceGate.x,raceGate.z)+3.3,z:raceGate.z}});
        if(pin.hidden===on)pin.hidden=!on;
    }
    function beep(f,len){
        const a=globalThis.GameAudio;
        if(!a?.wake())return;
        a.burst(f,f,len,.109,{type:'triangle',attack:.009});
        a.burst(f*2,f*2,len*.82,.032,{attack:.008});
    }
    function lights(n){   // n красных горят (3..0), go — зелёный
        const view=race&&!race.t.time?gateViews.get(race.t.id+':0'):null;
        const go=n<0;
        [...$('lights').children].forEach((e,k)=>e.className=go?(k===3?'go':''):(k<n?'red':''));
        if(view?.lamps)view.lamps.forEach((l,k)=>{l.mat.emissiveIntensity=go?(k===3?2.4:0):(k<n?2.4:0);});
    }
    function relocate(slot,hold=false){
        const flip=typeof carSpec==='function'&&carSpec(autos.car).flip;
        autos.place?.(slot.x,slot.z,slot.yaw+(flip?Math.PI:0),hold);
        ensure(slot);root.visible=true;
    }
    function start(id,mode='solo'){
        const t=raceTracks[id];
        if(!t?.start||race||queued)return;
        menu?.dismiss();
        // Пешком или в прокатной не для этой дороги — пересаживаемся в подходящую прокатную.
        // Модель ещё грузится — повторим в update().
        // Приехал на велосипеде или тракторе — сначала слезает. Не вышло за 12 с — значок 🏁 вернётся.
        const until=wish?.until||performance.now()+12000;wish=null;
        if(!autos.car)onFoot?.();
        if(autos.board&&!autos.board(raceRentalFor(t))){if(performance.now()<until)wish={id,mode,until};return;}
        if(!autos.car)return;
        if(mode==='online'){
            const net=globalThis.RaceNet;
            if(!net)return;
            queued=t;alone=0;hold=true;relocate(t.start);
            menu?.wait(0);
            net.track({id:t.id,start:t.start,grid:t.grid,laps:t.laps,autoReady:true});
            return;
        }
        relocate(mode==='npc'?t.grid[0]:t.start);
        begin(t,mode);
    }
    // Дрифт-заезд: любая машина, и прокатная, едет на дрифт-настройке (car-physics.js, raceKit). После заезда — как была.
    let drifter=null;
    function driftKit(car){
        if(drifter===car)return;
        for(const [c,on] of [[drifter,false],[car,true]])if(c){c.driftEvent=on;c.tuneRev=(c.tuneRev||0)+1;}
        drifter=car;
    }
    function begin(t,mode,at=3000,heat=null){
        menu?.dismiss();queued=null;
        pin.hidden=true;resetCones();
        // Прокатная машина каждый раз выходит на старт целой: чинить её ребёнку негде.
        if(autos.car.rent){autos.car.rentTune={...raceRentalTune(autos.car.model),...autos.car.rentTune,hp:100};autos.car.impact=0;globalThis.carGarage?.dress(autos.car);}
        race={t,mode,heat,phase:'count',clock:0,goAt:at,lap:1,gate:-1,lapStart:0,startTime:0,frames:[],
            good:null,lost:0,metres:0,
            score:0,combo:0,last:-1,hitId:autos.sound?.hitId||0,
            bots:mode==='npc'?[0,1,2].map(i=>raceOpponent(t,i)):null};
        fleet(race.bots,0);
        hold=true;hud.hidden=false;
        $('lights').hidden=false;$('drift').hidden=true;
        hud.className=t.time?'drift':'';
        $('best').textContent=t.time?(saved[t.id]?'🏆 '+saved[t.id]:''):(saved[t.id]?.time?'👻 '+fmt(saved[t.id].time):'');
        $('time').textContent=$('laps').textContent='';
    }
    function stop(){
        const online=queued||race?.mode==='online',moved=queued||race;
        wish=null;
        lights(0);race=null;queued=null;hold=false;hud.hidden=$('back').hidden=true;
        autos.interrupt?.();menu?.dismiss();fleet(null,0);
        if(online)globalThis.RaceNet?.leave?.();
        // Со всех трасс — обратно к арке: там же снова выбирают гонку.
        if(moved&&autos.car)relocate(raceGate.back);
        if(ghost)ghost.mesh.visible=false;
        for(const v of gateViews.values())v.banner.material.emissiveIntensity=0;
    }
    function ghostFor(car){
        const rec=race?.mode==='solo'&&!race.t.time&&saved[race.t.id];
        if(!rec?.frames?.length||!car.mesh){if(ghost){ghost.mesh.visible=false;ghost.rec=null;}return null;}
        if(!ghost||ghost.model!==car.model){
            if(ghost)root.remove(ghost.mesh);
            const mesh=car.mesh.clone(true);
            mesh.traverse(o=>{if(o.isMesh){o.castShadow=false;o.material=(Array.isArray(o.material)?o.material[0]:o.material).clone();
                Object.assign(o.material,{transparent:true,opacity:.33,depthWrite:false});o.material.color?.lerp(new T.Color(0x9fd8ff),.5);}});
            root.add(mesh);ghost={mesh,model:car.model};
        }
        ghost.rec=rec;ghost.mesh.visible=true;return ghost;
    }
    // Кадр призрака: [время мс, x, y, z, кватернион] каждые ~0,1 с; между кадрами — плавно.
    const qa=new T.Quaternion(),qb=new T.Quaternion();
    function showGhost(time){
        if(!ghost?.rec)return;
        const f=ghost.rec.frames,n=f.length/8;
        if(!n||time>f[(n-1)*8]+400){ghost.mesh.visible=false;return;}
        let lo=0,hi=n-1;
        while(lo<hi){const mid=(lo+hi+1)>>1;if(f[mid*8]<=time)lo=mid;else hi=mid-1;}
        const a=lo*8,b=Math.min(n-1,lo+1)*8,k=f[b]>f[a]?Math.max(0,Math.min(1,(time-f[a])/(f[b]-f[a]))):0;
        ghost.mesh.visible=true;
        ghost.mesh.position.set(f[a+1]+(f[b+1]-f[a+1])*k,f[a+2]+(f[b+2]-f[a+2])*k,f[a+3]+(f[b+3]-f[a+3])*k);
        qa.set(f[a+4],f[a+5],f[a+6],f[a+7]);qb.set(f[b+4],f[b+5],f[b+6],f[b+7]);
        ghost.mesh.quaternion.copy(qa.slerp(qb,k));
    }
    // Пересёк ли отрезок (a→b) линию ворот (поперёк трассы, шириной трассы с запасом).
    function crossed(t,g,a,b){
        const da=(a.x-g.x)*g.tx+(a.z-g.z)*g.tz,db=(b.x-g.x)*g.tx+(b.z-g.z)*g.tz;
        if(!(da<0&&db>=0))return false;
        const side=-(b.x-g.x)*g.tz+(b.z-g.z)*g.tx;
        return Math.abs(side)<t.half+8;
    }
    // Сбился с пути: далеко съехал, срезал, пропустил ворота или едет назад. Дети не читают, поэтому
    // не прерываем заезд, а показываем знак разворота и сами ставим машину на дорогу носом вперёд.
    const wrap=(d,L)=>d-Math.round(d/L)*L;
    function astray(t,n,p,car,dt){
        let off,far=false;
        if(t.kind==='pad'){
            const d=Math.hypot(p.x-drift.x,p.z-drift.z);
            off=d>drift.r+4;far=d>drift.r+12;
        }else{
            const L=t.length;
            race.good??=n?n.s:L-7;
            far=!n||n.dist>t.half+15;off=far||n.dist>t.half+(t.kind==='asphalt'?2.8:6.5);   // на асфальте — уже за отбойником
            if(!off){
                const next=!t.time&&race.gate>=0&&t.gateList[(race.gate+1)%t.gates],past=next?wrap(n.s-next.s,L):0;
                const f=(autos.car.rot||0)+(typeof carSpec==='function'&&carSpec(car).flip?Math.PI:0),q=t.line[n.i];
                const along=(car.v||0)*(Math.sin(f)*q.tx+Math.cos(f)*q.tz);
                if(past>4&&past<60){off=true;race.good=(next.s-12+L)%L;}
                else if(Math.abs(wrap(n.s-race.good,L))>30)off=true;
                else if(along<-1.5)race.lost-=dt*.55;       // развернулся сам — даём больше времени
                else{race.good=n.s;race.lost=0;$('back').hidden=true;return false;}
                off||=along<-1.5;
            }
        }
        if(!off){race.lost=0;$('back').hidden=true;return false;}
        race.lost+=dt;
        $('back').hidden=race.lost<.6;
        if(!far&&race.lost<2)return false;
        // Свободное место на дороге: не на голову сопернику.
        const spots=t.kind==='pad'?[t.start]:[0,-7,-14,7].map(k=>racePoint(t,race.good+k));
        const others=api.rivals;
        const free=spots.filter(q=>others.every(o=>Math.hypot(o.x-q.x,o.z-q.z)>5));
        const s=free.find(q=>!(raceMudAt(q.x,q.z)>.2))||free[0]||spots[0];
        relocate(s,true);
        race.lost=0;race.prev={x:s.x,z:s.z};race.combo=0;race.returns=(race.returns||0)+1;
        beep(620,.12);
        return true;
    }
    function settle(places){
        if(!race||race.settled)return;
        raceAward(race,places,earth);
        const me=places.find(o=>o.me);
        // Для заданий (quests.js): доехал до финиша; пустой дрифт без очков не считается.
        if(me&&Number.isFinite(me.ms)&&(!race.t.time||me.score>0))dispatchEvent(new CustomEvent('race-done',{detail:{kind:race.t.time?'drift':race.t.kind,place:me.place,
            rivals:places.filter(o=>!o.me&&Number.isFinite(o.ms)).length}}));
        for(const [i,n] of [523,659,784,1047].entries())
            globalThis.GameAudio?.burst(n,n,.42,.068,{delay:i*.105,type:'triangle',attack:.013});
        race.phase='done';autos.interrupt?.();hold=true;hud.hidden=true;lights(0);fleet(null,0);
        if(ghost)ghost.mesh.visible=false;
        menu?.podium(race);
    }
    function finish(now){
        const t=race.t,total=now-race.startTime;
        if(t.time&&Math.round(race.score)>(saved[t.id]||0)){saved[t.id]=Math.round(race.score);keep();}
        globalThis.Skills?.addXp?.('sport',t.time?3:5);
        if(race.mode==='online'){
            // Последний финиш может синхронно вызвать race-end.
            race.phase='waiting';hold=true;hud.hidden=true;menu?.wait(0,true);
            globalThis.RaceNet?.finish?.(total,t.time?{score:Math.round(race.score)}:undefined);
        }else settle(raceStandings(race,total));
    }
    function standing(progress,metres){
        if(race.mode==='online'){
            const net=globalThis.RaceNet;
            net.progress(progress);
            $('best').textContent=net.myPlace+'/'+net.racers.length;
        }
        if(race.bots){
            const ahead=race.bots.filter(b=>race.t.time?b.score>race.score:b.s>metres).length;
            $('best').textContent=(ahead+1)+'/4';
        }
    }
    // Герой на другой территории (zones.js): автодром не построен и памяти не занимает.
    // fresh — только что вернулись, кольца ещё не начали строиться.
    let away=false,fresh=false;
    function setAway(on){fresh=away&&!on;away=on;root.userData.zoneAway=on;if(on)root.visible=false;}
    function clear(){
        if(!zones.some(zone=>zone.mesh))return;
        globalThis.farMemory?.leave(root);
        for(const zone of zones)if(zone.mesh){root.remove(zone.mesh);globalThis.freeModel?.(zone.mesh);zone.mesh=null;zone.waiting=false;}
        if(ghost){root.remove(ghost.mesh);ghost=null;}
        solids.length=dirtBands.length=mires.length=0;gateViews.clear();coneSet=null;rutRevision=null;
    }
    function update(dt,walker){
        const car=autos.car,p=car?{x:car.x,z:car.z}:null;
        if(away&&!race&&!queued)clear();
        if(p||walker)ensure(p||walker);
        guide?.update(race&&!race.t.time&&(race.phase==='count'||race.phase==='go')?race.t:null,car);
        if(root.children.length&&root.visible){
            followRuts();wetRoad();
            if(car?.mesh){
                carPos.value.copy(car.mesh.position);
                carAxes.value.set(Math.cos(car.rot),Math.sin(car.rot),car.hw,car.hd);
            }else carPos.value.set(0,0,0);
        }
        // Издалека автодром не рисуем совсем (меньше работы видеокарте телефона).
        if(puffs&&townTime)puffs.light=WorldWeather.daylight(townTime()%TownLife.day).light;
        puffs?.update(dt);
        if(p&&Math.abs(p.x-drift.x)+Math.abs(p.z-drift.z)<60)moveCones(Math.min(dt,.05),car);
        const w=p||walker;if(w)root.visible=!away&&w.x>A.x0-160&&w.x<720&&w.z>A.z0-160&&w.z<A.z1+160;
        // Офлайн: соперники, часы и игрок продвигаются вместе. Длинная пауза
        // не съедает отсчёт или весь дрифт. В сети время общее для комнаты.
        const now=race&&race.mode!=='online'
            ?(race.clock+=Math.max(0,Math.min(.1,dt))*1000):performance.now();
        driftKit(car&&race?.t.time&&race.phase!=='done'?car:null);
        if(!car){
            if(race||queued)stop();
            if(wish){if(w&&Math.hypot(w.x-raceGate.x,w.z-raceGate.z)<60)start(wish.id,wish.mode);else wish=null;}
            offerGate(w);return;
        }
        if(queued){
            const net=globalThis.RaceNet;
            if(!net||net.state==='idle'){stop();return;}
            // Никто не пришёл — не ждём вечно: едем с соперниками игры.
            alone=net.lobby.length>1?0:alone+dt;
            if(alone>25){const id=queued.id;stop();start(id,'npc');return;}
            menu?.wait(net.lobby.length,false,net.starting);return;
        }
        if(!race){
            if(menu?.open)return;
            offerGate(p);
            return;
        }
        if(race.phase==='done')return;
        if(race.mode==='online'&&!globalThis.RaceNet?.racing){stop();return;}
        if(race.phase==='waiting')return;
        const t=race.t;
        if(race.phase==='count'){
            const left=Math.round(race.goAt-now);
            lights(left>2000?3:left>1000?2:left>0?1:-1);
            const n=left>2000?3:left>1000?2:left>0?1:0;
            if(n!==race.last){race.last=n;beep(n?440:880,n?.15:.4);}
            $('time').textContent=n||'GO';$('laps').textContent=t.laps?'●'.repeat(0)+'○'.repeat(t.laps):'';
            if(left<=0){
                race.phase='go';hold=false;race.startTime=race.lapStart=race.goAt;race.prev={...p};
                $('drift').hidden=!t.time;ghostFor(car);
            }
            return;
        }
        const n=t.kind==='pad'?null:raceNear(p.x,p.z,t.route||t.id);
        const moved=astray(t,n,p,car,dt);
        if(now-race.startTime<600)lights(-1);else{lights(0);$('lights').hidden=true;}
        if(race.bots){
            const q=n&&t.line[n.i],f=(car.rot||0)+(typeof carSpec==='function'&&carSpec(car).flip?Math.PI:0);
            fleet(race.bots,(now-race.startTime)/1000,moved?null:{x:p.x,z:p.z,near:n,metres:race.metres,lights:car.lightsOn,
                v:(car.v||0)*(q?Math.sin(f)*q.tx+Math.cos(f)*q.tz:1)});
        }
        if(moved)return;
        kick(t,car,p,dt);
        if(puffs&&t.kind==='dirt'&&race.mode==='online')for(const o of api.rivals){
            const v=Math.hypot(o.vx,o.vz),mud=raceMudAt(o.x,o.z)||0;
            puffs.wheels(o.key,{x:o.x,z:o.z,yaw:o.yaw,v,hw:o.hw,hd:o.hd,dt,kind:mud>.25?'mud':'dust',soft:mud>.25?.9:.55,power:Math.min(1,v/11)});
        }
        $('time').textContent=fmt(now-race.startTime);
        if(t.time){
            const left=t.time*1000-(now-race.startTime);
            $('time').textContent=Math.max(0,Math.ceil(left/1000));
            const v=Math.abs(car.v||0),a=car.drift||0;
            const hit=autos.sound?.hitId||0;if(hit!==race.hitId){race.hitId=hit;race.combo=0;}
            const inside=n?n.dist<=t.half:Math.hypot(p.x-drift.x,p.z-drift.z)<=drift.r;
            raceSlide(race,Math.max(0,Math.min(dt,dt+left/1000)),v,a,inside);
            $('drift').querySelector('b').style.width=(race.combo/5*100)+'%';
            $('drift').querySelector('span').textContent=Math.round(race.score);
            standing({lap:1,gate:0,frac:Math.min(1,(now-race.startTime)/(t.time*1000)),score:race.score});
            if(left<=0)finish(now);
            return;
        }
        // Запись круга для призрака: каждые 0,1 с место и поворот машины.
        const lapTime=now-race.lapStart;
        const f=race.frames;
        if(race.mode==='solo'&&car.mesh&&f.length<24000&&(!f.length||lapTime-f[f.length-8]>=100)){const m=car.mesh;f.push(Math.round(lapTime),+m.position.x.toFixed(2),+m.position.y.toFixed(2),+m.position.z.toFixed(2),
            +m.quaternion.x.toFixed(3),+m.quaternion.y.toFixed(3),+m.quaternion.z.toFixed(3),+m.quaternion.w.toFixed(3));}
        if(race.mode==='solo')showGhost(lapTime);
        // Ворота по порядку. Следующие светятся зелёным, пропущенные мигают.
        const next=t.gateList[(race.gate+1)%t.gates];
        for(const g of t.gateList){const v=gateViews.get(t.id+':'+g.i);if(g.i)v.banner.material.emissiveIntensity=g===next?.9:0;}
        if(crossed(t,next,race.prev,p)){
            const first=race.gate<0;
            race.gate=next.i;
            if(!first){
                if(next.i===0){
                    // Круг пройден.
                    const time=now-race.lapStart,rec=saved[t.id];
                    if(race.mode==='solo'&&(!rec||time<rec.time)){saved[t.id]={time:Math.round(time),frames:race.frames};keep();race.recordLap=true;$('best').textContent='👻 '+fmt(time);}
                    if(race.lap>=t.laps){finish(now);return;}
                    race.lap++;race.lapStart=now;race.frames=[];ghostFor(car);
                }
            }
        }
        $('laps').textContent='●'.repeat(race.lap-1)+'◉'+'○'.repeat(t.laps-race.lap);
        // Доля пути до следующих ворот — для мест в живой гонке.
        const g0=t.gateList[race.gate]?.s||0,g1=t.gateList[race.gate+1]?.s||t.length;
        const s=race.gate<0||!n?g0:Math.max(g0,Math.min(g1,n.s));
        race.metres=race.gate<0?-Math.hypot(p.x-t.line[0].x,p.z-t.line[0].z):(race.lap-1)*t.length+s;
        standing({lap:race.lap,gate:race.gate+1,frac:(s-g0)/(g1-g0)},race.metres);
        race.prev={...p};
    }
    // Пыль и дым из-под своих колёс. Камера едет следом, поэтому своих клубов меньше, чем у соперников.
    function kick(t,car,p,dt){
        if(!puffs)return;
        const wx=globalThis.WorldWeather?.uniforms,wet=Math.max(wx?.wxWet.value||0,wx?.wxSnow.value||0),v=Math.abs(car.v||0);
        if(t.kind!=='dirt'&&globalThis.createDriftFx)return;   // дым и полосы на асфальте — drift-fx.js, по колёсам физики
        if(car.mire>.25&&globalThis.createMudCarry)return;   // жижу из-под каждого колеса рисует street-cars.js (sludge)
        const dirt=t.kind==='dirt',flip=typeof carSpec==='function'&&carSpec(car).flip?Math.PI:0;
        puffs.wheels('me',{x:p.x,z:p.z,yaw:(car.rot||0)+flip,v:car.v||0,hw:car.hw||.9,hd:car.hd||1.9,dt,kind:dirt?(car.mire>.25?'mud':'dust'):'smoke',soft:car.mire>.25?.9:.55,
            power:car.mire>.25?Math.min(1,car.mire*Math.max(.35+v/12,car.slip||0)):wet>.3?0:dirt?Math.min(1,v/11):v>4?Math.max(0,(car.drift||0)-.2)*2.4:0});
    }
    // Живая гонка по сети (race-net.js): общий отсчёт и места.
    addEventListener('riverside:race-countdown',e=>{
        const d=e.detail;
        if(!autos.car||!queued||d.track!==queued.id||!d.grid)return;
        relocate(d.grid);
        begin(queued,'online',performance.now()+d.at-Date.now(),d.heat);
    });
    addEventListener('riverside:race-end',e=>{
        if(race?.mode!=='online'||race.heat!==e.detail?.heat||!e.detail.places?.length)return;
        settle(e.detail.places);
    });
    const api={tracks:raceTracks,update,
        // Машины, в которые можно врезаться (car-physics.js): соперники игры или живые гонщики.
        get rivals(){return race?.phase!=='go'?[]:race.bots?fleet.solid:race.mode==='online'?globalThis.RaceNet?.cars||[]:[];},
        get opponents(){return race?.phase==='go'?race.bots:null;},setAway,get away(){return away;},get ready(){return away||!fresh&&!zones.some(zone=>zone.waiting);},get active(){return race?.t.id||null;},get hold(){return hold||!!menu?.open;},
        get ghost(){return ghost?.mesh.visible?ghost.mesh.position:null;},carOnTrack:raceTrackAt,
        get result(){return race?.award||null;},begin:start,stop};
    return api;
}
