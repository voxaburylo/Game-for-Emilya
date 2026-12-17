'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const {WALK}=require('../tools/harness');
const THREE=require('../walk/three.min.js');
const ctx=vm.createContext({THREE,Math,atob:s=>Buffer.from(s,'base64').toString('binary'),Uint8Array,Float32Array,Uint16Array});
for(const f of ['debris.js','fence-rustic.js'])vm.runInContext(fs.readFileSync(path.join(WALK,f),'utf8'),ctx,{filename:f});
test('Пролёт забора делится на доски и столбы',()=>{
    const box=(w,h,d,x,y,z)=>new THREE.BoxGeometry(w,h,d).translate(x,y,z).toNonIndexed();
    const g=new THREE.BufferGeometry();
    const list=[box(.1,1.06,.1,-.5,.5,0),box(.1,1.06,.1,.5,.5,0),box(1.02,.1,.03,0,.3,.06),box(1.02,.1,.03,0,.62,.06),box(1.02,.1,.03,0,.94,.06)];
    for(const name of ['position','normal','uv']){
        const arr=new Float32Array(list.reduce((n,b)=>n+b.attributes[name].array.length,0));let o=0;
        for(const b of list){arr.set(b.attributes[name].array,o);o+=b.attributes[name].array.length;}
        g.setAttribute(name,new THREE.BufferAttribute(arr,list[0].attributes[name].itemSize));
    }
    const parts=ctx.splitParts(THREE,g);
    assert.equal(parts.length,5);
    const posts=parts.filter(p=>p.half[1]>.5);
    assert.equal(posts.length,2);
    for(const p of parts){p.geometry.computeBoundingBox();const c=p.geometry.boundingBox.getCenter(new THREE.Vector3());assert.ok(c.length()<1e-6);}
});
test('Жердевой забор из модели: 4 столба и 2 жерди, мелкие торцы прилипли',()=>{
    const m=vm.runInContext('rusticFenceMesh',ctx),raw=s=>Uint8Array.from(Buffer.from(s,'base64')).buffer;
    const g=new THREE.BufferGeometry();
    g.setAttribute('position',new THREE.BufferAttribute(new Float32Array(raw(m.position)),3));
    g.setAttribute('normal',new THREE.BufferAttribute(new Float32Array(raw(m.normal)),3));
    g.setAttribute('uv',new THREE.BufferAttribute(new Float32Array(raw(m.uv)),2));
    g.setIndex(new THREE.BufferAttribute(new Uint16Array(raw(m.index)),1));
    assert.equal(ctx.splitParts(THREE,g).length,6);
});

test('Прицеп сдвигает обломки, после остановки физика освобождает временные модели',async()=>{
    // Load the same vendored Cannon module as the browser, with no network.
    const cannon=await import('../walk/vendor/cannon-es.min.js');
    const source=fs.readFileSync(path.join(WALK,'debris.js'),'utf8')
        .replace("import('./vendor/cannon-es.min.js')",'Promise.resolve(cannon)');
    const {createDebris}=vm.runInNewContext(source+'\n({createDebris})',{cannon,console});
    async function run(hit){
        const scene=new THREE.Scene(),debris=createDebris(THREE,scene,()=>0);
        const geometry=new THREE.BoxGeometry(.12,1.2,.12),material=new THREE.MeshBasicMaterial();
        const piece={part:0,geometry,material,half:[.06,.6,.06],position:new THREE.Vector3(0,.6,0),
            quaternion:new THREE.Quaternion(),velocity:new THREE.Vector3(),spin:new THREE.Vector3()};
        let settled;
        assert.ok(await debris.burst([piece],out=>settled=out));
        const machine={x:0,y:0,z:5,yaw:0,width:2,len:4};
        for(let i=0;i<440&&debris.busy;i++){
            machine.z=5+Math.min(i,90)/30;
            if(hit)machine.trailer={...machine,z:machine.z-7,len:3,trailer:null};
            debris.update(1/60,machine);
        }
        assert.ok(!debris.busy&&scene.children.length===0);
        assert.ok(settled[0].every(Number.isFinite));
        geometry.dispose();material.dispose();
        return settled[0][3];
    }
    assert.ok(await run(true)>await run(false)+.6);
});

test('Соседние пролёты используют одну поверхность, число активных обломков ограничено',async()=>{
    const cannon=await import('../walk/vendor/cannon-es.min.js');
    const source=fs.readFileSync(path.join(WALK,'debris.js'),'utf8')
        .replace("import('./vendor/cannon-es.min.js')",'Promise.resolve(cannon)');
    const {createDebris}=vm.runInNewContext(source+'\n({createDebris})',{cannon,console});
    let samples=0,settled=0;
    const scene=new THREE.Scene(),d=createDebris(THREE,scene,()=>{samples++;return 0;});
    const geometry=new THREE.BoxGeometry(.8,.08,.07),material=new THREE.MeshBasicMaterial();
    const pieces=i=>Array.from({length:5},(_,j)=>({part:j,geometry,material,half:[.4,.04,.035],
        position:new THREE.Vector3(i,.2+j*.16,0),quaternion:new THREE.Quaternion(),
        velocity:{x:0,y:0,z:1},spin:{x:0,y:0,z:0}}));
    const settle=out=>{assert.equal(out.length,5);settled++;};
    for(let i=0;i<4;i++)assert.ok(await d.burst(pieces(i),settle));
    assert.equal(samples,33*33);
    let accepted=4;
    for(let i=4;i<16;i++)if(await d.burst(pieces(i),settle))accepted++;
    assert.ok(accepted>=4&&accepted<16);
    assert.equal(scene.children.length,1);
    assert.equal(scene.children[0].count,accepted*5);
    assert.ok(scene.children[0].count<=48);
    for(let i=0;i<440&&d.busy;i++)d.update(1/60,null);
    assert.equal(settled,accepted);assert.equal(scene.children.length,0);
    samples=0;assert.ok(await d.burst(pieces(0),settle));assert.equal(samples,33*33);
    geometry.dispose();material.dispose();
});

test('От скорости удара зависят разломы досок, номера старых частей не меняются',()=>{
    const rail=y=>({half:[.51,.05,.015],center:new THREE.Vector3(0,y,.06)});
    const parts=[{half:[.05,.53,.05],center:new THREE.Vector3(-.5,.5,0)},rail(.3),rail(.62),rail(.94)];
    const shape=ctx.fenceFracture(THREE,parts);
    assert.deepEqual(shape.parts.slice(0,4),parts);
    assert.deepEqual(Array.from(ctx.fenceFragments(shape,2),p=>p.part),[0,1,2,3]);
    const middle=ctx.fenceFragments(shape,4);
    assert.deepEqual(Array.from(middle,p=>p.part),[0,1,4,5,3]);
    assert.ok(middle[2].center.x<0&&middle[3].center.x>0);
    assert.equal(ctx.fenceFragments(shape,5).length,7);
    for(const part of shape.parts.slice(4)){
        assert.ok(part.geometry.attributes.position.array.every(Number.isFinite));
        part.geometry.dispose();
    }
});

test('Замена пролёта немедленно убирает обломки и не оставляет запись поверх нового забора',async()=>{
    const cannon=await import('../walk/vendor/cannon-es.min.js');
    const source=fs.readFileSync(path.join(WALK,'debris.js'),'utf8')
        .replace("import('./vendor/cannon-es.min.js')",'Promise.resolve(cannon)');
    const {createDebris}=vm.runInNewContext(source+'\n({createDebris})',{cannon,console});
    const scene=new THREE.Scene(),d=createDebris(THREE,scene,()=>0);
    const geometry=new THREE.BoxGeometry(1,.1,.1),material=new THREE.MeshBasicMaterial();
    const pieces=[{part:0,geometry,material,half:[.5,.05,.05],position:new THREE.Vector3(0,1,0),
        quaternion:new THREE.Quaternion(),velocity:new THREE.Vector3(),spin:new THREE.Vector3()}];
    let replaced=false;
    assert.ok(await d.burst(pieces,()=>assert.fail('пролёт уже восстановлен'),{cancelled:()=>replaced}));
    replaced=true;d.update(1/60,null);
    assert.equal(d.busy,false);assert.equal(scene.children.length,0);
    geometry.dispose();material.dispose();
});

test('С прогретой физикой нет пустого кадра между ударом, полётом и лежащими обломками',async()=>{
    const cannon=await import('../walk/vendor/cannon-es.min.js');
    const source=fs.readFileSync(path.join(WALK,'debris.js'),'utf8')
        .replace("import('./vendor/cannon-es.min.js')",'Promise.resolve(cannon)');
    const {createDebris}=vm.runInNewContext(source+'\n({createDebris})',{cannon,console});
    let waiting=false,shown=false;
    const scene=new THREE.Scene(),d=createDebris(THREE,scene,()=>0,()=>{
        if(waiting){shown=true;waiting=false;}
    });
    await d.preload();
    const geometry=new THREE.BoxGeometry(.9,.1,.03),material=new THREE.MeshBasicMaterial();
    const result=d.burst([{part:0,geometry,material,half:[.45,.05,.015],position:new THREE.Vector3(0,.4,0),
        quaternion:new THREE.Quaternion(),velocity:new THREE.Vector3(),spin:new THREE.Vector3()}],()=>waiting=true);
    assert.equal(scene.children[0].count,1);
    assert.ok(await result);
    for(let i=0;i<440&&d.busy;i++){
        d.update(1/60,null);
        assert.ok(shown||scene.children[0]?.count);
    }
    assert.equal(shown,true);
    geometry.dispose();material.dispose();
});
