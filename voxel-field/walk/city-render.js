'use strict';

// Retain face seams, UVs and normals, but reference shared vertices by index.
// The caller supplies static position/normal/uv geometry in one coordinate space.
function cityGeometry(THREE,parts){
    let vertices=0,indices=0;
    for(const part of parts){
        vertices+=part.attributes.position.count;
        indices+=part.index?.count??part.attributes.position.count;
    }
    const pos=new Float32Array(vertices*3),normals=new Float32Array(vertices*3),uv=new Float32Array(vertices*2);
    const order=vertices<65536?new Uint16Array(indices):new Uint32Array(indices);
    let base=0,cursor=0;
    for(const part of parts){
        const a=part.attributes,count=a.position.count;
        pos.set(a.position.array,base*3);
        normals.set(a.normal.array,base*3);
        if(a.uv)uv.set(a.uv.array,base*2);
        const src=part.index?.array;
        if(src)for(let i=0;i<src.length;i++)order[cursor++]=base+src[i];
        else for(let i=0;i<count;i++)order[cursor++]=base+i;
        base+=count;
    }
    const g=new THREE.BufferGeometry();
    g.setAttribute('position',new THREE.BufferAttribute(pos,3));
    g.setAttribute('normal',new THREE.BufferAttribute(normals,3));
    g.setAttribute('uv',new THREE.BufferAttribute(uv,2));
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

// All transforms in a street batch are fixed until the layout changes.
// Keep visible instances in original order (glass blending and editor picks).
// Invisible ones stay in the buffer for the sun's shadow pass.
function cityInstanceFilter(THREE,mesh){
    const n=mesh.count,matrices=mesh.instanceMatrix,source=matrices.array.slice();
    const ids=mesh.userData.ids.slice(),mask=new Uint8Array(n).fill(1);
    const matrix=new THREE.Matrix4(),bounds=[];
    if(!mesh.geometry.boundingBox)mesh.geometry.computeBoundingBox();
    for(let i=0;i<n;i++){
        mesh.getMatrixAt(i,matrix);
        bounds.push(mesh.geometry.boundingBox.clone().applyMatrix4(matrix).expandByScalar(.002));
    }
    let visible=n;
    mesh.onBeforeShadow=()=>{mesh.count=n;};
    mesh.onAfterShadow=()=>{mesh.count=visible;};
    matrices.setUsage(THREE.DynamicDrawUsage);
    return function select(frustum){
        let changed=false,total=0;
        for(let i=0;i<n;i++){
            const show=(!frustum||frustum.intersectsBox(bounds[i]))?1:0;
            if(show!==mask[i]){changed=true;mask[i]=show;}
            total+=show;
        }
        if(!changed)return;
        let front=0,back=total;
        for(let i=0;i<n;i++){
            const dest=mask[i]?front++:back++;
            mesh.userData.ids[dest]=ids[i];
            for(let j=0;j<16;j++)matrices.array[dest*16+j]=source[i*16+j];
        }
        matrices.needsUpdate=true;
        mesh.count=visible=total;
    };
}
