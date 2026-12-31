'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const {WALK}=require('../tools/harness');
const THREE=require('../walk/three.min.js');
const ctx=vm.createContext({THREE,Math,performance});
for(const file of ['render-quality.js','garden-light.js','grass-blades.js']){
    vm.runInContext(fs.readFileSync(path.join(WALK,file),'utf8'),ctx,{filename:file});
}

test('Авто пропускает загрузку, реагирует на устойчивое замедление и возвращает чёткость',()=>{
    const q=ctx.renderQuality(3,true);
    assert.equal(q.configure('bad',390,720),'auto');
    const frames=(n,dt)=>{while(n-->0)q.sample(dt);};
    const initial=q.ratio;
    frames(55,.05);
    assert.equal(q.ratio,initial);
    frames(120,.05);
    assert.ok(q.ratio<initial&&q.ratio>=.9);
    const reduced=q.ratio;
    frames(60,1/60);
    assert.equal(q.ratio,reduced);
    frames(540,1/60);
    assert.ok(q.ratio>reduced&&q.ratio<=2);   // 3x-телефон: потолок 2 (не мыльно)
    frames(1200,1/60);
    assert.equal(q.ratio,2);
    q.configure('high',390,720);
    frames(200,.07);
    assert.equal(q.ratio,2);
    q.configure('eco',390,720);
    assert.equal(q.ratio,1);
    q.configure('auto',2048,1536);
    assert.ok(q.ratio*q.ratio*2048*1536<=930001);
});

test('High при повороте экрана держит лимит пикселей и стабильный ratio при просадке',()=>{
    const q=ctx.renderQuality(3,true);
    assert.equal(q.configure('high',390,720),'high');
    const before=q.ratio;
    assert.ok(before*before*390*720<=1650001);
    q.configure('high',720,390);
    assert.ok(q.ratio*q.ratio*720*390<=1650001);
    const r=q.ratio;
    const frames=(n,dt)=>{while(n-->0)q.sample(dt);};
    frames(600,.1);
    assert.equal(q.ratio,r);
    q.configure('high',2048,1536);
    assert.ok(q.ratio*q.ratio*2048*1536<=1650001);
});

test('Тень переходит через край участка, остаётся на месте при движении и исчезает после рубки',()=>{
    const world={x:-50,z:10,plants:[],frontier:{size:32}};
    const felled=new Set();
    const light=ctx.createGardenLight(THREE,new THREE.Scene(),world,()=>0,new THREE.DirectionalLight(),
        {exclude:(x,z)=>felled.has(x+','+z)});
    const chunk={x:95.5,z:-.5,near:true,heights:new Float32Array(33*33),
        props:[{x:127,z:14,type:'forest_oak',turn:0,scale:1,kind:0}]};
    const chunks=new Map([['3,0',chunk]]);
    const mat=new THREE.MeshLambertMaterial();
    light.applyTerrain(mat);
    const shader={vertexShader:'',fragmentShader:'',uniforms:{}};
    mat.onBeforeCompile(shader);
    const {gardenBounds:{value:box},gardenShade:{value:map}}=shader.uniforms;
    const shade=(x,z)=>map.image.data[4*((z-box.y)*4*512+(x-box.x)*4)];
    light.focus(118,14,chunks);
    const otherSide=shade(129,14);
    assert.ok(otherSide>0);
    const version=map.version;
    light.focus(119,14,chunks);
    assert.equal(map.version,version);
    light.focus(135,14,chunks);
    assert.equal(shade(129,14),otherSide);
    light.focus(-409,260,new Map());
    assert.ok(!map.image.data.some(Boolean));
    light.focus(135,14,chunks);
    assert.equal(shade(129,14),otherSide);
    felled.add('127,14');light.refreshForest();
    light.focus(135,14,chunks);
    assert.ok(!map.image.data.some(Boolean));
});

test('При смене сетки травы не пропадают видимые пучки',()=>{
    const {mesh:near,far,update,keepAt}=ctx.createGrassBlades(THREE,{scene:new THREE.Scene(),mobile:true,
        ground:()=>0,allow:()=>1,walker:{value:new THREE.Vector3()},budgetMs:Infinity});
    function visible(x){
        update(x,.9);
        const points=[];
        for(const mesh of [near,far])for(let i=0;i<mesh.count;i++){
            const m=new THREE.Matrix4();
            mesh.getMatrixAt(i,m);
            const [px,,pz]=m.elements.slice(12);
            const reach=mesh.geometry.attributes.grassReach.getX(i),rank=mesh.geometry.attributes.grassReach.getY(i);
            const d=Math.hypot(px-1,pz-.9);
            // the shader shrinks a tuft away where its rank is above keep(d)
            if(d<reach&&rank<keepAt(d)-.12)points.push(px+','+pz);
        }
        return points.sort();
    }
    const before=visible(.999);
    assert.ok(before.length>100);
    assert.deepEqual(visible(1.001),before);
});

test('Одновременные награды не перекрываются и не теряются между сообщениями',()=>{
    const timers=[],cards=[];
    const document={
        createElement:()=>({append(first,last){this.firstChild=first;this.lastChild=last;},setAttribute(){}}),
        body:{append:card=>cards.push(card)}
    };
    const hud=vm.createContext({document,setTimeout:fn=>timers.push(fn)});
    const show=vm.runInContext(fs.readFileSync(path.join(WALK,'life-hud.js'),'utf8')+'\nwalkNotice',hud);
    show('Задача','+15');
    show('Желание','+10');
    assert.equal(cards[0].firstChild.textContent,'Задача');
    timers.shift()();
    assert.equal(cards[0].hidden,true);
    show('Копилка','+5');
    timers.shift()();
    assert.equal(cards[0].firstChild.textContent,'Желание');
    timers.shift()();
    timers.shift()();
    assert.equal(cards[0].lastChild.textContent,'+5');
    timers.shift()();
    assert.equal(cards.length,1);
    assert.equal(cards[0].hidden,true);
    assert.equal(timers.length,0);
});

test('эко-режим учитывает бюджет пикселей и плотность экрана',()=>{
    for(const [mobile,w,h,dpr] of [[true,900,1200,2],[false,1920,1080,2],[false,640,480,.75]]){
        const q=ctx.renderQuality(dpr,mobile);
        q.configure('eco',w,h);
        const budget=mobile?420000:1150000;
        assert.ok(Math.abs(q.ratio-Math.min(1,dpr,Math.sqrt(budget/(w*h))))<1e-9);
    }
});

test('Повторное открытие сцен WebGL 1 сохраняет общую разметку текстуры скелета',()=>{
    const lib={...THREE,ShaderChunk:{...THREE.ShaderChunk},Skeleton:class extends THREE.Skeleton{}};
    const modern={capabilities:{isWebGL2:true}},legacy={capabilities:{isWebGL2:false}};
    ctx.enableLegacySkinning(lib,modern);
    assert.equal(lib.ShaderChunk.skinning_pars_vertex,THREE.ShaderChunk.skinning_pars_vertex);
    assert.equal(lib.Skeleton.prototype.computeBoneTexture,THREE.Skeleton.prototype.computeBoneTexture);
    ctx.enableLegacySkinning(lib,legacy);
    const vertex=lib.ShaderChunk.skinning_pars_vertex,compute=lib.Skeleton.prototype.computeBoneTexture;
    assert.doesNotMatch(vertex,/texelFetch|textureSize/);
    for(const n of [3,70,42]){
        const skeleton=new lib.Skeleton(Array.from({length:n},()=>new THREE.Bone()));
        skeleton.computeBoneTexture();
        ctx.legacyBoneTextures(lib);
        ctx.enableLegacySkinning(lib,legacy);
        ctx.enableLegacySkinning(lib,modern);
        assert.equal(lib.ShaderChunk.skinning_pars_vertex,vertex);
        assert.equal(lib.Skeleton.prototype.computeBoneTexture,compute);
        skeleton.bones[0].matrixWorld.makeTranslation(1,2,3);
        skeleton.update();
        const {data,width}=skeleton.boneTexture.image;
        assert.equal(data[0],width);
        assert.deepEqual(Array.from(data.subarray(28,32)),[1,2,3,1]);
        skeleton.dispose();
    }
});
