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

    // All dimensions are local metres. The envelope above the cornice belongs
    // to the removable roof, including the upper-storey window surrounds.
    function skyline(o,b){
        const {w,d,h,s}=o,X=w/2,Z=d/2;
        const chalk=0xffedca,stone=0xd3b589,lead=0x34454d,patina=0x427c71,sea=0x245958,
            iron=0x243239,glass=0x588496,light=0x9bc6c3,gold=0xe3a848,brick=0x9d4c36,clay=0xbb5334;
        const historic=s==='office'||s==='police'||s==='school';
        const roofY=h+(['fire','school','house'].includes(s)?.99:.37);
        const box=b.box;
        function rod(c,a,end,r=.055){
            const [x,y,z]=a,dx=end[0]-x,dy=end[1]-y,dz=end[2]-z;
            box(c,x+dx/2,y+dy/2,z+dz/2,r,r,Math.hypot(dx,dy,dz)+.012,
                Math.atan2(dx,dz),-Math.atan2(dy,Math.hypot(dx,dz)));
        }
        // Join successive rings of a spire or curved bay.
        function lathe(x,z,rows,n=mobile?12:18){
            const point=(i,y,r)=>[x+r*Math.sin(tau*i/n),y,z+r*Math.cos(tau*i/n)];
            for(let j=1;j<rows.length;j++){
                const [y,r]=rows[j-1],[v,t,c]=rows[j];
                for(let i=0;i<n;i++){
                    const p=point(i,y,r),q=point(i+1,y,r),u=point(i,v,t);
                    if(!t)b.face(c,p,q,u);
                    else b.face(c,p,q,point(i+1,v,t),u);
                }
            }
        }
        function arch(x,y,z,r,thick,c,depth=.12){
            const n=mobile?8:12;
            const p=(i,a,k)=>[x+Math.cos(Math.PI*i/n)*a,y+Math.sin(Math.PI*i/n)*a,z+k];
            for(let i=0;i<n;i++){
                b.face(c,p(i,r,0),p(i,r+thick,0),p(i+1,r+thick,0),p(i+1,r,0));
                b.face(stone,p(i,r,-depth),p(i,r,0),p(i+1,r,0),p(i+1,r,-depth));
                b.face(c,p(i,r+thick,0),p(i,r+thick,-depth),p(i+1,r+thick,-depth),p(i+1,r+thick,0));
            }
        }
        function crown(x,y,z,r,rise,c){
            const ring=[[0,1.06,lead],[.06,1.06,lead],[.1,.95,c],[.31,.86,c],[.57,.69,c],[.72,.43,c],[.8,.21,c],[.87,.16,gold],[1,0,sea]];
            lathe(x,z,ring.map(([k,a,m])=>[y+k*rise,r*a,m]));
            for(let i=0;i<8;i++){
                const point=([k,a])=>[x+Math.cos(i*tau/8)*a*r,y+k*rise,z+Math.sin(i*tau/8)*a*r];
                for(let j=3;j<=6;j++)rod(sea,point(ring[j-1]),point(ring[j]),.065);
            }
            b.bud(gold,x,y+rise,z,.14,.16,.14);
            b.can(gold,x,y+rise+.29,z,.028,.65,.028);
        }
        function clockFace(x,y,z,r,angle=0){
            const draw=(c,u,v,f,w,h,d,a=0)=>box(c,x+u*Math.cos(angle)+f*Math.sin(angle),y+v,
                z-u*Math.sin(angle)+f*Math.cos(angle),w,h,d,angle,0,a);
            // An inset enamel face, two narrow rims. The tower wall closes the back.
            const n=mobile?20:32;
            const point=(i,k,f)=>{
                const u=r*k*Math.cos(tau*i/n);
                return [x+u*Math.cos(angle)+f*Math.sin(angle),y+r*k*Math.sin(tau*i/n),z-u*Math.sin(angle)+f*Math.cos(angle)];
            };
            for(let i=0;i<n;i++){
                b.face(iron,point(i,1,0),point(i+1,1,0),point(i+1,.94,.07),point(i,.94,.07));
                b.face(gold,point(i,.94,.07),point(i+1,.94,.07),point(i+1,.86,.1),point(i,.86,.1));
                b.face(0xfff1ce,point(i,.86,.1),point(i+1,.86,.1),point(0,0,.1));
            }
            for(let i=0;i<12;i++){
                const a=i*tau/12;
                draw(iron,-r*.715*Math.sin(a),r*.715*Math.cos(a),.14,.052,r*(i%3?.12:.21),.023,a);
            }
            for(const [a,l] of [[1.03,.47],[-.94,.65]])
                draw(iron,-r*l*.44*Math.sin(a),r*l*.44*Math.cos(a),.165,.078,r*l,.05,a);
            draw(gold,0,0,.2,.15,.15,.07);
        }
        // Hipped roof with a folded edge, standing seams and a capped ridge.
        function hip(x,z,y,A,D,rise,ridge,c){
            const a=[x-ridge,y+rise,z],e=[x+ridge,y+rise,z];
            for(const k of [-1,1]){
                const p=[x-A,y,z+k*D],q=[x+A,y,z+k*D];
                b.face(c,p,q,e,a);
                b.face(c,[x+k*A,y,z-D],[x+k*A,y,z+D],k<0?a:e);
                rod(lead,p,a,.11);rod(lead,q,e,.11);
                box(lead,x,y,z+k*D,A*2+.08,.15,.14);
                box(lead,x+k*A,y,z,.14,.15,D*2);
                const n=Math.ceil(A/(mobile?1.2:.72));
                for(let i=1-n;i<n;i++){
                    const u=A*i/n,t=Math.min(1,(A-Math.abs(u))/(A-ridge));
                    rod(c===clay?brick:lead,[x+u,y,z+k*D],[x+u,y+t*rise,z+k*D*(1-t)],.04);
                }
            }
            rod(c===clay?brick:lead,a,e,.18);
        }
        function dormer(x,y,z,r,c){
            box(c,x,y+.53,z,r*2,1.06,1.18);
            box(iron,x,y+.53,z+.6,r*1.5,.87,.06);
            box(glass,x,y+.53,z+.64,r*1.28,.72,.05);
            box(chalk,x,y+.53,z+.68,.05,.76,.05);
            box(chalk,x,y+.6,z+.68,r*1.32,.05,.05);
            box(stone,x,y+.05,z+.61,r*2.18,.13,.3);
            for(const k of [-1,1]){
                b.face(c,[x,y+1.04,z+.6],[x+k*r,y+1.04,z+.6],[x,y+1.53,z+.6]);
                b.face(lead,[x,y+1.56,z+.78],[x+k*r*1.2,y+1,z+.78],[x+k*r*1.2,y+1,z-.76],[x,y+1.56,z-.76]);
                rod(chalk,[x,y+1.56,z+.78],[x+k*r*1.2,y+1,z+.78],.09);
            }
        }
        function gable(x,y,z,r,a,c){
            b.face(c,[x-r,y,z],[x+r,y,z],[x,y+a,z]);
            box(chalk,x,y,z,r*2+.4,.2,.36);
            for(const k of [-1,1]){
                rod(chalk,[x+k*(r+.1),y,z],[x,y+a,z],.19);
                rod(stone,[x+k*r*.72,y+.16,z+.06],[x,y+a-.24,z+.06],.075);
            }
        }
        const tone=s==='bakery'||s==='fire'||s==='post'?brick:s==='police'?0x394865:s==='hospital'?0x3b7578:sea;
        box(tone,0,roofY-.13,0,w+.48,.24,d+.48);
        box(chalk,0,roofY-.015,0,w+.64,.105,d+.64);
        // The former blind upper storeys overlook the square and side lanes.
        // Frames, reflected lintels and stone drip mouldings share the roof batch.
        if(h>=5.7&&!['house','school','fire'].includes(s)){
            const rows=Math.max(1,Math.floor((h-4.3)/3));
            for(let side=1;side<=3;side++){
                const a=side*Math.PI/2,span=side===2?w:d,count=Math.max(1,Math.floor(span/2.55));
                const face=(c,u,y,z,width,height,depth)=>{
                    const dist=(side===2?Z:X)+z;
                    box(c,u*Math.cos(a)+dist*Math.sin(a),y,dist*Math.cos(a)-u*Math.sin(a),width,height,depth,a);
                };
                face(stone,0,3.96,.08,span,.115,.19);
                for(let row=0;row<rows;row++)for(let i=0;i<count;i++){
                    const u=span*((i+.5)/count-.5),height=Math.min(1.63,(h-4)/rows-.62);
                    const y=4+(row+.5)*(h-4)/rows;
                    face(chalk,u,y,.057,1.36,height,.13);
                    face(iron,u,y,.13,1.16,height-.17,.05);
                    face((row+i+side)%3?0x345868:0x46626a,u,y+.15,.162,1.11,height-.54,.023);
                    face(chalk,u,y,.18,.056,height-.12,.062);
                    face(chalk,u,y+.22*height,.18,1.16,.06,.07);
                    face(stone,u,y-height*.5,.14,1.55,.11,.33);
                    face(chalk,u,y+height*.5,.095,1.5,.097,.24);
                }
            }
        }
        // Narrow plots in custom towns cannot fit the standard tower or cupola.
        if(w<6||d<5){
            hip(0,0,roofY+.05,X+.22,Z+.22,1.35,X*.56,historic?patina:clay);
            return;
        }
        if(s==='house'){
            const index=Number(o.id?.match(/flat(\d+)$/)?.[1]||0);
            const tint=[0xa64633,0x506573,0x537669,0xbe6a42][index%4];
            hip(0,0,roofY+.055,X+.4,Z+.4,1.5+index%3*.54,X*.61,tint);
            for(const k of [-1,1]){
                dormer(k*X*.5,roofY+.07,Z-.39,.57,chalk);
                box(tint,k*(X-.28),h/2,Z+.13,.26,h,.23);
                box(tint,k*(X+.02),h/2,-Z+.34,.16,h,.52);
            }
            return;
        }
        if(historic||s==='bakery'||s==='fire'||s==='post'){
            const c=s==='bakery'||s==='post'||s==='fire'?clay:s==='police'?0x485777:patina;
            const rise=Math.min(3.15,Z*.73);
            hip(0,0,roofY+.05,X+.43,Z+.43,rise,X*.64,c);
            for(const k of [-1,1]){
                dormer(X*.57*k,roofY+.06,Z-.53,.63,chalk);
                // Rusticated corner stones stop short of the shop lights.
                for(let i=0;i<Math.floor((h-3.9)/.46);i++)
                    box(i%2?stone:chalk,k*(X-.11),h-.36-.46*i,Z+.04,i%2?.42:.56,.395,.33);
                box(chalk,k*(X-.14),h-.18,Z+.1,.68,.22,.53);
            }
            if(s==='bakery'||s==='post'){
                const x=-X*.57,z=-Z*.28;
                box(brick,x,roofY+1.75,z,.65,3.5,.62);
                box(chalk,x,roofY+3.39,z,.83,.19,.8);
                for(const k of [-1,1])b.can(brick,x+k*.17,roofY+3.72,z,.145,.52,.145);
                gable(0,roofY,Z+.36,1.45,1.38,brick);
                b.can(gold,0,roofY+.54,Z+.41,.245,.09,.245,0,Math.PI/2);
            }
            if(s==='police'||s==='school'){
                gable(0,roofY,Z+.33,Math.min(X*.56,3.75),1.88,tone);
                clockFace(0,roofY+.72,Z+.38,.47);
                if(s==='school'){
                    box(chalk,0,roofY+rise,0,1.4,1.7,1.42);
                    box(lead,0,roofY+rise+.2,.724,.91,.98,.06);
                    b.bud(gold,0,roofY+rise+.17,.78,.32,.39,.24);
                    crown(0,roofY+rise+.78,0,1.11,1.88,patina);
                }
            }
            if(s==='fire'){
                const x=X-1.7,z=-Z+1.7,t=h+4.5;
                box(brick,x,t+.42,z,2.72,.91,2.72);
                for(const k of [-1,1]){
                    box(iron,x,t+.43,z+k*1.37,2.16,.62,.09);
                    box(iron,x+k*1.37,t+.43,z,.09,.62,2.16);
                    for(let i=-2;i<=2;i++){
                        box(chalk,x+i*.45,t+.43,z+k*1.44,.1,.74,.13);
                        box(chalk,x+k*1.44,t+.43,z+i*.45,.13,.74,.1);
                    }
                }
                hip(x,z,t+.91,1.81,1.81,2.1,.29,clay);
                for(const k of [-1,1])arch(k*3.88,4.58,Z+.32,2.1,.22,chalk);
            }
            if(s==='office'){
                // The clock is visible from the bridge, the square and the avenue.
                const z=Z-1.32,t=h+4.01;
                box(0xd6ad78,0,h+2.39,z,3.5,5.08,3.5);
                for(const k of [-1,1])for(const m of [-1,1])
                    box(chalk,k*1.66,h+2.45,z+m*1.66,.34,5.1,.34);
                for(const [y,width,c] of [[h+1,3.91,stone],[t-1.43,3.95,chalk],[t+1.27,3.92,chalk],[t+1.49,4.1,lead]])
                    box(c,0,y,z,width,.2,width);
                box(0xe3c59b,0,t,z,3.53,2.55,3.53);
                for(let i=0;i<4;i++){
                    const a=i*tau/4;
                    clockFace(1.79*Math.sin(a),t,z+1.79*Math.cos(a),1.1,a);
                }
                crown(0,t+1.58,z,1.98,3.63,patina);
                for(const k of [-1,1]){
                    box(chalk,k*2.46,(h+3.94)/2,Z+.19,.24,h-3.94,.33);
                    for(let i=0;i<2;i++)box(stone,k*2.46,4.28+i*3,Z+.2,.4,.21,.46);
                }
            }
            return;
        }
        if(s==='hospital'){
            // Stepped sanatorium with a curved, glazed central pavilion.
            const A=Math.min(X*.66,5);
            for(const k of [-1,1]){
                box(0xf2eee4,k*A*.55,h+.83,0,A,.95,d*.7);
                box(tone,k*A*.55,h+1.31,0,A+.12,.11,d*.72);
                for(let j=0;j<5;j++)box(glass,k*(A*.16+j*A*.19),h+.87,d*.351,.66,.56,.055);
                for(let j=0;j<3;j++)box(chalk,k*(X-.18-j*.19),h*.76,Z+.22,.12,h*.52,.26);
            }
            const z=Z-1.92;
            lathe(0,z,[[roofY,2.26],[h+2.39,2.26,chalk],[h+2.4,2.49,chalk],[h+2.63,2.49,tone],[h+2.66,0,tone]],24);
            for(const k of [-1,1])for(let j=0;j<2;j++){
                const a=k*(.68+j*.36);
                box(glass,2.25*Math.sin(a),h+1.34,z+2.25*Math.cos(a),.61,1.4,.1,a);
            }
            box(0xd44238,0,h+1.43,z+2.34,1.55,.5,.14);
            box(0xd44238,0,h+1.43,z+2.35,.5,1.55,.14);
            return;
        }
        if(s==='cafe'){
            hip(0,0,roofY+.04,X+.42,Z+.42,1.98,X*.57,clay);
            const x=X*.45,z=Z-1.02,t=roofY+2.28,r=Math.min(2.09,X*.48);
            lathe(x,z,[[roofY,r],[roofY+.43,r,stone],[t,r,glass],[t+.08,r+.14,chalk],[t+.18,r+.14,chalk]]);
            for(let i=0;i<16;i++){
                const a=tau*i/16;
                box(chalk,x+r*Math.sin(a),t-1.03,z+r*Math.cos(a),.113,2.25,.15,a);
                box(lead,x+r*Math.sin(a),t-.42,z+r*Math.cos(a),.07,.84,.19,a);
            }
            crown(x,t+.16,z,r+.14,2.58,patina);
            dormer(-X*.53,roofY+.04,Z-.6,.76,chalk);
            return;
        }
        // A vaulted market hall. The steel trusses and the fanlight are
        // geometry, so the curved silhouette also reads against bright sky.
        const R=Math.min(X*.73,3.4),rise=h<5.1?1.43:2.31,y=roofY+.06;
        const n=mobile?12:18;
        const pt=(i,z)=>[R*Math.cos(Math.PI*i/n),y+rise*Math.sin(Math.PI*i/n),z];
        for(let i=0;i<n;i++){
            for(const k of [-1,1]){
                const z=k*(Z+.21);
                b.face(i%3?glass:light,[0,y,z],pt(i,z),pt(i+1,z));
                rod(chalk,pt(i,z),pt(i+1,z),.14);
                if(i%2===0)rod(sea,[0,y,z],pt(i,z),.074);
            }
            b.face(i%3?sea:patina,pt(i,Z+.2),pt(i,-Z-.2),pt(i+1,-Z-.2),pt(i+1,Z+.2));
            if(i%2===0)rod(lead,pt(i,Z+.2),pt(i,-Z-.2),.064);
        }
        for(const k of [-1,1]){
            const x=k*((X+R)*.5);
            box(chalk,x,y+.31,0,X-R,.64,d+.25);
            box(sea,x,y+.66,0,X-R+.19,.11,d+.38);
            b.bud(gold,x,y+.91,Z-.25,.24,.32,.24);
        }
        if(h>5.7){
            const count=Math.floor(w/1.8);
            for(let i=0;i<count;i++){
                const x=w*((i+.5)/count-.5);
                arch(x,h-.48,Z+.25,.61,.115,chalk);
                for(const k of [-1,1])box(chalk,x+k*.666,(h+3.54)/2,Z+.16,.1,h-4.44,.18);
            }
        }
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
        skyline(o,top);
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
    return {batch,skyline,storefront,side,terrace,planter,paint,fountain,clock};
}
