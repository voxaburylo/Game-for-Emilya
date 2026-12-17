'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const THREE=require('../walk/three.min.js');
const view=vm.createContext({Float32Array});
vm.runInContext(fs.readFileSync(path.join(__dirname,'../walk/landscape-view.js'),'utf8'),view);

function camera(x=0,width=2){
    const c=new THREE.OrthographicCamera(-width,width,2,-2,.1,50);
    c.position.x=x;c.updateMatrixWorld();
    return c;
}
function forest(){
    const mesh=new THREE.InstancedMesh(new THREE.BoxGeometry(),new THREE.MeshBasicMaterial(),5);
    [12,-1,0,-12,2.8].forEach((x,i)=>mesh.setMatrixAt(i,new THREE.Matrix4().makeTranslation(x,0,-5)));
    return mesh;
}
test('Лес сохраняет тени, движение кроны за краем кадра и номера деревьев для рубки',()=>{
    const filter=view.landscapeView(THREE),m=forest(),attr=m.instanceMatrix,source=attr.array,copy=source.slice();
    filter.track(m,'forest_oak');
    function draw(cam,expected){
        filter.begin(cam);
        try{
            // Full shadow pass, then the camera pass.
            assert.equal(m.count,5);
            const xs=Array.from({length:5},(_,i)=>attr.array[i*16+12]);
            assert.deepEqual([...xs].sort(),[12,-1,0,-12,Math.fround(2.8)].sort());
            m.onBeforeRender();
            assert.equal(m.count,expected.length);
            assert.deepEqual(xs.slice(0,m.count),expected);
        }finally{filter.end();}
        assert.equal(attr.array,source);
        assert.deepEqual(source,copy);
        assert.equal(m.count,5);
        const ray=new THREE.Raycaster(new THREE.Vector3(),new THREE.Vector3(0,0,-1));
        assert.equal(ray.intersectObject(m)[0].instanceId,2);
    }
    draw(camera(),[-1,0,Math.fround(2.8)]);
    const version=attr.version;
    draw(camera(.02),[-1,0,Math.fround(2.8)]);
    assert.equal(attr.version,version,'No repeat upload when the visible set is unchanged');
    draw(camera(12),[12]);
    draw(camera(7),[]);
    draw(camera(0,20),[12,-1,0,-12,Math.fround(2.8)]);
});

test('Падение дерева меняет матрицу в кадре, выгрузка чанка убирает фильтр',()=>{
    const f=view.landscapeView(THREE),m=forest();
    f.track(m,'forest_pine');
    f.begin(camera());m.onBeforeRender();f.end();
    m.setMatrixAt(0,new THREE.Matrix4().makeTranslation(.3,.7,-5));
    m.instanceMatrix.needsUpdate=true;
    f.begin(camera());m.onBeforeRender();
    assert.equal(m.count,4);
    assert.equal(m.instanceMatrix.array[12],Math.fround(.3));
    f.end();m.dispose();
    f.begin(camera());m.onBeforeRender();assert.equal(m.count,5);f.end();
});

test('Дополнительные атрибуты ягод остаются привязанными к исходным матрицам',()=>{
    const f=view.landscapeView(THREE),m=forest(),a=m.instanceMatrix.array;
    m.geometry.setAttribute('picked',new THREE.InstancedBufferAttribute(new Float32Array(5),1));
    f.track(m,'wild_berry');f.begin(camera());m.onBeforeRender();
    assert.equal(m.instanceMatrix.array,a);assert.equal(m.count,5);f.end();
});

test('Земля учитывает новое положение вершин и смену индексов, полная сетка остаётся для луча',()=>{
    const g=new THREE.BufferGeometry(),m=new THREE.Mesh(g),pos=[],indices=[];
    for(const x of [-10,0,10]){
        const base=pos.length/3;
        pos.push(x-1,-1,-5,x+1,-1,-5,x,1,-5);
        for(let j=0;j<64;j++)indices.push(base,base+1,base+2);
    }
    g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));g.setIndex(indices);
    view.trimLandscapeRows(THREE,m,.02);
    function draw(first,count){
        const original={...g.drawRange};
        m.onBeforeRender(null,null,camera());
        assert.deepEqual(g.drawRange,{start:first,count});
        m.onAfterRender();
        assert.deepEqual(g.drawRange,original);
    }
    draw(192,192);
    const ray=new THREE.Raycaster(new THREE.Vector3(-10,0,0),new THREE.Vector3(0,0,-1));
    assert.ok(ray.intersectObject(m).length);
    const p=g.attributes.position;
    p.setX(0,-1);p.needsUpdate=true;
    draw(0,384);
    g.setIndex(indices.slice(384).concat(indices.slice(0,384)));draw(192,384);
    g.setDrawRange(0,192);draw(192,0);
    g.index.array[0]=0;g.index.needsUpdate=true;draw(0,192);
});

test('Край волны остаётся видимым при повороте плоскости реки',()=>{
    const g=new THREE.PlaneGeometry(6,6,16,16),m=new THREE.Mesh(g);
    m.rotation.x=-Math.PI/2;m.position.set(0,-3,-8);m.updateMatrixWorld();
    view.trimLandscapeRows(THREE,m,1.25);
    m.onBeforeRender(null,null,camera());
    assert.equal(g.drawRange.count,g.index.count);m.onAfterRender();
    m.position.y=-4;m.updateMatrixWorld();
    m.onBeforeRender(null,null,camera());
    assert.equal(g.drawRange.count,0);m.onAfterRender();
    assert.equal(g.drawRange.count,Infinity);
});

test('Без карты теней отправляем только видимые матрицы, возвращаем все после разворота',()=>{
    const f=view.landscapeView(THREE,false),m=forest(),a=m.instanceMatrix;
    f.track(m,'forest_oak');
    function draw(cam,xs){
        f.begin(cam);m.onBeforeRender();
        try{
            assert.equal(m.count,xs.length);
            assert.deepEqual(xs,Array.from({length:m.count},(_,i)=>a.array[i*16+12]));
            if(m.count&&m.count<5)assert.deepEqual(a.updateRanges,[{start:0,count:16*m.count}]);
            else if(m.count===5)assert.equal(a.updateRanges.length,0);
        }finally{a.clearUpdateRanges();f.end();}
        assert.equal(m.count,5);
    }
    draw(camera(12),[12]);
    draw(camera(7),[]);
    draw(camera(),[-1,0,Math.fround(2.8)]);
    m.setMatrixAt(0,new THREE.Matrix4().makeTranslation(.4,0,-5));a.needsUpdate=true;
    draw(camera(),[Math.fround(.4),-1,0,Math.fround(2.8)]);
    draw(camera(0,20),[Math.fround(.4),-1,0,-12,Math.fround(2.8)]);
});

test('Неподвижный кадр использует прежний отбор, а поворот, новые объекты и правка земли пересчитывают его',()=>{
    const filter=view.landscapeView(THREE,false),m=forest(),cam=camera();
    const land=new THREE.Mesh(new THREE.PlaneGeometry(10,12,32,32));
    land.position.z=-5;land.updateMatrixWorld();
    view.trimLandscapeRows(THREE,land,.02);
    filter.track(m,'forest_oak');
    const original=THREE.Frustum.prototype.intersectsBox;
    let calls=0;
    THREE.Frustum.prototype.intersectsBox=function(b){calls++;return original.call(this,b);};
    function draw(){
        calls=0;
        filter.begin(cam);m.onBeforeRender();
        const count=m.count;
        filter.end();
        land.onBeforeRender(null,null,cam);
        const range={...land.geometry.drawRange};
        land.onAfterRender();
        return {calls,count,range};
    }
    try{
        const a=draw(),b=draw();
        assert.ok(a.calls>5);assert.equal(b.calls,0);
        assert.deepEqual(b.range,a.range);assert.equal(b.count,a.count);
        m.setMatrixAt(0,new THREE.Matrix4().makeTranslation(0,0,-4));
        m.instanceMatrix.needsUpdate=true;
        const edited=draw();assert.equal(edited.count,a.count+1);
        assert.equal(edited.calls,5);
        land.geometry.attributes.position.needsUpdate=true;
        assert.ok(draw().calls>0);
        const added=forest();filter.track(added,'forest_oak');
        assert.equal(draw().calls,5);
        added.dispose();
        cam.rotation.y=.5;cam.updateMatrixWorld();
        assert.ok(draw().calls>0);
        assert.equal(draw().calls,0);
        cam.zoom=2;cam.updateProjectionMatrix();
        assert.ok(draw().calls>0);
        land.position.y=50;land.updateMatrixWorld();
        assert.equal(draw().range.count,0);
    }finally{THREE.Frustum.prototype.intersectsBox=original;}
});
