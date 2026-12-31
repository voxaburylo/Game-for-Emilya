'use strict';
// Real 3D grass: short thin blades in dense tufts, only in a circle around the resident.
// The tufts sit on a fixed world grid (they never slide when you walk). The grid is
// cut into chunks; each chunk is worked out once and kept, so walking only copies
// ready numbers into the GPU buffer instead of measuring the land again (that was
// the hitch every couple of metres). New chunks are made a few per frame, nearest
// first. Towards the edge of the circle the grass thins out and shrinks away in the
// shader, sways in the wind and bends away from the resident's feet.
// Beyond a few metres the same tufts are drawn by a second mesh with a third of the
// triangles: the spare blades have already shrunk away in the shader and the others
// have widened, so the change is not seen and the meadow reaches further for less.
function createGrassBlades(THREE,{scene,mobile,ground,allow,walker,budgetMs,pressed=null,wear=null,rootCover=null}){
    const R=mobile?8.5:13.5,nearR=mobile?2.6:4.4,step=mobile?.2:.16,blades=mobile?16:24,snap=2;
    const N=24,chunk=N*step;                          // cells per chunk side, chunk size in metres
    const guard=snap*Math.SQRT1_2+.02;
    const thinFrom=nearR*(mobile?.9:.75),thinTo=R,thinFloor=.17; // full density near the feet, 17% at the edge
    const keepAt=d=>{const t=Math.min(1,Math.max(0,(d-thinFrom)/(thinTo-thinFrom)));return 1-(1-thinFloor)*t*t*(3-2*t);};
    const budget=budgetMs===undefined?(mobile?1.5:2.5):budgetMs;
    // Сохраняем прежнее число треугольников. У высоких листьев есть
    // гибкая середина, а между ними растут короткие прямые травинки.
    // side: half-width vector of the blade at this vertex, which edge it is on,
    // and whether the blade is a spare one that only grows close to the resident.
    const pos=[],uv=[],idx=[],farIdx=[],nrm=[],side=[];
    let seed=7;const rnd=()=>(seed=seed*16807%2147483647)/2147483647;
    const curved=mobile?3:5,farBlades=curved+(mobile?3:4);
    for(let b=0;b<blades-2*curved;b++){
        const tall=b<curved,a=b*2.39996+rnd()*.55,lx=Math.cos(a),lz=Math.sin(a);
        const r=Math.sqrt(rnd())*.091,ox=lx*r,oz=lz*r;
        const h=tall?.19+rnd()*.115:.075+rnd()*.11,w=tall?.0115+rnd()*.005:.0085+rnd()*.005,spare=b<farBlades?0:1;
        const face=a+1+rnd(),lean=.051+rnd()*(tall?.156:.089),tone=rnd();
        const base=pos.length/3;
        function pair(t,spread,lift,width){
            const dx=Math.cos(face+t*.56)*width,dz=Math.sin(face+t*.56)*width;
            const x=ox+lx*spread,z=oz+lz*spread;
            pos.push(x-dx,lift,z-dz,x+dx,lift,z+dz);uv.push(tone,t,tone,t);
            side.push(-dx,-dz,-1,spare,dx,dz,1,spare);
            // A rounded blade: the edges face slightly sideways (as in SimonDev's
            // Quick_Grass, MIT). The upward part keeps it matching the ground light.
            const ux=dx/width,uz=dz/width,fx=-uz*.5,fz=ux*.5;
            nrm.push(fx-ux*.32,1,fz-uz*.32,fx+ux*.32,1,fz+uz*.32);
        }
        pair(0,0,-.018,w);
        if(tall){
            pair(.55,.24*lean,h*.69,w*.78);
            idx.push(base,base+1,base+2,base+2,base+1,base+3);
        }
        const tip=pos.length/3;
        pos.push(ox+lx*lean,h,oz+lz*lean);uv.push(tone,1);side.push(0,0,0,spare);
        nrm.push(-Math.sin(face+.56)*.5,1,Math.cos(face+.56)*.5);
        idx.push(tip-2,tip-1,tip);
        if(!spare)farIdx.push(base,base+1,tip);
    }
    const tuft=new THREE.BufferGeometry();
    tuft.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
    tuft.setAttribute('normal',new THREE.Float32BufferAttribute(nrm,3));
    tuft.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
    tuft.setAttribute('bladeSide',new THREE.Float32BufferAttribute(side,4));
    tuft.setIndex(idx);
    const farTuft=new THREE.BufferGeometry();
    for(const name of ['position','normal','uv','bladeSide'])farTuft.setAttribute(name,tuft.getAttribute(name));
    farTuft.setIndex(farIdx);
    const material=new THREE.MeshLambertMaterial({color:0xffffff,side:THREE.DoubleSide});
    const centre={value:new THREE.Vector3()},thin={value:new THREE.Vector3(thinFrom,thinTo,thinFloor)};
    const farGrass={value:new THREE.Vector2(nearR,R)};
    material.customProgramCacheKey=()=>'meadow32';
    material.onBeforeCompile=shader=>compileMeadow(shader,false);
    // Mean colour of the painted ground (meadowMean in walk.js).
    const autumnGround=globalThis.WorldWeather?.autumn?'.21,.22,.07':'.157,.245,.066';
    function compileMeadow(shader,bloom){
        fieldWind.shaderAir(shader);
        globalThis.WorldWeather?.patchGrass(shader);   // трава мокнет от дождя и белеет от снега
        Object.assign(shader.uniforms,{walker,grassCentre:centre,grassThin:thin,farGrass});
        const shape=bloom?'attribute vec3 bloomShape,earPosition;\n'
            :'uniform vec2 farGrass;attribute vec4 bladeSide;varying vec3 bladeLow,bladeHigh;\n';
        shader.vertexShader=shape+`uniform vec3 walker,grassCentre,grassThin;attribute ${bloom?'vec2':'vec4'} grassReach;varying vec2 bladeUv;
            `+shader.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
            bladeUv=uv;
            ${bloom?'':`
            // Every blade of every tuft gets its own height and shade, so the
            // shared tuft shape never repeats. Patches of colour span metres.
            // One colour per blade: worked out here, not again for every pixel.
            vec2 bladeRoot=instanceMatrix[3].xz;
            vec2 meadowPatch=grassReach.zw;
            float bladeSeed=fract(sin(dot(bladeRoot,vec2(12.9898,78.233))+uv.x*91.7)*43758.5453);
            float bladeAge=fract(bladeSeed*13.7+uv.x*5.3);
            transformed.y*=.7+.6*bladeSeed;
            float reach=length(bladeRoot-grassCentre.xz);
            // Fine blades close to the eye, broader ones where a pixel is wider
            // than a blade and fewer of them have to cover the same ground.
            float spread=smoothstep(farGrass.x*.55,farGrass.x,reach);
            float broad=mix(.72,1.,smoothstep(1.5,6.,distance(cameraPosition,instanceMatrix[3].xyz)))
                *(1.+.45*spread+.55*smoothstep(farGrass.x,farGrass.y,reach));
            transformed.xz+=bladeSide.xy*(broad-1.);
            transformed*=1.-bladeSide.w*spread;
            bladeUv.x=bladeSide.z;
            // Olive and fresh greens in patches, some blades turning yellow,
            // a few dry straws. Each blade is a little lighter or darker.
            // Sparse phone grass stands on visible bright lawn: dark roots would look like dirt.
            bladeLow=vec3(${mobile?'.082,.150,.036':'.044,.080,.019'});
            bladeHigh=mix(vec3(${mobile?'.160,.300,.058':'.128,.232,.045'}),vec3(${mobile?'.225,.355,.076':'.198,.302,.064'}),meadowPatch.x);
            bladeHigh=mix(bladeHigh,vec3(.36,.36,.12),uv.x*uv.x*(.15+.6*meadowPatch.y));
            float straw=step(.94-.09*meadowPatch.y,bladeAge);
            bladeHigh=mix(bladeHigh,vec3(.47,.39,.21),straw);
            bladeLow=mix(bladeLow,vec3(.12,.09,.045),straw);
            ${globalThis.WorldWeather?.autumn?'bladeHigh=mix(bladeHigh,vec3(.56,.32,.08),.48);bladeLow*=vec3(1.6,.86,.74);':''}
            float bladeShade=.70+.60*bladeSeed;
            bladeLow*=bladeShade;bladeHigh*=bladeShade;
            // At the rim the last blades take the colour of the lawn under them.
            float melt=.75*smoothstep(farGrass.x,farGrass.y*.92,reach);
            bladeLow=mix(bladeLow,vec3(${autumnGround}),melt);bladeHigh=mix(bladeHigh,vec3(${autumnGround})*1.12,melt);`}
            ${bloom?`
            // x is the head radius multiplier, y the cup depth, z the height.
            // All head vertices lean with the stem, including the pollen disc.
            if(uv.x>.5){
                // A negative cup marks an ear of grass. Reuse the stem,
                // leaves and index buffer, changing only the head vertices.
                if(bloomShape.y<0.){
                    transformed=earPosition;
                    bladeUv.x=uv.x<1.5?2.26:uv.x;
                }else transformed.y+=bloomShape.y*max(0.,uv.x-2.);
                transformed.xz*=bloomShape.x;
            }
            transformed.y*=bloomShape.z;
            transformed.x+=uv.y*(bloomShape.z-1.)*.20;`:''}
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
            float bend=${bloom?'uv.y':'uv.y*uv.y'};
            vec2 offset=wind*.066*bend+away/max(d,.05)*push*.105*uv.y;
            transformed.x+=dot(offset,normalize(instanceMatrix[0].xz));
            transformed.z+=dot(offset,normalize(instanceMatrix[2].xz));
            transformed.y-=(.067*push+.015*dot(wind,wind))*bend;
            transformed*=fade;`);
        shader.fragmentShader=(bloom?'':'varying vec3 bladeLow,bladeHigh;\n')+'varying vec2 bladeUv;\n'+shader.fragmentShader
            // Wrapped light, sunlight shining through the blade when it is behind
            // it, and a faint sheen (after SimonDev's Quick_Grass, MIT licence).
            .replace('#include <lights_lambert_pars_fragment>',THREE.ShaderChunk.lights_lambert_pars_fragment.replace(
                'float dotNL = saturate( dot( geometryNormal, directLight.direction ) );',
                'float dotNL = saturate( ( dot( geometryNormal, directLight.direction ) + .15 ) / 1.15 );').replace(
                'reflectedLight.directDiffuse += irradiance * BRDF_Lambert( material.diffuseColor );\n}',
                `reflectedLight.directDiffuse += irradiance * BRDF_Lambert( material.diffuseColor );
                float bladeLit=smoothstep(.12,1.,bladeUv.y);
                float through=saturate((dot(geometryViewDir,-directLight.direction)+.35)/1.35);
                reflectedLight.directDiffuse+=directLight.color*through*through*${bloom?'.5':'.42'}*bladeLit*BRDF_Lambert(material.diffuseColor*${bloom?'vec3(.85,1.25,.45)':'vec3(1.05,1.18,.42)'});
                vec3 halfDir=normalize(directLight.direction+geometryViewDir);
                reflectedLight.directDiffuse+=directLight.color*${bloom?'material.diffuseColor*pow(saturate(dot(geometryNormal,halfDir)),12.)*.9':'(material.diffuseColor*.35+.012)*pow(saturate(dot(geometryNormal,halfDir)),12.)'}*bladeLit;
                }`))
            // Back faces transmit sunlight. Flipping the upward normal made half the blades black,
            // so only the sideways part of the normal turns with the face.
            .replace('#include <normal_fragment_begin>',`#include <normal_fragment_begin>
                normal*=faceDirection;
                vec3 skyUp=normalize((viewMatrix*vec4(0.,1.,0.,0.)).xyz);
                float upPart=dot(normal,skyUp);
                normal=normalize(skyUp*upPart+(normal-skyUp*upPart)*faceDirection);`)
            .replace('#include <color_fragment>',`#include <color_fragment>
                ${bloom?`
                if(bladeUv.x<.5)diffuseColor.rgb=mix(vec3(.027,.093,.021),vec3(.18,.35,.052),bladeUv.y);
                else if(bladeUv.x<1.5)diffuseColor.rgb=vec3(.96,.37,.026);
                else diffuseColor.rgb*=mix(.52,1.16,bladeUv.x-2.);`:`
                // Two halves folded along a pale midrib, dark at the crowded roots.
                float rib=1.+.13*bladeUv.x+.16*(1.-smoothstep(.0,.3,abs(bladeUv.x)))*(1.-bladeUv.y);
                diffuseColor.rgb*=mix(bladeLow,bladeHigh,pow(smoothstep(.0,.9,bladeUv.y),1.25))*rib;`}`);
    }
    // Room for every tuft of the full circle near the feet, and for the thinned ring around it.
    const nearCells=Math.ceil((nearR+2*guard)/step);
    let ring=0;for(let d=nearR;d<R+guard;d+=step)ring+=2*Math.PI*d/step*Math.min(1,keepAt(d-guard)*1.06);
    const layer=(geometry,capacity)=>{
        const reaches=new THREE.InstancedBufferAttribute(new Float32Array(capacity*4),4);
        reaches.setUsage(THREE.DynamicDrawUsage);
        geometry.setAttribute('grassReach',reaches);
        const mesh=new THREE.InstancedMesh(geometry,material,capacity);
        mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        mesh.instanceColor=new THREE.InstancedBufferAttribute(new Float32Array(capacity*3),3);
        mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
        mesh.frustumCulled=false;mesh.receiveShadow=true;mesh.count=0;mesh.visible=false;scene.add(mesh);
        return {mesh,capacity,reaches,n:0,streams:[mesh.instanceMatrix,mesh.instanceColor,reaches]};
    };
    const close=layer(tuft,Math.ceil(Math.PI*(nearCells+1)*(nearCells+1))),distant=layer(farTuft,Math.ceil(ring)+400);
    const mesh=close.mesh,far=distant.mesh;
    far.userData.skipSunCast=true;
    // Цветки используют ветер, примятие и дальность той же травинки.
    // Цвет задаётся отдельно для лепестков, сердцевины и стебля.
    const flowers=meadowFlowers(THREE,mobile,compileMeadow);
    scene.add(flowers);
    const hash=(i,j,n)=>{let v=Math.imul(i,73856093)^Math.imul(j,19349663)^Math.imul(n,83492791);v=Math.imul(v^v>>>13,1274126177);return ((v^v>>>16)>>>0)/4294967296;};
    // Smooth value noise: thick clumps and thin spots that never form stripes.
    function vnoise(x,z,n){
        const i=Math.floor(x),j=Math.floor(z),u=x-i,v=z-j,a=hash(i,j,n),b=hash(i+1,j,n),c=hash(i,j+1,n),d=hash(i+1,j+1,n);
        const su=u*u*(3-2*u),sv=v*v*(3-2*v);
        return a+(b-a)*su+(c-a)*sv+(a-b-c+d)*su*sv;
    }
    // allow() is asked once per square metre and remembered.
    const allowCache=new Map();
    function cellCover(fx,fz){
        const k=(fx+32768)*65536+(fz+32768);
        let d=allowCache.get(k);
        if(d===undefined){
            if(allowCache.size>60000)allowCache.clear();
            d=allow(fx+.5,fz+.5);allowCache.set(k,d);
        }
        return d;
    }
    // Taper only the denser side of a boundary. Never seed a forbidden
    // cell (a path, plot or building) from a neighbouring meadow.
    function density(x,z){
        const i=Math.floor(x),j=Math.floor(z),own=cellCover(i,j);
        if(!own)return 0;
        const dx=x-i-.5,dz=z-j-.5;
        const dropX=Math.max(0,own-cellCover(i+Math.sign(dx),j))*dx*dx;
        const dropZ=Math.max(0,own-cellCover(i,j+Math.sign(dz)))*dz*dz;
        return own-3.6*Math.max(dropX,dropZ);
    }
    // ---- chunks: per tuft 16 matrix numbers, 3 colour, reach, rank, 2 colour patches ----
    const STRIDE=23,chunks=new Map();
    const place=new THREE.Object3D(),tint=new THREE.Color();
    // Petal colour in linear space, radius, cup depth, stem height.
    const species=[
        [1,.95,.78, 1.12,.003,1.08],   // daisy
        [1,.50,.022, .90,.022,.94],    // buttercup
        [.22,.24,.98, .73,.042,1.25],  // blue bell
        [.98,.094,.039, 1.19,.035,1.16], // poppy
        [.62,.32,.91, .87,.028,1.02],
        [.74,.48,.137, 1.04,-1,1.18]  // ripening ear
    ];
    // Far chunks only get the tufts that can be seen from there (rank up to `to`);
    // the rest join when the resident comes closer.
    function build(ci,cj,from,to){
        const out=[];
        for(let j=cj*N;j<cj*N+N;j++)for(let i=ci*N;i<ci*N+N;i++){
            const rank=hash(i,j,9);
            if(rank<=from||rank>to)continue;
            const x=(i+hash(i,j,1))*step,z=(j+hash(i,j,2))*step;
            let cover=density(x,z);
            const pick=hash(i,j,3);
            // Clumps: 60% to 125% of the usual density, in patches of 1–4 m.
            const clump=.62*vnoise(x*.9,z*.9,11)+.38*vnoise(x*.27,z*.27,12);
            const boost=.6+.65*clump;
            cover*=boost;
            if(pick>=cover)continue;
            // Resolve narrow painted paths only for surviving roots, once per chunk.
            if(rootCover){
                cover=Math.min(cover,rootCover(x,z));
                if(pick>=cover)continue;
            }
            // Compute once per tuft, not per vertex on every frame. Sparse
            // patches at the sand and trail edges have shorter, narrower blades.
            const edge=Math.min(1,cover/boost*1.6);
            const lush=Math.min(1,Math.max(0,clump*1.2-.1+.45*(vnoise(x*2.3,z*2.3,13)-.5)));
            const damage=wear?wear(x,z):0;
            if(damage>=1)continue;
            const y=ground(x,z);
            // Lower, strawier blades on high, dry patches. The slow changes
            // follow the meadow tint on the ground beyond the blade radius.
            const dry=meadowDryness(x,z,y);
            const width=.82+.30*edge,height=(.58+.72*lush)*(.35+.65*edge)*(1.13-.26*dry);
            const s=.8+hash(i,j,4)*.4;
            place.position.set(x,y-.015,z);place.rotation.set(0,hash(i,j,5)*6.283,0);
            place.scale.set(s*width,s*height*(.75+hash(i,j,6)*.6),s*width);place.updateMatrix();
            tint.setRGB(.80+.56*dry,.93+.13*dry,.86-.10*dry).multiplyScalar(.86+hash(i,j,7)*.26);
            // Shear the blades about their roots. The compressed edge retains
            // short, dark stalks; flowers do not stand upright in the tread.
            if(damage>.025){
                const m=place.matrix.elements,flatten=1-(1-damage)**3;
                m[4]=flatten*.43;m[6]=flatten*.52;
                m[5]*=1-.94*flatten;
                tint.multiplyScalar(1-.36*flatten);
            }
            out.push(...place.matrix.elements,tint.r,tint.g,tint.b,R*(.72+.28*hash(i,j,8)),rank,vnoise(x*.45,z*.45,14),vnoise(x*.11,z*.11,15));
        }
        return out;
    }
    function grow(ch,w,to){
        if(!ch||ch.stale)return {data:new Float32Array(build(w.ci,w.cj,-1,to)),rank:to,stale:false};
        const more=build(w.ci,w.cj,ch.rank,to),data=new Float32Array(ch.data.length+more.length);
        data.set(ch.data);data.set(more,ch.data.length);
        return {data,rank:to,stale:false};
    }
    const sparse=.45,rankFor=d=>keepAt(d-guard)>sparse?1:sparse;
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
        const reach2=(R+guard)**2,near2=(thinFrom+guard)**2,close2=(nearR+guard)**2;
        close.n=distant.n=0;
        let buds=0;
        const stems=flowers.instanceMatrix.array,petals=flowers.instanceColor.array;
        const {grassReach:limits,bloomShape}=flowers.geometry.attributes;
        for(const {ci,cj} of need){
            const ch=chunks.get(ck(ci,cj));if(!ch)continue;
            const a=ch.data;
            for(let o=0;o<a.length;o+=STRIDE){
                const dx=a[o+12]-sx,dz=a[o+14]-sz,d2=dx*dx+dz*dz;
                const reach=a[o+19]+guard;
                if(d2>reach*reach||d2>reach2)continue;
                // Rank culling: hidden in the shader everywhere this layout can be seen from.
                const rank=a[o+20];
                if(rank>thinFloor&&d2>near2&&rank>keepAt(Math.sqrt(d2)-guard))continue;
                if(pressed?.(a[o+12],a[o+14]))continue;
                const to=d2>close2?distant:close,n=to.n;
                if(n>=to.capacity)continue;
                const [m,c,r]=to.streams,at=n*16;
                for(let k=0;k<16;k++)m.array[at+k]=a[o+k];
                c.array[n*3]=a[o+16];c.array[n*3+1]=a[o+17];c.array[n*3+2]=a[o+18];
                for(let k=0;k<4;k++)r.array[n*4+k]=a[o+19+k];to.n++;
                if(globalThis.WorldWeather?.autumn||rank>.21||a[o+4]||buds>=flowers.instanceMatrix.count)continue;
                const x=a[o+12],z=a[o+14];
                // Break up the old regular bands with a third, slower wave.
                const drift=Math.sin(x*.53-z*.41);
                const clump=Math.sin(x*1.3+z*.94+drift)+Math.sin(z*1.79-x*.7+drift*.6);
                if(clump<.47+rank*4.1)continue;
                for(let k=0;k<16;k++)stems[buds*16+k]=a[o+k];
                limits.setXY(buds,a[o+19],rank);
                const dry=meadowDryness(x,z,a[o+13]);
                const patch=hash(Math.floor(x*.58+drift),Math.floor(z*.58-drift),74);
                const kind=dry>.54&&patch<.49?5:patch<.30?0:patch<.57?1:patch<.80?2:dry>.54?3:4;
                const [red,green,blue,radius,cup,lift]=species[kind];
                const size=.85+.30*hash(Math.floor(x*9),Math.floor(z*9),78);
                petals[buds*3]=red;petals[buds*3+1]=green;petals[buds*3+2]=blue;
                bloomShape.setXYZ(buds,radius*size*(cup<0?1:1.24),cup,lift*(1.47-.47*size));
                buds++;
            }
        }
        flowers.count=buds;flowers.visible=buds>0;
        upload([flowers.instanceMatrix,flowers.instanceColor,limits,bloomShape],buds);
        for(const l of [close,distant]){l.mesh.count=l.n;l.mesh.visible=l.n>0;upload(l.streams,l.n);}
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
        if(globalThis.WorldWeather?.winter)return;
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
            const to=rankFor(w.d);
            if(ch&&!ch.stale&&ch.rank>=to)continue;
            if(w.d>chunk*.75&&performance.now()-t0>budget){pending=true;break;}
            chunks.set(k,grow(ch,w,Math.max(to,ch?.rank||0)));dirty=true;
            if(w.d<nearR)urgent=true;
        }
        if(dirty&&(urgent||!pending||++waited>20)){dirty=false;waited=0;assemble();}
    }
    return {update:layout,mesh,far,flowers,forget(bounds){
        // The land changed (planted, built, dug): re-measure, but keep showing the old grass meanwhile.
        allowCache.clear();
        for(const [k,ch] of chunks){
            if(bounds){
                const i=Math.round(k/100003),x=i*chunk,z=(k-i*100003)*chunk;
                // A changed cell also affects the fringe in its direct neighbours.
                if(x>bounds.x1+1||x+chunk<bounds.x0-1||z>bounds.z1+1||z+chunk<bounds.z0-1)continue;
            }
            ch.stale=true;
        }
    },keepAt};
}

// Kept in step with the ground tint in walk.js, independent of the camera.
function meadowDryness(x,z,y){
    return Math.max(0,Math.min(1,(globalThis.WorldWeather?.autumn?.78:.43)+.31*Math.sin(x*.35+z*.19)+.23*Math.sin(z*.51-x*.13)+(y-9)*.014));
}

// Низкие дикие цветы — часть покрова, отдельно от собираемых растений.
// Один общий меш, без картинок и прозрачности.
function meadowFlowers(THREE,mobile,compileMeadow){
    const size=mobile?160:430,pos=[],uv=[],indices=[];
    function point(x,y,z,part,t=1){pos.push(x,y,z);uv.push(part,t);return pos.length/3-1;}
    const h=.37;
    // A triangular stem stays visible even when viewed edge-on.
    for(let i=0;i<3;i++){
        const a=i*Math.PI*2/3,x=.005*Math.cos(a),z=.005*Math.sin(a);
        point(x,0,z,0,0);point(x*.73,h,z*.73,0);
        const b=i*2,c=(b+2)%6;
        indices.push(b,c,b+1,b+1,c,c+1);
    }
    // Two slender leaves. Share the stem's wind weight at each junction.
    for(const side of [-1,1]){
        const t=side<0?.37:.56;
        const base=point(0,h*t,0,0,t);
        const left=point(side*.043,h*t+.044,-.014,0,t);
        const tip=point(side*.088,h*t+.054,.014,0,t);
        const right=point(side*.043,h*t+.039,.02,0,t);
        indices.push(base,left,tip,base,tip,right);
    }
    const radial=(a,r,y,part)=>point(Math.cos(a)*r,y+Math.cos(a)*r*.32,Math.sin(a)*r,part);
    const centre=point(0,h+.012,0,1);
    const ear=pos.slice();
    ear[3*centre+1]=h;
    for(let i=0;i<7;i++){
        const a=i*Math.PI*2/7;
        const inner=radial(a,.006,h,2),left=radial(a-.39,.036,h+.007,2.68);
        const tip=radial(a,.048,h+.01,3),right=radial(a+.39,.036,h+.007,2.68);
        indices.push(inner,left,tip,inner,tip,right);
        indices.push(centre,radial(a,.014,h+.003,1),radial(a+Math.PI*2/7,.014,h+.003,1));
        // Seven overlapping spikelets, tapering towards the tip. The pollen
        // disc triangles become the slender supporting axis between them.
        const y=h+.015*i,b=i*2.4,dx=Math.cos(b),dz=Math.sin(b),r=.023-.0018*i;
        ear.push(0,y,0,
            dx*r*.68-dz*.008,y+.017,dz*r*.68+dx*.008,
            dx*r,y+.049,dz*r,
            dx*r*.68+dz*.008,y+.017,dz*r*.68-dx*.008,
            dx*.003,h+.11,dz*.003,-dx*.003,h+.11,-dz*.003);
    }
    const g=new THREE.BufferGeometry();
    g.setAttribute('earPosition',new THREE.Float32BufferAttribute(ear,3));
    g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
    g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
    g.setAttribute('normal',new THREE.Float32BufferAttribute(new Array(pos.length/3).fill([0,1,0]).flat(),3));
    g.setIndex(indices);
    g.setAttribute('grassReach',new THREE.InstancedBufferAttribute(new Float32Array(size*2),2));
    g.setAttribute('bloomShape',new THREE.InstancedBufferAttribute(new Float32Array(size*3),3).setUsage(THREE.DynamicDrawUsage));
    const mat=new THREE.MeshLambertMaterial({side:THREE.DoubleSide});
    mat.customProgramCacheKey=()=>'meadow-flowers30';
    mat.onBeforeCompile=shader=>compileMeadow(shader,true);
    const mesh=new THREE.InstancedMesh(g,mat,size);
    mesh.instanceColor=new THREE.InstancedBufferAttribute(new Float32Array(size*3),3);
    for(const attr of [mesh.instanceMatrix,mesh.instanceColor,g.attributes.grassReach])attr.setUsage(THREE.DynamicDrawUsage);
    mesh.frustumCulled=false;mesh.count=0;mesh.visible=false;mesh.receiveShadow=true;
    mesh.userData.skipSunCast=true;
    return mesh;
}
