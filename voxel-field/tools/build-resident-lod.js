'use strict';
// Generate the alternate triangle lists only after the six GLBs change.
// Authoring dependency: npm install --no-save meshoptimizer@0.24.0
// Run from the repository root with node voxel-field/tools/build-resident-lod.js
const fs=require('node:fs'),path=require('node:path');
const {MeshoptSimplifier:reduce}=require('meshoptimizer');
const {THREE:T}=require('./actor-harness');
const out=path.join(__dirname,'../walk/models');

async function generate(id){
    const {scene}=await new T.GLTFLoader().loadAsync('models/'+id+'.glb');
    let total=0,saved=0;
    const chunks=[];
    scene.traverse(mesh=>{
        if(!mesh.isSkinnedMesh||!mesh.geometry.index)return;
        const g=mesh.geometry,p=g.attributes.position,uv=g.attributes.uv,index=g.index.array;
        total+=index.length;
        // Adult skin already has a separate close-up pass in resident-surface.js.
        if(!id.startsWith('elina')&&uv.getX(0)<.5&&uv.getY(0)<.5)return;
        if(index.length<900||p.count>65535||p.itemSize!==3)return;
        const points=new Float32Array(3*p.count);
        for(let i=0;i<p.count;i++){
            points[3*i]=p.getX(i);points[3*i+1]=p.getY(i);points[3*i+2]=p.getZ(i);
        }
        // Keep UV and material boundaries fixed, especially lace and the moving eyelids.
        const [small]=reduce.simplify(Uint32Array.from(index),points,3,3*Math.floor(index.length*.1),.0035,['ErrorAbsolute','LockBorder']);
        if(!small.length||small.length>index.length*.91)return;
        let signature=0;
        for(const i of index)signature=(Math.imul(signature,31)+i)>>>0;
        // Little-endian header with the vertex count, original index count, checksum and new count.
        const chunk=Buffer.alloc(16+small.length*2);
        [p.count,index.length,signature,small.length].forEach((n,i)=>chunk.writeUInt32LE(n,4*i));
        for(let i=0;i<small.length;i++)chunk.writeUInt16LE(small[i],16+i*2);
        chunks.push(chunk);saved+=index.length-small.length;
    });
    if(!saved)throw Error('No alternate geometry for '+id);
    const data=Buffer.concat(chunks);
    fs.writeFileSync(path.join(out,id+'-lod.bin'),data);
    console.log(id,total/3,'→',(total-saved)/3,'triangles,',data.length,'bytes');
}

(async()=>{
    await reduce.ready;
    for(const id of ['elina','elina-rumi','resident','lina','ilya','mark'])await generate(id);
})().catch(e=>{console.error(e);process.exitCode=1;});
