'use strict';

// Forest batches are direct children of the scene, in world coordinates.
// Keep the simulation's instance IDs stable (picking, birds, tree falls and
// clearing a plot). Only the buffer used during renderer.render is partitioned.
function landscapeView(THREE,shadows=true){
    const batches=new Set(),active=[];
    const frustum=new THREE.Frustum(),clip=new THREE.Matrix4(),matrix=new THREE.Matrix4();
    const lastClip=new THREE.Matrix4();
    let view=0;
    function track(mesh,type){
        const n=mesh.count,attr=mesh.instanceMatrix,g=mesh.geometry;
        // Berry bushes carry per-instance picking state in another stream.
        if(n<4||type==='wild_berry'||mesh.instanceColor||
            Object.values(g.attributes).some(a=>a.isInstancedBufferAttribute))return;
        if(!g.boundingBox)g.computeBoundingBox();
        const box=g.boundingBox.clone(),h=box.max.y-box.min.y;
        // fieldWind peaks at 1.05 * 1.38. Include trunk impact, bending
        // near the walker and vertical movement BEFORE scaling/tilting.
        const margin=type==='wild_rock'?.01:type.startsWith('forest_')?.65:.41+.24*h*h;
        box.expandByScalar(margin);
        const bounds=Array.from({length:n},()=>new THREE.Box3());
        const mask=new Uint8Array(n);
        let version=-1,lastView=-1,visible=n,packed,source;
        attr.setUsage(THREE.DynamicDrawUsage);
        function select(){
            if(!mesh.visible||!frustum.intersectsObject(mesh))return;
            // A static view still animates in the shader. The conservative
            // bounds include that motion. New chunks and edited matrices must
            // be selected even when the camera has not moved.
            if(lastView!==view||version!==attr.version)classify();
            if(visible===n)return;
            source=attr.array;
            if(visible||shadows)attr.array=packed;
            active.push(restore);
        }
        function classify(){
            const edited=version!==attr.version;
            let changed=edited,total=0;
            for(let i=0;i<n;i++){
                if(edited){
                    mesh.getMatrixAt(i,matrix);
                    bounds[i].copy(box).applyMatrix4(matrix);
                }
                const show=frustum.intersectsBox(bounds[i])?1:0;
                if(show!==mask[i])changed=true;
                mask[i]=show;total+=show;
            }
            if(changed&&(total<n||visible<n)&&(total||shadows)){
                // Preserve the original order within each part. Shadow cameras
                // see the entire buffer, including casters behind the viewer.
                if(total<n){
                    packed??=new Float32Array(attr.array.length);
                    let front=0,back=total;
                    for(let i=0;i<n;i++){
                        if(!shadows&&!mask[i])continue;
                        const dest=16*(mask[i]?front++:back++);
                        for(let j=0;j<16;j++)packed[dest+j]=attr.array[16*i+j];
                    }
                }
                attr.clearUpdateRanges();
                // Without a shadow pass no draw reads the hidden tail.
                // Switching back to the original array requires a full upload.
                if(!shadows&&total<n)attr.addUpdateRange(0,total*16);
                attr.needsUpdate=true;
            }
            version=attr.version;
            lastView=view;
            visible=total;
        }
        function restore(){
            attr.array=source;source=null;mesh.count=n;
        }
        // In Three r160 the main colour pass runs after the shadow pass.
        mesh.onBeforeRender=()=>{if(source)mesh.count=visible;};
        batches.add(select);
        mesh.addEventListener('dispose',()=>batches.delete(select));
    }
    function begin(camera){
        clip.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
        if(!view||!lastClip.equals(clip)){
            view++;lastClip.copy(clip);
            frustum.setFromProjectionMatrix(clip);
        }
        for(const select of batches)select();
    }
    function end(){
        for(const restore of active)restore();
        active.length=0;
    }
    return {track,begin,end};
}

// Terrain indices follow map rows. Trim only whole runs at either end of the
// draw, leaving the original indices and cell offsets available for digging.
// No extra draw calls, vertex buffers or index uploads on camera movement.
function trimLandscapeRows(THREE,mesh,margin){
    const clip=new THREE.Matrix4(),frustum=new THREE.Frustum(),point=new THREE.Vector3();
    const batch=3*64,boxes=[];
    let position,index,pv,iv,start,count,first,length;
    const lastClip=new THREE.Matrix4();
    mesh.onBeforeRender=(_renderer,_scene,camera)=>{
        const g=mesh.geometry,p=g.attributes.position,a=g.index,r=g.drawRange;
        const stop=Math.min(a.count,r.start+r.count);
        const edited=p!==position||a!==index||pv!==p.version||iv!==a.version||start!==r.start||count!==r.count;
        clip.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse).multiply(mesh.matrixWorld);
        if(!edited&&lastClip.equals(clip)){
            g.setDrawRange(first,length);
            return;
        }
        if(edited){
            position=p;index=a;pv=p.version;iv=a.version;start=r.start;count=r.count;
            let b=0;
            for(let i=start;i<stop;i+=batch){
                const box=boxes[b]??=new THREE.Box3();
                box.makeEmpty();
                const limit=Math.min(i+batch,stop);
                for(let j=i;j<limit;j++)box.expandByPoint(point.fromBufferAttribute(p,a.array[j]));
                box.expandByScalar(margin);
                b++;
            }
            boxes.length=b;
        }
        lastClip.copy(clip);
        frustum.setFromProjectionMatrix(clip);
        let lo=0,hi=boxes.length;
        while(lo<hi&&!frustum.intersectsBox(boxes[lo]))lo++;
        while(hi>lo&&!frustum.intersectsBox(boxes[hi-1]))hi--;
        first=Math.min(stop,start+lo*batch);
        length=Math.min(stop,start+hi*batch)-first;
        g.setDrawRange(first,length);
    };
    mesh.onAfterRender=()=>mesh.geometry.setDrawRange(start,count);
}
