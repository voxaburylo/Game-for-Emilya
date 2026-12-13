'use strict';
// Run in a repository containing the specified revision:
// node voxel-field/tools/perf20/stream/compare.js f33ace0 > stream.json
// CPU simulation only. Native Node isolates terrain work from browser and GPU costs.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {execFileSync}=require('node:child_process');
const {createHash}=require('node:crypto');
const THREE=require('../../../walk/three.min.js');
const {WALK}=require('../../harness');
const git=(...args)=>execFileSync('git',args,{cwd:WALK,encoding:'utf8'}).trim();
const baseline=git('rev-parse','--verify','--end-of-options',(process.argv[2]||'f33ace0')+'^{commit}');
const candidate=git('rev-parse','HEAD');
const changed=!!git('status','--porcelain','--','frontier.js');
const source=rev=>rev?git('show',rev+':voxel-field/walk/frontier.js'):fs.readFileSync(path.join(WALK,'frontier.js'),'utf8');
const text=file=>fs.readFileSync(path.join(WALK,file),'utf8');
const route=[['forest',-170,-92],['mountain',-105,-222],['city',64,4]];
function build(code){
    // Use the same dependencies and world for both sides; avoid vm global lookups inside the timed loops.
    const setup=Function('THREE','world',`"use strict";
    const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
    ${['city-roads.js','city.js','river.js','homestead.js'].map(text).join('\n')}
    ${code}
    shapeMeadow(world);softenBanks(world);shapeHomePlots(world);cityPlan.levelHomeRoads(world);
    return {field:createFrontier(world),frontierScene};`);
    return ()=>setup(THREE,JSON.parse(text('valley.json')));
}
function measure(make){
    const {field,frontierScene}=make(),scene=new THREE.Scene(),slots=new Map(),trees=[];
    const material=new THREE.MeshBasicMaterial({map:new THREE.Texture()}),box=new THREE.BoxGeometry(1,2,1);
    box.computeBoundingBox();
    const templates=new Map([...field.types,'wild_bush','wild_fern','wild_grass','wild_heather','wild_flowers']
        .map(name=>[name,{geometry:box,material}]));
    const sim=frontierScene(field,scene,true,templates,null,material,{felled:new Set()},trees,slots,material);
    const checksum=createHash('sha256'),times=[],busy=[],passes=[],byPlace={},generation=[];
    const chunk=field.chunk;
    let called=false;
    field.chunk=(...args)=>{
        const start=performance.now(),c=chunk(...args);
        generation.push(performance.now()-start);called=true;
        return c;
    };
    let x=64,z=4,peak=0;
    function tick(dx,dz,place){
        called=false;
        const start=performance.now();
        sim.update(dx,dz);
        const ms=performance.now()-start;
        times.push(ms);peak=Math.max(peak,sim.chunks.size);
        if(called){busy.push(ms);(byPlace[place]??=[]).push(ms);}
    }
    function stop(name,a,b){
        // Fast motion through seams, not teleports. Drain delayed work at the destination.
        const steps=Math.ceil(Math.hypot(a-x,b-z)/2);
        for(let i=1;i<=steps;i++)tick(x+(a-x)*i/steps,z+(b-z)*i/steps,name);
        x=a;z=b;
        for(let i=0;i<120;i++)tick(a,b,name);
        assert.equal(sim.pending??0,0);
        assert.equal(sim.chunks.size,sim.lands.length);
        assert.equal(trees.length,new Set(trees).size);
        const geometry=new Set(),textures=new Set();
        for(const node of scene.children){
            geometry.add(node.geometry);
            if(node.material.map)textures.add(node.material.map);
        }
        const row={name,chunks:sim.chunks.size,nodes:scene.children.length,trees:slots.size,
            geometries:geometry.size,textures:textures.size};
        for(const key of [...sim.chunks.keys()].sort()){
            const c=sim.chunks.get(key);
            checksum.update(key);checksum.update(c.heights);checksum.update(JSON.stringify(c.props));
        }
        return row;
    }
    stop('city',x,z);
    for(let lap=0;lap<3;lap++){
        const rows=[route[0],route[1],route[0],route[2]].map(args=>stop(...args));passes.push(rows);
        assert.deepEqual(rows,passes[0]);
    }
    function stats(a){
        const sorted=a.slice().sort((x,y)=>x-y);
        const p=q=>+sorted[Math.ceil(q*a.length)-1]?.toFixed(3);
        return {n:a.length,totalMs:+a.reduce((x,y)=>x+y,0).toFixed(2),p95:p(.95),p99:p(.99),max:p(1),
            over16:a.filter(t=>t>16.67).length,over50:a.filter(t=>t>50).length,over100:a.filter(t=>t>100).length};
    }
    return {all:stats(times),updatesGeneratingChunks:stats(busy),generationOnly:stats(generation),generationUpdatesByDestination:Object.fromEntries(Object.entries(byPlace).map(([k,v])=>[k,stats(v)])),peak,passes,digest:checksum.digest('hex')};
}
const base=build(source(baseline)),edited=build(source());
const before=measure(base),after=measure(edited);
assert.equal(after.digest,before.digest,'Terrain and props must match at all stops');
console.log(JSON.stringify({baseline,candidate,changed,node:process.version,syntheticAssets:true,stepMetres:2,stopUpdates:120,route,before,after},null,2));
