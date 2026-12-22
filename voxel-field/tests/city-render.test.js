'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const THREE=require('../walk/three.min.js');
const ctx=vm.createContext({Float32Array,Uint16Array,Uint32Array});
vm.runInContext(fs.readFileSync(path.join(__dirname,'../walk/city-render.js'),'utf8'),ctx);

test('Смена ракурса отбирает экземпляры, сохраняя порядок, тени и идентификаторы редактора',()=>{
    const xs=[12,-1,0,18,2.4],mesh=new THREE.InstancedMesh(new THREE.BoxGeometry(),new THREE.MeshBasicMaterial(),xs.length);
    xs.forEach((x,i)=>mesh.setMatrixAt(i,new THREE.Matrix4().makeTranslation(x,0,-5)));
    mesh.userData.ids=xs.map(x=>'id'+x);
    mesh.computeBoundingSphere();
    const filter=ctx.cityInstanceFilter(THREE,mesh);
    function frustum(x){
        const cam=new THREE.OrthographicCamera(-2,2,2,-2,.1,30);
        cam.position.x=x;cam.updateMatrixWorld();
        return new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse));
    }
    function check(expected){
        assert.equal(mesh.count,expected.length);
        const matrix=new THREE.Matrix4();
        expected.forEach((x,i)=>{
            mesh.getMatrixAt(i,matrix);
            assert.equal(matrix.elements[12],Math.fround(x));
            assert.equal(mesh.userData.ids[i],'id'+x);
        });
    }
    for(const [x,selected] of [[0,[-1,0,2.4]],[12,[12]],[30,[]],[0,[-1,0,2.4]]]){
        filter(frustum(x));check(selected);
        const version=mesh.instanceMatrix.version;
        filter(frustum(x+.01));check(selected);
        mesh.onBeforeShadow();
        check(selected.concat(xs.filter(x=>!selected.includes(x))));
        mesh.onAfterShadow();check(selected);
        assert.equal(mesh.instanceMatrix.version,version);
    }
    filter(null);check(xs);
});

test('Индексированная сборка воспроизводит все исходные треугольники, швы и нормали',()=>{
    const parts=[new THREE.BoxGeometry(),new THREE.SphereGeometry(1,12,9).translate(3,1,0),
        new THREE.IcosahedronGeometry(1,0),new THREE.CylinderGeometry()];
    const result=ctx.cityGeometry(THREE,parts);
    assert.ok(result.attributes.position.count<result.index.count*.65);
    const expanded=result.toNonIndexed();
    for(const attr of ['position','normal','uv']){
        const expected=parts.flatMap(p=>Array.from((p.index?p.toNonIndexed():p).attributes[attr].array));
        assert.deepEqual(Array.from(expanded.attributes[attr].array),expected);
    }
    const grid=new THREE.PlaneGeometry(4,4,192,192);
    const large=ctx.cityGeometry(THREE,[grid,grid]);
    assert.ok(large.index.array instanceof Uint32Array);
    assert.equal(large.index.array[grid.index.count],grid.attributes.position.count);
});

test('Объединяются только неподвижные детали с общим непрозрачным материалом',()=>{
    const scene=new THREE.Group(),mat=new THREE.MeshLambertMaterial();
    const shelf=new THREE.Mesh(new THREE.PlaneGeometry(),mat);
    const drawer=new THREE.Mesh(new THREE.PlaneGeometry(),mat);
    scene.add(shelf,drawer);
    drawer.position.x=1;scene.updateMatrixWorld(true);
    ctx.batchCityFurniture(THREE,scene);
    assert.equal(scene.children.length,2);
    drawer.position.x=0;scene.updateMatrixWorld(true);
    mat.transparent=true;
    ctx.batchCityFurniture(THREE,scene);
    assert.equal(scene.children.length,2);
    mat.transparent=false;
    ctx.batchCityFurniture(THREE,scene);
    assert.equal(scene.children.length,1);
    assert.equal(shelf.geometry.index.count,12);
});

test('За дымкой мелкие вещи не рисуются, ближние остаются',()=>{
    const cam=new THREE.PerspectiveCamera(52,.5,.12,175);cam.position.set(3,2,1);cam.rotation.y=.7;cam.updateMatrixWorld();
    const view=()=>new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse));
    const at=d=>cam.localToWorld(new THREE.Vector3(0,0,-d));
    const near=ctx.cityFogFrustum(view(),cam,75);
    for(const [d,seen] of [[1,true],[74,true],[76,false],[170,false]])assert.equal(near.containsPoint(at(d)),seen,String(d));
    assert.ok(view().containsPoint(at(170)));
    assert.ok(ctx.cityFogFrustum(view(),cam,400).containsPoint(at(170)));
});
