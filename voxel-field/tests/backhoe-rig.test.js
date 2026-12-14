'use strict';
// Настоящий JCB с отделёнными колёсами, без браузера и WebGL.
const {test,after}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const THREE=require('../walk/three.min.js');
const read=file=>fs.readFileSync(path.join(__dirname,'../walk',file));
const ctx=vm.createContext({THREE,console,URL,Blob,TextDecoder,ArrayBuffer,
    Uint8Array,Int16Array,Uint16Array,Uint32Array,Float32Array});
ctx.self=ctx;
for(const file of ['gltf-loader.js','tractor.js','backhoe-rig.js']){
    vm.runInContext(read(file).toString(),ctx,{filename:file});
}
const originalLoad=THREE.TextureLoader.prototype.load;
after(()=>{THREE.TextureLoader.prototype.load=originalLoad;});
THREE.TextureLoader.prototype.load=function(url,ready){
    const texture=new THREE.Texture();
    queueMicrotask(()=>ready?.(texture));
    return texture;
};
const vec=(...xyz)=>new THREE.Vector3(...xyz);
async function machine(ground=()=>0){
    const bytes=read('models/jcb.glb');
    const {scene}=await new THREE.GLTFLoader().parseAsync(
        bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'');
    scene.scale.setScalar(.85);
    const box=new THREE.Box3().setFromObject(scene,true),center=box.getCenter(vec());
    scene.position.set(-center.x,-box.min.y,-center.z);
    const body=new THREE.Group();
    body.userData.vehicle='jcb';
    body.add(scene);
    ctx.rigFarmWheels(THREE,body,scene,'jcb');
    const frame=scene.getObjectByName('body').children[0],before=frame.geometry.index;
    const rig=ctx.createBackhoeRig(THREE,body,ground);
    const arm=body.getObjectByName('backhoe');
    body.updateMatrixWorld(true);
    const vertex=i=>arm.getVertexPosition(i,vec()).applyMatrix4(arm.matrixWorld);
    return {body,arm,frame,before,rig,vertex};
}

test('Стрела отделена от корпуса целиком и при складывании совпадает с исходной моделью',async()=>{
    assert.equal(ctx.createBackhoeRig(THREE,new THREE.Group()),null);
    const {body,arm,frame,before,rig}=await machine();
    const geo=arm.geometry,rest=frame.geometry;
    assert.equal(geo.attributes.position,rest.attributes.position);
    assert.equal(geo.attributes.uv,rest.attributes.uv);
    assert.equal(arm.material,frame.material);
    assert.equal(geo.index.count,32574);
    assert.equal(geo.index.count+rest.index.count,before.count);
    const moving=new Set(geo.index.array);
    for(const i of new Set(rest.index.array)){
        assert.ok(!moving.has(i));
        assert.ok(frame.localToWorld(frame.getVertexPosition(i,vec())).z> -1.87);
    }
    rig.set({reach:2.3,yaw:1.2,height:-.8,fill:1});
    rig.stow();
    body.updateMatrixWorld(true);
    for(const i of moving){
        const v=arm.getVertexPosition(i,vec());
        assert.ok(v.distanceTo(frame.getVertexPosition(i,vec()))<1e-6,'Уехала вершина '+i);
    }
    assert.ok(!body.getObjectByName('backhoeSoil').visible);
});

test('Кромка совпадает с реальными зубьями при копке, повороте и наклоне шасси',async()=>{
    const {body,arm,rig,vertex}=await machine();
    const teeth=[...new Set(arm.geometry.index.array)].filter(i=>{
        const p=vertex(i);
        return p.y>1.5845&&p.y<1.5855&&Math.abs(p.z+2.341)<.003;
    });
    assert.ok(teeth.length>4);
    body.position.set(31,6.2,-11);
    body.rotation.set(.16,2.91,-.09,'YXZ');
    for(const [reach,height,yaw,curl] of [[2.65,1.1,0,.18],[2.4,0,-1.35,0],[2.15,-2,.3,0],
        [1.5,-1,1.35,1],[2.15,2.02,.84,1],[2.15,2.02,.84,0],[3.15,-2.2,.1,1]]){
        const lip=rig.set({reach,height,yaw,curl});
        body.updateMatrixWorld(true);
        const edge=teeth.reduce((sum,i)=>sum.add(vertex(i)),vec()).divideScalar(teeth.length);
        assert.ok(edge.distanceTo(lip)<.002);
        const target=body.localToWorld(vec(reach*Math.sin(yaw),height,rig.pivot.z-reach*Math.cos(yaw)));
        if(reach===3.15)assert.ok(lip.distanceTo(target)>.3,'Недостижимая точка за упором');
        else assert.ok(lip.distanceTo(target)<.001);
    }
});

test('При опрокидывании ковша тяга не отрывается от коромысла и кромка не прыгает',async()=>{
    const {body,rig}=await machine();
    const rocker=body.getObjectByName('backhoeRocker'),link=body.getObjectByName('backhoeLink');
    const soil=body.getObjectByName('backhoeSoil');
    let last=null;
    for(let i=100;i>=0;i--){
        const lip=rig.set({reach:2.5,height:2.1,curl:i/100,fill:i/100});
        const hinge=rocker.localToWorld(vec(0,-.353,-.164));
        assert.ok(hinge.distanceTo(link.localToWorld(vec(0,.029,-.324)))<1e-6);
        if(last)assert.ok(last.distanceTo(lip)<.025);
        assert.equal(soil.visible,i>0);
        assert.ok(lip.y>1.65);
        last=lip.clone();
    }
});

test('Опоры встают на разные отметки земли и поднимаются для движения',async()=>{
    const {body,arm,rig,vertex}=await machine(x=>x<0?.12:-.09);
    const feet=arm.skeleton.bones.map(b=>b.name);
    const ids=arm.geometry.attributes.skinIndex;
    for(const [deploy,down] of [[.5,false],[1,true],[0,false]]){
        rig.set({deploy});
        body.updateMatrixWorld(true);
        for(const [shoe,y] of [['leftShoe',.12],['rightShoe',-.09]]){
            const indices=[...new Set(arm.geometry.index.array)].filter(i=>feet[ids.getX(i)]===shoe);
            const sole=Math.min(...indices.map(i=>vertex(i).y));
            assert.ok(down?Math.abs(sole-y)<.005:sole>.35,shoe+' '+sole);
        }
    }
});

test('Штоки гидроцилиндров входят в гильзы вдоль их осей',async()=>{
    const {body,rig}=await machine();
    const pairs=['lift','dipper','curl','leftJack','rightJack'].map(name=>{
        const barrel=body.getObjectByName(name+'Barrel'),rod=body.getObjectByName(name+'Piston');
        const start=barrel.getWorldPosition(vec()),end=rod.getWorldPosition(vec());
        return {barrel,rod,axis:end.sub(start).normalize(),shortest:Infinity,longest:0};
    });
    body.rotation.set(-.15,.7,.21,'YXZ');
    for(const deploy of [0,.25,.5,.75,1]){
        rig.set({yaw:-1.2,reach:2.7,height:-.3,curl:.13,deploy});
        body.updateMatrixWorld(true);
        for(const ram of pairs){
            const {barrel,rod,axis}=ram;
            const diff=rod.getWorldPosition(vec()).sub(barrel.getWorldPosition(vec()));
            ram.shortest=Math.min(ram.shortest,diff.length());
            ram.longest=Math.max(ram.longest,diff.length());
            diff.normalize();
            for(const part of [barrel,rod]){
                assert.ok(axis.clone().transformDirection(part.matrixWorld).distanceTo(diff)<1e-6,part.name);
            }
        }
    }
    for(const ram of pairs)assert.ok(ram.longest-ram.shortest>.1,ram.rod.name);
});
