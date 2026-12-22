'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm'),fs=require('node:fs');
const {context:c,THREE:T,noop}=require('../tools/actor-harness');
const source=name=>fs.readFileSync(require.resolve('../walk/'+name+'.js'),'utf8');
let time=Date.UTC(2026,5,15,12);
const hour=3600000;
Object.assign(c,{performance,atob,Date:class extends Date{static now(){return time;}},setInterval:noop,setTimeout:noop,
    wallKey:(x,z,axis)=>axis+':'+x+','+z,Image:class{},window:c});
const pen=new Proxy({},{get:(_,k)=>k==="createRadialGradient"?()=>({addColorStop:noop}):noop,set:()=>true});
const elements={};
c.document.querySelector=()=>null;
c.document.createElement=()=>({style:{},dataset:{},hidden:true,getContext:()=>pen,setAttribute:noop,
    addEventListener(k,fn){elements[this.id]=this;this[k]=fn;}});
for(const file of ['wildlife','fence-rustic','farm','garden-care'])vm.runInContext(source(file),c,{filename:file});
async function yard({ago=0,last=ago,eggs=0,closed=true,ground=()=>0}={}){
    const fences=[];
    if(closed)for(let i=-1;i<=2;i++)for(const v of [-1,3]){
        fences.push({x:i,z:v,axis:'x',gate:i===1&&v===3},{x:v,z:i,axis:'z'});
    }
    const data={coops:[{x:0,z:0,eggs,fedAt:time-ago,lastLay:time-last}],fences,
        hens:[-1,0,1].map(x=>({x,z:2,coop:0,state:'home',tint:1}))};
    let saved=JSON.stringify(data),fail=false;
    c.localStorage={getItem:()=>saved,setItem(k,v){if(fail)throw Error('quota');saved=v;}};
    const earth={workable:()=>false,terrainRevision:1,revision:1,walls:new Map(),family:{harvest:{egg:0,wheat:2}},touch(){this.revision++;return true;}};
    const scene=new T.Scene(),farm=c.createFarm(T,scene,{earth,ground,message:noop});
    await farm.ready;
    const hero={x:4,z:3},tick=()=>{for(let i=0;i<32;i++)farm.update(1/30,hero);};
    const open=()=>farm.tap({ray:new T.Ray(new T.Vector3(.5,10,.5),new T.Vector3(0,-1,0))},hero);
    const click=action=>elements['farm-panel'].click({target:{closest:()=>({dataset:{farmPanel:action}})}});
    return {farm,earth,terrain(){earth.terrainRevision++;},coop:farm.coops[0],tick,open,click,scene,harvest:earth.family.harvest,fail(){fail=true;},read:()=>JSON.parse(saved)};
}

test('After a day away eggs laid before feed expiry are still in the nest, exactly once',async()=>{
    const y=await yard({ago:25*hour,last:hour+360000});
    y.tick();assert.equal(y.coop.eggs,6);y.tick();assert.equal(y.coop.eggs,6);
    y.open();y.click('eggs');y.click('eggs');assert.equal(y.harvest.egg,6);
    assert.equal(y.read().coops[0].eggs,0);
    const open=await yard({closed:false,ago:25*hour});open.tick();assert.equal(open.coop.eggs,0);
});
test('Cold start settles laying before immediate feeding and keeps the twelve egg cap',async()=>{
    const y=await yard({ago:13*hour});
    y.open();y.click('feed');assert.equal(y.coop.eggs,12);
    assert.equal(y.harvest.wheat,1);y.click('feed');assert.equal(y.harvest.wheat,1);
});
test('Failed farm save does not duplicate eggs or consume grain',async()=>{
    const y=await yard({eggs:3,ago:13*hour,last:0});
    y.open();y.fail();y.click('eggs');y.click('feed');
    assert.deepEqual(y.harvest,{egg:0,wheat:2});assert.equal(y.coop.eggs,3);
    assert.equal(y.coop.fedAt,time-13*hour);
});
test('A home hen cannot walk through the closed gate on a stale goal',async()=>{
    const y=await yard(),h=y.farm.hens[2];
    assert.ok(y.farm.fenced(.5,.5));assert.ok(y.farm.enclosed(0));
    h.goal={x:1,z:4};h.heading=0;
    y.tick();assert.ok(h.z<2.5,'escaped to '+h.z);assert.equal(h.state,'home');
});
test('The egg meshes sit on the actual ground on a slope, including after terrain edits',async()=>{
    let slope=.23;
    const ground=(x,z)=>slope*(x-z),y=await yard({ground,eggs:12});
    const coop=y.scene.getObjectByName('farm').children.find(o=>o.userData.eggs);
    for(const grade of [.23,-.18]){
        slope=grade;y.tick();
        for(const egg of coop.userData.eggs){
            const p=egg.getWorldPosition(new T.Vector3());
            assert.ok(Math.abs(p.y-.048-ground(p.x,p.z))<.01,'gap '+(p.y-.048-ground(p.x,p.z)));
        }
        y.terrain?.();
    }
});
test('A preview has only one confirmation and the invalid preview still has an exit',async()=>{
    const y=await yard();y.farm.start('coop');
    y.farm.up({x:.5,z:.5});const bar=elements['farm-bar'];
    assert.match(bar.innerHTML,/data-farm-bar="discard"/);
    assert.doesNotMatch(bar.innerHTML,/data-farm-bar="done"/);
});
test('A failed inventory write rolls back the nest and feed timer on disk as well',async()=>{
    const y=await yard({eggs:4,ago:15*hour,last:0});
    y.earth.touch=()=>false;
    y.open();y.click('eggs');y.click('feed');
    assert.deepEqual(y.harvest,{egg:0,wheat:2});
    assert.equal(y.read().coops[0].eggs,4);assert.equal(y.read().coops[0].fedAt,time-15*hour);
});
test('After feeding, grain is disabled while the hens are full',async()=>{
    const y=await yard({ago:15*hour});y.open();y.click('feed');
    assert.match(elements['farm-panel'].innerHTML,/data-farm-panel="feed" disabled/);
});
test('Deer only eat the original, unfenced, growing crop at the moment of the bite',()=>{
    let closed=false,b={x:4,z:7,covered:1,planted:1,crop:'carrot'},eaten=0;
    const deer=c.farmGarden({beds:new Map([['4,7',b]]),bedAt:()=>b,growth:()=>.6,graze:()=>{eaten++;return b.crop;}},{fenced:()=>closed});
    const [target]=deer.beds();
    closed=true;assert.equal(deer.beds().length,0);assert.equal(deer.eat(target),null);
    closed=false;b.planted++;assert.equal(deer.eat(target),null);
    c.WorldWeather={winter:true};assert.equal(deer.beds().length,0);
    c.WorldWeather.winter=false;assert.equal(deer.eat(deer.beds()[0]),'carrot');assert.equal(eaten,1);
});

async function plot(){
    const scene=new T.Scene(),camera=new T.PerspectiveCamera(),ground=(x,z)=>.18*x-.16*z;
    c.WorldWeather={winter:false};
    c.localStorage={getItem:()=>null,setItem:noop};
    const bed={x:0,z:0,crop:'carrot',planted:time,covered:time,weeds:2};
    const earth={revision:1,terrainRevision:0,landscape:new Map(),beds:new Map([['0,0',bed]]),
        bedAt:(x,z)=>x===0&&z===0?bed:null,growth:()=>.5,waterWait:()=>0,save:noop,touch:noop};
    const local={...T,GLTFLoader:class{load(url,ready){ready({scene:new T.Mesh(new T.BoxGeometry(),new T.MeshBasicMaterial())});}}};
    const acts={water:noop,perform(k,job){this.job=job;}};
    const garden={careSpot:()=>({stand:{x:0,z:.38},floor:0,yaw:0,pitch:0,roll:0})};
    const care=c.createGardenCare(local,{scene,earth,ground,camera,acts,garden,message:noop,mobile:true});
    await Promise.resolve();
    const update=(x=0)=>{time+=800;care.update(.033,{x,z:0});};
    const weeds=scene.children.find(m=>m.isInstancedMesh&&m.instanceMatrix.count===120);
    return {care,ground,bed,acts,garden,update,weeds};
}
test('Weeds return with the player, meet the slope at each stem, and vanish in snow',async()=>{
    const {update,weeds,ground}=await plot();update(50);assert.equal(weeds.count,0);
    update();assert.equal(weeds.count,2);
    for(let i=0;i<2;i++){
        const m=new T.Matrix4();weeds.getMatrixAt(i,m);
        const v=new T.Vector3().setFromMatrixPosition(m);
        assert.ok(Math.abs(v.y-ground(v.x,v.z)+.01)<.001);
    }
    c.WorldWeather.winter=true;update();assert.equal(weeds.count,0);
});
test('Cancelled watering immediately restores the hint and releases its old ring material',async()=>{
    const {care,bed,acts,update}=await plot();update();
    const icon=()=>care.icons.get('0,0');
    let disposed=false;icon().ring.material.addEventListener('dispose',()=>disposed=true);
    acts.busy=true;assert.ok(care.run('water',[bed]));update();assert.equal(icon(),undefined);
    acts.busy=false;update();assert.equal(icon()?.need,'water');assert.ok(disposed);
    acts.water=()=>false;assert.equal(care.run('water',[bed]),false);
    c.WorldWeather.winter=true;assert.equal(care.run('weed',[bed]),false);
});
test('Weeding uses the harvest reach, stops at a blocked bed and reports the right action',async()=>{
    const actor=await c.loadForestActor('resident',1.76,'mark');
    const {care,ground,bed,acts,garden,weeds,update}=await plot();update();
    const [x,,z]=require('../walk/models/tool-poses.json').mark.plantRelease.origin;
    garden.careSpot=(a,b)=>({stand:{x:a-x,z:b-z},floor:ground(a-x,b-z),yaw:0,pitch:0,roll:0});
    assert.ok(care.run('weed',[bed]));
    const job=acts.job;
    assert.match(job.careLabel,/Прополює/);
    actor.body.position.set(job.spot.x,ground(job.spot.x,job.spot.z),job.spot.z);
    const matrix=new T.Matrix4();weeds.getMatrixAt(0,matrix);
    const root=new T.Vector3().setFromMatrixPosition(matrix);root.y+=.14;
    for(let i=0;i<=33;i++)job.pose(actor,{...job,t:i/30,from:{yaw:0}},1/30);
    const hand=actor.joints.seedr.getWorldPosition(new T.Vector3());
    assert.ok(hand.distanceTo(root)<.08,'hand '+hand.toArray());
    garden.careSpot=()=>null;
    assert.equal(care.run('weed',[bed]),false);
});

test('The floating nest image itself opens the coop, even above the roof',async()=>{
    const y=await yard({eggs:3});y.tick();
    const ray=new T.Ray(new T.Vector3(.5,2.6,6),new T.Vector3(0,0,-1));
    assert.equal(y.farm.tap({ray},{x:.5,z:3}),true);
    assert.equal(elements['farm-panel'].hidden,false);
    y.click('eggs');assert.equal(y.harvest.egg,3);
});

test('A fence completed behind a hen does not strand it as an untouchable home hen',async()=>{
    const y=await yard(),h=y.farm.hens[1];
    h.x=1;h.z=3.2;h.wait=5;y.tick();
    assert.equal(h.state,'loose');
    const ray=new T.Ray(new T.Vector3(1,6,h.z),new T.Vector3(0,-1,0));
    assert.ok(y.farm.tap({ray},{x:1,z:3.2}));assert.equal(h.state,'follow');
    for(let i=0;i<80;i++)y.farm.update(1/30,{x:1,z:0});
    assert.equal(h.state,'home');assert.ok(h.z<2.5);
});
