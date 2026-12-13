'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const THREE=require('../walk/three.min.js');
const {load}=require('../tools/harness');

function sampleScene(){
    const {ctx,field}=load();
    ctx.THREE=THREE;ctx.performance=performance;
    const geometry=new THREE.BoxGeometry();
    geometry.computeBoundingBox();
    const template={geometry,material:new THREE.MeshLambertMaterial()};
    const templates=new Map([...field.types,'wild_fern','wild_grass','wild_heather','wild_bush','wild_flowers']
        .map(type=>[type,template]));
    const slots=new Map(),trees=[],scene=new THREE.Scene();
    const stream=ctx.frontierScene(field,scene,true,templates,new THREE.Texture(),
        template.material,{felled:new Set()},trees,slots,template.material);
    return {stream,field,scene,slots,trees};
}

// Optional CPU timings, without browser or GPU. Do not assert wall-clock thresholds in CI.
test('Проходы через границы леса, города и гор сохраняют стыки и освобождают геометрию',()=>{
    const {stream,field,scene,slots,trees}=sampleScene();
    const frame=[],build=[],plants=[],released=new Set();
    let tChunk=0,tPlants=0;
    const chunk=field.chunk,height=field.height;
    field.chunk=(...args)=>{
        const start=performance.now(),result=chunk(...args);
        tChunk+=performance.now()-start;
        return result;
    };
    field.height=(...args)=>{
        const start=performance.now(),result=height(...args);
        tPlants+=performance.now()-start;
        return result;
    };
    function checkSeams(){
        const n=field.size;
        for(const c of stream.chunks.values())for(const dx of [0,1]){
            const next=stream.chunks.get((c.cx+dx)+','+(c.cz+1-dx));
            if(!next)continue;
            const a=c.land.geometry.attributes,b=next.land.geometry.attributes;
            for(let i=0;i<=n;i++){
                const k=(dx?i*(n+1):i),j=k+(dx?n:n*(n+1));
                for(const key of ['position','normal'])for(const get of ['getX','getY','getZ']){
                    assert.equal(a[key][get](j),b[key][get](k));
                }
            }
        }
    }
    function visit(x,z){
        let idle=0;
        for(let i=0;i<25*35+36&&idle<26;i++){
            tPlants=tChunk=0;
            const start=performance.now();
            stream.update(x,z);
            const spent=performance.now()-start;
            if(tChunk){frame.push(spent);build.push(tChunk);plants.push(tPlants);}
            if(!stream.pending)idle++;
            assert.ok(stream.chunks.size<=25);
            assert.equal(stream.chunks.size,stream.lands.length);
            if(!field.home(x,z))assert.ok(stream.chunks.has(Math.floor((x+.5)/32)+','+Math.floor((z+.5)/32)));
        }
        assert.equal(stream.pending??0,0);
        checkSeams();
        const current=new Set();
        for(const c of stream.chunks.values()){
            current.add(c.land);if(c.water)current.add(c.water);
            for(const model of c.models)current.add(model);
        }
        assert.equal(scene.children.length,current.size);
        assert.ok(scene.children.every(mesh=>current.has(mesh)));
        assert.ok(trees.every(mesh=>current.has(mesh)));
        assert.ok(Array.from(slots.values()).every(({mesh})=>current.has(mesh)));
        return [stream.chunks.size,scene.children.length,slots.size,trees.length];
    }
    for(const [x,z] of [[-160,-88],[64,9],[32,103]]){
        visit(x+2,z);
        const initial=visit(x-2,z);
        const old=stream.chunks.get((x/32-3)+','+Math.floor(z/32));
        assert.ok(old);
        old.land.geometry.addEventListener('dispose',()=>released.add(old));
        for(let k=0;k<3;k++){
            visit(x+2,z);
            assert.ok(released.has(old));
            assert.deepEqual(visit(x-2,z),initial);
        }
        const totalMs=Math.round(frame.reduce((sum,value)=>sum+value,0));
        const summarize=rows=>{
            rows.sort((a,b)=>a-b);
            const result=[.5,.95,1].map(p=>+rows[Math.ceil(rows.length*p)-1].toFixed(2));
            rows.length=0;
            return result;
        };
        if(process.env.FRONTIER_TIMING)console.log({x,z,totalMs,frames:frame.length,
            update:summarize(frame),chunk:summarize(build),height:summarize(plants)});
    }
});

test('Незавершённый чанк совпадает с обычным после достройки и отменяется при переносе',()=>{
    const {ctx,field}=load();
    let tick=0;
    ctx.performance={now:()=>tick++};
    const work={};
    let result=null;
    for(let i=0;i<12&&!result;i++){
        work.until=tick+3;
        result=field.chunk(-6,-3,work);
        if(i===0)assert.equal(result,null);
    }
    assert.deepEqual(result,field.chunk(-6,-3));
    const stream=ctx.streamFrontier(field,2,()=>{},()=>{},2);
    for(let i=0;i<12;i++)stream.update(-175,-90);
    assert.ok(stream.pending>0);
    stream.update(1024,1024);
    assert.equal(stream.active.size,1);
    assert.ok(stream.active.has('32,32'));
});

test('Кэш высот различает совпадающие индексы после телепорта и не закрывает изменения участка',()=>{
    const {field,ctx,world}=load();
    const reference=ctx.createFrontier(world); // point queries only, no stream or cache
    const a=field.chunk(-6,-3);
    const positions=[[-176,-92],[80,-92],[-176,164],[80,164],[-4016,164],[4080,-92]];
    for(let pass=0;pass<3;pass++){
        for(const [x,z] of positions){
            assert.equal(field.mapHeight(x,z),reference.mapHeight(x,z));
            assert.equal(field.height(x+.2,z+.3),reference.height(x+.2,z+.3));
            assert.deepEqual(field.propAt(x,z),reference.propAt(x,z));
        }
        const x=world.x-.5,z=world.z-.5;
        world.heights[0]+=1;
        assert.equal(field.mapHeight(x,z),.5+.5*world.heights[0]);
    }
    assert.deepEqual(field.chunk(-6,-3),a);
});

test('Переход через границу не создаёт второй чанк в кадре и не публикует недостроенный',()=>{
    const {ctx}=load();
    const size=32,loaded=[],released=[];
    const field={size,coversChunk:()=>false,chunk(cx,cz,work){
        if(work&&!work.started){work.started=true;return null;}
        return {cx,cz};
    }};
    ctx.performance={now:()=>0};
    const stream=ctx.streamFrontier(field,2,c=>loaded.push(c),c=>released.push(c),3);
    for(const [x,z] of [[10,10],[33,10],[10,10],[-32,-32],[2048,-2048]]){
        for(let i=0;i<60;i++){
            const previous=loaded.length;
            stream.update(x,z);
            assert.ok(loaded.length-previous<=1);
            assert.equal(loaded.length-released.length,stream.active.size);
            assert.equal(stream.pending+stream.active.size,25);
            assert.ok(stream.active.has(Math.floor((x+.5)/size)+','+Math.floor((z+.5)/size)));
        }
        assert.equal(stream.active.size,25);
    }
});

test('Две разные площадки в углах одного чанка не оставляют дыру между ними',()=>{
    const {ctx}=load();
    const field=ctx.createFrontier({x:0,z:0,width:72,depth:72,heights:new Float32Array(72*72),
        valley:{x:0,z:0,width:9,depth:9},estate:{x0:28,z0:28,x1:70,z1:70}});
    assert.ok(field.home(-.5,-.5)&&field.home(31.5,31.5));
    assert.equal(field.home(16,16),false);
    const stream=ctx.streamFrontier(field,1,()=>{},()=>{});
    for(let i=0;i<9;i++)stream.update(16,16);
    assert.ok(stream.active.has('0,0'));
    assert.ok(!stream.active.has('1,1'));
});
