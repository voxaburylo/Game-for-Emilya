'use strict';
// Only triangle indices change at a distance. Skin weights, expressions,
// materials, animation tracks and the contact points stay on the same mesh.
const ResidentLOD=(()=>{
    const cache=new Map();
    function load(id){
        if(!['resident','lina','mark','ilya','elina','elina-rumi'].includes(id))return null;
        if(!cache.has(id)){
            const pending=fetch('models/'+id+'-lod.bin?v=2')
                .then(r=>r.ok?r.arrayBuffer():null).catch(()=>null);
            cache.set(id,pending);
        }
        return cache.get(id);
    }
    function attach(scene,anchor,height,buffer){
        if(!buffer)return;
        const data=new DataView(buffer),parts=new Map();
        for(let at=0;at<data.byteLength;){
            if(at+16>data.byteLength)return;
            const vertices=data.getUint32(at,true),original=data.getUint32(at+4,true);
            const key=data.getUint32(at+8,true),count=data.getUint32(at+12,true);
            at+=16;
            if(!count||count%3||count>=original||at+count*2>data.byteLength)return;
            const indices=new Uint16Array(buffer,at,count);
            parts.set(key,{vertices,original,indices});
            at+=count*2;
        }
        const point=new THREE.Vector3();
        scene.traverse(mesh=>{
            if(!mesh.isSkinnedMesh||mesh.onBeforeRender!==THREE.Object3D.prototype.onBeforeRender)return;
            const g=mesh.geometry,index=g.index;
            if(!index||g.drawRange.count!==Infinity||index.count<900||g.groups.length)return;
            // The wardrobe may have cut away covered skin or removed a veil.
            // A stale list must never put those triangles back.
            let key=0;
            for(const i of index.array)key=(Math.imul(key,31)+i)>>>0;
            const part=parts.get(key);
            if(!part||part.original!==index.count||part.vertices!==g.attributes.position.count)return;
            const small=part.indices;
            for(const i of small)if(i>=part.vertices)return;
            const full=index.count;
            const both=new Uint16Array(full+small.length);
            both.set(index.array);both.set(small,full);
            // Release the previous GPU index if the optional list arrived after the first frame.
            g.dispose();
            g.setIndex(new THREE.BufferAttribute(both,1));
            g.setDrawRange(0,full);
            let distant=false;
            mesh.onBeforeRender=(renderer,scene,camera)=>{
                const depth=camera.isOrthographicCamera?1:Math.max(.05,
                    -point.setFromMatrixPosition(anchor.matrixWorld).applyMatrix4(camera.matrixWorldInverse).z);
                const pixels=renderer.domElement.height*camera.projectionMatrix.elements[5]*height/(2*depth);
                // Hysteresis prevents toggling while the camera follows a walk cycle.
                distant=pixels<(distant?190:155);
                g.setDrawRange(distant?full:0,distant?small.length:full);
            };

        });
    }
    return {load,attach};
})();
