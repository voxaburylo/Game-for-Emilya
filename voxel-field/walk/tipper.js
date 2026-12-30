'use strict';

// Малый самосвал. Координаты в метрах от земли под рамой, вперёд +Z.
// Границы кузова — внутренние, для попадания земли из ковша.
const tipperSpec=Object.freeze({
    len:5.2,width:2.1,capacity:4,
    axles:{rear:[.84,.4,-1.42,.4],front:[.84,.4,1.57,.4]},
    seat:{x:.44,y:1.4,z:1.37},
    rim:{x:.44,y:1.75,z:1.84,r:.19,up:.5},
    bed:{halfWidth:.94,rear:-2.48,front:.64,floor:1,top:1.65},
    hinge:{y:.89,z:-2.25},angle:-52*Math.PI/180
});

function createTipper(THREE){
    const {axles,seat,rim,bed,hinge,angle}=tipperSpec;
    const truck=new THREE.Group();
    truck.name='tipper';
    const halfPi=Math.PI/2,sides=[-1,1];
    const cab=0xe55228,red=0xb5351c,orange=0xf4772d,shade=0xb74622,cream=0xffedc4;
    const frame=0x36383a,rubber=0x222429,steel=0x818688,silver=0xcccdc1,black=0x161a1e;
    const amber=0xffab29,tail=0xf33120;
    const enamel=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.45,metalness:.12});

    // Склеиваем детали каждого подвижного узла в одну геометрию с цветом по вершинам.
    // Для кузова и борта вычитаем из координат ось вращения.
    function batch(parent,name,cy=0,cz=0){
        const p=[],n=[],c=[],index=[],color=new THREE.Color(),m=new THREE.Matrix4();
        function add(g,tint,x,y,z,rx=0,ry=0,rz=0){
            m.makeRotationFromEuler(new THREE.Euler(rx,ry,rz)).setPosition(x,y-cy,z-cz);
            g.applyMatrix4(m);
            color.setHex(tint);
            const a=g.attributes,offset=p.length/3;
            p.push(...a.position.array);n.push(...a.normal.array);
            for(let i=0;i<a.position.count;i++)c.push(color.r,color.g,color.b);
            for(let i=0;i<g.index.count;i++)index.push(offset+g.index.getX(i));
        }
        function box(tint,x,y,z,w,h,d,rx=0,ry=0,rz=0){
            add(new THREE.BoxGeometry(w,h,d),tint,x,y,z,rx,ry,rz);
        }
        // Скруглённые края штампованных панелей.
        function panel(tint,x,y,z,w,h,d,r){
            const g=new THREE.BoxGeometry(2,2,2,3,3,3),a=g.attributes,v=new THREE.Vector3();
            for(let i=0;i<a.position.count;i++){
                const {x,y,z}=v.fromBufferAttribute(a.position,i);
                v.set(Math.round(x),Math.round(y),Math.round(z)).normalize();
                a.normal.setXYZ(i,v.x,v.y,v.z);
                a.position.setXYZ(i,Math.sign(x)*(w/2-r)+v.x*r,
                    Math.sign(y)*(h/2-r)+v.y*r,Math.sign(z)*(d/2-r)+v.z*r);
            }
            add(g,tint,x,y,z);
        }
        function tube(tint,x,y,z,r,length,rx=0,rz=0,segments=12){
            add(new THREE.CylinderGeometry(r,r,length,segments),tint,x,y,z,rx,0,rz);
        }
        function finish(material=enamel){
            const g=new THREE.BufferGeometry();
            for(const [key,data] of [['position',p],['normal',n],['color',c]])
                g.setAttribute(key,new THREE.Float32BufferAttribute(data,3));
            g.setIndex(index);
            const mesh=new THREE.Mesh(g,material);
            mesh.name=name;mesh.castShadow=mesh.receiveShadow=true;
            mesh.position.set(0,cy,cz);parent.add(mesh);
            return mesh;
        }
        return {add,box,panel,tube,finish};
    }

    // Одна модель колеса на четыре ступицы. Поворот вокруг Y оставляем подвеске.
    const hub=new THREE.Group(),wheel=batch(hub,'tyre');
    const profile=[[.2,-.128],[.32,-.156],[.373,-.13],[.39,-.10],[.39,.10],[.373,.13],
        [.32,.156],[.25,.151],[.2,.132]].map(([r,x])=>new THREE.Vector2(r,x));
    wheel.add(new THREE.LatheGeometry(profile,32),rubber,0,0,0,0,0,-halfPi);
    for(let i=0;i<28;i++){
        const a=i*Math.PI/14;
        wheel.box(i%4?0x303236:0x393735,0,.389*Math.cos(a),.389*Math.sin(a),.236,.018,.059,a,i%2?.11:-.11);
    }
    wheel.tube(steel,0,0,0,.214,.29,0,halfPi,24);
    wheel.tube(frame,.145,0,0,.18,.012,0,halfPi,24);
    wheel.tube(silver,.148,0,0,.146,.022,0,halfPi,20);
    wheel.tube(red,.165,0,0,.076,.055,0,halfPi);
    for(let i=0;i<8;i++){
        const a=i*Math.PI/4;
        wheel.tube(frame,.16,.107*Math.cos(a),.107*Math.sin(a),.016,.03,0,halfPi,6);
    }
    wheel.box(amber,.156,.174,0,.015,.055,.034);
    wheel.finish(new THREE.MeshStandardMaterial({vertexColors:true,roughness:.81,metalness:.04}));
    const wheels=[];
    for(const front of [false,true])for(const side of sides){
        const [half,y,z,r]=front?axles.front:axles.rear;
        const x=side*half,o=hub.clone();
        o.name='hub'+(front?'F':'R')+(side>0?'L':'R');
        o.rotation.order='YXZ';o.position.set(x,y,z);
        if(side<0)o.children[0].rotation.y=Math.PI;
        if(!front)o.scale.x=1.08;
        truck.add(o);
        wheels.push({o,x,y,z,r,front});
    }

    // Лонжероны, мосты, бак, задняя балка с фонарями.
    const body=batch(truck,'chassis');
    for(const [,y,z] of [axles.front,axles.rear]){
        body.tube(frame,0,y,z,.087,1.54,0,halfPi);
        body.tube(black,0,y,z,.165,.32,0,halfPi);
        for(const side of sides)body.box(steel,side*.47,.52,z,.095,.085,.98);
    }
    body.box(frame,0,.54,-2.31,1.94,.16,.14);
    body.box(frame,0,.564,.461,.814,.165,.168);
    body.box(silver,0,.55,-2.389,.42,.115,.025);
    body.box(0x335e87,.183,.55,-2.402,.045,.102,.008);
    for(const x of [-.152,-.106,-.06,.017,.063,.109])body.box(frame,x,.552,-2.403,.029,.058,.009);
    for(const side of sides){
        body.box(frame,side*.41,.704,0,.15,.23,4.75);
        body.box(black,side*.74,.586,-2.401,.41,.164,.08);
        body.box(tail,side*.739,.59,-2.446,.153,.11,.026);
        body.box(amber,side*.875,.59,-2.446,.086,.11,.026);
        body.box(cream,side*.61,.59,-2.446,.075,.11,.026);
        body.box(rubber,side*.836,.44,-1.929,.333,.55,.034,.13);
        body.box(rubber,side*.836,.44,1.025,.333,.55,.034,.13);
        for(const z of [-1.895,1.062])body.box(frame,side*.713,.714,z,.603,.123,.079);
        body.panel(side>0?steel:frame,side*.715,.578,-.183,.42,.454,1.08,.085);
        for(const z of [-.526,.139])body.box(frame,side*.72,.578,z,.43,.464,.065);
    }
    body.tube(black,.813,.813,-.408,.054,.043);
    const exhaust=new THREE.Vector3(-.836,2.691,.791);
    body.tube(frame,exhaust.x,1.61,exhaust.z,.046,2.16);
    body.tube(steel,exhaust.x,1.37,exhaust.z,.071,.87);
    body.tube(black,exhaust.x,exhaust.y,exhaust.z,.038,.004);

    // Короткая бескапотная кабина. Реальные проёмы оставляют водителя видимым.
    body.panel(cab,0,1.039,1.663,1.923,.134,1.59,.06);
    body.box(frame,0,1.116,1.663,1.731,.025,1.32);
    body.panel(cab,0,1.326,2.295,1.923,.644,.326,.09);
    body.panel(cab,0,1.326,.959,1.923,.644,.182,.066);
    body.panel(cab,0,.873,2.273,1.917,.528,.353,.08);
    body.panel(frame,0,.569,2.403,2.046,.229,.337,.05);
    body.box(silver,0,.591,2.568,1.83,.051,.029);
    body.panel(red,0,1.128,2.452,1.25,.578,.074,.036);
    body.panel(black,0,1.128,2.478,1.193,.522,.065,.03);
    for(let i=0;i<6;i++)body.box(steel,0,.94+i*.075,2.517,1.119,.026,.029);
    body.box(cream,0,1.167,2.536,.145,.145,.035,0,0,Math.PI/4);
    body.box(cab,0,1.167,2.555,.085,.085,.018,0,0,Math.PI/4);
    body.box(red,0,1.495,2.452,1.79,.04,.035);
    body.box(cream,0,1.524,2.455,1.804,.032,.043);
    body.box(black,0,1.632,2.335,1.796,.07,.105);
    body.box(frame,0,1.621,2.192,1.697,.12,.282);
    body.box(cab,0,1.757,.919,1.855,.225,.087);
    body.box(cab,0,2.395,.919,1.855,.112,.087);
    for(const y of [1.881,2.331])body.box(black,0,y,.912,1.327,.044,.118);
    for(const side of sides){
        const x=side*.77;
        body.tube(black,x,1.093,2.447,.166,.064,halfPi);
        body.tube(silver,x,1.093,2.484,.144,.041,halfPi,0,20);
        body.tube(0xfff1c9,x,1.093,2.51,.116,.038,halfPi,0,20);
        body.box(amber,x,1.341,2.461,.23,.076,.038);
        body.box(cream,x,1.341,2.483,.156,.013,.01);
        // Арки переднего моста и подножки.
        body.box(red,side*.886,.959,1.57,.28,.089,.94);
        for(const end of sides)body.box(red,side*.886,.844,1.57+end*.491,.28,.303,.078,end*.33);
        for(const i of [0,1]){
            body.box(frame,side*.838,.408+i*.259,2.258,.332,.091,.4);
            body.box(steel,side*.843,.451+i*.259,2.258,.35,.031,.39);
        }
        body.panel(cab,side*.899,1.348,1.621,.125,.598,1.424,.043);
        body.box(red,side*.961,1.332,1.609,.019,.552,1.078);
        body.box(cab,side*.97,1.341,1.609,.026,.514,1.045);
        body.box(cream,side*.982,1.524,1.657,.026,.032,1.449);
        body.box(frame,side*.986,1.406,1.229,.056,.045,.183);
        body.box(black,side*.919,1.644,1.657,.06,.043,1.361);
        body.box(cab,side*.901,2.023,1.01,.091,.837,.203);
        body.box(cab,side*.791,2.105,.919,.259,.487,.087);
        body.box(black,side*.647,2.105,.912,.043,.488,.118);
        body.box(rubber,side*.901,2.023,1.931,.041,.837,.044);
        body.box(cab,side*.896,2.023,2.257,.094,.875,.083,-.202);
        // Зеркала и дворники.
        body.box(frame,side*.999,1.804,2.16,.245,.036,.035,0,0,side*.36);
        body.panel(frame,side*1.101,2.003,2.139,.156,.334,.07,.032);
        body.box(0x8ea8b5,side*1.101,2.003,2.098,.129,.289,.016);
        body.box(black,side*.433,1.748,2.368,.572,.025,.029,0,.031,.13);
        body.box(frame,side*.314,1.7,2.386,.316,.024,.022,0,.052,.27);
        body.box(frame,side*seat.x,seat.y-.21,seat.z,.366,.224,.336);
        body.panel(0x484547,side*seat.x,seat.y-.065,seat.z,.524,.13,.507,.055);
        body.panel(frame,side*seat.x,seat.y+.225,seat.z-.25,.522,.61,.128,.06);
        body.panel(frame,side*seat.x,seat.y+.629,seat.z-.27,.277,.209,.13,.043);
    }
    body.panel(red,0,2.445,1.569,1.958,.079,1.51,.037);
    body.panel(cream,0,2.521,1.562,1.966,.163,1.532,.079);
    for(let i=-2;i<=2;i++)body.panel(0xf2d6a7,i*.304,2.601,1.563,.096,.035,1.144,.017);
    body.tube(frame,-.651,2.635,1.13,.105,.091);
    body.tube(amber,-.651,2.735,1.13,.083,.121);
    body.tube(0xffcb52,-.651,2.795,1.13,.066,.021);
    body.tube(frame,rim.x,1.468,2.003,.04,.65,Math.acos(rim.up)-halfPi);
    body.finish();

    const panes=batch(truck,'glass');
    panes.add(new THREE.PlaneGeometry(1.79,.829),0xb9d9f1,0,2.031,2.261,-.202);
    panes.add(new THREE.PlaneGeometry(1.287,.445),0x628698,0,2.106,.896,0,Math.PI);
    for(const side of sides){
        const g=new THREE.PlaneGeometry(1.278,.816);
        const a=g.attributes.position;
        for(let i=0;i<a.count;i++)if(a.getX(i)*side<0&&a.getY(i)>0)a.setX(i,a.getX(i)+side*.166);
        panes.add(g,0x87b5cd,side*.902,2.031,1.695,0,side*halfPi);
    }
    const glass=panes.finish(new THREE.MeshStandardMaterial({transparent:true,vertexColors:true,
        opacity:.33,roughness:.18,depthWrite:false,side:THREE.DoubleSide,forceSinglePass:true}));
    glass.castShadow=false;
    const steering=batch(truck,'steeringWheel'),tilt=Math.acos(rim.up);
    steering.add(new THREE.TorusGeometry(rim.r,.018,6,24),rubber,0,0,0,tilt);
    steering.box(frame,0,0,0,.372,.025,.03);
    steering.box(rubber,0,-.044,-.076,.026,.192,.025,tilt);
    steering.tube(frame,0,0,0,.055,.055,tilt-halfPi);
    steering.box(amber,0,rim.r*rim.up,rim.r*Math.sin(tilt),.045,.04,.04);
    const handle=steering.finish(),axis=new THREE.Vector3(0,-Math.sin(tilt),rim.up);
    handle.position.set(rim.x,rim.y,rim.z);
    truck.userData.rim=handle;
    truck.userData.turnRim=a=>handle.quaternion.setFromAxisAngle(axis,a*.8);

    // Отдельные оси кузова и верхних петель заднего борта.
    const {rear,front,halfWidth,floor,top}=bed;
    const length=front-rear,mid=(rear+front)/2,wall=top-floor;
    const ramPin=1.87; // расстояние от оси кузова до опоры штока
    const bedBatch=batch(truck,'tipperBed',hinge.y,hinge.z);
    bedBatch.box(shade,0,floor-.042,mid,2.022,.076,length+.094);
    bedBatch.box(0x96583d,0,floor-.005,mid,1.901,.01,length);
    bedBatch.box(orange,0,floor+wall/2,front+.032,1.99,wall,.064);
    bedBatch.tube(steel,0,hinge.y,hinge.z,.075,1.562,0,halfPi);
    bedBatch.tube(frame,0,hinge.y,hinge.z+ramPin,.073,.847,0,halfPi);
    const gateY=top-.034,gateZ=rear-.037;
    for(const side of sides){
        bedBatch.box(frame,side*.407,floor-.131,mid,.098,.108,length-.21);
        bedBatch.box(shade,side*(halfWidth+.029),floor+wall/2,mid,.058,wall,length);
        bedBatch.box(0xe46426,side*1.005,floor+.327,mid,.031,.521,length);
        for(const h of [floor+.043,top-.044])bedBatch.box(orange,side*.991,h,mid,.11,.088,length+.123);
        for(let i=0;i<=5;i++){
            const z=rear+i*length/5;
            bedBatch.box(orange,side*1.031,floor+wall/2,z,.038,wall-.016,.088);
            if(i<5)bedBatch.box(i%2?amber:cream,side*1.046,floor+.041,z+length/10,.014,.033,.474);
        }
        bedBatch.box(shade,side*.905,gateY,gateZ,.108,.077,.169);
    }
    const bin=bedBatch.finish();
    const tailgate=batch(bin,'tailgate',gateY,gateZ);
    tailgate.box(orange,0,floor+wall/2,gateZ,1.884,wall,.074);
    for(const h of [floor+.055,top-.048])tailgate.box(shade,0,h,gateZ-.046,1.883,.099,.055);
    for(const x of [-.887,-.444,0,.444,.887])tailgate.box(shade,x,floor+wall/2,gateZ-.047,.07,wall,.046);
    for(const side of sides){
        tailgate.tube(frame,side*.814,gateY,gateZ,.044,.26,0,halfPi);
        tailgate.box(cream,side*.675,floor+.062,gateZ-.078,.34,.037,.016);
        tailgate.box(tail,side*.222,floor+.062,gateZ-.078,.34,.037,.016);
    }
    const gate=tailgate.finish();
    gate.position.y-=hinge.y;gate.position.z-=hinge.z;

    // Телескопический подъёмник между поперечиной и днищем.
    const barrel=batch(truck,'hoist');
    barrel.tube(frame,0,.42,0,.112,.84);
    barrel.tube(orange,0,.779,0,.126,.095);
    barrel.tube(steel,0,0,0,.096,.53,0,halfPi);
    const ram=barrel.finish();
    ram.position.set(0,.498,.461);
    const rod=new THREE.Mesh(new THREE.CylinderGeometry(.072,.072,1,12),new THREE.MeshStandardMaterial({color:silver,roughness:.35}));
    rod.name='piston';rod.castShadow=rod.receiveShadow=true;ram.add(rod);
    const soil=tipperSoil(THREE,bin);
    let lastFill,lastLift;
    truck.userData.setLoad=(fraction,lift=0)=>{
        const fill=THREE.MathUtils.clamp(fraction,0,1),raised=THREE.MathUtils.clamp(lift,0,1);
        if(fill===lastFill&&raised===lastLift)return;
        lastFill=fill;lastLift=raised;
        const a=raised*angle;
        bin.rotation.x=a;
        gate.rotation.x=-a+Math.max(0,raised-.42)*.68;
        const y=hinge.y-ramPin*Math.sin(a)-ram.position.y,z=hinge.z+ramPin*Math.cos(a)-ram.position.z;
        ram.rotation.x=Math.atan2(z,y);
        const stroke=Math.hypot(y,z)-.79;
        rod.scale.y=stroke;rod.position.y=.79+stroke/2;
        soil(fill,raised);
    };
    Object.assign(truck.userData,{vehicle:'tipper',wheels,exhaust,ready:true});
    truck.userData.setLoad(0);
    return truck;
}

// По мере подъёма груз сползает к заднему краю. Подбираем высоту
// поверхности по объёму, чтобы сдвиг не прибавлял и не убавлял землю.
function tipperSoil(THREE,parent){
    const {bed,hinge,capacity}=tipperSpec;
    const width=bed.halfWidth*2,length=bed.front-bed.rear,nx=16,nz=24;
    const geo=new THREE.PlaneGeometry(width,length,nx,nz+1).rotateX(-Math.PI/2);
    const pos=geo.attributes.position,heights=new Float32Array(pos.count);
    const map=new THREE.TextureLoader().load('models/ground-soil.webp');
    map.wrapS=map.wrapT=THREE.RepeatWrapping;map.colorSpace=THREE.SRGBColorSpace;
    map.repeat.set(1.4,2.3);map.anisotropy=4;
    const mesh=new THREE.Mesh(geo,new THREE.MeshStandardMaterial({map,color:0x9a8a78,roughness:1}));
    mesh.name='tipperSoil';mesh.castShadow=mesh.receiveShadow=true;
    mesh.position.set(0,bed.floor-hinge.y,bed.rear-hinge.z);
    parent.add(mesh);
    // Первый ряд закрывает торец под открывающимся бортом. Высота склонов
    // ограничена стенками, включая случай подъёма полного кузова.
    const points=[];
    for(let i=0;i<pos.count;i++){
        const x=pos.getX(i),t=Math.max(0,Math.floor(i/(nx+1))-1)/nz,z=t*length;
        pos.setZ(i,z);
        if(i<=nx)continue;
        const clods=.04*Math.sin(x*14+z*4)*Math.cos(z*15-x*7)+.02*Math.sin(z*23+x*17);
        const h=.36*Math.cos(x/width*Math.PI)*Math.sin(Math.PI*t)+clods;
        const edge=Math.min(bed.halfWidth-Math.abs(x),z,length-z);
        const cap=bed.top-bed.floor-.05+.67*edge+.64*clods;
        const col=i%(nx+1),weight=(col===0||col===nx?.5:1)*(t===0||t===1?.5:1);
        points.push({i,h,t,cap,weight});
    }
    return (fill,raised)=>{
        mesh.visible=fill>0;
        if(!mesh.visible)return;
        const slide=THREE.MathUtils.smoothstep(raised,.35,1);
        for(const p of points)heights[p.i]=p.h-slide*p.t*.74;
        let lo=-.5,hi=1.6;
        for(let k=0;k<12;k++){
            const h=(lo+hi)/2;
            let sum=0;
            for(const p of points)sum+=p.weight*THREE.MathUtils.clamp(heights[p.i]+h,0,p.cap);
            if(sum*width*length/(nx*nz)<capacity*fill)lo=h;else hi=h;
        }
        for(let i=0;i<=nx;i++)pos.setY(i,-.02);
        for(const p of points)pos.setY(p.i,THREE.MathUtils.clamp(heights[p.i]+(lo+hi)/2,-.02,p.cap));
        pos.needsUpdate=true;
        geo.computeVertexNormals();geo.computeBoundingSphere();
    };
}
