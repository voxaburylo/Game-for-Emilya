'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {THREE,context}=require('../tools/actor-harness');

test('Лоб Ильи не пересекает пробор крупным планом',async()=>{
    const {scene}=await new THREE.GLTFLoader().loadAsync('models/ilya.glb');
    let hair,skin;
    scene.traverse(mesh=>{
        const uv=mesh.geometry?.attributes.uv;
        if(!mesh.isSkinnedMesh||uv.getX(0)>=.5)return;
        if(uv.getY(0)<.5)skin=mesh;
        else hair=mesh;
    });
    const g=hair.geometry,p=g.attributes.position,original=p.array.slice();
    const weights=g.attributes.skinWeight.array.slice();
    context.refineResident(scene,'ilya');
    skin.onBeforeRender({domElement:{height:720}},scene,new THREE.OrthographicCamera());
    // Upward rays from the hairline. Use the actual near-LOD vertices,
    // including the new ones inserted at the midpoint of long edges.
    const skull=skin.geometry.attributes.position;
    const direction=new THREE.Vector3(0,1,.9).normalize();
    const ray=new THREE.Raycaster();
    const outer=new THREE.Mesh(g,hair.material);
    let tested=0,clearance=Infinity;
    for(let i=0;i<skull.count;i++){
        const v=new THREE.Vector3().fromBufferAttribute(skull,i);
        if(v.x<.036||v.x>.044||v.y<1.71||v.y>1.727||v.z<.098)continue;
        ray.set(v.clone().addScaledVector(direction,.05),direction.clone().negate());
        const hit=ray.intersectObject(outer)[0];
        assert.ok(hit);
        tested++;
        clearance=Math.min(clearance,.05-hit.distance);
    }
    assert.ok(tested>=4);
    assert.ok(clearance>.001,'Зазор менее 1 мм — '+(clearance*1000).toFixed(2));
    assert.deepEqual(g.attributes.skinWeight.array,weights);
    for(let i=0;i<p.count;i++){
        const before=new THREE.Vector3().fromArray(original,i*3),after=new THREE.Vector3().fromBufferAttribute(p,i);
        assert.ok(before.distanceTo(after)<.0021);
        if(before.y<1.67||before.x<0)assert.ok(before.equals(after));
    }
});

for(const id of ['resident','mark','lina','ilya']){
    test('В обеих роговицах отражение расходится от зрачка и не ломается на краю радужки — '+id,async()=>{
        const {scene}=await new THREE.GLTFLoader().loadAsync('models/'+id+'.glb');
        let eyes;
        scene.traverse(mesh=>{
            if(!mesh.isSkinnedMesh)return;
            const uv=mesh.geometry.attributes.uv;
            if(uv.getX(0)>.5&&uv.getX(0)<.7&&uv.getY(0)>.5&&uv.getY(0)<.7)eyes=mesh;
        });
        const {position:p,normal:n,uv}=eyes.geometry.attributes;
        const initial=p.array.slice(),prev=n.array.slice(),atlas=uv.array.slice();
        context.refineResident(scene,id);
        assert.deepEqual(p.array,initial);
        assert.deepEqual(uv.array,atlas);
        // A 12-14 mm sphere has a continuously increasing outward slope.
        // Test the optical normals against physical distance, independently
        // of the texture orientation and of the atlas used by the model.
        for(const side of [-1,1]){
            const patch=[];
            for(let i=0;i<p.count;i++){
                if(p.getX(i)*side<=0)continue;
                const u=(uv.getX(i)-.5)*2048/(id==='resident'?384:400);
                const v=(uv.getY(i)-.5)*2048/(id==='resident'?384:400);
                const d=Math.min(Math.hypot(u-.292,v-.710),Math.hypot(u-.708,v-.298));
                if(d<.110)patch.push(i);
                if(d>.20)assert.deepEqual(n.array.slice(3*i,3*i+3),prev.slice(3*i,3*i+3));
            }
            assert.ok(patch.length>=10);
            let error=0,maxError=0;
            for(const i of patch){
                const at=new THREE.Vector3().fromBufferAttribute(n,i);
                assert.ok(Math.abs(at.length()-1)<1e-5&&at.z>.8);
                for(const j of patch){
                    const dx=p.getX(i)-p.getX(j),dy=p.getY(i)-p.getY(j);
                    const nx=n.getX(i)-n.getX(j),ny=n.getY(i)-n.getY(j);
                    const delta=Math.hypot(nx-dx/.013,ny-dy/.013);
                    error+=delta*delta;maxError=Math.max(maxError,delta);
                }
            }
            const rms=Math.sqrt(error)/patch.length;
            assert.ok(rms<.06&&maxError<.16,id+' '+side+' rms='+rms.toFixed(4)+' max='+maxError.toFixed(4));
        }
    });
}
