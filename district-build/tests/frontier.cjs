const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const dir=path.resolve(__dirname,'../../voxel-field/walk');
const g=vm.createContext({clamp:(v,a,b)=>Math.max(a,Math.min(b,v))});
for(const name of ['river','frontier','wildlife'])vm.runInContext(fs.readFileSync(path.join(dir,name+'.js'),'utf8'),g);
const world=JSON.parse(fs.readFileSync(path.join(dir,'valley.json'),'utf8'));
g.shapeMeadow(world);
const field=g.createFrontier(world),other=g.createFrontier(world);world.frontier=field;
const left=field.chunk(-9,6),right=field.chunk(-8,6);
for(let row=0;row<=32;row++)assert.equal(left.heights[row*33+32],right.heights[row*33]);
for(const [cx,cz] of [[-9,6],[0,-8],[105,-112],[-9,6]]){
    const a=field.chunk(cx,cz);other.chunk(cz-7,cx+3);
    assert.deepEqual(a,other.chunk(cx,cz));
    for(const p of a.props)assert.deepEqual(field.propAt(p.x,p.z),p);
    for(let j=0;j<32;j+=3)for(let i=0;i<32;i+=3){
        const k=j*33+i;
        const y=a.heights[k]*.3+a.heights[k+1]*.4+a.heights[k+33]*.3;
        assert(Math.abs(field.height(a.x+i+.4,a.z+j+.3)-y)<.00002);
    }
}
for(let j=0;j<world.depth;j++){
    const x=world.x-.5,z=world.z+j-.5;
    assert(Math.abs(g.surveyHeight(world,x,z)-field.height(x-.00001,z))<.002);
}
const live=new Set();let retired=0,peak=0,loads=0;
const stream=g.streamFrontier(field,2,c=>{live.add(c);loads++;},c=>{assert(live.delete(c));retired++;});
for(const x of [200,-245,1120,-245,200]){
    for(let frame=0;frame<31;frame++){
        const previous=loads;stream.update(x,-380);
        assert(loads-previous<=1);assert.equal(live.size,stream.active.size);peak=Math.max(peak,live.size);
    }
    assert.equal(live.size,25);
}
assert.equal(retired,100);
const fauna=g.createWildlife(world),person={x:556,z:-421};
for(let i=0;i<250;i++)fauna.update(.04,person);
assert(fauna.animals.some(a=>!a.sleeping&&Math.hypot(a.x-person.x,a.z-person.z)<60));
assert.equal(fauna.animals.length,8);
console.log('Deterministic terrain, shared rims, collision heights, wildlife and bounded streaming passed. Peak chunks:',peak,'evicted:',retired);

// Driving straight into a trunk should carry the resident around its surface,
// including on devices with short per-frame displacements.
const trunk=left.props.find(p=>p.kind!==4);
assert(trunk);
for(const step of [.02,.12]){
    let x=trunk.x,z=trunk.z-1.8;
    const felled=new Set();
    for(let travelled=0;travelled<6;travelled+=step){
        const next=field.collide(x,z+step,felled,x,z);
        x=next.x;z=next.z;
        assert(Math.hypot(x-trunk.x,z-trunk.z)>=.34*trunk.scale+.28-1e-6);
    }
    assert(z>trunk.z+1.5);
}
