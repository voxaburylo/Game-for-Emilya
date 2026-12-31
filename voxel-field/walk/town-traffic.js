'use strict';
// Машины горожан ездят по асфальтовым улицам города (20.12.2026, по кварталам — с 23.12.2026).
// Улицы раскладки (cityPlan) собираются в сеть перекрёстков без тупиков: машина едет по правой
// полосе, на перекрёстке выбирает другую улицу и поворачивает. Разворотов на месте нет.
// Перед человеком, другой машиной или машиной игрока плавно тормозит и ждёт (никого не сбивает).
// Модели — те же машины города (city/cars, уже в кэше браузера). На телефоне 2 машины, на ПК 3.
// Машина далеко от игрока переезжает на улицу поближе к нему, но только там, где он этого не видит.
function townTrafficNet(plan){
    const JOIN=2.2,lines=[];
    const base=plan.roads.find(r=>r.kind==='asphalt');
    if(base)lines.push({pts:base.samples.map(p=>({x:p.x,z:p.z})),half:base.half});
    for(const r of plan.live.roads){
        if(!['asphalt','lane'].includes(r.kind)||r.samples.length<2)continue;
        // Главная улица раскладки лежит поверх дороги от дома: второй раз её не берём.
        if(base&&r.samples.every(p=>plan.lineGap(base.samples,p.x,p.z)<1))continue;
        lines.push({pts:r.samples.map(p=>({x:p.x,z:p.z})),half:r.half});
    }
    for(const l of lines){l.at=[0];for(let i=1;i<l.pts.length;i++)l.at.push(l.at[i-1]+Math.hypot(l.pts[i].x-l.pts[i-1].x,l.pts[i].z-l.pts[i-1].z));l.cuts=[];}
    const nodes=[];
    const nodeAt=(x,z)=>{let n=nodes.find(q=>Math.hypot(q.x-x,q.z-z)<JOIN);if(!n)nodes.push(n={x,z,out:[]});return n;};
    const cut=(l,i,t,n)=>{const m=l.at[i]+(l.at[i+1]-l.at[i])*t;if(!l.cuts.some(c=>c.n===n&&Math.abs(c.m-m)<JOIN*3))l.cuts.push({m,n});};
    const foot=(l,p)=>{
        let best=null;
        for(let i=0;i<l.pts.length-1;i++){
            const a=l.pts[i],b=l.pts[i+1],dx=b.x-a.x,dz=b.z-a.z,t=Math.max(0,Math.min(1,((p.x-a.x)*dx+(p.z-a.z)*dz)/(dx*dx+dz*dz||1)));
            const d=Math.hypot(a.x+dx*t-p.x,a.z+dz*t-p.z);
            if(!best||d<best.d)best={i,t,d,x:a.x+dx*t,z:a.z+dz*t};
        }
        return best;
    };
    for(const l of lines)for(const q of lines){
        if(l===q)continue;
        // Улица кончается на другой улице.
        for(const e of [0,l.pts.length-1]){
            const f=foot(q,l.pts[e]);if(f.d>JOIN)continue;
            const n=nodeAt(f.x,f.z);cut(q,f.i,f.t,n);cut(l,e?e-1:0,e?1:0,n);
        }
        // Улицы пересекаются.
        if(lines.indexOf(q)>lines.indexOf(l))for(let i=0;i<l.pts.length-1;i++)for(let j=0;j<q.pts.length-1;j++){
            const a=l.pts[i],b=l.pts[i+1],c=q.pts[j],d=q.pts[j+1],rx=b.x-a.x,rz=b.z-a.z,sx=d.x-c.x,sz=d.z-c.z,k=rx*sz-rz*sx;
            if(Math.abs(k)<1e-6)continue;
            const t=((c.x-a.x)*sz-(c.z-a.z)*sx)/k,u=((c.x-a.x)*rz-(c.z-a.z)*rx)/k;
            if(t<0||t>1||u<0||u>1)continue;
            const n=nodeAt(a.x+rx*t,a.z+rz*t);cut(l,i,t,n);cut(q,j,u,n);
        }
    }
    // Куски улиц между перекрёстками.
    let edges=[];
    for(const l of lines){
        l.cuts.sort((a,b)=>a.m-b.m);
        for(let i=1;i<l.cuts.length;i++){
            const a=l.cuts[i-1],b=l.cuts[i];if(b.m-a.m<.5)continue;
            const inner=l.pts.filter((p,k)=>l.at[k]>a.m+.3&&l.at[k]<b.m-.3);
            edges.push({a:a.n,b:b.n,half:l.half,pts:[{x:a.n.x,z:a.n.z},...inner,{x:b.n.x,z:b.n.z}]});
        }
    }
    // Тупики убираем: на каждом перекрёстке есть куда ехать дальше.
    const at=n=>edges.flatMap(e=>[...(e.a===n?[[e,1]]:[]),...(e.b===n?[[e,-1]]:[])]);
    for(;;){const left=edges.filter(e=>at(e.a).length>1&&at(e.b).length>1);if(left.length===edges.length)break;edges=left;}
    // Точку, где улица просто продолжается почти прямо, перекрёстком не считаем.
    const flip=e=>({a:e.b,b:e.a,half:e.half,pts:[...e.pts].reverse()});
    const way=(p,q)=>{const l=Math.hypot(q.x-p.x,q.z-p.z)||1;return [(q.x-p.x)/l,(q.z-p.z)/l];};
    for(const n of nodes){
        const ends=at(n);if(ends.length!==2||ends[0][0]===ends[1][0])continue;
        const e=ends[0][1]>0?flip(ends[0][0]):ends[0][0],f=ends[1][1]>0?ends[1][0]:flip(ends[1][0]);
        const u=way(e.pts.at(-2),e.pts.at(-1)),v=way(f.pts[0],f.pts[1]);
        if(u[0]*v[0]+u[1]*v[1]<.8)continue;
        edges=edges.filter(q=>q!==ends[0][0]&&q!==ends[1][0]);
        edges.push({a:e.a,b:f.b,half:Math.min(e.half,f.half),pts:[...e.pts,...f.pts.slice(1)]});
    }
    // Полосы: у каждой улицы две, каждая справа по ходу.
    const lanes=[];
    for(const e of edges){
        const pair=[e,flip(e)].map(q=>{
            const off=Math.min(1.75,q.half/2),pts=q.pts.map((p,i)=>{
                const [ux,uz]=way(q.pts[Math.max(0,i-1)],q.pts[Math.min(q.pts.length-1,i+1)]);
                return {x:p.x-uz*off,z:p.z+ux*off};
            });
            let len=0;for(let i=1;i<pts.length;i++)len+=Math.hypot(pts[i].x-pts[i-1].x,pts[i].z-pts[i-1].z);
            const trim=Math.min(4.9,len*.4),line=townTrafficTrim(pts,trim,len-trim);
            return {from:q.a,to:q.b,half:q.half,pts:line,len:len-trim*2};
        });
        pair[0].back=pair[1];pair[1].back=pair[0];lanes.push(...pair);
    }
    for(const n of nodes)n.out=lanes.filter(l=>l.from===n);
    // Куда можно свернуть: не назад и не так круто, чтобы машине пришлось крутиться на месте.
    for(const l of lanes){
        const ways=l.to.out.filter(q=>q!==l.back).map(q=>({q,r:townTrafficRadius([l.pts.at(-1),...townTrafficTurn(l,q),q.pts[0]])}));
        const easy=ways.filter(o=>o.r>1.5);
        l.next=(easy.length?easy:ways.sort((a,b)=>b.r-a.r).slice(0,1)).map(o=>o.q);
    }
    return {nodes:nodes.filter(n=>n.out.length),lanes};
}
function townTrafficTrim(pts,m0,m1){
    const out=[];let m=0;
    for(let i=1;i<pts.length;i++){
        const a=pts[i-1],b=pts[i],l=Math.hypot(b.x-a.x,b.z-a.z),at=q=>({x:a.x+(b.x-a.x)*q,z:a.z+(b.z-a.z)*q});
        if(m<=m0&&m+l>m0)out.push(at((m0-m)/l));
        else if(out.length&&m>m0&&m<m1)out.push({x:a.x,z:a.z});
        if(m<m1&&m+l>=m1){out.push(at((m1-m)/l));break;}
        m+=l;
    }
    return out;
}
// Самый крутой радиус кривой.
function townTrafficRadius(p){
    let best=Infinity;
    for(let i=2;i<p.length;i++){
        const ax=p[i-1].x-p[i-2].x,az=p[i-1].z-p[i-2].z,bx=p[i].x-p[i-1].x,bz=p[i].z-p[i-1].z;
        const turn=Math.abs(Math.atan2(ax*bz-az*bx,ax*bx+az*bz));
        if(turn>.001)best=Math.min(best,(Math.hypot(ax,az)+Math.hypot(bx,bz))/2/turn);
    }
    return best;
}
// Плавный поворот с полосы на полосу: кривая Безье, ручки — к точке, где полосы пересеклись бы.
function townTrafficTurn(l,q){
    const a=l.pts.at(-1),p=l.pts.at(-2),b=q.pts[0],c=q.pts[1];
    const ul=Math.hypot(a.x-p.x,a.z-p.z)||1,vl=Math.hypot(c.x-b.x,c.z-b.z)||1;
    const ux=(a.x-p.x)/ul,uz=(a.z-p.z)/ul,vx=(c.x-b.x)/vl,vz=(c.z-b.z)/vl,wx=b.x-a.x,wz=b.z-a.z,w=Math.hypot(wx,wz);
    const k=ux*vz-uz*vx;let h=w*.36,g=h;
    if(Math.abs(k)>.3){
        const t=(wx*vz-wz*vx)/k,s=(wx*uz-wz*ux)/k;   // a+u·t = b+v·s
        if(t>.5&&s<-.5&&t<w*1.5&&-s<w*1.5){h=t*.8;g=-s*.8;}
    }
    const out=[],n=12;
    for(let i=1;i<n;i++){
        const t=i/n,r=1-t,A=r*r*r,B=3*r*r*t,C=3*r*t*t,D=t*t*t;
        out.push({x:A*a.x+B*(a.x+ux*h)+C*(b.x-vx*g)+D*b.x,z:A*a.z+B*(a.z+uz*h)+C*(b.z-vz*g)+D*b.z});
    }
    return out;
}
// Путь одной машины: полоса, поворот, полоса… Впереди всегда готово не меньше 40 м.
function townTrafficPath(lane,m,random=Math.random){
    const pts=[],turns=[];let last=lane,before=null;
    const put=p=>{const q=pts.at(-1),d=q?Math.hypot(p.x-q.x,p.z-q.z):0;if(q&&d<.01)return;pts.push({x:p.x,z:p.z,m:q?q.m+d:0});};
    for(const p of lane.pts)put(p);
    const path={s:Math.min(m,Math.max(0,lane.len-1)),at,limit,turns,extend,get lane(){return last;}};
    function next(){
        // По только что пройденной улице — реже, чтобы не кружить вокруг одного квартала.
        const options=last.next.map(q=>({q,w:q===before?.25:1}));
        let r=random()*options.reduce((s,o)=>s+o.w,0);
        return (options.find(o=>(r-=o.w)<=0)||options.at(-1)).q;
    }
    function extend(){
        while(pts.at(-1).m-path.s<40){
            const q=next(),m0=pts.at(-1).m;
            for(const p of townTrafficTurn(last,q))put(p);
            put(q.pts[0]);turns.push({node:last.to,m0,m1:pts.at(-1).m});
            for(const p of q.pts.slice(1))put(p);
            before=last;last=q;
        }
        while(pts.length>2&&pts[1].m<path.s-12)pts.shift();
        while(turns.length&&turns[0].m1<path.s-12)turns.shift();
    }
    function at(s){
        let lo=0,hi=pts.length-1;
        while(hi-lo>1){const mid=(lo+hi)>>1;if(pts[mid].m<=s)lo=mid;else hi=mid;}
        const a=pts[lo],b=pts[hi],k=(s-a.m)/((b.m-a.m)||1);
        return {x:a.x+(b.x-a.x)*k,z:a.z+(b.z-a.z)*k,yaw:Math.atan2(b.x-a.x,b.z-a.z)};
    }
    // Скорость, с которой ещё успеваешь притормозить к повороту впереди.
    function limit(v){
        let a=at(path.s).yaw;
        for(let d=2;d<=16;d+=2){
            const b=at(path.s+d).yaw,turn=Math.abs(Math.atan2(Math.sin(b-a),Math.cos(b-a)))/2;a=b;
            if(turn>.02)v=Math.min(v,Math.sqrt(1.9/turn+2*1.8*(d-2)));
        }
        return v;
    }
    extend();
    return path;
}
// Кузов чужой машины — кружки по всей длине. Берёт и машину (x, z, rot, hd), и группу скорой,
// пожарной или полиции (position, rotation, userData.size).
function townTrafficHull(c){
    const at=c.position||c,yaw=c.rotation?c.rotation.y:c.rot,half=c.userData?.size?.len/2||c.hd||2.3,n=Math.ceil(half/1.1);
    return Array.from({length:n*2+1},(_,i)=>{const k=(i/n-1)*Math.max(0,half-.7);return {x:at.x+Math.sin(yaw)*k,z:at.z+Math.cos(yaw)*k,r:.8};});
}
function createTownTraffic(THREE,{scene,player,collision,mobile,surface,obstacles,vehicles,camera,night=()=>false,random=Math.random}){
    if(!THREE.GLTFLoader)return null;
    const loader=new THREE.GLTFLoader(),assets=new Map();
    const plan=cityPlan,models=['hatchback','Hybrid'];
    const cars=Array.from({length:mobile?2:3},(_,i)=>({id:'traffic-'+i,path:null,v:0,wait:0,model:models[i%2],mesh:null,hw:1,hd:2.1}));
    let net=null,key='',revision=null;
    // Улицы меняют в редакторе 🛠: сеть собираем заново, только когда сами улицы стали другими.
    function streets(){
        if(revision===plan.revision)return;
        revision=plan.revision;
        const now=JSON.stringify(plan.layout.items.filter(o=>o.t==='road').map(o=>[o.k,o.pts]));
        if(now===key)return;
        key=now;net=townTrafficNet(plan);
        for(const c of cars)hide(c);
    }
    function hide(c){c.path=null;c.v=c.wait=0;c.yaw=null;if(c.mesh)c.mesh.visible=false;}
    // Видит ли игрок это место: перед камерой и ближе тумана.
    const aim=new THREE.Vector3();
    function seen(x,z,p,far=95){
        const d=Math.hypot(x-p.x,z-p.z);
        if(d>far)return false;
        if(!camera)return d<45;
        camera.getWorldDirection(aim);
        const dx=x-camera.position.x,dz=z-camera.position.z,l=Math.hypot(dx,dz)||1,f=Math.hypot(aim.x,aim.z)||1;
        return l<9||(dx*aim.x+dz*aim.z)/l/f>.35;
    }
    // Новое место на улицах: недалеко от игрока, вне его взгляда и не рядом с другой машиной.
    function place(c,p){
        const spots=[];
        for(const lane of net.lanes)for(let m=1;m<lane.len-2;m+=6){
            const [q]=townTrafficTrim(lane.pts,m,lane.len),d=Math.hypot(q.x-p.x,q.z-p.z);
            if(d<30||d>95||seen(q.x,q.z,p))continue;
            if(cars.some(o=>o!==c&&o.path&&Math.hypot(o.x-q.x,o.z-q.z)<18)||bodies.some(o=>Math.hypot(o.x-q.x,o.z-q.z)<8))continue;
            spots.push([lane,m]);
        }
        if(!spots.length)return false;
        const [lane,m]=spots[Math.min(spots.length-1,Math.floor(random()*spots.length))];
        c.path=townTrafficPath(lane,m,random);c.v=3;c.wait=0;c.yaw=null;
        const q=c.path.at(c.path.s);c.x=q.x;c.z=q.z;
        return true;
    }
    function asset(name){
        if(!assets.has(name))assets.set(name,(THREE.GLTFLoader.shared?THREE.GLTFLoader.shared('city/cars/'+name+'.glb').then(a=>({...a,scene:a.scene.clone(true)})):loader.loadAsync('city/cars/'+name+'.glb')).then(g=>{
            g.scene.traverse(m=>{if(m.isMesh){m.castShadow=!m.material.transparent;m.receiveShadow=true;}});
            return g.scene;
        }).catch(e=>{console.warn('[traffic]',name,e);assets.delete(name);return null;}));
        return assets.get(name);
    }
    function wake(c){
        if(c.loading)return;
        c.loading=true;
        asset(c.model).then(src=>{
            if(!src){c.loading=false;return;}
            const m=src.clone();m.name=c.id;m.visible=false;
            const box=new THREE.Box3().setFromObject(m);
            c.hw=(box.max.x-box.min.x)/2;c.hd=(box.max.z-box.min.z)/2;
            scene.add(m);c.mesh=m;c.rig=carRig(THREE,c);
        });
    }
    // Машины — твёрдые: житель обходит их, машина игрока в них упирается.
    collision?.add?.((x0,z0,x1,z1,out)=>{
        for(const c of cars){
            if(!c.mesh?.visible)continue;
            for(const k of [-.6,0,.6]){
                const x=c.x+Math.sin(c.yaw)*c.hd*k,z=c.z+Math.cos(c.yaw)*c.hd*k;
                if(x>x0-1.2&&x<x1+1.2&&z>z0-1.2&&z<z1+1.2)out.push({x,z,r:Math.min(1.05,c.hw)});
            }
        }
    });
    let check=0,bodies=[];
    // Свободно ли впереди: смотрим вдоль своего пути, а не по прямой, иначе в повороте мешают прохожие на углу.
    function ahead(c,p){
        const path=c.path,list=[];
        const add=(x,z,r,v=0)=>{if(Math.hypot(x-c.x,z-c.z)<19)list.push({x,z,r,v});};
        add(p.x,p.z,.45);
        for(const o of bodies)add(o.x,o.z,o.r);
        for(const o of cars)if(o!==c&&o.path&&o.mesh?.visible){
            const face=Math.cos(o.yaw-c.yaw);
            // Встречная едет по своей полосе. Застряли на перекрёстке нос к боку — через 20 с разъезжаются.
            if(face<-.5||c.wait>20&&face<.7)continue;
            for(const k of [-.7,0,.7])add(o.x+Math.sin(o.yaw)*o.hd*k,o.z+Math.cos(o.yaw)*o.hd*k,.8,Math.max(0,o.v*face));
        }
        let best=null;
        if(list.length)for(let d=0;d<=14&&!best;d+=.8){
            const q=path.at(path.s+c.hd+d);
            for(const o of list)if(Math.hypot(o.x-q.x,o.z-q.z)<c.hw+o.r&&(!best||o.v<best.v))best={gap:d,v:o.v};
        }
        // Перекрёсток занимает одна машина, остальные ждут у края.
        for(const t of path.turns){
            const to=t.m0-path.s-c.hd;
            if(t.m1+c.hd<path.s){if(t.node.car===c)t.node.car=null;continue;}
            if(to>10)break;
            const o=t.node.car;
            if(!o||o===c||!o.path||c.wait>20)t.node.car=c;
            else if(to>-1.5&&(!best||best.gap>to))best={gap:Math.max(0,to),v:0};
        }
        return best;
    }
    // Герой не в городе (zones.js): машины горожан не ездят.
    let away=false;
    function setAway(on){away=on;if(on)for(const c of cars)hide(c);}
    function update(dt){
        if(away)return;
        const p=player.position;
        if((check-=dt)<=0){
            check=1;streets();
            bodies=vehicles?.()||[];
            for(const c of cars){
                if(c.path){
                    const far=Math.hypot(c.x-p.x,c.z-p.z);
                    // Уехала далеко или надолго застряла не на глазах — переезжает на другую улицу.
                    if(far>125||(far>105||c.wait>25)&&!seen(c.x,c.z,p))hide(c);
                }
                if(!c.path&&net.lanes.length&&place(c,p)&&!c.mesh)wake(c);
            }
            for(const n of net.nodes)if(n.car&&!(n.car.path&&n.car.path.turns.some(t=>t.node===n)))n.car=null;
        }
        const people=(obstacles?.()||[]).map(o=>({x:o.x,z:o.z,r:o.r||.45}));
        const parked=bodies;bodies=parked.concat(people);
        for(const c of cars){
            if(!c.mesh||!c.path)continue;
            c.yaw??=c.path.at(c.path.s).yaw;
            const front0=ahead(c,p),cruise=c.path.limit(mobile?5.5:6.5);
            // Модель «умного водителя» (IDM): держит дистанцию и плавно разгоняется и тормозит.
            let force=2*(1-(c.v/Math.max(.1,cruise))**4);
            if(front0){
                const want=1.5+Math.max(0,c.v*1.1+c.v*(c.v-front0.v)/(2*Math.sqrt(2*3)));
                force-=2*(want/Math.max(.3,front0.gap))**2;
            }
            force=Math.max(-7,force);
            const braking=force<-.6&&c.v>.05||!!front0&&c.v<.1;
            c.v=Math.max(0,c.v+force*dt);
            if(c.v<.06&&force<=0)c.v=0;
            c.wait=c.v<.3?c.wait+dt:0;
            c.s=c.path.s+=c.v*dt;c.path.extend();
            const q=c.path.at(c.s),front=c.path.at(c.s+c.hd*.8),rear=c.path.at(c.s-c.hd*.8);
            c.x=q.x;c.z=q.z;
            // Плавный поворот кузова, чтобы на изломах полосы не дёргался.
            const t=Math.atan2(front.x-rear.x,front.z-rear.z);
            const prev=c.yaw??t;
            c.yaw=c.yaw==null?t:c.yaw+Math.atan2(Math.sin(t-c.yaw),Math.cos(t-c.yaw))*Math.min(1,dt*8);
            const yf=surface(front.x,front.z),yr=surface(rear.x,rear.z);
            const m=c.mesh;m.visible=Math.hypot(c.x-p.x,c.z-p.z)<100;
            m.position.set(c.x,(yf+yr)/2+.02,c.z);
            m.rotation.set(0,c.yaw,0);
            m.rotateX(-Math.atan2(yf-yr,c.hd*1.6));
            const steer=THREE.MathUtils.clamp(Math.atan((c.yaw-prev)*c.hd*1.25/Math.max(.01,c.v*dt)),-.51,.51);
            for(const w of c.rig.wheels){
                w.pivot.rotation.order='YXZ';w.pivot.rotation.x+=c.v*dt/w.radius;
                w.pivot.rotation.y=w.front?steer:0;
            }
            const dark=night();
            for(const {end,bulb} of c.rig.lamps){
                bulb.visible=dark||end<0&&braking;
                if(end<0)bulb.material.emissive.setHex(braking?0xff1710:0x801008);
            }
            globalThis.VehicleFinish?.distance(m,p);
        }
        bodies=parked;
    }
    return {update,setAway,cars,get net(){return net;}};
}
globalThis.createTownTraffic=createTownTraffic;
