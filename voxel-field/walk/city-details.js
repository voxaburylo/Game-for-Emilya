'use strict';

// All dimensions are local metres, +Z is the shop entrance. The walls and
// trim share these openings, including when the editor resizes a building.
function citySideWindows(depth){
    const count=Math.floor((depth-1.2)/2.6);
    if(!count)return [];
    const pitch=(depth-1.2)/count,width=Math.min(1.85,pitch-.65);
    return Array.from({length:count},(_,i)=>({z:pitch*(i-(count-1)/2),width}));
}

function createCityDetails(THREE,{shared,mobile,sky}){
    const tau=Math.PI*2,brass=0xc89445,ivory=0xffefd3,dark=0x322c2a,bronze=0x684328;
    const paint=new THREE.MeshLambertMaterial({vertexColors:true,side:THREE.DoubleSide});
    const clock={value:0};
    shared.add(paint);
    // Transform reusable primitives into one vertex-coloured buffer per moving
    // group. No separate materials or meshes for individual petals or tiles.
    const cube=new THREE.BoxGeometry(),bud=new THREE.IcosahedronGeometry(1,0);
    const can=new THREE.CylinderGeometry(1,1,1,10);
    const palette=new Map();
    function batch(){
        const position=[],color=[],index=[];
        const matrix=new THREE.Matrix4(),rotation=new THREE.Quaternion(),angles=new THREE.Euler();
        const v=new THREE.Vector3(),scale=new THREE.Vector3();
        function tint(c){
            if(!palette.has(c))palette.set(c,new THREE.Color(c));
            return palette.get(c);
        }
        function add(shape,c,x,y,z,w=1,h=1,d=1,ry=0,rx=0,rz=0){
            const base=position.length/3,points=shape.attributes.position,ink=tint(c),shade=shape.userData.shade;
            rotation.setFromEuler(angles.set(rx,ry,rz,'YXZ'));
            matrix.compose(v.set(x,y,z),rotation,scale.set(w,h,d));
            for(let i=0;i<points.count;i++){
                v.fromBufferAttribute(points,i).applyMatrix4(matrix);
                const value=shade?.[i]??1;
                position.push(v.x,v.y,v.z);color.push(ink.r*value,ink.g*value,ink.b*value);
            }
            if(shape.index)for(const i of shape.index.array)index.push(i+base);
            else for(let i=0;i<points.count;i++)index.push(base+i);
        }
        function face(c,...vertices){
            const base=position.length/3,ink=tint(c);
            for(const v of vertices){position.push(...v);color.push(ink.r,ink.g,ink.b);}
            index.push(base,base+1,base+2);
            if(vertices.length===4)index.push(base,base+2,base+3);
        }
        function geometry(){
            const g=new THREE.BufferGeometry();
            g.setAttribute('position',new THREE.Float32BufferAttribute(position,3));
            g.setAttribute('color',new THREE.Float32BufferAttribute(color,3));
            g.setIndex(index);g.computeVertexNormals();g.computeBoundingSphere();
            return g;
        }
        function finish(parent){
            if(!position.length)return;
            const m=new THREE.Mesh(geometry(),paint);
            m.receiveShadow=true;m.matrixAutoUpdate=false;parent.add(m);
            return m;
        }
        return {add,face,geometry,finish,box:(...a)=>add(cube,...a),bud:(...a)=>add(bud,...a),can:(...a)=>add(can,...a)};
    }

    function flowers(b,x,y,z,w,petals){
        const count=Math.max(4,Math.round(w/.13));
        for(let i=0;i<count;i++){
            const cx=x+w*((i+.5)/count-.5),cz=z+.038*Math.sin(i*4),cy=y+.028*Math.cos(i*5);
            b.bud([0x486530,0x2d592e,0x648c35][i%3],cx,cy,cz,.134,.12,.133,i);
            b.bud(0x739445,cx+.04,cy-.056,cz+.086,.044,.145,.045,i,.55,.24);
            if(i%3===1)continue;
            for(let j=0;j<4;j++){
                const a=j*Math.PI/2+i;
                b.bud(petals[i%petals.length],cx+.039*Math.cos(a),cy+.1+.033*Math.sin(a),cz+.073,.042,.043,.04,i);
            }
            b.bud(0xffce4b,cx,cy+.1,cz+.102,.026,.026,.026);
        }
    }
    function planter(){
        const b=batch();
        flowers(b,0,.47,0,.83,[0xf37b94,ivory,0xffd468,0xe64b63]);
        return b.geometry();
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
        const windows=citySideWindows(o.d),b=batch();
        // The glass and the lintels sit inside a real opening in the masonry.
        wall.box(.24,bottom,part.d,x,bottom/2,0,0,2);
        wall.box(.24,o.h-top,part.d,x,(o.h+top)/2,0,0,2);
        let edge=-Z+.24;
        for(const {z,width:w} of windows){
            const left=z-w/2;
            wall.box(.24,top-bottom,left-edge,x,(top+bottom)/2,(edge+left)/2,0,2);
            edge=z+w/2;
            glass.box(.012,top-bottom,w,x,1.725,z);
            for(const s of [-1,1])b.box(ivory,x,1.73,z+s*w/2,.31,1.81,.105);
            b.box(ivory,x,top,z,.32,.105,w+.21);
            b.box(0xd3b68f,x,bottom,z,.38,.105,w+.24);
            // White plastic frames, as on the upper floors.
            b.box(0xf1f1ec,x,1.73,z,.088,top-bottom,.064);
            b.box(0xf1f1ec,x,2.15,z,.088,.065,w);
            b.box(0x815438,x,2.74,z,.34,.07,w+.31);
        }
        wall.box(.24,top-bottom,Z-.24-edge,x,(top+bottom)/2,(edge+Z-.24)/2,0,2);
        b.box(0x6b3e26,x,.1,0,.275,.2,part.d+.035);
        b.box(0x6b3e26,n*(X-.24),.72,0,.082,.08,part.d);
        b.finish(side);
    }

    function storefront(o,plan,front,roof,accent){
        const X=o.w/2,Z=o.d/2,H=o.h,b=batch(),top=batch();
        const palette=o.s==='cafe'?[0xef4960,ivory,0xff869b]:o.s==='shop'?[0xfbbd40,ivory,0xe8503b]:[0x9874d9,ivory,0xf69c33];
        const canopy=o.w-.48,pairs=Math.max(4,Math.round(canopy/1.15));
        for(const sign of [-1,1]){
            const x=sign*(X-.16);
            for(const y of [.18,.35,2.5,2.66])b.box(y===.35?brass:ivory,x,y,Z,.4,.115,.39);
            b.box(bronze,sign*(X-.54),2.36,Z+.53,.049,.048,1.12,0,-.36);
            b.box(brass,sign*(X-.54),2.17,Z+.07,.13,.17,.12);
            if(H>3.95){
                const lx=sign*(X-.7);
                b.box(dark,lx,3.39,Z+.13,.1,.56,.1);
                b.box(brass,lx,3.43,Z+.225,.24,.41,.24);
                b.box(0xffe5a0,lx,3.43,Z+.23,.25,.34,.25);
                b.add(new THREE.CylinderGeometry(.07,.245,.16,4),dark,lx,3.72,Z+.225,1,1,1,Math.PI/4);
                for(const m of [-1,1])b.box(dark,lx+m*.12,3.43,Z+.35,.028,.4,.028);
            }
        }
        for(const {x,w} of plan.boxes){
            b.box(0x663e28,x,.395,Z+.177,w,.26,.31);
            b.box(0xb17b48,x,.46,Z+.177,w+.052,.052,.347);
            b.box(0x926039,x,.32,Z+.177,w+.032,.035,.33);
            for(const k of [-1,1])b.box(bronze,x+k*w*.38,.37,Z+.182,.048,.32,.355);
            flowers(b,x,.568,Z+.18,w-.1,palette);
        }
        // A curved valance follows the same stripe spacing as the sloping cloth.
        const strip=canopy/(pairs*2);
        if(o.s==='hospital'){
            // Continuous metal canopy, brushed lip and recessed lights.
            b.box(accent,0,2.71,Z+.61,canopy,.135,1.28);
            b.box(ivory,0,2.76,Z+1.25,canopy,.038,.044);
            for(const x of [-1.41,1.41])b.can(0xfff3cc,x,2.634,Z+.86,.115,.02,.115);
        }else for(let k=0;k<pairs*2;k++){
            const x=-canopy/2+k*strip,c=k%2?ivory:accent;
            for(let j=0;j<5;j++){
                const point=(i,lower)=>[x+i*strip/5,2.58-(lower?.145+.095*Math.sin(i*Math.PI/5):0),Z+1.23];
                b.face(c,point(j,0),point(j,1),point(j+1,1),point(j+1,0));
            }
        }
        // A raised parapet and a roof lantern remain visible from the walking camera.
        for(const sign of [-1,1]){
            top.box(accent,0,H+.25,sign*Z,o.w+.26,.19,.22);
            top.box(ivory,0,H+.37,sign*Z,o.w+.32,.065,.27);
            top.box(accent,sign*X,H+.25,0,.22,.19,o.d-.22);
            top.box(ivory,sign*X,H+.37,0,.27,.065,o.d-.27);
        }
        const span=Math.min(3.5,X),len=Math.min(2.3,Z-.6),lift=len*.5*Math.tan(.31);
        top.box(0x424d4a,0,H+.32,0,span+.18,.24,len+.18);
        for(const k of [-1,1]){
            const end=k*span/2;
            top.face(0x384740,[end,H+.44,-len/2],[end,H+.44+lift,0],[end,H+.44,len/2]);
            top.box(0x638b91,0,H+.44+lift/2,k*len/4,span,.04,len*.54,0,k*.31);
            for(let i=-2;i<=2;i++)top.box(0x384740,i*span/4,H+.466+lift/2,k*len/4,.054,.056,len*.54,0,k*.31);
        }
        top.box(0x394e4d,0,H+.46+lift,0,span+.11,.08,.11);
        if(o.s==='bakery'&&X>=3){
            top.box(0x8a4833,-X+.8,H+.8,-Z+.85,.58,1.48,.62);
            top.box(0xd3af87,-X+.8,H+1.5,-Z+.85,.74,.15,.76);
            top.can(0x764434,-X+.8,H+1.7,-Z+.85,.19,.32,.19);
            top.can(dark,-X+.8,H+1.864,-Z+.85,.135,.01,.135);
        }
        top.finish(roof);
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
    function fountain(group,merger){
        const b=batch(),seg=mobile?32:48,flow=merger(),pools=merger();
        const at=(angle,r,y)=>[Math.cos(angle)*r,y,Math.sin(angle)*r];
        function drum(c,y,r,h,top=r){
            b.add(new THREE.CylinderGeometry(top,r,h,seg),c,0,y+h/2,0);
        }
        function ring(c,y,r,depth){
            b.add(new THREE.TorusGeometry(r,depth,6,seg),c,0,y,0,1,1,1,0,Math.PI/2);
        }
        function stone(c,y,r,R,h,k,n){
            const a=tau*k/n+.002,d=tau*(k+1)/n-.002;
            b.face(c,at(a,r,y+h),at(d,r,y+h),at(d,R,y+h),at(a,R,y+h));
            if(!h)return;
            b.face(c,at(a,R,y),at(a,R,y+h),at(d,R,y+h),at(d,R,y));
            b.face(c,at(a,r,y),at(d,r,y),at(d,r,y+h),at(a,r,y+h));
        }
        // The mosaic is flush with the plaza, outside the solid 3.14 m rim.
        for(let k=0;k<64;k++){
            stone(k%2?0x24494b:0xe7ca99,.065,3.14,3.54,0,k,64);
            stone(0xb49162,.064,3.535,3.64,0,k,64);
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
        pools.mesh(water,group);
        flow.mesh(stream,group).renderOrder=3;
    }
    return {batch,storefront,side,terrace,planter,paint,fountain,clock};
}
