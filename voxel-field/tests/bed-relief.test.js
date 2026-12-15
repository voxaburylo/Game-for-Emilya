'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const {load,WALK}=require('../tools/harness');
const THREE=require('../walk/three.min.js');
const {ctx,world}=load();
Object.assign(ctx,{THREE,Int16Array});
for(const f of ['turned-soil.js','clods.js','earth.js','ground-paint.js'])
    vm.runInContext(fs.readFileSync(path.join(WALK,f),'utf8'),ctx,{filename:f});

function garden(){
    const beds=[{x:-7,z:31,crop:'tomato',planted:Date.now()-18000}];
    const store=new Map([['riverside.walk.earth.v1',JSON.stringify({beds})]]);
    ctx.localStorage={getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v)};
    return ctx.forestEarth(world);
}

test('Комья лежат на плечах борозды вдали от начала координат и исчезают после засыпки',t=>{
    const earth=garden(),scene=new THREE.Scene(),bed=earth.bedAt(-7,31);
    const ground=(x,z)=>2+.1*x-.03*z;
    const update=ctx.createTurnedSoil(THREE,scene,earth,ground);
    update(-7,31);
    const points=()=>{
        const items=[],m=new THREE.Matrix4(),p=new THREE.Vector3();
        for(const mesh of scene.children)for(let i=0;i<mesh.count;i++){
            mesh.getMatrixAt(i,m);p.setFromMatrixPosition(m);
            items.push({x:p.x,y:p.y,z:p.z,scale:m.getMaxScaleOnAxis()});
        }
        return items;
    };
    const local=points();
    t.diagnostic('Число комьев / первый центр / масштаб — '+local.length+' / '+JSON.stringify(local[0]));
    assert.equal(local.length,16);
    for(const p of local){
        assert.ok(Math.abs(p.x-bed.x)<.53&&Math.abs(p.z-bed.z)<.53);
        assert.ok(Math.abs(p.y-ground(p.x,p.z))<.011);
        assert.ok(p.scale>0&&p.scale<.08);
        assert.ok(Math.abs(p.z-bed.z)>.13);
    }
    update(-60,31);assert.equal(points().length,0);
    update(-7,31);assert.deepEqual(points(),local);
    assert.ok(earth.fillBeds([bed]));
    update(-7,31);assert.equal(points().length,0);
});

test('Старая грядка без записей высот использует рельеф, а после засыпки индексы не указывают на удалённые вершины',t=>{
    const earth=garden(),bed=earth.bedAt(-7,31);
    assert.equal(earth.changed.size+earth.graded.size,0);
    const {cols,rows}=earth,base=cols*rows;
    const geometry=new THREE.PlaneGeometry(world.width-1,world.depth-1,cols-1,rows-1).rotateX(-Math.PI/2);
    geometry.translate(world.x-.5+(world.width-1)/2,0,world.z-.5+(world.depth-1)/2);
    geometry.setAttribute('soilChurn',ctx.soilSurfaceAttribute(THREE,base));
    const land=new THREE.Mesh(geometry);
    const ground=(x,z)=>ctx.soilHeight(earth.bedAt(x,z),x,z);
    const pixels=new Uint8Array(world.width*world.depth*4);
    const shade=4*((bed.z-world.z)*world.width+bed.x-world.x)+1;
    const visual=ctx.gardenSoilVisuals(new THREE.Scene(),earth,land,pixels,
        {},world,ground,new Map());
    visual.update({});
    const {position}=geometry.attributes;
    const width=Math.sqrt(bed.relief.length);
    const center=base+(width*width-1)/2;
    const index=geometry.index.array;
    const cell=(bed.z-world.z)*(world.width-1)+bed.x-world.x,offsets=land.userData.cellOffsets;
    const count=offsets[cell+1]-offsets[cell];
    assert.ok(index.slice(offsets[cell],offsets[cell+1]).every(i=>i>=base));
    t.diagnostic('Высота в центре / индексы локального рельефа — '+position.getY(center)+' / '+count);
    assert.ok(position.getY(center)<-.05);
    assert.equal(count,6*(width-1)**2);
    assert.ok(index.includes(center));
    assert.ok(pixels[shade]>0&&pixels[shade]<128,'тень отличается от посадочной лунки');
    assert.ok(earth.fillBeds([bed]));visual.update({});
    assert.equal(pixels[shade],0);
    assert.equal(geometry.attributes.position.count,base);
    assert.ok(geometry.index.array.every(i=>i<base));
    assert.ok(geometry.attributes.normal.array.every(Number.isFinite));
});

test('Большой огород использует только три группы комьев и ограничивает детализацию вблизи',()=>{
    const beds=new Map();
    for(let z=-5;z<=5;z++)for(let x=-5;x<=5;x++)
        beds.set(x+','+z,{x,z,furrowAngle:Math.atan2(z,x)});
    for(const memory of [4,8]){
        const scene=new THREE.Scene();
        ctx.navigator={deviceMemory:memory};
        const update=ctx.createTurnedSoil(THREE,scene,{beds,terrainRevision:1},()=>0);
        update(0,0);
        const count=()=>scene.children.reduce((n,m)=>n+m.count*m.geometry.index.count/3,0);
        assert.equal(scene.children.length,3);
        const triangles=count();
        assert.ok(triangles>0&&triangles<=(memory===4?24:40)*16*35);
        update(24,0);assert.equal(count(),0);
        update(0,0);assert.equal(count(),triangles);
    }
    delete ctx.navigator;
});

test('При отказе записи засыпка сохраняет посадки и форму земли, затем можно повторить',()=>{
    const earth=garden(),bed=earth.bedAt(-7,31),write=ctx.localStorage.setItem;
    const height=ctx.soilHeight(bed,-7,31),r=earth.terrainRevision;
    ctx.localStorage.setItem=()=>{throw new Error('Storage full');};
    assert.equal(earth.fillBeds([bed]),0);
    assert.equal(earth.bedAt(-7,31),bed);
    assert.equal(ctx.soilHeight(bed,-7,31),height);
    assert.equal(earth.terrainRevision,r);
    ctx.localStorage.setItem=write;
    assert.equal(earth.fillBeds([bed]),1);
    assert.ok(!ctx.forestEarth(world).bedAt(-7,31));
});

test('На склоне трава и грядка делят каждое ребро даже в старом сохранении',()=>{
    const earth=garden(),bed=earth.bedAt(-7,31),{cols,rows}=earth;
    const g=new THREE.PlaneGeometry(world.width-1,world.depth-1,cols-1,rows-1).rotateX(-Math.PI/2);
    g.translate(world.x-.5+(world.width-1)/2,0,world.z-.5+(world.depth-1)/2);
    g.setAttribute('soilChurn',ctx.soilSurfaceAttribute(THREE,cols*rows));
    const land=new THREE.Mesh(g);
    // Nonlinear bed lift is installed after the initial terrain mesh is built.
    const ground=(x,z)=>.04*x+.1*z+.09*Math.cos(x*7+z*11)+ctx.soilHeight(earth.bedAt(x,z),x,z);
    const visual=ctx.gardenSoilVisuals(new THREE.Scene(),earth,land,
        new Uint8Array(world.width*world.depth*4),{},world,ground,new Map());
    visual.update({});
    const w=world.width-1,cell=(bed.z-world.z)*w+bed.x-world.x;
    const pos=g.attributes.position,offsets=land.userData.cellOffsets;
    // Every directed boundary segment must have an exact reverse on the
    // neighbouring triangle, including height and orientation at the corners.
    const point=i=>[pos.getX(i),pos.getY(i),pos.getZ(i)].join(',');
    function edges(cell){
        const out=new Set(),index=g.index.array;
        for(let n=offsets[cell];n<offsets[cell+1];n+=3){
            for(let t=0;t<3;t++){
                const a=point(index[n+t]),b=point(index[n+(t+1)%3]);
                if(!out.delete(b+'>'+a))out.add(a+'>'+b);
            }
        }
        return out;
    }
    const boundary=edges(cell);
    assert.equal(boundary.size,4*(Math.sqrt(bed.relief.length)-1));
    for(const d of [-w,1,w,-1])for(const e of edges(cell+d)){
        boundary.delete(e.split('>').reverse().join('>'));
    }
    assert.equal(boundary.size,0,'у грядки остались несшитые рёбра');
});
