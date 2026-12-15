'use strict';
// Реальные модели и анимации без WebGL. Запуск: node --test voxel-field/tests/ride.test.js
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {context,THREE,noop,loaded}=require('../tools/actor-harness');

for(const model of ['resident','mark','ilya','lina','elina'])for(const height of model==='elina'?[1.20]:[1.50,1.76,1.95]){
    test('Посадка, накат и остановка на подъёме — '+model+' '+height,async()=>{
        const person=await context.loadForestActor('resident',height,model);
        const {body,joints}=person;
        body.rotation.order='YXZ';
        for(const id of ['bike','scooter']){
            context.localStorage={
                getItem:()=>JSON.stringify({owned:{[id]:true},riding:id}),setItem:noop
            };
            const ride=context.createRide(THREE,{resident:body,person,stop:noop,message:noop});
            await loaded();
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
                    const grip=id==='bike'?new THREE.Vector3(sign*.249,.845,-.754):new THREE.Vector3(sign*.172,1.129,-.380);
                    const foot=id==='bike'?local(pedal).add(new THREE.Vector3(sign*.135,.102,.098)):new THREE.Vector3(sign*.026,.222,sign*.109);
                    const gap=frame.worldToLocal(person.grip[side].point(new THREE.Vector3())).distanceTo(grip);
                    assert.ok(gap<.005,id+' — рука '+side+' '+gap);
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
