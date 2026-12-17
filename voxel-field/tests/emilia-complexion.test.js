'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const {THREE:T,context}=require('../tools/actor-harness');
vm.runInContext(fs.readFileSync(require.resolve('../walk/elina-look.js'),'utf8'),context);
const look=vm.runInContext('ElinaLook',context);

async function model(id){
    const {scene}=await new T.GLTFLoader().loadAsync('models/'+id+'.glb');
    const meshes={};
    scene.traverse(m=>{
        if(!m.isSkinnedMesh)return;
        const key=m.material.name==='Porcelain'&&m.morphTargetDictionary?'lashes':m.material.name;
        const {color,position}=m.geometry.attributes;
        meshes[key]={m,color,position,original:color.clone(),map:m.material.map};
    });
    return {scene,meshes,portrait:look.attach(scene)};
}

// Compare relative linear-channel gains on the actual bind meshes. Atlas
// colour and baked shadows can differ between the two points being compared.
function gain({position:p,color:c,original:o},x,y,z){
    let d=Infinity,k;
    for(let i=0;i<p.count;i++){
        const dist=(1000*p.getX(i)-x)**2+(1000*p.getY(i)-y)**2+(1000*p.getZ(i)-z)**2;
        if(dist<d){d=dist;k=i;}
    }
    assert.ok(d<12**2,'missing landmark '+[x,y,z]);
    const r=c.getX(k)/o.getX(k),g=c.getY(k)/o.getY(k),b=c.getZ(k)/o.getZ(k);
    return {warm:r/g,cool:b/g,light:g};
}

for(const id of ['elina','elina-rumi']){
    test(id+' has local warmth on both cheeks, ears and joints with softer eyelid shadows',async()=>{
        const {meshes}=await model(id);
        const {Complexion:face,Porcelain:arms}=meshes;
        const neutral=gain(face,0,1078,92);
        for(const side of [-1,1]){
            for(const [x,y,z] of [[35,1020,81],[82,1028,-12],[7,1025,94]]){
                const {warm}=gain(face,x*side,y,z);
                assert.ok(warm>neutral.warm+.045&&warm<1.24,'warmth at '+[x,y,z]+' = '+warm);
            }
            assert.ok(gain(face,29*side,1054,78).light>neutral.light+.07);
            assert.ok(gain(arms,322*side,559,40).warm>1.04);
            if(id==='elina'){
                const elbow=gain(arms,219*side,698,26),forearm=gain(arms,253*side,633,25);
                assert.ok(elbow.warm>forearm.warm+.055);
            }else{
                const legs=meshes['Rumi legs'];
                const knee=gain(legs,65*side,310,54),shin=gain(legs,54*side,217,41);
                assert.ok(knee.warm>shin.warm+.09&&knee.warm<1.22);
                assert.ok(shin.cool>neutral.cool+.035);
            }
        }
    });

    test(id+' skin presets and reset reuse the same vertex colours and leave other surfaces alone',async()=>{
        const {meshes,portrait,scene}=await model(id);
        const skin=[meshes.Complexion,meshes.Porcelain,meshes['Rumi legs']].filter(Boolean);
        const once=skin.map(s=>s.color.array.slice());
        const uniforms=skin.map(({m,map})=>{
            assert.equal(m.material.map,map);
            const shader={...T.ShaderLib.standard,uniforms:{}};
            m.material.onBeforeCompile(shader);
            return shader.uniforms.elinaColor.value;
        });
        for(const hex of ['#f6dcc8','#c58d62','#3f2618']){
            portrait.apply({skin:hex});
            for(const u of uniforms)assert.deepEqual([...u.toArray()],[...new T.Color(hex).toArray(),1]);
        }
        portrait.apply({});
        for(const u of uniforms)assert.equal(u.w,0);
        portrait.preview('smile',true);portrait.update(1/60);
        look.attach(scene);
        skin.forEach(({color},i)=>assert.deepEqual(color.array,once[i]));
        for(const key of ['lashes','Blue hazel','Pearl satin']){
            assert.deepEqual(meshes[key].color.array,meshes[key].original.array,key);
        }
        if(id==='elina'){
            const {m,color,original}=meshes.Porcelain;
            const indices=m.geometry.attributes.skinIndex;
            let protectedCount=0;
            for(let i=0;i<color.count;i++){
                if(!/^(foot|shin|thigh|hips)/.test(m.skeleton.bones[indices.getX(i)].name))continue;
                for(let j=0;j<3;j++)assert.equal(color.getComponent(i,j),original.getComponent(i,j));
                protectedCount++;
            }
            assert.ok(protectedCount>500);
        }
    });
}
