'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const {WALK}=require('../tools/harness');

function controls(){
    const stick={style:{},offsetWidth:20};
    const pad={querySelector:()=>stick,setPointerCapture(){},
        getBoundingClientRect:()=>({left:0,top:0,width:100,height:100})};
    const ctx=vm.createContext({document:{querySelector:()=>pad,addEventListener(){}},window:{addEventListener(){}}});
    const read=id=>fs.readFileSync(path.join(WALK,id+'.js'),'utf8');
    vm.runInContext(read('walk').split('// Step through the cells')[0],ctx);
    vm.runInContext(read('physics'),ctx);
    vm.runInContext(read('collision'),ctx);
    return {ctx,pad};
}

for(const hz of [10,30,60]){
    test('Диагональ джойстика не превращается в круг при автоповороте, '+hz+' Гц',()=>{
        const {ctx}=controls(),camera=ctx.chaseCamera(),motion=ctx.residentMotion();
        let yaw=0,x=0,z=0;
        for(let i=0;i<6*hz;i++){
            const angle=camera.heading(yaw)-Math.PI/4;
            const {vx,vz}=motion.update(Math.sin(angle),Math.cos(angle),null,0,1/hz);
            x+=vx/hz;z+=vz/hz;
            yaw=camera.update(yaw,vx/hz,vz/hz,1/hz,false);
        }
        assert.ok(z>17&&Math.abs(x+z)<.01,'Ушёл с прямой '+JSON.stringify({x,z,yaw}));
        assert.ok(yaw<-.12&&yaw>=-.45);
        camera.update(yaw,0,0,1/hz,false);
        assert.equal(camera.heading(yaw),yaw);
        camera.update(yaw,.1,.1,1/hz,false);
        camera.pause();
        assert.equal(camera.heading(1.2),1.2);
    });

    test('Дверной проём, подъём на фундамент и плавный спад после гребня, '+hz+' Гц',()=>{
        const {ctx}=controls(),collision=ctx.createCollision();
        collision.add((x0,z0,x1,z1,out)=>{
            for(const side of [-1,1])out.push({x:side*1.45,z:0,hw:1,hd:.1,rot:0});
        });
        const body=ctx.createBodyPhysics({floor:(x,z)=>z<0?.12*z:.72,steps:()=>[]});
        const p={x:.14,z:-1};
        body.update(p,0);
        let climbs=0;
        for(let i=0;i<3*hz;i++){
            if(!body.climbing){
                const next=collision.move(p.x,p.z,p.x,p.z+1.3/hz);
                if(body.reach(p.x,p.z,next.x,next.z,p.y)==='climb'){
                    body.startClimb(p,next.x,next.z+.3);climbs++;
                }else Object.assign(p,next);
            }
            body.update(p,1/hz);
            assert.equal(body.falling,false);
        }
        assert.equal(climbs,1);
        assert.ok(p.z>2&&p.y===.72);
        let hill=3;
        const clear=ctx.ridgeCamera((x,z)=>z<-1?hill:0);
        let tilt=clear(p,0,11,.22,1/hz,1,true);
        assert.ok(tilt>.22);
        hill=0;
        for(let i=0;i<2*hz;i++){
            const next=clear(p,0,11,.22,1/hz,2,true);
            assert.ok(next<=tilt&&next>=.22);tilt=next;
        }
        assert.ok(tilt<.221);
    });
}

test('Два пальца на сцене отменяют выделение, третий независимо ведёт джойстик',()=>{
    const {ctx,pad}=controls(),canvas={setPointerCapture(){}};
    let stops=0,cancels=0;
    const moves=[];
    const axes=ctx.bindWalkStick(()=>{},()=>stops++);
    const active=ctx.bindScenePointers(canvas,{down(){},up(){assert.fail('Покупка после отмены');},
        cancel(){cancels++;}},(x,y,twist,zoom)=>moves.push({twist,zoom}));
    const touch=(pointerId,clientX,clientY)=>({button:0,pointerId,clientX,clientY});
    pad.onpointerdown(touch(3,50,10));
    canvas.onpointerdown(touch(1,100,100));
    canvas.onpointerdown(touch(2,155,100));
    canvas.onpointermove(touch(2,172,120));
    canvas.onpointercancel(touch(2));
    canvas.onpointerup(touch(1));
    assert.ok(moves[0].twist>0&&moves[0].zoom>1);
    assert.equal(cancels,1);assert.equal(active(),false);
    assert.equal(axes.forward,1);
    pad.onlostpointercapture(touch(3));
    pad.onpointermove(touch(3,50,10));
    assert.equal(axes.forward,0);assert.equal(stops,1);
});

test('Исчезнувший до захвата палец не блокирует следующий жест',()=>{
    const {ctx,pad}=controls();
    const reject=()=>{throw Object.assign(new Error(),{name:'NotFoundError'});};
    const axes=ctx.bindWalkStick(()=>{},()=>{});
    const touch={pointerId:3,button:0,clientX:50,clientY:10};
    pad.setPointerCapture=reject;
    pad.onpointerdown(touch);
    pad.setPointerCapture=()=>{};
    pad.onpointerdown({...touch,pointerId:4});
    assert.equal(axes.forward,1);
    const canvas={setPointerCapture:reject};
    let downs=0;
    const active=ctx.bindScenePointers(canvas,{down(){downs++;},cancel(){assert.fail();}},()=>{});
    canvas.onpointerdown(touch);
    assert.equal(active(),false);
    canvas.setPointerCapture=()=>{};
    canvas.onpointerdown({...touch,pointerId:4});
    assert.equal(downs,1);
});
