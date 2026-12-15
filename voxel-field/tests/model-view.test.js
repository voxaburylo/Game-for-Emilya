'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const THREE=require('../walk/three.min.js');

// Exercise the on-demand render pass without a GPU. The browser test also
// compares actual pixels after dragging and pressing the arrow keys.
function setup(){
    const events=new Map(),framebuffer={name:'game'},background=new THREE.Color(0x759cf1);
    const jobs=new Map(),views=[];
    let counter=0,disposed=0;
    const ctx={
        createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)}),
        putImageData:({data})=>views.push(Array.from(data))
    };
    const canvas={width:1,height:2,hidden:true,getContext:()=>ctx,
        addEventListener:(type,fn)=>events.set(type,fn),removeEventListener:type=>events.delete(type)};
    const renderer={
        capabilities:{isWebGL2:true},
        getContext:()=>({isContextLost:()=>false}),
        target:framebuffer,getRenderTarget(){return this.target;},
        setRenderTarget(target){this.target=target;},
        shadowMap:{enabled:true},color:background.clone(),alpha:.75,
        getClearColor(out){return out.copy(this.color);},getClearAlpha(){return this.alpha;},
        setClearColor(color,alpha){this.color.set(color);this.alpha=alpha;},
        clear(){}, render(scene){this.preview=scene;},
        readRenderTargetPixels(target,x,y,w,h,pixels){
            target.addEventListener('dispose',()=>disposed++);
            pixels.set([1,2,3,4,5,6,7,8]);
        }
    };
    const sandbox=vm.createContext({THREE,console:{warn(){}},document:{getElementById:()=>canvas},
        requestAnimationFrame(fn){jobs.set(++counter,fn);return counter;},
        cancelAnimationFrame:n=>jobs.delete(n)});
    vm.runInContext(fs.readFileSync(path.join(__dirname,'../ui/model-view.js'),'utf8'),sandbox);
    function restored(){
        assert.equal(renderer.target,framebuffer);
        assert.equal(renderer.alpha,.75);
        assert.ok(renderer.color.equals(background));
        assert.equal(renderer.shadowMap.enabled,true);
    }
    return {viewer:sandbox.ModelView,renderer,canvas,events,jobs,views,restored,disposed:()=>disposed};
}
function box(){return new THREE.Mesh(new THREE.BoxGeometry(),new THREE.MeshBasicMaterial());}

test('Закрытие карточки отменяет поворот и освобождает буфер, оставляя предмет и игру целыми',()=>{
    const {viewer,renderer,canvas,events,jobs,views,restored,disposed}=setup();
    const model=box();
    viewer.attach(renderer);
    const stop=viewer.view(canvas,model);
    restored();
    assert.deepEqual(views,[[5,6,7,8,1,2,3,4]]);
    assert.equal(jobs.size,0);
    for(let n=0;n<4;n++)events.get('keydown')({key:'ArrowRight',preventDefault(){},stopPropagation(){}});
    assert.equal(jobs.size,1);
    stop();
    assert.equal(canvas.hidden,true);
    assert.equal(model.parent,null);
    assert.equal(jobs.size,0);
    assert.equal(disposed(),1);
    assert.equal(events.size,0);
});

test('Карточка героя не забирает одежду из мира и не показывает скрытые детали',()=>{
    const {viewer,renderer,restored}=setup();
    const body=new THREE.Group(),visible=box(),hidden=box(),world=new THREE.Scene();
    body.position.set(-17,8,33);hidden.visible=false;
    body.add(visible,hidden);world.add(body);
    viewer.attach(renderer,{body,height:1.76});
    viewer.showHero();
    const meshes=renderer.preview.children.filter(o=>o.isMesh);
    assert.equal(meshes.length,1);
    assert.notEqual(meshes[0],visible);
    assert.equal(meshes[0].geometry,visible.geometry);
    assert.deepEqual(meshes[0].matrixWorld.elements,visible.matrixWorld.elements);
    viewer.leaveHero();
    assert.equal(visible.parent,body);
    assert.equal(body.parent,world);
    restored();
});

test('Сбой предпросмотра оставляет исходный буфер, тени и цвет фона',()=>{
    const {viewer,renderer,canvas,events,restored}=setup();
    renderer.render=()=>{throw new Error('unavailable preview');};
    viewer.attach(renderer);
    const model=box();
    assert.equal(viewer.view(canvas,model),undefined);
    assert.equal(model.parent,null);
    assert.equal(events.size,0);
    assert.equal(canvas.hidden,true);
    restored();
});

test('В WebGL 1 переводим цвет из линейного пространства в sRGB один раз, альфа не меняется',()=>{
    const {viewer,renderer,canvas,views,restored}=setup();
    renderer.capabilities.isWebGL2=false;
    renderer.readRenderTargetPixels=(target,x,y,w,h,pixels)=>{
        assert.equal(target.texture.colorSpace,THREE.NoColorSpace);
        pixels.set([0,128,255,240,32,64,128,128]);
    };
    viewer.attach(renderer);
    const stop=viewer.view(canvas,box());
    assert.deepEqual(views,[[99,137,188,128,0,188,255,240]]);
    stop();
    restored();
});
