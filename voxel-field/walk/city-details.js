'use strict';

// All dimensions are local metres, +Z is the shop entrance. The walls and
// trim share these openings, including when the editor resizes a building.
function citySideWindows(depth){
    const count=Math.floor((depth-1.2)/2.6);
    if(!count)return [];
    const pitch=(depth-1.2)/count,width=Math.min(1.85,pitch-.65);
    return Array.from({length:count},(_,i)=>({z:pitch*(i-(count-1)/2),width}));
}

// The mosaic round a fountain lies above every kind of paving that can meet it (pavers .14,
// a path up to .145), so the circle is whole. City.js raises the floor under it as well.
const FOUNTAIN_RING={lift:.16,middle:3.4,half:.25};

function createCityDetails(THREE,{shared,mobile,sky}){
    const tau=Math.PI*2,brass=0xc89445,ivory=0xffefd3,bronze=0x684328;
    const paint=new THREE.MeshLambertMaterial({vertexColors:true,side:THREE.DoubleSide});
    const clock={value:0};
    shared.add(paint);
    const onPaving=paint.clone();
    Object.assign(onPaving,{polygonOffset:true,polygonOffsetFactor:-4,polygonOffsetUnits:-4});
    globalThis.WorldWeather?.liftOverSnow?.(onPaving);shared.add(onPaving);
    // Transform reusable primitives into one vertex-coloured buffer per moving
    // group. No separate materials or meshes for individual petals or tiles.
    const cube=new THREE.BoxGeometry(),bud=new THREE.IcosahedronGeometry(1,0);
    const can=new THREE.CylinderGeometry(1,1,1,10);
    const palette=new Map();
    // wood: {has(colour),size,tone,material} — boxes of these colours get a photo of wood (rooms, city-interiors.js).
    function batch(wood=null){
        const position=[],color=[],index=[],timber=[];
        const matrix=new THREE.Matrix4(),rotation=new THREE.Quaternion(),angles=new THREE.Euler();
        const v=new THREE.Vector3(),scale=new THREE.Vector3();
        function tint(c){
            if(!palette.has(c))palette.set(c,new THREE.Color(c));
            return palette.get(c);
        }
        // Two boxes of different colours whose sides lie in one plane flicker: the video card
        // can't tell which is nearer. The later box gets that side a millimetre further out.
        const sides=new Map(),axes=[0,1,2].map(()=>new THREE.Vector3());
        function clearance(c,x,y,z,size){
            const out=[0,0,0,0,0,0],at=[x,y,z],half=size.map(v=>Math.abs(v)/2);
            matrix.extractBasis(...axes);axes.forEach((a,i)=>size[i]?a.divideScalar(size[i]):a.set(0,0,0));
            for(let f=0;f<6;f++){
                const k=f>>1,n=axes[k].toArray().map(v=>f%2?-v:v),near=[];
                if(!size[k]||n[1]<-.9)continue;   // undersides stand on the floor
                const u=axes[(k+1)%3].toArray(),v=axes[(k+2)%3].toArray(),a=half[(k+1)%3],b=half[(k+2)%3];
                const centre=at.map((p,i)=>p+n[i]*half[k]),dir=n.map(q=>Math.round(q*200)).join();
                // How far the rectangle reaches along each world axis.
                const reach=[0,1,2].map(i=>Math.abs(u[i])*a+Math.abs(v[i])*b);
                const d=n[0]*centre[0]+n[1]*centre[1]+n[2]*centre[2];
                let list=sides.get(dir);if(!list)sides.set(dir,list=new Map());
                const cell=Math.round(d*100);
                for(let i=cell-1;i<=cell+1;i++)for(const s of list.get(i)||[]){
                    if(s.c!==c&&s.centre.every((p,j)=>Math.abs(p-centre[j])<s.reach[j]+reach[j]+(Math.abs(n[j])>.02?.012:-.0005)))near.push(s.d);
                }
                // House fronts are seen from afar, where depth is coarser than inside a shop.
                const step=Math.max(a,b)>1.25?.003:.0012;let push=0;
                while(push<.012&&near.some(q=>Math.abs(q-d-push)<.0009))push+=step;
                out[f]=push;
                const slot=Math.round((d+push)*100);
                if(!list.has(slot))list.set(slot,[]);
                list.get(slot).push({c,centre,reach,d:d+push});
            }
            return out;
        }
        function add(shape,c,x,y,z,w=1,h=1,d=1,ry=0,rx=0,rz=0){
            const base=position.length/3,points=shape.attributes.position,ink=tint(c),shade=shape.userData.shade;
            rotation.setFromEuler(angles.set(rx,ry,rz,'YXZ'));
            matrix.compose(v.set(x,y,z),rotation,scale.set(w,h,d));
            const out=shape===cube&&clearance(c,x,y,z,[w,h,d]),grain=out&&wood?.has(c)?[w,h,d]:null,start=index.length;
            for(let i=0;i<points.count;i++){
                v.fromBufferAttribute(points,i);
                if(out){
                    const px=v.x>0?out[0]:-out[1],py=v.y>0?out[2]:-out[3],pz=v.z>0?out[4]:-out[5];
                    v.applyMatrix4(matrix).addScaledVector(axes[0],px).addScaledVector(axes[1],py).addScaledVector(axes[2],pz);
                }else v.applyMatrix4(matrix);
                const value=shade?.[i]??1;
                position.push(v.x,v.y,v.z);color.push(ink.r*value,ink.g*value,ink.b*value);
            }
            if(shape.index)for(const i of shape.index.array)index.push(i+base);
            else for(let i=0;i<points.count;i++)index.push(base+i);
            if(grain)timber.push({base,start,size:grain,ink});
        }
        function face(c,...vertices){
            const base=position.length/3,ink=tint(c);
            for(const v of vertices){position.push(...v);color.push(ink.r,ink.g,ink.b);}
            index.push(base,base+1,base+2);
            if(vertices.length===4)index.push(base,base+2,base+3);
        }
        let farCount;
        function geometry(){
            const g=new THREE.BufferGeometry();
            g.setAttribute('position',new THREE.Float32BufferAttribute(position,3));
            g.setAttribute('color',new THREE.Float32BufferAttribute(color,3));
            if(farCount)g.userData.farCount=farCount;
            g.setIndex(index);g.computeVertexNormals();g.computeBoundingSphere();
            return g;
        }
        // Take the wooden boxes out into a mesh of their own: the grain runs along the longest side.
        function planks(parent){
            const g=new THREE.BufferGeometry(),pos=[],uv=[],col=[],idx=[],[R,G,B]=wood.tone;
            for(const [k,{base,size,ink}] of timber.entries()){
                const long=size.indexOf(Math.max(...size)),at=k*24;
                for(let i=0;i<24;i++){
                    const p=[cube.attributes.position.getX(i),cube.attributes.position.getY(i),cube.attributes.position.getZ(i)],n=i>>3;   // faces come in pairs x, y, z
                    const along=long===n?(n+1)%3:long,across=3-n-along;
                    pos.push(...position.slice((base+i)*3,(base+i)*3+3));
                    // Each board starts at its own place in the photo.
                    uv.push(p[along]*size[along]/wood.size+k*.37,p[across]*size[across]/wood.size+k*.23);
                    col.push(ink.r*R,ink.g*G,ink.b*B);
                }
                for(const i of cube.index.array)idx.push(at+i);
            }
            g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
            g.setAttribute('color',new THREE.Float32BufferAttribute(col,3));g.setIndex(idx);g.computeVertexNormals();g.computeBoundingSphere();
            const m=new THREE.Mesh(g,wood.material);m.name='room-wood';m.receiveShadow=true;m.matrixAutoUpdate=false;parent.add(m);
            for(const {start} of timber.reverse())index.splice(start,36);
        }
        function finish(parent){
            if(timber.length)planks(parent);
            if(!index.length)return;
            const m=new THREE.Mesh(geometry(),paint);
            m.receiveShadow=true;m.matrixAutoUpdate=false;parent.add(m);
            return m;
        }
        return {add,face,geometry,finish,beginClose(){farCount=index.length;},box:(...a)=>add(cube,...a),bud:(...a)=>add(bud,...a),can:(...a)=>add(can,...a)};
    }

    // The pivot of the folding table in cafe-table.glb is off centre.
    function terrace(){
        const b=batch(),x=-.08,z=.07;
        b.can(bronze,x,1.36,z,.025,2.72,.025);
        b.can(brass,x,2.81,z,.052,.14,.052);
        const spoke=(i,r,h)=>[x+r*Math.cos(i*tau/12),h,z+r*Math.sin(i*tau/12)];
        for(let i=0;i<12;i++){
            const c=i%2?0xfde7bb:0xab3e32;
            b.face(c,spoke(i,.04,2.76),spoke(i,.63,2.54),spoke(i+1,.63,2.54),spoke(i+1,.04,2.76));
            b.face(c,spoke(i,.63,2.54),spoke(i,1.16,2.42),spoke(i+1,1.16,2.42),spoke(i+1,.63,2.54));
            b.face(c,spoke(i,1.16,2.42),spoke(i,1.16,2.29),spoke(i+1,1.16,2.29),spoke(i+1,1.16,2.42));
        }
        for(const side of [-1,1]){
            const cx=x+.09*side,cz=z+.194*side;
            b.can(ivory,cx,.735,cz,.109,.018,.109);
            b.can(0xf4f1df,cx,.796,cz,.062,.11,.062);
            b.can(0x472618,cx,.852,cz,.055,.005,.055);
            b.can(brass,cx,.838,cz,.064,.009,.064);
        }
        return b.geometry();
    }

    function side(o,part,side,wall,glass,accent){
        const X=o.w/2,Z=o.d/2,n=part.nx,x=n*(X-.12),bottom=.87,top=2.58;
        const windows=citySideWindows(o.d),b=batch(),tile=o.wallSize||2;
        // The glass and the lintels sit inside a real opening in the masonry.
        wall.box(.24,bottom,part.d,x,bottom/2,0,0,tile);
        wall.box(.24,o.h-top,part.d,x,(o.h+top)/2,0,0,tile);
        let edge=-Z+.24;
        for(const {z,width:w} of windows){
            const left=z-w/2;
            wall.box(.24,top-bottom,left-edge,x,(top+bottom)/2,(edge+left)/2,0,tile);
            edge=z+w/2;
            glass.box(.012,top-bottom,w,x,1.725,z);
            for(const s of [-1,1])b.box(0xe6e4dd,x,1.73,z+s*w/2,.31,1.81,.105);
            b.box(0xe6e4dd,x,top,z,.32,.105,w+.21);
            b.box(0xd9d7d0,x,bottom,z,.38,.105,w+.24);
            // White plastic frames, as on the upper floors.
            b.box(0xf1f1ec,x,1.73,z,.088,top-bottom,.064);
            b.box(0xf1f1ec,x,2.15,z,.088,.065,w);
            b.box(0xc9c6be,x,2.74,z,.34,.07,w+.31);
        }
        wall.box(.24,top-bottom,Z-.24-edge,x,(top+bottom)/2,(edge+Z-.24)/2,0,tile);
        b.box(0x77746d,x,.1,0,.275,.2,part.d+.035);
        b.box(0x77746d,n*(X-.24),.72,0,.082,.08,part.d-.02);
        b.finish(side);
    }

    // The roof of a shop or an office, in local metres. Shops, the office and the hospital have the
    // flat roof of their time: a parapet with a metal cap, vents and aerials. The rest are covered
    // with profiled metal on four slopes. `parent` receives the metal, `b` all the small parts.
    const slopes={cafe:0x9a5446,bakery:0x8b5a45,police:0x6d7a85,post:0x7f8a86};
    function skyline(o,b,parent){
        const {w,d,h,s}=o,X=w/2,Z=d/2,box=b.box;
        const render=0xd5d1c6,cap=0x7d8386,white=0xf1f1ec,frame=0x3a4246;
        // The former blind upper storeys overlook the square and side lanes: plastic windows with sills.
        if(h>=5.7){
            const rows=Math.max(1,Math.floor((h-4.3)/3));
            for(let side=1;side<=3;side++){
                const a=side*Math.PI/2,span=side===2?w:d,count=Math.max(1,Math.floor(span/2.55));
                const face=(c,u,y,z,width,height,depth)=>{
                    const dist=(side===2?Z:X)+z;
                    box(c,u*Math.cos(a)+dist*Math.sin(a),y,dist*Math.cos(a)-u*Math.sin(a),width,height,depth,a);
                };
                for(let row=0;row<rows;row++)for(let i=0;i<count;i++){
                    const u=span*((i+.5)/count-.5),height=Math.min(1.63,(h-4)/rows-.62);
                    const y=4+(row+.5)*(h-4)/rows;
                    face(white,u,y,.02,1.3,height,.1);
                    face((row+i+side)%3?0x46565e:0x5d6b70,u,y,.066,1.14,height-.16,.02);
                    face(white,u-.12,y,.08,.06,height-.12,.03);
                    face(white,u+.24,y+.2*height,.08,.68,.05,.03);
                    face(cap,u,y-height*.5-.02,.09,1.42,.035,.24);
                }
            }
        }
        const top=h+.2;
        if(!slopes[s]){
            const tall=s==='shop'?.55:.75,t=.18;
            for(const k of [-1,1]){
                if(!parent?.userData.wall){
                    box(render,0,top+tall/2-.12,k*(Z+.15-t/2),w+.3,tall+.24,t);
                    box(render,k*(X+.15-t/2),top+tall/2-.12,0,t,tall+.24,d+.3-2*t);
                }
                box(cap,0,top+tall+.02,k*(Z+.13-t/2),w+.36,.045,t+.12);
                box(cap,k*(X+.13-t/2),top+tall+.02,0,t+.12,.045,d+.1);
            }
            // The parapet is laid of the same brick or plaster as the wall under it.
            if(parent?.userData.wall){
                const {parts,size}=parent.userData.wall,y=top+tall/2-.12,H=tall+.24;
                for(const k of [-1,1])parts.box(w+.3,H,t,0,y,k*(Z+.15-t/2),0,size).box(t,H,d+.3-2*t,k*(X+.15-t/2),y,0,0,size);
            }
            details.roof?.kit(b,w-.5,d-.5,top,o.id||s,s==='office',null);
            if(s==='hospital'){
                // The red cross on a white board over the entrance.
                const y=top+1.45,z=Z-.1;
                for(const k of [-1,1])box(frame,k*.7,top+.8,z-.12,.07,1.6,.07);
                box(white,0,y,z,1.9,1.9,.12);
                box(0xc62f2b,0,y,z+.075,1.35,.42,.03);box(0xc62f2b,0,y,z+.075,.42,1.35,.03);
            }
            return;
        }
        const A=X+.42,D=Z+.42,rise=Math.min(2.1,D*.42),ridge=Math.max(.2,A-D*.95),peak=top+rise;
        const faces=[];
        for(const k of [-1,1]){
            faces.push(k>0?[[-A,top,D],[A,top,D],[ridge,peak,0],[-ridge,peak,0]]:[[A,top,-D],[-A,top,-D],[-ridge,peak,0],[ridge,peak,0]]);
            faces.push(k>0?[[A,top,D],[A,top,-D],[ridge,peak,0]]:[[-A,top,-D],[-A,top,D],[-ridge,peak,0]]);
            // Fascia boards and gutters under the eaves.
            box(white,0,top-.07,k*(D-.03),A*2,.16,.05);box(white,k*(A-.03),top-.07,0,.05,.16,D*2);
            box(cap,0,top-.03,k*(D+.05),A*2+.1,.1,.11);
        }
        box(0xcfccc3,0,top-.13,0,A*2-.1,.05,D*2-.1);
        box(cap,0,peak+.01,0,ridge*2+.2,.07,.24);
        if(parent)details.roof?.cover(faces,slopes[s],parent);
        if(s==='bakery'||s==='cafe'){
            // The oven's brick chimney.
            const x=-X*.5,z=-Z*.4;
            box(0x8a5a47,x,top+1.35,z,.62,2.7,.62);box(0x6b6863,x,top+2.74,z,.78,.1,.78);
        }
        b.can(cap,X*.35,top+rise*.75+.35,-Z*.3,.07,.9,.07);
        b.can(0x5a5e60,-X*.1,peak+.75,0,.022,1.5,.022);
        for(let j=0;j<3;j++)box(0x5a5e60,-X*.1,peak+1.42-j*.2,0,.9-j*.2,.02,.02,.5);
    }

    // cloth: a striped awning is stretched over the brackets (cafés and shops); the police, the post and
    // the office have a short metal canopy over the door instead.
    function storefront(o,plan,front,roof,accent,cloth=true){
        const X=o.w/2,Z=o.d/2,H=o.h,b=batch(),top=batch();
        const canopy=o.w-.48,pairs=Math.max(4,Math.round(canopy/1.15));
        for(const sign of [-1,1]){
            // Steel brackets of the awning and a plain lamp on the wall.
            if(cloth||o.s==='hospital')b.box(0x565b5e,sign*(X-.54),2.36,Z+.53,.04,.04,1.12,0,-.36);
            if(H>3.95){
                b.box(0x3b3f42,sign*(X-.7),3.52,Z+.16,.16,.06,.34);
                b.box(0xfff2d2,sign*(X-.7),3.485,Z+.18,.11,.012,.24);
            }
        }
        for(const {x,w} of plan.boxes){
            // Concrete flower boxes under the windows; the flowers are the game's own plants (city.js).
            b.box(0xa5a199,x,.31,Z+.177,w,.42,.33);
            b.box(0x4a3a2c,x,.51,Z+.177,w-.08,.03,.25);
        }
        // A curved valance follows the same stripe spacing as the sloping cloth.
        const strip=canopy/(pairs*2);
        if(o.s==='hospital'){
            // Continuous metal canopy, brushed lip and recessed lights.
            b.box(accent,0,2.71,Z+.61,canopy,.135,1.28);
            b.box(ivory,0,2.76,Z+1.25,canopy,.038,.044);
            for(const x of [-1.41,1.41])b.can(0xfff3cc,x,2.634,Z+.86,.115,.02,.115);
        }else if(!cloth){
            const wide=plan.gap*2+.9;
            b.box(accent,0,2.7,Z+.5,wide,.09,1);
            b.box(0xb9bfc1,0,2.7,Z+1.01,wide+.04,.12,.04);
            for(const k of [-1,1])b.box(0x565b5e,k*(wide/2-.12),2.86,Z+.36,.035,.035,.84,0,.42);
        }else for(let k=0;k<pairs*2;k++){
            const x=-canopy/2+k*strip,c=k%2?ivory:accent;
            for(let j=0;j<5;j++){
                const point=(i,lower)=>[x+i*strip/5,2.58-(lower?.145+.095*Math.sin(i*Math.PI/5):0),Z+1.23];
                b.face(c,point(j,0),point(j,1),point(j+1,1),point(j+1,0));
            }
        }
        skyline(o,top,roof);
        top.finish(roof).castShadow=true;
        b.finish(front);
        return pairs;
    }

    // One clock for every fountain. The stream mesh follows a ballistic arc,
    // while highlights travel along its UVs. No per-frame geometry uploads.
    const water=new THREE.MeshPhongMaterial({color:0x349fba,specular:0xffffff,shininess:65,
        envMap:sky,reflectivity:.19});
    const stream=new THREE.MeshBasicMaterial({color:0x9be2f6,transparent:true,opacity:.84,depthWrite:false});
    shared.add(water).add(stream);
    function animate(material,code){
        material.onBeforeCompile=shader=>{
            shader.uniforms.cityTime=clock;
            shader.vertexShader='varying vec3 pond; varying float travel;\n'+shader.vertexShader.replace(
                '#include <begin_vertex>','#include <begin_vertex>\npond=position; travel=uv.x;');
            shader.fragmentShader='varying vec3 pond; varying float travel; uniform float cityTime;\n'+shader.fragmentShader.replace(
                '#include <color_fragment>','#include <color_fragment>\n'+code);
        };
        material.customProgramCacheKey=()=>code;
    }
    animate(water,`
        float radius=length(pond.xz);
        float sector=mod(atan(pond.z,pond.x)+.392699,.785398)-.392699;
        float impact=length(radius*vec2(cos(sector),sin(sector))-vec2(2.16,0.));
        if(pond.y>1.)impact=abs(radius-.71);
        float shine=sin(impact*31.-cityTime*5.+sin(pond.x*4.+pond.z*3.+cityTime))*.5+.5;
        float small=sin(pond.z*18.+sin(pond.x*11.+cityTime*2.)*2.+cityTime*1.5);
        float foam=exp(-impact*5.)+.30*pow(shine,5.)*exp(-impact*1.7);
        diffuseColor.rgb=mix(diffuseColor.rgb*(.94+.15*small),vec3(.82,.98,1.),clamp(foam,0.,1.));`);
    animate(stream,`
        float streak=pow(.5+.5*sin(travel*45.-cityTime*12.+pond.y),3.);
        diffuseColor.rgb+=streak*vec3(.52,.25,.1);
        diffuseColor.a*=.74+.26*streak;`);
    function fountain(group,merger,mosaicTop=.11){
        const b=batch(),mosaic=batch(),seg=mobile?32:48,flow=merger(),pools=merger();
        const at=(angle,r,y)=>[Math.cos(angle)*r,y,Math.sin(angle)*r];
        function drum(c,y,r,h,top=r){
            b.add(new THREE.CylinderGeometry(top,r,h,seg),c,0,y+h/2,0);
        }
        function ring(c,y,r,depth){
            b.add(new THREE.TorusGeometry(r,depth,6,seg),c,0,y,0,1,1,1,0,Math.PI/2);
        }
        function stone(c,y,r,R,h,k,n,into=b){
            const a=tau*k/n+.002,d=tau*(k+1)/n-.002;
            into.face(c,at(a,r,y+h),at(d,r,y+h),at(d,R,y+h),at(a,R,y+h));
            if(!h)return;
            into.face(c,at(a,R,y),at(a,R,y+h),at(d,R,y+h),at(d,R,y));
            into.face(c,at(a,r,y),at(d,r,y),at(d,r,y+h),at(a,r,y+h));
        }
        // The mosaic is a low step round the solid 3.14 m rim, drawn over the paving.
        for(let k=0;k<64;k++){
            stone(k%2?0x24494b:0xe7ca99,mosaicTop-.12,3.1,3.54,.12,k,64,mosaic);
            stone(0xb49162,mosaicTop-.12,3.54,3.64,.12,k,64,mosaic);
        }
        drum(0x77634b,0,3.13,.2,3.02);
        drum(0x97806a,.18,3.01,.26);
        ring(brass,.24,3.01,.032);
        for(let k=0;k<seg;k++)stone([0xd2b994,0xe5d0b0,0xcbb393,0xe0c49f][k%4],.42,2.77,3.11,.19,k,seg);
        ring(0xf1d8ae,.594,3.095,.025);
        drum(0xd6be9d,.48,.72,.18,.69);
        drum(0x43736b,.66,.54,.79,.34);
        for(let i=0;i<12;i++){
            const angle=i*tau/12;
            b.can(brass,.44*Math.cos(angle),1.04,.44*Math.sin(angle),.039,.79,.039,-angle,0,.24);
        }
        ring(brass,.75,.54,.062);
        drum(0xbfa383,1.4,.37,.41,1.14);
        ring(0x826449,1.77,1.08,.096);
        drum(0xdcc4a3,1.78,1.11,.21,1.23);
        ring(brass,2.,1.21,.046);
        drum(0x41685f,2,.245,.55,.115);
        ring(brass,2.44,.16,.041);
        const pool=(r,y)=>pools.add(new THREE.CircleGeometry(r,seg),0,y,0,0,-Math.PI/2);
        pool(2.8,.525);pool(1.18,2.012);
        function jet(angle,r,h,end,level,rise,width){
            const point=(r,y)=>new THREE.Vector3(...at(angle,r,y));
            const arc=new THREE.QuadraticBezierCurve3(point(r,h),point((r+end)/2,h+rise),point(end,level));
            flow.add(new THREE.TubeGeometry(arc,mobile?10:15,width,mobile?4:6,false));
        }
        for(let i=0;i<8;i++){
            const a=i*tau/8;
            jet(a,1.11,2.014,2.16,.5,.41,.043);
            jet(a,.1,2.54,.71,2,1.33,.027);
            for(let j=0;j<5;j++){
                const p=at(a+j*.045-.09,2.16+.09*Math.cos(j*7),.524);
                b.bud(j%2?0xc6edea:0xe6ffff,...p,.069,.07+.044*Math.sin(i+j),.067,j);
            }
        }
        b.finish(group);
        mosaic.finish(group).material=onPaving;
        pools.mesh(water,group);
        flow.mesh(stream,group).renderOrder=3;
    }
    // The six garden houses and four apartment entrances in the eastern district.
    // Reuse their existing photographic brick, plaster and roof maps. Other uses
    // of the house template (including buildings resized in the editor) stay independent.
    const houseFinishes=[
        // wall tint, painted timber / steel, raised moulding, window surrounds
        [0xfff4dc,0x285e65,0x407d7c,0xe1dcc9],
        [0xfff5ed,0x754331,0x9b6246,0xf4ebd4],
        [0xe5eef6,0x374c65,0x526d89,0xd7e5e9],
        [0xf1eddd,0x466044,0x657d54,0xe2e1d2],
        [0xeff3da,0x744038,0x985d51,0xf4ead5],
        [0xf8eeea,0x384e51,0x536c70,0xd1d8d7],
        [0xf8f6eb,0x325b53,0x49786e,0xd5d4c4],
        [0xe1ebf4,0x364960,0x516883,0xd2d9df],
        [0xffede1,0x794a37,0x995f48,0xe8dcd2],
        [0xf4f1dd,0x504d42,0x706c5c,0xdbd9cc]
    ];
    function houseFront(o){
        if(o.s!=='house')return;
        const block=/^sin-flat[0-3]$/.test(o.id);
        if(block ? o.w!==8||o.d!==4.6||o.h!==12 :
            !/^sin-home[0-5]$/.test(o.id)||o.w!==5.6||o.d!==4.5||o.h!==3.5)return;
        const n=Number(o.id.slice(-1))+(block?6:0);
        const [tint,paint,edge,stone]=houseFinishes[n],fz=o.d/2;
        const metal=block?0xb3babe:0xd5ae70,dark=0x343839,windows=[];
        function leaf(hinge,w,h){
            const b=batch(),mid=w/2;
            b.box(paint,mid,0,0,w,h,.044);
            // Raised panels have a shadow line, a raised bead and a recessed centre.
            const cols=n%3===1?1:2,pitch=(w-.31)/cols;
            for(let i=0;i<cols;i++){
                const x=mid+(i+.5-cols/2)*pitch;
                for(const [y,height] of [[-.56,.77],[.52,1.06]]){
                    b.box(dark,x,y,.026,pitch-.045,height,.016);
                    b.box(edge,x,y,.047,pitch-.066,height-.022,.03);
                    b.box(paint,x,y,.064,pitch-.135,height-.095,.012);
                }
            }
            b.box(block?0x62696c:edge,mid,-h/2+.08,.03,w-.045,.13,.025);
            b.beginClose();
            // Everything, including the latch and the key escutcheon, turns with the leaf.
            const latch=w-.103;
            b.box(metal,latch,-.09,.033,.083,.32,.026);
            b.can(dark,latch,-.186,.052,.017,.018,.017,0,Math.PI/2);
            if(block){
                for(const y of [-.23,.21])b.box(metal,latch,y,.085,.043,.04,.14);
                b.can(metal,latch,-.01,.15,.025,.48,.025);
            }else{
                b.can(metal,latch,-.02,.084,.027,.104,.027,0,Math.PI/2);
                b.box(metal,latch-.092,-.02,.132,.226,.036,.043);
                b.can(metal,mid,.47,.08,.023,.033,.023,0,Math.PI/2);
            }
            for(const y of [-.9,0,.9])b.can(0x75746b,.025,y,.032,.021,.135,.021);
            return b.finish(hinge);
        }
        // Local normal points OUT on all four walls, including the mirrored pair.
        function reveal(b,[width,height,x,y,z,ry]){
            const a=ry?Math.sign(x)*Math.PI/2:z<0?Math.PI:0;
            const s=Math.sin(a),c=Math.cos(a),bottom=y-height/2,top=y+height/2;
            const box=(col,u,v,q,w,h,d)=>b.box(col,x+u*c+q*s,v,z-u*s+q*c,w,h,d,a);
            for(const side of [-1,1]){
                box(stone,side*(width/2+.112),y,.032,.078,height+.15,.168);
                box(0x898478,side*(width/2+.076),y,.037,.016,height,.121);
            }
            box(stone,0,top+.113,.04,width+.34,.076,.172);
            if(!block&&a===0){
                // Projecting flashing and two brackets under the existing window box.
                box(paint,0,top+.17,.062,width+.39,.042,.216);
                for(const side of [-1,1])box(dark,side*.36,.656,.103,.055,.115,.224);
            }else{
                box(stone,0,bottom-.119,.081,width+.38,.072,.266);
                box(0x727b80,0,bottom-.143,.212,width+.4,.055,.032);
            }
        }
        function porch(b,floor){
            // Both riser and foundation extend down through the paving. No posts in the path.
            const reach=block?1.375:.64,width=block?2.5:1.96;
            const low=Math.min(-.12,floor(-width/2,reach)-.05,floor(width/2,reach)-.05,floor(0,reach)-.05);
            b.box(0x837c70,0,(low+.046)/2,fz+reach/2,width-.066,.046-low,reach-.025);
            b.box(0xb7b0a2,0,.071,fz+reach/2,width,.052,reach);
            b.box(0x686963,0,.101,fz+.104,1.5,.012,.19);
            const span=block?1.15:1.09,top=block?2.61:2.655;
            for(const sign of [-1,1]){
                const x=sign*(span-.14);
                b.box(paint,x,top-.22,fz+.061,.072,.5,.126);
                b.box(edge,x,top-(block?.195:.144),fz+.387,.058,.059,.82,0,block?-.52:-.49);
            }
            if(block){
                b.box(paint,0,2.695,fz+1.326,2.32,.182,.04);
                for(const sign of [-1,1])b.box(edge,sign*1.16,2.696,fz+.65,.044,.173,1.33);
            }else{
                b.box(paint,0,2.8,fz+.46,2.24,.117,1.05,0,.17);
                b.box(edge,0,2.708,fz+.978,2.26,.139,.048);
                b.box(dark,0,2.88,fz+.038,2.27,.104,.09);
            }
            // Keep the downpipe clear of the reveal; a sloping offset meets the eaves.
            for(const side of [-1,1]){
                const x=side*(o.w/2-.17),end=block?o.h:o.h-.27;
                b.can(0x808888,x,(end+.23)/2,fz+.16,.057,end-.23,.057);
                if(!block)b.can(0x808888,x,o.h-.135,fz+.31,.058,.47,.058,0,.81);
                b.can(0x687277,x,.18,fz+.22,.06,.22,.06,0,-.82);
                b.can(dark,x,.104,fz+.301,.048,.009,.048,0,-.82);
                for(let y=.55;y<end;y+=2.65)b.box(0x505655,x,y,fz+.113,.14,.053,.234);
            }
            b.beginClose();
            for(const opening of windows)reveal(b,opening);
            for(const side of [-1,1]){
                const x=side*(o.w/2-.17);
                b.can(0x545d5b,x,.274,fz+.16,.068,.067,.068);
                if(!block)b.can(0x535b58,x,o.h-.04,fz+.46,.089,.15,.089);
                b.box(edge,side*.805,1.347,fz+.086,.072,2.49,.176);
            }
            b.box(edge,0,2.555,fz+.11,1.68,.091,.132);
            b.box(dark,0,.036,fz+reach-.014,width-.12,.014,.02);
        }
        function lod(...meshes){
            let close=true;
            return camera=>{
                const d2=(camera.x-o.x)**2+(camera.z-o.z)**2;
                if(close?d2<27*27:d2>22*22)return;
                close=!close;
                for(const {geometry:g} of meshes)g.setDrawRange(0,close?Infinity:g.userData.farCount);
            };
        }
        return {tint,windows,leaf,porch,lod};
    }
    // roof: city.js puts its roof covers and roof kit here.
    const details={batch,houseFront,skyline,storefront,side,terrace,paint,fountain,clock,roof:null};
    return details;
}
