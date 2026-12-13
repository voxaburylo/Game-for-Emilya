'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {WALK}=require('../tools/harness');
const THREE=require('../walk/three.min.js');
const ctx=vm.createContext({THREE,Math});
for(const file of ['ground-paint.js','river.js','cottage-garden.js']){
    vm.runInContext(fs.readFileSync(path.join(WALK,file),'utf8'),ctx,{filename:file});
}

test('Земля помещается в 16 текстур с тенями и в 15 без них',()=>{
    for(const [limit,shadows,compact] of [[16,true,false],[15,true,true],[15,false,false],[8,false,true]]){
        const materials=[new THREE.MeshLambertMaterial(),new THREE.MeshLambertMaterial()];
        const seen=[];
        const renderer={capabilities:{maxTextures:limit},properties:new Map(materials.map(m=>[m,{}]))};
        const check=ctx.guardTerrain(renderer,materials,shadows,(material,home)=>seen.push([material,home]));
        check();
        const both=[[materials[0],true],[materials[1],false]];
        assert.deepEqual(seen,compact?both:[]);
        renderer.properties.get(materials[1]).currentProgram={diagnostics:{runnable:true}};
        check();
        assert.deepEqual(seen,compact?both:[]);
        renderer.properties.get(materials[1]).currentProgram={diagnostics:{runnable:false}};
        check();
        check();
        assert.deepEqual(seen,both);
        assert.deepEqual(materials.map(m=>m.version),[1,1]);
    }
});

test('Запасной материал оставляет место для теней, лунок и выделения участка',()=>{
    const world={x:-25,z:-37,width:91,depth:110};
    const tex=new THREE.Texture();
    const paint={grassPhoto:{value:tex},mask:{value:tex}};
    const overlay={applyShader(shader){shader.overlay=true;}};
    const compact=ctx.compactTerrain(THREE,{valley:world,world,paint,grain:tex,sandAtlas:tex,sandMask:tex,
        bedMap:tex,overlay,trailDistanceShader:'float trail=3.;',level:4.38});
    const keys=new Set();
    for(const home of [true,false]){
        const material=new THREE.MeshLambertMaterial({map:tex});
        compact(material,home);
        keys.add(material.customProgramCacheKey());
        const shader={...THREE.ShaderLib.lambert,uniforms:{}};
        material.onBeforeCompile(shader);
        // The built-in map and directional shadow occupy two additional slots.
        const sampled=Object.values(shader.uniforms).filter(u=>u.value?.isTexture);
        assert.equal(sampled.length+2,home?8:6);
        assert.equal(!!shader.overlay,home);
        assert.equal(shader.fragmentShader.includes('bed.g>.5'),home);
        assert.match(shader.fragmentShader,/riverSand\(base/);
        assert.match(shader.vertexShader,/terrainShape=vec2/);
    }
    assert.equal(keys.size,2);
});

test('Тень рогоза закреплена у корня, следует уклону и направлена от солнца',()=>{
    const sun=new THREE.DirectionalLight();
    sun.position.set(-38,92,26);
    const ground=(x,z)=>.35*x-.14*z+5;
    const p={x:3,z:1,y:ground(3,1),size:1.3};
    const pose=ctx.bankShadowPose(THREE,ground,sun);
    const matrix=pose(p,true);
    const root=new THREE.Vector3(0,-.25,0).applyMatrix4(matrix);
    const tip=new THREE.Vector3(0,.45,0).applyMatrix4(matrix);
    assert.ok(root.distanceTo(new THREE.Vector3(p.x,p.y+.023,p.z))<1e-6);
    assert.ok(tip.x>root.x&&tip.z<root.z);
    assert.ok(Math.abs(tip.y-ground(tip.x,tip.z)-.023)<1e-6);
    sun.castShadow=true;
    const centre=new THREE.Vector3().applyMatrix4(pose(p,true));
    assert.equal(centre.x,p.x);
    assert.equal(centre.z,p.z);
});
