'use strict';
// Measure visible landmarks after all editor, clip and reaction contributions.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const {THREE:T,context:c}=require('../tools/actor-harness');
for(const file of ['person-look','elina-look','person']){
    vm.runInContext(fs.readFileSync(require.resolve('../walk/'+file+'.js'),'utf8'),c);
}
const Person=vm.runInContext('Person',c);
const read=(mesh,i)=>T.Mesh.prototype.getVertexPosition.call(mesh,i,new T.Vector3()).y;

function adultLandmarks(skin){
    const uv=skin.geometry.attributes.uv;
    function find(u,v){
        let min=Infinity,id;
        for(let i=0;i<uv.count;i++){
            const distance=(uv.getX(i)*2048-u)**2+(uv.getY(i)*2048-v)**2;
            if(distance<min){min=distance;id=i;}
        }
        return ()=>read(skin,id);
    }
    const top=find(926,529),bottom=find(933,529),left=find(930,506),right=find(930,552);
    return ()=>({gap:top()-bottom(),left:left(),right:right()});
}

for(const id of ['resident','lina','mark','ilya'])test(id+' has closed, open and laughing smiles with different jaw travel',async()=>{
    const a=await c.loadForestActor('resident',1.7,id);
    let skin;
    a.body.traverse(o=>{if(o.geometry?.userData.refined)skin=o;});
    const face=a.expression,measure=adultLandmarks(skin),start=measure();
    face.set('smile',.42);face.update(0);
    const soft=measure();
    assert.ok(soft.gap<.0011,'light editor smile should keep lips together');
    assert.ok(soft.left>start.left+.0008 && soft.right>start.right+.0008);
    face.set('smile',0);face.update(0);
    face.react('warm');face.update(.35);
    assert.ok(measure().left>start.left+.001 && measure().gap<.0011);
    assert.ok(!a.body.getObjectByName('Dental arch')?.visible);
    face.react('smile');face.update(.08);
    assert.ok(measure().gap<.0011,'cheeks lead the jaw');
    face.update(.26);
    const open=measure();
    assert.ok(open.gap>.008 && open.gap<.012);
    assert.ok(Math.abs((open.left-start.left)-(open.right-start.right))>.00055,'corners have different travel');
    assert.ok(a.body.getObjectByName('Dental arch').visible);
    face.react('laugh');face.update(.35);
    assert.ok(measure().gap>open.gap+.002);
    face.react('warm');face.update(.35);
    assert.equal(a.body.getObjectByName('Dental arch').visible,false);
    face.update(3);
    assert.deepEqual(measure(),start);
    face.dispose();
});

for(const costume of ['dress','rumi'])test('Emilia keeps her lips together for a gentle smile in '+costume,async()=>{
    const p=await Person.create('elina',{base:'elina',costume});
    const skin=p.meshes.find(o=>o.material.name==='Complexion');
    const gap=()=>read(skin,474)-read(skin,493),corner=()=>read(skin,2643);
    const face=p.elina,initial=corner();
    face.set('smile',.42);face.update(0);
    assert.ok(gap()<.0006 && corner()>initial+.001,'soft editor smile');
    face.set('smile',0);face.update(0);
    face.react('warm');face.update(.3);
    assert.ok(gap()<.0006 && corner()>initial+.001);
    face.react('smile');face.update(.3);
    const open=gap();
    assert.ok(open>.0065 && open<.009);
    face.react('laugh');face.update(.35);
    assert.ok(gap()>open+.003);
    // На пике смеха веки и приподнятые щёки вместе оставляют радужку видимой.
    for(const side of ['L','R']){
        const lid=skin.morphTargetInfluences[skin.morphTargetDictionary['Blink.'+side]];
        assert.ok(lid>.14 && lid<.28,'laugh lid '+side+' '+lid);
    }
    face.update(3);
    assert.equal(corner(),initial);
    p.dispose();
});

test('Emilia varies the pauses between fallback blinks in clips without eyelid motion',async()=>{
    const p=await Person.create('elina');
    const skin=p.meshes.find(o=>o.material.name==='Complexion');
    const peaks=[];
    let previous=0;
    for(let i=0;i<60*16;i++){
        p.elina.update(1/60);
        const lid=skin.morphTargetInfluences[skin.morphTargetDictionary['Blink.L']];
        if(lid>.8&&previous<=.8)peaks.push(i);
        previous=lid;
    }
    assert.ok(peaks.length>=3);
    assert.ok(Math.abs((peaks[1]-peaks[0])-(peaks[2]-peaks[1]))>12);
    p.dispose();
});
