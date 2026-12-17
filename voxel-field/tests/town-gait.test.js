'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const {THREE,context,noop}=require('../tools/actor-harness');

// В 9:06 Олег идёт 6 м вдоль палаты. Ускоряем только часы тестовой
// сцены. Расписание, смена цели, скелет и смешивание клипов настоящие.
async function ward(hz){
    const dt=1/hz,start=1000000;
    let time=(546-435)*1.5-1,actor,pace,clip,gaze;
    const player={position:new THREE.Vector3(78,0,18.25)},gestures=[];
    const ctx=vm.createContext({
        Date:{now:()=>start+time*1000},townPanel:noop,careerUniform:()=>noop,
        localStorage:{getItem:key=>key==='riverside.town.started.v1'?String(start):null,setItem:noop},
        loadForestActor:async(...args)=>{
            const a=await context.loadForestActor(...args);
            const play=a.play.bind(a),gesture=a.gesture,look=a.life.lookAt;
            a.play=(name,...rest)=>{clip=name;return play(name,...rest);};
            a.gesture=name=>{gestures.push(name);return gesture(name);};
            a.life.lookAt=p=>{gaze=p?.y;look(p);};
            return actor=a;
        },
        createResidentGait(a,physics){
            const gait=context.createResidentGait(a,physics);
            return {...gait,update(dt,v){pace=v;gait.update(dt,v);}};
        }
    });
    for(const id of ['city-models','city','clinic-room','city-venues','person-look','town-life','town-stories','town-passage','town-art','town-actors']){
        vm.runInContext(fs.readFileSync(require.resolve('../walk/'+id+'.js'),'utf8'),ctx);
    }
    const town=ctx.createTownLife(THREE,{player,playerHeight:1.2,mobile:hz===15,shadow:noop,scene:new THREE.Scene(),
        city:{doors:[],floorAt:()=>0},collision:{free:()=>true,clearInteraction:()=>true}});
    town.update(dt);
    await new Promise(resolve=>setImmediate(resolve));
    const shoes=[],p=new THREE.Vector3();
    actor.body.updateMatrixWorld(true);
    actor.body.traverse(m=>{
        if(!m.isSkinnedMesh)return;
        for(let i=0;i<m.geometry.attributes.position.count;i+=3){
            m.getVertexPosition(i,p).applyMatrix4(m.matrixWorld);
            if(p.y<.055)shoes.push([m,i]);
        }
    });
    let gap=0;
    function frame(talking){
        time+=dt;pace=null;clip=null;
        town.update(dt,talking);
        actor.body.updateMatrixWorld(true);
        let low=Infinity;
        for(const [m,i] of shoes){
            m.getVertexPosition(i,p).applyMatrix4(m.matrixWorld);
            low=Math.min(low,p.y);
        }
        gap=Math.max(gap,Math.abs(low));
    }
    frame();
    const target=town.targets().find(t=>t.name==='Олег');
    assert.ok(target?.actor===actor,actor.body.name+' vs '+target?.name);
    return {frame,gestures,player,actor,target,get pace(){return pace;},get clip(){return clip;},
        get gaze(){return gaze;},get gap(){return gap;}};
}

for(const hz of [15,60])test('Горожанин удерживает опору при ходьбе, разговоре и приветствии, '+hz+' Гц',async t=>{
    const g=await ward(hz),{actor,target,frame}=g;
    const root=actor.body.position;
    let drift=0;
    for(let i=1;i<hz*3;i++){
        frame();
        const expected=81-1.34*Math.max(0,(i+1)/hz-1);
        drift=Math.max(drift,Math.abs(expected-root.x));
    }
    t.diagnostic('Отклонение опорной подошвы от пола '+(g.gap*1000).toFixed(1)+' мм');
    assert.ok(drift<.0001,'смещение графика');
    assert.ok(g.gap<.015,'отрыв или провал обуви '+g.gap);
    assert.equal(g.clip,'walk');
    const stop=root.clone();
    for(let i=0;i<hz;i++){
        const yaw=actor.body.rotation.y;
        frame(target);
        assert.ok(root.equals(stop));
        assert.ok(Math.abs(actor.body.rotation.y-yaw)*hz<5.1,'рывок к собеседнику');
        assert.equal(g.pace,0);
    }
    assert.equal(g.clip,'idle');
    assert.ok(g.gaze>1&&g.gaze<1.2,'взгляд на уровне глаз ребёнка');
    target.act('joke');
    g.player.position.x=75;
    frame();
    assert.ok(g.pace>1.34&&Math.abs(g.pace-(stop.x-root.x)*hz)<1e-6);
    for(let i=0;i<4*hz;i++)frame();
    assert.equal(root.x,75);
    assert.equal(g.pace,0);
    assert.deepEqual(g.gestures,['wave']);
    assert.ok(g.gap<.015,'отрыв при остановке или приветствии '+g.gap);
    g.player.position.x=101;
    for(let i=0;i<hz;i++)frame();
    assert.equal(g.pace,null,'не решать суставы вдали');
});
