'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {context,THREE}=require('../tools/actor-harness');
for(const file of ['contact-shade.js','garden-light.js']){
    vm.runInContext(fs.readFileSync(path.join(__dirname,'../walk',file),'utf8'),context,{filename:file});
}

for(const id of ['resident','lina','mark','ilya']){
    test('Контакт обеих подошв на склоне и нормали швов — '+id,async()=>{
        const actor=await context.loadForestActor('resident',1.76,id);
        const body=actor.body,v=new THREE.Vector3(),n=new THREE.Vector3();
        const soles=[[],[]];
        actor.locomote(0,()=>0);
        body.updateMatrixWorld(true);
        let seams=0,eyes;
        body.traverseVisible(mesh=>{
            if(!mesh.isSkinnedMesh)return;
            const {position,normal}=mesh.geometry.attributes;
            if(mesh.geometry.userData.refined){
                const shader={...THREE.ShaderLib.standard,uniforms:{}};
                mesh.material.onBeforeCompile(shader);
                eyes=shader.uniforms.eyeMotion.value;
                assert.ok(shader.uniforms.lidCenter.value.w>.003);
                const first=new Map();
                let top=-Infinity;
                for(let i=0;i<position.count;i++)top=Math.max(top,position.getY(i));
                for(let i=0;i<position.count;i++){
                    if(position.getY(i)<top-.29)continue;
                    const key=v.fromBufferAttribute(position,i).toArray().map(x=>Math.round(x*1e6)).join(',');
                    const j=first.get(key);
                    if(j===undefined){first.set(key,i);continue;}
                    seams++;
                    assert.ok(n.fromBufferAttribute(normal,i).dot(v.fromBufferAttribute(normal,j))>.9999);
                }
            }
            // Sample the actual skinned soles. Checking only the ankle misses a
            // tilted heel passing through the slope or hovering several cm up.
            for(let i=0;i<position.count;i++){
                mesh.localToWorld(mesh.getVertexPosition(i,v));
                if(v.y<.013)soles[Number(v.x>=0)].push([mesh,i]);
            }
        });
        assert.ok(seams>100);
        let closed=false,reopened=false;
        for(let i=0;i<60;i++){
            actor.locomote(.1,()=>0);
            if(eyes.z>.95)closed=true;
            if(closed&&eyes.z===0)reopened=true;
        }
        assert.ok(reopened,'моргнул и открыл глаза при 10 Гц');
        assert.ok(soles.every(group=>group.length>30));
        for(const hz of [10,30,60])for(const sign of [-1,1]){
            const slope=(x,z)=>sign*.35*x,dt=1/hz;
            for(let t=0;t<hz;t++){
                body.position.z-=1.5*dt;
                actor.locomote(dt,slope);
            }
            for(let t=0;t<hz;t++)actor.locomote(dt,slope);
            body.updateMatrixWorld(true);
            for(const group of soles){
                let min=Infinity;
                for(const [mesh,i] of group){
                    mesh.localToWorld(mesh.getVertexPosition(i,v));
                    min=Math.min(min,v.y-slope(v.x,v.z));
                }
                assert.ok(Math.abs(min)<.009,id+' '+hz+' Гц, зазор '+min);
            }
        }
    });
}

test('Тень сразу следует за мебелью, обход статичной геометрии не повторяется',()=>{
    const scene=new THREE.Scene(),root=new THREE.Group();
    root.name='furniture';scene.add(root);
    const item=new THREE.Group(),mesh=new THREE.Mesh(new THREE.BoxGeometry(1,1,2));
    item.add(mesh);root.add(item);
    const earth={walls:new Map(),landscape:new Map(),revision:1};
    const contact=context.createContactShade(THREE,scene,{},{earth,mobile:true});
    let measures=0;
    const original=mesh.updateWorldMatrix;
    mesh.updateWorldMatrix=function(...args){measures++;return original.apply(this,args);};
    const tick=()=>contact.update(1/60);
    tick();
    const layer=scene.getObjectByName('furniture-contact'),blob=layer.children[0];
    assert.ok(blob.visible&&blob.scale.z>blob.scale.x);
    const first=measures;
    assert.ok(first>0);
    for(let i=0;i<90;i++)tick();
    assert.equal(measures,first);
    item.position.set(1,2,3);item.rotation.y=Math.PI/2;
    tick();
    assert.equal(blob.position.x,1);assert.equal(blob.position.z,3);
    assert.ok(blob.scale.x>blob.scale.z);
    root.remove(item);tick();assert.equal(blob.visible,false);
    root.add(item);tick();assert.equal(blob.visible,true);
    root.visible=false;tick();assert.equal(blob.visible,false);
});

test('При восстановлении другой вырубки того же размера пересчитывается нужная тень',()=>{
    let cut=5;
    const scene=new THREE.Scene(),world={x:-40,z:-40,frontier:{size:32},plants:[]};
    const light=context.createGardenLight(THREE,scene,world,()=>0,new THREE.DirectionalLight(),{exclude:x=>x===cut});
    const c={x:0,z:0,near:true,heights:new Float32Array(33*33),
        props:[5,23].map(x=>({x,z:4,type:'forest_oak',turn:0,scale:1}))};
    const shader={...THREE.ShaderLib.lambert,uniforms:{}};
    light.shadeTerrain(shader);
    const data=shader.uniforms.gardenShade.value.image.data;
    const at=x=>data[4*((4+64)*4*512+(x+64)*4)+1];
    light.focus(0,0,[c]);
    assert.ok(!at(5)&&at(23)>0);
    cut=23;light.refreshForest();light.focus(0,0,[c]);
    assert.ok(at(5)>0&&!at(23));
});
