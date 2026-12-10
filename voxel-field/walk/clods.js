'use strict';

// Eight interlocking pieces of one spadeful. The outer crust is continuous until
// impact. Larger wedges can then split again along the exposed soil layer.
const soilClod = (() => {
    const sum=(a,b)=>a.map((v,i)=>v+b[i]), minus=(a,b)=>a.map((v,i)=>v-b[i]);
    const mul=(v,k)=>v.map(n=>n*k), dot=(a,b)=>a.reduce((s,n,i)=>s+n*b[i],0);
    const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
    const palette=['#6b5136','#745438','#805b3d','#68492f','#875f40','#57402d','#483422','#976f4e'];
    const face=(ids,color)=>({ids,color});
    const angles=[0,.65,1.09,2.12,2.86,3.72,4.13,5.38];
    const vertices=[],rings=[];
    for(let level=0;level<3;level++){
        const center=[-.05+.04*level,.04-.036*level,[-.45,.02,.48][level]];
        const ids=angles.map((angle,i)=>{
            const r=[.82,1,.72][level]*(1+.12*Math.sin(i*3.7+level));
            const a=angle+.06*Math.sin(i+level);
            vertices.push([center[0]+r*.62*Math.cos(a),center[1]+r*.79*Math.sin(a),
                center[2]+.064*Math.sin(i*2.4+level)]);
            return vertices.length-1;
        });
        vertices.push(center);
        rings.push({ids,center:vertices.length-1});
    }
    function template(faces){
        const ids=[...new Set(faces.flatMap(f=>f.ids))];
        const middle=mul(ids.reduce((a,i)=>sum(a,vertices[i]),[0,0,0]),1/ids.length);
        const points=ids.map(i=>minus(vertices[i],middle));
        let volume=0;const triangles=[];
        for(const {ids:polygon,color} of faces){
            for(let j=1;j<polygon.length-1;j++){
                const ids3=[polygon[0],polygon[j],polygon[j+1]].map(id=>ids.indexOf(id));
                const [a,b,c]=ids3.map(i=>points[i]),n=cross(minus(b,a),minus(c,a));
                if(dot(a,n)<0)[ids3[1],ids3[2]]=[ids3[2],ids3[1]];
                volume+=Math.abs(dot(a,n))/6;
                triangles.push({ids:ids3,color});
            }
        }
        return {middle,points,triangles,volume,children:[]};
    }
    const wedges=[],exterior=[];
    for(let i=0;i<angles.length;i++){
        const next=(i+1)%angles.length,outer=[],sides=[],slices=[];
        let bottom,top;
        for(let k=0;k<2;k++){
            const L=rings[k],H=rings[k+1],a=L.ids[i],b=L.ids[next],c=H.ids[next],d=H.ids[i];
            const skin=face([a,b,c,d],(i+k*3)%5),base=face([L.center,b,a],k?7:5);
            const lid=face([H.center,d,c],k?(i%2?0:1):7);
            const cuts=[face([L.center,a,d,H.center],6),face([L.center,H.center,c,b],7)];
            slices.push(template([skin,base,lid,...cuts]));
            outer.push(skin);sides.push(...cuts);
            if(!k)bottom=base;else top=lid;
        }
        exterior.push(bottom,top,...outer);
        const wedge=template([bottom,top,...outer,...sides]);
        if(i===2||i===5||i===7)wedge.children=slices;
        wedges.push(wedge);
    }
    const whole=template(exterior);
    whole.children=wedges;
    const identity={x:0,y:0,z:0,w:1};
    // Orient the gently tapered block across and along the scoop. Volume fixes
    // the visual scale, including for a partially depleted cell.
    function body(shape,pos,volume,q){
        const scale=Math.cbrt(volume/shape.volume);
        return {shape,x:pos.x,y:pos.y,z:pos.z,q:{...(q||identity),x:q?.x||0,y:q?.y||0,z:q?.z||0,w:q?.w??1},
            volume,scale,radius:scale*Math.max(...shape.points.map(p=>Math.hypot(...p))),
            vx:0,vy:0,vz:0,wx:0,wy:0,wz:0,age:0,rest:0,asleep:false,contacts:0};
    }
    function turn(q,x,y,z){
        const u=2*(q.y*z-q.z*y),v=2*(q.z*x-q.x*z),w=2*(q.x*y-q.y*x);
        return [x+q.w*u+q.y*w-q.z*v,y+q.w*v+q.z*u-q.x*w,z+q.w*w+q.x*v-q.y*u];
    }
    function tumble(b,dt){
        const q=b.q,dx=.5*dt*b.wx,dy=.5*dt*b.wy,dz=.5*dt*b.wz;
        const x=q.x+dx*q.w+dy*q.z-dz*q.y,y=q.y+dy*q.w+dz*q.x-dx*q.z;
        const z=q.z+dz*q.w+dx*q.y-dy*q.x,w=q.w-dx*q.x-dy*q.y-dz*q.z;
        const n=1/Math.hypot(x,y,z,w);
        q.x=x*n;q.y=y*n;q.z=z*n;q.w=w*n;
    }
    function point(b,p){const v=turn(b.q,p[0]*b.scale,p[1]*b.scale,p[2]*b.scale);return [b.x+v[0],b.y+v[1],b.z+v[2]];}
    function contact(b,ground){
        let depth=-Infinity,px=b.x,pz=b.z;
        for(const p of b.shape.points){
            const [x,y,z]=point(b,p),d=ground(x,z)-y;
            if(d>depth){depth=d;px=x;pz=z;}
        }
        return {depth,px,pz};
    }
    function flight(from,to,volume,ground){
        const root=body(whole,from,volume,from.quaternion);
        const span=Math.hypot(to.x-from.x,to.z-from.z);
        const air=.32+.11*Math.min(2,span);
        root.vx=(to.x-from.x)/air;root.vz=(to.z-from.z)/air;
        root.vy=(ground(to.x,to.z)+root.radius*.36-root.y)/air+4.905*air;
        root.wx=3.5;root.wy=1.3;root.wz=-3.9;
        let seed=((Math.round(from.x*113)^Math.round(to.z*947)^0x7352)>>>0);
        const random=()=>{seed=(Math.imul(1664525,seed)+1013904223)>>>0;return seed/4294967296;};
        const parts=[root];let elapsed=0,lag=0,settled=false;
        function fracture(b,impulse){
            const shapes=b.shape.children,total=shapes.reduce((s,c)=>s+c.volume,0);
            const index=parts.indexOf(b),children=[];
            for(const shape of shapes){
                const offset=mul(minus(shape.middle,b.shape.middle),b.scale);
                const [ox,oy,oz]=turn(b.q,...offset),norm=Math.hypot(ox,oz)||1;
                const child=body(shape,{x:b.x+ox,y:b.y+oy,z:b.z+oz},b.volume*shape.volume/total,b.q);
                // Inherit rotation and the in-plane momentum. Outward shear and
                // rebound differ with each piece's mass and the impact speed.
                const lateral=Math.min(1.5,impulse*.32)*(.4+random()*.6);
                child.vx=b.vx*.53+b.wy*oz-b.wz*oy+lateral*ox/norm;
                child.vz=b.vz*.53+b.wx*oy-b.wy*ox+lateral*oz/norm;
                child.vy=.18+Math.min(1,impulse*.23)*(.35+random()*.65);
                child.wx=b.wx*.45+(random()-.5)*8;child.wy=(random()-.5)*5;child.wz=b.wz*.45+(random()-.5)*8;
                children.push(child);
            }
            parts.splice(index,1,...children);
        }
        function step(dt){
            elapsed+=dt;
            for(let i=parts.length-1;i>=0;i--){
                const b=parts[i];if(b.asleep)continue;
                b.age+=dt;b.vy-=9.81*dt;b.x+=b.vx*dt;b.y+=b.vy*dt;b.z+=b.vz*dt;tumble(b,dt);
                const hit=contact(b,ground);if(hit.depth<0)continue;
                b.y+=hit.depth+.0002;
                const gx=(ground(hit.px+.04,hit.pz)-ground(hit.px-.04,hit.pz))/.08;
                const gz=(ground(hit.px,hit.pz+.04)-ground(hit.px,hit.pz-.04))/.08;
                const len=Math.hypot(gx,1,gz),nx=-gx/len,ny=1/len,nz=-gz/len;
                const impact=-(b.vx*nx+b.vy*ny+b.vz*nz);
                if(impact<=0)continue;
                if(b===root||(b.shape.children.length&&impact>.85&&b.age>.07)){
                    fracture(b,impact);continue;
                }
                b.contacts++;
                const bounce=impact>.36?.20:0;
                const tx=b.vx+impact*nx,ty=b.vy+impact*ny,tz=b.vz+impact*nz;
                const tangent=Math.hypot(tx,ty,tz),friction=Math.max(0,1-.62*impact/(tangent||1));
                b.vx=tx*friction+nx*impact*bounce;b.vy=ty*friction+ny*impact*bounce;b.vz=tz*friction+nz*impact*bounce;
                b.wx*=.75;b.wy*=.68;b.wz*=.75;
                b.rest=Math.hypot(b.vx,b.vy,b.vz)<.18?b.rest+dt:0;
                if(b.rest>.065||(elapsed>3.8&&b.contacts>4))b.asleep=true;
            }
            settled=parts.every(b=>b.asleep);
        }
        return {pieces:parts,get settled(){return settled;},get deposits(){
            return settled?parts.map(b=>({x:b.x,z:b.z,volume:b.volume})):[];
        },update(dt){
            if(settled)return;
            lag+=Math.max(0,Math.min(.5,dt));
            while(lag>=1/90&&!settled){step(1/90);lag-=1/90;}
        }};
    }

    function visible(f,held){
        if(f)return f.pieces;
        return held&&held.volume>0?[body(whole,held,held.volume,held.quaternion)]:[];
    }
    function display(THREE,scene){
        // A shared three-vertex primitive draws every facet of the intact block
        // or its fractured pieces in one instanced draw, with no mesh spawning.
        const g=new THREE.BufferGeometry();
        g.setAttribute('position',new THREE.Float32BufferAttribute([0,0,0,1,0,0,0,1,0],3));
        g.setAttribute('normal',new THREE.Float32BufferAttribute([0,0,1,0,0,1,0,0,1],3));
        const count=wedges.reduce((s,w)=>s+Math.max(w.triangles.length,w.children.reduce((n,h)=>n+h.triangles.length,0)),0);
        const mesh=new THREE.InstancedMesh(g,new THREE.MeshLambertMaterial({color:0xffffff}),count);
        mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);mesh.frustumCulled=false;mesh.visible=false;
        scene.add(mesh);
        const matrix=new THREE.Matrix4(),colors=palette.map(c=>new THREE.Color(c));
        return {draw(f,held){
            let n=0;
            for(const part of visible(f,held)){
                const points=part.shape.points.map(p=>point(part,p));
                for(const tri of part.shape.triangles){
                    const [a,b,c]=tri.ids.map(i=>points[i]),u=minus(b,a),v=minus(c,a),normal=cross(u,v);
                    const len=Math.hypot(...normal)||1;
                    matrix.set(u[0],v[0],normal[0]/len,a[0],u[1],v[1],normal[1]/len,a[1],u[2],v[2],normal[2]/len,a[2],0,0,0,1);
                    mesh.setMatrixAt(n,matrix);mesh.setColorAt(n++,colors[tri.color]);
                }
            }
            mesh.count=n;mesh.visible=n>0;
            if(n){mesh.instanceMatrix.needsUpdate=true;mesh.instanceColor.needsUpdate=true;}
        }};
    }
    function map(ctx,f,held,ground){
        const faces=[];
        for(const part of visible(f,held)){
            const floor=ground(part.x,part.z),points=part.shape.points.map(p=>point(part,p));
            for(const tri of part.shape.triangles){
                const [a,b,c]=tri.ids.map(i=>points[i]);
                const coords=[a,b,c].map(([x,y,z])=>[x,z+.78*(y-floor)]);
                const area=(coords[1][0]-coords[0][0])*(coords[2][1]-coords[0][1])-(coords[2][0]-coords[0][0])*(coords[1][1]-coords[0][1]);
                if(area>0)continue;
                faces.push({coords,color:palette[tri.color],depth:(a[1]+b[1]+c[1])-.78*(a[2]+b[2]+c[2])});
            }
        }
        faces.sort((a,b)=>a.depth-b.depth);
        for(const {coords,color} of faces){
            ctx.fillStyle=color;ctx.beginPath();ctx.moveTo(...coords[0]);ctx.lineTo(...coords[1]);ctx.lineTo(...coords[2]);ctx.closePath();ctx.fill();
        }
    }
    return {flight,display,map};
})();
const createClodFlight=soilClod.flight,createClodVisuals=soilClod.display,drawClodsOnMap=soilClod.map;
