'use strict';
// Косули приходят есть огород без забора, их можно прогнать, огороженный огород цел.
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
// двор игрока — квадрат, в нём грядка капусты
const yard=(x,z)=>x>-45&&x<-25&&z>66&&z<80;
function world(beds){
    const h=c.createWildlife({plants:[],x:-120,z:-40,width:200,depth:220});
    h.setObstacles({blocked:()=>false,cross:()=>false,settled:(x,z)=>yard(x,z)?1:0});
    const eaten=[],notes=[];
    h.setGarden({beds:()=>beds.filter(b=>!b.gone&&!b.fenced),eat(b){const bed=beds.find(q=>q.x===b.x&&q.z===b.z);if(!bed||bed.gone)return null;bed.gone=true;eaten.push(bed.crop);return bed.crop;}});
    h.onNotice((a,what)=>notes.push(what));
    // только косули: остальным звери не мешают тесту
    const keep=h.animals.filter(a=>a.type==='deer'||a.type==='stag');
    h.animals.splice(0,h.animals.length,...keep);
    for(const a of keep){a.hunger=.9;a.wait=0;}
    return {h,eaten,notes};
}
const run=(h,seconds,person)=>{for(let t=0;t<seconds*20;t++)h.update(1/20,person);};
test('A hungry roe deer walks to an unfenced cabbage bed and eats it, then leaves',()=>{
    const beds=[{x:-36,z:72,crop:'cabbage'}];
    const {h,eaten,notes}=world(beds),far={x:-36,z:30};
    run(h,240,far);
    assert.deepEqual(eaten,['cabbage']);
    assert.ok(notes.includes('raid')&&notes.includes('ate'),notes.join());
    run(h,90,far);
    const left=h.animals.filter(a=>yard(a.x,a.z));
    assert.equal(left.length,0,'still in the yard');
});
test('A fenced bed is safe',()=>{
    const beds=[{x:-36,z:72,crop:'cabbage',fenced:true}];
    const {h,eaten}=world(beds);
    run(h,300,{x:-36,z:30});
    assert.deepEqual(eaten,[]);
    assert.ok(h.animals.every(a=>!yard(a.x,a.z)));
});
test('Running at an eating deer chases it away and saves the crop',()=>{
    const beds=[{x:-36,z:72,crop:'carrot'}];
    const {h,eaten,notes}=world(beds);
    const person={x:-50,z:76};   // стоим спокойно в 14 м от грядки
    let raider=null;
    for(let t=0;t<20*240&&!raider;t++){h.update(1/20,person);raider=h.animals.find(a=>a.intent==='raid'&&Math.hypot(a.x+36,a.z-72)<2.5);}
    assert.ok(raider,'deer never reached the bed');
    // подбегаем к косуле бегом
    for(let t=0;t<20*8;t++){
        const d=Math.hypot(raider.x-person.x,raider.z-person.z);
        if(d>1.5){person.x+=(raider.x-person.x)/d*4/20;person.z+=(raider.z-person.z)/d*4/20;}
        h.update(1/20,person);
    }
    assert.deepEqual(eaten,[]);
    assert.ok(notes.includes('chased'),notes.join());
    run(h,120,{x:-36,z:30});
    assert.deepEqual(eaten,[],'came back too soon');
});
test('Deer do not eat crops they do not like and tamed deer never raid',()=>{
    const {h,eaten}=world([{x:-36,z:72,crop:'garlic'}]);
    run(h,200,{x:-36,z:30});
    assert.deepEqual(eaten,[]);
    const w=world([{x:-36,z:72,crop:'lettuce'}]);
    for(const a of w.h.animals)Object.assign(a,{tamed:true,stay:{x:Math.round(a.x),z:Math.round(a.z)}});
    run(w.h,200,{x:-36,z:30});
    assert.deepEqual(w.eaten,[]);
});
