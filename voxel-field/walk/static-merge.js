'use strict';
// Склейка неподвижных кусков одного материала (дороги, тротуары, бордюры) в
// несколько больших сеток. Каждый кусок видеокарта рисует отдельным вызовом;
// на планшете в городе их было 800–1900 за кадр (чёрный ящик 22.12).
// Исходные куски остаются на месте (выбор касанием, освобождение памяти,
// перестройка дорог работают как раньше), только скрываются: рисуется копия.
// Копии разбиты на клетки по cell метров, чтобы далёкое по-прежнему
// отсекалось за кадром.
(function(){
function createStaticMerge(THREE,source,{scene,cell=120,min=2,name}={}){
    const out=new THREE.Group();out.name=name||(source.name+'-merged');
    out.matrixAutoUpdate=false;(scene||source.parent).add(out);
    let mine=new Set();          // исходники, которые скрыли мы
    const inv=new THREE.Matrix4(),m=new THREE.Matrix4(),nm=new THREE.Matrix3(),v=new THREE.Vector3(),c=new THREE.Vector3();
    function shown(o){for(let p=o;p&&p!==source;p=p.parent)if(!p.visible&&!(p===o&&mine.has(o)))return false;return true;}
    function fits(o){
        if(!o.isMesh||o.isInstancedMesh||o.isSkinnedMesh||o.morphTargetInfluences)return false;
        if(Array.isArray(o.material)||!o.material||o.userData.sharedGeo||o.userData.noMerge)return false;
        const g=o.geometry;if(!g?.attributes?.position||g.groups.length>1||g.morphAttributes&&Object.keys(g.morphAttributes).length)return false;
        if(Object.values(g.attributes).some(a=>a.isInterleavedBufferAttribute))return false;
        if(g.drawRange.start!==0||g.drawRange.count!==Infinity)return false;
        return !o.onBeforeRender||o.onBeforeRender===THREE.Object3D.prototype.onBeforeRender;
    }
    function clear(){
        for(const o of mine)o.visible=true;
        mine=new Set();
        for(const k of [...out.children]){out.remove(k);k.geometry.dispose();}
    }
    function rebuild(){
        clear();
        source.updateMatrixWorld(true);
        inv.copy(source.matrixWorld).invert();
        out.matrix.copy(source.matrixWorld);out.matrixWorldNeedsUpdate=true;
        const bins=new Map();
        source.traverse(o=>{
            if(!fits(o)||!shown(o))return;
            const g=o.geometry,names=Object.keys(g.attributes).sort();
            const sig=names.map(n=>n+g.attributes[n].itemSize+(g.attributes[n].normalized?'n':'')+(g.attributes[n].array.constructor.name)).join();
            m.multiplyMatrices(inv,o.matrixWorld);
            if(!g.boundingSphere)g.computeBoundingSphere();
            c.copy(g.boundingSphere.center).applyMatrix4(m);
            const key=[o.material.uuid,o.castShadow,o.receiveShadow,o.renderOrder,o.frustumCulled,m.determinant()<0,sig,Math.floor(c.x/cell),Math.floor(c.z/cell)].join('|');
            if(!bins.has(key))bins.set(key,[]);
            bins.get(key).push({o,m:m.clone(),names});
        });
        for(const list of bins.values()){
            if(list.length<min)continue;
            const first=list[0].o,names=list[0].names;
            let verts=0,ids=0;
            for(const {o} of list){const g=o.geometry,n=g.attributes.position.count;verts+=n;ids+=g.index?g.index.count:n;}
            const geo=new THREE.BufferGeometry(),arrays={};
            for(const n of names){const a=first.geometry.attributes[n];arrays[n]=new (a.array.constructor)(verts*a.itemSize);}
            const index=new (verts>65535?Uint32Array:Uint16Array)(ids);
            let base=0,io=0;
            for(const {o,m:mx} of list){
                const g=o.geometry,n=g.attributes.position.count;
                nm.getNormalMatrix(mx);
                for(const name of names){
                    const a=g.attributes[name],s=a.itemSize,dst=arrays[name];
                    if(name==='position'){for(let i=0;i<n;i++){v.fromBufferAttribute(a,i).applyMatrix4(mx);dst[(base+i)*3]=v.x;dst[(base+i)*3+1]=v.y;dst[(base+i)*3+2]=v.z;}}
                    else if(name==='normal'){for(let i=0;i<n;i++){v.fromBufferAttribute(a,i).applyMatrix3(nm).normalize();dst[(base+i)*3]=v.x;dst[(base+i)*3+1]=v.y;dst[(base+i)*3+2]=v.z;}}
                    else if(name==='tangent'){for(let i=0;i<n;i++){v.set(a.getX(i),a.getY(i),a.getZ(i)).transformDirection(mx);const j=(base+i)*4;dst[j]=v.x;dst[j+1]=v.y;dst[j+2]=v.z;dst[j+3]=a.getW(i);}}
                    else dst.set(a.array.subarray(0,n*s),base*s);
                }
                if(g.index)for(let i=0;i<g.index.count;i++)index[io++]=g.index.getX(i)+base;
                else for(let i=0;i<n;i++)index[io++]=base+i;
                base+=n;
            }
            for(const n of names){const a=first.geometry.attributes[n];geo.setAttribute(n,new THREE.BufferAttribute(arrays[n],a.itemSize,a.normalized));}
            geo.setIndex(new THREE.BufferAttribute(index,1));
            geo.computeBoundingSphere();geo.computeBoundingBox();
            const mesh=new THREE.Mesh(geo,first.material);
            mesh.name='merged-'+(first.material.name||first.material.type);
            mesh.castShadow=first.castShadow;mesh.receiveShadow=first.receiveShadow;mesh.renderOrder=first.renderOrder;mesh.frustumCulled=first.frustumCulled;
            mesh.matrixAutoUpdate=false;mesh.updateMatrix();
            out.add(mesh);
            for(const {o} of list){o.visible=false;mine.add(o);}
        }
        out.updateMatrixWorld(true);
        return out.children.length;
    }
    let timer=0;
    function later(ms=0){clearTimeout(timer);timer=setTimeout(rebuild,ms);}
    function dispose(){clearTimeout(timer);clear();out.removeFromParent();}
    return {group:out,rebuild,later,dispose,get hidden(){return mine.size;}};
}
const api={create:createStaticMerge};
if(typeof module!=='undefined')module.exports=api;
globalThis.StaticMerge=api;
})();
