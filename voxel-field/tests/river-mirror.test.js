'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const THREE=require('../walk/three.min.js'),{createRiverMirror}=require('../walk/river-mirror.js');
let clock=0;
function stage(){
    const scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera(50,2,.1,300);
    camera.position.set(3,8,12);camera.lookAt(0,4,0);camera.updateMatrixWorld();
    const box=(x,y,z,m)=>{const o=new THREE.Mesh(new THREE.BoxGeometry(1,1,1),new THREE.MeshLambertMaterial(m));o.position.set(x,y,z);o.geometry.computeBoundingSphere();scene.add(o);return o;};
    const items={tree:box(0,6,0),sunk:box(0,1,0),glass:box(1,6,0,{transparent:true}),far:box(0,6,-400)};
    items.leaf=box(0,1,0);items.tree.add(items.leaf);
    const sun=new THREE.DirectionalLight();scene.add(sun);scene.updateMatrixWorld();
    const drawn=[];
    const renderer={shadowMap:{autoUpdate:true},getDrawingBufferSize:v=>v.set(3840,2160),getPixelRatio:()=>2,getClearAlpha:()=>1,
        getRenderTarget:()=>null,setRenderTarget(){},getClearColor:c=>c,setClearColor(){},clear(){},
        render:(s,eye)=>{if(renderer.fail)throw new Error('lost');drawn.push({list:[...s.children],eye:eye.clone(),shadow:renderer.shadowMap.autoUpdate});}};
    return {scene,camera,items,sun,drawn,renderer,mirror:createRiverMirror(THREE,renderer,scene,camera,{level:4,now:()=>clock})};
}
test('Зеркало: только непрозрачное рядом и над водой, все лампы, сцена возвращается как была',()=>{
    globalThis.devicePixelRatio=1;
    const s=stage(),before=s.scene.children;
    s.mirror.saw(true);assert.equal(s.mirror.update(true),true);
    const list=s.drawn[0].list;
    assert.ok(list.includes(s.items.tree)&&list.includes(s.sun)&&list.includes(s.items.leaf));
    assert.ok(!list.includes(s.items.sunk)&&!list.includes(s.items.glass)&&!list.includes(s.items.far));
    assert.equal(s.drawn[0].shadow,false);assert.equal(s.renderer.shadowMap.autoUpdate,true);
    assert.equal(s.scene.children,before);assert.deepEqual(s.items.tree.children,[s.items.leaf]);
    assert.deepEqual([s.mirror.target.width,s.mirror.target.height],[960,540]);
});
test('Зеркало: камера под водой симметрична, точка на воде совпадает с экраном',()=>{
    const s=stage();s.mirror.saw(true);s.mirror.update(true);
    const eye=s.drawn[0].eye;assert.ok(Math.abs(eye.position.y-0)<1e-6);
    const p=new THREE.Vector3(1,4,2),screen=p.clone().project(s.camera),v=new THREE.Vector4(p.x,p.y,p.z,1).applyMatrix4(s.mirror.uniforms.riverMirrorMatrix.value);
    // Отражённая камера видит ту же точку воды с той же высотой, перевёрнутую по вертикали.
    assert.ok(Math.abs(Math.abs(v.x/v.w*2-1)-Math.abs(screen.x))<1e-5&&Math.abs(Math.abs(v.y/v.w*2-1)-Math.abs(screen.y))<1e-5);
});
test('Зеркало: без воды на экране не рисуется, с водой раз в три кадра, на медленном — раз в шесть, при сбое сцена цела',()=>{
    const s=stage();assert.equal(s.mirror.update(true),false);
    s.mirror.saw(true);const run=n=>{let k=0;for(let i=0;i<n;i++){clock+=step;if(s.mirror.update(true))k++;}return k;};
    let step=16;assert.equal(run(30),10);
    step=30;run(120);assert.equal(run(30),5);
    assert.equal(s.mirror.update(false),false);assert.equal(s.mirror.uniforms.riverMirrorOn.value,0);
    const kids=s.scene.children;s.renderer.fail=true;assert.throws(()=>s.mirror.update(true));
    assert.equal(s.scene.children,kids);assert.equal(s.renderer.shadowMap.autoUpdate,true);
});
