'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const THREE=require('../walk/three.min.js');
const ctx=vm.createContext({performance:{now:()=>0}});
vm.runInContext(fs.readFileSync(path.join(__dirname,'../walk/ground-scatter.js'),'utf8'),ctx);
const flat=()=>5;
test('Детали привязаны к миру, на соседних квадратах разные, не меняют генератор игры',()=>{
    vm.runInContext('Math.random=()=>{throw Error("global rng")}',ctx);
    const build=(x,z)=>ctx.groundScatterTile(x,z,()=>'earth',flat);
    const a=build(-2,1),b=build(-1,1);
    assert.ok(a.positions.length>0);
    assert.deepEqual(a,build(-2,1));
    assert.notDeepEqual(a.colors,b.colors);
    assert.ok(a.positions.every(Number.isFinite));
    assert.ok(a.indices.every(k=>k<a.positions.length/3));
    assert.ok(a.positions.some((y,i)=>i%3===1&&y>5.02));
});
test('Детали грунта обходят грядки, настилы, огород, стены и центр колеи',()=>{
    let cell=null,rut=0,bed=false,stairs=false,hard=false;
    const earth={landscapeAt:()=>cell,bedAt:()=>bed,stairAt:()=>stairs,pileAt:()=>false,holeOffset:()=>0,
        rutAt:x=>rut&&Math.abs(x)<.25,scraped:new Set()};
    const field={home:()=>true,groveMask:()=>0,trailDistance:()=>20};
    const sample=ctx.scatterSurface(earth,field,()=>1,2,()=>hard);
    assert.equal(sample(0,0,2),null);
    assert.equal(sample(0,0,3),'sand');
    assert.equal(sample(0,0,6),'meadow');
    cell={type:'path',material:'gravelPath'};assert.equal(sample(0,0,5),'gravel');
    cell={type:'path',material:'boardPath'};assert.equal(sample(0,0,5),null);
    cell={type:'foundation'};assert.equal(sample(0,0,5),null);
    cell=null;bed=true;assert.equal(sample(0,0,5),null);
    bed=false;stairs=true;assert.equal(sample(0,0,5),null);
    stairs=false;hard=true;assert.equal(sample(0,0,5),null);
    hard=false;rut=1;assert.equal(sample(0,0,5),null);
    assert.equal(sample(.44,0,5),'earth');
});
test('Один буфер для деталей, ограниченный объём, переезд, смена качества и очистка',()=>{
    const scene=new THREE.Scene();
    let visible=true,calls=0;
    const layer=ctx.createGroundScatter(THREE,scene,flat,()=>{calls++;return visible?'earth':null;},new THREE.Texture(),new THREE.Texture());
    const g=layer.mesh.geometry;
    function update(x,eco,v){for(let i=0;i<20;i++)layer.update(x,0,eco,v);}
    update(0,true,1);
    const n=g.drawRange.count,arr=g.attributes.position.array,copy=arr.slice();
    const prev=calls;
    update(.1,true,1);assert.equal(calls,prev);
    update(1000,false,1);
    assert.ok(g.drawRange.count>n&&n>0);
    assert.ok(g.drawRange.count<=g.index.count);
    assert.ok(g.index.array.slice(0,g.drawRange.count).every(i=>i<g.attributes.position.count));
    update(0,true,1);assert.equal(g.drawRange.count,n);
    const len=3*(1+Math.max(...g.index.array.slice(0,n)));
    assert.deepEqual(copy.slice(0,len),arr.slice(0,len));
    assert.equal(scene.children.length,1);assert.equal(g.attributes.position.array,arr);
    visible=false;update(0,true,2);assert.equal(g.drawRange.count,0);assert.equal(layer.mesh.visible,false);
});
test('Детали грунта и их тени не выходят за размер буферов и не исчезают при смене ревизии на ходу',()=>{
    const scene=new THREE.Scene(),map=new THREE.Texture();
    const layer=ctx.createGroundScatter(THREE,scene,flat,()=>'forest',map,map);
    for(let i=0;i<18;i++)layer.update(-10,6,false,0);
    const mesh=layer.mesh,shadows=mesh.children[0].geometry;
    const n=mesh.geometry.drawRange.count,s=shadows.drawRange.count;
    assert.ok(s>0&&s<=shadows.index.count&&s%6===0);
    assert.equal(mesh.userData.skipSunCast,true);
    layer.update(-10,6,false,1,true);
    assert.equal(mesh.geometry.drawRange.count,n);
    assert.equal(shadows.drawRange.count,s);
});

test('Компактный грунт не затемняет камни пустой текстурой и сохраняет контактную тень',()=>{
    const keys=new Set(),shadowMap=new THREE.Texture();
    for(const grain of [null,new THREE.Texture()]){
        const {mesh}=ctx.createGroundScatter(THREE,new THREE.Scene(),flat,()=>'earth',grain,shadowMap);
        const shader={...THREE.ShaderLib.lambert,uniforms:{}};
        mesh.material.onBeforeCompile(shader);
        keys.add(mesh.material.customProgramCacheKey());
        assert.equal('scatterGrain' in shader.uniforms,!!grain);
        assert.equal(shader.fragmentShader.includes('texture2D(scatterGrain'),!!grain);
        assert.equal(shader.vertexShader.includes('gritUV'),!!grain);
        assert.match(shader.vertexShader,/smoothstep/);
        assert.match(shader.vertexShader,/scatterCentre/);
        if(!grain)assert.equal(shader.fragmentShader,THREE.ShaderLib.lambert.fragmentShader);
        assert.equal(mesh.children[0].material.map,shadowMap);
    }
    assert.equal(keys.size,2);
});
