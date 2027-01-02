'use strict';
// Прокладывает заезды от дорог к каждому участку игроков и пишет walk/plot-drives.js.
// Запуск: node voxel-field/tools/build-plot-drives.js (после всех инструментов city-roads.js).
// Осторожно: заезд d4-1-0 проложен вручную в обход катка и магазинов (инструмент не знает о
// кварталах cityLots). После нового запуска вернуть его: за этим следит tests/small-fixes.test.js.
// Участок home-3-2 у гостиницы проходит впритык: его заезд посчитан отдельным запуском route(…, far=true).
//
// Главное правило: земля одна для всех игроков, а построенное детьми не двигается.
//  - участки в районах не меняются совсем: заезд подходит к их границе снаружи;
//  - в долине не трогаем площадки под дом и места уже построенных домов (builtHomes в homestead.js);
//  - ищем путь, где меньше всего срезать и насыпать: состояние поиска — клетка и высота полотна.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {load,WALK}=require('./harness');
const CELL=2,LEVEL=.2,GRADE=.11,HALF=2.4;
const steps=[[1,0],[2,1],[1,1],[1,2],[0,1],[-1,2],[-1,1],[-2,1],[-1,0],[-2,-1],[-1,-1],[-1,-2],[0,-1],[1,-2],[1,-1],[2,-1]];
const outside=(x,z,x0,z0,x1,z1)=>Math.hypot(Math.max(x0-x,0,x-x1),Math.max(z0-z,0,z-z1));

function game(drives){
    const g=load({drives});
    for(const f of ['country-life.js','litter.js','property-yard.js','town-ship.js','city-parts.js','forest-models.js','forest-camp.js','property.js','property-sites.js'])
        try{vm.runInContext(fs.readFileSync(path.join(WALK,f),'utf8'),g.ctx);}catch(e){console.warn(f,e.message);}
    g.get=name=>vm.runInContext(`typeof ${name}==='undefined'?null:${name}`,g.ctx);
    return g;
}
// Сразу для всех оставшихся участков места: возвращает самый дешёвый заезд. deep — самая глубокая
// выемка или насыпь; closed — клетки, куда дорога уже пробовала пойти и мешала сама себе.
// far — участок на крутом склоне: разрешаем закончить дорогу в нескольких метрах от границы.
function route(g,lots,box,deep,closed,far=false){
    const {field,plan,riverLevel,world}=g;
    const X0=box.x0,Z0=box.z0,NX=Math.floor((box.x1-X0)/CELL)+1,NZ=Math.floor((box.z1-Z0)/CELL)+1,N=NX*NZ;
    const at=(i,j)=>j*NX+i,wx=i=>X0+i*CELL,wz=j=>Z0+j*CELL;
    const clears=['countryFarmClear','litterDumpClear','propertyYardClear','townShipClear','raceTrackClear','pitClear'].map(g.get).filter(Boolean);
    const eastPads=g.get('cityEastPads')||[],estates=g.get('homeEstates'),built=g.get('builtHomes'),pads=Object.values(world.homePads),V=world;
    // Чужое: лесной лагерь, стройки у дорог — объезжаем стороной, [x, z, радиус].
    const camp=g.get('ForestCamp'),spots=camp?[...Object.values(camp.places),...Array.from({length:7},(_,d)=>camp.secrets(d).den)].map(p=>[...p,9]):[];
    const sites=g.get('propertySites');
    if(sites)for(const s of sites({properties:{mill:{rooms:2},farm:{rooms:2},service:{rooms:2}}}))spots.push([s.x,s.z,10.5]);
    // Вода: берег должен остаться пологим, ближе 3,5 м не едем, до 10 м роем не глубже метра.
    const shore=[];
    for(let z=Z0-12;z<=box.z1+12;z+=2)for(let x=X0-12;x<=box.x1+12;x+=2)if(field.height(x,z)<riverLevel)shore.push([x,z]);
    const wet=new Float32Array(N).fill(99);
    for(const [x,z] of shore)for(let v=-12;v<=12;v+=2)for(let u=-12;u<=12;u+=2){
        const i=(x+u-X0)/2,j=(z+v-Z0)/2;if(i>=0&&j>=0&&i<NX&&j<NZ)wet[at(i,j)]=Math.min(wet[at(i,j)],Math.hypot(u,v));
    }
    const other=new Float32Array(N),spare=new Float32Array(N).fill(Infinity),H=new Float32Array(N),room=new Float32Array(N),flat=new Uint8Array(N),goal=new Int8Array(N).fill(-1),slope=new Float32Array(N*2);
    for(let j=0;j<NZ;j++)for(let i=0;i<NX;i++){
        const x=wx(i),z=wz(j),k=at(i,j),h=H[k]=field.height(x,z);
        slope[2*k]=(field.height(x+1.5,z)-field.height(x-1.5,z))/3;
        slope[2*k+1]=(field.height(x,z+1.5)-field.height(x,z-1.5))/3;
        // room — насколько можно срезать или насыпать в этой клетке; −1 — ехать нельзя.
        let near=Infinity;
        for(const b of built)near=Math.min(near,outside(x,z,...b));
        for(const p of pads)near=Math.min(near,outside(x,z,p.x-6,p.z-6,p.x+6,p.z+6));
        for(const e of estates)near=Math.min(near,outside(x,z,e.x0-.5,e.z0-.5,e.x1+.5,e.z1+.5));
        room[k]=near<3?-1:near<4.4?.3:Math.min(deep,.3+(near-4.4)*.8);
        const rim=Math.max(V.x-x,x-V.x-V.width+1,V.z-z,z-V.z-V.depth+1);
        if(Math.abs(rim)<5)room[k]=Math.min(room[k],4.5);
        // У другой дороги полотно должно быть почти на её высоте, иначе одна срежет другую.
        for(const q of plan.near(x,z)){
            const gap=Math.max(.15,(q.d-4)*.7);
            if(gap<spare[k]){spare[k]=gap;other[k]=q.y;}
        }
        for(const e of plan.ends)if(Math.hypot(e.x-x,e.z-z)<e.r+6){spare[k]=.1;other[k]=e.y;}   // круглые площадки в конце дорог
        const live=plan.liveAt(x,z,2.8);
        if(wet[k]<10)room[k]=Math.min(room[k],1);
        if(wet[k]<3.5||spots.some(p=>Math.hypot(p[0]-x,p[1]-z)<p[2]))room[k]=-1;
        // Город стоит на ровной площадке: заезд идёт по ней вровень и ничего не роет.
        if(Math.abs(h-plan.level)<.02&&plan.town(x,z)){flat[k]=1;room[k]=Math.min(room[k],.4);}
        if(x>232&&x<288&&z>69&&z<115)room[k]=-1;   // детский парк
        if(eastPads.some(p=>outside(x,z,p.x0,p.z0,p.x1,p.z1)<3))room[k]=Math.min(room[k],.3);
        if(!flat[k])for(const b of plan.buildings){
            // Насыпь или выемка не должна сдвинуть землю у стен больше чем на 2 см (см. blend в driveCut).
            const d=outside(x,z,b.x0,b.z0,b.x1,b.z1);if(d>=15)continue;
            if(b.x0>=40&&b.z0>=21&&b.x1<=79&&b.z1<=90){if(d<4.5)room[k]=-1;continue;}   // эту улицу driveCut бережёт сам
            const t=Math.min(1,Math.max(0,(d-3)/3.5)),w=1-t*t*(3-2*t),gap=d<4.5?-1:Math.min(w?.02/w:9,(d-3)/1.8+.6);
            if(gap<0)room[k]=-1;else if(gap<spare[k]){spare[k]=gap;other[k]=plan.level;}
        }
        if(h<riverLevel+.6||live?.house||live?.area||clears.some(f=>f(x,z,1))||closed.some(c=>Math.hypot(c[0]-x,c[1]-z)<c[2]))room[k]=-1;
        if(plan.bridges.some(b=>outside(x,z,Math.min(b.a[0],b.b[0]),Math.min(b.a[1],b.b[1]),Math.max(b.a[0],b.b[0]),Math.max(b.a[1],b.b[1]))<7))room[k]=-1;
        // Заезд удался, если остановился у границы участка (район) или рядом с домом (долина).
        lots.forEach((lot,n)=>{
            const own=outside(x,z,lot.x0-.5,lot.z0-.5,lot.x1+.5,lot.z1+.5);
            if(lot.group!=='home'){
                if(own>0&&own<=(far?11:5.2)&&(x>lot.x0+2&&x<lot.x1-2||z>lot.z0+2&&z<lot.z1-2))goal[k]=n;
            }else if(own<=3){
                const p=world.homePads[lot.id],yard=built.find(b=>b[0]>=lot.x0-1&&b[2]<=lot.x1+1&&b[1]>=lot.z0&&b[3]<=lot.z1);
                const cx=(lot.x0+lot.x1)/2,cz=(lot.z0+lot.z1)/2;
                if((yard?outside(x,z,...yard):p?outside(x,z,p.x-6,p.z-6,p.x+6,p.z+6):outside(x,z,cx,cz,cx,cz))<12)goal[k]=n;
            }
        });
    }
    // Состояние: клетка, высота полотна и направление (поворот не круче 45° за шаг).
    const levels=2*Math.round(deep/LEVEL)+1,mid=(levels-1)/2,L=levels*16,S=N*L;
    const base=Int32Array.from(H,h=>Math.round(h/LEVEL));
    const dist=new Float32Array(S).fill(Infinity),prev=new Int32Array(S).fill(-1),seed=new Map();
    let hd=new Float32Array(1<<20),hs=new Int32Array(1<<20),size=0;
    const push=(s,d)=>{
        if(size===hd.length){const a=new Float32Array(size*2),b=new Int32Array(size*2);a.set(hd);b.set(hs);hd=a;hs=b;}
        let n=size++;while(n){const p=(n-1)>>1;if(hd[p]<=d)break;hd[n]=hd[p];hs[n]=hs[p];n=p;}hd[n]=d;hs[n]=s;
    };
    const lines=[...plan.roads.filter(r=>r.kind==='dirt').map(r=>({to:r.to,s:r.samples})),{to:'Центр',s:plan.samples.slice(0,4)},
        ...plan.live.roads.filter(r=>/asphalt|lane|dirt/.test(r.kind)).map(r=>({to:'city',s:r.samples}))];
    for(const {to,s} of lines)for(const p of s){
        const i=Math.round((p.x-X0)/CELL),j=Math.round((p.z-Z0)/CELL);
        if(i<2||j<2||i>=NX-2||j>=NZ-2||s.some(q=>q.bridge&&Math.hypot(q.x-p.x,q.z-p.z)<7))continue;
        const k=at(i,j),y=p.y??field.height(p.x,p.z),l=Math.round(y/LEVEL)-base[k]+mid;
        if(l<0||l>=levels||seed.has(k))continue;
        seed.set(k,{x:p.x,z:p.z,y,to});
        for(let t=0;t<16;t++){const n=k*L+l*16+t;dist[n]=0;push(n,0);}
    }
    let end=-1;
    while(size){
        const d=hd[0],n=hs[0];size--;
        {const ld=hd[size],ls=hs[size];let q=0;for(;;){let m=2*q+1;if(m>=size)break;if(m+1<size&&hd[m+1]<hd[m])m++;if(hd[m]>=ld)break;hd[q]=hd[m];hs[q]=hs[m];q=m;}hd[q]=ld;hs[q]=ls;}
        if(d>dist[n])continue;
        const t=n&15,l=(n%L)>>4,k=Math.floor(n/L),i=k%NX,j=(k-i)/NX,y=(base[k]+l-mid)*LEVEL;
        // Виток не должен проходить рядом со своим же началом: срезал бы его.
        {let q=n,s=0,px=i,pz=j,bad=false;
            while((q=prev[q])>=0){
                const a=Math.floor(q/L),ai=a%NX,aj=(a-ai)/NX;s+=CELL*Math.hypot(ai-px,aj-pz);px=ai;pz=aj;
                if(s<10)continue;
                const near=CELL*Math.hypot(ai-i,aj-j);if(near>20)continue;
                if(near<(s<16?6.5:6.5+1.3*Math.abs(y-(base[a]+((q%L)>>4)-mid)*LEVEL))){bad=true;break;}
            }
            if(bad)continue;}
        if(d>0&&goal[k]>=0&&room[k]>=0&&Math.abs(y-H[k])<=(far||lots[goal[k]].group==='home'?1.5:.3)){end=n;break;}
        for(let turn=-2;turn<=2;turn++){
            const w=t+turn&15,[a,b]=steps[w],u=i+a,v=j+b;if(u<1||v<1||u>=NX-1||v>=NZ-1)continue;
            const m=at(u,v);if(room[m]<0)continue;
            const len=Math.hypot(a,b)*CELL,rise=Math.floor((far?.135:GRADE)*len/LEVEL+1e-6);
            // Поперечный уклон: склон под краями полотна тоже придётся ровнять.
            const side=Math.abs(-b*slope[2*m]+a*slope[2*m+1])/Math.hypot(a,b),hollow=side*HALF*.6;
            if(room[m]<.5&&side>.33)continue;
            const here=base[k]+l-mid;
            for(let r=-rise;r<=rise;r++){
                const yy=(here+r)*LEVEL,e=Math.abs(yy-H[m])+hollow;
                if(e>(flat[m]?.12:Math.max(room[m],.45))||yy<riverLevel+.7||Math.abs(yy-other[m])>spare[m]+.1)continue;
                const nl=here+r-base[m]+mid;if(nl<0||nl>=levels)continue;
                const c=d+len*(1+.4*e*e+12*(r*LEVEL/len)**2)+[0,1.2,8][Math.abs(turn)],q=m*L+nl*16+w;
                if(c<dist[q]){dist[q]=c;prev[q]=n;push(q,dist[q]);}
            }
        }
    }
    if(end<0)return null;
    const pts=[];let s=end;
    for(;;){const l=(s%L)>>4,k=Math.floor(s/L),i=k%NX;pts.push([wx(i),wz((k-i)/NX),(base[k]+l-mid)*LEVEL]);if(prev[s]<0)break;s=prev[s];}
    const from=seed.get(Math.floor(s/L));pts.reverse();pts[0]=[from.x,from.z,from.y];
    return {lot:lots[goal[Math.floor(end/L)]],from:from.to,cost:dist[end],pts};
}
// Где витки дороги лежат так близко, что один срезал бы другой.
function tangle(p){
    for(let i=0;i<p.length;i++)for(let j=i+6;j<p.length;j++){
        const s=(j-i)*1.5,d=Math.hypot(p[i][0]-p[j][0],p[i][1]-p[j][1]);
        const need=s<15?8*Math.sin(s/10):5.6+1.3*Math.abs(p[i][2]-p[j][2]);
        if(d<need)return p[j];
    }
    return null;
}
// Плавная линия: сглаживаем углы сетки, шаг 1,5 м, ровный подъём без кочек.
function finish(g,{lot,pts},far){
    const {plan,field}=g,len=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
    const resample=(p,step)=>{
        const L=[0];for(let i=1;i<p.length;i++)L.push(L[i-1]+len(p[i],p[i-1]));
        const total=L.at(-1),n=Math.max(2,Math.round(total/step));
        return Array.from({length:n+1},(_,k)=>{const t=total*k/n;let i=1;while(i<p.length-1&&L[i]<t)i++;const f=(t-L[i-1])/((L[i]-L[i-1])||1);return p[i].map((v,c)=>p[i-1][c]+(v-p[i-1][c])*f);});
    };
    let p=resample(pts,1);
    for(let n=0;n<22;n++)p=p.map((q,i)=>i&&i<p.length-1?q.map((v,c)=>v*.5+(p[i-1][c]+p[i+1][c])*.25):q);
    p=resample(p,1.5);
    const last=p.at(-1);if(lot.group!=='home'&&!far)last[2]=field.height(last[0],last[1]);
    // У начала полотно вровень с дорогой или городской площадкой, от которой отходит заезд.
    const join=p.map(([x,z])=>{const r=plan.near(x,z).find(r=>r.d<(r.road.access?r.road.core:r.road.core+1));return r?r.y:plan.town(x,z)&&(Math.abs(field.height(x,z)-plan.level)<.02||(g.get('cityEastPads')||[]).some(p=>outside(x,z,p.x0,p.z0,p.x1,p.z1)<1.6))?plan.level:null;});
    let head=0;while(head<p.length-3&&join[head]!==null){p[head][2]=join[head];head++;}
    const lock=i=>i<Math.max(1,head)||i===p.length-1;
    for(let pass=0;pass<8;pass++){
        for(const dir of [1,-1])for(let m=1;m<p.length;m++){
            const i=dir>0?m:p.length-1-m,j=i-dir;if(lock(i))continue;
            const lim=.13*len(p[i],p[j]);p[i][2]=Math.max(p[j][2]-lim,Math.min(p[j][2]+lim,p[i][2]));
        }
        if(pass<6)p=p.map((q,i)=>lock(i)?q:[q[0],q[1],(2*q[2]+p[i-1][2]+p[i+1][2])/4]);
    }
    return p.map(([x,z,y])=>[+x.toFixed(2),+z.toFixed(2),+y.toFixed(3)]);
}
module.exports={game,route,finish,tangle};
if(require.main===module){
    const only=process.argv[2]?.split(','),out=process.argv[3]||path.join(WALK,'plot-drives.js');
    const drives=[],first=game([]),lots=first.ctx.allHomeLots(first.world);
    for(const id of [...new Set(lots.map(l=>l.group))]){
        if(only&&!only.includes(id))continue;
        let left=lots.filter(l=>l.group===id);
        const near={d1:[-20,130,-300,-105],home:[-126,60,-30,150]}[id],m=75;
        const box=near?{x0:near[0],x1:near[1],z0:near[2],z1:near[3]}:{x0:Math.min(...left.map(l=>l.x0))-m,x1:Math.max(...left.map(l=>l.x1))+m,z0:Math.min(...left.map(l=>l.z0))-m,z1:Math.max(...left.map(l=>l.z1))+m};
        let deep=3,closed=[],far=false,shift=0;
        const beside=(g,l,m=3.4)=>[...g.plan.roads,...g.plan.live.roads.filter(r=>/asphalt|lane|dirt/.test(r.kind))]
            .some(r=>r.samples.some(p=>outside(p.x,p.z,l.x0-.5,l.z0-.5,l.x1+.5,l.z1+.5)<r.half+m));
        while(left.length){
            const g=game(drives);
            // У районов заезд подходит к границе, поэтому участок у готовой дороги уже с заездом.
            left=left.filter(l=>{const ok=(id!=='home'||l.id==='home-2-0')&&beside(g,l);if(ok)console.log(l.id,'дорога уже рядом');return !ok;});
            if(!left.length)break;
            // Сначала участки, где уже живут: им — самый удобный путь.
            const lived=left.filter(l=>l.id==='home-2-1'||l.id==='home-2-2');
            const found=route(g,lived.length?lived:left,box,deep,closed,far);
            // Крутые места: разрешаем срезать глубже, но только когда иначе никак.
            if(!found){if(deep<7.5){deep+=1.5;closed=[];continue;}
                if(!far){far=true;deep=6;closed=[];continue;}
                // Узкие места между домом и склоном: пробуем ту же сетку со сдвигом на метр.
                if(shift<3){shift++;box.x0+=shift===2?-1:1;box.z0+=shift===2?1:0;far=false;deep=3;closed=[];continue;}
                const near=left.filter(l=>beside(g,l,3.4));
                if(near.length){for(const l of near)console.log(l.id,'дорога проходит мимо');left=left.filter(l=>!near.includes(l));deep=3;far=false;continue;}
                console.log(id,'нет пути:',left.map(l=>l.id).join(' '));break;}
            const pts=finish(g,found,far),bad=tangle(pts);
            if(bad&&closed.length<30){closed.push([bad[0],bad[1],3]);continue;}
            drives.push({to:found.lot.id,from:found.from,pts});
            console.log(found.lot.id,'от',found.from,(pts.length*1.5).toFixed(0)+' м','цена',found.cost.toFixed(0),far?'не до границы':'',bad?'ПЕТЛЯ':'');
            left=left.filter(l=>l!==found.lot);closed=[];far=false;deep=3;
        }
    }
    fs.writeFileSync(out,`'use strict';
// Заезды от дорог к участкам игроков: [x, z, высота] через 1,5 м.
// Построено voxel-field/tools/build-plot-drives.js, руками не править.
const plotDrives=${JSON.stringify(drives).replace(/\],\[/g,'],\n[')};
`);
}
