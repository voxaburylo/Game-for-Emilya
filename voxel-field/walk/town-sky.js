'use strict';
// Четвёртая общая стройка города: обсерватория, 120 шагов по 50 ₵ (town-build.js).
// Внутри телескоп: касание открывает небо — Луну и планеты по картам НАСА (city/sky/planets.webp).
// На лужайке — Солнечная система: планеты ходят вокруг Солнца. Размеры от середины здания, y от земли.
const TOWN_SKY={
    x:246,z:59.4,r:3.2,wall:2.9,floor:.15,door:.24,          // радиус, высота стен, пол, полширины двери (рад)
    solar:{x:-4.6,z:3.4,h:2.75},board:{x:4.4,z:4.4,rot:Math.PI},
    exhibits:[[-2.1,-.9,'rock',2.6],[2.1,-.9,'craft',1.7],[-2,1.2,'rock2',4.4]],
    plan:townPlanOf([['base',10],['walls',36],['ring',6],['dome',30],['scope',14],['door',4],['inside',8],['solar',8],['lanterns',3],['flags',1]])
};
function townPlanOf(list){return (typeof townPlan==='function'?townPlan:require('./town-grow.js').townPlan)(list);}
// Клетки картинки с картами: 2 столбца, 4 ряда. Луна — снимок одной стороны, поэтому не вертится.
const SKY_CELL={jupiter:0,saturn:1,mars:2,venus:3,neptune:4,earth:5,moon:6,sun:7};
function skyFloor(x,z,step){const S=TOWN_SKY,d=Math.hypot(x-S.x,z-S.z);return step>=S.plan.base[1]&&d<S.r+.25?S.floor:null;}
function skyObstacles(step){
    const S=TOWN_SKY,P=S.plan,out=[{x:S.x+S.board.x,z:S.z+S.board.z,hw:.75,hd:.12,rot:0}],n=22;
    if(step>=P.walls[0])for(let i=0;i<n;i++){
        const a=S.door+.12+(Math.PI*2-2*S.door-.24)*(i+.5)/n;
        out.push({x:S.x+Math.sin(a)*(S.r-.1),z:S.z+Math.cos(a)*(S.r-.1),hw:.43,hd:.12,rot:a});
    }
    if(step>=P.scope[0])out.push({x:S.x,z:S.z,r:.45},{x:S.x,z:S.z-.62,r:.25});
    if(step>=P.inside[1])for(const [x,z] of S.exhibits)out.push({x:S.x+x,z:S.z+z,r:.34});
    if(step>=P.solar[0])out.push({x:S.x+S.solar.x,z:S.z+S.solar.z,r:.3});
    return out;
}
function townSkyClear(x,z,m=0){const S=TOWN_SKY;return Math.hypot(x-S.x,z-S.z)<S.r+.5+m||Math.hypot(x-S.x-S.solar.x,z-S.z-S.solar.z)<.5+m;}

// ---------- окно телескопа ----------
// Планета рисуется на холсте как шар: каждая точка круга берёт цвет с карты.
const SkyView=(()=>{
    const list=[['moon',.74,0,0],['saturn',.42,.42,.09],['jupiter',.66,.05,.1],['mars',.56,.42,.05],['venus',.6,.1,-.02],['neptune',.5,.5,.06]],SIZE=360;
    let box=null,ctx=null,map=null,at=0,turn=0,fade=0,frame=0,last=0,seen=new Set(),stars=null,shot=null;
    const globe=new Map();
    // Для каждой точки шара — место на карте и свет; один раз на планету.
    function sphere(size,tilt){
        const key=size+':'+tilt;if(globe.has(key))return globe.get(key);
        const r=Math.round(SIZE*size/2),pts=[],c=Math.cos(tilt),s=Math.sin(tilt);
        for(let y=-r;y<=r;y++)for(let x=-r;x<=r;x++){
            const d=(x*x+y*y)/(r*r);if(d>1)continue;
            const X=x/r,Y=-y/r,Z=Math.sqrt(1-d),px=X*c+Y*s,py=Y*c-X*s,edge=Math.min(1,(1-Math.sqrt(d))*r*.7);
            pts.push(x,y,Math.atan2(px,Z)/(2*Math.PI),.5-Math.asin(Math.max(-1,Math.min(1,py)))/Math.PI,Math.max(.03,Math.min(1.12,.12+1.05*(X*-.5+Y*.42+Z*.76))),edge);
        }
        const out={r,pts:new Float32Array(pts)};globe.set(key,out);return out;
    }
    function load(){
        if(map||load.busy)return;load.busy=true;
        const img=new Image();img.onload=()=>{
            const c=document.createElement('canvas');c.width=c.height=1024;const g=c.getContext('2d',{willReadFrequently:true});g.drawImage(img,0,0,1024,1024);map=g.getImageData(0,0,1024,1024).data;
        };img.onerror=()=>{load.busy=false;};img.src='city/sky/planets.webp';
    }
    function rings(front,tilt){
        ctx.save();ctx.translate(SIZE/2,SIZE/2);ctx.rotate(-tilt);ctx.scale(1,.32);
        for(const [r,w,color] of [[.3,.028,'#8f7a52'],[.345,.05,'#d9c08a'],[.395,.03,'#b99f6c'],[.43,.022,'#a08a60']]){ctx.beginPath();ctx.arc(0,0,r*SIZE,front?0:Math.PI,front?Math.PI:Math.PI*2);ctx.lineWidth=w*SIZE;ctx.strokeStyle=color;ctx.stroke();}
        ctx.restore();
    }
    function draw(now){
        frame=requestAnimationFrame(draw);if(now-last<50)return;     // 20 кадров в секунду хватает
        const dt=Math.min(.1,(now-last)/1000);last=now;turn+=dt;fade=Math.min(1,fade+dt*1.6);
        ctx.globalAlpha=1;ctx.drawImage(stars,0,0);if(!map)return;
        const [name,size,tilt,spin]=list[at],cell=SKY_CELL[name],{pts}=sphere(size,tilt),ox=(cell%2)*512,oy=(cell>>1)*256;
        ctx.globalAlpha=fade;if(name==='saturn')rings(false,tilt);
        const g=shot.getContext('2d'),img=draw.img||=g.createImageData(SIZE,SIZE),d=img.data;d.fill(0);
        for(let i=0;i<pts.length;i+=6){
            const u=((pts[i+2]+turn*spin+.35)%1+1)%1,k=((oy+Math.min(255,pts[i+3]*256|0))*1024+ox+(u*512|0))*4,o=((pts[i+1]+SIZE/2|0)*SIZE+(pts[i]+SIZE/2|0))*4,l=pts[i+4];
            d[o]=map[k]*l;d[o+1]=map[k+1]*l;d[o+2]=map[k+2]*l;d[o+3]=255*pts[i+5];
        }
        g.putImageData(img,0,0);ctx.filter=fade<1?'blur('+(6*(1-fade)).toFixed(1)+'px)':'none';ctx.drawImage(shot,0,0);ctx.filter='none';
        if(name==='saturn')rings(true,tilt);
    }
    function build(){
        box=document.createElement('section');box.id='town-sky';box.hidden=true;box.setAttribute('role','dialog');box.setAttribute('aria-label','Телескоп');
        box.innerHTML='<canvas width="'+SIZE+'" height="'+SIZE+'"></canvas><div class="ts-dots">'+list.map(()=>'<i></i>').join('')+'</div><button type="button" class="ts-close" aria-label="Закрыть">✕</button>';
        ctx=box.querySelector('canvas').getContext('2d');shot=document.createElement('canvas');shot.width=shot.height=SIZE;
        stars=document.createElement('canvas');stars.width=stars.height=SIZE;const g=stars.getContext('2d');g.fillStyle='#04060c';g.fillRect(0,0,SIZE,SIZE);
        for(let i=0;i<170;i++){g.fillStyle='rgba(255,'+(225+30*Math.random()|0)+','+(205+50*Math.random()|0)+','+(.25+.75*Math.random()).toFixed(2)+')';const s=Math.random()<.08?1.8:.9;g.fillRect(Math.random()*SIZE,Math.random()*SIZE,s,s);}
        for(const n of ['pointerdown','touchstart','wheel'])box.addEventListener(n,e=>e.stopPropagation());
        // Касание — следующая планета.
        box.onclick=e=>{e.stopPropagation();if(e.target.closest('.ts-close'))close();else go(at+1);};
        addEventListener('keydown',e=>{if(box&&!box.hidden&&(e.key==='Escape'||e.key==='ArrowRight'))e.key==='Escape'?close():go(at+1);});
        document.body.append(box);
    }
    function go(i){
        at=i%list.length;fade=0;seen.add(at);globalThis.GameAudio?.cue?.('item');
        [...box.querySelectorAll('.ts-dots i')].forEach((d,k)=>{d.className=k===at?'on':seen.has(k)?'seen':'';});
        if(seen.size===list.length&&!go.done){go.done=true;globalThis.Mood?.happen?.('fun',1,'Весело!');globalThis.AnimLayers?.emote?.('laugh');}
    }
    function open(){if(!box)build();load();box.hidden=false;last=0;go(at);cancelAnimationFrame(frame);frame=requestAnimationFrame(draw);}
    function close(){if(box)box.hidden=true;cancelAnimationFrame(frame);}
    return {open,close,go,get shown(){return !!box&&!box.hidden;},list};
})();

function createTownSky(kit){
    const {THREE,shared,tex,mobile}=kit,S=TOWN_SKY,P=S.plan,level=cityPlan.level,tools=townTools(kit,'city/town-sky.glb'),{at}=tools,grow=townGrower(kit,tools,P);
    const keep=t=>{shared.add(t);return t;},lambert=o=>new THREE.MeshLambertMaterial(o),oak=keep(tex('furniture/tex/oak_veneer_01_Diffuse.jpg')),planets=keep(tex('city/sky/planets.webp'));
    const mat={
        wood:lambert({map:oak,color:0xc3c9dd}),dark:lambert({map:oak,color:0x7c8196}),stone:lambert({map:keep(tex('city/concrete.webp')),color:0xcfc9bc}),
        brick:lambert({map:keep(tex('city/silicate.webp')),color:0xe9e3d6,side:THREE.DoubleSide}),
        metal:lambert({map:keep(tex('roof/box_profile_metal_sheet_grey.webp')),color:0xd4dde2,side:THREE.DoubleSide}),
        white:lambert({color:0xe6e8e6}),iron:lambert({color:0x353b40}),brass:lambert({color:0xb58a3c}),lens:lambert({color:0x16324a}),
        map:lambert({map:planets}),sun:new THREE.MeshBasicMaterial({color:0xffcf5c}),ring:lambert({color:0xcdb27a,side:THREE.DoubleSide})
    };
    const lampGlass=new THREE.MeshBasicMaterial({color:0xffe2a0,transparent:true,opacity:.75});
    const W=(x,y,z,ry=0,s=1,rx=0,rz=0)=>at(S.x+x,level+y,S.z+z,ry,s,rx,rz),O=W(0,0,0),TAU=Math.PI*2,R=S.r,H=S.wall;
    // ---------- что прячется перед камерой ----------
    const inside=p=>Math.hypot(p.x-S.x,p.z-S.z)<R+.1;
    const behind=(p,eye)=>{      // здание целиком между камерой и героем
        const dx=p.x-eye.x,dz=p.z-eye.z,l=dx*dx+dz*dz,t=((S.x-eye.x)*dx+(S.z-eye.z)*dz)/l;
        return t>0&&t<1&&Math.hypot(eye.x+dx*t-S.x,eye.z+dz*t-S.z)<R+.3&&eye.y+(p.y+1-eye.y)*t<level+H+3;
    };
    const quarter=k=>(p,eye)=>{
        if(!inside(p))return behind(p,eye);
        const a=k*Math.PI/2,x=eye.x-S.x,z=eye.z-S.z;return (Math.sin(a)*x+Math.cos(a)*z)/Math.hypot(x,z)>.15;
    };
    for(let k=0;k<4;k++)grow.fade('wall'+k,[],quarter(k));
    grow.fade('dome',[],(p,eye)=>inside(p)||behind(p,eye)).fade('scope',[],(p,eye)=>!inside(p)&&behind(p,eye));
    // Купол и телескоп поворачиваются вместе вокруг середины здания.
    const turning=['dome','scope'].map(n=>grow.layer(n).group);for(const g of turning)g.position.set(S.x,level,S.z);
    const V=(x,y,z,ry=0,s=1,rx=0,rz=0)=>at(x,y,z,ry,s,rx,rz),I=V(0,0,0);
    // ---------- основание ----------
    grow.add(new THREE.CylinderGeometry(R+.25,R+.3,.5,40),mat.stone,W(0,S.floor-.25,0),{part:'base'}).spot(W(0,0,1),{part:'base'});
    grow.make(mat.stone,W(0,0,R+.55),{part:'base',from:.8},b=>b.box(1.9,.3,.9,0,-.08,0));
    // Дуга стены: внутри и снаружи, развёртка в метрах.
    function arc(r0,r1,a0,a1,y0,y1,n=10){
        const pos=[],uv=[],index=[];
        const quad=(...p)=>{const q=pos.length/3;for(const [x,y,z,u,v] of p){pos.push(x,y,z);uv.push(u,v);}index.push(q,q+1,q+2,q,q+2,q+3);},pt=(r,a,y)=>[Math.sin(a)*r,y,Math.cos(a)*r,a*r/2.2,y/2.2];
        const rows=8;
        for(let i=0;i<n;i++){
            const a=a0+(a1-a0)*i/n,b=a0+(a1-a0)*(i+1)/n;
            for(let j=0;j<rows;j++){const u=y0+(y1-y0)*j/rows,v=y0+(y1-y0)*(j+1)/rows;quad(pt(r1,a,u),pt(r1,b,u),pt(r1,b,v),pt(r1,a,v));quad(pt(r0,b,u),pt(r0,a,u),pt(r0,a,v),pt(r0,b,v));}
            quad(pt(r1,a,y1),pt(r1,b,y1),pt(r0,b,y1),pt(r0,a,y1));quad(pt(r0,a,y0),pt(r0,b,y0),pt(r1,b,y0),pt(r1,a,y0));
        }
        for(const [a,f] of [[a0,1],[a1,-1]]){const c=[pt(r0,a,y0),pt(r1,a,y0),pt(r1,a,y1),pt(r0,a,y1)];quad(...(f>0?c:c.reverse()));}
        const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));g.setIndex(index);g.computeVertexNormals();return g;
    }
    // ---------- стены четвертями: перед камерой пропадает только ближняя ----------
    const q=Math.PI/4,win=.17;
    for(let k=0;k<4;k++){
        const c=k*Math.PI/2,o={part:'walls',layer:'wall'+k},gap=k===0?S.door:win,lo=k===0?2.15:2.05;       // спереди дверь, по бокам окна
        grow.spot(W(Math.sin(c)*R,0,Math.cos(c)*R),{...o,from:k/4,to:(k+1)/4});
        for(const [a,b,y0,y1] of [[c-q,c-gap,0,H],[c+gap,c+q,0,H],[c-gap,c+gap,lo,H],...(k?[[c-gap,c+gap,0,.95]]:[])])grow.add(arc(R-.2,R,a,b,S.floor+y0-(y0?0:.1),y1,Math.max(2,Math.round((b-a)/.12))),mat.brick,O,o);
        // Карниз и рельс, по которому ездит купол.
        grow.add(arc(R-.28,R+.14,c-q,c+q,H,H+.16,8),mat.stone,O,{part:'ring',layer:'wall'+k});
        const y=S.floor+(k?1.5:1.07),h=k?1.12:2.15,w=Math.sin(gap)*R*2,x=Math.sin(c)*(R-.08),z=Math.cos(c)*(R-.08);
        grow.make(mat.wood,W(x,y,z,c),{part:'door',layer:'wall'+k,together:true},b=>{
            for(const s of [-1,1])b.box(.1,h,.26,s*w/2,0,0);b.box(w+.1,.1,.26,0,h/2,0);if(k){b.box(w+.16,.08,.34,0,-h/2,0).box(.05,h,.06,0,0,0).box(w,.05,.06,0,.1,0);}
        });
        if(!k)grow.make(mat.dark,W(x+w/2+.02,y-.02,z+.5,c+1.25),{part:'door',layer:'wall0',from:.5},b=>{for(let i=0;i<5;i++)b.box(.25,2.05,.05,-.5+i*.255,0,0);for(const t of [-.7,.7])b.box(1.2,.12,.07,0,t,0);});
    }
    grow.spot(W(0,H,0),{part:'ring'});
    // ---------- купол с прорезью ----------
    {
        const r=R+.06,g=new THREE.SphereGeometry(r,mobile?36:48,mobile?12:16,0,TAU,0,Math.PI/2).toNonIndexed(),p=g.attributes.position,uv=g.attributes.uv,half=.62,back=-.5,pos=[],tx=[];
        for(let i=0;i<p.count;i+=3){
            const c=[0,1,2].map(j=>[p.getX(i+j),p.getY(i+j),p.getZ(i+j)]),mx=(c[0][0]+c[1][0]+c[2][0])/3,mz=(c[0][2]+c[1][2]+c[2][2])/3;
            if(Math.abs(mx)<half&&mz>back)continue;
            c.forEach(([x,y,z],j)=>{if(Math.abs(x)<half&&z>back){x=half*Math.sign(mx||1);const l=r/Math.hypot(x,y,z);y*=l;z*=l;x*=l;}pos.push(x,y,z);tx.push(uv.getX(i+j)*13,uv.getY(i+j)*3);});
        }
        const d=new THREE.BufferGeometry();d.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));d.setAttribute('uv',new THREE.Float32BufferAttribute(tx,2));
        d.setAttribute('normal',new THREE.Float32BufferAttribute(pos.map(v=>v/r),3));g.dispose();
        grow.add(d,mat.metal,V(0,H+.16,0),{part:'dome',layer:'dome'}).spot(W(0,H,0),{part:'dome'});
        const b=tools.gather(),e=Math.sqrt(r*r-half*half);
        for(const s of [-1,1])for(let i=0;i<14;i++){const a=.02+(Math.PI/2+.18)*(i+.5)/14;b.box(.12,.16,e*(Math.PI/2+.18)/14+.04,s*(half+.02),H+.16+Math.sin(a)*(e+.03),Math.cos(a)*(e+.03),0,Math.PI/2-a);}
        b.box(half*2+.2,.16,.14,0,H+.16+r*.985,-.56);
        grow.add(b.mesh(mat.iron).geometry,mat.iron,I,{part:'dome',layer:'dome',from:.1});
    }
    // ---------- телескоп смотрит в прорезь ----------
    {
        const tilt=.95,c=V(0,S.floor+1.78,.05,0,1,Math.PI/2-tilt),cyl=(a,b,h,n=20)=>new THREE.CylinderGeometry(b,a,h,n),tube=[mat.white,mat.iron,mat.brass,mat.lens],parts=tube.map(()=>tools.gather());
        parts[0].add(cyl(.27,.27,1.9),0,.1,0).add(cyl(.31,.31,.34),0,1.05,0);parts[1].add(cyl(.29,.29,.1),0,-.2,0).add(cyl(.29,.29,.1),0,.55,0).add(cyl(.2,.27,.18),0,-.94,0).add(cyl(.05,.05,.9,10),.34,.2,0);
        parts[2].add(cyl(.07,.07,.3,14),0,-1.15,0).add(cyl(.1,.08,.08,14),0,-1.32,0).add(cyl(.285,.285,.04),0,.2,0);parts[3].add(cyl(.27,.27,.02),0,1.225,0);
        parts.forEach((b,i)=>grow.add(b.mesh(tube[i]).geometry,tube[i],c,{part:'scope',layer:'scope',from:.4}));
        const b=tools.gather();b.add(cyl(.42,.34,1.0,24),0,.5,0);grow.add(b.mesh(mat.stone).geometry,mat.stone,V(0,S.floor,0),{part:'scope',layer:'scope',to:.3});
        const f=tools.gather();f.add(cyl(.34,.34,.12,24),0,1.06,0);for(const s of [-1,1])f.box(.09,.95,.3,s*.36,1.45,.03);f.box(.8,.12,.3,0,1.12,.03);
        grow.add(f.mesh(mat.iron).geometry,mat.iron,V(0,S.floor,0),{part:'scope',layer:'scope',from:.2,to:.6}).spot(W(0,1,0),{part:'scope'});
    }
    // ---------- выставка ----------
    S.exhibits.forEach(([x,z,name,s],i)=>{
        const o={part:'inside',from:i/4,to:(i+1)/4},face=Math.atan2(-x,-z);
        grow.make(mat.stone,W(x,S.floor,z,face),o,b=>b.box(.5,.85,.5,0,.42,0).box(.58,.06,.58,0,.87,0));grow.put(name,W(x,S.floor+(name==='craft'?1.12:.9),z,face,s),o);
    });
    grow.make(mat.wood,W(2.05,S.floor,1.25,-2.1),{part:'inside',from:.75},b=>{for(let i=0;i<3;i++)b.box(1.1,.045,.12,0,.44,(i-1)*.13);for(const s of [-1,1])b.box(.07,.42,.36,s*.45,.21,0);});
    grow.put('lantern',[W(-1.05,1.85,R+.12,0,.9),W(1.05,1.85,R+.12,0,.9),W(0,1.95,-R+.42,0,.9)],{part:'lanterns',together:true,glass:lampGlass});
    grow.make(mat.iron,O,{part:'lanterns'},b=>{for(const s of [-1,1])b.box(.26,.04,.3,s*1.05,1.83,R+.08);b.box(.26,.04,.3,0,1.93,-R+.35);});
    // ---------- Солнечная система на лужайке ----------
    const Q=S.solar,orbits=[],system=new THREE.Group();system.position.set(S.x+Q.x,level+Q.h,S.z+Q.z);system.visible=false;kit.root.add(system);
    grow.make(mat.iron,W(Q.x,0,Q.z),{part:'solar',to:.6},b=>b.add(new THREE.CylinderGeometry(.05,.09,Q.h-.2,12),0,(Q.h-.2)/2,0).add(new THREE.CylinderGeometry(.42,.5,.14,24),0,.05,0));
    const ball=(name,r)=>{
        const g=new THREE.SphereGeometry(r,20,14),uv=g.attributes.uv,c=SKY_CELL[name];for(let i=0;i<uv.count;i++)uv.setXY(i,(c%2+.002+uv.getX(i)*.996)/2,1-((c>>1)+.004+(1-uv.getY(i))*.992)/4);
        return new THREE.Mesh(g,name==='sun'?mat.sun:mat.map);
    };
    system.add(ball('sun',.27));
    [['venus',.09,.5,.9],['earth',.11,.74,.62],['mars',.08,.98,.48],['jupiter',.21,1.32,.28],['saturn',.17,1.74,.2]].forEach(([name,r,far,speed],i)=>{
        const g=new THREE.Group(),b=tools.gather(),y=(i%2?.05:-.05);b.box(.022,.022,far,0,-.3,far/2).box(.018,.3+y,.018,0,-.15+y/2,far);
        const m=ball(name,r);m.position.set(0,y,far);m.rotation.z=.35;g.add(b.mesh(mat.brass,false),m);
        if(name==='saturn'){const h=new THREE.Mesh(new THREE.RingGeometry(r*1.3,r*2.1,28).rotateX(-Math.PI/2),mat.ring);h.position.copy(m.position);h.rotation.z=.35;g.add(h);}
        if(name==='earth'){const l=ball('moon',.035);l.position.set(.19,y+.05,far);g.add(l);}
        g.rotation.y=i*1.9;system.add(g);orbits.push([g,speed,m]);
    });
    const flags=[],extra={[P.total]:(g,ax,az)=>{
        const b=tools.gather();b.box(.06,3.4,.06,0,1.7,0);const pole=b.mesh(mat.iron),x=S.x+R+.9-ax,z=S.z+1.6-az;pole.position.set(x,0,z);g.add(pole);
        const f=townFlag(kit,1.1,.68,0x2f63b0,0xe6bd3a);f.position.set(x,3,z);g.add(f);flags.push(f);
    }};
    grow.spot(W(R+.9,0,1.6),{part:'flags'}).seal();
    // ---------- жизнь ----------
    const pins=townPins(kit);let time=0,shown=0,turn=0;
    const eyepiece={x:S.x,y:level+1.75,z:S.z-.9};
    pins.add('city/town-scope.webp','Телескоп',()=>townDone(P,'scope',shown)&&townDone(P,'dome',shown)&&!SkyView.shown?eyepiece:null,3,()=>SkyView.open());
    const view=townSite(kit,tools,{index:3,steps:grow.steps(extra),place:{x:S.x+S.board.x,z:S.z+S.board.z,rot:S.board.rot},wood:mat.wood,solid:skyObstacles,
        onFrame(dt,p,night,now){
            shown=now;time+=dt;grow.update(dt,now,p);pins.update(p);
            // Когда рядом никого нет, купол поворачивается за звёздами; к приходу героя телескоп на месте.
            const near=p&&Math.hypot(p.x-S.x,p.z-S.z)<6,want=now>=P.total&&!near?Math.sin(time*.05)*.8:0;
            turn+=Math.max(-dt*.35,Math.min(dt*.35,want-turn));for(const g of turning)g.rotation.y=turn;
            system.visible=townDone(P,'solar',now);if(system.visible)for(const [g,s,m] of orbits){g.rotation.y+=dt*s;m.rotation.y+=dt*.8;}
            if(now>=P.total)for(const f of flags)f.wave(time);
            lampGlass.color.setRGB(.55+.45*night,.5+.32*night,.4+.1*night);
            if(SkyView.shown&&(!p||Math.hypot(p.x-S.x,p.z-S.z)>7))SkyView.close();
        }});
    return {...view,get obstacles(){return view.obstacles;},grow,dispose(){SkyView.close();tools.dispose();pins.dispose();view.dispose();}};
}
if(typeof CityParts!=='undefined')CityParts.add('spare3',createTownSky);
if(typeof townClears!=='undefined')townClears.push(townSkyClear);
globalThis.CityBuild?.addFloor(3,(x,z,step)=>{const y=skyFloor(x,z,step);return y===null?null:cityPlan.level+y;});
if(typeof module!=='undefined')module.exports={TOWN_SKY,SKY_CELL,SkyView,skyFloor,skyObstacles,townSkyClear};
