'use strict';

// Retain face seams, UVs and normals, but reference shared vertices by index.
// The caller supplies static position/normal/uv geometry in one coordinate space.
// On the street seat the iron arms lie in the very plane of the slats: the arms win.
function seatArms(material){
    if(/seating_armrests/.test(material.name))Object.assign(material,{polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-4});
}
globalThis.seatArms=seatArms;

function cityGeometry(THREE,parts){
    let vertices=0,indices=0;
    for(const part of parts){
        vertices+=part.attributes.position.count;
        indices+=part.index?.count??part.attributes.position.count;
    }
    const pos=new Float32Array(vertices*3),normals=new Float32Array(vertices*3),uv=new Float32Array(vertices*2);
    const order=vertices<65536?new Uint16Array(indices):new Uint32Array(indices);
    // Окна помнят номер своей комнаты (window-life.js).
    const life=parts[0].attributes.aLife?new Float32Array(vertices*3):null;
    let base=0,cursor=0;
    for(const part of parts){
        const a=part.attributes,count=a.position.count;
        pos.set(a.position.array,base*3);
        normals.set(a.normal.array,base*3);
        if(a.uv)uv.set(a.uv.array,base*2);
        if(life&&a.aLife)life.set(a.aLife.array,base*3);
        const src=part.index?.array;
        if(src)for(let i=0;i<src.length;i++)order[cursor++]=base+src[i];
        else for(let i=0;i<count;i++)order[cursor++]=base+i;
        base+=count;
    }
    const g=new THREE.BufferGeometry();
    g.setAttribute('position',new THREE.BufferAttribute(pos,3));
    g.setAttribute('normal',new THREE.BufferAttribute(normals,3));
    g.setAttribute('uv',new THREE.BufferAttribute(uv,2));
    if(life)g.setAttribute('aLife',new THREE.BufferAttribute(life,3));
    g.setIndex(new THREE.BufferAttribute(order,1));
    g.computeBoundingSphere();
    return g;
}

// Merge only rigid, untransformed siblings in the venue's private copy of the
// model. A shelf and its drawers then share a single draw, as do a table and
// its fittings. Leave articulated, transparent or multi-material models alone.
function batchCityFurniture(THREE,scene){
    const parts=scene.children,material=parts[0]?.material;
    if(parts.length<2||!material||material.transparent||Array.isArray(material))return;
    const identity=new THREE.Matrix4();
    for(const m of parts){
        if(!m.isMesh||m.isSkinnedMesh||m.isInstancedMesh||m.material!==material||m.children.length||
            !m.visible||m.morphTargetInfluences||!m.matrix.equals(identity))return;
        const g=m.geometry,a=g.attributes;
        if(g.groups.length||!a.position||!a.normal||!a.uv||Object.keys(a).length!==3||
            Object.values(a).some(v=>v.isInterleavedBufferAttribute||!(v.array instanceof Float32Array)))return;
    }
    const joined=cityGeometry(THREE,parts.map(m=>m.geometry));
    parts[0].geometry=joined;
    scene.remove(...parts.slice(1));
}

// Street and interior batches are fixed until the layout changes.
// Keep visible instances in original order (glass blending and editor picks).
// `whole` — boxes of the entire things (a locker is a body, feet and a front), so that inWay
// takes away all the parts or none. Invisible ones stay in the buffer for the sun's shadow pass.
function cityInstanceFilter(THREE,mesh,parentMatrix,whole){
    const n=mesh.count,matrices=mesh.instanceMatrix,source=matrices.array.slice();
    const ids=mesh.userData.ids?.slice(),mask=new Uint8Array(n).fill(1);
    const matrix=new THREE.Matrix4(),bounds=[];
    if(!mesh.geometry.boundingBox)mesh.geometry.computeBoundingBox();
    for(let i=0;i<n;i++){
        mesh.getMatrixAt(i,matrix);
        if(parentMatrix)matrix.premultiply(parentMatrix);
        bounds.push(mesh.geometry.boundingBox.clone().applyMatrix4(matrix).expandByScalar(.002));
    }
    let visible=n;
    mesh.onBeforeShadow=()=>{mesh.count=n;};
    mesh.onAfterShadow=()=>{mesh.count=visible;};
    matrices.setUsage(THREE.DynamicDrawUsage);
    return function select(frustum,inWay){
        let changed=false,total=0;
        for(let i=0;i<n;i++){
            const show=(!frustum||frustum.intersectsBox(bounds[i]))&&!inWay?.((whole||bounds)[i])?1:0;
            if(show!==mask[i]){changed=true;mask[i]=show;}
            total+=show;
        }
        if(!changed)return;
        let front=0,back=total;
        for(let i=0;i<n;i++){
            const dest=mask[i]?front++:back++;
            if(ids)mesh.userData.ids[dest]=ids[i];
            for(let j=0;j<16;j++)matrices.array[dest*16+j]=source[i*16+j];
        }
        matrices.needsUpdate=true;
        mesh.count=visible=total;
    };
}

// Inside a shop its front wall is hidden and the camera stands in the street: a pole, a road
// sign or the parcel locker between them would cover the room. Low things (benches, bins) stay.
function cityFrontCut(P,o,base,eye){
    const [,depth]=P.rot(eye.x-o.x,eye.z-o.z,-o.r);
    if(depth<o.d/2)return null;
    return box=>{
        if(box.max.y-base<1.15)return false;
        const [u,v]=P.rot((box.min.x+box.max.x)/2-o.x,(box.min.z+box.max.z)/2-o.z,-o.r);
        return v>o.d/2&&v<depth+1.5&&Math.abs(u)<o.w/2+2;
    };
}

// Bring the far plane of a view frustum closer: past the fog nothing small can be seen.
function cityFogFrustum(frustum,camera,limit){
    if(limit<camera.far)frustum.planes[4].constant-=camera.far-limit;
    return frustum;
}

// What can stand between the camera and the resident, in building coordinates.
// The eaves overhang the walls, so the roof is a box of its own: a resident at
// the door is under the eaves, not inside the house.
function cityFacadeBoxes(THREE,o,roof){
    const box=(out,from,to)=>new THREE.Box3(new THREE.Vector3(-o.w/2-out,from,-o.d/2-out),new THREE.Vector3(o.w/2+out,to,o.d/2+out));
    return roof?[box(0,0,o.h),box(roof.eave,o.h,roof.peak)]:[box(0,0,o.h+.21)];
}

// Only a venue's unbroken back wall is an occluder. Side windows, open doors,
// GLB silhouettes, hidden roofs and the editor must never block the view.
function cityWallMask(THREE){
    const edges=Array.from({length:4},()=>new THREE.Plane());
    const corners=edges.map(()=>new THREE.Vector3()),rays=edges.map(()=>new THREE.Vector3());
    const back=new THREE.Plane(),centre=new THREE.Vector3(),normal=new THREE.Vector3(),min=new THREE.Vector3();
    const sides=[];
    let enabled=false;
    function update(camera,room){
        enabled=false;
        if(!room||!camera.isPerspectiveCamera)return;
        const {item:o,base}=room,eye=camera.position;
        const c=Math.cos(o.r),s=Math.sin(o.r),depth=-o.d/2+.24;
        centre.set(o.x+s*depth,base+o.h/2,o.z+c*depth);
        normal.set(-s,0,-c);
        back.setFromNormalAndCoplanarPoint(normal,centre);
        const width=o.w/2-.05,height=o.h/2-.05;
        for(let i=0;i<4;i++){
            const u=i===0||i===3?-1:1,v=i<2?-1:1;
            corners[i].set(centre.x+u*c*width,centre.y+v*height,centre.z-u*s*width);
            rays[i].set(u,v,-1).unproject(camera);
            // Even the nearest corner of the clipped view must be in front.
            if(back.distanceToPoint(rays[i])>=-.02)return;
        }
        if(back.distanceToPoint(eye)>=-.02)return;
        sides.length=0;
        for(let i=0;i<4;i++){
            const plane=edges[i].setFromCoplanarPoints(eye,corners[i],corners[(i+1)%4]);
            if(plane.distanceToPoint(centre)<0)plane.negate();
            // In portrait mode the sides of the wall often extend off screen.
            // A half-space containing every viewing ray needn't constrain the box.
            if(rays.some(p=>plane.distanceToPoint(p)<.00001))sides.push(plane);
        }
        enabled=true;
    }
    function beyond(plane,b){
        const n=plane.normal;
        min.set(n.x>0?b.min.x:b.max.x,n.y>0?b.min.y:b.max.y,n.z>0?b.min.z:b.max.z);
        return plane.distanceToPoint(min)>.02;
    }
    function covers(box){
        if(!enabled||!beyond(back,box))return false;
        for(const side of sides)if(!beyond(side,box))return false;
        return true;
    }
    return {update,covers};
}

// Only collect rigid leaves. Parent visibility (including the camera's cutaway)
// remains under city.js control. Layout changes create new selectors with the
// new transforms. A shared GLB keeps a separate world box for each placement.
// These rigid leaves may be drawn by a static-merge.js batch (city.js). A merged
// part stays visible here; the batch draws it only while its building is shown.
const cityViewParts=new WeakSet();
globalThis.cityViewParts=cityViewParts;
function cityStaticView(THREE,root,skip){
    root.updateWorldMatrix(true,true);
    const parts=[];
    function record(m){
        if(m===skip||m.userData.sliding||!m.visible||m.isSkinnedMesh||m.isInstancedMesh||m.morphTargetInfluences)return;
        if(m.isMesh&&!m.children.length){
            const g=m.geometry;
            if(!g.boundingBox)g.computeBoundingBox();
            parts.push({m,box:g.boundingBox.clone().applyMatrix4(m.matrixWorld).expandByScalar(.01)});
            cityViewParts.add(m);
        }
        for(const child of m.children)record(child);
    }
    record(root);
    const merged=globalThis.StaticMerge?.merged;
    return function select(frustum,mask,shadow){
        for(const {m,box} of parts){
            if(merged?.(m))continue;
            m.visible=!frustum||(frustum.intersectsBox(box)&&!mask.covers(box))||
                !!(shadow&&m.castShadow&&shadow.intersectsBox(box));
        }
    };
}

// The display model may have changed in a future catalogue. Fall back to the
// normal clone path for anything other than one rigid, opaque draw.
function instanceCityShelves(THREE,inside,props,{scene,size}){
    const part=scene.children[0];
    if(props.length<2||scene.children.length!==1||!part.isMesh||part.isSkinnedMesh||part.isInstancedMesh||
        part.children.length||part.morphTargetInfluences||!part.visible||Array.isArray(part.material)||part.material.transparent)return false;
    scene.updateMatrixWorld(true);
    const batch=new THREE.InstancedMesh(part.geometry,part.material,props.length),holder=new THREE.Object3D();
    for(const [i,a] of props.entries()){
        const swap=Math.abs(Math.sin(a.r))>.5;
        holder.position.set(a.x,0,a.z);holder.rotation.y=a.r;
        holder.scale.set((swap?a.d:a.w)/size.x,a.h/size.y,(swap?a.w:a.d)/size.z);
        holder.updateMatrix();
        batch.setMatrixAt(i,holder.matrix.multiply(part.matrixWorld));
    }
    batch.userData.sharedGeo=true;
    batch.castShadow=part.castShadow;batch.receiveShadow=part.receiveShadow;
    batch.computeBoundingSphere();inside.add(batch);
    return batch;
}
