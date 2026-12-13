'use strict';
// All residents share atlas landmarks, but not proportions or vertex indices.
// Fit the surface in bind space before building editor landmarks and expressions.
function refineResident(scene){
    let skin;
    scene.traverse(mesh=>{
        if(!mesh.isSkinnedMesh)return;
        const uv=mesh.geometry.attributes.uv;
        if(!uv)return;
        const u=uv.getX(0)*2048,v=uv.getY(0)*2048;
        if(u<1024&&v<1024)skin=mesh;
        // Eyebrow and lash cards need fractional coverage, especially when
        // minified. Keep depth testing so they don't show through the fringe.
        if((u>1495&&u<1590&&v>1024&&v<1080)||(u>1024&&u<1425&&v>1472&&v<1873)){
            if(mesh.material.transparent)return;
            const m=mesh.material=mesh.material.clone();
            m.transparent=true;m.alphaTest=.025;m.depthWrite=false;
            m.forceSinglePass=true;m.opacity=u<1425?.83:.67;
        }
    });
    if(!skin||!skin.geometry.index||skin.geometry.userData.refined)return;
    const g=skin.geometry,{position:p,normal:n,skinIndex:joints,uv}=g.attributes;
    const size=p.count,index=g.index.array;
    let lid=0,best=Infinity;
    for(let i=0;i<size;i++){
        const d=(uv.getX(i)*2048-854)**2+(uv.getY(i)*2048-496)**2;
        if(d<best){lid=i;best=d;}
    }
    const scale=Math.abs(p.getX(lid))/.0283,eyeY=p.getY(lid),eyeZ=p.getZ(lid);
    if(best>4||scale<.7||scale>1.4)return;
    g.userData.refined=true;
    const smooth=THREE.MathUtils.smoothstep;
    const region=new Uint8Array(size);
    const soften=new Float32Array(size);
    // Round the mandibular corners and cheek pads. Keep the attachment to
    // the ears, the mouth seam, eyelids and nose fixed.
    for(let i=0;i<size;i++){
        const x=p.getX(i)/scale,y=(p.getY(i)-eyeY)/scale,z=(p.getZ(i)-eyeZ)/scale;
        const w=Math.abs(x);
        // Include the temples and crown, even behind the ear line. Never
        // extend the split into the moving head/neck junction.
        if(y<-.131||y>.122||w>.079||z<(y>.018?-.18:-.078))continue;
        region[i]=1;
        const mask=smooth(z,-.071,-.026)*(1-smooth(w,.056,.073))*smooth(y,-.128,-.097);
        const jaw=mask*(1-smooth(y,-.087,-.028));
        const corner=jaw*smooth(w,.010,.036);
        const chin=jaw*(1-smooth(y,-.099,-.076))*(1-smooth(w,.009,.032));
        const cheek=mask*smooth(w,.016,.036)*(1-smooth(w,.044,.062))*
            smooth(y,-.061,-.034)*(1-smooth(y,-.029,-.011));
        p.setXYZ(i,x*scale*(1-.070*corner),p.getY(i)+scale*(.0023*corner-.0006*chin),
            p.getZ(i)+scale*(.0019*cheek+.0012*chin));
        soften[i]=Math.min(1,jaw+cheek);
    }
    // Relax lighting over the new contours without averaging normals across
    // hard folds or the small UV islands at the lips and nostrils.
    const sum=new Float32Array(size*3),count=new Uint8Array(size);
    // UV islands can meet at a common position with different indices.
    // Keep the original seam on both sides. Independent tangent projections
    // there would open tiny cracks on the cheek, lip and underside of the jaw.
    const uses=new Map(),boundary=new Uint8Array(size);
    const edgeId=(a,b)=>Math.min(a,b)*size+Math.max(a,b);
    function record(a,b){
        if(!region[a]&&!region[b])return;
        const key=edgeId(a,b);
        uses.set(key,(uses.get(key)||0)+1);
    }
    const curvature=new Float32Array(size);
    function add(a,b){
        if(!soften[a])return;
        const i=a*3,j=b*3,v=n.array;
        if(v[i]*v[j]+v[i+1]*v[j+1]+v[i+2]*v[j+2]<.8)return;
        // The signed distance to the tangent plane measures local
        // curvature without sliding landmarks tangentially along the skin.
        for(let k=0;k<3;k++){
            sum[i+k]+=v[j+k];
            curvature[a]+=(p.array[j+k]-p.array[i+k])*v[i+k];
        }
        count[a]++;
    }
    for(let i=0;i<index.length;i+=3){
        const a=index[i],b=index[i+1],c=index[i+2];
        record(a,b);record(b,c);record(c,a);
        add(a,b);add(b,a);add(b,c);add(c,b);add(c,a);add(a,c);
    }
    for(const [key,degree] of uses)if(degree!==2){
        boundary[Math.floor(key/size)]=boundary[key%size]=1;
    }
    const normal=new THREE.Vector3(),v=new THREE.Vector3();
    for(let i=0;i<size;i++)if(count[i]){
        if(boundary[i])continue;
        // One bounded relaxation pass in bind space only. Preserve the
        // authored profile of the mouth and the attachment to the neck.
        const y=(p.getY(i)-eyeY)/scale;
        const corner=smooth(Math.abs(p.getX(i))/scale,.022,.04);
        const mask=Math.max(corner,1-smooth(y,-.092,-.076));
        const offset=THREE.MathUtils.clamp(curvature[i]/count[i]*.57,-.0012*scale,.0012*scale);
        v.fromBufferAttribute(p,i).addScaledVector(normal.fromBufferAttribute(n,i),offset*soften[i]*mask);
        p.setXYZ(i,v.x,v.y,v.z);
        normal.lerp(v.fromArray(sum,i*3).normalize(),.58*soften[i]).normalize();
        n.setXYZ(i,normal.x,normal.y,normal.z);
    }

    // One midpoint per shared edge, projected onto the two tangent planes.
    // Split neighbouring triangles even on the boundary to avoid T junctions.
    const edges=new Map(),pairs=[],near=[],far=[],common=[];
    function midpoint(a,b){
        if(!region[a]||!region[b])return 0;
        const key=edgeId(a,b);
        if(uses.get(key)!==2)return 0;
        if(edges.has(key))return edges.get(key);
        const dx=p.getX(a)-p.getX(b),dy=p.getY(a)-p.getY(b),dz=p.getZ(a)-p.getZ(b);
        if(dx*dx+dy*dy+dz*dz<(.0066*scale)**2)return 0;
        if(normal.fromBufferAttribute(n,a).dot(v.fromBufferAttribute(n,b))<.35)return 0;
        // Never blend indices of different bones.
        for(let k=0;k<4;k++)if(joints.array[a*4+k]!==joints.array[b*4+k])return 0;
        const id=size+pairs.length/2;
        pairs.push(a,b);edges.set(key,id);
        return id;
    }
    function split(a,b,c,ab,bc){
        near.push(a,ab,c);
        if(bc)near.push(ab,b,bc, ab,bc,c);
        else near.push(ab,b,c);
    }
    for(let i=0;i<index.length;i+=3){
        const a=index[i],b=index[i+1],c=index[i+2];
        const ab=midpoint(a,b),bc=midpoint(b,c),ca=midpoint(c,a);
        if(!ab&&!bc&&!ca){common.push(a,b,c);continue;}
        far.push(a,b,c);
        if(ab&&bc&&ca)near.push(a,ab,ca, ab,b,bc, ca,bc,c, ab,bc,ca);
        else if(ab&&!ca)split(a,b,c,ab,bc);
        else if(bc&&!ab)split(b,c,a,bc,ca);
        else split(c,a,b,ca,ab);
    }
    if(!pairs.length)return;
    // Preserve original vertex numbers, including sparse wardrobe fits. All
    // relative morphs share the subdivision, so switching LOD keeps the pose.
    for(const attr of [...Object.values(g.attributes),...Object.values(g.morphAttributes).flat()]){
        const old=attr.array,stride=attr.itemSize;
        const expanded=new old.constructor((size+pairs.length/2)*stride);
        expanded.set(old);
        for(let i=0,k=old.length;i<pairs.length;i+=2){
            const a=pairs[i]*stride,b=pairs[i+1]*stride;
            for(let j=0;j<stride;j++)expanded[k++]=(old[a+j]+old[b+j])*.5;
        }
        attr.array=expanded;attr.count=expanded.length/stride;
    }
    const na=new THREE.Vector3(),nb=new THREE.Vector3(),delta=new THREE.Vector3();
    for(let i=0;i<pairs.length;i+=2){
        const a=pairs[i],b=pairs[i+1],mid=size+i/2;
        na.fromBufferAttribute(n,a);nb.fromBufferAttribute(n,b);
        delta.fromBufferAttribute(p,b).sub(v.fromBufferAttribute(p,a));
        v.copy(na).multiplyScalar(-.125*delta.dot(na)).addScaledVector(nb,.125*delta.dot(nb)).clampLength(0,.0017*scale);
        v.add(delta.fromBufferAttribute(p,mid));
        normal.addVectors(na,nb).normalize();
        p.setXYZ(mid,v.x,v.y,v.z);n.setXYZ(mid,normal.x,normal.y,normal.z);
    }
    // Two overlapping index ranges share the entire body, one draw per pass.
    // Use projected head size rather than distance for zoom and small screens.
    const offset=far.length,coarse=offset+common.length,fine=common.length+near.length;
    g.setIndex(far.concat(common,near));
    g.setDrawRange(0,coarse);
    const head=skin.skeleton.bones.find(b=>b.name==='head')||skin;
    const point=new THREE.Vector3();
    let close=false;
    skin.onBeforeRender=(renderer,scene,camera)=>{
        const depth=camera.isOrthographicCamera?1:
            Math.max(.05,-point.setFromMatrixPosition(head.matrixWorld).applyMatrix4(camera.matrixWorldInverse).z);
        const pixels=renderer.domElement.height*camera.projectionMatrix.elements[5]*.115*scale*
            head.matrixWorld.getMaxScaleOnAxis()/depth;
        close=pixels>(close?38:46);
        g.setDrawRange(close?offset:0,close?fine:coarse);
    };
    skin.onBeforeShadow=()=>g.setDrawRange(0,coarse);
}

// The four resident atlases share the same eyelid seams. Locate the actual
// margins on the fitted face so a custom eye size still closes correctly.
// The shader runs before skinning, after the editor's morphs and makeup.
function residentEyes(scene){
    let skin,strands;
    const materials=new Set();
    scene.traverse(mesh=>{
        const uv=mesh.geometry?.attributes.uv;
        if(!mesh.isSkinnedMesh||!mesh.material?.map||!uv||mesh.name.startsWith('worn-'))return;
        const x=uv.getX(0),y=uv.getY(0);
        if(x<.5&&y<.5)skin=mesh;
        if(x*2048>1495&&x*2048<1529&&y*2048>1040&&y*2048<1073)strands=mesh;
        if((x<.5&&y<.5)||(x>=.5&&x<.70&&y>=.5&&y<.70)||(x>.75&&x<.78&&y>.50&&y<.53))
            materials.add(mesh.material);
    });
    if(!skin)return;
    const geo=skin.geometry,uv=geo.attributes.uv;
    function seam(u,v){
        let index=0,min=Infinity;
        for(let i=0;i<uv.count;i++){
            const d=(2048*uv.getX(i)-u)**2+(2048*uv.getY(i)-v)**2;
            if(d<min){min=d;index=i;}
        }
        const p=new THREE.Vector3().fromBufferAttribute(geo.attributes.position,index);
        const delta=new THREE.Vector3();
        for(const [i,w] of (skin.morphTargetInfluences||[]).entries()){
            if(w)p.addScaledVector(delta.fromBufferAttribute(geo.morphAttributes.position[i],index),w);
        }
        return p;
    }
    const top=seam(854,496),bottom=seam(862,495),mid=top.clone().lerp(bottom,.5);
    const lids={value:new THREE.Vector4(mid.x,mid.y,mid.z,Math.max(.003,top.y-bottom.y))};
    const gaze={value:new THREE.Vector3()};
    for(const mat of materials){
        const previous=mat.onBeforeCompile,key=mat.customProgramCacheKey();
        mat.customProgramCacheKey=()=>key+'-resident-eyes-v1';
        mat.onBeforeCompile=function(shader,renderer){
            previous.call(this,shader,renderer);
            shader.uniforms.lidCenter=lids;
            shader.uniforms.eyeMotion=gaze;
            shader.uniforms.browShade={get value(){return strands?.visible?1:0;}};
            shader.vertexShader='uniform vec4 lidCenter;uniform vec3 eyeMotion;\n'+shader.vertexShader
                .replace('#include <skinning_vertex>',`
                    vec2 atlas=uv*2048.;
                    vec3 eyeDelta=vec3(abs(transformed.x),transformed.yz)-lidCenter.xyz;
                    if(atlas.x>1024.&&atlas.x<1425.&&atlas.y>1024.&&atlas.y<1425.){
                        // Small rotations of the eyeballs about their own centres.
                        vec3 r=vec3(eyeDelta.x*sign(transformed.x),eyeDelta.y,eyeDelta.z+.012);
                        transformed+=cross(vec3(-eyeMotion.y,eyeMotion.x,0.),r);
                    }else if(abs(eyeDelta.x)<.026&&abs(eyeDelta.y)<.024&&eyeDelta.z>-.020){
                        bool lash=atlas.x>1550.&&atlas.x<1590.&&atlas.y>1024.&&atlas.y<1080.;
                        if(lash||(atlas.x<1024.&&atlas.y<1024.)){
                            float cover=(1.-smoothstep(.010,.020,abs(eyeDelta.x)))*
                                (1.-smoothstep(.006,.016,abs(eyeDelta.y)))*mix(.105,1.,eyeMotion.z);
                            float fold=clamp(eyeDelta.y/lidCenter.w+.27,-.28,.82);
                            transformed.y-=cover*fold*lidCenter.w;
                            transformed.z+=cover*(lash?.0006:.0016);
                        }
                    }
                    #include <skinning_vertex>
                `);
            shader.fragmentShader='uniform float browShade;\n'+shader.fragmentShader.replace('#include <opaque_fragment>',`
                if(vMapUv.x<.5&&vMapUv.y<.5){
                    // Warm reflected light keeps skin readable in shadow.
                    float rim=1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.);
                    outgoingLight+=diffuseColor.rgb*vec3(.085,.062,.053)*(.6+rim*rim);
                    // Roll off bright highlights on pale skin, keeping makeup detail.
                    vec3 bright=max(outgoingLight-.58,vec3(0.));
                    outgoingLight-=bright*bright/(bright+.53);
                    // The first atlas has individual brow hairs, thinner than
                    // one pixel at game scale. Add their soft shadow on skin.
                    if(browShade>.5){
                        vec2 px=vMapUv*2048.;
                        float x=abs(px.y-529.5);
                        float arc=840.6+.012*(x-35.)*(x-35.);
                        float width=mix(4.5,1.9,smoothstep(23.,54.,x));
                        float shade=smoothstep(13.,20.,x)*(1.-smoothstep(47.,56.,x))*
                            (1.-smoothstep(.12,1.16,abs(px.x-arc)/width));
                        outgoingLight*=mix(vec3(1.),vec3(.38,.30,.24),shade);
                    }
                }else if(vMapUv.x>.5&&vMapUv.x<.696&&vMapUv.y>.5&&vMapUv.y<.696){
                    vec3 viewDir=normalize(vViewPosition);
                    vec3 halfway=normalize(viewDir+vec3(-.33,.54,.77));
                    float glint=clamp(dot(normal,halfway),0.,1.);
                    // Only mute the red cast of the stock brown iris. Leave
                    // custom blue/green pigments and the sclera unchanged.
                    float amber=smoothstep(.012,.068,diffuseColor.r-max(diffuseColor.b,diffuseColor.g));
                    outgoingLight*=mix(vec3(1.),vec3(.50,1.06,.92),amber);
                    outgoingLight+=.14*diffuseColor.rgb+vec3(1.,.99,.94)*(.64*pow(glint,235.)+.048*pow(glint,24.));
                }
                #include <opaque_fragment>
            `);
        };
        mat.needsUpdate=true;
    }
    let wait=1.5+Math.random()*3,age=-1;
    return function update(dt,x,y){
        const k=-Math.expm1(-dt*23),v=gaze.value;
        v.x+=(x-v.x)*k;v.y+=(y-v.y)*k;
        if(age<0){
            wait-=dt;
            if(wait>0)return;
            age=0;
        }
        age+=dt;
        v.z=THREE.MathUtils.smoothstep(age,0,.072)*(1-THREE.MathUtils.smoothstep(age,.095,.21));
        if(age>=.21){age=-1;wait=2.1+Math.random()*4.4;}
    };
}
