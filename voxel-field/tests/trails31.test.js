'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const {load,WALK}=require('../tools/harness');
const THREE=require('../walk/three.min.js');
const {world,field,ctx,plan,riverLevel}=load();
vm.runInContext(fs.readFileSync(path.join(WALK,'cottage-garden.js'),'utf8'),ctx);
test('Маска тропы повторяет изгиб, различает центр и края и не рисует путь за долиной',()=>{
    const m=ctx.riverSandMask(world);
    function cover(x,z){
        const i=Math.floor((x-world.x+.5)*4),j=Math.floor((z-world.z+.5)*4);
        return m.bytes[4*(j*m.cols+i)+2];
    }
    for(let j=2;j<world.depth-2;j+=7){
        const x=world.trail[j],z=j+world.z;
        assert.ok(cover(x,z)>225);
        for(const d of [-1,1]){
            assert.ok(cover(x+d,z)>60&&cover(x+d,z)<195);
            assert.equal(cover(x+2.8*d,z),0);
        }
    }
    const empty=ctx.riverSandMask({...world,trail:undefined});
    assert.ok(!empty.bytes.some((n,i)=>i%4===2&&n));
});
test('Две колеи не копируют глубину луж друг друга, сухие места не мокнут',()=>{
    const p=ctx.roadPoolStrength,values=new Set();
    for(let i=0;i<42;i++){
        const x=-18+i*.42,z=3+i*.7;
        assert.equal(p(x,z,0),0);
        const a=p(x,z,1),b=p(x+1.48,z,1);
        assert.ok(a>=0&&a<=1&&a===p(x,z,1));
        values.add((a-b).toFixed(2));
    }
    assert.ok(values.size>8);
});
test('Круги от шагов на мокром грунте зависят от пройденного пути, не от кадров',()=>{
    for(const hz of [15,30,60]){
        const hits=[];
        const step=ctx.roadFootfalls({dirtAt:(x,z)=>z<2?{wet:.9}:null},(...a)=>hits.push(a));
        for(let i=0;i<=hz*2;i++)step({x:0,z:i*1.4/hz},true);
        assert.equal(hits.length,3);
        for(let i=0;i<20;i++)step({x:0,z:0},true);
        step({x:30,z:0},true);
        step({x:30.7,z:0},false);
        step({x:31.4,z:0},true);
        assert.equal(hits.length,3);
        assert.ok(hits[0][0]*hits[1][0]<0);
    }
});
test('Мелкая галька имеет округлые грани, устойчивый оттенок и более тёмное основание',()=>{
    const scene=new THREE.Scene();
    ctx.bankPebbles(THREE,scene,true,()=>riverLevel,{});
    const g=scene.children[0].geometry,{position:p,color:c}=g.attributes;
    assert.ok(p.count>60&&p.count<=240);
    assert.ok(new Set(c.array).size>15);
    let top=0,base=0;
    for(let i=0;i<p.count;i++){
        if(p.getY(i)>.69)top=Math.max(top,c.getX(i));
        if(p.getY(i)<0)base=Math.max(base,c.getX(i));
    }
    assert.ok(top>base);
});

for(const mobile of [true,false])test('Камешки и ветки остаются на месте после прогулки и уступают место грядкам '+(mobile?'на телефоне':'на ПК'),()=>{
    const scene=new THREE.Scene(),earth={revision:0,bedAt:()=>false,landscapeAt:()=>false,
        scraped:new Set(),foundationAt:()=>null,grassWear:()=>0};
    const update=ctx.trailScatter(THREE,scene,mobile,world,field,()=>8,earth);
    const snapshot=()=>scene.children.map(m=>Array.from(m.instanceMatrix.array.slice(0,m.count*16)));
    update(-15,30);
    const saved=snapshot();
    assert.equal(saved.length,2);
    for(const a of saved)assert.ok(a.length>=16&&a.every(Number.isFinite));
    for(const m of scene.children)assert.ok(m.count<=m.instanceMatrix.count);
    update(-197,-86);
    assert.ok(scene.children[0].count>0);
    assert.notDeepEqual(snapshot(),saved);
    update(-15,30);
    assert.deepEqual(snapshot(),saved);
    earth.revision++;earth.bedAt=()=>true;
    update(-15,30);
    assert.ok(scene.children.every(m=>!m.visible&&m.count===0));
});
