'use strict';
// Птицы, нарисованные кодом: форма тела и окраска настоящих птиц (воробей, скворец,
// сизый голубь, серая ворона, кряква). Без файлов моделей: каждая птица — одна
// геометрия, крылья и голова двигаются в шейдере, все птицы одного вида рисуются
// одним вызовом (InstancedMesh). Так игра не тормозит даже на телефоне.
//
// Local frame: the bird looks along +Z, up is +Y, feet stand at y=0. Sizes in metres.
// Every vertex carries `rig` = (wing side -1/0/1, place along the wing 0..1,
// head weight 0..1, leg 0/1). Every bird instance carries `pose` =
// (flap angle, wings spread 0..1, head pitch, head yaw).
const birdKinds={
    // Воробей домовый: серая шапочка, каштановый затылок, чёрный «галстук», бурая спина в пестринах.
    sparrow:{len:.15,w:.036,h:.036,head:.021,neck:[0,.012,.05],beak:[.013,.008,'cone'],tail:[.055,.032],span:.23,chord:.055,leg:.022,tilt:.32,
        paint:'sparrow',rough:.85},
    // Скворец: чёрный с зелёным и фиолетовым отливом, жёлтый клюв. Для стай в небе.
    starling:{len:.2,w:.042,h:.042,head:.024,neck:[0,.012,.062],beak:[.024,.007,'cone'],tail:[.05,.036],span:.38,chord:.075,leg:.03,tilt:.25,
        paint:'starling',rough:.55},
    // Сизый голубь: серо-голубой, тёмная голова, зелёно-фиолетовая шея, две чёрные полосы на крыле.
    pigeon:{len:.31,w:.07,h:.07,head:.036,neck:[0,.055,.105],beak:[.018,.008,'cone'],tail:[.1,.07],span:.66,chord:.14,leg:.045,tilt:.32,
        paint:'pigeon',rough:.7},
    // Серая ворона: чёрные голова, крылья и хвост, серое туловище.
    crow:{len:.44,w:.075,h:.078,head:.042,neck:[0,.035,.13],beak:[.05,.019,'crow'],tail:[.16,.08],span:.95,chord:.2,leg:.07,tilt:.28,
        paint:'crow',rough:.55},
    // Кряква (селезень и утка) — плавают по реке.
    drake:{len:.5,w:.12,h:.085,head:.045,neck:[0,.1,.16],beak:[.055,.024,'duck'],tail:[.08,.08],span:.85,chord:.18,leg:.05,tilt:-.1,hug:-.07,fold:.72,lean:.62,
        paint:'drake',rough:.6,swim:true},
    duck:{len:.47,w:.115,h:.082,head:.042,neck:[0,.095,.15],beak:[.05,.022,'duck'],tail:[.08,.08],span:.82,chord:.17,leg:.05,tilt:-.1,hug:-.07,fold:.72,lean:.62,
        paint:'duck',rough:.75,swim:true}
};

// Утка — одно гладкое тело от хвоста до клюва: сечения вдоль изогнутой линии.
// Каждое: z и y середины, полуширина, полувысота (в длинах птицы), часть, место для окраски.
const duckProfile=[
    [-.47,.086,.022,.006,'body',-1],[-.41,.066,.056,.018,'body',-.9],[-.32,.036,.100,.054,'body',-.7],
    [-.18,.012,.134,.092,'body',-.45],[.0,.0,.147,.108,'body',0],[.15,.006,.132,.108,'body',.36],
    [.255,.045,.096,.092,'body',.5],[.305,.105,.063,.067,'body',.56],[.318,.150,.050,.054,'body',.605],
    [.320,.172,.047,.050,'body',.66],[.322,.194,.045,.049,'body',.76],[.330,.238,.048,.053,'head',0],
    [.352,.283,.054,.058,'head',.2],[.388,.302,.052,.050,'head',.5],[.420,.298,.036,.034,'head',.8],
    [.438,.292,.025,.022,'beak',0],[.475,.280,.027,.012,'beak',.4],[.515,.272,.030,.009,'beak',.8],[.538,.270,.014,.004,'beak',1]];

// Colour of a point of the bird. part: body/head/beak/tail/wingTop/wingBottom/leg;
// p is the local position scaled to the bird (z: -1 tail … 1 breast, y: -1 belly … 1 back).
function birdPaint(kind,part,p,out){
    const c=(hex)=>out.setHex(hex);
    const mix=(a,b,t)=>{const A=new THREE.Color(a),B=new THREE.Color(b);out.copy(A).lerp(B,Math.max(0,Math.min(1,t)));};
    let streak=0;
    if(part==='leg'){c(kind==='pigeon'?0xc0505a:kind==='drake'||kind==='duck'?0xe08a2a:kind==='crow'||kind==='starling'?0x2a2522:0xa58468);return streak;}
    if(part==='beak'){c(kind==='starling'?0xd9b13a:kind==='pigeon'?0x2e2a2b:kind==='crow'?0x161414:kind==='drake'?0xc2ab3e:kind==='duck'?0xc98a3a:0x5a4c40);return streak;}
    switch(kind){
    case 'sparrow':
        if(part==='head'){
            // grey crown, chestnut band behind the eye, white cheek, black bib
            if(p.y>.45)c(0x7d7a74);else if(p.y>.05&&p.z<.2)c(0x8a4f2a);else if(p.y>-.25)c(0xd8d2c4);else c(0x1e1a18);
        }else if(part==='body'){
            if(p.y<-.15&&p.z>.55)c(0x262120);                       // bib on the breast
            else if(p.y<.1)mix(0xb3aa9a,0xcfc6b6,(-p.y));           // grey-buff belly
            else{mix(0x7b5634,0x96683e,p.z*.5+.5);streak=.9;}         // brown back with streaks
        }else if(part==='wingTop'){mix(0x8c5c34,0x4a3320,p.x);streak=.8;if(Math.abs(p.z-.35)<.08)c(0xe8e0d0);}
        else if(part==='wingBottom')c(0xb8ae9e);
        else c(0x5c4430);
        break;
    case 'starling':
        if(part==='wingBottom')c(0x2c2a2a);
        else{const g=Math.sin(p.x*7+p.z*5)*.5+.5;mix(0x1b2120,0x2c2036,g);streak=part==='body'||part==='wingTop'?.35:0;}
        break;
    case 'pigeon':
        if(part==='head')c(0x4d5462);
        else if(part==='body'){
            if(p.z>.6&&p.y>-.1){const g=Math.sin(p.x*5+p.y*3)*.5+.5;mix(0x5d7a70,0x6e6478,g);}  // a soft green-violet sheen on the neck
            else if(p.y>0)mix(0x8e97a5,0x7c8594,p.z*.5+.5);
            else mix(0x7f8796,0x9aa2ae,-p.y);
            if(p.z<-.75)c(0x6d7584);
        }else if(part==='wingTop'){
            mix(0xa0a8b4,0x6c7380,p.x*.8);
            if(Math.abs(p.z-.15)<.07&&p.x<.55)c(0x24262a);          // two black wing bars
            if(Math.abs(p.z+.15)<.07&&p.x<.55)c(0x24262a);
            if(p.x>.72)c(0x3a3d44);                                  // dark primaries
        }else if(part==='wingBottom')c(0xd4d8de);
        else{mix(0x7c8594,0x24262a,(-p.z-.55)*3);}                  // tail with a dark band
        break;
    case 'crow':
        if(part==='body'&&!(p.z>.55&&p.y>-.2)&&!(p.y<-.3&&p.z>.4))mix(0x6a6b6b,0x7c7d7c,-p.y);
        else c(0x151515);
        break;
    case 'drake':
        if(part==='head')mix(0x0f4a2c,0x1d6b45,p.y*.5+.5);
        else if(part==='body'){
            if(p.z>.62&&p.y>.05){if(p.z<.7)c(0xf0eee8);else mix(0x0f4a2c,0x1d6b45,p.y);}  // white ring, green neck
            else if(p.z>.3&&p.y<.25){c(0x5a3222);streak=.3;}                     // chestnut breast
            else if(p.z<-.62)c(p.y>-.1?0x141414:0xe8e4da);           // black curls over white under tail
            else if(p.y>.45){c(0x6a6457);streak=.4;}
            else{mix(0xbab5aa,0xa49f95,p.y*.5+.5);streak=.25;}       // fine grey sides
        }else if(part==='wingTop'){mix(0x847b6c,0x5d574c,p.x);streak=.45;if(Math.abs(p.z+.05)<.1&&p.x>.25&&p.x<.75)c(0x3546a0);}  // blue speculum
        else if(part==='wingBottom')c(0xdedad2);
        else c(0x2a2a2a);
        break;
    case 'duck':
        if(part==='head'){if(Math.abs(p.y-.15)<.12&&p.z>-.2)c(0x3a2a1e);else mix(0x9c7d58,0xb79b74,p.y);streak=.35;}
        else if(part==='wingTop'){mix(0x7e6448,0x5a4532,p.x);streak=.6;if(Math.abs(p.z+.05)<.1&&p.x>.25&&p.x<.75)c(0x3546a0);}
        else if(part==='wingBottom')c(0xd6cfc2);
        else{mix(0x8a6a48,0xab8b63,p.y*.5+.5);streak=.45;}
        break;
    }
    return streak;
}

// low: fewer polygons for phones (the birds are small on screen anyway).
function makeBirdGeometry(kind,low){
    const K=birdKinds[kind],pos=[],nor=[],col=[],rig=[],stk=[],idx=[];
    // Утка сидит в воде по нижнюю треть тела, а не стоит над ней на лапах.
    const color=new THREE.Color(),L=K.len,bodyY=K.swim?K.leg+.012:K.leg+K.h*.9;
    // The body: an egg along Z, thicker at the breast; tilted nose-up by K.tilt.
    const tilt=new THREE.Matrix4().makeRotationX(-K.tilt);
    const bodyCenter=new THREE.Vector3(0,bodyY,-L*.05);
    function add(geo,part,map,rigFn){
        const base=pos.length/3,P=geo.attributes.position,N=geo.attributes.normal,v=new THREE.Vector3(),n=new THREE.Vector3(),q={x:0,y:0,z:0};
        for(let i=0;i<P.count;i++){
            v.fromBufferAttribute(P,i);n.fromBufferAttribute(N,i);
            const r=map(v,n,q);   // map moves v and n into bird space and fills q (normalised paint coords)
            pos.push(v.x,v.y,v.z);nor.push(n.x,n.y,n.z);
            const s=birdPaint(kind,part,q,color);
            // Small random shading: feathers are never one flat colour.
            const j=1+(Math.sin(v.x*517+v.y*331+v.z*713)*.5)*.09;
            col.push(color.r*j,color.g*j,color.b*j);stk.push(s);
            const R=rigFn?rigFn(v,q):[0,0,0,0];rig.push(R[0],R[1],R[2],R[3]);
        }
        const I=geo.index.array;for(let i=0;i<I.length;i++)idx.push(base+I[i]);
    }
    // Утка: гладкая труба по duckProfile. Голова и шея гнутся вместе с rig.z.
    function addDuck(){
        const rings=low?30:46,around=low?12:20,P=duckProfile,at=[],uv=[],index=[];
        const mix=(k,u)=>{      // плавная кривая через сечения (Catmull–Rom)
            const f=u*(P.length-1),i=Math.min(P.length-2,Math.floor(f)),t=f-i,g=j=>P[Math.max(0,Math.min(P.length-1,j))][k];
            const a=g(i-1),b=g(i),c=g(i+1),d=g(i+2);
            return b+.5*t*(c-a+t*(2*a-5*b+4*c-d+t*(3*(b-c)+d-a)));
        };
        for(let r=0;r<=rings;r++){
            const u=r/rings,e=.004,z=mix(0,u),y=mix(1,u);
            let dz=mix(0,Math.min(1,u+e))-mix(0,Math.max(0,u-e)),dy=mix(1,Math.min(1,u+e))-mix(1,Math.max(0,u-e));
            const l=Math.hypot(dz,dy)||1;dz/=l;dy/=l;
            // Сечения корпуса стоят отвесно, на шее ложатся поперёк неё.
            const lie=Math.max(0,Math.min(1,(u-.27)/.14)),ny=1-lie+dz*lie,nz=-dy*lie,m=Math.hypot(ny,nz);
            for(let k=0;k<around;k++){
                const a=k/around*Math.PI*2,s=Math.sin(a),h=Math.max(.002,mix(3,u))*(s<0&&u<.33?.92:1);
                at.push(Math.cos(a)*Math.max(.002,mix(2,u))*L,bodyY+(y+s*h*ny/m)*L,(z+s*h*nz/m)*L);
                uv.push(u,s);
                if(r<rings){const p=r*around+k,q=r*around+(k+1)%around;index.push(p,q,p+around,q,q+around,p+around);}
            }
        }
        const geo=new THREE.BufferGeometry();
        geo.setAttribute('position',new THREE.Float32BufferAttribute(at,3));geo.setIndex(index);geo.computeVertexNormals();
        const N=geo.attributes.normal,base=pos.length/3;
        for(let i=0;i<N.count;i++){
            const u=uv[i*2],s=uv[i*2+1],f=u*(P.length-1),sec=P[Math.round(f)],part=sec[4];
            const along=part==='body'?mix(5,Math.min(u,10/(P.length-1))):sec[5];
            // На груди и шее цвет одинаков со всех сторон, на корпусе спина темнее боков.
            const p={x:0,y:part==='body'?(along>.62?.5:along>.42?s*.2:s):s,z:part==='head'?0:along};
            const st=birdPaint(kind,part,p,color),x=at[i*3],y=at[i*3+1],z=at[i*3+2],j=1+Math.sin(x*517+y*331+z*713)*.045;
            pos.push(x,y,z);nor.push(N.getX(i),N.getY(i),N.getZ(i));col.push(color.r*j,color.g*j,color.b*j);stk.push(st);
            rig.push(0,0,Math.max(0,Math.min(1,(f-7.5)/3)),0);
        }
        for(const i of index)idx.push(base+i);
    }
    // Body
    const halfL=L*.36;
    if(K.swim)addDuck();else add(new THREE.SphereGeometry(1,low?12:18,low?8:12),'body',(v,n,q)=>{
        q.x=v.x;q.y=v.y;q.z=v.z;
        // egg: the breast is round, the rear tapers towards the tail
        const taper=v.z<0?1-.38*(-v.z):1-.08*v.z;
        v.set(v.x*K.w*taper,v.y*K.h*taper+(v.z<0?K.h*.15*(-v.z):0),v.z*halfL);
        n.set(n.x/(K.w*taper),n.y/(K.h*taper),n.z/halfL).normalize();
        v.applyMatrix4(tilt).add(bodyCenter);n.applyMatrix4(tilt);
    });
    // Head: on the neck in front of the body.
    const neck=new THREE.Vector3(K.neck[0],bodyY+K.neck[1],K.neck[2]);
    const headWeight=(v)=>1;
    if(kind==='pigeon'||kind==='crow'){
        // a neck that joins the head and body smoothly
        const nk=new THREE.CylinderGeometry(K.head*.78,K.w*.75,Math.hypot(K.neck[1],K.neck[2]-halfL*.55)+K.head*.3,low?7:10,low?2:3,true);
        const from=new THREE.Vector3(0,bodyY+K.h*.25,halfL*.55).applyMatrix4(new THREE.Matrix4().makeRotationX(-K.tilt*.4));
        const dir=neck.clone().sub(from),len=dir.length();dir.normalize();
        const qn=new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0,1,0),dir);
        add(nk,'body',(v,n,q)=>{
            const t=v.y/len+.5;q.x=v.x/K.w;q.y=.2+.5*t;q.z=.66+.3*t;
            v.applyQuaternion(qn).add(from.clone().lerp(neck,.5));n.applyQuaternion(qn);
        },(v,q)=>[0,0,Math.max(0,Math.min(1,(q.z-.66)/.3))*.9,0]);
    }
    if(!K.swim)add(new THREE.SphereGeometry(K.head,low?9:14,low?7:10),'head',(v,n,q)=>{
        q.x=v.x/K.head;q.y=v.y/K.head;q.z=v.z/K.head;
        v.z*=K.swim?1.15:1.05;v.add(neck);
    },()=>[0,0,1,0]);
    // Eyes: small dark beads.
    for(const s of [-1,1]){
        const eye=new THREE.SphereGeometry(K.head*(K.swim?.13:.2),6,5);
        const at=K.swim?new THREE.Vector3(s*L*.047,bodyY+L*.312,L*.392):new THREE.Vector3(s*K.head*.78,K.head*.28,K.head*.42).add(neck);
        add(eye,'beak',(v,n,q)=>{v.add(at);},()=>[0,0,1,0]);
        // paint eyes black regardless of beak colour
        const start=col.length-eye.attributes.position.count*3;for(let i=start;i<col.length;i++)col[i]=.02;
    }
    // Beak
    const [bl,bw,shape]=K.beak;
    if(!K.swim)add(new THREE.ConeGeometry(bw*.5,bl,8,1),'beak',(v,n,q)=>{
        // cone points along +Y: turn it to +Z
        const y=v.y;v.y=-v.z;v.z=y+bl/2;const ny=n.y;n.y=-n.z;n.z=ny;
        if(shape==='crow')v.y-=Math.max(0,v.z-bl*.5)*.18;    // a heavy, slightly hooked beak
        v.add(neck).add(new THREE.Vector3(0,-K.head*.1,K.head*.82));
    },()=>[0,0,1,0]);
    // Tail: a fan of feathers behind the body.
    const [tl,tw]=K.tail;
    const tail=new THREE.BoxGeometry(1,1,1,4,1,3);
    const tailRoot=new THREE.Vector3(0,bodyY+K.h*.05,-halfL*.78).applyMatrix4(new THREE.Matrix4().makeRotationX(-K.tilt).setPosition(0,0,0));
    tailRoot.y=bodyY+(tailRoot.y-bodyY);
    if(!K.swim)add(tail,'tail',(v,n,q)=>{
        const t=-(v.z-.5);   // 0 at the root, 1 at the tip
        q.x=v.x;q.y=v.y;q.z=-.6-.4*t;
        v.set(v.x*(tw*(.45+.55*t)),v.y*.008*(1-t*.5),-t*tl);
        v.applyMatrix4(tilt).add(tailRoot);n.applyMatrix4(tilt);
    });
    // Wings: built spread out (span along X), the shader folds them along the body.
    const shoulder=K.swim?new THREE.Vector3(L*.128,bodyY+L*.05,L*.12):new THREE.Vector3(K.w*.7,bodyY+K.h*.55,L*.08);
    for(const s of [-1,1]){
        const span=K.span/2-K.w*.7,chord=K.chord;
        // Built by hand: the top and the underside of a wing have different colours.
        const g=new THREE.BoxGeometry(1,1,1,low?4:5,1,low?2:3),count=g.attributes.position.count;
        const P=g.attributes.position,N=g.attributes.normal,base=pos.length/3,v=new THREE.Vector3(),n=new THREE.Vector3(),q={x:0,y:0,z:0};
        for(let i=0;i<count;i++){
            v.fromBufferAttribute(P,i);n.fromBufferAttribute(N,i);
            const u=v.x+.5,cz=v.z;              // u: 0 shoulder … 1 tip; cz: -.5 trailing … .5 leading edge
            // a tapered, swept wing with a rounded tip
            const ch=chord*(1-(K.swim?.68:.55)*u*u)*(u>.85?Math.sqrt(Math.max(.05,1-(u-.85)/.15*.8)):1);
            const sweep=-u*u*chord*.55;
            const thick=chord*.07*(1-u*.7);
            q.x=u;q.y=0;q.z=cz*2;
            v.set(s*(u*span),v.y*thick-u*u*chord*.08,cz*ch+sweep);
            n.set(s*n.x*.2,n.y,n.z*.3).normalize();
            v.add(new THREE.Vector3(s*shoulder.x,shoulder.y,shoulder.z));
            pos.push(v.x,v.y,v.z);nor.push(n.x,n.y,n.z);
            const st=birdPaint(kind,n.y<0?'wingBottom':'wingTop',q,color);
            const j=1+(Math.sin(v.x*517+v.y*331+v.z*713)*.5)*.09;
            col.push(color.r*j,color.g*j,color.b*j);stk.push(st);
            rig.push(s,u,0,0);
        }
        const I=g.index.array;for(let i=0;i<I.length;i++)idx.push(base+I[i]);
    }
    // Legs and feet
    for(const s of [-1,1]){
        const leg=new THREE.CylinderGeometry(K.len*.012,K.len*.009,1,5,1,true);
        add(leg,'leg',(v,n,q)=>{v.y=(v.y+.5)*(K.leg+K.h*.3);v.x+=s*K.w*.35;v.z+=K.len*.02;},()=>[0,0,0,1]);
        const foot=new THREE.BoxGeometry(K.len*.03,K.len*.008,K.len*.16);
        add(foot,'leg',(v,n,q)=>{v.x+=s*K.w*.35;v.y+=K.len*.004;v.z+=K.len*.06;},()=>[0,0,0,1]);
    }
    const geo=new THREE.BufferGeometry();
    geo.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
    geo.setAttribute('normal',new THREE.Float32BufferAttribute(nor,3));
    geo.setAttribute('color',new THREE.Float32BufferAttribute(col,3));
    geo.setAttribute('rig',new THREE.Float32BufferAttribute(rig,4));
    geo.setAttribute('streak',new THREE.Float32BufferAttribute(stk,1));
    geo.setIndex(idx);geo.computeBoundingSphere();geo.boundingSphere.radius+=K.span;
    geo.userData={shoulder,neck,bodyY,kind};
    return geo;
}

// One material per kind. The shader bends the wings (fold, flap) and turns the head.
// The same bending runs for the shadow (depth material), so a sitting bird does not
// throw the shadow of spread wings.
const birdDeformGLSL=`attribute vec4 rig;
attribute vec4 pose;
uniform vec3 shoulder;
uniform vec3 neckAt;
uniform float legTop;
uniform float tilt;
uniform float chordLen;
uniform vec3 foldShape;   // сложенное крыло: сходится к хвосту, длина, наклон верхнего края на спину
void birdDeform(inout vec3 bp,inout vec3 bn){
    if(abs(rig.x)>.5){
        float s=rig.x;vec3 sh=vec3(s*shoulder.x,shoulder.y,shoulder.z);vec3 q=bp-sh;
        // folded: the wing lies along the side of the body, tip towards the tail
        float cz=q.z+rig.y*rig.y*chordLen*.55;   // undo the sweep: place across the wing
        vec3 fq=vec3(s*(.003+q.y*.5+abs(q.x)*foldShape.x-max(cz,0.)*foldShape.z),cz*.4-chordLen*.06-abs(q.x)*.03,-abs(q.x)*foldShape.y+cz*.1);
        fq.y+=fq.z*tilt;
        vec3 fn=vec3(s*bn.y,bn.z,-s*bn.x);
        q=mix(fq,q,pose.y);bn=normalize(mix(fn,bn,pose.y));
        // flap around the shoulder; the outer wing bends a little more
        float a=s*pose.x*(1.+.35*rig.y);float c=cos(a),sn=sin(a);
        q=vec3(q.x*c-q.y*sn,q.x*sn+q.y*c,q.z);bn=vec3(bn.x*c-bn.y*sn,bn.x*sn+bn.y*c,bn.z);
        bp=sh+q;
    }
    if(rig.z>0.){
        // head: pitch (peck, look down) and yaw (look around) about the neck
        vec3 q=bp-neckAt;
        float p=pose.z*rig.z,y=pose.w*rig.z;
        float cp=cos(p),sp=sin(p),cy=cos(y),sy=sin(y);
        q=vec3(q.x,q.y*cp-q.z*sp,q.y*sp+q.z*cp);bn=vec3(bn.x,bn.y*cp-bn.z*sp,bn.y*sp+bn.z*cp);
        q=vec3(q.x*cy+q.z*sy,q.y,-q.x*sy+q.z*cy);bn=vec3(bn.x*cy+bn.z*sy,bn.y,-bn.x*sy+bn.z*cy);
        bp=neckAt+q;
    }
    if(rig.w>.5)bp.y=mix(bp.y,legTop-.004,pose.y*.85);   // legs tucked in flight
}
`;
function birdUniforms(kind,geo,shader){
    const K=birdKinds[kind],{shoulder,neck,bodyY}=geo.userData;
    Object.assign(shader.uniforms,{shoulder:{value:shoulder},neckAt:{value:neck},legTop:{value:bodyY},
        tilt:{value:Math.tan(K.tilt)},chordLen:{value:K.chord},
        foldShape:{value:new THREE.Vector3(K.hug??.05,K.fold??.5,K.lean??0)}});
}
function makeBirdMaterial(kind,geo){
    const K=birdKinds[kind];
    const m=new THREE.MeshStandardMaterial({vertexColors:true,roughness:K.rough,metalness:0,side:THREE.DoubleSide});
    m.onBeforeCompile=shader=>{
        birdUniforms(kind,geo,shader);
        shader.vertexShader='attribute float streak;\nvarying float vStreak;\nvarying vec3 vLocal;\n'+birdDeformGLSL+shader.vertexShader
            .replace('#include <beginnormal_vertex>','#include <beginnormal_vertex>\nvec3 bp=position;birdDeform(bp,objectNormal);vStreak=streak;vLocal=bp;')
            .replace('#include <begin_vertex>','vec3 transformed=bp;');
        shader.fragmentShader='varying float vStreak;\nvarying vec3 vLocal;\n'+shader.fragmentShader
            .replace('#include <color_fragment>',`#include <color_fragment>
                // feather streaks on the back and wings
                // short dark dashes along the feathers (mottled, never a regular weave)
                vec3 cell=floor(vLocal*vec3(330.,330.,110.));
                float f=fract(sin(dot(cell,vec3(12.9898,78.233,37.719)))*43758.5453);
                diffuseColor.rgb*=1.-vStreak*.5*smoothstep(.45,.8,f);`);
    };
    m.customProgramCacheKey=()=>'bird-'+kind;
    return m;
}
function makeBirdDepthMaterial(kind,geo){
    const m=new THREE.MeshDepthMaterial({depthPacking:THREE.RGBADepthPacking});
    m.onBeforeCompile=shader=>{
        birdUniforms(kind,geo,shader);
        shader.vertexShader=birdDeformGLSL+shader.vertexShader
            .replace('#include <begin_vertex>','vec3 transformed=position;vec3 birdN=vec3(0.,1.,0.);birdDeform(transformed,birdN);');
    };
    m.customProgramCacheKey=()=>'bird-depth-'+kind;
    return m;
}
