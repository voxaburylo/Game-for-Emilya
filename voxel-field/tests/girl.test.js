'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const {context:c,THREE}=require('../tools/actor-harness');
const read=name=>fs.readFileSync(path.join(__dirname,'../walk',name));

test('saved girl and existing residents restore their own card and portrait',()=>{
    const data=new Map([['riverside.nick','Test'],['riverside.resident','girl'],['riverside.hero.chosen','1']]);
    const localStorage={getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)};
    const chooser=vm.runInNewContext(read('residents.js')+'\nResidentChoice',{
        URL,localStorage,document:{currentScript:{src:'https://local.invalid/walk/residents.js'}}
    });
    assert.equal(chooser.selected,'girl');
    assert.equal(chooser.card.name,'Аделина');
    assert.equal(chooser.names.girl,'Аделина');
    assert.equal(chooser.nick,'Test');
    assert.ok(chooser.remembered());
    assert.match(chooser.card.portrait,/girl-portrait\.jpg/);
    for(const id of ['elina','mark','resident','girl']){
        assert.ok(chooser.restore(id));
        assert.equal(chooser.selected,id);
        assert.equal(data.get('riverside.resident'),id);
    }
});

for(const [name,limit] of [['girl',90000],['girl-mobile',47000]]){
    test(name+' has a complete skin, textured clothes and movement clips',()=>{
        const glb=read('models/'+name+'.glb');
        const g=JSON.parse(glb.subarray(20,20+glb.readUInt32LE(12)));
        assert.equal(g.images.length,3);
        assert.ok(g.images.every(i=>i.mimeType==="image/ktx2"&&g.bufferViews[i.bufferView]?.byteLength>0));
        assert.equal(g.skins[0].joints.length,59);
        for(const clip of ['Idle','Walking_A','Running_A','Jump','Turn_Left','Turn_Right']){
            assert.ok(g.animations.find(a=>a.name===clip)?.channels.length>0,clip);
        }
        let count=0;
        const data=28+glb.readUInt32LE(12);
        for(const p of g.meshes.flatMap(m=>m.primitives)){
            count+=g.accessors[p.indices].count;
            const a=p.attributes;
            const joints=g.accessors[a.JOINTS_0],weights=g.accessors[a.WEIGHTS_0];
            assert.equal(joints.componentType,5121);
            assert.equal(weights.componentType,5126);
            assert.equal(weights.count,g.accessors[a.POSITION].count);
            assert.equal(joints.count,weights.count);
            const start=x=>data+(g.bufferViews[x.bufferView].byteOffset||0)+(x.byteOffset||0);
            const b=start(joints),w=start(weights);
            for(let i=0;i<weights.count*4;i+=4){
                let sum=0;
                for(let k=i;k<i+4;k++){
                    assert.ok(glb[b+k]<59);
                    const weight=glb.readFloatLE(w+4*k);
                    assert.ok(weight>=0);
                    sum+=weight;
                }
                assert.ok(Math.abs(sum-1)<1e-5);
            }
        }
        assert.ok(count>0&&count<=limit*3);
    });
}

test('girl gait animates eyelids and hair with stable foot contact',async()=>{
    const a=await c.loadForestActor('resident',1.76,'girl');
    assert.equal(a.model,'girl');
    const gait=c.createResidentGait(a,{support:()=>0,falling:false});
    const face=a.body.getObjectByName('Girl_0'),feet=a.body.getObjectByName('Girl_35');
    const v=new THREE.Vector3();
    for(const hz of [15,30,60]){
        let maxBlink=0,minBlink=1,swing=0,lowest=Infinity,highest=-Infinity;
        for(let i=0;i<hz*6;i++){
            if(i<hz)a.body.rotation.y+=1/hz;
            a.body.position.z-=1.8/hz;
            gait.update(1/hz,1.8);
            const blink=face.morphTargetInfluences[face.morphTargetDictionary.Blink];
            minBlink=Math.min(minBlink,blink);
            maxBlink=Math.max(maxBlink,blink);
            swing=Math.max(swing,Math.abs(a.joints.tail4.rotation.z));
            if(i%4)continue;
            a.body.updateMatrixWorld(true);
            let y=Infinity;
            for(let k=0;k<feet.geometry.attributes.position.count;k+=13){
                y=Math.min(y,feet.getVertexPosition(k,v).applyMatrix4(feet.matrixWorld).y);
            }
            lowest=Math.min(y,lowest);
            highest=Math.max(y,highest);
        }
        assert.ok(maxBlink>.8&&minBlink===0&&swing>.005,[hz,maxBlink,minBlink,swing].join(' '));
        assert.ok(lowest>-.05&&highest<.07,[hz,lowest,highest].join(' '));
    }
});

test('old plots keep existing hunger while the new resident eats and reloads',()=>{
    const {ctx,world}=require('../tools/harness').load();
    const data=new Map([['riverside.walk.earth.v1',JSON.stringify({
        family:{satiety:{elina:77,mark:34},harvest:{apple:1}}
    })]]);
    ctx.localStorage={getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)};
    for(const script of ['turned-soil.js','earth.js'])vm.runInContext(read(script).toString(),ctx);
    const earth=ctx.forestEarth(world);
    assert.equal(earth.satiety('girl'),45);
    assert.ok(earth.useFood('apple','eat','girl'));
    const restored=ctx.forestEarth(world);
    assert.equal(restored.satiety('girl'),53);
    assert.equal(restored.satiety('elina'),77);
    assert.equal(restored.satiety('mark'),34);
    assert.equal(restored.quantity('apple'),0);
});

test('Adelina preserves facial depth from cheek to nose and chin at both detail levels',()=>{
    const profiles=['girl','girl-mobile'].map(name=>{
        const file=read('models/'+name+'.glb');
        const end=20+file.readUInt32LE(12);
        const g=JSON.parse(file.subarray(20,end));
        const face=g.meshes.find(m=>m.name==='Girl_0').primitives[0];
        const a=g.accessors[face.attributes.POSITION],v=g.bufferViews[a.bufferView];
        const start=end+8+(v.byteOffset||0)+(a.byteOffset||0);
        // Compare the rest silhouette in millimetres, independent of the camera and pose.
        function depth(height,side=0){
            let peak=-Infinity;
            for(let i=0;i<a.count;i++){
                const p=start+i*(v.byteStride||12);
                const x=Math.abs(file.readFloatLE(p))*1000,y=file.readFloatLE(p+4)*1000;
                if(Math.abs(x-side)<9&&Math.abs(y-height)<6)
                    peak=Math.max(peak,file.readFloatLE(p+8)*1000);
            }
            assert.ok(Number.isFinite(peak));
            return peak;
        }
        const brow=depth(1160),cheek=depth(1080,50),nose=depth(1082),lip=depth(1044),chin=depth(1014);
        const socket=depth(1120,40),arch=depth(1143,40),bridge=depth(1105);
        // Keep the rounded forehead forward of the bridge and the eye set back.
        assert.ok(arch-socket>14&&arch-socket<24, name+' eye depth '+(arch-socket));
        assert.ok(brow>bridge&&nose-bridge>16&&nose-bridge<24, name+' bridge '+[brow,bridge,nose]);
        assert.ok(cheek>119&&lip>130&&chin>117&&chin<lip-10, name+' lower face '+[cheek,lip,chin]);
        return [brow,cheek,nose,lip,chin,arch,bridge];
    });
    profiles[0].forEach((value,i)=>assert.ok(Math.abs(value-profiles[1][i])<2.5));
});
