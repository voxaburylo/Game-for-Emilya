'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const {context}=require('../tools/actor-harness');
for(const file of ['person-look.js','elina-look.js','person.js']){
    vm.runInContext(fs.readFileSync(path.join(__dirname,'../walk',file),'utf8'),context,{filename:file});
}
const Person=vm.runInContext('Person',context);
const Look=vm.runInContext('PersonLook',context);
const style={base:'elina',name:'Элина',eyeColor:'#626b49',skin:'#e3b994',cloth:'#2f5d9e',
    hairColor:'#3a2418',trim:'#6a4a9a',veil:false,shape:{smile:.54,browLift:.2}};

test('Elina saves her own controls without shifting existing resident presets',()=>{
    const storage=new Map();
    context.localStorage={setItem:(k,v)=>storage.set(k,v),getItem:k=>storage.get(k)};
    Look.save(style);
    const s=Look.mine();
    assert.deepEqual(s,Look.clean(style));
    assert.equal(s.height,1.2);
    assert.equal(Look.ratio(s),1);
    for(const k of ['eyeColor','skin','cloth','trim','hairColor','veil'])assert.equal(s[k],style[k]);
    const malformed=Look.clean({...style,height:8,eyeColor:'bad',shape:{weight:.2,browLift:3},outfit:{hat:'hat01'}});
    assert.equal(malformed.height,1.32);
    assert.equal(malformed.eyeColor,null);
    assert.equal(malformed.shape.weight,undefined);
    assert.equal(malformed.shape.browLift,1);
    assert.equal(malformed.outfit,null);
    assert.equal(Look.presets.length,8);
    assert.equal(Look.clean(Look.presets[1]).name,'Света');
    assert.equal(Look.clean(Look.presets[7]).name,'Ваня');
});

test('Elina can hide the veil and its edging, react and reset without permanently changing the face',async()=>{
    const p=await Person.create('elina');
    const mesh=name=>p.meshes.find(o=>o.material.name===name);
    const satin=mesh('Pearl satin'),full=satin.geometry;
    const face=mesh('Complexion');
    const smile=()=>face.morphTargetInfluences[face.morphTargetDictionary.Smile];
    const initial=smile();
    await Look.apply(p,Look.clean(style));
    const idle=p.mixer.clipAction(p.clips.get('Idle')).play();
    assert(!mesh('Chiffon').visible);
    assert(satin.geometry.index.count>0&&satin.geometry.index.count<full.index.count);
    for(let i=0;i<120;i++)p.elina.update(1/60);
    const neutral=initial+style.shape.smile;
    assert.equal(smile(),neutral);
    for(const kind of ['smile','sad']){
        p.elina.react(kind);
        p.elina.update(.3);
        assert(kind==='smile'?smile()>neutral:smile()<neutral);
        p.elina.update(2);
        assert.equal(smile(),neutral);
    }
    p.mixer.update(.3);
    p.elina.update(.3);
    assert(smile()>=style.shape.smile&&smile()<1);
    idle.stop();
    await Look.apply(p,Look.clean({base:'elina'}));
    p.elina.update(.02);
    assert(mesh('Chiffon').visible);
    assert.equal(satin.geometry,full);
    assert.equal(smile(),initial);
});

test('Elina blinks during prolonged walking and leaves authored eyelid movements intact',async()=>{
    const p=await Person.create('elina');
    const face=p.meshes.find(o=>o.material.name==='Complexion');
    const weight=k=>face.morphTargetInfluences[face.morphTargetDictionary[k]];
    const walk=p.mixer.clipAction(p.clips.get('Walk')).play();
    let peak=0;
    for(let i=0;i<288;i++){
        p.mixer.update(1/60);
        p.elina.update(1/60);
        peak=Math.max(peak,weight('Blink.L'));
        assert.equal(weight('Blink.L'),weight('Blink.R'));
    }
    assert(peak>.8);
    assert.equal(weight('Blink.L'),0);
    walk.stop();
    p.mixer.clipAction(p.clips.get('Idle')).play();
    for(let i=0;i<360;i++){
        p.mixer.update(1/60);
        const authored=weight('Blink.L');
        p.elina.update(1/60);
        assert.equal(weight('Blink.L'),authored);
    }
});

test('Elina closes both eyelids smoothly, with intermediate positions in the exported clips',async()=>{
    const p=await Person.create('elina');
    const face=p.meshes.find(o=>o.material.name==='Complexion');
    const {['Blink.L']:left,['Blink.R']:right}=face.morphTargetDictionary;
    for(const name of ['Idle','Wave','Twirl']){
        const track=p.clips.get(name).tracks.find(t=>t.name.endsWith('.morphTargetInfluences'));
        assert.ok(track,name);
        const width=track.getValueSize(),samples=new Set();
        for(let i=0;i<track.values.length;i+=width){
            const l=track.values[i+left],r=track.values[i+right];
            assert.ok(Math.abs(l-r)<.2,name+' eyelids out of sync at key '+i/width);
            if(l>.01&&l<.99)samples.add(Math.round(l*100));
        }
        assert.ok(samples.size>=3,name+' blink was quantized on export');
    }
});
