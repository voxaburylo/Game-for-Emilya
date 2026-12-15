'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const {THREE:T,context:c,noop}=require('../tools/actor-harness');
for(const file of ['tools','object-acts','animal-care','earth'])vm.runInContext(fs.readFileSync(path.join(__dirname,'../walk/'+file+'.js'),'utf8'),c);
const v=(...p)=>new T.Vector3(...p);
c.window={dispatchEvent:noop};
c.CustomEvent=class {};
c.performance=performance;
async function fixture(model='mark'){
    const person=await c.loadForestActor('resident',1.76,model);
    const resident=person.body,scene=new T.Scene(),button={},elements={};
    scene.add(resident);
    c.document.createElement=()=>({style:{},dataset:{},setAttribute:noop,
        querySelector:s=>s==='button'?button:{style:{}},addEventListener(k,fn){elements[this.id+'/'+k]=fn;}});
    let target,blocked=false;
    const collision={clearReach:()=>!blocked};
    const acts=c.createObjectActs(T,{scene,person,resident,walkTo:p=>target=p,currentTarget:()=>target,
        message:noop,react:noop,collision,earth:{}});
    const tick=(n,check=noop)=>{
        for(let i=0;i<n;i++){acts.update(1/30);if(!acts.pose(1/30))person.play('idle',24,1/30);check(i);}
    };
    return {acts,person,scene,resident,collision,tick,elements,block(){blocked=true;},get target(){return target;}};
}
test('Food stays in inventory until contact, including interruption and moving wildlife',async()=>{
    const a={x:0,z:-2,y:0,yaw:0,type:'husky',name:'',actor:{},spec:{body:.45},trust:66,kind:{food:{egg:20}}};
    const g=await fixture(),earth={family:{harvest:{egg:4}},quantity:id=>earth.family.harvest[id],touch:noop};
    let feeds=0;
    const wildlife={animals:[a],title:()=>'',feeling:()=>'',doing:()=>'',needs:()=>[],memories:()=>[],feed(){feeds++;}};
    const care=c.createAnimalCare({...g,wildlife,earth,message:noop,point:a=>({...a,r:.45})});
    const click=()=>{
        care.update(.1,g.resident.position);
        assert.ok(care.tap({ray:new T.Ray(v(),v(0,0,-1))},g.resident.position));
        g.elements['animal-panel/click']({target:{closest:()=>({dataset:{care:'feed',food:'egg'}})}});
    };
    click();assert.equal(earth.quantity('egg'),4);assert.ok(g.target);
    g.acts.cancel();g.tick(60);assert.equal(feeds,0);
    click();g.resident.position.set(g.target.x,0,g.target.z);g.tick(9);
    a.x+=1;g.tick(80);assert.equal(feeds,0);
    a.x=0;click();g.resident.position.set(g.target.x,0,g.target.z);g.tick(120);
    assert.equal(feeds,1);assert.equal(earth.quantity('egg'),3);
    g.block();click();g.tick(100);assert.equal(feeds,1);assert.equal(earth.quantity('egg'),3);
});
test('Working boot steps onto the actual shovel shoulder as the blade cuts',async()=>{
    for(const model of ['resident','mark','lina','ilya','elina']){
        const a=await c.loadForestActor('resident',1.76,model),spade=await c.loadGardenSpade();
        for(let i=0;i<=72;i++){
            const t=i/100;a.play('dig',24,.028,t);
            c.fitGardenContacts(a,{kind:'dig'},t,()=>0);
            c.poseGardenSpade(a,spade,t);
            const foot=a.joints.footr.getWorldPosition(v());
            const left=a.joints.footl.getWorldPosition(v());
            assert.ok(left.y<.12&&left.y>.04);
            if(i===45){
                const lip=spade.localToWorld(v(.070,.746,.004));
                const distance=foot.distanceTo(lip);
                assert.ok(foot.y>lip.y&&distance<.19,model+' boot to tread '+distance);
            }
            if(i>66)assert.ok(Math.abs(foot.z)<.08&&foot.y<.12);
        }
    }
});
test('A low bowl, a pet and a large animal each receive food from a palm at their height',async()=>{
    for(const model of ['resident','mark','lina','ilya','elina']){
        const g=await fixture(model),offer=c.createCompanionInteraction({...g,message:noop});
        for(const [height,radius] of [[.09,0],[.26,.16],[.58,.45],[g.person.height*.78,1]]){
            const animal={x:0,y:0,z:-2};
            g.resident.position.set(0,0,0);
            let accepted=0;
            offer({animal,kind:'feed',bowl:!radius,height,radius,available:()=>true,
                accept(){
                    accepted++;
                    assert.ok(g.person.grip.r.point(v()).distanceTo(v(0,height,-2+radius))<.07,model+' '+height);
                }});
            g.resident.position.set(g.target.x,0,g.target.z);
            g.tick(22);assert.equal(accepted,0);
            g.tick(50);assert.equal(accepted,1);assert.ok(!g.acts.busy);
        }
    }
});
test('Both hands stay on the watering can through the entire tilt',async()=>{
    for(const model of ['resident','mark','lina','ilya','elina']){
        const a=await c.loadForestActor('resident',1.76,model),can=new T.Group();
        can.scale.setScalar(1.5);
        a.body.rotation.y=-.73;
        for(let i=0;i<=10;i++){
            a.play('idle',24,.05);
            c.poseResidentProp(a,can,'can',1,i/10);
            const brace=can.localToWorld(v(.081,.064,.14));
            assert.ok(a.grip.l.point(v()).distanceTo(brace)<.035,model+' brace '+i);
            assert.ok(a.grip.r.point(v()).distanceTo(can.position)<.01);
        }
    }
});
test('Harvest follows the fruit instead of pulling all crops up by their roots',async()=>{
    for(const model of ['resident','mark','lina','ilya','elina']){
        const a=await c.loadForestActor('resident',1.76,model);
        for(const [crop,height] of [['carrot',.055],['raspberry',.46],['corn',.69]]){
            const job={kind:'harvest',crop,x:.17,z:-.35,floor:0,surface:0};
            for(let i=0;i<=22;i++){
                const t=i/50;
                a.play('harvest',24,.05,c.gardenWorkPhase(job,t));c.fitGardenContacts(a,job,t,()=>0);
            }
            const tip=a.joints.seedr.getWorldPosition(v());
            assert.ok(tip.distanceTo(v(job.x,height,job.z))<.06,model+' '+crop+' '+tip.toArray());
        }
    }
});
test('Wild berry and ground pickups turn the short way and touch different heights',async()=>{
    for(const model of ['mark','elina']){
        const a=await c.loadForestActor('resident',1.76,model);
        for(const berry of [false,true]){
            a.body.rotation.y=-Math.PI+.22;
            const pick=berry?{i:0,x:0,z:.59,yaw:Math.PI}:{s:{x:0,z:.41},yaw:Math.PI};
            for(let i=0;i<=22;i++){
                pick.phase=i/50;c.poseFieldPickup(a,pick,.04,()=>0);
                assert.ok(Math.abs(a.body.rotation.y+Math.PI)<.25);
            }
            const tip=a.joints.seedr.getWorldPosition(v());
            assert.ok(tip.distanceTo(v(0,berry?.41:.056,berry?.4:.41))<.11,model+' '+berry+' '+tip.toArray());
        }
    }
});
test('Domestic pet and bowl: cancel, feed, pet and remove a bowl before arrival',async()=>{
    const g=await fixture(),furniture={items:[]};
    const init={food:3,pets:[{kind:'cat',x:0,z:-1.5,food:23,mode:'stay'}]};
    c.window.addEventListener=noop;c.setTimeout=noop;
    c.fetch=()=>new Promise(noop); // Simulate pending pet assets, without network access.
    c.localStorage={getItem:()=>JSON.stringify(init)};
    vm.runInContext(fs.readFileSync(path.join(__dirname,'../walk/pets.js'),'utf8'),c);
    const pets=c.createPets(T,g.scene,{...g,hero:()=>g.resident.position,floor:()=>0,
        earth:{revision:1,landscape:new Map()},furniture,message:noop});
    const cat=pets.pets[0],base=cat.food,animalLove=cat.love;
    function click(pet){
        assert.ok(pets.tap({ray:new T.Ray(v(),v(0,0,-1))}));
        g.elements['pet-panel/click']({target:{closest:()=>({dataset:{pet}})}});
        assert.ok(g.target);
    }
    const arrive=()=>{g.resident.position.set(g.target.x,0,g.target.z);g.tick(90);};
    click('feed');g.acts.cancel();g.tick(60);assert.equal(c.Pets.food,3);assert.equal(cat.food,base);
    click('feed');arrive();assert.equal(c.Pets.food,2);assert.ok(cat.food>base);
    click('pet');arrive();assert.ok(cat.love>animalLove+3);
    const bowl={id:'pet_bowl',x:1,z:-1,y:0,obj:new T.Group()};
    furniture.items.push(bowl);click('feed');furniture.items.pop();g.tick(1);
    assert.equal(c.Pets.food,2);assert.ok(!g.acts.busy);
    furniture.items.push(bowl);click('feed');arrive();
    assert.equal(c.Pets.food,1);assert.equal(bowl.obj.getObjectByName('kibble').visible,true);
});
