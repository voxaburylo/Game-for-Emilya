'use strict';
// Вторая общая стройка города: деревянный корабль на песке, 50 шагов по 50 ₵ (town-build.js).
// Корабль — Poly Haven, CC0 (tools/town-ship.mjs). Треугольники в файле лежат по порядку постройки,
// поэтому корпус, мачты и паруса растут простым числом «сколько нарисовать».
// На палубу ведёт трап: по ней, корме и носу можно ходить.
const TOWN_SHIP={
    x:172.2,z:90,mid:1.7,scale:.57,sink:.6,            // место, середина модели, размер, на сколько киль ушёл в песок
    pit:{x:172.2,z:90,rx:3.7,rz:6.7},board:{x:166.3,z:93.4,rot:Math.PI/2},
    gate:1.35,half:.85,rail:2.68,                      // проход через борт: место вдоль корабля, полширины и высота борта (в модели)
    hull:[4,22],ramp:23,stairs:[25,26],rigging:[27,36],sails:[37,40],wheel:41,barrels:42,chest:43,done:50
};
// Корабль лежит носом на юг: ось модели x — вдоль улицы (мир z), борт z модели смотрит на запад.
const shipWorld=(mx,mz)=>{const s=TOWN_SHIP;return {x:s.x-mz*s.scale,z:s.z+(mx-s.mid)*s.scale};};
const shipLocal=(x,z)=>{const s=TOWN_SHIP;return {mx:(z-s.z)/s.scale+s.mid,mz:(s.x-x)/s.scale};};
const shipHeight=y=>(y+TOWN_SHIP.sink)*TOWN_SHIP.scale;
// Полширины по внутреннему краю борта.
const SHIP_SIDE=[[-8.6,1],[-7.6,1.35],[-6,1.5],[-5,1.55],[-3,1.72],[-1,1.8],[1,1.85],[3,1.75],[5,1.6],[6,1.35],[6.7,1]];
function shipSide(mx){
    for(let i=1;i<SHIP_SIDE.length;i++){const [a,b]=[SHIP_SIDE[i-1],SHIP_SIDE[i]];if(mx>=a[0]&&mx<=b[0])return a[1]+(b[1]-a[1])*(mx-a[0])/(b[0]-a[0]);}
    return 0;
}
// Лесенки на корму и нос: начало, конец вдоль корабля, где по ширине, сколько ступеней.
// Трава и кусты не растут в песочнице и под трапом.
function townShipClear(x,z,m=0){
    const {pit:p}=TOWN_SHIP;
    return ((x-p.x)/(p.rx+.35+m))**2+((z-p.z)/(p.rz+.35+m))**2<1||x>165.8-m&&x<170&&Math.abs(z-shipWorld(TOWN_SHIP.gate,0).z)<1+m;
}
const SHIP_STAIRS=[{from:-4.45,to:-5.5,z:.95,n:3},{from:2.85,to:3.95,z:-.95,n:3}];
const shipMain=mx=>1.66+Math.max(0,-1.2-mx)*.066;
// Высота пола над землёй в точке мира или null. Одна формула для ног и для досок трапа.
function shipFloor(x,z,step){
    const S=TOWN_SHIP;if(step<S.ramp||Math.abs(x-S.x)>6||Math.abs(z-S.z)>6.5)return null;
    const {mx,mz}=shipLocal(x,z),side=shipSide(mx);
    const out=shipSide(S.gate)+.35,top=shipHeight(S.rail)+.05;
    if(Math.abs(mx-S.gate)<S.half&&mz>side-.75){          // трап: снаружи доски, внутри две ступеньки вниз
        if(mz>out){const t=1-(mz-out)*S.scale/4;return t>0?top*t:null;}
        if(mz>side-.3)return top;
        return mz>side-.52?top-.19:top-.38;
    }
    if(!side||Math.abs(mz)>side+.1)return null;
    const aft=3.09,fore=2.99+Math.max(0,mx-4)*.06;
    if(step>=S.stairs[0])for(const [i,q] of SHIP_STAIRS.entries())if(step>=S.stairs[i]&&Math.abs(mz-q.z)<.5){
        const t=(mx-q.from)/(q.to-q.from);
        if(t>=0&&t<1){const a=shipMain(q.from),b=i?2.99:aft;return shipHeight(a+(b-a)*(Math.floor(t*q.n)+1)/(q.n+1));}
    }
    return shipHeight(mx<-5.45?aft:mx>3.95?fore:shipMain(mx));
}
function townShipObstacles(step){
    const S=TOWN_SHIP,k=S.scale,out=[{x:S.board.x,z:S.board.z,hw:.12,hd:.75,rot:0}];
    const box=(mx,mz,lx,lz,rot=0)=>out.push({...shipWorld(mx,mz),hw:lz*k,hd:lx*k,rot});
    if(step<S.hull[0]){if(step>=3)box(0,0,6.5,.5);return out;}
    for(const s of [-1,1])for(let i=1;i<SHIP_SIDE.length;i++){
        const [a,b]=[SHIP_SIDE[i-1],SHIP_SIDE[i]],parts=[[a[0],b[0]]];
        if(s>0&&step>=S.ramp){       // проход у трапа
            const g0=S.gate-S.half,g1=S.gate+S.half;parts.length=0;
            if(a[0]<g0)parts.push([a[0],Math.min(b[0],g0)]);if(b[0]>g1)parts.push([Math.max(a[0],g1),b[0]]);
        }
        for(const [x0,x1] of parts)if(x1-x0>.05)box((x0+x1)/2,s*((shipSide(x0)+shipSide(x1))/2+.38),(x1-x0)/2,.33,-s*Math.atan2(shipSide(x1)-shipSide(x0),x1-x0));
    }
    box(-9.2,0,.6,1.3);box(7.15,0,.45,1.05);
    if(step>=S.ramp){
        const o=shipSide(S.gate)+.35,l=4/k;
        for(const s of [-1,1])box(S.gate+s*(S.half+.08),o+l/2-.25,.06,l/2);
    }
    // На палубе: шлюпка, мачты, шпиль, бочки и сундук
    box(2,0,1.15,.42);out.push({...shipWorld(-3,0),r:.17});
    if(step>=S.rigging[0])for(const mx of [-.65,-6.75,6.1])out.push({...shipWorld(mx,0),r:.12});
    if(step>=S.wheel)box(-5.75,-.35,.12,.4);
    if(step>=S.barrels)out.push({...shipWorld(-3.9,-1.2),r:.2});
    if(step>=S.chest)out.push({...shipWorld(5.6,.55),r:.24});
    return out;
}
function createTownShip(kit){
    const {THREE,mobile,tex,plants,shared}=kit,S=TOWN_SHIP,k=S.scale,tools=townTools(kit,'city/town-ship.glb');
    const {at,gather,noise,model,placed,anchor}=tools,winter=!!globalThis.WorldWeather?.winter;
    const keep=t=>{shared.add(t);return t;},lambert=o=>new THREE.MeshLambertMaterial(o);
    const oak=keep(tex('furniture/tex/oak_veneer_01_Diffuse.jpg'));
    const mat={
        wood:lambert({map:oak,color:0xa39782}),dark:lambert({map:oak,color:0x716a60}),
        sand:lambert({map:keep(tex('city/fun/sand.webp')),polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2}),
        rope:lambert({color:0xb59a6a}),iron:lambert({color:0x3a3936}),bulb:new THREE.MeshBasicMaterial({color:0xffe2a0})
    };
    globalThis.WorldWeather?.liftOverSnow?.(mat.sand);
    const lampGlass=new THREE.MeshBasicMaterial({color:0xffe2a0,transparent:true,opacity:.75});
    const W=(mx,mz,ax=0,az=0)=>{const p=shipWorld(mx,mz);return [p.x-ax,p.z-az];};
    // ---------- сам корабль ----------
    const ship=anchor(S.x,S.z);ship.rotation.y=-Math.PI/2;ship.scale.setScalar(k);ship.position.y+=S.sink*k;
    const body=new THREE.Group();body.position.x=-S.mid;ship.add(body);
    const grow={hull:null,rigging:null,sails:null},from={hull:-S.sink,rigging:1.2},to={hull:6,rigging:22.8};
    for(const name of Object.keys(grow))model(name,parts=>{
        const p=parts?.[0];if(!p)return;
        p.material.side=THREE.DoubleSide;p.material.color.setScalar({hull:1.4,rigging:1.3,sails:1.7}[name]);   // старое дерево в тени почти чёрное
        const m=new THREE.Mesh(p.geometry,p.material);m.castShadow=!mobile;m.receiveShadow=true;m.visible=false;body.add(m);
        grow[name]={m,now:-1,ends:p.geometry.userData.ends||[p.geometry.index.count],low:p.geometry.userData.low||0};
    });
    // Сколько индексов показать, когда готова доля u (0…1) этой части.
    function count(name,u){
        const {ends,low}=grow[name];if(u<=0)return 0;if(u>=1)return ends.at(-1);
        if(name==='sails')return ends[Math.max(0,Math.round(u*ends.length)-1)];
        const f=(from[name]+(to[name]-from[name])*u-low)*2-1,i=Math.max(0,Math.min(ends.length-1,Math.floor(f)));
        const a=ends[i],b=ends[Math.min(ends.length-1,i+1)];return Math.round((a+(b-a)*Math.max(0,Math.min(1,f-i)))/3)*3;
    }
    const share=(step,[a,b])=>(step-a+1)/(b-a+1);
    function raise(dt,step){
        for(const name of ['hull','rigging','sails']){
            const g=grow[name];if(!g)continue;
            const u=Math.max(0,Math.min(1,share(step,S[name])));
            if(g.now===u)continue;
            // Первый показ — сразу; дальше доски прибавляются на глазах. Парус раскрывается целиком.
            g.now=g.now<0||name==='sails'||!dt?u:g.now<u?Math.min(u,g.now+dt*.16):u;
            const n=count(name,g.now);g.m.visible=n>0;g.m.geometry.setDrawRange(0,n);
        }
    }
    // ---------- шаги ----------
    const P=S.pit,ring=(n,grow,make)=>{for(let i=0;i<n;i++){const t=(i+.5)/n*Math.PI*2;make(Math.cos(t)*(P.rx+grow),Math.sin(t)*(P.rz+grow),t,i);}};
    const lanterns=list=>placed('lantern',list,{glass:lampGlass,cast:false});
    const none=(mx,mz)=>[...W(mx,mz),()=>{}];       // шаг, который растит сам корабль: пыль и взгляд камеры
    const G=S.gate,edge=shipSide(G)+.35,top=shipHeight(S.rail)+.05;
    const stair=i=>{
        const q=SHIP_STAIRS[i],c=W((q.from+q.to)/2,q.z);
        return [...c,g=>{
            const b=gather();
            for(let j=0;j<q.n;j++){
                const mx=q.from+(q.to-q.from)*(j+.5)/q.n,y=shipFloor(...W(mx,q.z),S.done),[x,z]=W(mx,q.z,...c);
                b.box(.56,.05,Math.abs(q.to-q.from)/q.n*k+.03,x,y-.025,z);
            }
            const y0=shipHeight(shipMain(q.from)),y1=shipHeight(3),len=Math.abs(q.to-q.from)*k;
            for(const s of [-1,1])b.box(.05,.12,Math.hypot(len,y1-y0)+.05,s*.29,(y0+y1)/2-.02,0,0,(q.to>q.from?-1:1)*Math.atan2(y1-y0,len));
            g.add(b.mesh(mat.wood));
        }];
    };
    const steps=[
        [P.x,P.z,g=>{       // бортик песочницы, у трапа разрыв
            const b=gather();ring(30,.06,(x,z,t)=>{
                if(x<0&&Math.abs(z-W(G,0,0,P.z)[1])<.75)return;
                b.box(.09,.24,.05+Math.PI*2/30*Math.hypot(Math.sin(t)*P.rx,Math.cos(t)*P.rz),x,.1,z,Math.atan2(-Math.sin(t)*P.rx,Math.cos(t)*P.rz));
            });g.add(b.mesh(mat.wood));
        }],
        [P.x,P.z,g=>{
            const pos=[0,.05,0],uv=[P.x/2.4,P.z/2.4],idx=[],nor=[0,1,0],n=48;
            for(let i=0;i<n;i++){const t=i/n*Math.PI*2,x=Math.cos(t)*P.rx,z=Math.sin(t)*P.rz;pos.push(x,.03,z);nor.push(0,1,0);uv.push((P.x+x)/2.4,(P.z+z)/2.4);idx.push(0,1+(i+1)%n,1+i);}
            const a=new THREE.BufferGeometry();for(const [name,l,s] of [['position',pos,3],['normal',nor,3],['uv',uv,2]])a.setAttribute(name,new THREE.Float32BufferAttribute(l,s));a.setIndex(idx);
            const m=new THREE.Mesh(a,mat.sand);m.receiveShadow=true;g.add(m);
        }],
        [S.x,S.z,g=>{       // киль на подпорках
            const b=gather();b.box(.22,.2,7.4,0,.3,-.6);for(let i=0;i<7;i++)b.box(1.1,.16,.18,0,.12,-3.9+i*1.1);g.add(b.mesh(mat.dark));
        }],
        ...Array.from({length:S.hull[1]-S.hull[0]+1},(_,i)=>none(-1.5+((i*3)%5),1.5)),
        [...W(G,edge+2/k),(g,ax,az)=>{       // трап
            const b=gather(),n=16,[,cz]=W(G,0,ax,az),slope=Math.atan2(top,4),len=Math.hypot(4,top);
            for(let i=0;i<n;i++){const [x]=W(G,edge+(i+.5)/n*4/k,ax,az);b.box(4/n/Math.cos(slope)-.02,.045,S.half*2*k,x,top*(1-(i+.5)/n)-.025,cz,0,0,slope);}
            for(const s of [-1,1])b.box(len,.12,.06,W(G,edge+2/k,ax,az)[0],top/2-.1,cz+s*(S.half*k-.08),0,0,slope);
            // Площадка на борту и две ступеньки внутрь.
            const [x0]=W(G,shipSide(G)+.02,ax,az);b.box(.4,.05,S.half*2*k,x0,top-.026,cz);
            for(let i=1;i<3;i++)b.box(.16,.05,S.half*2*k,W(G,shipSide(G)-(i===1?.41:.63),ax,az)[0],top-.19*i-.026,cz);
            g.add(b.mesh(mat.wood));
        }],
        [...W(G,edge+2/k),(g,ax,az)=>{       // перила трапа: столбики и канат
            const b=gather(),rope=gather(),[,cz]=W(G,0,ax,az);
            for(const s of [-1,1]){
                const pts=[0,1,2,3].map(i=>[W(G,edge+(.05+i*1.27)/k,ax,az)[0],top*(1-(.05+i*1.27)/4)]),z=cz+s*(S.half*k+.03);
                for(const [x,y] of pts)b.box(.07,.95,.07,x,y+.36,z);
                for(let i=1;i<4;i++)for(let j=0;j<4;j++){
                    const f=t=>[pts[i-1][0]+(pts[i][0]-pts[i-1][0])*t,pts[i-1][1]+(pts[i][1]-pts[i-1][1])*t+.76-.36*t*(1-t)],[ax0,ay0]=f(j/4),[ax1,ay1]=f((j+1)/4);
                    rope.box(Math.hypot(ax1-ax0,ay1-ay0)+.01,.035,.035,(ax0+ax1)/2,(ay0+ay1)/2,z,0,0,Math.atan2(ay1-ay0,ax1-ax0));
                }
            }
            g.add(b.mesh(mat.dark),rope.mesh(mat.rope,false));
        }],
        stair(0),stair(1),
        ...Array.from({length:S.rigging[1]-S.rigging[0]+1},(_,i)=>none([-.65,3.5,-2.5][i%3],0)),
        none(4,0),none(.9,0),none(4,0),none(-.9,0),
        [...W(-5.75,-.35),g=>{       // штурвал на корме
            const b=gather(),y=shipHeight(3.09)+.62,r=.27;
            b.box(.1,.62,.1,0,y-.31,.09).box(.3,.05,.2,0,y-.6,.09);
            b.add(new THREE.TorusGeometry(r,.026,8,24),0,y,0).add(new THREE.CylinderGeometry(.05,.05,.13,12),0,y,.02,0,1,Math.PI/2);
            for(let i=0;i<4;i++)b.add(new THREE.CylinderGeometry(.013,.013,r*2+.2,6),0,y,0,0,1,0,i*Math.PI/4);
            g.add(b.mesh(mat.wood));
        }],
        [...W(-3.9,-1.2),(g,ax,az)=>g.add(placed('barrel',[at(0,shipHeight(1.84),0,.4,.55),at(W(-3.9,-5.2,ax,az)[0],.03,.7,1.2,.8),at(W(-3.9,-5.6,ax,az)[0],.03,1.5,2.2,.8)]))],
        [...W(5.6,.55),g=>g.add(placed('chest',[at(0,shipHeight(3.09),0,Math.PI,.62)]))],
        [...W(G,edge),(g,ax,az)=>{       // фонари: у трапа и на палубе
            const list=[],hooks=gather();
            for(const s of [-1,1]){const [x,z]=W(G+s*(S.half+.05),edge+3.95/k,ax,az);hooks.box(.09,1.05,.09,x,.52,z);list.push(at(x,1.07,z,0,.9));}
            for(const mx of mobile?[-5.3]:[-5.3,3.9]){const [x,z]=W(mx,-1.25,ax,az);list.push(at(x,shipHeight(3.75),z,0,.7));}
            g.add(hooks.mesh(mat.dark),lanterns(list));
        }],
        [...W(-.65,0),(g,ax,az)=>{       // гирлянда лампочек от носа через мачту к корме
            const wire=gather(),bulbs=[];
            const line=(a,b)=>{let last=null;const n=14;for(let i=0;i<=n;i++){const t=i/n,p=[0,1,2].map(j=>a[j]+(b[j]-a[j])*t);p[1]-=2.2*t*(1-t);
                if(i%2)bulbs.push(at(p[0],p[1]-.06,p[2]));
                if(last){const d=[0,1,2].map(j=>p[j]-last[j]),l=Math.hypot(...d);wire.box(.01,.01,l,(p[0]+last[0])/2,(p[1]+last[1])/2,(p[2]+last[2])/2,Math.atan2(d[0],d[2]),-Math.asin(d[1]/l));}last=p;}};
            const pt=(mx,y,mz=0)=>{const [x,z]=W(mx,mz,ax,az);return [x,shipHeight(y),z];};
            line(pt(-9.2,8.4),pt(-.65,11.5));line(pt(-.65,11.5),pt(6.2,10.4));line(pt(6.2,10.4),pt(12.8,5.2));
            const im=new THREE.InstancedMesh(new THREE.SphereGeometry(.05,8,6),mat.bulb,bulbs.length);bulbs.forEach((m,i)=>im.setMatrixAt(i,m));im.computeBoundingSphere();
            g.add(wire.mesh(mat.iron,false),im);
        }],
        [S.x,S.z,g=>{       // скамейки вдоль песочницы, с них видно играющих
            const b=gather();
            for(const [x,z] of [[-4.6,-4.1],[-4.6,-5.9]]){
                for(let i=0;i<4;i++)b.box(.095,.035,1.5,x-.16+i*.11,.45,z);
                for(const s of [-.58,.58])b.box(.4,.05,.07,x,.41,z+s).box(.07,.42,.07,x-.15,.21,z+s).box(.07,.42,.07,x+.15,.21,z+s);
            }
            g.add(b.mesh(mat.wood));
        }],
        [S.x,S.z,(g,ax,az)=>{       // цветы вокруг песочницы
            const t=plants?.get?.(winter?'wild_bush':'wild_flowers');if(!t)return;
            shared.add(t.geometry);shared.add(t.material);if(!t.geometry.boundingBox)t.geometry.computeBoundingBox();
            const spots=[];ring(mobile?14:26,.42,(x,z,a,i)=>{if(x>-1.2||Math.abs(z)>3.4)spots.push([x,z,(winter?.3:1)*(.8+.4*noise(i))]);});
            const im=new THREE.InstancedMesh(t.geometry,t.material,spots.length),low=t.geometry.boundingBox.min.y;
            spots.forEach(([x,z,s],i)=>im.setMatrixAt(i,at(x,-low*s,z,i*2.4,s)));im.computeBoundingSphere();im.receiveShadow=true;g.add(im);
        }],
        [...W(-3,1.9),(g,ax,az)=>{       // спасательные круги на борту
            const white=gather(),red=gather();
            for(const mx of [-2.6,4.2]){const [x,z]=W(mx,shipSide(mx)+.62,ax,az),y=shipHeight(1.75);
                for(let i=0;i<8;i++)(i%2?red:white).add(new THREE.TorusGeometry(.24,.06,8,5,Math.PI/4),x,y,z,-Math.PI/2,1,0,i*Math.PI/4);}
            g.add(white.mesh(lambert({color:0xeeeae0})),red.mesh(lambert({color:0xb8402f})));
        }],
        [...W(-.65,0),g=>{flag.visible=true;g.add(flag);}]
    ];
    // Флаг города на главной мачте, полощется на ветру.
    const cloth=new THREE.PlaneGeometry(1.5,.95,12,2),flag=new THREE.Mesh(cloth,lambert({vertexColors:true,side:THREE.DoubleSide}));
    {
        const g=cloth.toNonIndexed(),p=g.attributes.position,c=[];for(let i=0;i<p.count;i+=3){const y=(p.getY(i)+p.getY(i+1)+p.getY(i+2))/3,q=new THREE.Color(y>0?0x2f63b0:0xe6bd3a);for(let j=0;j<3;j++)c.push(q.r,q.g,q.b);}
        g.setAttribute('color',new THREE.Float32BufferAttribute(c,3));g.translate(.75,0,0);cloth.dispose();flag.geometry=g;
        flag.userData.rest=p.array.slice();flag.position.y=shipHeight(20.6);flag.rotation.y=-.6;flag.castShadow=false;
    }
    let time=0;
    const view=townSite(kit,tools,{index:1,steps,place:S.board,wood:mat.wood,solid:townShipObstacles,
        onFrame(dt,p,night,shown){
            time+=dt;raise(dt,shown);
            lampGlass.color.setRGB(.55+.45*night,.5+.32*night,.4+.1*night);mat.bulb.color.setRGB(.8+.2*night,.76+.08*night,.62-.1*night);
            if(shown>=S.done){
                const q=flag.geometry.attributes.position,r=flag.userData.rest;
                for(let i=0;i<q.count;i++){const x=r[i*3];q.setZ(i,Math.sin(x*4.2-time*5)*.13*x/1.5);q.setY(i,r[i*3+1]-.05*x*x);}
                q.needsUpdate=true;
            }
            // Корпус вырос прямо на жителе (монеты принёс друг): поставить рядом с трапом.
            if(p&&shown>=S.hull[0]&&shown<S.ramp){const l=shipLocal(p.x,p.z);if(Math.abs(l.mz)<shipSide(l.mx)+.3){p.x=165.6;p.z=S.z;}}
        }});
    return {...view,dispose(){tools.dispose();view.dispose();}};
}
if(typeof CityParts!=='undefined')CityParts.add('spare2',createTownShip);
globalThis.CityBuild?.addFloor(1,(x,z,step)=>{const y=shipFloor(x,z,step);return y===null?null:cityPlan.level+y;});
if(typeof module!=='undefined')module.exports={TOWN_SHIP,townShipClear,SHIP_STAIRS,shipFloor,shipLocal,shipWorld,townShipObstacles};
