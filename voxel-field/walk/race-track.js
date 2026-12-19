'use strict';
// Автодром на «Дальних лугах» (19.12.2026). Три заезда, всё понятно по картинкам:
//   dirt  — грунтовая трасса ~600 м: лужи грязи (bog.js), брод через ручей, горка, трамплин; 2 круга;
//   ring  — асфальтовое кольцо ~500 м с красно-белыми бордюрами и отбойниками; 3 круга;
//   drift — асфальтовая площадка с конусами внутри кольца: 60 с ехать боком, очки из c.drift.
// Заезд на время в одиночку и прозрачный «призрак» своего лучшего круга (хранится только на
// устройстве, localStorage). Ворота, круги и светофор — общие для всех заездов (и для живых
// гонок по сети, race-net.js: globalThis.RaceNet).
//
// Часть без THREE (её читают frontier.js, тесты и build-скрипты):
//   raceTracks              — трассы: центр-линия, ширина, ворота, старт
//   raceTrackShape(x,z,y)   — рельеф автодрома: луг выровнен, кольцо и площадка плоские,
//                             у грунтовки своя «дорога» с горкой и трамплином; вызывает frontier.js
//   raceTrackClear(x,z,m)   — тут не растут деревья, кусты и трава (как litterDumpClear)
//   raceTrackAt(x,z)        — {id,half,dist,s} ближайшей трассы или null
// createRaceTrack(THREE,scene,opts) — сами трассы в мире, заезды, призрак, значки сверху.

// Восточнее участков района (homestead.js d3: x 241–300, z −59…0) — их землю не трогаем.
const raceArea={x0:308,x1:462,z0:-94,z1:84,edge:16,base:10};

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
    // Грунтовка: вокруг кольца, на юге спускается к ручью (брод), на севере — через горку.
    const dirt={id:'dirt',kind:'dirt',half:4.2,laps:2,icon:'mud',
        points:[[326,20],[338,48],[360,62],[396,64],[432,52],[446,12],[440,-30],[426,-64],[404,-86],[372,-92],
                [346,-102],[330,-96],[324,-72],[330,-50],[324,-26]],
        // Лужи грязи — доли длины круга, радиус, м.
        puddles:[[.13,5],[.49,4.6],[.86,5.4]],
        hill:[.29,2.6,22],        // горка: доля круга, высота, полудлина
        jump:[.42,1.4,8],         // трамплин: доля круга, высота кромки, длина въезда
        gates:6};
    // Кольцо: шпилька на западе, длинная прямая на севере — там старт.
    const ring={id:'ring',kind:'asphalt',half:5.2,laps:3,icon:'ring',
        points:[[346,28],[372,32],[402,24],[414,0],[410,-28],[396,-46],[404,-62],[388,-76],[360,-74],[344,-60],
                [356,-40],[346,-24],[338,0]],
        gates:7};
    for(const t of [dirt,ring]){
        t.line=raceLoop(t.points);t.length=t.line.total;
        const at=f=>t.line[Math.min(t.line.length-1,Math.floor(f*t.line.length))];
        t.at=at;
        // Ворота поровну по кругу; нулевые — старт/финиш.
        t.gateList=Array.from({length:t.gates},(_,i)=>{const p=at(i/t.gates);return {x:p.x,z:p.z,tx:p.tx,tz:p.tz,s:p.s,i};});
        const s0=t.gateList[0];
        t.start={x:s0.x-s0.tx*9,z:s0.z-s0.tz*9,yaw:Math.atan2(s0.tx,s0.tz)};
        // 4 места на старте: два ряда по два, за линией.
        t.grid=[0,1,2,3].map(k=>{const back=7+Math.floor(k/2)*7,side=(k%2?-1:1)*t.half*.45;
            return {x:s0.x-s0.tx*back-s0.tz*side,z:s0.z-s0.tz*back+s0.tx*side,yaw:t.start.yaw};});
    }
    dirt.mud=dirt.puddles.map(([f,r],i)=>{const p=dirt.at(f);return {x:+p.x.toFixed(1),z:+p.z.toFixed(1),r,seed:2.7+i*1.9};});
    // Дрифт-площадка внутри кольца: круглый асфальт с конусами.
    const drift={id:'drift',kind:'pad',x:376,z:-8,r:15,laps:0,icon:'drift',time:60};
    drift.start={x:drift.x-drift.r+4,z:drift.z,yaw:0};
    drift.grid=[0,1,2,3].map(k=>({x:drift.x-drift.r+4+(k%2)*3.2,z:drift.z-4+Math.floor(k/2)*8,yaw:0}));
    return {dirt,ring,drift,list:[dirt,ring,drift]};
})();

// Сетка 8 м: какие точки трасс рядом (быстрый поиск ближайшей точки для рельефа и травы).
const raceGrid=(()=>{
    const C=8,R=20,map=new Map();
    for(const t of [raceTracks.dirt,raceTracks.ring])t.line.forEach((p,i)=>{
        for(let gx=Math.floor((p.x-R)/C);gx<=Math.floor((p.x+R)/C);gx++)
            for(let gz=Math.floor((p.z-R)/C);gz<=Math.floor((p.z+R)/C);gz++){
                const k=gx+','+gz;let a=map.get(k);if(!a)map.set(k,a=[]);a.push(t.id,i);
            }
    });
    return {C,R,map};
})();
function raceNear(x,z,id){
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
    return {id:best.id,track:raceTracks[best.id],dist:m.d,s:m.s,i:best.i};
}
function raceTrackAt(x,z){
    const d=raceTracks.drift,pd=Math.hypot(x-d.x,z-d.z);
    if(pd<d.r)return {id:'drift',track:d,dist:0,s:0};
    const n=raceNear(x,z);
    return n&&n.dist<=n.track.half?n:null;
}
const raceSmooth=(a,b,x)=>{const t=Math.max(0,Math.min(1,(x-a)/(b-a)));return t*t*(3-2*t);};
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
        const W=10;
        for(let i=0;i<n;i++){let a=0;for(let k=-W;k<=W;k++)a+=raw[(i+k+n)%n];out[i]=a/(2*W+1);}
        // Брод: где дорога пересекает ручей, она уходит под воду на ~35 см и плавно выходит.
        const water=typeof riverLevel==='number'?riverLevel:4.38,fords=[];
        for(let i=0;i<n;i++)if(raw[i]<water+.2&&!fords.some(f=>Math.abs(f-i)<12))fords.push(i);
        for(const lo of fords)for(let k=-70;k<=70;k++){const i=(lo+k+n)%n;out[i]=Math.min(out[i],water-.35+.16*Math.max(0,Math.abs(k)-4));}
        raceDirtProfile={n,out,fords};
    }
    const P=raceDirtProfile,f=((s%L)+L)%L/L*P.n,i=Math.floor(f),a=P.out[i%P.n],b=P.out[(i+1)%P.n];
    let y=a+(b-a)*(f-i);
    const [hf,hh,hl]=t.hill,dh=Math.abs(s-hf*L);
    if(dh<hl)y+=hh*.5*(1+Math.cos(Math.PI*dh/hl));
    // Трамплин: ровный подъём на длине въезда, сразу за кромкой — обрыв вниз.
    const [jf,jh,jl]=t.jump,dj=s-jf*L;
    if(dj>-jl&&dj<=0)y+=jh*raceSmooth(-jl,0,dj)**.8;
    return y;
}
// Рельеф: вызывается из frontier.js для каждой вершины земли вне долины.
// raw(x,z) — земля без автодрома (нужна, чтобы один раз снять профиль грунтовки).
function raceMeadow(y,m){return m?y+(raceArea.base+(y-raceArea.base)*.1-y)*m:y;}
function raceTrackShape(x,z,y,raw){
    const A=raceArea;
    if(x<A.x0-30||x>A.x1+30||z<A.z0-40||z>A.z1+30)return y;
    const keep=raceEstateKeep(x,z);
    if(!keep)return y;
    // Внутри — луг: холмы прижаты к земле, остаются пологие бугры.
    let out=raceMeadow(y,raceAreaMask(x,z));
    // Каждая трасса отдельно (не только ближайшая): иначе на границе между ними ступенька.
    const nd=raceNear(x,z,'dirt'),nr=raceNear(x,z,'ring');
    if(nd&&raw){
        const t=nd.track,deck=raceDirtDeck(nd.s,(px,pz)=>raceMeadow(raw(px,pz),raceAreaMask(px,pz)));
        out+=(deck-out)*raceSmooth(t.half+Math.max(8,Math.min(14,3*Math.abs(deck-out))),t.half+.8,nd.dist);
    }
    if(nr)out+=(A.base-out)*raceSmooth(nr.track.half+9,nr.track.half+2,nr.dist);
    const d=raceTracks.drift,dd=Math.hypot(x-d.x,z-d.z);
    if(dd<d.r+8)out+=(A.base-out)*raceSmooth(d.r+8,d.r+1,dd);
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
    if(x<A.x0-25||x>A.x1+25||z<A.z0-35||z>A.z1+25)return false;
    const d=raceTracks.drift;
    if(Math.hypot(x-d.x,z-d.z)<d.r+3+m)return true;
    const n=raceNear(x,z);
    return !!n&&n.dist<n.track.half+(n.track.kind==='asphalt'?4:2.2)+m;
}
if(typeof bogZones!=='undefined')bogZones.push(...raceTracks.dirt.mud);

// ---------- в мире ----------
function createRaceTrack(T,scene,{ground,texture,collision,autos,riverLevel:water=4.38}){
    const root=new T.Group();root.name='race-track';scene.add(root);
    const {dirt,ring,drift}=raceTracks;
    const A=raceArea,near=p=>p.x>A.x0-60&&p.x<A.x1+60&&p.z>A.z0-70&&p.z<A.z1+60;
    let built=false;
    // Лента по земле (как дороги города): ряд вершин каждые ~0,6 м поперёк и 1 м вдоль.
    function band(line,from,to,lift,material,uv,closed=true,colors=null){
        const across=Math.max(1,Math.ceil((to-from)/.6)),row=across+1,pos=[],uvs=[],idx=[],col=[];
        const n=line.length+(closed?1:0);
        for(let i=0;i<n;i++){
            const p=line[i%line.length];
            for(let c=0;c<=across;c++){
                const s=from+(to-from)*c/across,x=p.x-p.tz*s,z=p.z+p.tx*s;
                pos.push(x,ground(x,z)+lift,z);
                if(uv==='world'||uv==='dirt'){const k=uv==='dirt'?3:7;uvs.push(x/k,z/k);}else uvs.push(c/across,(i<line.length?p.s:line.total)/uv);
                if(colors)col.push(...colors(p,i,c));
            }
            if(i)for(let c=0;c<across;c++){const k=i*row+c,q=k-row;idx.push(q,q+1,k,q+1,k+1,k);}
        }
        const g=new T.BufferGeometry();
        g.setAttribute('position',new T.Float32BufferAttribute(pos,3));g.setAttribute('uv',new T.Float32BufferAttribute(uvs,2));
        if(colors)g.setAttribute('color',new T.Float32BufferAttribute(col,3));
        g.setIndex(idx);g.computeVertexNormals();
        const m=new T.Mesh(g,material);m.receiveShadow=true;root.add(m);return m;
    }
    const lambert=o=>new T.MeshLambertMaterial({polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1,...o});
    const dirtMat=lambert({color:0xf2e6d0}),asphaltMat=lambert({color:0xf0f0f0,polygonOffsetFactor:-2,polygonOffsetUnits:-2});
    const curbMat=lambert({vertexColors:true,polygonOffsetFactor:-3,polygonOffsetUnits:-3});
    texture('models/ground-dirt.webp').then(t=>{t=t.clone();t.wrapS=t.wrapT=T.RepeatWrapping;t.needsUpdate=true;dirtMat.map=t;dirtMat.needsUpdate=true;}).catch(()=>{});
    texture('city/asphalt2.webp').then(t=>{t=t.clone();t.wrapS=t.wrapT=T.RepeatWrapping;t.needsUpdate=true;asphaltMat.map=t;asphaltMat.needsUpdate=true;}).catch(()=>{});

    // Препятствия: шины-отбойники и бетонные блоки — круги и прямоугольники для collision.js.
    const solids=[];
    collision?.add((x0,z0,x1,z1,out)=>{
        if(x1<A.x0-40||x0>A.x1+40||z1<A.z0-40||z0>A.z1+40)return;
        for(const s of solids)if(s.x>x0-2&&s.x<x1+2&&s.z>z0-2&&s.z<z1+2)out.push(s);
    });
    // Где поставить отбойники: снаружи крутых поворотов (там вылетают).
    function outsideOfBends(t,gap,minTurn){
        const L=t.line,out=[];
        let last=-1e9;
        for(let i=0;i<L.length;i++){
            const a=L[(i-6+L.length)%L.length],b=L[(i+6)%L.length];
            const turn=a.tx*b.tz-a.tz*b.tx;              // >0 — поворот налево
            if(Math.abs(turn)<minTurn||L[i].s-last<gap)continue;
            last=L[i].s;
            const side=turn>0?-1:1,p=L[i],off=t.half+1.6;
            out.push({x:p.x-p.tz*off*side,z:p.z+p.tx*off*side,yaw:Math.atan2(p.tx,p.tz)});
        }
        return out;
    }
    function build(){
        built=true;
        // Грунтовка: лента грязно-коричневая, края мягко уходят в траву.
        band(dirt.line,-dirt.half,dirt.half,.04,dirtMat,'dirt');
        // Кольцо и площадка — асфальт, на кольце красно-белые бордюры.
        band(ring.line,-ring.half,ring.half,.05,asphaltMat,'world');
        const stripe=(p,i,c)=>Math.floor(p.s/2.2)%2?[.92,.92,.9]:[.78,.12,.1];
        band(ring.line,ring.half-.15,ring.half+.75,.075,curbMat,4,true,stripe);
        band(ring.line,-ring.half-.75,-ring.half+.15,.075,curbMat,4,true,stripe);
        {
            const N=48,R=drift.r,pos=[],uv=[],idx=[];
            for(let r=0;r<=Math.ceil(R/.8);r++)for(let k=0;k<=N;k++){
                const rr=Math.min(R,r*.8),a=k/N*Math.PI*2,x=drift.x+Math.cos(a)*rr,z=drift.z+Math.sin(a)*rr;
                pos.push(x,ground(x,z)+.05,z);uv.push(x/7,z/7);
                if(r&&k<N)idx.push((r-1)*(N+1)+k,(r-1)*(N+1)+k+1,r*(N+1)+k,(r-1)*(N+1)+k+1,r*(N+1)+k+1,r*(N+1)+k);
            }
            const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(pos,3));g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
            g.setIndex(idx);g.computeVertexNormals();const m=new T.Mesh(g,asphaltMat);m.receiveShadow=true;root.add(m);
        }
        cones();arches();signs();barriers();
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
        for(const [geo,mat] of parts){
            const m=new T.InstancedMesh(geo,mat,spots.length);m.castShadow=true;
            spots.forEach(([x,z],i)=>{d.position.set(x,ground(x,z)+.05,z);d.updateMatrix();m.setMatrixAt(i,d.matrix);});
            root.add(m);
        }
        for(const [x,z] of spots.slice(0,10))solids.push({x,z,r:.22,tag:'cone'});
    }
    // Арки-ворота: две стойки и перекладина с полотном. На старте — клетчатое и светофор.
    const gateViews=new Map();
    function canvasTex(w,h,draw){
        const c=document.createElement('canvas');c.width=w;c.height=h;draw(c.getContext('2d'),w,h);
        const t=new T.CanvasTexture(c);t.colorSpace=T.SRGBColorSpace;t.anisotropy=4;return t;
    }
    const checker=canvasTex(256,32,(g,w,h)=>{for(let i=0;i<16;i++)for(let j=0;j<2;j++){g.fillStyle=(i+j)%2?'#111':'#f4f4f4';g.fillRect(i*16,j*16,16,16);}});
    const poleMat=new T.MeshStandardMaterial({color:0xd9d9d6,metalness:.4,roughness:.45});
    function arch(t,gate,start){
        const width=(t.half+1.2)*2,group=new T.Group(),h=5.2;
        const pole=new T.CylinderGeometry(.13,.16,h,10);pole.translate(0,h/2,0);
        for(const side of [-1,1]){const m=new T.Mesh(pole,poleMat);m.position.x=side*width/2;m.castShadow=true;group.add(m);}
        const banner=new T.Mesh(new T.BoxGeometry(width,.7,.08),start?new T.MeshStandardMaterial({map:checker,roughness:.7}):
            new T.MeshStandardMaterial({color:0x2c7a3c,emissive:0x1b5e2a,emissiveIntensity:.0,roughness:.6}));
        banner.position.y=h-.35;banner.castShadow=true;group.add(banner);
        const yaw=Math.atan2(gate.tx,gate.tz);
        group.position.set(gate.x,ground(gate.x,gate.z),gate.z);group.rotation.y=yaw;
        root.add(group);
        for(const side of [-1,1])solids.push({x:gate.x+Math.cos(yaw)*side*width/2,z:gate.z-Math.sin(yaw)*side*width/2,r:.2,tag:'gate'});
        let lamps=null;
        if(start){
            // Светофор: три красных и зелёный, на перекладине.
            lamps=[];const box=new T.Mesh(new T.BoxGeometry(1.9,.55,.3),new T.MeshStandardMaterial({color:0x1d1f22,roughness:.6}));
            box.position.set(0,h+.3,0);group.add(box);
            for(let k=0;k<4;k++){
                const on=k<3?0xff2a1a:0x2bff55,mat=new T.MeshStandardMaterial({color:0x2a2a2a,emissive:on,emissiveIntensity:0});
                const l=new T.Mesh(new T.SphereGeometry(.17,14,10),mat);l.position.set(-.69+k*.46,h+.3,.16);group.add(l);
                const back=l.clone();back.position.z=-.16;group.add(back);
                lamps.push({mat,on,back});
            }
        }
        gateViews.set(t.id+':'+gate.i,{banner,lamps});
        return {banner,lamps};
    }
    function arches(){
        for(const t of [dirt,ring])for(const g of t.gateList)arch(t,g,g.i===0);
    }
    // Большие картинки над стартом: какой это заезд. Без слов — грязь, кольцо, дрифт.
    const pictures=[];
    function picture(kind){
        return canvasTex(256,256,(g,w,h)=>{
            g.fillStyle='rgba(255,255,255,.92)';g.beginPath();g.arc(128,128,122,0,7);g.fill();
            g.lineWidth=10;g.strokeStyle='#2b2b2b';g.stroke();
            if(kind==='mud'){
                g.fillStyle='#6b4a2b';g.beginPath();g.ellipse(128,182,92,30,0,0,7);g.fill();
                g.fillStyle='#8a6237';for(const [x,y,r] of [[60,120,12],[196,110,10],[160,82,8],[92,86,7]]){g.beginPath();g.arc(x,y,r,0,7);g.fill();}
                car(g,128,150,-.25,'#2f6fb5');
            }else if(kind==='ring'){
                g.strokeStyle='#4a4a4a';g.lineWidth=34;g.beginPath();g.ellipse(128,140,80,52,0,0,7);g.stroke();
                g.setLineDash([10,10]);g.lineWidth=6;g.strokeStyle='#d8241c';g.beginPath();g.ellipse(128,140,99,71,0,0,7);g.stroke();g.setLineDash([]);
                for(let i=0;i<4;i++)for(let j=0;j<3;j++){g.fillStyle=(i+j)%2?'#111':'#fff';g.fillRect(150+i*14,40+j*14,14,14);}
                g.fillStyle='#555';g.fillRect(146,40,5,80);
            }else{
                g.strokeStyle='rgba(120,120,120,.55)';g.lineWidth=14;g.lineCap='round';
                for(const r of [30,52,74]){g.beginPath();g.arc(70,190,r,-1.2,-.1);g.stroke();}
                car(g,150,120,.75,'#c62f2f');
                g.fillStyle='#e2531d';for(const x of [52,204]){g.beginPath();g.moveTo(x,220);g.lineTo(x-12,244);g.lineTo(x+12,244);g.fill();}
            }
        });
        function car(g,x,y,a,color){
            g.save();g.translate(x,y);g.rotate(a);g.fillStyle=color;g.beginPath();g.roundRect(-46,-20,92,40,12);g.fill();
            g.fillStyle='#bfe0f5';g.fillRect(-10,-15,26,30);g.fillStyle='#1b1b1b';
            for(const [wx,wy] of [[-28,-23],[22,-23],[-28,17],[22,17]])g.fillRect(wx,wy,14,6);g.restore();
        }
    }
    function signs(){
        for(const t of [dirt,ring,drift]){
            const tex=picture(t.icon),m=new T.Sprite(new T.SpriteMaterial({map:tex,depthWrite:false}));
            m.scale.set(3,3,1);const s=t.start,side=(t.half||4)+2.6;
            // Сбоку от старта, чтобы не загораживать дорогу из машины.
            const sx=s.x+Math.cos(s.yaw)*side,sz=s.z-Math.sin(s.yaw)*side;
            m.position.set(sx,ground(sx,sz)+3.4,sz);root.add(m);
            // Светящийся квадрат на земле: сюда заехать и остановиться.
            const pad=new T.Mesh(new T.PlaneGeometry(4.2,6.4),new T.MeshBasicMaterial({color:0xffe36a,transparent:true,opacity:.25,depthWrite:false}));
            pad.rotation.set(-Math.PI/2,0,s.yaw);pad.position.set(s.x,ground(s.x,s.z)+.09,s.z);root.add(pad);
            pictures.push({t,sprite:m,pad});
        }
    }
    // Шины-отбойники снаружи поворотов (Poly Haven old_tyre, уже в игре: litter/tyre.glb) и
    // бетонные блоки вдоль прямой кольца (Poly Haven concrete_road_barrier, race/barrier.glb).
    function barriers(){
        const loader=T.GLTFLoader?new T.GLTFLoader():null;
        const tyreSpots=[...outsideOfBends(dirt,.9,.16),...outsideOfBends(ring,.8,.2)];
        const blockSpots=[];
        {
            // Бетонные блоки вдоль первой прямой кольца, снаружи (дальше от середины кольца).
            const L=ring.line,cx=L.reduce((a,p)=>a+p.x,0)/L.length,cz=L.reduce((a,p)=>a+p.z,0)/L.length,off=ring.half+2.2;
            for(const p of L){
                if(p.s<ring.length*.03||p.s>ring.length*.2||Math.floor(p.s)%2)continue;
                const a={x:p.x-p.tz*off,z:p.z+p.tx*off},b={x:p.x+p.tz*off,z:p.z-p.tx*off};
                const o=Math.hypot(a.x-cx,a.z-cz)>Math.hypot(b.x-cx,b.z-cz)?a:b;
                blockSpots.push({...o,yaw:Math.atan2(p.tx,p.tz)+Math.PI/2});
            }
        }
        for(const s of tyreSpots)solids.push({x:s.x,z:s.z,r:.42,tag:'tyre'});
        for(const s of blockSpots)solids.push({x:s.x,z:s.z,hw:.78,hd:.32,rot:s.yaw,tag:'block'});
        const place=(url,spots,stack,scale)=>loader?.load(url,gltf=>{
            const meshes=[];gltf.scene.updateMatrixWorld(true);gltf.scene.traverse(o=>{if(o.isMesh)meshes.push(o);});
            const d=new T.Object3D(),count=spots.length*stack;
            for(const src of meshes){
                const m=new T.InstancedMesh(src.geometry,src.material,count);m.castShadow=m.receiveShadow=true;
                let i=0;
                for(const s of spots)for(let k=0;k<stack;k++){
                    d.position.set(s.x,ground(s.x,s.z)+k*.24*scale,s.z);d.rotation.set(0,s.yaw+k*.7,0);d.scale.setScalar(scale);d.updateMatrix();
                    m.setMatrixAt(i++,d.matrix.clone().multiply(src.matrixWorld));
                }
                m.frustumCulled=false;root.add(m);
            }
        },undefined,e=>console.warn('автодром: модель',url,e));
        place('litter/tyre.glb',tyreSpots,2,1);
        place('race/barrier.glb',blockSpots,1,1);
    }

    // ---------- заезд ----------
    const store='riverside.race.v2';
    let saved={};try{saved=JSON.parse(localStorage.getItem(store)||'{}')||{};}catch{}
    function keep(){try{localStorage.setItem(store,JSON.stringify(saved));}catch{}}
    const hud=document.createElement('div');hud.id='race-hud';hud.hidden=true;
    hud.innerHTML='<div class="rh-lights"><i></i><i></i><i></i><i></i></div><div class="rh-laps"></div><div class="rh-time"></div><div class="rh-best"></div><div class="rh-drift"><b></b><span></span></div><div class="rh-finish" hidden></div>';
    document.body.append(hud);
    const $=c=>hud.querySelector('.rh-'+c);
    let race=null,ghost=null,hold=false,idle=0,finishTimer=0,onPad=null;
    const fmt=ms=>{const s=ms/1000,m=Math.floor(s/60);return (m?m+':'+String(Math.floor(s%60)).padStart(2,'0'):Math.floor(s))+'.'+Math.floor(s*10%10);};
    let audio=null;
    function beep(f,len){
        try{audio??=new (window.AudioContext||window.webkitAudioContext)();const o=audio.createOscillator(),g=audio.createGain();
            o.frequency.value=f;o.type='square';g.gain.setValueAtTime(.06,audio.currentTime);g.gain.exponentialRampToValueAtTime(.001,audio.currentTime+len);
            o.connect(g).connect(audio.destination);o.start();o.stop(audio.currentTime+len);}catch{}
    }
    function lights(n){   // n красных горят (3..0), go — зелёный
        const view=race&&race.t.id!=='drift'?gateViews.get(race.t.id+':0'):null;
        const go=n<0;
        [...$('lights').children].forEach((e,k)=>e.className=go?(k===3?'go':''):(k<n?'red':''));
        if(view?.lamps)view.lamps.forEach((l,k)=>{l.mat.emissiveIntensity=go?(k===3?2.4:0):(k<n?2.4:0);});
    }
    function begin(t,car,at=performance.now()+3000){
        for(const q of pictures)q.pad.visible=false;
        race={t,phase:'count',goAt:at,lap:1,gate:0,lapStart:0,startTime:0,frames:[],score:0,combo:0,last:-1,blink:0,hitId:autos.sound?.hitId||0};
        hold=true;hud.hidden=false;$('finish').hidden=true;
        hud.className=t.id==='drift'?'drift':'';
        $('best').textContent=t.id==='drift'?(saved.drift?'🏆 '+saved.drift:''):(saved[t.id]?.time?'👻 '+fmt(saved[t.id].time):'');
    }
    function stop(){
        race=null;hold=false;hud.hidden=true;lights(0);
        for(const q of pictures)q.pad.visible=true;
        if(ghost)ghost.mesh.visible=false;
        for(const v of gateViews.values())v.banner.material.emissiveIntensity=0;
    }
    function ghostFor(car){
        const rec=race&&saved[race.t.id];
        if(!rec?.frames?.length||!car.mesh){if(ghost)ghost.mesh.visible=false;return null;}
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
        return Math.abs(side)<t.half+2.5;
    }
    function finish(now){
        const t=race.t,total=now-race.startTime;
        globalThis.RaceNet?.finish?.(total,t.id==='drift'?{score:Math.round(race.score)}:undefined);
        let star=false;
        if(t.id==='drift'){const sc=Math.round(race.score);star=sc>(saved.drift||0);if(star)saved.drift=sc;keep();
            $('finish').innerHTML='🏁 <b>'+sc+'</b>'+(star?' ⭐':'');}
        else $('finish').innerHTML='🏁 <b>'+fmt(total)+'</b>'+(race.recordLap?' ⭐':'');
        $('finish').hidden=false;finishTimer=5;race.phase='done';hold=false;
        globalThis.Skills?.addXp?.('driving',t.id==='drift'?3:5);
    }
    function update(dt,walker){
        const car=autos.car,p=car?{x:car.x,z:car.z}:null;
        if(!built&&(p&&near(p)||walker&&near(walker)))build();
        // Издалека автодром не рисуем совсем (меньше работы видеокарте телефона).
        const w=p||walker;if(w)root.visible=w.x>A.x0-160&&w.x<A.x1+160&&w.z>A.z0-160&&w.z<A.z1+160;
        if(finishTimer>0&&(finishTimer-=dt)<=0)stop();
        const now=performance.now();
        if(!car||!race&&!near(p)){if(race)stop();idle=0;return;}
        if(!race){
            // Стоит на светящемся квадрате у картинки — начинаем отсчёт.
            for(const {t,pad} of pictures){
                const s=t.start,dx=p.x-s.x,dz=p.z-s.z,u=dx*Math.cos(s.yaw)-dz*Math.sin(s.yaw),v=dx*Math.sin(s.yaw)+dz*Math.cos(s.yaw);
                const on=Math.abs(u)<2.4&&Math.abs(v)<3.6;
                pad.material.opacity=on?.45:.25;
                if(!on)continue;
                // Сообщаем сети, что стоим на старте (лобби живой гонки, race-net.js).
                if(onPad!==t){onPad=t;globalThis.RaceNet?.track?.({id:t.id,start:t.start,grid:t.grid,laps:t.laps});}
                // Один на старте — свой заезд; если рядом другие игроки, ждём общий отсчёт.
                const others=(globalThis.RaceNet?.lobby?.length||0)>1;
                if(!others&&Math.abs(car.v)<.6){if((idle+=dt)>.8){idle=0;begin(t,car);}return;}
                return;
            }
            if(onPad){onPad=null;}
            idle=0;return;
        }
        if(race.phase==='done')return;
        const t=race.t;
        if(race.phase==='count'){
            const left=race.goAt-now;
            lights(left>2000?3:left>1000?2:left>0?1:-1);
            const n=left>2000?3:left>1000?2:left>0?1:0;
            if(n!==race.last){race.last=n;beep(n?440:880,n?.15:.4);}
            $('time').textContent='';$('laps').textContent=t.laps?'●'.repeat(0)+'○'.repeat(t.laps):'';
            if(left<=0){race.phase='go';hold=false;race.startTime=race.lapStart=now;race.prev={...p};ghostFor(car);}
            return;
        }
        // Уехал далеко с трассы — заезд отменяется молча.
        const n=t.id==='drift'?null:raceNear(p.x,p.z,t.id);
        if(t.id!=='drift'&&(!n||n.dist>t.half+30)||t.id==='drift'&&Math.hypot(p.x-drift.x,p.z-drift.z)>drift.r+30){stop();return;}
        if(now-race.startTime<600)lights(-1);else lights(0);
        $('time').textContent=fmt(now-race.startTime);
        if(t.id==='drift'){
            const left=t.time*1000-(now-race.startTime);
            $('time').textContent=Math.max(0,Math.ceil(left/1000));
            const v=Math.abs(car.v||0),a=car.drift||0;
            const hit=autos.sound?.hitId||0;if(hit!==race.hitId){race.hitId=hit;race.combo=0;}
            if(v>4&&a>.2&&a<1.5&&Math.hypot(p.x-drift.x,p.z-drift.z)<drift.r+2){race.combo=Math.min(5,race.combo+dt*.5);race.score+=dt*a*v*4*(1+race.combo);}
            else race.combo=Math.max(0,race.combo-dt*1.5);
            $('drift').querySelector('b').style.width=(race.combo/5*100)+'%';
            $('drift').querySelector('span').textContent=Math.round(race.score);
            globalThis.RaceNet?.progress?.({lap:1,gate:0,frac:Math.min(1,(now-race.startTime)/(t.time*1000)),score:race.score});
            if(left<=0)finish(now);
            return;
        }
        // Запись круга для призрака: каждые 0,1 с место и поворот машины.
        const lapTime=now-race.lapStart;
        const f=race.frames;
        if(car.mesh&&(!f.length||lapTime-f[f.length-8]>=100)){const m=car.mesh;f.push(Math.round(lapTime),+m.position.x.toFixed(2),+m.position.y.toFixed(2),+m.position.z.toFixed(2),
            +m.quaternion.x.toFixed(3),+m.quaternion.y.toFixed(3),+m.quaternion.z.toFixed(3),+m.quaternion.w.toFixed(3));}
        showGhost(lapTime);
        // Ворота по порядку. Следующие светятся зелёным, пропущенные мигают.
        const next=t.gateList[(race.gate+1)%t.gates];
        for(const g of t.gateList){const v=gateViews.get(t.id+':'+g.i);if(g.i)v.banner.material.emissiveIntensity=g===next?.9:0;}
        for(const g of t.gateList){
            if(!crossed(t,g,race.prev,p))continue;
            if(g===next){
                race.gate=g.i;
                if(g.i===0){
                    // Круг пройден.
                    const time=now-race.lapStart,rec=saved[t.id];
                    if(!rec||time<rec.time){saved[t.id]={time:Math.round(time),frames:race.frames};keep();race.recordLap=true;$('best').textContent='👻 '+fmt(time);}
                    if(race.lap>=t.laps){finish(now);return;}
                    race.lap++;race.lapStart=now;race.frames=[];ghostFor(car);
                }
            }else if(g.i!==race.gate){race.blink=1.2;race.blinkGate=next;}
        }
        if(race.blink>0){race.blink-=dt;const v=gateViews.get(t.id+':'+race.blinkGate.i);if(v&&race.blinkGate.i)v.banner.material.emissive?.setHex(Math.floor(race.blink*6)%2?0xff2a1a:0x1b5e2a);}
        else for(const v of gateViews.values())v.banner.material.emissive?.setHex?.(0x1b5e2a);
        $('laps').textContent='●'.repeat(race.lap-1)+'◉'+'○'.repeat(t.laps-race.lap);
        // Доля пути до следующих ворот — для мест в живой гонке.
        const ns=n.s,g0=t.gateList[race.gate].s,g1=next.i?next.s:t.length;
        globalThis.RaceNet?.progress?.({lap:race.lap,gate:race.gate,frac:Math.max(0,Math.min(1,((ns-g0+t.length)%t.length)/((g1-g0+t.length)%t.length||t.length)))});
        race.prev={...p};
    }
    // Живая гонка по сети (race-net.js): общий отсчёт и места.
    addEventListener('riverside:race-countdown',e=>{const car=autos.car,d=e.detail||{};if(!car)return;if(!race){if(!onPad)return;begin(onPad,car);}
        const g=Array.isArray(d.grid)?d.grid[d.slot]:d.grid;if(g&&Number.isFinite(g.x))autos.place?.(g.x,g.z,g.yaw??race.t.start.yaw);race.goAt=performance.now()+((e.detail?.at||Date.now())-Date.now());race.phase='count';hold=true;});
    addEventListener('riverside:race-go',()=>{if(race?.phase==='count')race.goAt=performance.now();});
    addEventListener('riverside:race-end',e=>{const places=e.detail?.places;if(!places||!race)return;
        const me=places.findIndex(o=>o?.me);if(me>=0){$('finish').innerHTML='🏆 '+(me+1)+' '+$('finish').innerHTML;$('finish').hidden=false;finishTimer=6;}});
    const api={tracks:raceTracks,update,get active(){return race?.t.id||null;},get hold(){return hold;},get ghost(){return ghost?.mesh.visible?ghost.mesh.position:null;},carOnTrack:raceTrackAt,begin:(id)=>{const car=autos.car;if(car)begin(raceTracks[id],car);},stop};
    return api;
}
