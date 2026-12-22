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
for(const f of ['turned-soil','earth','tipper','haul','gltf-loader','tractor','backhoe-rig','backhoe','quarry-jobs','quarry-business','pit-work'])
    vm.runInContext(fs.readFileSync(WALK+'/'+f+'.js','utf8'),ctx,{filename:f});
const Q=vm.runInContext('quarryPlan',ctx);

async function cycle(){
    const storage=new Map();ctx.localStorage={getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v)};world.frontier=ctx.createFrontier(world);
    const earth=ctx.forestEarth(world,{district:true});
    earth.bindPlots({onChange(){},loaded:true,mine:new Set(),lots:[]});
    const ground=(x,z)=>ctx.surveyHeight(world,x,z);
    const state={drive:'jcb',jcb:{...Q.jcb,owned:true},tipper:{...Q.bucket,owned:true,soil:0}};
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
    const digger=ctx.pitDigger(.6);let progress={};
    assert(rear.open());
    function tick(){
        for(let n=0;n<600;n++){
            rear.update(1/30);progress=digger.update({carry:rear.carry,bed:haul.volume});
            if(!rear.phase)return;
        }
        throw Error('timeout');
    }
    tick();
    for(let n=0;n<10&&!progress.done;n++){
        rear.action();tick();
    }
    rear.close();assert.ok(progress.done&&haul.volume>=.6);
    // Самосвал высыпает в приёмную кучу двора, а не на землю.
    state.drive='tipper';Object.assign(state.tipper,{x:Q.raw.x,z:Q.raw.z-6});
    const before=ground(Q.raw.x,Q.raw.z-9.6);let got=0;const volume=haul.volume;
    assert.ok(haul.unload(0,v=>{got=v;}));
    for(let n=0;n<400&&haul.busy;n++)haul.update(1/30);
    assert.ok(Math.abs(got-volume)<1e-6);assert.equal(haul.volume,0);assert.equal(haul.busy,false);
    assert.equal(ground(Q.raw.x,Q.raw.z-9.6),before);
}
// Настоящие модель JCB, ковш, земля и кузов.
test('Погрузчик карьера копает в кузов, самосвал высыпает в приёмную кучу',cycle);
