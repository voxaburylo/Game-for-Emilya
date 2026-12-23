'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const {ctx,field,plan,riverLevel}=require('../tools/harness').load();
const height=(x,z)=>field.height(x,z);
function profile(z){
    const wet=[];
    for(let x=-27;x<27;x+=.25)if(height(x,z)<riverLevel)wet.push(x);
    assert.ok(wet.length);
    return {width:wet.length/4,depth:riverLevel-Math.min(...wet.map(x=>height(x,z))),
        west:wet[0],east:wet.at(-1)};
}
test('Глибокий плес, перекат і полога внутрішня коса',()=>{
    const pool=profile(402),fast=profile(365),bar=profile(386);
    assert.ok(pool.width>fast.width*1.8&&pool.depth>2&&fast.depth<1);
    assert.ok(height(bar.east-2,386)>height(bar.west+2,386)+.28);
    for(const sign of [-1,1])for(let z=319;z<=462;z++){
        const {west,east}=profile(sign*z);
        for(const [x,dir] of [[west,-1],[east,1]]){
            assert.ok(height(x+dir*3,sign*z)-height(x,sign*z)<1, [x,sign*z,dir].join(","));
        }
    }
});
test('Ділянки, мостки, міст і дороги поза новим руслом',()=>{
    const unchanged=(x,z)=>assert.equal(ctx.riverSection(x,z,ctx.riverAxis(z),123),123);
    for(const r of plan.roads)for(const p of r.samples)unchanged(p.x,p.z);
    for(const z of [10,45,75,105])for(let x=-20;x<=20;x++)unchanged(x,z);
    for(const e of vm.runInContext('homeEstates',ctx))
        for(let z=e.z0-4;z<=e.z1+4;z++)for(let x=e.x0-4;x<=e.x1+4;x+=3)unchanged(x,z);
});
test('Верби ростуть на суші поза стежками, валуни перетинають рівень води',()=>{
    for(const [x,z] of vm.runInContext('riverWillows',ctx)){
        assert.ok(height(x,z)>riverLevel&&field.trailDistance(x,z)>2&&!plan.paved(x,z));
    }
    const rocks=vm.runInContext('riverRocks',ctx);
    assert.ok(rocks.some(([x,z,r])=>height(x,z)<riverLevel&&height(x,z)+r*.86>riverLevel));
    assert.equal(new Set([343,355,365,379,392,404].map(z=>ctx.riverPlantZone(-18,z))).size,6);
});
const T=require('../walk/three.min.js');
ctx.Int8Array=Int8Array; // three.js checks the constructor of normalized attributes across VM realms.
function flow(x,z){
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute([x,-z,0],3));
    ctx.riverFlowMap(T,g,0,0);
    const f=g.attributes.riverFlow;
    return [f.getX(0),f.getY(0),f.getZ(0)];
}
test('Течія прискорюється на перекаті, розходиться біля каменя та прямує до русла з притоки',()=>{
    assert.ok(flow(-1,365)[1]>flow(-9,402)[1]*1.6);
    assert.ok(flow(.1,366)[0]<0&&flow(2,366)[0]>0);
    assert.ok(flow(1,367)[2]>.6);
    assert.ok(flow(155,222)[0]<0);
});
test('Сітка долини та тайл фронтиру мають ідентичний потік у спільних вершинах',()=>{
    const g=new T.PlaneGeometry(8,8,8,8);
    ctx.riverFlowMap(T,g,3,34);
    const f=g.attributes.riverFlow;
    for(let i=0;i<f.count;i++){
        const p=g.attributes.position;
        assert.deepEqual([f.getX(i),f.getY(i),f.getZ(i)],flow(3+p.getX(i),34-p.getY(i)));
    }
});

test('Далека вода зберігає периметр, площу, мілини та відсутні клітини',()=>{
    const n=4,depth=new Float32Array(25).fill(2),wet=[];
    for(let z=0;z<n;z++)for(let x=0;x<n;x++){
        const k=z*5+x;
        wet.push(k,k+5,k+1,k+1,k+5,k+6);
    }
    const far=ctx.riverFarIndices(wet,n,depth);
    assert.equal(far.length,wet.length/2);
    for(let i=0;i<25;i++)if(i<5||i>=20||i%5===0||i%5===4)assert.ok(far.includes(i));
    let area=0;
    for(let i=0;i<far.length;i+=3){
        const [a,b,c]=far.slice(i,i+3),x=k=>k%5,y=k=>Math.floor(k/5);
        const d=(y(b)-y(a))*(x(c)-x(a))-(x(b)-x(a))*(y(c)-y(a));
        assert.ok(d>0);area+=d/2;
    }
    assert.equal(area,n*n);
    const hole=wet.slice(0,-6);
    assert.deepEqual([...ctx.riverFarIndices(hole,n,depth)],hole);
    depth[17]=.15;
    assert.deepEqual([...ctx.riverFarIndices(wet,n,depth)],wet);
});
test('Вода реагує на налаштування без зміни роздільності',()=>{
    const {riverQuality}=vm.runInNewContext(require('node:fs').readFileSync(
        require('node:path').join(__dirname,'../walk/render-quality.js'),'utf8')+';({riverQuality})');
    assert.equal(riverQuality({mode:"auto",enhanced:true,fastMobile:true},true),2);
    for(const [mode,enhanced,mobile,tier] of [['eco',true,false,0],['auto',false,true,0],
        ['auto',true,true,1],['auto',true,false,2],['high',true,true,2],['ultra',true,true,2]])
        assert.equal(riverQuality(Object.freeze({mode,enhanced}),mobile),tier);
});
