'use strict';
// Городские службы: скорая, полиция, пожарные.
// Здесь общее для всех трёх: машины (собраны из простых форм, как дома города),
// поездка по дорогам от своей станции к игроку и кнопки вызова в телефоне.
// Больница и самочувствие героя — clinic.js, полиция — police.js, пожары — appliances.js.
// Всё по-доброму: никто не получает серьёзных травм, машины не сбивают людей (они
// останавливаются в нескольких метрах от героя и ездят только по вызову).

const serviceKinds={
    ambulance:{label:'Швидка',came:'приїхала',phone:'103',emoji:'🚑',station:'hospital',body:0xf4f4f0,stripe:'#d8342b',light:[0x2f7bff,0xff3b30],text:'ШВИДКА',cab:'van'},
    police:{label:'Поліція',came:'приїхала',phone:'102',emoji:'🚓',station:'police',body:0xf2f3f5,stripe:'#1f4e8c',light:[0x2f7bff,0x2f7bff],text:'ПОЛІЦІЯ',cab:'car'},
    fire:{label:'Пожежники',came:'приїхали',phone:'101',emoji:'🚒',station:'fire',body:0xb3261e,stripe:'#f2efe8',light:[0x2f7bff,0xff3b30],text:'ПОЖЕЖНА',cab:'truck'},
};

// ---------- окно внутри здания службы картинками (пожарная часть, полиция, больница) ----------
// Дети не читают: сверху большая картинка места, ниже плитки ui/tile.js с картинкой дела,
// монеткой цены (или «+монеты» за работу) и дверью «выйти». Слова — только мелкой подписью и в title.
//   cityInsideTiles(box,{img,title,note,leave,tiles:[{img,label,price,coins,earn,count,go,onClick}]})
function cityInsideTiles(box,{img,title,note='',leave,tiles}){
    const esc=s=>String(s??'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
    if(!document.getElementById('inside-tiles-css')){
        const css=document.createElement('style');css.id='inside-tiles-css';css.textContent=`
#city-inside.tiles{width:min(440px,94vw)}
#city-inside .in-hero{display:flex;align-items:center;justify-content:center;gap:10px;margin:0 0 10px}
#city-inside .in-hero img{width:84px;height:84px;object-fit:contain}
#city-inside .in-hero h2{margin:0;font-size:18px}
#city-inside .in-note{font-size:13px;margin:-4px 0 10px;opacity:.75}
#city-inside .in-tiles{display:grid;grid-template-columns:repeat(auto-fit,minmax(120px,1fr));gap:10px}
#city-inside .in-tiles .ui-tile{--tile-w:100%;--tile-h:162px;--tile-pic:86px;min-height:0;padding:8px 6px;border-radius:16px;background:var(--ui-paper-2,#f3efe2);color:var(--ui-ink,#22362b)}
#city-inside .in-tiles .ui-tile.go{outline:3px solid #2f7a52}
#city-inside .in-tiles .ui-tile-price.earn{background:#e6f4ea;color:#1f6a3f}
#city-inside .in-tiles .in-count{position:absolute;right:6px;top:6px;min-width:24px;height:24px;border-radius:12px;background:#2f7a52;color:#fff;font:800 13px/24px system-ui}
#city-inside .in-tiles .in-door svg{width:56px;height:56px;color:#24302a}`;
        document.head.append(css);
    }
    box.classList.add('tiles');
    box.innerHTML=`<div class="in-hero"><img alt="" src="${esc(img)}"><h2>${esc(title)}</h2></div>`+(note?`<p class="in-note">${esc(note)}</p>`:'')+`<div class="in-tiles"></div>`;
    const grid=box.querySelector('.in-tiles');
    const door='<svg viewBox="0 0 40 40" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 34H8V6h10"/><path d="M17 20h18M29 13l7 7-7 7"/></svg>';
    for(const t of [...tiles,{svg:door,label:'Выйти',onClick:leave,door:true}]){
        const o={img:t.img,svg:t.svg,label:t.label,price:t.price,coins:t.coins,
            onClick:(e,st)=>{if(st==='locked'){globalThis.walkNotice?.('🪙','Не хватает монет');return;}t.onClick();}};
        const b=globalThis.Tile?Tile.create(o):Object.assign(document.createElement('button'),{type:'button',textContent:t.label,onclick:t.onClick});
        if(t.go)b.classList.add('go');
        if(t.door)b.classList.add('in-door');
        if(t.earn){
            const coin=b.querySelector('.ui-tile-price img')?.src||'../ui/toys/coins.webp';
            b.insertAdjacentHTML('beforeend',`<span class="ui-tile-price earn"><img alt="" src="${coin}">+${t.earn}</span>`);
            b.setAttribute('aria-label',t.label+' · +'+t.earn+' ₵');b.title=b.getAttribute('aria-label');
        }
        if(t.count)b.insertAdjacentHTML('beforeend',`<span class="in-count">${t.count}</span>`);
        grid.append(b);
    }
    return true;
}
globalThis.cityInsideTiles=cityInsideTiles;

// ---------- the vehicles ----------
function buildServiceVehicle(THREE,kind){
    const K=serviceKinds[kind];
    const g=new THREE.Group();g.name='service-'+kind;
    // Side profile (x along the car, y up); front is +x, then the shape is turned so it faces +z.
    const profiles={
        van:[[-2.6,.45],[2.25,.45],[2.6,.6],[2.6,1.15],[2.2,1.35],[1.55,2.15],[1.2,2.5],[-2.6,2.5]],
        car:[[-2.3,.35],[2.25,.35],[2.35,.55],[2.3,.9],[1.05,1.05],[.45,1.5],[-1.15,1.5],[-1.75,1.05],[-2.3,.98]],
        truck:[[-3.6,.55],[3.1,.55],[3.3,.75],[3.3,1.5],[3.1,2.6],[2.95,2.75],[1.3,2.75],[1.3,2.45],[-3.6,2.45]],
    };
    const pts=profiles[K.cab],len=pts.reduce((m,p)=>Math.max(m,p[0]),0)-pts.reduce((m,p)=>Math.min(m,p[0]),0);
    const width=K.cab==='car'?1.82:K.cab==='van'?2.05:2.45;
    const shape=new THREE.Shape(pts.map(([x,y])=>new THREE.Vector2(x,y)));
    const geo=new THREE.ExtrudeGeometry(shape,{depth:width-.12,bevelEnabled:true,bevelThickness:.06,bevelSize:.06,bevelSegments:2,curveSegments:4});
    geo.translate(0,0,-(width-.12)/2);
    // Side picture: windows, stripe and the word on the side, drawn in shape coordinates.
    // The right side is seen from behind, so its word is drawn mirrored and reads correctly.
    const x0=Math.min(...pts.map(p=>p[0]));
    function sidePicture(mirror){
        const side=document.createElement('canvas');side.width=1024;side.height=256;
        const c=side.getContext('2d'),u=x=>(x-x0)/len*1024,v=y=>256-y/3*256;
        const body='#'+K.body.toString(16).padStart(6,'0');
        c.fillStyle=body;c.fillRect(0,0,1024,256);
        // A soft shade low on the body and a light line along the shoulder, like paint catching the sky.
        const sh=c.createLinearGradient(0,v(2.6),0,v(.3));sh.addColorStop(0,'#ffffff22');sh.addColorStop(.55,'#00000000');sh.addColorStop(1,'#00000030');c.fillStyle=sh;c.fillRect(0,0,1024,256);
        const win=(poly)=>{c.beginPath();poly.forEach(([x,y],i)=>i?c.lineTo(u(x),v(y)):c.moveTo(u(x),v(y)));c.closePath();
            const gl=c.createLinearGradient(0,v(2.5),0,v(1));gl.addColorStop(0,'#5d7886');gl.addColorStop(1,'#1b2730');c.fillStyle=gl;c.fill();
            c.lineWidth=5;c.strokeStyle='#15191c';c.stroke();};
        if(K.cab==='van'){win([[.35,2.05],[1.45,2.05],[2.0,1.4],[.35,1.4]]);win([[-2.1,2.05],[-.15,2.05],[-.15,1.55],[-2.1,1.55]]);}
        if(K.cab==='car'){win([[.38,1.42],[.95,1.02],[-.25,1.02],[-.25,1.42]]);win([[-.4,1.42],[-.4,1.02],[-1.62,1.02],[-1.1,1.42]]);}
        if(K.cab==='truck'){win([[1.5,2.6],[2.85,2.6],[3.05,1.85],[1.5,1.85]]);
            c.fillStyle='#8f969b';for(let k=0;k<4;k++){c.fillRect(u(-3.3+k*1.15),v(2.25),u(1.0)-u(0),v(.8)-v(2.25));c.fillStyle='#7d8489';c.fillRect(u(-3.3+k*1.15)+4,v(1.55),u(1.0)-u(0)-8,4);c.fillStyle='#8f969b';}}
        // Door seams and handles.
        c.strokeStyle='#00000040';c.lineWidth=3;
        for(const x of K.cab==='car'?[1.0,-.33,-1.7]:K.cab==='van'?[2.05,.3]:[1.4]){c.beginPath();c.moveTo(u(x),v(.5));c.lineTo(u(x),v(K.cab==='car'?1.0:2.1));c.stroke();}
        c.fillStyle=K.stripe;const sy=K.cab==='car'?.8:1.1;c.fillRect(0,v(sy),1024,K.cab==='car'?22:28);
        c.save();c.font='900 44px system-ui,sans-serif';c.textAlign='center';c.textBaseline='middle';
        c.fillStyle=K.cab==='truck'?'#f2efe8':K.stripe;
        const tx=u(K.cab==='truck'?-1.15:K.cab==='van'?-1.05:-.2),ty=v(K.cab==='car'?.6:.8);
        if(mirror){c.translate(tx,ty);c.scale(-1,1);c.fillText(K.text,0,0);}else c.fillText(K.text,tx,ty);
        c.restore();
        if(K.cab==='van'){   // the red cross behind the cab
            const cx=u(-1.05),cy=v(1.82);c.fillStyle=K.stripe;c.fillRect(cx-9,cy-22,18,44);c.fillRect(cx-22,cy-9,44,18);}
        const tex=new THREE.CanvasTexture(side);tex.colorSpace=THREE.SRGBColorSpace;tex.anisotropy=4;
        tex.repeat.set(1/len,1/3);tex.offset.set(-x0/len,0);
        return tex;
    }
    const paint=new THREE.MeshLambertMaterial({color:K.body});
    const body=new THREE.Mesh(geo,paint);body.castShadow=true;
    const holder=new THREE.Group();holder.rotation.y=-Math.PI/2;holder.add(body);g.add(holder);
    const flat=new THREE.ShapeGeometry(shape,4),off=(width-.12)/2+.065;
    const left=new THREE.Mesh(flat,new THREE.MeshLambertMaterial({map:sidePicture(false)}));left.position.z=off;holder.add(left);
    const right=new THREE.Mesh(flat,new THREE.MeshLambertMaterial({map:sidePicture(true),side:THREE.BackSide}));right.position.z=-off;holder.add(right);
    // Windscreen, lights, bumpers, wheels.
    const glass=new THREE.MeshLambertMaterial({color:0x2a3a44});
    const dark=new THREE.MeshLambertMaterial({color:0x1e2124});
    const chrome=new THREE.MeshLambertMaterial({color:0xb9bec2});
    const head=new THREE.MeshBasicMaterial({color:0xfff6d8});
    const front=pts.reduce((m,p)=>Math.max(m,p[0]),-9);
    const add=(geom,mat,x,y,z,rx=0)=>{const m=new THREE.Mesh(geom,mat);m.position.set(x,y,z);m.rotation.x=rx;g.add(m);return m;};
    if(K.cab==='van')add(new THREE.PlaneGeometry(width-.3,.95),glass,0,1.78,1.9,-.86);
    if(K.cab==='car')add(new THREE.PlaneGeometry(width-.3,.62),glass,0,1.28,.76,-1.0);
    if(K.cab==='truck')add(new THREE.PlaneGeometry(width-.3,1.0),glass,0,2.05,3.23,-.12);
    for(const s of [-1,1]){
        add(new THREE.BoxGeometry(.34,.16,.05),head,s*(width/2-.32),K.cab==='car'?.72:.95,front+.04);
        add(new THREE.BoxGeometry(.26,.16,.05),new THREE.MeshBasicMaterial({color:0xb01818}),s*(width/2-.25),K.cab==='car'?.75:1.0,x0-.04);
    }
    add(new THREE.BoxGeometry(width+.04,.22,.18),dark,0,.46,front+.02);add(new THREE.BoxGeometry(width+.04,.22,.18),dark,0,.46,x0-.02);
    const wheelGeo=new THREE.CylinderGeometry(K.cab==='truck'?.5:.38,K.cab==='truck'?.5:.38,.3,18);wheelGeo.rotateZ(Math.PI/2);
    const hubGeo=new THREE.CylinderGeometry(.2,.2,.32,12);hubGeo.rotateZ(Math.PI/2);
    const wheels=[];
    const axles=K.cab==='truck'?[2.1,-1.6,-2.6]:K.cab==='van'?[1.6,-1.7]:[1.4,-1.45];
    for(const z of axles)for(const s of [-1,1]){
        const w=add(wheelGeo,dark,s*(width/2-.12),K.cab==='truck'?.5:.38,z);w.add(new THREE.Mesh(hubGeo,chrome));wheels.push(w);
    }
    // The light bar on the roof: two lamps that blink in turn.
    const roof=pts.reduce((m,p)=>Math.max(m,p[1]),0);
    const barZ=K.cab==='truck'?2.2:K.cab==='van'?1.0:-.3;
    add(new THREE.BoxGeometry(1.1,.1,.32),dark,0,roof+.05,barZ);
    const lamps=K.light.map((col,i)=>add(new THREE.BoxGeometry(.48,.16,.28),new THREE.MeshBasicMaterial({color:col}),(i?.27:-.27),roof+.16,barZ));
    if(K.cab==='truck'){
        // A folded ladder on the roof.
        const rail=new THREE.MeshLambertMaterial({color:0xc8ccd0});
        for(const s of [-1,1])add(new THREE.BoxGeometry(.06,.08,5.2),rail,s*.45,2.6,-.9);
        for(let k=0;k<12;k++)add(new THREE.BoxGeometry(.9,.04,.04),rail,0,2.6,-3.3+k*.43);
    }
    g.userData.size={len,width};
    return {group:g,wheels,lamps,colors:K.light};
}

// ---------- the road network: every road sample is a node ----------
function serviceRoadGraph(){
    if(typeof cityPlan==='undefined')return null;
    const nodes=[],links=[],cell=new Map(),C=4;
    const put=(x,z,y)=>{const i=nodes.length;nodes.push({x,z,y});links.push([]);const k=Math.floor(x/C)+','+Math.floor(z/C);(cell.get(k)||cell.set(k,[]).get(k)).push(i);return i;};
    const join=(a,b)=>{const d=Math.hypot(nodes[a].x-nodes[b].x,nodes[a].z-nodes[b].z);links[a].push([b,d]);links[b].push([a,d]);};
    const lines=[...cityPlan.roads.map(r=>r.samples),...(cityPlan.live?.roads||[]).filter(r=>r.kind!=='path').map(r=>r.samples)];

    for(const s of lines){
        let prev=-1;
        for(const p of s){const i=put(p.x,p.z,p.bridge?p.y:null);if(prev>=0)join(prev,i);prev=i;}

    }
    // Roads that meet or cross: link samples closer than 3 m (different roads only matter, extra links are harmless).
    for(const [k,list] of cell){
        const [cx,cz]=k.split(',').map(Number);
        for(const i of list)for(let dx=-1;dx<=1;dx++)for(let dz=-1;dz<=1;dz++){
            for(const j of cell.get((cx+dx)+','+(cz+dz))||[])if(j>i&&Math.hypot(nodes[i].x-nodes[j].x,nodes[i].z-nodes[j].z)<3)join(i,j);
        }
    }
    function nearest(x,z){
        let best=-1,bd=Infinity;
        for(let i=0;i<nodes.length;i++){const d=Math.hypot(nodes[i].x-x,nodes[i].z-z);if(d<bd){bd=d;best=i;}}
        return {i:best,d:bd};
    }
    function route(a,b,stop){
        const dist=new Float64Array(nodes.length).fill(Infinity),from=new Int32Array(nodes.length).fill(-1),done=new Uint8Array(nodes.length);
        dist[a]=0;const open=[a];
        while(open.length){
            let bi=0;for(let k=1;k<open.length;k++)if(dist[open[k]]<dist[open[bi]])bi=k;
            const i=open.splice(bi,1)[0];if(done[i])continue;done[i]=1;if(i===b&&(!stop||stop(nodes[i])))break;
            for(const [j,d] of links[i])if(dist[i]+d<dist[j]){dist[j]=dist[i]+d;from[j]=i;open.push(j);}
        }
        // На відокремленій дорозі обираємо найближчу до виклику точку своєї мережі.
        if(!Number.isFinite(dist[b])||stop&&!stop(nodes[b])){
            const target=nodes[b];let best=Infinity;b=-1;
            for(let i=0;i<nodes.length;i++)if(done[i]){
                const d=Math.hypot(nodes[i].x-target.x,nodes[i].z-target.z);
                if(d<best&&(!stop||stop(nodes[i]))){best=d;b=i;}
            }
            if(b<0)return null;
        }
        const out=[];for(let i=b;i>=0;i=from[i])out.push(nodes[i]);return out.reverse();
    }
    return {nodes,nearest,route};
}

function createServices(THREE,scene,{city,earth,ground,floor,wet,collision,message,react}){
    const listeners={arrive:{},call:{}};
    let graph=null,graphRev=-1;
    const roadGraph=()=>{const rev=cityPlan?.revision??0;if(!graph||graphRev!==rev){graph=serviceRoadGraph();graphRev=rev;}return graph;};
    const doorsOf=s=>(city.doors||[]).filter(d=>d.b.s===s);
    let trip=null;   // {kind,v,path,dist,at,phase:'go'|'stay'|'back',...}

    // Where the car starts: in front of its station; with no station in town, at the town's edge.
    function homeSpot(kind,p){
        const st=serviceKinds[kind].station,list=doorsOf(st);
        let d=list[0],bd=Infinity;
        for(const x of list){const dd=Math.hypot(x.x-p.x,x.z-p.z);if(dd<bd){bd=dd;d=x;}}
        if(d)return {x:d.x+d.ox*4.5,z:d.z+d.oz*4.5,door:d};
        const S=cityPlan.street;return {x:S.x1,z:S.z,door:null};
    }
    function plan(from,to,stop){
        const G=roadGraph();
        if(!G?.nodes.length)return null;
        const a=G.nearest(from.x,from.z),b=G.nearest(to.x,to.z);
        const clear=q=>q.y==null&&Math.hypot(q.x-to.x,q.z-to.z)>=stop;
        const road=G.route(a.i,b.i,clear);
        if(!road)return null;
        // Далі працівник іде пішки. Не змінюємо вузли спільного графа.
        // Для виклику посеред вулиці зупиняємося з боку під’їзду.
        const near=road.findIndex(q=>Math.hypot(q.x-to.x,q.z-to.z)<stop);
        if(near>0&&clear(road[near-1]))road.length=near;
        let s=0;
        return road.map((p,i)=>{
            if(i)s+=Math.hypot(p.x-road[i-1].x,p.z-road[i-1].z);
            return {...p,s};
        });
    }
    function heightAt(q){
        if(q.y!=null)return q.y;
        const lift=typeof cityPlan!=='undefined'&&cityPlan.lift?cityPlan.lift(q.x,q.z):0;
        return ground(q.x,q.z)+lift;
    }
    function sample(path,s){
        let lo=0,hi=path.length-1;
        while(hi-lo>1){const m=(lo+hi)>>1;if(path[m].s<=s)lo=m;else hi=m;}
        const a=path[lo],b=path[hi],t=b.s>a.s?Math.min(1,Math.max(0,(s-a.s)/(b.s-a.s))):0;
        return {x:a.x+(b.x-a.x)*t,z:a.z+(b.z-a.z)*t,y:heightAt(a)+(heightAt(b)-heightAt(a))*t};
    }

    const crew=typeof createServiceCrew==='function'?createServiceCrew(THREE,scene,{
        heightAt:q=>floor?floor(q.x,q.z):heightAt(q),collision,wet
    }):null;
    function sendBack(T){
        if(trip!==T||T.leaving)return;
        crew?.leave();T.leaving=true;
    }
    function retire(T){
        scene.remove(T.v.group);
        // Колеса ділять матеріали, боковини — геометрію. Вони належать тільки цій машині.
        const resources=new Set();
        T.v.group.traverse(o=>{
            if(o.geometry)resources.add(o.geometry);
            if(o.material)resources.add(o.material);
            if(o.material?.map)resources.add(o.material.map);
        });
        resources.forEach(resource=>resource.dispose());
        trip=null;
    }
    function call(kind,p,onArrive,target){
        if(trip){message(serviceKinds[trip.kind].emoji+' Виклик уже прийнято. Зачекай трішки.');return false;}
        const dest=target||p,home=homeSpot(kind,dest);
        const path=plan(home,dest,kind==='fire'?6:5);
        if(!path){message('Підійди ближче до дороги й зателефонуй ще раз.');return false;}
        crew?.load(kind);
        const v=buildServiceVehicle(THREE,kind);scene.add(v.group);
        const total=path[path.length-1].s;
        // Arrive within ~6–25 seconds whatever the distance: children should not wait long.
        const speed=Math.max(11,total/22);
        trip={kind,v,path,s:0,speed,phase:'go',onArrive,t:0,home,hero:p,target:target||p};
        const K=serviceKinds[kind];
        message(K.emoji+' '+K.label+' ('+K.phone+') '+(kind==='fire'?'вже їдуть':'вже їде')+' до тебе!');
        place(0);siren.start(kind);
        return true;
    }
    function place(dt){
        const T=trip,P=T.path,total=P[P.length-1].s;
        const s=Math.max(0,Math.min(total,T.s));
        const a=sample(P,s),b=sample(P,Math.min(total,s+2.2)),c=sample(P,Math.max(0,s-2.2));
        const dir=T.phase==='back'?-1:1;
        const ahead=dir>0?b:c,behind=dir>0?c:b;
        const yaw=Math.atan2(ahead.x-behind.x,ahead.z-behind.z);
        const g=T.v.group;
        if(Math.hypot(ahead.x-behind.x,ahead.z-behind.z)>.05){
            let dy=yaw-g.rotation.y;dy=Math.atan2(Math.sin(dy),Math.cos(dy));
            if(T.phase!=='stay')g.rotation.y+=dt?dy*Math.min(1,dt*6):dy;
        }
        g.position.set(a.x,a.y+.02,a.z);
        g.rotation.x=-Math.atan2(ahead.y-behind.y,Math.hypot(ahead.x-behind.x,ahead.z-behind.z))*.8;
        for(const w of T.v.wheels)w.rotation.x+=(T.phase==='stay'?0:T.speed*dt/.45)*dir;
    }
    function update(dt){
        crew?.update(dt,trip?.hero);
        if(!trip)return;
        const T=trip;T.t+=dt;
        const blink=Math.floor(T.t*2)%2;
        T.v.lamps.forEach((l,i)=>{l.visible=T.phase==='stay'||i===blink;});
        const total=T.path[T.path.length-1].s;
        if(T.phase==='go'){
            // Slow down for the last metres.
            const left=total-T.s,v=Math.min(T.speed,Math.max(2.2,left*1.4));
            T.s+=v*dt;
            if(T.s>=total){
                T.s=total;T.phase='stay';T.t=0;place(dt);siren.stop();
                message(serviceKinds[T.kind].emoji+' '+serviceKinds[T.kind].label+' '+serviceKinds[T.kind].came+'!');
                T.fallback=!crew;
                if(crew){
                    T.loading=true;
                    const current=()=>trip===T&&!T.leaving;
                    crew.arrive(T.kind,T.v.group,T.target,current).then(c=>{
                        if(current()){T.loading=false;T.fallback=!c;}
                    }).catch(()=>{if(current())sendBack(T);});
                }
                return;
            }
        }else if(T.phase==='stay'){
            // Не замінюємо відкритий діалог і не лікуємо на відстані за таймером.
            if((crew?.blocked||T.loading&&T.t>30)&&!T.leaving){
                message('👣 Вийди на вільне місце та зателефонуй ще раз.');
                sendBack(T);
            }
            if(!T.helped&&!T.leaving&&!dlg.open&&(T.fallback||crew?.ready)){
                T.helped=true;T.t=0;
                const done=()=>sendBack(T);
                if(T.onArrive)T.onArrive(done);else done();
            }
            if(T.helped&&!dlg.open&&T.t>8)sendBack(T);
            if(T.leaving&&(crew?.away??true)){T.phase='back';T.t=0;T.s=total;}
        }else if(T.phase==='back'){
            T.s-=Math.min(T.speed,2+T.t*4)*dt;
            if(T.s<=0){retire(T);return;}
        }
        place(dt);
    }

    // A soft two-tone siren from WebAudio (no files): quiet, and only while driving.
    const siren=(()=>{
        let timer,timeout;
        function stop(){clearInterval(timer);clearTimeout(timeout);}
        function start(kind){
            stop();
            const bus=globalThis.GameAudio;
            if(!bus?.wake())return;
            const [lo,hi]=kind==='police'?[620,820]:kind==='fire'?[435,585]:[560,760];
            const interval=kind==='police'?.58:.72;
            let up=true;
            const step=()=>{
                bus.burst(up?lo:hi,up?hi:lo,interval*1.25,.027,{type:'triangle',attack:interval*.29});
                up=!up;
            };
            step();timer=setInterval(step,interval*1000);timeout=setTimeout(stop,9000);
        }
        return {start,stop};
    })();

    // ---------- the phone: «Екстрені служби» ----------
    const css=document.createElement('style');css.textContent=`
#sos-phone{display:grid;gap:8px;margin:0 18px 12px}
#sos-phone h3{margin:2px 0 0;font:800 15px var(--ui-font,system-ui)}
#sos-phone .sos-row{display:grid;grid-template-columns:repeat(3,1fr);gap:8px}
#sos-phone button{display:grid;justify-items:center;gap:2px;border:1px solid var(--ui-line,#e2dccb);border-radius:14px;padding:9px 4px;min-height:64px;background:var(--ui-paper-2,#f3efe2);color:var(--ui-ink,#22362b);font:800 14px var(--ui-font,system-ui)}
#sos-phone button b{font-size:22px;line-height:1}#sos-phone button small{font:600 12px var(--ui-font,system-ui);color:var(--ui-muted,#5d6f62)}
#sos-phone p{margin:0;font:600 13px var(--ui-font,system-ui);color:var(--ui-muted,#5d6f62)}
.svc-dlg{border:0;border-radius:18px;padding:18px;width:min(400px,92vw);background:var(--ui-paper,#fffbf2);color:var(--ui-ink,#22362b);font-family:var(--ui-font,system-ui);box-shadow:0 10px 40px #0004}
.svc-dlg::backdrop{background:#0003}
.svc-dlg h2{margin:0 0 8px;font-size:20px}.svc-dlg p{margin:0 0 12px;font-size:15px;line-height:1.4}
.svc-dlg .svc-acts{display:grid;gap:8px}
.svc-dlg button{border:0;border-radius:999px;padding:11px 18px;min-height:46px;background:var(--ui-paper-2,#f3efe2);color:var(--ui-ink,#22362b);font:800 15px var(--ui-font,system-ui)}
.svc-picture{display:inline-grid;place-items:center;font-size:42px;line-height:1.2;vertical-align:middle}
.svc-picture img{width:58px;height:58px;object-fit:contain}
.svc-dlg .svc-acts.svc-tiles:has(.svc-picture){grid-template-columns:repeat(3,minmax(0,1fr));gap:6px}
.svc-dlg .svc-tiles button:has(.svc-picture){min-height:116px;padding:8px 4px;font-size:14px;overflow-wrap:anywhere;border-radius:16px}
.svc-dlg .svc-acts.svc-tiles:has(button:nth-child(4)){grid-template-columns:repeat(2,minmax(0,1fr))}
.svc-dlg button.go{background:var(--ui-primary,#2f7a52);color:#fff}
.svc-dlg .svc-tip{background:#fff4d6;border-radius:12px;padding:9px 11px;font-size:14px}
.svc-bar{height:10px;border-radius:99px;background:#e6e1d2;overflow:hidden;margin:4px 0 12px}.svc-bar i{display:block;height:100%;width:0;background:var(--ui-primary,#2f7a52);transition:width .2s linear}`;
    document.head.append(css);
    const sos=document.createElement('section');sos.id='sos-phone';
    sos.innerHTML=`<h3>Екстрені служби</h3><div class="sos-row">${Object.entries(serviceKinds).map(([k,K])=>`<button type="button" data-k="${k}"><b>${K.emoji}</b>${K.label}<small>${K.phone}</small></button>`).join('')}</div><p>Потрібна допомога? Вибери машину й зачекай у безпечному місці.</p>`;
    const phone=document.getElementById('sale-phone');
    if(phone){const h=phone.querySelector('header');h?h.after(sos):phone.prepend(sos);const t=phone.querySelector('#phone-title');if(t)t.textContent='Телефон';}
    sos.onclick=e=>{
        const k=e.target.closest('[data-k]')?.dataset.k;if(!k)return;
        phone?.close?.();
        const fn=listeners.call[k];
        if(fn)fn();else message(serviceKinds[k].emoji+' Скоро здесь можно будет вызвать: '+serviceKinds[k].label+'.');
    };

    // A small reusable window for the services' stories.
    const dlg=document.createElement('dialog');dlg.className='svc-dlg';document.body.append(dlg);
    dlg.addEventListener('cancel',e=>{e.preventDefault();});
    function show(title,text,actions=[],extra=''){
        dlg.innerHTML=`<h2>${title}</h2><p>${text}</p>${extra}<div class="svc-acts"></div>`;
        const box=dlg.querySelector('.svc-acts');
        if(actions.length>1&&actions.every(a=>a[3]))box.className+=' svc-tiles';
        for(const [label,fn,go,art] of actions){
            const b=document.createElement('button');b.type='button';
            if(art){
                const icon=document.createElement('span');icon.className='svc-picture';icon.setAttribute('aria-hidden','true');
                if(/^[a-z_]+$/.test(art)){
                    const img=document.createElement('img');img.src='../ui/toys/'+art+'.webp';img.alt='';icon.append(img);
                }else icon.textContent=art;
                b.append(icon);
            }
            b.append(label);if(go)b.className='go';b.onclick=()=>fn(b);box.append(b);
        }
        if(!dlg.open)dlg.showModal();
        return dlg;
    }
    function close(){if(dlg.open)dlg.close();}
    // A short progress bar ("врач слушает…"), then done().
    function progress(title,text,seconds,done){
        show(title,text,[],'<div class="svc-bar"><i></i></div>');
        const bar=dlg.querySelector('.svc-bar i'),t0=performance.now();
        const tick=()=>{
            if(!dlg.open||dlg.querySelector('.svc-bar i')!==bar)return;
            const k=Math.min(1,(performance.now()-t0)/(seconds*1000));
            bar.style.width=(k*100)+'%';
            if(k<1)requestAnimationFrame(tick);else done();
        };
        requestAnimationFrame(tick);
    }

    // A parked vehicle (for pictures and tests): returns the group, remove it with scene.remove.
    function park(kind,x,z,yaw=0){const v=buildServiceVehicle(THREE,kind);v.group.position.set(x,heightAt({x,z,y:null})+.02,z);v.group.rotation.y=yaw;scene.add(v.group);return v.group;}
    // Rows on the notice board in town: work at the hospital, the police and the fire station.
    let boardBox=null;
    function boardRow(emoji,title,sub,label,fn){
        const body=city.board?.querySelector('.cb-body');if(!body)return;
        if(!boardBox){boardBox=document.createElement('div');boardBox.className='cb-services';boardBox.innerHTML='<p style="margin:10px 0 4px;font-weight:800">Работа в городских службах:</p>';
            const odd=body.querySelector('#odd-job');odd?odd.after(boardBox):body.prepend(boardBox);}
        const row=document.createElement('div');row.className='cb-job';
        row.dataset.job={'👩‍⚕️':'ambulance','👮':'police','🧯':'fire'}[emoji]||'';
        row.innerHTML=`<b>${emoji}</b><span>${title}<small>${sub}</small></span>`;
        const b=document.createElement('button');b.type='button';b.textContent=label;
        b.style.cssText='margin-left:auto;border:0;border-radius:999px;padding:9px 14px;min-height:40px;background:#2f6f4f;color:#fff;font:700 14px system-ui';
        b.onclick=()=>{city.board.close();fn();};row.append(b);boardBox.append(row);
    }
    return {update,call,show,close,progress,park,boardRow,city,kinds:serviceKinds,
        onCall(kind,fn){listeners.call[kind]=fn;},
        // Every show() replaces the content. Callers can tell whether their
        // dialog still owns the service window, even on a same-frame arrival.
        get panel(){return dlg.open?dlg.firstElementChild:null;},
        crewHand:()=>crew?.hand()??null,
        get busy(){return !!trip;},get trip(){return trip;}};
}
