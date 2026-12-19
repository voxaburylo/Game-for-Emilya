'use strict';
// Запас тени солнца (sun-shadow-cache.js): неподвижное рисуется в карту тени
// один раз, каждый кадр дорисовываются только живые вещи.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const THREE=require('../walk/three.min.js');

function setup(webgl2=true){
    const ctx=vm.createContext({globalThis:{},performance:{now:()=>setup.now}});
    vm.runInContext(fs.readFileSync(path.join(__dirname,'../walk/sun-shadow-cache.js'),'utf8'),ctx);
    const scene=new THREE.Scene(),sun=new THREE.DirectionalLight();
    sun.castShadow=true;sun.position.set(-40,70,22);scene.add(sun,sun.target);
    const passes=[];
    const gl={READ_FRAMEBUFFER:1,DRAW_FRAMEBUFFER:2,FRAMEBUFFER:3,COLOR_BUFFER_BIT:4,DEPTH_BUFFER_BIT:8,NEAREST:9,
        bindFramebuffer(){},blitFramebuffer(){passes.at(-1).blits++;}};
    const renderer={capabilities:{isWebGL2:webgl2},getContext:()=>gl,properties:{get:()=>({})},
        setRenderTarget(){},clear(){passes.at(-1).cleared=true;},
        shadowMap:{enabled:true,render(lights,root,cam){
            // как three.js: пропустить свет без needsUpdate, иначе очистить и нарисовать
            const shadow=lights[0].shadow;
            if(!shadow.autoUpdate&&!shadow.needsUpdate)return;
            const pass={root,drawn:[],blits:0,cleared:false};passes.push(pass);
            shadow.map??={width:4,height:4,texture:{},dispose(){}};
            renderer.clear();
            (function walk(o){if(!o.visible)return;if(o.isMesh&&o.castShadow)pass.drawn.push(o.name);o.children.forEach(walk);})(root);
            shadow.needsUpdate=false;
        }}};
    ctx.THREE=THREE;
    const cache=vm.runInContext('createSunShadowCache',ctx)({...THREE,WebGLRenderTarget:class{constructor(w,h){this.width=w;this.height=h;this.texture={};}dispose(){}}},renderer,scene,sun,{still:1000,stillFrames:3});
    const camera=new THREE.PerspectiveCamera();
    const mesh=name=>{const m=new THREE.Mesh(new THREE.BoxGeometry(),new THREE.MeshBasicMaterial());m.name=name;m.castShadow=true;scene.add(m);return m;};
    const frame=()=>{setup.now+=100;cache.frame();scene.updateMatrixWorld();const n=passes.length;
        renderer.shadowMap.render([sun],scene,camera);return passes.slice(n);};
    return {cache,scene,sun,mesh,frame,passes};
}
setup.now=0;

test('без WebGL2 ничего не меняется',()=>{
    const {cache,sun}=setup(false);
    assert.equal(cache.active,false);
    assert.notEqual(sun.shadow.autoUpdate,false);
});

test('неподвижный дом рисуется один раз, идущий житель — каждый кадр',()=>{
    const {mesh,frame}=setup();
    mesh('house');const hero=mesh('hero');
    for(let i=0;i<25;i++){hero.position.x=i*.1;frame();}
    const passes=frame();
    hero.position.x=9;
    assert.equal(passes.length,1,'только дорисовка живого');
    assert.deepEqual(passes[0].drawn,['hero']);
    assert.equal(passes[0].cleared,false,'карта не чистится, а берётся из запаса');
    assert.equal(passes[0].blits,1);
});

test('сдвинутая или убранная вещь перерисовывает запас',()=>{
    const {mesh,frame,scene}=setup();
    const chair=mesh('chair');mesh('house');
    for(let i=0;i<25;i++)frame();
    assert.equal(frame().length,1);
    chair.position.x=2;
    let p=frame();
    assert.equal(p.length,2,'запас перерисован');
    assert.deepEqual(p[0].drawn,['house'],'стул пока живой, в запас не идёт');
    assert.deepEqual(p[1].drawn,['chair']);
    for(let i=0;i<25;i++)frame();
    assert.equal(frame().length,1,'стул снова в запасе');
    scene.remove(chair);
    p=frame();
    assert.equal(p.length,2);
    assert.deepEqual(p[0].drawn,['house']);
});

test('сдвиг солнца перерисовывает запас',()=>{
    const {mesh,frame,sun}=setup();
    mesh('house');
    for(let i=0;i<25;i++)frame();
    assert.equal(frame().length,1);
    sun.position.x+=4;sun.target.position.x+=4;
    assert.equal(frame().length,2);
    assert.equal(frame().length,1);
});
