'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const {THREE,context:c}=require('../tools/actor-harness');
const walk=fs.readFileSync(require.resolve('../walk/walk.js'),'utf8');
vm.runInContext(walk.slice(walk.indexOf('function residentMotion()'),walk.indexOf('function typingInControl')),c);
vm.runInContext(fs.readFileSync(require.resolve('../walk/person-look.js'),'utf8'),c);

// Важно воспроизвести настоящую кривую торможения стика. При мгновенной
// подстановке нуля нога не успевала уйти в дальнюю точку бегового шага.
test('При отпускании стика на бегу таз не проваливается вслед за вытянутой ногой',async()=>{
    const dt=1/60,p=new THREE.Vector3();
    for(const id of ['resident','lina','mark','ilya','elina','rumi']){
        const a=id==='rumi'?await c.loadForestActor('resident',1.76,'elina',{base:'elina',costume:'rumi'}):
            await c.loadForestActor('resident',1.76,id);
        const gait=c.createResidentGait(a,{support:()=>0});
        // Включаем случаи, когда при торможении обе ноги в воздухе.
        for(let frames=108;frames<=123;frames+=3){
            gait.reset();
            const motion=c.residentMotion();
            a.body.position.set(0,0,0);
            a.play('idle',24,1,0);
            for(let i=0;i<30;i++)gait.update(dt,0);
            let last,start,drop=0,jump=0;
            for(let i=-frames;i<=30;i++){
                const input=motion.update(0,i<0?-1:0,null,0,dt);
                a.body.position.z+=input.vz*dt;
                gait.update(dt,input.speed);
                if(i< -1)continue;
                const height=a.joints.hips.getWorldPosition(p).y;
                if(i===-1)start=height;
                else{
                    drop=Math.max(drop,start-height);
                    jump=Math.max(jump,Math.abs(last-height));
                }
                last=height;
            }
            const label=id+' '+frames+' кадров разгона';
            assert.ok(drop<.060,label+' просадка '+drop);
            assert.ok(jump<(id==='rumi'?.025:.045),label+' скачок за кадр '+jump);
        }
    }
});

// На переходе к ходьбе длина фазы опоры увеличивается. Раньше она
// догоняла уже поднятую правую ногу до приземления левой.
test('При переходе с бега на шаг опорная нога не касается земли дважды',async()=>{
    const a=await c.loadForestActor('resident',1.76,'mark');
    const gait=c.createResidentGait(a,{support:()=>0}),motion=c.residentMotion();
    const dt=1/60,p=new THREE.Vector3(),height=foot=>foot.getWorldPosition(p).y;
    a.play('idle',24,1,0);
    for(let i=0;i<30;i++)gait.update(dt,0);
    const floor=height(a.joints.footr);
    let raised=false,landed=false;
    for(let i=-114;i<25;i++){
        const input=motion.update(0,i<0?-1:-.55,null,0,dt);
        a.body.position.z+=input.vz*dt;
        gait.update(dt,input.speed);
        if(i<0)continue;
        const right=height(a.joints.footr)-floor;
        if(right>.04)raised=true;
        if(!raised)continue;
        assert.ok(right>.02,'правая стопа вернулась на опору в кадре '+i);
        if(height(a.joints.footl)-floor<.01){landed=true;break;}
    }
    assert.ok(raised&&landed,'нет переноса веса с правой ноги на левую');
});
