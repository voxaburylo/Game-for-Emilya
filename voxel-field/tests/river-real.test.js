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
