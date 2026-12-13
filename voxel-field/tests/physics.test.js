'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const source=fs.readFileSync(require.resolve('../walk/physics.js'),'utf8');
const ctx={};
vm.runInNewContext(source,ctx);

test('порог подъёма и восстановление темпа после подъёма',()=>{
    const body=ctx.createBodyPhysics({floor:x=>x>=1?2:x,steps:()=>[]});
    assert.equal(body.reach(0,0,.42,0,0),'walk');
    assert.equal(body.reach(0,0,.421,0,0),'climb');
    const pos={x:0,y:0,z:0};
    body.update(pos,.016,0);
    body.startClimb(pos,1,0);
    assert.equal(body.pace,0);
    for(let i=0;i<90;i++)body.update(pos,.016,0);
    assert.deepEqual(pos,{x:1,y:2,z:0});
    assert.equal(body.climbing,false);
    assert.equal(body.pace,1);
});

test('опора на четырёх ступенях повёрнутой лестницы и вне её',()=>{
    const stair={x:5,z:5,rot:Math.PI/2,size:{x:1.2,z:1.2},y:0,sy:1};
    const body=ctx.createBodyPhysics({floor:()=>0,steps:()=>[stair]});
    for(let i=0;i<4;i++){
        assert.equal(body.support(4.55+.3*i,5),(i+1)/4);
    }
    assert.equal(body.support(5,6),0);
});

test('телепорт сразу после приземления восстанавливает скорость',()=>{
    const body=ctx.createBodyPhysics({floor:x=>x<.5?1:0,steps:()=>[]});
    const p={x:0,y:1,z:0};
    body.update(p,1/60,0);
    p.x=1;
    let state=body.update(p,1/60,0);
    assert.equal(state.falling,true);
    for(let i=0;i<120&&state.falling;i++)state=body.update(p,1/60,0);
    assert.equal(p.y,0);
    assert.ok(state.recover>0);
    assert.equal(body.pace,.35);
    p.x=10;
    state=body.update(p,1/60,0);
    assert.equal(state.falling,false);
    assert.equal(state.recover,0);
    assert.equal(body.pace,1);
});

test('После падения с метра темп восстанавливается плавно при 15, 30 и 60 Гц',()=>{
    for(const hz of [15,30,60]){
        const body=ctx.createBodyPhysics({floor:x=>x<0?1:0,steps:()=>[]});
        const p={x:-.5,z:0};
        body.update(p,0);p.x=.5;
        for(let i=0;i<hz&&body.update(p,1/hz).falling;i++){}
        let previous=body.pace,largest=0;
        assert.equal(previous,.35);
        for(let i=0;i<hz;i++){
            body.update(p,1/hz);
            assert.ok(body.pace>=previous);
            largest=Math.max(largest,body.pace-previous);
            previous=body.pace;
        }
        assert.equal(previous,1);
        assert.ok(largest<=4.5/hz,'Скачок темпа '+largest+' при '+hz+' Гц');
    }
});

test('Перенос на край начинается только при свободном проходе сверху',()=>{
    for(const hz of [15,30,60]){
        let blocked=true;
        const body=ctx.createBodyPhysics({floor:x=>x>=0?1:0,steps:()=>[],
            clearance:(x,z,top)=>!blocked||x<.04||x>.17||top<.8});
        const p={x:-.05,z:0};
        body.update(p,0);
        assert.equal(body.startClimb(p,.3,0),false);
        assert.equal(body.climbing,false);
        blocked=false;
        assert.equal(body.startClimb(p,.3,0),true);
        for(let i=0;i<hz;i++){
            body.update(p,1/hz);
            assert.ok(p.x<0||p.y>=1);
        }
        assert.deepEqual(p,{x:.3,y:1,z:0});
    }
});
