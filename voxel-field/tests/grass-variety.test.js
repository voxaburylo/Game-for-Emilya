'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {WALK}=require('../tools/harness');
const THREE=require('../walk/three.min.js');
const ctx=vm.createContext({performance});
vm.runInContext(fs.readFileSync(path.join(WALK,'grass-blades.js'),'utf8'),ctx);

test('Луг растёт кучками и травинки скруглены, без лишних пучков',()=>{
    const {mesh,update}=ctx.createGrassBlades(THREE,{scene:new THREE.Scene(),mobile:false,
        ground:()=>0,allow:()=>.9,walker:{value:new THREE.Vector3()},budgetMs:Infinity});
    update(0,0);
    // Count tufts per square metre near the feet: clumps and thin spots.
    const cells=new Map(),m=mesh.instanceMatrix.array;
    for(let n=0;n<mesh.count;n++){
        const x=m[n*16+12],z=m[n*16+14];
        if(Math.hypot(x,z)>3)continue;
        const k=Math.floor(x)+','+Math.floor(z);cells.set(k,(cells.get(k)||0)+1);
    }
    const counts=[...cells.values()].filter(c=>c>3).sort((a,b)=>a-b);
    assert.ok(counts.at(-1)>=counts[0]*1.5,`density ${counts[0]}..${counts.at(-1)}`);
    // Same number of tufts or fewer than an even 90% meadow (no extra load on phones).
    assert.ok(mesh.count<=Math.PI*10.2*10.2/(.16*.16)*.9);
    // Blade edges lean sideways so the light rolls across each blade.
    const normals=mesh.geometry.getAttribute('normal').array;
    let sideways=0;for(let i=0;i<normals.length;i+=3)sideways=Math.max(sideways,Math.hypot(normals[i],normals[i+2]));
    assert.ok(sideways>.3);
});
