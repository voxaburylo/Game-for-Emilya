'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {THREE:T,context:c}=require('../tools/actor-harness');
const V=T.Vector3;
for(const id of ['lina','ilya','mark','resident']){
    test('Чёлка оставляет обе радужки видимыми при взгляде прямо и под углом — '+id,async()=>{
        const {scene}=await new T.GLTFLoader().loadAsync('models/'+id+'.glb');
        c.refineResident(scene,id);
        let hair,eyes;
        scene.traverse(m=>{
            if(!m.isSkinnedMesh)return;
            const g=m.geometry,uv=g.attributes.uv;
            if(g.userData.irisTile)eyes=g;
            if(uv.getX(0)<.5&&uv.getY(0)>.5)hair=g;
        });
        const {position:p,uv,normal:n,skinWeight:w}=hair.attributes;
        const before=p.array.slice(),st=uv.array.slice(),idx=hair.index.array.slice(),weights=w.array.slice();
        c.finishResidentCards(scene);
        const surface=new T.Mesh(hair,new T.MeshBasicMaterial({side:T.DoubleSide}));
        const ray=new T.Raycaster();
        const ep=eyes.attributes.position;
        let samples=0,blocked=0;
        for(const side of [-1,1]){
            const eye=new T.Box3();
            for(let i=0;i<ep.count;i++)if(side*ep.getX(i)>0)eye.expandByPoint(new V().fromBufferAttribute(ep,i));
            const center=eye.getCenter(new V());center.z=eye.max.z;
            for(const angle of [-.42,0,.42])for(const h of [-.0025,0,.0025])for(const x of [-.004,0,.004]){
                const from=center.clone().add(new V(x,h,0));
                ray.set(from,new V(Math.sin(angle),.09,Math.cos(angle)).normalize());
                samples++;
                if(ray.intersectObject(surface).length)blocked++;
            }
        }
        console.log(id,'blocked',blocked,'/',samples);
        assert.equal(blocked,0);
        assert.deepEqual(w.array,weights);assert.deepEqual(hair.index.array,idx);assert.deepEqual(uv.array,st);
        const once=p.array.slice();c.finishResidentCards(scene);assert.deepEqual(p.array,once);
        for(let i=0;i<p.count;i++){
            const point=new V().fromBufferAttribute(p,i),base=new V().fromArray(before,i*3);
            assert.ok(point.distanceTo(base)<.057);
            assert.ok(Math.abs(new V().fromBufferAttribute(n,i).length()-1)<.003);
        }
    });
}
