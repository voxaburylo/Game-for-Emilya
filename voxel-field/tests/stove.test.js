'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {context,THREE,noop}=require('../tools/actor-harness');
context.performance=performance;
context.window={dispatchEvent:noop};
context.CustomEvent=class {};
context.kitchenRecipes={};
vm.runInContext(fs.readFileSync(path.join(__dirname,'../walk/object-acts.js'),'utf8'),context);
const v=(...xyz)=>new THREE.Vector3(...xyz);
for(const [name,height,yaw] of [['resident',1.76,0],['mark',1.95,Math.PI/2],['lina',1.5,Math.PI],['ilya',1.76,-.65]]){
    test('Посуда на плите, хват ложки и прерывание готовки — '+name,async()=>{
        const person=await context.loadForestActor('resident',height,name);
        const resident=person.body,scene=new THREE.Scene(),button={};
        context.document.createElement=()=>({querySelector:s=>s==='button'?button:{style:{}}});
        const size=v(.51,.86,.64);
        const obj=new THREE.Mesh(new THREE.BoxGeometry(size.x,size.y,size.z),new THREE.MeshBasicMaterial());
        const item={id:'electric_stove',x:3,z:-5,y:2,rot:yaw,size,obj};
        obj.position.set(item.x,item.y+size.y/2,item.z);obj.rotation.y=yaw;
        scene.add(resident,obj);
        const spot={x:item.x+.55*Math.sin(yaw),z:item.z+.55*Math.cos(yaw),yaw,pose:'stand'};
        resident.position.set(spot.x,item.y,spot.z);
        let target,done=0;
        const acts=context.createObjectActs(THREE,{scene,person,resident,furniture:{items:[item]},
            walkTo:p=>target=p,currentTarget:()=>target,message:noop,react:noop});
        acts.perform('cook',{item,spot,approach:spot,seconds:5,prop:'pan',recipe:{color:0xf6b125},done:()=>done++});
        let min=Infinity,max=0;
        for(let i=0;i<120;i++){
            acts.update(.025);acts.pose(.025);
            if(i<32)continue;
            const pan=scene.children.find(o=>o.userData.spoon);
            assert.ok(Math.abs(pan.position.y-item.y-size.y)<.01);
            const spoon=pan.userData.spoon;
            const grip=spoon.worldToLocal(person.grip.r.point(v()));
            assert.ok(Math.hypot(grip.x,grip.z)<.005);
            min=Math.min(min,grip.y);max=Math.max(max,grip.y);
        }
        assert.ok(min>.18&&max<.347,JSON.stringify({min,max}));
        button.onclick();
        assert.equal(done,0);assert.equal(acts.busy,false);
        assert.equal(scene.children.some(o=>o.userData.spoon),false);
    });
}
