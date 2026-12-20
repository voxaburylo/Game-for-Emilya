'use strict';
// E2: стрелки на земле к цели задания («Разнести письма»).
const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const path=require('node:path');
const WALK=path.join(__dirname,'../walk');

function load(){
    const ctx=vm.createContext({Math,JSON,Date,performance:{now:()=>0},console});
    vm.runInContext(fs.readFileSync(path.join(WALK,'goal-trail.js'),'utf8')+'\nthis.GoalTrail=GoalTrail;',ctx);
    return ctx;
}

test('стрелки стоят на прямой от жителя к цели, смотрят на цель и не заходят за неё',()=>{
    const {GoalTrail}=load();
    const from={x:0,z:0},to={x:6,z:8};          // 10 м
    const list=GoalTrail.points(from,to);
    assert.ok(list.length>=5,'есть стрелки');
    const yaw=Math.atan2(.6,.8);
    for(const a of list){
        assert.ok(Math.abs(a.x*.8-a.z*.6)<1e-9,'на прямой');
        assert.ok(a.d>=1.4&&a.d<=10-1.1+1e-9,'не у самых ног и не за целью');
        assert.ok(Math.abs(a.yaw-yaw)<1e-9,'остриём к цели');
    }
    for(let i=1;i<list.length;i++)assert.ok(list[i].d>list[i-1].d,'по порядку от жителя');
    assert.equal(GoalTrail.points(from,{x:200,z:0}).length,14,'далеко — не больше 14 стрелок впереди');
    assert.equal(GoalTrail.points(from,{x:.5,z:.5}).length,0,'у самой цели стрелок нет');
});

test('«Разнести письма»: указатель ведёт к каждой двери по очереди и пропадает после последнего письма',()=>{
    const store={};
    const el=()=>({style:{},innerHTML:'',textContent:'',querySelector(){return el();},insertBefore(){},append(){}});
    const ctx=vm.createContext({Math,JSON,Date,console,
        localStorage:{getItem:k=>store[k]??null,setItem:(k,v)=>{store[k]=v;}},
        document:{createElement:el},
        THREE:{Mesh:function(){return {geometry:{rotateX(){}},material:{},rotation:{},position:{set(){}},visible:false};},
            RingGeometry:function(){},ConeGeometry:function(){},MeshBasicMaterial:function(){},DoubleSide:2}});
    vm.runInContext(fs.readFileSync(path.join(WALK,'odd-jobs.js'),'utf8')+'\nthis.createOddJobs=createOddJobs;',ctx);
    const doors=[{x:0,z:0,ox:0,oz:1,b:{name:'Магазин'}},{x:20,z:0,ox:0,oz:1,b:{name:'Кафе'}}];
    const button=el();
    const board=Object.assign(el(),{close(){},querySelector:s=>s==='.cb-body'?Object.assign(el(),{querySelector:()=>null}):el()});
    const shown=[];let hidden=0,target=null;
    const trail={show(t){target=t;shown.push(t);},hide(){target=null;hidden++;},update(){},get target(){return target;}};
    const coins={paid:0};
    const city={doors,root:{parent:null},board};
    // Кнопка «Взять» живёт внутри строки задания: достанем её через innerHTML-заглушку.
    const origCreate=ctx.document.createElement;
    ctx.document.createElement=()=>{const r=origCreate();r.querySelector=s=>s==='button'?button:el();return r;};
    const jobs=ctx.createOddJobs(city,{pay:v=>{coins.paid-=v;return true;}},{message(){},trail});
    jobs.update({x:50,z:50});
    assert.equal(target,null,'без задания стрелок нет');
    button.onclick();
    jobs.update({x:10,z:10});
    assert.deepEqual([target.x,target.z],[0,1.6],'сначала к двери магазина');
    jobs.update({x:0,z:1.6});
    jobs.update({x:10,z:10});
    assert.deepEqual([target.x,target.z],[20,1.6],'потом к кафе');
    jobs.update({x:20,z:1.6});
    assert.equal(target,null,'после последнего письма указатель пропал');
    assert.equal(coins.paid,40);
    jobs.update({x:5,z:5});
    assert.equal(target,null);
});
