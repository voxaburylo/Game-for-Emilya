'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const {context:c,THREE:T}=require('../tools/actor-harness');
for(const file of ['person-look','elina-look']){
    vm.runInContext(fs.readFileSync(require.resolve('../walk/'+file+'.js'),'utf8'),c);
}
vm.runInContext('Math.random=()=>.37',c);
const v=(...xyz)=>new T.Vector3(...xyz),degree=Math.PI/180;
const models=['resident','mark','lina','ilya','dress','rumi'];
function load(id){
    const child=id==='dress'||id==='rumi';
    return c.loadForestActor('resident',1.7,child?'elina':id,child?{base:'elina',height:1.2,costume:id}:null);
}
const head=a=>a.joints.head.getWorldQuaternion(new T.Quaternion()).normalize();
const tick=(a,hz)=>a.play('idle',24,1/hz,.15);

test('Взгляд на собеседника сбоку и другого роста не заваливает голову к плечу',async()=>{
    for(const id of models){
        const a=await load(id),j=a.joints;
        a.body.rotation.y=.72;
        for(const x of [-1.05,1.05]){
            const target=v(x,j.eyel?1.56:1.06,-.45).applyQuaternion(a.body.quaternion);
            a.life.lookAt(target);
            for(let i=0;i<120;i++)tick(a,60);
            const from=j.eyel?j.eyel.getWorldPosition(v()).lerp(j.eyer.getWorldPosition(v()),.5):j.head.getWorldPosition(v());
            const q=head(a),tilt=Math.asin(v(1,0,0).applyQuaternion(q).y);
            const error=v(0,0,1).applyQuaternion(q).angleTo(target.sub(from));
            assert.ok(Math.abs(tilt)<5*degree,id+' крен '+tilt/degree);
            assert.ok(error<5*degree,id+' ошибка наведения '+error/degree);
        }
    }
});

test('Перевод взгляда между людьми и возврат в стойку начинаются плавно',async()=>{
    for(const id of ['resident','rumi']){
        const a=await load(id),y=a.joints.eyel?1.56:1.06;
        for(const hz of [15,30,60]){
            a.life.lookAt(v(-1.3,y,-.75));
            for(let i=0;i<2*hz;i++)tick(a,hz);
            for(const target of [v(1.3,y,-.75),null]){
                a.life.lookAt(target);
                let prev=head(a);
                for(let i=0;i<hz;i++){
                    tick(a,hz);
                    const now=head(a),speed=now.angleTo(prev)*hz/degree;
                    assert.ok(speed<(i===0?135:260),id+' '+hz+' Гц, кадр '+i+', скорость '+speed);
                    prev=now;
                }
                const f=v(0,0,1).applyQuaternion(prev);
                const yaw=Math.atan2(f.x,-f.z)/degree;
                assert.ok(target?Math.abs(yaw-60)<7:Math.abs(yaw)<7,id+' не завершил поворот '+yaw);
            }
        }
    }
});

test('После разговора житель не возобновляет прерванное оглядывание',async()=>{
    vm.runInContext('Math.random=()=>.9',c);
    const a=await load('resident');
    const forward=()=>v(0,0,1).applyQuaternion(head(a));
    for(let i=0;i<195;i++)tick(a,30);
    assert.ok(forward().x<-.4,'не воспроизвели случайное оглядывание');
    for(const target of [v(1,1.55,-1),null]){
        a.life.lookAt(target);
        for(let i=0;i<30;i++)tick(a,30);
    }
    assert.ok(Math.abs(forward().x)<.06,'снова смотрит в сторону');
});
