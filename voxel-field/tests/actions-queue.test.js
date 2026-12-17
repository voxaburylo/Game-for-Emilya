'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {context,THREE,noop}=require('../tools/actor-harness');
context.performance=performance;
context.window={dispatchEvent:noop};
context.CustomEvent=class {};
context.kitchenRecipes={};
const load=file=>fs.readFileSync(path.join(__dirname,'../walk',file+'.js'),'utf8');
context.furnitureKinds={wallBack:[]};context.furnitureSpecial={};
vm.runInContext(load('furniture-extra'),context);
vm.runInContext(load('object-acts').replace('return {carryPose,schedule','return {options,carryPose,schedule'),context);
async function setup(){
    const scene=new THREE.Scene(),person=await context.loadForestActor('resident',1.76,'resident');
    const resident=person.body;
    scene.add(resident);
    const mat=color=>new THREE.MeshStandardMaterial({color});
    function item(id,x,obj){
        obj.position.x=x;scene.add(obj);
        return {id,x,y:0,z:0,rot:0,obj,size:new THREE.Box3().setFromObject(obj).getSize(new THREE.Vector3())};
    }
    const fridge=item('fridge_retro',0,context.furnitureBuilds.fridge_retro(THREE,{paint:mat,metal:mat}).clone(true));
    const table=item('round_wooden_table_01',3,new THREE.Mesh(new THREE.BoxGeometry(1,.8,1),mat(0)));
    const shower=item('shower_cabin',6,new THREE.Group());
    const door=fridge.obj.getObjectByName('cold-door');
    let target,hero='mark',food=1;
    const garden={working:false},items=[fridge,table,shower];
    const earth={snack:()=>food?'apple':null,quantity:()=>food,satiety:()=>45,useFood:()=>{food--;return true;}};
    const tray={children:[],replaceChildren(){this.children=[];},append(b){this.children.push(b);}};
    context.document.getElementById=id=>id==='next-actions'?tray:null;
    context.document.createElement=()=>({setAttribute:noop,querySelector:()=>({style:{}})});
    const acts=context.createObjectActs(THREE,{scene,person,resident,furniture:{items},garden,inTransit:()=>garden.travel,earth,hero:()=>hero,
        walkTo:p=>target=p,currentTarget:()=>target,message:noop,react:noop});
    function tick(count){
        while(count--){
            if(target)resident.position.set(target.x,0,target.z);
            acts.update(.05);acts.pose(.05);acts.carryPose();
        }
    }
    return {tray,acts,tick,door,garden,scene,fridge,shower,resident,food:()=>food,switchHero:()=>hero='lina',
        choose:item=>acts.options(item)[0].fn()};
}
test('За огородом следуют холодильник, перенос еды, обед и душ',async()=>{
    const a=await setup();
    a.garden.working=true;a.choose(a.fridge);a.choose(a.shower);a.tick(4);
    assert.equal(a.acts.queued,2);assert.equal(a.acts.acting,false);
    a.garden.working=false;a.tick(48);
    assert.ok(a.door.rotation.y<-1.4);assert.equal(a.food(),1);
    a.tick(62);assert.equal(a.door.rotation.y,0);
    assert.ok(a.scene.getObjectByName('snack-tray'));assert.equal(a.food(),1);
    a.tick(180);assert.equal(a.food(),0);
    assert.equal(a.acts.queued,0);assert.equal(a.resident.position.x,6);
    a.tick(240);assert.equal(a.acts.busy,false);
    assert.equal(a.scene.getObjectByName('snack-tray'),undefined);
});
test('Прерывание закрывает дверь и не списывает порцию, очередь не переходит другому герою',async()=>{
    const a=await setup();
    a.choose(a.fridge);a.choose(a.shower);a.tick(50);a.acts.cancel();
    assert.equal(a.door.rotation.y,0);assert.equal(a.food(),1);
    a.switchHero();a.tick(2);assert.equal(a.acts.queued,0);assert.equal(a.acts.busy,false);
});
test('Удалённая мебель пропускается, повторный запуск и очистка',async()=>{
    const a=await setup(),events=[];
    a.garden.working=true;a.choose(a.shower);a.shower.obj.visible=false;
    a.acts.schedule('A',()=>events.push('A'));a.acts.schedule('B',()=>events.push('B'));
    a.garden.working=false;a.tick(3);
    assert.deepEqual(events,['A','B']);
    a.garden.working=true;a.choose(a.fridge);a.acts.clearQueue();a.garden.working=false;a.tick(2);
    assert.equal(a.acts.busy,false);
});
test('Распашные и раздвижные дверцы шкафа возвращаются на место при отмене',async()=>{
    for(const id of ['chinese_cabinet','modern_wooden_cabinet']){
        const a=await setup(),it=a.shower;
        it.id=id;it.size.set(1.1,1.8,.54);
        const door=new THREE.Group();
        door.name=id+'_door_01';door.position.x=-.55;it.obj.add(door);
        a.choose(it);a.tick(48);
        if(id==='chinese_cabinet')assert.ok(Math.abs(door.quaternion.y)>.3);
        else assert.ok(door.position.x>-.4);
        a.acts.cancel();
        assert.equal(door.position.x,-.55);assert.ok(Math.abs(door.quaternion.y)<1e-6);
    }
});
test('Отмена переноса убирает тарелку и сохраняет еду',async()=>{
    const a=await setup();
    a.choose(a.fridge);a.tick(110);
    assert.ok(a.scene.getObjectByName('snack-tray'));
    a.acts.cancel();
    assert.equal(a.scene.getObjectByName('snack-tray'),undefined);
    assert.equal(a.food(),1);
});
test('Посадка и поездка удерживают дела до полного выхода из машины',async()=>{
    const a=await setup(),events=[];
    a.garden.travel=true;
    a.acts.schedule('Вскопать',()=>events.push('dig'));
    a.tick(30);
    assert.ok(a.tray.children.some(b=>b.textContent.includes('После выхода')));
    assert.deepEqual(events,[]);
    a.garden.travel=false;a.tick(2);
    assert.deepEqual(events,['dig']);assert.ok(a.tray.hidden);
});
test('Пауза сохраняет дела после работы, можно поднять задачу и убрать другую',async()=>{
    const a=await setup(),events=[];
    const press=name=>a.tray.children.find(b=>b.textContent===name).onclick();
    a.garden.working=true;
    for(const name of ['A','B','C'])a.acts.schedule(name,()=>events.push(name));
    press('Пауза');a.garden.working=false;a.tick(20);
    assert.deepEqual(events,[]);
    press('↑');press('3 · C ×');press('Продолжить');a.tick(5);
    assert.deepEqual(events,['B','A']);assert.equal(a.acts.paused,false);
});
