'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const THREE=require('../walk/three.min.js');
const ctx=vm.createContext({});
vm.runInContext(fs.readFileSync(path.join(__dirname,'../walk/city-render.js'),'utf8'),ctx);

function setup(r=0){
    const item={x:46,z:-3.5,w:10,d:9,h:6.4,r};
    const base=9.45,room={item,base};
    const point=(x,y,z)=>new THREE.Vector3(x,y,z).applyAxisAngle(new THREE.Vector3(0,1,0),r).add(new THREE.Vector3(item.x,base,item.z));
    const camera=new THREE.PerspectiveCamera(52,.53,.1,200);
    const mask=ctx.cityWallMask(THREE);
    function aim(x,y,z){
        camera.position.copy(point(x,y,z));camera.lookAt(point(0,1,-1));camera.updateMatrixWorld();
        mask.update(camera,room);
    }
    aim(0,4.65,7.7);
    const box=(x,y,z,w=.8)=>new THREE.Box3().setFromCenterAndSize(point(x,y,z),new THREE.Vector3(w,w,w));
    return {mask,camera,aim,box,room,point};
}

test('Глухая стена закрывает дальний дом, но оставляет видимыми крышу над ней и предметы перед ней',()=>{
    for(const r of [0,.71,Math.PI/2,Math.PI]){
        const {mask,camera,aim,box,room,point}=setup(r);
        assert.ok(mask.covers(box(0,4,-25,5)));
        camera.lookAt(point(0,4.65,-1));camera.updateMatrixWorld();mask.update(camera,room);
        assert.ok(!mask.covers(box(0,11,-25,4)));
        assert.ok(!mask.covers(box(0,2,-3)));
        assert.ok(!mask.covers(box(0,2,-4.5)));
        camera.aspect=2;camera.updateProjectionMatrix();mask.update(camera,room);
        assert.ok(!mask.covers(box(14,2,-11,1)));
        aim(0,2,-5);
        assert.ok(!mask.covers(box(0,2,-24)));
        aim(0,2,-4.22);camera.lookAt(point(0,2,-9));camera.updateMatrixWorld();mask.update(camera,room);
        assert.ok(!mask.covers(box(0,2,-24)));
        mask.update(camera,null);
        assert.ok(!mask.covers(box(0,2,-25)));
    }
});

test('Невидимый для камеры дом остаётся в тенях и возвращается в редакторе',()=>{
    const {mask,point}=setup();
    const model=new THREE.Group(),m=new THREE.Mesh(new THREE.BoxGeometry(),new THREE.MeshLambertMaterial());
    model.position.copy(point(0,3,-24));model.add(m);m.castShadow=true;
    const select=ctx.cityStaticView(THREE,model);
    const all={intersectsBox:()=>true},none={intersectsBox:()=>false};
    select(all,mask,null);assert.ok(!m.visible);
    select(all,mask,all);assert.ok(m.visible);
    select(all,mask,none);assert.ok(!m.visible);
    select(null,mask,null);assert.ok(m.visible);
    select(none,mask,null);assert.ok(!m.visible);
    select(null,mask,null);assert.ok(m.visible);
});

test('Стеллажи сохраняют поворот, масштаб и смещение модели в одном вызове',()=>{
    const scene=new THREE.Group(),inside=new THREE.Group();
    const part=new THREE.Mesh(new THREE.BoxGeometry(1,2,3),new THREE.MeshLambertMaterial());
    part.position.set(.2,1,0);
    scene.position.set(-.2,0,0);scene.add(part);
    const data={scene,size:new THREE.Vector3(1,2,3)};
    const props=[{x:2,z:3,r:Math.PI/2,w:2.3,h:2.1,d:.6},{x:-1,z:4,r:Math.PI,w:.65,h:1.54,d:1.7}];
    assert.ok(ctx.instanceCityShelves(THREE,inside,props,data));
    const [batch]=inside.children;
    assert.ok(batch.isInstancedMesh&&batch.userData.sharedGeo);
    assert.equal(batch.count,2);
    assert.equal(batch.geometry,part.geometry);
    for(const [i,a] of props.entries()){
        const matrix=new THREE.Matrix4();
        batch.getMatrixAt(i,matrix);
        const box=new THREE.Box3().setFromBufferAttribute(part.geometry.attributes.position).applyMatrix4(matrix);
        assert.ok(box.getSize(new THREE.Vector3()).distanceTo(new THREE.Vector3(a.w,a.h,a.d))<1e-5);
        assert.ok(box.getCenter(new THREE.Vector3()).distanceTo(new THREE.Vector3(a.x,a.h/2,a.z))<1e-5);
    }
    part.material.transparent=true;
    assert.ok(!ctx.instanceCityShelves(THREE,inside,props,data));
    assert.equal(inside.children.length,1);
});

test('Маска не пропускает ни один видимый через край луч, в том числе у повёрнутой стены',()=>{
    for(const r of [.4,-1.25,Math.PI]){
        const {camera,mask,aim,point}=setup(r);
        for(const [x,y,z] of [[0,3,6],[4,9,13],[-9,1,3],[13,3,-3]]){
            aim(x,y,z);
            const wall=new THREE.Plane().setFromCoplanarPoints(point(-5,0,-4.26),point(5,0,-4.26),point(0,6.4,-4.26));
            for(let i=-5;i<=5;i++)for(let j=-6;j<=6;j++){
                const ray=new THREE.Raycaster();
                ray.setFromCamera(new THREE.Vector2(i/5,j/6),camera);
                const hit=ray.ray.intersectPlane(wall,new THREE.Vector3());
                const sample=ray.ray.at(40,new THREE.Vector3());
                if(!mask.covers(new THREE.Box3().setFromCenterAndSize(sample,new THREE.Vector3(.01,.01,.01))))continue;
                assert.ok(hit&&hit.distanceTo(camera.position)<40);
                const local=hit.sub(point(0,0,0)).applyAxisAngle(new THREE.Vector3(0,1,0),-r);
                assert.ok(Math.abs(local.x)<5&&local.y>0&&local.y<6.4);
            }
        }
    }
});

test('У полок повёрнутого магазина проверяется положение в мире, а не в зале',()=>{
    const mesh=new THREE.InstancedMesh(new THREE.BoxGeometry(),new THREE.MeshBasicMaterial(),2);
    mesh.setMatrixAt(0,new THREE.Matrix4().makeTranslation(3,0,0));
    mesh.setMatrixAt(1,new THREE.Matrix4().makeTranslation(-3,0,0));
    const transform=new THREE.Matrix4().makeRotationY(Math.PI/2).setPosition(46,9,-3);
    const select=ctx.cityInstanceFilter(THREE,mesh,transform);
    select({intersectsBox:b=>b.containsPoint(new THREE.Vector3(46,9,0))});
    const matrix=new THREE.Matrix4();
    mesh.getMatrixAt(0,matrix);
    assert.equal(mesh.count,1);assert.equal(matrix.elements[12],-3);
    mesh.onBeforeShadow();assert.equal(mesh.count,2);
    mesh.onAfterShadow();assert.equal(mesh.count,1);
    select(null);assert.equal(mesh.count,2);
});
