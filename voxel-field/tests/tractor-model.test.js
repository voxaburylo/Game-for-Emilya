'use strict';
// Модель трактора: не светится ночью, не тяжелее прежней, колёса и руль целиком отделяются от корпуса.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const {THREE:T,context:c}=require('../tools/actor-harness');
const walk=path.join(__dirname,'../walk/');
vm.runInContext(fs.readFileSync(walk+'tractor.js','utf8'),c,{filename:'tractor'});
const file=fs.readFileSync(walk+'models/tractor.glb');
const json=JSON.parse(file.subarray(20,20+file.readUInt32LE(12)));

async function rigged(){
    const {scene}=await new T.GLTFLoader().parseAsync(file.buffer.slice(file.byteOffset,file.byteOffset+file.byteLength),'');
    // Так же ставит модель holder() в tractor.js.
    scene.scale.setScalar(.136*1.4);scene.updateMatrixWorld(true);
    const box=new T.Box3().setFromObject(scene,true),mid=box.getCenter(new T.Vector3());
    scene.position.set(-mid.x,-box.min.y,-mid.z);
    const body=new T.Group();body.userData.vehicle='tractor';body.add(scene);
    const wheels=vm.runInContext('rigFarmWheels',c)(T,body,scene,'tractor');
    body.updateMatrixWorld(true);
    return {body,scene,wheels,size:box.getSize(new T.Vector3())};
}
// Только вершины, которые правда рисуются: у деталей общий буфер вершин.
function used(mesh,visit){
    const v=new T.Vector3(),a=mesh.geometry.attributes.position;
    for(const i of mesh.geometry.index.array)visit(v.fromBufferAttribute(a,i).applyMatrix4(mesh.matrixWorld));
}

test('Трактор не светится сам: ночью он тёмный, как остальные вещи',()=>{
    for(const m of json.materials){
        assert.ok(!m.emissiveTexture&&!(m.emissiveFactor||[]).some(v=>v>0),m.name+' светится');
        assert.ok(!m.pbrMetallicRoughness.baseColorFactor||m.pbrMetallicRoughness.baseColorFactor[0]>.9);
    }
});
test('Трактор не тяжелее прежнего: треугольники, вершины, файл',()=>{
    let tris=0,verts=0;
    for(const m of json.meshes)for(const p of m.primitives){
        tris+=json.accessors[p.indices].count/3;verts+=json.accessors[p.attributes.POSITION].count;
        assert.equal(p.attributes.TANGENT,undefined);
    }
    assert.ok(tris<=43000,tris);assert.ok(verts<=59000,verts);
    assert.ok(file.length<2.1e6,file.length);
});
test('Размер прежний, шины круглые и целиком крутятся со ступицей',async()=>{
    const {scene,wheels,size}=await rigged();
    assert.ok(Math.abs(size.x-2.052)<.01&&Math.abs(size.y-2.549)<.01&&Math.abs(size.z-3.976)<.01,size.toArray().join());
    for(const w of wheels){
        // Самая дальняя точка в каждом из 24 секторов — это протектор: он должен быть ровным кругом.
        const reach=new Array(24).fill(0);let low=9;
        w.o.traverse(m=>{if(m.isMesh)used(m,p=>{
            const y=p.y-w.y,z=p.z-w.z,r=Math.hypot(y,z),i=Math.floor((Math.atan2(y,z)/Math.PI/2+1)*24)%24;
            reach[i]=Math.max(reach[i],r);low=Math.min(low,p.y);
        });});
        assert.ok(Math.max(...reach)-Math.min(...reach)<.02,w.o.name+' не круглое '+reach.map(r=>r.toFixed(3)));
        assert.ok(low>-.001&&low<.02,w.o.name+' не на земле '+low);
    }
    // На корпусе не осталось резины: иначе она бы стояла, пока колесо крутится.
    scene.traverse(m=>{
        if(!m.isMesh||!m.geometry.index.count||!m.visible)return;
        for(const w of wheels)used(m,p=>{
            if(Math.abs(p.x)<(w.front?.66:.62)||Math.sign(p.x)!==Math.sign(w.x))return;
            const r=Math.hypot(p.y-w.y,p.z-w.z);
            assert.ok(r<w.r*.72||r>w.r+.03||!m.geometry.attributes.color,w.o.name+' кусок шины остался на корпусе');
        });
    });
});
test('Руль крутится целиком, поручни и ступеньки — одна сетка',async()=>{
    const {body}=await rigged(),rim=body.userData.rim;
    let tris=0;rim.traverse(m=>{if(m.isMesh)tris+=m.geometry.index?m.geometry.index.count/3:0;});
    assert.ok(tris>400,'обод руля не отделился '+tris);
    const ladder=body.getObjectByName('farmLadder');
    assert.ok(ladder.isMesh&&ladder.geometry.index.count/3<2600,ladder.geometry.index.count/3);
});
