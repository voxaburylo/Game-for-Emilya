'use strict';
// Separate short-lived tread detail from the persistent half-metre height field.
// Sampling by travelled distance keeps the tyre pitch stable even at low FPS.
function wheelTrail(earth,draw){
    const lanes=new Map();
    const spacing=.14;
    function wheel(id,x,z,yaw,width,load,sign){
        let lane=lanes.get(id);
        if(!lane||Math.hypot(x-lane.x,z-lane.z)>1.6){
            lanes.set(id,{x,z,yaw,remaining:spacing,travel:0});
            return;
        }
        const dx=x-lane.x,dz=z-lane.z,dist=Math.hypot(dx,dz);
        if(!dist)return;
        const turn=Math.atan2(Math.sin(yaw-lane.yaw),Math.cos(yaw-lane.yaw));
        for(;lane.remaining<=dist;lane.remaining+=spacing){
            const f=lane.remaining/dist,u=lane.x+dx*f,v=lane.z+dz*f;
            const soft=earth.wheelSoftness(u,v);
            lane.travel+=spacing*sign;
            if(!soft){lane.last=null;continue;}
            const depth=earth.rut(u,v,spacing*load*(.012+.052*soft));
            if(!depth||!width){lane.last=null;continue;}
            const point={x:u,z:v,yaw:lane.yaw+turn*f,s:lane.travel,width,soft,depth};
            if(lane.last)draw(lane.last,point);
            lane.last=point;
        }
        lane.remaining-=dist;
        lane.x=x;lane.z=z;lane.yaw=yaw;
    }
    return {wheel,reset:()=>lanes.clear()};
}

// A single, fixed GPU buffer for both ruts, including the displaced banks.
// Tread, crumbling edges and grit share a small, locally generated texture.
function tyreTexture(THREE){
    const w=128,h=256,bytes=new Uint8Array(w*h*4);
    let seed=83;
    const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
    for(let j=0;j<h;j++)for(let i=0;i<w;i++){
        const k=(j*w+i)*4,x=(i+.5)*2/w-1,d=Math.abs(x),v=j/h;
        const grain=rand()-.5;
        const crumbs=Math.sin(31*x+14*Math.sin(v*18.85))*.07+Math.sin(v*75.4+9*x)*.06;
        const line=v*5-d*.49+(x>0?.09:0)+grain*.054+crumbs*.28;
        const tooth=line-Math.floor(line);
        const tread=d>.035&&d<.67?tooth<.1?1.42:tooth<.43?.50:tooth<.54?.72:1:1;
        const grit=.86+grain*.52+.09*Math.sin(33*x+12*Math.sin(6.283*v))+(rand()>.97?.38:0);
        const c=Math.min(255,148*tread*grit*(1+1.5*crumbs));
        bytes[k]=c;bytes[k+1]=c*.92;bytes[k+2]=c*.82;
        bytes[k+3]=Math.min(255,Math.max(0,(.97+.047*Math.sin(44*v+3*x)+grain*.23+crumbs-d)*1000));
    }
    const map=new THREE.DataTexture(bytes,w,h);
    map.wrapT=THREE.RepeatWrapping;map.generateMipmaps=true;
    map.minFilter=THREE.LinearMipmapLinearFilter;map.magFilter=THREE.LinearFilter;map.needsUpdate=true;
    return map;
}

function createTyreTracks(THREE,scene,ground,earth){
    const capacity=512,profile=[-1,-.78,-.58,0,.58,.78,1],n=profile.length;
    const geometry=new THREE.BufferGeometry(),index=[];
    function attribute(name,size){
        const a=new THREE.BufferAttribute(new Float32Array(capacity*2*n*size),size);
        a.setUsage(THREE.DynamicDrawUsage);geometry.setAttribute(name,a);return a;
    }
    const pos=attribute('position',3),uv=attribute('uv',2),color=attribute('color',3),normal=attribute('normal',3);
    for(let slot=0;slot<capacity;slot++)for(let i=0;i<n-1;i++){
        const a=slot*2*n+i;
        index.push(a,a+n,a+1,a+1,a+n,a+n+1);
    }
    geometry.setIndex(index);geometry.setDrawRange(0,0);
    const mat=new THREE.MeshLambertMaterial({map:tyreTexture(THREE),vertexColors:true,side:THREE.DoubleSide,
        alphaTest:.35,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1});
    const mesh=new THREE.Mesh(geometry,mat);
    mesh.name='tyre-ribbons';mesh.frustumCulled=false;mesh.receiveShadow=true;
    mesh.userData.skipSunCast=true;mesh.visible=false;scene.add(mesh);
    let cursor=0,count=0,revision=earth.terrainRevision;
    const segments=[],lift=new Float32Array(pos.count);

    function row(k,p){
        const c=Math.cos(p.yaw),s=Math.sin(p.yaw);
        for(let i=0;i<n;i++){
            const u=profile[i],edge=Math.abs(u),bank=edge===.78;
            const lump=Math.sin(19*p.x+27*p.z+u*7)*.5+.5;
            const offset=u*p.width*(1+edge*edge*(lump-.5)*.24);
            const x=p.x+c*offset,z=p.z-s*offset;
            const rise=bank?(.018+p.depth*1.15)*(.32+1.34*lump*lump):0;
            lift[k+i]=.012+rise;
            pos.setXYZ(k+i,x,ground(x,z)+lift[k+i],z);
            uv.setXY(k+i,.5+.5*u,p.s/1.55);
            const a=(bank?1.24:edge===0?.78:1)*(.73+.55*lump)*(1-.55*p.soft-2*p.depth);
            color.setXYZ(k+i,.29*a,.185*a,.111*a);
            const tilt=bank?0:edge===1?Math.sign(u)*.46:-u*.68;
            normal.setXYZ(k+i,c*tilt,1,-s*tilt);
        }
    }
    function write(slot,a,b){
        const k=slot*2*n;
        row(k,a);row(k+n,b);
    }
    function append(a,b){
        segments[cursor]=[a,b];write(cursor,a,b);
        // Merge adjacent changes, including a second range at ring wrap.
        for(const attr of [pos,uv,color,normal]){
            const size=2*n*attr.itemSize,last=attr.updateRanges.at(-1);
            if(last&&last.start+last.count===cursor*size)last.count+=size;
            else attr.addUpdateRange(cursor*size,size);
            attr.needsUpdate=true;
        }
        cursor=(cursor+1)%capacity;count=Math.min(count+1,capacity);
        geometry.setDrawRange(0,count*(n-1)*6);
        mesh.visible=true;
    }
    function refresh(){
        if(revision===earth.terrainRevision)return;
        revision=earth.terrainRevision;
        // Do not drape old rubber marks over new paths, crops or foundations.
        for(let i=0;i<count;i++){
            const pair=segments[i];if(!pair)continue;
            const [a,b]=pair;
            if(!earth.rutAt(a.x,a.z)||!earth.rutAt(b.x,b.z)||earth.landscapeAt(b.x,b.z)||earth.bedAt(b.x,b.z)||earth.stairAt(b.x,b.z)){
                segments[i]=null;pos.array.fill(0,i*6*n,(i+1)*6*n);
            }else{
                for(let k=i*2*n;k<(i+1)*2*n;k++){
                    const x=pos.getX(k),z=pos.getZ(k);
                    pos.setY(k,ground(x,z)+lift[k]);
                }
            }
        }
        pos.clearUpdateRanges();pos.addUpdateRange(0,count*2*n*3);pos.needsUpdate=true;
    }
    return {append,refresh};
}
