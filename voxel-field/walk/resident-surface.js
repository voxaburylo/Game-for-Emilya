'use strict';
// All residents share atlas landmarks, but not proportions or vertex indices.
// Fit the surface in bind space before building editor landmarks and expressions.
function refineResident(scene,id){
    let skin,hair,shirt,eyes;
    scene.traverse(mesh=>{
        if(!mesh.isSkinnedMesh)return;
        const uv=mesh.geometry.attributes.uv;
        if(!uv)return;
        const u=uv.getX(0)*2048,v=uv.getY(0)*2048;
        if(u<1024&&v<1024)skin=mesh;
        if(u<1024&&v>=1024)hair=mesh;
        if(u>=1024&&v<1024)shirt=mesh;
        if(u>=1024&&u<1424&&v>=1024&&v<1424)eyes=mesh;
    });
    if(!skin||!skin.geometry.index||skin.geometry.userData.refined)return;
    const g=skin.geometry,{position:p,normal:n,skinIndex:joints,uv}=g.attributes;
    if(!p||!n||!uv||!joints||p.isInterleavedBufferAttribute)return;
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
    if(eyes)roundCorneas(eyes.geometry,id==='resident');
    // The short curls are layered cards. Lighting their two faces with
    // opposite normals exposes the rectangular strips at the temples.
    if(hair&&id==='ilya')liftParting(hair.geometry,eyeY,eyeZ,scale);
    if(hair&&(id==='mark'||id==='ilya'))combCrown(hair.geometry,eyeY,eyeZ,scale);
    if(shirt&&id==='lina')easeCollar(shirt.geometry);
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


// Keep the tint and shape uniforms shared with the editor. Only isolate
// the transparent brow/lash cards from the opaque atlas material.
function finishResidentCards(scene){
    scene.traverse(mesh=>{
        if(!mesh.isSkinnedMesh||mesh.material.transparent)return;
        const uv=mesh.geometry.attributes.uv;
        if(!uv)return;
        const u=uv.getX(0)*2048,v=uv.getY(0)*2048;
        if(!((u>1495&&u<1590&&v>1024&&v<1080)||(u>1024&&u<1425&&v>1472&&v<1873)))return;
        const base=mesh.material,m=mesh.material=base.clone();
        m.onBeforeCompile=base.onBeforeCompile;
        m.customProgramCacheKey=base.customProgramCacheKey;
        m.transparent=true;m.alphaTest=.025;m.depthWrite=false;
        m.forceSinglePass=true;m.opacity=u<1425?.83:.67;
    });
}

// The high-detail scalp nearly touches the parting where the two locks
// meet. Lift both sides together so the seam stays shut during animation.
function liftParting(g,y,z,scale){
    const p=g.attributes.position;
    for(let i=0;i<p.count;i++){
        const dx=(p.getX(i)/scale-.040)/.027;
        const dy=((p.getY(i)-y)/scale-.075)/.035;
        const dz=((p.getZ(i)-z)/scale+.035)/.047;
        const lift=1-THREE.MathUtils.smoothstep(dx*dx+dy*dy+dz*dz,.12,1);
        if(lift)p.setXYZ(i,p.getX(i)+.0008*lift,p.getY(i)+.00135*lift,p.getZ(i)+.00095*lift);
    }
    g.computeBoundingBox();g.computeBoundingSphere();
}

// The iris normals point into the eye on one model and follow a coarse
// triangulation on the others. Fit the reflective surface to the pupil
// in bind space, leaving the eye sockets, UVs and blink shapes in place.
function roundCorneas(g,first){
    const {position:p,normal:n,uv}=g.attributes;
    const tile=2048/(first?384:400);
    const normal=new THREE.Vector3(),sphere=new THREE.Vector3();
    for(let i=0;i<p.count;i++){
        const left=p.getX(i)>0;
        const lower=first?left:!left;
        const x=((uv.getX(i)-.5)*tile-(lower?.292:.708))*(first||left?1:-1);
        const y=(lower?.710:.298)-(uv.getY(i)-.5)*tile;
        const blend=1-THREE.MathUtils.smoothstep(x*x+y*y,.115*.115,.18*.18);
        if(!blend)continue;
        // Iris radius ~6 mm, eye radius ~13 mm.
        sphere.set(x*4,y*4,Math.sqrt(1-16*(x*x+y*y)));
        normal.fromBufferAttribute(n,i).lerp(sphere,blend).normalize();
        n.setXYZ(i,normal.x,normal.y,normal.z);
    }
    g.userData.irisTile=tile;
}

function combCrown(g,y,z,scale){
    const {position:p,normal:n}=g.attributes;
    const centre=new THREE.Vector3(0,y+.026*scale,z-.079*scale);
    const radial=new THREE.Vector3(),normal=new THREE.Vector3();
    for(let i=0;i<p.count;i++){
        radial.fromBufferAttribute(p,i).sub(centre);
        radial.y*=.62;radial.z*=.74;radial.normalize();
        normal.fromBufferAttribute(n,i);
        if(normal.dot(radial)<0)normal.negate();
        normal.lerp(radial,.82).normalize();
        n.setXYZ(i,normal.x,normal.y,normal.z);
    }
    const a=new THREE.Vector3(),b=new THREE.Vector3(),c=new THREE.Vector3();
    g.userData.combed=true;
    const idx=g.index.array;
    for(let i=0;i<idx.length;i+=3){
        a.fromBufferAttribute(p,idx[i]);b.fromBufferAttribute(p,idx[i+1]);c.fromBufferAttribute(p,idx[i+2]);
        normal.fromBufferAttribute(n,idx[i]);
        if(b.sub(a).cross(c.sub(a)).dot(normal)<0){
            const k=idx[i+1];idx[i+1]=idx[i+2];idx[i+2]=k;
        }
    }
}

// Leave clearance where the neck pokes through the back of the jersey.
// Use one offset for coincident UV vertices so the fabric stays continuous.
function easeCollar(g){
    const {position:p}=g.attributes;
    g.computeBoundingBox();
    const top=g.boundingBox.max.y,smooth=THREE.MathUtils.smoothstep;
    for(let i=0;i<p.count;i++){
        const y=p.getY(i),x=Math.abs(p.getX(i)),z=p.getZ(i);
        const w=smooth(y,top-.055,top-.01)*(1-smooth(x,.065,.115))*(1-smooth(z,.005,.055));
        if(w)p.setXYZ(i,p.getX(i),y+.0018*w,z-.0025*w);
    }
    g.computeBoundingBox();g.computeBoundingSphere();
}

// Apply after makeup has selected its atlas. A single material may serve
// both eyes and skin. Keep the body, clothing and shadow passes unchanged.
function lightResidentFace(scene){
    let skin,strands,crown,irisTile;
    scene.traverse(mesh=>{
        if(!mesh.isSkinnedMesh||mesh.name.startsWith('worn-'))return;
        const uv=mesh.geometry.attributes.uv;
        if(!uv)return;
        const u=uv.getX(0)*2048,v=uv.getY(0)*2048;
        if(u<1024&&v<1024)skin=mesh;
        if(u>1495&&u<1529&&v>1040&&v<1073)strands=mesh;
        if(mesh.geometry.userData.combed)crown=mesh;
        if(mesh.geometry.userData.irisTile)irisTile=mesh.geometry.userData.irisTile;
    });
    if(!skin||!skin.material.map)return;
    // Overlapping cards can be viewed from inside. Their normals already
    // point away from the scalp, so keep that lighting on both sides.
    if(crown){
        const hair=crown.material,compile=hair.onBeforeCompile,program=hair.customProgramCacheKey();
        hair.customProgramCacheKey=()=>program+'-crown';
        hair.onBeforeCompile=function(shader,renderer){
            compile.call(this,shader,renderer);
            shader.fragmentShader=shader.fragmentShader.replace('#include <normal_fragment_begin>',`
                #include <normal_fragment_begin>
                if(vMapUv.x<.5&&vMapUv.y>=.5)normal*=faceDirection;`);
        };
    }
    const mat=skin.material,previous=mat.onBeforeCompile,key=mat.customProgramCacheKey();
    mat.customProgramCacheKey=()=>key+'-resident-surface-2';
    mat.onBeforeCompile=function(shader,renderer){
        previous.call(this,shader,renderer);
        shader.uniforms.browShade={get value(){return strands?.visible?1:0;}};
        // The first resident has a 384px eye tile, the others use 400px.
        shader.uniforms.irisTile={value:irisTile||2048/400};
        shader.fragmentShader='uniform float browShade,irisTile;\n'+shader.fragmentShader.replace('#include <opaque_fragment>',`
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
                // Low, broad sky reflections stay visible below the upper lid.
                vec3 halfway=normalize(viewDir+vec3(-.28,.185,.94));
                float glint=clamp(dot(normal,halfway),0.,1.);
                vec2 st=(vMapUv-.5)*irisTile;
                vec2 centre=st.x<.5?vec2(.292,.710):vec2(.708,.298);
                vec2 q=(st-centre)*8.7;
                float r2=dot(q,q);
                float iris=1.-smoothstep(.78,1.1,r2);
                float pigment=iris*smoothstep(.085,.19,r2);
                float lid=smoothstep(-.08,.64,-q.y);
                // Only mute the red cast of the stock brown iris. Leave
                // custom blue/green pigments and the sclera unchanged.
                float amber=smoothstep(.012,.068,diffuseColor.r-max(diffuseColor.b,diffuseColor.g));
                outgoingLight*=mix(vec3(1.),vec3(.50,1.06,.92),amber);
                outgoingLight+=diffuseColor.rgb*(.14+.34*pigment*smoothstep(-.46,.72,q.y));
                outgoingLight*=1.-.30*lid;
                outgoingLight+=vec3(.94,.98,1.)*(.69*pow(glint,480.)+.038*pow(glint,26.));
            }
            #include <opaque_fragment>
        `);
    };
    mat.needsUpdate=true;
}
