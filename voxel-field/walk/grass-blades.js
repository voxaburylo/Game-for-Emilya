'use strict';
// Real 3D grass: short thin blades in dense tufts, only in a circle around the resident.
// The tufts sit on a fixed world grid (they never slide when you walk). The grid is
// cut into chunks; each chunk is worked out once and kept, so walking only copies
// ready numbers into the GPU buffer instead of measuring the land again (that was
// the hitch every couple of metres). New chunks are made a few per frame, nearest
// first. Towards the edge of the circle the grass thins out and shrinks away in the
// shader, sways in the wind and bends away from the resident's feet.
function createGrassBlades(THREE,{scene,mobile,ground,allow,walker,budgetMs,pressed=null,wear=null}){
    const R=mobile?6.5:10,step=mobile?.2:.16,blades=mobile?16:24,snap=2;
    const N=24,chunk=N*step;                          // cells per chunk side, chunk size in metres
    const guard=snap*Math.SQRT1_2+.02;
    const thinFrom=R*.35,thinTo=R,thinFloor=.3;      // full density near the feet, 30% at the edge
    const keepAt=d=>{const t=Math.min(1,Math.max(0,(d-thinFrom)/(thinTo-thinFrom)));return 1-(1-thinFloor)*t*t*(3-2*t);};
    const budget=budgetMs===undefined?(mobile?1.5:2.5):budgetMs;
    // Сохраняем прежнее число треугольников. У высоких листьев есть
    // гибкая середина, а между ними растут короткие прямые травинки.
    const pos=[],uv=[],idx=[];
    let seed=7;const rnd=()=>(seed=seed*16807%2147483647)/2147483647;
    const curved=mobile?3:5;
    for(let b=0;b<blades-2*curved;b++){
        const tall=b<curved,a=b*2.39996+rnd()*.55,lx=Math.cos(a),lz=Math.sin(a);
        const r=Math.sqrt(rnd())*.066,ox=lx*r,oz=lz*r;
        const h=tall?.19+rnd()*.115:.075+rnd()*.11,w=tall?.011+rnd()*.005:.007+rnd()*.006;
        const face=a+1+rnd(),lean=.04+rnd()*(tall?.105:.072),tone=rnd();
        const base=pos.length/3;
        function pair(t,spread,lift,width){
            const dx=Math.cos(face+t*.56)*width,dz=Math.sin(face+t*.56)*width;
            const x=ox+lx*spread,z=oz+lz*spread;
            pos.push(x-dx,lift,z-dz,x+dx,lift,z+dz);uv.push(tone,t,tone,t);
        }
        pair(0,0,-.018,w);
        if(tall){
            pair(.55,.27*lean,h*.61,w*.7);
            idx.push(base,base+1,base+2,base+2,base+1,base+3);
        }
        const tip=pos.length/3;
        pos.push(ox+lx*lean,h,oz+lz*lean);uv.push(tone,1);
        idx.push(tip-2,tip-1,tip);
    }
    const tuft=new THREE.BufferGeometry();
    tuft.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
    tuft.setAttribute('normal',new THREE.Float32BufferAttribute(new Array(pos.length/3).fill([0,1,0]).flat(),3));
    tuft.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
    tuft.setIndex(idx);
    const material=new THREE.MeshLambertMaterial({color:0xffffff,side:THREE.DoubleSide});
    const centre={value:new THREE.Vector3()},thin={value:new THREE.Vector3(thinFrom,thinTo,thinFloor)};
    material.customProgramCacheKey=()=>'meadow27';
    material.onBeforeCompile=shader=>compileMeadow(shader,false);
    function compileMeadow(shader,bloom){
        fieldWind.shaderAir(shader);
        Object.assign(shader.uniforms,{walker,grassCentre:centre,grassThin:thin});
        shader.vertexShader='uniform vec3 walker,grassCentre,grassThin;attribute vec2 grassReach;varying vec2 bladeUv;\n'+shader.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
            bladeUv=uv;
            vec2 root=instanceMatrix[3].xz;
            float far=length(root-grassCentre.xz);
            float fade=1.-smoothstep(grassReach.x*.78,grassReach.x,far);
            // Thin out smoothly with distance: tufts with a high rank shrink away first.
            float keep=1.-(1.-grassThin.z)*smoothstep(grassThin.x,grassThin.y,far);
            fade*=1.-smoothstep(keep-.12,keep,grassReach.y);
            vec2 away=root-walker.xz;
            float d=length(away);
            float push=(1.-smoothstep(.08,.5,d))*step(abs(walker.y-instanceMatrix[3].y),1.2);
            // Work in world space first. Two randomly rotated tufts bend in the same gust.
            vec2 wind=airAt(root);
            vec2 offset=wind*.066*uv.y*uv.y+away/max(d,.05)*push*.105*uv.y;
            transformed.x+=dot(offset,normalize(instanceMatrix[0].xz));
            transformed.z+=dot(offset,normalize(instanceMatrix[2].xz));
            transformed.y-=(.067*push+.015*dot(wind,wind))*uv.y*uv.y;
            transformed*=fade;`);
        shader.fragmentShader='varying vec2 bladeUv;\n'+shader.fragmentShader
            // Back faces transmit sunlight. Flipping the upward normal made half the blades black.
            .replace('#include <normal_fragment_begin>',`#include <normal_fragment_begin>
                normal*=faceDirection;`)
            .replace('#include <color_fragment>',`#include <color_fragment>
                ${bloom?`
                if(bladeUv.x<.5)diffuseColor.rgb=vec3(.075,.215,.038);
                else if(bladeUv.x<1.5)diffuseColor.rgb=vec3(.96,.37,.026);`:`
                vec3 bladeBase=vec3(.064,.123,.036);
                vec3 bladeTip=mix(vec3(.154,.312,.077),vec3(.365,.426,.128),bladeUv.x*bladeUv.x);
                diffuseColor.rgb*=mix(bladeBase,bladeTip,smoothstep(.02,.89,bladeUv.y));`}`);
    }
    const cells=Math.ceil((R+guard)/step),capacity=Math.ceil(Math.PI*(cells+1)*(cells+1));
    const reaches=new THREE.InstancedBufferAttribute(new Float32Array(capacity*2),2);
    reaches.setUsage(THREE.DynamicDrawUsage);
    tuft.setAttribute('grassReach',reaches);
    const mesh=new THREE.InstancedMesh(tuft,material,capacity);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.instanceColor=new THREE.InstancedBufferAttribute(new Float32Array(capacity*3),3);
    mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
    const streams=[mesh.instanceMatrix,mesh.instanceColor,reaches];
    mesh.frustumCulled=false;mesh.receiveShadow=true;mesh.count=0;mesh.visible=false;scene.add(mesh);
    // Цветки используют ветер, примятие и дальность той же травинки.
    // Цвет задаётся отдельно для лепестков, сердцевины и стебля.
    const flowers=meadowFlowers(THREE,mobile,compileMeadow);
    scene.add(flowers);
    const hash=(i,j,n)=>{let v=Math.imul(i,73856093)^Math.imul(j,19349663)^Math.imul(n,83492791);v=Math.imul(v^v>>>13,1274126177);return ((v^v>>>16)>>>0)/4294967296;};
    // allow() is asked once per square metre and remembered.
    const allowCache=new Map();
    function density(x,z){
        const fx=Math.floor(x),fz=Math.floor(z),k=(fx+32768)*65536+(fz+32768);
        let d=allowCache.get(k);
        if(d===undefined){
            if(allowCache.size>60000)allowCache.clear();
            d=allow(fx+.5,fz+.5);allowCache.set(k,d);
        }
        return d;
    }
    // ---- chunks: per tuft 16 matrix numbers, 3 colour, reach, rank ----
    const STRIDE=21,chunks=new Map();
    const place=new THREE.Object3D(),tint=new THREE.Color();
    const ivory=[1,.94,.78],gold=[1,.55,.048],lilac=[.54,.39,.94];
    function build(ci,cj){
        const out=[];
        for(let j=cj*N;j<cj*N+N;j++)for(let i=ci*N;i<ci*N+N;i++){
            const x=(i+hash(i,j,1))*step,z=(j+hash(i,j,2))*step;
            const cover=density(x,z);
            if(hash(i,j,3)>=cover)continue;
            // Compute once per tuft, not per vertex on every frame. Sparse
            // patches at the sand and trail edges have shorter, narrower blades.
            const edge=Math.min(1,cover*1.6);
            const lush=.5+.25*Math.sin(x*1.4+z*.87)+.25*Math.sin(z*2.19-x*.76);
            const width=.82+.30*edge,height=(.69+.46*lush)*(.42+.58*edge);
            const damage=wear?wear(x,z):0;
            if(damage>=1)continue;
            const s=.8+hash(i,j,4)*.4;
            place.position.set(x,ground(x,z)-.015,z);place.rotation.set(0,hash(i,j,5)*6.283,0);
            place.scale.set(s*width,s*height*(.75+hash(i,j,6)*.6),s*width);place.updateMatrix();
            // Patches of fresher and drier grass, a few metres across.
            const patch=.5+.5*Math.sin(x*.21+Math.sin(z*.13)*2.)*Math.sin(z*.17-x*.05);
            tint.setRGB(.92+.2*patch,1.02+.08*(1-patch),.9+.1*patch).multiplyScalar(.9+hash(i,j,7)*.2);
            // Shear the blades about their roots. The compressed edge retains
            // short, dark stalks; flowers do not stand upright in the tread.
            if(damage>.025){
                const m=place.matrix.elements,flatten=1-(1-damage)**3;
                m[4]=flatten*.43;m[6]=flatten*.52;
                m[5]*=1-.94*flatten;
                tint.multiplyScalar(1-.36*flatten);
            }
            out.push(...place.matrix.elements,tint.r,tint.g,tint.b,R*(.72+.28*hash(i,j,8)),hash(i,j,9));
        }
        return {data:new Float32Array(out),stale:false};
    }
    const ck=(ci,cj)=>ci*100003+cj;
    let lastKey='',sx=0,sz=0,dirty=false,waited=0;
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
    let need=[];
    function assemble(){
        const m=mesh.instanceMatrix.array,c=mesh.instanceColor.array,r=reaches.array,reach2=(R+guard)**2,near2=(thinFrom+guard)**2;
        let n=0,buds=0;
        const stems=flowers.instanceMatrix.array,petals=flowers.instanceColor.array;
        const limits=flowers.geometry.attributes.grassReach;
        for(const {ci,cj} of need){
            const ch=chunks.get(ck(ci,cj));if(!ch)continue;
            const a=ch.data;
            for(let o=0;o<a.length&&n<capacity;o+=STRIDE){
                const dx=a[o+12]-sx,dz=a[o+14]-sz,d2=dx*dx+dz*dz;
                const reach=a[o+19]+guard;
                if(d2>reach*reach||d2>reach2)continue;
                // Rank culling: hidden in the shader everywhere this layout can be seen from.
                const rank=a[o+20];
                if(rank>thinFloor&&d2>near2&&rank>keepAt(Math.sqrt(d2)-guard))continue;
                if(pressed?.(a[o+12],a[o+14]))continue;
                const at=n*16;for(let k=0;k<16;k++)m[at+k]=a[o+k];
                c[n*3]=a[o+16];c[n*3+1]=a[o+17];c[n*3+2]=a[o+18];
                r[n*2]=a[o+19];r[n*2+1]=rank;n++;
                if(rank>.21||a[o+4]||buds>=flowers.instanceMatrix.count)continue;
                const x=a[o+12],z=a[o+14];
                const clump=Math.sin(x*1.3+z*.94)+Math.sin(z*1.79-x*.7);
                if(clump<.65+rank*4.4)continue;
                for(let k=0;k<16;k++)stems[buds*16+k]=a[o+k];
                limits.setXY(buds,a[o+19],rank);
                const hue=hash(Math.floor(x*1.3),Math.floor(z*1.3),74);
                petals.set(hue<.5?ivory:hue<.83?gold:lilac,buds*3);
                buds++;
            }
        }
        mesh.count=n;mesh.visible=n>0;
        flowers.count=buds;flowers.visible=buds>0;
        upload([flowers.instanceMatrix,flowers.instanceColor,limits],buds);
        upload(streams,n);
    }
    function upload(attributes,n){
        // Each layout replaces the active prefix, even if several run before
        // the next render. Three.js counts components, not instances or bytes.
        for(const attr of attributes){
            attr.clearUpdateRanges();
            if(!n)continue;
            attr.addUpdateRange(0,n*attr.itemSize);
            attr.needsUpdate=true;
        }
    }
    function layout(px,pz){
        centre.value.set(px,0,pz);
        const nx=Math.round(px/snap)*snap,nz=Math.round(pz/snap)*snap,key=nx+','+nz;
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
        if(dirty&&(urgent||!pending||++waited>20)){dirty=false;waited=0;assemble();}
    }
    return {update:layout,mesh,flowers,forget(bounds){
        // The land changed (planted, built, dug): re-measure, but keep showing the old grass meanwhile.
        allowCache.clear();
        for(const [k,ch] of chunks){
            if(bounds){
                const i=Math.round(k/100003),x=i*chunk,z=(k-i*100003)*chunk;
                if(x>bounds.x1||x+chunk<bounds.x0||z>bounds.z1||z+chunk<bounds.z0)continue;
            }
            ch.stale=true;
        }
    },keepAt};
}

// Низкие дикие цветы — часть покрова, отдельно от собираемых растений.
// Один общий меш, без картинок и прозрачности.
function meadowFlowers(THREE,mobile,compileMeadow){
    const size=mobile?160:430,pos=[],uv=[],indices=[];
    function point(x,y,z,part,t=1){pos.push(x,y,z);uv.push(part,t);return pos.length/3-1;}
    const h=.37;
    point(-.004,0,0,0,0);point(.004,0,0,0,0);point(.007,h,0,0);
    point(-.004,h,0,0);indices.push(0,1,2,2,3,0);
    const radial=(a,r,y,part)=>point(Math.cos(a)*r,y+Math.cos(a)*r*.32,Math.sin(a)*r,part);
    const centre=point(0,h+.012,0,1);
    for(let i=0;i<7;i++){
        const a=i*Math.PI*2/7;
        const inner=radial(a,.006,h,2),left=radial(a-.35,.036,h+.007,2);
        const tip=radial(a,.043,h+.01,2),right=radial(a+.35,.036,h+.007,2);
        indices.push(inner,left,tip,inner,tip,right);
        indices.push(centre,radial(a,.014,h+.003,1),radial(a+Math.PI*2/7,.014,h+.003,1));
    }
    const g=new THREE.BufferGeometry();
    g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
    g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
    g.setAttribute('normal',new THREE.Float32BufferAttribute(new Array(pos.length/3).fill([0,1,0]).flat(),3));
    g.setIndex(indices);
    g.setAttribute('grassReach',new THREE.InstancedBufferAttribute(new Float32Array(size*2),2));
    const mat=new THREE.MeshLambertMaterial({side:THREE.DoubleSide});
    mat.customProgramCacheKey=()=>'meadow-flowers27';
    mat.onBeforeCompile=shader=>compileMeadow(shader,true);
    const mesh=new THREE.InstancedMesh(g,mat,size);
    mesh.instanceColor=new THREE.InstancedBufferAttribute(new Float32Array(size*3),3);
    for(const attr of [mesh.instanceMatrix,mesh.instanceColor,g.attributes.grassReach])attr.setUsage(THREE.DynamicDrawUsage);
    mesh.frustumCulled=false;mesh.count=0;mesh.visible=false;mesh.receiveShadow=true;
    mesh.userData.skipSunCast=true;
    return mesh;
}
