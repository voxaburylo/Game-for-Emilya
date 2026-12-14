'use strict';
// Реальные модели и анимации без WebGL. Запуск: node --test voxel-field/tests/ride.test.js
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const THREE=require('../walk/three.min.js');
const read=file=>fs.readFileSync(path.join(__dirname,'../walk',file));
const noop=()=>{};
const context=vm.createContext({
    THREE,console,URL,Blob,TextDecoder,Uint8Array,Uint16Array,Uint32Array,Float32Array,ArrayBuffer,
    fetch:async file=>new Response(read(file)),
    addEventListener:noop,clamp:(v,min,max)=>Math.max(min,Math.min(max,v)),
    document:{
        head:{append:noop},body:{append:noop},addEventListener:noop,querySelectorAll:()=>[],
        createElement:()=>({querySelector:()=>({classList:{remove:noop}})})
    }
});
context.self=context;
for(const file of ['gltf-loader.js','resident-surface.js','actors.js','anim-layers.js','ride.js']){
    vm.runInContext(read(file).toString(),context,{filename:file});
}
// В Node нет декодера изображений браузера. Для проверки скелета достаточно пустой текстуры.
THREE.TextureLoader.prototype.load=function(url,ready){
    const texture=new THREE.Texture();
    queueMicrotask(()=>ready(texture));
    return texture;
};
let lastLoad;
THREE.GLTFLoader.prototype.loadAsync=function(file){
    const b=read(file);
    return lastLoad=this.parseAsync(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength),'');
};

for(const model of ['resident','mark','ilya','lina']){
    test('Посадка, накат и остановка на подъёме — '+model,async()=>{
        const person=await context.loadForestActor('resident',1.76,model);
        const {body,joints}=person;
        body.rotation.order='YXZ';
        for(const id of ['bike','scooter']){
            context.localStorage={
                getItem:()=>JSON.stringify({owned:{[id]:true},riding:id}),setItem:noop
            };
            const ride=context.createRide(THREE,{resident:body,person,stop:noop,message:noop});
            await lastLoad;
            const frame=body.children.find(c=>c.userData.ride&&c.visible);
            const parts=frame.userData.parts;
            const local=node=>frame.worldToLocal(node.getWorldPosition(new THREE.Vector3()));
            const support=(x,z)=>-z*.2;
            function tick(distance,pedaling=true){
                body.position.z-=distance;
                body.position.y=support(0,body.position.z);
                body.rotation.x=body.rotation.z=0;
                person.play(ride.pose(),24,.04,undefined,true);
                ride.update(.04,{pace:distance/.04,support,pedaling});
            }
            for(let i=0;i<25;i++)tick(.1);
            assert.ok(Math.abs(body.rotation.x-Math.atan(.2))<.01,id+' не повторяет уклон');
            // За один полный оборот педалей проверяем обе стороны каждые 7,2 градуса.
            for(let i=0;i<50;i++){
                tick(.092);
                for(const [side,sign,pedal] of [['l',-1,parts.left],['r',1,parts.right]]){
                    const grip=id==='bike'?new THREE.Vector3(sign*.236,.936,-.699):new THREE.Vector3(sign*.176,1.203,-.327);
                    const foot=id==='bike'?local(pedal).add(new THREE.Vector3(sign*.135,.102,.098)):new THREE.Vector3(sign*.026,.222,sign*.109);
                    assert.ok(local(joints['hand'+side]).distanceTo(grip)<.04,id+' — рука '+side);
                    assert.ok(local(joints['foot'+side]).distanceTo(foot)<.04,id+' — стопа '+side);
                }
            }
            const wheels=()=>[parts.front.rotation.x,parts.rear.rotation.x];
            const before=wheels(),crank=parts.crank?.rotation.x;
            tick(.1,false);
            const after=wheels();
            assert.ok(after.every((angle,i)=>angle>before[i]));
            assert.equal(parts.crank?.rotation.x,crank,'Педали крутятся накатом');
            tick(0);
            assert.deepEqual(wheels(),after,'Колёса крутятся на месте');
            ride.dismount();
            assert.equal(frame.visible,false);
            body.rotation.x=0;
            person.play('idle',24,.1);
        }
    });
}
