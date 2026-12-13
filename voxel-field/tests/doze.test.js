'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {context,THREE,noop}=require('../tools/actor-harness');
vm.runInContext(fs.readFileSync(path.join(__dirname,'../walk/object-acts.js'),'utf8'),context);
async function setup(model,grade=0){
    const person=await context.loadForestActor('resident',1.72,model);
    const resident=person.body,events=[],children=new Map();
    resident.position.set(11,3,10);resident.rotation.y=.37;
    let target,bar;
    context.document.createElement=()=>({classList:{toggle:noop},querySelector(k){
        if(!children.has(k))children.set(k,{style:{}});
        return children.get(k);
    }});
    context.document.body.append=b=>{bar=b;};
    context.window={dispatchEvent:e=>events.push(e.detail)};
    context.CustomEvent=class {constructor(name,init){this.detail=init.detail;}};
    context.performance=performance;
    const acts=context.createObjectActs(THREE,{person,resident,furniture:{items:[]},earth:{},
        floorAt:(x,z)=>3+(z-10)*grade,currentTarget:()=>target,walkTo:t=>target=t});
    function frame(dt){
        resident.rotation.x=0;acts.update(dt);
        if(!acts.pose(dt))person.play('idle',24,dt);
        resident.updateMatrixWorld(true);
    }
    const bone=k=>person.joints[k].getWorldPosition(new THREE.Vector3());
    return {acts,frame,bar,events,resident,bone};
}
for(const model of ['mark','resident','lina','ilya']){
    test(model+' — присесть, лечь, проснуться без сдвига корня и резких скачков скелета',async()=>{
        const {acts,frame,bar,events,resident,bone}=await setup(model);
        const root=resident.position.clone();
        for(const hz of [10,30,60]){
            events.length=0;
            assert.equal(acts.useNeed('doze'),true);
            let prev=bone('head'),seated,asleep;
            for(let i=1;i<=10*hz&&acts.busy;i++){
                frame(1/hz);
                const head=bone('head');
                assert.ok(head.distanceTo(prev)<3.2/hz,'Скачок головы при '+i/hz);
                assert.ok(resident.position.distanceTo(root)<.001);
                prev=head;
                if(i===Math.round(1.4*hz)){
                    seated=head.y-3;
                    assert.ok(seated>.65&&seated<1);
                    assert.ok(bone('shinl').y>bone('hips').y+.2);
                }
                if(i===3*hz){
                    asleep=head.y-3;
                    assert.ok(asleep>.10&&asleep<.25);
                    assert.ok(Math.abs(resident.rotation.x)<.01);
                    assert.ok(bone('footl').y>3.045);
                    const low=new THREE.Box3().setFromObject(resident,true).min.y;
                    assert.ok(Math.abs(low-3)<.035);
                }
                if(i===7*hz+2){
                    assert.ok(acts.resting);
                    assert.ok(bar.querySelector('button').hidden);
                }
            }
            assert.ok(seated>asleep&&prev.y>4.4&&bar.hidden&&!acts.busy);
            assert.deepEqual(events.map(e=>e.phase),['start','end']);
            assert.equal(events[1].completed,true);
        }
    });
}
test('Нажатия «Проснуться» и джойстик разворачивают движение даже во время посадки',async()=>{
    const {acts,frame,bar,events,bone,resident}=await setup('mark',.21);
    for(const sleepFrames of [9,31,48,90]){
        events.length=0;
        acts.useNeed('doze');
        for(let i=0;i<sleepFrames;i++)frame(1/30);
        assert.ok(!bar.querySelector('button').hidden);
        if(sleepFrames===90)assert.ok(resident.rotation.x<-.16);
        const prev=bone('head');
        bar.querySelector('button').onclick();
        assert.equal(acts.useNeed('drink'),false);
        frame(1/30);
        assert.ok(prev.distanceTo(bone('head'))<.1);
        assert.ok(acts.busy&&!bar.hidden);
        for(let i=0;i<60;i++){acts.cancel();frame(1/30);}
        assert.equal(events.length,2);
        assert.equal(events[1].completed,false);
        assert.ok(!acts.busy&&bar.hidden&&Math.abs(resident.rotation.x)<.001);
    }
});
