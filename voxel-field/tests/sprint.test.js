'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const {THREE,context:c}=require('../tools/actor-harness');
vm.runInContext(fs.readFileSync(require.resolve('../walk/sprint.js'),'utf8'),c);
const walk=fs.readFileSync(require.resolve('../walk/walk.js'),'utf8');

function hold(s,seconds,input,hz=60){
    let t=0;
    for(let i=0;i<Math.round(seconds*hz);i++){s.update(1/hz,input);t+=1/hz;if(s.stop)break;}
    return t;
}
const run={want:true,able:true,moving:true,speed:7,energy:100};

test('Быстрый бег кончается отдышкой, потом управление возвращается само',()=>{
    for(const hz of [15,30,60]){
        const s=c.createSprint();
        const t=hold(s,20,run,hz);
        assert.ok(s.stop&&t>8.5&&t<11,'hz='+hz+' t='+t);
        let rest=0;while(s.stop&&rest<10){s.update(1/hz,{...run,speed:0});rest+=1/hz;}
        assert.ok(rest>2&&rest<2.8,'rest='+rest);
        s.update(1/hz,run);
        assert.equal(s.boost,false,'сразу снова мчаться нельзя');
        assert.equal(s.hold,1,'обычным бегом можно');
        assert.ok(hold(s,7,{...run,want:false,speed:0},hz)>6.9);
        s.update(1/hz,run);assert.equal(s.boost,true);
    }
});
test('Сонный герой выдыхается раньше, у стены дыхание не тратится',()=>{
    const fresh=hold(c.createSprint(),20,run),sleepy=hold(c.createSprint(),20,{...run,energy:0});
    assert.ok(sleepy<fresh-2);
    const s=c.createSprint();hold(s,5,{...run,speed:0});assert.equal(s.breath,1);
});
test('Посадка в машину или вода сразу снимают остановку',()=>{
    const s=c.createSprint();hold(s,20,run);assert.ok(s.stop);
    s.update(1/60,{...run,able:false});
    assert.equal(s.stop,false);assert.equal(s.boost,false);assert.equal(s.hold,1);
});
test('Обычная скорость бега прежняя, быстрый бег около 7 м/с и плавно сбрасывается',()=>{
    const ctx={clamp:(v,a,b)=>Math.max(a,Math.min(b,v))};
    const make=vm.runInNewContext(walk.slice(walk.indexOf('function residentMotion('),walk.indexOf('function typingInControl('))+'\nresidentMotion',ctx);
    for(const hz of [15,30,60]){
        const m=make();let v;
        const go=(sec,sprint)=>{for(let i=0;i<sec*hz;i++)v=m.update(0,1,null,0,1/hz,null,sprint).speed;return v;};
        assert.ok(Math.abs(go(2,false)-4.85)<.01);
        assert.ok(Math.abs(go(1.5,true)-7)<.01);
        assert.ok(go(1/hz,false)>6,'без рывка');
        assert.ok(Math.abs(go(1.5,false)-4.85)<.01);
    }
});
test('Клип быстрого бега есть у каждого жителя и шагает в ногу с обычным',async()=>{
    for(const model of ['resident','mark','ilya','lina','elina','girl']){
        const actor=await c.loadForestActor('resident',1.76,model);
        assert.ok(actor.has('sprint'),model);
        assert.ok(Math.abs(actor.duration('sprint')-actor.duration('run'))<.01,model);
    }
});
test('На отдышке стопы стоят, ладони у колен, после неё поза возвращается',async()=>{
    for(const model of ['resident','mark','elina']){
        const actor=await c.loadForestActor('resident',1.76,model);
        const gait=c.createResidentGait(actor,{support:()=>0,falling:false}),pose=c.createWindedPose(actor);
        const at=n=>{actor.body.updateMatrixWorld(true);return actor.joints[n].getWorldPosition(new THREE.Vector3());};
        for(let i=0;i<30;i++)gait.update(1/60,0);
        const foot=at('footl'),head=at('head').y;
        for(let i=0;i<90;i++){
            gait.update(1/60,0);pose.update(1/60,1,1);
            assert.ok(at('footl').distanceTo(foot)<.012,model+' стопа '+at('footl').distanceTo(foot));
        }
        for(const s of ['l','r'])assert.ok(at('hand'+s).distanceTo(at('shin'+s))<actor.height*.15,model+' ладонь '+at('hand'+s).distanceTo(at('shin'+s))/actor.height);
        assert.ok(at('head').y<head-actor.height*.12,model);
        for(let i=0;i<30;i++)gait.update(1/60,0);
        assert.ok(Math.abs(at('head').y-head)<.03,model+' не выпрямился');
    }
});
