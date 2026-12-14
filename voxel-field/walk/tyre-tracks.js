'use strict';
// Separate short-lived tread detail from the persistent half-metre height field.
// Sampling by travelled distance keeps the tyre pitch stable even at low FPS.
function wheelTrail(earth,draw,splash){
    const lanes=new Map();
    const spacing=.14;
    function wheel(id,x,z,yaw,width,load,sign,side,speed){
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
            // The spray uses the same travel samples as the tyre, before
            // compression displaces water. A wet surface alone is not a puddle.
            if(splash&&Math.abs(speed)>.35){
                const water=earth.puddleAt?.(u,v)??0;
                if(water>.03)splash(u,v,lane.yaw+turn*f,side,speed,water);
            }
            const soft=earth.wheelSoftness?.(u,v)||0;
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
    return {wheel,lift:id=>lanes.delete(id),reset:()=>lanes.clear()};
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
    // Draw water inside the tread too. Share the same rainfall uniform
    // and basin test as the ground, without a reflection rendering pass.
    const pool=attribute('poolCapacity',1);
    mat.onBeforeCompile=shader=>{
        shader.uniforms.soilWet=earth.soilWet||{value:0};
        shader.vertexShader='attribute float poolCapacity;varying float basinDepth;\n'+shader.vertexShader.replace(
            '#include <begin_vertex>','#include <begin_vertex>\nbasinDepth=poolCapacity;');
        shader.fragmentShader='uniform float soilWet;varying float basinDepth;\n'+shader.fragmentShader.replace(
            '#include <color_fragment>',`#include <color_fragment>
            float ripples=.045*sin(vMapUv.y*34.+sin(vMapUv.x*19.))+.024*sin(vMapUv.y*62.);
            float waterFilm=smoothstep(.29,.49,soilWet*basinDepth+ripples);
            diffuseColor.rgb*=1.-soilWet*.30;
            float glint=pow(1.-abs(dot(normalize(vViewPosition),normalize(vNormal))),3.);
            diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.17,.235,.30)+.31*glint+ripples*.5,waterFilm*.75);`);
    };
    const mesh=new THREE.Mesh(geometry,mat);
    mesh.name='tyre-ribbons';mesh.frustumCulled=false;mesh.receiveShadow=true;
    mesh.userData.skipSunCast=true;mesh.visible=false;scene.add(mesh);
    let cursor=0,count=0,revision=earth.terrainRevision;
    const segments=[],lift=new Float32Array(pos.count);

    function row(k,p){
        const c=Math.cos(p.yaw),s=Math.sin(p.yaw);
        const fill=earth.waterCapacity?.(p.x,p.z)||0;
        for(let i=0;i<n;i++){
            const u=profile[i],edge=Math.abs(u),bank=edge===.78;
            const lump=Math.sin(19*p.x+27*p.z+u*7)*.5+.5;
            const offset=u*p.width*(1+edge*edge*(lump-.5)*.24);
            const x=p.x+c*offset,z=p.z-s*offset;
            const rise=bank?(.018+p.depth*1.15)*(.32+1.34*lump*lump):0;
            pool.setX(k+i,fill*Math.max(0,1-edge*edge*.94));
            lift[k+i]=.012+rise;
            pos.setXYZ(k+i,x,ground(x,z)+lift[k+i],z);
            uv.setXY(k+i,.5+.5*u,p.s/1.55);
            const a=(bank?1.24:edge===0?.78:1)*(.73+.55*lump)*(1-.55*p.soft-2*p.depth);
            // На сухом лугу колесо мнёт траву (тёмно-зелёная полоса), а голую грязь
            // оставляет только на сыром и рыхлом грунте и в глубокой колее.
            const dry=Math.max(0,Math.min(1,(.62-p.soft)/.4-p.depth*14))*(edge===0?.8:1);
            color.setXYZ(k+i,(.29+(.27-.29)*dry)*a,(.185+(.36-.185)*dry)*a,(.111+(.12-.111)*dry)*a);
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
        for(const attr of [pos,uv,color,normal,pool]){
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
            if(!earth.rutAt(a.x,a.z)||!earth.rutAt(b.x,b.z)||earth.landscapeAt(b.x,b.z)||earth.bedAt(b.x,b.z)||earth.stairAt?.(b.x,b.z)){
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

// One draw for all splashes, with a fixed pool shared by the entire vehicle.
// The emitter uses its own random stream so splashes never change gameplay.
function tyreSpray(THREE,scene,map){
    const capacity=60,pool=Array.from({length:capacity},()=>({age:Infinity,life:0}));
    const geometry=new THREE.BufferGeometry();
    const positions=new THREE.BufferAttribute(new Float32Array(capacity*3),3);
    const colors=new THREE.BufferAttribute(new Float32Array(capacity*3),3);
    positions.setUsage(THREE.DynamicDrawUsage);colors.setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute('position',positions);geometry.setAttribute('color',colors);
    const mat=new THREE.PointsMaterial({map,vertexColors:true,size:.15,transparent:true,opacity:.91,depthWrite:false});
    const points=new THREE.Points(geometry,mat);
    points.name='tyre-spray';points.visible=false;points.frustumCulled=false;
    points.userData.skipSunCast=true;scene.add(points);
    let next=0,seed=12489,awake=false;
    const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
    function emit(x,y,z,yaw,side,speed,water){
        const force=Math.min(1,Math.abs(speed)/5)*Math.sqrt(water);
        const eco=globalThis.walkEconomy?.();
        const s=Math.sin(yaw),c=Math.cos(yaw);
        const n=eco?1:1+Math.floor(3*force);
        for(let k=0;k<n;k++){
            const drop=pool[next++%(eco?16:capacity)];
            const lateral=side*(.26+force*(.65+rand()*1.3));
            const back=speed*(.12+rand()*.27);
            drop.x=x;drop.y=y;drop.z=z;drop.age=0;
            drop.vx=c*lateral-s*back;drop.vz=-s*lateral-c*back;
            drop.vy=.78+force*(.95+rand()*1.45);
            drop.life=2*drop.vy/9.81;
            drop.tone=rand();
        }
        awake=true;
    }
    function update(dt){
        if(!awake)return;
        let count=0;
        const eco=globalThis.walkEconomy?.();
        for(let i=0;i<capacity;i++){
            const d=pool[i];
            if(eco&&i>=16)d.age=Infinity;
            if(d.age>=d.life)continue;
            const t=d.age;
            positions.setXYZ(count,d.x+d.vx*t,d.y+d.vy*t-4.905*t*t,d.z+d.vz*t);
            colors.setXYZ(count,.24+.58*d.tone,.13+.67*d.tone,.057+.69*d.tone);
            count++;d.age+=dt;
        }
        awake=points.visible=count>0;
        geometry.setDrawRange(0,count);
        if(count)positions.needsUpdate=colors.needsUpdate=true;
    }
    return {emit,update};
}
