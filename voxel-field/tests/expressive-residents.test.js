'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {THREE:T,context:c}=require('../tools/actor-harness');
const vm=require('node:vm');
const fs=require('node:fs');
c.ResidentWardrobe={ranges:{}};
vm.runInContext(fs.readFileSync(require.resolve('../walk/face-shape.js'),'utf8'),c);
function landmarks(face){
    const g=face.geometry,uv=g.attributes.uv;
    function vertex(u,v){
        let distance=Infinity,id;
        for(let i=0;i<uv.count;i++){
            const d=(uv.getX(i)*2048-u)**2+(uv.getY(i)*2048-v)**2;
            if(d<distance){distance=d;id=i;}
        }
        return ()=>T.Mesh.prototype.getVertexPosition.call(face,id,new T.Vector3());
    }
    const top=vertex(926,529),bottom=vertex(933,529),corner=vertex(930,506);
    const left=vertex(854,496),right=vertex(854,563);
    const lowL=vertex(863,495),lowR=vertex(863,564);
    return ()=>({opening:top().y-bottom().y,corner:corner().y,left:left().y-lowL().y,right:right().y-lowR().y});
}

for(const id of ['resident','lina','ilya','mark'])test(id+' smiles with separate lips and moves the lower teeth when laughing',async()=>{
    const actor=await c.loadForestActor('resident',1.76,id);
    let face;
    actor.body.traverse(o=>{if(o.geometry?.userData.refined)face=o;});
    const read=landmarks(face);
    const start=read();
    actor.react('smile');actor.play('idle',24,.35,0,true);
    const smile=read();
    assert.ok(smile.opening-start.opening>.008 && smile.opening<.014,'open smile');
    assert.ok(smile.corner>start.corner+.002,'raised corners');
    assert.ok(smile.left<start.left && smile.right<start.right,'cheeks raise the lids');
    const teeth=actor.body.getObjectByName('Dental arch');
    assert.ok(teeth?.visible);
    const top=teeth.getVertexPosition(135,new T.Vector3());
    const lower=teeth.getVertexPosition(415,new T.Vector3());
    actor.react('laugh');actor.play('idle',24,.35,0,true);
    assert.ok(read().opening>smile.opening+.002);
    assert.ok(teeth.getVertexPosition(415,new T.Vector3()).y<lower.y-1);
    assert.deepEqual(teeth.getVertexPosition(135,new T.Vector3()),top);
    actor.expression.preview('wink',true);actor.expression.update(0);
    const wink=read();
    assert.ok(wink.left<start.left*.38 && wink.right>start.right*.9);
    actor.expression.eyelids(1);
    assert.equal(face.morphTargetInfluences[face.morphTargetDictionary.winkL],0,'no double closure over a blink');
    actor.expression.preview('',true);actor.expression.update(0);
    assert.deepEqual(read(),start);
    assert.ok(!teeth.visible);
    actor.expression.set('smile',.47);actor.expression.update(0);
    const personal=read();
    for(const k of ['sad','angry','yawn','tired','surprise','laugh','winkR']){
        actor.react(k);actor.expression.update(.3);
        actor.expression.update(3);
        assert.deepEqual(read(),personal);
        assert.equal(actor.body.getObjectByName('Dental arch'),teeth);
    }
    actor.expression.dispose();
    assert.ok(!actor.body.getObjectByName('Dental arch'));
});

test('Short reactions fade continuously even when interrupted and a preview cannot alter a saved pose',()=>{
    const e=vm.runInContext('Emotions.create()',c);
    e.set('smile',.72);e.set('browLift',.23);e.update(0);
    e.react('sad');const sad={...e.update(.12)};
    assert.ok(sad.smile>0 && sad.smile<.72 && sad.sad>0);
    e.react('open');assert.deepEqual({...e.update(0)},sad);
    assert.equal(e.update(.21).open,1);
    e.preview('laugh');const a=e.update(.39).open;
    assert.ok(Math.abs(e.update(.19).open-a)>.1);
    e.preview('neutral',true);assert.equal(e.update(4).smile,0);
    e.preview('',true);assert.equal(e.update(0).smile,.72);
    e.react('invalid');assert.equal(e.update(.3).brow,.23);
    e.preview('smile');e.update(.3);e.preview('');
    assert.equal(e.update(0).smile,1);assert.equal(e.update(.5).smile,.72);
});

test('Body gestures cue the face once, including seated gestures and yawning',async()=>{
    const a=await c.loadForestActor('resident',1.7,'lina');
    let face;
    a.body.traverse(o=>{if(o.geometry?.userData.refined)face=o;});
    const weight=key=>face.morphTargetInfluences[face.morphTargetDictionary[key]];
    // В покое лицо слегка улыбается: к этой позе и должно вернуться.
    const rest=Object.fromEntries(['smile','open','sad'].map(k=>[k,weight(k)]));
    assert.ok(rest.smile>.2&&rest.smile<.6&&rest.open===0&&rest.sad===0,'calm friendly face');
    for(const [action,pose] of [['wave','smile'],['sit_laugh','open'],['sit_sad','sad'],['sit_happy','smile'],['yawn','open']]){
        assert.ok(a.has(action));
        for(let i=0;i<18;i++)a.play(action,24,1/30,0,true);
        assert.ok(weight(pose)>.22,action);
        for(let i=0;i<68;i++)a.play(action,24,1/30,0,true);
        assert.equal(weight(pose),rest[pose],'reaction did not restart every frame');
    }
});
