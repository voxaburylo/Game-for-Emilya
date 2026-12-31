'use strict';
// Offline builder of the leafy forest bush: sprays cut from the oak atlas (forest-oak.webp) that
// spread from one root, steep in the middle and leaning out at the rim, of uneven length.
const fs=require('node:fs'),path=require('node:path');
const {Vector3}=require('../walk/three.min.js');

function build(){
    const verts=[],index=[];
    let seed=31;
    const rnd=(a,b)=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return a+(b-a)*seed/4294967296;};
    const sprays=29;
    for(let i=0;i<sprays;i++){
        const k=(i+.5)/sprays,yaw=i*2.39996+rnd(-.3,.3);
        const lean=.10+1.22*Math.pow(k,.8)+rnd(-.12,.12);            // from upright to nearly lying
        const reach=(.98-.24*k)*rnd(.72,1.2),size=rnd(.62,.86);
        const out=new Vector3(Math.sin(yaw)*Math.sin(lean),Math.cos(lean),Math.cos(yaw)*Math.sin(lean));
        const side=new Vector3(Math.cos(yaw),0,-Math.sin(yaw)).applyAxisAngle(out,rnd(-.7,.7));
        const centre=out.clone().multiplyScalar(reach*.62);centre.y=Math.max(centre.y,size*(.36-.16*k));
        // Any tile but the bark in the corner; quarter turns are avoided, twigs grow upwards.
        const tile=1+Math.floor(rnd(0,47.99)),u=(tile%7+.03)/7,v=1-(Math.floor(tile/7)+.97)/7,d=.94/7,flip=rnd(0,1)<.5;
        const first=verts.length;
        for(const [a,b] of [[-.5,-.5],[.5,-.5],[.5,.5],[-.5,.5]]){
            const p=centre.clone().addScaledVector(side,a*size).addScaledVector(out,b*size);
            p.y=Math.max(p.y,-.02);
            verts.push([p.x,p.y,p.z,0,1,0,u+d*(flip?.5-a:a+.5),v+d*(b+.5)]);
        }
        index.push(first,first+1,first+2,first,first+2,first+3);
    }
    const out=Buffer.alloc(8+verts.length*32+index.length*2);
    out.writeUInt32LE(verts.length);out.writeUInt32LE(index.length,4);
    let o=8;
    for(const row of verts)for(const x of row)o=out.writeFloatLE(x,o);
    for(const i of index)o=out.writeUInt16LE(i,o);
    return out;
}
module.exports={build};
if(require.main===module)fs.writeFileSync(path.join(__dirname,'../walk/wild_bush.mesh'),build());
