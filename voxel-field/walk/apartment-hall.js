'use strict';

// Комнаты многоэтажек: лестничная площадка и квартира. Обе стоят на высоте своего
// этажа внутри настоящего дома, поэтому из окна девятого этажа виден город сверху.
// Планы (стены, окна, место вещей) — чистые числа, их проверяет tests/apartments.test.js.
const FLOOR_H=3.36;

function apartmentBase(P,o,w,d){
    const X=w/2,Z=d/2,obstacles=[],walls=[],things=[];
    const point=(x,z)=>{const [u,v]=P.rot(x,z,o.r);return {x:o.x+u,z:o.z+v};};
    const local=(x,z)=>P.rot(x-o.x,z-o.z,-o.r);
    // Все препятствия помнят и своё место в комнате: по нему расставляется мебель.
    function solid(x,z,w,d,r=0){
        const rec={...point(x,z),hw:w/2,hd:d/2,rot:o.r+r,local:{x,z,hw:w/2,hd:d/2,r}};
        obstacles.push(rec);return rec;
    }
    // holes: [{u,w,y0,y1,kind}] — окна и двери в метрах от середины стены (u — вдоль стены).
    function wall(x,z,length,r,{partition=false,holes=[],tile=false}={}){
        walls.push({x,z,length,r,partition,holes,tile});
        const c=Math.cos(r),s=Math.sin(r);let from=-length/2;
        for(const h of holes.filter(h=>h.kind==='door').sort((p,q)=>p.u-q.u).concat({u:length/2,w:0})){
            const to=h.u-h.w/2,L=to-from;
            if(L>.02){const m=(from+to)/2;solid(x+c*m,z-s*m,L,partition?.12:.16,r);}
            from=h.u+h.w/2;
        }
    }
    function put(id,x,z,w,h,d,r=0){things.push({id,x,z,w,h,d,r,obstacle:solid(x,z,w,d,r)});}
    return {o,w,d,X,Z,point,local,solid,wall,put,obstacles,walls,things};
}
const flatWindow=(u,w=1.5,y0=.85,y1=2.3)=>({u,w,y0,y1,kind:'window'});
const flatGap=(u,w=1.1,h=2.12)=>({u,w,y0:0,y1:h,kind:'door'});

// Квартира: ванная справа у входа, кухня в правом дальнем углу. Остальное — свободный пол.
function flatPlan(P,o,kind){
    const K=Apartments.kinds[kind],p=apartmentBase(P,o,K.w,K.d),{X,Z,wall,put}=p,R=Math.PI/2;
    const wide=kind==='loft';
    const windows=(L,every)=>{const n=Math.max(1,Math.floor(L/every));return Array.from({length:n},(_,i)=>flatWindow((i+.5)*L/n-L/2,wide?Math.min(2.5,L/n-.5):1.6,wide?.35:.85,wide?2.5:2.3));};
    const bathW=kind==='studio'?2.2:2.7,bathD=kind==='studio'?2.3:2.8,bx=X-bathW,bz=Z-bathD;
    // У кухни (правый дальний угол) окна не нужны: там шкафчики.
    wall(0,-Z+.08,K.w,0,{holes:windows(K.w-3.4,2.9).map(h=>({...h,u:h.u-1.7}))});
    wall(-X+.08,0,K.d,R,{holes:windows(K.d,3.4)});
    wall(X-.08,0,K.d,-R,{holes:K.d>8?[flatWindow(.2,1.5,wide?.35:.85,wide?2.5:2.3)]:[]});
    wall(0,Z-.08,K.w,Math.PI,{holes:[flatGap(0,1.1)]});
    // Ванная комната в плитке.
    wall(X-bathW/2,bz,bathW,0,{partition:true,tile:true});
    wall(bx,(bz+Z)/2,bathD,R,{partition:true,tile:true,holes:[flatGap(-.05,.95)]});
    put('shower_cabin',X-.72,bz+.64,1,2.14,1);
    put('bath_toilet',bx+.55,Z-.6,.5,.84,.66,Math.PI);
    put('bath_basin',X-.66,Z-.5,.72,.94,.54,Math.PI);
    const kx=X-.56;
    put('fridge_retro',kx,-Z+.6,.67,1.79,.76);
    put('kitchen_sink',kx-1.1,-Z+.54,1.48,.92,.64);
    put('electric_stove',kx-2.18,-Z+.54,.65,.92,.63);
    let start;
    if(kind==='studio'){
        start=[['GothicBed_01',-X+1.25,-Z+1.42,0],['round_wooden_table_01',-X+1.5,Z-1.4,0],['dining_chair_02',-X+2.6,Z-1.4,-R]];
    }else if(kind==='family'){
        // Две спальни слева, у каждой своя дверь.
        wall(-2.7,0,K.d,R,{partition:true,holes:[flatGap(-1.1),flatGap(1.5)]});
        wall((-X-2.7)/2,.1,X-2.7,0,{partition:true});
        start=[['GothicBed_01',-X+1.4,-Z+1.42,0],['old_bed_frame',-X+1.4,Z-1.5,Math.PI],['round_wooden_table_01',1.2,-1.6,0],
            ['dining_chair_02',.1,-1.6,R],['dining_chair_02',2.3,-1.6,-R]];
    }else{
        const bx0=kind==='loft'?-3.1:-X+4;
        wall(bx0,-Z+(kind==='loft'?2.5:2),kind==='loft'?5:4,R,{partition:true,holes:[flatGap(kind==='loft'?-1.6:-1.2)]});
        start=[['GothicBed_01',-X+1.4,-Z+1.42,0],['round_wooden_table_01',1,-1,0],['dining_chair_02',-.1,-1,R]];
        if(kind==='loft')start.push(['Sofa_01',-X+2.2,Z-.85,Math.PI],['coffee_table_round_01',-X+2.2,Z-2.4,0]);
    }
    // Вешалка и коврик у двери не мешают: проход 1.2 м от двери всегда свободен.
    const keep=[{x:0,z:Z-.8,hw:.6,hd:.8}];
    return {...p,kind,bx,bz,start,keep,H:2.84,spawn:p.point(0,Z-1.6),yaw:o.r+Math.PI};
}

// Площадка: лифт посередине задней стены, двери по бокам от него — всё видно и на узком телефоне.
function hallPlan(P,o,block,floor){
    const w=5.3,d=5.4,p=apartmentBase(P,o,w,d),{X,Z,wall,solid}=p,R=Math.PI/2,top=block.floors.length;
    wall(0,-Z+.08,w,0);
    wall(-X+.08,0,d,R);
    wall(X-.08,0,d,-R);
    wall(0,Z-.08,w,Math.PI,{holes:floor===1?[flatGap(0,1.5,2.3)]:[flatWindow(-.7,1.8,.9,2.3)]});
    const f=block.floors[floor-1],doors=[];
    for(const side of ['left','right']){
        const s=side==='left'?-1:1,v=f[side];
        doors.push({side,x:s*1.68,z:-Z+.17,r:0,
            flat:typeof v==='number'?null:Object.values(Apartments.flats).find(q=>q.block===block.id&&q.floor===floor&&q.side===side).key,
            who:typeof v==='number'?v:null});
    }
    const lift={x:0,z:-Z+.17,r:0};
    // Марш лестницы вдоль передней стены справа: по нему видно, что дом высокий.
    const stair={x:X-1,z:Z-.8,w:1.7,d:1.15,up:floor<top};
    solid(stair.x,stair.z,stair.w,stair.d);
    const boxes=floor===1?{x:-X+.24,z:-.75}:null;
    const plant={x:-X+.5,z:Z-.5};
    solid(plant.x,plant.z,.5,.5);
    return {...p,hall:true,block,floor,doors,lift,stair,boxes,plant,H:2.84,
        spawn:floor===1?p.point(0,Z-1.8):p.point(0,.4),yaw:o.r+Math.PI,
        beside:door=>p.point(door.x,door.z+1)};
}

// ---------- мебель в квартире: можно ли сюда поставить ----------
const FlatPlace=(()=>{
    const corners=b=>{const c=Math.cos(b.r||0),s=Math.sin(b.r||0);return [[-1,-1],[1,-1],[1,1],[-1,1]].map(([i,j])=>{const u=i*b.hw,v=j*b.hd;return [b.x+u*c+v*s,b.z-u*s+v*c];});};
    // Два повёрнутых прямоугольника (правило разделяющей оси).
    function hit(a,b,gap=.02){
        const A=corners(a),B=corners(b);
        for(const r of [a.r||0,b.r||0])for(const t of [r,r+Math.PI/2]){
            const cx=Math.cos(t),cz=-Math.sin(t),pa=A.map(p=>p[0]*cx+p[1]*cz),pb=B.map(p=>p[0]*cx+p[1]*cz);
            if(Math.max(...pa)-gap<=Math.min(...pb)||Math.max(...pb)-gap<=Math.min(...pa))return false;
        }
        return true;
    }
    const box=(size,x,z,r)=>({x,z,r,hw:size.x/2,hd:size.z/2});
    function inside(plan,b){
        const X=plan.X-.15,Z=plan.Z-.15;
        return corners(b).every(([x,z])=>Math.abs(x)<=X&&Math.abs(z)<=Z);
    }
    // others: [{box}] уже стоящие на полу вещи.
    function free(plan,others,b){
        return inside(plan,b)&&!plan.obstacles.some(o=>o.local&&!o.movable&&hit(b,o.local))&&!plan.keep.some(k=>hit(b,k))&&!others.some(o=>hit(b,o));
    }
    // Ближняя стена: шкафы и кровати становятся к ней спиной, картины на неё вешаются.
    function nearWall(plan,x,z){
        let best=null;
        for(const w of plan.walls){
            const c=Math.cos(w.r),s=Math.sin(w.r),dx=x-w.x,dz=z-w.z,u=dx*c-dz*s,n=dx*s+dz*c;
            if(Math.abs(u)>w.length/2-.1)continue;
            if(!best||Math.abs(n)<Math.abs(best.n))best={wall:w,u,n,r:w.r+(n<0?Math.PI:0)};
        }
        return best;
    }
    function hang(plan,size,x,z){
        const w=nearWall(plan,x,z);if(!w)return null;
        const half=size.x/2,L=w.wall.length/2-.12-half;
        if(L<0)return null;
        const u=Math.max(-L,Math.min(L,w.u));
        // Не на окно и не в проход двери.
        if(w.wall.holes.some(h=>Math.abs(u-h.u)<half+h.w/2+.06))return null;
        const off=(w.n<0?-1:1)*(size.z/2+(w.wall.partition?.065:.01)),c=Math.cos(w.wall.r),s=Math.sin(w.wall.r);
        return {x:w.wall.x+c*u+s*off,z:w.wall.z-s*u+c*off,r:w.r};
    }
    function back(plan,size,x,z){
        const w=nearWall(plan,x,z);
        if(!w||Math.abs(w.n)>size.z/2+.75)return null;
        const off=(w.n<0?-1:1)*(size.z/2+.12),c=Math.cos(w.wall.r),s=Math.sin(w.wall.r);
        return {x:w.wall.x+c*w.u+s*off,z:w.wall.z-s*w.u+c*off,r:w.r};
    }
    // Свободное место рядом с точкой: сначала тут, потом шире по кругу.
    function find(plan,others,size,near,wall){
        for(let q=0;q<8;q+=.25){
            const n=q?Math.ceil(q*8):1;
            for(let i=0;i<n;i++){
                const a=i/n*Math.PI*2,x=near.x+Math.sin(a)*q,z=near.z+Math.cos(a)*q;
                const list=[];
                if(wall){const b=back(plan,size,x,z);if(b)list.push(b);}
                else list.push({x,z,r:0},{x,z,r:Math.PI/2});
                for(const s of list)if(free(plan,others,box(size,s.x,s.z,s.r)))return s;
            }
        }
        // У стены места нет — хотя бы посреди комнаты.
        return wall?find(plan,others,size,near,false):null;
    }
    return {hit,box,free,nearWall,hang,back,find,inside};
})();

// Самая высокая земля под домом: углы, края и середина.
function apartmentGround(o,{w,d},ground){
    const s=Math.sin(o.r),c=Math.cos(o.r);let top=-Infinity;
    for(let i=-4;i<=4;i++)for(let j=-4;j<=4;j++){const u=i*w/8,v=j*d/8;top=Math.max(top,ground(o.x+u*c+v*s,o.z-u*s+v*c));}
    return top;
}

// ---------- картинка комнаты ----------
function createApartmentRooms(T,{homes,plan:P,ground,furniture}){
    const {details}=homes;
    // Дом может стоять у подножия горы: пол выше самой высокой земли под ним, иначе сквозь паркет видна трава.
    const baseY=o=>apartmentGround(o,P.dims(o),ground)+.145;
    const floorY=(o,floor)=>baseY(o)+(floor-1)*FLOOR_H;
    // Стена с настоящими окнами: сквозь стекло виден город.
    function wallMesh(room,wall,mat,H,parent,size){
        const pos=[],uv=[],L=wall.length;
        const quad=(a,b,y0,y1)=>{if(b-a<.005||y1-y0<.005)return;
            pos.push(a,y0,0,b,y0,0,b,y1,0,a,y0,0,b,y1,0,a,y1,0);uv.push(a/size,y0/size,b/size,y0/size,b/size,y1/size,a/size,y0/size,b/size,y1/size,a/size,y1/size);};
        let at=-L/2;
        for(const h of [...wall.holes].sort((p,q)=>p.u-q.u)){
            const a=h.u-h.w/2,b=h.u+h.w/2;quad(at,a,0,H);quad(a,b,0,h.y0);quad(a,b,h.y1,H);at=b;
        }
        quad(at,L/2,0,H);
        const g=room.own(new T.BufferGeometry());
        g.setAttribute('position',new T.Float32BufferAttribute(pos,3));g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
        g.computeVertexNormals();
        const m=new T.Mesh(g,mat);m.receiveShadow=true;parent.add(m);return m;
    }
    function shell(room,{paper,floor,tile,trim=0xf4efe4}){
        const {plan,group}=room,{w,d,H}=plan;
        room.walls=[];
        room.floorMesh=new T.Mesh(room.own(new T.PlaneGeometry(w,d)),floor);
        room.floorMesh.rotation.x=-Math.PI/2;room.floorMesh.receiveShadow=true;group.add(room.floorMesh);
        for(const wall of plan.walls){
            const g=new T.Group();g.position.set(wall.x,0,wall.z);g.rotation.y=wall.r;group.add(g);
            const high=wall.partition?2.4:H;
            const m=wallMesh(room,wall,wall.tile?tile:paper,high,g,1);
            if(!wall.tile)room.walls.push(m);
            const b=details.batch(),L=wall.length;
            // Плинтус и верх стены с перерывом у дверей.
            let at=-L/2;
            for(const h of wall.holes.filter(h=>h.kind==='door').sort((p,q)=>p.u-q.u).concat({u:L/2,w:0})){
                const to=h.u-h.w/2;if(to-at>.03)b.box(trim,(at+to)/2,.055,0,to-at,.11,.05);at=h.u+h.w/2;
            }
            b.box(trim,0,high-.02,0,L,.05,wall.partition?.12:.18);
            for(const h of wall.holes){
                const mid=(h.y0+h.y1)/2,hh=h.y1-h.y0,t=.07,D=.16;
                for(const s of [-1,1])b.box(0xf6f6f2,h.u+s*(h.w/2-t/2),mid,0,t,hh,D);
                b.box(0xf6f6f2,h.u,h.y1-t/2,0,h.w,t,D);
                if(h.kind!=='window')continue;
                b.box(0xf6f6f2,h.u,h.y0+t/2,0,h.w,t,D);
                b.box(0xffffff,h.u,h.y0-.02,.12,h.w+.2,.04,.3);
                for(let i=1,n=h.w>2?3:2;i<n;i++)b.box(0xf6f6f2,h.u-h.w/2+h.w*i/n,mid,0,.06,hh,.09);
                // Батарея под окном.
                if(h.y0>.7)for(let i=-4;i<=4;i++)b.box(0xece9e0,h.u+i*.085,.4,.09,.065,.52,.08);
                const glass=new T.Mesh(room.own(new T.PlaneGeometry(h.w-.1,hh-.1)),room.glass);
                glass.position.set(h.u,mid,0);g.add(glass);
            }
            const trimMesh=b.finish(g);if(trimMesh)room.own(trimMesh.geometry);
            room.parts.push({wall,g});
        }
    }
    // Дом под комнатой: ниже этажа он стоит как стоял, верх «снят», как в кукольном домике.
    function stump(room,wall){
        const {o}=room,h=room.y-ground(o.x,o.z)-.12;
        if(h<.3)return;
        const c=document.createElement('canvas');c.width=c.height=256;const g=c.getContext('2d');
        const [base,line]={brick:['#c9c0ab','#a99f89'],panel:['#d8c9a0','#8d8570'],tower:['#d9dad6','#b0633f']}[wall]||['#ccc','#999'];
        g.fillStyle=base;g.fillRect(0,0,256,256);g.fillStyle=line;g.fillRect(0,250,256,6);
        if(wall==='brick'){g.globalAlpha=.4;for(let y=0;y<256;y+=9)g.fillRect(0,y,256,1);g.globalAlpha=1;}
        if(wall==='tower')g.fillRect(0,0,34,256);
        g.fillStyle='#f3f3ee';g.fillRect(70,62,116,130);
        const sky=g.createLinearGradient(0,70,0,184);sky.addColorStop(0,'#5d7888');sky.addColorStop(1,'#2f3f49');g.fillStyle=sky;g.fillRect(78,70,46,114);g.fillRect(132,70,46,114);
        const map=room.own(new T.CanvasTexture(c));map.colorSpace=T.SRGBColorSpace;map.wrapS=map.wrapT=T.RepeatWrapping;map.anisotropy=4;
        const geo=room.own(new T.BoxGeometry(o.w,h,o.d)),uv=geo.attributes.uv,n=geo.attributes.normal;
        for(let i=0;i<uv.count;i++){const W=Math.abs(n.getX(i))>.5?o.d:o.w;uv.setXY(i,uv.getX(i)*Math.round(W/2.6),uv.getY(i)*h/FLOOR_H);}
        const side=room.own(new T.MeshLambertMaterial({map})),slab=room.own(new T.MeshLambertMaterial({color:0x9b968b}));
        const m=new T.Mesh(geo,[side,side,slab,slab,side,side]);
        m.position.y=-.12-h/2;m.castShadow=m.receiveShadow=true;room.group.add(m);
    }
    function begin(key,o,plan,floor){
        homes.close();
        const owned=[],group=new T.Group();
        const room={key,o,plan,group,items:[],parts:[],owned,y:floorY(o,floor),floor,own(a){owned.push(a);return a;}};
        group.name='apartment-'+key;group.position.set(o.x,room.y,o.z);group.rotation.y=o.r;
        room.glass=room.own(new T.MeshPhongMaterial({color:0xcfe4ee,transparent:true,opacity:.16,shininess:90,depthWrite:false,side:T.DoubleSide}));
        return room;
    }
    const lam=(room,opts)=>room.own(new T.MeshLambertMaterial({side:T.DoubleSide,...opts}));
    function finishMap(id,kind){
        const list=kind==='floor'?decorFloors:decorWalls;
        return list[id]?[decorTexture(T,id,kind),list[id].size]:null;
    }
    // Размер рисунка в метрах задаём масштабом общей картинки в uv, а не repeat: картинка общая с домом.
    function scaleUv(room,mesh,size,planar){
        const g=mesh.geometry,uv=g.attributes.uv,p=g.attributes.position;
        for(let i=0;i<uv.count;i++)uv.setXY(i,p.getX(i)/size,p.getY(i)/size);
        uv.needsUpdate=true;
    }
    function decorate(room,paper,floor){
        const [paperId,tint]=(paper||'wp-stripes--f3ead6').split('--'),W=finishMap(paperId,'wall')||finishMap('white_stucco','wall');
        const F=finishMap(floor||'laminate_floor','floor')||finishMap('laminate_floor','floor');
        room.paperMat.map=W[0];room.paperMat.color.set(tint?'#'+tint:'#ffffff').multiply(decorLight(T,paperId));room.paperMat.needsUpdate=true;
        room.floorMat.map=F[0];room.floorMat.needsUpdate=true;
        for(const m of room.walls)scaleUv(room,m,W[1]);
        scaleUv(room,room.floorMesh,F[1]);
    }
    async function model(room,id,w,h,d){
        const obj=await furniture.preview(id),s=obj.userData.size;
        if(w)obj.scale.set(w/s.x,h/s.y,d/s.z);
        return obj;
    }
    function openFlat(key,o,{paper,floor,mine}){
        const F=Apartments.flats[key],plan=flatPlan(P,o,F.kind),room=begin(key,o,plan,F.floor),{group}=room;
        room.flat=true;room.mine=mine;
        room.paperMat=lam(room);room.floorMat=lam(room);
        const tile=lam(room,{map:decorTexture(T,'floor_tiles_04','wall')});
        shell(room,{paper:room.paperMat,floor:room.floorMat,tile});
        const {X,Z,bx,bz}=plan;
        const bath=new T.Mesh(room.own(new T.PlaneGeometry(X-bx,Z-bz)),lam(room,{map:decorTexture(T,'floor_tiles_06','floor')}));
        bath.rotation.x=-Math.PI/2;bath.position.set((X+bx)/2,.012,(Z+bz)/2);bath.receiveShadow=true;group.add(bath);
        decorate(room,paper,floor);
        const b=details.batch(),front=0xe9e2d2;
        for(let i=0;i<4;i++){
            const x=X-1.18-i*.54;
            b.box(front,x,1.99,-Z+.36,.52,.77,.42);b.box(0xf8f5ec,x,1.99,-Z+.58,.45,.69,.025);b.box(0x6c6257,x+.17,1.74,-Z+.6,.03,.13,.03);
        }
        b.box(0xdfe7e4,X-1.98,1.27,-Z+.17,2.2,.62,.02);
        b.box(0x6d5b47,0,.014,Z-.45,.8,.02,.5);
        const m=b.finish(group);if(m)room.own(m.geometry);
        stump(room,Apartments.block(F.block).wall);
        homes.adopt(room);
        const present=()=>homes.active===room&&room.mine();
        room.ready=Promise.all(plan.things.map(async t=>{
            const obj=await model(room,t.id,t.w,t.h,t.d).catch(()=>null);
            if(!obj||homes.active!==room)return;
            obj.position.set(t.x,0,t.z);obj.rotation.y=t.r;group.add(obj);
            room.items.push({id:t.id,obj,obstacle:t.obstacle,local:t,fixed:true,...plan.point(t.x,t.z),y:room.y,rot:o.r+t.r,size:{x:t.w,y:t.h,z:t.d},present});
        }));
        return {...plan.spawn,yaw:plan.yaw,room};
    }
    // Железная дверь с глазком и ковриком. Свой Group, чтобы открывалась.
    function door(room,x,z,r,color){
        const g=new T.Group();g.position.set(x,0,z);g.rotation.y=r;room.group.add(g);
        const f=details.batch();
        for(const s of [-1,1])f.box(0x3f3833,s*.53,1.07,.02,.09,2.16,.12);
        f.box(0xe2c493,0,1.05,-.05,1,2.1,.03);f.box(0x3f3833,0,2.12,.02,1.15,.09,.12);f.box(0x7a5a3d,0,.012,.55,.86,.018,.5);
        f.box(0xf2efe6,.53,1.42,.09,.07,.12,.04);f.box(0xb33d30,.53,1.42,.115,.035,.035,.02);
        const fm=f.finish(g);if(fm)room.own(fm.geometry);
        const hinge=new T.Group();hinge.position.set(-.49,0,0);g.add(hinge);
        const l=details.batch();
        l.box(color,.49,1.03,.02,.98,2.06,.06);
        for(const y of [.55,1.5])l.box(new T.Color(color).multiplyScalar(1.22).getHex(),.49,y,.055,.74,y<1?.72:.8,.012);
        l.box(0xc7a35a,.86,1.02,.09,.13,.035,.05);l.can(0x1d1d1d,.49,1.55,.066,.022,.012,.022,0,Math.PI/2);
        const lm=l.finish(hinge);
        if(lm)room.own(lm.geometry);
        return {g,hinge,open:0,want:0};
    }
    function hallMaterial(room,block){
        // Низ стен крашеный, верх белёный — как в каждом подъезде.
        const c=document.createElement('canvas');c.width=64;c.height=256;const g=c.getContext('2d');
        const paint={brick:'#7fa58c',panel:'#7f9fb8',tower:'#cdb58d'}[block.wall];
        g.fillStyle='#efebe0';g.fillRect(0,0,64,256);g.fillStyle=paint;g.fillRect(0,122,64,134);g.fillStyle='#5b5146';g.fillRect(0,119,64,3);
        for(let i=0;i<260;i++){g.fillStyle=i%2?'#00000009':'#ffffff10';g.fillRect(Math.random()*64,Math.random()*256,2+Math.random()*5,1+Math.random()*3);}
        const map=room.own(new T.CanvasTexture(c));map.colorSpace=T.SRGBColorSpace;map.wrapS=T.RepeatWrapping;
        return lam(room,{map});
    }
    function openHall(o,block,floor){
        const plan=hallPlan(P,o,block,floor),key='hall:'+block.id,room=begin(key,o,plan,floor),{group}=room,{X,Z}=plan;
        room.hall=true;
        const paint=hallMaterial(room,block);
        const tiles=lam(room,{map:decorTexture(T,block.wall==='tower'?'terrazzo_tiles':'floor_tiles_06','floor')});
        shell(room,{paper:paint,floor:tiles,tile:paint,trim:0x6f655a});
        for(const m of room.walls){const uv=m.geometry.attributes.uv,p=m.geometry.attributes.position;for(let i=0;i<uv.count;i++)uv.setXY(i,p.getX(i),p.getY(i)/plan.H);uv.needsUpdate=true;}
        scaleUv(room,room.floorMesh,3);
        const colors=[0x4b3428,0x2f4038,0x5a4a3a,0x3d3f45,0x54302a];
        room.doors=plan.doors.map((d,i)=>({...d,...door(room,d.x,d.z,d.r,colors[(floor*2+i)%colors.length])}));
        const b=details.batch();
        // Лифт: блестящие створки, рама, кнопка и окошко с номером этажа.
        const L=plan.lift;
        b.box(0x8f9698,0,1.12,L.z-.02,1.3,2.24,.06);b.box(0x3b4043,0,1.06,L.z+.02,1.04,2.1,.03);
        for(const s of [-1,1])b.box(0xc3c9cb,s*.255,1.06,L.z+.045,.495,2.06,.03);
        b.box(0x222628,0,2.38,L.z+.03,.5,.24,.05);
        b.box(0x6d7477,.86,1.15,L.z+.02,.16,.3,.04);b.can(0xf2a83b,.86,1.18,L.z+.05,.035,.02,.035,0,Math.PI/2);
        // Лестница.
        const S=plan.stair;
        for(let i=0;i<8;i++){
            const h=(i+1)*(S.up?.17:.06);b.box(i%2?0xa7a297:0xb1aca1,S.x-S.w/2+(i+.5)*S.w/8,h/2,S.z,S.w/8,h,S.d);
            b.box(0x4a5a52,S.x-S.w/2+(i+.5)*S.w/8,h+.42,S.z-S.d/2+.05,.03,.84,.03);
        }
        b.box(0x7b3f2b,S.x,(S.up?.8:.27)+.84,S.z-S.d/2+.05,Math.hypot(S.w,S.up?1.2:.42),.05,.07,0,0,Math.atan2(S.up?1.2:.42,S.w));
        if(plan.boxes){
            // Почтовые ящики.
            for(let i=0;i<5;i++)for(let j=0;j<3;j++){
                const z=plan.boxes.z-.72+i*.36,y=1.02+j*.3,x=plan.boxes.x;
                b.box(j%2?0x4d7ea0:0x567f9a,x,y,z,.2,.28,.34);b.box(0x1f3440,x+.105,y+.07,z,.01,.025,.2);b.box(0xd8d8d0,x+.105,y-.05,z+.1,.02,.03,.03);
            }
        }
        // Цветок у окна.
        const p=plan.plant;b.can(0xa8593a,p.x,.2,p.z,.2,.4,.2);
        for(let i=0;i<9;i++){const a=i*2.4;b.bud(i%2?0x3a7a48:0x5f9a4c,p.x+Math.sin(a)*.15,.62+i*.05,p.z+Math.cos(a)*.15,.1,.34,.15,a,.5);}
        const m=b.finish(group);if(m)room.own(m.geometry);
        // Номер этажа: над лифтом и крупно на стене.
        const c=document.createElement('canvas');c.width=128;c.height=64;const q=c.getContext('2d');
        q.fillStyle='#14181a';q.fillRect(0,0,128,64);q.fillStyle='#ff8a3d';q.font='800 52px Arial,sans-serif';q.textAlign='center';q.textBaseline='middle';q.fillText(floor,64,35);
        const t=room.own(new T.CanvasTexture(c));t.colorSpace=T.SRGBColorSpace;
        const sign=new T.Mesh(room.own(new T.PlaneGeometry(.44,.2)),room.own(new T.MeshBasicMaterial({map:t})));sign.position.set(0,2.38,L.z+.062);group.add(sign);
        stump(room,block.wall);
        homes.adopt(room);
        return {...plan.spawn,yaw:plan.yaw,room};
    }
    return {openFlat,openHall,decorate,floorY};
}
