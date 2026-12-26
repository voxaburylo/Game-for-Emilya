'use strict';
// Новая модель велосипеда: части на месте, цепь замкнута, подножка складывается, модель не тяжелее прежней.
// Запуск: node --test voxel-field/tests/bike-model.test.js
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {context,THREE:T,noop,loaded}=require('../tools/actor-harness');
const file=require.resolve('../walk/models/ride/bike.glb');

test('Велосипед раскрашен и легче прежнего чёрного (150 352 байта, 12 005 треугольников)',async()=>{
    assert.ok(fs.statSync(file).size<150352);
    const {scene}=await new T.GLTFLoader().loadAsync('models/ride/bike.glb');
    let triangles=0,brightest=0;
    scene.traverse(o=>{
        if(!o.isMesh)return;
        triangles+=o.geometry.index.count/3;
        const c=o.geometry.attributes.color;
        assert.ok(c&&o.material.vertexColors,o.name+' без цвета');
        for(let i=0;i<c.count;i++)brightest=Math.max(brightest,c.getX(i),c.getY(i),c.getZ(i));
    });
    assert.ok(triangles<12005,'треугольников '+triangles);
    assert.ok(brightest>.5,'велосипед снова чёрный');
});

test('Сдвиг цепи на звено возвращает её в ту же форму',async()=>{
    const {scene}=await new T.GLTFLoader().loadAsync('models/ride/bike.glb');
    const chain=scene.getObjectByName('chain').children[0],g=chain.geometry;
    const p=g.attributes.position,next=g.morphAttributes.position[0],seen=new Set();
    const key=(x,y,z)=>[x,y,z].map(n=>Math.round(n*200)).join();
    const start=[],end=[];
    for(let i=0;i<p.count;i++){
        start.push([p.getX(i),p.getY(i),p.getZ(i)]);
        end.push([p.getX(i)+next.getX(i),p.getY(i)+next.getY(i),p.getZ(i)+next.getZ(i)]);
    }
    for(const [x,y,z] of start)for(const dx of [-1,0,1])for(const dy of [-1,0,1])for(const dz of [-1,0,1])
        seen.add(key(x+dx/200,y+dy/200,z+dz/200));
    assert.ok(end.every(a=>seen.has(key(...a))),'цепь прыгает на стыке цикла');
});

test('На ходу цепь идёт за педалями, накатом стоит; подножка сложена в пути и опущена на стоянке',async()=>{
    const person=await context.loadForestActor('resident',1.76,'mark');
    const body=person.body,world=new T.Group();world.add(body);
    context.localStorage={getItem:()=>JSON.stringify({owned:{bike:true},riding:'bike'}),setItem:noop};
    const ride=context.createRide(T,{resident:body,person,stop:noop,message:noop});
    await loaded();
    const {parts}=body.children.find(c=>c.userData.ride).userData;
    const link=()=>parts.chain.children[0].morphTargetInfluences[0];
    const tick=(d,pedaling)=>{
        body.position.z-=d;person.play(ride.pose(),24,.04,undefined,true);
        ride.update(.04,{pace:d/.04,support:()=>0,pedaling});
    };
    const seen=new Set();
    for(let i=0;i<40;i++){tick(.1,true);seen.add(link().toFixed(3));assert.ok(link()>=0&&link()<1);}
    assert.ok(seen.size>20,'цепь стоит');
    assert.ok(parts.prop.rotation.x>1.4,'подножка волочится');
    const before=link();tick(.1,false);
    assert.equal(link(),before,'цепь крутится накатом');
    ride.dismount();
    for(let i=0;i<40;i++)ride.update(.04,{pace:0,support:()=>0});
    assert.ok(Math.abs(parts.prop.rotation.x)<.02,'подножка не опустилась');
});

test('Шины, обода и крылья повёрнуты лицом наружу',async()=>{
    const {scene}=await new T.GLTFLoader().loadAsync('models/ride/bike.glb');
    scene.updateMatrixWorld(true);
    scene.traverse(o=>{
        // Three.js compares typed array constructors. Share the VM buffer with this realm.
        const d=o.geometry?.attributes.position.data;
        if(d)d.array=new Int16Array(d.array.buffer,d.array.byteOffset,d.array.length);
    });
    const first=(name,from,dir)=>new T.Raycaster(new T.Vector3(...from),new T.Vector3(...dir))
        .intersectObject(scene.getObjectByName(name),true)[0].point;
    for(const [wheel,z] of [['frontWheel',.684],['rearWheel',-.684]]){
        assert.ok(first(wheel,[1,.0165,z],[-1,0,0]).x>.015,'шина');
        assert.ok(first(wheel,[1,.0485,z],[-1,0,0]).x>.012,'обод');
        assert.ok(first(wheel,[0,-1,z],[0,1,0]).y<.003,'протектор');
    }
    assert.ok(first('steering',[0,2,.75],[0,-1,0]).y>.947,'крыло');
});
