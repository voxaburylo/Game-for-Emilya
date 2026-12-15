'use strict';
// Offline mesh builder. Keep each tree's original crown and its UV islands.
// Paths run from the centre of a parent ring to a spray in the crown.
// Each control point is [x, y, z, radius] in the local space of the model.
const fs=require('node:fs'),path=require('node:path');
const {Vector3,Box3}=require('../walk/three.min.js');
const {trees,readTree,bake}=require('./forest-normals');

function oak(tube,tip,bottom){
    const base=[0,bottom,0,.69],fork=[-.09,1.34,.39,.37],bend=[.13,2.05,1.12,.28];
    const back=[.02,2.64,2.25,.21],left=[-1.22,2.9,2.93,.13];
    const right=[1.26,2.76,1.78,.16],high=[1.87,3.36,3.03,.116];
    const near=[-.47,2.4,.15,.19],front=[.43,3.04,-.39,.106];
    tube(8,base,[.04,-.12,.02,.5],[-.045,.6,.12,.425],fork,bend,back,[-.12,3.43,2.14,.105],tip(12));
    tube(6,back,left,[-2.3,3.25,3.26,.082],tip(6));
    tube(5,left,[-1.53,3.38,3.04,.071],tip(14));
    tube(5,back,[-.29,3.17,3.79,.098],tip(4));
    tube(5,back,tip(2));
    tube(6,bend,[.76,2.31,1.53,.17],right,high,[2.41,4.02,4.12,.071],tip(11));
    tube(5,high,tip(5));
    tube(5,high,[1.32,3.6,3.24,.068],tip(7));
    tube(5,right,[2.55,3.42,2.02,.089],tip(9));
    tube(5,right,[1.42,3.21,1.56,.065],tip(3));
    tube(6,fork,[-.45,1.94,.34,.213],near,[-1.31,3.46,-.12,.106],tip(0));
    tube(5,near,[-1.39,2.63,.95,.115],[-1.64,2.85,1.68,.082],tip(10));
    tube(5,near,tip(13));
    tube(6,near,front,tip(8));
    tube(5,front,tip(1));
}

function birch(tube,tip,bottom){
    const lower=[.15,1.9,.15,.128],fork=[.31,2.93,.31,.102];
    const turn=[.16,3.97,.32,.084],upper=[.39,5.08,.67,.065];
    const north=[.41,4.36,1.99,.053],east=[.96,3.54,-.62,.041];
    const low=[.27,2.4,-.42,.068],side=[.24,3.4,1.22,.066];
    tube(8,[0,bottom,0,.23],[.02,-.1,-.02,.17],[.06,.77,.03,.148],lower,fork,turn,upper,[.19,5.82,.95,.042],tip(13));
    tube(6,lower,low,east,[1.22,4.18,-.71,.033],tip(12));
    tube(5,east,tip(8));
    tube(5,low,[.18,2.66,-.78,.034],tip(7));
    tube(6,fork,side,north,[.28,5.23,2.52,.035],tip(10));
    tube(5,north,[.03,4.67,2.51,.033],tip(2));
    tube(5,north,[.86,5.02,2.06,.038],tip(6));
    tube(5,side,[.76,3.93,1.44,.042],tip(9));
    tube(5,fork,[-.51,3.48,.25,.059],[-.83,3.86,.31,.036],tip(5));
    tube(5,fork,[.53,3.32,.2,.055],[.8,3.67,.28,.048],tip(0));
    tube(5,turn,[-.08,4.27,.8,.057],[-.27,4.66,1.19,.042],tip(4));
    tube(5,turn,[-.26,4.39,.09,.051],[-.42,4.87,-.04,.036],tip(14));
    tube(5,turn,[.51,4.85,-.24,.036],tip(11));
    tube(5,upper,[.03,5.73,.21,.039],[-.15,5.91,.18,.028],tip(1));
    tube(5,upper,[.74,5.88,.68,.035],tip(3));
}

function conifer(tube,tip,bottom,spruce){
    const levels=spruce?
        [[.025,1.65,-.04,.159],[.08,3.17,.03,.14],[.18,4.34,.08,.115],
         [.28,5.06,.12,.088],[.21,5.91,.06,.072],[.35,6.72,.02,.047]]:
        [[.035,1.69,-.055,.165],[.09,2.69,.04,.144],[.11,3.68,.11,.123],
         [.17,4.81,.08,.107],[.08,5.92,.11,.091],[.13,6.89,.16,.066],[.04,7.73,.25,.035]];
    tube(8,[0,bottom,0,.37],[.01,-.13,0,.237],[0,.53,.01,.19],...levels,tip(5));
    // The pine has rising tips. Spruce boughs hang below their sockets.
    const sockets=spruce?[5,2,3,5,5,null,5,3,3,5,3,3,5,4,3]:[3,5,2,4,2,null,1,5,5,5,1,4,2,2,2];
    sockets.forEach((level,i)=>{
        if(level===null)return;
        const start=levels[level],end=tip(i),dx=end[0]-start[0],dz=end[2]-start[2];
        const point=(t,curve,sag,r)=>[start[0]+dx*t+curve*dz,start[1]+(end[1]-start[1])*t-sag,start[2]+dz*t-curve*dx,r*start[3]];
        const bow=i%2?.086:-.078;
        tube(5,start,point(.42,bow,spruce?.19:.08,.45),point(.79,bow*.48,spruce?.12:.105,.245),end);
    });
}

function build(tree,source){
    const {vertices}=readTree(source);
    const leaves=vertices.filter(v=>!v.wood);
    if(leaves.length!==180||vertices.slice(-180).some(v=>v.wood))throw Error('Unexpected foliage');
    const bottom=Math.min(...vertices.map(v=>v.p.y));
    // A shallow fold keeps a spray visible when viewed edge-on. Both
    // windings must use the same diagonal, or a turn reveals a second sheet.
    // Preserve the centre of each spray and the original bounds (orchard).
    const box=new Box3().setFromPoints(leaves.map(v=>v.p));
    for(let i=0;i<leaves.length;i+=4){
        const [a,b,c,d]=leaves.slice(i,i+4).map(v=>v.p);
        const fold=a.clone().add(c).sub(b).sub(d);
        if(fold.length()<.001){
            const offset=c.clone().sub(a).cross(d.clone().sub(b)).normalize();
            offset.multiplyScalar(Math.min(a.distanceTo(b),b.distanceTo(c))*(i%8?.077:-.081));
            for(const axis of ['x','y','z']){
                const margin=Math.min(...[a,b,c,d].map(p=>Math.min(p[axis]-box.min[axis],box.max[axis]-p[axis])));
                offset[axis]=Math.max(-margin,Math.min(margin,offset[axis]));
            }
            a.add(offset);c.add(offset);b.sub(offset);d.sub(offset);
        }
    }
    // Compute twig tips from the exact coordinates stored in the mesh.
    for(const {p} of leaves)p.set(Math.fround(p.x),Math.fround(p.y),Math.fround(p.z));
    function tip(i){
        const p=new Vector3();
        for(const v of leaves.slice(12*i,12*i+12))p.add(v.p);
        return [...p.divideScalar(12).toArray(),0];
    }
    const points=[],faces=[];
    function vertex(p,u,v){
        // Mirror at the ends of the bark tile without sampling the leaf tiles.
        return points.push([p.x,p.y,p.z,0,0,0,.007+.128*u,.867+.126*v])-1;
    }
    function tube(sides,...path){
        const axis=path.map(p=>new Vector3(...p));
        const radii=path.map(p=>p[3]);
        if(points.length)radii[0]*=.69; // bury the smaller socket inside its parent
        const rings=[];
        let u=new Vector3(1,0,0);
        for(let i=0;i<axis.length-1;i++){
            const c=axis[i],t=axis[i+1].clone().sub(c).normalize();
            if(i)t.add(c.clone().sub(axis[i-1]).normalize()).normalize();
            else if(!points.length)t.set(0,1,0);
            if(Math.abs(u.dot(t))>.96)u.set(0,0,1);
            u.addScaledVector(t,-u.dot(t)).normalize();
            const v=new Vector3().crossVectors(t,u);
            const ring=[];
            for(let j=0;j<sides;j++){
                const a=j*2*Math.PI/sides;
                const r=radii[i]*(1+.055*Math.sin(3*a+i*.71));
                ring.push(c.clone().addScaledVector(u,r*Math.cos(a)).addScaledVector(v,r*Math.sin(a)));
            }
            rings.push(ring);
        }
        // Closed underside, including for branches nested inside the trunk.
        const cap=rings[0].map((p,j)=>vertex(p,.5+.47*Math.cos(j*2*Math.PI/sides),.5+.47*Math.sin(j*2*Math.PI/sides)));
        for(let j=1;j<sides-1;j++)faces.push(cap[0],cap[j+1],cap[j]);
        for(let i=0;i<rings.length;i++){
            const ring=rings[i],next=rings[i+1];
            for(let j=0;j<sides;j++){
                const k=(j+1)%sides,lo=j/sides,hi=(j+1)/sides;
                const a=vertex(ring[j],lo,i%2),b=vertex(ring[k],hi,i%2);
                if(next){
                    const c=vertex(next[k],hi,1-i%2),d=vertex(next[j],lo,1-i%2);
                    faces.push(a,b,c,a,c,d);
                }else faces.push(a,b,vertex(axis.at(-1),(lo+hi)/2,1-i%2));
            }
        }
    }
    if(tree==='oak')oak(tube,tip,bottom);
    else if(tree==='birch')birch(tube,tip,bottom);
    else conifer(tube,tip,bottom,tree==='spruce');

    for(let i=0;i<leaves.length;i+=4){
        const j=points.length+i;
        faces.push(j,j+1,j+2,j,j+2,j+3,j+2,j+1,j,j+3,j+2,j);
    }
    const count=points.length+leaves.length;
    const out=Buffer.alloc(8+count*32+faces.length*2);
    out.writeUInt32LE(count);out.writeUInt32LE(faces.length,4);
    let offset=8;
    for(const row of points)for(const value of row)offset=out.writeFloatLE(value,offset);
    for(const leaf of leaves){
        source.copy(out,offset,leaf.start,leaf.start+32);
        leaf.p.toArray().forEach((x,j)=>out.writeFloatLE(x,offset+4*j));
        offset+=32;
    }
    for(const index of faces)offset=out.writeUInt16LE(index,offset);
    return bake(out);
}

module.exports={build};
if(require.main===module){
    for(const tree of trees){
        const file=path.join(__dirname,'../walk/forest_'+tree+'.mesh');
        const old=fs.readFileSync(file),data=build(tree,old);
        console.log(tree,old.readUInt32LE(4)/3,'→',data.readUInt32LE(4)/3);
        if(data.equals(old))continue;
        if(process.argv.includes('--write'))fs.writeFileSync(file,data);
        else process.exitCode=1;
    }
}
