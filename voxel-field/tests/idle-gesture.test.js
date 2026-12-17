'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const {context:c,THREE:T}=require('../tools/actor-harness');
for(const name of ['person-look','elina-look']){
    vm.runInContext(fs.readFileSync(require.resolve('../walk/'+name+'.js'),'utf8'),c);
}
// При этом расписании поправляем волосы на 10-й секунде, ворот — на 27-й.
vm.runInContext('Math.random=()=>.5',c);
const q=()=>new T.Quaternion(),v=()=>new T.Vector3();
function load(id){
    const child=id==='dress'||id==='rumi';
    return c.loadForestActor('resident',1.76,child?'elina':id,child?{base:'elina',height:1.2,costume:id}:null);
}
test('Рука подходит к виску и вороту без разворота локтя, пальцы открываются и вновь сгибаются',async()=>{
    for(const [id,hz] of [['resident',60],['lina',30],['mark',15],['ilya',30],['rumi',60],['dress',15]]){
        const a=await load(id),j=a.joints;
        a.body.rotation.y=.84;
        const wrist=()=>j.handr.getWorldPosition(v());
        const local=bone=>bone.quaternion.clone().normalize();
        const finger=()=>local(j.middle2r).angleTo(q());
        const advance=()=>a.play('idle',24,1/hz);
        for(let i=0;i<9*hz;i++)advance();
        let time=9*hz;
        for(const start of [10,27.3]){
            while(time<(start-.1)*hz){advance();time++;}
            let prev=local(j.lowerarmr),peak=0,high=0,min=Infinity,max=0;
            const low=wrist().y;
            while(time<(start+3)*hz){
                advance();time++;
                const cur=local(j.lowerarmr);
                peak=Math.max(peak,prev.angleTo(cur)*hz);
                prev=cur;
                high=Math.max(high,wrist().y-low);
                min=Math.min(min,finger());max=Math.max(max,finger());
            }
            const label=id+' '+start+' с, '+hz+' Гц';
            assert.ok(high>a.height*(start===10?.33:.23),label+' рука не поднялась');
            assert.ok(peak<4.6,label+' локоть '+peak+' рад/с');
            assert.ok(max-min>.17,label+' пальцы застыли');
            assert.ok(Math.abs(wrist().y-low)<.06,label+' рука не опустилась');
        }
    }
});

test('При появлении собеседника опускается рука, не теряется взгляд и не остаётся поза захвата',async()=>{
    for(const id of ['resident','rumi']){
        const a=await load(id),j=a.joints,dt=1/60;
        for(let i=0;i<677;i++)a.play('idle',24,dt);
        const wrist=()=>j.handr.getWorldPosition(v());
        const finger=()=>j.index2r.quaternion.clone().normalize();
        const restY=wrist().y;
        a.life.lookAt(v().set(1,1.48,-2));
        let prev=wrist(),peak=0;
        for(let i=0;i<60;i++){
            a.play('idle',24,dt);
            const cur=wrist();
            peak=Math.max(peak,cur.distanceTo(prev)/dt);
            prev=cur;
        }
        assert.ok(peak<3,id+' скорость кисти '+peak);
        assert.ok(restY-wrist().y>.29*a.height);
        assert.ok(v().set(0,0,1).applyQuaternion(j.head.getWorldQuaternion(q())).x>.25);
        const neutral=await load(id);
        for(const actor of [a,neutral])actor.play('dig',24,2,.45,true);
        assert.ok(finger().angleTo(neutral.joints.index2r.quaternion.clone().normalize())<.001);
    }
});
