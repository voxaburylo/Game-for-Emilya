'use strict';
// Трактор и прицеп.
//
// У начала дороги из дома в город (у «Сосновый бор») стоит площадка «Сельхозтехника»:
// там продаются трактор и прицеп. Подойди — появится кнопка, в окне можно купить.
// Купленный трактор остаётся там, где ты его оставил (сохраняется в браузере).
//
// Управление на телефоне: руль слева, «Газ» и «Назад» справа.
// На компьютере W/S и A/D или стрелки, Пробел для торможения, E для посадки и выхода.
// Трактор не проезжает сквозь дома, деревья, заборы и мебель и не заезжает в реку.
//
// Прицеп: подъедь задом на 0,8 м к дышлу, остановись и нажми «Прицепить». С прицепом:
//  - мусор у дороги, мимо которого проезжаешь (ближе 3 м), сам грузится в прицеп (до 20 штук);
//  - пешком можно высыпать в прицеп мешок с мусором;
//  - заехал на свалку за городом — прицеп разгружается, ₵ 6 за штуку (как за мешок).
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
    reverseSpeed:3.6,     // м/с назад
    // Площадка «Сельхозтехника»: у начала грунтовой дороги к «Сосновый бор».
    dealer:{x:-25,z:11,yaw:1.57}
});

// Off the pine road and both valley approaches. Only move the unpurchased
// display stock. A saved machine or loan already in use keeps its position.
function displayParking(which,stored){
    const {x,z,yaw}=tractorRules.dealer,side=which==='jcb'?-5.5:-1.2;
    if(stored&&[stored.x,stored.z,stored.yaw].every(Number.isFinite)){
        const oldSide=which==='jcb'?-7.5:4.4;
        if(stored.owned||stored.loan||which==='tractor'||stored.yaw!==yaw||
            Math.hypot(stored.x-x+Math.cos(yaw)*oldSide,stored.z-z-Math.sin(yaw)*oldSide)>.02)return stored;
    }
    return {...stored,x:x-(which==='tractor'?0:7)-Math.cos(yaw)*side,
        z:z+Math.sin(yaw)*side,yaw,owned:false};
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

// Положение подножки, поручня и головок гидравлических рычагов
// в метрах в системе шасси. Самосвал уже имеет литую подножку.
const farmCab={
    tractor:{step:[.87,.50,.078],rail:[.746,1.47,.195],lever:[-.367,1.605,-.411]},
    jcb:{step:[.872,.382,.157],rail:[.712,1.39,.214],lever:[-.326,1.552,-.237],rear:[.28,1.617,-.699]},
    tipper:{step:[.843,.4665,2.258],rail:[1.008,1.47,2.035],lever:[.12,1.645,1.576]}
};
// У старого трактора нет кабины: поручень из гнутой трубы идёт от рамы к капоту
// (капот у скана сдвинут влево на 6,5 см),
// под ним литая ступенька на двух тягах. Всё одной сеткой с цветом в вершинах.
function fitFarmLadder(THREE,body){
    const {step,rail}=farmCab.tractor,{x:rx,y:ry,z:rz}=farmRest;
    const p=[],n=[],c=[],index=[],v=new THREE.Vector3(),m=new THREE.Matrix4(),tint=new THREE.Color();
    function put(geo,color,matrix){
        const base=p.length/3,a=geo.attributes.position,b=geo.attributes.normal;
        tint.setHex(color);
        for(let i=0;i<a.count;i++){
            v.fromBufferAttribute(a,i);if(matrix)v.applyMatrix4(matrix);p.push(v.x,v.y,v.z);
            v.fromBufferAttribute(b,i);n.push(v.x,v.y,v.z);c.push(tint.r,tint.g,tint.b);
        }
        for(const i of geo.index.array)index.push(base+i);
        geo.dispose();
    }
    const bar=(points,r,color,steps=points.length*3)=>put(new THREE.TubeGeometry(
        new THREE.CatmullRomCurve3(points.map(q=>new THREE.Vector3(...q)),false,'catmullrom',.35),steps,r,6),color);
    const block=(x,y,z,w,h,d,color)=>put(new THREE.BoxGeometry(w,h,d),color,m.makeTranslation(x,y,z));
    const iron=0x33302e,tread=0x5b554e,red=0x7d1f22;
    for(const side of [-1,1]){
        const [x,y,z]=step,[u,h,w]=rail;
        // Поручень: прямой участок под ладонью стоит там же, где раньше.
        bar([[side*.40,.93,w+.02],[side*(u-.10),h-.49,w],[side*(u-.02),h-.46,w],[side*u,h-.37,w],[side*u,h+.355,w],
            [side*(u-.03),h+.42,w+.02],[side*(u-.12),h+.44,w+.07],[side*(u-.36),h+.31,w+.24],[side*.27-.05,h+.17,w+.31],[side*.18-.065,h+.11,w+.33]],.0165,iron,24);
        // Ступенька: рамка и насечка поперёк, чтобы нога не скользила.
        const cx=side*(x-.10),half=.185;
        for(const o of [-.105,.105])block(cx,y-.022,z+o,2*half,.044,.016,red);
        for(const o of [-half,half])block(cx+o,y-.022,z,.016,.044,.226,red);
        for(let i=0;i<7;i++)block(cx+(i-3)*.05,y-.008,z,.022,.016,.20,tread);
        for(const o of [-.09,.09])bar([[side*.36,.80,z+o*.8],[side*.50,.77,z+o],[side*(x-.29),.66,z+o],[side*(x-.275),y+.02,z+o],[side*(x-.24),y-.02,z+o]],.0145,iron,9);
        // Подставка для ноги у коробки передач.
        block(side*rx,ry-.018,rz,.183,.022,.31,red);
        for(let i=-2;i<=2;i++)block(side*rx,ry-.004,rz+i*.057,.165,.010,.02,tread);
        for(const o of [-.09,.09])bar([[side*(rx-.02),ry-.02,rz+o],[side*(rx-.03),ry-.14,rz+o],[side*(rx-.09),ry-.27,rz+o]],.013,iron,6);
    }
    const geo=new THREE.BufferGeometry();
    geo.setAttribute('position',new THREE.Float32BufferAttribute(p,3));
    geo.setAttribute('normal',new THREE.Float32BufferAttribute(n,3));
    geo.setAttribute('color',new THREE.Float32BufferAttribute(c,3));
    geo.setIndex(index);
    const mesh=new THREE.Mesh(geo,new THREE.MeshStandardMaterial({vertexColors:true,roughness:.62,metalness:.25}));
    mesh.name='farmLadder';mesh.castShadow=mesh.receiveShadow=true;
    body.add(mesh);
}
function fitCabHardware(THREE,body,kind){
    const {step,rail,lever,rear}=farmCab[kind],parts=[];
    const part=(x,y,z,w,h,d,color=0x424645)=>parts.push([x,y,z,w,h,d,color]);
    const farm=kind==='tractor';
    if(farm)fitFarmLadder(THREE,body);
    for(const side of [-1,1]){
        const [x,y,z]=step,[u,v,w]=rail;
        if(farm){part(side*u,v,w,.041,.71,.041,0x1b1b1d);continue;}   // резиновая накладка на поручне
        if(kind!=='tipper'){
            part(side*(x-.196),y-.025,z,.607,.05,.265);
            for(const off of [-.088,.088])part(side*.498,y+.145,z+off,.046,.32,.035);
        }
        part(side*u,v,w,.037,.78,.037,0x343437);
        const span=kind==='tipper'?.176:.27;
        for(const offset of [-.39,.39])part(side*(u-span/2),v+offset,w,span+.035,.035,.035);
    }
    function handle([x,y,z],dir=1){
        part(dir*x,y-.242,z,.031,.45,.031);
        part(dir*x,y,z,.063,.080,.063,0x26282a);
        part(dir*x,y+.046,z,.047,.012,.047,0xda9c3a);
    }
    handle(lever);
    if(rear){handle(rear);handle(rear,-1);}
    const kit=new THREE.InstancedMesh(farm?new THREE.CylinderGeometry(.5,.5,1,10):new THREE.BoxGeometry(),
        new THREE.MeshStandardMaterial({roughness:.66,metalness:.36}),parts.length);
    kit.name='cabControls';
    const m=new THREE.Matrix4(),tint=new THREE.Color();
    parts.forEach(([x,y,z,w,h,d,color],i)=>{
        kit.setMatrixAt(i,m.makeScale(w,h,d).setPosition(x,y,z));
        kit.setColorAt(i,tint.setHex(color));
    });
    body.add(kit);
}

// Переход идёт в координатах подножки, даже когда корень персонажа
// уже перенесён в кабину или на землю. При сходе фазы идут обратно.
function cabBoarding(THREE,chassis){
    const {step,rail}=farmCab[chassis.userData.vehicle];
    const smooth=THREE.MathUtils.smoothstep;
    const target=new THREE.Vector3(),delta=target.clone(),pole=target.clone(),axis=target.clone();
    const q=new THREE.Quaternion(),inv=q.clone();
    return (person,t,leaving,side)=>{
        const u=leaving?1-t:t;
        if(u>=.96)return;
        const j=person.joints,limb=side<0?'r':'l';
        const foot=j['foot'+limb],rest=person.rideFeet[limb==='l'?0:1];
        const [x,y,z]=step;
        const plant=smooth(u,.06,.29)*(1-smooth(u,.47,.74));
        const pull=smooth(u,.17,.35)*(1-smooth(u,.49,.70));
        // Подъём таза начинается с согнутой ноги. Не растягиваем кости,
        // когда подножка слишком далеко от исходной точки подхода.
        const rise=.61+.23*smooth(u,.28,.54);
        target.set(-side*(x+.09),y+rest.sole+rise*rest.length,z-.075);
        chassis.localToWorld(target);
        j.hips.getWorldPosition(delta).lerp(target,smooth(u,0,.50)*(1-smooth(u,.41,.96)));
        j.hips.position.copy(j.hips.parent.worldToLocal(delta));
        target.set(-side*x,y+rest.sole,z);
        chassis.localToWorld(target);
        q.setFromAxisAngle(axis.set(0,1,0),Math.PI+side*.68);
        q.premultiply(chassis.quaternion).multiply(rest.neutral);
        foot.quaternion.slerp(q.premultiply(foot.parent.getWorldQuaternion(inv).invert()),plant);
        pole.set(side*.6,0,1).transformDirection(chassis.matrixWorld);
        fitLimb(j['thigh'+limb],j['shin'+limb],foot,
            target.sub(foot.getWorldPosition(delta)).multiplyScalar(plant),pole);
        const hand=person.grip?.[limb];
        if(!hand||!pull)return;
        target.set(-side*rail[0],rail[1]+.69*(person.height-1.55),rail[2]);
        chassis.localToWorld(target);
        axis.set(0,1,0).transformDirection(chassis.matrixWorld);
        delta.set(side,-.15,.26).transformDirection(chassis.matrixWorld);
        pole.set(-side,-1,-.6).transformDirection(chassis.matrixWorld);
        hand.reach(target,axis,delta,pole,pull);
        hand.close(pull,true);
    };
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
        fitCabHardware(THREE,body,kind);
        finishFarmTyres(THREE,wheels,loader);
    }
    return wheels;
}

// The original scan has bare running boards well below the seated feet.
// fitFarmLadder builds two ribbed footrests beside the transmission.
const farmRest={x:.345,y:1,z:-.235};

// A telescoping shaft ends in a flanged hub. Both parts share one turned
// profile and draw call. The shaft follows suspension travel, the sleeve
// turns with the rim so its outer lip stays recessed inside the wheel.
function rigAxleJoints(THREE,body,wheels,loader){
    const profile=[[0,0],[.62,0],[.68,.04],[.68,.58],[.74,.61],[.74,.66],
        [.69,.68],[.69,.77],[.94,.79],[1,.83],[1,.95],[.95,1],[0,1]];
    const shape=new THREE.LatheGeometry(profile.map(([r,h])=>new THREE.Vector2(r,h)),12);
    const metal=new THREE.MeshStandardMaterial({color:loader?0x443f36:0x2f2926,roughness:.63,metalness:.42});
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
            // The scanned front beam already reaches the king pins. Only the
            // short stub between beam and hub follows the suspension.
            const stub=w.front&&!loader;
            pose.position.set(w.x*(stub?.76:.37),w.y,w.z);
            axis.subVectors(w.o.position,pose.position);
            section(i,stub?.048:w.front?.092:.125,axis.length());
            const depth=loader?(w.front?.17:.205):(w.front?.115:.235);
            axis.set(sign,0,0).applyQuaternion(w.o.quaternion);
            pose.position.copy(w.o.position).addScaledVector(axis,-depth);
            section(i+4,w.r*(stub?.2:w.front?.32:.54),depth*.84);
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
            mat.customProgramCacheKey=()=>loader?'loader-tyre-v3':'tractor-tyre-v4';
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
                        vec3 rubber=diffuseColor.rgb*${loader?'0.89+vec3(.015,.016,.017)':'1.'}+${loader?'.021':'0.'}*tread;
                        ${loader?'rubber+=vec3(.24,.135,.06)*soil*(.28+.72*tread);':''}
                        diffuseColor.rgb=mix(diffuseColor.rgb,rubber,tyre);
                        ${loader?'diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.64,.43,.16),paint*.89);':''}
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
    let reverse=0,look=0,work=0,hold=0,gas=0,brake=0,regrip=0;
    const limit=(v,m)=>Math.max(-m,Math.min(m,v));
    return (s,dt)=>{
        const last=previous||s;
        previous=s;
        const rate=1/Math.max(.001,dt),smooth=-Math.expm1(-dt*10);
        const vy=limit((s.roadY-last.roadY)*rate,2);
        velocity+=(vy-velocity)*(-Math.expm1(-dt*4));
        const kick=vy-velocity;
        const dp=limit((s.pitch-last.pitch)*rate,1.6),dr=limit((s.roll-last.roll)*rate,1.6);
        pitch+=(limit(.42*s.pitch+.085*dp+.016*s.accel-.065*kick,.22)-pitch)*smooth;
        roll+=(limit(.46*s.roll+.1*dr-.018*s.lateral,.23)-roll)*smooth;
        compression+=(limit(-.036*kick,.038)-compression)*smooth;
        // При движении назад один взгляд через левое плечо. Дрожание
        // скорости у нуля не должно перезапускать жест на каждом кадре.
        const speed=s.speed||0,steer=s.steer||0,arm=s.armView||0;
        if(speed<-.15)reverse=Math.min(1.32,reverse+dt);
        else if(speed>-.035)reverse=0;
        const glance=reverse>0?1-THREE.MathUtils.smoothstep(reverse,.72,1.32):0;
        const observe=arm?-(s.swing||0)*.55:glance*.94-steer*.45*Math.min(1,Math.abs(speed));
        look+=(limit(observe,1.04)-look)*(-Math.expm1(-dt*6.7));
        gas+=((s.gas||0)-gas)*smooth;
        brake+=((s.brake?1:0)-brake)*smooth;
        const shift=Math.sign(steer)*THREE.MathUtils.smoothstep(Math.abs(steer),.40,.60);
        regrip+=(shift-regrip)*smooth;
        // Рука успевает лечь на рычаг и при одиночном касании отвала.
        hold=s.tool?.31:Math.max(0,hold-dt);
        work+=((hold>0?1:0)-work)*smooth;
        if(work<.001&&!hold)work=0;
        return {pitch,roll,compression,look,gas,brake,arm,regrip,work};
    };
}

// Откидная подставка закреплена на сиденье и разворачивается вместе с ним.
function cabFootboard(THREE,chassis){
    const pad=new THREE.InstancedMesh(new THREE.BoxGeometry(),
        new THREE.MeshStandardMaterial({color:0x484743,roughness:.8}),3);
    const m=new THREE.Matrix4();
    pad.setMatrixAt(0,m.makeScale(.58,.045,.46).setPosition(0,-.0225,-.046));
    for(const side of [-1,1])pad.setMatrixAt(side<0?1:2,
        m.makeScale(.04,.318,.046).setPosition(side*.233,.149,.162));
    pad.name='cabFootboard';
    chassis.add(pad);
    return pad;
}

function poseTractorDriver(person,s,motion,dt,gripRim){
    const {body,joints:j}=person;
    const v=(...coords)=>new THREE.Vector3(...coords);
    if(!s.frame)body.position.set(s.x,s.y,s.z);
    // Сиденье JCB вращается вокруг местной вертикали, включая склон.
    if(motion.arm&&(s.pitch||s.roll)){
        body.rotation.set(s.pitch,s.yaw+Math.PI*motion.arm,s.roll,'YXZ');
        body.rotateY(Math.PI*(1-motion.arm));
    }else body.rotation.set(-s.pitch,s.yaw+Math.PI,-s.roll,'YXZ');
    person.play('sit',24,dt,undefined,true);
    const scale=person.height/1.76*(s.size||1),child=(person.model==='elina'||person.model==='girl');
    // У Элины короче руки. В самосвале она сидит ближе к переднему
    // краю подушки. На кочках оставляем локтям запас для поворота руля.
    const slide=child?(s.tipper?.15:0)+.2*(1.2-person.height):
        s.tipper?.36*Math.max(0,1.68-person.height):0;
    const response=child?.5:1;
    const local=(x,y,z)=>v(x,y,z).applyQuaternion(body.quaternion);
    const seat=(x,y,z)=>local(x,y,z).add(s.frame?s:body.position);
    // Move the skeleton instead of the navigation point. Both thighs stay
    // centred on the seat in all three axes even across a tilted hillside.
    const mid=j.thighl.getWorldPosition(v()).lerp(j.thighr.getWorldPosition(v()),.5);
    const hip=j.hips.getWorldPosition(v()).sub(mid).add(seat(0,.133*scale+motion.compression*response,-slide));
    j.hips.position.copy(j.hips.parent.worldToLocal(hip));
    function lean(bone,pitch,roll,yaw=0){
        const q=bone.parent.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(body.quaternion);
        const delta=new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch,yaw,roll));
        bone.quaternion.premultiply(q.clone().multiply(delta).multiply(q.invert()));
    }
    const glance=motion.look||0,twist=glance*(child?.045:.14);
    lean(j.spine,motion.pitch*response+(s.frame?.085:-.135),motion.roll*response,twist);
    lean(j.neck,.10+.27*s.pitch-.28*motion.pitch*response,.28*s.roll-.3*motion.roll*response,glance*.53);
    lean(j.head,-.08*(motion.arm||0),0,glance*.47-twist);
    // Эмилия не дотянется до пола взрослого водителя с согнутыми коленями.
    const extra=s.chassis?.userData;
    if(child&&extra){
        const board=extra.footboard??=cabFootboard(THREE,s.chassis);
        board.visible=true;
        board.scale.setScalar(scale);
        const at=seat(0,-.226*scale-person.rideFeet[0].sole,-.36*scale-slide);
        board.position.copy(s.chassis.worldToLocal(at));
        board.quaternion.copy(s.chassis.quaternion).invert().multiply(body.quaternion);
    }else if(extra?.footboard)extra.footboard.visible=false;
    // Grip opposite points on the inclined steering rim. Elbows can flex
    // while the hands and the boots follow the machine, not the torso.
    for(const side of ['l','r']){
        const sign=side==='r'?1:-1;
        const foot=j['foot'+side],{neutral,sole}=person.rideFeet[side==='l'?0:1];
        // На самосвале плита пола заканчивается на 1,1285 м. Высота
        // опоры фиксирована, длина ноги влияет на вынос ботинка.
        const pressure=side==='r'?motion.gas||0:motion.brake||0;
        const floor=s.carFloor??(s.tipper?1.1285:.911);
        const pedal=child?seat(sign*.13*scale,-.226*scale,-.36*scale-slide-.018*pressure):
            s.frame?seat(sign*.145,floor+sole-s.seatY,-.53*scale):
            s.loader||s.tipper?seat(sign*.205,floor+sole-s.seatY,-.425*scale-.028*pressure):
            seat(sign*farmRest.x+s.seatX,farmRest.y+sole-s.seatY,s.seatZ-farmRest.z+.06-.028*pressure);
        foot.quaternion.copy(foot.parent.getWorldQuaternion(new THREE.Quaternion()).invert()
            .multiply(body.quaternion).multiply(neutral));
        if(pressure<1)lean(foot,.08*(1-pressure),0);
        fitLimb(j['thigh'+side],j['shin'+side],foot,pedal.sub(foot.getWorldPosition(v())),local(sign*(child?.10:.58),.5,-1));
    }
    gripRim();
}

function farmDriverGrip(THREE){
    const point=new THREE.Vector3(),axis=point.clone(),approach=point.clone(),pole=point.clone();
    // Use the visible rim as the parent frame, including steering, pitch
    // and roll. There is no second angle to drift out of sync with the wheel.
    return (person,chassis,weight=1,motion={})=>{
        const wheel=chassis.userData.rim;
        if(!wheel||!person.grip)return;
        wheel.updateWorldMatrix(true,false);
        const {r,up}=chassis.userData.carWheel||farmRims[chassis.userData.vehicle],forward=Math.sqrt(1-up*up);
        const thickness=chassis.userData.vehicle==='tipper'?.018:.020;
        // Более низкий хват и разведённые локти уменьшают перегиб
        // запястий Элины на дальнем краю обода при полном повороте.
        const child=(person.model==='elina'||person.model==='girl'),arm=motion.arm||0;
        const cab=farmCab[chassis.userData.vehicle];
        const rear=cab?.rear?THREE.MathUtils.smoothstep(arm,.66,.95):0;
        const drive=1-THREE.MathUtils.smoothstep(arm,0,.23);
        for(const side of ['l','r']){
            const sign=side==='l'?1:-1;
            const hand=person.grip[side];
            // При большом угле поворота одна ладонь скользит по ободу,
            // на мгновение ослабляя хват. Вторая держит ту же спицу.
            const move=Math.max(0,sign*(motion.regrip||0));
            const angle=child?-.30-.14*move:-.12-.185*move;
            const c=Math.cos(angle),s=Math.sin(angle);
            const work=side==='r'&&!rear?(motion.work||0):0;
            if(rear){
                const [x,y,z]=cab.rear;
                point.set(-sign*x,y,z).applyMatrix4(chassis.matrixWorld);
                axis.set(0,1,0).transformDirection(chassis.matrixWorld);
                approach.set(sign*.65,-.16,-1).transformDirection(chassis.matrixWorld);
            }else{
                point.set(sign*r*c,r*s*up,r*s*forward).applyMatrix4(wheel.matrixWorld);
                axis.set(-sign*s,c*up,c*forward).transformDirection(wheel.matrixWorld);
                approach.set(-sign*(child?1.3:.48),-forward,up).transformDirection(chassis.matrixWorld);
                if(work){
                    point.lerp(pole.fromArray(cab.lever).applyMatrix4(chassis.matrixWorld),work);
                    axis.lerp(pole.set(0,1,0).transformDirection(chassis.matrixWorld),work).normalize();
                    approach.lerp(pole.set(-sign*.65,-.16,1).transformDirection(chassis.matrixWorld),work).normalize();
                }
            }
            const contact=weight*(rear||drive);
            const dir=rear?-1:1;
            pole.set(sign*dir*(child?1.85:.65),-1,-.5*dir).transformDirection(chassis.matrixWorld);
            // Переключаемся между двумя фиксированными профилями в момент
            // ослабления хвата. Ширина головки гидравлического рычага — 63 мм.
            const radius=rear||work>.5?.0315:thickness;
            hand.reach(point,axis,approach,pole,contact,radius);
            const loosen=move*(1-move)*(1-(motion.work||0));
            hand.close(contact*(1-2.75*Math.max(loosen,work*(1-work))),radius);
        }
    };
}

// Захват остаётся на исходной кнопке. Движение пальца читаем по координатам,
// чтобы большим пальцем можно было плавно переложить руль, не отпуская газ.
function bindDrivePad(pad,pedals,blocked){
    const buttons=Array.from(pad.querySelectorAll('button[data-k]'));
    const wheel=pad.querySelector('.steering'),carPad=pad.id==='car-drive';
    const contacts=new Map();
    function sync(){
        let steer=0;
        pedals.gas=pedals.reverse=false;pedals.press=0;
        for(const touch of contacts.values()){
            if(touch.turn)steer+=touch.axis;
            else if(touch.key){pedals[touch.key]=true;pedals.press=Math.max(pedals.press,touch.press||0);}
        }
        pedals.steer=Math.max(-1,Math.min(1,steer));
        for(const b of buttons){
            const k=b.dataset.k;
            b.classList.toggle('on',k==='left'?steer<0:k==='right'?steer>0:pedals[k]);
        }
    }
    function move(t,e){
        if(t.turn){
            const offset=(e.clientX-t.center)/t.radius;
            // Небольшая мёртвая зона по центру и полный выворот у стрелок.
            const u=Math.min(1,Math.max(0,(Math.abs(offset)-.09)/.62));
            // Больше хода для небольших поправок, полный выворот у края.
            t.axis=Math.sign(offset)*(carPad?u*(.48+.52*u):u);
        }else{
            // Палец можно перевести между педалями без потери захвата руля.
            if(carPad)t.key=null;
            for(const {key,r} of t.pedals){
                if(!r||e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)continue;
                t.key=key;
                // Сила нажатия у машины: верх и середина педали — до пола, сползающий вниз палец отпускает её.
                t.press=Math.max(.25,Math.min(1,(r.bottom-e.clientY)/((r.bottom-r.top)*.45)));
            }
        }
        sync();
    }
    function release(e){
        if(contacts.delete(e.pointerId))sync();
    }
    for(const b of buttons){
        const key=b.dataset.k,turn=key==='left'||key==='right';
        b.addEventListener('pointerdown',e=>{
            if(blocked()||e.button>0||contacts.has(e.pointerId))return;
            e.preventDefault();e.stopPropagation();
            const touch={key,turn,button:b};
            if(turn){
                const r=wheel.getBoundingClientRect();
                touch.radius=r.width/2;touch.center=r.left+touch.radius;
            }else touch.pedals=buttons.filter(b=>['gas','reverse'].includes(b.dataset.k))
                .map(b=>({key:b.dataset.k,r:b.getBoundingClientRect?.()}));
            contacts.set(e.pointerId,touch);
            try{b.setPointerCapture(e.pointerId);}catch{} // Отпускание также слушаем на окне.
            move(touch,e);
            try{navigator.vibrate?.(8);}catch{}
        });
        b.addEventListener('pointermove',e=>{
            const t=contacts.get(e.pointerId);
            if(t?.button!==b)return;
            if(e.buttons===0||blocked()){release(e);return;}
            move(t,e);
        });
        for(const event of ['pointerup','pointercancel','lostpointercapture']){
            b.addEventListener(event,e=>{if(contacts.get(e.pointerId)?.button===b)release(e);});
        }
        b.addEventListener('contextmenu',e=>e.preventDefault());
    }
    addEventListener('pointerup',release,true);
    addEventListener('pointercancel',release,true);
    return ()=>{contacts.clear();pedals.hand=false;sync();};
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
        const remaining=speed-dt*Math.max(3.8,8/(1+.22*load)-.48*down);
        return remaining<.01?0:dir*remaining;
    }
    if(!throttle&&speed<.10)return 0;
    const resistance=.43+.025*speed*speed+.74*softness+1.9*drag+(lowGear?1.55:0);
    const cap=lowGear?2.3:dir>0?8.4:4.6;
    let change;
    if(!throttle){
        // Keep precise stops for hitching and tipping. Let the machine
        // roll out at road speed and on descents in high range.
        const parking=Math.max(0,Math.min(1,(2-speed)*1.5)) * Math.max(0,1-Math.abs(grade)*6);
        change=lowGear?down*.18-5.6:down*.78-resistance-1.4*parking;
    }else{
        // The gearbox holds its requested speed while it has torque in
        // reserve. Downhill overrun is possible even with the pedal released.
        const target=Math.abs(want),climb=Math.max(0,-down);
        const drive=driveContact?pull/(1+load)-climb*(lowGear?.14:.245):0;
        // На пониженной передача удерживает спуск, пока колёса в контакте.
        const overrun=lowGear?Math.min((target-speed)/dt,down*.4-resistance-2.1):down*.78-resistance-.8;
        change=Math.max(overrun,Math.min(drive,(target-speed)/dt));
        if(speed>target)change=Math.max(change,-2.3-.55*climb);
        if(!driveContact)change=down*.78-resistance;
    }
    // Never flip into reverse or jump in speed when the range changes.
    return dir*Math.max(0,Math.min(Math.max(cap,speed-4*dt),speed+dt*change))||0;
}

// Помощник заднего хода с прицепом (как Trailer Backup Assist у пикапов).
// Руль задаёт, куда поедет ПРИЦЕП: вправо — корма прицепа идёт вправо, отпустил —
// прицеп едет прямо. Передние колёса трактора сами держат нужный угол сцепки.
// steer −1…1, fold — курс трактора минус курс прицепа. Возвращает угол передних колёс.
function trailerBackup(steer,fold,{base,hitch,tongue,limit,grip=1}){
    const wanted=-.62*steer;
    const bend=Math.max(-1.3,Math.min(1.3,.9*(wanted-fold)));
    const tan=base*(bend-Math.sin(fold)/tongue)/(1+hitch/tongue*Math.cos(fold))/grip;
    return Math.max(-limit,Math.min(limit,Math.atan(tan)));
}

function createTractor(THREE,scene,{night=()=>false,ground,collision,boarding,resetInput=()=>{},blocked=()=>false,litter,shadeMaterial,limit,message,react,coins,pay,earth,smash,hitWall,animals=[],hens,roadSplash}){
    const R=tractorRules,storage='riverside.walk.tractor.v1';
    const wet=(x,z)=>!globalThis.WorldWeather?.winter&&ground(x,z)<(typeof riverLevel==='number'?riverLevel:4.38)+.12;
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
    if(earth?.job)st=earth.job.state.fleet;
    else try{st=JSON.parse(localStorage.getItem(storage)||'{}')||{};}catch{}
    const D=R.dealer;
    const fwd=(yaw,d)=>({x:Math.sin(yaw)*d,z:Math.cos(yaw)*d});
    const side=(yaw,d)=>({x:-Math.cos(yaw)*d,z:Math.sin(yaw)*d});   // вправо от направления yaw
    const okPos=o=>o&&[o.x,o.z,o.yaw].every(Number.isFinite);
    st.tractor=displayParking('tractor',st.tractor);
    st.jcb=displayParking('jcb',st.jcb);
    // Самосвал создаётся только по вызову из JCB. Старые сохранения
    // не получают новую машину посреди уже застроенного двора.
    if(!okPos(st.tipper)||!st.tipper.owned)st.tipper={owned:false,soil:0};
    if(st.tipper.owned)enableTruck();
    st.drive=st.drive==='tipper'&&st.tipper.owned?'tipper':st.drive==='jcb'&&st.jcb.owned?'jcb':'tractor';
    let cur=st[st.drive];T=machines[st.drive];
    st.trailer=displayParking('trailer',st.trailer);
    st.load=Array.isArray(st.load)?st.load.slice(0,R.capacity):[];
    // A shift may lend the two machines. Never persist a loan as ownership.
    let loan;
    function save(){
        if(earth?.job)return;
        const data=loan?{...st,...loan}:st;   // loan.drive — на чём ездил до смены
        try{localStorage.setItem(storage,JSON.stringify(data));}catch{}
    }

    // ---------- модели ----------
    const root=new THREE.Group();root.name='tractor';scene.add(root);
    const loader=THREE.GLTFLoader?new THREE.GLTFLoader():null;
    function holder(kind,url,scale,yawFix){
        const g=new THREE.Group();g.userData.vehicle=kind;root.add(g);
        const inner=new THREE.Group();inner.rotation.y=yawFix;g.add(inner);
        if(earth?.job&&kind!=='jcb'){g.visible=false;return g;}
        loader?.load(url,m=>{
            const s=m.scene;s.scale.setScalar(scale);s.updateMatrixWorld(true);
            const box=new THREE.Box3().setFromObject(s,true),c=box.getCenter(new THREE.Vector3());
            s.position.set(-c.x,-box.min.y,-c.z);
            s.traverse(o=>{if(o.isMesh){o.castShadow=o.receiveShadow=true;}});
            inner.add(s);globalThis.VehicleFinish?.apply(s,kind);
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
        fitCabHardware(THREE,bodies.tipper,'tipper');
        root.add(bodies.tipper);
    }
    if(st.tipper.owned)addTruck();
    let tractor=bodies[st.drive];   // машина, в которую садимся/за рулём которой сидим
    const trailer=holder('trailer','models/trailer.glb',P.scale,Math.PI/2);

    // Мусор, который лежит в прицепе (копии моделей из litter.js).
    const cargo=new THREE.Group();trailer.add(cargo);
    const cargoSpots=[[0,0],[-.3,.44],[.3,-.42],[.28,.46],[-.28,-.44],[0,.8],[0,-.8],[-.33,0],[.33,.02],[.02,.42]];
    function showCargo(){
        cargo.clear();
        st.load.forEach((k,i)=>{
            const g=new THREE.Group();
            // Внутри бортов (1,28 × 2,17 м, середина z −0,50) и от середины к краям:
            // первый мешок лежит посреди кузова, а не висит на борту.
            const [x,z]=cargoSpots[i%cargoSpots.length],layer=Math.floor(i/cargoSpots.length);
            g.position.set(x+layer*.09,.73+layer*.27+(i%3)*.02,-.504+z);
            g.rotation.y=i*1.7;g.scale.setScalar(.92);cargo.add(g);
            litter?.model?.(k,m=>{if(m)g.add(m.clone());});
        });
    }
    showCargo();

    // Табличка «Сельхозтехника» с ценами.
    function signTexture(lines){
        const c=document.createElement('canvas');c.width=512;c.height=256;const g=c.getContext('2d');
        if(globalThis.WalkSigns)WalkSigns.board(g,'tractor',lines[0],lines.slice(1));
        else{
            g.fillStyle='#fffaf0';g.fillRect(0,0,512,256);
            g.fillStyle='#193e33';g.textAlign='center';g.font='700 44px system-ui';
            lines.forEach((s,i)=>g.fillText(s,256,65+i*76,470));
        }
        const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;return t;
    }
    const sign=new THREE.Group();root.add(sign);
    // T5: лицо таблички только спереди. Раньше плоскость была двусторонней, и из кабины трактора
    // надпись читалась задом наперёд. Сзади — изнанка из досок, как у настоящей таблички.
    const board=new THREE.Mesh(new THREE.PlaneGeometry(1.6,.8),new THREE.MeshLambertMaterial({map:signTexture(['Сельхозтехника','Трактор · ₵ '+R.tractorPrice,'Экскаватор · ₵ '+R.jcbPrice,'Прицеп · ₵ '+R.trailerPrice])}));
    board.position.y=1.55;sign.add(board);
    const boardBack=new THREE.Mesh(new THREE.PlaneGeometry(1.6,.8),new THREE.MeshLambertMaterial({color:0x6b5238}));
    boardBack.rotation.y=Math.PI;boardBack.position.set(0,1.55,-.004);sign.add(boardBack);
    const postMat=new THREE.MeshLambertMaterial({color:0x5a4632});
    for(const x of [-.7,.7]){const post=new THREE.Mesh(new THREE.BoxGeometry(.08,1.95,.08),postMat);post.position.set(x,.97,0);post.castShadow=true;sign.add(post);}
    {const s=side(D.yaw,-3.4),f=fwd(D.yaw,2.2);sign.position.set(D.x+s.x+f.x,ground(D.x+s.x+f.x,D.z+s.z+f.z),D.z+s.z+f.z);sign.rotation.y=D.yaw;}
    const refreshSign=globalThis.WalkSigns?.anchor?.(sign,ground,earth,postMat);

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
        // На стоянке не повторяем 12 замеров, если и машина, и опора прежние.
        const terrain=earth?.terrainRevision;
        if(!reset&&sp.atRest&&terrain!==undefined&&sp.x===o.x&&sp.z===o.z&&sp.yaw===o.yaw&&
            sp.terrain===terrain&&sp.wild===earth.wildRevision&&sp.revision===earth.revision)return;
        sp.x=o.x;sp.z=o.z;sp.yaw=o.yaw;
        sp.terrain=terrain;sp.wild=earth?.wildRevision;sp.revision=earth?.revision;
        const c=Math.cos(o.yaw),s=Math.sin(o.yaw);
        const [fx,,fz]=axles.front,[bx,,bz]=axles.rear;
        const road=sp.road??=new Float64Array(4);
        const previous=sp.last??=new Float64Array(4);
        const loads=sp.loads??=new Float64Array(4);
        // Проекция осей на землю укорачивается на уклоне. Вращение YXZ
        // такое же, как у кузова в settle. На первом кадре опора ещё неизвестна.
        const pitch=reset?0:sp.pitch||0,roll=reset?0:sp.roll||0;
        const longitudinal=Math.cos(pitch),lateral=Math.cos(roll),cross=Math.sin(pitch)*Math.sin(roll);
        sp.span=(fz-bz)*longitudinal;
        for(let i=0;i<4;i++){
            const x=(i&1?1:-1)*(i<2?bx:fx),z=i<2?bz:fz;
            const along=z*longitudinal+x*cross;
            const px=o.x+x*lateral*c+along*s,pz=o.z-x*lateral*s+along*c;
            const surface=ground(px,pz),deck=earth?.foundationAt?.(px,pz)?.deck;
            // Колесо опирается и на склоны по обе стороны от оси.
            // Высота соседнего контакта учитывает кривизну протектора.
            const radius=(i<2?axles.rear:axles.front)[3];
            const d=radius*.35,drop=radius*(1-Math.sqrt(1-.35*.35));
            const side=Math.max(ground(px+s*d,pz+c*d),ground(px-s*d,pz-c*d))-drop;
            const tyre=Math.max(surface,Math.min(surface+.22,side));
            // В трясине у реки колесо проседает в жижу (bog.js), до 30 см.
            const sink=typeof bogDepth==='function'?bogDepth(px,pz,surface):0;
            road[i]=deck>tyre&&deck-surface<=.85?deck:tyre-sink;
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
        // Упор одной оси наклоняет кузов. Поднимать обе оси на всю
        // высоту кочки нужно лишь при одновременном сжатии спереди и сзади.
        let rearStop=0,frontStop=0;
        for(let i=0;i<4;i++){
            const y=sp.h+(i<2?-sp.nose:sp.nose)+(i&1?sp.bank:-sp.bank);
            const excess=road[i]-y-compression;
            if(i<2)rearStop=Math.max(rearStop,excess);
            else frontStop=Math.max(frontStop,excess);
        }
        // Bottoming out is a one-sided collision, never a pull toward the ground.
        const stop=Math.max(frontStop,rearStop);
        if(stop>0){
            const limit=(fz-bz)*.38;
            const pitch=Math.max(-limit-sp.nose,Math.min(limit-sp.nose,(frontStop-rearStop)*.5));
            sp.nose+=pitch;
            sp.h+=Math.max(frontStop-pitch,rearStop+pitch);
            sp.v=Math.max(0,sp.v);
        }
        sp.mask=0;
        for(let i=0;i<4;i++){
            const y=sp.h+(i<2?-sp.nose:sp.nose)+(i&1?sp.bank:-sp.bank);
            if(y-road[i]<=droop)sp.mask|=1<<i;
        }
        sp.atRest=stop===0&&dt>0&&sp.mask===15&&Math.abs(sp.v)+Math.abs(sp.vn)+Math.abs(sp.vb)<1e-5;
        const slope=2*sp.nose/(fz-bz);
        sp.pitch=-Math.asin(Math.max(-.76,Math.min(.76,slope)));
        sp.roll=Math.asin(Math.max(-.56,Math.min(.56,2*sp.bank/(fx+bx)/Math.cos(sp.pitch))));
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
            const index=(w.front?2:0)+(w.x>0?1:0);
            const dy=sp.road[index]-patch.y-.009;
            w.o.position.set(w.x,w.y,w.z).addScaledVector(lift,Math.max(-droop,Math.min(compression,dy)));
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
            shadow.visible=!!vehicle.userData.ready&&vehicle.visible;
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
    function cargoMessage(full,short){
        if(/^Нет места за/.test(short||''))tryOther(1);
        if(short&&driving&&!T.loader)driverNotice(short,full);
        else message(full);
    }
    const soilTrailer=createSoilTrailer(THREE,{earth,collision,state:st,trailer,save,message:cargoMessage});
    let haul=null;
    function setupTruck(){
        springs.tipper={};
        shades.tipper=vehicleShade(bodies.tipper,machines.tipper);
        haul=createHaul(THREE,{earth,ground,collision,state:st,body:bodies.tipper,save,message:cargoMessage});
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
            car.shake=Math.min(1,car.shake+(-fall-2.2)*.35);globalThis.walkBlackbox?.event('tractor-drop',-fall);
            if(fall<-4)car.v*=.76;
        }
    }
    // У рамы и петли на GLB свои точки крепления. Тяга следует за обеими
    // подвесками, включая стоянку, когда водитель пересел в погрузчик.
    let drawbar;
    const barUp=new THREE.Vector3(0,1,0),barAxis=new THREE.Vector3(),rollAxis=new THREE.Vector3();
    function alignDrawbar(){
        const body=bodies.tractor;
        if(!car.hitched||!body.userData.ready||!trailer.userData.ready){
            if(drawbar)drawbar.visible=false;
            return;
        }
        if(!drawbar){
            const profile=[[0,0],[.078,0],[.078,.12],[.058,.15],[.058,.56],[.068,.57],
                [.068,.63],[.044,.64],[.044,.89],[.061,.92],[.061,1],[0,1]];
            drawbar=new THREE.Mesh(new THREE.LatheGeometry(profile.map(([r,h])=>new THREE.Vector2(r,h)),12),
                new THREE.MeshStandardMaterial({color:0x5a514b,metalness:.46,roughness:.62}));
            drawbar.name='drawbar';drawbar.castShadow=drawbar.receiveShadow=true;
            root.add(drawbar);
        }
        drawbar.visible=true;
        drawbar.position.set(0,.38,-1.30).applyQuaternion(body.quaternion).add(body.position);
        barAxis.set(0,.37,1.62).applyQuaternion(trailer.quaternion).add(trailer.position).sub(drawbar.position);
        drawbar.scale.y=barAxis.length();
        drawbar.quaternion.setFromUnitVectors(barUp,barAxis.divideScalar(drawbar.scale.y||1));
    }
    function place(dt,advanced=false){
        trailer.visible=true;
        for(const k in bodies){
            const b=bodies[k],o=st[k];
            // некупленный погрузчик тоже стоит у «Сельхозтехники» — на витрине,
            // а самосвал без хозяина нужен только на смене в карьере
            b.visible=k!=='tipper'||o.owned;
            if(!b.visible){shades[k](o);continue;}
            if(b.userData.footboard&&(!driving||b!==tractor))b.userData.footboard.visible=false;
            if(!advanced||b!==tractor)parked(o,farmAxles[k],springs[k],dt);
            settle(b,o,springs[k],b===tractor?sway:null);
            shades[k](o);
        }
        if(!advanced||!towing())parked(st.trailer,farmAxles.trailer,springP,dt);
        settleTrailer(advanced&&towing());
        alignDrawbar();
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
    let driving=false,wasPaused=false;
    let checkingTrailer=false,checkingCab=false;
    collision?.add((x0,z0,x1,z1,out)=>{
        // За рулём сам трактор (и прицепленный прицеп) себе не мешает, а отцепленный прицеп — твёрдый.
        const list=[];
        for(const k in bodies)if(!(driving||checkingCab)||bodies[k]!==tractor)list.push([st[k],machines[k].len,machines[k].width]);
        if(!checkingTrailer&&(!driving||!towing()))list.push([st.trailer,P.len,P.width]);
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
    let power=1,crash=0;   // garage.js: мощность при поломке и сила последнего удара
    const car={v:0,steer:0,hitched:!!st.trailer.hitched,accel:0,yawRate:0,shake:0,steep:0,throttle:0,shiftWait:0,shiftDir:0};
    place();
    // прицеп цепляется только к старому трактору (у погрузчика сзади экскаватор)
    function hitchPoint(){const o=st.tractor,h=fwd(o.yaw,machines.tractor.hitch);return {x:o.x+h.x,z:o.z+h.z};}
    const towing=()=>car.hitched&&!!T.trailer;
    function tonguePoint(){const h=fwd(st.trailer.yaw,P.tongue);return {x:st.trailer.x+h.x,z:st.trailer.z+h.z};}
    // Прицеп тянется за сцепкой: дышло всегда упирается в сцепку трактора.
    function towTrailer(target=st.trailer){
        const h=hitchPoint();
        const dx=h.x-target.x,dz=h.z-target.z,d=Math.hypot(dx,dz)||1;
        target.x=h.x-dx/d*P.tongue;target.z=h.z-dz/d*P.tongue;
        target.yaw=Math.atan2(dx,dz);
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
        else{car.v=-Math.sign(car.v)*Math.min(.65,hard*.105);car.shake=Math.min(1,.35+hard*.15);globalThis.walkBlackbox?.event('tractor-hit',hard);try{navigator.vibrate?.(hard>3?60:30);}catch{}}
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
            // Низкий камень трактор переезжает: только трясёт.
            if(shape.rock&&shape.r<.8&&!trailer){if(vehicleContact(b,shape).gap<0)rockUnder=.25;continue;}
            const h=vehicleContact(b,shape);
            if(h.gap>=0)continue;
            const approach=vehicleContact(a,shape).gap-h.gap;
            if(approach<=1e-7)continue;
            if(!hit||h.gap<hit.gap){hit=h;hit.wall=shape.wall;hit.round=shape.r!==undefined?shape:null;}
            if(shape.wall){
                const side=Math.abs((shape.x-b.x)*b.c-(shape.z-b.z)*b.s);
                (sections??=[]).push({key:shape.wall,approach,side});
            }
        }
        if(hit?.wall)hit.sections=sections;
        return hit;
    }
    let scraping=0,rockUnder=0;
    // assisted — положение руля на экране, когда колёсами правит помощник;
    // stuckCue — куда ехать, если упёрлись: 1 вперёд, −1 назад (подсвечиваем педаль).
    let assisted=null,hitchArmed=false,stuckCue=0,cueTime=0,struggle=0,easy=0,autoLow=false,afterStop=null;
    function tryOther(dir){stuckCue=dir;cueTime=4;}
    // «Нажал на ходу» — сначала сами тормозим, потом делаем.
    function whenStopped(fn){
        if(Math.abs(car.v)<.02&&car.shiftWait<=0){car.v=0;fn();}
        else afterStop={fn,time:4};
    }
    // Трактор почти стоит, а газ нажат: сам включаем пониженную («черепаху»)
    // и выключаем, когда выехали на ровное. Ребёнок не обязан знать про передачи.
    function gearbox(dt,pushing){
        if(lowGear&&!autoLow)return;
        if(!lowGear){
            const hard=pushing&&cueTime<=0&&!waitingForAnimal&&Math.abs(car.v)<.4&&(spin>.5||drag>.3||Math.abs(car.grade||0)>.3);
            struggle=hard?struggle+dt:0;
            if(struggle>.8){shiftRange(true);autoLow=true;easy=0;}
        }else{
            const free=Math.abs(car.grade||0)<.2&&drag<.2&&spin<.3;
            easy=free||!pushing?easy+dt:0;
            if(easy>(free?1:3))shiftRange(false);
        }
    }
    // Почти в лоб в дерево/столб: если оно не точно по центру, машину
    // сносит вбок по его боку, как в жизни, а не прилипает к стволу.
    function glance(o,next,hit,dt){
        const s=hit.round;if(!s)return false;
        const c=Math.cos(o.yaw),t=Math.sin(o.yaw);
        const u=(o.x-s.x)*c-(o.z-s.z)*t;
        const side=Math.abs(u)>.12?Math.sign(u):-Math.sign(car.steer);
        if(!side)return false;
        const speed=Math.abs(car.v),step=Math.max(.02,Math.min(.12,speed*dt*.9));
        const fx=next.x-o.x,fz=next.z-o.z;
        for(const k of [.5,0]){
            next.x=o.x+fx*k+c*side*step;next.z=o.z+fz*k-t*side*step;next.yaw=o.yaw;
            if(!solidHit(o,next)){
                car.v*=Math.exp(-dt*2.2);car.shake=Math.max(car.shake,.12);scraping=.12;
                return true;
            }
        }
        return false;
    }
    function deflect(o,next,hit,dt){
        const dx=next.x-o.x,dz=next.z-o.z,normal=dx*hit.x+dz*hit.z;
        const tangent=dx*hit.z-dz*hit.x,speed=Math.abs(car.v);
        if(Math.abs(tangent)<.55*speed*dt)return glance(o,next,hit,dt);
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
    // Машина уже в воде (стояла на льду, а настала весна): вперёд, где мельче, пускаем.
    function shallower(o,next,len){
        const deep=q=>{const f=fwd(q.yaw,len*.5);return [1,-1].map(k=>wet(q.x+f.x*k,q.z+f.z*k)?20-ground(q.x+f.x*k,q.z+f.z*k):0);};
        const a=deep(o),b=deep(next);
        return a[0]+a[1]>0&&b[0]+b[1]<a[0]+a[1]+.01&&Math.abs(next.x)<limit-3&&Math.abs(next.z)<limit-3;
    }
    // Застряла между водой, склоном и деревом (с прицепом это бывало и насовсем): педали давят, а машина
    // не отъехала и на 80 см. Попробовал обе педали — 5 с, держит одну — 9 с, потом ставим рядом на ровное.
    // Легковые делают то же (rescue в car-physics.js), карьер — своё (pitRescue в pit-work.js).
    let jam=null;
    function unjam(dt,throttle){
        if(!throttle||waitingForAnimal||earth?.job||hitchArmed)return;
        if(!jam||jam.k!==st.drive||Math.hypot(cur.x-jam.x,cur.z-jam.z)>.8){jam={k:st.drive,x:cur.x,z:cur.z,a:0,b:0};return;}
        if(throttle>0)jam.a+=dt;else jam.b+=dt;
        if(jam.a+jam.b<(Math.min(jam.a,jam.b)>1?5:9))return;
        const dir=jam.a>=jam.b?1:-1;jam=null;
        const spot=jamSpot(dir);
        if(spot){api.put(spot.x,spot.z,spot.yaw);car.v=car.steer=0;car.shake=.2;}
    }
    function jamSpot(dir){
        const from={...cur},low=ground(from.x,from.z),tow=towing();
        const was=tow&&{...st.trailer};
        const flat=(o,len,width)=>{
            const f=fwd(o.yaw,len*.5),r=side(o.yaw,width*.5),h=ground(o.x,o.z);
            return [[1,0],[-1,0],[0,1],[0,-1]].every(([a,b])=>Math.abs(ground(o.x+f.x*a+r.x*b,o.z+f.z*a+r.z*b)-h)<(a?.3*len*.5:.55))&&!earth?.foundationAt?.(o.x,o.z);
        };
        const roomy=q=>{
            if(!clear(q,T.len,T.width)||!flat(q,T.len,T.width))return false;
            // Впереди должно быть куда ехать, иначе застрянет снова.
            const f=fwd(q.yaw,3.5),next={x:q.x+f.x,z:q.z+f.z,yaw:q.yaw};
            if(!clear(next,T.len,T.width)||Math.abs(ground(next.x,next.z)-ground(q.x,q.z))>1.4)return false;
            if(!tow)return true;
            const back=fwd(q.yaw,T.hitch-P.tongue),t={x:q.x+back.x,z:q.z+back.z,yaw:q.yaw};
            checkingTrailer=true;
            try{return clear(t,P.len,P.width)&&flat(t,P.len,P.width);}finally{checkingTrailer=false;}
        };
        for(const r of [2,3.5,5,7,9,12,15,19,24])for(let i=0;i<16;i++){
            const a=from.yaw+(dir>0?0:Math.PI)+(i%2?1:-1)*Math.ceil(i/2)*Math.PI/8;
            const x=from.x+Math.sin(a)*r,z=from.z+Math.cos(a)*r;
            // Не через реку и не со дна оврага на скалу.
            if(Math.abs(ground(x,z)-low)>5)continue;
            let river=false;
            for(let k=1;k<r&&!river;k++)river=wet(from.x+(x-from.x)*k/r,from.z+(z-from.z)*k/r);
            if(river&&!wet(from.x,from.z))continue;
            for(const turn of [0,Math.PI/4,-Math.PI/4,Math.PI/2,-Math.PI/2,Math.PI]){
                const q={x,z,yaw:from.yaw+turn};
                if(!roomy(q))continue;
                if(was){const b=fwd(q.yaw,T.hitch-P.tongue);Object.assign(st.trailer,{x:x+b.x,z:z+b.z,yaw:q.yaw});}
                return q;
            }
        }
        return null;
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
    const truckLoad=()=>haul.volume/haul.capacity*haul.density/1440;
    const towedMass=()=>trailerLoad()*(soilTrailer.volume?soilTrailer.density/1440:1);
    function gripStep(dt,throttle,hand){
        if(!earth?.wheelSoftness){spin=0;for(const w of tractor.userData.wheels||[])w.scrub=0;return;}
        const power=hand||car.v*throttle<-.05?0:Math.min(1,Math.abs(throttle));
        const cargo=T.tipper ? .24*truckLoad() : towing() ? .1+.19*towedMass() : T.loader ? .05*(blade?.mass||0)/1440 : 0;
        let weight=0,total=0,resistance=0;
        spin=0;
        for(const w of tractor.userData.wheels||[]){
            const previous=w.scrub||0;
            w.scrub=0;
            if(!w.grounded||w.contactX===undefined){w.soil=0;continue;}
            const soft=earth.wheelSoftness(w.contactX,w.contactZ);
            const depth=soft?earth.rutAt(w.contactX,w.contactZ):0;
            // Песок рыхлый, но не мокрый: колесо буксует и зарывается, а грязью не покрывается.
            const sand=earth.sandAt?earth.sandAt(w.contactX,w.contactZ):0;
            const mud=Math.max(0,(soft-.54)/.46),wet=Math.max(mud,.9*sand);
            const channel=Math.min(1,depth/.18);
            // Посреди трясины (bog.js) колесо засасывает: без пониженной передачи машина застревает.
            const suck=typeof bogDepth==='function'?bogDepth(w.contactX,w.contactZ,ground(w.contactX,w.contactZ))/.3:0;
            const bog=Math.min(1.4,wet*(.25+.75*channel)+.75*suck);
            const mass=(w.front?.68:1+cargo)*w.normal;
            weight+=mass;total+=soft*mass;resistance+=mass*bog;
            w.soil=sand?mud*(1-sand):wet;
            if(w.front)continue;
            // Relative tread velocity in m/s. Easing off the throttle lets
            // the tyre bite again, even in an already compacted trench.
            const torque=Math.max(0,(power-.24)/.76)*(lowGear?.36:1);
            const launch=1/(1+Math.abs(car.v)*.58);
            // Soil which supports the tyre without sinking has static grip.
            // Demand rises in a rut or when an axle is unloaded over a crest.
            const available=(1-.55*channel)*Math.min(1,w.normal);
            const excess=Math.max(0,wet-.56*available);
            const demand=Math.sign(throttle)*torque*torque*wet*excess*(.8+1.9*launch+1.35*channel)*(1+cargo);
            // Wheel speed builds over several lugs under load. Bite returns
            // faster when easing off. No residual spin on dry soil or braking.
            if(demand){
                const start=previous*demand>0?previous:0;
                const response=Math.abs(start)<Math.abs(demand)?12:24;
                w.scrub=start+(demand-start)*(-Math.expm1(-response*dt));
            }
            spin=Math.max(spin,Math.abs(w.scrub));
        }
        const f=-Math.expm1(-dt*8);
        softness+=((weight?total/weight:0)-softness)*f;
        drag+=((weight?Math.min(1,resistance/weight*(1+cargo)):0)-drag)*f;
    }
    function drive(dt,throttle,steerIn,hand){
        const o=cur;
        throttle=Math.max(-1,Math.min(1,throttle));steerIn=Math.max(-1,Math.min(1,steerIn));
        // Встречная педаль сначала останавливает машину. Пауза нужна только
        // при смене направления на ходу, с места назад трогаемся сразу.
        const requested=Math.sign(throttle);
        if(hand||requested!==car.shiftDir)car.shiftWait=0;
        if(!hand&&car.v*requested<0){
            car.shiftDir=requested;car.shiftWait=.3;
        }
        if(car.shiftWait>0){
            if(!car.v)car.shiftWait=Math.max(0,car.shiftWait-dt);
            hand=true;throttle=0;
        }
        car.throttle=throttle;
        // Уклон под трактором по ходу движения (плюс — в гору).
        const axles=farmAxles[T.kind];
        // Reuse the suspension samples. A single rock under the centre of
        // the chassis is not a hill, and the trailer can still be climbing
        // when the front wheels have already crossed the crest.
        const support=springs[st.drive],road=support.road;
        let survey=(road[2]+road[3]-road[0]-road[1])/(2*support.span);
        if(towing()){
            const r=springP.road;
            const slope=(r[2]+r[3]-r[0]-r[1])/(2*springP.span);
            survey+=(slope-survey)*(.16+.18*trailerLoad());
        }
        car.grade=((car.grade??survey)-survey)*Math.exp(-dt*12)+survey;
        const grade=car.grade;
        const load=T.tipper ? .55*truckLoad() :
            towing() ? .18+.39*towedMass() :
            T.loader ? .12+.08*(blade?.mass||0)/1440 : 0;
        const dir=Math.sign(throttle)||Math.sign(car.v);
        const up=grade*dir;   // >0 — едем в гору
        // Сколько можно разогнаться: в гору меньше, с горы чуть больше.
        const hill=Math.max(.18,Math.min(1.22,1-up*(up>0?1.05:.67)));
        let want=(throttle>0?throttle*R.maxSpeed*hill:throttle<0?throttle*R.reverseSpeed*hill:0)*power;   // power: поломка (garage.js)
        want*=(1-.23*softness-.32*softness*softness)*(1-.53*drag);   // мягкий грунт тормозит
        // Low range trades top speed for pulling force. Limit speed with
        // the existing acceleration/braking integrator, including in reverse.
        if(lowGear){
            const crawl=throttle*(throttle<0?1.18:1.85)*Math.max(.65,Math.min(1,hill))*(1-.18*drag);
            const descent=Math.max(0,Math.min(1,(-up-.28)/.7));
            want=crawl*(1-.39*descent);
        }
        // Wheels shear saturated clay faster than they can climb the rut.
        // A lighter throttle or low range restores grip, including in reverse.
        want*=mireTraction(drag,spin,lowGear);
        // С прицепом назад не спешим: на 13 км/ч угол сцепки не удержать и в жизни.
        if(throttle<0&&towing())want=Math.max(want,-2.4);
        // К дышлу подкатываем плавно и встаём рядом, а не бьём в прицеп.
        if(throttle<0&&hitchArmed)want=Math.max(want,-Math.sqrt(2.4*Math.max(0,(trailerGuide()?.behind??9)-.4))-.12);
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
        // Плавный срыв сцепления на уступе. Пониженная JCB использует
        // обе оси. На рыхлом грунте и с тяжёлым кузовом запас тяги меньше.
        const contact=support.mask;
        const allWheel=lowGear&&T.loader;
        const driveContact=(contact&(allWheel?15:3))!==0;
        const tractionLimit=(allWheel?1.19:lowGear?1.02:.93)-.18*softness-.13*load-.16*drag;
        const slip=Math.max(0,Math.min(1,(up-tractionLimit+.26)/.26));
        const stalled=slip>=1&&throttle!==0;
        want*=1-slip*.92;
        car.steep=stalled?Math.min(1,car.steep+dt):Math.max(0,car.steep-2*dt);
        if(slip>0&&!yielding&&safeSpeed>0){
            for(const w of tractor.userData.wheels||[]){
                if(!w.grounded||w.front&&!allWheel)continue;
                const shear=throttle*slip*(lowGear?.65:1.2);
                if(Math.abs(w.scrub||0)<Math.abs(shear))w.scrub=shear;
                spin=Math.max(spin,Math.abs(w.scrub));
            }
        }
        if(car.steep>.35&&lowGear){
            if(Math.abs(car.v)<.1)tryOther(throttle>0?-1:1);
            const now=performance.now();
            if(now-steepTold>4000){
                steepTold=now;
                message('Слишком круто. Сделай съезд положе.');
            }
        }
        const v0=car.v;
        const pull=lowGear?2.65*(1-.2*softness):2.4*(1-.46*softness)*(1-.6*drag*Math.min(1,spin/2));
        if(contact)car.v=vehicleSpeed(car.v,dt,{grade,throttle,want,pull,load,softness,drag,lowGear,
            brake:hand||yielding||safeSpeed===0||stalled,driveContact});
        scraping=Math.max(0,scraping-dt);
        if(rockUnder>0){rockUnder-=dt;car.shake=Math.max(car.shake,.22);car.v*=Math.exp(-dt*1.2);}
        car.accel=(car.v-v0)/Math.max(dt,1e-3);
        // Руль: плавно, к центру возвращается быстрее; на скорости угол меньше.
        const maxSteer=.62*(1-.45*Math.min(1,Math.abs(car.v)/R.maxSpeed));
        let target=steerIn*maxSteer;
        const backing=throttle<0&&car.v<=0,base=axles.front[2]-axles.rear[2];
        if(backing&&towing())target=trailerBackup(steerIn,wrap(o.yaw-st.trailer.yaw),
            {base,hitch:-machines.tractor.hitch,tongue:P.tongue,limit:maxSteer,grip:1-.32*drag});
        else if(backing&&!steerIn){
            // Почти подъехал к дышлу: трактор сам чуть подруливает к нему.
            const g=trailerGuide(),bend=g&&hitchBend(g);
            if(g&&g.behind>.3&&g.skew<1&&Math.abs(bend)<=hitchTurn)target=Math.max(-maxSteer,Math.min(maxSteer,Math.atan(base*bend)));
        }
        assisted=backing&&towing()?steerIn*maxSteer:null;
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
            crash=Math.max(crash,Math.abs(car.v));   // удар для поломок (garage.js)
            if(!broken)tryOther(car.v>0?-1:1);
            bump(broken?null:car.v>0?'Впереди препятствие. Сдай назад или поверни.':'Сзади препятствие.');
            if(broken)message('Повреждена стена. Чтобы восстановить её, открой «Стройка» и нажми «Назад».');
            return {dx:0,dz:0};
        }
        if(offRoad(next,T.len,T.width)&&!shallower(o,next,T.len)){
            tryOther(car.v>0?-1:1);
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
            const stuck=solidHit(old,st.trailer,true)||offRoad(st.trailer,P.len,P.width)&&!shallower(old,st.trailer,P.len);
            if(animal||stuck||fold>1.3&&car.v<0){
                Object.assign(st.trailer,old);
                if(animal)return animalStop();
                tryOther(stuck&&car.v>0?-1:1);
                if(stuck)bump('Прицеп за что-то зацепился. Поверни или сдай назад.');
                else{car.v=0;const now=performance.now();if(now-foldTold>3000){foldTold=now;driverNotice('Выпрями прицеп\nПроедь вперёд','Прицеп складывается! Проедь немного вперёд прямо, потом снова назад.');}}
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
.tractor-pin .tp-price{position:absolute;top:100%;left:50%;transform:translateX(-50%);margin-top:5px;white-space:nowrap;
  background:#fffaf0;color:#24302a;border-radius:11px;padding:2px 9px;font:800 15px var(--ui-font,system-ui);box-shadow:0 2px 7px #0004}
/* За рулём кнопки не следуют за перспективой камеры. */
.tractor-pin.loader-exit{left:auto;right:max(10px,env(safe-area-inset-right));top:calc(max(10px,env(safe-area-inset-top)) + 60px);
 margin:0;width:46px;height:46px}
.tractor-pin.loader-exit svg{width:28px;height:28px}
.tractor-pin.trailer-link{right:calc(max(10px,env(safe-area-inset-right)) + 56px)}
.tractor-pin.trailer-link.attach{display:flex;justify-content:center;align-items:center;gap:6px;width:auto;border-radius:23px;padding:0 13px;font:800 14px var(--ui-font,system-ui)}
.tractor-pin.attach svg{width:23px}
body.pc-drive .tractor-pin.attach span::after{content:' (T)'}
/* На узком экране оставляем место слева для «Выгрузить». */
@media(max-width:400px){
 body:has(#dig-tools:not([hidden])) .tractor-pin.trailer-link.attach{width:46px;padding:0}
 body:has(#dig-tools:not([hidden])) .tractor-pin.attach span{display:none}
}
#drive-meter{position:fixed;z-index:6;top:var(--hud-top,10px);right:calc(var(--hud-right,10px) + 52px);
 width:86px;height:44px;border-radius:13px;background:#203b32eb;color:#fff;box-shadow:0 2px 9px #0003;
 display:grid;align-content:center;text-align:center;pointer-events:none;font:800 15px/1.2 var(--ui-font,system-ui);font-variant-numeric:tabular-nums}
#drive-meter span{font-size:12px;color:#b7ebce}
#drive-meter.reverse span{color:#ffda87}
#drive-meter.braking span{color:#ffb9a1}
#drive-meter[hidden],body:not(.driving) :is(#tractor-speed,#drive-meter),
body:has(#life-menu[open],dialog[open],#hero-panel:not([hidden]),#goals-panel:not([hidden])) :is(#drive-meter,:is(#tractor-drive,#car-drive),#tractor-keys,#blade-lever,#vehicle-center){display:none}
.tractor-pin:active{transform:scale(.9)}
.tractor-pin.main{animation:tractor-pin 1.6s ease-in-out infinite}
@keyframes tractor-pin{50%{box-shadow:0 0 0 9px #2f7a5233,0 4px 14px #0005}}
.tractor-pin[hidden]{display:none}
@media(prefers-reduced-motion:reduce){.tractor-pin.main{animation:none}#tractor-drive button.cue:not(.on){animation:none;outline:4px solid #ffcf69}}
body:has(#landscape-menu:not([hidden]),#life-menu[open],#hero-panel:not([hidden]),#goals-panel:not([hidden]),dialog[open]) .tractor-pin{display:none}
body.driving #land-act{display:none}
#tractor-speed{position:fixed;left:50%;transform:translateX(-50%);bottom:max(12px,env(safe-area-inset-bottom));z-index:6;background:#203b32dc;color:#fff;border-radius:12px;font:700 14px var(--ui-font,system-ui);pointer-events:none;display:flex;align-items:center;justify-content:center;gap:9px;width:max-content;max-width:94vw;height:52px;box-sizing:border-box;padding:4px 14px}
#tractor-speed span{min-width:0;line-height:1.25;white-space:pre-line;font-size:15px;font-variant-numeric:tabular-nums}
#tractor-speed span:empty,#tractor-speed i:empty,#tractor-speed u[hidden]{display:none}
#tractor-speed i{display:flex;align-items:center;gap:6px}#tractor-speed i img{width:44px;height:44px;object-fit:contain}#tractor-speed i svg{width:32px;height:32px}
#tractor-speed u{width:70px;height:14px;border-radius:7px;background:#ffffff30;overflow:hidden;text-decoration:none}
#tractor-speed u b{display:block;height:100%;border-radius:7px;background:#ffcf69}
/* Мигает та педаль (или стрелка руля), которую надо нажать сейчас. */
#tractor-drive button.cue:not(.on){animation:tractor-cue .9s ease-in-out infinite}
@keyframes tractor-cue{50%{background:#ffcf69;color:#432f12;box-shadow:0 0 0 7px #ffcf6977}}
#tractor-speed.ready span{color:#b9ffd0}
#tractor-speed button{pointer-events:auto;touch-action:manipulation;min-height:42px;flex:none;border:1px solid #fff6;background:#416353;color:#fff;border-radius:9px;padding:0 11px;font:700 13px var(--ui-font,system-ui)}
#tractor-speed button[aria-pressed=true]{background:#ffda87;color:#382d15;border-color:#fff1b6}
#tractor-range{position:fixed;z-index:6;left:max(12px,env(safe-area-inset-left));bottom:calc(max(12px,env(safe-area-inset-bottom)) + 78px + var(--drive-size));
 width:44px;height:44px;border-radius:50%;padding:0;display:grid;place-items:center;touch-action:manipulation;cursor:pointer;
 background:#12382dde;color:#cfe9d6;border:1px solid #ffffff94;box-shadow:0 3px 8px #10261a40}
#tractor-range svg{width:32px;height:32px}
#tractor-range[aria-pressed=true]{background:#ffda87;color:#382d15;border-color:#fff1b6}
#tractor-range[hidden],body:not(.driving) #tractor-range,body.garage-open #tractor-range,
body:has(#life-menu[open],dialog[open],#hero-panel:not([hidden]),#goals-panel:not([hidden])) #tractor-range{display:none}
/* Две независимые зоны под большие пальцы. Между ними остаётся место
   для обзора. Размеры учитывают безопасную область и высоту нижней панели. */
body.driving #pad{display:none}
body:is(.driving,.in-car){--drive-size:clamp(64px,17vmin,92px)}
:is(#tractor-drive,#car-drive){
 --k:var(--drive-size);--b:calc(max(12px,env(safe-area-inset-bottom)) + 60px);
 --left:max(12px,env(safe-area-inset-left));--right:max(14px,env(safe-area-inset-right));
 --wheel:calc(var(--k)*2 + 12px);--pedal:calc(var(--k) + 2px);
 position:fixed;inset:auto 0 0 0;z-index:6;pointer-events:none;
 -webkit-user-select:none;user-select:none;-webkit-touch-callout:none;-webkit-tap-highlight-color:transparent}
:is(#tractor-drive,#car-drive)[hidden]{display:none}
:is(#tractor-drive,#car-drive)>*{position:absolute;pointer-events:auto;touch-action:none}
:is(#tractor-drive,#car-drive) button{box-sizing:border-box;touch-action:none;margin:0;padding:0;color:#fff;border:0;background:none;
 display:grid;place-content:center;justify-items:center;cursor:pointer;font:800 13px/1.1 var(--ui-font,system-ui)}
:is(#tractor-drive,#car-drive) .steering,:is(#tractor-drive,#car-drive) .horn,:is(#tractor-drive,#car-drive) .pedal{
 box-sizing:border-box;border:1px solid #ffffff94;background:#12382dde;
 box-shadow:0 3px 8px #10261a40,inset 0 1px #ffffff38,inset 0 -3px #0002}
:is(#tractor-drive,#car-drive) .steering{
 bottom:var(--b);left:var(--left);width:var(--wheel);height:calc(var(--k) + 8px);
 border-radius:35px;display:flex;align-items:stretch}
:is(#tractor-drive,#car-drive) .turn{flex:1;border-radius:33px 10px 10px 33px;justify-content:start;padding-left:9%}
:is(#tractor-drive,#car-drive) .turn.right{border-radius:10px 33px 33px 10px;justify-content:end;padding:0 9% 0 0}
:is(#tractor-drive,#car-drive) .turn svg{width:22px}
:is(#tractor-drive,#car-drive) .turn.on,:is(#tractor-drive,#car-drive) .horn:active{background:#ffcf69;color:#432f12}
:is(#tractor-drive,#car-drive) .rim{position:absolute;align-self:center;left:50%;width:39%;margin-left:-19.5%;pointer-events:none;
 filter:drop-shadow(0 2px 2px #10261a70)}
:is(#tractor-drive,#car-drive) .horn{left:var(--left);bottom:calc(var(--b) + var(--k) + 18px);
 width:44px;height:44px;border-radius:50%}
:is(#tractor-drive,#car-drive) .horn svg{width:24px}
#vehicle-center{position:fixed;z-index:6;left:calc(max(12px,env(safe-area-inset-left)) + 54px);
 bottom:calc(max(12px,env(safe-area-inset-bottom)) + 78px + var(--drive-size));width:44px;height:44px;
 display:grid;place-items:center;border-radius:50%;padding:0;touch-action:manipulation;
 background:#12382dde;color:white;border:1px solid #ffffff94;box-shadow:0 3px 8px #10261a40;cursor:pointer}
body.keys-drive #vehicle-center,body:has(#dig-pad:not([hidden])) #vehicle-center{
 left:auto;right:calc(var(--hud-right,10px) + 146px);top:var(--hud-top,10px);bottom:auto}
body:has(#dig-pad:not([hidden])) #vehicle-center{right:calc(var(--hud-right,10px) + 52px)}
#vehicle-center[hidden],body:not(.driving) #vehicle-center,body:has(#dig-pad:not([hidden])):has(#drive-meter:not([hidden])) #vehicle-center{display:none}
@media(max-width:460px){body.keys-drive #vehicle-center{display:none}}
:is(#tractor-drive,#car-drive) .pedal{
 right:var(--right);bottom:var(--b);width:var(--pedal);height:var(--k);
 gap:6px;border-radius:19px;font-variant-numeric:tabular-nums;transition:background-color .08s}
:is(#tractor-drive,#car-drive) .pedal svg{width:26px;height:22px;pointer-events:none}
:is(#tractor-drive,#car-drive) .gas{height:calc(2*var(--k) + 8px);background:#145339ec;border-color:#b6ecc5}
:is(#tractor-drive,#car-drive) .gas svg{height:calc(var(--k)*.93);width:calc(var(--k)*.58);color:#b2e9be}
/* T5: у трактора и машины одни и те же педали на одних местах: справа газ, слева от него
   «назад» (стрелка вниз): на ходу он тормозит, потом едет назад, отдельного тормоза нет (23.12.2026). */
:is(#tractor-drive,#car-drive) .reverse{right:calc(var(--right) + var(--pedal) + 9px);height:calc(1.35*var(--k));background:#483b25ee;border-color:#ffda84}
:is(#tractor-drive,#car-drive) kbd{font:600 12px system-ui;opacity:.82}
@media(pointer:coarse),(max-width:600px){:is(#tractor-drive,#car-drive) kbd{display:none}}
:is(#tractor-drive,#car-drive) .reverse svg{color:#ffda84}
:is(#tractor-drive,#car-drive) .pedal.on{box-shadow:inset 0 3px 6px #0003;border-color:white;transform:translateY(2px)}
:is(#tractor-drive,#car-drive) .gas.on{background:#89df9b;color:#123623}
:is(#tractor-drive,#car-drive) .gas.on svg,:is(#tractor-drive,#car-drive) .reverse.on svg{color:inherit}
:is(#tractor-drive,#car-drive) .reverse.on{background:#ffda84;color:#392a13}
@media(max-width:365px){body:is(.driving,.in-car){--drive-size:58px}}
@media(max-height:465px){body:is(.driving,.in-car){--drive-size:clamp(55px,16vmin,68px)}}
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
#tractor-dialog .td-permit{display:flex;align-items:center;justify-content:center;gap:12px;font-size:30px}
#tractor-dialog .td-permit img{width:76px;height:76px;object-fit:contain}
#tractor-dialog #buy-dig-permit::before{content:'✓';font-size:26px}#tractor-dialog #buy-dig-permit+button::before{content:'✕';font-size:22px}
#tractor-dialog p{margin:0}#tractor-dialog small{color:#6b776d}
#tractor-dialog .td-row{display:flex;align-items:center;gap:10px;padding:10px 12px;border-radius:12px;background:#fff;border:1px solid #dfe3d6;font:600 14px var(--ui-font,system-ui);color:#24302a;text-align:left;width:100%}
#tractor-dialog .td-row b{font-size:26px}#tractor-dialog .td-row span{flex:1}#tractor-dialog .td-row span small{display:block;font-weight:500}
#tractor-dialog .td-row i{font-style:normal;font-weight:800;color:#8a6d1f;white-space:nowrap}
#tractor-dialog button.td-row:disabled{opacity:.5}
#tractor-dialog button.td-row.td-short i{color:#a33}
#tractor-dialog button.td-row:has(.td-owned):disabled{opacity:1;background:#eef7ef;border-color:#9fd0ae}
#tractor-dialog .td-row img{width:64px;height:64px;object-fit:contain;flex:none}`;
    document.head.append(css);
    const pins=[];   // круглые значки над машиной (вместо кнопок сверху экрана)
    const speedo=document.createElement('div');speedo.id='tractor-speed';speedo.hidden=true;document.body.append(speedo);
    const meter=document.createElement('div'),direction=document.createElement('span'),speed=document.createElement('b');
    meter.id='drive-meter';meter.hidden=true;meter.append(speed,direction);document.body.append(meter);
    let notice='',noticeTime=0;
    function driverNotice(short,full=short){
        notice=short;noticeTime=2.4;message(full);
    }
    function updateDashboard(dt,brake){
        noticeTime=Math.max(0,noticeTime-dt);
        meter.hidden=rear.active&&!noticeTime;
        const stopping=brake||car.shiftWait>0;
        const label=noticeTime&&(T.loader||rear.active)?notice:stopping?'Тормоз':car.v<0?'Назад':car.v>0?'Вперёд':'Стоим';
        const rate=Math.round(Math.abs(car.v)*3.6)+' км/ч';
        if(speed.textContent!==rate)speed.textContent=rate;
        if(direction.textContent!==label)direction.textContent=label;
        meter.classList.toggle('reverse',car.v<0);
        meter.classList.toggle('braking',!!stopping);
        // Что показать: картинка, стрелка «куда ехать» и число. Слова остаются
        // в aria-label для взрослых, дети понимают плашку и мигающую педаль без чтения.
        const litres=c=>Math.round(c.volume*1000)+' / '+Math.round(c.capacity*1000)+' л';
        const guide=trailerGuide(),cues=new Set();
        let pic='',glyph='',num='',fill=null,label2='',ready=false;
        if(T.tipper){pic='';glyph='truck';num=litres(haul);fill=haul.volume/haul.capacity;label2='Кузов · '+num;}
        else if(towing()){
            const soil=soilTrailer.volume;
            pic='trailer';num=soil?litres(soilTrailer):st.load.length+'/'+R.capacity;
            fill=soil?soil/soilTrailer.capacity:st.load.length/R.capacity;label2='Прицеп · '+num;
        }
        if(!T.tipper&&!T.loader&&blade?.level>=0){
            pic='blade';fill=null;num=blade.load>=.05?Math.round(blade.load*1000)+' л':'';label2='Отвал '+(num||'пуст');
        }
        if(guide&&guide.behind>=-hitchReach){
            pic='trailer';fill=null;num=guide.gap.toFixed(1).replace('.',',')+' м';
            if(guide.gap<=hitchReach){ready=true;num='';glyph='link';label2=car.v?'Остановись для сцепки':'Можно прицепить';}
            else{
                const bend=hitchBend(guide),away=guide.behind<.3||Math.abs(bend)>hitchTurn||guide.skew>1.2;
                glyph=away?'up':'down';cues.add(away?'gas':'reverse');
                if(!away&&Math.abs(guide.across)>.25)cues.add(guide.across>0?'right':'left');
                label2='До сцепки '+num+'. '+(away?'Подай вперёд':'Сдавай прямо');
            }
        }
        if(T.tipper&&haul.busy){glyph='dump';label2='Идёт разгрузка';}
        if(spin>1.45&&lowGear&&cueTime<=0){glyph='slow';label2='Буксует';}
        if(waitingForAnimal){pic='paw';glyph='stop';num='';fill=null;label2='Пропускаем животное';}
        if(afterStop){glyph='stop';label2='Тормоз';}
        if(blade?.collecting&&!car.throttle)cues.add('gas');
        if(cueTime>0&&!afterStop){
            if(car.throttle===stuckCue||car.v*stuckCue>.3)cueTime=0;
            else{cues.clear();cues.add(stuckCue>0?'gas':'reverse');glyph=stuckCue>0?'up':'down';label2=stuckCue>0?'Подай вперёд':'Сдай назад';}
        }
        cuePedals(cues);
        if(noticeTime&&!T.loader){num=notice;fill=null;label2=notice;}
        speedo.hidden=rear.active||T.loader&&glyph!=='up'&&glyph!=='down'&&glyph!=='slow'&&!waitingForAnimal||!(pic||glyph||num);
        if(speedo.hidden)return;
        speedo.classList.toggle('ready',ready);
        const key=pic+'|'+glyph;
        if(art.key!==key){
            art.key=key;
            art.innerHTML=(pic?'<img alt="" src="'+statusPics[pic]+'">':'')+(glyph?statusGlyphs[glyph]:'');
        }
        if(readout.textContent!==num)readout.textContent=num;
        if(speedo.title!==label2){speedo.title=label2;speedo.setAttribute('aria-label',label2);}
        gaugeBar.hidden=fill===null;
        if(fill!==null)gaugeFill.style.width=Math.round(Math.min(1,fill)*100)+'%';
    }
    const statusPics={trailer:'icons/machines/trailer.webp',blade:'icons/machines/blade.webp',paw:'../ui/toys/paw.webp'};
    const stroke=d=>'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+d+'"/></svg>';
    const statusGlyphs={
        up:stroke('M12 21V4M5 11l7-7 7 7'),down:stroke('M12 3v17M5 13l7 7 7-7'),
        stop:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 1.500h8l6.500 6.500v8L16 22.500H8L1.500 16V8z" fill="#e2503a" stroke="#fff" stroke-width="1.600"/><path d="M7 12h10" stroke="#fff" stroke-width="3.400" stroke-linecap="round"/></svg>',
        link:'<svg viewBox="0 0 40 40" fill="none" stroke="currentColor" stroke-width="4" aria-hidden="true"><rect x="4" y="13" width="18" height="14" rx="7"/><rect x="18" y="13" width="18" height="14" rx="7"/></svg>',
        truck:'<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M1 5h13v9H3zm14 3h5l3 5v5h-2a3 3 0 0 0-6 0H9a3 3 0 0 0-6 0H1v-3h14zm2 2v3h4l-2-3zM8 18a2 2 0 1 1-4 0 2 2 0 1 1 4 0m12 0a2 2 0 1 1-4 0 2 2 0 1 1 4 0"/></svg>',
        dump:'<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M2 6h14l-3 9H4zm15-1 5-3 1 2-5 3zM6 18h2v4H6zm4 0h2v5h-2zm4-1h2l1 4h-2z"/></svg>',
        slow:'<svg viewBox="0 0 40 40" aria-hidden="true"><ellipse cx="19" cy="22" rx="12" ry="8.500" fill="currentColor"/><circle cx="33.500" cy="20.500" r="4" fill="currentColor"/><path d="M10 29l-2 4M28 29l2 4" stroke="currentColor" stroke-width="3.200" stroke-linecap="round"/></svg>'
    };
    const art=document.createElement('i'),gaugeBar=document.createElement('u'),gaugeFill=document.createElement('b');art.key='';gaugeBar.append(gaugeFill);
    let cueKey='';
    function cuePedals(cues){
        const key=[...cues].join();if(key===cueKey)return;cueKey=key;
        for(const b of drivePad.querySelectorAll('button[data-k]'))b.classList.toggle('cue',cues.has(b.dataset.k));
    }
    const readout=document.createElement('span'),range=document.createElement('button');
    // T5: пониженная передача — одна и та же круглая кнопка с черепахой (медленно, но сильно)
    // у трактора и у JCB, на одном месте: слева над рулём. Без слова «Пониженная».
    range.id='tractor-range';range.type='button';range.setAttribute('aria-pressed','false');range.setAttribute('aria-label','Пониженная (L)');
    range.innerHTML='<svg viewBox="0 0 40 40" aria-hidden="true"><ellipse cx="19" cy="22" rx="12" ry="8.5" fill="currentColor"/><path d="M11 22h16M15 15.5l2.5 6.5M23 15.5l-2.5 6.5" stroke="#12382d" stroke-width="1.6" fill="none" opacity=".55"/><circle cx="33.5" cy="20.5" r="4" fill="currentColor"/><path d="M10 29l-2 4M16 30.5l-.5 3.5M23 30.5l.5 3.5M28 29l2 4" stroke="currentColor" stroke-width="3.2" stroke-linecap="round"/><path d="M7 22l-4 2" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/></svg>';
    range.setAttribute('aria-keyshortcuts','L');
    range.title='Точный ход, торможение двигателем и помощь при сцепке (L)';
    speedo.append(art,readout,gaugeBar,range);
    function shiftRange(on){
        lowGear=on;autoLow=false;struggle=easy=0;
        range.setAttribute('aria-pressed',String(on));
    }
    range.addEventListener('pointerdown',ev=>ev.stopPropagation());
    range.addEventListener('click',ev=>{
        ev.stopPropagation();
        if(driving)shiftRange(!lowGear);
    });
    const pedals={gas:false,reverse:false,steer:0,hand:false};
    const drivePad=document.createElement('div');drivePad.id='tractor-drive';drivePad.hidden=true;
    drivePad.innerHTML=`
        <div class="steering" role="group" aria-label="Руль. Веди пальцем от стрелки к стрелке">
          <button type="button" class="turn left" data-k="left" aria-label="Поворот налево">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="3.5"><path d="M15 5l-7 7 7 7"/></svg>
          </button>
          <button type="button" class="turn right" data-k="right" aria-label="Поворот направо">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="3.5"><path d="M9 5l7 7-7 7"/></svg>
          </button>
          <svg class="rim" viewBox="0 0 56 56" aria-hidden="true">
            <circle cx="28" cy="28" r="25" fill="#17372e" stroke="#fefcf3" stroke-width="4"/>
            <path d="M5 24l23 6 23-6M28 30v21" fill="none" stroke="#fefcf3" stroke-width="5" stroke-linejoin="round"/>
            <circle cx="28" cy="30" r="8.5" fill="#fefcf3"/><circle cx="28" cy="30" r="4.5" fill="#295745"/>
            <path d="M23.6 3.4Q28 2.6 32.4 3.4" fill="none" stroke="#ffa929" stroke-width="6" stroke-linecap="round"/>
          </svg>
        </div>
        <button type="button" class="pedal reverse" data-k="reverse" aria-label="Назад (S или ↓)" title="Назад (S или ↓)">
          <svg viewBox="0 0 26 22" fill="none" stroke="currentColor" stroke-width="3" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="M13 2v17m-8-8 8 8 8-8"/></svg>
          <kbd>S ↓</kbd>
        </button>
        <button type="button" class="pedal gas" data-k="gas" aria-label="Газ (W или ↑)" title="Газ (W или ↑)">
          <svg viewBox="0 0 38 62" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <rect x="3" y="2" width="32" height="58" rx="9"/><path d="M11 18l8-8 8 8M11 30h16M11 38h16M11 46h16"/>
          </svg>
          <kbd>W ↑</kbd>
        </button>`;
    const rim=drivePad.querySelector('.rim');
    document.body.append(drivePad);
    let keyHelpTimer=0;const keyHelp=document.createElement('div');keyHelp.id='tractor-keys';keyHelp.hidden=true;
    keyHelp.innerHTML='<b><kbd>W</kbd><kbd>↑</kbd></b>газ<b><kbd>S</kbd><kbd>↓</kbd></b>тормоз, потом назад<b><kbd>A</kbd><kbd>D</kbd></b>руль (или ← →)'+
        '<b><kbd>Пробел</kbd></b>тормоз<b class="blade-key"><kbd>F</kbd></b><span class="blade-key bk-down">опустить лопату / глубже</span><b class="blade-key"><kbd>R</kbd></b><span class="blade-key bk-up">поднять лопату</span><b class="blade-key loader-key"><kbd>G</kbd></b><span class="blade-key loader-key">высыпать ковш</span><b><kbd>L</kbd></b>пониженная<b><kbd>H</kbd></b>гудок<b><kbd>E</kbd></b>выйти';
    document.body.append(keyHelp);
    // Палец или мышь? На телефоне/планшете — экранные кнопки, на компьютере — подсказка клавиш.
    let touchUI=matchMedia('(pointer: coarse)').matches;
    addEventListener('pointerdown',ev=>{const t=ev.pointerType==='touch'||ev.pointerType==='pen';if(t!==touchUI){touchUI=t;showControls();}},true);
    function toggleRear(){
        if(earth?.job)return;
        if(!driving||!T.loader)return;
        if(rear.active){rear.close();resetInput();}
        else{
            if(car.v){whenStopped(toggleRear);return;}
            if(blade?.debug.pour){driverNotice('Выгрузка','Останови экскаватор и заверши выгрузку.');return;}
            if(!rear.open()){driverNotice('Загрузка','Стрела ещё загружается.');return;}
            suspendDriving();finishTracks();blade?.stop(cur);
        }
        showControls();
    }
    function transfer(){
        if(!driving||!truckNear()||haul.busy||(!T.tipper&&!rear.active))return;
        if(car.v){whenStopped(transfer);return;}
        const next=T.tipper?'jcb':'tipper';
        rear.close();shiftRange(false);suspendDriving();finishTracks();engine.stop();driving=false;
        enter(next,true);
        if(next==='jcb')toggleRear();
        save();
    }
    const digUI=createBackhoeControls({rear,blocked:vehicleBlocked,toggle:toggleRear,truck:callTruck,transfer,
        unload:()=>whenStopped(()=>{
            if(T.tipper){
                if(haul.unload(car.v)){noticeTime=0;suspendDriving();}
            }else if(towing())soilTrailer.unload(car.v);
        }),
        read:()=>({driving,machine:T.kind,near:truckNear(),busy:!!haul?.busy,truckLoad:haul?.volume||0,truckCapacity:haul?.capacity||0,
            canDump:T.tipper?haul.volume>0:towing()&&soilTrailer.volume>0})});
    function showControls(){
        releasePedals();rim.style.transform='';
        // T5: руль и педали видны и на компьютере (как у машины), с подписями клавиш на педалях.
        // Табличка клавиш, которая висела 8 секунд и пропадала, больше не нужна.
        drivePad.hidden=!driving||rear.active;keyHelp.hidden=true;clearTimeout(keyHelpTimer);
        blade?.ui.show(driving&&!rear.active&&!T.tipper,cur);

        if(range.parentElement!==document.body)document.body.append(range);
        range.hidden=rear.active;
        digUI.clear();digUI.sync();
        keyHelp.querySelectorAll('.blade-key').forEach(n=>n.hidden=T.tipper||!blade?.usable||n.classList.contains('loader-key')&&!T.loader);
        const tool=T.loader?'ковш':'лопату';
        keyHelp.querySelector('.bk-down').textContent='опускать '+tool;keyHelp.querySelector('.bk-up').textContent='поднимать '+tool;
        document.body.classList.toggle('keys-drive',false);
        document.body.classList.toggle('pc-drive',driving&&!touchUI);
    }
    const menu=document.getElementById?.('life-menu');
    menu?.addEventListener('toggle',()=>{if(menu.open&&driving)suspendDriving();});
    function vehicleBlocked(){return !!(menu?.open||dlg.open||blocked());}
    const releasePedals=bindDrivePad(drivePad,pedals,()=>!driving||rear.active||haul?.busy||vehicleBlocked());
    // Кнопка гудка убрана с экрана (просьба 19.12), гудок остался на клавише H.
    // Клавиши, которых нет у обычной ходьбы.
    const typing=t=>t?.closest?.('input,textarea,select,[contenteditable]');
    addEventListener('keydown',ev=>{
        if(ev.defaultPrevented||ev.ctrlKey||ev.metaKey||ev.altKey||typing(ev.target)||vehicleBlocked())return;
        if(ev.code==='KeyE'&&!ev.repeat){
            if(driving){if(!earth?.job)api.onExit?.(exit());ev.preventDefault();}
            else{const k=nearest();if(k){enter(k);ev.preventDefault();}}
        }
        if(!driving)return;
        if(rear.active)return;
        if(ev.code==='Space'){if(!ev.repeat)pedals.hand=true;ev.preventDefault();}
        if(ev.code==='KeyL'&&!ev.repeat){shiftRange(!lowGear);ev.preventDefault();}
        if(ev.code==='KeyH'&&!ev.repeat)engine.horn();
        if(T.trailer&&ev.code==='KeyT'&&!ev.repeat){
            ev.preventDefault();
            if(Math.abs(car.v)>2)driverNotice('Сначала остановись');
            else if(towing())whenStopped(unhitch);
            else if(!(trailerGuide()?.gap<=hitchReach))driverNotice(st.trailer.owned?'Подъедь к прицепу':'Сначала купи прицеп');
            else whenStopped(hitch);
        }
        if(T.tipper)return;
        if(blade?.usable&&!ev.repeat&&ev.code==='KeyF'){blade.press(1,ev.code);ev.preventDefault();}
        if(blade?.usable&&!ev.repeat&&ev.code==='KeyR'){blade.press(-1,ev.code);ev.preventDefault();}
        if(blade?.usable&&!ev.repeat&&ev.code==='KeyG'){blade.dump(cur);ev.preventDefault();}
    });
    addEventListener('keyup',ev=>{if(ev.code==='Space')pedals.hand=false;blade?.release(ev.code);});
    function suspendDriving(){
        releasePedals();blade?.cancelPress();digUI.clear();rear.flush();
        if(driving)resetInput();
        car.v=car.accel=car.steer=car.yawRate=car.shiftWait=cueTime=0;afterStop=null;hitchArmed=false;
        if(driving)save();
    }
    addEventListener('blur',suspendDriving);
    document.addEventListener('visibilitychange',()=>{if(document.hidden)suspendDriving();});
    addEventListener('orientationchange',()=>{if(driving)suspendDriving();});
    const dlg=document.createElement('dialog');dlg.id='tractor-dialog';dlg.setAttribute('aria-label','Сельхозтехника');document.body.append(dlg);
    dlg.addEventListener('click',ev=>{if(ev.target===dlg)dlg.close();});
    const el=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n;};
    // Показать предложение только по явной команде, никогда при движении
    // через границу или при фоновом осыпании грунта.
    if(earth?.offer)earth.requestPermit=(x,z)=>{
        const {status,lot,price}=earth.offer(x,z);
        if(status==='ok')return false;
        const notify=t=>{
            if(rear.active)return rear.warn(t);
            const short={loading:'Проверка',taken:'Занято',outside:'Вне земли',blocked:'Нет места'};
            driverNotice(T.loader?short[status]:t,t);
        };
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
        buy.id='buy-dig-permit';buy.setAttribute('aria-label','Купить за ₵ '+price);cancel.setAttribute('aria-label','Отмена');
        // Без чтения: лопата над землёй, цена с монетой, зелёная галочка и крестик.
        const spade=el('div','td-permit');
        spade.innerHTML='<img alt="" src="../ui/toys/spade.webp"><img alt="" src="../ui/toys/coins.webp"><strong>'+(+price)+'</strong>';
        const note=el('small',null,'Баланс ₵ '+coins()+(coins()<price?' · Не хватает ₵ '+(price-coins()):''));
        body.append(spade,el('strong',null,lot.place+' · '+lot.name),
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
    // Что продаёт «Сельхозтехника». Одно описание для окна магазина и для значка покупки над самой машиной.
    function offers(){
        const L=[
            {kind:'tractor',picture:'tractor',name:'Трактор',note:'катайся по округе или вези прицеп',price:R.tractorPrice,owned:st.tractor.owned,
                buy:()=>{st.tractor.owned=true;message('Трактор твой! Нажми «Сесть в трактор».');}},
            {kind:'jcb',picture:'jcb',name:'Экскаватор-погрузчик с ковшом',note:'передний ковш, задняя стрела и вызов самосвала для карьера',price:R.jcbPrice,owned:st.jcb.owned,
                buy:()=>{st.jcb.owned=true;message('Погрузчик твой! Подойди к нему и нажми «Сесть в погрузчик».');}},
            {kind:'trailer',picture:'trailer',name:'Прицеп',note:'возить мусор на свалку (до '+R.capacity+' штук), ₵ '+(typeof litterDumpPay==='number'?litterDumpPay:6)+' за штуку',price:R.trailerPrice,owned:st.trailer.owned,
                buy:()=>{st.trailer.owned=true;message(st.tractor.owned?'Прицеп твой! Сядь в трактор и подъедь задом к прицепу.':'Прицеп твой! Без трактора его не сдвинуть.');}}
        ];
        if(blade)L.push({kind:'blade',picture:'blade',name:'Лопата для трактора',note:'отвал спереди: сгребать и ровнять землю',price:blade.rules.price,owned:blade.owned,
            buy:()=>{blade.buy();blade.park(bodies.tractor,machines.tractor.len/2+.55);message(st.tractor.owned?'Лопата на тракторе! За рулём ▼ — опустить, ▲ — поднять.':'Лопата твоя! Она встанет на трактор, когда купишь его.');}});
        return L;
    }
    // T5: снимок той самой машины из игры (фотостудия A1, walk/icons/machines), а не игрушка.
    const offerImage=o=>'icons/machines/'+o.picture+'.webp';
    // Окно ✕/✓ с фото и ценой (ui/play.js confirmItem). then — что сделать после покупки.
    function offerBuy(o,then){
        const short=Math.max(0,o.price-coins());
        const purchase=()=>{
            if(o.owned)return;
            if(!pay(o.price)){message('Не хватает ₵ '+Math.max(0,o.price-coins())+'.');return;}
            o.buy();save();react?.('smile');render(true);then?.();
        };
        if(!globalThis.confirmItem){if(!short)purchase();else message('Не хватает ₵ '+short+'.');return;}
        globalThis.confirmItem({label:o.name,image:offerImage(o),detail:short?'Не хватает ₵ '+short:o.note,action:short?'− ₵ '+short:'Купить · ₵ '+o.price,run:purchase});
        const ok=document.querySelector('#item-view .accept');
        if(ok&&short){ok.disabled=true;ok.classList.add('short');}
    }
    function openShop(){
        dlg.innerHTML='<header><h2>Сельхозтехника</h2><button type="button" aria-label="Закрыть">×</button></header><div class="td-body"></div>';
        dlg.querySelector('header button').onclick=()=>dlg.close();
        const body=dlg.querySelector('.td-body');
        const list=offers();
        for(const o of list){
            const b=el('button','td-row');b.type='button';b.dataset.kind=o.kind;
            const icon=document.createElement('img');icon.alt='';icon.src=offerImage(o);
            const t=el('span',null,o.name);t.append(el('small',null,o.note));b.append(icon,t);
            // Уже купленное — зелёная галочка вместо слов «уже твой».
            const tag=el('i',o.owned?'td-owned':null,o.owned?'':'₵ '+o.price);
            if(o.owned){tag.setAttribute('aria-label','уже твой');tag.innerHTML='<svg viewBox="0 0 24 24" width="30" height="30" aria-hidden="true"><circle cx="12" cy="12" r="11" fill="#2f7a52"/><path d="M6.5 12.5l3.6 3.6 7.4-8" fill="none" stroke="#fff" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';}
            b.append(tag);
            b.disabled=o.owned;
            if(!o.owned&&coins()<o.price)b.classList.add('td-short');
            b.onclick=()=>{if(dlg.open&&b.isConnected)offerBuy(o,()=>{if(dlg.open)openShop();});};
            body.append(b);
        }
        if(!dlg.open)dlg.showModal();
    }
    globalThis.farmShop={offers,open:openShop,buy:k=>{const o=offers().find(x=>x.kind===k);if(o)offerBuy(o);}};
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
        const key=list.map(a=>a.icon+a.label+(a.fixed?'@':'')+(a.price??'')).join('|');
        actions=list;
        if(key===lastKey)return;lastKey=key;
        while(pins.length>list.length)pins.pop().remove();
        while(pins.length<list.length){
            const b=document.createElement('button');b.type='button';b.className='tractor-pin';b.hidden=true;
            b.onclick=()=>actions[pins.indexOf(b)]?.run();
            document.body.append(b);pins.push(b);
        }
        list.forEach((a,i)=>{const b=pins[i];b.innerHTML=pinIcons[a.icon]||'';b.title=a.label;b.setAttribute('aria-label',a.label);
            b.className='tractor-pin'+(a.main?' main':'')+(a.soft?' soft':'')+(a.fixed?' loader-exit':'')+(a.fixed&&a.icon!=='door'?' trailer-link':'');
            if(a.price!=null)b.append(el('span','tp-price','₵ '+a.price));
            if(a.icon==='hitch'||a.icon==='unhitch'){
                b.className+=' attach';
                b.append(el('span','',a.icon==='hitch'?'Прицепить':'Отцепить'));
            }
        });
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
    let approach=null;
    // Исключаем из проверки доступа только корпус выбранной машины.
    // Стены, ограды, соседняя техника и мебель остаются препятствиями.
    function cabReach(p){
        if(!collision?.clearReach)return true;
        const seat=fwd(cur.yaw,T.seat.z);
        checkingCab=true;
        try{return collision.clearReach(p.x,p.z,cur.x+seat.x,cur.z+seat.z);}
        finally{checkingCab=false;}
    }
    function beginCab(leaving,sign){
        boarding.begin('cab',leaving,sign);
        boarding.state.contact=cabBoarding(THREE,tractor);
    }
    function approachCab(k){
        const p=resident.position,along=fwd(cur.yaw,api.walkTo?farmCab[k].step[2]:T.seat.z);
        const candidates=[];
        for(const sign of [-1,1]){
            const off=side(cur.yaw,sign*(T.width*.5+.55));
            const x=cur.x+along.x+off.x,z=cur.z+along.z+off.z;
            if(Math.abs(x)>limit||Math.abs(z)>limit||wet(x,z)||!cabReach({x,z}))continue;
            candidates.push({x,z,sign,d:Math.hypot(x-p.x,z-p.z)});
        }
        const door=candidates.sort((a,b)=>a.d-b.d)[0];
        if(!door){message('Нет прохода к кабине. Освободи место сбоку.');return false;}
        if(door.d>.24){
            const active=api.walkTo?.(door.x,door.z);
            if(typeof active==='function')approach={...door,k,active};
            return false;
        }
        if(!cabReach(p)||Math.abs(p.y-ground(p.x,p.z))>.35){
            message('Подойди к подножке с земли.');return false;
        }
        beginCab(false,door.sign);
        return true;
    }
    let drivingHint=false;
    function enter(k=st.drive,transfer=false){
        if(driving||!machines[k])return;
        approach=null;select(k);
        if(!cur.owned)return;
        if(transfer)boarding?.cancel();
        else if(boarding&&resident&&!approachCab(k))return;
        document.activeElement?.blur?.();   // чтобы Пробел не нажимал кнопку, которая была в фокусе
        resetInput();respond=driverResponse();lastLevel=blade?.level;
        driving=true;car.grade=null;scraping=0;car.steep=0;car.v=car.steer=car.shiftWait=noticeTime=0;document.body.classList.add('driving');releasePedals();showControls();
        engine.start();
        drivingHint=!earth?.job;
        if(drivingHint)message(T.loader?'«Набрать» и газ вперёд. Для заднего ковша нажми «Экскаватор».':
            touchUI?'Стрелки слева, педали справа':'WASD · Пробел — тормоз · E — выйти');
        render(true);
    }
    function exit(){
        if(!driving)return;
        if(haul?.busy){driverNotice('Жди кузов','Дождись опускания кузова.');return;}
        if(drivingHint){message('');drivingHint=false;}   // подсказка про педали пешеходу не нужна
        const o=cur;
        // Слезаем слева, если там свободно, иначе справа, сзади или спереди.
        const body=footprintOf(o),tow=towing()&&footprintOf(st.trailer,true);
        const across=Math.max(1.6,body.half+.5);
        const along=fwd(o.yaw,farmCab[T.kind].step[2]);
        const spots=[-1,1].map(sign=>{
            const off=side(o.yaw,sign*across);
            return {x:off.x+along.x,z:off.z+along.z,sign};
        });
        spots.push(fwd(o.yaw,-Math.max(2.9,body.back+.5)),fwd(o.yaw,Math.max(2.9,body.front+.5)));
        exitAt=null;
        for(const s of spots){
            const x=o.x+s.x,z=o.z+s.z;
            // Во время езды оба корпуса исключены из collision.free.
            if(Math.abs(x)>limit||Math.abs(z)>limit||wet(x,z)||animalGap(body,x,z,.3)<0||tow&&animalGap(tow,x,z,.3)<0)continue;
            if((!collision||collision.free(x,z,.3))&&(!boarding||cabReach({x,z}))){
                exitAt={x,z};
                if(boarding&&resident){
                    if(s.sign)beginCab(true,s.sign);
                    else boarding.begin('cab',true);
                }
                break;
            }
        }
        if(!exitAt){driverNotice('Нет места','Здесь негде слезть. Отъедь на свободное место.');return;}
        resetInput();rear.close();blade?.stop(cur);
        finishTracks();
        shiftRange(false);driving=false;car.v=0;document.body.classList.remove('driving');engine.stop();releasePedals();showControls();
        st.trailer.hitched=car.hitched;save();render(true);
        return exitAt;
    }
    function soilMessage(){
        return 'В прицепе '+Math.round(soilTrailer.volume*1000)+' л грунта. '+(car.hitched?'Останови трактор и нажми «Выгрузить».':'Прицепи его к трактору для выгрузки.');
    }
    const hitchReach=.8;
    function trailerGuide(){
        if(!T.trailer||!st.trailer.owned||car.hitched)return null;
        if(Math.abs(st.trailer.x-cur.x)>9||Math.abs(st.trailer.z-cur.z)>9)return null;
        const h=hitchPoint(),t=tonguePoint();
        const dx=t.x-h.x,dz=t.z-h.z,gap=Math.hypot(dx,dz);
        if(gap>4)return null;
        const sn=Math.sin(cur.yaw),cs=Math.cos(cur.yaw);
        return {gap,behind:-dx*sn-dz*cs,across:-dx*cs+dz*sn,skew:Math.abs(wrap(cur.yaw-st.trailer.yaw))};
    }
    function canHitch(){return !car.v&&trailerGuide()?.gap<=hitchReach;}
    // Насколько круто надо повернуть, чтобы сцепка пришла к дышлу (плюс — вправо).
    const hitchTurn=.3;
    function hitchBend(g){return 1.6*g.across/(g.gap*(g.gap-machines.tractor.hitch));}
    function assistReverse(){
        const g=trailerGuide();
        // Only brake a straight approach. Never move the trailer or auto-couple.
        return !!g&&g.behind>=-.1&&g.behind<=.52&&Math.abs(g.across)<=.45&&g.skew<=.45;
    }
    function hitch(){
        if(!driving||!canHitch())return;
        const old=st.trailer,next={...old};
        towTrailer(next);
        if(Math.abs(wrap(cur.yaw-next.yaw))>1.3)return driverNotice('Выровняй трактор');
        // Проверяем путь до записи в сохранение. Не сталкиваем прицеп
        // с его же исходной позицией.
        const turn=wrap(next.yaw-old.yaw);
        const steps=Math.max(1,Math.ceil((Math.hypot(next.x-old.x,next.z-old.z)+P.tongue*Math.abs(turn))/.12));
        checkingTrailer=true;
        try{
            for(let i=1;i<=steps;i++){
                const t=i/steps,probe={x:old.x+(next.x-old.x)*t,z:old.z+(next.z-old.z)*t,yaw:old.yaw+turn*t};
                if(!clear(probe,P.len,P.width)||animalLimit(old,1,probe,true)<0)return driverNotice('Путь перекрыт');
            }
        }finally{checkingTrailer=false;}
        releasePedals();resetInput();
        Object.assign(old,next);car.hitched=old.hitched=true;save();
        driverNotice('Прицеп подключён',soilTrailer.volume?soilMessage():'Прицеп подключён. Проезжай мимо мусора у дорог — он сам грузится в прицеп. Разгрузка на свалке у дороги на «Ольховая слобода».');
    }
    function unhitch(){
        if(!driving||!towing()||car.v)return;hitchArmed=false;
        releasePedals();resetInput();
        car.hitched=st.trailer.hitched=false;save();driverNotice('Прицеп отцеплен');
    }
    function pourBag(){
        if(soilTrailer.volume){message('Сначала выгрузи грунт.');return;}
        const room=R.capacity-st.load.length;if(room<=0){message('Прицеп полный. Вези на свалку.');return;}
        const b=litter?.takeBag?.(room);
        if(!b?.length)return;
        st.load.push(...b);save();showCargo();
        message('В прицеп: +'+b.length+' · всего '+st.load.length+'/'+R.capacity+
            (litter.bag?'. В мешке осталось '+litter.bag+' шт.':'. Мешок пуст.'));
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
    const atTrailer=v=>v.set(st.trailer.x,ground(st.trailer.x,st.trailer.z)+2.4,st.trailer.z);
    const atSign=v=>{sign.getWorldPosition(v);v.y+=2.6;return v;};
    function render(force){
        if(force)lastKey='#';
        const p=resident?.position;if(!p)return;
        const list=[];
        if(driving){
            list.push({icon:'door',soft:true,fixed:true,label:'Выйти'+(touchUI?'':' (E)'),run:()=>api.onExit?.(exit())});
            if(trailerGuide()?.gap<=hitchReach)list.push({icon:'hitch',label:'Прицепить прицеп',fixed:true,main:true,run:()=>whenStopped(hitch)});
            if(!car.v&&towing())list.push({icon:'unhitch',soft:true,label:'Отцепить прицеп',fixed:true,run:unhitch});
        }else{
            const atDealer=near(p,D,7);
            const k=nearest();
            if(k)list.push({icon:'wheel',label:('Сесть в '+machines[k].name)+(touchUI?'':' (E)'),main:true,at:atCab(k,0,1.15),run:()=>enter(k)});
            if(st.trailer.owned&&!soilTrailer.volume&&(litter?.bag||0)>0&&near(p,st.trailer,3.5))list.push({icon:'bag',soft:true,label:'Высыпать мешок в прицеп',at:atTrailer,run:pourBag});
            // T5: тележка с ценой висит над той машиной, что ближе к жителю и ещё продаётся
            // (как у машин на стоянке), а не только над табличкой. Тап — фото, цена и ✓.
            let sale=null,sd=Infinity;
            for(const k of ['tractor','jcb','trailer']){
                if(st[k].owned)continue;
                const d=Math.hypot(p.x-st[k].x,p.z-st[k].z);
                if(d<(machines[k]?.len||4)/2+4&&d<sd){sd=d;sale=k;}
            }
            if(sale){
                const o=offers().find(x=>x.kind===sale);
                list.push({icon:'shop',soft:true,label:o.name+' · ₵ '+o.price,price:o.price,at:sale==='trailer'?atTrailer:atCab(sale,0,1.15),run:()=>offerBuy(o)});
            }else if(atDealer&&offers().some(o=>!o.owned)){
                const cheap=Math.min(...offers().filter(o=>!o.owned).map(o=>o.price));
                list.push({icon:'shop',soft:true,label:'Сельхозтехника',price:cheap,at:atSign,run:openShop});
            }
        }
        setActions(list);
    }

    // ---------- звук мотора и гудок ----------
    // Мотор — петли из sounds/engines (engine-sound.js), до загрузки файла — прежний синтез.
    // Stable diesel idle, hydraulic load, bucket stops and horn share the game mix.
    const engine=(()=>{
        const bus=globalThis.GameAudio;
        const buffers=new Map();
        let voice=null,level,pouring,controlTime=0,real=null,running=0,rolled=false,rpm=700;
        function stop(){
            if(real){real.stop();real=null;bus.burst(96,38,.42,.1,{type:'triangle'});}
            if(!voice)return;
            const {source,gain}=voice,now=bus.context.currentTime;
            gain.gain.setTargetAtTime(0,now,.064);source.stop(now+.4);voice=null;
        }
        function start(){
            if(!bus?.enabled()||!bus.context||voice||real)return;
            level=blade?.level;pouring=blade?.pouring;
            const file=typeof engineBank==='object'?engineBank.get(bus.context,T.kind):null;
            if(file){
                real=engineVoice(bus.context,bus.output,file.sheet,file.buffer);
                running=0;
                if(Math.abs(car.v)<.5){real.shot('start',.42);running=bus.context.currentTime+file.sheet.start[1]-.45;}
                return;
            }
            if(typeof engineBank==='object'&&!engineBank.failed(T.kind))return;   // файл ещё едет
            const ctx=bus.context,source=ctx.createBufferSource(),gain=ctx.createGain(),filter=ctx.createBiquadFilter();
            if(!buffers.has(T.kind))buffers.set(T.kind,exhaustBuffer(ctx,T.kind));
            source.buffer=buffers.get(T.kind);source.loop=true;
            source.playbackRate.value=.345;filter.frequency.value=490;filter.Q.value=.58;
            gain.gain.value=0;source.connect(filter).connect(gain).connect(bus.output);
            source.start();gain.gain.setTargetAtTime(.167,ctx.currentTime,.16);
            voice={source,gain,filter};
            bus.burst(86,48,.26,.12,{type:'triangle'});
        }
        function set(speed,push){
            if(!bus?.enabled()){stop();return;}
            if(!voice&&!real)start();
            if(!voice&&!real)return;
            const t=bus.context.currentTime;
            if(level!==blade?.level){
                level=blade?.level;
                bus.burst(465,765,.56,.033,{attack:.09});
                bus.burst(1360,470,.49,.083,{type:'noise',attack:.04});
            }
            if(!pouring&&blade?.pouring)bus.burst(920,164,.87,.24,{type:'noise',attack:.08});
            pouring=blade?.pouring;
            if(t<controlTime)return;
            controlTime=t+.046;
            const load=Math.min(1,speed*.6+push*.48+Math.min(.12,(blade?.load||0)*.045));
            if(real){
                const {idle,limit}=engineSpecs[T.kind],pull=Math.min(1,push*.85+Math.min(.3,(blade?.load||0)*.1));
                if(running&&t<running&&!push){real.set(idle,0,0);return;}
                running=0;
                const target=idle+(limit-idle)*Math.min(1,speed*.72+push*.24);
                rpm+=(target-rpm)*(1-Math.exp(-.046/.32));   // тяжёлый маховик набирает обороты не сразу
                real.set(rpm,pull,.24+.1*pull,{cut:7000});
                // Самосвал останавливается с шипением пневматических тормозов.
                if(speed>.25)rolled=true;
                else if(rolled&&speed<.02){rolled=false;if(T.tipper)bus.burst(5200,2300,.55,.11,{type:'noise',attack:.02});}
                return;
            }
            voice.source.playbackRate.setTargetAtTime(.345+.635*load,t,.145);
            voice.filter.frequency.setTargetAtTime(510+load*940,t,.14);
            voice.gain.gain.setTargetAtTime(.118+.083*load,t,.12);
        }
        function horn(){
            for(const hz of [329.63,415.3])bus?.burst(hz,hz*.99,.57,.155,{type:'triangle',attack:.054});
        }
        return {start,set,stop,horn};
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
            wheelsOf(tractor,cur,T.kind,T.tipper?1.15+.5*truckLoad():T.loader?1.22+.12*(blade?.mass||0)/1440:1,dt,dist);
            if(towing())wheelsOf(trailer,st.trailer,'trailer',.6+.4*towedMass(),dt,dist);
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
        const skin=tractor.userData.skin;
        if(skin){
            skin.userData.spin=(skin.userData.spin||0)+dist/skin.userData.radius;
            skin.userData.wheels(skin.userData.spin,-car.steer);
        }
        // Внутренние и внешние колёса в повороте катятся по разным дугам.
        const axles=farmAxles[T.kind],steer=-Math.tan(car.steer),curve=steer/(axles.front[2]-axles.rear[2]);
        for(const w of tractor.userData.wheels||[]){
            const travel=dist*Math.hypot(1-curve*w.x,w.front?steer:0);
            w.o.rotation.x+=(travel+(w.scrub||0)*dt)/w.r;
        }
    }
    // Путь ступиц по склону и разным дугам в повороте. Считаем только
    // фактическое смещение после проверки столкновений и работы подвески.
    function settleTrailer(rolling){
        const wheels=rolling&&trailer.userData.wheels;
        if(!wheels||trailer.position.x===st.trailer.x&&trailer.position.z===st.trailer.z){
            settle(trailer,st.trailer,springP);
            return;
        }
        const {position,quaternion}=trailer;
        const axis=rollAxis.set(0,0,1).applyQuaternion(quaternion);
        for(const w of wheels){
            if(!w.previousHub)w.previousHub=new THREE.Vector3();
            w.previousHub.copy(w.o.position).applyQuaternion(quaternion).add(position);
        }
        settle(trailer,st.trailer,springP);
        axis.add(patch.set(0,0,1).applyQuaternion(quaternion)).normalize();
        for(const w of wheels){
            const delta=patch.copy(w.o.position).applyQuaternion(quaternion).add(position).sub(w.previousHub);
            w.o.rotation.x+=delta.dot(axis)/w.r;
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
    let grabTold=0,steerIdle=0,steerTold=false,saveClock=0;
    function update(dt,res,input){
        refreshSign?.();
        resident=res;
        if(approach){
            const a=approach;
            if(!res||vehicleBlocked()||(!a.active()&&!near(res.position,a,.035)))approach=null;
            else if(near(res.position,a,.24))enter(a.k);
        }
        clock+=dt;
        let moved={dx:0,dz:0},advanced=false;
        if(driving){
            // Педали и руль на экране + джойстик/клавиши (W A S D, стрелки) на компьютере.
            const paused=vehicleBlocked();
            if(paused&&!wasPaused)suspendDriving();
            wasPaused=paused;
            const locked=rear.active||haul?.busy||paused||boarding?.state?.kind==='cab';
            waitingForAnimal=false;cueTime=Math.max(0,cueTime-dt);
            if(locked)afterStop=null;
            if(locked)car.v=car.steer=car.accel=car.yawRate=car.shiftWait=0;
            const reverse=pedals.reverse||input.forward<0;
            const brake=pedals.hand||input.brakeOnly||(pedals.gas||input.forward>0)&&reverse
                ||(lowGear||hitchArmed)&&reverse&&car.v<=0&&assistReverse()||!!afterStop;
            car.braking=brake||car.shiftWait>0;
            if(locked)car.throttle=0;
            // Помощник у дышла включается на подъезде. Встал рядом, отпустил педаль —
            // дальше можно двигаться свободно.
            const near=trailerGuide();
            if(!near||!reverse&&!car.v)hitchArmed=false;
            else if(reverse&&near.behind>.6&&Math.abs(near.across)<=.45&&near.skew<=.45)hitchArmed=true;
            const throttle=locked||brake?0:(pedals.gas?1:0)-(pedals.reverse?1:0)+input.forward;
            const steer=locked?0:pedals.steer+input.right;
            gripStep(dt,throttle,brake||car.shiftWait>0);
            const steps=locked?0:Math.max(1,Math.ceil(dt*60));
            for(let i=0;i<steps;i++){
                const step=drive(dt/steps,throttle,steer,brake);
                moved.dx+=step.dx;moved.dz+=step.dz;
                // Sample each intermediate axle position, not the same
                // last four heights several times on a slow display.
                runningSuspension(dt/steps);
                advanced=true;
            }
            gearbox(dt,!!throttle&&!locked);
            if(!locked)unjam(dt,Math.sign(throttle));
            if(afterStop){
                const {fn}=afterStop;
                if(!car.v&&car.shiftWait<=0){afterStop=null;fn();}
                else if((afterStop.time-=dt)<=0)afterStop=null;
            }
            spinWheels(Math.sign(car.v)*Math.hypot(moved.dx,moved.dz)*Math.hypot(1,car.grade||0),dt);
            // Подсказка: стоя на месте трактор не поворачивает.
            if(steer&&!throttle&&Math.abs(car.v)<.05){steerIdle+=dt;if(steerIdle>1.2&&!steerTold){steerTold=true;tryOther(1);message('Поворачивай на ходу. Удерживай газ и стрелку.');}}else steerIdle=0;
            const push=!car.shiftWait&&Math.abs(car.v)<R.maxSpeed*.95&&throttle?Math.abs(throttle):0;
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
            if(!drivePad.hidden){
                const turn='rotate('+Math.round((assisted??car.steer)*202)+'deg)';
                if(rim.style.transform!==turn)rim.style.transform=turn;
            }
            updateDashboard(dt,brake);
            // Мусор у дороги грузится в прицеп сам.
            if(towing()&&!soilTrailer.volume&&litter?.grabNear&&st.load.length<R.capacity){
                const room=R.capacity-st.load.length;
                const got=litter.grabNear(cur.x,cur.z,3,room);
                if(got.length<room)got.push(...litter.grabNear(st.trailer.x,st.trailer.z,3,room-got.length));
                if(got.length){st.load.push(...got);save();showCargo();message('В прицеп: +'+got.length+' · всего '+st.load.length+'/'+R.capacity+(st.load.length>=R.capacity?'. Прицеп полный, вези на свалку!':''));}
            }
            // Свалка: прицеп разгружается.
            if(towing()&&st.load.length&&litter?.dump){
                const d=litter.dump,g=litter.gate?.();
                const atDump=Math.hypot(st.trailer.x-d.x,st.trailer.z-d.z)<Math.max(d.w,d.d)/2+1||(g&&Math.hypot(st.trailer.x-g.x,st.trailer.z-g.z)<4);
                if(atDump&&Math.abs(car.v)<2.5){const n=st.load.length;if(litter.deliverLoad(n)){st.load=[];save();showCargo();}}
            }
            if((saveClock+=dt)>1){saveClock=0;save();}
        }else{speedo.hidden=meter.hidden=true;cuePedals(new Set());cueTime=0;sway.y=sway.pitch=sway.roll=0;smoke(dt,0);}
        if(clock>.25||driving){if(!driving)clock=0;render();}
        placePins();
        if(!tracks&&earth?.tyreHistory?.stamps.size)tracks=createTyreTracks(THREE,scene,ground,earth);
        tracks?.refresh(driving?cur:res?.position||cur);
        spray?.update(dt);
        place(dt,advanced);
        if(globalThis.VehicleFinish){
            const dark=night();
            for(const kind of ['tractor','jcb','tipper','trailer']){
                const obj=kind==='trailer'?trailer:bodies[kind];
                if(!obj?.visible)continue;
                const active=driving&&(kind==='trailer'?towing():obj===tractor);
                const skin=obj.userData.skin;
                VehicleFinish.lights(obj,kind,!skin&&active&&dark,!skin&&active&&car.braking);
                if(skin)VehicleFinish.lights(skin,'dumper',active&&dark,active&&car.braking);
                if(obj.userData.ready||kind==='tipper')VehicleFinish.distance(obj,res?.position);
            }
        }
        if(driving)ruts(dt,Math.hypot(moved.dx,moved.dz));   // после place: пятна колёс уже на новом месте
        if(T.tipper)blade?.update(dt,st.tractor,bodies.tractor,0,false);
        else blade?.update(dt,cur,tractor,car.v,driving&&!rear.active);
        haul?.update(dt);
        digUI.update(dt);
        if(blade&&T.kind!=='tractor')blade.park(bodies.tractor,machines.tractor.len/2+.55);
        return moved;
    }
    // Где сидит житель: сиденье трактора в мире.
    let respond=driverResponse(),lastLevel;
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
            if(p&&(boarding||near(p,v,m.len/2+1.8))){
                if(globalThis.objectActs?.schedule)globalThis.objectActs.schedule('Сесть в '+m.name,()=>enter(k));
                else enter(k);
                return true;
            }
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
        const turn=T.loader&&armView>.001?armView:0;
        s.yaw-=Math.PI*turn;
        s.chassis=tractor;s.speed=car.v;s.steer=car.steer;s.armView=turn;
        s.swing=rear.active?rear.pose.yaw:0;
        s.gas=Math.abs(car.throttle);s.brake=car.braking;
        const level=blade?.level;
        s.tool=T.tipper?haul.busy:!rear.active&&(blade?.pouring||lastLevel!==undefined&&lastLevel!==level);
        lastLevel=level;
        const motion=respond(s,dt);
        poseTractorDriver(person,s,motion,dt,()=>{
            const entry=boarding?.state;
            let contact=1;
            if(entry?.kind==='cab'){
                boarding.blend(dt);
                contact=THREE.MathUtils.smoothstep(entry.t,.57,.89);
            }
            grip(person,tractor,contact,motion);
        });
    }
    // Смена в карьере (quarry-world.js): машину выдают на время работы. Своя машина игрока
    // тоже переезжает в карьер, а в конце смены возвращается туда, где стояла.
    // spots: {jcb:{x,z,yaw},tipper:{x,z,yaw}}; skin — карьерный самосвал поверх обычного.
    function dressTruck(skin){
        const body=bodies.tipper,data=body.userData;
        if(data.skin){
            body.remove(data.skin);data.setLoad=data.plainLoad;
            for(const c of data.bare)c.visible=true;
            data.skin=null;
        }
        Object.assign(machines.tipper,{len:skin?.userData.len??tipperSpec.len,width:skin?.userData.width??tipperSpec.width});
        if(!skin)return;
        data.bare=body.children.filter(c=>c.visible&&c.name!=='tipper-clods');
        for(const c of data.bare)c.visible=false;
        data.plainLoad=data.setLoad;
        data.setLoad=(load,lift)=>{data.plainLoad(load,lift);skin.userData.setLoad(load,lift||0);};
        data.skin=skin;body.add(skin);
    }
    function pitEquipment(spots,skin){
        // Своя земля в кузове и ковше не мешает: на время смены она лежит в loan и вернётся вместе с машиной.
        if(driving||loan||earth?.job||haul?.busy)return false;
        loan={drive:st.drive};
        for(const k of ['jcb','tipper'])if(spots[k])loan[k]={...st[k]};
        if(spots.tipper){
            Object.assign(st.tipper,spots.tipper,{owned:true,soil:0});
            if(!haul){enableTruck();addTruck();setupTruck();}
            dressTruck(skin);bodies.tipper.userData.setLoad(0);
        }
        if(spots.jcb)Object.assign(st.jcb,spots.jcb,{owned:true,bucket:0});
        place();return true;
    }
    function returnEquipment(){
        if(!loan)return true;
        if(driving||haul?.busy)return false;
        const was=loan;loan=null;
        if(was.tipper){dressTruck(null);Object.assign(st.tipper,{x:undefined,z:undefined,yaw:undefined,soil:0},was.tipper);bodies.tipper.userData.setLoad((st.tipper.soil||0)/tipperSpec.capacity);}
        if(was.jcb)Object.assign(st.jcb,{bucket:0,carry:0},was.jcb);
        select(st[was.drive]?.owned?was.drive:'tractor');
        place();save();return true;
    }
    api={pitEquipment,returnEquipment,get lent(){return !!loan;},get ownsLoader(){return (loan?.jcb||st.jcb).owned===true;},update,seat,animalHazard,poseDriver,tap,enter,exit,openShop,
        set power(v){power=Math.max(.1,Math.min(1,+v||1));},takeImpact(){const v=crash;crash=0;return v;},
        get trailerView(){
            if(!driving||!T.trailer)return 0;
            if(towing())return 1;
            const g=trailerGuide();
            return g&&g.behind>=-hitchReach?Math.min(1,(4-g.gap)/2):0;
        },
        get approaching(){return !!approach;},get driving(){return driving;},get speed(){return car.v;},get shake(){return car.shake;},get hitched(){return car.hitched;},
        occupiesGarage(g){
            for(const k in machines)if((k!=='tipper'||st.tipper.owned)&&garageOccupied(g,st[k],machines[k]))return true;
            return garageOccupied(g,st.trailer,P);
        },
        get grip(){return {spin,drag,softness,lowGear};},
        // Следы протектора для легковых машин (street-cars): тот же рисунок и колея.
        tyres:trail&&{wheel:(...a)=>trail.wheel(...a),churn:(...a)=>trail.churn(...a),lift:id=>trail.lift(id),
            commit(){if(earth.rutCommit())unsavedTracks=true;},save(){if(earth.rutCommit()||unsavedTracks){if(earth.save())unsavedTracks=false;}}},get state(){return st;},rules:R,get box(){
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
