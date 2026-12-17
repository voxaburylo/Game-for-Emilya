'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {context,THREE:T}=require('../tools/actor-harness');

test('Atlas skin uses shadowed lights without emitting a fixed fill or affecting other materials',async()=>{
    const chunk=T.ShaderChunk.lights_fragment_begin;
    const shader=T.ShaderLib.standard.fragmentShader;
    for(const id of ['resident','lina','mark','ilya']){
        const {scene}=await new T.GLTFLoader().loadAsync('models/'+id+'.glb');
        context.refineResident(scene,id);
        context.finishResidentCards(scene);
        context.lightResidentFace(scene);
        let skin;
        scene.traverse(m=>{if(m.geometry?.userData.refined)skin=m;});
        const source={uniforms:{},fragmentShader:shader};
        skin.material.onBeforeCompile(source);
        const code=source.fragmentShader;
        const direct=chunk.match(/RE_Direct\( directLight,/g).length;
        assert.equal(code.match(/RE_Direct\( directLight,/g)?.length,direct);
        assert.equal(code.match(/BRDF_Lambert\(material.diffuseColor\)\*directLight.color/g)?.length,direct);
        const dir=code.slice(code.indexOf('getDirectionalLightInfo('));
        assert.ok(dir.indexOf('getShadow(')>0&&dir.indexOf('getShadow(')<dir.indexOf('if(skinSurface)'));
        const fill=code.slice(code.indexOf('vec3 outgoingLight ='),code.lastIndexOf('}else if(hairSurface)'));
        assert.ok(fill.includes('reflectedLight.indirectDiffuse'));
        assert.doesNotMatch(fill,/outgoingLight\s*\+=\s*(?:vec3|diffuseColor)/);
        assert.equal(T.ShaderChunk.lights_fragment_begin,chunk);
        assert.equal(T.ShaderLib.standard.fragmentShader,shader);
    }
});
