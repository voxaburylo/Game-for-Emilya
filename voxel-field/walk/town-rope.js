'use strict';
// Пятая общая стройка города: канатная дорога на гору, 160 шагов по 50 ₵ (town-build.js).
// Две станции и две опоры; кабинки едут по кругу сами. На станции кабинка замедляется, герой садится
// и едет до другой станции. Наверху — площадка с перилами и биноклем.
// Размеры в осях дороги: u — от нижней станции к верхней, v — вбок, y — от пола станции.
const TOWN_ROPE=(()=>{
    const a={x:161.5,z:-2,floor:9.6},b={x:191,z:-35.5,floor:42.05},length=Math.hypot(b.x-a.x,b.z-a.z);
    return {a,b,length,dx:(b.x-a.x)/length,dz:(b.z-a.z)/length,yaw:Math.atan2(b.x-a.x,b.z-a.z),
        r:1.25,hang:2.7,cabins:10,wait:2.75,             // радиус колеса, трос над полом станции, где ждёт герой
        low:{u0:-4.2,u1:3.2,v:2.9},top:{u0:-3.2,u1:6.6,v:3.6},stairs:{u0:-1.7,u1:-.1,n:3},
        // Трос: [u, высота над уровнем моря]; между опорами чуть провисает.
        rope:[[0,12.3],[4.5,12.3],[20,26.6],[32,36.9],[40.8,44.75],[length,44.75]],pylons:[20,32],
        board:{u:-5.2,v:-3.4},
        plan:townPlanOf([['low',14],['lowRoof',14],['wheel',6],['pylon1',20],['pylon2',20],['top',20],['topRoof',14],['topWheel',6],['rope',16],['cabins',20],['view',6],['lanterns',3],['flags',1]])};
})();
function townPlanOf(list){return (typeof townPlan==='function'?townPlan:require('./town-grow.js').townPlan)(list);}
const ropeWorld=(end,u,v)=>{const R=TOWN_ROPE,p=R[end];return {x:p.x+R.dx*u-R.dz*v,z:p.z+R.dz*u+R.dx*v};};
const ropeLocal=(end,x,z)=>{const R=TOWN_ROPE,p=R[end],dx=x-p.x,dz=z-p.z;return {u:dx*R.dx+dz*R.dz,v:dz*R.dx-dx*R.dz};};
function ropeHeight(u){
    const K=TOWN_ROPE.rope;if(u<=0)return K[0][1];
    for(let i=1;i<K.length;i++)if(u<=K[i][0]){const [u0,y0]=K[i-1],[u1,y1]=K[i],t=(u-u0)/(u1-u0);return y0+(y1-y0)*t-(y0===y1?0:.03*(u1-u0)*4*t*(1-t));}
    return K.at(-1)[1];
}
// Круг кабинок по времени: таблица точек {u,v,y,yaw,t}. Начало — у нижней платформы, на станциях медленно.
const townRopeLoop=(()=>{
    let made=null;
    return ()=>{
        if(made)return made;
        const {r,length:L,yaw}=TOWN_ROPE,flat=[];
        const arc=(cu,from,to)=>{const n=Math.round(Math.abs(to-from)/.12);for(let i=0;i<n;i++){const q=from+(to-from)*i/n;flat.push([cu+Math.cos(q)*r,Math.sin(q)*r]);}};
        arc(0,Math.PI,Math.PI/2);for(let u=0;u<L;u+=.4)flat.push([u,r]);
        arc(L,Math.PI/2,-Math.PI/2);for(let u=L;u>0;u-=.4)flat.push([u,-r]);arc(0,-Math.PI/2,-Math.PI);
        const pts=flat.map(([u,v])=>({u,v,y:ropeHeight(u)}));let t=0;
        pts.forEach((p,i)=>{
            const q=pts[(i+1)%pts.length],far=Math.min(Math.max(0,p.u),Math.max(0,L-p.u)),k=Math.min(1,far/5);
            p.t=t;p.yaw=yaw+Math.atan2(-(q.v-p.v),q.u-p.u);
            t+=Math.hypot(q.u-p.u,q.v-p.v,q.y-p.y)/(.6+2.2*k*k*(3-2*k));
        });
        const top=pts.reduce((a,b)=>b.u>a.u?b:a);
        return made={pts,time:t,top:top.t};
    };
})();
function ropeAt(time){
    const {pts,time:T}=townRopeLoop(),t=((time%T)+T)%T;let a=0,b=pts.length;
    while(b-a>1){const m=a+b>>1;if(pts[m].t<=t)a=m;else b=m;}
    const p=pts[a],q=pts[(a+1)%pts.length],k=(t-p.t)/((a+1<pts.length?q.t:T)-p.t),turn=Math.atan2(Math.sin(q.yaw-p.yaw),Math.cos(q.yaw-p.yaw));
    const u=p.u+(q.u-p.u)*k,v=p.v+(q.v-p.v)*k;
    return {...ropeWorld('a',u,v),u,v,y:p.y+(q.y-p.y)*k,yaw:p.yaw+turn*k};
}
// Пол станций в мире или null. y — где сейчас ноги героя.
function ropeFloor(x,z,step,y){
    const R=TOWN_ROPE,P=R.plan,a=ropeLocal('a',x,z),b=ropeLocal('b',x,z),out=[];
    if(step>=P.low[1]&&a.u>R.low.u0&&a.u<R.low.u1&&Math.abs(a.v)<R.low.v)out.push(R.a.floor);
    if(step>=P.top[1]){
        if(b.u>R.top.u0&&b.u<R.top.u1&&Math.abs(b.v)<R.top.v)out.push(R.b.floor);
        else if(b.u>R.stairs.u0&&b.u<R.stairs.u1&&b.v>=R.top.v&&b.v<R.top.v+R.stairs.n*.4)out.push(R.b.floor-.28*Math.ceil((b.v-R.top.v+.001)/.4));
    }
    return townPickOf(out,y);
}
// На платформе и у дорожки к ней трава не растёт.
function townRopeClear(x,z,m=0){const l=ropeLocal('a',x,z),s=TOWN_ROPE.low;return l.u>s.u0-.3-m&&l.u<s.u1+.3+m&&Math.abs(l.v)<s.v+.3+m;}
function townPickOf(list,y){return (typeof townPick==='function'?townPick:require('./town-grow.js').townPick)(list,y);}
function ropeObstacles(step){
    const R=TOWN_ROPE,P=R.plan,out=[],rot=R.yaw-Math.PI/2;       // hw вдоль дороги, hd поперёк
    const box=(end,u0,u1,v0,v1,y0,y1)=>out.push({...ropeWorld(end,(u0+u1)/2,(v0+v1)/2),hw:Math.abs(u1-u0)/2,hd:Math.abs(v1-v0)/2,rot,y0:R[end].floor+y0,y1:R[end].floor+y1});
    {const p=ropeWorld('a',R.board.u,R.board.v);out.push({...p,hw:.12,hd:.75,rot});}
    if(step>=P.low[0]){box('a',-1.95,R.low.u1,-2.05,2.05,-1,3);for(const u of [R.low.u0+.2,R.low.u1-.2])for(const s of [-1,1])out.push({...ropeWorld('a',u,s*2.65),r:.12});}
    [['pylon1',R.pylons[0]],['pylon2',R.pylons[1]]].forEach(([n,u])=>{if(step>=P[n][0])out.push({...ropeWorld('a',u,0),r:.55});});
    if(step>=P.top[0]){
        const T=R.top,up=[-.3,3];
        box('b',T.u0,T.u1,-T.v,T.v,-9,-.4);box('b',T.u0,1.95,-2.05,2.05,...up);
        box('b',T.u0-.1,T.u1+.1,-T.v-.1,-T.v+.05,...up);box('b',T.u1-.05,T.u1+.1,-T.v,T.v,...up);box('b',T.u0-.1,T.u0+.05,-T.v,T.v,...up);
        box('b',T.u0,R.stairs.u0,T.v-.05,T.v+.1,...up);box('b',R.stairs.u1,T.u1,T.v-.05,T.v+.1,...up);
        for(const s of [-1,1])out.push({...ropeWorld('b',3.2,s*2.65),r:.12,y0:R.b.floor-.3,y1:R.b.floor+4});
        if(step>=P.view[1])box('b',5.75,6.2,-.3,.3,...up);
    }
    return out;
}
const ropeSolids=(step,y)=>townLevels(ropeObstacles(step),y);
function createTownRope(kit){
    const {THREE,shared,tex,mobile,ground}=kit,R=TOWN_ROPE,P=R.plan,tools=townTools(kit,'city/town-tree.glb'),{at}=tools,grow=townGrower(kit,tools,P);
    const keep=t=>{shared.add(t);return t;},lambert=o=>new THREE.MeshLambertMaterial(o),oak=keep(tex('furniture/tex/oak_veneer_01_Diffuse.jpg'));
    const mat={
        wood:lambert({map:oak,color:0xc3c9dd}),dark:lambert({map:oak,color:0x959bb0}),stone:lambert({map:keep(tex('city/concrete.webp')),color:0xcfc9bc}),
        roof:lambert({map:keep(tex('roof/box_profile_metal_sheet_grey.webp')),color:0x7f9a86,side:THREE.DoubleSide}),
        steel:lambert({color:0x59646a}),iron:lambert({color:0x2f3437}),paint:lambert({color:0xffffff}),glass:lambert({color:0xbfd9e2,transparent:true,opacity:.28,depthWrite:false})
    };
    const lampGlass=new THREE.MeshBasicMaterial({color:0xffe2a0,transparent:true,opacity:.75});
    // Место в осях станции: x — вбок (v), z — вдоль (u); y от пола.
    const W=(end,u,y,v,ry=0,s=1,rx=0,rz=0)=>{const p=ropeWorld(end,u,v);return at(p.x,R[end].floor+y,p.z,R.yaw+ry,s,rx,rz);};
    const base={a:W('a',0,0,0),b:W('b',0,0,0)};              // локально: +z — к вершине, +x — это −v
    const cyl=(r0,r1,h,n=12)=>new THREE.CylinderGeometry(r1,r0,h,n);
    // Доски пола поперёк дороги.
    const planks=(b,u0,u1,v)=>{const n=Math.round((u1-u0)/.24),w=(u1-u0)/n;for(let i=0;i<n;i++)b.box(v*2,.07,w-.012,0,-.035,u0+w*(i+.5));};
    const rail=(b,p,q)=>{
        const l=Math.hypot(q[0]-p[0],q[1]-p[1]),n=Math.max(1,Math.round(l/1.3));
        for(let i=0;i<=n;i++)b.box(.09,1.05,.09,p[0]+(q[0]-p[0])*i/n,.52,p[1]+(q[1]-p[1])*i/n);
        for(const y of [1.02,.68,.34])grow.beam(b,[p[0],y,p[1]],[q[0],y,q[1]],.06);
    };
    // Ограда у пути кабинок, чтобы никто не ходил под ними.
    const fence=(b,from,to)=>{for(const s of [-1,1])rail(b,[s*2.1,from],[s*2.1,to]);};
    function roof(end,u0,u1,name){
        const o={part:name,layer:end+'-roof'},v=3.3,y=3.75,h=1.25;
        grow.make(mat.dark,base[end],{...o,from:0,to:.6},b=>{
            for(const u of [u0+.4,u1-.4])for(const s of [-1,1]){b.box(.18,y+.1,.18,s*2.65,y/2,u);grow.beam(b,[s*2.65,y-.7,u],[s*1.95,y,u],.1);}
            for(const s of [-1,1])b.box(.16,.2,u1-u0,s*2.65,y,(u0+u1)/2);
            for(let i=0;i<5;i++){const u=u0+.1+(u1-u0-.2)*i/4;for(const s of [-1,1])grow.beam(b,[s*v,y-.1,u],[0,y+h,u],.08,.12);b.box(5.4,.12,.1,0,y+.02,u);}
        });
        grow.make(mat.roof,base[end],{...o,from:.6,to:1},b=>{
            const l=u1-u0+.7,slope=Math.atan2(h,v),w=Math.hypot(h,v)+.12;
            for(const s of [-1,1]){const g=new THREE.PlaneGeometry(l,w).rotateX(-Math.PI/2).rotateY(Math.PI/2),uv=g.attributes.uv;for(let i=0;i<uv.count;i++)uv.setXY(i,uv.getX(i)*l/1.6,uv.getY(i)*w/1.6);b.add(g,s*v/2,y+h/2+.03,(u0+u1)/2,0,1,0,-s*slope);}
        });
    }
    // Колесо станции с приводом: крутится вместе с тросом.
    const wheels=[];
    const wheel=end=>(g,ax,az)=>{
        const b=tools.gather();b.add(new THREE.TorusGeometry(R.r,.07,8,32).rotateX(Math.PI/2),0,0,0).add(cyl(.16,.16,.3),0,0,0);
        for(let i=0;i<4;i++)b.box(R.r*2,.08,.1,0,0,0,i*Math.PI/4);
        const m=b.mesh(mat.iron);m.position.set(R[end].x-ax,R[end].floor+R.hang-ground(ax,az),R[end].z-az);g.add(m);wheels.push(m);
    };
    // ---------- нижняя станция ----------
    grow.make(mat.stone,base.a,{part:'low',to:.35},b=>b.box(R.low.v*2+.3,.32,R.low.u1-R.low.u0+.3,0,-.23,(R.low.u0+R.low.u1)/2));
    grow.make(mat.wood,base.a,{part:'low',from:.35,to:.75},b=>planks(b,R.low.u0,R.low.u1,R.low.v));
    grow.make(mat.dark,base.a,{part:'low',from:.75},b=>fence(b,-1.2,R.low.u1));
    roof('a',R.low.u0,R.low.u1,'lowRoof');
    const mast=(end,part)=>grow.make(mat.steel,base[end],{part,to:.8},b=>b.add(cyl(.3,.2,R.hang+.6),0,(R.hang+.6)/2,0).box(.5,.4,.9,0,R.hang+.45,0));
    mast('a','wheel');
    // ---------- верхняя станция на столбах ----------
    const T=R.top;
    grow.make(mat.dark,base.b,{part:'top',to:.5},b=>{
        for(const u of [T.u0+.2,0,3.2,T.u1-.2])for(const v of [-T.v+.2,0,T.v-.2]){
            const p=ropeWorld('b',u,v),h=Math.max(.3,R.b.floor-ground(p.x,p.z)+.4);b.box(.24,h,.24,-v,-h/2-.05,u);
        }
        for(const u of [T.u0+.2,0,3.2,T.u1-.2])b.box(T.v*2,.22,.16,0,-.18,u);
        for(const s of [-1,1]){grow.beam(b,[s*(T.v-.2),-.2,T.u1-.2],[s*(T.v-.2),-3,3.2],.12);}
    });
    grow.make(mat.wood,base.b,{part:'top',from:.5,to:.75},b=>{
        planks(b,T.u0,T.u1,T.v);
        for(let i=1;i<=R.stairs.n;i++)b.box(R.stairs.u1-R.stairs.u0,.07,.42,-(T.v+(i-.5)*.4),-.28*i-.035,(R.stairs.u0+R.stairs.u1)/2,Math.PI/2);
    });
    grow.make(mat.dark,base.b,{part:'top',from:.75},b=>{
        fence(b,T.u0,1.2);const V=T.v;
        rail(b,[V,T.u0],[V,T.u1]);rail(b,[V,T.u1],[-V,T.u1]);rail(b,[-V,T.u0],[-V,R.stairs.u0]);rail(b,[-V,R.stairs.u1],[-V,T.u1]);
        for(const s of [-1,1])rail(b,[s*V,T.u0],[s*2.1,T.u0]);
    });
    roof('b',T.u0,3.6,'topRoof');mast('b','topWheel');
    // ---------- опоры ----------
    R.pylons.forEach((u,i)=>{
        const p=ropeWorld('a',u,0),low=ground(p.x,p.z),h=ropeHeight(u)-low,m=at(p.x,low,p.z,R.yaw),o={part:'pylon'+(i+1)},lean=-Math.atan2(ropeHeight(u+1)-ropeHeight(u-1),2);
        grow.make(mat.stone,m,{...o,to:.12},b=>b.box(1.3,1.6,1.3,0,-.45,0));
        grow.make(mat.steel,m,{...o,from:.12,to:.85},b=>{
            b.add(cyl(.32,.2,h+.5,14),0,h/2+.3,0).box(3.3,.2,.24,0,h+.42,0);
            for(const s of [-1,1]){grow.beam(b,[0,h-.5,0],[s*1.2,h+.36,0],.1);for(let k=0;k<Math.floor(h/.4);k++)if(s>0)b.box(.4,.03,.03,.5,.5+k*.4,0);b.box(.03,h-.3,.03,.5+s*.2,h/2+.2,0);}
        });
        grow.make(mat.iron,m,{...o,from:.85},b=>{for(const s of [-1,1]){
            b.box(.08,.14,1.6,s*(R.r-.1),h+.12,0,0,lean);b.box(.08,.4,.1,s*(R.r-.1),h+.28,0);
            for(let k=0;k<4;k++){const z=(k-1.5)*.42;b.add(cyl(.11,.11,.09,12).rotateZ(Math.PI/2),s*R.r,h+.0-Math.tan(lean)*z*1,z);}
        }});
    });
    // ---------- трос ----------
    for(const s of [-1,1]){
        const pts=[];for(let u=0;u<=R.length+.01;u+=R.length/(mobile?48:80))pts.push(new THREE.Vector3(-s*R.r,ropeHeight(u)-R.a.floor,u));
        const path=new THREE.CurvePath();for(let i=1;i<pts.length;i++)path.add(new THREE.LineCurve3(pts[i-1],pts[i]));
        const o={part:'rope',from:s<0?0:.5,to:s<0?.5:1};grow.spot(W('a',R.length/2,0,0),o).add(new THREE.TubeGeometry(path,pts.length*2,.035,5),mat.iron,base.a,o);
    }
    // ---------- вид с горы ----------
    grow.put('binoculars',W('b',5.95,1.32,0,0,3.2),{part:'view',from:.5});
    grow.make(mat.iron,base.b,{part:'view',to:.5},b=>b.add(cyl(.09,.06,1.3),0,.65,5.95).add(cyl(.24,.2,.06),0,.03,5.95).box(.3,.05,.3,0,1.29,5.95));
    grow.make(mat.wood,base.b,{part:'view',to:.5},b=>{for(const s of [-1,1]){for(let i=0;i<3;i++)b.box(.13,.045,1.5,s*2.9+i*.15-.15,.45,4.9);for(const z of [-.55,.55])b.box(.42,.42,.08,s*2.9,.22,4.9+z);}});
    for(const [end,u] of [['a',R.low.u0+.4],['b',3.2]]){
        const o={part:'lanterns',layer:end+'-roof',together:true,glass:lampGlass};
        grow.put('lantern',[W(end,u,2.45,2.42),W(end,u,2.45,-2.42)],o).make(mat.dark,base[end],o,b=>{for(const s of [-1,1])b.box(.3,.05,.12,s*2.5,2.43,u);});
    }
    // ---------- кабинки ----------
    const N=R.cabins,cabins=[];
    {
        const dark=tools.gather(),body=tools.gather(),glass=tools.gather(),y=-R.hang+.12,w=1.3,l=1.55,h=1.95;
        dark.box(.07,.75,.07,0,-.38,0).box(.5,.09,.12,0,-.02,0).box(w-.1,.05,l-.1,0,y-.02,0);
        dark.box(w-.16,.05,.4,0,y+.42,-l/2+.27).box(w-.16,.05,.3,0,y+.42,l/2-.22);
        for(const a of [-1,1])for(const b of [-1,1])dark.box(.06,h,.06,a*(w/2-.03),y+h/2,b*(l/2-.03));
        body.box(w,.1,l,0,y-.09,0).box(w+.1,.1,l+.1,0,y+h+.03,0).box(w-.3,.12,l-.3,0,y+h+.12,0);
        for(const s of [-1,1])body.box(.05,.68,l-.1,s*(w/2-.02),y+.32,0).box(w-.1,.68,.05,0,y+.32,s*(l/2-.02));
        for(const s of [-1,1])glass.box(.02,1.15,l-.14,s*(w/2-.03),y+1.28,0).box(w-.14,1.15,.02,0,y+1.28,s*(l/2-.03));
        const colors=[0xb8352b,0xe0a92e,0x2f6da8,0x4a8a4f,0xc9632a].map(c=>new THREE.Color(c));
        for(const [b,m] of [[dark,mat.iron],[body,mat.paint],[glass,mat.glass]]){
            const one=b.mesh(m),im=new THREE.InstancedMesh(one.geometry,m,N);im.frustumCulled=false;im.castShadow=!mobile&&m!==mat.glass;im.receiveShadow=true;im.count=0;
            if(m===mat.paint)for(let i=0;i<N;i++)im.setColorAt(i,colors[i%5]);kit.root.add(im);cabins.push(im);
        }
    }
    for(let i=0;i<4;i++)grow.spot(at(ropeAt(i*3).x,0,ropeAt(i*3).z),{part:'cabins',from:i/4,to:(i+1)/4});
    const flags=[],extra={[P.wheel[1]]:wheel('a'),[P.topWheel[1]]:wheel('b')};
    extra[P.total]=(g,ax,az)=>{
        const p=ropeWorld('b',T.u1,-T.v),b=tools.gather();b.box(.08,4,.08,0,2,0);const pole=b.mesh(mat.dark);pole.position.set(p.x-ax,R.b.floor-ground(ax,az),p.z-az);g.add(pole);
        const f=townFlag(kit,1.7,1,0x2f63b0,0xe6bd3a);f.position.set(p.x-ax,R.b.floor+3.4-ground(ax,az),p.z-az);g.add(f);flags.push(f);
    };
    grow.spot(W('b',T.u1,0,T.v),{part:'flags'});
    // Крыша станции прозрачна, пока герой под ней.
    const under=(end,s)=>p=>{const l=ropeLocal(end,p.x,p.z);return l.u>s.u0-1&&l.u<s.u1+1&&Math.abs(l.v)<s.v+1&&Math.abs(p.y-R[end].floor)<4;};
    grow.fade('a-roof',[],under('a',R.low)).fade('b-roof',[],under('b',{...T,u1:4})).seal();
    // ---------- жизнь ----------
    const clock=townRopeLoop(),m4=new THREE.Matrix4(),q=new THREE.Quaternion(),pos=new THREE.Vector3(),one=new THREE.Vector3(1,1,1),up=new THREE.Vector3(0,1,0);
    let time=0,shown=0,look=0,bucket=null;const phase=i=>((time+i*clock.time/N)%clock.time+clock.time)%clock.time;
    const ride=townRide(kit),pins=townPins(kit);
    // Посадка: ждём ближайшую кабинку и едем в ней до другой станции.
    function trip(from){
        const start=from==='a'?0:clock.top,goal=from==='a'?clock.top:0,to=from==='a'?'b':'a',out=end=>end==='a'?-R.wait:R.wait;let cabin=-1,was=null;
        const stand=ropeWorld(from,out(from),0),land=ropeWorld(to,out(to),0);
        return {label:'Канатная дорога',start:{...stand,yaw:from==='a'?R.yaw:R.yaw+Math.PI},
            wait(){for(let i=0;i<N;i++){const d=phase(i)-start;if(d>=-.5&&d<.1||d-clock.time>=-.5)cabin=i;}return cabin<0;},
            seat(){
                const now=phase(cabin),s=ropeAt(now),done=was!==null&&(from==='a'?was<goal&&now>=goal:now<was);was=now;
                return {x:s.x-Math.sin(s.yaw)*.42,y:s.y-R.hang+.58,z:s.z-Math.cos(s.yaw)*.42,yaw:s.yaw,done};
            },
            exit:()=>{const p=was===null||Math.abs(was-start)<4?stand:land,e=p===stand?from:to;return {...p,y:R[e].floor,yaw:e==='a'?R.yaw+Math.PI:R.yaw};}};
    }
    const ready=(end,u,y)=>()=>shown>=P.cabins[1]?{...ropeWorld(end,u,0),y:R[end].floor+y}:null;
    pins.add('city/town-cabin.webp','Канатная дорога',ready('a',-1.6,2),4.5,()=>ride.start(trip('a')));
    pins.add('city/town-cabin.webp','Канатная дорога',ready('b',1.6,2),3.2,()=>ride.start(trip('b')));
    pins.add('icons/pics/magnifier.webp','Бінокль',()=>shown>=P.view[1]&&look<=0?{...ropeWorld('b',5.95,0),y:R.b.floor+1.9}:null,1.9,()=>{look=10;});
    // Бинокль: круглая рамка, взгляд с горы медленно проходит по городу, пока герой стоит у него.
    const eye=[187,46,-28],sights=[[139,12,-4],[160,11,2],[172,14,38],[160,11,2]],aim=new THREE.Vector3();let gaze=0;
    function gazeView(cam){
        const k=(gaze/2.6)%sights.length,i=Math.floor(k),a=sights[i],b=sights[(i+1)%sights.length],e=grow.smooth(k-i);
        cam.position.set(...eye);cam.lookAt(aim.set(...a.map((v,j)=>v+(b[j]-v)*e)));
    }
    const frame=document.createElement('div');frame.className='town-lens';frame.hidden=true;frame.onclick=()=>{look=Math.min(look,.3);};document.body.append(frame);
    let fov=0;
    function lens(dt,p){
        const cam=kit.camera,near=p&&Math.hypot(p.x-ropeWorld('b',5.95,0).x,p.z-ropeWorld('b',5.95,0).z)<2.4;
        if(look>0)look=near?look-dt:0;
        const on=look>0;if(frame.hidden===on)frame.hidden=!on;
        if(!cam)return;
        if(on&&!fov){fov=cam.fov;gaze=0;}
        if(on){gaze+=dt;globalThis.townLook=gazeView;}else if(globalThis.townLook===gazeView)globalThis.townLook=null;
        if(fov){const want=on?fov*.5:fov;cam.fov+=(want-cam.fov)*-Math.expm1(-dt*6);if(!on&&Math.abs(cam.fov-fov)<.2){cam.fov=fov;fov=0;}cam.updateProjectionMatrix();}
    }
    const p0=ropeWorld('a',R.board.u,R.board.v);
    const view=townSite(kit,tools,{index:4,steps:grow.steps(extra),place:{...p0,rot:R.yaw},wood:mat.wood,solid:step=>ropeSolids(step,globalThis.walkResident?.position.y??R.a.floor),
        onFrame(dt,p,night,now){
            shown=now;time+=dt;grow.update(dt,now,p);ride.update();pins.update(p);lens(dt,p);
            const n=now<P.cabins[0]?0:Math.min(N,Math.ceil((now-P.cabins[0]+1)/2));
            for(const im of cabins)im.count=n;
            for(let i=0;i<n;i++){const s=ropeAt(phase(i));m4.compose(pos.set(s.x,s.y,s.z),q.setFromAxisAngle(up,s.yaw),one);for(const im of cabins)im.setMatrixAt(i,m4);}
            for(const im of cabins)im.instanceMatrix.needsUpdate=true;
            for(const w of wheels)w.rotation.y=n?-time*.6/R.r:0;
            if(now>=P.total)for(const f of flags)f.wave(time);
            lampGlass.color.setRGB(.55+.45*night,.5+.32*night,.4+.1*night);
            if(p){const b=Math.round(p.y*5);if(b!==bucket&&bucket!==null)view.obstacles.splice(0,Infinity,...ropeSolids(now,p.y));bucket=b;}
        }});
    return {...view,get obstacles(){return view.obstacles;},grow,ride,trip,dispose(){if(globalThis.townLook===gazeView)globalThis.townLook=null;if(fov&&kit.camera){kit.camera.fov=fov;kit.camera.updateProjectionMatrix();}frame.remove();tools.dispose();pins.dispose();view.dispose();}};
}
if(typeof CityParts!=='undefined')CityParts.add('rope',createTownRope);
if(typeof townClears!=='undefined')townClears.push(townRopeClear);
globalThis.CityBuild?.addFloor(4,(x,z,step)=>ropeFloor(x,z,step,globalThis.walkResident?.position.y??0));
if(typeof module!=='undefined')module.exports={TOWN_ROPE,ropeWorld,ropeLocal,ropeHeight,townRopeLoop,ropeAt,ropeFloor,ropeObstacles};
