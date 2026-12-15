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
    const loader=kind==='jcb',rim=farmRims[kind],steering=new THREE.Group();
    if(rim){
        steering.name='steeringWheel';
        steering.position.set(rim.x,rim.y,rim.z);
        const axis=new THREE.Vector3(0,-Math.sqrt(1-rim.up**2),rim.up);
        body.userData.turnRim=angle=>steering.quaternion.setFromAxisAngle(axis,angle*farmRimTurn);
        body.userData.rim=steering;body.add(steering);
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
                // The JCB stalks at either side of the column stay on the dash.
                if(loader&&depth<-.022&&Math.abs(x)>.165){faces[5].push(a,b,c);continue;}
                if(depth>-(loader?.031:.04)&&depth<.04&&d2<(rim.r+.05)**2){
                    faces[4].push(a,b,c);
                    continue;
                }
            }
            faces[5].push(a,b,c);
        }
        for(let i=0;i<5;i++){
            if(!faces[i].length)continue;
            const part=new THREE.BufferGeometry();
            for(const [key,attr] of Object.entries(geo.attributes))part.setAttribute(key,attr);
            part.setIndex(faces[i]);
            const pivot=i===4?steering:wheels[i].o;
            const tyre=new THREE.Mesh(part,mesh.material);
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
        rigAxleJoints(THREE,body,wheels,loader);
        if(!loader)fitFarmFootrests(THREE,body);
        finishFarmTyres(THREE,wheels,loader);
    }
    return wheels;
}

// The original scan has bare running boards well below the seated feet.
// Build two ribbed footrests in the clear space beside the transmission.
const farmRest={x:.345,y:1,z:-.235};
function fitFarmFootrests(THREE,body){
    const pads=new THREE.InstancedMesh(new THREE.BoxGeometry(),
        new THREE.MeshStandardMaterial({color:0x493d37,roughness:.8,metalness:.36}),16);
    pads.name='footrests';pads.receiveShadow=pads.castShadow=true;
    const {x,y,z}=farmRest,pose=new THREE.Object3D();
    let index=0;
    for(const side of [-1,1]){
        const part=(dy,dz,w,h,d)=>{
            pose.position.set(side*x,y+dy,z+dz);pose.scale.set(w,h,d);
            pose.updateMatrix();pads.setMatrixAt(index++,pose.matrix);
        };
        part(-.023,0,.183,.032,.31);
        for(const offset of [-.09,.09])part(-.154,offset,.047,.244,.044);
        for(let i=-2;i<=2;i++)part(-.006,i*.057,.169,.012,.018);
    }
    body.add(pads);
}

// A telescoping shaft ends in a flanged hub. Both parts share one turned
// profile and draw call. The shaft follows suspension travel, the sleeve
// turns with the rim so its outer lip stays recessed inside the wheel.
function rigAxleJoints(THREE,body,wheels,loader){
    const profile=[[0,0],[.62,0],[.68,.04],[.68,.58],[.74,.61],[.74,.66],
        [.69,.68],[.69,.77],[.94,.79],[1,.83],[1,.95],[.95,1],[0,1]];
    const shape=new THREE.LatheGeometry(profile.map(([r,h])=>new THREE.Vector2(r,h)),20);
    const metal=new THREE.MeshStandardMaterial({color:loader?0x443f36:0x503932,roughness:.63,metalness:.42});
    const links=new THREE.InstancedMesh(shape,metal,9);
    links.name='axleLinks';
    links.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    links.boundingSphere=new THREE.Sphere(new THREE.Vector3(),3);
    links.castShadow=links.receiveShadow=true;
    body.add(links);
    const up=new THREE.Vector3(0,1,0),axis=new THREE.Vector3(),pose=new THREE.Object3D();
    function section(i,r,length){
        pose.scale.set(r,length,r);
        pose.quaternion.setFromUnitVectors(up,axis.normalize());
        pose.updateMatrix();links.setMatrixAt(i,pose.matrix);
    }
    // Seal the column where the original steering ring was detached.
    const rim=farmRims[body.userData.vehicle];
    axis.set(0,Math.sqrt(1-rim.up**2),-rim.up);
    pose.position.set(rim.x,rim.y,rim.z).addScaledVector(axis,-.12);
    section(8,loader?.037:.048,.12);
    body.userData.updateLinks=()=>{
        for(let i=0;i<wheels.length;i++){
            const w=wheels[i],sign=Math.sign(w.x);
            pose.position.set(w.x*.37,w.y,w.z);
            axis.subVectors(w.o.position,pose.position);
            section(i,w.front?.092:.125,axis.length());
            const depth=loader?(w.front?.17:.205):(w.front?.185:.235);
            axis.set(sign,0,0).applyQuaternion(w.o.quaternion);
            pose.position.copy(w.o.position).addScaledVector(axis,-depth);
            section(i+4,w.r*(w.front?.32:.54),depth*.84);
        }
        links.instanceMatrix.needsUpdate=true;
    };
    body.userData.updateLinks();
}

// Project wear and the two witness marks in wheel coordinates directly on
// the indexed tyre. No floating boxes, depth fighting or per-frame uploads.
// Scanned tread and separately modelled lugs use the same hub transform.
function finishFarmTyres(THREE,wheels,loader){
    for(const w of wheels){
        w.coating={value:0};
        w.o.updateWorldMatrix(true,true);
        const inv=w.o.matrixWorld.clone().invert();
        const scale=new THREE.Matrix4().makeScale(Math.sign(w.x)/w.r,1/w.r,1/w.r);
        w.o.traverse(mesh=>{
            if(!mesh.isMesh)return;
            const local=new THREE.Matrix4().multiplyMatrices(inv,mesh.matrixWorld).premultiply(scale);
            const mat=mesh.material=mesh.material.clone();
            mat.customProgramCacheKey=()=>loader?'loader-tyre-v3':'tractor-tyre-v3';
            mat.onBeforeCompile=shader=>{
                shader.uniforms.hubFromMesh={value:local};
                shader.uniforms.mudLoad=w.coating;
                shader.vertexShader='uniform mat4 hubFromMesh;varying vec3 hubPoint;\n'+shader.vertexShader
                    .replace('#include <begin_vertex>',`#include <begin_vertex>
                        hubPoint=(hubFromMesh*vec4(position,1.)).xyz;`);
                shader.fragmentShader='uniform float mudLoad;varying vec3 hubPoint;\n'+shader.fragmentShader
                    .replace('#include <color_fragment>',`#include <color_fragment>
                        float radius=length(hubPoint.yz);
                        float tyre=smoothstep(.68,.79,radius);
                        float tread=smoothstep(.9,.99,radius);
                        float stripe=dot(hubPoint.yz,vec2(-.21823,.97590));
                        float edge=max(abs(radius-.81)-.068,min(abs(hubPoint.z)-.058,abs(stripe)-.026));
                        float paint=(1.-smoothstep(-.012,.012,edge))*step(.6,hubPoint.y)*step(.105,hubPoint.x);
                        float soil=max(0.,dot(hubPoint.yz,vec2(.70,-.71))-.48);
                        vec3 rubber=diffuseColor.rgb*${loader?'0.89':'0.66'}+vec3(.015,.016,.017)+.021*tread;
                        rubber+=vec3(.24,.135,.06)*soil*(.28+.72*tread);
                        diffuseColor.rgb=mix(diffuseColor.rgb,rubber,tyre);
                        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.64,.43,.16),paint*.89);
                        // Fixed to the tyre, never to screen or world coordinates.
                        float flecks=sin(dot(hubPoint,vec3(45.,-17.,62.)))*sin(46.*hubPoint.y+13.*hubPoint.z);
                        float crust=.5+.21*flecks+.19*sin(32.*stripe+5.*flecks);
                        float coating=tyre*smoothstep(.44,1.34,mudLoad*(.44+.44*tread)+crust*.69)*min(1.,mudLoad*4.);
                        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.145,.072,.032)*(.65+.86*crust),coating*.74);`)
                    .replace('#include <emissivemap_fragment>',`#include <emissivemap_fragment>
                        totalEmissiveRadiance*=1.-.76*tyre;`);
            };
        });
    }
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
    const {body,joints:j}=person;
    const v=(...coords)=>new THREE.Vector3(...coords);
    body.position.set(s.x,s.y,s.z);
    body.rotation.set(-s.pitch,s.yaw+Math.PI,-s.roll,'YXZ');
    person.play('sit',24,dt,undefined,true);
    const scale=person.height/1.76;
    // Bind-space ankle to sole, measured on the four seated rigs.
    const sole=(person.model==='lina'?.09:person.model==='ilya'?.086:.076)*scale;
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
        const foot=j['foot'+side];
        const pedal=s.loader||s.tipper?seat(sign*.205,-.315*scale,-.425*scale):
            seat(sign*farmRest.x+s.seatX,farmRest.y+sole-s.seatY,s.seatZ-farmRest.z+.06);
        fitLimb(j['thigh'+side],j['shin'+side],foot,pedal.sub(foot.getWorldPosition(v())),local(sign*.58,.5,-1));
    }
    gripRim();
}

function farmDriverGrip(THREE){
    const point=new THREE.Vector3(),axis=point.clone(),approach=point.clone(),pole=point.clone();
    // Use the visible rim as the parent frame, including steering, pitch
    // and roll. There is no second angle to drift out of sync with the wheel.
    return (person,chassis)=>{
        const wheel=chassis.userData.rim;
        if(!wheel||!person.grip)return;
        wheel.updateWorldMatrix(true,false);
        const {r,up}=farmRims[chassis.userData.vehicle],forward=Math.sqrt(1-up*up);
        const c=Math.cos(-.12),s=Math.sin(-.12);
        for(const side of ['l','r']){
            const sign=side==='l'?1:-1;
            point.set(sign*r*c,r*s*up,r*s*forward).applyMatrix4(wheel.matrixWorld);
            axis.set(-sign*s,c*up,c*forward).transformDirection(wheel.matrixWorld);
            approach.set(-sign*.48,-forward,up).transformDirection(chassis.matrixWorld);
            pole.set(sign*.65,-1,-.5).transformDirection(chassis.matrixWorld);
            person.grip[side].reach(point,axis,approach,pole);
            person.grip[side].close();
        }
    };
}

function mireTraction(drag,spin,lowGear){
    if(lowGear||drag<=.23)return 1;
    const buried=Math.min(1,(drag-.23)/.65);
    return 1-.84*buried*buried*Math.min(1,spin/2.35);
}

// Signed distance and outward normal for a vehicle against a post, rock,
// parked machine or oriented wall. All support radii are in world metres.
function vehicleContact(b,s){
    const c=b.c,t=b.s;
    function part(half,back,front){
        const mid=(front-back)/2,len=(front+back)/2;
        const dx=b.x+t*mid-s.x,dz=b.z+c*mid-s.z;
        const u=dx*c-dz*t,v=dx*t+dz*c;
        if(s.r!==undefined){
            const a=u-Math.max(-half,Math.min(half,u)),d=v-Math.max(-len,Math.min(len,v));
            const dist=Math.hypot(a,d);
            if(dist>1e-7)return {gap:dist-s.r,x:(a*c+d*t)/dist,z:(d*c-a*t)/dist};
            const end=Math.abs(v)-len,side=Math.abs(u)-half>end,sign=Math.sign(side?u:v)||1;
            return side?{gap:Math.abs(u)-half-s.r,x:c*sign,z:-t*sign}:{gap:end-s.r,x:t*sign,z:c*sign};
        }
        const C=s.c??Math.cos(s.rot||0),S=s.s??Math.sin(s.rot||0);
        const parallel=Math.abs(c*C+t*S),cross=Math.abs(c*S-t*C);
        let gap=-Infinity,x=0,z=0;
        function axis(offset,r,a,d){
            const separation=Math.abs(offset)-r;
            if(separation>gap){gap=separation;const sign=Math.sign(offset)||1;x=a*sign;z=d*sign;}
        }
        axis(dx*C-dz*S,s.hw+half*parallel+len*cross,C,-S);
        axis(dx*S+dz*C,s.hd+len*parallel+half*cross,S,C);
        axis(u,half+s.hw*parallel+s.hd*cross,c,-t);
        axis(v,len+s.hd*parallel+s.hw*cross,t,c);
        return {gap,x,z};
    }
    const body=part(b.half,b.back,b.lip?b.front-.65:b.front);
    if(!b.lip)return body;
    const blade=part(b.lip,.36-b.front,b.front);
    return blade.gap<body.gap?blade:body;
}

// Speed along the ground. Gravity acts on the grade between axles, including
// reverse travel. Rolling drag and engine braking increase with speed.
function vehicleSpeed(v,dt,{grade,throttle,want,pull,load,softness,drag,lowGear,brake,driveContact}){
    const dir=Math.sign(v)||Math.sign(throttle),speed=Math.abs(v);
    const down=-9.81*grade*dir/Math.hypot(1,grade);
    if(brake||throttle*dir<0){
        return dir*Math.max(0,speed-dt*Math.max(3.8,8/(1+.22*load)-.48*down))||0;
    }
    if(!throttle&&speed<.10)return 0;
    const resistance=.43+.025*speed*speed+.74*softness+1.9*drag+(lowGear?1.55:0);
    const cap=lowGear?2.3:dir>0?8.4:3.3;
    let change;
    if(!throttle){
        change=down*.78-resistance;
    }else{
        // The gearbox holds its requested speed while it has torque in
        // reserve. Downhill overrun is possible even with the pedal released.
        const target=Math.abs(want),climb=Math.max(0,-down);
        const drive=driveContact?pull/(1+load)-climb*(lowGear?.14:.39):0;
        const overrun=down*.78-resistance-(lowGear?1.9:.8);
        change=Math.max(overrun,Math.min(drive,(target-speed)/dt));
        if(speed>target)change=Math.max(change,-2.3-.55*climb);
        if(!driveContact)change=down*.78-resistance;
    }
    // Never flip into reverse or jump in speed when the range changes.
    return dir*Math.max(0,Math.min(Math.max(cap,speed-4*dt),speed+dt*change))||0;
}

function createTractor(THREE,scene,{ground,collision,litter,shadeMaterial,limit,message,react,coins,pay,earth,smash,hitWall,animals=[],hens,roadSplash}){
    const R=tractorRules,storage='riverside.walk.tractor.v1';
    const wet=(x,z)=>ground(x,z)<(typeof riverLevel==='number'?riverLevel:4.38)+.12;
    // Размеры. Настоящий David Brown 25D совсем маленький (2,9 м), рядом с жителем он смотрелся
    // игрушечным, поэтому трактор увеличен в 1,4 раза (~4 × 2,1 м), прицеп — в 1,45 раза (~3,6 × 2,5 м).
    const TK=1.4,PK=1.45;
    // Базовые машины: старый трактор (к нему прицеп и лопата-отвал) и погрузчик JCB 3CX с ковшом спереди.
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
    // Самосвал создаётся только по вызову из JCB. Старые сохранения
    // не получают новую машину посреди уже застроенного двора.
    if(!okPos(st.tipper)||!st.tipper.owned)st.tipper={owned:false,soil:0};
    if(st.tipper.owned)enableTruck();
    st.drive=st.drive==='tipper'&&st.tipper.owned?'tipper':st.drive==='jcb'&&st.jcb.owned?'jcb':'tractor';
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
            // Колёса: передние поворачиваются рулём, все крутятся по пройденному пути (как у ChatGPT в 13.12, без лишнего).
            try{g.userData.wheels=rigFarmWheels(THREE,g,s,kind);}catch(err){console.warn('wheels',err);}
            g.userData.ready=true;
        });
        return g;
    }
    // У трактора нос модели смотрит в +Z, у прицепа дышло в −X (поворачиваем дышлом в +Z).
    const bodies={tractor:holder('tractor',machines.tractor.url,machines.tractor.scale,0),jcb:holder('jcb',machines.jcb.url,machines.jcb.scale,0)};
    function enableTruck(){
        machines.tipper={kind:'tipper',name:'самосвал',len:tipperSpec.len,width:tipperSpec.width,
            seat:tipperSpec.seat,trailer:false,tipper:true};
        farmAxles.tipper=tipperSpec.axles;
        farmRims.tipper=tipperSpec.rim;
    }
    function addTruck(){
        bodies.tipper=createTipper(THREE);
        root.add(bodies.tipper);
    }
    if(st.tipper.owned)addTruck();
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

    // ---------- поставить машину на землю (наклон по колёсам) ----------
    // Подвеска: высота и наклон догоняют землю плавно (кочки не дёргают корпус), а при разгоне,
    // торможении и в поворотах корпус немного качается — как у настоящего трактора.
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
        const loads=sp.loads??=new Float64Array(4);
        for(let i=0;i<4;i++){
            const x=(i&1?1:-1)*(i<2?bx:fx),z=i<2?bz:fz;
            const px=o.x+x*c+z*s,pz=o.z-x*s+z*c;
            const surface=ground(px,pz),deck=earth?.foundationAt?.(px,pz)?.deck;
            road[i]=deck>surface&&deck-surface<=.85?deck:surface;
        }
        if(sp.atRest&&!reset&&road[0]===previous[0]&&road[1]===previous[1]&&
            road[2]===previous[2]&&road[3]===previous[3])return;
        if(reset||!sp.ready){
            sp.h=(road[0]+road[1]+road[2]+road[3])*.25;
            sp.nose=(road[2]+road[3])*.5-sp.h;
            sp.bank=(road[1]+road[3])*.5-sp.h;
            sp.v=sp.vn=sp.vb=0;loads.fill(1);
            sp.ready=true;
        }else if(dt>0){
            let up=-gravity,nose=0,bank=0;
            for(let i=0;i<4;i++){
                const a=i<2?-1:1,b=i&1?1:-1;
                const stroke=road[i]-sp.h-a*sp.nose-b*sp.bank;
                if(stroke<=-droop){loads[i]=0;continue;}
                // An abrupt ledge is not an infinitely fast moving platform.
                const rise=Math.max(-3,Math.min(3,(road[i]-previous[i])/dt));
                // The tyre absorbs a sharp change in ground velocity. The
                // rebound damper resists extension more than compression.
                const rate=.48*rise-sp.v-a*sp.vn-b*sp.vb;
                const spring=gravity*(1+Math.min(stroke,compression)/droop);
                const force=.25*Math.max(0,spring+rate*(rate>0?11:14));
                loads[i]+=(Math.min(2,4*force/gravity)-loads[i])*(-Math.expm1(-dt*14));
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
            const index=(w.front?2:0)+(w.x>0?1:0);
            w.grounded=!!(sp.mask&(1<<index));
            w.normal=w.grounded?sp.loads[index]:0;
        }
        obj.userData.updateLinks?.();
        obj.userData.turnRim?.(extra&&driving?car.steer:0);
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
    // A broad penumbra under the chassis and a denser core at each contact.
    // The four pads use the same pass as the chassis, even with sun shadows off.
    const contactMaterial=new THREE.ShaderMaterial({
        transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2,
        vertexShader:`attribute float strength;varying vec2 spot;varying float amount;
            void main(){spot=2.*uv-1.;amount=strength;
                gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
        fragmentShader:`varying vec2 spot;varying float amount;
            void main(){float r2=dot(spot,spot);
                gl_FragColor=vec4(.016,.011,.006,amount*(1.-smoothstep(.03,1.,r2)));
                #include <colorspace_fragment>
            }`
    });
    contactMaterial.visible=shadeMaterial?.visible!==false;
    function vehicleShade(vehicle,dimensions){
        const g=new THREE.BufferGeometry();
        g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
        g.setAttribute('position',new THREE.BufferAttribute(new Float32Array(uv.length/2*3),3));
        g.setIndex(indices);
        const strength=new Float32Array(uv.length/2).fill(.61);
        strength.fill(.39,0,count);
        g.setAttribute('strength',new THREE.BufferAttribute(strength,1));
        const shadow=new THREE.Mesh(g,contactMaterial);
        shadow.name='vehicle-contact';shadow.userData.skipSunCast=true;
        root.add(shadow);
        let lastX,lastZ,lastYaw,lastRevision,lastWild,lastMask;
        return o=>{
            shadow.visible=!!vehicle.userData.ready;
            const mask=vehicle===trailer?springP.mask:springs[vehicle.userData.vehicle].mask,wheels=vehicle.userData.wheels||[];
            if(!shadow.visible||(lastMask===mask&&lastX===o.x&&lastZ===o.z&&lastYaw===o.yaw&&lastWild===earth?.wildRevision&&lastRevision===earth?.terrainRevision))return;
            lastWild=earth?.wildRevision;lastRevision=earth?.terrainRevision;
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
            for(const wheel of wheels){
                const size=wheel.grounded?wheel.r*1.66:0,src=pad.attributes.position;
                const angle=o.yaw+wheel.o.rotation.y,c=Math.cos(angle),s=Math.sin(angle);
                for(let i=0;i<src.count;i++){
                    const u=src.getX(i)*size,v=src.getZ(i)*size;
                    const x=wheel.contactX+u*c+v*s,z=wheel.contactZ+v*c-u*s;
                    dest.setXYZ(index++,x-o.x,ground(x,z)-shadow.position.y+.05,z-o.z);
                }
            }
            dest.needsUpdate=true;
            shadow.geometry.computeBoundingSphere();
        };
    }
    const shades={tractor:vehicleShade(bodies.tractor,machines.tractor),jcb:vehicleShade(bodies.jcb,machines.jcb)},shadeTrailer=vehicleShade(trailer,P);
    const springs={tractor:{},jcb:{}},springP={},sway={y:0,pitch:0,roll:0};
    const soilTrailer=createSoilTrailer(THREE,{earth,collision,state:st,trailer,save,message});
    let haul=null;
    function setupTruck(){
        springs.tipper={};
        shades.tipper=vehicleShade(bodies.tipper,machines.tipper);
        haul=createHaul(THREE,{earth,ground,collision,state:st,body:bodies.tipper,save,message});
    }
    if(st.tipper.owned)setupTruck();
    function parked(o,axles,sp,dt){
        if(dt===undefined){suspension(o,axles,sp,0,true);return;}
        const n=Math.ceil(dt*60);
        for(let i=0;i<n;i++){
            suspension(o,axles,sp,dt/n);
            if(sp.atRest)break;
        }
    }
    function runningSuspension(dt){
        const sp=springs[st.drive],air=sp.ready&&!sp.mask,fall=sp.v||0;
        suspension(cur,farmAxles[T.kind],sp,dt);
        if(towing())suspension(st.trailer,farmAxles.trailer,springP,dt);
        if(air&&sp.mask&&fall<-2.2){
            car.shake=Math.min(1,car.shake+(-fall-2.2)*.35);
            if(fall<-4)car.v*=.76;
        }
    }
    function place(dt,advanced=false){
        trailer.visible=true;
        for(const k in bodies){
            const b=bodies[k],o=st[k];
            // некупленный погрузчик тоже стоит у «Сельхозтехники» — на витрине
            b.visible=true;
            if(!advanced||b!==tractor)parked(o,farmAxles[k],springs[k],dt);
            settle(b,o,springs[k],b===tractor?sway:null);
            shades[k](o);
        }
        if(!advanced||!towing())parked(st.trailer,farmAxles.trailer,springP,dt);
        settle(trailer,st.trailer,springP);
        shadeTrailer(st.trailer);
    }

    // Лопата спереди (blade.js): сгребать и ровнять землю.
    // У погрузчика JCB вместо отвала свой ковш (узел «loader» модели), им управляет тот же blade.js.
    const blade=typeof createTractorBlade==='function'&&earth?createTractorBlade(THREE,{earth,ground,message,
        rig:()=>T.loader?{kind:'loader',node:bodies.jcb.getObjectByName('loader'),scale:T.scale,front:T.len/2-.15,width:1.95}:{kind:'blade',front:T.len/2+.55}}):null;

    const rear=createBackhoe(THREE,{scene,earth,collision,body:bodies.jcb,ground,state:st,save,
        receivers:()=>[
            haul&&{body:bodies.tipper,cargo:haul,rim:tipperSpec.bed.top,z:(tipperSpec.bed.front+tipperSpec.bed.rear)*.5,
                available:()=>!haul.busy,name:'Самосвал'},
            {body:trailer,cargo:soilTrailer,rim:soilTrailer.rim,z:soilTrailer.center,
                available:()=>st.trailer.owned&&!st.load.length,name:'Прицеп'}]});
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
            // Fit the end circles inside the bumper, including on a short tractor.
            const f=fwd(o.yaw,Math.sign(k)*Math.min(len*.3,len*.5-width*.42));
            const x=o.x+f.x,z=o.z+f.z;
            if(Math.abs(x)>limit||Math.abs(z)>limit)return false;
            if(collision&&!collision.free(x,z,width*.42))return false;
        }
        const nose=fwd(o.yaw,len*.5);
        if(wet(o.x+nose.x,o.z+nose.z)||wet(o.x-nose.x,o.z-nose.z))return false;
        return true;
    }

    function truckNear(){
        return st.tipper.owned&&Math.hypot(st.jcb.x-st.tipper.x,st.jcb.z-st.tipper.z)<5.4;
    }
    function callTruck(){
        if(!driving||!T.loader||!rear.active||truckNear())return;
        if(rear.phase&&rear.phase!=='opening'){rear.warn('Останови стрелу');return;}
        if(haul?.volume){rear.warn('Сначала разгрузи самосвал');return;}
        // Кузов по правую или левую руку от выносных опор, центр в радиусе
        // поворота стрелы. Проверяем весь прямоугольник и высоту у четырёх колёс.
        const yaw=cur.yaw,back=fwd(yaw,-1.92);
        for(const offset of [2.47,-2.47,2.84,-2.84]){
            const off=side(yaw,offset),o={x:cur.x+off.x+back.x,z:cur.z+off.z+back.z,yaw};
            const heights=[];
            let ok=clear(o,tipperSpec.len,tipperSpec.width);
            for(const x of [-.8,0,.8])for(const z of [-2.3,-1.5,-.75,0,.75,1.5,2.3]){
                const d=side(yaw,x),f=fwd(yaw,z),u=o.x+d.x+f.x,v=o.z+d.z+f.z;
                if(wet(u,v)||collision&&!collision.free(u,v,.43))ok=false;
                heights.push(ground(u,v));
            }
            if(!ok||Math.max(...heights)-Math.min(...heights)>1.12||Math.abs(ground(o.x,o.z)-ground(cur.x,cur.z))>.55)continue;
            Object.assign(st.tipper,o,{owned:true});
            if(!haul){enableTruck();addTruck();setupTruck();}
            place();save();
            return;
        }
        rear.warn('Нужна ровная площадка сбоку');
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
    place();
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
    const wrap=a=>Math.atan2(Math.sin(a),Math.cos(a));
    let bumpTold=0,clock=0,wetTold=0,steepTold=0,foldTold=0;
    // Include implements in front of the chassis, never behind it. The
    // same footprint is used by approaching animals and by the driver.
    function footprintOf(o,trailer=false){
        const plough=!trailer&&T.trailer&&blade?.owned;
        const front=trailer?P.len/2:plough?T.len/2+.65:T.len/2;
        return {x:o.x,z:o.z,c:Math.cos(o.yaw),s:Math.sin(o.yaw),front,
            back:(trailer?P.len:T.len)/2,half:trailer?P.width/2:T.width/2,
            lip:plough?blade.rules.width/2:0};
    }
    function animalGap(b,x,z,r){
        const dx=x-b.x,dz=z-b.z,side=Math.abs(dx*b.c-dz*b.s),along=dx*b.s+dz*b.c;
        const half=b.lip&&along>b.front-.85?b.lip:b.half;
        const u=side-half,v=Math.max(along-b.front,-along-b.back);
        return Math.hypot(Math.max(0,u),Math.max(0,v))+Math.min(0,Math.max(u,v))-r;
    }
    function animalHazard(x,z,r){
        if(!driving||Math.abs(x-cur.x)>18||Math.abs(z-cur.z)>18)return null;
        let b=footprintOf(cur),gap=animalGap(b,x,z,r);
        if(towing()){
            const tow=footprintOf(st.trailer,true),other=animalGap(tow,x,z,r);
            if(other<gap){b=tow;gap=other;}
        }
        const side=(x-b.x)*b.c-(z-b.z)*b.s;
        const along=(x-b.x)*b.s+(z-b.z)*b.c;
        const ahead=along*car.v>0&&Math.abs(side)<Math.max(b.half,b.lip)+r+1.5;
        if(gap>(ahead?2.4+Math.abs(car.v)*1.55:1.45))return null;
        const away=Math.sign(side)||1;
        return {gap,x:b.c*away,z:-b.s*away,urgent:gap<1||Math.abs(car.v)>1};
    }
    // Brake before contact. A second check on the proposed pose also
    // catches a swinging rear corner, a folding trailer or a sudden crossing.
    function animalLimit(o,dir,proposed=null,trailer=false){
        const b=footprintOf(o,trailer),next=proposed&&footprintOf(proposed,trailer);
        let distance=Infinity;
        function scan(list,radius){
            for(const a of list){
                const dx=a.x-o.x,dz=a.z-o.z;
                if(Math.abs(dx)>13||Math.abs(dz)>13)continue;
                const r=radius||a.spec.body+.14;
                if(next){
                    const gap=animalGap(next,a.x,a.z,r);
                    if(gap<.06&&gap<animalGap(b,a.x,a.z,r)-1e-7)return -1;
                }else{
                    const side=Math.abs(dx*b.c-dz*b.s);
                    if(side>(dir>0?Math.max(b.half,b.lip):b.half)+r+.08)continue;
                    const along=(dx*b.s+dz*b.c)*dir;
                    if(along>0)distance=Math.min(distance,along-(dir>0?b.front:b.back)-r);
                }
            }
            return distance;
        }
        if(scan(animals)<0&&next)return -1;
        return hens?scan(hens(),.28):distance;
    }
    let waitingForAnimal=false;
    function animalStop(){
        waitingForAnimal=true;
        const hard=Math.abs(car.v);
        car.v=car.yawRate=0;car.accel=-Math.sign(car.throttle)*Math.min(7,hard*5);
        car.shake=Math.max(car.shake,Math.min(.26,hard*.06));
        return {dx:0,dz:0};
    }
    function bump(text){
        const hard=Math.abs(car.v);
        car.accel=-Math.sign(car.v)*Math.min(12,hard*6);car.yawRate=0;
        // Упёрся медленно (давишь газ в стену) — просто стоим, без тряски и вибрации.
        if(hard<1.2){car.v=0;}
        else{car.v=-Math.sign(car.v)*Math.min(.65,hard*.105);car.shake=Math.min(1,.35+hard*.15);try{navigator.vibrate?.(hard>3?60:30);}catch{}}
        const now=performance.now();if(text&&now-bumpTold>2500){bumpTold=now;message(text);}
    }
    // Ignore separating contacts so a machine can always back out of a
    // pre-existing overlap. The breakable parts have a separate energy test.
    function solidHit(o,next,trailer=false){
        if(!collision?.gather)return null;
        const b=footprintOf(next,trailer),a=footprintOf(o,trailer);
        const radius=Math.hypot(b.front,Math.max(b.half,b.lip))+.8;
        const shapes=collision.gather(b.x-radius,b.z-radius,b.x+radius,b.z+radius);
        let hit=null,sections=null;
        for(const shape of shapes){
            if(shape.breakable&&smash)continue;
            const h=vehicleContact(b,shape);
            if(h.gap>=0)continue;
            const approach=vehicleContact(a,shape).gap-h.gap;
            if(approach<=1e-7)continue;
            if(!hit||h.gap<hit.gap){hit=h;hit.wall=shape.wall;}
            if(shape.wall){
                const side=Math.abs((shape.x-b.x)*b.c-(shape.z-b.z)*b.s);
                (sections??=[]).push({key:shape.wall,approach,side});
            }
        }
        if(hit?.wall)hit.sections=sections;
        return hit;
    }
    let scraping=0;
    function deflect(o,next,hit,dt){
        const dx=next.x-o.x,dz=next.z-o.z,normal=dx*hit.x+dz*hit.z;
        const tangent=dx*hit.z-dz*hit.x,speed=Math.abs(car.v);
        if(Math.abs(tangent)<.55*speed*dt)return false;
        // Slide along the tangent, gradually pointing the nose parallel.
        const yaw=Math.atan2(hit.z,-hit.x)+(tangent*car.v<0?Math.PI:0);
        next.yaw=o.yaw+Math.max(-dt*1.4,Math.min(dt*1.4,wrap(yaw-o.yaw)));
        next.x=o.x+tangent*hit.z;next.z=o.z-tangent*hit.x;
        if(solidHit(o,next)){
            next.yaw=o.yaw;
            if(solidHit(o,next))return false;
        }
        if(!scraping){
            car.shake=Math.max(car.shake,Math.min(.48,Math.abs(normal)/dt*.085));
            car.v=Math.sign(car.v)*Math.min(speed,Math.abs(tangent)/dt);
        }
        car.v*=Math.exp(-dt*.8);
        car.yawRate=(next.yaw-o.yaw)/dt;scraping=.12;
        return true;
    }
    function offRoad(o,len,width){
        const c=Math.abs(Math.cos(o.yaw)),t=Math.abs(Math.sin(o.yaw));
        if(Math.abs(o.x)+(width*c+len*t)*.5>limit||Math.abs(o.z)+(width*t+len*c)*.5>limit)return true;
        const f=fwd(o.yaw,len*.5);
        if(wet(o.x+f.x,o.z+f.z)||wet(o.x-f.x,o.z-f.z))return true;
        return collision&&!collision.gather&&!clear(o,len,width);
    }
    let crashTold=0;
    function impact(o,next,dt,trailer=false){
        const speed=Math.abs(car.v);
        if(!smash||speed<.001||dt<=0)return false;
        const a=footprintOf(o,trailer),b=footprintOf(next,trailer),sign=Math.sign(car.v);
        const mass=trailer ? .65+.5*trailerLoad() : T.tipper ? 1.75+haul.volume/haul.capacity : T.loader?1.45:1;
        const distance=Math.hypot(next.x-o.x,next.z-o.z);
        const dx=distance>1e-6?(next.x-o.x)/distance:b.s*sign;
        const dz=distance>1e-6?(next.z-o.z)/distance:b.c*sign;
        const radius=Math.hypot(b.front,Math.max(b.half,b.lip))+.15;
        let blocked=false,hit=0,remaining=.5*mass*speed*speed;
        function contact(x,z,hx,hz,threshold){
            const part={x,z,hw:hx,hd:hz,c:1,s:0};
            const gap=vehicleContact(b,part).gap;
            if(gap>0)return 0;
            const closing=(vehicleContact(a,part).gap-gap)/dt;
            if(closing<.001)return 0;
            const required=threshold*threshold*.36;
            if(closing*Math.sqrt(mass)<threshold||remaining<required){blocked=true;return 0;}
            remaining-=required;
            hit=Math.max(hit,closing);
            return closing;
        }
        const damage=smash(b.x,b.z,radius,dx,dz,speed,contact);
        const {fences=0,stakes=0,work=fences*.68}=damage||{};
        if(fences||stakes){
            // Energy spent breaking panels, with less kick from a light post.
            const resistance=(work+stakes*.14)/mass;
            car.v=sign*Math.sqrt(Math.max(0,speed*speed-2*resistance));
            car.shake=Math.min(1,car.shake+Math.min(.65,hit*.13)*Math.min(1,resistance*1.8));
            const now=performance.now();
            if(fences&&now-crashTold>3000){
                crashTold=now;message('Сломан забор. Новый можно поставить в «Предметы → Ферма → Забор».');
                try{navigator.vibrate?.(Math.min(85,hit*15));}catch{}
            }
        }
        return blocked;
    }
    // Each wheel sees its own surface. A wheel in the ditch should not
    // make the other side spin, nor should a lifted wheel churn the soil.
    let softness=0,drag=0,spin=0,lowGear=false;
    function trailerLoad(){return Math.max(st.load.length/R.capacity,soilTrailer.volume/soilTrailer.capacity);}
    function gripStep(dt,throttle,hand){
        if(!earth?.wheelSoftness)return;
        const power=hand||car.v*throttle<-.05?0:Math.min(1,Math.abs(throttle));
        const cargo=T.tipper ? .24*haul.volume/haul.capacity : towing() ? .1+.19*trailerLoad() : 0;
        let weight=0,total=0,resistance=0;
        spin=0;
        for(const w of tractor.userData.wheels||[]){
            w.scrub=0;
            if(!w.grounded||w.contactX===undefined){w.soil=0;continue;}
            const soft=earth.wheelSoftness(w.contactX,w.contactZ);
            const depth=soft?earth.rutAt(w.contactX,w.contactZ):0;
            const wet=Math.max(0,(soft-.54)/.46);
            const channel=Math.min(1,depth/.18);
            const bog=wet*(.25+.75*channel);
            const mass=(w.front?.68:1+cargo)*w.normal;
            weight+=mass;total+=soft*mass;resistance+=mass*bog;
            w.soil=wet;
            if(w.front)continue;
            // Relative tread velocity in m/s. Easing off the throttle lets
            // the tyre bite again, even in an already compacted trench.
            const torque=Math.max(0,(power-.24)/.76)*(lowGear?.36:1);
            const launch=1/(1+Math.abs(car.v)*.58);
            // Soil which supports the tyre without sinking has static grip.
            // Demand rises in a rut or when an axle is unloaded over a crest.
            const available=(1-.55*channel)*Math.min(1,w.normal);
            const excess=Math.max(0,wet-.56*available);
            w.scrub=Math.sign(throttle)*torque*torque*wet*excess*(.8+1.9*launch+1.35*channel)*(1+cargo);
            spin=Math.max(spin,Math.abs(w.scrub));
        }
        const f=-Math.expm1(-dt*8);
        softness+=((weight?total/weight:0)-softness)*f;
        drag+=((weight?Math.min(1,resistance/weight*(1+cargo)):0)-drag)*f;
    }
    function drive(dt,throttle,steerIn,hand){
        const o=cur;
        throttle=Math.max(-1,Math.min(1,throttle));steerIn=Math.max(-1,Math.min(1,steerIn));
        car.throttle=throttle;
        // Уклон под трактором по ходу движения (плюс — в гору).
        const axles=farmAxles[T.kind];
        // Reuse the suspension samples. A single rock under the centre of
        // the chassis is not a hill, and the trailer can still be climbing
        // when the front wheels have already crossed the crest.
        const road=springs[st.drive].road;
        let survey=(road[2]+road[3]-road[0]-road[1])/(2*(axles.front[2]-axles.rear[2]));
        if(towing()){
            const r=springP.road,t=farmAxles.trailer;
            const slope=(r[2]+r[3]-r[0]-r[1])/(2*(t.front[2]-t.rear[2]));
            survey+=(slope-survey)*(.16+.18*trailerLoad());
        }
        car.grade=((car.grade??survey)-survey)*Math.exp(-dt*12)+survey;
        const grade=car.grade;
        const load=T.tipper ? .55*haul.volume/haul.capacity : towing() ? .18+.39*trailerLoad() : T.loader ? .12 : 0;
        const dir=Math.sign(throttle)||Math.sign(car.v);
        const up=grade*dir;   // >0 — едем в гору
        // Сколько можно разогнаться: в гору меньше, с горы чуть больше.
        const hill=Math.max(.18,Math.min(1.22,1-up*(up>0?1.05:.67)));
        let want=throttle>0?throttle*R.maxSpeed*hill:throttle<0?throttle*R.reverseSpeed*hill:0;
        want*=(1-.23*softness-.32*softness*softness)*(1-.53*drag);   // мягкий грунт тормозит
        // Low range trades top speed for pulling force. Limit speed with
        // the existing acceleration/braking integrator, including in reverse.
        if(lowGear){
            const crawl=throttle*(throttle<0?1.18:1.85)*Math.max(.65,hill)*(1-.18*drag);
            want=crawl;
        }
        // Wheels shear saturated clay faster than they can climb the rut.
        // A lighter throttle or low range restores grip, including in reverse.
        want*=mireTraction(drag,spin,lowGear);
        if(T.tipper)want*=1-.24*haul.volume/haul.capacity;else if(blade)want*=blade.drag();   // полная лопата и резка земли — тяжелее
        const travel=Math.sign(car.v)||dir;
        const gap=travel?animalLimit(travel<0&&towing()?st.trailer:o,travel,null,travel<0&&towing()):Infinity;
        const safeSpeed=Math.sqrt(2*4*Math.max(0,gap-.38));
        const yielding=Math.abs(car.v)>safeSpeed;
        waitingForAnimal=!hand&&Math.sign(want)===travel&&Math.abs(want)>safeSpeed;
        if(Math.sign(want)===travel)want=travel*Math.min(Math.abs(want),safeSpeed);
        if(yielding||safeSpeed===0){
            spin=0;
            for(const w of tractor.userData.wheels||[])w.scrub=0;
        }
        if(hand)want=0;   // Пробел: только тормоз, без заднего хода
        // Слишком круто (уклон больше ~42°): колёса буксуют.
        car.steep=up>.9&&Math.abs(throttle)>0?Math.min(1,car.steep+dt*2):Math.max(0,car.steep-dt*2);
        if(car.steep>.5&&up>.9){want=0;const now=performance.now();if(now-steepTold>4000){steepTold=now;message('Слишком круто — трактор не заедет. Объедь горку сбоку.');}}
        const v0=car.v;
        const contact=springs[st.drive].mask;
        const driveContact=(contact&3)!==0;
        const pull=lowGear?2.65*(1-.2*softness):2.4*(1-.46*softness)*(1-.6*drag*Math.min(1,spin/2));
        if(contact)car.v=vehicleSpeed(car.v,dt,{grade,throttle,want,pull,load,softness,drag,lowGear,
            brake:hand||yielding||safeSpeed===0||up>.9&&car.steep>.5,driveContact});
        scraping=Math.max(0,scraping-dt);
        car.accel=(car.v-v0)/Math.max(dt,1e-3);
        // Руль: плавно, к центру возвращается быстрее; на скорости угол меньше.
        const maxSteer=.62*(1-.45*Math.min(1,Math.abs(car.v)/R.maxSpeed));
        const target=steerIn*maxSteer;
        car.steer+=(target-car.steer)*Math.min(1,dt*(Math.abs(target)<Math.abs(car.steer)?8:4.5));
        if(Math.abs(car.v)<.01){car.yawRate=0;return {dx:0,dz:0};}
        // Вправо: yaw уменьшается (см. side()).
        const yawRate=contact&12?-car.v/(axles.front[2]-axles.rear[2])*Math.tan(car.steer)*(1-.32*drag):0;
        car.yawRate=yawRate;
        const horizontal=car.v*dt/Math.hypot(1,grade);
        const next={x:o.x+Math.sin(o.yaw)*horizontal,z:o.z+Math.cos(o.yaw)*horizontal,yaw:o.yaw+yawRate*dt};
        const hit=solidHit(o,next);
        if(hit&&!deflect(o,next,hit,dt)){
            // Glancing contacts already slid clear. Only the component of
            // velocity into the wall can do work on the masonry.
            let broken=0;
            if(hit.sections&&hitWall&&Math.abs(car.v)>2){
                const dx=next.x-o.x,dz=next.z-o.z;
                const speed=Math.max(0,-(dx*hit.x+dz*hit.z)/dt);
                const mass=T.tipper?1.75+haul.volume/haul.capacity:T.loader?1.45:1;
                const sections=hit.sections.sort((a,b)=>a.side-b.side).map(s=>({
                    key:s.key,speed:Math.min(speed,s.approach/dt)
                }));
                broken=hitWall(sections,springs[st.drive].y,mass,-hit.x,-hit.z,speed);
            }
            bump(broken?null:car.v>0?'Впереди препятствие. Сдай назад или поверни.':'Сзади препятствие.');
            if(broken)message('Повреждена стена. Чтобы восстановить её, открой «Стройка» и нажми «Назад».');
            return {dx:0,dz:0};
        }
        if(offRoad(next,T.len,T.width)){
            car.v=car.yawRate=0;
            const now=performance.now();if(now-wetTold>4000){wetTold=now;message('Дальше проехать нельзя.');}
            return {dx:0,dz:0};
        }
        if(animalLimit(o,travel,next)<0)return animalStop();
        const old=towing()?{...st.trailer}:null;
        const ox=o.x,oz=o.z,oy=o.yaw;
        // Check both bodies before changing any fence or post. A stopped
        // trailer must not let an unexecuted move smash an object ahead.
        if(old){
            Object.assign(o,next);towTrailer();
            o.x=ox;o.z=oz;o.yaw=oy;
            const fold=Math.abs(wrap(next.yaw-st.trailer.yaw));
            const animal=animalLimit(old,travel,st.trailer,true)<0;
            const stuck=solidHit(old,st.trailer,true)||offRoad(st.trailer,P.len,P.width);
            if(animal||stuck||fold>1.3&&car.v<0){
                Object.assign(st.trailer,old);
                if(animal)return animalStop();
                if(stuck)bump('Прицеп за что-то зацепился. Поверни или сдай назад.');
                else{car.v=0;const now=performance.now();if(now-foldTold>3000){foldTold=now;message('Прицеп складывается! Проедь немного вперёд прямо, потом снова назад.');}}
                return {dx:0,dz:0};
            }
        }
        if(impact(o,next,dt)||old&&impact(old,st.trailer,dt,true)){
            if(old)Object.assign(st.trailer,old);
            car.v=car.yawRate=0;
            return {dx:0,dz:0};
        }
        Object.assign(o,next);
        return {dx:o.x-ox,dz:o.z-oz};
    }

    // ---------- кнопки и окно ----------
    const css=document.createElement('style');css.textContent=`
/* Значки у самой машины (дети не читают): руль — сесть, дверь со стрелкой — выйти, звено — прицепить. */
.tractor-pin{position:fixed;left:0;top:0;z-index:6;width:58px;height:58px;margin:-29px 0 0 -29px;padding:0;border-radius:50%;
  border:3px solid #fff;background:#2f7a52;color:#fff;display:grid;place-items:center;box-shadow:0 4px 14px #0005;cursor:pointer;
  touch-action:manipulation;transition:transform .12s}
.tractor-pin.soft{background:#fbfaf3;color:#24302a;border-color:#2f7a52}
body:not(.driving) .tractor-pin{transition:none}
.tractor-pin svg{width:34px;height:34px}
/* На крутом съезде значок у кабины перекрывал ковш и край выемки.
   У JCB выход всегда находится под кнопкой меню. */
.tractor-pin.loader-exit{left:auto;right:max(10px,env(safe-area-inset-right));top:calc(max(10px,env(safe-area-inset-top)) + 60px);
 margin:0;width:46px;height:46px}
.tractor-pin.loader-exit svg{width:28px;height:28px}
.tractor-pin:active{transform:scale(.9)}
.tractor-pin.main{animation:tractor-pin 1.6s ease-in-out infinite}
@keyframes tractor-pin{50%{box-shadow:0 0 0 9px #2f7a5233,0 4px 14px #0005}}
.tractor-pin[hidden]{display:none}
@media(prefers-reduced-motion:reduce){.tractor-pin.main{animation:none}}
body:has(#landscape-menu:not([hidden]),#life-menu[open],#hero-panel:not([hidden]),#goals-panel:not([hidden]),dialog[open]) .tractor-pin{display:none}
body.driving #land-act{display:none}
#tractor-speed{position:fixed;left:50%;transform:translateX(-50%);bottom:max(12px,env(safe-area-inset-bottom));z-index:6;background:#203b32dc;color:#fff;border-radius:12px;font:700 14px var(--ui-font,system-ui);pointer-events:none;display:flex;align-items:center;gap:9px;max-width:94vw;width:max-content;box-sizing:border-box;padding:4px 4px 4px 12px}
#tractor-speed span{min-width:0;line-height:1.25}
#tractor-speed button{pointer-events:auto;touch-action:manipulation;min-height:42px;flex:none;border:1px solid #fff6;background:#416353;color:#fff;border-radius:9px;padding:0 11px;font:700 13px var(--ui-font,system-ui)}
#tractor-speed button[aria-pressed=true]{background:#ffda87;color:#382d15;border-color:#fff1b6}
/* Управление трактором.
   Телефон/планшет: слева стрелки, справа две педали.
   Компьютер: кнопок на экране нет, только клавиши (подсказка внизу слева). */
body.driving #pad{display:none}
#tractor-drive{--k:clamp(64px,12.5vmin,100px);--b:max(12px,env(safe-area-inset-bottom));position:fixed;inset:auto 0 0 0;z-index:6;pointer-events:none;
 -webkit-user-select:none;user-select:none;-webkit-touch-callout:none;-webkit-tap-highlight-color:transparent}
#tractor-drive[hidden]{display:none}
#tractor-drive>*{position:absolute;pointer-events:auto;touch-action:none}
#tractor-drive .turn,#tractor-drive .horn{border:1.5px solid #ffffff90;color:white;background:#15352cc2;
 display:grid;place-items:center;padding:0;box-shadow:0 3px 8px #10261a44}
#tractor-drive .turn{width:var(--k);height:var(--k);bottom:calc(var(--b) + 56px);border-radius:22px;left:max(12px,env(safe-area-inset-left))}
#tractor-drive .turn.right{left:calc(max(12px,env(safe-area-inset-left)) + var(--k) + 8px)}
#tractor-drive .turn svg{width:52%}
#tractor-drive .turn.on,#tractor-drive .horn:active{background:#ffcf69;color:#432f12;transform:scale(.96)}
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
#tractor-drive .horn{left:max(12px,env(safe-area-inset-left));bottom:calc(var(--b) + var(--k) + 66px);
 width:44px;height:44px;border-radius:50%}
#tractor-drive .horn svg{width:23px}
@media(max-width:365px){#tractor-drive{--k:55px}}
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
#tractor-speed[hidden],body:has(#life-menu[open],dialog[open],#hero-panel:not([hidden]),#goals-panel:not([hidden])) #tractor-speed{display:none}
#tractor-dialog{border:0;border-radius:16px;padding:0;width:min(420px,94vw);background:#fbfaf3;color:#24302a}
#tractor-dialog::backdrop{background:#14231bcc}
#tractor-dialog header{position:static!important;display:flex;align-items:center;gap:8px;padding:12px 12px 6px 16px;background:none!important;box-shadow:none!important}
#tractor-dialog h2{margin:0;font-size:19px;flex:1}
#tractor-dialog header button{width:40px;height:40px;padding:0;border-radius:50%;font-size:22px;background:#eef1e8;border:0;color:#24302a}
#tractor-dialog .td-body{max-height:calc(100dvh - 90px);overflow:auto;padding:4px 16px 16px;display:flex;flex-direction:column;gap:10px;font-size:15px;line-height:1.4}
#tractor-dialog #buy-dig-permit{background:#276447;color:#fff;justify-content:center}
#tractor-dialog #buy-dig-permit:disabled{opacity:.6}
#tractor-dialog #buy-dig-permit+button{justify-content:center;background:transparent}
#tractor-dialog p{margin:0}#tractor-dialog small{color:#6b776d}
#tractor-dialog .td-row{display:flex;align-items:center;gap:10px;padding:10px 12px;border-radius:12px;background:#fff;border:1px solid #dfe3d6;font:600 14px var(--ui-font,system-ui);color:#24302a;text-align:left;width:100%}
#tractor-dialog .td-row b{font-size:26px}#tractor-dialog .td-row span{flex:1}#tractor-dialog .td-row span small{display:block;font-weight:500}
#tractor-dialog .td-row i{font-style:normal;font-weight:800;color:#8a6d1f;white-space:nowrap}
#tractor-dialog button.td-row:disabled{opacity:.5}`;
    document.head.append(css);
    const pins=[];   // круглые значки над машиной (вместо кнопок сверху экрана)
    const speedo=document.createElement('div');speedo.id='tractor-speed';speedo.hidden=true;document.body.append(speedo);
    const readout=document.createElement('span'),range=document.createElement('button');
    range.id='tractor-range';range.type='button';range.textContent='Пониженная';range.setAttribute('aria-pressed','false');
    range.setAttribute('aria-keyshortcuts','L');
    range.title='Пониженная передача для глубокой колеи (L)';
    speedo.append(readout,range);
    function shiftRange(on){
        lowGear=on;
        range.setAttribute('aria-pressed',String(on));
    }
    range.addEventListener('pointerdown',ev=>ev.stopPropagation());
    range.addEventListener('click',ev=>{
        ev.stopPropagation();
        if(driving)shiftRange(!lowGear);
    });
    // Кнопки езды для телефона и планшета. Держишь — работает, отпустил — перестаёт.
    // На компьютере экранных кнопок нет: W/↑ газ, S/↓ тормоз и назад, A D/← → руль,
    // Пробел — тормоз, H — гудок, E — сесть/выйти.
    const pedals={gas:false,brake:false,steer:0,hand:false};
    const steerButton=(dir,title,d)=>'<button class="turn '+dir+'" data-k="'+dir+'" aria-label="'+title+'">'+
        '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-width="3.5" stroke-linejoin="round"><path d="'+d+'"/></svg></button>';
    const pedalSvg=(id,w,h,hue)=>{
        let ribs='';for(let y=16;y<h-12;y+=9)ribs+='<rect x="10" y="'+y+'" width="'+(w-20)+'" height="3.5" rx="1.75" fill="#ffffff26"/>';
        return '<svg viewBox="0 0 '+w+' '+h+'" aria-hidden="true"><defs><linearGradient id="tp-'+id+'" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#5e6964"/><stop offset="1" stop-color="#2c3430"/></linearGradient></defs>'+
            '<rect x="2" y="2" width="'+(w-4)+'" height="'+(h-4)+'" rx="13" fill="url(#tp-'+id+')" stroke="#1b2320" stroke-width="2"/>'+ribs+
            '<rect class="glow" x="4" y="4" width="'+(w-8)+'" height="'+(h-8)+'" rx="11" fill="none" stroke="'+hue+'" stroke-width="3"/></svg>';
    };
    const drivePad=document.createElement('div');drivePad.id='tractor-drive';drivePad.hidden=true;
    drivePad.innerHTML=steerButton('left','Поворот налево','M15 4l-8 8 8 8')+steerButton('right','Поворот направо','M9 4l8 8-8 8')+
        '<button type="button" class="horn" aria-label="Гудок"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M2 9h4l7-5v16l-7-5H2zM16 8q4 4 0 8m3-11q7 7 0 14"/></svg></button>'+
        '<button type="button" class="pedal brake" data-k="brake" aria-label="Тормоз и задний ход">'+pedalSvg('b',60,54,'#b5523f')+'<span>Тормоз / назад</span></button>'+
        '<button type="button" class="pedal gas" data-k="gas" aria-label="Газ">'+pedalSvg('g',54,84,'#2f7a52')+'<span>Газ</span></button>';
    document.body.append(drivePad);
    let keyHelpTimer=0;const keyHelp=document.createElement('div');keyHelp.id='tractor-keys';keyHelp.hidden=true;
    keyHelp.innerHTML='<b><kbd>W</kbd><kbd>↑</kbd></b>газ<b><kbd>S</kbd><kbd>↓</kbd></b>тормоз, потом назад<b><kbd>A</kbd><kbd>D</kbd></b>руль (или ← →)'+
        '<b><kbd>Пробел</kbd></b>тормоз<b class="blade-key"><kbd>F</kbd></b><span class="blade-key bk-down">опустить лопату / глубже</span><b class="blade-key"><kbd>R</kbd></b><span class="blade-key bk-up">поднять лопату</span><b class="blade-key loader-key"><kbd>G</kbd></b><span class="blade-key loader-key">высыпать ковш</span><b><kbd>L</kbd></b>пониженная<b><kbd>H</kbd></b>гудок<b><kbd>E</kbd></b>выйти';
    document.body.append(keyHelp);
    // Палец или мышь? На телефоне/планшете — экранные кнопки, на компьютере — подсказка клавиш.
    let touchUI=matchMedia('(pointer: coarse)').matches;
    addEventListener('pointerdown',ev=>{const t=ev.pointerType==='touch'||ev.pointerType==='pen';if(t!==touchUI){touchUI=t;showControls();}},true);
    function toggleRear(){
        if(!driving||!T.loader)return;
        if(rear.active)rear.close();
        else{
            if(Math.abs(car.v)>.2||blade?.debug.pour){message('Останови JCB и заверши выгрузку.');return;}
            if(!rear.open()){message('Стрела ещё загружается.');return;}
            suspendDriving();finishTracks();blade?.stop(cur);
        }
        showControls();
    }
    function transfer(){
        if(!driving||!truckNear()||haul.busy||(!T.tipper&&!rear.active))return;
        if(Math.abs(car.v)>.2){message('Останови машину перед пересадкой.');return;}
        const next=T.tipper?'jcb':'tipper';
        rear.close();shiftRange(false);suspendDriving();finishTracks();engine.stop();driving=false;
        enter(next);
        if(next==='jcb')toggleRear();
        save();
    }
    const digUI=createBackhoeControls({rear,toggle:toggleRear,truck:callTruck,transfer,
        unload:()=>{if(T.tipper)haul.unload(car.v);else if(towing())soilTrailer.unload(car.v);},
        read:()=>({driving,machine:T.kind,near:truckNear(),busy:!!haul?.busy,truckLoad:haul?.volume||0,truckCapacity:haul?.capacity||0,
            canDump:T.tipper?haul.volume>0:towing()&&soilTrailer.volume>0})});
    function showControls(){
        releasePedals();
        drivePad.hidden=!driving||!touchUI||rear.active;keyHelp.hidden=!driving||touchUI||rear.active;
        // Табличка клавиш — только первые 8 секунд за рулём, потом не загораживает игру.
        clearTimeout(keyHelpTimer);if(!keyHelp.hidden)keyHelpTimer=setTimeout(()=>{keyHelp.hidden=true;},8000);
        blade?.ui.show(driving&&!rear.active&&!T.tipper,cur);

        const panel=T.loader?digUI.tools:speedo;
        if(range.parentElement!==panel)panel.append(range);
        range.hidden=rear.active;
        digUI.clear();digUI.sync();
        keyHelp.querySelectorAll('.blade-key').forEach(n=>n.hidden=T.tipper||!blade?.usable||n.classList.contains('loader-key')&&!T.loader);
        const tool=T.loader?'ковш':'лопату';
        keyHelp.querySelector('.bk-down').textContent='опустить '+tool+' / глубже';keyHelp.querySelector('.bk-up').textContent='поднять '+tool;
        document.body.classList.toggle('keys-drive',driving&&!touchUI);
    }
    const pressed=new Map();
    for(const b of drivePad.querySelectorAll('button[data-k]')){
        const k=b.dataset.k;
        const set=(on,ev)=>{
            if(on)pressed.set(ev.pointerId,k);
            else if(pressed.get(ev.pointerId)===k)pressed.delete(ev.pointerId);
            else return;
            pedals[k]=[...pressed.values()].includes(k);
            pedals.steer=Number(!!pedals.right)-Number(!!pedals.left);
            b.classList.toggle('on',pedals[k]);
            ev.preventDefault();ev.stopPropagation();
            if(on)try{navigator.vibrate?.(8);}catch{}
        };
        b.addEventListener('pointerdown',ev=>{try{b.setPointerCapture(ev.pointerId);}catch{}set(true,ev);});
        for(const t of ['pointerup','pointercancel','lostpointercapture'])b.addEventListener(t,ev=>set(false,ev));
        b.addEventListener('contextmenu',ev=>ev.preventDefault());
    }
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
        if(rear.active)return;
        if(ev.code==='Space'){pedals.hand=true;ev.preventDefault();}
        if(ev.code==='KeyL'&&!ev.repeat&&!ev.ctrlKey&&!ev.metaKey&&!ev.altKey){shiftRange(!lowGear);ev.preventDefault();}
        if(ev.code==='KeyH'&&!ev.repeat)engine.horn();
        if(T.tipper)return;
        if(blade?.usable&&!ev.repeat&&ev.code==='KeyF'){blade.lower(cur);ev.preventDefault();}
        if(blade?.usable&&!ev.repeat&&ev.code==='KeyR'){blade.raise(cur);ev.preventDefault();}
        if(blade?.usable&&!ev.repeat&&ev.code==='KeyG'){blade.dump(cur);ev.preventDefault();}
    });
    addEventListener('keyup',ev=>{if(ev.code==='Space')pedals.hand=false;});
    function suspendDriving(){
        releasePedals();rear.flush();
        car.v=car.accel=car.steer=car.yawRate=0;
        if(driving)save();
    }
    addEventListener('blur',suspendDriving);
    document.addEventListener('visibilitychange',()=>{if(document.hidden)suspendDriving();});
    function releasePedals(){pedals.gas=pedals.brake=pedals.hand=false;pedals.steer=0;pedals.left=pedals.right=false;pressed.clear();drivePad.querySelectorAll('.on').forEach(b=>b.classList.remove('on'));}
    const dlg=document.createElement('dialog');dlg.id='tractor-dialog';dlg.setAttribute('aria-label','Сельхозтехника');document.body.append(dlg);
    dlg.addEventListener('click',ev=>{if(ev.target===dlg)dlg.close();});
    const el=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n;};
    // Показать предложение только по явной команде, никогда при движении
    // через границу или при фоновом осыпании грунта.
    if(earth?.offer)earth.requestPermit=(x,z)=>{
        const {status,lot,price}=earth.offer(x,z);
        if(status==='ok')return false;
        const notify=t=>rear.active?rear.warn(t):message(t);
        if(status!=='permit'){
            notify(({loading:'Проверяем участки',taken:'Участок занят',outside:'Копать можно только на участках',
                blocked:'Перемести ковш на свободное место'})[status]);
            return true;
        }
        if(dlg.open)return true;
        suspendDriving();digUI.clear();
        dlg.innerHTML='<header><h2>Разрешение на копку</h2></header><div class="td-body"></div>';
        const body=dlg.querySelector('.td-body'),buy=el('button','td-row','Купить за ₵ '+price);
        const cancel=el('button','td-row','Отмена');
        buy.id='buy-dig-permit';
        const note=el('small',null,'Баланс ₵ '+coins()+(coins()<price?' · Не хватает ₵ '+(price-coins()):''));
        body.append(el('strong',null,lot.place+' · '+lot.name),
            el('p',null,'Один платёж за копку и выгрузку грунта, пока участок свободен. Земля останется в продаже.'),note,buy,cancel);
        cancel.onclick=()=>dlg.close();
        buy.disabled=coins()<price;
        buy.onclick=async()=>{
            if(buy.disabled)return;
            buy.disabled=true;buy.textContent='Проверяем участок…';
            const ok=await earth.buyPermit(x,z,lot.id,()=>dlg.open&&body.isConnected);
            if(!dlg.open||!body.isConnected)return;
            if(ok){
                dlg.close();notify('Разрешение куплено. Можно копать.');render(true);
            }else{
                buy.textContent='Покупка не состоялась';
                note.textContent='Проверь доступность участка и баланс. Деньги не списаны.';
            }
        };
        dlg.showModal();cancel.focus();
        return true;
    };
    function openShop(){
        dlg.innerHTML='<header><h2>🚜 Сельхозтехника</h2><button type="button" aria-label="Закрыть">×</button></header><div class="td-body"></div>';
        dlg.querySelector('header button').onclick=()=>dlg.close();
        const body=dlg.querySelector('.td-body');
        body.append(el('p',null,'Старый трактор с прицепом — возить мусор на свалку. Погрузчик с ковшом или лопата на трактор — сгребать и ровнять землю у дома.'));
        const row=(emoji,name,note,price,owned,buy)=>{
            const b=el('button','td-row');b.type='button';
            b.append(el('b',null,emoji));const t=el('span',null,name);t.append(el('small',null,note));b.append(t);
            b.append(el('i',null,owned?'уже твой':'₵ '+price));
            b.disabled=owned||coins()<price;
            b.onclick=()=>{
                if(owned)return;
                if(!pay(price)){message('Не хватает ₵ '+Math.max(0,price-coins())+'.');return;}
                buy();save();react?.('smile');openShop();render(true);
            };
            body.append(b);
        };
        row('🚜','Трактор','садись и катайся по округе',R.tractorPrice,st.tractor.owned,()=>{st.tractor.owned=true;message('Трактор твой! Нажми «Сесть в трактор».');});
        row('🏗','Погрузчик JCB с ковшом','передний ковш, задняя стрела и вызов самосвала для карьера',R.jcbPrice,st.jcb.owned,()=>{st.jcb.owned=true;message('Погрузчик твой! Подойди к нему и нажми «Сесть в погрузчик».');});
        row('🛒','Прицеп','возить мусор на свалку (до '+R.capacity+' штук), ₵ 4 за штуку',R.trailerPrice,st.trailer.owned,()=>{st.trailer.owned=true;message(st.tractor.owned?'Прицеп твой! Сядь в трактор и подъедь задом к прицепу.':'Прицеп твой! Без трактора его не сдвинуть.');});
        if(blade)row('⛏','Лопата для трактора','отвал спереди: сгребать и ровнять землю',blade.rules.price,blade.owned,()=>{blade.buy();blade.park(bodies.tractor,machines.tractor.len/2+.55);message(st.tractor.owned?'Лопата на тракторе! За рулём ▼ — опустить, ▲ — поднять.':'Лопата твоя! Она встанет на трактор, когда купишь его.');});
        if(coins()<Math.min(st.tractor.owned?Infinity:R.tractorPrice,st.jcb.owned?Infinity:R.jcbPrice,st.trailer.owned?Infinity:R.trailerPrice,blade&&!blade.owned?blade.rules.price:Infinity))
            body.append(el('small',null,'Не хватает монет. Заработать можно на доске объявлений в городе, черникой в лесу или уборкой мусора.'));
        if(!dlg.open)dlg.showModal();
    }
    let actions=[],lastKey='';
    const pinIcons={
        wheel:'<svg viewBox="0 0 40 40" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round"><circle cx="20" cy="20" r="15"/><circle cx="20" cy="20" r="3.5" fill="currentColor"/><path d="M5.5 17h11M23.5 17h11M20 23.5v11"/></svg>',
        door:'<svg viewBox="0 0 40 40" fill="none" stroke="currentColor" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round"><path d="M17 6h14v28H17"/><path d="M17 6l-7 3v22l7 3z" fill="currentColor"/><path d="M24 20h13M32 15l5 5-5 5"/></svg>',
        hitch:'<svg viewBox="0 0 40 40" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round"><rect x="4" y="13" width="18" height="14" rx="7"/><rect x="18" y="13" width="18" height="14" rx="7"/></svg>',
        unhitch:'<svg viewBox="0 0 40 40" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round"><rect x="2" y="13" width="15" height="14" rx="7"/><rect x="23" y="13" width="15" height="14" rx="7"/><path d="M20 6v5M20 29v5"/></svg>',
        bag:'<svg viewBox="0 0 40 40" fill="currentColor"><path d="M13 12c0-4 3-6 7-6s7 2 7 6l-2 1c0-3-2-4-5-4s-5 1-5 4z"/><path d="M9 14h22l-2 20H11z"/></svg>',
        shop:'<svg viewBox="0 0 40 40" fill="none" stroke="currentColor" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h6l4 19h19l4-14H11"/><circle cx="15" cy="32" r="2.6" fill="currentColor"/><circle cx="29" cy="32" r="2.6" fill="currentColor"/></svg>'
    };
    function setActions(list){
        const key=list.map(a=>a.icon+a.label+(a.fixed?'@':'')).join('|');
        actions=list;
        if(key===lastKey)return;lastKey=key;
        while(pins.length>list.length)pins.pop().remove();
        while(pins.length<list.length){
            const b=document.createElement('button');b.type='button';b.className='tractor-pin';b.hidden=true;
            b.onclick=()=>actions[pins.indexOf(b)]?.run();
            document.body.append(b);pins.push(b);
        }
        list.forEach((a,i)=>{const b=pins[i];b.innerHTML=pinIcons[a.icon]||'';b.title=a.label;b.setAttribute('aria-label',a.label);
            b.className='tractor-pin'+(a.main?' main':'')+(a.soft?' soft':'')+(a.fixed?' loader-exit':'');});
        placePins();
    }
    // Пешком оставляем свободными джойстик и кнопки игры. Измеряем только при
    // изменении размеров интерфейса, а не на каждом кадре поворота камеры.
    let obstacles=[],watchHUD,measuredWidth,measuredHeight;
    function measureHUD(){
        const elements=document.querySelectorAll('#family-bar,#design,#life-menu>summary,#hud-activity,#hint,#pad,#goals-toggle,#hero-toggle,#ride-bar,#act-status');
        if(!watchHUD&&typeof ResizeObserver!=='undefined'){
            watchHUD=new ResizeObserver(()=>{measuredWidth=0;if(pins.length&&!driving)placePins();});
            for(const el of elements)watchHUD.observe(el);
        }
        obstacles=[];
        for(const el of elements){
            const r=el.getBoundingClientRect();
            if(r.width&&r.height)obstacles.push(r);
        }
        measuredWidth=innerWidth;measuredHeight=innerHeight;
    }
    // Круг диаметром 58 px и зазор 5 px. Ближайшее свободное место —
    // исходная точка либо проекция на край/угол одной из занятых областей.
    function freeSpot(x,y,blocks){
        const gap=34;
        const free=(u,v)=>!blocks.some(r=>u>r.left-gap&&u<r.right+gap&&v>r.top-gap&&v<r.bottom+gap);
        if(free(x,y))return {x,y};
        const xs=[x],ys=[y];
        for(const r of blocks){
            xs.push(r.left-gap,r.right+gap);
            ys.push(r.top-gap,r.bottom+gap);
        }
        let best=Infinity,spot={x,y};
        for(const u of xs)for(const v of ys){
            if(u<gap||u>innerWidth-gap||v<gap||v>innerHeight-gap)continue;
            const d=(x-u)**2+(y-v)**2;
            if(d<best&&free(u,v)){best=d;spot={x:u,y:v};}
        }
        return spot;
    }
    // Значки висят над нужным местом машины: каждый кадр переводим точку мира в точку экрана.
    const pinV=new THREE.Vector3();
    function placePins(){
        const cam=api?.camera;
        if(!pins.length)return;
        const onFoot=cam&&!driving;
        if(onFoot&&(measuredWidth!==innerWidth||measuredHeight!==innerHeight))measureHUD();
        const blocks=onFoot?obstacles.slice():null;
        for(let i=0;i<pins.length;i++){
            const b=pins[i],a=actions[i];
            if(a?.fixed){b.hidden=false;b.style.transform='';continue;}
            if(!cam||!a){b.hidden=true;continue;}
            a.at(pinV);pinV.project(cam);
            const off=pinV.z>1||Math.abs(pinV.x)>1.05||Math.abs(pinV.y)>1.05;
            b.hidden=off;if(off)continue;
            let x=Math.max(34,Math.min(innerWidth-34,(pinV.x+1)/2*innerWidth)),y=Math.max(90,Math.min(innerHeight-90,(1-pinV.y)/2*innerHeight));
            if(onFoot){
                ({x,y}=freeSpot(x,y,blocks));
                blocks.push({left:x-29,right:x+29,top:y-29,bottom:y+29});
            }
            b.style.transform=`translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`;
        }
    }

    // Сесть / выйти.
    let api=null,resident=null,exitAt=null;
    // Выбрать машину, за руль которой садимся.
    function select(k){
        if(!machines[k]||driving)return;
        st.drive=k;cur=st[k];T=machines[k];tractor=bodies[k];
    }
    function enter(k=st.drive){
        if(driving)return;select(k);
        if(!cur.owned)return;
        document.activeElement?.blur?.();   // чтобы Пробел не нажимал кнопку, которая была в фокусе
        respond=driverResponse();
        driving=true;car.grade=null;scraping=0;car.steep=0;car.v=0;car.steer=0;document.body.classList.add('driving');releasePedals();showControls();
        engine.start();
        message(T.loader?'«Набрать» и газ вперёд. Для заднего ковша нажми «Экскаватор».':
            touchUI?'Стрелки слева, педали справа':'WASD · Пробел — тормоз · E — выйти');
        render(true);
    }
    function exit(){
        if(!driving)return;
        if(haul?.busy){message('Дождись опускания кузова.');return;}
        const o=cur;
        // Слезаем слева, если там свободно, иначе справа, сзади или спереди.
        const spots=[side(o.yaw,-1.6),side(o.yaw,1.6),fwd(o.yaw,-2.9),fwd(o.yaw,2.9)];
        exitAt=null;
        for(const s of spots){const x=o.x+s.x,z=o.z+s.z;if(!wet(x,z)&&(!collision||collision.free(x,z,.3))){exitAt={x,z};break;}}
        if(!exitAt){message('Здесь негде слезть. Отъедь на свободное место.');return;}
        rear.close();blade?.stop(cur);
        finishTracks();
        shiftRange(false);driving=false;car.v=0;document.body.classList.remove('driving');engine.stop();releasePedals();showControls();
        st.trailer.hitched=car.hitched;save();render(true);
        return exitAt;
    }
    function soilMessage(){
        return 'В прицепе '+Math.round(soilTrailer.volume*1000)+' л грунта. '+(car.hitched?'Останови трактор и нажми «Выгрузить».':'Прицепи его к трактору для выгрузки.');
    }
    function hitch(){
        if(!driving||car.hitched)return;
        car.hitched=true;st.trailer.hitched=true;towTrailer();save();
        message(soilTrailer.volume?soilMessage():'Прицеп подключён. Проезжай мимо мусора у дорог — он сам грузится в прицеп. Разгрузка на свалке у дороги на «Ольховая слобода».');
    }
    function unhitch(){if(!car.hitched)return;car.hitched=false;st.trailer.hitched=false;save();message('Прицеп отцеплен.');}
    function pourBag(){
        if(soilTrailer.volume){message('Сначала выгрузи грунт.');return;}
        const room=R.capacity-st.load.length;if(room<=0){message('Прицеп полный. Вези на свалку.');return;}
        const b=litter?.takeBag?.()||[];
        st.load.push(...b.slice(0,room));save();showCargo();
        message('Мешок высыпан в прицеп · в прицепе '+st.load.length+'/'+R.capacity+'.');
    }

    // ---------- что показывать на кнопках ----------
    function near(p,o,r){return Math.hypot(p.x-o.x,p.z-o.z)<r;}
    // Своя машина рядом с жителем (ближайшая), или null.
    function nearest(){
        const p=resident?.position;if(!p)return null;
        let best=null,bd=Infinity;
        for(const k in machines){const o=st[k],r=machines[k].len/2+1.8,d=Math.hypot(p.x-o.x,p.z-o.z);if(o.owned&&d<r&&d<bd){bd=d;best=k;}}
        return best;
    }
    // Точки для значков: у кабины, у сцепки, над прицепом, над табличкой.
    const atCab=(k,dx,dy)=>v=>{const m=machines[k];v.set(m.seat.x+dx,m.seat.y+dy,m.seat.z);return bodies[k].localToWorld(v);};
    const atHitch=v=>{const h=hitchPoint();return v.set(h.x,ground(h.x,h.z)+1.3,h.z);};
    const atTrailer=v=>v.set(st.trailer.x,ground(st.trailer.x,st.trailer.z)+2.4,st.trailer.z);
    const atSign=v=>{sign.getWorldPosition(v);v.y+=2.6;return v;};
    function render(force){
        if(force)lastKey='#';
        const p=resident?.position;if(!p)return;
        const list=[];
        if(driving){
            list.push({icon:'door',soft:true,fixed:T.loader||T.tipper,label:'Выйти'+(touchUI?'':' (E)'),at:atCab(st.drive,-1.25,.3),run:()=>api.onExit?.(exit())});
            if(T.trailer&&st.trailer.owned&&!car.hitched){
                const h=hitchPoint(),t=tonguePoint();
                if(Math.hypot(h.x-t.x,h.z-t.z)<2.5)list.push({icon:'hitch',label:'Прицепить прицеп',main:true,at:atHitch,run:hitch});
            }
            if(towing()&&Math.abs(car.v)<.3)list.push({icon:'unhitch',soft:true,label:'Отцепить прицеп',at:atHitch,run:unhitch});
        }else{
            const atDealer=near(p,D,7);
            const k=nearest();
            if(k)list.push({icon:'wheel',label:('Сесть в '+machines[k].name)+(touchUI?'':' (E)'),main:true,at:atCab(k,0,1.15),run:()=>enter(k)});
            if(st.trailer.owned&&!soilTrailer.volume&&(litter?.bag||0)>0&&near(p,st.trailer,3.5))list.push({icon:'bag',soft:true,label:'Высыпать мешок в прицеп',at:atTrailer,run:pourBag});
            if(atDealer&&(!st.tractor.owned||!st.jcb.owned||!st.trailer.owned||blade&&!blade.owned))list.push({icon:'shop',soft:true,label:'Сельхозтехника',at:atSign,run:openShop});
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
    // Колея (14.12.2026, из версии ChatGPT 1ea8f04): колёса продавливают мягкую землю,
    // у воды глубже; задние колёса и прицеп оставляют рисунок протектора.
    let tracks=null,spray=null,rutClock=0,trackSaveClock=0,unsavedTracks=false;
    const trail=typeof wheelTrail==='function'&&earth?wheelTrail(earth,(a,b)=>{
        tracks??=createTyreTracks(THREE,scene,ground,earth);
        tracks.append(a,b);unsavedTracks=true;
    },(x,z,yaw,side,speed,mud)=>{
        spray??=tyreSpray(THREE,scene,ground);
        spray.emit(x,ground(x,z)+.065,z,yaw,side,speed,mud);
        roadSplash?.(x,z,speed,mud);
    }):null;
    function finishTracks(){
        if(earth?.rutCommit?.()||unsavedTracks)earth.save();
        trail?.reset();rutClock=trackSaveClock=spin=drag=softness=0;unsavedTracks=false;
    }
    // Колея ложится точно под пятном каждого колеса (w.contactX/Z считает подвеска в settle),
    // и только если колесо стоит на земле. Передние колёса трактора узкие, у JCB — широкие.
    const tyreHalf={tipper:{front:.15,rear:.2},tractor:{front:.13,rear:.26},jcb:{front:.27,rear:.3},trailer:{front:.2,rear:.2}};
    function wheelsOf(obj,o,kind,load,dt,dist){
        const half=tyreHalf[kind];
        for(const [i,w] of (obj.userData.wheels||[]).entries()){
            if(w.contactX===undefined)continue;
            const id=kind+i;
            if(!w.grounded){trail.lift(id);continue;}
            const scrub=w.scrub||0;
            const yaw=o.yaw+(w.front?w.o.rotation.y:0);
            const width=w.front?half.front:half.rear;
            const side=w.x>0?1:-1;
            const pressure=load*(w.front?.68:1)*w.normal;
            // No double counting: rolling compacts soil by road distance,
            // spinning shears extra material by tread travel relative to it.
            trail.wheel(id,w.contactX,w.contactZ,yaw,width,pressure,car.v<0?-1:1,side,car.v);
            if(scrub)trail.churn(id,w.contactX,w.contactZ,yaw,width,pressure,side,scrub,dt,car.v);
            if(w.coating){
                const travel=dist+Math.abs(scrub)*dt;
                const target=(w.soil||0)**2;
                const rate=target>w.coating.value ? .68 : .052;
                w.coating.value+=(target-w.coating.value)*(-Math.expm1(-travel*rate));
            }
        }
    }
    function ruts(dt,dist){
        if(!trail||!earth?.wheelSoftness)return;
        if(dist>0||spin){
            wheelsOf(tractor,cur,T.kind,T.tipper?1.15+.5*haul.volume/haul.capacity:T.loader?1.22:1,dt,dist);
            if(towing())wheelsOf(trailer,st.trailer,'trailer',.6+.4*trailerLoad(),dt,dist);
        }
        // Batch terrain rebuilds while rolling. Flush the last contact
        // immediately on stopping instead of sinking after the vehicle stops.
        if(unsavedTracks)trackSaveClock+=dt;
        const stopped=!dist&&!spin;
        if(!stopped)rutClock+=dt;
        // The tread is visible immediately. Combine the millimetre-scale
        // changes on firm ground to avoid repeatedly rebuilding the valley.
        const softGround=spin>0||softness>.20||blade?.level>=0;
        if(rutClock>=(softGround?.25:.75)||stopped&&rutClock>0){
            rutClock=0;
            if(earth.rutCommit())unsavedTracks=true;
        }
        if(unsavedTracks&&(trackSaveClock>=15||stopped&&trackSaveClock>2)){
            if(earth.save())unsavedTracks=false;
            trackSaveClock=0;
        }
    }
    window.addEventListener('pagehide',()=>{if(driving){rear.flush();finishTracks();save();}});
    function spinWheels(dist,dt){
        // Внутренние и внешние колёса в повороте катятся по разным дугам.
        const axles=farmAxles[T.kind],steer=-Math.tan(car.steer),curve=steer/(axles.front[2]-axles.rear[2]);
        for(const w of tractor.userData.wheels||[]){
            const travel=dist*Math.hypot(1-curve*w.x,w.front?steer:0);
            w.o.rotation.x+=(travel+(w.scrub||0)*dt)/w.r;
        }
        if(towing())for(const w of trailer.userData.wheels||[])w.o.rotation.x+=dist/w.r;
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
    let grabTold=0,steerIdle=0,steerTold=false,saveClock=0;
    function update(dt,res,input){
        resident=res;
        clock+=dt;
        let moved={dx:0,dz:0},advanced=false;
        if(driving){
            // Педали и руль на экране + джойстик/клавиши (W A S D, стрелки) на компьютере.
            const locked=rear.active||haul?.busy||dlg.open;
            waitingForAnimal=false;
            if(locked)car.v=car.steer=car.accel=car.yawRate=0;
            const throttle=locked?0:(pedals.gas?1:0)-(pedals.brake?1:0)+input.forward;
            const steer=locked?0:pedals.steer+input.right;
            gripStep(dt,throttle,pedals.hand);
            const steps=locked?0:Math.max(1,Math.ceil(dt*60));
            for(let i=0;i<steps;i++){
                const step=drive(dt/steps,throttle,steer,pedals.hand);
                moved.dx+=step.dx;moved.dz+=step.dz;
                // Sample each intermediate axle position, not the same
                // last four heights several times on a slow display.
                runningSuspension(dt/steps);
                advanced=true;
            }
            spinWheels(Math.sign(car.v)*Math.hypot(moved.dx,moved.dz)*Math.hypot(1,car.grade||0),dt);
            // Подсказка: стоя на месте трактор не поворачивает.
            if(steer&&!throttle&&Math.abs(car.v)<.05){steerIdle+=dt;if(steerIdle>1.2&&!steerTold){steerTold=true;message('Поворачивай на ходу. Удерживай газ и стрелку.');}}else steerIdle=0;
            const push=Math.abs(car.v)<R.maxSpeed*.95&&throttle?Math.abs(throttle):0;
            engine.set(Math.min(1,(Math.abs(car.v)+spin)/R.maxSpeed),push);
            // Покачивание корпуса: разгон — нос вверх, тормоз — нос вниз, поворот — крен наружу.
            const lat=car.v*car.yawRate;
            const k=-Math.expm1(-dt*6);
            sway.pitch+=(Math.max(-.05,Math.min(.05,-car.accel*.008))-sway.pitch)*k;
            sway.roll+=(Math.max(-.06,Math.min(.06,lat*.012))-sway.roll)*k;
            // мотор чуть трясёт трактор, после удара — сильнее
            car.shake=Math.max(0,car.shake-dt*2.5);
            const rumble=.001+.003*push+.031*car.shake;
            sway.y=Math.sin(clock*44)*rumble*.5;
            smoke(dt,push);
            const cargoText=c=>Math.round(c.volume*1000)+' / '+Math.round(c.capacity*1000)+' л';
            speedo.hidden=rear.active||T.loader;readout.textContent=(T.tipper?'🚚 ':T.loader?'🏗 ':'🚜 ')+Math.round(Math.abs(car.v)*3.6)+' км/ч'+(waitingForAnimal?' · Пропускаем животное':spin>1.45?(drag>.48&&!lowGear?' · Включите пониженную':' · Буксует'):'')+(T.tipper?' · '+cargoText(haul):towing()?' · прицеп '+(soilTrailer.volume?cargoText(soilTrailer):st.load.length+'/'+R.capacity):'')+(blade?.level>=0?(T.loader?' · ковш ':' · лопата ')+(blade.load>=.05?blade.load.toFixed(1).replace('.',',')+' м³':T.loader?'пустой':'пустая'):'');
            // Мусор у дороги грузится в прицеп сам.
            if(towing()&&!soilTrailer.volume&&litter?.grabNear&&st.load.length<R.capacity){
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
        placePins();
        if(!tracks&&earth?.tyreHistory?.stamps.size)tracks=createTyreTracks(THREE,scene,ground,earth);
        tracks?.refresh(driving?cur:res?.position||cur);
        spray?.update(dt);
        place(dt,advanced);
        if(driving)ruts(dt,Math.hypot(moved.dx,moved.dz));   // после place: пятна колёс уже на новом месте
        if(T.tipper)blade?.update(dt,st.tractor,bodies.tractor,0,false);
        else blade?.update(dt,cur,tractor,car.v,driving&&!rear.active);
        haul?.update(dt);
        digUI.update(dt);
        if(blade&&T.kind!=='tractor')blade.park(bodies.tractor,machines.tractor.len/2+.55);
        return moved;
    }
    // Где сидит житель: сиденье трактора в мире.
    let respond=driverResponse();
    const seatV=new THREE.Vector3();
    function seat(height=1.9){
        // The scanned wheel and seat are off centre. Bring shorter drivers
        // forward on the seat so both palms can reach a full turn.
        const slide=T.loader||T.tipper?0:.02+Math.max(0,Math.min(.11,(1.9-height)*.27));
        const seatX=T.loader||T.tipper?T.seat.x:-.06,seatY=T.seat.y,seatZ=T.seat.z+slide;
        seatV.set(seatX,seatY,seatZ);tractor.localToWorld(seatV);
        const sp=springs[st.drive];
        return {x:seatV.x,z:seatV.z,y:seatV.y,yaw:cur.yaw,pitch:sp.pitch+sway.pitch,roll:sp.roll+sway.roll,
            seatX,seatY,seatZ,roadY:seatV.y-sway.y,accel:car.accel,lateral:car.v*car.yawRate,loader:!!T.loader,tipper:!!T.tipper};
    }
    // Нажали на трактор/прицеп/табличку пешком — то же, что кнопка.
    function tap(ray){
        if(driving)return false;
        const hit=ray.intersectObjects([...Object.values(bodies),trailer,sign],true)[0];
        if(!hit||hit.distance>40)return false;
        let o=hit.object;while(o&&!o.userData.vehicle&&o!==sign)o=o.parent;
        const p=resident?.position;
        const k=o?.userData?.vehicle;
        if(o===sign||machines[k]&&!st[k].owned||!st.trailer.owned&&o===trailer){openShop();return true;}
        if(machines[k]){
            const v=st[k],m=machines[k];
            if(p&&near(p,v,m.len/2+1.8)){enter(k);return true;}
            const off=side(v.yaw,-(m.width/2+.7));
            api.walkTo?.(v.x+off.x,v.z+off.z);
            message('Подойди ближе и нажми «Сесть в '+m.name+'».');return true;
        }
        if(o===trailer){message(soilTrailer.volume?soilMessage():st.load.length?'В прицепе '+st.load.length+' из '+R.capacity+'. Вези на свалку за городом.':'Прицеп пустой. Прицепи его к трактору.');return true;}
        return false;
    }
    const grip=farmDriverGrip(THREE);
    function poseDriver(person,dt=1/60,armView=0){
        const s=seat(person.height);
        // При работе со стрелой водитель разворачивается вместе с сиденьем.
        // Не тянем ладони к переднему рулю через спину.
        const turn=T.loader?armView:0;
        s.yaw-=Math.PI*turn;
        poseTractorDriver(person,s,respond(s,dt),dt,()=>{if(turn<.01)grip(person,tractor);});
    }
    api={update,seat,animalHazard,poseDriver,tap,enter,exit,openShop,
        get driving(){return driving;},get speed(){return car.v;},get shake(){return car.shake;},get hitched(){return car.hitched;},
        get state(){return st;},rules:R,get box(){
            const sp=springs[st.drive];
            return {x:cur.x,z:cur.z,y:sp.y,yaw:cur.yaw,len:T.len,width:T.width,pitch:sp.pitch,roll:sp.roll,
                trailer:towing()?{...st.trailer,y:springP.y,pitch:springP.pitch,roll:springP.roll,len:P.len,width:P.width}:null};
        },objects:{tractor:bodies.tractor,jcb:bodies.jcb,trailer,sign,get tipper(){return bodies.tipper;}},
        blade,rear,soilTrailer,get haul(){return haul;},select,get machine(){return st.drive;},
        // для проверки: поместится ли трактор, высота земли
        fits:(x,z,yaw)=>clear({x,z,yaw},T.len,T.width),heightAt:ground,
        // для проверки: поставить трактор (и прицеп за ним) в точку
        put(x,z,yaw){car.grade=null;car.steep=scraping=0;trail?.reset();drag=softness=spin=0;cur.x=x;cur.z=z;cur.yaw=yaw;if(towing())towTrailer();save();place();}};
    return api;
}
