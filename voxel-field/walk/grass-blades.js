'use strict';
// Real 3D grass: thin curved blades in tufts, only in a circle around the resident.
// The tufts sit on a fixed world grid (they never slide when you walk), are
// re-laid when the resident has moved a couple of metres, shrink away towards
// the edge of the circle, sway in the wind and bend away from the resident's feet.
function createGrassBlades(THREE,{scene,mobile,ground,allow,walker}){
    const R=mobile?10:16,step=mobile?.36:.30,blades=mobile?6:8,snap=2;
    const guard=snap*Math.SQRT1_2+.02;
    // ---- one tuft: blades of three segments and a pointed tip ----
    const pos=[],uv=[],idx=[],roots=[];
    let seed=7;const rnd=()=>(seed=seed*16807%2147483647)/2147483647;
    for(let b=0;b<blades;b++){
        const a=rnd()*Math.PI*2,r=rnd()*.09,ox=Math.cos(a)*r,oz=Math.sin(a)*r;
        const h=.20+rnd()*.24,w=.013+rnd()*.009,face=rnd()*Math.PI,lean=.10+rnd()*.22,tone=rnd();
        const fx=Math.cos(face),fz=Math.sin(face),lx=Math.cos(a),lz=Math.sin(a);
        const base=pos.length/3,rows=[0,.38,.72];
        for(let i=0;i<7;i++)roots.push(ox,oz);
        for(const t of rows){
            const half=w*(1-t*.75),bend=lean*t*t;
            const cx=ox+lx*bend,cz=oz+lz*bend,y=h*t*(1-.12*t);
            pos.push(cx-fx*half,y,cz-fz*half,cx+fx*half,y,cz+fz*half);uv.push(tone,t,tone,t);
        }
        pos.push(ox+lx*lean,h*.88,oz+lz*lean);uv.push(tone,1);
        for(let s=0;s<2;s++){const k=base+s*2;idx.push(k,k+1,k+3,k,k+3,k+2);}
        idx.push(base+4,base+5,base+6);
    }
    const tuft=new THREE.BufferGeometry();
    tuft.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
    tuft.setAttribute('normal',new THREE.Float32BufferAttribute(new Array(pos.length/3).fill([0,1,0]).flat(),3));
    tuft.setAttribute('grassRoot',new THREE.Float32BufferAttribute(roots,2));
    tuft.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
    tuft.setIndex(idx);
    const material=new THREE.MeshLambertMaterial({color:0xffffff,side:THREE.DoubleSide});
    const centre={value:new THREE.Vector3()};
    material.customProgramCacheKey=()=>'grass-blades';
    material.onBeforeCompile=shader=>{
        fieldWind.shaderAir(shader);
        Object.assign(shader.uniforms,{walker,grassCentre:centre});
        shader.vertexShader='uniform vec3 walker,grassCentre;attribute float grassReach;attribute vec2 grassRoot;varying vec2 bladeUv;\n'+shader.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
            bladeUv=uv;
            vec2 root=instanceMatrix[3].xz;
            float fade=1.-smoothstep(grassReach*.65,grassReach,length(root-grassCentre.xz));
            vec2 away=root-walker.xz;
            float d=length(away);
            float push=(1.-smoothstep(.1,.75,d))*step(abs(walker.y-instanceMatrix[3].y),1.2);
            // Work in world space first. Two randomly rotated tufts bend in the same gust.
            // Vary the gust phase per tuft and blade without an extra noise lookup.
            float lag=fract(grassReach*2.31)-.5;
            vec2 wind=airAt(root+vec2(lag,(uv.x-.5)*.65))*mix(.82,1.12,uv.x);
            vec2 offset=wind*.125*uv.y*uv.y+away/max(d,.05)*push*.22*uv.y;
            transformed.x+=dot(offset,normalize(instanceMatrix[0].xz));
            transformed.z+=dot(offset,normalize(instanceMatrix[2].xz));
            transformed.y-=(.09*push+.024*dot(wind,wind))*uv.y*uv.y;
            // Shrink each blade around its own foot, never the centre of the whole tuft.
            transformed.xz=mix(grassRoot,transformed.xz,fade);
            transformed.y*=fade;`);
        shader.fragmentShader='varying vec2 bladeUv;\n'+shader.fragmentShader
            // Back faces transmit sunlight. Flipping the upward normal made half the blades black.
            .replace('#include <normal_fragment_begin>',`#include <normal_fragment_begin>
                normal*=faceDirection;`)
            .replace('#include <map_fragment>',`#include <map_fragment>
                vec3 bladeBase=vec3(.071,.135,.032),bladeTip=mix(vec3(.225,.37,.076),vec3(.41,.46,.14),bladeUv.x*bladeUv.x*bladeUv.x);
                diffuseColor.rgb*=mix(bladeBase,bladeTip,smoothstep(.04,.96,bladeUv.y));`);
    };
    const cells=Math.ceil((R+guard)/step),capacity=Math.ceil(Math.PI*(cells+1)*(cells+1));
    const reaches=new THREE.InstancedBufferAttribute(new Float32Array(capacity),1);
    tuft.setAttribute('grassReach',reaches);
    const mesh=new THREE.InstancedMesh(tuft,material,capacity);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.instanceColor=new THREE.InstancedBufferAttribute(new Float32Array(capacity*3),3);
    mesh.frustumCulled=false;mesh.receiveShadow=true;mesh.count=0;scene.add(mesh);
    const hash=(i,j,n)=>{let v=Math.imul(i,73856093)^Math.imul(j,19349663)^Math.imul(n,83492791);v=Math.imul(v^v>>>13,1274126177);return ((v^v>>>16)>>>0)/4294967296;};
    const allowCache=new Map();
    function density(x,z){
        const k=Math.floor(x)+','+Math.floor(z);
        let d=allowCache.get(k);
        if(d===undefined){
            if(allowCache.size>40000)allowCache.clear();
            d=allow(Math.floor(x)+.5,Math.floor(z)+.5);allowCache.set(k,d);
        }
        return d;
    }
    const place=new THREE.Object3D(),tint=new THREE.Color();
    let lastKey='';
    function layout(px,pz){
        const sx=Math.round(px/snap)*snap,sz=Math.round(pz/snap)*snap,key=sx+','+sz;
        centre.value.set(px,0,pz);
        if(key===lastKey)return;lastKey=key;
        const gi=Math.round(sx/step),gj=Math.round(sz/step);let n=0;
        for(let j=gj-cells;j<=gj+cells;j++)for(let i=gi-cells;i<=gi+cells;i++){
            const x=(i+hash(i,j,1))*step,z=(j+hash(i,j,2))*step;
            // Cull only after the whole tuft has faded, even at the furthest
            // corner of this layout cell. Stable radii remove rings of popping grass.
            const reach=R*(.55+.45*hash(i,j,8));
            if((x-sx)**2+(z-sz)**2>(reach+guard)**2||n>=capacity)continue;
            if(hash(i,j,3)>=density(x,z))continue;
            reaches.setX(n,reach);
            const s=.75+hash(i,j,4)*.55;
            place.position.set(x,ground(x,z)-.02,z);place.rotation.set(0,hash(i,j,5)*6.283,0);
            place.scale.set(s,s*(.8+hash(i,j,6)*.5),s);place.updateMatrix();
            mesh.setMatrixAt(n,place.matrix);
            // Patches of fresher and drier grass, a few metres across.
            const patch=.5+.5*Math.sin(x*.21+Math.sin(z*.13)*2.)*Math.sin(z*.17-x*.05);
            tint.setRGB(.92+.2*patch,1.02+.08*(1-patch),.9+.1*patch).multiplyScalar(.9+hash(i,j,7)*.2);
            mesh.setColorAt(n,tint);n++;
        }
        mesh.count=n;reaches.needsUpdate=true;mesh.instanceMatrix.needsUpdate=true;mesh.instanceColor.needsUpdate=true;
    }
    return {update:layout,mesh,forget(){allowCache.clear();lastKey='';}};
}
