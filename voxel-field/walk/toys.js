'use strict';
// Игрушки с настоящей физикой (17.12.2026): у дома лежат мяч, два ящика, ведро и старая шина.
// Мяч пинается и отскакивает, ящики сдвигаются и падают со стопки, шина катится, всё это
// расталкивают трактор и погрузчик, вещи отскакивают от стен, заборов и деревьев.
// Физика — готовый движок cannon-es (MIT, vendor/cannon-es.min.js), тот же, что у обломков
// забора (debris.js). Он грузится, только когда житель подходит к игрушкам.
// Модели — Poly Haven (CC0): football (toys/ball.glb), wooden_crate_02, wooden_bucket_01, old_tyre.
//
// createToys(THREE,scene,{ground,collision,home})
//   ground(x,z) — высота земли; collision — collision.js (стены, деревья, заборы);
//   home() — {x,z} площадки своего дома (homestead.spawn).
//   update(dt,hero,machine,driving) — каждый кадр: hero — позиция жителя, machine — tractor.box.
function createToys(THREE,scene,{ground,collision,home}){
    const KEY='riverside.walk.toys.v1';
    const kinds={
        ball:  {url:'models/toys/ball.glb',node:'football_inflated',size:.22,mass:.43,bounce:.72,damp:.12},
        crate: {url:'market/crate.glb',size:.62,mass:7,bounce:.05,damp:.05},
        bucket:{url:'market/bucket.glb',size:.36,mass:1.5,bounce:.1,damp:.08},
        tyre:  {url:'litter/tyre.glb',size:.66,mass:9,bounce:.35,damp:.05}
    };
    // Раскладка относительно точки у дома: [вид, dx, dz, поднять на этаж (для стопки)].
    const layout=[['ball',0,0],['crate',1.4,.3],['crate',1.4,.3,1],['bucket',-1,.7],['tyre',.2,-1.3]];
    const mobile=globalThis.walkEconomy?.()||globalThis.navigator?.deviceMemory<=4||
        (globalThis.screen&&Math.min(screen.width,screen.height)<760);
    const step=mobile?1/45:1/60;

    let C=null,world=null,loading=null,failed=false,anchor=null,field=null;
    let items=[],hero=null,heroLast=null,machines=[],walls=[],wallKey='',wallTimer=0,saveTimer=0,kickWait=0;
    const models=new Map();
    let saved=null;
    try{saved=JSON.parse(localStorage.getItem(KEY)||'null');}catch{}

    function model(kind){
        if(models.has(kind))return models.get(kind);
        const k=kinds[kind];
        const p=new Promise(resolve=>{
            if(!THREE.GLTFLoader){resolve(null);return;}
            new THREE.GLTFLoader().load(k.url,g=>{
                let s=g.scene;
                if(k.node){const n=s.getObjectByName(k.node);if(n){n.parent.remove(n);n.position.set(0,0,0);s=new THREE.Group();s.add(n);}}
                s.updateMatrixWorld(true);
                let box=new THREE.Box3().setFromObject(s);
                const size=box.getSize(new THREE.Vector3());
                s.scale.setScalar(k.size/Math.max(size.x,size.y,size.z));
                s.updateMatrixWorld(true);
                box=new THREE.Box3().setFromObject(s);
                const center=box.getCenter(new THREE.Vector3());
                s.position.sub(center);   // центр модели = центр физического тела
                s.traverse(o=>{if(o.isMesh){o.castShadow=true;o.receiveShadow=true;}});
                resolve({scene:s,size:box.getSize(new THREE.Vector3())});
            },undefined,()=>resolve(null));
        });
        models.set(kind,p);return p;
    }

    function engine(){
        if(C||failed)return Promise.resolve(C);
        loading??=import('./vendor/cannon-es.min.js').then(m=>{
            C=m;
            world=new C.World({gravity:new C.Vec3(0,-9.82,0)});
            world.broadphase=new C.SAPBroadphase(world);
            world.allowSleep=true;
            world.solver.iterations=mobile?7:10;
            world.defaultContactMaterial.friction=.5;
            world.defaultContactMaterial.restitution=.1;
            // Житель — высокий «столбик», который движется сам (KINEMATIC): толкает, но его не толкают.
            const body=new C.Body({type:C.Body.KINEMATIC,mass:0});
            body.addShape(new C.Cylinder(.27,.27,1.5,8));
            body.position.set(0,-50,0);world.addBody(body);
            hero={body};
            // Трактор/погрузчик и прицеп — ящики (как в debris.js).
            for(let i=0;i<2;i++){
                const b=new C.Body({type:C.Body.KINEMATIC,mass:0});
                b.addShape(new C.Box(new C.Vec3(1,.6,2)));
                b.position.set(0,-50,0);world.addBody(b);
                machines.push({body:b,last:null});
            }
            return C;
        }).catch(e=>{failed=true;console.warn('toys: физика не загрузилась',e);return null;});
        return loading;
    }

    // Земля — кусок карты высот 24 × 24 м с шагом 0,5 м вокруг игрушек.
    function makeField(x,z){
        if(field)world.removeBody(field.body);
        const es=.5,N=49,L=es*(N-1),x0=x-L/2,z0=z-L/2,data=[];
        for(let i=0;i<N;i++){const row=[];for(let j=0;j<N;j++)row.push(ground(x0+i*es,z0+L-j*es));data.push(row);}
        const body=new C.Body({mass:0});
        body.addShape(new C.Heightfield(data,{elementSize:es}));
        body.quaternion.setFromEuler(-Math.PI/2,0,0);
        body.position.set(x0,0,z0+L);
        world.addBody(body);
        field={x,z,body,half:L/2};
        wallKey='';
    }

    // Стены, заборы, деревья, мебель — те же фигуры, что останавливают жителя (collision.js).
    function refreshWalls(){
        const h=field.half,shapes=collision.gather(field.x-h,field.z-h,field.x+h,field.z+h);
        const key=shapes.map(s=>s.r!==undefined?[s.x,s.z,s.r]:[s.x,s.z,s.hw,s.hd,s.rot||0]).map(a=>a.map(v=>v.toFixed(2)).join(',')).join(';');
        if(key===wallKey)return;
        wallKey=key;
        for(const w of walls)world.removeBody(w);
        walls=[];
        for(const s of shapes){
            const y=ground(s.x,s.z),b=new C.Body({mass:0});
            if(s.r!==undefined)b.addShape(new C.Cylinder(s.r,s.r,3,8));
            else{
                b.addShape(new C.Box(new C.Vec3(s.hw,1.5,s.hd)));
                b.quaternion.setFromAxisAngle(new C.Vec3(0,1,0),s.rot||0);
            }
            b.position.set(s.x,y+1.2,s.z);
            world.addBody(b);walls.push(b);
        }
        // Проснуться: вдруг поставили стену прямо на ящик.
        for(const t of items)t.body.wakeUp();
    }

    // Свободное ровное место у дома: обходим площадку по кругу.
    function findAnchor(){
        const h=home?.();if(!h)return null;
        for(const r of [8.5,10.5,7,12.5])for(let a=0;a<8;a++){
            const ang=a*Math.PI/4+.4,x=h.x+Math.cos(ang)*r,z=h.z+Math.sin(ang)*r;
            if(!collision.free(x,z,2.2))continue;
            const g=ground(x,z),slope=Math.max(...[[1.6,0],[-1.6,0],[0,1.6],[0,-1.6]].map(([dx,dz])=>Math.abs(ground(x+dx,z+dz)-g)));
            if(slope<.35)return {x,z,home:h};
        }
        return {x:h.x+8.5,z:h.z,home:h};
    }

    function shapeOf(kind,size){
        if(kind==='ball')return {shape:new C.Sphere(size.x/2),lift:size.y/2};
        if(kind==='crate')return {shape:new C.Box(new C.Vec3(size.x/2,size.y/2,size.z/2)),lift:size.y/2};
        if(kind==='bucket'){const r=Math.max(size.x,size.z)/2;return {shape:new C.Cylinder(r*.92,r,size.y,8),lift:size.y/2};}
        // Шина: ось — самая тонкая сторона модели. Ставим её «на ребро», чтобы катилась.
        const thin=size.y<=Math.min(size.x,size.z)?'y':size.x<=size.z?'x':'z';
        const r=thin==='y'?Math.max(size.x,size.z)/2:thin==='x'?Math.max(size.y,size.z)/2:Math.max(size.x,size.y)/2;
        const w=size[thin];
        const shape=new C.Cylinder(r,r,w,10),offset=new C.Quaternion();
        // Цилиндр cannon вдоль Y: повернуть его вдоль тонкой оси модели.
        if(thin==='x')offset.setFromEuler(0,0,Math.PI/2);
        else if(thin==='z')offset.setFromEuler(Math.PI/2,0,0);
        return {shape,offset,lift:r,stand:thin==='y'};
    }

    let building=null;
    async function build(){
        await engine();if(!C)return;
        const parts=await Promise.all(Object.keys(kinds).map(model));
        const got={};Object.keys(kinds).forEach((k,i)=>got[k]=parts[i]);
        anchor??=(saved?.anchor&&saved.home&&home&&Math.hypot(saved.home.x-home().x,saved.home.z-home().z)<1)?saved.anchor:findAnchor();
        if(!anchor)return;
        makeField(anchor.x,anchor.z);
        refreshWalls();
        const keep=saved?.anchor===anchor&&Array.isArray(saved.items)&&saved.items.length===layout.length?saved.items:null;
        layout.forEach(([kind,dx,dz,level],i)=>{
            const m=got[kind];if(!m)return;
            const k=kinds[kind],{shape,offset,lift,stand}=shapeOf(kind,m.size);
            const mat=new C.Material(kind);
            const body=new C.Body({mass:k.mass,material:mat,linearDamping:k.damp,angularDamping:kind==='ball'?.45:.2});
            body.addShape(shape,new C.Vec3(),offset);
            body.allowSleep=true;body.sleepSpeedLimit=kind==='ball'?.12:.25;body.sleepTimeLimit=.5;
            const s=keep?.[i];
            if(s&&s.every(Number.isFinite)){
                body.position.set(s[0],s[1],s[2]);body.quaternion.set(s[3],s[4],s[5],s[6]);
            }else{
                const x=anchor.x+dx,z=anchor.z+dz;
                body.position.set(x,ground(x,z)+lift+(level?m.size.y+.02:0)+.02,z);
                if(stand)body.quaternion.setFromEuler(Math.PI/2,0,0);   // шина лежала плашмя — ставим на ребро
                body.quaternion.mult(new C.Quaternion().setFromEuler(0,.3*i,0),body.quaternion);
            }
            const mesh=new THREE.Group();mesh.add(m.scene.clone());scene.add(mesh);
            const t={kind,body,mesh,home:[anchor.x+dx,anchor.z+dz],lift,level};
            world.addBody(body);items.push(t);
            place(t);
        });
        // Мяч прыгучий о землю и о стены, ящик — нет.
        for(const t of items){
            const k=kinds[t.kind];
            world.addContactMaterial(new C.ContactMaterial(t.body.material,world.defaultMaterial,{friction:t.kind==='ball'?.6:.55,restitution:k.bounce}));
        }
    }

    function place(t){
        const p=t.body.position,q=t.body.quaternion;
        t.mesh.position.set(p.x,p.y,p.z);t.mesh.quaternion.set(q.x,q.y,q.z,q.w);
    }

    function moveMachine(slot,m,dt){
        const {body,last}=slot;
        body.velocity.setZero();body.angularVelocity.setZero();
        if(!m){body.position.set(0,-50,0);slot.last=null;body.aabbNeedsUpdate=true;return;}
        const y=m.y+1.05;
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

    // Житель: двигаем «столбик» и пинаем мяч, если идём прямо на него.
    function moveHero(p,dt,off){
        const b=hero.body;b.velocity.setZero();b.angularVelocity.setZero();
        if(off||!p){b.position.set(0,-50,0);heroLast=null;b.aabbNeedsUpdate=true;return;}
        let vx=0,vz=0;
        if(heroLast&&dt>0&&Math.hypot(p.x-heroLast.x,p.z-heroLast.z)<dt*10){vx=(p.x-heroLast.x)/dt;vz=(p.z-heroLast.z)/dt;}
        b.velocity.set(vx,0,vz);
        b.position.set(p.x,p.y+.8,p.z);b.aabbNeedsUpdate=true;
        heroLast={x:p.x,z:p.z};
        kickWait-=dt;
        const speed=Math.hypot(vx,vz);
        if(kickWait>0||speed<.6)return;
        for(const t of items){
            if(t.kind!=='ball')continue;
            const bp=t.body.position,dx=bp.x-p.x,dz=bp.z-p.z,d=Math.hypot(dx,dz);
            // Мяч у ног и впереди по ходу — пинок: вперёд и чуть вверх, сильнее на бегу.
            if(d>.5||bp.y-p.y>.5||(dx*vx+dz*vz)/(d*speed||1)<.35)continue;
            const power=1.6+speed*1.15;
            t.body.wakeUp();
            t.body.velocity.set(vx/speed*power,1.2+speed*.35,vz/speed*power);
            t.body.angularVelocity.set(vz/speed*power/.11,0,-vx/speed*power/.11);
            kickWait=.35;
        }
    }

    function save(){
        if(!anchor||!items.length)return;
        try{localStorage.setItem(KEY,JSON.stringify({anchor,home:anchor.home,
            items:items.map(t=>{const p=t.body.position,q=t.body.quaternion;return [p.x,p.y,p.z,q.x,q.y,q.z,q.w].map(v=>+v.toFixed(4));})}));}catch{}
        saved=null;
    }

    function near(p,r){
        if(!anchor)return true;
        if(Math.hypot(p.x-anchor.x,p.z-anchor.z)<r)return true;
        for(const t of items)if(Math.hypot(p.x-t.body.position.x,p.z-t.body.position.z)<r)return true;
        return false;
    }

    let acc=0,awakeLast=false;
    function update(dt,p,machine,driving){
        if(failed)return;
        // Игрушки появляются, когда житель или трактор рядом с домом (30 м).
        if(!building){
            const h=home?.();
            if(!h||!p||Math.hypot(p.x-h.x,p.z-h.z)>30)return;
            building=build();return;
        }
        if(!items.length||!world)return;
        // Свой дом переехал (новый участок) — игрушки переезжают с ним.
        const h=home?.();
        if(h&&anchor.home&&Math.hypot(h.x-anchor.home.x,h.z-anchor.home.z)>1){
            anchor=findAnchor();makeField(anchor.x,anchor.z);refreshWalls();
            for(const t of items)reset(t);
        }
        const close=p&&near(p,24);
        for(const t of items)t.mesh.visible=!!close||!p||Math.hypot(p.x-t.body.position.x,p.z-t.body.position.z)<80;
        moveHero(p,dt,driving||!close);
        moveMachine(machines[0],machine&&near(machine,24)?machine:null,dt);
        moveMachine(machines[1],machine?.trailer&&near(machine.trailer,24)?machine.trailer:null,dt);
        // Стены заново собираем раз в 1,5 с, и только когда игрушки двигаются.
        wallTimer-=dt;
        const awake=items.some(t=>t.body.sleepState!==C.Body.SLEEPING);
        const touching=items.some(t=>[hero.body,machines[0].body,machines[1].body].some(b=>b.position.y>-40&&
            Math.hypot(b.position.x-t.body.position.x,b.position.z-t.body.position.z)<3.5));
        if(!awake&&!touching){
            if(awakeLast){awakeLast=false;save();}
            return;   // всё спит и никого рядом — физика не считается совсем
        }
        awakeLast=true;
        // Машина или трактор подъезжает — будим игрушки рядом (спящий мяч иначе «не замечает» толчка).
        for(const t of items)for(const m of [machines[0].body,machines[1].body])
            if(m.position.y>-40&&Math.hypot(m.position.x-t.body.position.x,m.position.z-t.body.position.z)<4)t.body.wakeUp();
        if(wallTimer<=0){wallTimer=1.5;refreshWalls();}
        // Игрушку унесло с куска земли — переносим кусок под неё.
        for(const t of items){
            const b=t.body.position;
            if(Math.abs(b.x-field.x)>field.half-3||Math.abs(b.z-field.z)>field.half-3){makeField(b.x,b.z);refreshWalls();break;}
        }
        world.step(step,Math.min(dt,.1),3);
        // Трава держит мяч: медленный мяч на земле останавливается, а не катится с холма вечно.
        for(const t of items){
            if(t.kind!=='ball'||t.body.sleepState===C.Body.SLEEPING)continue;
            const v=t.body.velocity,b=t.body.position;
            if(Math.hypot(v.x,v.z)<.6&&b.y-ground(b.x,b.z)<t.lift+.1){
                const k=Math.exp(-dt*2.5);v.x*=k;v.z*=k;t.body.angularVelocity.scale(k,t.body.angularVelocity);
            }
        }
        for(const t of items){
            const b=t.body.position,g=ground(b.x,b.z);
            // Провалилась под землю или укатилась далеко (в реку) — вернуть к дому.
            if(b.y<g-1||Math.hypot(b.x-anchor.x,b.z-anchor.z)>60)reset(t);
            place(t);
        }
    }

    function reset(t){
        const [x,z]=t.home,m=t.mesh.children[0];
        const size=new THREE.Box3().setFromObject(m).getSize(new THREE.Vector3());
        t.body.position.set(x,ground(x,z)+t.lift+(t.level?size.y+.02:0)+.3,z);
        t.body.velocity.setZero();t.body.angularVelocity.setZero();t.body.wakeUp();
        place(t);
    }

    return {update,get hero(){return hero;},get items(){return items;},get anchor(){return anchor;},get world(){return world;},
        // для проверки: пнуть мяч / собрать всё обратно
        kick(vx,vz,up=2){const b=items.find(t=>t.kind==='ball');if(b){b.body.wakeUp();b.body.velocity.set(vx,up,vz);}},
        tidy(){for(const t of items)reset(t);}};
}
