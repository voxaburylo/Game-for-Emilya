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
        for(const name of ['position','normal','uv','color']){
            const a=g.attributes[name];if(!a)continue;
            const arr=new Float32Array(tris.length*3*a.itemSize);let o=0;
            for(const t of tris)for(let j=0;j<3;j++)for(let q=0;q<a.itemSize;q++)arr[o++]=a.array[(t+j)*a.itemSize+q];
            out.setAttribute(name,new THREE.BufferAttribute(arr,a.itemSize));
        }
        out.translate(-center.x,-center.y,-center.z);out.computeBoundingSphere();
        return {geometry:out,center,half:[Math.max(.015,size.x/2),Math.max(.015,size.y/2),Math.max(.015,size.z/2)]};
    });
}

// The existing whole parts keep their indices in saved wrecks. Append
// two reusable halves only for the straight planks of the wooden fence.
function fenceFracture(THREE,parts){
    const rail=parts.find(p=>p.half[0]>.45&&p.half[1]<.08);
    const whole=parts.length;
    if(!rail)return {parts,whole};
    const [x,y,z]=rail.half;
    const halves=[-1,1].map(side=>{
        const geometry=new THREE.BoxGeometry(x,y*2,z*2,1,6,1);
        const {position,uv}=geometry.attributes;
        for(let i=0;i<position.count;i++){
            const a=position.getX(i),b=position.getY(i),c=position.getZ(i);
            if(a*side<0){
                const tooth=Math.round(3+3*b/y);
                position.setX(i,a+(tooth%2?.041:-.038)+.26*c-.003*side);
            }
            uv.setXY(i,position.getX(i)+side*x/2+x,b+y);
        }
        // Дерево забора красится цветом вершин: без него обломки были бы чёрными.
        if(rail.geometry?.attributes.color)geometry.setAttribute('color',new THREE.BufferAttribute(new Float32Array(position.count*3).fill(.95),3));
        geometry.computeVertexNormals();geometry.computeBoundingSphere();
        return {geometry,half:[x*.48,y,z],offset:side*x/2};
    });
    return {parts:parts.concat(halves),whole};
}

function fenceFragments(shape,speed){
    const {parts,whole}=shape,fragments=[];
    for(let i=0;i<whole;i++){
        const p=parts[i],middle=Math.abs(p.center.y-.62)<.1;
        if(whole===parts.length||p.half[0]<.45||speed<(middle?3.25:4.8)){
            fragments.push({part:i,center:p.center});continue;
        }
        for(let j=whole;j<parts.length;j++){
            const center=p.center.clone();center.x+=parts[j].offset;
            fragments.push({part:j,center});
        }
    }
    return fragments;
}

function createDebris(THREE,scene,ground,afterStep){
    let C=null,world=null,loading=null,failed=false;
    const groups=[],fields=new Set();
    const mobile=globalThis.walkEconomy?.()||globalThis.navigator?.deviceMemory<=4||
        (globalThis.screen&&Math.min(screen.width,screen.height)<760);
    const limit=mobile?40:48;
    let bodies=0;
    const colliders=[];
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
            for(let i=0;i<2;i++){
                const body=new C.Body({type:C.Body.KINEMATIC,mass:0});
                body.addShape(new C.Box(new C.Vec3(1,.6,2)));
                body.position.set(0,-50,0);world.addBody(body);
                colliders.push({body,last:null});
            }
            return C;
        }).catch(e=>{failed=true;console.warn('debris: физика не загрузилась',e);return null;});
        return loading;
    }
    // Земля под обломками — кусок карты высот 16 × 16 м с шагом 0,5 м.
    function heightfield(x,z,surface){
        const es=.5,N=33,L=es*(N-1),x0=x-L/2,z0=z-L/2,data=[];
        for(let i=0;i<N;i++){const row=[];for(let j=0;j<N;j++)row.push(surface(x0+i*es,z0+L-j*es));data.push(row);}
        const body=new C.Body({mass:0});
        body.addShape(new C.Heightfield(data,{elementSize:es}));
        body.quaternion.setFromEuler(-Math.PI/2,0,0);
        body.position.set(x0,0,z0+L);
        world.addBody(body);return body;
    }
    // Neighbouring panels split in the same impact. A shared field avoids
    // resolving the same ground contact once per broken panel in Cannon.
    function support(x,z,surface){
        for(const f of fields){
            if(f.surface===surface&&Math.max(Math.abs(x-f.x),Math.abs(z-f.z))<=5){
                f.refs++;return f;
            }
        }
        const f={x,z,surface,body:heightfield(x,z,surface),refs:1};
        fields.add(f);return f;
    }
    // Bonded blocks break into coarse pieces. Share shapes and materials
    // across impacts, with at most 36 short-lived rigid bodies per breach.
    const masonryShapes=new Map();
    function fragment(width,height,scale,variant){
        const key=[width,height,scale,variant].join('/');
        if(masonryShapes.has(key))return masonryShapes.get(key);
        const geo=new THREE.BoxGeometry(width-.012,height-.014,wallWidth);
        const {position,normal,uv}=geo.attributes;
        // Fracture planes share vertices at each corner. Keep the texture
        // scale of the original wall on the long faces and the broken edges.
        for(let i=0;i<position.count;i++){
            const x=position.getX(i),y=position.getY(i),z=position.getZ(i);
            const seed=variant*11+Math.sign(x)*2+Math.sign(y)*5+Math.sign(z)*3;
            position.setXYZ(i,x+.033*Math.sin(seed),y+.023*Math.cos(seed*2),z*.92);
            const u=Math.abs(normal.getX(i))>.5?z:x;
            const v=Math.abs(normal.getY(i))>.5?z:y;
            uv.setXY(i,u*scale+variant*.27,v*scale+.19);
        }
        // Wall materials are lit through vertex colours; without them a piece would be black.
        geo.setAttribute('color',new THREE.Float32BufferAttribute(new Float32Array(position.count*3).fill(1),3));
        geo.computeVertexNormals();masonryShapes.set(key,geo);return geo;
    }
    function masonry(walls,dx,dz,speed,earth,materialOf){
        const pieces=[];
        for(const w of walls){
            const along=w.axis==='x',base=wallBounds(w);
            const rows=w.material==='stone'?4:6,h=wallHeight/rows;
            const material=materialOf(w.material),scale=foundationMaterials[w.material].scale;
            for(let row=0;row<rows;row++)for(let side=0;side<2;side++){
                const width=(row+side)%2?.42:.58;
                const offset=(side?1:-1)*(1-width)/2;
                const y=(row+.5)*h,kick=Math.min(5,speed)*(.25+.5*Math.exp(-Math.abs(y-.85)));
                const jitter=()=>Math.random()-.5;
                pieces.push({part:pieces.length,geometry:fragment(width,h,scale,(row+side*2)%3),material,
                    half:[width*.48,h*.48,wallWidth*.5],
                    position:new THREE.Vector3(base.x+(along?offset:0),w.deck+y,base.z+(along?0:offset)),
                    quaternion:new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,1,0),along?0:Math.PI/2),
                    velocity:{x:dx*kick+jitter(),y:.35+Math.random()*.9,z:dz*kick+jitter()},
                    spin:{x:dz*kick+jitter(),y:jitter()*5,z:-dx*kick+jitter()}});
            }
        }
        const repaired=()=>walls.some(w=>earth.walls.has(wallKey(w.x,w.z,w.axis)));
        const surface=(x,z)=>earth.foundationAt(x,z)?.deck??ground(x,z);
        return burst(pieces,null,{repaired,surface});
    }
    // Bodies still collide independently. Identical flying pieces share a
    // draw even when they came from different spans of the fence.
    const batches=new Set(),pose=new THREE.Object3D();
    function batch(piece){
        for(const m of batches)if(m.geometry===piece.geometry&&m.material===piece.material)return m;
        const mesh=new THREE.InstancedMesh(piece.geometry,piece.material,limit);
        mesh.name='impact-fragments';mesh.count=0;mesh.frustumCulled=false;
        mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        mesh.castShadow=!mobile;mesh.receiveShadow=true;
        batches.add(mesh);scene.add(mesh);
        return mesh;
    }
    function place(mesh,body,size){
        pose.position.copy(body.position);pose.quaternion.copy(body.quaternion);
        pose.scale.setScalar(size);pose.updateMatrix();
        mesh.setMatrixAt(mesh.count++,pose.matrix);
    }
    function burst(pieces,onSettle,{repaired,cancelled,surface=ground}={}){
        if(!pieces.length)return Promise.resolve(false);
        function launch(ok){
            if(!ok||repaired?.()||cancelled?.()||bodies+pieces.length>limit)return false;
            const cx=pieces.reduce((s,p)=>s+p.position.x,0)/pieces.length,cz=pieces.reduce((s,p)=>s+p.position.z,0)/pieces.length;
            const group={bodies:[],field:support(cx,cz,surface),t:0,onSettle,repaired,cancelled};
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
                const mesh=batch(p);
                place(mesh,body,1);mesh.instanceMatrix.needsUpdate=true;
                group.bodies.push({body,mesh,part:p.part});
            }
            bodies+=pieces.length;groups.push(group);
            return true;
        }
        // When driving, Cannon has normally been preloaded. Don't wait for
        // the next paint to replace the removed fence with its flying pieces.
        return C?Promise.resolve(launch(C)):engine().then(launch);
    }
    function moveCollider(slot,m,dt){
        const {body,last}=slot;
        body.velocity.setZero();body.angularVelocity.setZero();
        if(!m){body.position.set(0,-50,0);slot.last=null;body.aabbNeedsUpdate=true;return;}
        const y=m.y+1.05;
        // Never impart the velocity of a teleport or a vehicle switch.
        if(last&&dt>0&&Math.hypot(m.x-last.x,y-last.y,m.z-last.z)<dt*14){
            body.velocity.set((m.x-last.x)/dt,(y-last.y)/dt,(m.z-last.z)/dt);
            const turn=m.yaw-last.yaw;
            body.angularVelocity.set(0,Math.atan2(Math.sin(turn),Math.cos(turn))/dt,0);
        }
        const box=body.shapes[0];
        if(box.halfExtents.x!==m.width/2||box.halfExtents.z!==m.len/2){
            box.halfExtents.set(m.width/2,.6,m.len/2);
            box.updateConvexPolyhedronRepresentation();box.updateBoundingSphereRadius();
            body.updateBoundingRadius();
        }
        body.position.set(m.x,y,m.z);
        body.quaternion.setFromEuler(m.pitch||0,m.yaw,m.roll||0,'YXZ');
        body.aabbNeedsUpdate=true;
        slot.last={x:m.x,y,z:m.z,yaw:m.yaw};
    }
    function update(dt,m){
        if(!world||!groups.length)return;
        moveCollider(colliders[0],m,dt);
        moveCollider(colliders[1],m?.trailer,dt);
        world.step(1/60,Math.min(dt,.1),6);
        for(const mesh of batches)mesh.count=0;
        for(let i=groups.length-1;i>=0;i--){
            const g=groups[i];g.t+=dt;
            let calm=true;
            for(const b of g.bodies){
                if(b.body.sleepState===C.Body.SLEEPING)continue;
                calm=false;
                // Улетело под землю (на всякий случай) — вернуть на поверхность.
                const gy=g.field.surface(b.body.position.x,b.body.position.z);
                if(b.body.position.y<gy-.5){b.body.position.y=gy+.2;b.body.velocity.setZero();}
            }
            const cancelled=g.cancelled?.();
            if(cancelled||(g.repaired ? g.t>=5||g.repaired() : calm&&g.t>.8||g.t>7)){
                const out=g.onSettle&&!cancelled&&g.bodies.map(b=>{const p=b.body.position,q=b.body.quaternion;
                    return [b.part,...[p.x,p.y,p.z].map(v=>+v.toFixed(3)),...[q.x,q.y,q.z,q.w].map(v=>+v.toFixed(4))];});
                for(const b of g.bodies)world.removeBody(b.body);
                bodies-=g.bodies.length;
                if(--g.field.refs===0){world.removeBody(g.field.body);fields.delete(g.field);}
                groups.splice(i,1);
                if(out)g.onSettle(out);
                if(!groups.length)for(const slot of colliders)slot.last=null;
            }else{
                const size=g.repaired&&g.t>4?5-g.t:1;
                for(const b of g.bodies)place(b.mesh,b.body,size);
            }
        }
        for(const mesh of batches){
            if(mesh.count)mesh.instanceMatrix.needsUpdate=true;
            else{scene.remove(mesh);mesh.dispose();batches.delete(mesh);}
        }
        afterStep?.();
    }
    return {burst,masonry,update,get busy(){return groups.length>0;},preload:engine};
}
