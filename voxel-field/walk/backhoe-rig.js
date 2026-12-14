'use strict';
// Задняя навеска JCB 3CX. Оси в метрах шасси (после .85 и центрирования).
// В плоскости стрелы отсчитываем углы от -Z к +Y. Все углы костей —
// приращения относительно сложенной машины из models/jcb.glb.
function createBackhoeRig(THREE,body,ground){
    const mesh=body.getObjectByName('body')?.children.find(o=>o.isMesh);
    const src=mesh?.geometry,n=src?.attributes.position?.count;
    if(!src?.index||n!==58759)return null;

    const pin=(y,z)=>new THREE.Vector3(0,y,z);
    const clamp=THREE.MathUtils.clamp;
    const angle=p=>Math.atan2(p.y,-p.z);
    const pivot=pin(.463,-1.703),root=pin(.463,-1.973);
    const elbow=pin(2.394,-2.192),wrist=pin(.963,-2.735),teeth=pin(1.585,-2.341);
    body.updateWorldMatrix(true,true);
    const matrix=new THREE.Matrix4().copy(body.matrixWorld).invert().multiply(mesh.matrixWorld);
    const pos=src.attributes.position,point=new THREE.Vector3();
    const local=i=>point.fromBufferAttribute(pos,i).applyMatrix4(matrix);

    // Авторские детали занимают непрерывные диапазоны вершин (включая
    // дубли на швах UV). Границы измерены один раз на связных компонентах
    // body-mesh, не зависят от того, какие треугольники забрали колёса.
    // Вся навеска в одном вызове отрисовки, исходные атрибуты общие.
    const joints=new Uint8Array(n*4),weights=new Uint8Array(n*4);
    const bones=[],origins=new Map([[body,new THREE.Vector3()]]);
    function joint(name,parent,at,...ranges){
        const bone=new THREE.Bone();
        bone.name=name;
        bone.position.subVectors(at,origins.get(parent));
        parent.add(bone);
        origins.set(bone,at);
        const id=bones.push(bone)-1;
        for(let k=0;k<ranges.length;k+=2){
            for(let i=ranges[k];i<=ranges[k+1];i++){
                joints[4*i]=id;weights[4*i]=255;
            }
        }
        return bone;
    }
    function blend(i,a,b,t){
        const w=Math.round(255*clamp(t,0,1));
        joints[4*i]=bones.indexOf(a);joints[4*i+1]=bones.indexOf(b);
        weights[4*i]=255-w;weights[4*i+1]=w;
    }
    const swing=joint('backhoeSwing',body,pivot,19833,20037);
    const boom=joint('backhoeBoom',swing,root,15134,15605,46606,46831,56831,57037,23850,23954,
        52322,52411,10737,10812,29023,29092,14615,14684,57440,57453,29419,29496,21155,21512,
        24555,24603,26092,26106,28856,28872,31461,31490,45260,45272);
    const stick=joint('backhoeStick',boom,elbow,1779,1951,41270,41407,14451,14582,44656,44711,
        40766,40833,22983,23012,53997,54027,8046,8077,30103,30138,52103,52135,27805,28154,
        41142,41219,42654,42762,31776,32099,39793,39810,28689,28798,3188,3300,49626,49704,
        30489,30506,43041,43118,31024,31053,18171,18328,48722,48877);
    const bucket=joint('backhoeBucket',stick,wrist,18518,19232,25632,25961,23970,24131,
        40604,40765,48619,48652,4138,4297);
    const rockerPin=pin(1.185,-2.682),linkPin=pin(.803,-2.522),knuckle=pin(.832,-2.846);
    const rocker=joint('backhoeRocker',stick,rockerPin,28262,28449,53092,53281,19595,19832,
        57454,57613,27775,27804);
    const link=joint('backhoeLink',bucket,linkPin,29563,29815);

    // Цилиндр закреплён на родительском звене, шток — на дочернем.
    // Обе половины поворачиваются на пальцах и входят одна в другую.
    const cylinders=[];
    function ram(name,parent,a,child,b,shell,rod){
        const barrel=joint(name+'Barrel',parent,a,...shell);
        const piston=joint(name+'Piston',child,b,...rod);
        const start=b.clone().sub(a).normalize(),v=b.clone().sub(origins.get(child));
        const base=origins.get(child).clone().sub(a);
        cylinders.push(()=>{
            point.copy(v).applyQuaternion(child.quaternion).add(base).normalize();
            barrel.quaternion.setFromUnitVectors(start,point);
            piston.quaternion.copy(child.quaternion).invert().multiply(barrel.quaternion);
        });
        return {barrel,piston};
    }
    const dipper=ram('dipper',boom,pin(1.315,-1.642),stick,pin(2.736,-2.093),[53678,53773],[30872,30905]);
    ram('curl',stick,pin(2.357,-2.573),rocker,pin(.979,-2.899),[20987,21079],[32287,32320]);
    // Подъёмный гидроцилиндр в GLB цельный. Два кольца его торцов
    // привязаны к разным звеньям. У шлангов плавный переход через оси.
    const liftRam=ram('lift',swing,pin(.968,-1.746),boom,pin(1.295,-1.676),[],[]);
    for(let i=31740;i<=31775;i++)blend(i,liftRam.barrel,liftRam.piston,local(i).y>1.12?1:0);
    for(let i=9652;i<=10589;i++){
        const {y,z}=local(i);
        if(y<1.2)blend(i,rocker,stick,(y-.84)/.36);
        else blend(i,boom,stick,(-z-2.12)/.34);
    }
    for(const [first,last] of [[38474,38677],[55058,55254]]){
        for(let i=first;i<=last;i++)blend(i,dipper.barrel,dipper.piston,(local(i).y-1.45)/1.12);
    }

    // Две складывающиеся опоры: оси пальцев под углом к шасси.
    // Подошва разворачивается независимо, до касания земли своим краем.
    function support(sign,legParts,tubeParts,rodParts,hoses,footParts){
        const label=sign<0?'left':'right',hip=new THREE.Vector3(.432*sign,.373,-1.455),ankle=new THREE.Vector3(.764*sign,1.288,-1.609);
        const leg=joint(label+'Stabilizer',body,hip,...legParts);
        const foot=joint(label+'Shoe',leg,ankle,...footParts);
        const cylinder=ram(label+'Jack',body,new THREE.Vector3(.415*sign,.62,-1.441),leg,new THREE.Vector3(.62*sign,1.216,-1.541),tubeParts,rodParts);
        for(let i=hoses[0];i<=hoses[1];i++)blend(i,cylinder.barrel,cylinder.piston,(local(i).y-.66)/.47);
        const out=ankle.clone().sub(hip).setY(0).normalize();
        const axis=new THREE.Vector3(-out.z*sign,0,out.x*sign);
        const len=ankle.distanceTo(hip),rest=Math.asin((ankle.y-hip.y)/len);
        const delta=new THREE.Vector3(),base=new THREE.Vector3();
        function lower(t){
            base.copy(hip).applyMatrix4(body.matrixWorld);
            const m=body.matrixWorld.elements;
            const up=m[1]*out.x+m[9]*out.z,slope=Math.atan2(up,m[5]);
            let a=-.25;
            if(ground&&t>0){
                delta.copy(out).multiplyScalar(len*Math.cos(a));
                delta.y=len*Math.sin(a);
                delta.add(hip).applyMatrix4(body.matrixWorld);
                const rise=ground(delta.x,delta.z)+.127-base.y;
                a=Math.asin(clamp(rise/(len*Math.hypot(up,m[5])),-.85,.65))-slope;
            }
            leg.quaternion.setFromAxisAngle(axis,sign*(a-rest)*t);
            foot.quaternion.setFromAxisAngle(axis,sign*(rest-a-1.21-slope)*t);
        }
        return lower;
    }
    const left=support(-1,[28504,28591,8476,8521,21758,21805,29093,29368],[46832,46920],[32333,32366],
        [42818,42945],[0,63,2319,2363,3301,3318,4298,4489,9358,9369,15104,15133,23955,23969,
        26107,26118,28873,28926,29389,29418,34168,34201,36330,36347,38889,38952,39176,39193,
        41065,41117,41479,41508,41528,41546,42946,42975,43011,43040,45228,45246,46089,46101,
        46137,46148,46921,46952,47934,47950,56701,56730,58706,58758]);
    const right=support(1,[21513,21596,22051,22096,50394,50665,40991,41040],[30587,30679],[19311,19344],
        [39050,39175],[349,410,7672,7735,10813,10842,11253,11266,12949,12966,14217,14232,
        20973,20986,22953,22982,25176,25369,26688,26704,28450,28503,28927,28978,29497,29562,
        30994,31005,41509,41527,43495,43528,45680,45709,46047,46088,46124,46136,48553,48618,
        48677,48721,51837,51866,52153,52170,57286,57304]);

    const idx=src.index.array,moving=new Uint16Array(idx.length),fixed=new Uint16Array(idx.length);
    let mc=0,fc=0;
    for(let i=0;i<idx.length;i+=3){
        const j=4*idx[i];
        if(weights[j]||weights[j+1]){
            moving[mc++]=idx[i];moving[mc++]=idx[i+1];moving[mc++]=idx[i+2];
        }else{
            fixed[fc++]=idx[i];fixed[fc++]=idx[i+1];fixed[fc++]=idx[i+2];
        }
    }
    src.setIndex(new THREE.BufferAttribute(fixed.slice(0,fc),1));
    const geo=new THREE.BufferGeometry();
    for(const [key,attr] of Object.entries(src.attributes))geo.setAttribute(key,attr);
    geo.setIndex(new THREE.BufferAttribute(moving.slice(0,mc),1));
    geo.setAttribute('skinIndex',new THREE.BufferAttribute(joints,4));
    geo.setAttribute('skinWeight',new THREE.BufferAttribute(weights,4,true));
    const arm=new THREE.SkinnedMesh(geo,mesh.material);
    arm.name='backhoe';
    matrix.decompose(arm.position,arm.quaternion,arm.scale);
    arm.castShadow=arm.receiveShadow=true;
    arm.boundingSphere=new THREE.Sphere(pivot.clone().applyMatrix4(matrix.invert()),5/arm.scale.x);
    body.add(arm);
    body.updateWorldMatrix(true,true);
    arm.bind(new THREE.Skeleton(bones));

    const mound=new THREE.IcosahedronGeometry(1,2),verts=mound.attributes.position;
    for(let i=0;i<verts.count;i++){
        point.fromBufferAttribute(verts,i);
        const k=1+.08*Math.sin(13*point.x+11*point.z)*Math.cos(9*point.y-7*point.x);
        verts.setXYZ(i,k*point.x,k*point.y,k*point.z);
    }
    mound.computeVertexNormals();
    const soil=new THREE.Mesh(mound,
        new THREE.MeshStandardMaterial({color:0x745038,roughness:1,flatShading:true}));
    soil.name='backhoeSoil';
    soil.rotation.x=-.85;
    soil.castShadow=soil.receiveShadow=true;
    bucket.add(soil);

    // Четырёхзвенник ковша: общая ось тяги и коромысла лежит на
    // пересечении двух окружностей с неизменными радиусами.
    const rockerArm=knuckle.clone().sub(rockerPin),tie=knuckle.clone().sub(linkPin);
    const r=rockerArm.length(),s=tie.length(),rocker0=angle(rockerArm),tie0=angle(tie);
    const span=wrist.clone().sub(rockerPin),hinge=linkPin.clone().sub(wrist);
    function linkage(){
        point.copy(hinge).applyQuaternion(bucket.quaternion).add(span);
        const d=point.length(),a=angle(point)+Math.acos(clamp((d*d+r*r-s*s)/(2*d*r),-1,1));
        rocker.rotation.x=a-rocker0;
        const dy=r*Math.sin(a)-point.y,dz=r*Math.cos(a)+point.z;
        link.rotation.x=Math.atan2(dy,dz)-tie0-bucket.rotation.x;
        for(const update of cylinders)update();
    }

    // Обратная кинематика по зубьям. Сначала вычитаем вектор от
    // запястья до кромки, затем решаем треугольник стрелы и рукояти.
    // Достигнув упора ковша, считаем его продолжением рукояти.
    const tip=teeth.clone().sub(wrist),world=new THREE.Vector3();
    const a=stick.position.length(),b=bucket.position.length(),c=tip.length();
    const lift0=angle(stick.position),bend0=angle(bucket.position)-lift0;
    const curl0=angle(tip)-2*Math.PI-lift0-bend0;
    // Вылет от оси поворота, высота от подошвы колёс. Возвращаемый
    // вектор кромки в мировых координатах используется повторно.
    function set({yaw=0,reach=2.4,height=.5,curl=0,fill=0,deploy=1}){
        const t=clamp(deploy,0,1);
        const u=reach+root.z-pivot.z,h=height-root.y;
        const pitch=-1.41-1.59*clamp(curl,0,1);
        let x=u-c*Math.cos(pitch),y=h-c*Math.sin(pitch);
        let bend=clamp(-Math.acos(clamp((x*x+y*y-a*a-b*b)/(2*a*b),-1,1)),bend0,-.07);
        let lift=Math.atan2(y,x)-Math.atan2(b*Math.sin(bend),a+b*Math.cos(bend));
        let tilt=pitch-lift-bend;
        if(tilt<curl0||tilt>.2){
            tilt=clamp(tilt,curl0,.2);
            x=b+c*Math.cos(tilt);y=c*Math.sin(tilt);
            const len=Math.hypot(x,y);
            const offset=Math.atan2(y,x);
            bend=clamp(-Math.acos(clamp((u*u+h*h-a*a-len*len)/(2*a*len),-1,1))-offset,bend0,-.07);
            const beta=bend+offset;
            lift=Math.atan2(h,u)-Math.atan2(len*Math.sin(beta),a+len*Math.cos(beta));
        }
        swing.rotation.y=-clamp(yaw,-1.35,1.35)*t;
        boom.rotation.x=(clamp(lift,-.85,1.49)-lift0)*t;
        stick.rotation.x=(bend-bend0)*t;
        bucket.rotation.x=(tilt-curl0)*t;
        body.updateWorldMatrix(true,false);
        left(t);right(t);
        linkage();
        const fraction=Math.sqrt(clamp(fill,0,1));
        soil.visible=fraction>0;
        soil.scale.set(.272*fraction,.165*fraction,.266*fraction);
        soil.position.set(0,.06+.19*fraction,.355-.08*fraction);
        return bucket.localToWorld(world.copy(tip));
    }
    function stow(fill=0){return set({deploy:0,fill});}
    stow();
    return {set,stow,pivot};
}
