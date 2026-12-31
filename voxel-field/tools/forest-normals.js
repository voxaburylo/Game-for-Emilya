'use strict';
// Offline bake for the oak and the birch (spruce and pine: forest-conifers.js). Only the existing normal
// slots change. No vertex welding on load and no extra data per instance.
const fs=require('node:fs'),path=require('node:path');
const {Vector3}=require('../walk/three.min.js');
const trees=['oak','birch'];

function readTree(buffer){
    const count=buffer.readUInt32LE(0),size=buffer.readUInt32LE(4);
    if(8+count*32+size*2!==buffer.length||size%3)throw Error('Invalid tree mesh');
    const vertices=[],indices=[];
    const vector=i=>new Vector3(buffer.readFloatLE(i),buffer.readFloatLE(i+4),buffer.readFloatLE(i+8));
    for(let i=0;i<count;i++){
        const start=8+i*32;
        // Upper left tile of the 7 × 7 atlas is bark. Other tiles hold foliage.
        const wood=buffer.readFloatLE(start+24)<1/7&&buffer.readFloatLE(start+28)>6/7;
        vertices.push({start,p:vector(start),n:vector(start+12),wood});
    }
    for(let i=0;i<size;i++)indices.push(buffer.readUInt16LE(8+count*32+i*2));
    return {vertices,indices};
}

function bake(source){
    const {vertices,indices}=readTree(source);
    // The atlas splits bark vertices at UV seams. Accumulate the surface
    // direction for each shared position, weighted by the angle at the corner.
    const joins=new Map(),leaves=[];
    for(const v of vertices){
        if(!v.wood){leaves.push(v);continue;}
        const key=v.p.toArray().join(',');
        if(!joins.has(key))joins.set(key,[]);
        v.fan=joins.get(key);
        v.n.set(0,0,0);
    }
    for(let i=0;i<indices.length;i+=3){
        const tri=[vertices[indices[i]],vertices[indices[i+1]],vertices[indices[i+2]]];
        if(!tri[0].wood)continue;
        for(let j=0;j<3;j++){
            const v=tri[j],a=tri[(j+1)%3].p.clone().sub(v.p),b=tri[(j+2)%3].p.clone().sub(v.p);
            const face=new Vector3().crossVectors(a,b);
            const angle=Math.atan2(face.length(),a.dot(b));
            face.normalize().multiplyScalar(angle);
            v.fan.push(face);
            v.n.add(face);
        }
    }
    for(const v of vertices){
        if(!v.wood)continue;
        // Use a common direction on each side of the UV seams. At a fork
        // or an end cap it may point inside a face. Keep that crease.
        const sum=new Vector3();
        for(const face of v.fan)sum.add(face);
        sum.normalize();
        v.n.normalize();
        if(sum.dot(v.n)>0)v.n.copy(sum);
        else {
            sum.set(0,0,0);
            for(const face of v.fan)if(face.dot(v.n)>0)sum.add(face);
            v.n.copy(sum.normalize());
        }
    }
    // Each spray has three crossed, double-sided quads. Use a continuous
    // outward field around the spray instead of lighting each flat card.
    if(!leaves.length||leaves.length%12)throw Error('Unexpected crown layout');
    const centre=new Vector3();
    for(const v of leaves)centre.add(v.p);
    centre.divideScalar(leaves.length);
    for(let i=0;i<leaves.length;i+=12){
        const group=leaves.slice(i,i+12),local=new Vector3();
        for(const v of group)local.add(v.p);
        local.divideScalar(group.length);
        for(const v of group){
            const radial=v.p.clone().sub(centre).normalize();
            // Open the lobe towards the sky. Lower leaves still receive
            // transmitted light and all three cards agree at the centre.
            v.n.copy(v.p).sub(local).normalize().multiplyScalar(.76).addScaledVector(radial,.48);
            v.n.y=1+v.n.y*.45;
            v.n.normalize();
        }
    }
    const result=Buffer.from(source);
    for(const {start,n} of vertices){
        if(!(Math.abs(n.lengthSq()-1)<1e-6))throw Error('Invalid normal');
        n.toArray().forEach((value,i)=>result.writeFloatLE(value,start+12+i*4));
    }
    return result;
}

module.exports={trees,bake,readTree};
if(require.main===module){
    for(const tree of trees){
        const file=path.join(__dirname,'..','walk','forest_'+tree+'.mesh');
        const data=fs.readFileSync(file),next=bake(data);
        if(data.equals(next))continue;
        if(process.argv.includes('--write'))fs.writeFileSync(file,next);
        else process.exitCode=1;
        console.log(path.basename(file),process.exitCode?'needs --write':'updated');
    }
}
