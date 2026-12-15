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
        // The side-swept fringe now has its own motion. Keep the original
        // 2.1 mm limit along the part and check the fringe separately below.
        if(before.z>.113&&before.x<.047&&before.y<1.701&&before.y>1.56){
            assert.ok(after.y>=before.y&&after.x<=before.x+.001);
            continue;
        }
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

for(const id of ['lina','ilya']){
    test('Пряди не перекрывают радужки спереди и при небольшом повороте — '+id,async()=>{
        const {scene}=await new THREE.GLTFLoader().loadAsync('models/'+id+'.glb');
        let hair,skin;
        scene.traverse(m=>{
            if(!m.isSkinnedMesh)return;
            const uv=m.geometry.attributes.uv;
            if(uv.getX(0)>.5)return;
            if(uv.getY(0)>.5)hair=m;else skin=m;
        });
        const g=hair.geometry,p=g.attributes.position,original=p.array.slice();
        const weights=g.attributes.skinWeight.array.slice(),count=g.index.count;
        const {position:face,uv}=skin.geometry.attributes;
        let top=0,best=Infinity;
        for(let i=0;i<uv.count;i++){
            const d=(uv.getX(i)*2048-854)**2+(uv.getY(i)*2048-496)**2;
            if(d<best){top=i;best=d;}
        }
        const x=Math.abs(face.getX(top)),y=face.getY(top),z=face.getZ(top);
        const mm=x/28.3;
        context.refineResident(scene,id);
        assert.deepEqual(g.attributes.skinWeight.array,weights);
        assert.equal(g.index.count,count);
        const outer=new THREE.Mesh(g,new THREE.MeshBasicMaterial({side:THREE.DoubleSide}));
        for(const side of [-1,1])for(const offset of [-4,0,4])for(const yaw of [-.24,0,.24]){
            const origin=new THREE.Vector3(side*x+offset*mm,y-4*mm,z);
            const ray=new THREE.Raycaster(origin,new THREE.Vector3(yaw,.03,1).normalize());
            assert.equal(ray.intersectObject(outer).length,0,'Чёлка закрывает глаз');
        }
        // No card behind the temple or under the chin should move with the front locks.
        for(let i=0;i<p.count;i++){
            const before=new THREE.Vector3().fromArray(original,i*3);
            const after=new THREE.Vector3().fromBufferAttribute(p,i);
            const delta=before.distanceTo(after);
            assert.ok(delta<(id==='ilya'?26:43)*mm);
            if(before.z<z-.095||before.y<y-.113)assert.equal(delta,0);
        }
    });
}
