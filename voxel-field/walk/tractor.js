'use strict';
// Трактор и прицеп.
//
// У начала дороги из дома в город (у «Сосновый бор») стоит площадка «Сельхозтехника»:
// там продаются трактор и прицеп. Подойди — появится кнопка, в окне можно купить.
// Купленный трактор остаётся там, где ты его оставил (сохраняется в браузере).
//
// Езда: подойди к своему трактору → «Сесть в трактор». На телефоне и планшете вместо джойстика
// появляются большие кнопки: слева руль ◀ ▶, справа педали «Газ» и «Тормоз» (держишь «Тормоз»
// стоя — едешь назад). На компьютере — W/S и A/D (или стрелки). «Выйти» — житель спрыгивает рядом.
// Трактор не проезжает сквозь дома, деревья, заборы и мебель и не заезжает в реку.
//
// Прицеп: подъедь задом к прицепу (сцепка ближе 2,5 м) → «Прицепить». С прицепом:
//  - мусор у дороги, мимо которого проезжаешь (ближе 3 м), сам грузится в прицеп (до 20 штук);
//  - пешком можно высыпать в прицеп мешок с мусором;
//  - заехал на свалку за городом — прицеп разгружается, ₵ 4 за штуку (как за мешок).
//
// Погрузчик JCB с ковшом (₵ 650) и лопата на старый трактор (₵ 150) — сгребать и ровнять землю (blade.js):
// за рулём ▼ опускает ковш/лопату, ▲ поднимает (на компьютере F и R). Прицеп цепляется только к трактору.
//
// Модели — Sketchfab, CC BY 4.0 (авторы в models/CREDITS.md):
//  трактор David Brown 25D (Lassi Kaukonen, фотоскан), прицеп (Mehdi Shahsavan),
//  погрузчик JCB 3CX (Kyle Burton): разрезан на корпус, стрелу с ковшом и 4 колеса.
// Цены — первая прикидка, их легко поменять ниже.
const tractorRules=Object.freeze({
    tractorPrice:400,trailerPrice:120,jcbPrice:650,
    capacity:20,          // сколько штук мусора помещается в прицеп
    maxSpeed:6,           // м/с вперёд (≈ 22 км/ч)
    reverseSpeed:2.4,     // м/с назад
    // Площадка «Сельхозтехника»: у начала грунтовой дороги к «Сосновый бор».
    dealer:{x:-25,z:11,yaw:1.57}
});

// One simulation substep. Slip can slow a loaded climb, but a gentle
// throttle and reverse must still work on level, fully saturated ground.
function tractorDriveStep(car,dt,throttle,grade,hand,softness,load,drag){
    const v0=car.v,up=grade*(Math.sign(throttle)||Math.sign(v0));
    const hill=Math.max(.3,Math.min(1.15,1-up*1.3));
    const braking=hand||throttle*v0<0&&Math.abs(v0)>.05;
    const mud=Math.max(0,(softness-.25)/.75);
    const demand=.23+.22*load+.35*Math.max(0,up);
    car.slip=braking?0:Math.min(.48,demand*mud*Math.abs(throttle));
    const speed=throttle>0?tractorRules.maxSpeed:tractorRules.reverseSpeed;
    let want=hand?0:throttle*speed*hill*(1-.29*softness)*(1-.4*car.slip)*drag;
    car.steep=up>.9&&throttle?Math.min(1,car.steep+dt*2):Math.max(0,car.steep-dt*2);
    if(car.steep>.5)want=0;
    const accel=2.4*(1-.36*softness)*(1-.5*car.slip);
    const rate=braking?8*(1-.22*softness):want===0?1.8+.65*softness:Math.abs(want)>Math.abs(v0)?accel:2;
    const dv=want-v0;
    car.v=v0+Math.sign(dv)*Math.min(Math.abs(dv),rate*dt);
    if(!hand&&(Math.abs(car.v)>.3||throttle))car.v-=grade*9.8*.18*dt;
    if(!throttle&&Math.abs(car.v)<.12)car.v=0;
    car.accel=(car.v-v0)/Math.max(dt,1e-3);
}

// Seat displacement and chassis angles are measured in the vehicle frame.
// A filtered vertical speed distinguishes a bump from a steady uphill climb.
function driverResponse(){
    let previous=null,velocity=0,pitch=0,roll=0,compression=0;
    const limit=(v,m)=>Math.max(-m,Math.min(m,v));
    return (s,dt)=>{
        const last=previous||s;
        previous=s;
        const rate=1/Math.max(.001,dt),smooth=-Math.expm1(-dt*10);
        const vy=limit((s.roadY-last.roadY)*rate,2);
        velocity+=(vy-velocity)*(-Math.expm1(-dt*4));
        const kick=vy-velocity;
        const dp=limit((s.pitch-last.pitch)*rate,1.6),dr=limit((s.roll-last.roll)*rate,1.6);
        pitch+=(limit(.42*s.pitch+.085*dp+.013*s.accel-.065*kick,.22)-pitch)*smooth;
        roll+=(limit(.46*s.roll+.1*dr-.018*s.lateral,.23)-roll)*smooth;
        compression+=(limit(-.036*kick,.038)-compression)*smooth;
        return {pitch,roll,compression};
    };
}

function poseTractorDriver(person,s,motion,dt,gripRim){
    const {body,joints:j,grip}=person;
    const v=(...coords)=>new THREE.Vector3(...coords);
    body.position.set(s.x,s.y,s.z);
    body.rotation.set(-s.pitch,s.yaw+Math.PI,-s.roll,'YXZ');
    person.play('sit',24,dt,undefined,true);
    const scale=person.height/1.76;
    const local=(x,y,z)=>v(x,y,z).applyQuaternion(body.quaternion);
    const seat=(x,y,z)=>local(x,y,z).add(body.position);
    // Move the skeleton instead of the navigation point. Both thighs stay
    // centred on the seat in all three axes even across a tilted hillside.
    const mid=j.thighl.getWorldPosition(v()).lerp(j.thighr.getWorldPosition(v()),.5);
    const hip=j.hips.getWorldPosition(v()).sub(mid).add(seat(0,.133*scale+motion.compression,0));
    j.hips.position.copy(j.hips.parent.worldToLocal(hip));
    function lean(bone,pitch,roll){
        const q=bone.parent.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(body.quaternion);
        const delta=new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch,0,roll));
        bone.quaternion.premultiply(q.clone().multiply(delta).multiply(q.invert()));
    }
    lean(j.spine,motion.pitch-.135,motion.roll);
    lean(j.neck,.10+.27*s.pitch-.28*motion.pitch,.28*s.roll-.3*motion.roll);
    // Grip opposite points on the inclined steering rim. Elbows can flex
    // while the hands and the boots follow the machine, not the torso.
    for(const side of ['l','r']){
        const sign=side==='r'?1:-1;
        if(!gripRim){
            const a=.38+sign*s.steer*.68,r=s.loader ? .18 : .222;
            const h=Math.sin(a)*r,x=sign*Math.cos(a)*r;
            const goal=seat(x,(s.loader ? .30 : .335)+h*.45,-(s.loader ? .35 : .41)-h*.89);
            const axis=local(-sign*Math.sin(a),.45*Math.cos(a),-.89*Math.cos(a));
            grip?.[side].reach(goal,axis,local(0,-.45,-1),local(sign*.55,-1,.27));
            grip?.[side].close(1,true);
        }
        const foot=j['foot'+side],pedal=seat(sign*.205,-.315*scale,-.425*scale);
        fitLimb(j['thigh'+side],j['shin'+side],foot,pedal.sub(foot.getWorldPosition(v())),local(sign*.28,.5,-1));
    }
    gripRim?.();
}

// Wheel centres measured on the three GLBs, in game metres after centring.
// +Z points forward. Keep these points even before streaming finishes so the
// contact plane and the wheel tracks never jump when a model arrives.
const farmAxles={
    tractor:{rear:[.82,.78,-.915,.76],front:[.80,.523,1.465,.512]},
    jcb:{rear:[.756,.553,-.652,.554],front:[.801,.400,1.049,.403]},
    trailer:{rear:[.557,.254,-1.197,.247],front:[.557,.247,.232,.247]}
};

// In chassis coordinates, shared by the moving rim and the driver's fingers.
const farmRims={
    tractor:{x:-.065,y:1.69,z:-.28,r:.225,up:.418},
    jcb:{x:0,y:1.59,z:-.123,r:.16,up:.51}
};
const farmRimTurn=.8;

// The scan has lighting baked into the rubber. Break up the repeating
// tread with patches of dry soil that stay on the same lugs through a turn.
// The four index sets share one colour buffer per source primitive. No new
// draw calls or per-frame texture writes, including on low-end phones.
function dressTractorTyres(THREE,source,xyz,faces,wheels){
    const material=source.clone();
    material.vertexColors=true;
    // Re-light the rubber, retaining the scan's normal map and fine grain.
    // Otherwise the black patch photographed under each fender rotates
    // into daylight. The red hub keeps its original material response.
    material.onBeforeCompile=shader=>{
        shader.fragmentShader=shader.fragmentShader
            .replace('#include <color_fragment>',`
                vec3 rubber = vec3(0.023,0.025,0.028) + 0.045*vColor.g
                    + 0.65*diffuseColor.rgb + vec3(0.29,0.16,0.067)*vColor.b;
                diffuseColor.rgb = mix(diffuseColor.rgb, rubber, vColor.r);
            `)
            .replace('#include <emissivemap_fragment>',`
                #include <emissivemap_fragment>
                totalEmissiveRadiance *= 1.0 - 0.81*vColor.r;
            `);
    };
    const colors=new Uint8Array(xyz.length),seen=new Uint8Array(xyz.length/3);
    for(let i=0;i<wheels.length;i++){
        const w=wheels[i];
        for(const index of faces[i]){
            const j=3*index;
            if(seen[index])continue;
            seen[index]=1;
            const x=xyz[j]-w.x,y=xyz[j+1]-w.y,z=xyz[j+2]-w.z;
            const radius=Math.hypot(y,z)/w.r;
            const rubber=THREE.MathUtils.smoothstep(radius,.68,.84);
            // Keep the original red rim. Vary the shoulders and the middle
            // of the tread together, with a stagger between left and right.
            const angle=Math.atan2(z,y)+i*1.73;
            const band=angle-1.25*Math.abs(x);
            const patch=Math.max(0,Math.cos(3*band)+.48*Math.sin(5*band)-.32);
            const tread=THREE.MathUtils.smoothstep(radius,.89,.99);
            const ridge=w.front?.72:.62+.38*Math.cos(16*band);
            const high=tread*ridge;
            const mud=patch*(.23+.77*high)*(.84+.16*Math.cos(33*band));
            colors[j]=Math.round(255*rubber);
            colors[j+1]=Math.round(255*high);
            colors[j+2]=Math.min(255,Math.round(255*mud));
        }
    }
    return {material,color:new THREE.BufferAttribute(colors,3,true)};
}

// The David Brown is a single scanned shell with two material batches.
// Split the index buffers once, retaining original UVs, normals and the
// shared vertex buffers. Only the tyre/rim turns, not the axle or mudguard.
function rigFarmWheels(THREE,body,model,kind){
    const axles=farmAxles[kind],wheels=[];
    body.updateMatrixWorld(true);
    for(const front of [false,true])for(const sign of [-1,1]){
        const [half,y,z,r]=front?axles.front:axles.rear;
        const x=sign*half,o=new THREE.Group();
        o.name='hub'+(front?'F':'R')+(sign<0?'L':'R');
        o.position.set(x,y,z);o.rotation.order='YXZ';
        body.add(o);
        wheels.push({o,r,x,y,z,front});
    }
    // The scanned axle ends short of the steered rim on uneven ground.
    // Bridge each fixed axle to its sprung hub in one draw call.
    if(kind==='tractor'){
        const rods=new THREE.InstancedMesh(new THREE.CylinderGeometry(1,1,1,8),
            new THREE.MeshStandardMaterial({color:0x493a34,roughness:.78,metalness:.3}),4);
        rods.name='axleLinks';
        rods.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        rods.boundingSphere=new THREE.Sphere(new THREE.Vector3(),3);
        body.add(rods);
        const up=new THREE.Vector3(0,1,0),axis=new THREE.Vector3(),pose=new THREE.Object3D();
        body.userData.updateLinks=()=>{
            for(let i=0;i<wheels.length;i++){
                const w=wheels[i],radius=w.front?.063:.09;
                pose.position.set(w.x*.37,w.y,w.z);
                axis.subVectors(w.o.position,pose.position);
                pose.position.addScaledVector(axis,.5);
                pose.scale.set(radius,axis.length(),radius);
                pose.quaternion.setFromUnitVectors(up,axis.normalize());
                pose.updateMatrix();
                rods.setMatrixAt(i,pose.matrix);
            }
            rods.instanceMatrix.needsUpdate=true;
        };
        body.userData.updateLinks();
    }
    body.updateMatrixWorld(true);
    const loader=kind==='jcb',rim=farmRims[kind],steering=new THREE.Group();
    if(rim){
        steering.name='steeringWheel';
        steering.position.set(rim.x,rim.y,rim.z);
        const axis=new THREE.Vector3(0,-Math.sqrt(1-rim.up**2),rim.up);
        body.userData.turnRim=angle=>steering.quaternion.setFromAxisAngle(axis,angle*farmRimTurn);
        body.add(steering);
    }
    if(loader){
        // wheel* only contains the sidewalls and part of the tread.
        // The remaining lugs, hub and bolts are in body-mesh.
        for(const w of wheels){
            const part=model.getObjectByName(w.o.name.replace('hub','wheel'));
            if(part)w.o.attach(part);
        }
    }
    const inv=new THREE.Matrix4().copy(body.matrixWorld).invert();
    const v=new THREE.Vector3(),trailer=kind==='trailer';
    model.traverse(mesh=>{
        if(!mesh.isMesh||trailer&&mesh.parent.name!=='tire'||loader&&mesh.parent.name!=='body')return;
        const geo=mesh.geometry,index=geo.index,source=geo.attributes.position;
        const matrix=new THREE.Matrix4().multiplyMatrices(inv,mesh.matrixWorld);
        const xyz=new Float32Array(source.count*3);
        for(let i=0;i<source.count;i++)v.fromBufferAttribute(source,i).applyMatrix4(matrix).toArray(xyz,3*i);
        const faces=[[],[],[],[],[],[]],forward=rim&&Math.sqrt(1-rim.up**2);
        for(let i=0;i<index.count;i+=3){
            const a=index.getX(i),b=index.getX(i+1),c=index.getX(i+2);
            const x=(xyz[3*a]+xyz[3*b]+xyz[3*c])/3;
            const z=(xyz[3*a+2]+xyz[3*b+2]+xyz[3*c+2])/3;
            const y=(xyz[3*a+1]+xyz[3*b+1]+xyz[3*c+1])/3;
            const front=z>(trailer?-.48:loader?.23:.48);
            const id=(front?2:0)+(x>0?1:0),w=wheels[id];
            const half=loader?(front?.66:.57):(front?.635:.60);
            const radius=loader?w.r+.014:(front?.56:.805);
            if(trailer||Math.abs(x)>half&&(y-w.y)**2+(z-w.z)**2<radius*radius){
                faces[id].push(a,b,c);
                continue;
            }
            // A thin disc in the tilted steering plane excludes the column
            // and dash. Keep the original textured spokes and centre cap.
            if(Math.abs(x-rim.x)<rim.r+.05){
                const dy=y-rim.y,dz=z-rim.z;
                const depth=dy*forward-dz*rim.up;
                const d2=(x-rim.x)**2+(dy*rim.up+dz*forward)**2;
                if(depth>-(loader?.031:.04)&&depth<.04&&d2<(rim.r+.05)**2){
                    faces[4].push(a,b,c);
                    continue;
                }
            }
            faces[5].push(a,b,c);
        }
        const finish=kind==='tractor'?dressTractorTyres(THREE,mesh.material,xyz,faces,wheels):null;
        for(let i=0;i<5;i++){
            if(!faces[i].length)continue;
            const part=new THREE.BufferGeometry();
            for(const [key,attr] of Object.entries(geo.attributes))part.setAttribute(key,attr);
            part.setIndex(faces[i]);
            const pivot=i===4?steering:wheels[i].o;
            const rubber=i<4&&finish;
            if(rubber)part.setAttribute('color',rubber.color);
            const tyre=new THREE.Mesh(part,rubber?.material||mesh.material);
            tyre.castShadow=tyre.receiveShadow=true;
            matrix.decompose(tyre.position,tyre.quaternion,tyre.scale);
            tyre.position.sub(pivot.position);
            pivot.add(tyre);
        }
        geo.setIndex(faces[5]);
        if(!faces[5].length)mesh.visible=false;
    });
    if(rim){
        const mark=new THREE.Mesh(new THREE.CylinderGeometry(.022,.022,.042,10),
            new THREE.MeshStandardMaterial({color:0xf6bf49,roughness:.68}));
        mark.rotation.z=Math.PI/2;
        const markR=loader?.15:rim.r;
        mark.position.set(0,rim.up*markR,Math.sqrt(1-rim.up**2)*markR);
        mark.name='centreMark';
        steering.add(mark);
        rigTyrePaint(THREE,body,wheels,loader);
    }
    return wheels;
}

// Two short ochre index marks on each sidewall make rolling visible
// from a distance. One batch per machine, following the sprung hubs.
function rigTyrePaint(THREE,body,wheels,loader){
    const marks=new THREE.InstancedMesh(new THREE.BoxGeometry(),
        new THREE.MeshStandardMaterial({color:0xe1be78,roughness:1}),8);
    marks.name='tyrePaint';
    marks.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    marks.boundingSphere=new THREE.Sphere(new THREE.Vector3(),3);
    body.add(marks);
    const pose=new THREE.Object3D(),local=[];
    for(const w of wheels){
        const width=loader?(w.front?.13:.173):(w.front?(w.x<0?.134:.142):.206);
        for(const a of [0,.22]){
            pose.position.set(Math.sign(w.x)*width,.81*w.r*Math.cos(a),.81*w.r*Math.sin(a));
            pose.rotation.x=a;
            pose.scale.set(.009,.14*w.r,(a?.056:.126)*w.r);
            pose.updateMatrix();
            local.push(pose.matrix.clone());
        }
    }
    const matrix=new THREE.Matrix4();
    body.userData.updatePaint=()=>{
        let i=0;
        for(const w of wheels){
            w.o.updateMatrix();
            for(let j=0;j<2;j++,i++)marks.setMatrixAt(i,matrix.multiplyMatrices(w.o.matrix,local[i]));
        }
        marks.instanceMatrix.needsUpdate=true;
    };
    body.userData.updatePaint();
}

// Rim centres and slopes are measured in the chassis frame, after the
// GLB scale and pivot correction. Hands follow the rim as the driver turns.
function farmDriverGrip(THREE){
    const point=new THREE.Vector3(),axis=point.clone(),approach=point.clone(),pole=point.clone();
    return (person,chassis,loader,steer)=>{
        if(!person.grip)return;
        chassis.updateWorldMatrix(true,false);
        const {x,y:cy,z:cz,r:radius,up}=loader?farmRims.jcb:farmRims.tractor;
        const forward=Math.sqrt(1-up*up);
        for(const side of ['l','r']){
            const sign=side==='l'?1:-1;
            const a=sign*steer*farmRimTurn-.12,c=Math.cos(a),s=Math.sin(a);
            point.set(x+sign*radius*c,cy+radius*s*up,cz+radius*s*forward).applyMatrix4(chassis.matrixWorld);
            axis.set(-sign*s,c*up,c*forward).transformDirection(chassis.matrixWorld);
            approach.set(-sign*.48,-forward,up).transformDirection(chassis.matrixWorld);
            pole.set(sign*.65,-1,-.5).transformDirection(chassis.matrixWorld);
            person.grip[side].reach(point,axis,approach,pole);
            person.grip[side].close();
        }
    };
}

function createTractor(THREE,scene,{ground,collision,litter,shadeMaterial,limit,message,react,coins,pay,earth,smash}){
    const R=tractorRules,storage='riverside.walk.tractor.v1';
    const wet=(x,z)=>ground(x,z)<(typeof riverLevel==='number'?riverLevel:4.38)+.12;
    // Размеры. Настоящий David Brown 25D совсем маленький (2,9 м), рядом с жителем он смотрелся
    // игрушечным, поэтому трактор увеличен в 1,4 раза (~4 × 2,1 м), прицеп — в 1,45 раза (~3,6 × 2,5 м).
    const TK=1.4,PK=1.45;
    // Две машины: старый трактор (к нему прицеп и лопата-отвал) и погрузчик JCB 3CX с ковшом спереди.
    // За рулём можно быть только в одной; вторая стоит, где её оставили.
    const machines={
        tractor:{kind:'tractor',name:'трактор',url:'models/tractor.glb',scale:.136*TK,len:2.9*TK,width:1.5*TK,hitch:-1.5*TK,seat:{x:0,z:-.5*TK,y:1.0*TK},trailer:true},
        // JCB: модель в метрах, 0,85 — чтобы был ~5,9 м с ковшом и экскаватором (как настоящий).
        jcb:{kind:'jcb',name:'погрузчик',url:'models/jcb.glb',scale:.85,len:5.4,width:2.0,hitch:null,seat:{x:0,z:-.42,y:1.3},trailer:false,loader:true}
    };
    let T=machines.tractor;
    const P={scale:.005*PK,len:2.5*PK,width:1.7*PK,tongue:1.25*PK};

    // ---------- сохранение ----------
    let st={};
    try{st=JSON.parse(localStorage.getItem(storage)||'{}')||{};}catch{}
    const D=R.dealer;
    const fwd=(yaw,d)=>({x:Math.sin(yaw)*d,z:Math.cos(yaw)*d});
    const side=(yaw,d)=>({x:-Math.cos(yaw)*d,z:Math.sin(yaw)*d});   // вправо от направления yaw
    function dealerSpot(which){
        const s=side(D.yaw,which==='trailer'?4.4:which==='jcb'?-7.5:-1.2);
        return {x:D.x+s.x,z:D.z+s.z,yaw:D.yaw};
    }
    const okPos=o=>o&&[o.x,o.z,o.yaw].every(Number.isFinite);
    st.tractor=okPos(st.tractor)?st.tractor:{...dealerSpot('tractor'),owned:false};
    st.jcb=okPos(st.jcb)?st.jcb:{...dealerSpot('jcb'),owned:false};
    st.drive=st.drive==='jcb'&&st.jcb.owned?'jcb':'tractor';
    let cur=st[st.drive];T=machines[st.drive];
    st.trailer=okPos(st.trailer)?st.trailer:{...dealerSpot('trailer'),owned:false};
    st.load=Array.isArray(st.load)?st.load.slice(0,R.capacity):[];
    function save(){try{localStorage.setItem(storage,JSON.stringify(st));}catch{}}

    // ---------- модели ----------
    const root=new THREE.Group();root.name='tractor';scene.add(root);
    const loader=THREE.GLTFLoader?new THREE.GLTFLoader():null;
    function holder(kind,url,scale,yawFix){
        const g=new THREE.Group();g.userData.vehicle=kind;root.add(g);
        const inner=new THREE.Group();inner.rotation.y=yawFix;g.add(inner);
        loader?.load(url,m=>{
            const s=m.scene;s.scale.setScalar(scale);s.updateMatrixWorld(true);
            const box=new THREE.Box3().setFromObject(s,true),c=box.getCenter(new THREE.Vector3());
            s.position.set(-c.x,-box.min.y,-c.z);
            s.traverse(o=>{if(o.isMesh){o.castShadow=o.receiveShadow=true;}});
            inner.add(s);
            g.userData.findPipe?.();
            g.userData.wheels=rigFarmWheels(THREE,g,s,kind);
            g.userData.ready=true;
        });
        return g;
    }
    // У трактора нос модели смотрит в +Z, у прицепа дышло в −X (поворачиваем дышлом в +Z).
    const bodies={tractor:holder('tractor',machines.tractor.url,machines.tractor.scale,0),jcb:holder('jcb',machines.jcb.url,machines.jcb.scale,0)};
    let tractor=bodies[st.drive];   // машина, в которую садимся/за рулём которой сидим
    const trailer=holder('trailer','models/trailer.glb',P.scale,Math.PI/2);

    // Мусор, который лежит в прицепе (копии моделей из litter.js).
    const cargo=new THREE.Group();trailer.add(cargo);
    function showCargo(){
        cargo.clear();
        st.load.forEach((k,i)=>{
            const g=new THREE.Group();
            const col=i%4,row=Math.floor(i/4)%4,layer=Math.floor(i/16);
            g.position.set((-.45+col*.3)*PK,(.42+layer*.2+(i%3)*.03)*PK,(-.75+row*.3)*PK);
            g.rotation.y=i*1.7;g.scale.setScalar(.72*PK);cargo.add(g);
            litter?.model?.(k,m=>{if(m)g.add(m.clone());});
        });
    }
    showCargo();

    // Табличка «Сельхозтехника» с ценами.
    function signTexture(lines){
        const c=document.createElement('canvas');c.width=512;c.height=256;const g=c.getContext('2d');
        g.fillStyle='#f4efe2';g.fillRect(0,0,512,256);g.strokeStyle='#2f6f4f';g.lineWidth=14;g.strokeRect(7,7,498,242);
        g.fillStyle='#24302a';g.textAlign='center';
        g.font='800 56px system-ui';g.fillText(lines[0],256,82);
        g.font='700 40px system-ui';lines.slice(1).forEach((t,i)=>g.fillText(t,256,150+i*56));
        const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;return t;
    }
    const sign=new THREE.Group();root.add(sign);
    const board=new THREE.Mesh(new THREE.PlaneGeometry(1.6,.8),new THREE.MeshLambertMaterial({map:signTexture(['Сельхозтехника','Трактор · ₵ '+R.tractorPrice,'Прицеп · ₵ '+R.trailerPrice]),side:THREE.DoubleSide}));
    board.position.y=1.55;sign.add(board);
    const postMat=new THREE.MeshLambertMaterial({color:0x5a4632});
    for(const x of [-.7,.7]){const post=new THREE.Mesh(new THREE.BoxGeometry(.08,1.95,.08),postMat);post.position.set(x,.97,0);post.castShadow=true;sign.add(post);}
    {const s=side(D.yaw,-3.4),f=fwd(D.yaw,2.2);sign.position.set(D.x+s.x+f.x,ground(D.x+s.x+f.x,D.z+s.z+f.z),D.z+s.z+f.z);sign.rotation.y=D.yaw;}

    // ---------- подвеска и контакт шин с грунтом ----------
    const e=new THREE.Euler(0,0,0,'YXZ');
    // Four unilateral spring/damper supports. The height field already gives
    // the result of a vertical ray, including freshly dug earth and ruts.
    // h is height at the axle midpoint; nose and bank are vertical offsets
    // at the ends of the two half-spans, in metres. Forces are per unit mass.
    const gravity=9.8,droop=.165,compression=.22;
    function suspension(o,axles,sp,dt,reset=false){
        const c=Math.cos(o.yaw),s=Math.sin(o.yaw);
        const [fx,,fz]=axles.front,[bx,,bz]=axles.rear;
        const road=sp.road??=new Float64Array(4);
        const previous=sp.last??=new Float64Array(4);
        for(let i=0;i<4;i++){
            const x=(i&1?1:-1)*(i<2?bx:fx),z=i<2?bz:fz;
            road[i]=ground(o.x+x*c+z*s,o.z-x*s+z*c);
        }
        if(sp.atRest&&!reset&&road[0]===previous[0]&&road[1]===previous[1]&&
            road[2]===previous[2]&&road[3]===previous[3])return;
        if(reset||!sp.ready){
            sp.h=(road[0]+road[1]+road[2]+road[3])*.25;
            sp.nose=(road[2]+road[3])*.5-sp.h;
            sp.bank=(road[1]+road[3])*.5-sp.h;
            sp.v=sp.vn=sp.vb=0;
            sp.ready=true;
        }else if(dt>0){
            let up=-gravity,nose=0,bank=0;
            for(let i=0;i<4;i++){
                const a=i<2?-1:1,b=i&1?1:-1;
                const stroke=road[i]-sp.h-a*sp.nose-b*sp.bank;
                if(stroke<=-droop)continue;
                // An abrupt ledge is not an infinitely fast moving platform.
                const rise=Math.max(-3,Math.min(3,(road[i]-previous[i])/dt));
                const rate=rise-sp.v-a*sp.vn-b*sp.vb;
                const spring=gravity*(1+Math.min(stroke,compression)/droop);
                const force=.25*Math.max(0,spring+rate*(rate>0?10:13));
                up+=force;nose+=a*force;bank+=b*force;
            }
            // With no contact, only gravity remains. Preserve takeoff velocity.
            sp.h+=(sp.v+.5*up*dt)*dt;
            sp.v+=up*dt;
            sp.vn+=nose*dt;sp.vb+=bank*dt;
            sp.nose+=sp.vn*dt;sp.bank+=sp.vb*dt;
            // Limit articulation on vertical cuts; the game has no rollover mode.
            const limit=(fz-bz)*.38;
            if(Math.abs(sp.nose)>limit){sp.nose=Math.sign(sp.nose)*limit;sp.vn=0;}
            if(Math.abs(sp.bank)>.44){sp.bank=Math.sign(sp.bank)*.44;sp.vb=0;}
        }
        previous.set(road);
        let stop=0;
        for(let i=0;i<4;i++){
            const y=sp.h+(i<2?-sp.nose:sp.nose)+(i&1?sp.bank:-sp.bank);
            stop=Math.max(stop,road[i]-y-compression);
        }
        // Bottoming out is a one-sided collision, never a pull toward the ground.
        if(stop>0){sp.h+=stop;sp.v=Math.max(0,sp.v);}
        sp.mask=0;
        for(let i=0;i<4;i++){
            const y=sp.h+(i<2?-sp.nose:sp.nose)+(i&1?sp.bank:-sp.bank);
            if(y-road[i]<=droop)sp.mask|=1<<i;
        }
        sp.atRest=stop===0&&dt>0&&sp.mask===15&&Math.abs(sp.v)+Math.abs(sp.vn)+Math.abs(sp.vb)<1e-5;
        const slope=2*sp.nose/(fz-bz);
        sp.pitch=-Math.atan(slope);sp.roll=Math.atan(2*sp.bank/(fx+bx));
        sp.y=sp.h-slope*(fz+bz)*.5;
    }
    const patch=new THREE.Vector3(),lift=new THREE.Vector3(),invBody=new THREE.Quaternion();
    function settle(obj,o,sp,extra){
        const axles=farmAxles[obj.userData.vehicle];
        obj.position.set(o.x,sp.y+(extra?.y||0),o.z);
        e.set(sp.pitch+(extra?.pitch||0),o.yaw,sp.roll+(extra?.roll||0));obj.quaternion.setFromEuler(e);
        const wheels=obj.userData.wheels;
        if(!wheels)return;
        // Wheel travel stops at full extension, including above a drop.
        // Apply suspension in world Y, transformed back to chassis coordinates.
        lift.set(0,1,0).applyQuaternion(invBody.copy(obj.quaternion).invert());
        for(const w of wheels){
            if(w.x===undefined)continue; // Legacy centre wheel has no suspension anchor.
            const steering=extra&&driving&&w.front?-Math.tan(car.steer):0;
            const correction=1-steering*w.x/(axles.front[2]-axles.rear[2]);
            w.o.rotation.y=Math.atan2(steering,correction);
            patch.set(w.x,w.y-w.r,w.z).applyQuaternion(obj.quaternion).add(obj.position);
            w.contactX=patch.x;w.contactZ=patch.z;
            const dy=ground(patch.x,patch.z)-patch.y-.009;
            w.o.position.set(w.x,w.y,w.z).addScaledVector(lift,Math.max(-droop,Math.min(compression,dy)));
            w.grounded=!!(sp.mask&(1<<((w.front?2:0)+(w.x>0?1:0))));
        }
        obj.userData.updateLinks?.();
        obj.userData.turnRim?.(extra&&driving?car.steer:0);
        obj.userData.updatePaint?.();
    }
    // Soft contact on phones, where the sun shadow pass is disabled.
    const footprint=new THREE.PlaneGeometry(1,1,4,6);
    footprint.rotateX(-Math.PI/2);
    // Four contact patches share the existing shadow material and draw call.
    const pad=new THREE.PlaneGeometry(1,1,2,2).rotateX(-Math.PI/2);
    const count=footprint.attributes.position.count;
    const uv=Array.from(footprint.attributes.uv.array),indices=Array.from(footprint.index.array);
    for(let i=0;i<4;i++){
        const offset=uv.length/2;
        for(const index of pad.index.array)indices.push(offset+index);
        uv.push(...pad.attributes.uv.array);
    }
    function vehicleShade(vehicle,dimensions){
        const g=new THREE.BufferGeometry();
        g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
        g.setAttribute('position',new THREE.BufferAttribute(new Float32Array(uv.length/2*3),3));
        g.setIndex(indices);
        const shadow=new THREE.Mesh(g,shadeMaterial);
        root.add(shadow);
        let lastX,lastZ,lastYaw,lastRevision,lastMask;
        return o=>{
            shadow.visible=!!vehicle.userData.ready;
            const mask=vehicle===trailer?springP.mask:springs[vehicle.userData.vehicle].mask;
            if(!shadow.visible||(lastMask===mask&&lastX===o.x&&lastZ===o.z&&lastYaw===o.yaw&&lastRevision===earth?.terrainRevision))return;
            lastRevision=earth?.terrainRevision;
            lastMask=mask;lastX=o.x;lastZ=o.z;lastYaw=o.yaw;
            const src=footprint.attributes.position,dest=shadow.geometry.attributes.position;
            const cos=Math.cos(o.yaw),sin=Math.sin(o.yaw);
            shadow.position.copy(vehicle.position);
            for(let i=0;i<src.count;i++){
                const u=src.getX(i)*dimensions.width*1.32,v=src.getZ(i)*dimensions.len*1.23;
                const dx=u*cos+v*sin,dz=v*cos-u*sin;
                dest.setXYZ(i,dx,ground(o.x+dx,o.z+dz)-shadow.position.y+.042,dz);
            }
            let index=count;
            for(const wheel of vehicle.userData.wheels){
                const size=wheel.grounded?wheel.r*1.5:0,src=pad.attributes.position;
                for(let i=0;i<src.count;i++){
                    const u=src.getX(i)*size,v=src.getZ(i)*size;
                    const x=wheel.contactX+u*cos+v*sin,z=wheel.contactZ+v*cos-u*sin;
                    dest.setXYZ(index++,x-o.x,ground(x,z)-shadow.position.y+.05,z-o.z);
                }
            }
            dest.needsUpdate=true;
            shadow.geometry.computeBoundingSphere();
        };
    }
    const shades={tractor:vehicleShade(bodies.tractor,machines.tractor),jcb:vehicleShade(bodies.jcb,machines.jcb)},shadeTrailer=vehicleShade(trailer,P);
    const springs={tractor:{},jcb:{}},springP={},sway={y:0,pitch:0,roll:0};
    function parked(o,axles,sp,dt){
        if(dt===undefined){suspension(o,axles,sp,0,true);return;}
        const n=Math.ceil(dt*60);
        for(let i=0;i<n;i++){
            suspension(o,axles,sp,dt/n);
            if(sp.atRest)break;
        }
    }
    function place(dt){
        trailer.visible=true;
        for(const k in bodies){
            const b=bodies[k],o=st[k];
            // некупленный погрузчик тоже стоит у «Сельхозтехники» — на витрине
            b.visible=true;
            if(dt===undefined||!driving||b!==tractor)parked(o,farmAxles[k],springs[k],dt);
            settle(b,o,springs[k],b===tractor?sway:null);
            shades[k](o);
        }
        if(dt===undefined||!driving||!towing())parked(st.trailer,farmAxles.trailer,springP,dt);
        settle(trailer,st.trailer,springP);
        shadeTrailer(st.trailer);
    }

    // Лопата спереди (blade.js): сгребать и ровнять землю.
    // У погрузчика JCB вместо отвала свой ковш (узел «loader» модели), им управляет тот же blade.js.
    const blade=typeof createTractorBlade==='function'&&earth?createTractorBlade(THREE,{earth,ground,message,
        rig:()=>T.loader?{kind:'loader',node:bodies.jcb.getObjectByName('loader'),scale:T.scale,front:T.len/2-.15,width:1.95}:{kind:'blade',front:T.len/2+.55}}):null;

    // ---------- столкновения: стоящие трактор и прицеп твёрдые ----------
    let driving=false;
    collision?.add((x0,z0,x1,z1,out)=>{
        // За рулём сам трактор (и прицепленный прицеп) себе не мешает, а отцепленный прицеп — твёрдый.
        const list=[];
        for(const k in bodies)if(!driving||bodies[k]!==tractor)list.push([st[k],machines[k].len,machines[k].width]);
        if(!driving||!towing())list.push([st.trailer,P.len,P.width]);
        for(const [o,l,w] of list){
            if(o.x+3<x0||o.x-3>x1||o.z+3<z0||o.z-3>z1)continue;
            out.push({x:o.x,z:o.z,hw:w/2,hd:l/2,rot:o.yaw});
        }
    });
    // Свободно ли место для машины: проверяем три круга вдоль корпуса.
    function clear(o,len,width){
        for(const k of [-.3,0,.3]){
            const f=fwd(o.yaw,len*k);
            const x=o.x+f.x,z=o.z+f.z;
            if(Math.abs(x)>limit||Math.abs(z)>limit)return false;
            if(collision&&!collision.free(x,z,width*.42))return false;
        }
        const nose=fwd(o.yaw,len*.5);
        if(wet(o.x+nose.x,o.z+nose.z)||wet(o.x-nose.x,o.z-nose.z))return false;
        return true;
    }

    // ---------- езда ----------
    // Простая, но «живая» физика:
    //  - газ разгоняет, без газа трактор катится и тормозит мотором, тормоз останавливает быстро;
    //  - стоя «Тормоз» — задний ход;
    //  - в гору едет медленнее, с горы чуть быстрее; слишком крутой склон не осилит;
    //  - на скорости руль поворачивает меньше (чтобы не крутиться волчком);
    //  - врезался — отскок назад, телефон коротко вибрирует, камера вздрагивает;
    //  - прицеп не даёт сложиться пополам при заднем ходе.
    const car={v:0,steer:0,hitched:!!st.trailer.hitched,accel:0,yawRate:0,shake:0,steep:0,throttle:0};
    // прицеп цепляется только к старому трактору (у погрузчика сзади экскаватор)
    function hitchPoint(){const o=st.tractor,h=fwd(o.yaw,machines.tractor.hitch);return {x:o.x+h.x,z:o.z+h.z};}
    const towing=()=>car.hitched&&!!T.trailer;
    function tonguePoint(){const h=fwd(st.trailer.yaw,P.tongue);return {x:st.trailer.x+h.x,z:st.trailer.z+h.z};}
    // Прицеп тянется за сцепкой: дышло всегда упирается в сцепку трактора.
    function towTrailer(){
        const h=hitchPoint();
        let dx=h.x-st.trailer.x,dz=h.z-st.trailer.z;const d=Math.hypot(dx,dz)||1;
        st.trailer.x=h.x-dx/d*P.tongue;st.trailer.z=h.z-dz/d*P.tongue;
        st.trailer.yaw=Math.atan2(dx,dz);
    }
    if(car.hitched)towTrailer();   // после перезагрузки прицеп снова стоит за сцепкой
    place();
    const wrap=a=>Math.atan2(Math.sin(a),Math.cos(a));
    let bumpTold=0,clock=0,wetTold=0,steepTold=0,foldTold=0;
    function bump(text){
        const hard=Math.abs(car.v);
        // Упёрся медленно (давишь газ в стену) — просто стоим, без тряски и вибрации.
        if(hard<1.2){car.v=0;}
        else{car.v=-car.v*.3;car.shake=Math.min(1,.35+hard*.15);try{navigator.vibrate?.(hard>3?60:30);}catch{}}
        const now=performance.now();if(text&&now-bumpTold>2500){bumpTold=now;message(text);}
    }
    // Въехал в забор: трах, тряска, машина теряет скорость (тяжёлая — меньше).
    let crashTold=0;
    function crash(n){
        car.v*=T.loader?.7:.55;car.shake=Math.min(1,car.shake+.5);
        try{navigator.vibrate?.(80);}catch{}
        const now=performance.now();
        if(now-crashTold>3000){crashTold=now;message('Трах! Сломал забор'+(n>1?' ('+n+' м)':'')+'. Новый ставят в «Предметы → Ферма → Забор».');}
    }
    function drive(dt,throttle,steerIn,hand){
        const o=cur;
        throttle=Math.max(-1,Math.min(1,throttle));steerIn=Math.max(-1,Math.min(1,steerIn));
        car.throttle=throttle;
        // Уклон под трактором по ходу движения (плюс — в гору).
        const f=fwd(o.yaw,T.len*.45);
        const contact=springs[st.drive].mask;
        // The distant floor below an unsupported axle cannot accelerate the car.
        const grade=contact===15?(ground(o.x+f.x,o.z+f.z)-ground(o.x-f.x,o.z-f.z))/(T.len*.9):0;
        const trailerLoad=towing() ? .25+.75*st.load.length/R.capacity : 0;
        const bladeLoad=blade ? blade.load/(T.loader?blade.rules.capacity:blade.rules.push) : 0;
        const load=Math.min(1,trailerLoad+bladeLoad);
        if(contact)tractorDriveStep(car,dt,throttle,grade,hand,softness,load,blade?.drag()??1);
        else car.accel=car.slip=0;
        if(car.steep>.5){const now=performance.now();if(now-steepTold>4000){steepTold=now;message('Слишком круто — трактор не заедет. Объедь горку сбоку.');}}
        // Руль: плавно, к центру возвращается быстрее; на скорости угол меньше.
        const maxSteer=.62*(1-.45*Math.min(1,Math.abs(car.v)/R.maxSpeed))*(1-.16*softness);
        const target=steerIn*maxSteer;
        car.steer+=(target-car.steer)*Math.min(1,dt*(Math.abs(target)<Math.abs(car.steer)?8:4.5));
        if(Math.abs(car.v)<.01){car.yawRate=0;return {dx:0,dz:0};}
        // Вправо: yaw уменьшается (см. side()).
        // The rear axle follows the heading, not the midpoint of the body.
        const axle=farmAxles[T.kind],rear=axle.rear[2];
        const yawRate=(contact&12)?-car.v/(axle.front[2]-rear)*Math.tan(car.steer):0;car.yawRate=yawRate;
        const turn=yawRate*dt,heading=o.yaw+turn*.5;
        const c=Math.cos(heading),s=Math.sin(heading),advance=car.v*dt,sideStep=-2*rear*Math.sin(turn*.5);
        const next={x:o.x+s*advance+c*sideStep,z:o.z+c*advance-s*sideStep,yaw:o.yaw+turn};
        // Забор техника ломает: и корпусом, и ковшом/лопатой спереди (они торчат дальше кругов корпуса).
        if(smash&&Math.abs(car.v)>.3){
            const dx=Math.sin(next.yaw)*Math.sign(car.v),dz=Math.cos(next.yaw)*Math.sign(car.v);
            let n=0;
            const nose=fwd(next.yaw,(T.len*.5+(T.loader||blade?.owned?.4:.1))*Math.sign(car.v));
            n+=smash(next.x+nose.x,next.z+nose.z,T.width*.5+.12,dx,dz);
            if(!clear(next,T.len,T.width))for(const k of [-.3,0,.3]){const f=fwd(next.yaw,T.len*k);n+=smash(next.x+f.x,next.z+f.z,T.width*.42+.05,dx,dz);}
            if(n)crash(n);
        }
        if(!clear(next,T.len,T.width)){
            const nose=fwd(next.yaw,T.len*.5*Math.sign(car.v));
            if(wet(next.x+nose.x,next.z+nose.z)){
                car.v=0;const now=performance.now();if(now-wetTold>4000){wetTold=now;message('Тракторы не плавают: дальше река.');}
            }else bump(car.v>0?'Бум! Впереди препятствие. Сдай назад или поверни.':'Бум! Сзади препятствие.');
            return {dx:0,dz:0};
        }
        const old={...st.trailer};
        const ox=o.x,oz=o.z,oy=o.yaw;
        Object.assign(o,next);
        if(towing()){
            towTrailer();
            const fold=Math.abs(wrap(o.yaw-st.trailer.yaw));
            const stuck=!clear(st.trailer,P.len,P.width*.8)&&clear(old,P.len,P.width*.8);
            if(stuck||fold>1.3&&car.v<0){
                o.x=ox;o.z=oz;o.yaw=oy;Object.assign(st.trailer,old);
                if(stuck)bump('Прицеп за что-то зацепился. Поверни или сдай назад.');
                else{car.v=0;const now=performance.now();if(now-foldTold>3000){foldTold=now;message('Прицеп складывается! Проедь немного вперёд прямо, потом снова назад.');}}
                return {dx:0,dz:0};
            }
        }
        return {dx:o.x-ox,dz:o.z-oz,driveDistance:advance*(contact?Math.hypot(1,grade):1)};
    }

    // ---------- кнопки и окно ----------
    const css=document.createElement('style');css.textContent=`
#tractor-bar{position:fixed;left:50%;transform:translateX(-50%);top:calc(max(10px,env(safe-area-inset-top)) + 132px);z-index:6;display:flex;gap:8px;flex-wrap:wrap;justify-content:center;max-width:94vw}
#tractor-bar[hidden]{display:none}
#tractor-bar button{border:0;border-radius:999px;padding:10px 18px;min-height:44px;background:#fbfaf3;color:#24302a;font:700 15px var(--ui-font,system-ui);box-shadow:0 3px 12px #0004;white-space:nowrap}
#tractor-bar button.main{background:#2f7a52;color:#fff}
body.driving #land-act{display:none}
#tractor-speed{position:fixed;left:50%;transform:translateX(-50%);bottom:max(12px,env(safe-area-inset-bottom));z-index:6;background:#203b32dc;color:#fff;border-radius:12px;padding:6px 12px;font:700 14px var(--ui-font,system-ui);pointer-events:none;white-space:nowrap}
/* Управление трактором.
   Телефон/планшет: слева баранка руля (тянешь пальцем — крутится), справа две педали.
   Компьютер: кнопок на экране нет, только клавиши (подсказка внизу слева). */
body.driving #pad{display:none}
#tractor-drive{--k:clamp(64px,12.5vmin,100px);--b:max(12px,env(safe-area-inset-bottom));position:fixed;inset:auto 0 0 0;z-index:6;pointer-events:none;
 -webkit-user-select:none;user-select:none;-webkit-touch-callout:none;-webkit-tap-highlight-color:transparent}
#tractor-drive[hidden]{display:none}
#tractor-drive>*{position:absolute;pointer-events:auto;touch-action:none}
/* баранка */
#tractor-drive .wheel{left:max(14px,env(safe-area-inset-left));bottom:calc(var(--b) + 56px);width:calc(var(--k)*1.75);height:calc(var(--k)*1.75);
 border-radius:50%;background:radial-gradient(circle,#fffbf233 0 58%,#fffbf20f 60%);filter:drop-shadow(0 6px 10px #0006)}
#tractor-drive .wheel svg{width:100%;height:100%;display:block;transition:transform .05s linear}
#tractor-drive .wheel.on svg .rim{stroke:#2f7a52}
/* педали */
#tractor-drive .pedal{bottom:calc(var(--b) + 56px);border:0;padding:0;background:none;display:flex;flex-direction:column;align-items:center;gap:6px;
 filter:drop-shadow(0 6px 10px #0006);transition:transform .08s}
#tractor-drive .pedal svg{display:block;transition:transform .08s}
#tractor-drive .pedal span{font:800 calc(var(--k)*.17) var(--ui-font,system-ui);color:var(--ui-ink,#22362b);background:var(--ui-paper,#fffbf2);
 border-radius:999px;padding:3px 10px;white-space:nowrap}
#tractor-drive .pedal.on svg{transform:translateY(4px) scaleY(.94)}
#tractor-drive .gas{right:max(14px,env(safe-area-inset-right))}
#tractor-drive .gas svg{width:calc(var(--k)*.95);height:calc(var(--k)*1.45)}
#tractor-drive .brake{right:calc(max(14px,env(safe-area-inset-right)) + var(--k)*.95 + 16px)}
#tractor-drive .brake svg{width:calc(var(--k)*1.05);height:calc(var(--k)*.95)}
#tractor-drive .gas.on .glow{stroke:#7be0a4}#tractor-drive .brake.on .glow{stroke:#ff9b84}
/* гудок */
#tractor-drive .horn{left:calc(max(14px,env(safe-area-inset-left)) + var(--k)*1.75 + 8px);bottom:calc(var(--b) + 60px);
 width:calc(var(--k)*.62);height:calc(var(--k)*.62);border-radius:50%;border:0;padding:0;font-size:calc(var(--k)*.3);
 background:var(--ui-paper,#fffbf2);box-shadow:0 4px 10px #0005}
#tractor-drive .horn:active{transform:scale(.9)}
/* подсказка клавиш на компьютере */
#tractor-keys{position:fixed;left:max(14px,env(safe-area-inset-left));bottom:calc(max(12px,env(safe-area-inset-bottom)) + 58px);z-index:6;
 background:var(--ui-paper,#fffbf2);color:var(--ui-ink,#22362b);border-radius:16px;padding:10px 14px;box-shadow:0 4px 14px #0004;
 font:600 13px var(--ui-font,system-ui);display:grid;grid-template-columns:auto auto;gap:6px 10px;align-items:center;pointer-events:none}
#tractor-keys[hidden]{display:none}
#tractor-keys b{display:flex;gap:3px}#tractor-keys [hidden]{display:none}
#tractor-keys kbd{min-width:24px;height:24px;padding:0 6px;border-radius:6px;background:#fff;border:1px solid var(--ui-line-strong,#d3cbb5);
 box-shadow:0 2px 0 var(--ui-line-strong,#d3cbb5);font:800 12px var(--ui-font,system-ui);display:grid;place-items:center}
body.driving #hint{bottom:calc(max(12px,env(safe-area-inset-bottom)) + 70px + clamp(64px,12.5vmin,100px)*1.75)}
body.driving.keys-drive #hint{bottom:calc(max(12px,env(safe-area-inset-bottom)) + 52px)}
@media(max-height:460px){body.driving #hint{bottom:calc(max(12px,env(safe-area-inset-bottom)) + 44px);max-width:40vw}}
#tractor-speed[hidden]{display:none}
#tractor-dialog{border:0;border-radius:16px;padding:0;width:min(420px,94vw);background:#fbfaf3;color:#24302a}
#tractor-dialog::backdrop{background:#14231bcc}
#tractor-dialog header{position:static!important;display:flex;align-items:center;gap:8px;padding:12px 12px 6px 16px;background:none!important;box-shadow:none!important}
#tractor-dialog h2{margin:0;font-size:19px;flex:1}
#tractor-dialog header button{width:40px;height:40px;padding:0;border-radius:50%;font-size:22px;background:#eef1e8;border:0;color:#24302a}
#tractor-dialog .td-body{max-height:calc(100dvh - 90px);overflow:auto;padding:4px 16px 16px;display:flex;flex-direction:column;gap:10px;font-size:15px;line-height:1.4}
#tractor-dialog p{margin:0}#tractor-dialog small{color:#6b776d}
#tractor-dialog .td-row{display:flex;align-items:center;gap:10px;padding:10px 12px;border-radius:12px;background:#fff;border:1px solid #dfe3d6;font:600 14px var(--ui-font,system-ui);color:#24302a;text-align:left;width:100%}
#tractor-dialog .td-row b{font-size:26px}#tractor-dialog .td-row span{flex:1}#tractor-dialog .td-row span small{display:block;font-weight:500}
#tractor-dialog .td-row i{font-style:normal;font-weight:800;color:#8a6d1f;white-space:nowrap}
#tractor-dialog button.td-row:disabled{opacity:.5}`;
    document.head.append(css);
    const bar=document.createElement('div');bar.id='tractor-bar';bar.hidden=true;document.body.append(bar);
    const speedo=document.createElement('div');speedo.id='tractor-speed';speedo.hidden=true;document.body.append(speedo);
    // Кнопки езды для телефона и планшета. Держишь — работает, отпустил — перестаёт.
    // Руль — баранка: тянешь пальцем вбок, она крутится (чем дальше, тем круче поворот).
    // На компьютере экранных кнопок нет: W/↑ газ, S/↓ тормоз и назад, A D/← → руль,
    // Пробел — тормоз, H — гудок, E — сесть/выйти.
    const pedals={gas:false,brake:false,steer:0,hand:false};
    const wheelSvg='<svg viewBox="-50 -50 100 100" aria-hidden="true"><defs><radialGradient id="tw-hub" cx="40%" cy="35%"><stop offset="0" stop-color="#6d7a72"/><stop offset="1" stop-color="#2b332f"/></radialGradient></defs>'+
        '<circle r="44" fill="none" stroke="#1e2622" stroke-width="11"/><circle class="rim" r="44" fill="none" stroke="#3d4a43" stroke-width="7"/>'+
        '<circle r="44" fill="none" stroke="#ffffff33" stroke-width="1.5" stroke-dasharray="3 5"/>'+
        '<path d="M-40 6 L-12 4 M40 6 L12 4 M0 13 L0 40" stroke="#2b332f" stroke-width="8" stroke-linecap="round"/>'+
        '<circle r="15" fill="url(#tw-hub)" stroke="#1e2622" stroke-width="2"/><circle cy="-44" r="4" fill="#e7b84a"/>'+
        '<text y="5" text-anchor="middle" font-size="13">🚜</text></svg>';
    const pedalSvg=(id,w,h,hue)=>{
        let ribs='';for(let y=16;y<h-12;y+=9)ribs+='<rect x="10" y="'+y+'" width="'+(w-20)+'" height="3.5" rx="1.75" fill="#ffffff26"/>';
        return '<svg viewBox="0 0 '+w+' '+h+'" aria-hidden="true"><defs><linearGradient id="tp-'+id+'" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#5e6964"/><stop offset="1" stop-color="#2c3430"/></linearGradient></defs>'+
            '<rect x="2" y="2" width="'+(w-4)+'" height="'+(h-4)+'" rx="13" fill="url(#tp-'+id+')" stroke="#1b2320" stroke-width="2"/>'+ribs+
            '<rect class="glow" x="4" y="4" width="'+(w-8)+'" height="'+(h-8)+'" rx="11" fill="none" stroke="'+hue+'" stroke-width="3"/></svg>';
    };
    const drivePad=document.createElement('div');drivePad.id='tractor-drive';drivePad.hidden=true;
    drivePad.innerHTML='<div class="wheel" aria-label="Руль: тяни пальцем влево или вправо">'+wheelSvg+'</div>'+
        '<button type="button" class="horn" aria-label="Гудок">📯</button>'+
        '<button type="button" class="pedal brake" data-k="brake" aria-label="Тормоз и задний ход">'+pedalSvg('b',60,54,'#b5523f')+'<span>Тормоз / назад</span></button>'+
        '<button type="button" class="pedal gas" data-k="gas" aria-label="Газ">'+pedalSvg('g',54,84,'#2f7a52')+'<span>Газ</span></button>';
    document.body.append(drivePad);
    const keyHelp=document.createElement('div');keyHelp.id='tractor-keys';keyHelp.hidden=true;
    keyHelp.innerHTML='<b><kbd>W</kbd><kbd>↑</kbd></b>газ<b><kbd>S</kbd><kbd>↓</kbd></b>тормоз, потом назад<b><kbd>A</kbd><kbd>D</kbd></b>руль (или ← →)'+
        '<b><kbd>Пробел</kbd></b>тормоз<b class="blade-key"><kbd>F</kbd></b><span class="blade-key bk-down">опустить лопату / глубже</span><b class="blade-key"><kbd>R</kbd></b><span class="blade-key bk-up">поднять лопату</span><b class="blade-key loader-key"><kbd>G</kbd></b><span class="blade-key loader-key">высыпать ковш</span><b><kbd>H</kbd></b>гудок<b><kbd>E</kbd></b>выйти';
    document.body.append(keyHelp);
    // Палец или мышь? На телефоне/планшете — экранные кнопки, на компьютере — подсказка клавиш.
    let touchUI=matchMedia('(pointer: coarse)').matches;
    addEventListener('pointerdown',ev=>{const t=ev.pointerType==='touch'||ev.pointerType==='pen';if(t!==touchUI){touchUI=t;showControls();}},true);
    function showControls(){
        drivePad.hidden=!driving||!touchUI;keyHelp.hidden=!driving||touchUI;
        blade?.ui.show(driving,cur);
        keyHelp.querySelectorAll('.blade-key').forEach(n=>n.hidden=!blade?.usable||n.classList.contains('loader-key')&&!T.loader);
        const tool=T.loader?'ковш':'лопату';
        keyHelp.querySelector('.bk-down').textContent='опустить '+tool+' / глубже';keyHelp.querySelector('.bk-up').textContent='поднять '+tool;
        document.body.classList.toggle('keys-drive',driving&&!touchUI);
    }
    // Do not latch gas or steering if the finger has already gone away
    // before the browser delivers pointerdown. Each pedal has one owner.
    function captureDrive(el,ev){
        if(!driving||ev.button!==0)return false;
        try{el.setPointerCapture(ev.pointerId);return true;}
        catch(error){if(error.name==='NotFoundError')return false;throw error;}
    }
    const pedalTouches=new Map();
    for(const b of drivePad.querySelectorAll('button[data-k]')){
        const k=b.dataset.k;
        const set=(on,ev)=>{pedals[k]=on;b.classList.toggle('on',on);if(ev){ev.preventDefault();ev.stopPropagation();}if(on)try{navigator.vibrate?.(8);}catch{}};
        b.addEventListener('pointerdown',ev=>{
            if(pedalTouches.has(k)||!captureDrive(b,ev))return;
            pedalTouches.set(k,ev.pointerId);set(true,ev);
        });
        for(const t of ['pointerup','pointercancel','lostpointercapture'])b.addEventListener(t,ev=>{
            if(pedalTouches.get(k)!==ev.pointerId)return;
            pedalTouches.delete(k);set(false,ev);
        });
        b.addEventListener('contextmenu',ev=>ev.preventDefault());
    }
    const wheel=drivePad.querySelector('.wheel'),wheelArt=wheel.querySelector('svg');
    let wheelId=null,rimAngle=null,rimTravel=0;
    function steerFrom(ev){
        const r=wheel.getBoundingClientRect();
        // Use the same centre for a light tap and horizontal drag.
        let x=(ev.clientX-r.left-r.width*.5)/(r.width*.5);
        // A grab near the top or bottom follows the circular gesture.
        // Through the centre, preserve the familiar horizontal drag.
        if(rimAngle!==null){
            const dx=ev.clientX-r.left-r.width/2,dy=ev.clientY-r.top-r.height/2;
            if(dx*dx+dy*dy<(r.width*.12)**2)return;
            const a=Math.atan2(dy,dx)-rimAngle;
            rimTravel=Math.min(1,Math.max(-1,rimTravel+Math.atan2(Math.sin(a),Math.cos(a))*2/Math.PI));
            rimAngle=Math.atan2(dy,dx);
            x=rimTravel;
        }
        pedals.steer=Math.max(-1,Math.min(1,Math.abs(x)<.08?0:x));
        showWheel();
    }
    function showWheel(){wheelArt.style.transform='rotate('+(pedals.steer*110)+'deg)';wheel.classList.toggle('on',wheelId!==null);}
    wheel.addEventListener('pointerdown',ev=>{
        if(wheelId!==null||!captureDrive(wheel,ev))return;
        wheelId=ev.pointerId;
        const r=wheel.getBoundingClientRect(),off=(ev.clientX-(r.left+r.width/2))/(r.width/2);
        const dy=(ev.clientY-r.top-r.height/2)/(r.height/2);
        rimTravel=0;
        rimAngle=Math.abs(dy)>.55&&Math.abs(dy)>Math.abs(off)?Math.atan2(dy,off):null;
        steerFrom(ev);ev.preventDefault();ev.stopPropagation();
    });
    wheel.addEventListener('pointermove',ev=>{if(ev.pointerId===wheelId){steerFrom(ev);ev.preventDefault();}});
    for(const t of ['pointerup','pointercancel','lostpointercapture'])wheel.addEventListener(t,ev=>{if(ev.pointerId!==wheelId)return;wheelId=null;pedals.steer=0;showWheel();});
    wheel.addEventListener('contextmenu',ev=>ev.preventDefault());
    drivePad.querySelector('.horn').addEventListener('pointerdown',ev=>{ev.preventDefault();ev.stopPropagation();engine.horn();});
    // Клавиши, которых нет у обычной ходьбы.
    const typing=t=>t?.closest?.('input,textarea,select,[contenteditable]');
    addEventListener('keydown',ev=>{
        if(typing(ev.target)||dlg.open)return;
        if(ev.code==='KeyE'&&!ev.repeat){
            if(driving){api.onExit?.(exit());ev.preventDefault();}
            else{const k=nearest();if(k){enter(k);ev.preventDefault();}}
        }
        if(!driving)return;
        if(ev.code==='Space'){pedals.hand=true;ev.preventDefault();}
        if(ev.code==='KeyH'&&!ev.repeat)engine.horn();
        if(blade?.usable&&!ev.repeat&&ev.code==='KeyF'){blade.lower(cur);ev.preventDefault();}
        if(blade?.usable&&!ev.repeat&&ev.code==='KeyR'){blade.raise(cur);ev.preventDefault();}
        if(blade?.usable&&!ev.repeat&&ev.code==='KeyG'){blade.dump(cur);ev.preventDefault();}
    });
    addEventListener('keyup',ev=>{if(ev.code==='Space')pedals.hand=false;});
    function suspendDriving(){
        releasePedals();
        car.v=car.accel=car.steer=car.yawRate=0;
        if(driving)save();
    }
    addEventListener('blur',suspendDriving);
    document.addEventListener('visibilitychange',()=>{if(document.hidden)suspendDriving();});
    function releasePedals(){pedalTouches.clear();pedals.gas=pedals.brake=pedals.hand=false;pedals.steer=0;wheelId=null;showWheel();drivePad.querySelectorAll('.on').forEach(b=>b.classList.remove('on'));}
    const dlg=document.createElement('dialog');dlg.id='tractor-dialog';dlg.setAttribute('aria-label','Сельхозтехника');document.body.append(dlg);
    dlg.addEventListener('click',ev=>{if(ev.target===dlg)dlg.close();});
    const el=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n;};
    function openShop(){
        dlg.innerHTML='<header><h2>🚜 Сельхозтехника</h2><button type="button" aria-label="Закрыть">×</button></header><div class="td-body"></div>';
        dlg.querySelector('header button').onclick=()=>dlg.close();
        const body=dlg.querySelector('.td-body');
        body.append(el('p',null,'Старый трактор с прицепом — возить мусор на свалку. Погрузчик с ковшом или лопата на трактор — сгребать и ровнять землю у дома.'));
        const row=(emoji,name,note,price,owned,buy,machine)=>{
            const b=el('button','td-row');b.type='button';
            b.append(el('b',null,emoji));const t=el('span',null,name);t.append(el('small',null,note));b.append(t);
            if(owned&&machine){
                b.append(el('i',null,'Подойти'));
                b.onclick=()=>{dlg.close();offer(machine);};
                body.append(b);return;
            }
            b.append(el('i',null,owned?'уже твой':'₵ '+price));
            b.disabled=owned||coins()<price;
            b.onclick=()=>{
                if(owned)return;
                if(!pay(price)){message('Не хватает ₵ '+Math.max(0,price-coins())+'.');return;}
                buy();save();react?.('smile');openShop();render(true);
            };
            body.append(b);
        };
        row('🚜','Трактор','садись и катайся по округе',R.tractorPrice,st.tractor.owned,()=>{st.tractor.owned=true;message('Трактор твой! Нажми «Подойти».');},'tractor');
        row('🏗','Погрузчик JCB с ковшом','ковшом спереди сгребать и ровнять землю, насыпать горки',R.jcbPrice,st.jcb.owned,()=>{st.jcb.owned=true;message('Погрузчик твой! Подойди к нему и нажми «Сесть в погрузчик».');},'jcb');
        row('🛒','Прицеп','возить мусор на свалку (до '+R.capacity+' штук), ₵ 4 за штуку',R.trailerPrice,st.trailer.owned,()=>{st.trailer.owned=true;message(st.tractor.owned?'Прицеп твой! Сядь в трактор и подъедь задом к прицепу.':'Прицеп твой! Без трактора его не сдвинуть.');});
        if(blade)row('⛏','Лопата для трактора','отвал спереди: сгребать и ровнять землю',blade.rules.price,blade.owned,()=>{blade.buy();blade.park(bodies.tractor,machines.tractor.len/2+.55);message(st.tractor.owned?'Лопата на тракторе! За рулём ▼ — опустить, ▲ — поднять.':'Лопата твоя! Она встанет на трактор, когда купишь его.');});
        if(coins()<Math.min(st.tractor.owned?Infinity:R.tractorPrice,st.jcb.owned?Infinity:R.jcbPrice,st.trailer.owned?Infinity:R.trailerPrice,blade&&!blade.owned?blade.rules.price:Infinity))
            body.append(el('small',null,'Не хватает монет. Заработать можно на доске объявлений в городе, черникой в лесу или уборкой мусора.'));
        if(!dlg.open)dlg.showModal();
    }
    let actions=[],lastKey='';
    function setActions(list){
        const key=list.map(a=>a.label).join('|');
        actions=list;
        if(key===lastKey)return;lastKey=key;
        bar.innerHTML='';
        for(const a of list){const b=el('button',a.main?'main':'',a.label);b.type='button';b.onclick=()=>{const cur=actions.find(x=>x.label===a.label);cur?.run();};bar.append(b);}
        bar.hidden=!list.length;
    }

    // Сесть / выйти.
    let api=null,resident=null,exitAt=null;
    // Выбрать машину, за руль которой садимся.
    function select(k){
        if(!machines[k]||driving)return;
        st.drive=k;cur=st[k];T=machines[k];tractor=bodies[k];
    }
    function enter(k=st.drive){
        if(driving||api.canBoard?.()===false)return;
        choice=null;select(k);
        if(!cur.owned)return;
        document.activeElement?.blur?.();   // чтобы Пробел не нажимал кнопку, которая была в фокусе
        respond=driverResponse();
        driving=true;car.v=car.accel=car.yawRate=car.steer=0;document.body.classList.add('driving');releasePedals();showControls();
        engine.start();
        message((touchUI?'Поехали! Справа педали: держи «Газ», чтобы ехать, и «Тормоз», чтобы остановиться или ехать назад. Слева руль: тяни его пальцем вбок.':'Поехали! W — газ, S — тормоз и назад, A и D — руль, E — выйти.')+(T.trailer&&st.trailer.owned&&!car.hitched?' Подъедь задом к прицепу, чтобы прицепить.':'')+(T.loader?' Ковш: ▼ опустить и набрать землю, ▲ поднять с землёй, «Высыпать»'+(touchUI?' — высыпать.':' (G) — высыпать. Клавиши F и R — вниз и вверх.'):''));
        render(true);
    }
    function exit(){
        if(!driving)return;
        if(!springs[st.drive].mask){message('Сначала дождись приземления.');return;}
        const o=cur;
        // Слезаем слева, если там свободно, иначе справа, сзади или спереди.
        const spots=[side(o.yaw,-1.6),side(o.yaw,1.6),fwd(o.yaw,-2.9),fwd(o.yaw,2.9)];
        exitAt=null;
        for(const s of spots){
            const x=o.x+s.x,z=o.z+s.z;
            if(Math.abs(x)>limit||Math.abs(z)>limit||wet(x,z))continue;
            if(!collision||collision.free(x,z,.3)){exitAt={x,z};break;}
        }
        if(!exitAt){message('Здесь негде слезть. Отъедь на свободное место.');return;}
        blade?.stop(cur);
        finishTracks();
        driving=false;car.v=0;document.body.classList.remove('driving');engine.stop();releasePedals();showControls();
        st.trailer.hitched=car.hitched;save();render(true);
        return exitAt;
    }
    function hitch(){
        if(!driving||car.hitched)return;
        car.hitched=true;st.trailer.hitched=true;towTrailer();springP.ready=false;save();
        message('Прицеп прицеплен. Проезжай мимо мусора у дорог — он сам грузится в прицеп. Разгрузка на свалке у дороги на «Ольховая слобода».');
    }
    function unhitch(){if(!car.hitched)return;car.hitched=false;st.trailer.hitched=false;save();message('Прицеп отцеплен.');}
    function pourBag(){
        const room=R.capacity-st.load.length;if(room<=0){message('Прицеп полный. Вези на свалку.');return;}
        const b=litter?.takeBag?.()||[];
        st.load.push(...b.slice(0,room));save();showCargo();
        message('Мешок высыпан в прицеп · в прицепе '+st.load.length+'/'+R.capacity+'.');
    }

    // ---------- что показывать на кнопках ----------
    function near(p,o,r){return Math.hypot(p.x-o.x,p.z-o.z)<r;}
    // Своя машина рядом с жителем (ближайшая), или null.
    let choice=null,choiceTarget=null;
    const tractorCard=document.querySelector('#find-tractor small');
    function offer(k){
        if(driving||!resident||api.canBoard?.()===false)return;
        const v=st[k],m=machines[k];
        if(!v.owned){openShop();return;}
        choice=k;choiceTarget=null;
        if(!near(resident.position,v,m.len/2+1.8)){
            const off=side(v.yaw,-(m.width/2+.7));
            choiceTarget=api.walkTo?.(v.x+off.x,v.z+off.z);
        }
        render(true);
    }
    function nearest(){
        const p=resident?.position;if(!p)return null;
        let best=null,bd=Infinity;
        for(const k in machines){const o=st[k],r=machines[k].len/2+1.8,d=Math.hypot(p.x-o.x,p.z-o.z);if(o.owned&&d<r&&d<bd){bd=d;best=k;}}
        return best;
    }
    function render(force){
        if(tractorCard){
            const label=st.tractor.owned?'Подойти и сесть':'Магазин';
            if(tractorCard.textContent!==label)tractorCard.textContent=label;
        }
        if(force)lastKey='#';
        const p=resident?.position;if(!p)return;
        const list=[];
        if(driving){
            list.push({label:'⬅ Выйти'+(touchUI?'':' (E)'),run:()=>api.onExit?.(exit())});
            if(T.trailer&&st.trailer.owned&&!car.hitched){
                const h=hitchPoint(),t=tonguePoint();
                if(Math.hypot(h.x-t.x,h.z-t.z)<2.5)list.push({label:'🔗 Прицепить прицеп',main:true,run:hitch});
            }
            if(towing()&&Math.abs(car.v)<.3)list.push({label:'Отцепить прицеп',run:unhitch});
        }else{
            if(api.canBoard?.()===false){choice=null;setActions([]);return;}
            const atDealer=near(p,D,7);
            if(choice&&!near(p,st[choice],machines[choice].len/2+1.8)&&(!choiceTarget||choiceTarget!==api.currentTarget?.())){
                if(choiceTarget&&!api.currentTarget?.())message('Путь закрыт. Подойди к технике поближе.');
                choice=null;
            }
            const k=choice||nearest();
            if(k&&!near(p,st[k],machines[k].len/2+1.8)){
                list.push({label:k==='tractor'?'🚜 Иду к трактору…':'🏗 Иду к погрузчику…',run:()=>offer(k)});
            }else if(k)list.push({label:(k==='jcb'?'🏗 Сесть в погрузчик':'🚜 Сесть в трактор')+(touchUI?'':' (E)'),main:true,run:()=>enter(k)});
            if(st.trailer.owned&&(litter?.bag||0)>0&&near(p,st.trailer,3.5))list.push({label:'🗑 Высыпать мешок в прицеп',run:pourBag});
            if(atDealer&&(!st.tractor.owned||!st.jcb.owned||!st.trailer.owned||blade&&!blade.owned))list.push({label:'🛒 Сельхозтехника',run:openShop});
        }
        setActions(list);
    }

    // ---------- звук мотора и гудок (синтез, без файлов) ----------
    // Мотор: низкое «тарахтение» (пила + меандр через фильтр); газ — выше и громче.
    const engine=(()=>{
        let ctx=null,osc=null,osc2=null,gain=null,filter=null;
        const audio=()=>{ctx=ctx||new (globalThis.AudioContext||globalThis.webkitAudioContext)();ctx.resume?.();return ctx;};
        return {
            start(){
                try{
                    audio();
                    gain=ctx.createGain();gain.gain.value=0;filter=ctx.createBiquadFilter();filter.type='lowpass';filter.frequency.value=300;
                    osc=ctx.createOscillator();osc.type='sawtooth';osc2=ctx.createOscillator();osc2.type='square';
                    osc.frequency.value=30;osc2.frequency.value=15;
                    osc.connect(filter);osc2.connect(filter);filter.connect(gain);gain.connect(ctx.destination);
                    osc.start();osc2.start();gain.gain.setTargetAtTime(.05,ctx.currentTime,.3);
                }catch{}
            },
            set(speed,push){
                if(!osc)return;const t=ctx.currentTime,load=Math.min(1,speed*.7+push*.45);
                osc.frequency.setTargetAtTime(30+load*34,t,.18);osc2.frequency.setTargetAtTime(15+load*17,t,.18);
                filter.frequency.setTargetAtTime(280+push*260,t,.2);gain.gain.setTargetAtTime(.032+load*.035,t,.2);
            },
            horn(){
                try{
                    audio();const t=ctx.currentTime,g=ctx.createGain(),f=ctx.createBiquadFilter();f.type='lowpass';f.frequency.value=1800;
                    g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(.09,t+.03);g.gain.setValueAtTime(.09,t+.42);g.gain.linearRampToValueAtTime(0,t+.5);
                    for(const hz of [392,494]){const o=ctx.createOscillator();o.type='square';o.frequency.value=hz;o.connect(f);o.start(t);o.stop(t+.52);}
                    f.connect(g);g.connect(ctx.destination);
                }catch{}
            },
            stop(){if(!osc)return;const o1=osc,o2=osc2,g=gain;g.gain.setTargetAtTime(0,ctx.currentTime,.15);setTimeout(()=>{try{o1.stop();o2.stop();g.disconnect();}catch{}},700);osc=osc2=gain=null;}
        };
    })();

    // ---------- дым из выхлопной трубы ----------
    // Верх трубы ищем по модели (самая высокая точка). Клубы серые, растут и тают;
    // на газу дыма больше и он темнее.
    // У погрузчика выше всех стрела экскаватора, поэтому его трубу ставим вручную (справа перед кабиной).
    bodies.tractor.userData.exhaust=new THREE.Vector3(0,2.5,.7);
    bodies.jcb.userData.exhaust=new THREE.Vector3(.3,2.3,.55);
    bodies.tractor.userData.findPipe=()=>{
        const b=bodies.tractor,exhaust=b.userData.exhaust;
        let best=-Infinity;const v=new THREE.Vector3();b.updateMatrixWorld(true);
        const inv=new THREE.Matrix4().copy(b.matrixWorld).invert();
        b.traverse(m=>{
            if(!m.isMesh)return;const pos=m.geometry.attributes.position;
            for(let i=0;i<pos.count;i+=7){v.fromBufferAttribute(pos,i).applyMatrix4(m.matrixWorld).applyMatrix4(inv);if(v.y>best){best=v.y;exhaust.copy(v);}}
        });
    };
    if(blade)blade.park(bodies.tractor,machines.tractor.len/2+.55);
    // Tyres compact the ground, never the paving. Only the rear axle and
    // trailer leave a detailed tread so the front axle cannot double-print.
    let tracks,softness=0,rutClock=0,unsavedTracks=false;
    let gripClock=0,gripTarget=0;
    function sampleGrip(dt){
        if(!earth?.wheelSoftness)return;
        // Sample the actual drive axle. Do not use a dry strip between ruts.
        if((gripClock-=dt)<=0){
            gripClock=.10;
            const s=Math.sin(cur.yaw),c=Math.cos(cur.yaw),[w,,along]=farmAxles[T.kind].rear;
            const x=cur.x+along*s,z=cur.z+along*c;
            gripTarget=.5*(earth.wheelSoftness(x+c*w,z-s*w)+earth.wheelSoftness(x-c*w,z+s*w));
        }
        softness+=(gripTarget-softness)*(-Math.expm1(-dt*5));
    }
    let spray;
    function splash(x,z,yaw,side,speed,amount){
        spray??=tyreSpray(THREE,scene,puffTex);
        spray.emit(x,ground(x,z)+.045,z,yaw,side,speed,amount);
    }
    const trail=wheelTrail(earth,(a,b)=>{
        tracks??=createTyreTracks(THREE,scene,ground,earth);
        tracks.append(a,b);
    },splash);
    function finishTracks(){
        if(earth?.rutCommit()||unsavedTracks)earth.save();
        trail.reset();gripClock=gripTarget=rutClock=softness=0;unsavedTracks=false;
    }
    function axle(o,geometry,half,load){
        const [width,,along]=geometry;
        const mask=o===st.trailer?springP.mask:springs[st.drive].mask;
        const offset=geometry===farmAxles[T.kind].front?2:0;
        const s=Math.sin(o.yaw),c=Math.cos(o.yaw);
        for(const side of [-1,1]){
            const id=along+':'+side;
            if(!(mask&(1<<(offset+(side>0?1:0))))){trail.lift(id);continue;}
            const x=o.x+along*s+side*width*c,z=o.z+along*c-side*width*s;
            trail.wheel(id,x,z,o.yaw,half,load,car.v<0?-1:1,side,car.v);
        }
    }
    function ruts(dt,dist){
        if(!earth?.wheelSoftness||!dist&&!rutClock)return;
        if(dist>0){
            const load=(T.loader?1.22:1)*(1+.35*car.slip);
            axle(cur,farmAxles[T.kind].front,0,.68*load);
            axle(cur,farmAxles[T.kind].rear,T.loader?.23:.26,load);
            if(towing())axle(st.trailer,farmAxles.trailer.rear,.14,.6+.4*st.load.length/R.capacity);
        }
        if((rutClock+=dt)>1.5||!dist&&rutClock>0){
            rutClock=0;
            if(earth.rutCommit())unsavedTracks=true;
        }
    }
    window.addEventListener('pagehide',()=>{if(driving)finishTracks();});
    function rollWheels(distance,driveDistance,slip,trailerDistance,trailerTurn){
        const axles=farmAxles[T.kind],steer=-Math.tan(car.steer);
        const curvature=steer/(axles.front[2]-axles.rear[2]);
        for(const w of tractor.userData.wheels||[]){
            // Inner and outer tyres follow different arcs. The driven axle
            // can slip in mud; the free front tyres keep rolling on the path.
            const distanceAtHub=w.x===undefined?distance/(1-slip):
                driveDistance*Math.hypot(1-curvature*w.x,w.front?steer:0)/(w.front?1:1-slip);
            w.o.rotation.x+=distanceAtHub/w.r;
        }
        if(towing())for(const w of trailer.userData.wheels||[]){
            w.o.rotation.x+=(trailerDistance-w.x*trailerTurn)/w.r;
        }
    }
    const puffTex=(()=>{const c=document.createElement('canvas');c.width=c.height=64;const g=c.getContext('2d');
        const r=g.createRadialGradient(32,32,2,32,32,30);r.addColorStop(0,'rgba(255,255,255,.9)');r.addColorStop(1,'rgba(255,255,255,0)');
        g.fillStyle=r;g.fillRect(0,0,64,64);const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;return t;})();
    const puffs=[];
    for(let i=0;i<26;i++){
        const sp=new THREE.Sprite(new THREE.SpriteMaterial({map:puffTex,color:0x777777,transparent:true,depthWrite:false,opacity:0}));
        sp.visible=false;sp.userData={life:0,max:1,vx:0,vy:0,vz:0};root.add(sp);puffs.push(sp);
    }
    let puffClock=0,puffNext=0;
    const pipeW=new THREE.Vector3();
    function smoke(dt,push){
        puffClock+=dt;
        const every=driving?(push>.3?.07:.32):Infinity;
        if(puffClock>every){
            puffClock=0;
            const sp=puffs[puffNext++%puffs.length];
            pipeW.copy(tractor.userData.exhaust);pipeW.y+=.05;tractor.localToWorld(pipeW);
            sp.position.copy(pipeW);sp.visible=true;
            const u=sp.userData;u.life=0;u.max=push>.3?1.6:2.3;u.vx=(Math.random()-.5)*.25-Math.sin(cur.yaw)*car.v*.25;u.vz=(Math.random()-.5)*.25-Math.cos(cur.yaw)*car.v*.25;u.vy=.9+Math.random()*.4;
            sp.material.color.setScalar(push>.3?.32:.6);u.dark=push>.3;
        }
        for(const sp of puffs){
            if(!sp.visible)continue;const u=sp.userData;u.life+=dt;
            if(u.life>=u.max){sp.visible=false;continue;}
            const k=u.life/u.max;
            sp.position.x+=u.vx*dt;sp.position.y+=u.vy*dt*(1-k*.6);sp.position.z+=u.vz*dt;
            sp.scale.setScalar(.4+k*(u.dark?1.9:1.4));sp.material.opacity=(u.dark?.75:.5)*(1-k)*Math.min(1,u.life*8);
        }
    }

    // ---------- каждый кадр ----------
    let grabTold=0,saveClock=0;
    function update(dt,res,input){
        resident=res;
        clock+=dt;
        let moved={dx:0,dz:0};
        if(driving){
            // Педали и руль на экране + джойстик/клавиши (W A S D, стрелки) на компьютере.
            const throttle=(pedals.gas?1:0)-(pedals.brake?1:0)+input.forward;
            const steer=pedals.steer+input.right;
            const steps=Math.max(1,Math.ceil(dt*60));
            // Считаем путь каждого шага до остановки и смены направления.
            for(let i=0;i<steps;i++){
                if(throttle||car.v)sampleGrip(dt/steps);
                const oldX=st.trailer.x,oldZ=st.trailer.z,oldYaw=st.trailer.yaw;
                const step=drive(dt/steps,throttle,steer,pedals.hand);
                suspension(cur,farmAxles[T.kind],springs[st.drive],dt/steps);
                if(towing())suspension(st.trailer,farmAxles.trailer,springP,dt/steps);
                moved.dx+=step.dx;moved.dz+=step.dz;
                const distance=Math.hypot(step.dx,step.dz);
                if(distance){
                    const turn=wrap(st.trailer.yaw-oldYaw),a=oldYaw+turn*.5;
                    const pulled=(st.trailer.x-oldX)*Math.sin(a)+(st.trailer.z-oldZ)*Math.cos(a);
                    rollWheels(Math.sign(car.v)*distance,step.driveDistance,car.slip,pulled,turn);
                }
                // Wheel rotation includes slip. Only the actual axle trajectory leaves a rut.
                ruts(dt/steps,distance);
            }
            const push=Math.abs(car.v)<R.maxSpeed*.95&&throttle?Math.abs(throttle):0;
            engine.set(Math.min(1,Math.abs(car.v)/R.maxSpeed),push);
            // Покачивание корпуса: разгон — нос вверх, тормоз — нос вниз, поворот — крен наружу.
            const lat=car.v*car.yawRate;
            const k=-Math.expm1(-dt*6);
            sway.pitch+=(Math.max(-.05,Math.min(.05,-car.accel*.008))-sway.pitch)*k;
            sway.roll+=(Math.max(-.06,Math.min(.06,lat*.012))-sway.roll)*k;
            // мотор чуть трясёт трактор, после удара — сильнее
            car.shake=Math.max(0,car.shake-dt*2.5);
            const rumble=.004+.01*push+.05*car.shake;
            sway.y=Math.sin(clock*90)*rumble*.5;sway.pitch+=Math.sin(clock*71)*rumble*.15;
            smoke(dt,push);
            speedo.hidden=false;speedo.textContent=(T.loader?'🏗 ':'🚜 ')+Math.round(Math.abs(car.v)*3.6)+' км/ч'+(towing()?' · прицеп '+st.load.length+'/'+R.capacity:'')+(blade?.level>=0?(T.loader?' · ковш ':' · лопата ')+(blade.load>=.05?blade.load.toFixed(1).replace('.',',')+' м³':T.loader?'пустой':'пустая'):'');
            // Мусор у дороги грузится в прицеп сам.
            if(springP.mask&&towing()&&litter?.grabNear&&st.load.length<R.capacity){
                const got=[...litter.grabNear(cur.x,cur.z,3,R.capacity-st.load.length),
                    ...litter.grabNear(st.trailer.x,st.trailer.z,3,R.capacity-st.load.length)];
                if(got.length){st.load.push(...got);save();showCargo();message('В прицеп: +'+got.length+' · всего '+st.load.length+'/'+R.capacity+(st.load.length>=R.capacity?'. Прицеп полный, вези на свалку!':''));}
            }
            // Свалка: прицеп разгружается.
            if(towing()&&st.load.length&&litter?.dump){
                const d=litter.dump,g=litter.gate?.();
                const atDump=Math.hypot(st.trailer.x-d.x,st.trailer.z-d.z)<Math.max(d.w,d.d)/2+1||(g&&Math.hypot(st.trailer.x-g.x,st.trailer.z-g.z)<4);
                if(atDump&&Math.abs(car.v)<2.5){const n=st.load.length;if(litter.deliverLoad(n)){st.load=[];save();showCargo();}}
            }
            if((saveClock+=dt)>1){saveClock=0;save();}
        }else{speedo.hidden=true;sway.y=sway.pitch=sway.roll=0;smoke(dt,0);}
        if(clock>.25||driving){if(!driving)clock=0;render();}
        spray?.update(dt);
        tracks?.refresh();
        place(dt);
        if(!driving||(springs[st.drive].mask&12))blade?.update(dt,cur,tractor,car.v,driving);
        if(blade&&T.kind!=='tractor')blade.park(bodies.tractor,machines.tractor.len/2+.55);
        return moved;
    }
    // Где сидит житель: сиденье трактора в мире.
    let respond=driverResponse();
    const seatV=new THREE.Vector3();
    function seat(height=1.9){
        // The scanned wheel and seat are off centre. Bring shorter drivers
        // forward on the seat so both palms can reach a full turn.
        const slide=T.loader?0:.02+Math.max(0,Math.min(.11,(1.9-height)*.27));
        seatV.set(T.loader?T.seat.x:-.06,T.seat.y,T.seat.z+slide);tractor.localToWorld(seatV);
        const sp=springs[st.drive];
        return {x:seatV.x,z:seatV.z,y:seatV.y,yaw:cur.yaw,pitch:sp.pitch+sway.pitch,roll:sp.roll+sway.roll,
            roadY:seatV.y-sway.y,steer:car.steer,accel:car.accel,lateral:car.v*car.yawRate,loader:!!T.loader};
    }
    // Нажали на трактор/прицеп/табличку пешком — то же, что кнопка.
    function tap(ray){
        if(driving)return false;
        const hit=ray.intersectObjects([...Object.values(bodies),trailer,sign],true)[0];
        if(!hit||hit.distance>40)return false;
        let o=hit.object;while(o&&!o.userData.vehicle&&o!==sign)o=o.parent;
        const k=o?.userData?.vehicle;
        if(o===sign||machines[k]&&!st[k].owned||!st.trailer.owned&&o===trailer){openShop();return true;}
        if(machines[k]){offer(k);return true;}
        if(o===trailer){message(st.load.length?'В прицепе '+st.load.length+' из '+R.capacity+'. Вези на свалку за городом.':'Прицеп пустой. Прицепи его к трактору.');return true;}
        return false;
    }
    const grip=farmDriverGrip(THREE);
    function poseDriver(person,dt=1/60){
        const s=seat(person.height);
        poseTractorDriver(person,s,respond(s,dt),dt,()=>grip(person,tractor,!!T.loader,car.steer));
    }
    api={update,seat,poseDriver,tap,offer,enter,exit,openShop,
        get contactMask(){return springs[st.drive].mask;},
        get driving(){return driving;},get speed(){return car.v;},get shake(){return car.shake;},get hitched(){return car.hitched;},
        get state(){return st;},rules:R,objects:{tractor:bodies.tractor,jcb:bodies.jcb,trailer,sign},blade,select,get machine(){return st.drive;},
        // для проверки: поместится ли трактор, высота земли
        fits:(x,z,yaw)=>clear({x,z,yaw},T.len,T.width),heightAt:ground,
        // для проверки: поставить трактор (и прицеп за ним) в точку
        put(x,z,yaw){cur.x=x;cur.z=z;cur.yaw=yaw;if(towing())towTrailer();save();place();}};
    return api;
}
