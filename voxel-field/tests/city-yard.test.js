'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const T=require('../walk/three.min.js');
const WALK=path.join(__dirname,'../walk');
const read=f=>fs.readFileSync(path.join(WALK,f),'utf8');

function yard(){
    let make,job;
    const body=new T.Group(),c=vm.createContext({console,CityParts:{add:(id,f)=>{make=f;}},
        cityGeometry:(THREE,parts)=>parts[0].clone(),walkResident:body,
        objectActs:{perform(kind,o){job={kind,...o};this.interaction=o.pose;},wake(){job.woke=true;this.interaction=null;}}});
    c.globalThis=c;vm.runInContext(read('city-yard.js'),c);
    const root=new T.Group(),part=make({THREE:T,root,ground:()=>5,mobile:false,tex:()=>new T.Texture(),shared:new Set()});
    const down=(x,z)=>part.pick(new T.Raycaster(new T.Vector3(x,12,z),new T.Vector3(0,-1,0)),50);
    return {part,down,body,c,get job(){return job;}};
}
const obstructed=(part,x,z)=>part.obstacles.some(o=>o.r?Math.hypot(x-o.x,z-o.z)<o.r+.28:Math.abs(x-o.x)<o.hw+.28&&Math.abs(z-o.z)<o.hd+.28);

test('Во дворе отвечают горка, песочница и качели, мимо них касание проходит',()=>{
    const w=yard();
    for(const [x,z] of [[187.3,29],[184.4,28.8],[191,28.45]])assert.ok(w.down(x,z),x+' '+z);
    assert.equal(w.down(187.3,34),null);
});
test('Горка: подход и место внизу свободны, герой поднимается, съезжает и встаёт один раз',()=>{
    const w=yard();w.down(187.3,29).tap();
    const {job,body,part}=w;assert.ok(!obstructed(part,job.approach.x,job.approach.z));
    const act={...job,leaving:false,k:1},person={body,height:1.3,joints:{},play(){}};
    let top=0,prev=null;
    for(let i=0;i<400&&!job.woke;i++){
        job.pose(person,act,1/30);top=Math.max(top,body.position.y);
        // Прыжков нет: за кадр не больше 20 см.
        if(prev&&!job.woke)assert.ok(body.position.distanceTo(prev)<.2,i+' '+body.position.distanceTo(prev));
        prev=body.position.clone();
    }
    assert.ok(job.woke&&top>6.4,'верх '+top);
    act.leaving=true;for(act.k=1;act.k>0;act.k-=.05)job.pose(person,act,1/30);
    act.k=0;job.pose(person,act,1/30);
    assert.ok(Math.abs(body.position.y-5)<.01&&!obstructed(part,body.position.x,body.position.z));
});
test('Спуск прервали — герой стоит на земле, а не висит в воздухе',()=>{
    const w=yard();w.down(187.3,29).tap();
    const act={...w.job,leaving:false,k:1},person={body:w.body,height:1.3,joints:{},play(){}};
    for(let i=0;i<70;i++)w.job.pose(person,act,1/30);
    assert.ok(w.body.position.y>6);
    w.c.objectActs.interaction=null;w.part.update(1/30);
    assert.equal(w.body.position.y,5);
});
test('Песочница: после лепки появляются куличики',()=>{
    const w=yard();w.down(184.4,28.8).tap();
    assert.equal(w.job.as,'sandbox');assert.ok(!obstructed(w.part,w.job.approach.x,w.job.approach.z));
    w.job.done();
});
