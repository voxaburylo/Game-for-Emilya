'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const {THREE:T,context:c}=require('../tools/actor-harness');
const src=name=>fs.readFileSync(path.join(__dirname,'../walk',name));
Object.assign(c,{furnitureKinds:{wallBack:[],tabletop:[],ceiling:[]},furnitureSpecial:{},performance,setTimeout,clearTimeout});
for(const name of ['person-look','tipper','tractor','car-physics','street-cars','net-cars','car-style','vehicle-finish','services'])
    vm.runInContext(src(name+'.js').toString(),c,{filename:name});
const finish=c.VehicleFinish,vector=()=>new T.Vector3();
async function open(file){
    const b=src(file+'.glb');
    return (await new T.GLTFLoader().parseAsync(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength),'')).scene;
}
test('all eight road cars keep four centred hubs, correct steering end and zero light sources',async()=>{
    const names=vm.runInContext('[...new Set(netCarModels)]',c);
    for(const model of names){
        const mesh=await open('city/cars/'+model);
        const rig=c.carRig(T,{model,mesh,hd:2});
        assert.equal(rig.wheels.length,4);
        for(const w of rig.wheels){
            assert.ok(Math.abs(w.hub-w.radius)<.002,model);
            assert.equal(w.front,(model==='suv'?-1:1)*w.pivot.position.z>0,model);
        }
        for(const {bulb} of rig.lamps){assert.ok(bulb.material.emissive);bulb.visible=true;}
        mesh.traverse(o=>{
            assert.ok(!o.isLight,model);
            if(o.isMesh)assert.ok(!o.material.transmission);
        });
    }
});
test('quarry front wheels steer on separate hubs without losing faces or moving their centres',async()=>{
    for(const name of ['loader','dumper']){
        const mesh=await open('city/quarry/'+name),front=mesh.getObjectByName('wheelF');
        const count=front.geometry.index.count;
        const rotate=finish.axle(T,mesh),hubs=mesh.children.filter(o=>o.isGroup&&o.children[0]?.isMesh);
        assert.equal(hubs.length,2);
        assert.ok(hubs[0].position.x*hubs[1].position.x<0);
        assert.equal(hubs.reduce((n,h)=>n+h.children[0].geometry.index.count,0),count);
        const centers=hubs.map(o=>o.position.clone());
        rotate(1.12,-.35);
        hubs.forEach((o,i)=>{
            assert.ok(o.position.equals(centers[i]));
            assert.equal(o.rotation.y,-.35);assert.equal(o.rotation.x,1.12);
        });
        assert.equal(mesh.getObjectByName('wheelR').rotation.x,1.12);
    }
});
test('tail lights can brake in daylight and never add a scene light',()=>{
    const body=new T.Group();
    finish.lights(body,'tipper',true,false);
    const [head,tail]=body.children;
    const dim=tail.material.emissiveIntensity;
    finish.lights(body,'tipper',false,true);
    assert.ok(!head.visible&&tail.visible&&tail.material.emissiveIntensity>dim);
    finish.lights(body,'tipper',false,false);
    assert.equal(tail.visible,false);
    assert.equal(body.children.length,2);
    assert.ok(body.children.every(o=>!o.isLight));
});
test('different distances on shared geometry, no premature switch or lost near detail',async()=>{
    const queue=[];
    c.Worker=class{
        postMessage({id,index}){queue.push(()=>this.onmessage({data:{id,small:index.slice(0,90)}}));}
        terminate(){}
    };
    const a=new T.Mesh(new T.SphereGeometry(1,40,20)),b=a.clone(),source=a.geometry;
    const job=finish.detail(a,1400);
    finish.detail(a,0);queue.shift()();await job;
    assert.equal(a.geometry,source);
    finish.detail(a,1400);const far=a.geometry;
    assert.notEqual(far,source);assert.equal(far.attributes.position,source.attributes.position);
    assert.equal(b.geometry,source);
    finish.detail(a,900);assert.equal(a.geometry,far);
    finish.detail(a,500);assert.equal(a.geometry,source);
    await finish.detail(b,1400);assert.equal(b.geometry,far);assert.equal(a.geometry,source);
    finish.detail(b,0);assert.equal(b.geometry,source);
});
test('driver rig holds the wheel on slopes, restores scale, keeps the navigation anchor',async()=>{
    const d=c.streetDriver(T);
    for(const id of ['resident','mark','elina']){
        const actor=await c.loadForestActor('resident',1.76,id,id==='elina'?{base:id,height:1.2}:null);
        const initial=actor.body.scale.clone();
        for(const [model,roof] of Object.entries({Hybrid:1.38,niva:1.52,zhiguli:1.39,muscle:1.36,coupe:1.25,supercar:1.12})){
            const mesh=new T.Group();mesh.position.set(1,2,3);mesh.rotation.set(.12,.86,-.11,'YXZ');
            actor.body.position.set(1,1.96,3);
            const anchor=actor.body.position.clone();
            for(const steer of [-.45,0,.45]){
                for(let i=0;i<6;i++)d.pose(actor,{mesh,model,steer},1/30);
                assert.ok(actor.body.position.equals(anchor));
                for(const side of ['l','r']){
                    const hand=d.rim.worldToLocal(actor.grip[side].point(vector()));
                    assert.ok(Math.abs(hand.length()-d.wheel.r)<.003,id+' '+model+' '+side);
                }
            }
            actor.body.updateMatrixWorld(true);
            const inv=mesh.matrixWorld.clone().invert(),point=vector();
            let top=-Infinity,edge=0;
            actor.body.traverseVisible(o=>{
                if(!o.isSkinnedMesh)return;
                const m=inv.clone().multiply(o.matrixWorld);
                for(let i=0;i<o.geometry.attributes.position.count;i+=3){
                    o.getVertexPosition(i,point).applyMatrix4(m);
                    top=Math.max(top,point.y);edge=Math.max(edge,Math.abs(point.x));
                }
            });
            assert.ok(top>.8&&top<roof&&edge<.775,[id,model,top,edge].join(' '));
            d.reset();assert.ok(actor.body.scale.equals(initial));assert.equal(d.frame.parent,null);
        }
    }
});
test('скорая и пожарная: готовая модель вместо коробок, колёса на земле, общая модель не освобождается',async()=>{
    const load=T.GLTFLoader.shared,doc=c.document;
    const draw=new Proxy({},{get:()=>()=>({addColorStop(){}}),set:()=>true});
    c.document={createElement:()=>({getContext:()=>draw})};
    try{
        for(const [kind,file,count] of [['ambulance','ambulance',4],['fire','firetruck',6]]){
            const scene=await open('city/services/'+file);
            let freed=0;scene.traverse(o=>o.geometry?.addEventListener('dispose',()=>freed++));
            T.GLTFLoader.shared=async url=>{assert.equal(url,'city/services/'+file+'.glb');return {scene};};
            const v=c.buildServiceVehicle(T,kind);await v.ready;
            assert.equal(v.wheels.length,count);
            assert.equal(v.wheels.filter(w=>w.front).length,2);
            for(const w of v.wheels){
                const b=new T.Box3().setFromObject(w.pivot);
                assert.ok(Math.abs(b.min.y)<.01,kind+' колесо не на земле');
                assert.equal(w.front,w.pivot.position.z>0);
            }
            const box=new T.Box3().setFromObject(v.group.getObjectByName('body')),s=v.group.userData.size;
            assert.ok(Math.abs(box.max.z-box.min.z-s.len)<.05);
            v.light(true,true);v.detail(5000);
            v.detach();c.releaseServiceParts([v.group]);
            assert.equal(freed,0);
        }
    }finally{T.GLTFLoader.shared=load;c.document=doc;}
});
