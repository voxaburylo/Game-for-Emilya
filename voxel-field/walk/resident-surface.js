'use strict';
// В исходных записях ключицы стоят как у куклы с разведёнными руками, и опущенные руки
// задирают плечи к ушам. Опускаем ключицы, направление руки сохраняем. Поднятая рука и
// сидячие позы (ладони на коленях) не меняются. Записи общие, поэтому правим каждую один раз.
const relaxShoulders=(()=>{
    const done=new WeakSet();
    return clip=>{
        if(!clip||done.has(clip))return;done.add(clip);
        if(/^Sit|^Lie/.test(clip.name))return;
        // Рубка и удочка переходят прямо в шаг: там ключица та же, что при ходьбе.
        const work=clip.name==='Fishing';
        const arm=new THREE.Quaternion(),blade=new THREE.Quaternion(),drop=new THREE.Quaternion();
        const axis=new THREE.Vector3(0,0,1),way=new THREE.Vector3();
        for(const [key,side] of [['l',1],['r',-1]]){
            const upper=clip.tracks.find(t=>t.name==='upperarm'+key+'.quaternion');
            const old=clip.tracks.find(t=>t.name==='shoulder'+key+'.quaternion');
            if(!upper||old&&(old.times.length!==upper.times.length||old.times.some((t,i)=>t!==upper.times[i])))continue;
            const own=upper.values.slice(),values=new Float32Array(own.length);
            for(let i=0;i<own.length;i+=4){
                blade.identity();if(old)blade.fromArray(old.values,i);
                arm.fromArray(own,i).premultiply(blade);
                way.set(side*.72,-.69,.035).applyQuaternion(arm);
                drop.setFromAxisAngle(axis,-side*.23*(work?1:1-THREE.MathUtils.smoothstep(way.y,-.82,-.1)));
                blade.premultiply(drop).toArray(values,i);
                arm.premultiply(blade.invert()).toArray(own,i);
            }
            const track=(name,v)=>new THREE.QuaternionKeyframeTrack(name,upper.times,v);
            clip.tracks[clip.tracks.indexOf(upper)]=track(upper.name,own);
            const next=track('shoulder'+key+'.quaternion',values);
            if(old)clip.tracks[clip.tracks.indexOf(old)]=next;else clip.tracks.push(next);
        }
    };
})();
// All residents share atlas landmarks, but not proportions or vertex indices.
// Fit the surface in bind space before building editor landmarks and expressions.
function refineResident(scene,id,shape){
    let skin,hair,shirt,eyes,brow,lash;
    scene.traverse(mesh=>{
        if(!mesh.isSkinnedMesh)return;
        const uv=mesh.geometry.attributes.uv;
        if(!uv)return;
        const u=uv.getX(0)*2048,v=uv.getY(0)*2048;
        if(u<1024&&v<1024)skin=mesh;
        if(u<1024&&v>=1024)hair=mesh;
        if(u>=1024&&v<1024)shirt=mesh;
        if(u>=1024&&u<1424&&v>=1024&&v<1424)eyes=mesh;
        if((u>1495&&u<1529&&v>1040&&v<1073)||(u>1024&&u<1425&&v>1472&&v<1873))brow=mesh;
        if(u>1550&&u<1590&&v>1024&&v<1080)lash=mesh;
    });
    if(!skin||!skin.geometry.index||skin.geometry.userData.refined)return;
    const g=skin.geometry,{position:p,normal:n,skinIndex:joints,uv}=g.attributes;
    if(!p||!n||!uv||!joints||p.isInterleavedBufferAttribute)return;
    const size=p.count,index=g.index.array;
    let lid=0,best=Infinity,jawSeam=-1;
    for(let i=0;i<size;i++){
        const d=(uv.getX(i)*2048-854)**2+(uv.getY(i)*2048-496)**2;
        if(d<best){lid=i;best=d;}
        if(Math.abs(uv.getX(i)*2048-390)<.6&&Math.abs(uv.getY(i)*2048-50)<.6)jawSeam=i;
    }
    const scale=Math.abs(p.getX(lid))/.0283,eyeY=p.getY(lid),eyeZ=p.getZ(lid);
    if(best>4||scale<.7||scale>1.4)return;
    g.userData.refined=true;
    g.userData.portrait=id;
    if(jawSeam>=0)shadeResidentNeck(g,jawSeam,scale);
    shadeResidentHands(skin);
    sculptPortrait(p,n,size,id,scale,eyeY,eyeZ,shape);
    const smooth=THREE.MathUtils.smoothstep;
    if(brow)fitFaceCards(brow.geometry,true,eyeY,scale);
    if(lash)fitFaceCards(lash.geometry,false,eyeY,scale);
    if(eyes)roundCorneas(eyes.geometry,id==='resident');
    if(hair&&(id==='lina'||id==='ilya'))sweepFringe(hair.geometry,id,eyeY,eyeZ,scale);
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
    // resident-lod.js adds a lighter copy of this range for people far away.
    g.userData.coarse=coarse;
}

// The atlas splits the head from the neck at the underside of the chin.
// Bake a single soft occlusion field across both islands in bind space.
function shadeResidentNeck(g,seam,scale){
    const {position:p,color}=g.attributes;
    if(!color)return;
    const y=p.getY(seam),z=p.getZ(seam);
    for(let i=0;i<p.count;i++){
        const h=(p.getY(i)-y)/scale;
        if(h<-.08||h>.032)continue;
        const x=p.getX(i)/scale,d=(p.getZ(i)-z)/scale;
        const r=(x/.086)**2+(h/(h>0?.032:.080))**2+(d/(d>0?.041:.095))**2;
        if(r>=1)continue;
        const occlusion=(1-r)**2;
        color.setXYZ(i,color.getX(i)*(1-.32*occlusion),color.getY(i)*(1-.41*occlusion),color.getZ(i)*(1-.46*occlusion));
    }
}

// Local relief and warmer creases travel with the finger joints. Both the
// atlas residents and Emilia have vertex colours, but their UVs, hand poses
// and proportions differ. Work in the local palm frame once, before posing.
const shadedHands=new WeakSet();
function shadeResidentHands(mesh){
    const {position:p,normal:n,color,skinIndex}=mesh.geometry.attributes;
    if(!color||!n||!skinIndex||shadedHands.has(color))return;
    const sk=mesh.skeleton,inv=mesh.bindMatrix.clone().invert();
    const names=new Map(sk.bones.map((b,i)=>[b.name,i]));
    const joint=name=>new THREE.Vector3().setFromMatrixPosition(
        sk.boneInverses[names.get(name)].clone().invert()).applyMatrix4(inv);
    const smooth=THREE.MathUtils.smoothstep;
    const v=new THREE.Vector3(),normal=v.clone(),delta=v.clone();
    for(const side of ['l','r']){
        const namesOfFingers=['thumb','index','middle','ring','pinky'];
        if(!names.has('hand'+side)||namesOfFingers.some(f=>![1,2,3].every(k=>names.has(f+k+side))))continue;
        const wrist=joint('hand'+side),axis=joint('middle1'+side).sub(wrist),length=axis.length();
        const span=joint('pinky1'+side).sub(joint('index1'+side));
        const back=axis.cross(span).normalize().multiplyScalar(side==='l'?1:-1);
        const fingers=namesOfFingers.map(f=>[1,2,3].map(k=>joint(f+k+side)));
        const slots=new Map([[names.get('hand'+side),null]]);
        fingers.forEach((points,j)=>points.forEach((centre,k)=>{
            slots.set(names.get(namesOfFingers[j]+(k+1)+side),{centre,k,thumb:j===0});
        }));
        for(let i=0;i<p.count;i++){
            const slot=slots.get(skinIndex.getX(i));
            if(slot===undefined)continue;
            v.fromBufferAttribute(p,i);normal.fromBufferAttribute(n,i);
            const dorsal=smooth(normal.dot(back),.1,.88);
            // At each metacarpal, a broad highlight rolls off towards the
            // webbing. The two smaller joints have a narrower relief.
            let centre=slot?.centre;
            if(!centre)for(const finger of fingers){
                if(!centre||v.distanceToSquared(finger[0])<v.distanceToSquared(centre))centre=finger[0];
            }
            const base=!slot?.k;
            delta.subVectors(v,centre).multiplyScalar(1/(length*(base?.265:slot.thumb?.235:.16)));
            const hill=Math.max(0,1-delta.lengthSq());
            const distal=slot?.k===2;
            const nail=distal?dorsal*smooth(delta.lengthSq(),.72,1.45):0;
            const fold=hill*(1-.66*dorsal);
            const warm=(base?.18:.20)*fold+(distal?.048:0);
            if(hill>0){
                delta.addScaledVector(back,-delta.dot(back));
                normal.addScaledVector(delta,.41*dorsal*hill).normalize();
                n.setXYZ(i,normal.x,normal.y,normal.z);
            }
            color.setXYZ(i,color.getX(i)*(1-.44*warm-.035*nail),
                Math.min(1,color.getY(i)*(1-warm+.035*nail)),Math.min(1,color.getZ(i)*(1-.76*warm+.072*nail)));
        }
    }
    color.needsUpdate=n.needsUpdate=true;
    shadedHands.add(color);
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
        m.forceSinglePass=true;m.opacity=u<1425?.74:.34;
    });
}

// Give the inside end a slight lift and keep the tapered tail in place.
// The eyebrow and lash cards use the same bind frame as the face.
function browLift(x){
    return .6+2.7*(1-THREE.MathUtils.smoothstep(x,15,41));
}
function lowerLid(x,y){
    return .61*(1-THREE.MathUtils.smoothstep(y,-6,-1))*Math.exp(-(((x-30)/13)**2+((y+10)/8)**2));
}
function fitFaceCards(g,brow,eyeY,scale){
    const p=g.attributes.position,mm=.001*scale;
    for(let i=0;i<p.count;i++){
        const x=Math.abs(p.getX(i))/mm,y=(p.getY(i)-eyeY)/mm;
        const lift=brow?browLift(x):lowerLid(x,y);
        p.setY(i,p.getY(i)+mm*lift);
    }
    g.computeBoundingBox();g.computeBoundingSphere();
}

// Push the long side part away from the upper lid. The same continuous
// displacement acts on each layer so a moving head cannot separate cards.
// Work in the eye-centred bind frame, in millimetres.
function sweepFringe(g,id,eyeY,eyeZ,scale){
    const {position:p,normal:n}=g.attributes;
    const smooth=THREE.MathUtils.smoothstep,mm=scale*.001;
    const long=id==='lina',dx=long?-31.5:-11,dy=long?27:20,dz=long?-7.5:-2;
    // One continuous sweep, before building the editor and animation targets.
    // The tip bends towards the temple so it clears the far eye in 3/4 view.
    function amount(x,y,z){
        return smooth(z,-32,0)*smooth(x,-88,-9)*(1-smooth(x,11,44))*
            smooth(y,-107,-56)*(1-smooth(y,0,long?71:56));
    }
    const normal=new THREE.Vector3(),gradient=new THREE.Vector3();
    for(let i=0;i<p.count;i++){
        const x=p.getX(i)/mm,y=(p.getY(i)-eyeY)/mm,z=(p.getZ(i)-eyeZ)/mm;
        const weight=amount(x,y,z);
        if(!weight)continue;
        p.setXYZ(i,p.getX(i)+dx*mm*weight,p.getY(i)+dy*mm*weight,p.getZ(i)+dz*mm*weight);
        // Inverse transpose of I + displacement * gradient^T.
        const e=.1;
        gradient.set(amount(x+e,y,z)-amount(x-e,y,z),amount(x,y+e,z)-amount(x,y-e,z),
            amount(x,y,z+e)-amount(x,y,z-e)).multiplyScalar(.5/e);
        normal.fromBufferAttribute(n,i);
        const det=1+gradient.x*dx+gradient.y*dy+gradient.z*dz;
        normal.addScaledVector(gradient,-(normal.x*dx+normal.y*dy+normal.z*dz)/Math.max(.12,det)).normalize();
        n.setXYZ(i,normal.x,normal.y,normal.z);
    }
    g.computeBoundingBox();g.computeBoundingSphere();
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

// Local proportions in millimetres in the eye-centred bind frame. The same
// offsets apply on both sides of UV seams and before any editor morphs.
const residentProfiles={
    // Cheek, bridge, nose tip, chin and lip corner lift.
    // The hairline follows a quadratic in the rotated head UV island.
    resident:{planes:[1.4,1.0,-.45,1.7,1.6],iris:0x915b33,fringe:[793,0,.0045],roughness:.70},
    mark:{planes:[2.0,1.4,.35,2.3,1.1],iris:0x59321e,fringe:[803,0,.0032],roughness:.87},
    lina:{planes:[1.7,1.2,1.3,1.25,1.75],iris:0x596d66,fringe:[818,-.61,.002],roughness:.73},
    ilya:{planes:[1.25,.7,-.6,2.6,.85],iris:0x556d7b,fringe:[831,-.34,-.001],roughness:.71}
};
function sculptPortrait(p,n,size,id,scale,eyeY,eyeZ,shape){
    const profile=residentProfiles[id];
    if(!profile)return;
    const mm=.001*scale;
    let [cheek,bridge,tip,chin,lift]=profile.planes;
    // Працівникам без морфів додаємо індивідуальні риси в наявному проході по вершинах.
    if(shape){
        cheek+=shape.cheekbones*4;bridge+=shape.nose_size*4;
        tip+=shape.nose_tip*5;chin+=shape.chin*6;lift+=shape.mouth_corners*3;
    }
    const smooth=THREE.MathUtils.smoothstep;
    const normal=new THREE.Vector3();
    let x,y,z,depth,gx,gy;
    // Keep smooth vertex normals coherent with the fine facial contours by
    // also applying the slope of each projected displacement.
    function plane(cx,cy,rx,ry,height){
        const a=(x-cx)/rx,b=(y-cy)/ry;
        const w=height*Math.exp(-a*a-b*b);
        depth+=w;gx-=w*2*a/rx;gy-=w*2*b/ry;
    }
    for(let i=0;i<size;i++){
        y=(p.getY(i)-eyeY)/mm;
        if(y>31||y< -122)continue;
        z=(p.getZ(i)-eyeZ)/mm;
        if(z<=-38)continue;
        const side=Math.sign(p.getX(i));
        x=Math.abs(p.getX(i)/mm);
        const mask=smooth(z,-38,-14)*(1-smooth(x,46,64))*smooth(y,-122,-102)*(1-smooth(y,20,31));
        if(!mask)continue;
        depth=gx=gy=0;
        // Zygomatic arch above a shallower cheek hollow. Stop at the eye rim.
        const below=1-smooth(y,-14,-8);
        plane(38,-26,16,14,below*(cheek+.2*side));
        plane(43,-53,15,17,-.74);
        plane(32,-14,13,8,.82);
        plane(21,-48,7,12,-.56);
        plane(0,-19,8,17,bridge);
        plane(0,-40,10,8,tip);
        plane(0,-55,3.4,7,-.55);
        plane(0,-96,19,13,chin);
        plane(0,-83,15,5,-.66);
        // A small, slightly asymmetrical rest lift preserves the lip seam.
        const t=(x-23)*.085,h=(y+68)*.076;
        const corner=(lift+.25*side)*Math.exp(-t*t-h*h);
        // The lower lid curves upward into the cheek. Keep the upper
        // edge fixed as it anchors the existing blink and gaze morphs.
        const lid=lowerLid(x,y);
        const arch=browLift(x)*smooth(y,2,7);
        const bow=.65*Math.exp(-((x/12)**2+((y+68)/12)**2));
        p.setXYZ(i,p.getX(i),p.getY(i)+(corner+lid+arch-bow)*mm*mask,p.getZ(i)+depth*mm*mask);
        normal.fromBufferAttribute(n,i);
        normal.x-=normal.z*mask*gx*side;
        normal.y-=normal.z*mask*gy;
        normal.normalize();
        n.setXYZ(i,normal.x,normal.y,normal.z);
    }
}

// Apply after makeup has selected its atlas. A single material may serve
// both eyes and skin. Keep the body, clothing and shadow passes unchanged.
function lightResidentFace(scene,eyeColor){
    let skin,strands,crown,irisTile,locks;
    scene.traverse(mesh=>{
        if(!mesh.isSkinnedMesh||mesh.name.startsWith('worn-'))return;
        const uv=mesh.geometry.attributes.uv;
        if(!uv)return;
        const u=uv.getX(0)*2048,v=uv.getY(0)*2048;
        if(u<1024&&v<1024)skin=mesh;
        if(u>1495&&u<1529&&v>1040&&v<1073)strands=mesh;
        if(u<1024&&v>=1024)locks=mesh;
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
    const profile=residentProfiles[skin.geometry.userData.portrait]||residentProfiles.resident;
    const mat=skin.material,previous=mat.onBeforeCompile,key=mat.customProgramCacheKey();
    const iris=new THREE.Color(eyeColor||profile.iris);
    // Only use coverage on multisampled targets. Alpha blending depth-writing
    // cards against an unfinished background leaves bright gaps between layers.
    const sharedHair=locks&&locks.material===mat;
    if(sharedHair){
        // MSAA consumes coverage from alpha. Preserve the background alpha
        // when resolving samples so the canvas cannot unpremultiply a halo.
        mat.blendSrc=THREE.OneFactor;mat.blendDst=THREE.ZeroFactor;
        mat.blendSrcAlpha=THREE.ZeroFactor;mat.blendDstAlpha=THREE.OneFactor;
        mat.onBeforeRender=function(renderer,scene,camera,geometry,mesh){
            this.blending=this.alphaToCoverage&&mesh===locks?THREE.CustomBlending:THREE.NormalBlending;
        };
    }
    // The three stock jerseys share an atlas with the rest of the outfit.
    // Only replace the shirt panels, before the editor applies its tint.
    const jersey={resident:[.033,.095,.215],lina:[.033,.095,.215],ilya:[.76,.76,.72]}[skin.geometry.userData.portrait];
    mat.customProgramCacheKey=()=>key+'-resident-surface-8'+(sharedHair?'-hair':'')+(jersey?'-jersey':'');
    mat.onBeforeCompile=function(shader,renderer){
        previous.call(this,shader,renderer);
        // On a transparent canvas (editor, hero portrait) preserved alpha would erase the hair.
        const coverage=sharedHair&&renderer?.getContextAttributes?.()?.antialias===true&&renderer.getClearAlpha?.()!==0;
        mat.alphaToCoverage=!!coverage;
        if(jersey&&shader.vertexShader){
            shader.uniforms.jerseyColor={value:new THREE.Vector3(...jersey)};
            shader.vertexShader='varying float jerseyPanel;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
                #include <begin_vertex>
                jerseyPanel=(uv.x>=.5 && uv.y<.5 && (uv.y<.204 || (uv.x>.85 && position.y>1.)))?1.:0.;
            `);
            shader.fragmentShader='varying float jerseyPanel;uniform vec3 jerseyColor;\n'+shader.fragmentShader.replace('#include <map_fragment>',`
                #include <map_fragment>
                if(jerseyPanel>.5)diffuseColor.rgb=diffuse*jerseyColor;
            `);
        }
        shader.uniforms.browShade={get value(){return strands?.visible?1:0;}};
        shader.uniforms.irisTile={value:irisTile||2048/400};
        shader.uniforms.fringe={value:new THREE.Vector3(...profile.fringe)};
        shader.uniforms.hasFringe={get value(){return locks?.visible?1:0;}};
        shader.uniforms.hairRoughness={value:profile.roughness};
        shader.uniforms.irisColor={value:iris};
        // A canvas atlas has already been painted by the custom face editor.
        shader.uniforms.stockIris={get value(){return mat.map?.isCanvasTexture?0:1;}};
        // Use the actual, shadow-attenuated light for a small diffuse wrap.
        // Keep Three's BRDF (including specular) and the global shader chunks intact.
        const lights=THREE.ShaderChunk.lights_fragment_begin.replace(/RE_Direct\( directLight,/g,`
            if(skinSurface){
                float incidence=dot(geometryNormal,directLight.direction);
                float edge=max(0.,1.-abs(incidence)*1.85);
                vec3 wrap=vec3(.094,.049,.033)*edge*edge;
                wrap+=vec3(.19,.046,.022)*thinEar*max(0.,-incidence);
                reflectedLight.directDiffuse+=BRDF_Lambert(material.diffuseColor)*directLight.color*wrap;
            }
            RE_Direct( directLight,`);
        shader.fragmentShader=`
            uniform float browShade,irisTile,stockIris;
            uniform vec3 irisColor,fringe;
            uniform float hasFringe,hairRoughness;
            float residentGrain(vec2 p){
                vec3 q=fract(vec3(p.xyx)*vec3(.1031,.103,.0973));
                q+=dot(q,q.yzx+33.33);
                return fract((q.x+q.y)*q.z)-.5;
            }
            float softSpot(vec2 p,vec2 r){
                vec2 d=p/r;
                return max(0.,1.-dot(d,d));
            }
        `+shader.fragmentShader.replace('#include <alphatest_fragment>',coverage?`
            float hairCoverage=1.;
            #ifdef USE_ALPHATEST
                if(vMapUv.x<.5&&vMapUv.y>=.5){
                    float edge=clamp(fwidth(diffuseColor.a)*.46,.045,.24);
                    hairCoverage=smoothstep(alphaTest-edge,alphaTest+edge,diffuseColor.a);
                    if(hairCoverage<.10)discard;
                }else if(diffuseColor.a<alphaTest)discard;
            #endif
        `:`
            // A single-sample phone framebuffer needs a solid depth mask.
            // Smooth out isolated specks at the outer edge without an extra pass.
            #ifdef USE_ALPHATEST
                float cut=alphaTest;
                if(vMapUv.x<.5&&vMapUv.y>=.5)cut+=min(.075,.10*fwidth(diffuseColor.a));
                if(diffuseColor.a<cut)discard;
            #endif
        `).replace('#include <roughnessmap_fragment>',`
            #include <roughnessmap_fragment>
            // Head layout is shared by the 384px and 400px eye atlases.
            vec2 coord=vMapUv*2048.;
            vec2 facePx=vec2(abs(coord.y-529.5),coord.x);
            vec2 footprint=fwidth(coord);
            float closeDetail=1.-smoothstep(.48,1.6,max(footprint.x,footprint.y));
            bool skinSurface=coord.x<1024.&&coord.y<1024.;
            bool hairSurface=coord.x<1024.&&coord.y>=1024.;
            float faceMask=skinSurface?(1.-smoothstep(55.,86.,facePx.x))*smoothstep(765.,812.,facePx.y)*
                (1.-smoothstep(957.,991.,facePx.y)):0.;
            float thinEar=0.,lipSheen=0.;
            if(skinSurface){
                roughnessFactor=.70;
                // The mouth lining lies on its own UV island. Keep the inner
                // edge dark when the lips meet instead of exposing a red seam.
                if(coord.y>920.&&coord.x>730.&&coord.x<970.)diffuseColor.rgb*=.27;
                thinEar=softSpot(facePx-vec2(112.,872.),vec2(20.,36.));
                diffuseColor.rgb*=1.+thinEar*vec3(.10,-.073,-.046);
                if(faceMask>0.){
                    float cheek=softSpot(facePx-vec2(42.,891.),vec2(32.,24.));
                    float nose=softSpot(facePx-vec2(0.,896.),vec2(16.,14.));
                    float bridge=softSpot(facePx-vec2(0.,867.),vec2(10.,33.));
                    float brow=softSpot(facePx-vec2(34.,853.),vec2(25.,15.));
                    float belowEye=softSpot(facePx-vec2(30.,870.),vec2(18.,9.));
                    float forehead=softSpot(facePx-vec2(0.,820.),vec2(44.,24.));
                    float lip=softSpot(facePx-vec2(0.,931.),vec2(24.,10.));
                    lipSheen=softSpot(facePx-vec2(0.,934.),vec2(17.,4.5));
                    float lipSeam=softSpot(facePx-vec2(0.,930.),vec2(23.,2.));
                    // Broad transitions on the cheek pads, cooler lower lids
                    // and capillary colour over the nose tip rather than its bridge.
                    diffuseColor.rgb*=1.+faceMask*(vec3(.097,-.085,-.029)*(cheek*cheek+.63*nose)-
                        vec3(.104,.119,.112)*brow-vec3(.058,.074,.015)*belowEye+
                        vec3(.061,-.088,-.027)*lip-.24*lipSeam+vec3(.013,.006,-.021)*forehead);
                    // Soft contact along the fringe. Do not leave a dark patch
                    // behind when the editor swaps the original hairstyle.
                    float x=529.5-coord.y;
                    float line=fringe.x+x*(fringe.y+x*fringe.z);
                    float gap=coord.x-line;
                    float shadow=hasFringe*(1.-smoothstep(-4.,18.,gap));
                    if(gap<13.&&closeDetail>0.){
                        // Fine roots following the part. Fade out below one
                        // screen pixel and when changing to another hairstyle.
                        float roots=residentGrain(vec2(floor(x*1.27-gap*(fringe.y*.67-x*.007)),.71));
                        shadow*=1.+.17*roots*closeDetail*(1.-smoothstep(0.,8.,gap));
                    }
                    diffuseColor.rgb*=1.-vec3(.49,.56,.61)*shadow*faceMask;
                    roughnessFactor-=faceMask*(.035+.065*nose+.048*bridge+.032*cheek+.028*forehead+.074*lip+.14*lipSheen);
                    if(closeDetail>0.){
                        // Anchor grain in the atlas so it follows the expression.
                        // Smooth at cell edges and fade before the cells alias.
                        vec2 cell=mat2(.83,.52,-.52,.83)*coord;
                        float detail=residentGrain(floor(cell))*softSpot(fract(cell)-.5,vec2(.50));
                        float fine=detail*closeDetail*faceMask;
                        diffuseColor.rgb*=1.+fine*vec3(.116,.13,.147);
                        roughnessFactor+=fine*.135;
                    }
                }
            }else if(hairSurface)roughnessFactor=hairRoughness;
            else if(coord.y<1024.&&closeDetail>0.){
                // Soft, irregular weave on the stock jersey. Mipmapped
                // wardrobe fabrics have their own materials and UV layout.
                diffuseColor.rgb*=1.+.083*closeDetail*residentGrain(floor(coord*.82));
            }
        `).replace('#include <lights_physical_fragment>',`
            #include <lights_physical_fragment>
            // Dry cheeks reflect less than the moist lower lip.
            material.specularColor*=1.-faceMask*(.41-.57*lipSheen);
        `).replace('#include <lights_fragment_begin>',lights).replace('#include <opaque_fragment>',`
            if(skinSurface){
                float rim=1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.);
                // Bounce follows the irradiance and selected complexion, including
                // in deep shadow. A black room must not light up the face.
                float pigment=dot(diffuseColor.rgb,vec3(.30,.55,.15));
                float bounce=1.-smoothstep(.045,.27,pigment);
                outgoingLight+=reflectedLight.indirectDiffuse*(vec3(.20,.155,.144)+
                    bounce*vec3(.36,.42,.46)+
                    vec3(.18,.084,.053)*rim*rim);
                // Roll off highlights without pushing warm skin towards yellow.
                vec3 bright=max(outgoingLight-.54,vec3(0.));
                vec3 roll=bright*bright/(bright+.50);
                float high=max(bright.r,max(bright.g,bright.b));
                outgoingLight-=mix(roll,outgoingLight*(high*high/((high+.50)*(high+.54))),.68);
                if(browShade>.5&&faceMask>0.){
                    float x=facePx.x;
                    float arc=840.6+.009*(x-35.)*(x-35.);
                    float width=mix(3.8,1.5,smoothstep(23.,54.,x));
                    float hairs=closeDetail*residentGrain(vec2(floor((x+.83*(coord.x-arc))*1.8),.17));
                    arc+=1.4*hairs;
                    float shade=smoothstep(13.,20.,x)*(1.-smoothstep(47.,56.,x))*
                        (1.-smoothstep(.12,1.16,abs(coord.x-arc)/width));
                    outgoingLight*=mix(vec3(1.),vec3(.39,.29,.24),shade*(1.+.36*hairs));
                }
            }else if(hairSurface){
                // Break up broad plastic-looking cards with fine aligned strands.
                float shine=1.-abs(dot(normal,normalize(vViewPosition)));
                float strand=residentGrain(vec2(floor(coord.x*1.43),.1));
                outgoingLight*=1.+.29*strand*closeDetail;
                outgoingLight*=1.-.34*smoothstep(.32,.89,dot(outgoingLight,vec3(.3,.55,.15)));
                outgoingLight+=min(reflectedLight.indirectDiffuse,vec3(.18))*(.068+.28*shine*shine)*(1.-smoothstep(.73,.88,hairRoughness));
            }else if(vMapUv.x>.5&&vMapUv.x<.696&&vMapUv.y>.5&&vMapUv.y<.696){
                vec2 st=(vMapUv-.5)*irisTile;
                vec2 centre=st.x<.5?vec2(.292,.710):vec2(.708,.298);
                vec2 q=(st-centre)*8.25;
                float r=length(q);
                // Use the pixel footprint from before the material branch.
                // Subpixel eyes have a softer edge and lose the small glint.
                float pixel=clamp(max(footprint.x,footprint.y)*.022,.035,.55);
                float iris=1.-smoothstep(.98-pixel,1.+pixel,r);
                float pigment=smoothstep(.34-pixel*.42,.43+pixel*.42,r)*(1.-smoothstep(.75,1.,r));
                float shadow=1.-smoothstep(-.48,.20,q.y);
                float lightness=clamp(dot(outgoingLight,vec3(.3,.55,.15))/
                    max(.002,dot(diffuseColor.rgb,vec3(.3,.55,.15))),0.,1.38);
                vec3 tint=mix(diffuseColor.rgb,irisColor,stockIris);
                // Softer sclera under the upper lid and a darker limbal ring.
                float radial=residentGrain(floor(q/max(.01,r)*52.));
                vec3 fibers=tint*(.64+.94*smoothstep(-.41,.75,q.y)+radial*.81*closeDetail);
                fibers+=vec3(.052,.027,.009)*softSpot(vec2(r-.51,0.),vec2(.17,1.));
                vec3 pupil=vec3(.004,.003,.003)+tint*.016;
                vec3 eye=mix(pupil,fibers,pigment);
                vec3 white=outgoingLight*vec3(.81,.82,.85)*(1.-.25*smoothstep(.86,1.8,r));
                white=mix(white,vec3(dot(white,vec3(.30,.55,.15))),.42);
                outgoingLight=mix(white,eye*min(1.35,lightness*1.09),iris)*(1.-.49*shadow);
                vec3 viewDir=normalize(vViewPosition);
                // Reflect the sky and the key light on the curved cornea.
                // A higher light leaves the pupil readable even from the front.
                vec3 sky=vec3(-.247,.15,.953);
                #if NUM_DIR_LIGHTS > 0
                    sky=mix(sky,directionalLights[0].direction,.16);
                #endif
                vec3 halfway=normalize(viewDir+sky);
                float glint=1.-clamp(dot(normal,halfway),0.,1.);
                float daylight=smoothstep(.028,.58,lightness);
                float sparkle=1.-smoothstep(.18,.55,pixel);
                float catchlight=1.-smoothstep(.00016,.00155+pixel*.014,glint);
                float windowLight=1.-smoothstep(.002,.019,glint);
                outgoingLight+=vec3(.86,.94,1.)*daylight*(sparkle*catchlight+.078*windowLight*windowLight);
            }
            #include <opaque_fragment>
            ${coverage?'gl_FragColor.a=hairCoverage;':''}
        `);
    };
    mat.needsUpdate=true;
    return hex=>iris.set(hex||profile.iris);
}
