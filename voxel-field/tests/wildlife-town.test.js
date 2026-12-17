'use strict';
// Дикие звери держатся природы: не выходят на улицы города и во дворы игроков.
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');
const {context:c,noop}=require('../tools/actor-harness');
c.Image=class{set src(value){this.height=1;queueMicrotask(()=>this.onload());}};
c.setInterval=noop;
vm.runInContext(fs.readFileSync(path.join(__dirname,'../walk/wildlife.js'),'utf8'),c);
c.surveyHeight=()=>9;
// «Город» — всё восточнее x=0, «двор» — квадрат на западе.
const yard=(x,z)=>x>-45&&x<-20&&z>25&&z<50;
const settled=(x,z)=>x>0?2:yard(x,z)?1:0;
function herd(){
    const h=c.createWildlife({plants:[],x:-80,z:-80,width:180,depth:200});
    h.setObstacles({blocked:()=>false,cross:()=>false,settled});
    return h;
}
function run(h,seconds,person){for(let t=0;t<seconds*20;t++)h.update(1/20,person);}
test('Wild animals walk out of the town and yards and stay out',()=>{
    const h=herd(),person={x:-30,z:70};
    // всех зверей ставим прямо на улицу и во двор
    h.animals.forEach((a,i)=>{a.x=i%2?6+i:-32;a.z=i%2?40+i*3:30+i*2;a.goal=null;a.wait=0;});
    run(h,90,person);
    const inside=h.animals.filter(a=>!a.tamed&&settled(a.x,a.z));
    assert.equal(inside.map(a=>a.type+' '+a.x.toFixed(1)+','+a.z.toFixed(1)).join('; '),'');
    for(const a of h.animals)assert.equal(settled(a.home.x,a.home.z),0,a.type+' home in town');
    let visits=0;
    for(let t=0;t<20*240;t++){h.update(1/20,person);if(t%20===0)for(const a of h.animals)if(!a.tamed&&settled(a.x,a.z))visits++;}
    assert.equal(visits,0);
});
test('A tamed animal still follows its owner into town',()=>{
    const h=herd(),person={x:8,z:60};
    const horse=h.animals.find(a=>a.type==='horse');
    h.animals.splice(0,h.animals.length,horse);
    Object.assign(horse,{tamed:true,stay:null,x:-4,z:60,trust:100});
    run(h,20,person);
    assert.ok(horse.x>0,'horse x '+horse.x);
});
