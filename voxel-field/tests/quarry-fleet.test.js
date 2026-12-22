'use strict';
const {test,after}=require('node:test');
const fs=require('fs'),vm=require('vm'),assert=require('assert/strict');
const {load,WALK}=require('../tools/harness');
const {world,ctx}=load();
const THREE=require(WALK+'/three.min.js');
Object.assign(ctx,{THREE,URL,Blob,TextDecoder,ArrayBuffer,Uint8Array,Int16Array,Uint16Array,Uint32Array,Float32Array,self:ctx});
const original=THREE.TextureLoader.prototype.load;
after(()=>{THREE.TextureLoader.prototype.load=original;});
THREE.TextureLoader.prototype.load=function(url,ready){const tex=new THREE.Texture();queueMicrotask(()=>ready?.(tex));return tex;};
for(const f of ['turned-soil','earth','tipper','haul','gltf-loader','tractor','backhoe-rig','backhoe','quarry-jobs','quarry-business','quarry-world'])
    vm.runInContext(fs.readFileSync(WALK+'/'+f+'.js','utf8'),ctx,{filename:f});

async function cycle(i){
    const storage=new Map();ctx.localStorage={getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v)};world.frontier=ctx.createFrontier(world);
    const earth=ctx.forestEarth(world,{district:true});
    earth.bindPlots({onChange(){},loaded:true,mine:new Set(),lots:[]});
    const ground=(x,z)=>ctx.surveyHeight(world,x,z);
    const state={drive:'jcb',jcb:{x:355,z:80,yaw:0,owned:true},tipper:{x:357.47,z:78.08,yaw:0,owned:true,soil:0}};
    const scene=new THREE.Scene(),body=new THREE.Group(),truck=ctx.createTipper(THREE);
    const bytes=fs.readFileSync(WALK+'/models/jcb.glb');
    const model=(await new THREE.GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'')).scene;
    model.scale.setScalar(.85);
    const box=new THREE.Box3().setFromObject(model,true),center=box.getCenter(new THREE.Vector3());
    model.position.set(-center.x,-box.min.y,-center.z);
    body.userData.vehicle='jcb';body.add(model);ctx.rigFarmWheels(THREE,body,model,'jcb');
    for(const [obj,o] of [[body,state.jcb],[truck,state.tipper]]){
        scene.add(obj);obj.position.set(o.x,ground(o.x,o.z),o.z);obj.updateMatrixWorld(true);
    }
    const save=()=>{};
    const haul=ctx.createHaul(THREE,{body:truck,earth,state,ground,save,message(){}});
    const rear=ctx.createBackhoe(THREE,{earth,scene,body,ground,state,save,
        receivers:()=>[{body:truck,cargo:haul,name:'Самоскид',z:-.92,rim:1.65,available:()=>true}]});
    const rig={rear,haul,state,driving:true,machine:'jcb',speed:0};
    const shift=ctx.pitShift(earth);
    assert(shift.start(i,rig));assert(rear.open());
    const [icon,need,x,z]=vm.runInContext('pitOrders',ctx)[i];
    function tick(){
        for(let n=0;n<600;n++){
            rear.update(1/30);shift.update(rig);
            if(!rear.phase)return;
        }
        throw Error('timeout');
    }
    tick();
    for(let n=0;n<10&&haul.volume<need;n++){
        rear.action();tick();
    }
    rear.close();assert(haul.volume>=need);
    state.drive=rig.machine='tipper';
    Object.assign(state.tipper,{x:278,z:80});
    assert.equal(shift.update(rig).icon,icon);
    Object.assign(state.tipper,{x,z});
    assert.ok(shift.update(rig).pay>0);assert.equal(haul.volume,0);assert.equal(shift.active,false);
}
// Only the road leg is skipped. The GLB, moving bucket, ground, bed and payment are real.
test('JCB fills the tipper and settles all five quarry contracts',async()=>{
    for(let i=0;i<5;i++)await cycle(i);
});
