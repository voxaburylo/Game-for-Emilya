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

test('Внутренняя лестница проходима в обоих направлениях без карабканья',()=>{
    const stair={x:0,z:0,y:5,treads:13,rise:2.6,size:{x:1.05,z:3.2},rot:Math.PI/2};
    const body=ctx.createBodyPhysics({floor:x=>x>1.6?7.6:5,steps:()=>[stair]});
    for(let j=0;j<13;j++){
        const x=-1.6+(j+.5)*3.2/13;
        assert.ok(Math.abs(body.support(x,0)-(5+.2*(j+1)))<.001);
    }
    for(const direction of [1,-1])for(let i=0;i<36;i++){
        const x=(i-18)*.1*direction;
        assert.equal(body.reach(x,0,x+.1*direction,0,body.support(x,0)),'walk');
    }
});

test('Спуск по ступеням не переключает жителя в свободное падение на каждом шаге',()=>{
    const stair={x:0,z:0,rot:0,size:{x:1.2,z:1.2},y:0,sy:1};
    for(const hz of [15,30,60]){
        const body=ctx.createBodyPhysics({floor:()=>0,steps:()=>[stair]});
        const p={x:0,z:.47,y:1};
        let air=0;
        for(let i=0;i<2*hz;i++){
            p.z-=.6/hz;
            if(body.update(p,1/hz,.6).falling)air++;
        }
        console.log('stair descent',hz,'Hz, falling frames',air);
        assert.equal(air,0);
        assert.ok(Math.abs(p.y)<.008);
        p.z=.49;body.reset();body.update(p,1/hz,0);
        p.x=1;
        assert.ok(body.update(p,1/hz,.6).falling,'a drop off the side is still a fall');
    }
});

test('После отпускания можно докатиться на ступеньку, но не упасть с площадки и не забраться на стенку',()=>{
    const body=ctx.createBodyPhysics({floor:x=>x<0?1:x>.4?2:.7,steps:()=>[]});
    assert.equal(body.canCoast(-.1,0,.1,0,0),true);
    assert.equal(body.canCoast(.45,0,.39,0,0),false);
    assert.equal(body.canCoast(.39,0,.45,0,0),false);
    assert.equal(body.reach(.39,0,.45,0,.7),'climb');
});
test('Торможение учитывает берег, настил над водой и уже начатое движение по мелководью',()=>{
    const body=ctx.createBodyPhysics({floor:x=>1-x,steps:()=>[]});
    assert.equal(body.canCoast(-.05,0,.01,0,1),false);
    assert.equal(body.canCoast(.05,0,.12,0,1),true);
    assert.equal(body.canCoast(.01,0,-.1,0,1),true);
    const pier=ctx.createBodyPhysics({floor:x=>x<0?1.1:1.12,steps:()=>[]});
    assert.equal(pier.canCoast(-.05,0,.01,0,1),true);
});
