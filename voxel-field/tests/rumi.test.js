'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const {THREE,context}=require('../tools/actor-harness');
for(const file of ['person-look.js','elina-look.js','person.js']){
    vm.runInContext(fs.readFileSync(path.join(__dirname,'../walk',file),'utf8'),context,{filename:file});
}
const Person=vm.runInContext('Person',context);
const Look=vm.runInContext('PersonLook',context);
const dress={base:'elina',name:'Элина',height:1.17,skin:'#dba67b',hairColor:'#895b42',eyeColor:'#626b49',
    shape:{smile:.45,browLift:.2},veil:false,cloth:'#96528e',trim:'#2f5d9e'};
const rumi={...dress,costume:'rumi'};

test('Rumi round-trips on Elina without resetting her dress settings or altering legacy saves',()=>{
    const store=new Map();
    context.localStorage={setItem:(k,v)=>store.set(k,v),getItem:k=>store.get(k)};
    Look.save(dress);
    const original=Look.mine();
    assert.equal(Object.hasOwn(original,'costume'),false);
    Look.save({...original,costume:'rumi'});
    const saved=Look.mine();
    assert.equal(saved.costume,'rumi');
    assert.equal(Look.modelPath('elina',saved),'models/elina-rumi.glb?v=people5');
    assert.equal(Look.modelPath('elina',original),'models/elina.glb?v=people5');
    assert.equal(Look.modelPath('elina',null),'models/elina.glb?v=people5');
    const networkCopy=Look.clean(JSON.parse(JSON.stringify(saved)));
    assert.deepEqual(networkCopy,saved);
    Look.save({...networkCopy,costume:'dress'});
    assert.deepEqual(Look.mine(),original);
    for(const costume of ['RUMI','other','rumi.glb','../lina',['rumi'],null]){
        assert.deepEqual(Look.clean({...dress,costume}),original);
    }
    assert.equal(Look.clean({...rumi,base:'lina'}).costume,undefined);
    assert.equal(Look.modelPath('lina',saved),'models/lina.glb');
    assert.equal(Look.modelPath('elina',{...rumi,base:'lina'}),'models/elina.glb?v=people5');
});

test('The selected costume loads directly in both editor and game, with the same skeleton and scale',async()=>{
    const requested=[];
    const load=THREE.GLTFLoader.prototype.loadAsync;
    THREE.GLTFLoader.prototype.loadAsync=function(file){
        requested.push(file);
        return load.call(this,file);
    };
    try{
        const p=await Person.create('elina',rumi);
        const original=p.meshes.map(m=>m.geometry);
        await Look.apply(p,rumi);
        assert.equal(p.costume,'rumi');
        assert.deepEqual(requested,['models/elina-rumi.glb?v=people5']);
        const names=p.meshes.map(m=>m.material.name);
        for(const name of ['Complexion','Blue hazel','Rumi legs'])assert.ok(names.includes(name),name);
        for(const name of ['Chiffon','Embroidered satin','Smocked satin'])assert.ok(!names.includes(name),name);
        // A hidden veil in the old save must not trigger a second copy of
        // geometry with the same material name on the sneakers.
        p.meshes.forEach((m,i)=>assert.ok(m.geometry===original[i],m.material.name));
        const face=p.meshes.find(m=>m.material.name==='Complexion');
        const smile=()=>face.morphTargetInfluences[face.morphTargetDictionary.Smile];
        const initial=smile();
        p.elina.update(.03);
        assert.equal(smile(),initial+rumi.shape.smile);
        const legs=p.meshes.find(m=>m.material.name==='Rumi legs');
        const shader={uniforms:{},fragmentShader:'#include <color_fragment>'};
        legs.material.onBeforeCompile(shader);
        assert.equal(shader.uniforms.elinaColor.value.w,1);
        const next=s=>context.loadForestActor('resident',1.76,'elina',Look.clean(s));
        const actor=await next(rumi);
        assert.deepEqual(requested,['models/elina-rumi.glb?v=people5','models/elina-rumi.glb?v=people5']);
        let disposed=0;
        legs.geometry.addEventListener('dispose',()=>disposed++);
        p.dispose();
        assert.equal(disposed,1);
        const plain=await next(dress);
        assert.equal(requested.at(-1),'models/elina.glb?v=people5');
        assert.equal(actor.model,'elina');
        assert.equal(actor.height,rumi.height);
        assert.deepEqual(Object.keys(actor.joints).sort(),Object.keys(plain.joints).sort());
        // Removing the bow must not make the skeleton grow, even on a custom height.
        assert.ok(Math.abs(actor.body.children[0].scale.x-plain.body.children[0].scale.x)<.001);
        assert.ok(Math.abs(rumi.height/p.natural-plain.body.children[0].scale.x)<.001);
        for(const action of ['idle','walk','run','dig','plant','harvest','sit','swim','fish','wave']){
            assert.ok(actor.has(action),action);
            actor.play(action,24,1,.37,true);
            actor.body.updateMatrixWorld(true);
            for(const joint of Object.values(actor.joints))assert.ok(joint.matrixWorld.elements.every(Number.isFinite),joint.name);
        }
    }finally{
        THREE.GLTFLoader.prototype.loadAsync=load;
    }
});

test('Elina has the right game portrait when an account restores the look without a thumbnail',()=>{
    const store=new Map([['riverside.resident','elina'],['riverside.look',JSON.stringify(rumi)]]);
    const choice=vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../walk/residents.js'),'utf8')+'\nResidentChoice',{
        URL,document:{currentScript:{src:'https://game.invalid/walk/residents.js?v=1'}},
        localStorage:{getItem:key=>store.get(key)||null}
    });
    assert.equal(choice.card.portrait,'https://game.invalid/walk/models/elina-rumi-portrait.jpg?v=people6');
    assert.equal(choice.portrait('mark'),null);
    store.set('riverside.look.portrait','data:custom');
    assert.equal(choice.card.portrait,'data:custom');
    store.delete('riverside.look.portrait');
    store.set('riverside.look',JSON.stringify(dress));
    assert.equal(choice.card.portrait,'https://game.invalid/walk/models/elina-portrait.jpg?v=people6');
});
