'use strict';
// Real 3D grass: short thin blades in dense tufts, only in a circle around the resident.
// The tufts sit on a fixed world grid (they never slide when you walk). The grid is
// cut into chunks; each chunk is worked out once and kept, so walking only copies
// ready numbers into the GPU buffer instead of measuring the land again (that was
// the hitch every couple of metres). New chunks are made a few per frame, nearest
// first. Towards the edge of the circle the grass thins out and shrinks away in the
// shader, sways in the wind and bends away from the resident's feet.
function createGrassBlades(THREE,{scene,mobile,ground,allow,walker,budgetMs,light=false,pressed=null}){
    const R=light?5:mobile?6.5:10,step=mobile?.2:.16,blades=light?8:mobile?16:24,snap=2;
    // Both quality levels sample the same world grid. Eco skips a stable
    // subset before any terrain queries, retaining its old 24 cm density.
    const fraction=light?(step/.24)**2:1;
    const N=light?Math.round(5.76/step):24,chunk=N*step;                          // cells per chunk side, chunk size in metres
    const guard=snap*Math.SQRT1_2+.02;
    const thinFrom=R*.35,thinTo=R,thinFloor=.3;      // full density near the feet, 30% at the edge
    const keepAt=d=>{const t=Math.min(1,Math.max(0,(d-thinFrom)/(thinTo-thinFrom)));return 1-(1-thinFloor)*t*t*(3-2*t);};
    const budget=budgetMs===undefined?(mobile?1.5:2.5):budgetMs;
    // ---- one tuft: many short blades, each a single thin pointed triangle ----
    // One triangle per blade lets us grow three times more blades for the same cost.
    const pos=[],uv=[],idx=[],roots=[];
    let seed=7;const rnd=()=>(seed=seed*16807%2147483647)/2147483647;
    for(let b=0;b<blades;b++){
        const a=rnd()*Math.PI*2,r=Math.sqrt(rnd())*.085,ox=Math.cos(a)*r,oz=Math.sin(a)*r;
        const h=.10+rnd()*.15,w=.008+rnd()*.006,face=rnd()*Math.PI,lean=.02+rnd()*.07,tone=rnd();
        const fx=Math.cos(face),fz=Math.sin(face),lx=Math.cos(a),lz=Math.sin(a);
        const base=pos.length/3;
        for(let i=0;i<3;i++)roots.push(ox,oz);
        pos.push(ox-fx*w,0,oz-fz*w,ox+fx*w,0,oz+fz*w,ox+lx*lean,h,oz+lz*lean);
        uv.push(tone,0,tone,0,tone,1);
        idx.push(base,base+1,base+2);
    }
    const tuft=new THREE.BufferGeometry();
    tuft.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
    tuft.setAttribute('normal',new THREE.Float32BufferAttribute(new Array(pos.length/3).fill([0,1,0]).flat(),3));
    tuft.setAttribute('grassRoot',new THREE.Float32BufferAttribute(roots,2));
    tuft.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
    tuft.setIndex(idx);
    const material=new THREE.MeshLambertMaterial({color:0xffffff,side:THREE.DoubleSide});
    const centre={value:new THREE.Vector3()},thin={value:new THREE.Vector3(thinFrom,thinTo,thinFloor)};
    material.customProgramCacheKey=()=>'grass-blades-4';
    material.onBeforeCompile=shader=>{
        fieldWind.shaderAir(shader);
        Object.assign(shader.uniforms,{walker,grassCentre:centre,grassThin:thin});
        shader.vertexShader='uniform vec3 walker,grassCentre,grassThin;attribute vec2 grassReach,grassRoot;varying vec2 bladeUv;\n'+shader.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
            bladeUv=uv;
            vec2 root=instanceMatrix[3].xz;
            float far=length(root-grassCentre.xz);
            float fade=1.-smoothstep(grassReach.x*.78,grassReach.x,far);
            // Thin out smoothly with distance: tufts with a high rank shrink away first.
            float keep=1.-(1.-grassThin.z)*smoothstep(grassThin.x,grassThin.y,far);
            fade*=1.-smoothstep(keep-.12,keep,grassReach.y);
            // Only the tip moves. Skip gust noise for both anchored vertices
            // and for tufts which have already faded to a point.
            if(uv.y>0. && fade>0.){
                vec2 away=root-walker.xz;
                float d=length(away);
                float push=(1.-smoothstep(.08,.5,d))*step(abs(walker.y-instanceMatrix[3].y),1.2);
                // Work in world space first. Two randomly rotated tufts bend in the same gust.
                // Radius changes with the quality preset. Rank is stable for this root.
                float lag=grassReach.y-.5;
                vec2 wind=airAt(root+vec2(lag,(uv.x-.5)*.65))*mix(.82,1.12,uv.x);
                vec2 offset=wind*.05*uv.y*uv.y+away/max(d,.05)*push*.08*uv.y;
                transformed.x+=dot(offset,normalize(instanceMatrix[0].xz));
                transformed.z+=dot(offset,normalize(instanceMatrix[2].xz));
                transformed.y-=(.04*push+.01*dot(wind,wind))*uv.y*uv.y;
            }
            transformed.xz=mix(grassRoot,transformed.xz,fade);
            transformed.y*=fade;`);
        shader.fragmentShader='varying vec2 bladeUv;\n'+shader.fragmentShader
            // Back faces transmit sunlight. Flipping the upward normal made half the blades black.
            .replace('#include <normal_fragment_begin>',`#include <normal_fragment_begin>
                normal*=faceDirection;`)
            .replace('#include <map_fragment>',`#include <map_fragment>
                vec3 bladeBase=vec3(.128,.207,.052),bladeTip=mix(vec3(.194,.325,.079),vec3(.32,.40,.105),bladeUv.x*bladeUv.x*bladeUv.x*bladeUv.x*.7);
                diffuseColor.rgb*=mix(bladeBase,bladeTip,smoothstep(.04,.96,bladeUv.y));`);
    };
    const cells=Math.ceil((R+guard)/step),capacity=Math.ceil(Math.PI*(cells+1)*(cells+1));
    const reaches=new THREE.InstancedBufferAttribute(new Float32Array(capacity*2),2);
    reaches.setUsage(THREE.DynamicDrawUsage);
    tuft.setAttribute('grassReach',reaches);
    const mesh=new THREE.InstancedMesh(tuft,material,capacity);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.instanceColor=new THREE.InstancedBufferAttribute(new Float32Array(capacity*3),3);
    mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
    mesh.frustumCulled=false;mesh.receiveShadow=true;mesh.count=0;scene.add(mesh);
    const hash=(i,j,n)=>{let v=Math.imul(i,73856093)^Math.imul(j,19349663)^Math.imul(n,83492791);v=Math.imul(v^v>>>13,1274126177);return ((v^v>>>16)>>>0)/4294967296;};
    // allow() is asked once per square metre and remembered.
    const allowCache=new Map();
    function sample(fx,fz){
        const k=(fx+32768)*65536+(fz+32768);
        let d=allowCache.get(k);
        if(d===undefined){
            if(allowCache.size>60000)allowCache.clear();
            d=allow(fx,fz);allowCache.set(k,d);
        }
        return d;
    }
    function density(x,z){
        // Earth cells are centred on integer coordinates, including negatives.
        const i=Math.round(x),j=Math.round(z),centre=sample(i,j);
        if(!centre)return 0; // keep construction cells and paths clear
        // Feather the inside edge of each patch, preserving the sampling budget.
        const u=x-i,v=z-j;
        const dx=sample(i+Math.sign(u),j),dz=sample(i,j+Math.sign(v));
        return centre-Math.max(0,centre-dx)*Math.abs(u)-Math.max(0,centre-dz)*Math.abs(v);
    }
    // ---- chunks: per tuft 16 matrix numbers, 3 colour, reach, rank ----
    const STRIDE=21,chunks=new Map();
    const place=new THREE.Object3D(),tint=new THREE.Color();
    function build(ci,cj){
        const out=[];
        for(let j=cj*N;j<cj*N+N;j++)for(let i=ci*N;i<ci*N+N;i++){
            if(light&&hash(i,j,10)>=fraction)continue;
            const x=(i+hash(i,j,1))*step,z=(j+hash(i,j,2))*step;
            if(hash(i,j,3)>=density(x,z))continue;
            const s=.8+hash(i,j,4)*.4;
            place.position.set(x,ground(x,z)-.015,z);place.rotation.set(0,hash(i,j,5)*6.283,0);
            place.scale.set(s,s*(.75+hash(i,j,6)*.6),s);place.updateMatrix();
            // Patches of fresher and drier grass, a few metres across.
            const patch=.5+.5*Math.sin(x*.21+Math.sin(z*.13)*2.)*Math.sin(z*.17-x*.05);
            tint.setRGB(.92+.2*patch,1.02+.08*(1-patch),.9+.1*patch).multiplyScalar(.9+hash(i,j,7)*.2);
            out.push(...place.matrix.elements,tint.r,tint.g,tint.b,R*(.72+.28*hash(i,j,8)),hash(i,j,9));
        }
        return {data:new Float32Array(out),stale:false};
    }
    const ck=(ci,cj)=>ci*100003+cj;
    let settled=false,lastKey='',sx=0,sz=0,dirty=false,waited=0;
    function wanted(){
        // chunks touching the circle, nearest first
        const list=[],reach=R+guard,c0=Math.floor((sx-reach)/chunk),c1=Math.floor((sx+reach)/chunk),r0=Math.floor((sz-reach)/chunk),r1=Math.floor((sz+reach)/chunk);
        for(let cj=r0;cj<=r1;cj++)for(let ci=c0;ci<=c1;ci++){
            const nx=Math.max(ci*chunk,Math.min(sx,(ci+1)*chunk)),nz=Math.max(cj*chunk,Math.min(sz,(cj+1)*chunk));
            const d=Math.hypot(nx-sx,nz-sz);
            if(d<=reach)list.push({ci,cj,d});
        }
        return list.sort((a,b)=>a.d-b.d);
    }
    let need=[],driving=false;
    function assemble(){
        const m=mesh.instanceMatrix.array,c=mesh.instanceColor.array,r=reaches.array,reach2=(R+guard)**2,near2=(thinFrom+guard)**2;
        let n=0;
        for(const {ci,cj} of need){
            const ch=chunks.get(ck(ci,cj));if(!ch)continue;
            const a=ch.data;
            for(let o=0;o<a.length&&n<capacity;o+=STRIDE){
                const dx=a[o+12]-sx,dz=a[o+14]-sz,d2=dx*dx+dz*dz;
                if(d2>reach2)continue;
                // The centre visits a square, not the whole circumscribed disk.
                // Keep a small margin for float rounding at the snap boundary.
                const ax=Math.max(0,Math.abs(dx)-snap*.5-.02),az=Math.max(0,Math.abs(dz)-snap*.5-.02);
                const closest2=ax*ax+az*az;
                if(closest2>a[o+19]*a[o+19])continue;
                // Rank culling: hidden in the shader everywhere this layout can be seen from.
                const rank=a[o+20];
                if(rank>thinFloor&&d2>near2&&rank>keepAt(Math.sqrt(closest2)))continue;
                if(light&&driving&&rank>.62)continue;
                if(pressed?.(a[o+12],a[o+14]))continue;
                const at=n*16;for(let k=0;k<16;k++)m[at+k]=a[o+k];
                c[n*3]=a[o+16];c[n*3+1]=a[o+17];c[n*3+2]=a[o+18];
                r[n*2]=a[o+19];r[n*2+1]=a[o+20];n++;
            }
        }
        mesh.count=n;
        for(const attr of [reaches,mesh.instanceMatrix,mesh.instanceColor]){
            // The next layout replaces the whole live prefix, including any
            // pending changes from before the previous render.
            attr.clearUpdateRanges();
            if(n){attr.addUpdateRange(0,n*attr.itemSize);attr.needsUpdate=true;}
        }
    }
    function layout(px,pz,inVehicle=false){
        if(light&&inVehicle!==driving){driving=inVehicle;dirty=true;settled=false;}
        centre.value.set(px,0,pz);
        const nx=Math.round(px/snap)*snap,nz=Math.round(pz/snap)*snap,key=nx+','+nz;
        if(settled&&key===lastKey)return;
        if(key!==lastKey){
            lastKey=key;sx=nx;sz=nz;need=wanted();dirty=true;
            // Forget chunks far behind.
            if(chunks.size>need.length*2.5){const keepR=R+guard+chunk*2;
                for(const [k,v] of chunks){const ci=Math.round(k/100003),cj=k-ci*100003,cx=(ci+.5)*chunk,cz=(cj+.5)*chunk;if(Math.hypot(cx-sx,cz-sz)>keepR)chunks.delete(k);}}
        }
        // Make missing (or outdated) chunks: the ones at the feet at once, the rest within the time budget.
        // Far chunks are copied in together once they are all ready (a copy costs a few ms).
        const t0=performance.now();let pending=false,urgent=false;
        for(const w of need){
            const k=ck(w.ci,w.cj),ch=chunks.get(k);
            if(ch&&!ch.stale)continue;
            if(w.d>chunk*.75&&performance.now()-t0>budget){pending=true;break;}
            chunks.set(k,build(w.ci,w.cj));dirty=true;
            if(w.d<R*.5)urgent=true;
        }
        settled=!pending;
        if(dirty&&(urgent||!pending||++waited>20)){dirty=false;waited=0;assemble();}
    }
    // Flatten only tufts the wheels just reached. Never rebuild a chunk
    // for each new tread, and leave the grass between the tyres intact.
    let lastX=Infinity,lastZ=Infinity;
    function flatten(x,z){
        if(!pressed||(x-lastX)**2+(z-lastZ)**2<.09)return;
        lastX=x;lastZ=z;
        const matrix=mesh.instanceMatrix,m=matrix.array;
        let dirty=false;
        for(let i=0;i<mesh.count;i++){
            const k=i*16,u=m[k+12],v=m[k+14];
            if(m[k+5]<.01||Math.abs(x-u)>5||Math.abs(z-v)>5||!pressed(u,v))continue;
            m[k+13]-=.28; m[k+5]=.001;dirty=true;
        }
        if(dirty)matrix.needsUpdate=true;
    }
    return {update:layout,mesh,flatten,forget(){
        // The land changed (planted, built, dug): re-measure, but keep showing the old grass meanwhile.
        settled=false;allowCache.clear();for(const ch of chunks.values())ch.stale=true;
    },keepAt};
}
