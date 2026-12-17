'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const {context:c,THREE:T}=require('../tools/actor-harness');
const read=name=>fs.readFileSync(require.resolve('../walk/'+name+'.js'),'utf8');
for(const name of ['person-look','elina-look'])vm.runInContext(read(name),c);
const talk=vm.runInNewContext(read('social')+'\nSocialTalk');
vm.runInContext('Math.random=()=>.31',c);
const v=()=>new T.Vector3();
const models=['resident','lina','ilya','mark','elina','rumi'];
const load=id=>c.loadForestActor('resident',1.7,id==='rumi'?'elina':id,id==='rumi'?{base:'elina',costume:'rumi'}:null);

test('Взмах начинается с разгона, а уход во время жеста не дёргает кисть и не задерживает ноги',async()=>{
    for(const id of models){
        const a=await load(id),gait=c.createResidentGait(a,{support:()=>0,falling:false});
        for(const hz of [15,30,60]){
            const dt=1/hz,cut=Math.round(.83*hz);
            const wrist=a.joints.handr,point=v(),previous=v();
            const rot=new T.Quaternion(),oldRot=new T.Quaternion();
            let speed=0,spin=0,high=0,first=0;
            for(let i=-hz;i<cut+hz;i++){
                if(i===0)assert.ok(a.gesture('wave'));
                const pace=i>=cut?1.55:0;
                a.body.position.z-=dt*pace;
                gait.update(dt,pace);
                wrist.getWorldPosition(point).sub(a.body.position);
                rot.copy(wrist.quaternion).normalize();
                if(i===0)first=point.distanceTo(previous);
                if(i>=0)speed=Math.max(speed,point.distanceTo(previous)*hz/a.height);
                if(i>hz*.55&&i<cut)spin=Math.max(spin,oldRot.angleTo(rot)*hz);
                if(i>=0&&i<cut)high=Math.max(high,point.y);
                if(i===cut)assert.ok(a.strideFrequency>.6,'ноги не пошли сразу');
                previous.copy(point);oldRot.copy(rot);
            }
            const name=id+' '+hz+' Гц';
            assert.ok(high>.78*a.height,name+' рука не поднялась');
            assert.ok(first<.064*a.height,name+' первый кадр '+first);
            assert.ok(speed<2.65,name+' рывок руки, рост/с '+speed);
            assert.ok(spin<11,name+' угловая скорость запястья '+spin);
        }
    }
});

test('Повторное приветствие до конца клипа даёт второй взмах и возврат в покой',async()=>{
    for(const id of ['resident','elina']){
        const a=await load(id),hand=a.joints.handr,v1=v(),n=Math.round(60*a.duration('wave'));
        let rise=0;
        for(let i=-35;i<2*n+60;i++){
            if(i===0||i===n-12||i===n-10)a.gesture('wave');
            a.play('idle',24,1/60);
            const y=hand.getWorldPosition(v1).y;
            if(i>n+15&&i<2*n)rise=Math.max(rise,y);
        }
        assert.ok(rise>a.height*.78,id+' пропущенный повтор');
        assert.ok(v1.y<a.height*.6,id+' не опустил руку');
        a.gesture('wave');
        for(let i=0;i<25;i++)a.play('idle',24,1/60);
        a.gesture('wave');
        for(let i=0;i<n+60;i++){
            a.play(i===0?'dig':'idle',24,1/60);
            if(i>60)assert.ok(hand.getWorldPosition(v1).y<a.height*.6,id+' старый жест после работы');
        }
    }
});

test('Окно смешивания не изменяет заданную позу и отпускает руки для работы',async()=>{
    for(const id of ['mark','rumi']){
        const a=await load(id),ref=await load(id);
        a.gesture('stretch');
        for(let i=0;i<15;i++)a.play('idle',24,1/60);
        for(const actor of [a,ref])actor.play('dig',24,1,.45,true);
        for(const k of ['upperarmr','lowerarmr','handr','handl']){
            assert.ok(a.joints[k].quaternion.clone().normalize().angleTo(ref.joints[k].quaternion.clone().normalize())<.002,k);
        }
    }
});

test('Взгляд удерживается на собеседнике, учитывает преграды, этажи и высоту глаз ребёнка',async()=>{
    const hero=new T.Group(),collision={clearInteraction:()=>true};
    const target=(id,x,y,z)=>{const body=new T.Group();body.position.set(x,y,z);return {id,body};};
    const near=target('a',0,0,-2),passing=target('b',.1,0,-1.9);
    const others=[target('c',0,0,1),target('d',0,2.9,-.3),near,passing];
    assert.equal(talk.focus(hero,others,{id:'a'},collision),near);
    near.sleeping=true;
    assert.equal(talk.focus(hero,others,near,collision),passing);
    near.sleeping=false;near.body.visible=false;
    collision.clearInteraction=(x,z,u)=>u<.05;
    assert.equal(talk.focus(hero,others,near,collision),null);
    const a=await load('rumi'),out=v();
    a.body.position.set(3,1.7,-4);a.body.rotation.y=.74;
    for(const act of ['idle','sit','wave']){
        a.play(act,24,1,.45);
        talk.eyePoint({body:a.body,actor:a,height:a.height},out);
        const centre=a.joints.eyel.getWorldPosition(v()).lerp(a.joints.eyer.getWorldPosition(v()),.5);
        assert.ok(centre.distanceTo(out)<.00001,act);
    }
});
