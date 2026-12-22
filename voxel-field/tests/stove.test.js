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

test('Пошаговая плита ждёт касания, не пропускает шаги и убирает реквизит',async()=>{
    const person=await context.loadForestActor('resident',1.76,'mark');
    const scene=new THREE.Scene(),resident=person.body;
    scene.add(resident);
    const children=[];
    context.document.createElement=()=>({style:{},dataset:{},append(...nodes){children.push(...nodes);},remove(){this.removed=true;},querySelector(){return {style:{}};}});
    const item={id:'electric_stove',x:0,z:0,y:0,rot:0,size:v(.51,.86,.64),obj:new THREE.Group()};
    const spot={x:0,z:.6,yaw:0,pose:'stand'};
    resident.position.set(0,0,.6);
    let target,done=0;
    const acts=context.createObjectActs(THREE,{scene,person,resident,furniture:{items:[item]},
        walkTo:p=>target=p,currentTarget:()=>target,message:noop,react:noop});
    function start(){
        acts.perform('cook',{item,spot,approach:spot,seconds:5,stage:0,prop:'pan',recipe:{pot:true,color:0x98122b},done:()=>done++});
        tick(40);
        return children.findLast(b=>b.className==='kitchen-step');
    }
    function tick(n){while(n--){acts.update(.05);acts.pose(.05);}}
    const tap=b=>b.onclick({stopPropagation:noop});
    const first=start();tap(first);tick(150);acts.cancel();
    assert.ok(first.removed);assert.equal(done,0);
    const next=start();
    for(let i=0;i<5;i++){
        assert.equal(done,0);assert.ok(!next.disabled);
        tap(next);tap(next);tick(100);
    }
    assert.equal(done,1);
    assert.equal(acts.busy,false);
    assert.ok(next.removed);
    assert.ok(!scene.children.some(o=>o.userData.spoon));
});

test('За столом каждому гостю достаётся отдельный стул, отмена освобождает места',async()=>{
    const scene=new THREE.Scene(),person=await context.loadForestActor('resident',1.76,'mark');
    const resident=person.body;
    scene.add(resident);
    const items=[];
    function put(id,x,z){
        const obj=new THREE.Mesh(new THREE.BoxGeometry(.45,.5,.45),new THREE.MeshBasicMaterial());
        obj.position.set(x,.25,z);scene.add(obj);
        const o={id,x,z,y:0,rot:0,obj,size:v(.45,.5,.45)};
        items.push(o);return o;
    }
    const table=put('round_wooden_table_01',0,0);
    table.size.set(1.3,.8,1.3);
    put('WoodenChair_01',-1,0);put('WoodenChair_01',1,0);
    context.document.createElement=()=>({querySelector:()=>({style:{}})});
    let target;
    const acts=context.createObjectActs(THREE,{scene,person,resident,furniture:{items},
        walkTo:p=>target=p,currentTarget:()=>target,message:noop,react:noop});
    const spot={x:0,z:1,yaw:0,pose:'stand'};
    resident.position.set(0,0,1);
    acts.perform('eat',{item:table,table,spot,approach:spot,dinnerId:'saladCooked',prop:'plate',seconds:8});
    const diners=[-2,2,3].map(x=>{
        const body=new THREE.Group();body.position.x=x;
        return {body,has:()=>true,play(name){this.clip=name;}};
    });
    for(let i=0;i<60;i++){
        acts.update(.05);
        for(const guest of diners)acts.dine(guest,guest.body,.05);
    }
    assert.equal(scene.children.filter(o=>o.name==='guest-serving').length,2);
    assert.deepEqual(diners.map(g=>g.clip),['sit_eat','sit_eat',undefined]);
    assert.deepEqual(diners.map(g=>g.body.position.x),[-1,1,3]);
    acts.cancel();
    assert.ok(!scene.getObjectByName('guest-serving'));
    assert.deepEqual(diners.map(g=>g.body.position.x),[-2,2,3]);
});
