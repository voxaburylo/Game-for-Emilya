'use strict';
// Only triangle indices change at a distance. Skin weights, expressions,
// materials, animation tracks and the contact points stay on the same mesh.
// The body comes with a prepared list (models/<id>-lod.bin). Hair, hats,
// clothes and the refined skin get theirs from meshoptimizer
// (vendor/meshopt-simplifier.js, MIT) when the person is built.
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
    const plain=THREE.Object3D.prototype.onBeforeRender;
    // One answer per person, from the player's camera. The sun's shadow pass
    // passes that camera too, so a person seen far away also casts a light shadow.
    const point=new THREE.Vector3(),sphere=new THREE.Sphere(),frustum=new THREE.Frustum(),matrix=new THREE.Matrix4(),seen={camera:null,frame:-1};
    function inside(renderer,camera,radius){
        const frame=renderer.info?renderer.info.render.frame:NaN;
        if(seen.camera!==camera||seen.frame!==frame){
            seen.camera=camera;seen.frame=frame;
            frustum.setFromProjectionMatrix(matrix.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
        }
        return frustum.intersectsSphere(sphere.set(point.setFromMatrixPosition(sphere.anchor.matrixWorld),radius));
    }
    // Answers: 0 full, 1 light, 2 nothing (out of the player's view; the
    // shadow pass still gets the light list, so shadows on screen stay).
    function judge(anchor,height){
        const view={distant:false,hidden:false};
        anchor.userData.lodView=view;
        const decide=(renderer,camera,shadow)=>{
            if(typeof api.force==='boolean'){view.hidden=false;return (view.distant=api.force)?1:0;}
            if(!camera||camera.isOrthographicCamera)return view.distant||view.hidden?1:0;
            sphere.anchor=anchor;
            view.hidden=!inside(renderer,camera,height*.75);
            if(view.hidden)return shadow?1:2;
            // В толпе (net-crowd.js) полных людей немного, остальные лёгкие и вблизи.
            if(anchor.userData.lodLight){view.distant=true;return 1;}
            const depth=Math.max(.05,-point.setFromMatrixPosition(anchor.matrixWorld).applyMatrix4(camera.matrixWorldInverse).z);
            const pixels=renderer.domElement.height*camera.projectionMatrix.elements[5]*height/(2*depth);
            // Hysteresis prevents toggling while the camera follows a walk cycle.
            view.distant=pixels<(view.distant?190:155);
            return view.distant?1:0;
        };
        return decide;
    }
    // Append the light list after the existing indices. Ranges that other
    // code already uses stay valid. A geometry may be shared by several
    // people, so each mesh sets the range right before its own draw.
    const swapped=new WeakMap();
    function extend(g,small){
        const index=g.index,start=index.count;
        const both=new (start+small.length>65535||index.array instanceof Uint32Array?Uint32Array:Uint16Array)(start+small.length);
        both.set(index.array);both.set(small,start);
        const range=g.drawRange,count=range.count;
        const lists={attribute:new THREE.BufferAttribute(both,1),start,length:small.length};
        swapped.set(g,lists);
        // Release the previous GPU index if the list arrived after the first frame.
        g.dispose();
        g.setIndex(lists.attribute);
        g.setDrawRange(range.start,count===Infinity?start:count);
        return lists;
    }
    // Close up the mesh keeps doing what it did before (resident-surface.js
    // switches the head detail); far away it draws the light list.
    function hook(mesh,lists,decide){
        if(mesh.onBeforeRender.lod)return;
        const g=mesh.geometry,{attribute,start,length}=lists;
        const before=mesh.onBeforeRender,shadow=mesh.onBeforeShadow;
        const full=()=>g.setDrawRange(0,start);
        const near=before===plain?full:before,nearShadow=before===plain?full:shadow;
        function pick(close,shadowPass,renderer,camera,args){
            // The wardrobe replaced the index: let the mesh draw what it holds now.
            if(g.index!==attribute){
                mesh.onBeforeRender=before;mesh.onBeforeShadow=shadow;
                if(before===plain)g.setDrawRange(0,Infinity);
                return;
            }
            const level=decide(renderer,camera,shadowPass);
            if(level===2)g.setDrawRange(0,0);
            else if(level===1)g.setDrawRange(start,length);
            else close.apply(mesh,args);
        }
        mesh.onBeforeRender=function(renderer,scene,camera){pick(near,false,renderer,camera,arguments);};
        mesh.onBeforeShadow=function(renderer,object,camera){pick(nearShadow,true,renderer,camera,arguments);};
        mesh.onBeforeRender.lod=true;
    }
    function attach(scene,anchor,height,buffer){
        const decide=judge(anchor,height);
        const parts=new Map();
        if(buffer){
            const data=new DataView(buffer);
            for(let at=0;at<data.byteLength;){
                if(at+16>data.byteLength)break;
                const vertices=data.getUint32(at,true),original=data.getUint32(at+4,true);
                const key=data.getUint32(at+8,true),count=data.getUint32(at+12,true);
                at+=16;
                if(!count||count%3||count>=original||at+count*2>data.byteLength)break;
                const indices=new Uint16Array(buffer,at,count);
                parts.set(key,{vertices,original,indices});
                at+=count*2;
            }
        }
        scene.traverse(mesh=>{
            if(!mesh.isSkinnedMesh||mesh.onBeforeRender!==plain)return;
            const g=mesh.geometry,index=g.index;
            if(swapped.has(g)){hook(mesh,swapped.get(g),decide);return;}
            if(!index||g.drawRange.count!==Infinity||index.count<900||g.groups.length)return;
            // The wardrobe may have cut away covered skin or removed a veil.
            // A stale list must never put those triangles back.
            let key=0;
            for(const i of index.array)key=(Math.imul(key,31)+i)>>>0;
            const part=parts.get(key);
            if(!part||part.original!==index.count||part.vertices!==g.attributes.position.count)return;
            const small=part.indices;
            for(const i of small)if(i>=part.vertices)return;
            hook(mesh,extend(g,small),decide);
        });
        rest(scene,decide);
    }
    function positions(attribute){
        if(attribute.isBufferAttribute&&attribute.array instanceof Float32Array&&attribute.itemSize===3&&!attribute.normalized)return attribute.array;
        const out=new Float32Array(attribute.count*3);
        for(let i=0;i<attribute.count;i++){out[i*3]=attribute.getX(i);out[i*3+1]=attribute.getY(i);out[i*3+2]=attribute.getZ(i);}
        return out;
    }
    // Indices [0, end) simplified to about a fifth. Error is relative to the
    // piece's size: 2% of a hair cap is a few millimetres, under a pixel far away.
    function reduce(g,end){
        try{
            const source=g.index.array.subarray(0,end);
            const target=Math.max(3,Math.floor(end*.2/3)*3);
            const [small]=MeshoptSimplifier.simplify(source,positions(g.attributes.position),3,target,.02,['LockBorder']);
            if(small.length&&small.length<end*.7)return small;
        }catch(e){console.warn('lod',e);}
        return null;
    }
    // Everything without a prepared list: the hair cap (up to 12 000 triangles),
    // hats, braids, clothes and the refined skin.
    function rest(scene,decide){
        const ready=typeof MeshoptSimplifier!=='undefined'&&MeshoptSimplifier.supported?MeshoptSimplifier.ready:null;
        const pieces=[];
        scene.traverse(mesh=>{
            if(!mesh.isMesh||mesh.onBeforeRender.lod)return;
            const g=mesh.geometry;
            if(mesh.isInstancedMesh){
                // Curls: hundreds of beads a centimetre across. The cap under them stays.
                if(mesh.count<24||mesh.onBeforeRender!==plain)return;
                const all=g.drawRange.count;
                mesh.onBeforeRender=(renderer,s,camera)=>g.setDrawRange(0,decide(renderer,camera)?0:all);
                mesh.onBeforeShadow=(renderer,o,camera)=>g.setDrawRange(0,decide(renderer,camera,true)?0:all);
                mesh.onBeforeRender.lod=true;
                return;
            }
            if(!g.index||g.groups.length||!g.attributes.position)return;
            if(swapped.has(g)){hook(mesh,swapped.get(g),decide);return;}
            // The refined skin keeps its near/far head switch; a third,
            // lighter level goes after it.
            const coarse=g.userData.coarse;
            if(mesh.onBeforeRender!==plain&&!coarse)return;
            if(mesh.onBeforeRender===plain&&g.drawRange.count!==Infinity)return;
            if((coarse||g.index.count)<1200)return;
            pieces.push(mesh);
        });
        if(!ready||!pieces.length)return;
        ready.then(()=>{
            for(const mesh of pieces){
                const g=mesh.geometry;
                if(!g.index||mesh.onBeforeRender.lod)continue;
                let lists=swapped.get(g);
                if(!lists){
                    const small=reduce(g,g.userData.coarse||g.index.count);
                    if(!small)continue;
                    lists=extend(g,small);
                }
                hook(mesh,lists,decide);
            }
        });
    }
    // force: true/false shows every person light/full (checks and screenshots).
    const api={load,attach,force:null};
    return api;
})();
