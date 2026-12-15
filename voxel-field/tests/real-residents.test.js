'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const {THREE:T,context}=require('../tools/actor-harness');

test('The shoulder line of the Rumi jacket falls from the neck to both sleeve heads',async()=>{
    const {scene,animations}=await new T.GLTFLoader().loadAsync('models/elina-rumi.glb');
    let jacket;
    scene.traverse(mesh=>{if(mesh.material?.name==='Rumi • Tangerine twill')jacket=mesh;});
    assert.ok(jacket);
    const mixer=new T.AnimationMixer(scene),v=new T.Vector3();
    for(const name of ['Idle','Walking_A','Running_A']){
        const action=mixer.clipAction(animations.find(a=>a.name===name)).play();
        mixer.update(.05);
        scene.updateMatrixWorld(true);
        // Work in the chest frame so yaw or a forward lean cannot mask a bulge.
        const chest=scene.getObjectByName('spine');
        const axes=chest.getWorldQuaternion(new T.Quaternion()).invert();
        const origin=chest.getWorldPosition(new T.Vector3());
        for(const side of [-1,1]){
            let inside=-Infinity,cap=-Infinity;
            for(let i=0;i<jacket.geometry.attributes.position.count;i++){
                jacket.getVertexPosition(i,v).applyMatrix4(jacket.matrixWorld).sub(origin).applyQuaternion(axes);
                const x=side*v.x;
                if(x>.060&&x<.095)inside=Math.max(inside,v.y);
                if(x>.127&&x<.166)cap=Math.max(cap,v.y);
            }
            const slope=inside-cap;
            assert.ok(slope>.006&&slope<.045,name+' side '+side+' shoulder drop '+(slope*1000).toFixed(1)+' mm');
        }
        action.stop();
    }
});

test('Distant characters use fewer triangles, return to full detail and keep the same skin',async()=>{
    const read=file=>fs.readFileSync(path.join(__dirname,'../walk',file));
    const lod=vm.runInContext(read('resident-lod.js').toString()+'\nResidentLOD',context);
    const camera=new T.PerspectiveCamera(45,1,.01,100),renderer={domElement:{height:800}};
    for(const id of ['elina-rumi','elina','mark','lina','resident','ilya']){
        const {scene}=await new T.GLTFLoader().loadAsync('models/'+id+'.glb');
        if(!id.startsWith('elina'))context.refineResident(scene,id);
        const meshes=[];
        scene.traverse(m=>{if(m.isSkinnedMesh)meshes.push(m);});
        const initial=meshes.map(m=>m.geometry.attributes.skinWeight);
        const buffer=read('models/'+id+'-lod.bin');
        const data=buffer.buffer.slice(buffer.byteOffset,buffer.byteOffset+buffer.byteLength);
        function count(d){
            camera.position.z=d;camera.updateMatrixWorld(true);
            return meshes.reduce((sum,m)=>{
                m.onBeforeRender(renderer,scene,camera);
                const g=m.geometry,r=g.drawRange;
                assert.ok(r.start+Math.min(r.count,g.index.count)<=g.index.count);
                return sum+Math.min(r.count,g.index.count);
            },0);
        }
        const near=count(1),far=count(20);
        lod.attach(scene,scene,1.7,data);
        assert.equal(count(1),near,id);
        assert.ok(count(20)<.9*far,id+' missing distant detail');
        assert.equal(count(1),near,id);
        meshes.forEach((m,i)=>assert.equal(m.geometry.attributes.skinWeight,initial[i]));
    }
});
