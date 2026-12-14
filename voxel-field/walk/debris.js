'use strict';
// Обломки (14.12.2026): техника въезжает в забор — пролёт разлетается на жерди и столбы,
// они падают, кувыркаются, бьются друг о друга и о трактор и ложатся на землю.
// Физика — готовый движок cannon-es (MIT, vendor/cannon-es.min.js), грузится только при первом
// ударе, поэтому на старт игры не влияет. Если движок не загрузился, burst() вернёт false,
// и забор падает по-старому (плашмя).
//
// splitParts(geometry) — делит геометрию пролёта на связные куски (каждая доска/столб отдельно).
// createDebris(THREE,scene,ground):
//   burst(pieces,onSettle) — pieces: [{part,geometry,material,half:[x,y,z],position,quaternion,velocity,spin}]
//       geometry уже отцентрована, half — половины размеров ящика для физики.
//       onSettle([[part,px,py,pz,qx,qy,qz,qw],…]) — куски улеглись; их рисует уже вызвавший.
//   update(dt,machine) — machine: {x,z,y,yaw,len,width} или null; трактор толкает обломки.

function splitParts(THREE,geometry){
    const g=geometry.index?geometry.toNonIndexed():geometry;
    const pos=g.attributes.position,n=pos.count;
    const par=Array.from({length:n},(_,i)=>i),find=i=>{while(par[i]!==i)i=par[i]=par[par[i]];return i;};
    const seen=new Map();
    for(let i=0;i<n;i++){
        const k=Math.round(pos.getX(i)*1e4)+','+Math.round(pos.getY(i)*1e4)+','+Math.round(pos.getZ(i)*1e4);
        if(seen.has(k))par[find(i)]=find(seen.get(k));else seen.set(k,i);
    }
    for(let t=0;t<n;t+=3){par[find(t+1)]=find(t);par[find(t+2)]=find(t);}
    const groups=new Map();
    for(let t=0;t<n;t+=3){const r=find(t);if(!groups.has(r))groups.set(r,[]);groups.get(r).push(t);}
    let list=[...groups.values()].map(tris=>{
        const box=new THREE.Box3(),v=new THREE.Vector3();
        for(const t of tris)for(let j=0;j<3;j++)box.expandByPoint(v.fromBufferAttribute(pos,t+j));
        return {tris,box};
    });
    // Крошечные кусочки (торцы, заглушки) прилипают к ближайшему большому куску.
    const big=list.filter(p=>p.tris.length>=6),small=list.filter(p=>p.tris.length<6);
    const c=new THREE.Vector3(),d=new THREE.Vector3();
    for(const s of small){
        s.box.getCenter(c);
        let best=big[0],bd=Infinity;
        for(const b of big){const dd=b.box.distanceToPoint(c);if(dd<bd){bd=dd;best=b;}}
        if(best){best.tris.push(...s.tris);best.box.union(s.box);}
    }
    list=big.length?big:list;
    return list.map(({tris,box})=>{
        const out=new THREE.BufferGeometry(),center=box.getCenter(new THREE.Vector3()),size=box.getSize(d).clone();
        for(const name of ['position','normal','uv']){
            const a=g.attributes[name];if(!a)continue;
            const arr=new Float32Array(tris.length*3*a.itemSize);let o=0;
            for(const t of tris)for(let j=0;j<3;j++)for(let q=0;q<a.itemSize;q++)arr[o++]=a.array[(t+j)*a.itemSize+q];
            out.setAttribute(name,new THREE.BufferAttribute(arr,a.itemSize));
        }
        out.translate(-center.x,-center.y,-center.z);out.computeBoundingSphere();
        return {geometry:out,center,half:[Math.max(.015,size.x/2),Math.max(.015,size.y/2),Math.max(.015,size.z/2)]};
    });
}

function createDebris(THREE,scene,ground){
    let C=null,world=null,loading=null,failed=false;
    const groups=[];   // {bodies:[{body,mesh,part}],fields:[], t, onSettle}
    let machine=null;
    function engine(){
        if(C||failed)return Promise.resolve(C);
        loading??=import('./vendor/cannon-es.min.js').then(m=>{
            C=m;
            world=new C.World({gravity:new C.Vec3(0,-9.82,0)});
            world.broadphase=new C.SAPBroadphase(world);
            world.allowSleep=true;
            world.defaultContactMaterial.friction=.55;
            world.defaultContactMaterial.restitution=.12;
            world.solver.iterations=8;
            // Трактор для обломков — тяжёлый ящик, который движется сам (KINEMATIC).
            machine=new C.Body({type:C.Body.KINEMATIC,mass:0});
            machine.addShape(new C.Box(new C.Vec3(1,.6,2)));
            machine.position.set(0,-50,0);world.addBody(machine);
            return C;
        }).catch(e=>{failed=true;console.warn('debris: физика не загрузилась',e);return null;});
        return loading;
    }
    // Земля под обломками — кусок карты высот 16 × 16 м с шагом 0,5 м.
    function heightfield(x,z){
        const es=.5,N=33,L=es*(N-1),x0=x-L/2,z0=z-L/2,data=[];
        for(let i=0;i<N;i++){const row=[];for(let j=0;j<N;j++)row.push(ground(x0+i*es,z0+L-j*es));data.push(row);}
        const body=new C.Body({mass:0});
        body.addShape(new C.Heightfield(data,{elementSize:es}));
        body.quaternion.setFromEuler(-Math.PI/2,0,0);
        body.position.set(x0,0,z0+L);
        world.addBody(body);return body;
    }
    function burst(pieces,onSettle){
        if(!pieces.length)return Promise.resolve(false);
        return engine().then(ok=>{
            if(!ok)return false;
            const cx=pieces.reduce((s,p)=>s+p.position.x,0)/pieces.length,cz=pieces.reduce((s,p)=>s+p.position.z,0)/pieces.length;
            const group={bodies:[],fields:[heightfield(cx,cz)],t:0,onSettle};
            for(const p of pieces){
                const [hx,hy,hz]=p.half;
                const body=new C.Body({mass:Math.max(2,hx*hy*hz*8*650),linearDamping:.05,angularDamping:.12,
                    sleepSpeedLimit:.15,sleepTimeLimit:.6});
                body.addShape(new C.Box(new C.Vec3(hx*.92,hy*.92,hz*.92)));
                body.position.set(p.position.x,p.position.y,p.position.z);
                body.quaternion.set(p.quaternion.x,p.quaternion.y,p.quaternion.z,p.quaternion.w);
                body.velocity.set(p.velocity.x,p.velocity.y,p.velocity.z);
                body.angularVelocity.set(p.spin.x,p.spin.y,p.spin.z);
                world.addBody(body);
                const mesh=new THREE.Mesh(p.geometry,p.material);
                mesh.castShadow=true;mesh.receiveShadow=true;scene.add(mesh);
                mesh.position.copy(p.position);mesh.quaternion.copy(p.quaternion);
                group.bodies.push({body,mesh,part:p.part});
            }
            groups.push(group);
            return true;
        });
    }
    let last=null;
    function update(dt,m){
        if(!world||!groups.length)return;
        // Трактор: ставим ящик туда, где машина, со скоростью, чтобы удар был честным.
        if(m){
            const y=m.y+1.05;   // низ ящика на 0,45 м: лежащие доски колёса переезжают, стоящие столбы — сносит
            if(last&&dt>0){
                machine.velocity.set((m.x-last.x)/dt,0,(m.z-last.z)/dt);
                machine.angularVelocity.set(0,((m.yaw-last.yaw+Math.PI*3)%(Math.PI*2)-Math.PI)/dt,0);
            }
            machine.shapes[0].halfExtents.set(m.width/2,.6,m.len/2);machine.shapes[0].updateConvexPolyhedronRepresentation();
            machine.position.set(m.x,y,m.z);machine.quaternion.setFromEuler(0,m.yaw,0);
            last={x:m.x,z:m.z,yaw:m.yaw};
        }else{machine.position.set(0,-50,0);machine.velocity.setZero();last=null;}
        world.step(1/60,Math.min(dt,.1),4);
        for(let i=groups.length-1;i>=0;i--){
            const g=groups[i];g.t+=dt;
            let calm=true;
            for(const b of g.bodies){
                b.mesh.position.copy(b.body.position);b.mesh.quaternion.copy(b.body.quaternion);
                if(b.body.sleepState!==C.Body.SLEEPING)calm=false;
                // Улетело под землю (на всякий случай) — вернуть на поверхность.
                const gy=ground(b.body.position.x,b.body.position.z);
                if(b.body.position.y<gy-.5){b.body.position.y=gy+.2;b.body.velocity.setZero();}
            }
            if(calm&&g.t>.8||g.t>7){
                const out=g.bodies.map(b=>{const p=b.body.position,q=b.body.quaternion;
                    return [b.part,...[p.x,p.y,p.z].map(v=>+v.toFixed(3)),...[q.x,q.y,q.z,q.w].map(v=>+v.toFixed(4))];});
                for(const b of g.bodies){world.removeBody(b.body);scene.remove(b.mesh);}
                for(const f of g.fields)world.removeBody(f);
                groups.splice(i,1);
                g.onSettle?.(out);
            }
        }
    }
    return {burst,update,get busy(){return groups.length>0;},preload:engine};
}
